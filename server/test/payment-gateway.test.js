const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Module = require('module');

function stubModule(request, exports) {
  const filename = require.resolve(request);
  const module = new Module(filename);
  module.filename = filename;
  module.loaded = true;
  module.exports = exports;
  require.cache[filename] = module;
}

function createFakeDb() {
  const state = {
    bookings: [{
      id: 'booking-1',
      user_id: 'u1',
      total_amount: 20,
      status: 'confirmed',
    }],
    payments: [],
    notifications: [],
  };

  const query = async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();

    if (text.startsWith('SELECT id, user_id, total_amount, status FROM bookings')) {
      const booking = state.bookings.find((row) => row.id === params[0]);
      return [booking ? [booking] : [], []];
    }
    if (text.startsWith('SELECT DISTINCT push_token FROM users')) {
      return [[], []];
    }
    if (text.startsWith('SELECT id FROM payments WHERE booking_id')) {
      const existing = state.payments.find((row) => row.booking_id === params[0] &&
        ['completed', 'pending'].includes(row.status));
      return [existing ? [{ id: existing.id }] : [], []];
    }
    if (text.startsWith('INSERT INTO payments')) {
      const row = {
        id: params[0],
        booking_id: params[1],
        user_id: params[2],
        amount: params[3],
        method: params[4],
        transaction_id: params[5],
        gateway_response: params[6],
        status: 'pending',
      };
      state.payments.push(row);
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('UPDATE payments SET status = ?, transaction_id')) {
      const payment = state.payments.find((row) => row.id === params[3]);
      if (payment) {
        payment.status = params[0];
        payment.transaction_id = params[1] || payment.transaction_id;
      }
      return [{ affectedRows: payment ? 1 : 0 }, []];
    }
    if (text.startsWith('UPDATE payments SET status =')) {
      const payment = state.payments.find((row) => row.id === params[0]);
      if (payment) payment.status = 'refunded';
      return [{ affectedRows: payment ? 1 : 0 }, []];
    }
    if (text.startsWith('SELECT') && text.includes('FROM payments WHERE id = ?')) {
      const payment = state.payments.find((row) => row.id === params[0] &&
        (params.length === 1 || row.user_id === params[1]));
      return [payment ? [payment] : [], []];
    }
    if (text.startsWith('INSERT INTO notifications')) {
      state.notifications.push({ id: params[0], userId: params[1] });
      return [{ affectedRows: 1 }, []];
    }

    throw new Error(`Unexpected SQL in fake db: ${text}`);
  };

  return { state, query };
}

test('checkout, webhook and refund are wired end to end', async (t) => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  process.env.APP_BASE_URL = 'http://localhost:3000';

  const db = createFakeDb();
  stubModule('../src/db', db);
  stubModule('../src/middleware/auth', {
    requireAuth(req, res, next) {
      req.user = {
        id: req.headers['x-user-id'] || 'u1',
        role: req.headers['x-user-role'] || 'user',
      };
      next();
    },
    hashToken: () => '',
  });
  stubModule('../src/config/stripe', {
    checkout: {
      sessions: {
        async create(params) {
          return {
            id: 'cs_test',
            url: 'https://checkout.stripe.com/c/pay/cs_test',
            metadata: params.metadata,
          };
        },
        async retrieve() {
          return { payment_intent: 'pi_test' };
        },
      },
    },
    webhooks: {
      constructEvent(raw, signature) {
        if (signature !== 'valid') throw new Error('bad signature');
        return JSON.parse(raw.toString());
      },
    },
    refunds: {
      async create() {
        return { id: 're_test' };
      },
    },
  });

  const { errorHandler } = require('../src/middleware/errorHandler');
  const router = require('../src/routes/payments');
  const app = express();
  app.use('/api/v1/payments/webhook', express.raw({ type: '*/*' }));
  app.use(express.json());
  app.use('/api/v1/payments', router);
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/v1/payments`;

  const postJson = async (path, body, headers = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  const checkout = await postJson('/checkout', {
    bookingId: 'booking-1',
    method: 'credit_card',
  });
  assert.equal(checkout.status, 201);
  assert.ok(checkout.body.data.checkoutUrl.startsWith('https://checkout.stripe.com/'));
  assert.equal(db.state.payments.length, 1);
  assert.equal(db.state.payments[0].status, 'pending');

  const duplicate = await postJson('/checkout', {
    bookingId: 'booking-1',
    method: 'credit_card',
  });
  assert.equal(duplicate.status, 409);

  const paymentId = checkout.body.data.paymentId;
  const badSignature = await fetch(`${base}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': 'bad' },
    body: JSON.stringify({ type: 'checkout.session.completed' }),
  });
  assert.equal(badSignature.status, 400);

  const webhook = await fetch(`${base}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': 'valid' },
    body: JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test',
          payment_intent: 'pi_test',
          metadata: { paymentId },
        },
      },
    }),
  });
  assert.equal(webhook.status, 200);
  assert.equal(db.state.payments[0].status, 'completed');
  assert.equal(db.state.payments[0].transaction_id, 'pi_test');

  const forbiddenRefund = await postJson(`/${paymentId}/refund`, {});
  assert.equal(forbiddenRefund.status, 403);

  const refund = await postJson(`/${paymentId}/refund`, {}, {
    'x-user-role': 'admin',
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.body.data.status, 'refunded');
  assert.equal(refund.body.refundId, 're_test');
});
