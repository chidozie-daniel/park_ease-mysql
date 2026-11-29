const TOKEN_METHODS = new Set(['credit_card', 'debit_card', 'upi', 'wallet', 'net_banking']);

/** Pure validation for a payment request. Returns an error message or null. */
function validatePaymentRequest({ booking, method, gatewayToken }) {
  if (!booking) return 'Booking not found';
  if (booking.status === 'cancelled') return 'Cannot pay for a cancelled booking';

  const amount = Number(booking.total_amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'This booking has no payable amount';
  }

  if (TOKEN_METHODS.has(method) && !gatewayToken) {
    return `A gateway token is required for ${method}`;
  }
  return null;
}

/**
 * Turns a gateway result into a stored payment outcome. Kept pure so failed
 * intents cannot accidentally be recorded as completed.
 */
function resolvePaymentOutcome({
  method,
  gatewayToken,
  stripeAvailable,
  allowMockPayments = false,
  intent = null,
  gatewayError = null,
  paymentId,
}) {
  if (gatewayError) {
    return {
      status: 'failed',
      transactionId: null,
      gatewayResponse: { error: gatewayError, paymentId },
    };
  }

  if (gatewayToken && stripeAvailable) {
    const status = intent && intent.status === 'succeeded' ? 'completed' : 'pending';
    return {
      status,
      transactionId: intent ? intent.id : null,
      gatewayResponse: {
        status: intent ? intent.status : 'unknown',
        paymentMethod: intent ? intent.payment_method : null,
      },
    };
  }

  if (method === 'cash') {
    return {
      status: 'pending',
      transactionId: `cash_${paymentId}`,
      gatewayResponse: { method: 'cash' },
    };
  }

  if (allowMockPayments) {
    return {
      status: 'pending',
      transactionId: `mock_${paymentId}`,
      gatewayResponse: { mock: true },
    };
  }

  return {
    status: 'pending',
    transactionId: `pending_${paymentId}`,
    gatewayResponse: { gateway: 'not_configured' },
  };
}

module.exports = {
  TOKEN_METHODS,
  resolvePaymentOutcome,
  validatePaymentRequest,
};
