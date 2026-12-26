/// PS-10/11 — model data Persemayaman untuk mobile.
/// Bentuk mengikuti respons `GET /genealogy/persons/:id/burial` (sama dengan web).
class BurialPhotoModel {
  final String id;
  final String url;
  final String kind;
  final String? caption;
  final bool isPrimary;

  const BurialPhotoModel({
    required this.id,
    required this.url,
    required this.kind,
    this.caption,
    this.isPrimary = false,
  });

  factory BurialPhotoModel.fromJson(Map<String, dynamic> json) => BurialPhotoModel(
        id: json['id'] as String,
        url: json['url'] as String,
        kind: json['kind'] as String? ?? 'GRAVE',
        caption: json['caption'] as String?,
        isPrimary: json['isPrimary'] as bool? ?? false,
      );
}

class BurialModel {
  final String placeKind;
  final String? cemeteryName;
  final String? address;
  final String? region;
  final String? block;
  final String? plotRow;
  final String? plotNumber;
  final String? directions;
  final double? latitude;
  final double? longitude;
  final int? accuracyM;
  final String locationVisibility;
  final String? burialDate;
  final String burialDatePrecision;
  final bool showHijri;
  final String? epitaph;
  final String? prayerPreset;
  final bool showNasab;
  final bool allowIndexing;
  final String? publicCode;
  final String? qrInstalledAt;
  final int version;
  final bool locationHidden;
  final List<BurialPhotoModel> photos;

  const BurialModel({
    required this.placeKind,
    this.cemeteryName,
    this.address,
    this.region,
    this.block,
    this.plotRow,
    this.plotNumber,
    this.directions,
    this.latitude,
    this.longitude,
    this.accuracyM,
    required this.locationVisibility,
    this.burialDate,
    required this.burialDatePrecision,
    required this.showHijri,
    this.epitaph,
    this.prayerPreset,
    required this.showNasab,
    required this.allowIndexing,
    this.publicCode,
    this.qrInstalledAt,
    required this.version,
    this.locationHidden = false,
    this.photos = const [],
  });

  bool get hasLocation => latitude != null && longitude != null;

  /// Alamat makam yang ramah dibaca: blok/baris/petak + TPU + wilayah.
  String get plotLabel {
    final parts = <String>[
      if (block != null && block!.isNotEmpty) 'Blok $block',
      if (plotRow != null && plotRow!.isNotEmpty) 'baris $plotRow',
      if (plotNumber != null && plotNumber!.isNotEmpty) 'petak $plotNumber',
    ];
    return parts.join(' · ');
  }

  factory BurialModel.fromJson(Map<String, dynamic> json) => BurialModel(
        placeKind: json['placeKind'] as String? ?? 'PUBLIC_CEMETERY',
        cemeteryName: json['cemeteryName'] as String?,
        address: json['address'] as String?,
        region: json['region'] as String?,
        block: json['block'] as String?,
        plotRow: json['plotRow'] as String?,
        plotNumber: json['plotNumber'] as String?,
        directions: json['directions'] as String?,
        latitude: json['latitude'] != null ? double.tryParse(json['latitude'].toString()) : null,
        longitude: json['longitude'] != null ? double.tryParse(json['longitude'].toString()) : null,
        accuracyM: json['accuracyM'] as int?,
        locationVisibility: json['locationVisibility'] as String? ?? 'PUBLIC',
        burialDate: json['burialDate'] as String?,
        burialDatePrecision: json['burialDatePrecision'] as String? ?? 'UNKNOWN',
        showHijri: json['showHijri'] as bool? ?? false,
        epitaph: json['epitaph'] as String?,
        prayerPreset: json['prayerPreset'] as String?,
        showNasab: json['showNasab'] as bool? ?? true,
        allowIndexing: json['allowIndexing'] as bool? ?? false,
        publicCode: json['publicCode'] as String?,
        qrInstalledAt: json['qrInstalledAt'] as String?,
        version: json['version'] as int? ?? 0,
        locationHidden: json['locationHidden'] as bool? ?? false,
        photos: (json['photos'] as List? ?? const [])
            .map((e) => BurialPhotoModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );
}

class BurialPermission {
  final String edit; // DIRECT / PROPOSAL / DENY
  final String editReason;
  final String qr;
  final String qrReason;

  const BurialPermission({required this.edit, required this.editReason, required this.qr, required this.qrReason});

  factory BurialPermission.fromJson(Map<String, dynamic> json) => BurialPermission(
        edit: (json['edit'] as Map?)?['decision'] as String? ?? 'DENY',
        editReason: (json['edit'] as Map?)?['reason'] as String? ?? '',
        qr: (json['qr'] as Map?)?['decision'] as String? ?? 'DENY',
        qrReason: (json['qr'] as Map?)?['reason'] as String? ?? '',
      );
}

class BurialEditorData {
  final BurialModel? burial;
  final BurialPermission permission;

  const BurialEditorData({this.burial, required this.permission});

  factory BurialEditorData.fromJson(Map<String, dynamic> json) => BurialEditorData(
        burial: json['burial'] != null ? BurialModel.fromJson(json['burial'] as Map<String, dynamic>) : null,
        permission: BurialPermission.fromJson((json['permission'] as Map? ?? const {}).cast<String, dynamic>()),
      );
}
