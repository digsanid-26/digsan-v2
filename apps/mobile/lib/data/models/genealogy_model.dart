/// F3-04 — the family graph as returned by `GET /genealogy/me/editor` (F3-08a).
/// One node per Person; relations are Parentage (parent → child) and Union.
library;

DateTime? _date(dynamic v) => v == null ? null : DateTime.tryParse(v.toString());
List<String> _strings(dynamic v) => v is List ? v.map((e) => e.toString()).toList() : const [];

class GraphPerson {
  final String id;
  final String displayName;
  final String sex;
  final String vitalStatus;
  final String? photo;
  final bool isPlaceholder;
  final String privacy;
  final DateTime? birthDate;
  final DateTime? deathDate;
  final String? birthPlace;
  final bool hasAccount;
  /// PS-14 — orang wafat yang sudah punya data makam mendapat penanda di kanvas.
  final bool hasBurial;
  final bool isMe;

  /// `DIRECT` (may edit), `PROPOSAL` (may propose a change) or `DENY`.
  final String edit;
  final String? manage;

  /// Kinship label from the ego, e.g. "Ibu", "Kakak (seayah)"; null when unrelated.
  final String? relationLabel;
  final String? relationCode;

  const GraphPerson({
    required this.id,
    required this.displayName,
    this.sex = 'UNKNOWN',
    this.vitalStatus = 'UNKNOWN',
    this.photo,
    this.isPlaceholder = false,
    this.privacy = 'FAMILY',
    this.birthDate,
    this.deathDate,
    this.birthPlace,
    this.hasAccount = false,
    this.hasBurial = false,
    this.isMe = false,
    this.edit = 'DENY',
    this.manage,
    this.relationLabel,
    this.relationCode,
  });

  bool get isDeceased => vitalStatus == 'DECEASED';

  factory GraphPerson.fromJson(Map<String, dynamic> json) {
    final relation = json['relation'];
    return GraphPerson(
      id: json['id'] as String,
      displayName: json['displayName'] as String? ?? 'Belum diketahui',
      sex: json['sex'] as String? ?? 'UNKNOWN',
      vitalStatus: json['vitalStatus'] as String? ?? 'UNKNOWN',
      photo: json['photo'] as String?,
      isPlaceholder: json['isPlaceholder'] as bool? ?? false,
      privacy: json['privacy'] as String? ?? 'FAMILY',
      birthDate: _date(json['birthDate']),
      deathDate: _date(json['deathDate']),
      birthPlace: json['birthPlace'] as String?,
      hasAccount: json['hasAccount'] as bool? ?? false,
      hasBurial: json['hasBurial'] as bool? ?? false,
      isMe: json['isMe'] as bool? ?? false,
      edit: json['edit'] as String? ?? 'DENY',
      manage: json['manage'] as String?,
      relationLabel: relation is Map ? relation['label'] as String? : null,
      relationCode: relation is Map ? relation['code'] as String? : null,
    );
  }
}

class GraphParentage {
  final String id;
  final String parentId;
  final String childId;
  final String kind;
  final String certainty;

  /// Derived confirmation (F2-03): `PROPOSED` until the account it touches confirms.
  final String status;
  final String? unionId;
  final int? birthOrder;

  /// Who of mine asserts it: `direct` (written through the graph) and/or `tree` (my legacy tree).
  final List<String> mine;

  const GraphParentage({
    required this.id,
    required this.parentId,
    required this.childId,
    this.kind = 'BIOLOGICAL',
    this.certainty = 'CONFIRMED',
    this.status = 'CONFIRMED',
    this.unionId,
    this.birthOrder,
    this.mine = const [],
  });

  bool get proposed => status == 'PROPOSED';

  factory GraphParentage.fromJson(Map<String, dynamic> json) => GraphParentage(
        id: json['id'] as String,
        parentId: json['parentId'] as String,
        childId: json['childId'] as String,
        kind: json['kind'] as String? ?? 'BIOLOGICAL',
        certainty: json['certainty'] as String? ?? 'CONFIRMED',
        status: json['status'] as String? ?? 'CONFIRMED',
        unionId: json['unionId'] as String?,
        birthOrder: json['birthOrder'] as int?,
        mine: _strings(json['mine']),
      );
}

class GraphUnion {
  final String id;
  final String aId;
  final String? bId;
  final String kind;
  final String status;
  final String confirmStatus;
  final List<String> mine;

  const GraphUnion({
    required this.id,
    required this.aId,
    this.bId,
    this.kind = 'UNKNOWN',
    this.status = 'ONGOING',
    this.confirmStatus = 'CONFIRMED',
    this.mine = const [],
  });

  bool get proposed => confirmStatus == 'PROPOSED';

  factory GraphUnion.fromJson(Map<String, dynamic> json) => GraphUnion(
        id: json['id'] as String,
        aId: json['aId'] as String,
        bId: json['bId'] as String?,
        kind: json['kind'] as String? ?? 'UNKNOWN',
        status: json['status'] as String? ?? 'ONGOING',
        confirmStatus: json['confirmStatus'] as String? ?? 'CONFIRMED',
        mine: _strings(json['mine']),
      );
}

class GraphEditor {
  final String egoId;
  final List<GraphPerson> persons;
  final List<GraphParentage> parentages;
  final List<GraphUnion> unions;

  const GraphEditor({required this.egoId, this.persons = const [], this.parentages = const [], this.unions = const []});

  GraphPerson? person(String id) {
    for (final p in persons) {
      if (p.id == id) return p;
    }
    return null;
  }

  factory GraphEditor.fromJson(Map<String, dynamic> json) {
    List<T> list<T>(String key, T Function(Map<String, dynamic>) f) =>
        (json[key] as List? ?? const []).map((e) => f(e as Map<String, dynamic>)).toList();
    return GraphEditor(
      egoId: json['egoId'] as String,
      persons: list('persons', GraphPerson.fromJson),
      parentages: list('parentages', GraphParentage.fromJson),
      unions: list('unions', GraphUnion.fromJson),
    );
  }
}

/// A relation someone else drew that involves me and waits for my confirmation.
class PendingRelation {
  final String kind;
  final String id;
  final String description;
  final String? proposedBy;

  const PendingRelation({required this.kind, required this.id, required this.description, this.proposedBy});

  factory PendingRelation.fromJson(Map<String, dynamic> json) => PendingRelation(
        kind: json['kind'] as String,
        id: json['id'] as String,
        description: json['description'] as String? ?? '',
        proposedBy: json['proposedBy'] as String?,
      );
}

/// Body of `POST /genealogy/me/relatives`.
class AddRelativeRequest {
  /// `parent`, `child`, `partner` or `sibling`.
  final String as;
  final String of;
  final String? personId;
  final String? username;
  final Map<String, dynamic>? person;
  final String? otherParentId;
  final List<String>? sharedParentIds;
  final String? unionStatus;

  /// Parentage kind: BIOLOGICAL (default), ADOPTIVE, STEP, FOSTER, GUARDIAN.
  final String? kind;

  const AddRelativeRequest({
    required this.as,
    required this.of,
    this.personId,
    this.username,
    this.person,
    this.otherParentId,
    this.sharedParentIds,
    this.unionStatus,
    this.kind,
  });

  Map<String, dynamic> toJson() => {
        'as': as,
        'of': of,
        'personId': ?personId,
        'username': ?username,
        'person': ?person,
        'otherParentId': ?otherParentId,
        'sharedParentIds': ?sharedParentIds,
        'unionStatus': ?unionStatus,
        'kind': ?kind,
      };
}

class AddRelativeResult {
  final String personId;
  final List<String> warnings;
  const AddRelativeResult({required this.personId, this.warnings = const []});

  factory AddRelativeResult.fromJson(Map<String, dynamic> json) =>
      AddRelativeResult(personId: json['personId'] as String, warnings: _strings(json['warnings']));
}

class InvitePersonRequest {
  final String personId;
  final String? email;
  final String? phone;
  final String? message;

  const InvitePersonRequest({required this.personId, this.email, this.phone, this.message});

  Map<String, dynamic> toJson() => {
        'email': ?email,
        'phone': ?phone,
        'message': ?message,
      };
}

class PersonInvite {
  final String token;
  final String personId;
  final String personName;
  final String? personPhoto;
  final String? inviterName;
  final String? message;
  final DateTime? expiresAt;

  const PersonInvite({
    required this.token,
    required this.personId,
    required this.personName,
    this.personPhoto,
    this.inviterName,
    this.message,
    this.expiresAt,
  });

  factory PersonInvite.fromJson(Map<String, dynamic> json) {
    final person = json['person'];
    return PersonInvite(
      token: json['token'] as String,
      personId: person is Map ? person['id'] as String? ?? '' : '',
      personName: person is Map ? person['displayName'] as String? ?? 'Belum diketahui' : 'Belum diketahui',
      personPhoto: person is Map ? person['photo'] as String? : null,
      inviterName: json['inviterName'] as String?,
      message: json['message'] as String?,
      expiresAt: _date(json['expiresAt']),
    );
  }
}

class AcceptInviteResult {
  final String status;
  final String message;

  const AcceptInviteResult({required this.status, required this.message});

  factory AcceptInviteResult.fromJson(Map<String, dynamic> json) => AcceptInviteResult(
        status: json['status'] as String? ?? 'OPEN',
        message: json['message'] as String? ?? 'Undangan diterima',
      );
}

class EarlyAccessRequest {
  final String personId;
  final String email;
  final String password;
  final String? phone;

  const EarlyAccessRequest({required this.personId, required this.email, required this.password, this.phone});

  Map<String, dynamic> toJson() => {
        'email': email,
        'password': password,
        'phone': ?phone,
      };
}
