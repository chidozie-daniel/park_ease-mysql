import 'package:material_ui/material_ui.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart' as ll;

import '../../app/routes.dart';
import '../../models/parking_lot.dart';
import '../../services/api_service.dart';
import '../../services/parking_service.dart';
import '../../utils/navigation.dart';
import '../../utils/utils.dart';
import '../../widgets/loading_indicator.dart';

class SearchParkingScreen extends StatefulWidget {
  /// Optional search carried over from the parking list. When provided, the
  /// map opens already filtered and framed on the matching results.
  final String query;

  const SearchParkingScreen({super.key, this.query = ''});

  @override
  State<SearchParkingScreen> createState() => _SearchParkingScreenState();
}

class _SearchParkingScreenState extends State<SearchParkingScreen> {
  static const Color _accent = Color(0xFF9894BD);
  static const double _defaultZoom = 14.0;

  final _parking = ParkingService();
  final _controller = TextEditingController();
  final _mapController = MapController();

  List<ParkingLot> _results = const [];
  bool _loading = false;
  bool _hasSearched = false;
  String? _error;
  String? _warning;
  ll.LatLng? _myLocation;
  final _distance = ll.Distance();

  @override
  void initState() {
    super.initState();
    _controller.text = widget.query;
    _determinePosition();
  }

  @override
  void dispose() {
    _controller.dispose();
    _mapController.dispose();
    super.dispose();
  }

  void _setLoading(bool value) {
    if (mounted) setState(() => _loading = value);
  }

  Future<void> _determinePosition() async {
    final position = await _getCurrentPosition();
    if (!mounted) return;

    // With no location, a query from the list still has to run as a text
    // search, otherwise the map would open empty with the query sitting in
    // the search bar.
    if (position == null) {
      if (_controller.text.trim().isNotEmpty) _search();
      return;
    }

    setState(() {
      _myLocation = ll.LatLng(position.latitude, position.longitude);
    });

    if (!mounted) return;
    // A query passed from the list (or typed before location resolved) must
    // actually run the search instead of just panning to the user.
    _search();
  }

  Future<Position?> _getCurrentPosition() async {
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) return null;
    }
    if (permission == LocationPermission.deniedForever) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Location permission denied. Enable it in settings to show '
              'nearby parking on the map.',
            ),
          ),
        );
      }
      return null;
    }

    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Location services are disabled. Enable them to show nearby parking.',
            ),
          ),
        );
      }
      return null;
    }

    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 10),
        ),
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> _search() async {
    final query = _controller.text.trim();
    FocusScope.of(context).unfocus();

    if (_myLocation case final ll.LatLng pos) {
      _searchNearby(pos.latitude, pos.longitude, query: query);
    } else if (query.isNotEmpty) {
      _searchByText(query);
    } else {
      _loadAll();
    }
  }

  Future<void> _searchNearby(
    double latitude,
    double longitude, {
    String? query,
  }) async {
    _setLoading(true);
    _error = null;
    _warning = null;
    try {
      final result = await _parking.searchNearbyParking(
        latitude,
        longitude,
        10,
        query: query,
      );
      if (!mounted) return;
      setState(() {
        _results = result.lots;
        _warning = result.warnings.isEmpty ? null : result.warnings.join('\n');
        _hasSearched = true;
        _loading = false;
      });
      _fitBounds(result.lots);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _results = const [];
        _hasSearched = true;
        _loading = false;
        _error = ApiService.describeError(e);
      });
    }
  }

  Future<void> _searchByText(String query) async {
    _setLoading(true);
    _error = null;
    _warning = null;
    try {
      final lots = await _parking.searchParking(query);
      if (!mounted) return;
      setState(() {
        _results = lots;
        _hasSearched = true;
        _loading = false;
      });
      _fitBounds(lots);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _results = const [];
        _hasSearched = true;
        _loading = false;
        _error = ApiService.describeError(e);
      });
    }
  }

  Future<void> _loadAll() async {
    _setLoading(true);
    _error = null;
    _warning = null;
    try {
      final lots = await _parking.getAllLots();
      if (!mounted) return;
      setState(() {
        _results = lots;
        _hasSearched = false;
        _loading = false;
      });
      _fitBounds(lots);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _results = const [];
        _hasSearched = true;
        _loading = false;
        _error = ApiService.describeError(e);
      });
    }
  }

  /// Frames the camera on the returned results. When a search is active the
  /// user's own location is excluded, otherwise a distant search would be
  /// zoomed out to include both points and the map would not reflect the
  /// search at all.
  void _fitBounds(List<ParkingLot> lots) {
    if (lots.isEmpty) {
      if (_myLocation != null) _mapController.move(_myLocation!, _defaultZoom);
      return;
    }
    final hasQuery = _controller.text.trim().isNotEmpty;
    final points = <ll.LatLng>[...lots.map(_latLng)];
    if (_myLocation != null && !hasQuery) points.add(_myLocation!);

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _mapController.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(points),
          padding: const EdgeInsets.all(64),
          maxZoom: _defaultZoom,
          minZoom: 4,
        ),
      );
    });
  }

  ll.LatLng _latLng(ParkingLot lot) => ll.LatLng(lot.latitude, lot.longitude);

  String _formattedDistance(ParkingLot lot) {
    final me = _myLocation;
    if (me == null) return '';
    final km = _distance.as(ll.LengthUnit.Kilometer, me, _latLng(lot));
    return AppHelpers.formatDistance(km);
  }

  /// Switches back to the registered-parking list, keeping the same query.
  void _openListView() {
    Navigator.pushReplacementNamed(
      context,
      AppRoutes.parkingResults,
      arguments: {'query': _controller.text.trim()},
    );
  }

  Future<void> _pickLot(ParkingLot lot) async {
    if (!lot.isBookable) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'This parking location is mapped by the community. '
            'Rates, availability, and in-app booking are not provided.',
          ),
        ),
      );
      return;
    }
    await pushAndRefresh(
      context,
      AppRoutes.parkingDetails,
      arguments: {'parkingLotId': lot.id},
      onRefresh: _search,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          _buildMap(),
          if (_loading) const Positioned.fill(child: LoadingIndicator()),
          _buildSearchBar(),
          _buildMyLocationButton(),
          _buildResultsSheet(),
          if (_warning != null) _NoticeBanner(message: _warning!),
          if (_error != null && _results.isEmpty)
            _ErrorBanner(message: _error!),
        ],
      ),
    );
  }

  Widget _buildMap() {
    final center = _myLocation ?? const ll.LatLng(6.5053, 3.3792);
    final markers = <Marker>[
      if (_myLocation != null)
        Marker(
          point: _myLocation!,
          width: 40,
          height: 40,
          alignment: Alignment.center,
          child: const Icon(Icons.my_location, size: 28, color: Colors.blue),
        ),
      for (final lot in _results)
        Marker(
          point: _latLng(lot),
          width: 40,
          height: 40,
          alignment: Alignment.center,
          child: GestureDetector(
            onTap: () => _pickLot(lot),
            child: Icon(
              Icons.local_parking_rounded,
              size: 28,
              color: !lot.isBookable
                  ? Colors.blueGrey
                  : lot.status == ParkingStatus.available
                  ? const Color(0xFF126E63)
                  : Colors.redAccent,
            ),
          ),
        ),
    ];

    return FlutterMap(
      mapController: _mapController,
      options: MapOptions(
        initialCenter: center,
        initialZoom: _defaultZoom,
        minZoom: 4,
        maxZoom: 18,
        onTap: (_, lla) => FocusScope.of(context).unfocus(),
      ),
      children: [
        TileLayer(
          urlTemplate: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
          userAgentPackageName: 'com.example.park_ease_application',
        ),
        RichAttributionWidget(
          alignment: AttributionAlignment.bottomRight,
          attributions: [TextSourceAttribution('© OpenStreetMap contributors')],
        ),
        MarkerLayer(markers: markers),
      ],
    );
  }

  Widget _buildSearchBar() {
    return Positioned(
      top: MediaQuery.of(context).padding.top + 16,
      left: 16,
      right: 16,
      child: Row(
        children: [
          Material(
            color: Colors.white,
            elevation: 4,
            borderRadius: BorderRadius.circular(12),
            child: IconButton(
              tooltip: 'Back',
              onPressed: () => Navigator.maybePop(context),
              icon: const Icon(Icons.arrow_back_rounded, color: _accent),
            ),
          ),
          const SizedBox(width: 8),
          Material(
            color: Colors.white,
            elevation: 4,
            borderRadius: BorderRadius.circular(12),
            child: IconButton(
              tooltip: 'List view',
              onPressed: _openListView,
              icon: const Icon(Icons.list_alt_rounded, color: _accent),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Material(
              elevation: 4,
              borderRadius: BorderRadius.circular(12),
              child: TextField(
                controller: _controller,
                textInputAction: TextInputAction.search,
                onSubmitted: (_) => _search(),
                decoration: InputDecoration(
                  fillColor: Colors.white,
                  filled: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: _accent),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: _accent),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: const BorderSide(color: _accent, width: 2),
                  ),
                  prefixIcon: const Icon(
                    Icons.search_rounded,
                    color: _accent,
                    size: 22,
                  ),
                  suffixIcon: _loading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            color: _accent,
                            strokeWidth: 2.5,
                          ),
                        )
                      : null,
                  hintText: 'Search location',
                  hintStyle: const TextStyle(color: _accent, fontSize: 14),
                  contentPadding: const EdgeInsets.symmetric(vertical: 14),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMyLocationButton() {
    return Positioned(
      bottom: 16,
      right: 16,
      child: FloatingActionButton(
        heroTag: 'myLocation',
        mini: true,
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF126E63),
        onPressed: _determinePosition,
        child: const Icon(Icons.my_location_rounded),
      ),
    );
  }

  Widget _buildResultsSheet() {
    final shown = _results;

    Widget child;
    if (shown.isEmpty) {
      if (_loading) {
        child = const Center(child: LoadingIndicator());
      } else if (_hasSearched) {
        child = _centeredMessage(
          Icons.location_off_rounded,
          'No parking spots matched "${_controller.text.trim()}"',
        );
      } else if (_error != null) {
        child = _centeredMessage(Icons.cloud_off_rounded, _error!);
      } else {
        child = _centeredMessage(
          Icons.search_rounded,
          'Search for parking spots near you',
        );
      }
    } else {
      child = ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        itemCount: shown.length,
        separatorBuilder: (_, _) => const SizedBox(height: 12),
        itemBuilder: (context, index) => _LotCard(
          lot: shown[index],
          distance: _formattedDistance(shown[index]),
          onTap: () => _pickLot(shown[index]),
        ),
      );
    }

    return Align(
      alignment: Alignment.bottomLeft,
      child: Material(
        elevation: 8,
        borderRadius: BorderRadius.circular(20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 412, maxHeight: 280),
          child: Column(
            children: [
              Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(top: 10, bottom: 6),
                decoration: BoxDecoration(
                  color: Colors.grey[300],
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
              Expanded(child: child),
            ],
          ),
        ),
      ),
    );
  }

  Widget _centeredMessage(IconData icon, String text) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 72, color: Colors.grey[300]),
            const SizedBox(height: 14),
            Text(
              text,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.black54, fontSize: 15),
            ),
          ],
        ),
      ),
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  final String message;
  const _ErrorBanner({required this.message});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: EdgeInsets.only(
          top: MediaQuery.of(context).padding.top + 86,
          left: 16,
          right: 16,
        ),
        child: Material(
          elevation: 4,
          borderRadius: BorderRadius.circular(12),
          color: Colors.red[50],
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Text(message, style: TextStyle(color: Colors.red[900])),
          ),
        ),
      ),
    );
  }
}

class _NoticeBanner extends StatelessWidget {
  final String message;
  const _NoticeBanner({required this.message});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      child: Padding(
        padding: EdgeInsets.only(
          top: MediaQuery.of(context).padding.top + 76,
          left: 16,
          right: 16,
        ),
        child: Material(
          elevation: 4,
          borderRadius: BorderRadius.circular(12),
          color: Colors.amber[50],
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Text(message, style: TextStyle(color: Colors.amber[900])),
          ),
        ),
      ),
    );
  }
}

class _LotCard extends StatelessWidget {
  final ParkingLot lot;
  final String distance;
  final VoidCallback onTap;

  const _LotCard({
    required this.lot,
    required this.distance,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFE5E7EB)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _SourceBadge(bookable: lot.isBookable),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      lot.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.black,
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (distance.isNotEmpty)
                    Flexible(
                      child: Text(
                        distance,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Color(0xFF6B7280),
                          fontSize: 13,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                lot.address,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: Color(0xFF6B7280), fontSize: 13),
              ),
              if (lot.isBookable && lot.ownerName != null)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    'Added by ${lot.ownerName}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFF6B7280),
                      fontSize: 12,
                    ),
                  ),
                ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Icon(
                    Icons.local_parking_rounded,
                    size: 16,
                    color: !lot.isBookable
                        ? Colors.blueGrey
                        : lot.availableSlots > 0
                        ? const Color(0xFF126E63)
                        : Colors.redAccent,
                  ),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      lot.isBookable
                          ? '${lot.availableSlots} of ${lot.totalSlots} spots'
                          : 'Availability not listed',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: !lot.isBookable
                            ? Colors.blueGrey
                            : lot.availableSlots > 0
                            ? const Color(0xFF126E63)
                            : Colors.redAccent,
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      lot.isBookable
                          ? '${AppHelpers.formatPrice(lot.hourlyRate)}/hr'
                          : 'Rate not listed',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.end,
                      style: const TextStyle(
                        color: Colors.black,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Visually separates admin-added, bookable lots from OpenStreetMap places,
/// which are for discovery only and cannot be booked in the app.
class _SourceBadge extends StatelessWidget {
  final bool bookable;

  const _SourceBadge({required this.bookable});

  @override
  Widget build(BuildContext context) {
    final color = bookable ? const Color(0xFF126E63) : Colors.blueGrey;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(6),
        ),
        child: Text(
          bookable ? 'REGISTERED · BOOKABLE' : 'MAPPED LOCATION · NOT BOOKABLE',
          style: TextStyle(
            color: color,
            fontSize: 10,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.4,
          ),
        ),
      ),
    );
  }
}
