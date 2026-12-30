/**
 * Aturan siklus hidup membership — MURNI, tanpa DB (MB-03).
 *
 * Siklus: ACTIVE → (expiresAt lewat) → GRACE (7 hari) → EXPIRED.
 * Tier gratis (GENERAL/AGEN) tidak punya expiresAt → tidak pernah kedaluwarsa.
 * REVOKED hanya oleh admin/sistem, tidak oleh waktu.
 */

export const GRACE_DAYS = 7;

export interface LifecycleRow {
  status: 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'REVOKED';
  expiresAt: Date | null;
  graceEndsAt: Date | null;
}

export type LifecycleAction =
  | { kind: 'none' }
  | { kind: 'enter-grace'; graceEndsAt: Date }
  | { kind: 'expire' };

/** Tambah hari ke tanggal. */
export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Apa yang harus terjadi pada baris ini di waktu `now`?
 * Idempoten: dipanggil berulang oleh job harian tanpa efek ganda.
 */
export function lifecycleAction(row: LifecycleRow, now: Date): LifecycleAction {
  if (row.status === 'REVOKED' || row.status === 'EXPIRED') return { kind: 'none' };
  if (!row.expiresAt) return { kind: 'none' }; // tier gratis tidak kedaluwarsa

  if (row.status === 'ACTIVE') {
    if (now >= row.expiresAt) {
      return { kind: 'enter-grace', graceEndsAt: addDays(row.expiresAt, GRACE_DAYS) };
    }
    return { kind: 'none' };
  }

  // GRACE: habis masa tenggang → EXPIRED
  const graceEnd = row.graceEndsAt ?? addDays(row.expiresAt, GRACE_DAYS);
  if (now >= graceEnd) return { kind: 'expire' };
  return { kind: 'none' };
}

/**
 * Bolehkah transisi tier ini? Naik tier selalu boleh; turun hanya lewat
 * kedaluwarsa/pencabutan/admin — tidak pernah otomatis karena KPI turun
 * (keputusan manusia, menjaga kepercayaan).
 */
export function mayTransition(fromRank: number, toRank: number, reason: string): boolean {
  if (toRank >= fromRank) return true;
  return ['kedaluwarsa', 'pencabutan', 'admin'].includes(reason);
}

/** Hitung expiresAt baru saat membayar/ memperpanjang: menumpuk dari sisa masa aktif. */
export function extendExpiry(current: Date | null, now: Date, months: number): Date {
  const base = current && current > now ? current : now;
  const d = new Date(base.getTime());
  d.setMonth(d.getMonth() + months);
  return d;
}
