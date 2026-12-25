// Aturan perulangan jadwal ibadah murni (IB-08) — port baris-demi-baris dari
// `apps/api/src/modules/ibadah/ibadah-schedule.util.ts`. JAGA SINKRON; paritas
// diverifikasi lewat perilaku golden di pengujian integrasi.

class CivilDate {
  final int year;
  final int month;
  final int day;
  const CivilDate(this.year, this.month, this.day);

  @override
  bool operator ==(Object other) =>
      other is CivilDate && other.year == year && other.month == month && other.day == day;

  @override
  int get hashCode => Object.hash(year, month, day);
}

class HijriYmd {
  final int year;
  final int month;
  final int day;
  const HijriYmd(this.year, this.month, this.day);
}

typedef PrayerLookup = Map<String, int>? Function(CivilDate date);
typedef HijriLookup = HijriYmd Function(CivilDate date);

/// Rule diterima sebagai Map JSON mentah (persis format WorshipSchedule.rule).
/// Validasi longgar di sisi klien: rule yang tidak dikenal menghasilkan null
/// occurrence, bukan crash — server adalah penjaga validasi.

int? _resolveTime(Map<String, dynamic> time, CivilDate date, PrayerLookup prayer) {
  if (time['anchor'] == 'fixed') return (time['minutes'] as num?)?.toInt();
  if (time['anchor'] == 'prayer') {
    final times = prayer(date);
    final base = times?[time['prayer'] as String];
    if (base == null) return null;
    final shifted = base + ((time['offsetMinutes'] as num?)?.toInt() ?? 0);
    return shifted.clamp(0, 1439);
  }
  return null;
}

String _isoOf(CivilDate d) =>
    '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Menit-sejak-tengah-malam ketika rule jatuh pada `date`; null bila tidak jatuh.
int? occurrenceOn(
  Map<String, dynamic> rule,
  CivilDate date,
  int weekday,
  PrayerLookup prayer,
  HijriLookup hijri,
) {
  final time = rule['time'];
  if (time is! Map<String, dynamic>) return null;
  var falls = false;
  switch (rule['kind']) {
    case 'daily':
      falls = true;
      break;
    case 'weekly':
      final days = (rule['weekdays'] as List?)?.cast<num>() ?? const [];
      falls = days.contains(weekday);
      break;
    case 'lunarMonthly':
      falls = hijri(date).day == (rule['lunarDay'] as num?)?.toInt();
      break;
    case 'lunarYearly':
      final h = hijri(date);
      falls = h.month == (rule['lunarMonth'] as num?)?.toInt() &&
          h.day == (rule['lunarDay'] as num?)?.toInt();
      break;
    case 'specific':
      final dates = (rule['dates'] as List?)?.cast<String>() ?? const [];
      falls = dates.contains(_isoOf(date));
      break;
  }
  if (!falls) return null;
  return _resolveTime(time, date, prayer);
}

/// Geser menit pengingat yang jatuh dalam jam tenang ke akhir rentang.
int applyQuiet(int minutes, int? quietStart, int? quietEnd) {
  if (quietStart == null || quietEnd == null || quietStart == quietEnd) return minutes;
  final inQuiet = quietStart < quietEnd
      ? minutes >= quietStart && minutes < quietEnd
      : minutes >= quietStart || minutes < quietEnd;
  return inQuiet ? quietEnd : minutes;
}

/// Nomor seri hari monoton (algoritma days-from-civil Hinnant).
int civilSerial(CivilDate date) {
  final y = date.month <= 2 ? date.year - 1 : date.year;
  final era = y ~/ 400;
  final yoe = y - era * 400;
  final mp = (date.month + 9) % 12;
  final doy = (153 * mp + 2) ~/ 5 + date.day - 1;
  final doe = yoe * 365 + yoe ~/ 4 - yoe ~/ 100 + doy;
  return era * 146097 + doe;
}

CivilDate civilFromSerial(int z) {
  final era = z ~/ 146097;
  final doe = z - era * 146097;
  final yoe = (doe - doe ~/ 1460 + doe ~/ 36524 - doe ~/ 146096) ~/ 365;
  final y = yoe + era * 400;
  final doy = doe - (365 * yoe + yoe ~/ 4 - yoe ~/ 100);
  final mp = (5 * doy + 2) ~/ 153;
  final day = doy - (153 * mp + 2) ~/ 5 + 1;
  final month = mp < 10 ? mp + 3 : mp - 9;
  return CivilDate(month <= 2 ? y + 1 : y, month, day);
}

CivilDate addDays(CivilDate date, int days) => civilFromSerial(civilSerial(date) + days);

/// Hari dalam seminggu (0=Minggu) — murni.
int weekdayOf(CivilDate date) => (((civilSerial(date) - 719468) % 7) + 4 + 7) % 7;

class Occurrence {
  final CivilDate date;
  final int minutes;
  const Occurrence(this.date, this.minutes);
}

/// Daftar `count` kejadian berikutnya mulai dari `from` (inklusif).
List<Occurrence> nextOccurrences(
  Map<String, dynamic> rule,
  CivilDate from,
  PrayerLookup prayer,
  HijriLookup hijri,
  int count, {
  int scanDays = 370,
  int? quietStart,
  int? quietEnd,
}) {
  final out = <Occurrence>[];
  var cur = from;
  for (var i = 0; i < scanDays && out.length < count; i++) {
    final occ = occurrenceOn(rule, cur, weekdayOf(cur), prayer, hijri);
    if (occ != null) out.add(Occurrence(cur, applyQuiet(occ, quietStart, quietEnd)));
    cur = addDays(cur, 1);
  }
  return out;
}
