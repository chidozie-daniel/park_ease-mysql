import 'api_service.dart';
import '../config/api_config.dart';
import '../models/payment.dart';

class PaymentService {
  static final PaymentService _instance = PaymentService._internal();
  factory PaymentService() => _instance;
  PaymentService._internal();

  final _api = ApiService();

  Future<Payment> processPayment({
    required String bookingId,
    required double amount,
    required PaymentMethod method,
    String? gatewayToken,
  }) async {
    final response = await _api.post(ApiConfig.payments, {
      'bookingId': bookingId,
      'amount': amount,
      'method': switch (method) {
        PaymentMethod.creditCard => 'credit_card',
        PaymentMethod.debitCard => 'debit_card',
        PaymentMethod.upi => 'upi',
        PaymentMethod.wallet => 'wallet',
        PaymentMethod.netBanking => 'net_banking',
        PaymentMethod.cash => 'cash',
      },
      'gatewayToken': gatewayToken,
    });
    return Payment.fromJson(response['data'] as Map<String, dynamic>);
  }

  /// Creates a Stripe Checkout Session on the server and returns the URL that
  /// should be opened in a browser. The payment record starts as pending and
  /// is completed by the server webhook, not by the app.
  Future<({String paymentId, String checkoutUrl})> createCheckout({
    required String bookingId,
    required PaymentMethod method,
  }) async {
    final response = await _api.post(ApiConfig.paymentsCheckout, {
      'bookingId': bookingId,
      'method': switch (method) {
        PaymentMethod.creditCard => 'credit_card',
        PaymentMethod.debitCard => 'debit_card',
        PaymentMethod.upi => 'upi',
        PaymentMethod.wallet => 'wallet',
        PaymentMethod.netBanking => 'net_banking',
        PaymentMethod.cash => throw ArgumentError('Cash does not use checkout'),
      },
    });
    final data = response['data'] as Map<String, dynamic>;
    return (
      paymentId: data['paymentId'] as String,
      checkoutUrl: data['checkoutUrl'] as String,
    );
  }

  Future<List<Payment>> getPaymentHistory() async {
    final response = await _api.get(ApiConfig.paymentsHistory);
    final list = response['data'] as List<dynamic>?;
    if (list == null) return [];
    return list
        .map((e) => Payment.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<Payment> getPayment(String id) async {
    final response = await _api.get('${ApiConfig.payments}/$id');
    return Payment.fromJson(response['data'] as Map<String, dynamic>);
  }
}