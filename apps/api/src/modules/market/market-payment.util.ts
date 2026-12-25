/**
 * Aturan murni pembayaran Market tercatat — tanpa DB, mudah diuji.
 *
 * Dua rel pembayaran:
 * 1. MANUAL — rekening bank / QRIS statis milik penjual, bukti bayar diunggah
 *    pembeli, penerimaan dikonfirmasi penjual. Uang berpindah LANGSUNG antar
 *    pihak; Digsan hanya mendokumentasikan (pagar P5).
 * 2. GATEWAY — escrow (MK-17, iPaymu). Baru tersedia bila kuncinya terpasang.
 *
 * Sesuai keputusan: rel MANUAL otomatis aktif selama gateway belum terpasang.
 */

export type PaymentRail = 'MANUAL' | 'GATEWAY';

export interface RailsInfo {
  manual: boolean;
  gateway: boolean;
  gatewayName: string | null;
  /** Rel default yang dipakai bila pengguna tidak memilih. */
  defaultRail: PaymentRail;
}

/** Resolusi rel dari konfigurasi lingkungan — murni. */
export function resolveRails(env: { ipaymuKey?: string | null; ipaymuVa?: string | null }): RailsInfo {
  const gateway = !!(env.ipaymuKey && env.ipaymuVa);
  return {
    // manual selalu ada, dan otomatis menjadi satu-satunya rel selama gateway absen
    manual: true,
    gateway,
    gatewayName: gateway ? 'iPaymu' : null,
    defaultRail: gateway ? 'GATEWAY' : 'MANUAL',
  };
}

export type PaymentMethodInput = {
  kind: string;
  label?: string;
  bankName?: string;
  accountNumber?: string;
  accountHolder?: string;
  qrisImageUrl?: string;
};

/** Validasi metode pembayaran — BANK wajib lengkap, QRIS wajib ada gambar. */
export function validatePaymentMethod(input: PaymentMethodInput): { ok: true } | { ok: false; error: string } {
  if (input.kind === 'BANK') {
    if (!input.bankName?.trim()) return { ok: false, error: 'Nama bank wajib diisi.' };
    if (!input.accountNumber?.trim() || !/^[0-9]{5,30}$/.test(input.accountNumber.trim()))
      return { ok: false, error: 'Nomor rekening wajib berupa 5–30 digit angka.' };
    if (!input.accountHolder?.trim()) return { ok: false, error: 'Nama pemilik rekening wajib diisi.' };
    return { ok: true };
  }
  if (input.kind === 'QRIS') {
    if (!input.qrisImageUrl?.trim()) return { ok: false, error: 'Gambar QRIS statis wajib diunggah.' };
    return { ok: true };
  }
  return { ok: false, error: 'Jenis metode tidak dikenal — pilih BANK atau QRIS.' };
}

export type PaymentStatus = 'DIAJUKAN' | 'DIKONFIRMASI' | 'DITOLAK';
export type PaymentAction = 'mark' | 'confirm' | 'reject';
export type PaymentRole = 'payer' | 'receiver';

/** Mesin status pembayaran — dua pihak seperti serah-terima (P4). */
export function nextPaymentStatus(
  current: PaymentStatus | null,
  action: PaymentAction,
  role: PaymentRole,
): { ok: true; next: PaymentStatus } | { ok: false; error: string } {
  if (action === 'mark') {
    // pembeli menandai sudah membayar; penjual boleh menandai tunai langsung
    if (current === 'DIKONFIRMASI') return { ok: false, error: 'Pembayaran sudah dikonfirmasi — tidak dapat diubah.' };
    return { ok: true, next: 'DIAJUKAN' };
  }
  if (action === 'confirm') {
    if (role !== 'receiver') return { ok: false, error: 'Hanya penerima pembayaran yang dapat mengonfirmasi.' };
    if (current === 'DIKONFIRMASI') return { ok: false, error: 'Sudah dikonfirmasi sebelumnya.' };
    return { ok: true, next: 'DIKONFIRMASI' };
  }
  // reject
  if (role !== 'receiver') return { ok: false, error: 'Hanya penerima pembayaran yang dapat menolak.' };
  if (!current || current !== 'DIAJUKAN') return { ok: false, error: 'Tidak ada pengajuan pembayaran yang menunggu.' };
  return { ok: true, next: 'DITOLAK' };
}

/**
 * Apakah kesepakatan wajib lunas tercatat sebelum boleh SELESAI?
 * BERI/PINJAM memang tanpa harga; TUKAR selisih uang dicatat lewat agreedPrice.
 */
export function paymentRequired(mode: string, agreedPrice: number | null): boolean {
  if (!agreedPrice || agreedPrice <= 0) return false;
  if (mode === 'BERI' || mode === 'PINJAM') return false;
  return true;
}

/** Label status untuk tampilan — nada santun. */
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  DIAJUKAN: 'Menunggu konfirmasi penerima',
  DIKONFIRMASI: 'Pembayaran diterima',
  DITOLAK: 'Pembayaran belum diterima — periksa kembali',
};
