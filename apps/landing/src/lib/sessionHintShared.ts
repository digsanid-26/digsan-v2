/**
 * Logika bersama cookie penanda sesi lintas subdomain (SES-01/06).
 * Dipakai route `apps/web` (menulis) dan `apps/landing` (memverifikasi) —
 * salinan disalin manual di landing; ubah keduanya bersamaan.
 *
 * Prinsip keamanan:
 * - Isi cookie HANYA timestamp + tanda tangan HMAC. Tidak ada token,
 *   tidak ada nama, tidak ada email — penyerang yang mencurinya tidak
 *   mendapat apa pun karena cookie ini bukan kredensial.
 * - HMAC memakai secret sisi server sehingga klien tidak dapat memalsukan
 *   hint "sudah masuk" (yang hanya menyesatkan UI, tapi tetap tidak jujur).
 */
import { createHmac, timingSafeEqual } from 'crypto';

export const HINT_COOKIE = 'digsan_session_hint';
/** Umur mengikuti refresh token (30 hari), dalam detik. */
export const HINT_MAX_AGE = 30 * 24 * 60 * 60;

function secret(): string {
  return process.env.SESSION_HINT_SECRET || 'dev-only-hint-secret-change-me';
}

export function signHint(ts: number): string {
  return createHmac('sha256', secret()).update(`digsan-session-hint.${ts}`).digest('hex');
}

/** Nilai cookie: `<timestampMs>.<hmac hex>` */
export function encodeHint(ts: number): string {
  return `${ts}.${signHint(ts)}`;
}

/**
 * Verifikasi nilai cookie. Mengembalikan timestamp bila tanda tangan sah
 * dan tidak lebih tua dari maxAgeMs; null bila tidak sah/basi/dipalsukan.
 */
export function verifyHint(value: string | undefined | null, maxAgeMs = HINT_MAX_AGE * 1000): number | null {
  if (!value) return null;
  const dot = value.indexOf('.');
  if (dot < 1) return null;
  const ts = Number(value.slice(0, dot));
  const sig = value.slice(dot + 1);
  if (!Number.isFinite(ts) || !/^[0-9a-f]{64}$/.test(sig)) return null;
  const expected = signHint(ts);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const age = Date.now() - ts;
  if (age < 0 || age > maxAgeMs) return null; // basi atau cap waktu dari masa depan
  return ts;
}
