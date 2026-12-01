const test = require('node:test');
const assert = require('node:assert/strict');

const { paymentUpdateForEvent } = require('../src/utils/paymentWebhook');

function event(type, object) {
  return { type, data: { object } };
}

test('Stripe success events mark a payment completed', () => {
  const update = paymentUpdateForEvent(event('checkout.session.completed', {
    id: 'cs_1',
    payment_intent: 'pi_1',
    metadata: { paymentId: 'pay-1' },
  }));
  assert.deepEqual(update, {
    paymentId: 'pay-1',
    status: 'completed',
    transactionId: 'pi_1',
  });
});

test('expired and failed events mark a payment failed', () => {
  const expired = paymentUpdateForEvent(event('checkout.session.expired', {
    id: 'cs_2',
    metadata: { paymentId: 'pay-2' },
  }));
  assert.equal(expired.status, 'failed');
  assert.equal(expired.transactionId, 'cs_2');

  const failed = paymentUpdateForEvent(event('payment_intent.payment_failed', {
    id: 'pi_2',
    metadata: { paymentId: 'pay-3' },
  }));
  assert.equal(failed.status, 'failed');
});

test('refund events mark a payment refunded', () => {
  const update = paymentUpdateForEvent(event('charge.refunded', {
    id: 'ch_1',
    payment_intent: 'pi_3',
    metadata: { paymentId: 'pay-4' },
  }));
  assert.equal(update.status, 'refunded');
  assert.equal(update.transactionId, 'pi_3');
});

test('unrelated events and events without a payment id are ignored', () => {
  assert.equal(paymentUpdateForEvent(null), null);
  assert.equal(paymentUpdateForEvent(event('customer.created', { id: 'cus_1' })), null);
  assert.equal(paymentUpdateForEvent(event('checkout.session.completed', {
    id: 'cs_3',
  })), null);
});
