const test = require('node:test');
const assert = require('node:assert/strict');

const {
  devOtpFields,
  isWithinCooldown,
  loginBlockReason,
  requiresEmailVerification,
} = require('../src/utils/otpPolicy');

test('devOtp is omitted by default even when email is stubbed', () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    ALLOW_DEV_OTP: process.env.ALLOW_DEV_OTP,
  };
  delete process.env.ALLOW_DEV_OTP;
  process.env.NODE_ENV = 'development';

  try {
    assert.deepEqual(devOtpFields({ stub: true }, '123456'), {});
  } finally {
    restore('NODE_ENV', previous.NODE_ENV);
    restore('ALLOW_DEV_OTP', previous.ALLOW_DEV_OTP);
  }
});

test('devOtp is available only with an explicit local opt-in and a stubbed email', () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    ALLOW_DEV_OTP: process.env.ALLOW_DEV_OTP,
  };
  process.env.NODE_ENV = 'development';
  process.env.ALLOW_DEV_OTP = 'true';

  try {
    assert.deepEqual(devOtpFields({ stub: true }, '123456'), {
      devOtp: '123456',
    });
    assert.deepEqual(devOtpFields({ stub: false }, '123456'), {});
    assert.deepEqual(devOtpFields(null, '123456'), {});

    process.env.NODE_ENV = 'production';
    assert.deepEqual(devOtpFields({ stub: true }, '123456'), {});
  } finally {
    restore('NODE_ENV', previous.NODE_ENV);
    restore('ALLOW_DEV_OTP', previous.ALLOW_DEV_OTP);
  }
});

test('OTP resend cooldown is enforced for 60 seconds', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  assert.equal(isWithinCooldown(new Date('2026-11-29T11:59:30Z'), now), true);
  assert.equal(isWithinCooldown(new Date('2026-11-29T11:58:59Z'), now), false);
  assert.equal(isWithinCooldown(null, now), false);
  assert.equal(isWithinCooldown('not-a-date', now), false);
});

test('login is blocked until the email is verified', () => {
  assert.equal(
    loginBlockReason({ is_active: 1, email_verified: 0 }, true),
    'email_not_verified'
  );
  assert.equal(
    loginBlockReason({ is_active: 1, email_verified: 1 }, true),
    null
  );
  assert.equal(
    loginBlockReason({ is_active: 0, email_verified: 1 }, true),
    'invalid_credentials'
  );
  assert.equal(loginBlockReason(null, true), 'invalid_credentials');
  assert.equal(
    loginBlockReason({ is_active: 1, email_verified: 0 }, false),
    null,
    'local override must only apply when explicitly disabled'
  );
});

test('email verification is required unless explicitly disabled', () => {
  const previous = process.env.REQUIRE_EMAIL_VERIFICATION;
  try {
    delete process.env.REQUIRE_EMAIL_VERIFICATION;
    assert.equal(requiresEmailVerification(), true);
    process.env.REQUIRE_EMAIL_VERIFICATION = 'false';
    assert.equal(requiresEmailVerification(), false);
  } finally {
    restore('REQUIRE_EMAIL_VERIFICATION', previous);
  }
});

function restore(name, value) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
