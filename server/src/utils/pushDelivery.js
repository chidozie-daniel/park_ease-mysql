const { deliverPush } = require('../config/push');

function tokensFromRows(rows) {
  const tokens = rows
    .map((row) => row.push_token)
    .filter((token) => typeof token === 'string' && token.trim());
  return [...new Set(tokens)];
}

async function sendToTokens(tokens, payload) {
  if (!tokens.length) return { delivered: 0, failed: 0, stub: true };
  try {
    return await deliverPush({ tokens, ...payload });
  } catch (error) {
    // Push is best-effort: never fail a booking/payment because FCM is down.
    console.error(`[push] delivery failed: ${error.message}`);
    return { delivered: 0, failed: tokens.length, error: error.message };
  }
}

/** Sends a push to specific users who have a stored push token. */
async function pushToUsers(db, userIds, payload) {
  if (!userIds.length) return { delivered: 0, failed: 0, stub: true };
  const placeholders = userIds.map(() => '?').join(', ');
  const [rows] = await db.query(
    `SELECT DISTINCT push_token FROM users
     WHERE id IN (${placeholders})
       AND push_token IS NOT NULL AND push_token <> ''
       AND is_active = 1`,
    userIds
  );
  return sendToTokens(tokensFromRows(rows), payload);
}

/** Sends a push to every active user who has a stored push token. */
async function pushToAllActiveUsers(db, payload) {
  const [rows] = await db.query(
    `SELECT push_token FROM users
     WHERE is_active = 1 AND push_token IS NOT NULL AND push_token <> ''`
  );
  return sendToTokens(tokensFromRows(rows), payload);
}

module.exports = {
  pushToAllActiveUsers,
  pushToUsers,
  sendToTokens,
  tokensFromRows,
};
