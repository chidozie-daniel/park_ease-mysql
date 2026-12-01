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

test('admin broadcast stores notifications and delivers push to active tokens', async (t) => {
  const previousKey = process.env.FCM_SERVER_KEY;
  const previousFetch = global.fetch;
  const realFetch = global.fetch;
  process.env.FCM_SERVER_KEY = 'server-key';

  const activeUsers = [
    { id: 'u1', push_token: 'token-a' },
    { id: 'u2', push_token: 'token-b' },
    { id: 'u3', push_token: null },
  ];
  const db = {
    async query(sql, params = []) {
      const text = sql.replace(/\s+/g, ' ').trim();
      if (text.startsWith('INSERT INTO notifications')) {
        return [{ affectedRows: activeUsers.length }, []];
      }
      if (text.startsWith('SELECT push_token FROM users')) {
        return [activeUsers, []];
      }
      throw new Error(`Unexpected SQL in fake db: ${text}`);
    },
  };

  let pushRequest;
  global.fetch = async (url, options) => {
    pushRequest = { url, body: JSON.parse(options.body) };
    return { ok: true, async json() { return { success: 2, failure: 0 }; } };
  };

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
    if (previousKey === undefined) delete process.env.FCM_SERVER_KEY;
    else process.env.FCM_SERVER_KEY = previousKey;
    global.fetch = previousFetch;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const base = `http://127.0.0.1:${server.address().port}/admin/notifications`;
  const post = async (body) => {
    const response = await realFetch(base, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  const invalid = await post({ title: '', body: 'Hello' });
  assert.equal(invalid.status, 400);

  const sent = await post({ title: 'Parking update', body: 'New spaces available' });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.recipientCount, 3);
  assert.deepEqual(sent.body.push, { delivered: 2, failed: 0, stub: false });
  assert.equal(pushRequest.url, 'https://fcm.googleapis.com/fcm/send');
  assert.deepEqual(pushRequest.body.registration_ids, ['token-a', 'token-b']);
  assert.equal(pushRequest.body.notification.title, 'Parking update');
});
