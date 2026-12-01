import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:park_ease_application/services/favorites_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('favorites persist through the service', () async {
    SharedPreferences.setMockInitialValues({});
    final service = FavoritesService();

    expect(await service.getFavorites(), isEmpty);
    expect(await service.isFavorite('lot-1'), isFalse);

    expect(await service.toggle('lot-1'), isTrue);
    expect(await service.getFavorites(), ['lot-1']);
    expect(await service.isFavorite('lot-1'), isTrue);

    expect(await service.toggle('lot-1'), isFalse);
    expect(await service.getFavorites(), isEmpty);
  });
}
