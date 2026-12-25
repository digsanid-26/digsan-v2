/**
 * Konversi kalender Hijriah murni (IB-07) — kalender sipil Islam aritmetika
 * (tabular, siklus 30 tahun: 11 tahun kabisat, hari bergantian 30/29).
 *
 * Catatan jujur: kalender aritmetika dapat bergeser ±1 hari dari keputusan
 * resmi Kemenag, karena Kemenag memakai hisab hakiki wujudul hilal + rukyat
 * untuk menetapkan awal bulan penting (Ramadan, Syawal, Zulhijah) —
 * deviasi terukur di golden test adalah 0-2 hari. Untuk
 * pengingat berbasis lunar, aplikasi menyarankan penegasan kepada pengguna
 * bahwa tanggal perayaan mengikuti pengumuman resmi pemerintah. Golden test
 * memakai toleransi ±2 hari terhadap referensi konversi almanak.
 *
 * Port Dart harus identik baris demi baris (golden bersama).
 */

// Epoch Jumat sipil dengan konvensi setengah-hari (tengah malam = x.5) —
// selaras gregorianToJulian yang menghasilkan nilai .5 untuk tengah malam UT,
// sehingga konversi dua arah konsisten (1 Muharam 1 H = 16 Juli 622 M Julian).
const ISLAMIC_EPOCH = 1948439.5;

/** Tanggal hijriah -> hari Julian (bilangan bulat, tengah malam UT). */
export function hijriToJulian(year: number, month: number, day: number): number {
  return (
    day +
    Math.ceil(29.5 * (month - 1)) +
    (year - 1) * 354 +
    Math.floor((3 + 11 * year) / 30) +
    ISLAMIC_EPOCH -
    1
  );
}

/** Hari Julian -> tanggal hijriah. */
export function julianToHijri(jd: number): { year: number; month: number; day: number } {
  const day0 = Math.floor(jd) + 0.5;
  const year = Math.floor((30 * (day0 - ISLAMIC_EPOCH) + 10646) / 10631);
  const month = Math.min(12, Math.ceil((day0 - (29 + hijriToJulian(year, 1, 1))) / 29.5) + 1);
  const day = Math.floor(day0 - hijriToJulian(year, month, 1) + 1);
  return { year, month, day };
}

/** Jumlah hari dalam satu bulan hijriah (30/29 bergantian, kabisat 12=30). */
export function daysInHijriMonth(year: number, month: number): number {
  if (month % 2 === 1) return 30;
  if (month !== 12) return 29;
  return isHijriLeapYear(year) ? 30 : 29;
}

/** Tahun kabisat hijriah: 11 dalam siklus 30 (2,5,7,10,13,16,18,21,24,26,29). */
export function isHijriLeapYear(year: number): boolean {
  return ((11 * year + 14) % 30) < 11;
}

/** Julian day untuk tanggal Gregorian (tengah malam UT, bilangan bulat). */
export function gregorianToJulian(year: number, month: number, day: number): number {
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

/** Julian -> Gregorian. */
export function julianToGregorian(jd: number): { year: number; month: number; day: number } {
  let z = Math.floor(jd + 0.5);
  const a = z < 2299161 ? z : z + 1 + Math.floor((z - 1867216.25) / 36524.25) - Math.floor((z - 1867216.25) / 36524.25 / 4);
  const b = a + 1524;
  const c = Math.floor((b - 122.1) / 365.25);
  const d = Math.floor(365.25 * c);
  const e = Math.floor((b - d) / 30.6001);
  const day = b - d - Math.floor(30.6001 * e);
  const month = e < 14 ? e - 1 : e - 13;
  const year = month > 2 ? c - 4716 : c - 4715;
  return { year, month, day };
}

/** Gregorian -> Hijriah. */
export function gregorianToHijri(year: number, month: number, day: number): { year: number; month: number; day: number } {
  return julianToHijri(gregorianToJulian(year, month, day));
}

/** Hijriah -> Gregorian. */
export function hijriToGregorian(year: number, month: number, day: number): { year: number; month: number; day: number } {
  return julianToGregorian(hijriToJulian(year, month, day));
}

export const HIJRI_MONTH_NAMES_ID = [
  'Muharam', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir',
  'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah',
];
