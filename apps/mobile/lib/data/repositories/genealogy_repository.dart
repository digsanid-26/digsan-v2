import '../../core/network/api_client.dart';
import '../models/genealogy_model.dart';

/// F3-04 — the family graph API (`/genealogy/...`, F3-08a). Replaces the legacy
/// `/trees/:id/members` list, which had no relations.
class GenealogyRepository {
  final ApiClient _api;

  GenealogyRepository(this._api);

  dynamic _unwrap(dynamic data) {
    if (data is Map && data.containsKey('data')) return data['data'];
    return data;
  }

  Future<GraphEditor> getEditor() async {
    final res = await _api.dio.get('/genealogy/me/editor');
    return GraphEditor.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  Future<AddRelativeResult> addRelative(AddRelativeRequest req) async {
    final res = await _api.dio.post('/genealogy/me/relatives', data: req.toJson());
    return AddRelativeResult.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  /// Withdraw my claim on a relation (`kind`: `PARENTAGE` or `UNION`).
  Future<void> retractRelation(String kind, String id) async {
    await _api.dio.delete('/genealogy/relations/${kind.toLowerCase()}/$id');
  }

  /// Only a person without an account that only I recorded can be deleted.
  Future<void> deletePerson(String personId) async {
    await _api.dio.delete('/genealogy/persons/$personId');
  }

  Future<void> invitePerson(InvitePersonRequest req) async {
    await _api.dio.post('/genealogy/persons/${req.personId}/invite', data: req.toJson());
  }

  Future<List<PersonInvite>> myInvites() async {
    final res = await _api.dio.get('/genealogy/invites');
    final list = _unwrap(res.data);
    if (list is! List) return [];
    return list.map((e) => PersonInvite.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<AcceptInviteResult> acceptInvite(String token) async {
    final res = await _api.dio.post('/genealogy/invites/$token/accept');
    return AcceptInviteResult.fromJson(_unwrap(res.data) as Map<String, dynamic>);
  }

  Future<void> createEarlyAccess(EarlyAccessRequest req) async {
    await _api.dio.post('/genealogy/persons/${req.personId}/early-access', data: req.toJson());
  }

  Future<List<PendingRelation>> pendingRelations() async {
    final res = await _api.dio.get('/genealogy/relations/pending');
    final list = _unwrap(res.data);
    if (list is! List) return [];
    return list.map((e) => PendingRelation.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> decideRelation(String kind, String id, {required bool approve}) async {
    await _api.dio.patch('/genealogy/relations/${kind.toLowerCase()}/$id', data: {'approve': approve});
  }
}
