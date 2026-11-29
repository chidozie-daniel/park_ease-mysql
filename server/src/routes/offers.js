const express = require('express');

const db = require('../db');
const { HttpError } = require('../errors');
const { requireAuth } = require('../middleware/auth');
const { camelizeKeys } = require('../utils/camelize');
const { wrap } = require('../utils/helpers');
const {
  calculateOfferDiscount,
  normalizeCode,
  validateOffer,
} = require('../utils/offerRules');

const router = express.Router();

const OFFER_FIELDS = `
  id, code, title, description, discount_type, discount_value,
  min_amount, max_discount, parking_lot_id, usage_limit, used_count,
  valid_from, valid_until, is_active, created_at
`;

router.get(
  '/',
  wrap(async (req, res) => {
    const [rows] = await db.query(
      `SELECT ${OFFER_FIELDS} FROM offers
       WHERE is_active = 1
         AND (valid_from IS NULL OR valid_from <= NOW())
         AND (valid_until IS NULL OR valid_until >= NOW())
         AND (usage_limit IS NULL OR used_count < usage_limit)
       ORDER BY created_at DESC`
    );
    res.json({ data: camelizeKeys(rows) });
  })
);

router.post(
  '/validate',
  requireAuth,
  wrap(async (req, res) => {
    const code = normalizeCode(req.body?.code);
    const amount = req.body?.amount == null ? null : Number(req.body.amount);
    const parkingLotId = req.body?.parkingLotId || null;
    if (!code) throw new HttpError(400, 'Offer code is required');

    const [rows] = await db.query(
      `SELECT ${OFFER_FIELDS} FROM offers WHERE code = ?`,
      [code]
    );
    const error = validateOffer(rows[0], { amount, parkingLotId });
    if (error) throw new HttpError(400, error);

    const offer = rows[0];
    const discountAmount = amount == null ? null : calculateOfferDiscount(offer, amount);
    res.json({
      data: {
        code: offer.code,
        title: offer.title,
        discountAmount,
        totalAmount: amount == null
          ? null
          : Math.round((amount - discountAmount) * 100) / 100,
      },
    });
  })
);

module.exports = router;
