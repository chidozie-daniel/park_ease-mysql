import 'package:flutter_test/flutter_test.dart';

import 'package:park_ease_application/models/offer.dart';

void main() {
  group('Offer JSON contract', () {
    test('parses a percentage offer returned by the API', () {
      final offer = Offer.fromJson({
        'id': 'o1',
        'code': 'WELCOME15',
        'title': '15% off',
        'description': 'First booking only',
        'discountType': 'percentage',
        'discountValue': 15,
        'minAmount': 10,
        'maxDiscount': 12,
        'usageLimit': 100,
        'usedCount': 2,
        'validUntil': '2026-12-31T00:00:00.000Z',
        'isActive': true,
      });

      expect(offer.discountType, OfferDiscountType.percentage);
      expect(offer.discountLabel, '15% off');
      expect(offer.minAmount, 10);
      expect(offer.maxDiscount, 12);
      expect(offer.usedCount, 2);
      expect(offer.validUntil, isNotNull);
      expect(offer.isActive, isTrue);
    });

    test('parses a fixed offer with nullable fields', () {
      final offer = Offer.fromJson({
        'id': 'o2',
        'code': 'SAVE5',
        'title': '5 off',
        'discountType': 'fixed',
        'discountValue': 5,
        'isActive': 1,
      });

      expect(offer.discountType, OfferDiscountType.fixed);
      expect(offer.discountLabel, 'Rs 5.00 off');
      expect(offer.description, isNull);
      expect(offer.parkingLotId, isNull);
      expect(offer.validFrom, isNull);
      expect(offer.isActive, isTrue);
    });
  });
}
