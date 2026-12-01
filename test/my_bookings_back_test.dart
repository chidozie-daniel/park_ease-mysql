import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:park_ease_application/app/routes.dart';
import 'package:park_ease_application/screens/user/my_bookings_screen.dart';
import 'package:park_ease_application/services/api_service.dart';

class _EntryScreen extends StatelessWidget {
  const _EntryScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: ElevatedButton(
          onPressed: () => Navigator.pushNamed(context, AppRoutes.myBookings),
          child: const Text('Open bookings'),
        ),
      ),
    );
  }
}

void main() {
  testWidgets('My Bookings has a working back arrow', (tester) async {
    ApiService().setClient(
      MockClient(
        (request) async => http.Response(jsonEncode({'data': []}), 200),
      ),
    );

    await tester.pumpWidget(
      MaterialApp(
        initialRoute: '/entry',
        routes: {
          '/entry': (_) => const _EntryScreen(),
          AppRoutes.myBookings: (_) => const MyBookingsScreen(),
        },
      ),
    );

    await tester.tap(find.text('Open bookings'));
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.arrow_back_rounded), findsOneWidget);
    expect(find.byTooltip('Back'), findsOneWidget);

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();

    expect(find.text('Open bookings'), findsOneWidget);
  });
}
