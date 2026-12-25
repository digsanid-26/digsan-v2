import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../../core/notifications/local_notification_service.dart';
import 'ibadah_schedule.dart';
import 'prayer_times.dart';
import 'hijri.dart';

/// IB-09 — Penyinkron pengingat ibadah mobile. Semua resolusi terjadi DI
/// PERANGKAT dan notifikasi dijadwalkan lokal (luring, tetap berbunyi dalam
/// mode pesawat); server hanya menyimpan aturan dan tidak pernah menerima
/// jadwal hasil hitungan. Konten notifikasi generik (F5-14).
///
/// Keterbatasan jujur: karena UI ibadah mobile belum ada (sisa tahap 1),
/// sinkronisasi berjalan diam-diam setelah login/startup bila pengguna sudah
/// membuat jadwal lewat web. Izin notifikasi diminta sistem saat penjadwalan
/// pertama di Android 13+ lewat alur yang sama dengan pengingat Kerja.
class IbadahReminderSync {
  IbadahReminderSync(this._api, this._notifications);

  final ApiClient _api;
  final LocalNotificationService _notifications;

  static const _keysPref = 'ibadah_reminder_keys';
  static const horizonDays = 14;

  /// Sinkron best-effort: kegagalan jaringan/izin tidak pernah melempar —
  /// pengingat adalah bantuan, bukan syarat aplikasi berjalan.
  Future<void> syncSafe() async {
    try {
      await sync();
    } catch (e) {
      debugPrint('sinkron pengingat ibadah dilewati: $e');
    }
  }

  Future<void> sync() async {
    final settingsRes = await _api.dio.get<Map<String, dynamic>>('/ibadah/settings');
    final settings = settingsRes.data ?? <String, dynamic>{};
    if (settings['configured'] != true) return;

    final schedulesRes = await _api.dio.get<List<dynamic>>('/ibadah/schedules');
    final rows = (schedulesRes.data ?? const []).cast<Map<String, dynamic>>();

    final lat = (settings['lat'] as num?)?.toDouble();
    final lng = (settings['lng'] as num?)?.toDouble();
    final tzName = settings['timezone'] as String? ?? 'Asia/Jakarta';
    final tzH = tzName == 'Asia/Makassar' ? 8.0 : tzName == 'Asia/Jayapura' ? 9.0 : 7.0;
    final quietStart = _parseHm(settings['quietStart'] as String?);
    final quietEnd = _parseHm(settings['quietEnd'] as String?);

    Map<String, int>? prayerLookup(CivilDate date) {
      if (lat == null || lng == null) return null;
      final t = prayerTimes(
        year: date.year, month: date.month, day: date.day,
        latitude: lat, longitude: lng, timezone: tzH,
      );
      return {
        'subuh': t.subuh, 'terbit': t.terbit, 'dzuhur': t.dzuhur,
        'ashar': t.ashar, 'maghrib': t.maghrib, 'isya': t.isya,
      };
    }

    HijriYmd hijriLookup(CivilDate date) {
      final h = gregorianToHijri(date.year, date.month, date.day);
      return HijriYmd(h.year, h.month, h.day);
    }

    final now = DateTime.now();
    final today = CivilDate(now.year, now.month, now.day);
    final newKeys = <String>{};

    for (final row in rows) {
      if (row['reminder'] != true) continue;
      final rule = row['rule'];
      if (rule is! Map<String, dynamic>) continue;
      final scheduleId = row['id'] as String? ?? '';
      final itemName = row['itemName'] as String? ?? 'Ibadah';

      // Pindai horizon hari ke depan; occurrenceOn per hari.
      var cur = today;
      for (var i = 0; i < horizonDays; i++) {
        final minutes = occurrenceOn(rule, cur, weekdayOf(cur), prayerLookup, hijriLookup);
        if (minutes != null) {
          final effective = applyQuiet(minutes, quietStart, quietEnd);
          final at = DateTime(cur.year, cur.month, cur.day, effective ~/ 60, effective % 60);
          if (at.isAfter(now)) {
            final key = 'ibadah-$scheduleId-${cur.year}${cur.month.toString().padLeft(2, '0')}${cur.day.toString().padLeft(2, '0')}';
            newKeys.add(key);
            await _notifications.schedule(
              key: key,
              title: 'Pengingat ibadah',
              body: 'Waktunya: $itemName',
              at: at,
              route: '/ibadah',
            );
          }
        }
        cur = addDays(cur, 1);
      }
    }

    // Batalkan kunci lama yang tidak ada di set baru (jadwal dihapus/diubah).
    final prefs = await SharedPreferences.getInstance();
    final oldKeys = (prefs.getStringList(_keysPref) ?? const []).toSet();
    for (final stale in oldKeys.difference(newKeys)) {
      await _notifications.cancel(stale);
    }
    await prefs.setStringList(_keysPref, newKeys.toList());
  }

  /// Bersihkan seluruh pengingat ibadah (mis. saat keluar akun atau
  /// pengguna menghapus total data ibadahnya).
  Future<void> clearAll() async {
    final prefs = await SharedPreferences.getInstance();
    for (final key in prefs.getStringList(_keysPref) ?? const <String>[]) {
      await _notifications.cancel(key);
    }
    await prefs.remove(_keysPref);
  }

  static int? _parseHm(String? hhmm) {
    if (hhmm == null) return null;
    final parts = hhmm.split(':');
    if (parts.length != 2) return null;
    final h = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    if (h == null || m == null) return null;
    return h * 60 + m;
  }

  // jsonEncode dipakai uji untuk memastikan rule JSON-valid tanpa mengubahnya.
  // ignore: unused_element
  static String _debugRule(Map<String, dynamic> rule) => jsonEncode(rule);
}
