import 'api_service.dart';
import '../config/api_config.dart';
import '../models/offer.dart';


class OfferService {
  static final OfferService _instance = OfferService._internal();
  factory OfferService() => _instance;
  OfferService._internal();

  final _api = ApiService();

  Future<List<Offer>> getOffers() async {
    final response = await _api.get(ApiConfig.offers);
    final list = response['data'] as List<dynamic>?;
    if (list == null) return [];
    return list.map((e) => Offer.fromJson(e as Map<String, dynamic>)).toList();
  }

  /// Checks that a code is currently redeemable. The final discount is
  /// recalculated by the server when the booking is created.
  Future<({String code, String title})> validateOffer(String code) async {
    final response = await _api.post(ApiConfig.offersValidate, {'code': code});
    final data = response['data'] as Map<String, dynamic>;
    return (
      code: data['code'] as String,
      title: data['title'] as String,
    );
  }
}
