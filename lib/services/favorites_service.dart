import 'package:shared_preferences/shared_preferences.dart';

/// Persists favorite parking lot ids across app restarts.
class FavoritesService {
  static final FavoritesService _instance = FavoritesService._internal();
  factory FavoritesService() => _instance;
  FavoritesService._internal();

  static const _storageKey = 'favorite_parking_lots';

  SharedPreferences? _prefs;

  Future<SharedPreferences> get _preferences async {
    final prefs = _prefs ?? await SharedPreferences.getInstance();
    _prefs = prefs;
    return prefs;
  }

  Future<List<String>> getFavorites() async {
    final prefs = await _preferences;
    return prefs.getStringList(_storageKey) ?? <String>[];
  }

  Future<bool> isFavorite(String parkingLotId) async {
    final favorites = await getFavorites();
    return favorites.contains(parkingLotId);
  }

  /// Adds or removes a lot and returns the new favorite state.
  Future<bool> toggle(String parkingLotId) async {
    final favorites = await getFavorites();
    final added = !favorites.contains(parkingLotId);
    if (added) {
      favorites.add(parkingLotId);
    } else {
      favorites.remove(parkingLotId);
    }
    final prefs = await _preferences;
    await prefs.setStringList(_storageKey, favorites);
    return added;
  }

  Future<void> remove(String parkingLotId) async {
    final favorites = await getFavorites();
    if (favorites.remove(parkingLotId)) {
      final prefs = await _preferences;
      await prefs.setStringList(_storageKey, favorites);
    }
  }
}
