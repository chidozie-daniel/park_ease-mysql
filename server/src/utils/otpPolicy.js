const COOLDOWN_SECONDS = 60;

/**
 * Development codes must never be part of a normal API response. They are
 * available only when a developer explicitly opts in locally and the email
 * provider is stubbed (so the code was not actually delivered).
 */
function devOtpFields(emailResult, code) {
  if (process.env.NODE_ENV === 'production') return {};
  if (process.env.ALLOW_DEV_OTP !== 'true') return {};
  if (!emailResult || !emailResult.stub) return {};
  return { devOtp: code };
}

/** True when an OTP was created less than COOLDOWN_SECONDS ago. */
function isWithinCooldown(lastCreatedAt, now = new Date()) {
  if (!lastCreatedAt) return false;
  const created = lastCreatedAt instanceof Date
    ? lastCreatedAt
    : new Date(lastCreatedAt);
  if (Number.isNaN(created.getTime())) return false;
  return now.getTime() - created.getTime() < COOLDOWN_SECONDS * 1000;
}

/** Verification can be relaxed for local development only. */
function requiresEmailVerification() {
  return process.env.REQUIRE_EMAIL_VERIFICATION !== 'false';
}

/**
 * Pure login decision so it can be tested without a database.
 * Returns null when the credentials may be used, otherwise a reason code.
 */
function loginBlockReason(user, requireVerification = requiresEmailVerification()) {
  if (!user || !user.is_active) return 'invalid_credentials';
  if (requireVerification && !user.email_verified) return 'email_not_verified';
  return null;
}

module.exports = {
  COOLDOWN_SECONDS,
  devOtpFields,
  isWithinCooldown,
  loginBlockReason,
  requiresEmailVerification,
};
