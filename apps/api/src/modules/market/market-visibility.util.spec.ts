import { visibleTo, validModeObject, missingRequiredFields, BESAR_MAX_STEPS, CIRCLE_LABELS } from './market-visibility.util';

const rel = (over: Partial<Parameters<typeof visibleTo>[1]>) => ({
  isOwner: false, sameHousehold: false, kinSteps: null, isVerified: false, ...over,
});

describe('visibleTo — lingkaran kepercayaan', () => {
  it('pemilik selalu melihat tawarannya; admin melihat untuk moderasi', () => {
    expect(visibleTo({ circle: 'INTI' }, rel({ isOwner: true }))).toBe(true);
    expect(visibleTo({ circle: 'INTI' }, rel({ isAdmin: true }))).toBe(true);
  });
  it('INTI: hanya rumah tangga; saudara sekandung yang pisah rumah TIDAK', () => {
    expect(visibleTo({ circle: 'INTI' }, rel({ sameHousehold: true }))).toBe(true);
    expect(visibleTo({ circle: 'INTI' }, rel({ kinSteps: 2 }))).toBe(false);
  });
  it('BESAR: sepupu derajat satu (4 langkah) masuk, sepupu derajat dua (6) tidak', () => {
    expect(visibleTo({ circle: 'BESAR' }, rel({ kinSteps: BESAR_MAX_STEPS }))).toBe(true);
    expect(visibleTo({ circle: 'BESAR' }, rel({ kinSteps: BESAR_MAX_STEPS + 1 }))).toBe(false);
    expect(visibleTo({ circle: 'BESAR' }, rel({ kinSteps: 2 }))).toBe(true);
  });
  it('orang tanpa hubungan sama sekali tidak melihat INTI/BESAR/KERABAT_N', () => {
    for (const c of ['INTI', 'BESAR'] as const) {
      expect(visibleTo({ circle: c }, rel({}))).toBe(false);
    }
    expect(visibleTo({ circle: 'KERABAT_N', circleDepth: 8 }, rel({}))).toBe(false);
  });
  it('KERABAT_N mengikuti kedalaman yang dipilih; tanpa kedalaman tidak valid', () => {
    expect(visibleTo({ circle: 'KERABAT_N', circleDepth: 3 }, rel({ kinSteps: 3 }))).toBe(true);
    expect(visibleTo({ circle: 'KERABAT_N', circleDepth: 3 }, rel({ kinSteps: 4 }))).toBe(false);
    expect(visibleTo({ circle: 'KERABAT_N', circleDepth: 0 }, rel({ kinSteps: 1 }))).toBe(false);
    expect(visibleTo({ circle: 'KERABAT_N', circleDepth: null }, rel({ kinSteps: 1 }))).toBe(false);
  });
  it('VERIFIED butuh verifikasi; PUBLIK untuk semua anggota', () => {
    expect(visibleTo({ circle: 'VERIFIED' }, rel({ isVerified: true }))).toBe(true);
    expect(visibleTo({ circle: 'VERIFIED' }, rel({ isVerified: false }))).toBe(false);
    expect(visibleTo({ circle: 'PUBLIK' }, rel({}))).toBe(true);
  });
  it('label lingkaran berbahasa Indonesia', () => {
    expect(CIRCLE_LABELS.INTI).toContain('inti');
    expect(CIRCLE_LABELS.BESAR).toContain('besar');
  });
});

describe('validasi mode/objek', () => {
  it('pasangan legal per rancangan §3', () => {
    expect(validModeObject('JUAL', 'BARANG')).toBe(true);
    expect(validModeObject('JUAL', 'TENAGA')).toBe(false); // diarahkan ke Kerja
    expect(validModeObject('JUAL', 'UANG')).toBe(false);
    expect(validModeObject('PINJAM', 'UANG')).toBe(false); // hanya catatan FamilyLedger
    expect(validModeObject('SEWA', 'BARANG')).toBe(true);
    expect(validModeObject('TUKAR', 'TENAGA')).toBe(true);
    expect(validModeObject('BERI', 'TENAGA')).toBe(true); // relawan
  });
  it('field wajib: JUAL/SEWA butuh harga, SEWA butuh satuan', () => {
    expect(missingRequiredFields({ mode: 'JUAL', price: 1000 })).toEqual([]);
    expect(missingRequiredFields({ mode: 'JUAL', price: null })).toContain('harga');
    expect(missingRequiredFields({ mode: 'SEWA', price: 5000 }).length).toBeGreaterThan(0);
    expect(missingRequiredFields({ mode: 'SEWA', price: 5000, priceUnit: 'per hari' })).toEqual([]);
    expect(missingRequiredFields({ mode: 'BERI' })).toEqual([]);
  });
});
