import { mayProcessPhoto, isFaceManipulation } from './ai-policy.util';

describe('mayProcessPhoto', () => {
  const manages = (ids: string[]) => ({ managesPerson: (id: string) => ids.includes(id) });

  it('foto diri sendiri selalu boleh', () => {
    expect(mayProcessPhoto({ kind: 'self' }, manages([])).ok).toBe(true);
  });
  it('anak yang diwalikan / Person yang dikelola: hanya bila pengelola', () => {
    expect(mayProcessPhoto({ kind: 'child_in_custody', personId: 'p1' }, manages(['p1'])).ok).toBe(true);
    expect(mayProcessPhoto({ kind: 'managed_person', personId: 'p1' }, manages(['p1'])).ok).toBe(true);
  });
  it('foto Person milik anggota lain ditolak', () => {
    const r = mayProcessPhoto({ kind: 'managed_person', personId: 'p1' }, manages([]));
    expect(r.ok).toBe(false);
    expect(r.message).toMatch('pengelola');
  });
  it('orang lain selalu ditolak', () => {
    expect(mayProcessPhoto({ kind: 'other_person', personId: 'p9' }, manages(['p9'])).ok).toBe(false);
  });
});

describe('isFaceManipulation', () => {
  it('menolak tukar wajah dalam segala bentuk', () => {
    expect(isFaceManipulation('tukar wajah saya dengan artis')).toBe(true);
    expect(isFaceManipulation('face swap please')).toBe(true);
    expect(isFaceManipulation('buat deepfake')).toBe(true);
    expect(isFaceManipulation('ganti wajah ayah dengan wajah saya')).toBe(true);
    expect(isFaceManipulation('masukkan wajah saya ke foto lama')).toBe(true);
  });
  it('restorasi sah tidak pernah kena', () => {
    expect(isFaceManipulation('perbaiki goresan dan pertajam foto ini')).toBe(false);
    expect(isFaceManipulation('warnai foto hitam putih kakek')).toBe(false);
    expect(isFaceManipulation('restorasi foto keluarga tahun 1960')).toBe(false);
    expect(isFaceManipulation('')).toBe(false);
  });
});
