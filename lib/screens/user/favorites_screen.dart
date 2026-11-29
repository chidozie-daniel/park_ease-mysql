import 'package:material_ui/material_ui.dart';

import '../../app/routes.dart';
import '../../models/parking_lot.dart';
import '../../services/api_service.dart';
import '../../services/favorites_service.dart';
import '../../services/parking_service.dart';
import '../../utils/navigation.dart';
import '../../utils/utils.dart';
import '../../widgets/loading_indicator.dart';

class FavoritesScreen extends StatefulWidget {
  const FavoritesScreen({super.key});

  @override
  State<FavoritesScreen> createState() => _FavoritesScreenState();
}

class _FavoritesScreenState extends State<FavoritesScreen> {
  final _favorites = FavoritesService();
  final _parking = ParkingService();
  late Future<List<ParkingLot>> _lots;

  @override
  void initState() {
    super.initState();
    _lots = _load();
  }

  Future<List<ParkingLot>> _load() async {
    final ids = await _favorites.getFavorites();
    final lots = <ParkingLot>[];
    for (final id in ids) {
      try {
        lots.add(await _parking.getParkingLot(id));
      } catch (_) {
        // A deleted or unavailable lot should not break the whole list.
      }
    }
    return lots;
  }

  Future<void> _refresh() async {
    final request = _load();
    setState(() {
      _lots = request;
    });
    await request;
  }

  Future<void> _remove(String id) async {
    await _favorites.remove(id);
    if (mounted) await _refresh();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Favorite Parking')),
      body: FutureBuilder<List<ParkingLot>>(
        future: _lots,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: LoadingIndicator());
          }
          if (snapshot.hasError) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  ApiService.describeError(snapshot.error ?? 'Unknown error'),
                ),
              ),
            );
          }
          final lots = snapshot.data ?? [];
          if (lots.isEmpty) {
            return const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text(
                  'You have not saved any parking lots yet. Tap the heart on a lot to add it here.',
                  textAlign: TextAlign.center,
                ),
              ),
            );
          }
          return ListView.builder(
            padding: const EdgeInsets.all(12),
            itemCount: lots.length,
            itemBuilder: (context, index) {
              final lot = lots[index];
              return Card(
                child: ListTile(
                  leading: const Icon(Icons.local_parking_outlined,
                      color: Color(0xFF126E63)),
                  title: Text(lot.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(
                    lot.isBookable
                        ? '${AppHelpers.formatPrice(lot.hourlyRate)}/hr · ${lot.operatingHoursLabel}'
                        : lot.address,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  onTap: () => pushAndRefresh(
                    context,
                    AppRoutes.parkingDetails,
                    arguments: {'parkingLotId': lot.id},
                    onRefresh: _refresh,
                  ),
                  trailing: IconButton(
                    tooltip: 'Remove favorite',
                    icon: const Icon(Icons.favorite, color: Colors.red),
                    onPressed: () => _remove(lot.id),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
