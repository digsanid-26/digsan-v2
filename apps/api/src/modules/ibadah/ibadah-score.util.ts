/**
 * IB-03 — Skor ibadah murni. Tidak ada I/O, tidak ada tanggal "sekarang"
 * terselubung (pembaca hari ini harus diberi eksplisit) — mudah diuji.
 *
 * Tiga angka (rancangan §2):
 *   penambah = PLUS + REPENT (taubat dihitung sebagai penambah — pesannya harapan)
 *   pengurang = MINUS, HANYA bila pengguna mengaktifkannya (default mati)
 *   total = penambah − pengurang
 * Nilai sebuah catatan = weight(snapshot) × quantity.
 */

export type WorshipKind = 'PLUS' | 'MINUS' | 'REPENT';

export interface ScoreLog {
  at: Date;
  kind: WorshipKind;
  weight: number;
  quantity: number;
}

export interface PeriodTotals {
  plus: number;
  minus: number;
  total: number;
  /** jumlah catatan yang dihitung (di luar MINUS yang dimatikan) */
  count: number;
}

function valueOf(log: ScoreLog): number {
  return log.weight * log.quantity;
}

/** Jumlahkan catatan dalam rentang [start, end). MINUS diabaikan sepenuhnya
    bila pengurang dimatikan — seolah fitur itu tidak ada bagi pengguna. */
export function sumPeriod(
  logs: ScoreLog[],
  start: Date,
  end: Date,
  minusEnabled: boolean,
): PeriodTotals {
  let plus = 0;
  let minus = 0;
  let count = 0;
  for (const log of logs) {
    if (log.at < start || log.at >= end) continue;
    if (log.kind === 'MINUS') {
      if (!minusEnabled) continue;
      minus += valueOf(log);
    } else {
      // PLUS dan REPENT sama-sama penambah (REPENT = jalan kembali)
      plus += valueOf(log);
    }
    count++;
  }
  return { plus, minus, total: plus - minus, count };
}

/** Rentang periode berjangkar zona waktu lokal pemakai sudah diselesaikan
    pemanggil — util ini hanya menerima start/end eksplisit. */
export function dayRange(day: Date): { start: Date; end: Date } {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

export function weekRange(day: Date): { start: Date; end: Date } {
  const { start } = dayRange(day);
  // Senin sebagai awal minggu (konvensi Indonesia)
  const dow = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - dow);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start, end };
}

export function monthRange(day: Date): { start: Date; end: Date } {
  const start = new Date(day.getFullYear(), day.getMonth(), 1);
  const end = new Date(day.getFullYear(), day.getMonth() + 1, 1);
  return { start, end };
}

export function yearRange(day: Date): { start: Date; end: Date } {
  const start = new Date(day.getFullYear(), 0, 1);
  const end = new Date(day.getFullYear() + 1, 0, 1);
  return { start, end };
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Streak = hari berurutan (mundur dari `today`) yang punya ≥ 1 catatan
    penambah (PLUS/REPENT). MINUS tidak memutus maupun membuat streak —
    kejujuran tidak menghukum pengakuan. Hari ini yang belum ada catatan
    tidak memutus streak (hari masih berjalan), tapi juga tidak menambah. */
export function currentStreak(logs: ScoreLog[], today: Date): number {
  const days = new Set<string>();
  for (const log of logs) {
    if (log.kind !== 'MINUS') days.add(dayKey(log.at));
  }
  let streak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Lewati hari ini bila belum ada catatan — hari masih berjalan.
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 10000) break; // pengaman log korup
  }
  return streak;
}

/** Lencana konsistensi privat (boleh ditampilkan pemiliknya TANPA angka,
    rancangan §1 pagar 2). Tidak ada lencana untuk pengurang. */
export const CONSISTENCY_BADGES = [
  { days: 7, key: 'istiqamah-7', label: '7 hari berurutan' },
  { days: 30, key: 'istiqamah-30', label: '30 hari berurutan' },
  { days: 100, key: 'istiqamah-100', label: '100 hari berurutan' },
  { days: 365, key: 'istiqamah-365', label: 'Setahun berurutan' },
] as const;

export function unlockedBadges(streakDays: number): Array<{ key: string; label: string; days: number }> {
  return CONSISTENCY_BADGES.filter((b) => streakDays >= b.days).map((b) => ({ ...b }));
}
