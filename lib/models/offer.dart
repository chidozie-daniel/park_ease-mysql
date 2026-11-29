enum OfferDiscountType { percentage, fixed }

extension OfferDiscountTypeExtension on OfferDiscountType {
  String get label => switch (this) {
        OfferDiscountType.percentage => 'Percentage',
        OfferDiscountType.fixed => 'Fixed amount',
      };
}

class Offer {
  final String id;
  final String code;
  final String title;
  final String? description;
  final OfferDiscountType discountType;
  final double discountValue;
  final double minAmount;
  final double? maxDiscount;
  final String? parkingLotId;
  final int? usageLimit;
  final int usedCount;
  final DateTime? validFrom;
  final DateTime? validUntil;
  final bool isActive;

  const Offer({
    required this.id,
    required this.code,
    required this.title,
    this.description,
    required this.discountType,
    required this.discountValue,
    this.minAmount = 0,
    this.maxDiscount,
    this.parkingLotId,
    this.usageLimit,
    this.usedCount = 0,
    this.validFrom,
    this.validUntil,
    this.isActive = true,
  });

  factory Offer.fromJson(Map<String, dynamic> json) {
    return Offer(
      id: json['id'] as String,
      code: json['code'] as String,
      title: json['title'] as String,
      description: json['description'] as String?,
      discountType: json['discountType'] == 'fixed'
          ? OfferDiscountType.fixed
          : OfferDiscountType.percentage,
      discountValue: (json['discountValue'] as num?)?.toDouble() ?? 0,
      minAmount: (json['minAmount'] as num?)?.toDouble() ?? 0,
      maxDiscount: (json['maxDiscount'] as num?)?.toDouble(),
      parkingLotId: json['parkingLotId'] as String?,
      usageLimit: (json['usageLimit'] as num?)?.toInt(),
      usedCount: (json['usedCount'] as num?)?.toInt() ?? 0,
      validFrom: _date(json['validFrom']),
      validUntil: _date(json['validUntil']),
      isActive: json['isActive'] == true || json['isActive'] == 1,
    );
  }

  static DateTime? _date(Object? value) {
    if (value is! String) return null;
    return DateTime.tryParse(value);
  }

  String get discountLabel => switch (discountType) {
        OfferDiscountType.percentage =>
          '${discountValue.toStringAsFixed(0)}% off',
        OfferDiscountType.fixed =>
          'Rs ${discountValue.toStringAsFixed(2)} off',
      };
}
