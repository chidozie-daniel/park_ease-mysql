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
  assertSecureConfig,
  configProblems,
};
