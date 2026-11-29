import 'package:json_annotation/json_annotation.dart';

part 'parking_lot.g.dart';

enum ParkingLotType { indoor, outdoor, covered, underground }

extension ParkingLotTypeExtension on ParkingLotType {
  String get label {
    switch (this) {
      case ParkingLotType.indoor:
        return 'Indoor';
      case ParkingLotType.outdoor:
        return 'Outdoor';
      case ParkingLotType.covered:
        return 'Covered';
      case ParkingLotType.underground:
        return 'Underground';
    }
  }
}

enum ParkingStatus { available, full, closed }

extension ParkingStatusExtension on ParkingStatus {
  String get label {
    switch (this) {
      case ParkingStatus.available:
        return 'Available';
      case ParkingStatus.full:
        return 'Full';
      case ParkingStatus.closed:
        return 'Closed';
    }
  }
}

@JsonSerializable()
class ParkingLot {
  final String id;
  final String name;
  final String address;
  final double latitude;
  final double longitude;
  final ParkingLotType type;
  final int totalSlots;
  final int availableSlots;
  @JsonKey(name: 'occupancyRate')
  final double? serverOccupancyRate;
  final double hourlyRate;
  final double? dailyRate;
  final String? description;
  final List<String> amenities;
  final ParkingStatus status;
  final String? openTime;
  final String? closeTime;
  final String? imageUrl;
  final bool isActive;
  final bool isBookable;
  final String source;
  /// Admin account that added this registered lot (null for mapped places).
  final String? ownerId;
  final String? ownerName;
  final DateTime createdAt;
  final DateTime? updatedAt;

  const ParkingLot({
    required this.id,
    required this.name,
    required this.address,
    required this.latitude,
    required this.longitude,
    required this.type,
    required this.totalSlots,
    required this.availableSlots,
    this.serverOccupancyRate,
    required this.hourlyRate,
    this.dailyRate,
    this.description,
    this.amenities = const [],
    this.status = ParkingStatus.available,
    this.openTime,
    this.closeTime,
    this.imageUrl,
    this.isActive = true,
    this.isBookable = true,
    this.source = 'app',
    this.ownerId,
    this.ownerName,
    required this.createdAt,
    this.updatedAt,
  });

  factory ParkingLot.fromJson(Map<String, dynamic> json) =>
      _$ParkingLotFromJson(json);
  Map<String, dynamic> json() => _$ParkingLotToJson(this);

  /// Fraction of occupied slots, preferring the server-computed value.
  double get occupancyRate =>
      serverOccupancyRate ??
      (totalSlots > 0 ? (totalSlots - availableSlots) / totalSlots : 0.0);

  double get availabilityRate =>
      totalSlots > 0 ? availableSlots / totalSlots : 0.0;

  String get operatingHoursLabel {
    if (openTime == null || closeTime == null) return 'Open 24 hours';
    String short(String value) => value.length >= 5 ? value.substring(0, 5) : value;
    return '${short(openTime!)} – ${short(closeTime!)}';
  }
}
