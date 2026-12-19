import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import '../network/api_client.dart';

/// MA-05 — push notification FCM. Implementasi penuh, tetapi inisialisasi
/// GAGAL AMAN bila proyek Firebase belum dipasang (google-services.json /
/// GoogleService-Info.plist belum ada — langkah aktivasi: docs/MOBILE_PUSH.md).
/// Tanpa konfigurasi itu, `init()` menangkap error dan push menjadi dorman;
/// aplikasi berjalan penuh. Begitu berkas dipasang dan langkah gradle/Xcode
/// diikuti, push aktif tanpa perlu mengubah kode ini.
///
/// Isi notifikasi sensitif tetap generik (F5-14): payload hanya membawa
/// jenis + rute tujuan, bukan isi pesan/nama pengirim.
class PushNotificationService {
  PushNotificationService(this._api);

  final ApiClient _api;
  FirebaseMessaging? _messaging;
  bool _active = false;
  String? _currentToken;

  bool get isActive => _active;

  /// Dipasang pemanggil untuk navigasi saat notifikasi push disentuh.
  void Function(String route)? onTapped;

  Future<void> init() async {
    try {
      await Firebase.initializeApp();
    } catch (e) {
      // Tanpa google-services.json / plist, initializeApp gagal → dorman.
      debugPrint('push: Firebase belum dikonfigurasi, push dorman');
      return;
    }
    try {
      _messaging = FirebaseMessaging.instance;
      // iOS: izin diminta di sini karena push memang fitur yang diaktifkan
      // pengguna dengan login; Android 13+ memakai izin notifikasi lokal.
      await _messaging!.requestPermission(alert: true, badge: true, sound: true);
      _currentToken = await _messaging!.getToken();
      _active = _currentToken != null;
      if (_active) {
        await _registerToken(_currentToken!);
        _messaging!.onTokenRefresh.listen((t) {
          _currentToken = t;
          _registerToken(t);
        });
        // Sentuhan notifikasi saat aplikasi di latar → buka rute payload.
        FirebaseMessaging.onMessageOpenedApp.listen(_navigate);
        final initial = await _messaging!.getInitialMessage();
        if (initial != null) _navigate(initial);
      }
    } catch (e) {
      debugPrint('push: inisialisasi messaging gagal ($e)');
      _active = false;
    }
  }

  void _navigate(RemoteMessage message) {
    final route = message.data['route'] as String?;
    if (route != null && route.isNotEmpty) onTapped?.call(route);
  }

  Future<void> _registerToken(String token) async {
    try {
      await _api.dio.post('/notifications/device-token', data: {
        'token': token,
        'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android',
      });
    } catch (e) {
      debugPrint('push: gagal mendaftarkan token ($e)');
    }
  }

  /// Panggil saat login berhasil — token mungkin baru ada setelah izin diberikan.
  Future<void> onLoggedIn() async {
    if (!_active) return;
    final token = _currentToken ?? await _messaging?.getToken();
    if (token != null) {
      _currentToken = token;
      await _registerToken(token);
    }
  }

  /// Cabut token saat logout agar notifikasi tidak nyasar ke pemakai berikutnya.
  Future<void> unregister() async {
    final token = _currentToken;
    if (token == null) return;
    try {
      await _api.dio.delete('/notifications/device-token/${Uri.encodeComponent(token)}');
    } catch (_) {
      // best-effort: token kedaluwarsa dibersihkan server
    }
    _currentToken = null;
  }
}
