import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:park_ease_application/services/api_service.dart';

void main() {
  group('ApiService token refresh', () {
    test('refreshes once and retries the failed request', () async {
      final api = ApiService();
      api.setToken('old-token');
      var refreshCalls = 0;
      api.setRefreshHandler(() async {
        refreshCalls += 1;
        api.setToken('new-token');
        return true;
      });

      final authHeaders = <String?>[];
      api.setClient(MockClient((request) async {
        authHeaders.add(request.headers['authorization']);
        if (request.headers['authorization'] == 'Bearer old-token') {
          return http.Response('{"message":"expired"}', 401);
        }
        return http.Response('{"user":{"id":"u1"}}', 200);
      }));

      final result = await api.get('/api/v1/auth/me');

      expect(result['user']['id'], 'u1');
      expect(refreshCalls, 1);
      expect(authHeaders, ['Bearer old-token', 'Bearer new-token']);
    });

    test('does not retry when refresh fails', () async {
      final api = ApiService();
      api.setToken('old-token');
      var refreshCalls = 0;
      api.setRefreshHandler(() async {
        refreshCalls += 1;
        return false;
      });

      var requests = 0;
      api.setClient(MockClient((request) async {
        requests += 1;
        return http.Response('{"message":"expired"}', 401);
      }));

      await expectLater(
        api.get('/api/v1/auth/me'),
        throwsA(isA<ApiException>().having(
          (error) => error.statusCode,
          'statusCode',
          401,
        )),
      );
      expect(refreshCalls, 1);
      expect(requests, 1);
    });

    test('unauthenticated requests are not refreshed', () async {
      final api = ApiService();
      api.clearToken();
      api.setRefreshHandler(() async => throw StateError('should not refresh'));

      api.setClient(MockClient((request) async {
        expect(request.headers.containsKey('authorization'), isFalse);
        return http.Response('{"ok":true}', 200);
      }));

      final result = await api.post('/api/v1/auth/login', {
        'email': 'a@example.com',
      }, requireAuth: false);
      expect(result['ok'], isTrue);
    });
  });
}
