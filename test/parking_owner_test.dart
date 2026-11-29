import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:park_ease_application/models/parking_lot.dart';
import 'package:park_ease_application/screens/admin/manage_parking_lots_screen.dart';
import 'package:park_ease_application/screens/user/parking_results_screen.dart';
import 'package:park_ease_application/services/api_service.dart';

Map<String, dynamic> _lotJson({
  bool bookable = true,
  String? ownerName,
}) =>
    {
      'id': 'lot-1',
      'name': 'Owner Lot',
      'address': '1 Owner Street',
      'latitude': 6.5,
      'longitude': 3.4,
      'type': 'indoor',
      'totalSlots': 4,
      'availableSlots': 3,
      'hourlyRate': 400,
      'status': 'available',
      'amenities': const [],
      'isActive': true,
      'isBookable': bookable,
      'source': bookable ? 'app' : 'openstreetmap',
      'ownerId': bookable ? 'admin-1' : null,
      'ownerName': ownerName,
      'createdAt': '2026-01-01T00:00:00.000Z',
    };

void main() {
  test('owner and mapped-place fields are decoded', () {
    final registered = ParkingLot.fromJson(_lotJson(ownerName: 'Owner One'));
    expect(registered.ownerId, 'admin-1');
    expect(registered.ownerName, 'Owner One');
    expect(registered.isBookable, isTrue);

    final mapped = ParkingLot.fromJson(
      _lotJson(bookable: false, ownerName: null),
    );
    expect(mapped.ownerId, isNull);
    expect(mapped.ownerName, isNull);
    expect(mapped.isBookable, isFalse);
    expect(mapped.source, 'openstreetmap');
  });

  testWidgets('registered parking list shows the admin who added it', (
    tester,
  ) async {
    ApiService().setClient(
      MockClient(
        (request) async => http.Response(
          jsonEncode({'data': [_lotJson(ownerName: 'Owner One')]}),
          200,
        ),
      ),
    );

    await tester.pumpWidget(const MaterialApp(home: ParkingResultsScreen(query: '')));
    await tester.pumpAndSettle();

    expect(find.text('Owner Lot'), findsOneWidget);
    expect(find.text('Added by Owner One'), findsOneWidget);
  });

  testWidgets('admin manage screen lists every lot with its owner', (
    tester,
  ) async {
    ApiService().setClient(
      MockClient(
        (request) async => http.Response(
          jsonEncode({
            'data': [
              _lotJson(ownerName: 'Owner One'),
              _lotJson(ownerName: 'Owner One'),
            ],
          }),
          200,
        ),
      ),
    );

    await tester.pumpWidget(const MaterialApp(home: ManageParkingLotsScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Owner Lot'), findsNWidgets(2));
    expect(find.textContaining('Owner: Owner One'), findsNWidgets(2));
  });
}
