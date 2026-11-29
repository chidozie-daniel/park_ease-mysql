const COMPLETED_EVENTS = new Set([
  'checkout.session.completed',
  'payment_intent.succeeded',
]);
const FAILED_EVENTS = new Set([
  'checkout.session.expired',
  'payment_intent.payment_failed',
]);
const REFUNDED_EVENTS = new Set(['charge.refunded']);

/**
 * Converts a Stripe event into the payment row update we want to persist.
 * Returns null for events we do not act on. Kept pure for unit testing.
 */
function paymentUpdateForEvent(event) {
  if (!event || !event.type || !event.data || !event.data.object) return null;

  const object = event.data.object;
  const paymentId = object.metadata && object.metadata.paymentId;
  if (!paymentId) return null;

  const transactionId = object.payment_intent || object.id || null;

  if (COMPLETED_EVENTS.has(event.type)) {
    return { paymentId, status: 'completed', transactionId };
  }
  if (FAILED_EVENTS.has(event.type)) {
    return { paymentId, status: 'failed', transactionId };
  }
  if (REFUNDED_EVENTS.has(event.type)) {
    return { paymentId, status: 'refunded', transactionId };
  }
  return null;
}

module.exports = {
  COMPLETED_EVENTS,
  FAILED_EVENTS,
  REFUNDED_EVENTS,
  paymentUpdateForEvent,
};
