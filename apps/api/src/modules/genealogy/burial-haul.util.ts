/**
 * PS-17 — aturan murni pengingat haul/peringatan wafat. Tanpa I/O.
 *
 * Tradisi berbeda-beda, sehingga keluarga memilih sendiri pengingat mana yang
 * hidup: hitungan hari (3/7/40/100/1000), haul tahunan Masehi, haul tahunan
 * Hijriah. Semua dihitung dari tanggal WAFAT — bukan tanggal pemakaman.
 */

export interface HaulConfig {
  /** Hitungan hari yang diinginkan keluarga, subset dari HAUL_DAY_OPTIONS. */
  days?: number[];
  annualMasehi?: boolean;
  annualHijri?: boolean;
}

export const HAUL_DAY_OPTIONS = [3, 7, 40, 100, 1000] as const;

export interface HijriDate { year: number; month: number; day: number }

const DAY_MS = 86_400_000;

/** Selisih hari kalender (UTC) dari wafat ke hari ini — 0 pada hari wafat. */
export function daysSinceDeath(death: Date, today: Date): number {
  const d = Date.UTC(death.getUTCFullYear(), death.getUTCMonth(), death.getUTCDate());
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((t - d) / DAY_MS);
}

/** Validasi konfigurasi dari klien — nilai janggal dibuang diam-diam, bukan 500. */
export function sanitizeHaulConfig(input: unknown): HaulConfig | null {
  if (input == null) return null;
  if (typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const days = Array.isArray(raw.days)
    ? [...new Set(raw.days.filter((d): d is number => typeof d === 'number' && (HAUL_DAY_OPTIONS as readonly number[]).includes(d)))].sort((a, b) => a - b)
    : [];
  const cfg: HaulConfig = {
    days,
    annualMasehi: raw.annualMasehi === true,
    annualHijri: raw.annualHijri === true,
  };
  // Konfigurasi kosong sama dengan tidak memasang pengingat.
  if (!days.length && !cfg.annualMasehi && !cfg.annualHijri) return null;
  return cfg;
}

/**
 * Kunci pengingat yang jatuh tempo hari ini. Idempoten — pemanggil membandingkan
 * dengan kunci yang sudah terkirim (sentKeys) dan hanya mengirim sisanya.
 *
 * Kunci: `d3`/`d7`/… untuk hitungan hari, `masehi-2027` untuk haul Masehi,
 * `hijri-1448` untuk haul Hijriah — unik per kejadian sehingga tidak terkirim dua kali.
 */
export function dueHaulReminders(input: {
  deathDate: Date;
  config: HaulConfig;
  sentKeys: string[];
  today: Date;
  /** Hijriah hari wafat dan hari ini — dihitung pemanggil (Intl islamic). */
  deathHijri: HijriDate | null;
  todayHijri: HijriDate | null;
}): string[] {
  const { deathDate, config, sentKeys, today, deathHijri, todayHijri } = input;
  const sent = new Set(sentKeys);
  const due: string[] = [];
  const days = daysSinceDeath(deathDate, today);
  if (days < 0) return [];

  for (const d of config.days ?? []) {
    const key = `d${d}`;
    if (days === d && !sent.has(key)) due.push(key);
  }

  // Haul tahunan Masehi: tanggal & bulan yang sama, tahun berbeda.
  if (config.annualMasehi
    && today.getUTCMonth() === deathDate.getUTCMonth()
    && today.getUTCDate() === deathDate.getUTCDate()
    && today.getUTCFullYear() > deathDate.getUTCFullYear()) {
    const key = `masehi-${today.getUTCFullYear()}`;
    if (!sent.has(key)) due.push(key);
  }

  // Haul tahunan Hijriah: bulan & tanggal Hijriah yang sama, tahun Hijriah berbeda.
  if (config.annualHijri && deathHijri && todayHijri
    && todayHijri.month === deathHijri.month
    && todayHijri.day === deathHijri.day
    && todayHijri.year > deathHijri.year) {
    const key = `hijri-${todayHijri.year}`;
    if (!sent.has(key)) due.push(key);
  }

  return due;
}

/** Label manusiawi untuk kunci pengingat (notifikasi). */
export function haulLabel(key: string): string {
  if (key.startsWith('d')) return `${key.slice(1)} hari`;
  if (key.startsWith('masehi-')) return `haul ${key.slice(7)}`;
  if (key.startsWith('hijri-')) return `haul ${key.slice(6)} H`;
  return key;
}
