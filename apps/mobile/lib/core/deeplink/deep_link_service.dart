import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart';
import 'package:go_router/go_router.dart';
import 'deep_link_mapper.dart';

/// MA-07 — mendengarkan tautan masuk (saat aplikasi hidup maupun dibuka dari
/// tautan) dan mengarahkan ke layar yang tepat. Tautan yang belum punya
/// padanan layar di mobile dibiarkan — browser fallback menanganinya.
class DeepLinkService {
  DeepLinkService(this.router);

  final GoRouter router;
  final AppLinks _appLinks = AppLinks();
  StreamSubscription<Uri>? _sub;

  /// Rute tertunda untuk tautan yang memerlukan login. Static agar redirect
  /// go_router (yang tidak mengenal service ini) dapat membacanya.
  static String? pendingRoute;

  /// Ambil sekaligus kosongkan rute tertunda — dipanggil redirect router
  /// tepat setelah autentikasi berhasil.
  static String? consumePending() {
    final r = pendingRoute;
    pendingRoute = null;
    return r;
  }

  Future<void> init() async {
    // Tautan pembuka (cold start)
    try {
      final initial = await _appLinks.getInitialLink();
      if (initial != null) _handle(initial);
    } catch (e) {
      debugPrint('deep link initial error: $e');
    }
    // Tautan saat aplikasi berjalan
    _sub = _appLinks.uriLinkStream.listen(_handle, onError: (Object e) {
      debugPrint('deep link stream error: $e');
    });
  }

  void _handle(Uri uri) {
    final target = mapDeepLink(uri);
    if (target == null) return;
    debugPrint('deep link: ${uri.path} → ${target.route}');
    if (target.requiresAuth) {
      // Selalu simpan — bila ternyata sudah login, redirect membiarkan go()
      // dan konsumsi tidak pernah terjadi (tidak masalah; nilai basi hanya
      // dipakai bila memang ada).
      pendingRoute = target.route;
    }
    router.go(target.route);
  }

  void dispose() {
    _sub?.cancel();
  }
}
