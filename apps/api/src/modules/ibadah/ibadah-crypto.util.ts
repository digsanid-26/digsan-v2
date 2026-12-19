/**
 * IB-02 — Enkripsi tingkat kolom untuk catatan ibadah & muhasabah.
 *
 * Model ancaman: admin/DBA dengan akses DB atau panel tidak bisa membaca
 * isi catatan. Kunci data per pengguna diturunkan deterministik (HKDF-SHA256)
 * dari kunci master env `IBADAH_MASTER_KEY` + userId — kunci per pengguna
 * berbeda satu sama lain dan tidak pernah disimpan ataupun dicatat di log.
 *
 * Skema ciphertext: base64( iv(12B) | tag(16B) | ciphertext ), AES-256-GCM.
 * IV acak per enkripsi → plaintext sama menghasilkan ciphertext berbeda.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto';

const INFO = 'ibadah-note-v1';

/** Turunkan kunci data 32-byte milik satu pengguna. Murni & deterministik. */
export function deriveUserKey(masterKey: Buffer, userId: string): Buffer {
  return Buffer.from(hkdfSync('sha256', masterKey, userId, INFO, 32));
}

export function encryptNote(userKey: Buffer, plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', userKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

/** Mengembalikan null bila ciphertext rusak/ditukar/dibuat dengan kunci lain —
    tidak pernah melempar ke pemanggil (catatan korup bukan alasan 500). */
export function decryptNote(userKey: Buffer, ciphertext: string): string | null {
  try {
    const raw = Buffer.from(ciphertext, 'base64');
    if (raw.length < 12 + 16) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', userKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Baca kunci master dari env. Produksi WAJIB memasang IBADAH_MASTER_KEY
    (64 hex chars = 32 byte); pengembangan boleh memakai kunci dev tetap
    supaya data uci bisa dibaca ulang antar-restart. */
export function loadMasterKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const hex = env.IBADAH_MASTER_KEY;
  if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) return Buffer.from(hex, 'hex');
  if (env.NODE_ENV === 'production') {
    throw new Error('IBADAH_MASTER_KEY wajib dipasang (64 hex chars) di produksi — fitur ibadah menolak berjalan tanpa enkripsi yang benar.');
  }
  // Kunci dev tetap (BUKAN rahasia) — hanya untuk basis data lokal.
  return Buffer.from('0'.repeat(63) + '1', 'hex');
}
