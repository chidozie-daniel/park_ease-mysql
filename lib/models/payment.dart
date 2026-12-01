import 'dart:convert';

import 'package:json_annotation/json_annotation.dart';

import 'json_numbers.dart';

part 'payment.g.dart';

Map<String, dynamic>? _gatewayResponseFromJson(Object? value) {
  if (value == null) return null;
  if (value is Map<String, dynamic>) return value;
  if (value is Map) return Map<String, dynamic>.from(value);
  if (value is String) {
    try {
      final decoded = jsonDecode(value);
      if (decoded is Map) return Map<String, dynamic>.from(decoded);
    } catch (_) {}
    return <String, dynamic>{'message': value};
  }
  return <String, dynamic>{'value': value.toString()};
}

Map<String, dynamic>? _gatewayResponseToJson(Map<String, dynamic>? value) =>
    value;

enum PaymentMethod {
  @JsonValue('credit_card')
  creditCard,
  @JsonValue('debit_card')
  debitCard,
  upi,
  wallet,
  @JsonValue('net_banking')
  netBanking,
  cash,
}

extension PaymentMethodExtension on PaymentMethod {
  String get label {
    switch (this) {
      case PaymentMethod.creditCard:
        return 'Credit Card';
      case PaymentMethod.debitCard:
        return 'Debit Card';
      case PaymentMethod.upi:
        return 'UPI';
      case PaymentMethod.wallet:
        return 'Wallet';
      case PaymentMethod.netBanking:
        return 'Net Banking';
      case PaymentMethod.cash:
        return 'Cash';
    }
  }
}

enum PaymentStatus { pending, completed, failed, refunded }

extension PaymentStatusExtension on PaymentStatus {
  String get label {
    switch (this) {
      case PaymentStatus.pending:
        return 'Pending';
      case PaymentStatus.completed:
        return 'Completed';
      case PaymentStatus.failed:
        return 'Failed';
      case PaymentStatus.refunded:
        return 'Refunded';
    }
  }
}

@JsonSerializable()
class Payment {
  final String id;
  final String bookingId;
  final String userId;
  @JsonKey(fromJson: jsonDouble)
  final double amount;
  final PaymentMethod method;
  final PaymentStatus status;
  final String? transactionId;
  final DateTime? paidAt;

  @JsonKey(fromJson: _gatewayResponseFromJson, toJson: _gatewayResponseToJson)
  final Map<String, dynamic>? gatewayResponse;

  const Payment({
    required this.id,
    required this.bookingId,
    required this.userId,
    required this.amount,
    required this.method,
    required this.status,
    this.transactionId,
    this.paidAt,
    this.gatewayResponse,
  });

  factory Payment.fromJson(Map<String, dynamic> json) =>
      _$PaymentFromJson(json);
  Map<String, dynamic> json() => _$PaymentToJson(this);
}