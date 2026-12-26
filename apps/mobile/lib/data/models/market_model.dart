// MK-16 — Model Market mobile. Selaras dengan respons API web:
// snake_case dari server dipetakan apa adanya, tanpa improvisasi.

class MarketCategoryModel {
  final String id;
  final String name;
  final String slug;
  final bool forbidden;

  MarketCategoryModel({required this.id, required this.name, required this.slug, required this.forbidden});

  factory MarketCategoryModel.fromJson(Map<String, dynamic> j) => MarketCategoryModel(
        id: j['id'] as String,
        name: j['name'] as String? ?? '',
        slug: j['slug'] as String? ?? '',
        forbidden: j['forbidden'] as bool? ?? false,
      );
}

class MarketListingModel {
  final String id;
  final String mode; // JUAL|SEWA|PINJAM|BERI|TUKAR|CARI
  final String title;
  final String? description;
  final double? price;
  final String status;
  final String circle;
  final String? district;
  final List<String> photos;
  final String? relationLabel; // label hubungan pemilik — nyata dari server
  final String? ownerName;
  final String? ownerId;
  final String? categoryName;

  MarketListingModel({
    required this.id,
    required this.mode,
    required this.title,
    this.description,
    this.price,
    required this.status,
    required this.circle,
    this.district,
    this.photos = const [],
    this.relationLabel,
    this.ownerName,
    this.ownerId,
    this.categoryName,
  });

  factory MarketListingModel.fromJson(Map<String, dynamic> j) => MarketListingModel(
        id: j['id'] as String,
        mode: j['mode'] as String? ?? 'JUAL',
        title: j['title'] as String? ?? '',
        description: j['description'] as String?,
        price: j['price'] == null ? null : double.tryParse(j['price'].toString()),
        status: j['status'] as String? ?? 'AKTIF',
        circle: j['circle'] as String? ?? 'BESAR',
        district: j['district'] as String?,
        photos: (j['photos'] as List?)
          ?.map((e) => e is Map ? (e['url'] ?? '').toString() : e.toString())
          .where((x) => x.isNotEmpty)
          .toList() ??
      const [],
        relationLabel: j['relationLabel'] as String?,
        ownerName: (j['owner'] is Map) ? j['owner']['name'] as String? : j['ownerName'] as String?,
        ownerId: j['ownerId'] as String?,
        categoryName: (j['category'] is Map) ? j['category']['name'] as String? : null,
      );
}

class MarketDealModel {
  final String id;
  final String listingId;
  final String status;
  final String? serialNo;
  final double? agreedPrice;
  final bool isOwner;
  final String? otherPartyName;
  final String? otherPartyPhone; // baru terbuka setelah DISEPAKATI — dari server
  final String? listingTitle;
  final String? listingMode;
  final String? paymentStatus;

  MarketDealModel({
    required this.id,
    required this.listingId,
    required this.status,
    this.serialNo,
    this.agreedPrice,
    this.isOwner = false,
    this.otherPartyName,
    this.otherPartyPhone,
    this.listingTitle,
    this.listingMode,
    this.paymentStatus,
  });

  factory MarketDealModel.fromJson(Map<String, dynamic> j) => MarketDealModel(
        id: j['id'] as String,
        listingId: j['listingId'] as String? ?? (j['listing'] is Map ? j['listing']['id'] as String? ?? '' : ''),
        status: j['status'] as String? ?? '',
        serialNo: j['serialNo'] as String?,
        agreedPrice: j['agreedPrice'] == null ? null : double.tryParse(j['agreedPrice'].toString()),
        isOwner: (j['isOwner'] as bool?) ?? (j['myRole'] == 'owner'),
        otherPartyName: j['otherParty'] is Map ? j['otherParty']['name'] as String? : j['otherPartyName'] as String?,
        otherPartyPhone: j['otherParty'] is Map ? j['otherParty']['phone'] as String? : null,
        listingTitle: j['listing'] is Map ? j['listing']['title'] as String? : null,
        listingMode: j['listing'] is Map ? j['listing']['mode'] as String? : null,
        paymentStatus: j['payment'] is Map ? j['payment']['status'] as String? : null,
      );
}
