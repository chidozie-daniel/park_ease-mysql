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

const lotRow = {
  id: 'lot-1',
  name: 'Central Lot',
  address: '1 Main St',
  latitude: 6.4,
  longitude: 3.4,
  type: 'indoor',
  total_slots: 20,
  available_slots: 5,
  hourly_rate: 3.5,
  daily_rate: 25,
  description: null,
  amenities: '["CCTV"]',
  status: 'available',
  open_time: null,
  close_time: null,
  image_url: null,
  is_active: 1,
  created_at: '2026-01-01 00:00:00',
  updated_at: null,
};

test('parking responses include server-computed occupancy figures', async (t) => {
  stubModule('../src/db', {
    async query(sql) {
      if (sql.includes('FROM parking_lots WHERE id = ?')) return [[lotRow], []];
      return [[lotRow], []];
    },
  });
  stubModule('../src/middleware/auth', {
    requireAuth(req, res, next) {
      req.user = { id: 'u1' };
      next();
    },
    hashToken: () => '',
  });

  const { errorHandler } = require('../src/middleware/errorHandler');
  const router = require('../src/routes/parking');
  const app = express();
  app.use(express.json());
  app.use('/parking', router);
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const base = `http://127.0.0.1:${server.address().port}/parking`;

  const list = await fetch(`${base}/search`);
  const listBody = await list.json();
  assert.equal(list.status, 200);
  assert.equal(listBody.data[0].occupancyRate, 0.75);
  assert.equal(listBody.data[0].availabilityRate, 0.25);

  const detail = await fetch(`${base}/lots/lot-1`);
  const detailBody = await detail.json();
  assert.equal(detail.status, 200);
  assert.equal(detailBody.data.occupancyRate, 0.75);
  assert.equal(detailBody.data.availabilityRate, 0.25);
});
