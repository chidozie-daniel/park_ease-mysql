const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const db = require('../db');
const { hashToken } = require('../middleware/auth');
const { uuid } = require('./helpers');

const DEFAULT_REFRESH_TTL_DAYS = 30;

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
  );
}

function refreshTtlMs() {
  const configured = Number(
    process.env.REFRESH_TOKEN_TTL_DAYS || DEFAULT_REFRESH_TTL_DAYS
  );
  const days =
    Number.isFinite(configured) && configured > 0
      ? configured
      : DEFAULT_REFRESH_TTL_DAYS;
  return days * 24 * 60 * 60 * 1000;
}

/** Issues an access token and a stored, hashed refresh token. */
async function issueSession(user) {
  const token = signAccessToken(user);
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + refreshTtlMs());
  await db.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?)`,
    [uuid(), user.id, hashToken(refreshToken), expiresAt]
  );
  return { token, refreshToken };
}

/**
 * Consumes a refresh token and issues a new pair. The consumed token is
 * immediately revoked so a stolen token cannot be replayed.
 */
async function rotateSession(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) return null;

  const [rows] = await db.query(
    `SELECT rt.id AS token_id, u.id, u.role, u.is_active
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = ? AND rt.revoked = 0 AND rt.expires_at > NOW()`,
    [hashToken(refreshToken)]
  );
  const row = rows[0];
  if (!row || !row.is_active) return null;

  await db.query(`UPDATE refresh_tokens SET revoked = 1 WHERE id = ?`, [row.token_id]);
  const session = await issueSession({ id: row.id, role: row.role });
  return { ...session, userId: row.id };
}

async function revokeRefreshToken(refreshToken) {
  if (typeof refreshToken !== 'string' || !refreshToken) return;
  await db.query(`UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?`, [
    hashToken(refreshToken),
  ]);
}

module.exports = {
  issueSession,
  revokeRefreshToken,
  rotateSession,
  signAccessToken,
};
