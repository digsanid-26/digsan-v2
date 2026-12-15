/**
 * Aturan murni Kredit AI — tanpa DB, tanpa IO. Semua keputusan harga/cadangan/
 * penyelesaian/kedaluwarsa diuji di ai-credit.util.spec.ts.
 *
 * Prinsip dompet (rancangan §5.1):
 * - saldo = jumlah seluruh baris ledger; baris tidak pernah diubah/dihapus
 * - cadangkan penuh saat mulai → selesaikan sesuai biaya nyata → gagal = kembali penuh
 * - saldo tidak pernah negatif: settle tidak pernah memotong melebihi cadangan
 */

export interface CreditConfig {
  /** Berapa USD biaya model yang ditutup oleh 1 kredit (mis. 0.01). */
  usdPerCredit: number;
  /** Margin harga, mis. 1.3 = 30% di atas biaya nyata. */
  margin: number;
}

export const DEFAULT_CREDIT_CONFIG: CreditConfig = { usdPerCredit: 0.01, margin: 1.3 };

/** Harga kredit untuk biaya nyata: ceil(biaya / usdPerCredit × margin). Minimum 1 untuk biaya > 0. */
export function creditsForCost(costUsd: number, cfg: CreditConfig = DEFAULT_CREDIT_CONFIG): number {
  if (costUsd <= 0) return 0;
  if (cfg.usdPerCredit <= 0) throw new Error('usdPerCredit harus positif');
  return Math.max(1, Math.ceil((costUsd / cfg.usdPerCredit) * cfg.margin));
}

/**
 * Harga tugas untuk anggota: creditCost tetap bila diisi, selain creditFormula
 * diturunkan dari perkiraan biaya. Keduanya membulat ke atas, minimum 1.
 */
export function priceForTask(
  task: { creditCost?: number | null; creditFormula?: string | null },
  estimatedCostUsd: number,
  cfg: CreditConfig = DEFAULT_CREDIT_CONFIG,
): number {
  if (task.creditCost != null && task.creditCost > 0) return Math.ceil(task.creditCost);
  return Math.max(1, creditsForCost(estimatedCostUsd, cfg));
}

/**
 * Baris penyelesaian: selisih cadangan vs biaya nyata, SELALU >= 0 dalam praktik
 * (koreksi positif mengembalikan kelebihan cadangan). Kelebihan biaya nyata di atas
 * cadangan ditanggung Digsan — saldo anggota tidak pernah negatif (DoD AI-14).
 */
export function settleAdjustment(reservedCredits: number, actualCredits: number): number {
  return Math.max(0, reservedCredits - actualCredits);
}

/** Saldo dari baris ledger. */
export function balanceOf(rows: { amount: number }[]): number {
  return rows.reduce((sum, r) => sum + r.amount, 0);
}

/** Akhir bulan berjalan (UTC) — kuota bulanan hangus di sini. */
export function endOfMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
}

/** 12 bulan ke depan — masa berlaku kredit hasil tukar poin. */
export function plus12Months(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear() + 12, now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
}

/** Kedaluwarsa menurut sumber kredit: kuota → akhir bulan; tukar → 12 bulan; lainnya tidak hangus. */
export function expiryFor(kind: 'quota_grant' | 'exchange' | string, now: Date): Date | null {
  if (kind === 'quota_grant') return endOfMonth(now);
  if (kind === 'exchange') return plus12Months(now);
  return null;
}

/**
 * Berapa kuota yang hangus di akhir bulan untuk satu pengguna.
 * Pendekatan FIFO konservatif: konsumsi bulan itu dianggap memakai kuota lebih dulu,
 * jadi yang hangus = max(0, kuota diberikan - total konsumsi). Tidak pernah melebihi
 * kuota yang diberikan dan tidak pernah negatif.
 */
export function quotaExpiryAmount(quotaGranted: number, consumedThisMonth: number): number {
  return Math.min(quotaGranted, Math.max(0, quotaGranted - Math.max(0, consumedThisMonth)));
}

/** Validasi penukaran poin → kredit. Mengembalikan pesan penolakan atau null bila sah. */
export function validateExchange(input: {
  points: number;
  pointsPerCredit: number;
  creditsToday: number;
  creditsThisMonth: number;
  dailyLimit: number;
  monthlyLimit: number;
  balance: number;
}): string | null {
  if (!Number.isInteger(input.points) || input.points <= 0) return 'jumlah poin tidak valid';
  if (input.pointsPerCredit <= 0) return 'kurs belum diatur admin';
  if (input.points % input.pointsPerCredit !== 0) return `penukaran harus kelipatan ${input.pointsPerCredit} poin`;
  const credits = input.points / input.pointsPerCredit;
  if (input.balance < input.points) return 'poin tidak mencukupi';
  if (input.creditsToday + credits > input.dailyLimit) return `melebihi batas harian ${input.dailyLimit} kredit`;
  if (input.creditsThisMonth + credits > input.monthlyLimit) return `melebihi batas bulanan ${input.monthlyLimit} kredit`;
  return null;
}

/** Kunci idempotensi standar per jenis baris. */
export function refKey(kind: 'reserve' | 'settle' | 'refund', generationId: string): string {
  return `${kind}:${generationId}`;
}

/**
 * Perkiraan biaya USD untuk MENCADANGKAN kredit sebelum tugas berjalan.
 * Sengaja konservatif (agak di atas rata-rata) — selisihnya dikembalikan saat settle.
 * Harga OpenRouter per-token dalam USD; teks diperkirakan 2000 token masuk + 1000 keluar.
 */
export function estimateCostUsd(modality: string, pricing: unknown): number {
  const p = (pricing ?? {}) as Record<string, unknown>;
  const num = (x: unknown): number => {
    const v = typeof x === 'string' ? parseFloat(x) : typeof x === 'number' ? x : 0;
    return Number.isFinite(v) ? v : 0;
  };
  if (modality === 'text') {
    return Math.max(num(p.prompt) * 2000 + num(p.completion) * 1000, 0.0005);
  }
  if (modality === 'image') {
    const perImage = num(p.image);
    return perImage > 0 ? perImage : 0.04;
  }
  return 0.02;
}
