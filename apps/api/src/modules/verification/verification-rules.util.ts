/**
 * Aturan murni verifikasi identitas (MB-05) — tanpa DB, mudah diuji.
 * Pagar yang dijaga:
 * - berkas KTP/swafoto hanya untuk peninjauan — keputusanlah yang permanen
 * - minimasi data: hanya 4 digit terakhir NIK yang disimpan
 * - berkas musnah saat DITOLAK/KEDALUWARSA — bukan hanya statusnya berubah
 */

export type VerificationStatus = 'MENUNGGU' | 'DITERIMA' | 'DITOLAK' | 'KEDALUWARSA';
export type ReviewAction = 'approve' | 'reject' | 'expire' | 'resubmit';

/** Transisi status — resubmit hanya dari DITOLAK/KEDALUWARSA, bukan saat MENUNGGU. */
export function nextVerificationStatus(
  current: VerificationStatus | null,
  action: ReviewAction,
): { ok: true; next: VerificationStatus } | { ok: false; error: string } {
  switch (action) {
    case 'resubmit':
      if (current === 'MENUNGGU') return { ok: false, error: 'Pengajuan Anda sedang dalam antrean tinjauan.' };
      if (current === 'DITERIMA') return { ok: false, error: 'Identitas Anda sudah terverifikasi.' };
      return { ok: true, next: 'MENUNGGU' };
    case 'approve':
      if (current !== 'MENUNGGU') return { ok: false, error: 'Hanya pengajuan dalam antrean yang dapat diterima.' };
      return { ok: true, next: 'DITERIMA' };
    case 'reject':
      if (current !== 'MENUNGGU') return { ok: false, error: 'Hanya pengajuan dalam antrean yang dapat ditolak.' };
      return { ok: true, next: 'DITOLAK' };
    case 'expire':
      if (current !== 'MENUNGGU') return { ok: false, error: 'Hanya antrean yang bisa kedaluwarsa.' };
      return { ok: true, next: 'KEDALUWARSA' };
  }
}

/** Apakah berkas harus dimusnahkan untuk status ini? — janji privasi yang diuji. */
export function filesMustBePurged(status: VerificationStatus): boolean {
  return status === 'DITOLAK' || status === 'KEDALUWARSA';
}

/** Minimasi NIK: hanya 4 digit terakhir, hanya bila input 16 digit. */
export function nikLast4(nik: string | null | undefined): string | null {
  if (!nik) return null;
  const digits = nik.replace(/\D/g, '');
  if (digits.length !== 16) return null;
  return digits.slice(-4);
}

/** Validasi OTP WhatsApp — sama pola registrasi: 6 digit, 10 menit, sekali pakai. */
export function otpValid(otp: string): boolean {
  return /^[0-9]{6}$/.test(otp);
}

/** Berapa lama antrean bertahan sebelum kedaluwarsa (hari). */
export const REVIEW_EXPIRY_DAYS = 14;

/** Label status santun untuk UI. */
export const VERIFICATION_STATUS_LABEL: Record<VerificationStatus, string> = {
  MENUNGGU: 'Sedang ditinjau admin',
  DITERIMA: 'Identitas terverifikasi',
  DITOLAK: 'Perlu diperbaiki — silakan ajukan ulang',
  KEDALUWARSA: 'Kedaluwarsa — silakan ajukan ulang',
};
