/**
 * CERMIN ibadah-schedule.util.ts milik API (IB-08) — util murni yang sama,
 * disalin ke web agar resolusi jadwal terjadi di perangkat (privasi IB-09:
 * server tidak pernah menghitung jadwal pengguna). JAGA SINKRON dengan
 * apps/api/src/modules/ibadah/ibadah-schedule.util.ts.
 */
/**
 * Aturan perulangan jadwal ibadah murni (IB-08). Tanpa I/O, tanpa tanggal
 * sistem — semua masukan eksplisit sehingga bisa diuji golden dan di-port
 * ke Dart untuk pengingat luring mobile.
 *
 * Bentuk rule (disimpan di WorshipSchedule.rule sebagai Json):
 *
 *   { kind: 'daily',        time: TimeSpec }
 *   { kind: 'weekly',       weekdays: [1,3,5], time: TimeSpec }   // 0=Minggu
 *   { kind: 'lunarMonthly', lunarDay: 13, time: TimeSpec }        // tiap tgl hijriah X
 *   { kind: 'lunarYearly',  lunarMonth: 9, lunarDay: 1, time }    // mis. 1 Ramadan
 *   { kind: 'specific',     dates: ['2026-03-20'], time }
 *
 * TimeSpec:
 *   { anchor: 'fixed',  minutes: 300 }                            // jam tetap lokal
 *   { anchor: 'prayer', prayer: 'subuh'|...|'isya', offsetMinutes: -15 }
 *
 * Jam tenang TIDAK mengubah kapan ibadah terjadi — ia hanya menggeser kapan
 * pengingat berbunyi (applyQuiet), karena pengingat di tengah malam lebih
 * mengganggu daripada manfaatnya.
 */

export type PrayerKey = 'subuh' | 'terbit' | 'dzuhur' | 'ashar' | 'maghrib' | 'isya';

export type TimeSpec =
  | { anchor: 'fixed'; minutes: number }
  | { anchor: 'prayer'; prayer: PrayerKey; offsetMinutes: number };

export type ScheduleRule =
  | { kind: 'daily'; time: TimeSpec }
  | { kind: 'weekly'; weekdays: number[]; time: TimeSpec }
  | { kind: 'lunarMonthly'; lunarDay: number; time: TimeSpec }
  | { kind: 'lunarYearly'; lunarMonth: number; lunarDay: number; time: TimeSpec }
  | { kind: 'specific'; dates: string[]; time: TimeSpec };

export interface CivilDate {
  year: number;
  month: number; // 1-12
  day: number;
}

export type PrayerLookup = (date: CivilDate) => Partial<Record<PrayerKey, number>> | null;
export type HijriLookup = (date: CivilDate) => { year: number; month: number; day: number };

const PRAYER_KEYS: PrayerKey[] = ['subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'];

export function validateRule(rule: unknown): ScheduleRule {
  if (!rule || typeof rule !== 'object') throw new Error('rule harus objek');
  const r = rule as any;
  if (!r.time || typeof r.time !== 'object') throw new Error('rule.time wajib ada');
  validateTime(r.time);
  switch (r.kind) {
    case 'daily':
      return { kind: 'daily', time: r.time };
    case 'weekly':
      if (!Array.isArray(r.weekdays) || !r.weekdays.length) throw new Error('weekdays wajib array tidak kosong');
      if (r.weekdays.some((w: number) => !Number.isInteger(w) || w < 0 || w > 6)) throw new Error('weekdays harus 0-6');
      return { kind: 'weekly', weekdays: [...new Set(r.weekdays as number[])].sort(), time: r.time };
    case 'lunarMonthly':
      if (!Number.isInteger(r.lunarDay) || r.lunarDay < 1 || r.lunarDay > 30) throw new Error('lunarDay harus 1-30');
      return { kind: 'lunarMonthly', lunarDay: r.lunarDay, time: r.time };
    case 'lunarYearly':
      if (!Number.isInteger(r.lunarMonth) || r.lunarMonth < 1 || r.lunarMonth > 12) throw new Error('lunarMonth harus 1-12');
      if (!Number.isInteger(r.lunarDay) || r.lunarDay < 1 || r.lunarDay > 30) throw new Error('lunarDay harus 1-30');
      return { kind: 'lunarYearly', lunarMonth: r.lunarMonth, lunarDay: r.lunarDay, time: r.time };
    case 'specific':
      if (!Array.isArray(r.dates) || !r.dates.length) throw new Error('dates wajib array tidak kosong');
      if (r.dates.some((d: string) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error('format tanggal YYYY-MM-DD');
      return { kind: 'specific', dates: r.dates, time: r.time };
    default:
      throw new Error(`kind tidak dikenal: ${r.kind}`);
  }
}

function validateTime(t: any): void {
  if (t.anchor === 'fixed') {
    if (!Number.isInteger(t.minutes) || t.minutes < 0 || t.minutes >= 1440) throw new Error('minutes harus 0-1439');
    return;
  }
  if (t.anchor === 'prayer') {
    if (!PRAYER_KEYS.includes(t.prayer)) throw new Error('prayer tidak dikenal');
    if (!Number.isInteger(t.offsetMinutes) || Math.abs(t.offsetMinutes) > 240) throw new Error('offsetMinutes ±240');
    return;
  }
  throw new Error('anchor harus fixed atau prayer');
}

function isoOf(date: CivilDate): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.year}-${p(date.month)}-${p(date.day)}`;
}

/** Menit-sejak-tengah-malam ketika jadwal ini jatuh pada `date`; null bila tidak jatuh. */
export function occurrenceOn(
  rule: ScheduleRule,
  date: CivilDate,
  weekday: number, // 0=Minggu..6=Sabtu — eksplisit agar murni
  prayer: PrayerLookup,
  hijri: HijriLookup,
): number | null {
  const r = validateRule(rule);
  let falls = false;
  switch (r.kind) {
    case 'daily':
      falls = true;
      break;
    case 'weekly':
      falls = r.weekdays.includes(weekday);
      break;
    case 'lunarMonthly': {
      const h = hijri(date);
      falls = h.day === r.lunarDay;
      break;
    }
    case 'lunarYearly': {
      const h = hijri(date);
      falls = h.month === r.lunarMonth && h.day === r.lunarDay;
      break;
    }
    case 'specific':
      falls = r.dates.includes(isoOf(date));
      break;
  }
  if (!falls) return null;
  return resolveTime(r.time, date, prayer);
}

/** Waktu dalam menit lokal; anchor prayer mengembalikan null bila waktu salat tak tersedia. */
export function resolveTime(time: TimeSpec, date: CivilDate, prayer: PrayerLookup): number | null {
  void date;
  if (time.anchor === 'fixed') return time.minutes;
  const times = prayer(date);
  const base = times?.[time.prayer];
  if (base == null) return null;
  const shifted = base + time.offsetMinutes;
  return Math.max(0, Math.min(1439, shifted));
}

/**
 * Geser menit pengingat yang jatuh di dalam jam tenang ke akhir jam tenang.
 * quietStart/quietEnd dalam menit; rentang boleh melintasi tengah malam
 * (mis. 22:00-04:30). Tanpa jam tenang: mengembalikan menit apa adanya.
 */
export function applyQuiet(minutes: number, quietStart?: number | null, quietEnd?: number | null): number {
  if (quietStart == null || quietEnd == null || quietStart === quietEnd) return minutes;
  const inQuiet = quietStart < quietEnd
    ? minutes >= quietStart && minutes < quietEnd
    : minutes >= quietStart || minutes < quietEnd;
  return inQuiet ? quietEnd : minutes;
}

/**
 * Daftar `count` kejadian berikutnya mulai dari tanggal `from` (inklusif),
 * memindai maksimal `scanDays` hari ke depan (cukup untuk lunarYearly: 1 tahun
 * hijriah ≈ 354/355 hari, ditambah margin deviasi kalender). Mengembalikan
 * pasangan tanggal + menit lokal — tanggal dipertahankan karena pengingat
 * lunar tidak bisa direpresentasikan hanya sebagai jam.
 */
export function nextOccurrences(
  rule: ScheduleRule,
  from: CivilDate,
  weekdayOf: (date: CivilDate) => number,
  prayer: PrayerLookup,
  hijri: HijriLookup,
  count: number,
  scanDays = 370,
  quietStart?: number | null,
  quietEnd?: number | null,
): Array<{ date: CivilDate; minutes: number }> {
  const out: Array<{ date: CivilDate; minutes: number }> = [];
  let cur = { ...from };
  for (let i = 0; i < scanDays && out.length < count; i++) {
    const occ = occurrenceOn(rule, cur, weekdayOf(cur), prayer, hijri);
    if (occ != null) out.push({ date: { ...cur }, minutes: applyQuiet(occ, quietStart, quietEnd) });
    cur = addDays(cur, 1);
  }
  return out;
}

/** Penjumlahan tanggal sipil murni (melintasi bulan/tahun). */
export function addDays(date: CivilDate, days: number): CivilDate {
  // lewat penomoran hari sederhana: konversi ke serial lalu balik
  return civilFromSerial(civilSerial(date) + days);
}

/** Nomor seri hari monoton dari tanggal sipil (algoritma days-from-civil Hinnant). */
export function civilSerial(date: CivilDate): number {
  const y = date.month <= 2 ? date.year - 1 : date.year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (date.month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + date.day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe;
}

/** Kebalikan civilSerial. */
export function civilFromSerial(z: number): CivilDate {
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: month <= 2 ? y + 1 : y, month, day };
}

/** Hari dalam seminggu (0=Minggu) dari tanggal sipil — murni. */
export function weekdayOf(date: CivilDate): number {
  // 1 Jan 1970 = Kamis (4); serial sipil untuk tanggal itu = 719468
  return (((civilSerial(date) - 719468) % 7) + 4 + 7) % 7;
}
