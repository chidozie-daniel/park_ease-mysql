const test = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateOfferDiscount,
  normalizeCode,
  validateOffer,
} = require('../src/utils/offerRules');

const NOW = new Date('2026-11-29T12:00:00Z');

test('offer codes are normalized', () => {
  assert.equal(normalizeCode('  welcome15 '), 'WELCOME15');
  assert.equal(normalizeCode(undefined), '');
});

test('offer validation checks status, dates, usage, lot and spend', () => {
  const offer = {
    is_active: 1,
    valid_from: '2026-11-01 00:00:00',
    valid_until: '2026-12-01 00:00:00',
    usage_limit: 5,
    used_count: 4,
    parking_lot_id: 'lot-1',
    min_amount: 10,
  };

  assert.equal(validateOffer(null, { amount: 20, now: NOW }), 'Offer code not found');
  assert.equal(
    validateOffer(offer, { amount: 20, parkingLotId: 'lot-2', now: NOW }),
    'This offer is not valid for this parking lot'
  );
  assert.equal(
    validateOffer(offer, { amount: 5, parkingLotId: 'lot-1', now: NOW }),
    'Minimum spend of 10.00 is required for this offer'
  );
  assert.equal(
    validateOffer(offer, { amount: 20, parkingLotId: 'lot-1', now: NOW }),
    null
  );

  assert.equal(
    validateOffer({ ...offer, used_count: 5 }, { amount: 20, now: NOW }),
    'This offer has reached its usage limit'
  );
  assert.equal(
    validateOffer({ ...offer, is_active: 0 }, { amount: 20, now: NOW }),
    'This offer is no longer active'
  );
  assert.equal(
    validateOffer({ ...offer, valid_until: '2026-11-20 00:00:00' },
      { amount: 20, now: NOW }),
    'This offer has expired'
  );
  assert.equal(
    validateOffer(offer, { now: NOW }),
    null,
    'code-only checks skip amount rules'
  );
});

test('discounts are capped and never exceed the booking amount', () => {
  assert.equal(
    calculateOfferDiscount({ discount_type: 'percentage', discount_value: 20 }, 50),
    10
  );
  assert.equal(
    calculateOfferDiscount({
      discount_type: 'percentage',
      discount_value: 20,
      max_discount: 5,
    }, 50),
    5
  );
  assert.equal(
    calculateOfferDiscount({ discount_type: 'fixed', discount_value: 8 }, 5),
    5
  );
});
