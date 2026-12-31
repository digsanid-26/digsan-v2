import { completenessOf, CompletenessInput } from './account-completeness.util';

/**
 * AKUN-03 — uji aturan skor kelengkapan.
 * Invariant yang dijaga: bobot berjumlah 100; skor tepat, bukan kira-kira;
 * daftar kekurangan jujur.
 */
describe('account-completeness.util — skor kelengkapan akun', () => {
  const empty: CompletenessInput = {
    name: null, avatar: null, bio: null, phone: null, religion: null,
    emailVerified: null, phoneVerified: null,
    birthDate: null, birthPlace: null, education: null,
    occupation: null, hobbies: null, hasGraphPerson: false,
  };

  const full: CompletenessInput = {
    name: 'Aris', avatar: 'https://x/a.jpg', bio: 'bio', phone: '+6281', religion: 'ISLAM',
    emailVerified: new Date(), phoneVerified: new Date(),
    birthDate: new Date(), birthPlace: 'Yogyakarta', education: 'S1',
    occupation: 'Wiraswasta', hobbies: 'membaca', hasGraphPerson: true,
  };

  it('akun kosong = 0, akun lengkap = 100', () => {
    expect(completenessOf(empty).score).toBe(0);
    expect(completenessOf(full).score).toBe(100);
  });

  it('bobot seluruh komponen berjumlah tepat 100', () => {
    const total = completenessOf(empty).items.reduce((s, it) => s + it.weight, 0);
    expect(total).toBe(100);
  });

  it('skor = jumlah bobot komponen terisi, tepat', () => {
    // nama(5) + email terverifikasi(15) + pekerjaan(10) = 30
    const r = completenessOf({ ...empty, name: 'A', emailVerified: new Date(), occupation: 'PNS' });
    expect(r.score).toBe(30);
  });

  it('string kosong/spasi dianggap belum terisi', () => {
    const r = completenessOf({ ...empty, bio: '   ', occupation: '' });
    expect(r.missing).toContain('Bio singkat');
    expect(r.missing).toContain('Pekerjaan');
  });

  it('daftar missing jujur dan lengkap untuk akun kosong', () => {
    const r = completenessOf(empty);
    expect(r.missing.length).toBe(r.items.length);
    expect(r.missing).toContain('Foto profil');
    expect(r.missing).toContain('Terhubung ke pohon keluarga');
  });

  it('telepon terisi tapi belum terverifikasi tidak memenuhi komponen verifikasi', () => {
    const r = completenessOf({ ...empty, phone: '+6281' });
    expect(r.missing).toContain('Telepon terverifikasi');
    expect(r.score).toBe(0);
  });

  it('kinship: tanpa Person dalam graf, komponen pohon keluarga kosong', () => {
    const noKin = completenessOf({ ...full, hasGraphPerson: false });
    expect(noKin.score).toBe(90);
    expect(noKin.missing).toEqual(['Terhubung ke pohon keluarga']);
  });
});
