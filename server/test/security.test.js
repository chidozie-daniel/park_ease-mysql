const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const {
  allowedOrigins,
  isOriginAllowed,
  assertSecureConfig,
  configProblems,
} = require('../src/config/security');
const {
  rateLimit,
  resetRateLimits,
} = require('../src/middleware/rateLimit');
const { errorHandler } = require('../src/middleware/errorHandler');

function withEnv(values, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) previous[key] = process.env[key];
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('CORS origins come from configuration, with local defaults in development', () => {
  withEnv({
    NODE_ENV: 'development',
    CLIENT_ORIGINS: 'http://localhost:5173, https://admin.example.com',
    APP_BASE_URL: 'http://localhost:3000',
  }, () => {
    const origins = allowedOrigins();
    assert.equal(origins.has('https://admin.example.com'), true);
    assert.equal(origins.has('http://localhost:5173'), true);
    assert.equal(origins.has('http://localhost:3000'), true);
    assert.equal(origins.has('https://evil.example.com'), false);
  });

  withEnv({
    NODE_ENV: 'production',
    CLIENT_ORIGINS: 'https://app.example.com',
    APP_BASE_URL: 'https://api.example.com',
  }, () => {
    const origins = allowedOrigins();
    assert.equal(origins.has('http://localhost:3000'), false);
    assert.equal(origins.has('https://app.example.com'), true);
  });
});

test('development allows any local port, production does not', () => {
  withEnv({
    NODE_ENV: 'development',
    CLIENT_ORIGINS: '',
    APP_BASE_URL: '',
  }, () => {
    assert.equal(isOriginAllowed('http://localhost:54321'), true);
    assert.equal(isOriginAllowed('http://127.0.0.1:12345'), true);
    assert.equal(isOriginAllowed('http://localhost:3000'), true);
    assert.equal(isOriginAllowed('http://192.168.60.99:54321'), true);
    assert.equal(isOriginAllowed('http://10.0.2.2:8080'), true);
    assert.equal(isOriginAllowed(null), true);
    assert.equal(isOriginAllowed('https://evil.example.com'), false);
    assert.equal(isOriginAllowed('http://8.8.8.8:54321'), false);
  });

  withEnv({
    NODE_ENV: 'production',
    CLIENT_ORIGINS: 'https://app.example.com',
    APP_BASE_URL: '',
  }, () => {
    assert.equal(isOriginAllowed('https://app.example.com'), true);
    assert.equal(isOriginAllowed('http://localhost:54321'), false);
    assert.equal(isOriginAllowed('http://192.168.60.99:54321'), false);
  });
});

test('insecure configuration is rejected', () => {
  withEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'change-me-to-a-long-random-string',
    SMTP_HOST: 'smtp.example.com',
  }, () => {
    assert.deepEqual(configProblems(), [
      'JWT_SECRET is still a placeholder value',
    ]);
    assert.throws(() => assertSecureConfig(), /JWT_SECRET/);
  });

  withEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'short',
    SMTP_HOST: '',
    ALLOW_STUB_EMAIL: undefined,
  }, () => {
    const problems = configProblems();
    assert.ok(problems.includes('JWT_SECRET must be at least 32 characters in production'));
    assert.ok(problems.includes('SMTP_HOST must be configured in production'));
  });

  withEnv({
    NODE_ENV: 'production',
    JWT_SECRET: 'x'.repeat(64),
    SMTP_HOST: 'smtp.example.com',
  }, () => {
    assert.deepEqual(configProblems(), []);
    assert.doesNotThrow(() => assertSecureConfig());
  });
});

test('rate limiter blocks requests above the configured limit', async (t) => {
  resetRateLimits();
  const app = express();
  app.use(rateLimit({ max: 2, windowMs: 60_000, prefix: 'test' }));
  app.get('/', (req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  const server = app.listen(0);
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    resetRateLimits();
  });

  const url = `http://127.0.0.1:${server.address().port}/`;
  const statuses = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url);
    statuses.push(response.status);
    if (attempt === 1) {
      assert.equal(response.headers.get('x-ratelimit-remaining'), '0');
    }
  }
  assert.deepEqual(statuses, [200, 200, 429]);
});
