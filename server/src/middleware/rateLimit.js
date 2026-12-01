const { HttpError } = require('../errors');

const buckets = new Map();

/**
 * Small in-process fixed-window limiter. This protects a single server
 * instance; a multi-instance deployment should replace it with a shared
 * store such as Redis.
 */
function rateLimit({ windowMs = 15 * 60 * 1000, max = 20, prefix = 'global' } = {}) {
  return function limiter(req, res, next) {
    const key = `${prefix}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      return next(new HttpError(429, 'Too many requests. Please try again later.'));
    }
    return next();
  };
}

function resetRateLimits() {
  buckets.clear();
}

const authLimiter = rateLimit({ max: 60, windowMs: 15 * 60 * 1000, prefix: 'auth' });
const loginLimiter = rateLimit({ max: 10, windowMs: 15 * 60 * 1000, prefix: 'login' });
const otpLimiter = rateLimit({ max: 10, windowMs: 15 * 60 * 1000, prefix: 'otp' });

module.exports = {
  authLimiter,
  loginLimiter,
  otpLimiter,
  rateLimit,
  resetRateLimits,
};
