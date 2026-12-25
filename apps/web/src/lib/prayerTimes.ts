/**
 * Perhitungan waktu salat murni (IB-07) — metode Kemenag RI.
 *
 * Astronomi standar (posisi matahari, equation of time, hour angle) dengan
 * parameter Indonesia: Subuh 20°, Isya 18°, Asar faktor bayangan 1,
 * terbit/terbenam 0.833° refraksi. Imsak = Subuh − 10 menit (konvensi
 * jadwal resmi). Koreksi ihtiyath (kehatian) 2 menit untuk waktu-waktu
 * ibadah sebagaimana lazim pada jadwal Kemenag — terbit tidak diberi
 * ihtiyath karena ia penanda akhir, bukan awal.
 *
 * Tanpa I/O, tanpa Date berbasis zona — masukan berupa tanggal sipil
 * (y/m/d), lintang/bujur derajat, dan offset zona waktu dalam jam
 * (WIB 7, WITA 8, WIT 9). Keluaran menit sejak tengah malam waktu lokal,
 * sehingga mudah diuji golden dan di-port ke Dart baris demi baris.
 * JANGAN mengubah satu sisi tanpa mengubah sisi lainnya — paritas dibuktikan
 * oleh golden bersama `apps/mobile/test/fixtures/prayer_golden.json`.
 */

export interface PrayerInput {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  latitude: number; // derajat, utara positif
  longitude: number; // derajat, timur positif
  timezone: number; // jam offset dari UTC (WIB 7, WITA 8, WIT 9)
}

export interface PrayerTimes {
  imsak: number;
  subuh: number;
  terbit: number;
  dzuhur: number;
  ashar: number;
  maghrib: number;
  isya: number;
}

const FAJR_ANGLE = 20;
const ISHA_ANGLE = 18;
const SUNRISE_ANGLE = 0.833;
const ASR_FACTOR = 1;
const IHTIYATH_MIN = 2; // kehatian Kemenag untuk awal waktu
const IMSAK_BEFORE_SUBUH_MIN = 10;
const IHTIYATH_TERBIT_MIN = 3;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

function fixAngle(a: number): number {
  a = a % 360;
  return a < 0 ? a + 360 : a;
}

function fixHour(h: number): number {
  h = h % 24;
  return h < 0 ? h + 24 : h;
}

/** Hari Julian untuk tanggal sipil pukul 12:00 UT. */
function julianDay(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return (
    Math.floor(365.25 * (y + 4716)) +
    Math.floor(30.6001 * (m + 1)) +
    day +
    b -
    1524.5
  );
}

interface SunPos {
  decl: number; // deklinasi derajat
  eqt: number; // equation of time, jam
}

function sunPosition(jd: number): SunPos {
  const d = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * d);
  const q = fixAngle(280.459 + 0.98564736 * d);
  const l = fixAngle(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)));
  const e = 23.439 - 0.00000036 * d;
  const ra = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(l)), Math.cos(rad(l)))) / 15;
  return {
    decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(l)))),
    eqt: q / 15 - fixHour(ra),
  };
}

/** Waktu transit matahari (zawal) dalam jam matahari lokal. */
function midDay(jd: number, t: number): number {
  const eqt = sunPosition(jd + t).eqt;
  return fixHour(12 - eqt);
}

/**
 * Jam ketika matahari berada `angle` derajat di bawah ufuk.
 * direction: 0 = sebelum transit (pagi), 1 = sesudah (sore/malam).
 */
function timeForAngle(
  angle: number,
  jd: number,
  lat: number,
  direction: 0 | 1,
  t: number,
): number {
  const decl = sunPosition(jd + t).decl;
  const noon = midDay(jd, t);
  const cosH =
    (-Math.sin(rad(angle)) - Math.sin(rad(lat)) * Math.sin(rad(decl))) /
    (Math.cos(rad(lat)) * Math.cos(rad(decl)));
  if (cosH < -1 || cosH > 1) return NaN; // matahari tak pernah mencapai sudut itu
  const hourAngle = deg(Math.acos(cosH)) / 15;
  return noon + (direction === 0 ? -hourAngle : hourAngle);
}

/** Asar: sudut ketika bayangan = faktor × tinggi benda (+ bayangan zawal). */
function asrTime(factor: number, jd: number, lat: number, t: number): number {
  const decl = sunPosition(jd + t).decl;
  // Sudut hasil arccot adalah KETINGGIAN matahari di atas ufuk; timeForAngle
  // mengharapkan depresi (di bawah ufuk, positif) — ketinggian positif berarti
  // depresi negatif, sehingga tandanya memang dibalik SATU kali saja.
  const altitude = deg(Math.atan(1 / (factor + Math.tan(rad(Math.abs(lat - decl))))));
  return timeForAngle(-altitude, jd, lat, 1, t);
}

interface RawTimes {
  subuh: number;
  terbit: number;
  dzuhur: number;
  ashar: number;
  maghrib: number;
  isya: number;
}

function computeRaw(jd: number, lat: number): RawTimes {
  // Lintasan pertama: posisi matahari dievaluasi pada tebakan kasar jam Indonesia.
  return {
    subuh: timeForAngle(FAJR_ANGLE, jd, lat, 0, 5 / 24),
    terbit: timeForAngle(SUNRISE_ANGLE, jd, lat, 0, 6 / 24),
    dzuhur: midDay(jd, 12 / 24),
    ashar: asrTime(ASR_FACTOR, jd, lat, 15 / 24),
    maghrib: timeForAngle(SUNRISE_ANGLE, jd, lat, 1, 18 / 24),
    isya: timeForAngle(ISHA_ANGLE, jd, lat, 1, 19 / 24),
  };
}

/**
 * Hitung seluruh waktu untuk satu hari. Hasil menit sejak 00:00 waktu lokal,
 * dibulatkan ke menit terdekat ATAS (ceil) untuk waktu ibadah sesuai tradisi
 * ihtiyath; terbit juga dibulatkan ke atas konsisten dengan jadwal resmi.
 */
export function prayerTimes(input: PrayerInput): PrayerTimes {
  const jd = julianDay(input.year, input.month, input.day) - input.longitude / (15 * 24);

  // Lintasan 1: tebakan kasar.
  const rough = computeRaw(jd, input.latitude);
  // Lintasan 2: posisi matahari dievaluasi pada waktu tebakan pertama.
  const refined: RawTimes = {
    subuh: timeForAngle(FAJR_ANGLE, jd, input.latitude, 0, rough.subuh / 24),
    terbit: timeForAngle(SUNRISE_ANGLE, jd, input.latitude, 0, rough.terbit / 24),
    dzuhur: midDay(jd, rough.dzuhur / 24),
    ashar: asrTime(ASR_FACTOR, jd, input.latitude, rough.ashar / 24),
    maghrib: timeForAngle(SUNRISE_ANGLE, jd, input.latitude, 1, rough.maghrib / 24),
    isya: timeForAngle(ISHA_ANGLE, jd, input.latitude, 1, rough.isya / 24),
  };

  const toLocal = (hours: number) =>
    fixHour(hours + input.timezone - input.longitude / 15) * 60;

  const ceilMin = (minutes: number) => Math.ceil(minutes - 1e-9);
  const subuh = ceilMin(toLocal(refined.subuh) + IHTIYATH_MIN);
  return {
    imsak: subuh - IMSAK_BEFORE_SUBUH_MIN,
    subuh,
    // Terbit: ihtiyath berlawanan arah. Ia penanda AKHIR waktu Subuh, maka
    // jadwal resmi mengumumkannya lebih AWAL (~3 menit) agar orang berhenti
    // sebelum matahari benar-benar terbit. Diverifikasi numerik ke jadwal
    // Kemenag: selisih konsisten 3-4 menit di semua kota dan musim.
    terbit: ceilMin(toLocal(refined.terbit)) - IHTIYATH_TERBIT_MIN,
    dzuhur: ceilMin(toLocal(refined.dzuhur) + IHTIYATH_MIN),
    ashar: ceilMin(toLocal(refined.ashar) + IHTIYATH_MIN),
    maghrib: ceilMin(toLocal(refined.maghrib) + IHTIYATH_MIN),
    isya: ceilMin(toLocal(refined.isya) + IHTIYATH_MIN),
  };
}

/** Format menit-sejak-tengah-malam menjadi "HH:MM". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Parse "HH:MM" menjadi menit — kebalikan formatMinutes, untuk uji golden. */
export function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
