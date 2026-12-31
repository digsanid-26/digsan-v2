import {
  nextVerificationStatus, filesMustBePurged, nikLast4, otpValid,
  completenessGate, VERIFICATION_MIN_COMPLETENESS,
} from './verification-rules.util';
import { encryptFile, decryptFile, loadVerificationKey } from './verification-crypto.util';

describe('nextVerificationStatus', () => {
  it('pengajuan pertama → MENUNGGU', () => {
    expect(nextVerificationStatus(null, 'resubmit')).toEqual({ ok: true, next: 'MENUNGGU' });
  });
  it('tidak bisa mengajukan ulang saat sedang ditinjau', () => {
    expect(nextVerificationStatus('MENUNGGU', 'resubmit').ok).toBe(false);
  });
  it('tidak bisa mengajukan ulang bila sudah terverifikasi', () => {
    expect(nextVerificationStatus('DITERIMA', 'resubmit').ok).toBe(false);
  });
  it('ditolak/kedaluwarsa boleh mengajukan ulang', () => {
    expect(nextVerificationStatus('DITOLAK', 'resubmit').ok).toBe(true);
    expect(nextVerificationStatus('KEDALUWARSA', 'resubmit').ok).toBe(true);
  });
  it('approve/reject hanya dari MENUNGGU', () => {
    expect(nextVerificationStatus('MENUNGGU', 'approve')).toEqual({ ok: true, next: 'DITERIMA' });
    expect(nextVerificationStatus('MENUNGGU', 'reject')).toEqual({ ok: true, next: 'DITOLAK' });
    expect(nextVerificationStatus('DITOLAK', 'approve').ok).toBe(false);
    expect(nextVerificationStatus('DITERIMA', 'reject').ok).toBe(false);
  });
  it('expire hanya dari MENUNGGU', () => {
    expect(nextVerificationStatus('MENUNGGU', 'expire')).toEqual({ ok: true, next: 'KEDALUWARSA' });
    expect(nextVerificationStatus('DITERIMA', 'expire').ok).toBe(false);
  });
});

describe('filesMustBePurged — janji privasi', () => {
  it('DITOLAK dan KEDALUWARSA wajib musnah', () => {
    expect(filesMustBePurged('DITOLAK')).toBe(true);
    expect(filesMustBePurged('KEDALUWARSA')).toBe(true);
  });
  it('MENUNGGU dan DITERIMA belum', () => {
    expect(filesMustBePurged('MENUNGGU')).toBe(false);
    expect(filesMustBePurged('DITERIMA')).toBe(false);
  });
});

describe('nikLast4 — minimasi data', () => {
  it('16 digit → 4 terakhir', () => {
    expect(nikLast4('3201234567890123')).toBe('0123');
  });
  it('bukan 16 digit → null (tidak disimpan sama sekali)', () => {
    expect(nikLast4('123')).toBeNull();
    expect(nikLast4('')).toBeNull();
    expect(nikLast4(null)).toBeNull();
  });
  it('tahan spasi/tanda pisah', () => {
    expect(nikLast4('3201-2345-6789-0123')).toBe('0123');
  });
});

describe('otpValid', () => {
  it('6 digit diterima, lainnya ditolak', () => {
    expect(otpValid('123456')).toBe(true);
    expect(otpValid('12345')).toBe(false);
    expect(otpValid('abcdef')).toBe(false);
  });
});

describe('enkripsi berkas', () => {
  const key = loadVerificationKey({ NODE_ENV: 'test' } as never);
  it('pulihkan byte-identik', () => {
    const plain = Buffer.from('gambar-ktp-palsu-untuk-uji');
    const packed = encryptFile(key, plain);
    expect(packed).not.toContain('gambar-ktp');
    expect(decryptFile(key, packed)?.equals(plain)).toBe(true);
  });
  it('kunci berbeda tidak bisa membaca', () => {
    const plain = Buffer.from('rahasia');
    const packed = encryptFile(key, plain);
    const wrong = Buffer.alloc(32, 9);
    expect(decryptFile(wrong, packed)).toBeNull();
  });
  it('ciphertext yang ditukar ditolak (GCM auth tag)', () => {
    const packed = encryptFile(key, Buffer.from('asli'));
    const parts = packed.split('.');
    parts[2] = Buffer.from('palsu-palsu-palsu').toString('base64url');
    expect(decryptFile(key, parts.join('.'))).toBeNull();
  });
});

describe('completenessGate — syarat verifikasi (AKUN-03 hook)', () => {
  it('skor di atas ambang lolos', () => {
    expect(completenessGate(VERIFICATION_MIN_COMPLETENESS, [])).toEqual({ ok: true });
    expect(completenessGate(100, [])).toEqual({ ok: true });
  });
  it('skor di bawah ambang ditolak dengan daftar kekurangan jujur', () => {
    const r = completenessGate(30, ['Foto profil', 'Pekerjaan', 'Bio singkat']);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toContain('30/100');
      expect(r.error).toContain('Foto profil');
      expect(r.error).toContain('Atur Akun');
    }
  });
  it('kekurangan panjang diringkas, tidak membanjiri pesan', () => {
    const r = completenessGate(10, ['a', 'b', 'c', 'd', 'e', 'f']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('2 lainnya');
  });
  it('ambang bernilai masuk akal — bukan 0 (percuma) dan bukan 100 (mustahil)', () => {
    expect(VERIFICATION_MIN_COMPLETENESS).toBeGreaterThan(0);
    expect(VERIFICATION_MIN_COMPLETENESS).toBeLessThan(100);
  });
});
