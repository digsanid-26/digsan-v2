import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/features/ibadah/prayer_times.dart';
import 'package:digsan_mobile/features/ibadah/hijri.dart';

// Golden IB-07 (mobile): fixture yang sama dengan apps/web — membuktikan
// paritas port Dart dengan implementasi TypeScript terhadap jadwal resmi
// Kemenag (± 2 menit) dan referensi hijriah (± 2 hari, deviasi alamiah
// kalender aritmetika vs hisab hakiki).

void main() {
  final fixture = jsonDecode(
    File('test/fixtures/prayer_golden.json').readAsStringSync(),
  ) as Map<String, dynamic>;

  group('waktu salat vs jadwal resmi Kemenag', () {
    for (final row in (fixture['prayerTimes'] as List).cast<Map<String, dynamic>>()) {
      final label = '${row['city']} ${row['year']}-${row['month']}-${row['day']}';
      test(label, () {
        final got = prayerTimes(
          year: row['year'] as int,
          month: row['month'] as int,
          day: row['day'] as int,
          latitude: (row['lat'] as num).toDouble(),
          longitude: (row['lng'] as num).toDouble(),
          timezone: (row['tz'] as num).toDouble(),
        );
        final expected = row['expected'] as Map<String, dynamic>;
        final actual = <String, int>{
          'imsak': got.imsak,
          'subuh': got.subuh,
          'terbit': got.terbit,
          'dzuhur': got.dzuhur,
          'ashar': got.ashar,
          'maghrib': got.maghrib,
          'isya': got.isya,
        };
        for (final entry in actual.entries) {
          final exp = parseMinutes(expected[entry.key] as String);
          expect(
            (entry.value - exp).abs(),
            lessThanOrEqualTo(2),
            reason: '${entry.key}: hitung ${entry.value} vs resmi $exp',
          );
        }
      });
    }
  });

  group('konversi hijriah', () {
    for (final row in (fixture['hijri'] as List).cast<Map<String, dynamic>>()) {
      test(row['gregorian'] as String, () {
        final parts = (row['gregorian'] as String).split('-').map(int.parse).toList();
        final h = gregorianToHijri(parts[0], parts[1], parts[2]);
        expect(h.month, row['hijriMonth'], reason: 'bulan');
        expect(h.year, row['hijriYear'], reason: 'tahun');
        expect(
          (h.day - (row['hijriDay'] as int)).abs(),
          lessThanOrEqualTo(2),
          reason: 'hari: hitung ${h.day} vs referensi ${row['hijriDay']}',
        );
      });
    }

    test('bolak-balik konsisten (g2h lalu h2g = tanggal semula)', () {
      final h = gregorianToHijri(2026, 3, 20);
      final g = hijriToGregorian(h.year, h.month, h.day);
      expect([g.year, g.month, g.day], [2026, 3, 20]);
    });
  });
}
