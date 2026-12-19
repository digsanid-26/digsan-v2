import { deriveUserKey, encryptNote, decryptNote, loadMasterKey } from './ibadah-crypto.util';

describe('ibadah crypto (IB-02)', () => {
  const master = Buffer.from('ab'.repeat(32), 'hex');
  const keyA = deriveUserKey(master, 'user-a');
  const keyB = deriveUserKey(master, 'user-b');

  it('kunci per pengguna berbeda dan deterministik', () => {
    expect(keyA.equals(keyB)).toBe(false);
    expect(deriveUserKey(master, 'user-a').equals(keyA)).toBe(true);
    expect(keyA.length).toBe(32);
  });

  it('roundtrip encrypt/decrypt', () => {
    const ct = encryptNote(keyA, 'Muhasabah: hari ini lalai, besok harus lebih baik.');
    expect(decryptNote(keyA, ct)).toBe('Muhasabah: hari ini lalai, besok harus lebih baik.');
  });

  it('ciphertext tidak mengandung plaintext (yang terlihat di SQL)', () => {
    const ct = encryptNote(keyA, 'rahasia hati');
    expect(ct).not.toContain('rahasia');
    expect(Buffer.from(ct, 'base64').toString('utf8')).not.toContain('rahasia');
  });

  it('plaintext sama → ciphertext berbeda (IV acak)', () => {
    expect(encryptNote(keyA, 'sama')).not.toBe(encryptNote(keyA, 'sama'));
  });

  it('kunci pengguna lain tidak bisa membaca (null, bukan throw)', () => {
    const ct = encryptNote(keyA, 'milik A');
    expect(decryptNote(keyB, ct)).toBeNull();
  });

  it('ciphertext yang ditukar ditolak (GCM auth tag)', () => {
    const ct = encryptNote(keyA, 'asli');
    const raw = Buffer.from(ct, 'base64');
    raw[raw.length - 1] ^= 0xff;
    expect(decryptNote(keyA, raw.toString('base64'))).toBeNull();
  });

  it('master key produksi wajib 64 hex', () => {
    expect(() => loadMasterKey({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow();
    const good = loadMasterKey({ NODE_ENV: 'production', IBADAH_MASTER_KEY: 'cd'.repeat(32) } as NodeJS.ProcessEnv);
    expect(good.length).toBe(32);
  });

  it('dev tanpa env memakai kunci dev tetap', () => {
    const dev = loadMasterKey({ NODE_ENV: 'development' } as NodeJS.ProcessEnv);
    expect(dev.length).toBe(32);
  });
});
