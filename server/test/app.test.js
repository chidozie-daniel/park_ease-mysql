const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'development';
process.env.CLIENT_ORIGINS = 'http://localhost:5173';
process.env.APP_BASE_URL = 'http://localhost:3000';

const app = require('../src/app');

test('health endpoint works and CORS rejects unknown browser origins', async (t) => {
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}/health`;

  const health = await fetch(url);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'park-ease-api' });

  // Requests with no Origin header (native apps, curl) are not CORS-checked.
  const noOrigin = await fetch(url);
  assert.equal(noOrigin.status, 200);

  const allowed = await fetch(url, { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(allowed.status, 200);
  assert.equal(
    allowed.headers.get('access-control-allow-origin'),
    'http://localhost:5173'
  );

  const denied = await fetch(url, { headers: { Origin: 'https://evil.example.com' } });
  assert.equal(denied.status, 403);
});
