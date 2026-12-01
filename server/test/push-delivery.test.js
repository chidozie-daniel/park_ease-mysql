const test = require('node:test');
const assert = require('node:assert/strict');

const { deliverPush } = require('../src/config/push');
const {
  pushToAllActiveUsers,
  pushToUsers,
  tokensFromRows,
} = require('../src/utils/pushDelivery');

async function withEnv(values, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) previous[key] = process.env[key];
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function fakeFetch(t, handler) {
  const original = global.fetch;
  global.fetch = handler;
  t.after(() => {
    global.fetch = original;
  });
}

function fakeDb(rows) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      return [rows, []];
    },
  };
}

test('push tokens are deduplicated and empties are dropped', () => {
  assert.deepEqual(tokensFromRows([
    { push_token: 'token-a' },
    { push_token: 'token-a' },
    { push_token: '' },
    { push_token: null },
    { push_token: ' token-b ' },
  ]), ['token-a', ' token-b ']);
});

test('push is skipped safely when no token or key is configured', async (t) => {
  fakeFetch(t, async () => {
    throw new Error('fetch should not be called');
  });

  assert.deepEqual(
    await deliverPush({ tokens: [], title: 'Hello', body: 'World' }),
    { delivered: 0, failed: 0, stub: true }
  );

  const warn = console.warn;
  console.warn = () => {};
  t.after(() => {
    console.warn = warn;
  });
  await withEnv({ FCM_SERVER_KEY: undefined }, async () => {
    const result = await deliverPush({ tokens: ['token-a'], title: 'Hello', body: 'World' });
    assert.equal(result.stub, true);
    assert.equal(result.failed, 1);
  });
});

test('configured FCM receives the notification payload', async (t) => {
  let request;
  fakeFetch(t, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      async json() {
        return { success: 2, failure: 1 };
      },
    };
  });

  await withEnv({ FCM_SERVER_KEY: 'server-key' }, async () => {
    const result = await deliverPush({
      tokens: ['token-a', 'token-b', 'token-c'],
      title: 'Booking confirmed',
      body: 'Your spot is ready',
      type: 'booking',
    });
    assert.deepEqual(result, { delivered: 2, failed: 1, stub: false });
  });

  assert.equal(request.url, 'https://fcm.googleapis.com/fcm/send');
  assert.equal(request.options.headers.Authorization, 'key=server-key');
  assert.deepEqual(JSON.parse(request.options.body), {
    registration_ids: ['token-a', 'token-b', 'token-c'],
    notification: { title: 'Booking confirmed', body: 'Your spot is ready' },
    data: { type: 'booking' },
  });
});

test('pushToUsers uses a targeted query and survives gateway failures', async (t) => {
  const db = fakeDb([{ push_token: 'token-a' }, { push_token: 'token-a' }]);
  fakeFetch(t, async () => ({ ok: false, status: 503 }));

  const error = console.error;
  console.error = () => {};
  t.after(() => {
    console.error = error;
  });

  await withEnv({ FCM_SERVER_KEY: 'server-key' }, async () => {
    const result = await pushToUsers(db, ['u1', 'u2'], {
      title: 'Refunded',
      body: 'Payment refunded',
    });
    assert.equal(result.delivered, 0);
    assert.match(result.error, /503/);
  });

  assert.match(db.calls[0].sql, /WHERE id IN \(\?, \?\)/);
  assert.deepEqual(db.calls[0].params, ['u1', 'u2']);
});

test('pushToAllActiveUsers broadcasts with deduplicated tokens', async (t) => {
  const db = fakeDb([{ push_token: 'token-a' }, { push_token: 'token-a' }]);
  let payload;
  fakeFetch(t, async (url, options) => {
    payload = JSON.parse(options.body);
    return { ok: true, async json() { return { success: 1, failure: 0 }; } };
  });

  await withEnv({ FCM_SERVER_KEY: 'server-key' }, async () => {
    const result = await pushToAllActiveUsers(db, { title: 'News', body: 'Hello' });
    assert.equal(result.delivered, 1);
  });

  assert.match(db.calls[0].sql, /is_active = 1/);
  assert.deepEqual(payload.registration_ids, ['token-a']);
});
