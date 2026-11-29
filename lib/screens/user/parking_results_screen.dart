import 'package:material_ui/material_ui.dart';

import '../../app/routes.dart';
import '../../models/parking_lot.dart';
import '../../services/api_service.dart';
import '../../services/parking_service.dart';
import '../../utils/navigation.dart';
import '../../utils/utils.dart';
import '../../widgets/loading_indicator.dart';

class ParkingResultsScreen extends StatefulWidget {
  final String query;

  const ParkingResultsScreen({super.key, required this.query});

  @override
  State<ParkingResultsScreen> createState() => _ParkingResultsScreenState();
}

class _ParkingResultsScreenState extends State<ParkingResultsScreen> {
  final _parking = ParkingService();
  final _searchController = TextEditingController();

  late String _query;
  late Future<List<ParkingLot>> _lots;
  bool _sortByPrice = false;

  @override
  void initState() {
    super.initState();
    _query = widget.query;
    _searchController.text = _query;
    _lots = _loadLots();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<List<ParkingLot>> _loadLots() {
    final query = _query.trim();
    return query.isEmpty
        ? _parking.getAllLots()
        : _parking.searchParking(query);
  }

  Future<void> _refresh() async {
    final request = _loadLots();
    setState(() {
      _lots = request;
    });
    await request;
  }

  void _applySearch() {
    final query = _searchController.text.trim();
    FocusScope.of(context).unfocus();
    if (query == _query.trim()) return;
    setState(() {
      _query = query;
      _lots = _loadLots();
    });
  }

  /// The map is an alternative to the list, not the only way to find parking.
  /// The current query is carried over so the map opens on the same search.
  Future<void> _openMap() => pushAndRefresh(
    context,
    AppRoutes.searchParking,
    arguments: {'query': _query.trim()},
    onRefresh: _refresh,
  );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          _query.isEmpty ? 'Available Parking' : _query,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          IconButton(
            tooltip: 'View on map',
            icon: const Icon(Icons.map_outlined),
            onPressed: _openMap,
          ),
          IconButton(
            tooltip: _sortByPrice ? 'Sort by availability' : 'Sort by price',
            icon: const Icon(Icons.filter_list_rounded),
            onPressed: () => setState(() => _sortByPrice = !_sortByPrice),
          ),
        ],
      ),
      body: Column(
        children: [
          _buildSearchBar(),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _refresh,
              child: FutureBuilder<List<ParkingLot>>(
                future: _lots,
                builder: (context, snapshot) {
                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const Center(child: LoadingIndicator());
                  }
                  if (snapshot.hasError) {
                    return _Message(
                      icon: Icons.cloud_off_rounded,
                      message: ApiService.describeError(snapshot.error!),
                      action: TextButton(
                        onPressed: _refresh,
                        child: const Text('Try again'),
                      ),
                    );
                  }
                  final lots = [...?snapshot.data];
                  if (_sortByPrice) {
                    lots.sort((a, b) => a.hourlyRate.compareTo(b.hourlyRate));
                  } else {
                    lots.sort(
                      (a, b) => b.availableSlots.compareTo(a.availableSlots),
                    );
                  }
                  if (lots.isEmpty) {
                    return _Message(
                      icon: Icons.local_parking_outlined,
                      message: _query.isEmpty
                          ? 'No parking locations are available yet.'
                          : 'No registered parking matched "$_query".',
                      action: TextButton.icon(
                        onPressed: _openMap,
                        icon: const Icon(Icons.map_outlined),
                        label: const Text('Search on map instead'),
                      ),
                    );
                  }
                  return ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    itemCount: lots.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final lot = lots[index];
                      return _LotCard(
                        lot: lot,
                        onTap: () => pushAndRefresh(
                          context,
                          AppRoutes.parkingDetails,
                          arguments: {'parkingLotId': lot.id},
                          onRefresh: _refresh,
                        ),
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSearchBar() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchController,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => _applySearch(),
                  decoration: InputDecoration(
                    hintText: 'Search registered parking',
                    prefixIcon: const Icon(Icons.search_rounded),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    contentPadding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                tooltip: 'Search',
                onPressed: _applySearch,
                icon: const Icon(Icons.search_rounded),
              ),
            ],
          ),
          const SizedBox(height: 4),
          OutlinedButton.icon(
            onPressed: _openMap,
            icon: const Icon(Icons.map_outlined, size: 18),
            label: const Text('Prefer the map? Find parking by location'),
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFF9894BD),
              side: const BorderSide(color: Color(0xFF9894BD)),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _LotCard extends StatelessWidget {
  final ParkingLot lot;
  final VoidCallback onTap;

  const _LotCard({required this.lot, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      color: Colors.white,
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        contentPadding: const EdgeInsets.all(12),
        leading: const CircleAvatar(
          backgroundColor: Color(0xFFEDECF5),
          child: Icon(Icons.local_parking_rounded, color: Color(0xFF126E63)),
        ),
        title: Text(
          lot.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(lot.address, maxLines: 1, overflow: TextOverflow.ellipsis),
              const SizedBox(height: 4),
              Text(
                lot.isBookable
                    ? '${lot.availableSlots} of ${lot.totalSlots} spots · '
                          '${AppHelpers.formatPrice(lot.hourlyRate)}/hr'
                    : 'Community listing · availability not listed',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              if (lot.ownerName != null)
                Text(
                  'Added by ${lot.ownerName}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Color(0xFF6B7280),
                    fontSize: 12,
                  ),
                ),
            ],
          ),
        ),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: onTap,
      ),
    );
  }
}

class _Message extends StatelessWidget {
  final IconData icon;
  final String message;
  final Widget? action;

  const _Message({required this.icon, required this.message, this.action});

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      children: [
        const SizedBox(height: 80),
        Icon(icon, size: 64, color: Colors.black38),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 32),
          child: Text(message, textAlign: TextAlign.center),
        ),
        if (action != null) ...[
          const SizedBox(height: 12),
          Center(child: action),
        ],
      ],
    );
  }
}
