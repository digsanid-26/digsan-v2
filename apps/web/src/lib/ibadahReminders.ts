/**
 * IB-09 — Pengingat ibadah di web. Semua resolusi terjadi DI PERANGKAT:
 * server hanya menyimpan aturan; tidak ada jadwal yang dikirim ke server push.
 * Batasan jujur: notifikasi web hanya bisa berbunyi selama aplikasi terbuka
 * (browser tidak mengizinkan timer latar tanpa server push, yang justru kami
 * hindari demi privasi). Pengingat penuh saat luring tersedia di aplikasi
 * mobile.
 */
import { prayerTimes } from './prayerTimes';
import { gregorianToHijri } from './hijri';
import {
  ScheduleRule, CivilDate, occurrenceOn, weekdayOf, applyQuiet, PrayerKey,
} from './ibadahSchedule';

export interface ScheduleRow {
  id: string;
  itemId: string;
  itemName: string;
  rule: ScheduleRule;
  reminder: boolean;
}

export interface ReminderSettings {
  lat?: number | null;
  lng?: number | null;
  timezone?: string;
  quietStart?: string | null;
  quietEnd?: string | null;
}

export interface Occurrence {
  scheduleId: string;
  itemName: string;
  at: Date;
  minutes: number;
}

/** Zona IANA Indonesia → offset jam. Bukan zona lain: fallback ke offset browser. */
export function tzHours(tz: string | undefined, fallbackHours: number): number {
  if (tz === 'Asia/Jakarta') return 7;
  if (tz === 'Asia/Makassar') return 8;
  if (tz === 'Asia/Jayapura') return 9;
  return fallbackHours;
}

function parseHm(hhmm: string | null | undefined): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function civilOf(d: Date): CivilDate {
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

/**
 * Hitung seluruh kejadian pengingat untuk `horizonDays` hari ke depan.
 * Murni terhadap masukan — `now` eksplisit agar bisa diuji.
 */
export function computeOccurrences(
  schedules: ScheduleRow[],
  settings: ReminderSettings,
  now: Date,
  horizonDays = 2,
): Occurrence[] {
  const out: Occurrence[] = [];
  const hasLoc = settings.lat != null && settings.lng != null;
  const tzH = tzHours(settings.timezone, -now.getTimezoneOffset() / 60);
  const qs = parseHm(settings.quietStart);
  const qe = parseHm(settings.quietEnd);

  const prayerLookup = (date: CivilDate) => {
    if (!hasLoc) return null;
    const t = prayerTimes({
      year: date.year, month: date.month, day: date.day,
      latitude: settings.lat!, longitude: settings.lng!, timezone: tzH,
    });
    const map: Partial<Record<PrayerKey, number>> = {};
    for (const k of ['subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'] as PrayerKey[]) map[k] = t[k];
    return map;
  };

  for (let offset = 0; offset < horizonDays; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const civil = civilOf(day);
    const wd = weekdayOf(civil);
    for (const s of schedules) {
      if (!s.reminder) continue;
      const minutes = occurrenceOn(s.rule, civil, wd, prayerLookup, (d) => gregorianToHijri(d.year, d.month, d.day));
      if (minutes == null) continue;
      const effective = applyQuiet(minutes, qs, qe);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(effective / 60), effective % 60);
      if (at.getTime() > now.getTime()) {
        out.push({ scheduleId: s.id, itemName: s.itemName, at, minutes: effective });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Pasang timer untuk kejadian yang akan datang. Konten notifikasi generik —
 * nama ibadah tidak disebut di luar aplikasi kecuali pengguna memang membuka
 * halamannya; isi tetap sopan dan tidak menandai dosa/kekurangan apa pun.
 * Mengembalikan fungsi berhenti.
 */
export function startWebReminders(
  schedules: ScheduleRow[],
  settings: ReminderSettings,
  onFire?: (occ: Occurrence) => void,
): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const now = new Date();
  for (const occ of computeOccurrences(schedules, settings, now)) {
    const delay = occ.at.getTime() - now.getTime();
    if (delay <= 0 || delay > 48 * 3600 * 1000) continue;
    timers.push(setTimeout(() => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Pengingat ibadah', {
          body: `Waktunya: ${occ.itemName}`,
          tag: occ.scheduleId, // satu jadwal tidak menumpuk
        });
      }
      onFire?.(occ);
    }, delay));
  }
  return () => timers.forEach(clearTimeout);
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}
