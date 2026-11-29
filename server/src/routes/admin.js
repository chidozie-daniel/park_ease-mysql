const express = require('express');
const bcrypt = require('bcryptjs');

const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const { camelizeKeys } = require('../utils/camelize');
const { uuid, wrap } = require('../utils/helpers');
const { pushToAllActiveUsers } = require('../utils/pushDelivery');
const { normalizeCode } = require('../utils/offerRules');
const {
  formatClockTime,
  parseClockTime,
} = require('../utils/bookingRules');

function normalizeOptionalTime(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const minutes = parseClockTime(value);
  if (minutes === null) {
    throw new HttpError(400, 'openTime and closeTime must use HH:mm format');
  }
  return `${formatClockTime(minutes)}:00`;
}

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get(
  '/dashboard',
  wrap(async (req, res) => {
    const [[users]] = await db.query(
      `SELECT COUNT(*) AS totalUsers,
              SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS totalAdmins
       FROM users`
    );
    const [[lots]] = await db.query(
      `SELECT COUNT(*) AS totalLots,
              SUM(available_slots) AS availableSlots,
              SUM(total_slots) AS totalSlots
       FROM parking_lots`
    );
    const [[bookings]] = await db.query(
      `SELECT COUNT(*) AS totalBookings,
              SUM(CASE WHEN status IN ('confirmed','checked_in') THEN 1 ELSE 0 END) AS activeBookings,
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingBookings,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelledBookings
       FROM bookings`
    );
    const [[revenue]] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS totalRevenue,
              COUNT(*) AS totalTransactions
       FROM payments WHERE status = 'completed'`
    );
    const [[averages]] = await db.query(
      `SELECT COALESCE(AVG(TIMESTAMPDIFF(MINUTE, start_time, end_time)) / 60, 0) AS avgDurationHours,
              COALESCE(AVG(total_amount), 0) AS avgBookingValue
       FROM bookings WHERE status != 'cancelled'`
    );

    const totalSlots = Number(lots.totalSlots) || 0;
    const availableSlots = Number(lots.availableSlots) || 0;
    const round = (value) => Math.round(value * 1000) / 1000;

    res.json({
      data: {
        totalUsers: Number(users.totalUsers) || 0,
        totalAdmins: Number(users.totalAdmins) || 0,
        totalLots: Number(lots.totalLots) || 0,
        availableSlots: Number(lots.availableSlots) || 0,
        totalSlots: Number(lots.totalSlots) || 0,
        totalBookings: Number(bookings.totalBookings) || 0,
        activeBookings: Number(bookings.activeBookings) || 0,
        pendingBookings: Number(bookings.pendingBookings) || 0,
        cancelledBookings: Number(bookings.cancelledBookings) || 0,
        totalRevenue: Number(revenue.totalRevenue) || 0,
        totalTransactions: Number(revenue.totalTransactions) || 0,
        occupancyRate:
          totalSlots > 0 ? round((totalSlots - availableSlots) / totalSlots) : 0,
        averageBookingDurationHours: round(Number(averages.avgDurationHours) || 0),
        averageBookingValue: round(Number(averages.avgBookingValue) || 0),
      },
    });
  })
);

router.get(
  '/users',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT id, name, email, phone, profile_image, role, is_active, created_at, updated_at
       FROM users ORDER BY created_at DESC`
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.put(
  '/users/:id',
  wrap(async (req, res) => {
    const { role, isActive, name, phone } = req.body || {};

    const [existing] = await db.query(`SELECT id FROM users WHERE id = ?`, [req.params.id]);
    if (!existing.length) {
      throw new HttpError(404, 'User not found');
    }

    const fields = [];
    const values = [];
    if (role !== undefined) {
      if (!['user', 'admin'].includes(role)) {
        throw new HttpError(400, 'Invalid role');
      }
      fields.push('role = ?');
      values.push(role);
    }
    if (isActive !== undefined) {
      fields.push('is_active = ?');
      values.push(isActive ? 1 : 0);
    }
    if (name !== undefined) {
      fields.push('name = ?');
      values.push(String(name).trim());
    }
    if (phone !== undefined) {
      fields.push('phone = ?');
      values.push(phone ? String(phone).trim() : null);
    }

    if (fields.length) {
      values.push(req.params.id);
      await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
    }

    const [rows] = await db.query(
      `SELECT id, name, email, phone, profile_image, role, is_active, created_at, updated_at
       FROM users WHERE id = ?`,
      [req.params.id]
    );
    res.json({ data: camelizeKeys(rows[0]) });
  })
);

router.delete(
  '/users/:id',
  wrap(async (req, res) => {
    if (req.params.id === req.user.id) {
      throw new HttpError(400, 'You cannot delete your own account');
    }
    const [result] = await db.query(
      `UPDATE users SET is_active = 0 WHERE id = ?`,
      [req.params.id]
    );
    if (!result.affectedRows) {
      throw new HttpError(404, 'User not found');
    }
    res.json({ message: 'User deactivated' });
  })
);

router.get(
  '/parking-lots',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT id, name, address, latitude, longitude, type, total_slots, available_slots,
              hourly_rate, daily_rate, description, amenities, status, open_time, close_time,
              image_url,
              is_active, created_at, updated_at
       FROM parking_lots ORDER BY created_at DESC`
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.post(
  '/parking-lots',
  wrap(async (req, res) => {
    const {
      name, address, latitude, longitude, type, totalSlots, hourlyRate,
      dailyRate, description, amenities, status, openTime, closeTime,
    } = req.body || {};

    if (!name || !address || latitude === undefined || longitude === undefined) {
      throw new HttpError(400, 'name, address, latitude and longitude are required');
    }

    const open = normalizeOptionalTime(openTime);
    const close = normalizeOptionalTime(closeTime);

    const id = uuid();
    await db.query(
      `INSERT INTO parking_lots
         (id, name, address, latitude, longitude, type, total_slots, available_slots,
          hourly_rate, daily_rate, description, amenities, status, open_time, close_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(name).trim(),
        String(address).trim(),
        latitude,
        longitude,
        type || 'indoor',
        Number(totalSlots) || 0,
        Number(totalSlots) || 0,
        Number(hourlyRate) || 0,
        dailyRate !== undefined && dailyRate !== null ? Number(dailyRate) : null,
        description || null,
        Array.isArray(amenities) ? JSON.stringify(amenities) : null,
        status || 'available',
        open === undefined ? null : open,
        close === undefined ? null : close,
      ]
    );

    for (let i = 1; i <= (Number(totalSlots) || 0); i++) {
      await db.query(
        `INSERT INTO parking_slots (id, parking_lot_id, slot_number, type, status)
         VALUES (?, ?, ?, 'regular', 'available')`,
        [uuid(), id, String(i).padStart(2, '0')]
      );
    }

    const [created] = await db.query(
      `SELECT id, name, address, latitude, longitude, type, total_slots, available_slots,
              hourly_rate, daily_rate, description, amenities, status, open_time, close_time,
              image_url,
              is_active, created_at, updated_at
       FROM parking_lots WHERE id = ?`,
      [id]
    );
    res.status(201).json({ data: camelizeKeys(created[0]) });
  })
);

router.put(
  '/parking-lots/:id',
  wrap(async (req, res) => {
    const [existing] = await db.query(`SELECT id FROM parking_lots WHERE id = ?`, [req.params.id]);
    if (!existing.length) {
      throw new HttpError(404, 'Parking lot not found');
    }

    const fields = [];
    const values = [];
    const {
      name, address, latitude, longitude, type, totalSlots, hourlyRate,
      dailyRate, description, amenities, status, availableSlots,
      openTime, closeTime,
    } = req.body || {};

    const push = (col, val) => {
      fields.push(`${col} = ?`);
      values.push(val);
    };

    if (name !== undefined) push('name', String(name).trim());
    if (address !== undefined) push('address', String(address).trim());
    if (latitude !== undefined) push('latitude', latitude);
    if (longitude !== undefined) push('longitude', longitude);
    if (type !== undefined) push('type', type);
    if (totalSlots !== undefined) push('total_slots', Number(totalSlots) || 0);
    if (availableSlots !== undefined) push('available_slots', Number(availableSlots) || 0);
    if (hourlyRate !== undefined) push('hourly_rate', Number(hourlyRate) || 0);
    if (dailyRate !== undefined) push('daily_rate', dailyRate ? Number(dailyRate) : null);
    if (description !== undefined) push('description', description || null);
    if (amenities !== undefined) push('amenities', Array.isArray(amenities) ? JSON.stringify(amenities) : null);
    if (status !== undefined) push('status', status);
    if (openTime !== undefined) push('open_time', normalizeOptionalTime(openTime));
    if (closeTime !== undefined) push('close_time', normalizeOptionalTime(closeTime));

    if (fields.length) {
      values.push(req.params.id);
      await db.query(`UPDATE parking_lots SET ${fields.join(', ')} WHERE id = ?`, values);
    }

    const [rows] = await db.query(
      `SELECT id, name, address, latitude, longitude, type, total_slots, available_slots,
              hourly_rate, daily_rate, description, amenities, status, open_time, close_time,
              image_url,
              is_active, created_at, updated_at
       FROM parking_lots WHERE id = ?`,
      [req.params.id]
    );
    res.json({ data: camelizeKeys(rows[0]) });
  })
);

router.delete(
  '/parking-lots/:id',
  wrap(async (req, res) => {
    const [bookings] = await db.query(
      `SELECT COUNT(*) AS total FROM bookings WHERE parking_lot_id = ?`,
      [req.params.id]
    );
    if (bookings[0].total > 0) {
      throw new HttpError(
        409,
        'Cannot delete a parking lot with bookings. Deactivate it instead.'
      );
    }
    const [result] = await db.query(`DELETE FROM parking_lots WHERE id = ?`, [req.params.id]);
    if (!result.affectedRows) {
      throw new HttpError(404, 'Parking lot not found');
    }
    res.json({ message: 'Parking lot deleted' });
  })
);

router.get(
  '/bookings',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT b.id, b.user_id, b.parking_lot_id, b.parking_slot_id, b.vehicle_id,
              b.start_time, b.end_time, b.total_amount, b.discount_amount, b.status,
              b.qr_code, b.created_at, b.updated_at,
              u.name AS user_name, u.email AS user_email,
              l.name AS lot_name,
              s.type AS slot_type
       FROM bookings b
       LEFT JOIN users u ON u.id = b.user_id
       LEFT JOIN parking_lots l ON l.id = b.parking_lot_id
       LEFT JOIN parking_slots s ON s.id = b.parking_slot_id
       ORDER BY b.created_at DESC`
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.get(
  '/bookings/:id',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT b.id, b.user_id, b.parking_lot_id, b.parking_slot_id, b.vehicle_id,
              b.start_time, b.end_time, b.total_amount, b.discount_amount, b.status,
              b.qr_code, b.created_at, b.updated_at,
              u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
              l.name AS lot_name, l.address AS lot_address,
              l.hourly_rate AS lot_hourly_rate,
              s.slot_number, s.type AS slot_type, s.price_multiplier,
              v.license_plate, v.brand, v.model, v.color,
              p.id AS payment_id, p.amount AS payment_amount,
              p.method AS payment_method, p.status AS payment_status,
              p.transaction_id
       FROM bookings b
       LEFT JOIN users u ON u.id = b.user_id
       LEFT JOIN parking_lots l ON l.id = b.parking_lot_id
       LEFT JOIN parking_slots s ON s.id = b.parking_slot_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ?
       ORDER BY p.created_at DESC`,
      [req.params.id]
    );
    if (!rows.length) {
      throw new HttpError(404, 'Booking not found');
    }
    res.json({ data: camelizeKeys(rows[0]) });
  })
);

router.put(
  '/bookings/:id/status',
  wrap(async (req, res) => {
    const { status } = req.body || {};
    if (!['cancelled', 'checked_out'].includes(status)) {
      throw new HttpError(400, 'Status must be cancelled or checked_out');
    }

    await db.withTransaction(async (conn) => {
      const [rows] = await conn.query(
        `SELECT id, parking_lot_id, parking_slot_id, status
         FROM bookings WHERE id = ? FOR UPDATE`,
        [req.params.id]
      );
      const booking = rows[0];
      if (!booking) throw new HttpError(404, 'Booking not found');

      const allowed =
        status === 'cancelled'
          ? ['pending', 'confirmed', 'checked_in'].includes(booking.status)
          : booking.status === 'checked_in';
      if (!allowed) {
        throw new HttpError(409, 'Booking cannot be changed to this status');
      }

      const [updated] = await conn.query(
        `UPDATE bookings SET status = ? WHERE id = ? AND status = ?`,
        [status, booking.id, booking.status]
      );
      if (!updated.affectedRows) {
        throw new HttpError(409, 'Booking status has changed; refresh and retry');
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

    const [rows] = await db.query(
      `SELECT id, user_id, parking_lot_id, parking_slot_id, vehicle_id,
              start_time, end_time, total_amount, discount_amount, status,
              qr_code, created_at, updated_at
       FROM bookings WHERE id = ?`,
      [req.params.id]
    );
    res.json({ data: camelizeKeys(rows[0]) });
  })
);

router.get(
  '/reports',
  wrap(async (req, res) => {
    const [revenueByDay] = await db.query(
      `SELECT DATE(paid_at) AS date, SUM(amount) AS revenue, COUNT(*) AS transactions
       FROM payments WHERE status = 'completed'
       GROUP BY DATE(paid_at) ORDER BY date ASC`
    );
    const [bookingsByLot] = await db.query(
      `SELECT l.name AS lotName, COUNT(b.id) AS bookings
       FROM parking_lots l
       LEFT JOIN bookings b ON b.parking_lot_id = l.id
       GROUP BY l.id, l.name ORDER BY bookings DESC`
    );
    const [[paymentSummary]] = await db.query(
      `SELECT COALESCE(SUM(amount), 0) AS totalRevenue
       FROM payments WHERE status = 'completed'`
    );
    const [[bookingSummary]] = await db.query(
      `SELECT COUNT(*) AS totalBookings FROM bookings`
    );
    const [[userSummary]] = await db.query(
      `SELECT COUNT(*) AS activeUsers FROM users WHERE is_active = 1`
    );
    const [[lotSummary]] = await db.query(
      `SELECT COALESCE(SUM(total_slots), 0) AS totalSlots,
              COALESCE(SUM(available_slots), 0) AS availableSlots
       FROM parking_lots WHERE is_active = 1`
    );
    const [[averages]] = await db.query(
      `SELECT COALESCE(AVG(TIMESTAMPDIFF(MINUTE, start_time, end_time)) / 60, 0) AS avgDurationHours,
              COALESCE(AVG(total_amount), 0) AS avgBookingValue
       FROM bookings WHERE status != 'cancelled'`
    );

    const round = (value) => Math.round(value * 1000) / 1000;
    const totalSlots = Number(lotSummary.totalSlots) || 0;
    const availableSlots = Number(lotSummary.availableSlots) || 0;

    res.json({
      data: {
        summary: {
          totalRevenue: Number(paymentSummary.totalRevenue) || 0,
          totalBookings: Number(bookingSummary.totalBookings) || 0,
          activeUsers: Number(userSummary.activeUsers) || 0,
          occupancyRate:
            totalSlots > 0 ? round((totalSlots - availableSlots) / totalSlots) : 0,
          averageBookingDurationHours: round(Number(averages.avgDurationHours) || 0),
          averageBookingValue: round(Number(averages.avgBookingValue) || 0),
        },
        revenueByDay: revenueByDay.map((r) => ({
          date: r.date,
          revenue: Number(r.revenue) || 0,
          transactions: Number(r.transactions) || 0,
        })),
        bookingsByLot: bookingsByLot.map((r) => ({
          lotName: r.lotName,
          bookings: Number(r.bookings) || 0,
        })),
      },
    });
  })
);

router.post(
  '/users',
  wrap(async (req, res) => {
    const { name, email, phone, password, role } = req.body || {};
    if (!name || !email || !password) {
      throw new HttpError(400, 'Name, email and password are required');
    }
    const normalizedEmail = String(email).toLowerCase().trim();

    const [existing] = await db.query(`SELECT id FROM users WHERE email = ?`, [normalizedEmail]);
    if (existing.length) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const id = uuid();
    await db.query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, email_verified)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [id, String(name).trim(), normalizedEmail, phone || null, passwordHash, role || 'user']
    );

    const [rows] = await db.query(
      `SELECT id, name, email, phone, profile_image, role, is_active, created_at, updated_at
       FROM users WHERE id = ?`,
      [id]
    );
    res.status(201).json({ data: camelizeKeys(rows[0]) });
  })
);

function notificationFields(req) {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) {
    throw new HttpError(400, 'Title and message are required');
  }
  if (title.length > 150 || body.length > 2000) {
    throw new HttpError(400, 'Title or message is too long');
  }
  return { title, body };
}

router.get(
  '/notifications',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT campaign_id, title, body, MIN(created_at) AS createdAt,
              COUNT(*) AS recipientCount, SUM(is_read) AS readCount
       FROM notifications
       WHERE campaign_id IS NOT NULL
       GROUP BY campaign_id, title, body
       ORDER BY createdAt DESC`
    );
    res.json({
      data: camelizeKeys(rows).map((row) => ({
        id: row.campaignId,
        title: row.title,
        body: row.body,
        recipientCount: Number(row.recipientCount) || 0,
        readCount: Number(row.readCount) || 0,
        createdAt: row.createdAt,
      })),
    });
  })
);

router.post(
  '/notifications',
  wrap(async (req, res) => {
    const { title, body } = notificationFields(req);
    const campaignId = uuid();

    const [result] = await db.query(
      `INSERT INTO notifications (id, user_id, type, title, body, campaign_id)
       SELECT UUID(), id, 'system', ?, ?, ?
       FROM users WHERE is_active = 1`,
      [title, body, campaignId]
    );
    const push = await pushToAllActiveUsers(db, { title, body, type: 'system' });
    res.status(201).json({
      message: 'Notification sent to active users',
      data: { id: campaignId },
      recipientCount: result.affectedRows,
      push,
    });
  })
);

router.put(
  '/notifications/:id',
  wrap(async (req, res) => {
    const { title, body } = notificationFields(req);
    const [result] = await db.query(
      `UPDATE notifications SET title = ?, body = ? WHERE campaign_id = ?`,
      [title, body, req.params.id]
    );
    if (!result.affectedRows) {
      throw new HttpError(404, 'Announcement not found');
    }
    res.json({ message: 'Announcement updated', recipientCount: result.affectedRows });
  })
);

router.delete(
  '/notifications/:id',
  wrap(async (req, res) => {
    const [result] = await db.query(
      `DELETE FROM notifications WHERE campaign_id = ?`,
      [req.params.id]
    );
    if (!result.affectedRows) {
      throw new HttpError(404, 'Announcement not found');
    }
    res.json({ message: 'Announcement deleted', recipientCount: result.affectedRows });
  })
);

const OFFER_ADMIN_FIELDS = `
  id, code, title, description, discount_type, discount_value,
  min_amount, max_discount, parking_lot_id, usage_limit, used_count,
  valid_from, valid_until, is_active, created_at
`;

const OFFER_COLUMNS = {
  code: 'code',
  title: 'title',
  description: 'description',
  discountType: 'discount_type',
  discountValue: 'discount_value',
  minAmount: 'min_amount',
  maxDiscount: 'max_discount',
  parkingLotId: 'parking_lot_id',
  usageLimit: 'usage_limit',
  validFrom: 'valid_from',
  validUntil: 'valid_until',
  isActive: 'is_active',
};

function buildOfferValues(body, partial = false) {
  const values = {};
  for (const [key, column] of Object.entries(OFFER_COLUMNS)) {
    if (!body || !(key in body)) continue;
    let value = body[key];

    if (key === 'discountType') {
      value = String(value).toLowerCase();
      if (value !== 'percentage' && value !== 'fixed') {
        throw new HttpError(400, 'discountType must be percentage or fixed');
      }
    }
    if (key === 'discountValue') {
      value = Number(value);
      if (!Number.isFinite(value) || value <= 0) {
        throw new HttpError(400, 'discountValue must be a positive number');
      }
    }
    if (['minAmount', 'maxDiscount', 'usageLimit'].includes(key) &&
        value !== null && value !== '') {
      value = Number(value);
      if (!Number.isFinite(value) || value < 0) {
        throw new HttpError(400, `${key} must be a non-negative number`);
      }
    }
    if (key === 'isActive') value = value ? 1 : 0;
    if (value === '') value = null;
    if (key === 'code') value = normalizeCode(value);
    values[column] = value;
  }

  if (!partial) {
    if (!values.code || !values.title || values.discount_value === undefined) {
      throw new HttpError(400, 'code, title and discountValue are required');
    }
  }
  return values;
}

router.get(
  '/offers',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT ${OFFER_ADMIN_FIELDS} FROM offers ORDER BY created_at DESC`
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.post(
  '/offers',
  wrap(async (req, res) => {
    const values = buildOfferValues(req.body);
    const [existing] = await db.query(`SELECT id FROM offers WHERE code = ?`, [values.code]);
    if (existing.length) {
      throw new HttpError(409, 'An offer with this code already exists');
    }
    const id = uuid();
    const columns = ['id', ...Object.keys(values)];
    const params = [id, ...Object.values(values)];
    await db.query(
      `INSERT INTO offers (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
      params
    );
    const [created] = await db.query(
      `SELECT ${OFFER_ADMIN_FIELDS} FROM offers WHERE id = ?`,
      [id]
    );
    res.status(201).json({ data: camelizeKeys(created[0]) });
  })
);

router.put(
  '/offers/:id',
  wrap(async (req, res) => {
    const values = buildOfferValues(req.body, true);
    const columns = Object.keys(values);
    if (!columns.length) {
      throw new HttpError(400, 'No offer fields were provided');
    }
    const [existing] = await db.query(`SELECT id FROM offers WHERE id = ?`, [req.params.id]);
    if (!existing.length) throw new HttpError(404, 'Offer not found');
    if (values.code) {
      const [duplicate] = await db.query(
        `SELECT id FROM offers WHERE code = ? AND id <> ?`,
        [values.code, req.params.id]
      );
      if (duplicate.length) throw new HttpError(409, 'An offer with this code already exists');
    }

    await db.query(
      `UPDATE offers SET ${columns.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`,
      [...Object.values(values), req.params.id]
    );
    const [updated] = await db.query(
      `SELECT ${OFFER_ADMIN_FIELDS} FROM offers WHERE id = ?`,
      [req.params.id]
    );
    res.json({ data: camelizeKeys(updated[0]) });
  })
);

router.delete(
  '/offers/:id',
  wrap(async (req, res) => {
    const [result] = await db.query(`DELETE FROM offers WHERE id = ?`, [req.params.id]);
    if (!result.affectedRows) throw new HttpError(404, 'Offer not found');
    res.json({ message: 'Offer deleted' });
  })
);

module.exports = router;