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
  const offers = [];
  return {
    offers,
    async query(sql, params = []) {
      const text = sql.replace(/\s+/g, ' ').trim();

      if (text.startsWith('SELECT id FROM offers WHERE code = ?')) {
        const found = offers.find((row) => row.code === params[0] &&
          !(params[1] && row.id === params[1]));
        return [found ? [found] : [], []];
      }
      if (text.startsWith('INSERT INTO offers')) {
        const columns = text.slice(text.indexOf('(') + 1, text.indexOf(')'))
          .split(',').map((value) => value.trim());
        offers.push(Object.fromEntries(columns.map((column, i) => [column, params[i]])));
        return [{ affectedRows: 1 }, []];
      }
      if (text.startsWith('SELECT id FROM offers WHERE id = ?')) {
        const found = offers.find((row) => row.id === params[0]);
        return [found ? [found] : [], []];
      }
      if (text.startsWith('UPDATE offers SET')) {
        const assignment = text.slice(text.indexOf('SET') + 3, text.indexOf('WHERE'));
        const columns = assignment.split(',').map((part) => part.split('=')[0].trim());
        const offer = offers.find((row) => row.id === params[params.length - 1]);
        columns.forEach((column, i) => {
          if (offer) offer[column] = params[i];
        });
        return [{ affectedRows: offer ? 1 : 0 }, []];
      }
      if (text.startsWith('SELECT') && text.includes('FROM offers')) {
        if (text.includes('WHERE id = ?')) {
          const found = offers.find((row) => row.id === params[0]);
          return [found ? [found] : [], []];
        }
        return [[...offers], []];
      }
      if (text.startsWith('DELETE FROM offers')) {
        const index = offers.findIndex((row) => row.id === params[0]);
        if (index >= 0) offers.splice(index, 1);
        return [{ affectedRows: index >= 0 ? 1 : 0 }, []];
      }

      throw new Error(`Unexpected SQL in fake db: ${text}`);
    },
  };
}

test('admin offer CRUD validates input and manages codes', async (t) => {
  const db = createFakeDb();
  stubModule('../src/db', db);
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

  const base = `http://127.0.0.1:${server.address().port}/admin/offers`;
  const request = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const invalid = await request('POST', '', {
    code: 'bad',
    title: 'Bad',
    discountType: 'magic',
    discountValue: 10,
  });
  assert.equal(invalid.status, 400);

  const created = await request('POST', '', {
    code: 'weekend10',
    title: 'Weekend special',
    discountType: 'percentage',
    discountValue: 10,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.code, 'WEEKEND10');
  const id = created.body.data.id;

  const duplicate = await request('POST', '', {
    code: 'weekend10',
    title: 'Duplicate',
    discountValue: 10,
  });
  assert.equal(duplicate.status, 409);

  const listed = await request('GET', '');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.data.length, 1);

  const updated = await request('PUT', `/${id}`, { discountValue: 25, isActive: false });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.discountValue, 25);
  assert.equal(updated.body.data.isActive, false);

  const deleted = await request('DELETE', `/${id}`);
  assert.equal(deleted.status, 200);
  assert.equal(db.offers.length, 0);
});
