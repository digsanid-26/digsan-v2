import 'package:dio/dio.dart';
import '../../core/network/api_client.dart';
import '../models/burial_model.dart';

/// PS-10/11 — Repository Persemayaman mobile. Endpoint sama dengan web;
/// semua pemanggilan lewat ApiClient (token + refresh terpusat).
class BurialRepository {
  final ApiClient _api;

  BurialRepository(this._api);

  dynamic _unwrap(dynamic data) {
    if (data is Map && data['data'] != null) return data['data'];
    return data;
  }

  Future<BurialEditorData> getBurial(String personId) async {
    final res = await _api.dio.get('/genealogy/persons/$personId/burial');
    return BurialEditorData.fromJson((_unwrap(res.data) as Map).cast<String, dynamic>());
  }

  /// Simpan data makam. Mengembalikan true bila teraplikasi langsung;
  /// false bila terkirim sebagai usulan (pihak PROPOSAL).
  Future<bool> putBurial(String personId, Map<String, dynamic> payload) async {
    final res = await _api.dio.put('/genealogy/persons/$personId/burial', data: payload);
    final data = _unwrap(res.data);
    return !(data is Map && data['proposed'] == true);
  }

  Future<void> uploadPhoto(String personId, String filePath, {String kind = 'GRAVE', String? caption}) async {
    final form = FormData();
    form.files.add(MapEntry('file', await MultipartFile.fromFile(filePath)));
    form.fields.add(MapEntry('kind', kind));
    if (caption != null && caption.isNotEmpty) form.fields.add(MapEntry('caption', caption));
    await _api.dio.post('/genealogy/persons/$personId/burial/photos', data: form);
  }

  Future<String> activateCode(String personId) async {
    final res = await _api.dio.post('/genealogy/persons/$personId/burial/code');
    final data = _unwrap(res.data);
    return data['code'] as String;
  }

  /// Berkas QR (PNG) sebagai byte — untuk dibagikan/disimpan di perangkat.
  Future<List<int>> downloadQrPng(String personId) async {
    final res = await _api.dio.get<List<int>>(
      '/genealogy/persons/$personId/burial/qr?format=png',
      options: Options(responseType: ResponseType.bytes),
    );
    return res.data ?? const [];
  }

  static String memorialUrl(String code) => 'https://digsan.id/m/$code';
}
