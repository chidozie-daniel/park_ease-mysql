const express = require('express');

const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');
const { camelizeKeys } = require('../utils/camelize');
const { uuid, wrap } = require('../utils/helpers');
const stripe = require('../config/stripe');
const {
  resolvePaymentOutcome,
  validatePaymentRequest,
} = require('../utils/paymentRules');
const { paymentUpdateForEvent } = require('../utils/paymentWebhook');
const { pushToUsers } = require('../utils/pushDelivery');

const router = express.Router();

const PAYMENT_FIELDS = `
  id, booking_id, user_id, amount, method, status,
  transaction_id, paid_at, gateway_response, created_at
`;

const STRIPE_CURRENCY = process.env.CURRENCY_CODE || 'ngn';

const METHOD_MAP = {
  credit_card: 'credit_card',
  debit_card: 'debit_card',
  upi: 'upi',
  wallet: 'wallet',
  net_banking: 'net_banking',
  cash: 'cash',
};

function toDbMethod(method) {
  const key = String(method || '');
  return METHOD_MAP[key] || null;
}

async function getOwnedPayment(id, userId) {
  const [rows] = await db.query(
    `SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

async function assertNoActivePayment(bookingId) {
  const [existing] = await db.query(
    `SELECT id FROM payments
     WHERE booking_id = ? AND status IN ('completed', 'pending') LIMIT 1`,
    [bookingId]
  );
  if (existing.length) {
    throw new HttpError(409, 'A payment already exists for this booking');
  }
}

router.post(
  '/checkout',
  requireAuth,
  wrap(async (req, res) => {
    if (!stripe) {
      throw new HttpError(503, 'Payment gateway is not configured');
    }

    const { bookingId, method } = req.body || {};
    const dbMethod = toDbMethod(method);
    if (!bookingId || !dbMethod || dbMethod === 'cash') {
      throw new HttpError(400, 'bookingId and an online payment method are required');
    }

    const [bookingRows] = await db.query(
      `SELECT id, user_id, total_amount, status FROM bookings WHERE id = ?`,
      [bookingId]
    );
    const booking = bookingRows[0];
    if (!booking) throw new HttpError(404, 'Booking not found');
    if (booking.user_id !== req.user.id) {
      throw new HttpError(403, 'You can only pay for your own bookings');
    }
    const validationError = validatePaymentRequest({
      booking,
      method: dbMethod,
      gatewayToken: 'checkout',
    });
    if (validationError) throw new HttpError(400, validationError);

    await assertNoActivePayment(bookingId);

    const paymentId = uuid();
    const baseUrl = process.env.APP_BASE_URL || 'http://localhost:3000';
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: STRIPE_CURRENCY,
          product_data: { name: 'Park Ease booking' },
          unit_amount: Math.round(Number(booking.total_amount) * 100),
        },
        quantity: 1,
      }],
      success_url: `${baseUrl}/payment-success?paymentId=${paymentId}`,
      cancel_url: `${baseUrl}/payment-cancel?paymentId=${paymentId}`,
      metadata: { bookingId, paymentId, userId: req.user.id },
      payment_intent_data: { metadata: { bookingId, paymentId } },
    });

    await db.query(
      `INSERT INTO payments
         (id, booking_id, user_id, amount, method, status, transaction_id, gateway_response)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        paymentId,
        bookingId,
        req.user.id,
        Number(booking.total_amount),
        dbMethod,
        session.id,
        JSON.stringify({ checkoutSessionId: session.id }),
      ]
    );

    res.status(201).json({
      data: { paymentId, checkoutUrl: session.url, status: 'pending' },
    });
  })
);

router.post(
  '/webhook',
  wrap(async (req, res) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripe || !secret) {
      throw new HttpError(503, 'Stripe webhook is not configured');
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers['stripe-signature'],
        secret
      );
    } catch (error) {
      throw new HttpError(400, `Invalid webhook signature: ${error.message}`);
    }

    const update = paymentUpdateForEvent(event);
    if (update) {
      const [existing] = await db.query(
        `SELECT user_id, amount, status FROM payments WHERE id = ?`,
        [update.paymentId]
      );
      const previous = existing[0];
      await db.query(
        `UPDATE payments
         SET status = ?,
             transaction_id = COALESCE(?, transaction_id),
             paid_at = CASE WHEN ? = 'completed' THEN NOW() ELSE paid_at END
         WHERE id = ?`,
        [update.status, update.transactionId, update.status, update.paymentId]
      );

      // Stripe retries events; only notify when the status actually changes.
      if (previous && previous.status !== update.status) {
        const title = `Payment ${update.status}`;
        const body = `Your payment of ${Number(previous.amount).toFixed(2)} is now ${update.status}.`;
        await db.query(
          `INSERT INTO notifications (id, user_id, type, title, body)
           VALUES (?, ?, 'payment', ?, ?)`,
          [uuid(), previous.user_id, title, body]
        );
        await pushToUsers(db, [previous.user_id], { title, body, type: 'payment' });
      }
    }

    res.json({ received: true });
  })
);

router.post(
  '/',
  requireAuth,
  wrap(async (req, res) => {
    const { bookingId, method, gatewayToken } = req.body || {};

    // The amount is always derived from the booking, never from the request
    // body. Trusting a client-supplied amount lets anyone pay 0.01 for a
    // 200.00 booking.
    if (!bookingId || !method) {
      throw new HttpError(400, 'bookingId and method are required');
    }
    const dbMethod = toDbMethod(method);
    if (!dbMethod) {
      throw new HttpError(400, 'Invalid payment method');
    }

    const [bookingRows] = await db.query(
      `SELECT id, user_id, total_amount, status FROM bookings WHERE id = ?`,
      [bookingId]
    );
    const booking = bookingRows[0];
    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }
    if (booking.user_id !== req.user.id) {
      throw new HttpError(403, 'You can only pay for your own bookings');
    }
    const validationError = validatePaymentRequest({
      booking,
      method: dbMethod,
      gatewayToken,
    });
    if (validationError) {
      throw new HttpError(400, validationError);
    }
    if (gatewayToken && !stripe) {
      throw new HttpError(503, 'Payment gateway is not configured');
    }

    await assertNoActivePayment(bookingId);

    const amount = Number(booking.total_amount);
    const paymentId = uuid();
    let intent = null;
    let gatewayError = null;

    if (gatewayToken && stripe) {
      try {
        intent = await stripe.paymentIntents.create({
          amount: Math.round(amount * 100),
          currency: STRIPE_CURRENCY,
          payment_method: gatewayToken,
          confirm: true,
          metadata: { bookingId, paymentId },
        });
      } catch (e) {
        gatewayError = e.message;
      }
    }

    const outcome = resolvePaymentOutcome({
      method: dbMethod,
      gatewayToken,
      stripeAvailable: Boolean(stripe),
      allowMockPayments: process.env.ALLOW_MOCK_PAYMENTS === 'true' &&
        process.env.NODE_ENV !== 'production',
      intent,
      gatewayError,
      paymentId,
    });
    const { status, transactionId, gatewayResponse } = outcome;

    await db.query(
      `INSERT INTO payments
         (id, booking_id, user_id, amount, method, status, transaction_id, paid_at, gateway_response)
       VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END, ?)`,
      [
        paymentId,
        bookingId,
        req.user.id,
        amount,
        dbMethod,
        status,
        transactionId,
        status,
        gatewayResponse ? JSON.stringify(gatewayResponse) : null,
      ]
    );

    await db.query(
      `INSERT INTO notifications (id, user_id, type, title, body)
       VALUES (?, ?, 'payment', 'Payment ${status}', ?)`,
      [uuid(), req.user.id, `Your payment of ${amount.toFixed(2)} was ${status}.`]
    );
    await pushToUsers(db, [req.user.id], {
      title: `Payment ${status}`,
      body: `Your payment of ${amount.toFixed(2)} was ${status}.`,
      type: 'payment',
    });

    const [created] = await db.query(
      `SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`,
      [paymentId]
    );
    res.status(201).json({ data: camelizeKeys(created[0]) });
  })
);

router.get(
  '/history',
  requireAuth,
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT ${PAYMENT_FIELDS} FROM payments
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
    const payment = await getOwnedPayment(req.params.id, req.user.id);
    if (!payment) {
      throw new HttpError(404, 'Payment not found');
    }
    res.json({ data: camelizeKeys(payment) });
  })
);

router.post(
  '/:id/refund',
  requireAuth,
  requireAdmin,
  wrap(async (req, res) => {
    if (!stripe) {
      throw new HttpError(503, 'Payment gateway is not configured');
    }

    const [rows] = await db.query(
      `SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`,
      [req.params.id]
    );
    const payment = rows[0];
    if (!payment) throw new HttpError(404, 'Payment not found');
    if (payment.status !== 'completed') {
      throw new HttpError(409, 'Only completed payments can be refunded');
    }
    if (!payment.transaction_id) {
      throw new HttpError(409, 'Payment has no gateway transaction to refund');
    }

    let paymentIntentId = payment.transaction_id;
    if (paymentIntentId.startsWith('cs_')) {
      const session = await stripe.checkout.sessions.retrieve(paymentIntentId);
      paymentIntentId = session.payment_intent;
    }
    if (!paymentIntentId) {
      throw new HttpError(409, 'Payment intent is not available yet');
    }

    const refund = await stripe.refunds.create({ payment_intent: paymentIntentId });
    await db.query(`UPDATE payments SET status = 'refunded' WHERE id = ?`, [payment.id]);
    await db.query(
      `INSERT INTO notifications (id, user_id, type, title, body)
       VALUES (?, ?, 'payment', 'Payment refunded', ?)`,
      [uuid(), payment.user_id, `Refund ${refund.id} has been processed.`]
    );
    await pushToUsers(db, [payment.user_id], {
      title: 'Payment refunded',
      body: `Refund ${refund.id} has been processed.`,
      type: 'payment',
    });

    const [updated] = await db.query(
      `SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`,
      [payment.id]
    );
    res.json({ data: camelizeKeys(updated[0]), refundId: refund.id });
  })
);

module.exports = router;