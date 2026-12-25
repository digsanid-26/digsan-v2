import 'dart:math' as math;

/// Perhitungan waktu salat murni (IB-07) — port baris-demi-baris dari
/// `apps/web/src/lib/prayerTimes.ts`. JANGAN mengubah satu sisi tanpa mengubah
/// sisi lainnya; paritas dibuktikan golden bersama
/// `test/fixtures/prayer_golden.json`.
///
/// Masukan tanggal sipil + lintang/bujur derajat + offset zona (WIB 7, WITA 8,
/// WIT 9). Keluaran menit sejak tengah malam waktu lokal.
class PrayerTimesResult {
  final int imsak;
  final int subuh;
  final int terbit;
  final int dzuhur;
  final int ashar;
  final int maghrib;
  final int isya;
  const PrayerTimesResult({
    required this.imsak,
    required this.subuh,
    required this.terbit,
    required this.dzuhur,
    required this.ashar,
    required this.maghrib,
    required this.isya,
  });
}

const double _fajrAngle = 20;
const double _ishaAngle = 18;
const double _sunriseAngle = 0.833;
const int _asrFactor = 1;
const int _ihtiyathMin = 2;
const int _ihtiyathTerbitMin = 3;
const int _imsakBeforeSubuhMin = 10;

double _rad(double d) => d * math.pi / 180;
double _deg(double r) => r * 180 / math.pi;

double _fixAngle(double a) {
  a = a % 360;
  return a < 0 ? a + 360 : a;
}

double _fixHour(double h) {
  h = h % 24;
  return h < 0 ? h + 24 : h;
}

double julianDay(int year, int month, int day) {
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

class _SunPos {
  final double decl;
  final double eqt;
  const _SunPos(this.decl, this.eqt);
}

_SunPos _sunPosition(double jd) {
  final d = jd - 2451545.0;
  final g = _fixAngle(357.529 + 0.98560028 * d);
  final q = _fixAngle(280.459 + 0.98564736 * d);
  final l = _fixAngle(q + 1.915 * math.sin(_rad(g)) + 0.02 * math.sin(_rad(2 * g)));
  final e = 23.439 - 0.00000036 * d;
  final ra = _deg(math.atan2(math.cos(_rad(e)) * math.sin(_rad(l)), math.cos(_rad(l)))) / 15;
  return _SunPos(
    _deg(math.asin(math.sin(_rad(e)) * math.sin(_rad(l)))),
    q / 15 - _fixHour(ra),
  );
}

double _midDay(double jd, double t) {
  final eqt = _sunPosition(jd + t).eqt;
  return _fixHour(12 - eqt);
}

double _timeForAngle(double angle, double jd, double lat, int direction, double t) {
  final decl = _sunPosition(jd + t).decl;
  final noon = _midDay(jd, t);
  final cosH = (-math.sin(_rad(angle)) - math.sin(_rad(lat)) * math.sin(_rad(decl))) /
      (math.cos(_rad(lat)) * math.cos(_rad(decl)));
  if (cosH < -1 || cosH > 1) return double.nan;
  final hourAngle = _deg(math.acos(cosH)) / 15;
  return noon + (direction == 0 ? -hourAngle : hourAngle);
}

double _asrTime(int factor, double jd, double lat, double t) {
  final decl = _sunPosition(jd + t).decl;
  final altitude = _deg(math.atan(1 / (factor + math.tan(_rad((lat - decl).abs())))));
  return _timeForAngle(-altitude, jd, lat, 1, t);
}

class _RawTimes {
  final double subuh;
  final double terbit;
  final double dzuhur;
  final double ashar;
  final double maghrib;
  final double isya;
  const _RawTimes(this.subuh, this.terbit, this.dzuhur, this.ashar, this.maghrib, this.isya);
}

_RawTimes _computeRaw(double jd, double lat) {
  return _RawTimes(
    _timeForAngle(_fajrAngle, jd, lat, 0, 5 / 24),
    _timeForAngle(_sunriseAngle, jd, lat, 0, 6 / 24),
    _midDay(jd, 12 / 24),
    _asrTime(_asrFactor, jd, lat, 15 / 24),
    _timeForAngle(_sunriseAngle, jd, lat, 1, 18 / 24),
    _timeForAngle(_ishaAngle, jd, lat, 1, 19 / 24),
  );
}

PrayerTimesResult prayerTimes({
  required int year,
  required int month,
  required int day,
  required double latitude,
  required double longitude,
  required double timezone,
}) {
  final jd = julianDay(year, month, day) - longitude / (15 * 24);

  final rough = _computeRaw(jd, latitude);
  final refined = _RawTimes(
    _timeForAngle(_fajrAngle, jd, latitude, 0, rough.subuh / 24),
    _timeForAngle(_sunriseAngle, jd, latitude, 0, rough.terbit / 24),
    _midDay(jd, rough.dzuhur / 24),
    _asrTime(_asrFactor, jd, latitude, rough.ashar / 24),
    _timeForAngle(_sunriseAngle, jd, latitude, 1, rough.maghrib / 24),
    _timeForAngle(_ishaAngle, jd, latitude, 1, rough.isya / 24),
  );

  double toLocal(double hours) => _fixHour(hours + timezone - longitude / 15) * 60;
  int ceilMin(double minutes) => (minutes - 1e-9).ceil();

  final subuh = ceilMin(toLocal(refined.subuh) + _ihtiyathMin);
  return PrayerTimesResult(
    imsak: subuh - _imsakBeforeSubuhMin,
    subuh: subuh,
    terbit: ceilMin(toLocal(refined.terbit)) - _ihtiyathTerbitMin,
    dzuhur: ceilMin(toLocal(refined.dzuhur) + _ihtiyathMin),
    ashar: ceilMin(toLocal(refined.ashar) + _ihtiyathMin),
    maghrib: ceilMin(toLocal(refined.maghrib) + _ihtiyathMin),
    isya: ceilMin(toLocal(refined.isya) + _ihtiyathMin),
  );
}

String formatMinutes(int minutes) {
  final h = (minutes ~/ 60) % 24;
  final m = minutes % 60;
  return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}';
}

int parseMinutes(String hhmm) {
  final parts = hhmm.split(':').map(int.parse).toList();
  return parts[0] * 60 + parts[1];
}
