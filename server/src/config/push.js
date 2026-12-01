const FCM_URL = 'https://fcm.googleapis.com/fcm/send';

function pushConfigured() {
  return Boolean(process.env.FCM_SERVER_KEY);
}

/**
 * Sends a push message through Firebase Cloud Messaging. When no server key
 * is configured we log instead of failing the request; in-app notifications
 * are always stored regardless of push delivery.
 */
async function deliverPush({ tokens, title, body, type = 'system' }) {
  if (!tokens.length) return { delivered: 0, failed: 0, stub: true };
  if (!pushConfigured()) {
    console.warn(
      `[push-stub] ${tokens.length} token(s) would receive "${title}" (FCM_SERVER_KEY missing)`
    );
    return { delivered: 0, failed: tokens.length, stub: true };
  }

  const response = await fetch(FCM_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `key=${process.env.FCM_SERVER_KEY}`,
    },
    body: JSON.stringify({
      registration_ids: tokens,
      notification: { title, body },
      data: { type },
    }),
  });

  if (!response.ok) {
    throw new Error(`FCM request failed with status ${response.status}`);
  }

  const result = await response.json();
  return {
    delivered: Number(result.success) || 0,
    failed: Number(result.failure) || 0,
    stub: false,
  };
}

module.exports = { FCM_URL, deliverPush, pushConfigured };
