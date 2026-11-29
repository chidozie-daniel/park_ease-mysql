import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:park_ease_application/app/routes.dart';
import 'package:park_ease_application/screens/admin/manage_bookings_screen.dart';
import 'package:park_ease_application/services/api_service.dart';
import 'package:park_ease_application/utils/navigation.dart';

class _HostScreen extends StatelessWidget {
  final Future<void> Function() onRefresh;

  const _HostScreen({required this.onRefresh});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: ElevatedButton(
          onPressed: () => pushAndRefresh(
            context,
            '/child',
            onRefresh: onRefresh,
          ),
          child: const Text('Open child'),
        ),
      ),
    );
  }
}

class _ChildScreen extends StatelessWidget {
  const _ChildScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: ElevatedButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close child'),
        ),
      ),
    );
  }
}

void main() {
  testWidgets('pushAndRefresh refreshes the caller after the route closes', (
    tester,
  ) async {
    var refreshes = 0;
    await tester.pumpWidget(
      MaterialApp(
        initialRoute: '/host',
        routes: {
          '/host': (_) => _HostScreen(onRefresh: () async {
            refreshes += 1;
          }),
          '/child': (_) => const _ChildScreen(),
        },
      ),
    );

    await tester.tap(find.text('Open child'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Close child'));
    await tester.pumpAndSettle();

    expect(refreshes, 1);
  });

  testWidgets('manage bookings reloads after booking details closes', (
    tester,
  ) async {
    var loads = 0;
    ApiService().setClient(
      MockClient((request) async {
        if (request.url.path.endsWith('/admin/bookings')) {
          loads += 1;
          return http.Response(
            jsonEncode({
              'data': [
                {
                  'id': 'booking-1',
                  'userName': 'Demo User',
                  'lotName': 'Owner Lot',
                  'startTime': '2026-01-01T10:00:00.000Z',
                  'status': loads == 1 ? 'confirmed' : 'cancelled',
                },
              ],
            }),
            200,
          );
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: const ManageBookingsScreen(),
        onGenerateRoute: (settings) {
          if (settings.name == AppRoutes.adminBookingDetails) {
            return MaterialPageRoute(builder: (_) => const _ChildScreen());
          }
          return null;
        },
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Confirmed'), findsOneWidget);

    await tester.tap(find.text('Demo User'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Close child'));
    await tester.pumpAndSettle();

    expect(loads, 2);
    expect(find.text('Cancelled'), findsOneWidget);
  });
}
