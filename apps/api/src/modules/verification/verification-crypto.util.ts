/**
 * Enkripsi berkas verifikasi identitas — AES-256-GCM dengan kunci server.
 * Berbeda dari catatan ibadah (kunci per pengguna), berkas KTP/swafoto hanya
 * dibuka oleh ADMIN PENINJAU, sehingga satu kunci server cukup — tetapi tetap
 * wajib: tanpa kunci, berkas di disk maupun di backup tidak dapat dibaca.
 * Format berkas: base64url(iv) + '.' + base64url(tag) + '.' + base64url(cipher).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export function loadVerificationKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const hex = env.VERIFICATION_MASTER_KEY;
  if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) return Buffer.from(hex, 'hex');
  if (env.NODE_ENV === 'production') {
    throw new Error('VERIFICATION_MASTER_KEY wajib dipasang (64 hex chars) di produksi — verifikasi identitas menolak berjalan tanpa enkripsi berkas yang benar.');
  }
  // Kunci dev tetap (BUKAN rahasia) — hanya untuk basis data lokal.
  return Buffer.from('1'.repeat(63) + '0', 'hex');
}

export function encryptFile(key: Buffer, plaintext: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function decryptFile(key: Buffer, packed: string): Buffer | null {
  try {
    const [ivB, tagB, encB] = packed.split('.');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encB, 'base64url')), decipher.final()]);
  } catch {
    return null; // ciphertext rusak/ditukar — tidak pernah mengembalikan apa pun
  }
}
