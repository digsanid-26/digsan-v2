// Model fitur Ibadah (IB-05 mobile). Semua data bersifat pribadi mutlak —
// tidak pernah tampil di profil publik, papan peringkat, atau analitik.

class IbadahReligion {
  final String key;
  final String name;
  final List<IbadahTemplate> templates;

  IbadahReligion({required this.key, required this.name, required this.templates});

  factory IbadahReligion.fromJson(Map<String, dynamic> j) => IbadahReligion(
        key: j['key'] as String? ?? '',
        name: j['name'] as String? ?? '',
        templates: (j['templates'] as List? ?? [])
            .map((e) => IbadahTemplate.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class IbadahTemplate {
  final String id;
  final String key;
  final String name;
  final String kind; // PLUS | MINUS | REPENT
  final num defaultWeight;
  final String? unit;
  final bool draft;

  IbadahTemplate({
    required this.id,
    required this.key,
    required this.name,
    required this.kind,
    required this.defaultWeight,
    this.unit,
    required this.draft,
  });

  factory IbadahTemplate.fromJson(Map<String, dynamic> j) => IbadahTemplate(
        id: j['id'] as String? ?? '',
        key: j['key'] as String? ?? '',
        name: j['name'] as String? ?? '',
        kind: j['kind'] as String? ?? 'PLUS',
        defaultWeight: j['defaultWeight'] as num? ?? 1,
        unit: j['unit'] as String?,
        draft: j['draft'] as bool? ?? true,
      );
}

class IbadahSettings {
  final String? religionKey;
  final bool minusEnabled;
  final String timezone;
  final double? lat;
  final double? lng;
  final String? quietStart;
  final String? quietEnd;
  final bool configured;

  IbadahSettings({
    this.religionKey,
    required this.minusEnabled,
    required this.timezone,
    this.lat,
    this.lng,
    this.quietStart,
    this.quietEnd,
    required this.configured,
  });

  factory IbadahSettings.fromJson(Map<String, dynamic> j) => IbadahSettings(
        religionKey: j['religionKey'] as String?,
        minusEnabled: j['minusEnabled'] as bool? ?? false,
        timezone: j['timezone'] as String? ?? 'Asia/Jakarta',
        lat: (j['lat'] as num?)?.toDouble(),
        lng: (j['lng'] as num?)?.toDouble(),
        quietStart: j['quietStart'] as String?,
        quietEnd: j['quietEnd'] as String?,
        configured: j['configured'] as bool? ?? false,
      );
}

class IbadahItem {
  final String id;
  final String? templateId;
  final String name;
  final String kind; // PLUS | MINUS | REPENT
  final num weight;
  final bool hidden;
  final num? target;
  final String? unit;
  final bool custom;

  IbadahItem({
    required this.id,
    this.templateId,
    required this.name,
    required this.kind,
    required this.weight,
    required this.hidden,
    this.target,
    this.unit,
    required this.custom,
  });

  factory IbadahItem.fromJson(Map<String, dynamic> j) => IbadahItem(
        id: j['id'] as String? ?? '',
        templateId: j['templateId'] as String?,
        name: j['name'] as String? ?? '',
        kind: j['kind'] as String? ?? 'PLUS',
        weight: j['weight'] as num? ?? 1,
        hidden: j['hidden'] as bool? ?? false,
        target: j['target'] as num?,
        unit: j['unit'] as String?,
        custom: j['custom'] as bool? ?? false,
      );
}

class IbadahPeriodScore {
  final num plus;
  final num minus;
  final num net;

  IbadahPeriodScore({required this.plus, required this.minus, required this.net});

  factory IbadahPeriodScore.fromJson(Map<String, dynamic> j) => IbadahPeriodScore(
        plus: j['plus'] as num? ?? 0,
        minus: j['minus'] as num? ?? 0,
        net: j['net'] as num? ?? 0,
      );
}

class IbadahSummary {
  final bool configured;
  final String? religionKey;
  final bool minusEnabled;
  final IbadahPeriodScore day;
  final IbadahPeriodScore week;
  final IbadahPeriodScore month;
  final IbadahPeriodScore year;
  final int streak;
  final List<String> badges;
  final IbadahPeriodScore kemarin;
  final IbadahPeriodScore mingguLalu;
  final IbadahPeriodScore bulanLalu;

  IbadahSummary({
    required this.configured,
    this.religionKey,
    required this.minusEnabled,
    required this.day,
    required this.week,
    required this.month,
    required this.year,
    required this.streak,
    required this.badges,
    required this.kemarin,
    required this.mingguLalu,
    required this.bulanLalu,
  });

  factory IbadahSummary.fromJson(Map<String, dynamic> j) {
    final periods = j['periods'] as Map<String, dynamic>? ?? {};
    final perbandingan = j['perbandingan'] as Map<String, dynamic>? ?? {};
    IbadahPeriodScore sc(dynamic v) =>
        v is Map<String, dynamic> ? IbadahPeriodScore.fromJson(v) : IbadahPeriodScore(plus: 0, minus: 0, net: 0);
    return IbadahSummary(
      configured: j['configured'] as bool? ?? false,
      religionKey: j['religionKey'] as String?,
      minusEnabled: j['minusEnabled'] as bool? ?? false,
      day: sc(periods['day']),
      week: sc(periods['week']),
      month: sc(periods['month']),
      year: sc(periods['year']),
      streak: j['streak'] is num ? (j['streak'] as num).toInt() : (j['streak'] is Map ? ((j['streak'] as Map)['days'] as num? ?? 0).toInt() : 0),
      badges: (j['badges'] as List? ?? []).map((e) => e is Map ? (e['key'] ?? e['name'] ?? '').toString() : e.toString()).toList(),
      kemarin: sc(perbandingan['kemarin']),
      mingguLalu: sc(perbandingan['mingguLalu']),
      bulanLalu: sc(perbandingan['bulanLalu']),
    );
  }
}

class IbadahLog {
  final String id;
  final String itemId;
  final String itemName;
  final String kind;
  final DateTime at;
  final num quantity;
  final num weight;
  final num value;
  final String? note;

  IbadahLog({
    required this.id,
    required this.itemId,
    required this.itemName,
    required this.kind,
    required this.at,
    required this.quantity,
    required this.weight,
    required this.value,
    this.note,
  });

  factory IbadahLog.fromJson(Map<String, dynamic> j) => IbadahLog(
        id: j['id'] as String? ?? '',
        itemId: j['itemId'] as String? ?? '',
        itemName: j['itemName'] as String? ?? '',
        kind: j['kind'] as String? ?? 'PLUS',
        at: DateTime.tryParse(j['at']?.toString() ?? '') ?? DateTime.now(),
        quantity: j['quantity'] as num? ?? 1,
        weight: j['weight'] as num? ?? 1,
        value: j['value'] as num? ?? 0,
        note: j['note'] as String?,
      );
}

class IbadahSchedule {
  final String id;
  final String itemId;
  final String itemName;
  final Map<String, dynamic> rule;
  final bool reminder;

  IbadahSchedule({
    required this.id,
    required this.itemId,
    required this.itemName,
    required this.rule,
    required this.reminder,
  });

  factory IbadahSchedule.fromJson(Map<String, dynamic> j) => IbadahSchedule(
        id: j['id'] as String? ?? '',
        itemId: j['itemId'] as String? ?? '',
        itemName: j['itemName'] as String? ?? j['item']?['name']?.toString() ?? '',
        rule: j['rule'] is Map<String, dynamic> ? j['rule'] as Map<String, dynamic> : <String, dynamic>{},
        reminder: j['reminder'] as bool? ?? true,
      );
}
