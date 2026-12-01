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
  const lots = [];
  let userSearchSql = '';
  return {
    lots,
    get userSearchSql() { return userSearchSql; },
    async query(sql, params = []) {
      const text = sql.replace(/\s+/g, ' ').trim();

      if (text.startsWith('SELECT pl.id') && text.includes('LEFT JOIN users u')) {
        const found = text.includes('WHERE pl.id = ?')
          ? lots.find((row) => row.id === params[0])
          : null;
        return [found ? [found] : [...lots], []];
      }

      if (text.startsWith('INSERT INTO parking_lots')) {
        const columns = text
          .slice(text.indexOf('(') + 1, text.indexOf(')'))
          .split(',')
          .map((value) => value.trim());
        const row = Object.fromEntries(
          columns.map((column, i) => [column, params[i]])
        );
        lots.push({
          ...row,
          owner_name: 'Owner One',
          created_at: new Date().toISOString(),
          updated_at: null,
        });
        return [{ affectedRows: 1 }, []];
      }

      if (text.startsWith('INSERT INTO parking_slots')) {
        return [{ affectedRows: 1 }, []];
      }

      if (text.includes('FROM parking_lots') && text.includes('is_active = 1')) {
        userSearchSql = text;
        return [[...lots], []];
      }

      throw new Error(`Unexpected SQL in fake db: ${text}`);
    },
  };
}

test('admin-created lots record their owner and expose it to users', async (t) => {
  const db = createFakeDb();
  stubModule('../src/db', db);
  stubModule('../src/middleware/auth', {
    requireAuth(req, res, next) {
      req.user = { id: 'admin-1', name: 'Owner One', role: 'admin' };
      next();
    },
    hashToken: () => '',
  });
  stubModule('../src/middleware/admin', {
    requireAdmin(req, res, next) { next(); },
  });

  const { errorHandler } = require('../src/middleware/errorHandler');
  const adminRouter = require('../src/routes/admin');
  const parkingRouter = require('../src/routes/parking');
  const app = express();
  app.use(express.json());
  app.use('/admin', adminRouter);
  app.use('/parking', parkingRouter);
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const created = await request('POST', '/admin/parking-lots', {
    name: 'Owner Lot',
    address: '1 Owner Street',
    latitude: 6.5,
    longitude: 3.4,
    totalSlots: 2,
    hourlyRate: 400,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.ownerId, 'admin-1');
  assert.equal(created.body.data.ownerName, 'Owner One');
  assert.equal(db.lots[0].owner_id, 'admin-1');

  const listed = await request('GET', '/admin/parking-lots');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.data[0].ownerName, 'Owner One');

  const available = await request('GET', '/parking/search');
  assert.equal(available.status, 200);
  assert.equal(available.body.data[0].ownerId, 'admin-1');
  assert.equal(available.body.data[0].ownerName, 'Owner One');
  assert.match(db.userSearchSql, /owner_id/);
  assert.match(db.userSearchSql, /owner_name/);
});
