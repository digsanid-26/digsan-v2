import 'package:dio/dio.dart';
import '../../core/constants/api_constants.dart';
import '../../core/network/api_client.dart';
import '../models/market_model.dart';

/// MK-16 — Repository Market mobile. Semua pemanggilan lewat ApiClient
/// (token + refresh terpusat), tidak ada fetch manual.
class MarketRepository {
  final ApiClient _api;

  MarketRepository(this._api);

  dynamic _unwrap(dynamic data) {
    if (data is Map && data['data'] != null) return data['data'];
    return data;
  }

  /// Berkas media server: path relatif `/api/uploads/...` → URL penuh satu origin.
  static String mediaUrl(String path) {
    if (path.startsWith('http')) return path;
    return '${ApiConstants.wsUrl}$path';
  }

  Future<List<MarketCategoryModel>> getCategories() async {
    final res = await _api.dio.get('/market/categories');
    final list = _unwrap(res.data);
    if (list is List) {
      return list.map((e) => MarketCategoryModel.fromJson(e as Map<String, dynamic>)).toList();
    }
    return [];
  }

  Future<List<MarketListingModel>> search({String? text, String? mode, String? categoryId}) async {
    final params = <String, dynamic>{};
    if (text != null && text.isNotEmpty) params['text'] = text;
    if (mode != null) params['mode'] = mode;
    if (categoryId != null) params['categoryId'] = categoryId;
    final res = await _api.dio.get('/market/listings', queryParameters: params);
    final data = _unwrap(res.data);
    final list = data is Map && data['items'] != null ? data['items'] as List : data is List ? data : const [];
    return list.map((e) => MarketListingModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<MarketListingModel>> myListings() async {
    final res = await _api.dio.get('/market/listings/mine');
    final data = _unwrap(res.data);
    final list = data is List ? data : const [];
    return list.map((e) => MarketListingModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<MarketListingModel> getListing(String id) async {
    final res = await _api.dio.get('/market/listings/$id');
    return MarketListingModel.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  /// Versi mentah — untuk isOwner/kinSteps yang tidak masuk model.
  Future<Map<String, dynamic>> getListingRaw(String id) async {
    final res = await _api.dio.get('/market/listings/$id');
    return _unwrap(res.data) as Map<String, dynamic>;
  }

  Future<String> createListing(Map<String, dynamic> body) async {
    final res = await _api.dio.post('/market/listings', data: body);
    final data = _unwrap(res.data);
    return data['id'] as String;
  }

  /// Unggah foto tawaran — server me-re-encode (EXIF lokasi kamera hilang).
  Future<void> uploadListingPhotos(String listingId, List<String> filePaths) async {
    final form = FormData();
    for (final p in filePaths) {
      form.files.add(MapEntry('files', await MultipartFile.fromFile(p)));
    }
    await _api.dio.post('/market/listings/$listingId/photos', data: form);
  }

  Future<String> requestDeal(String listingId, {String? message}) async {
    final res = await _api.dio.post('/market/listings/$listingId/deals', data: {
      'message': ?message,
    });
    final data = _unwrap(res.data);
    return data['id'] as String;
  }

  Future<List<MarketDealModel>> myDeals() async {
    final res = await _api.dio.get('/market/deals');
    final data = _unwrap(res.data);
    final list = data is List ? data : data is Map && data['items'] != null ? data['items'] as List : const [];
    return list.map((e) => MarketDealModel.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<Map<String, dynamic>> getDeal(String id) async {
    final res = await _api.dio.get('/market/deals/$id');
    return _unwrap(res.data) as Map<String, dynamic>;
  }

  Future<void> dealAction(String dealId, String action) async {
    await _api.dio.post('/market/deals/$dealId/$action');
  }

  /// Konfirmasi serah-terima — dua pihak selalu diperlukan, itu pagar P4.
  Future<Map<String, dynamic>> confirmHandover(String dealId, String kind, {List<String>? photos, String? note}) async {
    final res = await _api.dio.post('/market/deals/$dealId/handover/$kind', data: {
      if (photos != null && photos.isNotEmpty) 'photos': photos,
      if (note != null && note.isNotEmpty) 'note': note,
    });
    return _unwrap(res.data) as Map<String, dynamic>;
  }

  /// Unggah foto kondisi serah-terima (maks 3 per panggilan — pagar server).
  Future<List<String>> uploadHandoverPhotos(String dealId, List<String> filePaths) async {
    final form = FormData();
    for (final p in filePaths.take(3)) {
      form.files.add(MapEntry('files', await MultipartFile.fromFile(p)));
    }
    final res = await _api.dio.post('/market/deals/$dealId/handover-photos', data: form);
    final data = _unwrap(res.data);
    return (data['urls'] as List).map((e) => e.toString()).toList();
  }
}
