const test = require('node:test');
const assert = require('node:assert/strict');

const {
  resolvePaymentOutcome,
  validatePaymentRequest,
} = require('../src/utils/paymentRules');

test('payments require a positive amount, valid state and gateway token', () => {
  const booking = { total_amount: 12.5, status: 'confirmed' };

  assert.equal(validatePaymentRequest({ booking, method: 'cash' }), null);
  assert.equal(
    validatePaymentRequest({ booking, method: 'credit_card' }),
    'A gateway token is required for credit_card'
  );
  assert.equal(
    validatePaymentRequest({ booking, method: 'credit_card', gatewayToken: 'pm_1' }),
    null
  );
  assert.equal(
    validatePaymentRequest({ booking: { ...booking, total_amount: 0 }, method: 'cash' }),
    'This booking has no payable amount'
  );
  assert.equal(
    validatePaymentRequest({ booking: { ...booking, status: 'cancelled' }, method: 'cash' }),
    'Cannot pay for a cancelled booking'
  );
});

test('failed gateway intents are never recorded as completed', () => {
  const outcome = resolvePaymentOutcome({
    method: 'credit_card',
    gatewayToken: 'pm_1',
    stripeAvailable: true,
    gatewayError: 'Card declined',
    paymentId: 'pay-1',
  });
  assert.equal(outcome.status, 'failed');
  assert.equal(outcome.transactionId, null);

  const requiresAction = resolvePaymentOutcome({
    method: 'credit_card',
    gatewayToken: 'pm_1',
    stripeAvailable: true,
    intent: { id: 'pi_1', status: 'requires_action', payment_method: 'pm_1' },
    paymentId: 'pay-2',
  });
  assert.equal(requiresAction.status, 'pending');

  const succeeded = resolvePaymentOutcome({
    method: 'credit_card',
    gatewayToken: 'pm_1',
    stripeAvailable: true,
    intent: { id: 'pi_2', status: 'succeeded', payment_method: 'pm_1' },
    paymentId: 'pay-3',
  });
  assert.equal(succeeded.status, 'completed');
  assert.equal(succeeded.transactionId, 'pi_2');
});

test('mock and cash payments stay pending', () => {
  const cash = resolvePaymentOutcome({
    method: 'cash',
    paymentId: 'pay-4',
  });
  assert.equal(cash.status, 'pending');
  assert.equal(cash.transactionId, 'cash_pay-4');

  const mock = resolvePaymentOutcome({
    method: 'upi',
    gatewayToken: 'token',
    stripeAvailable: false,
    allowMockPayments: true,
    paymentId: 'pay-5',
  });
  assert.equal(mock.status, 'pending');
  assert.equal(mock.transactionId, 'mock_pay-5');
});
