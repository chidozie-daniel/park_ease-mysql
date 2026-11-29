import 'package:flutter_test/flutter_test.dart';

import 'package:park_ease_application/models/parking_lot.dart';

Map<String, dynamic> lotJson({
  String? openTime,
  String? closeTime,
  double? occupancyRate,
}) =>
    {
      'id': 'lot-1',
      'name': 'Test Lot',
      'address': '1 Test Street',
      'latitude': 6.4,
      'longitude': 3.4,
      'type': 'indoor',
      'totalSlots': 10,
      'availableSlots': 4,
      'hourlyRate': 3.5,
      'status': 'available',
      'amenities': [],
      'isActive': true,
      'isBookable': true,
      'source': 'app',
      'createdAt': '2026-01-01T00:00:00.000Z',
      'openTime': openTime,
      'closeTime': closeTime,
      'occupancyRate': occupancyRate,
    };

void main() {
  group('ParkingLot operating hours', () {
    test('shows a formatted window when hours are configured', () {
      final lot = ParkingLot.fromJson(
        lotJson(openTime: '08:00:00', closeTime: '22:00:00'),
      );

      expect(lot.openTime, '08:00:00');
      expect(lot.operatingHoursLabel, '08:00 – 22:00');
    });

    test('falls back to 24 hours when hours are missing', () {
      final lot = ParkingLot.fromJson(lotJson());
      expect(lot.operatingHoursLabel, 'Open 24 hours');
    });

    test('uses the server occupancy rate when provided', () {
      final lot = ParkingLot.fromJson(lotJson(occupancyRate: 0.75));
      expect(lot.occupancyRate, 0.75);
      expect(lot.availabilityRate, 0.4);
    });

    test('falls back to a computed rate for older payloads', () {
      final lot = ParkingLot.fromJson(lotJson());
      expect(lot.occupancyRate, 0.6);
      expect(lot.availabilityRate, 0.4);
    });

    test('decodes MySQL DECIMAL values returned as strings', () {
      final payload = lotJson();
      payload['latitude'] = '6.4000000';
      payload['longitude'] = '3.4000000';
      payload['hourlyRate'] = '3.50';
      payload['dailyRate'] = '20.00';
      payload['totalSlots'] = '10';

      final lot = ParkingLot.fromJson(payload);
      expect(lot.latitude, 6.4);
      expect(lot.longitude, 3.4);
      expect(lot.hourlyRate, 3.5);
      expect(lot.dailyRate, 20.0);
      expect(lot.totalSlots, 10);
    });
  });
}
