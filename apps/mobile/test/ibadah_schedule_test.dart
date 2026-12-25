import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/features/ibadah/ibadah_schedule.dart';

// Uji paritas logika jadwal (IB-08) — kasus yang sama dengan
// apps/api/src/modules/ibadah/ibadah-schedule.util.spec.ts.
void main() {
  final prayerTimesStub = <String, int>{
    'subuh': 282, 'terbit': 354, 'dzuhur': 724, 'ashar': 913, 'maghrib': 1087, 'isya': 1155,
  };
  prayer(CivilDate d) => prayerTimesStub;
  Map<String, int>? noPrayer(CivilDate d) => null;
  hijri(CivilDate d) => (d.year == 2026 && d.month == 3 && d.day == 20)
      ? const HijriYmd(1447, 10, 1)
      : const HijriYmd(1447, 9, 15);

  const d320 = CivilDate(2026, 3, 20); // Jumat
  const d321 = CivilDate(2026, 3, 21); // Sabtu

  test('weekdayOf cocok tanggal yang diketahui', () {
    expect(weekdayOf(const CivilDate(1970, 1, 1)), 4); // Kamis
    expect(weekdayOf(d320), 5); // Jumat
    expect(weekdayOf(const CivilDate(2026, 12, 26)), 6); // Sabtu
  });

  test('addDays melintasi bulan dan tahun, kabisat benar', () {
    expect(addDays(const CivilDate(2026, 1, 31), 1), const CivilDate(2026, 2, 1));
    expect(addDays(const CivilDate(2026, 12, 31), 1), const CivilDate(2027, 1, 1));
    expect(addDays(const CivilDate(2024, 2, 28), 1), const CivilDate(2024, 2, 29));
    expect(addDays(const CivilDate(2026, 2, 28), 1), const CivilDate(2026, 3, 1));
  });

  test('daily fixed jatuh tiap hari', () {
    final rule = {'kind': 'daily', 'time': {'anchor': 'fixed', 'minutes': 300}};
    expect(occurrenceOn(rule, d320, 5, prayer, hijri), 300);
    expect(occurrenceOn(rule, d321, 6, prayer, hijri), 300);
  });

  test('weekly hanya hari terpilih', () {
    final rule = {'kind': 'weekly', 'weekdays': [5], 'time': {'anchor': 'fixed', 'minutes': 690}};
    expect(occurrenceOn(rule, d320, 5, prayer, hijri), 690);
    expect(occurrenceOn(rule, d321, 6, prayer, hijri), isNull);
  });

  test('anchor prayer menambah offset; tanpa data salat null bukan error', () {
    final rule = {'kind': 'daily', 'time': {'anchor': 'prayer', 'prayer': 'subuh', 'offsetMinutes': -15}};
    expect(occurrenceOn(rule, d320, 5, prayer, hijri), 267);
    expect(occurrenceOn(rule, d320, 5, noPrayer, hijri), isNull);
  });

  test('lunarYearly dan lunarMonthly cocok tanggal hijriah', () {
    final yearly = {'kind': 'lunarYearly', 'lunarMonth': 10, 'lunarDay': 1, 'time': {'anchor': 'fixed', 'minutes': 360}};
    expect(occurrenceOn(yearly, d320, 5, prayer, hijri), 360);
    expect(occurrenceOn(yearly, d321, 6, prayer, hijri), isNull);
    final monthly = {'kind': 'lunarMonthly', 'lunarDay': 15, 'time': {'anchor': 'fixed', 'minutes': 360}};
    expect(occurrenceOn(monthly, d321, 6, prayer, hijri), 360);
    expect(occurrenceOn(monthly, d320, 5, prayer, hijri), isNull);
  });

  test('applyQuiet menggeser ke akhir rentang, lintas tengah malam', () {
    expect(applyQuiet(23 * 60, 22 * 60, 270), 270);
    expect(applyQuiet(2 * 60, 22 * 60, 270), 270);
    expect(applyQuiet(12 * 60, 22 * 60, 270), 720);
    expect(applyQuiet(100, null, null), 100);
  });

  test('nextOccurrences weekly menghormati jam tenang', () {
    final rule = {'kind': 'weekly', 'weekdays': [5], 'time': {'anchor': 'fixed', 'minutes': 23 * 60}};
    final occ = nextOccurrences(rule, d320, prayer, hijri, 3, scanDays: 30, quietStart: 22 * 60, quietEnd: 270);
    expect(occ.length, 3);
    expect(occ[0].date, d320);
    expect(occ[0].minutes, 270);
    expect(occ[1].date, const CivilDate(2026, 3, 27));
  });
}
