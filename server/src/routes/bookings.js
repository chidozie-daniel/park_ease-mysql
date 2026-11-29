const express = require('express');
const crypto = require('crypto');

const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../middleware/auth');
const { camelizeKeys } = require('../utils/camelize');
const { uuid, wrap } = require('../utils/helpers');
const { pushToUsers } = require('../utils/pushDelivery');
const {
  calculateBookingAmount,
  validateBookingWindow,
  validateOperatingHours,
} = require('../utils/bookingRules');
const {
  calculateOfferDiscount,
  normalizeCode,
  validateOffer,
} = require('../utils/offerRules');

const router = express.Router();

const BOOKING_FIELDS = `
  id, user_id, parking_lot_id, parking_slot_id, vehicle_id,
  start_time, end_time, total_amount, discount_amount, status,
  qr_code, created_at, updated_at
`;

const REDEEMABLE_OFFER_FIELDS = `
  id, code, title, discount_type, discount_value, min_amount,
  max_discount, parking_lot_id, usage_limit, used_count,
  valid_from, valid_until, is_active
`;

function generateQrCode(bookingId) {
  return `parkease:booking:${bookingId}:${crypto.randomBytes(16).toString('hex')}`;
}

async function getOwnedBooking(id, userId) {
  const [rows] = await db.query(
    `SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

router.post(
  '/',
  requireAuth,
  wrap(async (req, res) => {
    const {
      parkingLotId,
      parkingSlotId,
      vehicleId,
      startTime,
      endTime,
      offerCode,
    } = req.body || {};
    const parkingSlot = parkingSlotId ? String(parkingSlotId) : null;
    const code = normalizeCode(offerCode);

    if (!parkingLotId || !startTime || !endTime) {
      throw new HttpError(400, 'parkingLotId, startTime and endTime are required');
    }
    if (!vehicleId) {
      throw new HttpError(400, 'vehicleId is required');
    }

    const windowError = validateBookingWindow(startTime, endTime);
    if (windowError) {
      throw new HttpError(400, windowError);
    }
    const start = new Date(startTime);
    const end = new Date(endTime);

    const id = uuid();
    const qrCode = generateQrCode(id);

    // Slot availability is checked and claimed under a row lock so two
    // concurrent requests cannot both reserve the last slot.
    await db.withTransaction(async (conn) => {
      const [vehicleRows] = await conn.query(
        `SELECT id FROM vehicles WHERE id = ? AND user_id = ?`,
        [vehicleId, req.user.id]
      );
      if (!vehicleRows.length) {
        throw new HttpError(400, 'Vehicle does not belong to you');
      }

      const [lotRows] = await conn.query(
        `SELECT name, hourly_rate, daily_rate, available_slots, open_time, close_time
         FROM parking_lots
         WHERE id = ? AND is_active = 1 AND status != 'closed'
         FOR UPDATE`,
        [parkingLotId]
      );
      if (!lotRows.length) {
        throw new HttpError(404, 'Parking lot not found');
      }
      const lot = lotRows[0];

      const hoursError = validateOperatingHours(lot, start, end);
      if (hoursError) throw new HttpError(400, hoursError);

      if (!parkingSlot && Number(lot.available_slots) <= 0) {
        throw new HttpError(409, 'Parking lot is full');
      }

      let priceMultiplier = 1;
      if (parkingSlot) {
        const [slotRows] = await conn.query(
          `SELECT id, price_multiplier FROM parking_slots
           WHERE id = ? AND parking_lot_id = ? AND status = 'available'
           FOR UPDATE`,
          [parkingSlot, parkingLotId]
        );
        if (!slotRows.length) {
          throw new HttpError(409, 'Selected parking slot is no longer available');
        }
        priceMultiplier = slotRows[0].price_multiplier || 1;

        const [overlaps] = await conn.query(
          `SELECT id FROM bookings
           WHERE parking_lot_id = ? AND parking_slot_id = ?
             AND status IN ('pending', 'confirmed', 'checked_in')
             AND start_time < ? AND end_time > ?
           LIMIT 1`,
          [parkingLotId, parkingSlot, end.toISOString().slice(0, 19).replace('T', ' '),
            start.toISOString().slice(0, 19).replace('T', ' ')]
        );
        if (overlaps.length) {
          throw new HttpError(409, 'Selected slot is already booked for this time');
        }

        const [slotUpdate] = await conn.query(
          `UPDATE parking_slots SET status = 'reserved' WHERE id = ? AND status = 'available'`,
          [parkingSlot]
        );
        if (!slotUpdate.affectedRows) {
          throw new HttpError(409, 'Selected parking slot is no longer available');
        }
      }

      const baseAmount = calculateBookingAmount({
        hours: (end - start) / (1000 * 60 * 60),
        hourlyRate: lot.hourly_rate,
        dailyRate: lot.daily_rate,
        priceMultiplier,
      });

      let discountAmount = 0;
      if (code) {
        const [offerRows] = await conn.query(
          `SELECT ${REDEEMABLE_OFFER_FIELDS} FROM offers WHERE code = ? FOR UPDATE`,
          [code]
        );
        const offer = offerRows[0];
        const offerError = validateOffer(offer, {
          amount: baseAmount,
          parkingLotId,
        });
        if (offerError) throw new HttpError(400, offerError);
        discountAmount = calculateOfferDiscount(offer, baseAmount);
      }
      const totalAmount = Math.round((baseAmount - discountAmount) * 100) / 100;

      await conn.query(
        `INSERT INTO bookings
           (id, user_id, parking_lot_id, parking_slot_id, vehicle_id,
            start_time, end_time, total_amount, discount_amount, status, qr_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`,
        [
          id,
          req.user.id,
          parkingLotId,
          parkingSlot,
          vehicleId,
          start.toISOString().slice(0, 19).replace('T', ' '),
          end.toISOString().slice(0, 19).replace('T', ' '),
          totalAmount,
          discountAmount,
          qrCode,
        ]
      );

      if (code) {
        await conn.query(
          `UPDATE offers SET used_count = used_count + 1 WHERE code = ?`,
          [code]
        );
      }

      await conn.query(
        `UPDATE parking_lots
         SET available_slots = GREATEST(available_slots - 1, 0)
         WHERE id = ?`,
        [parkingLotId]
      );

      await conn.query(
        `INSERT INTO notifications (id, user_id, type, title, body)
         VALUES (?, ?, 'booking', 'Booking confirmed', ?)`,
        [uuid(), req.user.id, `Your booking at ${lot.name} is confirmed.`]
      );
      await pushToUsers(conn, [req.user.id], {
        title: 'Booking confirmed',
        body: `Your booking at ${lot.name} is confirmed.`,
        type: 'booking',
      });
    });

    const [created] = await db.query(
      `SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ?`,
      [id]
    );
    res.status(201).json({ data: camelizeKeys(created[0]) });
  })
);

router.get(
  '/history',
  requireAuth,
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT ${BOOKING_FIELDS} FROM bookings
       WHERE user_id = ?
       ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.get(
  '/:id',
  requireAuth,
  wrap(async (req, res) => {
    const booking = await getOwnedBooking(req.params.id, req.user.id);
    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }
    res.json({ data: camelizeKeys(booking) });
  })
);

router.put(
  '/:id/cancel',
  requireAuth,
  wrap(async (req, res) => {
    const booking = await getOwnedBooking(req.params.id, req.user.id);
    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }
    // 'checked_out' means the slot was already returned to the pool by
    // checkout, so re-incrementing here would double-count it.
    if (!['pending', 'confirmed', 'checked_in'].includes(booking.status)) {
      throw new HttpError(409, 'Booking cannot be cancelled in its current state');
    }

    await db.withTransaction(async (conn) => {
      const [result] = await conn.query(
        `UPDATE bookings SET status = 'cancelled'
         WHERE id = ? AND status IN ('pending', 'confirmed', 'checked_in')`,
        [booking.id]
      );
      if (!result.affectedRows) {
        throw new HttpError(409, 'Booking cannot be cancelled in its current state');
      }

      if (booking.parking_slot_id) {
        await conn.query(
          `UPDATE parking_slots SET status = 'available' WHERE id = ?`,
          [booking.parking_slot_id]
        );
      }
      await conn.query(
        `UPDATE parking_lots
         SET available_slots = LEAST(available_slots + 1, total_slots)
         WHERE id = ?`,
        [booking.parking_lot_id]
      );
    });

    const [updated] = await db.query(
      `SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ?`,
      [booking.id]
    );
    res.json({ data: camelizeKeys(updated[0]) });
  })
);

router.post(
  '/:id/checkin',
  requireAuth,
  wrap(async (req, res) => {
    const { qrCode } = req.body || {};

    const booking = await getOwnedBooking(req.params.id, req.user.id);
    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }
    if (booking.status !== 'confirmed') {
      throw new HttpError(409, 'Booking must be confirmed before check-in');
    }
    if (!qrCode || qrCode !== booking.qr_code) {
      throw new HttpError(400, 'Invalid QR code');
    }

    await db.withTransaction(async (conn) => {
      const [result] = await conn.query(
        `UPDATE bookings SET status = 'checked_in' WHERE id = ? AND status = 'confirmed'`,
        [booking.id]
      );
      if (!result.affectedRows) {
        throw new HttpError(409, 'Booking must be confirmed before check-in');
      }
      if (booking.parking_slot_id) {
        await conn.query(
          `UPDATE parking_slots SET status = 'occupied' WHERE id = ?`,
          [booking.parking_slot_id]
        );
      }
    });

    const [updated] = await db.query(
      `SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ?`,
      [booking.id]
    );
    res.json({ data: camelizeKeys(updated[0]) });
  })
);

router.post(
  '/:id/checkout',
  requireAuth,
  wrap(async (req, res) => {
    const booking = await getOwnedBooking(req.params.id, req.user.id);
    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }
    if (booking.status !== 'checked_in') {
      throw new HttpError(409, 'Booking must be checked in before checkout');
    }

    await db.withTransaction(async (conn) => {
      const [result] = await conn.query(
        `UPDATE bookings SET status = 'checked_out' WHERE id = ? AND status = 'checked_in'`,
        [booking.id]
      );
      if (!result.affectedRows) {
        throw new HttpError(409, 'Booking must be checked in before checkout');
      }

      if (booking.parking_slot_id) {
        await conn.query(
          `UPDATE parking_slots SET status = 'available' WHERE id = ?`,
          [booking.parking_slot_id]
        );
      }

      // Release the lot capacity this booking was holding. Cancellation
      // already does this; without it here, available_slots drifts
      // permanently downward with every completed booking.
      await conn.query(
        `UPDATE parking_lots
         SET available_slots = LEAST(available_slots + 1, total_slots)
         WHERE id = ?`,
        [booking.parking_lot_id]
      );
    });

    const [updated] = await db.query(
      `SELECT ${BOOKING_FIELDS} FROM bookings WHERE id = ?`,
      [booking.id]
    );
    res.json({ data: camelizeKeys(updated[0]) });
  })
);

module.exports = router;