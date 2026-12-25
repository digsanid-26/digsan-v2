// Konversi kalender Hijriah murni (IB-07) — port baris-demi-baris dari
// `apps/web/src/lib/hijri.ts`. Kalender sipil Islam aritmetika (tabular);
// deviasi 0-2 hari dari keputusan resmi Kemenag (hisab hakiki + rukyat) adalah
// alamiah — tanggal perayaan mengikuti pengumuman resmi pemerintah.

const double islamicEpoch = 1948439.5;

class HijriDate {
  final int year;
  final int month;
  final int day;
  const HijriDate(this.year, this.month, this.day);
}

class GregorianDate {
  final int year;
  final int month;
  final int day;
  const GregorianDate(this.year, this.month, this.day);
}

bool isHijriLeapYear(int year) => ((11 * year + 14) % 30) < 11;

int daysInHijriMonth(int year, int month) {
  if (month % 2 == 1) return 30;
  if (month != 12) return 29;
  return isHijriLeapYear(year) ? 30 : 29;
}

double hijriToJulian(int year, int month, int day) {
  return day +
      (29.5 * (month - 1)).ceil() +
      (year - 1) * 354 +
      ((3 + 11 * year) / 30).floor() +
      islamicEpoch -
      1;
}

HijriDate julianToHijri(double jd) {
  final day0 = jd.floor() + 0.5;
  final year = ((30 * (day0 - islamicEpoch) + 10646) / 10631).floor();
  var month = (((day0 - (29 + hijriToJulian(year, 1, 1))) / 29.5).ceil()) + 1;
  if (month > 12) month = 12;
  final day = (day0 - hijriToJulian(year, month, 1) + 1).floor();
  return HijriDate(year, month, day);
}

double gregorianToJulian(int year, int month, int day) {
  var y = year;
  var m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  final a = (y / 100).floor();
  final b = 2 - a + (a / 4).floor();
  return (365.25 * (y + 4716)).floor() +
      (30.6001 * (m + 1)).floor() +
      day +
      b -
      1524.5;
}

GregorianDate julianToGregorian(double jd) {
  final z = (jd + 0.5).floor();
  var a = z;
  if (z >= 2299161) {
    final alpha = ((z - 1867216.25) / 36524.25).floor();
    a = z + 1 + alpha - (alpha / 4).floor();
  }
  final b = a + 1524;
  final c = ((b - 122.1) / 365.25).floor();
  final d = (365.25 * c).floor();
  final e = ((b - d) / 30.6001).floor();
  final day = b - d - (30.6001 * e).floor();
  final month = e < 14 ? e - 1 : e - 13;
  final year = month > 2 ? c - 4716 : c - 4715;
  return GregorianDate(year, month, day);
}

HijriDate gregorianToHijri(int year, int month, int day) =>
    julianToHijri(gregorianToJulian(year, month, day));

GregorianDate hijriToGregorian(int year, int month, int day) =>
    julianToGregorian(hijriToJulian(year, month, day));

const hijriMonthNamesId = [
  'Muharam', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir',
  'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah',
];
