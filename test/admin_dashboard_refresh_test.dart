import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

import 'package:park_ease_application/app/routes.dart';
import 'package:park_ease_application/screens/admin/admin_dashboard_screen.dart';
import 'package:park_ease_application/services/api_service.dart';

class _FakeEditScreen extends StatelessWidget {
  const _FakeEditScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: ElevatedButton(
          onPressed: () => Navigator.pop(context, true),
          child: const Text('Save change'),
        ),
      ),
    );
  }
}

void main() {
  testWidgets('dashboard reloads after returning from an admin quick action', (
    tester,
  ) async {
    var loads = 0;
    ApiService().setClient(
      MockClient((request) async {
        if (request.url.path.endsWith('/admin/dashboard')) {
          loads += 1;
          return http.Response(
            jsonEncode({
              'data': {
                'totalUsers': 1,
                'activeBookings': 2,
                'totalLots': loads == 1 ? 4 : 5,
                'totalRevenue': '0.00',
              },
            }),
            200,
          );
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: const AdminDashboardScreen(),
        onGenerateRoute: (settings) {
          if (settings.name == AppRoutes.manageParkingLots) {
            return MaterialPageRoute(builder: (_) => const _FakeEditScreen());
          }
          return null;
        },
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('4'), findsOneWidget);
    expect(find.text('Rs 0.00'), findsOneWidget);

    await tester.drag(find.byType(ListView), const Offset(0, -600));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Manage Parking Lots'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save change'));
    await tester.pumpAndSettle();

    expect(loads, 2);
    expect(find.text('5'), findsOneWidget);
  });
}
