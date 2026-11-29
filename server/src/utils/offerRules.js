function normalizeCode(code) {
  return String(code || '').trim().toUpperCase();
}

/** Pure validation for an offer. Returns an error message or null. */
function validateOffer(offer, { amount, parkingLotId, now = new Date() } = {}) {
  if (!offer) return 'Offer code not found';
  if (!offer.is_active) return 'This offer is no longer active';

  const current = now instanceof Date ? now : new Date(now);
  if (offer.valid_from && new Date(offer.valid_from) > current) {
    return 'This offer is not active yet';
  }
  if (offer.valid_until && new Date(offer.valid_until) < current) {
    return 'This offer has expired';
  }
  if (offer.usage_limit != null && Number(offer.used_count) >= Number(offer.usage_limit)) {
    return 'This offer has reached its usage limit';
  }
  if (offer.parking_lot_id && parkingLotId && offer.parking_lot_id !== parkingLotId) {
    return 'This offer is not valid for this parking lot';
  }

  // A code-only check (used by the booking form) skips amount-based rules;
  // the final booking still validates against the real calculated total.
  if (amount != null) {
    const total = Number(amount);
    if (!Number.isFinite(total) || total <= 0) {
      return 'Offer requires a payable booking amount';
    }
    const minimum = Number(offer.min_amount) || 0;
    if (total < minimum) {
      return `Minimum spend of ${minimum.toFixed(2)} is required for this offer`;
    }
  }
  return null;
}

/** Calculates the discount entirely on the server, capped at the offer limits. */
function calculateOfferDiscount(offer, amount) {
  const value = Number(offer.discount_value) || 0;
  const total = Number(amount) || 0;
  let discount = offer.discount_type === 'fixed'
    ? value
    : (total * value) / 100;

  const maxDiscount = offer.max_discount ? Number(offer.max_discount) : null;
  if (maxDiscount !== null && Number.isFinite(maxDiscount)) {
    discount = Math.min(discount, maxDiscount);
  }
  return Math.round(Math.min(discount, total) * 100) / 100;
}

module.exports = {
  calculateOfferDiscount,
  normalizeCode,
  validateOffer,
};
