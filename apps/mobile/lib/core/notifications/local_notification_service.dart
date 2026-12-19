import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/timezone.dart' as tz;
import 'package:timezone/data/latest_all.dart' as tzdata;

/// MA-06 — notifikasi lokal terjadwal untuk pengingat (Ibadah, jatuh tempo
/// Market/Kerja). Bekerja sepenuhnya luring: tidak bergantung FCM/server.
/// Konten sensitif tetap generik (F5-14) — pengingat tidak membawa detail.
class LocalNotificationService {
  LocalNotificationService([FlutterLocalNotificationsPlugin? plugin])
      : _plugin = plugin ?? FlutterLocalNotificationsPlugin();

  final FlutterLocalNotificationsPlugin _plugin;
  bool _initialized = false;

  static const _channelId = 'digsan_reminders';
  static const _channelName = 'Pengingat';
  static const _channelDesc = 'Pengingat jadwal dan jatuh tempo dari Digsan';

  Future<void> init() async {
    if (_initialized) return;
    tzdata.initializeTimeZones();
    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    const ios = DarwinInitializationSettings(
      // Izin diminta terpisah lewat requestPermissions() saat fitur dipakai,
      // bukan saat aplikasi pertama dibuka (aturan kepatuhan toko).
      requestAlertPermission: false,
      requestBadgePermission: false,
      requestSoundPermission: false,
    );
    await _plugin.initialize(
      const InitializationSettings(android: android, iOS: ios),
      onDidReceiveNotificationResponse: _onTap,
    );
    _initialized = true;
  }

  static void _onTap(NotificationResponse response) {
    final route = response.payload;
    if (route != null && route.isNotEmpty) onTapped?.call(route);
  }

  /// Dipasang pemanggil untuk navigasi saat notifikasi disentuh.
  static void Function(String route)? onTapped;

  /// Minta izin notifikasi — panggil saat pengguna mengaktifkan pengingat,
  /// bukan saat pertama buka aplikasi. Mengembalikan true bila diizinkan.
  Future<bool> requestPermissions() async {
    await init();
    var granted = true;
    final androidImpl = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (androidImpl != null) {
      granted = await androidImpl.requestNotificationsPermission() ?? false;
    }
    final iosImpl = _plugin.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();
    if (iosImpl != null) {
      granted = await iosImpl.requestPermissions(alert: true, badge: true, sound: true) ?? granted;
    }
    return granted;
  }

  NotificationDetails get _details => const NotificationDetails(
        android: AndroidNotificationDetails(
          _channelId,
          _channelName,
          channelDescription: _channelDesc,
          importance: Importance.high,
          priority: Priority.high,
        ),
        iOS: DarwinNotificationDetails(),
      );

  int _idOf(String key) => key.hashCode & 0x7fffffff;

  /// Jadwalkan pengingat pada waktu lokal tertentu. [key] stabil per jadwal
  /// agar penjadwalan ulang menimpa, bukan menggandakan.
  Future<void> schedule({
    required String key,
    required String title,
    required String body,
    required DateTime at,
    String? route,
  }) async {
    await init();
    if (at.isBefore(DateTime.now())) {
      debugPrint('pengingat $key: waktu sudah lewat, tidak dijadwalkan');
      return;
    }
    await _plugin.zonedSchedule(
      _idOf(key),
      title,
      body,
      tz.TZDateTime.from(at, tz.local),
      _details,
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      // Diperlukan oleh v18 meski usang — hanya dipakai iOS < 10.
      // ignore: deprecated_member_use
      uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
      payload: route,
    );
  }

  /// Pengingat langsung (untuk uji coba di pengaturan).
  Future<void> showNow({required String key, required String title, required String body, String? route}) async {
    await init();
    await _plugin.show(_idOf(key), title, body, _details, payload: route);
  }

  Future<void> cancel(String key) async {
    await init();
    await _plugin.cancel(_idOf(key));
  }

  Future<void> cancelAll() async {
    await init();
    await _plugin.cancelAll();
  }
}
