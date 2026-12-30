/**
 * Aturan murni referal — MB-07. Tanpa DB, teruji unit.
 *
 * Kualifikasi: akun tereferal "aktif 30 hari" — berumur ≥ 30 hari DAN
 * menunjukkan aktivitas (login) setidaknya sekali dalam 30 hari terakhir.
 * Akun early-access tidak dihitung sampai diklaim dan aktif sendiri
 * (build-fitur-keanggotaan.md §4.5).
 *
 * Anti-kecurangan: referal dari perangkat/IP yang sama ditandai — bukan
 * otomatis ditolak (keluarga satu rumah satu WiFi itu nyata), tetapi
 * ditandai untuk peninjauan.
 */

export interface ReferralCandidate {
  referredCreatedAt: Date;
  referredLastLoginAt: Date | null;
  referredStatus: string; // ACTIVE | EARLY_ACCESS | PENDING | ...
  referredClaimed: boolean; // akun early-access yang sudah diklaim pemiliknya
  emailVerified: boolean;
}

export interface FraudSignals {
  sameIpAsReferrer: boolean;
  sameDeviceAsReferrer: boolean;
  selfReferral: boolean;
}

export const QUALIFY_DAYS = 30;

/** Apakah akun tereferal memenuhi syarat "aktif 30 hari" pada waktu `now`? */
export function isQualified(c: ReferralCandidate, now: Date): boolean {
  // early-access yang belum diklaim tidak pernah dihitung
  if (c.referredStatus === 'EARLY_ACCESS' && !c.referredClaimed) return false;
  if (!c.emailVerified) return false;

  const ageMs = now.getTime() - c.referredCreatedAt.getTime();
  if (ageMs < QUALIFY_DAYS * 24 * 3600_000) return false;

  // aktif: ada login dalam 30 hari terakhir
  if (!c.referredLastLoginAt) return false;
  const idleMs = now.getTime() - c.referredLastLoginAt.getTime();
  return idleMs <= QUALIFY_DAYS * 24 * 3600_000;
}

/** Penanda anti-kecurangan — hasilnya daftar label, bukan penolakan otomatis. */
export function fraudFlags(s: FraudSignals): string[] {
  const flags: string[] = [];
  if (s.selfReferral) flags.push('self-referral');
  if (s.sameIpAsReferrer) flags.push('same-ip');
  if (s.sameDeviceAsReferrer) flags.push('same-device');
  return flags;
}

/** Referal dengan penanda berat tidak pernah memenuhi syarat otomatis. */
export function blockedByFraud(flags: string[]): boolean {
  return flags.includes('self-referral');
}

/** Kode referal dari id user: base32 anti-ambigu (mengikuti pola kode QR persemayaman). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function referralCodeFromId(userId: string): string {
  // stabil per user: hash sederhana dari id, 8 karakter
  let h = 0;
  for (let i = 0; i < userId.length; i++) {
    h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  }
  let out = '';
  let x = h;
  for (let i = 0; i < 8; i++) {
    out += ALPHABET[x % 32];
    x = Math.floor(x / 32) + userId.charCodeAt(i % userId.length);
  }
  return out;
}
