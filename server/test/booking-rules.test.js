const test = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateBookingAmount,
  validateBookingWindow,
} = require('../src/utils/bookingRules');

const NOW = new Date('2026-11-29T12:00:00Z').getTime();

test('booking windows reject past, inverted and oversized bookings', () => {
  assert.equal(
    validateBookingWindow('2026-11-29T11:00:00Z', '2026-11-29T12:00:00Z', NOW),
    'Start time cannot be in the past'
  );
  assert.equal(
    validateBookingWindow('2026-11-29T13:00:00Z', '2026-11-29T12:30:00Z', NOW),
    'End time must be after start time'
  );
  assert.equal(
    validateBookingWindow('not-a-date', '2026-11-29T13:00:00Z', NOW),
    'Invalid start or end time'
  );
  assert.equal(
    validateBookingWindow('2026-11-29T12:00:00Z', '2026-11-29T12:05:00Z', NOW),
    'Bookings must be at least 15 minutes long'
  );
  assert.equal(
    validateBookingWindow('2026-11-29T12:00:00Z', '2026-11-30T13:00:00Z', NOW),
    'Bookings cannot exceed 24 hours'
  );
  assert.equal(
    validateBookingWindow('2026-11-29T12:30:00Z', '2026-11-29T14:00:00Z', NOW),
    null
  );
});

test('amount is calculated server-side with multiplier and cap', () => {
  assert.equal(calculateBookingAmount({ hours: 2, hourlyRate: 3.5 }), 7);
  assert.equal(
    calculateBookingAmount({ hours: 2, hourlyRate: 3.5, priceMultiplier: 1.5 }),
    10.5
  );
  assert.equal(
    calculateBookingAmount({ hours: 25, hourlyRate: 3.5, dailyRate: 25 }),
    50
  );
  assert.equal(
    calculateBookingAmount({
      hours: 2,
      hourlyRate: 3.5,
      priceMultiplier: 1.5,
      discountAmount: 2.5,
    }),
    8
  );
  assert.equal(
    calculateBookingAmount({ hours: 2, hourlyRate: 3.5, discountAmount: 100 }),
    0,
    'discounts must never produce a negative total'
  );
});
