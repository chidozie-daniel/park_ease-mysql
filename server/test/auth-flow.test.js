const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const bcrypt = require('bcryptjs');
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
    users: [],
    otps: [],
    notifications: [],
    refreshTokens: [],
  };

  const query = async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();

    if (text.startsWith('SELECT') && text.includes('FROM users WHERE email = ?')) {
      return [state.users.filter((row) => row.email === params[0]), []];
    }
    if (text.startsWith('SELECT') && text.includes('FROM users WHERE id = ?')) {
      const fields = text.slice(text.indexOf('SELECT') + 6, text.indexOf('FROM')).trim();
      return [state.users
        .filter((row) => row.id === params[0])
        .map((row) => pick(row, fields)), []];
    }
    if (text.startsWith('INSERT INTO users')) {
      const columns = between(text, '(', ')').split(',').map((value) => value.trim());
      const row = Object.fromEntries(columns.map((column, index) => [column, params[index]]));
      // Emulate the column defaults declared in schema.sql.
      if (row.email_verified === undefined) row.email_verified = 0;
      if (row.is_active === undefined) row.is_active = 1;
      state.users.push(row);
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('INSERT INTO notifications')) {
      state.notifications.push({ id: params[0], userId: params[1] });
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('INSERT INTO otps')) {
      state.otps.push({
        id: params[0],
        email: params[1],
        purpose: params[2],
        code: params[3],
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        createdAt: new Date(),
        used: 0,
      });
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('SELECT created_at FROM otps')) {
      const matches = state.otps
        .filter((row) => row.email === params[0] && row.purpose === params[1])
        .sort((a, b) => b.createdAt - a.createdAt);
      return [matches.length ? [{ created_at: matches[0].createdAt }] : [], []];
    }
    if (text.startsWith('SELECT id FROM otps')) {
      const matches = state.otps.filter((row) =>
        row.email === params[0] &&
        row.purpose === params[1] &&
        row.code === String(params[2]) &&
        !row.used &&
        row.expiresAt > new Date()
      );
      return [matches.length ? [{ id: matches[0].id }] : [], []];
    }
    if (text.startsWith('UPDATE otps SET used = 1')) {
      const otp = state.otps.find((row) => row.id === params[0]);
      if (otp) otp.used = 1;
      return [{ affectedRows: otp ? 1 : 0 }, []];
    }
    if (text.startsWith('UPDATE users SET email_verified = 1')) {
      const user = state.users.find((row) => row.id === params[0]);
      if (user) user.email_verified = 1;
      return [{ affectedRows: user ? 1 : 0 }, []];
    }
    if (text.startsWith('UPDATE users SET password_hash')) {
      const user = state.users.find((row) => row.email === params[1]);
      if (user) user.password_hash = params[0];
      return [{ affectedRows: user ? 1 : 0 }, []];
    }
    if (text.startsWith('SELECT token_hash FROM revoked_tokens')) return [[], []];
    if (text.startsWith('INSERT IGNORE INTO revoked_tokens')) return [{ affectedRows: 1 }, []];
    if (text.startsWith('INSERT INTO refresh_tokens')) {
      state.refreshTokens.push({
        id: params[0],
        user_id: params[1],
        token_hash: params[2],
        revoked: 0,
        expiresAt: new Date(params[3]),
      });
      return [{ affectedRows: 1 }, []];
    }
    if (text.includes('FROM refresh_tokens rt JOIN users')) {
      const row = state.refreshTokens.find((token) =>
        token.token_hash === params[0] && !token.revoked && token.expiresAt > new Date()
      );
      if (!row) return [[], []];
      const user = state.users.find((item) => item.id === row.user_id);
      return [user ? [{
        token_id: row.id,
        id: user.id,
        role: user.role,
        is_active: user.is_active,
      }] : [], []];
    }
    if (text.startsWith('UPDATE refresh_tokens SET revoked = 1 WHERE id = ?')) {
      const token = state.refreshTokens.find((item) => item.id === params[0]);
      if (token) token.revoked = 1;
      return [{ affectedRows: token ? 1 : 0 }, []];
    }
    if (text.startsWith('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?')) {
      const token = state.refreshTokens.find((item) => item.token_hash === params[0]);
      if (token) token.revoked = 1;
      return [{ affectedRows: token ? 1 : 0 }, []];
    }

    throw new Error(`Unexpected SQL in fake db: ${text}`);
  };

  return { query, state };
}

function pick(row, fields) {
  return Object.fromEntries(
    fields.split(',').map((field) => field.trim()).map((field) => [field, row[field]])
  );
}

function between(value, open, close) {
  const start = value.indexOf(open);
  const end = value.indexOf(close, start + 1);
  return value.slice(start + 1, end);
}

test('email verification flow', async (t) => {
  const previousEnv = { ...process.env };
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'development';
  delete process.env.ALLOW_DEV_OTP;
  process.env.REQUIRE_EMAIL_VERIFICATION = 'true';

  const db = createFakeDb();
  stubModule('../src/db', db);
  stubModule('../src/utils/email', { sendEmail: async () => ({ stub: true }) });

  const { errorHandler } = require('../src/middleware/errorHandler');
  const router = require('../src/routes/auth');
  const app = express();
  app.use(express.json());
  app.use('/auth', router);
  app.use(errorHandler);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/auth`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(previousEnv)) {
      if (process.env[key] !== value) process.env[key] = value;
    }
    for (const key of Object.keys(process.env)) {
      if (!(key in previousEnv)) delete process.env[key];
    }
  });

  const post = async (path, body, token) => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };

  const registered = await post('/register', {
    name: 'Test User',
    email: 'verify-me@example.com',
    password: 'Password@123',
  });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.requiresVerification, true);
  assert.equal(registered.body.devOtp, undefined, 'OTP must not leak into the API response');
  assert.equal(db.state.users[0].email_verified, 0);
  assert.equal(db.state.otps.length, 1);

  const blockedLogin = await post('/login', {
    email: 'verify-me@example.com',
    password: 'Password@123',
  });
  assert.equal(blockedLogin.status, 403);
  assert.equal(blockedLogin.body.requiresVerification, true);

  const tooSoon = await post('/otp', { email: 'verify-me@example.com' });
  assert.equal(tooSoon.status, 429, 'resend cooldown must be enforced');
  assert.equal(db.state.otps.length, 1);

  const code = db.state.otps[0].code;
  const verified = await post('/otp', {
    email: 'verify-me@example.com',
    otp: code,
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.user.emailVerified, 1);
  assert.ok(verified.body.token);
  assert.equal(db.state.users[0].email_verified, 1);

  const allowedLogin = await post('/login', {
    email: 'verify-me@example.com',
    password: 'Password@123',
  });
  assert.equal(allowedLogin.status, 200);
  assert.ok(allowedLogin.body.token);
  assert.ok(allowedLogin.body.refreshToken, 'login issues a refresh token');

  const refreshed = await post('/refresh', {
    refreshToken: allowedLogin.body.refreshToken,
  });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.body.token);
  assert.ok(refreshed.body.refreshToken);
  assert.notEqual(
    refreshed.body.refreshToken,
    allowedLogin.body.refreshToken,
    'the refresh token is rotated'
  );
  assert.equal(db.state.refreshTokens[db.state.refreshTokens.length - 2].revoked, 1);

  const replayed = await post('/refresh', {
    refreshToken: allowedLogin.body.refreshToken,
  });
  assert.equal(replayed.status, 401, 'a consumed refresh token cannot be replayed');

  const badRefresh = await post('/refresh', { refreshToken: 'not-a-token' });
  assert.equal(badRefresh.status, 401);

  const loggedOut = await post(
    '/logout',
    { refreshToken: refreshed.body.refreshToken },
    refreshed.body.token
  );
  assert.equal(loggedOut.status, 200);
  assert.equal(
    db.state.refreshTokens[db.state.refreshTokens.length - 1].revoked,
    1,
    'logout revokes the active refresh token'
  );

  const wrongOtp = await post('/otp', {
    email: 'verify-me@example.com',
    otp: '000000',
  });
  assert.equal(wrongOtp.status, 400, 'a used or wrong code must be rejected');

  const unknownEmail = await post('/forgot-password', { email: 'nobody@example.com' });
  const knownEmail = await post('/forgot-password', { email: 'verify-me@example.com' });
  assert.equal(unknownEmail.status, knownEmail.status);
  assert.deepEqual(unknownEmail.body, knownEmail.body);
  assert.equal(knownEmail.body.devOtp, undefined);
});

test('forgot-password never returns a code, even with dev opt-in', async (t) => {
  const previousEnv = { ...process.env };
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'development';
  process.env.ALLOW_DEV_OTP = 'true';

  const db = createFakeDb();
  const passwordHash = await bcrypt.hash('Password@123', 10);
  db.state.users.push({
    id: 'user-1',
    name: 'Reset User',
    email: 'reset@example.com',
    phone: null,
    password_hash: passwordHash,
    role: 'user',
    is_active: 1,
    email_verified: 1,
  });

  stubModule('../src/db', db);
  stubModule('../src/utils/email', { sendEmail: async () => ({ stub: true }) });

  const { errorHandler } = require('../src/middleware/errorHandler');
  delete require.cache[require.resolve('../src/routes/auth')];
  const router = require('../src/routes/auth');
  const app = express();
  app.use(express.json());
  app.use('/auth', router);
  app.use(errorHandler);
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/auth`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    for (const [key, value] of Object.entries(previousEnv)) {
      if (process.env[key] !== value) process.env[key] = value;
    }
    for (const key of Object.keys(process.env)) {
      if (!(key in previousEnv)) delete process.env[key];
    }
  });

  const response = await fetch(`${base}/forgot-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'reset@example.com' }),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.devOtp, undefined, 'forgot-password must never return a code');
});
