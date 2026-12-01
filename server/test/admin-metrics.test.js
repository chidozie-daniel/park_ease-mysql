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
  return {
    async query(sql) {
      const text = sql.replace(/\s+/g, ' ').trim();

      if (text.includes('SUM(CASE WHEN role')) {
        return [[{ totalUsers: 10, totalAdmins: 1 }], []];
      }
      if (text.includes('SUM(available_slots) AS availableSlots')) {
        return [[{ totalLots: 2, availableSlots: 25, totalSlots: 100 }], []];
      }
      if (text.includes('SUM(CASE WHEN status IN')) {
        return [[{
          totalBookings: 8,
          activeBookings: 3,
          pendingBookings: 1,
          cancelledBookings: 1,
        }], []];
      }
      if (text.includes('SUM(amount), 0) AS totalRevenue')) {
        return [[{ totalRevenue: 500, totalTransactions: 4 }], []];
      }
      if (text.includes('AVG(TIMESTAMPDIFF')) {
        return [[{ avgDurationHours: 1.75, avgBookingValue: 62.5 }], []];
      }
      if (text.includes('GROUP BY DATE(paid_at)')) {
        return [[{ date: '2026-11-29', revenue: 100, transactions: 2 }], []];
      }
      if (text.includes('GROUP BY l.id, l.name')) {
        return [[{ lotName: 'Central Lot', bookings: 5 }], []];
      }
      if (text.includes('AS totalBookings FROM bookings')) {
        return [[{ totalBookings: 8 }], []];
      }
      if (text.includes('AS activeUsers FROM users')) {
        return [[{ activeUsers: 9 }], []];
      }
      if (text.includes('FROM parking_lots WHERE is_active = 1')) {
        return [[{ totalSlots: 100, availableSlots: 25 }], []];
      }

      throw new Error(`Unexpected SQL in fake db: ${text}`);
    },
  };
}

test('admin dashboard and reports expose occupancy and averages', async (t) => {
  stubModule('../src/db', createFakeDb());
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
  const base = `http://127.0.0.1:${server.address().port}/admin`;

  const dashboard = await (await fetch(`${base}/dashboard`)).json();
  assert.equal(dashboard.data.occupancyRate, 0.75);
  assert.equal(dashboard.data.averageBookingDurationHours, 1.75);
  assert.equal(dashboard.data.averageBookingValue, 62.5);

  const reports = await (await fetch(`${base}/reports`)).json();
  assert.equal(reports.data.summary.occupancyRate, 0.75);
  assert.equal(reports.data.summary.averageBookingDurationHours, 1.75);
  assert.equal(reports.data.summary.averageBookingValue, 62.5);
});
