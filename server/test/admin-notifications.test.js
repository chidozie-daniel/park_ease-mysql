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
  const notifications = [];
  const activeUserIds = ['u1', 'u2'];
  return {
    notifications,
    async query(sql, params = []) {
      const text = sql.replace(/\s+/g, ' ').trim();

      if (text.startsWith('SELECT campaign_id, title, body')) {
        const campaigns = new Map();
        notifications.filter((row) => row.campaign_id).forEach((row) => {
          const campaign = campaigns.get(row.campaign_id) || {
            campaign_id: row.campaign_id,
            title: row.title,
            body: row.body,
            createdAt: row.created_at,
            recipientCount: 0,
            readCount: 0,
          };
          campaign.recipientCount += 1;
          campaign.readCount += row.is_read;
          campaigns.set(row.campaign_id, campaign);
        });
        return [[...campaigns.values()], []];
      }
      if (text.startsWith('INSERT INTO notifications')) {
        activeUserIds.forEach((userId) => {
          notifications.push({
            id: `n-${notifications.length}`,
            user_id: userId,
            type: 'system',
            title: params[0],
            body: params[1],
            campaign_id: params[2],
            is_read: 0,
            created_at: '2026-11-29 12:00:00',
          });
        });
        return [{ affectedRows: activeUserIds.length }, []];
      }
      if (text.startsWith('UPDATE notifications SET title = ?, body = ?')) {
        let affected = 0;
        notifications.forEach((row) => {
          if (row.campaign_id === params[2]) {
            row.title = params[0];
            row.body = params[1];
            affected += 1;
          }
        });
        return [{ affectedRows: affected }, []];
      }
      if (text.startsWith('DELETE FROM notifications')) {
        const before = notifications.length;
        for (let i = notifications.length - 1; i >= 0; i -= 1) {
          if (notifications[i].campaign_id === params[0]) {
            notifications.splice(i, 1);
          }
        }
        return [{ affectedRows: before - notifications.length }, []];
      }

      throw new Error(`Unexpected SQL in fake db: ${text}`);
    },
  };
}

test('admin announcements can be sent, listed, edited and deleted', async (t) => {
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
  stubModule('../src/utils/pushDelivery', {
    pushToAllActiveUsers: async () => ({ sent: 0, skipped: 2 }),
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

  const base = `http://127.0.0.1:${server.address().port}/admin/notifications`;
  const request = async (method, path, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  };

  const invalid = await request('POST', '', { title: '', body: 'Hello' });
  assert.equal(invalid.status, 400);

  const sent = await request('POST', '', {
    title: 'Maintenance',
    body: 'Lot closed on Sunday',
  });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.recipientCount, 2);
  const id = sent.body.data.id;
  assert.ok(id, 'a campaign id is returned for later management');

  const listed = await request('GET', '');
  assert.equal(listed.status, 200);
  assert.equal(listed.body.data.length, 1);
  assert.equal(listed.body.data[0].title, 'Maintenance');
  assert.equal(listed.body.data[0].recipientCount, 2);
  assert.equal(listed.body.data[0].id, id);

  const updated = await request('PUT', `/${id}`, {
    title: 'Updated maintenance',
    body: 'Lot closed on Monday',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.recipientCount, 2);
  assert.equal(db.notifications[0].title, 'Updated maintenance');

  const missing = await request('PUT', '/does-not-exist', {
    title: 'x',
    body: 'y',
  });
  assert.equal(missing.status, 404);

  const deleted = await request('DELETE', `/${id}`);
  assert.equal(deleted.status, 200);
  assert.equal(db.notifications.length, 0);

  const afterDelete = await request('GET', '');
  assert.equal(afterDelete.body.data.length, 0);
});
