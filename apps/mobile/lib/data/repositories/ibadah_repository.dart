import '../../core/network/api_client.dart';
import '../models/ibadah_model.dart';

/// Repository Ibadah mobile (sisa tahap 1 IB-05). Semua pemanggilan lewat
/// ApiClient (token + refresh terpusat). Muhasabah dienkripsi server —
/// ciphertext tidak pernah tersimpan di perangkat.
class IbadahRepository {
  final ApiClient _api;

  IbadahRepository(this._api);

  dynamic _unwrap(dynamic data) {
    if (data is Map && data['data'] != null) return data['data'];
    return data;
  }

  Future<IbadahSettings> getSettings() async {
    final res = await _api.dio.get('/ibadah/settings');
    return IbadahSettings.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  Future<void> putSettings(Map<String, dynamic> body) async {
    await _api.dio.put('/ibadah/settings', data: body);
  }

  Future<List<IbadahReligion>> getReligions() async {
    final res = await _api.dio.get('/ibadah/religions');
    final data = _unwrap(res.data);
    final list = data is List ? data : const [];
    return list.map((e) => IbadahReligion.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<IbadahItem>> getItems() async {
    final res = await _api.dio.get('/ibadah/items');
    final data = _unwrap(res.data);
    final list = data is List ? data : const [];
    return list.map((e) => IbadahItem.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> addItem(Map<String, dynamic> body) async {
    await _api.dio.post('/ibadah/items', data: body);
  }

  Future<void> updateItem(String id, Map<String, dynamic> body) async {
    await _api.dio.put('/ibadah/items/$id', data: body);
  }

  Future<void> deleteItem(String id) async {
    await _api.dio.delete('/ibadah/items/$id');
  }

  Future<void> log(String itemId, {num quantity = 1, String? note, DateTime? at}) async {
    await _api.dio.post('/ibadah/logs', data: {
      'itemId': itemId,
      'quantity': quantity,
      if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
      if (at != null) 'at': at.toIso8601String(),
    });
  }

  Future<List<IbadahLog>> getLogs({DateTime? from, DateTime? to, String? itemId}) async {
    final params = <String, dynamic>{};
    if (from != null) params['from'] = from.toIso8601String();
    if (to != null) params['to'] = to.toIso8601String();
    if (itemId != null) params['itemId'] = itemId;
    final res = await _api.dio.get('/ibadah/logs', queryParameters: params);
    final data = _unwrap(res.data);
    final list = data is List ? data : const [];
    return list.map((e) => IbadahLog.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> deleteLog(String id) async {
    await _api.dio.delete('/ibadah/logs/$id');
  }

  Future<IbadahSummary> getSummary() async {
    final tzOffset = DateTime.now().timeZoneOffset.inMinutes;
    final res = await _api.dio.get('/ibadah/summary', queryParameters: {'tzOffset': tzOffset});
    return IbadahSummary.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  Future<List<IbadahSchedule>> getSchedules() async {
    final res = await _api.dio.get('/ibadah/schedules');
    final data = _unwrap(res.data);
    final list = data is List ? data : const [];
    return list.map((e) => IbadahSchedule.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> addSchedule(String itemId, Map<String, dynamic> rule, {bool reminder = true}) async {
    await _api.dio.post('/ibadah/schedules', data: {
      'itemId': itemId,
      'rule': rule,
      'reminder': reminder,
    });
  }

  Future<void> deleteSchedule(String id) async {
    await _api.dio.delete('/ibadah/schedules/$id');
  }

  /// Hapus TOTAL — bukan soft delete; baris hilang permanen dari server.
  Future<void> eraseAll() async {
    await _api.dio.delete('/ibadah/data');
  }

  /// Ekspor seluruh data ibadah pribadi (hak UU PDP).
  Future<Map<String, dynamic>> exportData() async {
    final res = await _api.dio.get('/ibadah/export');
    return _unwrap(res.data) as Map<String, dynamic>;
  }
}
