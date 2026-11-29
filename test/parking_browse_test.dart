import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:park_ease_application/screens/auth/welcome_screen.dart';
import 'package:park_ease_application/screens/user/parking_results_screen.dart';
import 'package:park_ease_application/services/api_service.dart';
import 'package:park_ease_application/widgets/common/user_avatar.dart';

Map<String, dynamic> _lotJson() => {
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
  'amenities': const [],
  'isActive': true,
  'isBookable': true,
  'source': 'app',
  'createdAt': '2026-01-01T00:00:00.000Z',
};

void main() {
  group('Profile avatar', () {
    testWidgets('centers the initial inside the circle', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: UserAvatar(name: 'Shalom', size: 100)),
        ),
      );

      final container = tester.widget<Container>(
        find
            .descendant(
              of: find.byType(UserAvatar),
              matching: find.byType(Container),
            )
            .first,
      );
      expect(container.alignment, Alignment.center);
      expect(find.text('S'), findsOneWidget);
    });
  });

  group('Parking browsing', () {
    testWidgets('shows a list with a map alternative', (tester) async {
      ApiService().setClient(
        MockClient(
          (request) async => http.Response(
            jsonEncode({'data': [_lotJson()]}),
            200,
          ),
        ),
      );

      await tester.pumpWidget(
        const MaterialApp(home: ParkingResultsScreen(query: '')),
      );
      await tester.pumpAndSettle();

      expect(find.text('Available Parking'), findsOneWidget);
      expect(find.text('Test Lot'), findsOneWidget);
      expect(
        find.text('Prefer the map? Find parking by location'),
        findsOneWidget,
      );
      expect(find.byTooltip('View on map'), findsOneWidget);
    });

    testWidgets('searching the list sends the query to the API', (tester) async {
      final requestedUris = <Uri>[];
      ApiService().setClient(
        MockClient((request) async {
          requestedUris.add(request.url);
          return http.Response(jsonEncode({'data': [_lotJson()]}), 200);
        }),
      );

      await tester.pumpWidget(
        const MaterialApp(home: ParkingResultsScreen(query: '')),
      );
      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'Test');
      await tester.tap(find.byTooltip('Search'));
      await tester.pumpAndSettle();

      expect(requestedUris.last.queryParameters['q'], 'Test');
      expect(find.text('Test'), findsWidgets);
    });
  });

  group('Welcome entrance', () {
    testWidgets('settles all staged content into view', (tester) async {
      await tester.pumpWidget(const MaterialApp(home: WelcomeScreen()));

      // Content is staged over 1.7s rather than a single instant transition.
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pump(const Duration(milliseconds: 1800));

      expect(find.text('PARK EASE'), findsOneWidget);
      expect(find.text('smart parking, \neffortless living'), findsOneWidget);
      expect(find.text('Get Started'), findsOneWidget);
      expect(find.text('Skip'), findsOneWidget);
    });
  });
}
