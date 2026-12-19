/// MA-07 — pemetaan tautan web → rute dalam aplikasi. Murni agar mudah diuji.
///
/// Kebijakan pemetaan: layar mobile belum memparitaskan semua fitur web, jadi
/// tiap tautan diarahkan ke layar aplikasi TERDEKAT yang sudah ada. Tautan
/// yang belum punya padanan mengembalikan null (fallback: buka di browser).
library;

class DeepLinkTarget {
  const DeepLinkTarget(this.route, {this.requiresAuth = true});

  /// Rute go_router tujuan.
  final String route;

  /// true bila layar tujuan memerlukan login — bila belum login, rute disimpan
  /// dan dijalankan setelah autentikasi berhasil.
  final bool requiresAuth;
}

/// Host yang diakui sebagai tautan Digsan.
const _hosts = {'digsan.id', 'app.digsan.id', 'www.digsan.id'};

/// Petakan URL masuk menjadi rute aplikasi, atau null bila tidak dikenal.
DeepLinkTarget? mapDeepLink(Uri uri) {
  if (uri.scheme != 'https' && uri.scheme != 'http') return null;
  if (!_hosts.contains(uri.host)) return null;

  final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  if (segments.isEmpty) return null;
  final head = segments[0];
  final rest = segments.length > 1 ? segments.sublist(1) : <String>[];

  switch (head) {
    // Halaman keluarga publik & profil singkat → silsilah (layar terdekat).
    case 'family':
    case 'id':
      return const DeepLinkTarget('/tree');

    // Undangan anggota keluarga — penerima harus login/daftar dulu.
    case 'invite':
      if (rest.isEmpty) return null;
      return DeepLinkTarget('/login', requiresAuth: false);

    // Market belum ada di mobile — beritahu lewat null agar fallback web.
    case 'm':
      return null;

    // Halaman investasi publik belum ada padanannya di mobile.
    case 'invest':
      return null;

    // Kerja: paritas layar sudah ada.
    case 'kerja':
      if (rest.isEmpty) return const DeepLinkTarget('/job');
      switch (rest[0]) {
        case 'search':
          return const DeepLinkTarget('/job/search');
        case 'workers':
          return const DeepLinkTarget('/job/workers');
        case 'orders':
          return const DeepLinkTarget('/job/orders');
        case 'category':
          return rest.length > 1 ? DeepLinkTarget('/job/category/${rest[1]}') : const DeepLinkTarget('/job');
        case 'service':
          return rest.length > 1 ? DeepLinkTarget('/job/service/${rest[1]}') : const DeepLinkTarget('/job');
        case 'worker':
          return rest.length > 1 ? DeepLinkTarget('/job/worker/${rest[1]}') : const DeepLinkTarget('/job');
        case 'order':
          return rest.length > 1 ? DeepLinkTarget('/job/order/${rest[1]}') : const DeepLinkTarget('/job/orders');
      }
      return const DeepLinkTarget('/job');
  }
  return null;
}
