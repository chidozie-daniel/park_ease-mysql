const PLACEHOLDER_SECRETS = new Set([
  'change-me-to-a-long-random-string',
  'changeme',
  'secret',
  'your-secret-key',
]);

/** Origins permitted to call the API from a browser. */
function allowedOrigins() {
  const origins = (process.env.CLIENT_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (process.env.APP_BASE_URL) origins.push(process.env.APP_BASE_URL.trim());

  if (process.env.NODE_ENV !== 'production') {
    origins.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }

  return new Set(origins);
}

// Development is opened from the same machine, another browser tab on the
// LAN, or a phone using the machine's LAN IP. All of those are safe to allow
// in development; production still uses the explicit allow-list only.
const LOCAL_DEV_ORIGIN = new RegExp(
  '^http://(?:' +
    'localhost|127\\.0\\.0\\.1|' +
    '10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|' +
    '192\\.168\\.\\d{1,3}\\.\\d{1,3}|' +
    '172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}' +
  ')(?::\\d+)?$'
);

/** Strict in production; any local dev host/port is allowed otherwise. */
function isOriginAllowed(origin) {
  if (!origin) return true; // mobile apps, curl, server-to-server
  if (allowedOrigins().has(origin)) return true;
  return process.env.NODE_ENV !== 'production' &&
    LOCAL_DEV_ORIGIN.test(origin);
}

/**
 * Fail fast on configuration that would be unsafe in production. Kept as a
 * pure function so it can be unit tested without starting the server.
 * Returns an array of problems (empty when configuration is acceptable).
 */
function configProblems() {
  const problems = [];
  const secret = process.env.JWT_SECRET || '';
  const production = process.env.NODE_ENV === 'production';

  if (!secret) {
    problems.push('JWT_SECRET is not set');
  } else if (PLACEHOLDER_SECRETS.has(secret)) {
    problems.push('JWT_SECRET is still a placeholder value');
  } else if (production && secret.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters in production');
  }

  if (production && !process.env.SMTP_HOST &&
      process.env.ALLOW_STUB_EMAIL !== 'true') {
    problems.push('SMTP_HOST must be configured in production');
  }

  return problems;
}

function assertSecureConfig() {
  const problems = configProblems();
  if (problems.length) {
    throw new Error(`Insecure server configuration: ${problems.join('; ')}`);
  }
}

module.exports = {
  allowedOrigins,
  isOriginAllowed,
  assertSecureConfig,
  configProblems,
};
