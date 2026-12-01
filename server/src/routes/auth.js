const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth, hashToken } = require('../middleware/auth');
const { camelizeKeys } = require('../utils/camelize');
const { sendEmail } = require('../utils/email');
const { uuid, generateOtp, wrap } = require('../utils/helpers');
const {
  issueSession,
  revokeRefreshToken,
  rotateSession,
} = require('../utils/sessionTokens');
const {
  devOtpFields,
  isWithinCooldown,
  loginBlockReason,
} = require('../utils/otpPolicy');

const router = express.Router();

const USER_FIELDS = `
  id, name, email, phone, profile_image, role, is_active, email_verified,
  created_at, updated_at
`;

async function findUserByEmail(email) {
  const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE email = ?`, [email]);
  return rows[0] || null;
}

async function createOtp(email, purpose, code) {
  await db.query(
    `INSERT INTO otps (id, email, purpose, code, expires_at)
     VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
    [uuid(), email, purpose, code]
  );
}

async function isValidOtp(email, purpose, code) {
  const [rows] = await db.query(
    `SELECT id FROM otps
     WHERE email = ? AND purpose = ? AND code = ? AND used = 0 AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [email, purpose, code]
  );
  if (!rows.length) return null;
  const id = rows[0].id;
  await db.query(`UPDATE otps SET used = 1 WHERE id = ?`, [id]);
  return id;
}

async function latestOtpDate(email, purpose) {
  const [rows] = await db.query(
    `SELECT created_at FROM otps
     WHERE email = ? AND purpose = ?
     ORDER BY created_at DESC LIMIT 1`,
    [email, purpose]
  );
  return rows.length ? rows[0].created_at : null;
}

async function sendVerificationCode(email, purpose) {
  if (isWithinCooldown(await latestOtpDate(email, purpose))) {
    throw new HttpError(429, 'Please wait 60 seconds before requesting another code');
  }

  const code = generateOtp();
  await createOtp(email, purpose, code);
  const subject = purpose === 'password_reset'
    ? 'Your Park Ease password reset code'
    : 'Your Park Ease verification code';
  const emailResult = await sendEmail(
    email,
    subject,
    `<p>Your code is <b>${code}</b>. It expires in 15 minutes.</p>`
  );
  return devOtpFields(emailResult, code);
}

router.post(
  '/register',
  wrap(async (req, res) => {
    const { name, email, phone, password } = req.body || {};

    if (!name || !email || !password) {
      throw new HttpError(400, 'Name, email and password are required');
    }
    if (String(password).length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }
    const normalizedEmail = String(email).toLowerCase().trim();

    const existing = await findUserByEmail(normalizedEmail);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const userRow = {
      id: uuid(),
      name: String(name).trim(),
      email: normalizedEmail,
      phone: phone ? String(phone).trim() : null,
      password_hash: passwordHash,
    };

    await db.query(
      `INSERT INTO users (id, name, email, phone, password_hash)
       VALUES (?, ?, ?, ?, ?)`,
      [userRow.id, userRow.name, userRow.email, userRow.phone, userRow.password_hash]
    );

    await db.query(
      `INSERT INTO notifications (id, user_id, type, title, body)
       VALUES (?, ?, 'system', 'Welcome to Park Ease!', ?)`,
      [uuid(), userRow.id, 'Explore parking spots near you and book instantly.']
    );

    const otpExtras = await sendVerificationCode(normalizedEmail, 'register');

    res.status(201).json({
      message: 'Registration successful. Verify your email to continue.',
      email: normalizedEmail,
      requiresVerification: true,
      ...otpExtras,
    });
  })
);

router.post(
  '/login',
  wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      throw new HttpError(400, 'Email and password are required');
    }

    const [rows] = await db.query(
      `SELECT ${USER_FIELDS} FROM users WHERE email = ?`,
      [String(email).toLowerCase().trim()]
    );
    const row = rows[0];
    if (!row) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const [hashRows] = await db.query(
      `SELECT password_hash FROM users WHERE id = ?`,
      [row.id]
    );
    const valid = await bcrypt.compare(String(password), hashRows[0].password_hash);
    if (!valid) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const blockReason = loginBlockReason(row);
    if (blockReason) {
      throw new HttpError(
        403,
        'Please verify your email before signing in.',
        { requiresVerification: blockReason === 'email_not_verified' }
      );
    }

    const session = await issueSession(row);
    res.json({ ...session, user: camelizeKeys(row) });
  })
);

router.post(
  '/refresh',
  wrap(async (req, res) => {
    const rotated = await rotateSession(req.body?.refreshToken);
    if (!rotated) {
      throw new HttpError(401, 'Invalid or expired refresh token');
    }
    const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [
      rotated.userId,
    ]);
    if (!rows.length || !rows[0].is_active) {
      throw new HttpError(401, 'Invalid or expired session');
    }
    res.json({
      token: rotated.token,
      refreshToken: rotated.refreshToken,
      user: camelizeKeys(rows[0]),
    });
  })
);

router.get(
  '/me',
  requireAuth,
  wrap(async (req, res) => {
    const [rows] = await db.query(`SELECT ${USER_FIELDS} FROM users WHERE id = ?`, [
      req.user.id,
    ]);
    if (!rows.length || !rows[0].is_active) {
      throw new HttpError(401, 'Invalid or expired session');
    }
    res.json({ user: camelizeKeys(rows[0]) });
  })
);

router.post(
  '/logout',
  requireAuth,
  wrap(async (req, res) => {
    const payload = jwt.decode(req.token);
    const expiresAt = payload && payload.exp
      ? new Date(payload.exp * 1000)
      : null;
    await db.query(
      `INSERT IGNORE INTO revoked_tokens (token_hash, user_id, expires_at)
       VALUES (?, ?, ?)`,
      [hashToken(req.token), req.user.id, expiresAt]
    );
    await revokeRefreshToken(req.body?.refreshToken);
    res.json({ message: 'Logged out successfully' });
  })
);

router.post(
  '/otp',
  wrap(async (req, res) => {
    const { email, otp } = req.body || {};
    if (!email) {
      throw new HttpError(400, 'Email is required');
    }

    if (!otp) {
      const normalizedEmail = String(email).toLowerCase().trim();
      const otpExtras = await sendVerificationCode(normalizedEmail, 'register');
      return res.json({
        message: 'OTP sent successfully',
        ...otpExtras,
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const valid = await isValidOtp(normalizedEmail, 'register', otp);
    if (!valid) {
      throw new HttpError(400, 'Invalid or expired OTP');
    }

    const [users] = await db.query(
      `SELECT ${USER_FIELDS} FROM users WHERE email = ?`,
      [normalizedEmail]
    );
    if (!users.length || !users[0].is_active) {
      throw new HttpError(401, 'Invalid or expired session');
    }

    await db.query(`UPDATE users SET email_verified = 1 WHERE id = ?`, [
      users[0].id,
    ]);
    const verifiedUser = { ...users[0], email_verified: 1 };
    const session = await issueSession(verifiedUser);
    res.json({
      message: 'OTP verified successfully',
      ...session,
      user: camelizeKeys(verifiedUser),
    });
  })
);

router.post(
  '/forgot-password',
  wrap(async (req, res) => {
    const { email } = req.body || {};
    if (!email) {
      throw new HttpError(400, 'Email is required');
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await findUserByEmail(normalizedEmail);

    // Always return the same response so callers cannot enumerate accounts.
    if (user) {
      try {
        await sendVerificationCode(normalizedEmail, 'password_reset');
      } catch (error) {
        if (error.status !== 429) throw error;
      }
    }

    res.json({
      message: 'If an account exists for this email, a reset code has been sent.',
    });
  })
);

router.post(
  '/reset-password',
  wrap(async (req, res) => {
    const { email, otp, newPassword } = req.body || {};
    if (!email || !otp || !newPassword) {
      throw new HttpError(400, 'Email, OTP and new password are required');
    }
    if (String(newPassword).length < 6) {
      throw new HttpError(400, 'Password must be at least 6 characters');
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const valid = await isValidOtp(normalizedEmail, 'password_reset', otp);
    if (!valid) {
      throw new HttpError(400, 'Invalid or expired OTP');
    }

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    const [result] = await db.query(
      `UPDATE users SET password_hash = ? WHERE email = ?`,
      [passwordHash, normalizedEmail]
    );
    if (!result.affectedRows) {
      throw new HttpError(404, 'No account found with this email');
    }

    res.json({ message: 'Password reset successfully' });
  })
);

module.exports = router;