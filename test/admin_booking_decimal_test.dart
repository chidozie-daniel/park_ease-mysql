import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:park_ease_application/screens/admin/admin_booking_details_screen.dart';
import 'package:park_ease_application/services/api_service.dart';

void main() {
  testWidgets('admin booking details parses decimal strings and can cancel', (
    tester,
  ) async {
    var status = 'confirmed';
    var updates = 0;

    Map<String, dynamic> payload() => {
      'id': 'booking-1',
      'status': status,
      'userName': 'Demo User',
      'userEmail': 'user@example.com',
      'userPhone': '08000000002',
      'lotName': 'Owner Lot',
      'lotAddress': '1 Owner Street',
      'slotNumber': '01',
      'slotType': 'regular',
      'brand': 'Toyota',
      'model': 'Corolla',
      'licensePlate': 'ABC-123',
      'startTime': '2026-01-01T10:00:00.000Z',
      'endTime': '2026-01-01T11:00:00.000Z',
      'discountAmount': '0.00',
      'totalAmount': '250.00',
      'paymentId': 'payment-1',
      'paymentStatus': 'pending',
      'paymentMethod': 'cash',
      'transactionId': null,
    };

    ApiService().setClient(
      MockClient((request) async {
        final path = request.url.path;
        if (request.method == 'GET' && path.endsWith('/admin/bookings/booking-1')) {
          return http.Response(jsonEncode({'data': payload()}), 200);
        }
        if (request.method == 'PUT' &&
            path.endsWith('/admin/bookings/booking-1/status')) {
          updates += 1;
          status = 'cancelled';
          return http.Response('{}', 200);
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.pumpWidget(
      const MaterialApp(home: AdminBookingDetailsScreen(bookingId: 'booking-1')),
    );
    await tester.pumpAndSettle();

    expect(find.text('Rs 250.00'), findsOneWidget);

    await tester.drag(find.byType(ListView), const Offset(0, -500));
    await tester.pumpAndSettle();
    expect(find.text('Cancel'), findsOneWidget);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();

    expect(updates, 1);
    expect(find.text('Cancelled'), findsOneWidget);
  });
}
