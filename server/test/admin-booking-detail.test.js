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

const detailRow = {
  id: 'b1',
  user_id: 'u1',
  parking_lot_id: 'l1',
  parking_slot_id: 's1',
  vehicle_id: 'v1',
  start_time: '2026-11-30 10:00:00',
  end_time: '2026-11-30 12:00:00',
  total_amount: 9.5,
  discount_amount: 0.5,
  status: 'confirmed',
  qr_code: 'hash',
  created_at: '2026-11-29 09:00:00',
  updated_at: null,
  user_name: 'Ada',
  user_email: 'ada@example.com',
  user_phone: '+123',
  lot_name: 'Central Lot',
  lot_address: '1 Main St',
  lot_hourly_rate: 5,
  slot_number: 'A-12',
  slot_type: 'ev',
  price_multiplier: 1,
  license_plate: 'ABC123',
  brand: 'Toyota',
  model: 'Prius',
  color: 'Blue',
  payment_id: 'p1',
  payment_amount: 9.5,
  payment_method: 'credit_card',
  payment_status: 'completed',
  transaction_id: 'txn_1',
};

test('admin booking detail returns joined context and 404 for unknown ids', async (t) => {
  stubModule('../src/db', {
    async query(sql, params = []) {
      assert.match(sql, /LEFT JOIN vehicles/);
      assert.match(sql, /LEFT JOIN payments/);
      assert.equal(params.length, 1);
      return [params[0] === 'b1' ? [detailRow] : [], []];
    },
  });
  stubModule('../src/middleware/auth', {
    requireAuth(req, res, next) {
      req.user = { id: 'admin-1', role: 'admin' };
      next();
    },
    hashToken: () => '',
  });
  stubModule('../src/middleware/admin', {
    requireAdmin(req, res, next) {
      next();
    },
  });
  stubModule('../src/utils/pushDelivery', {
    pushToAllActiveUsers: async () => ({ sent: 0 }),
  });

  const { errorHandler } = require('../src/middleware/errorHandler');
  const router = require('../src/routes/admin');
  const app = express();
  app.use(express.json());
  app.use('/admin', router);
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const base = `http://127.0.0.1:${server.address().port}/admin/bookings`;

  const response = await fetch(`${base}/b1`);
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.userName, 'Ada');
  assert.equal(data.lotName, 'Central Lot');
  assert.equal(data.slotNumber, 'A-12');
  assert.equal(data.licensePlate, 'ABC123');
  assert.equal(data.paymentStatus, 'completed');
  assert.equal(data.discountAmount, 0.5);

  const missing = await fetch(`${base}/missing`);
  assert.equal(missing.status, 404);
});
