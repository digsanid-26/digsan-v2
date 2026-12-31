import { normalizePhone, samePhone } from './phone.util';

describe('phone.util — normalisasi nomor Indonesia', () => {
  it('format lokal 08xx dinormalisasi ke +62', () => {
    expect(normalizePhone('081234567890')).toBe('+6281234567890');
  });

  it('format 62xx dan +62xx menghasilkan canonical yang sama', () => {
    expect(normalizePhone('6281234567890')).toBe('+6281234567890');
    expect(normalizePhone('+6281234567890')).toBe('+6281234567890');
  });

  it('pemisah visual diabaikan', () => {
    expect(normalizePhone('0812-3456-7890')).toBe('+6281234567890');
    expect(normalizePhone('+62 812 3456 7890')).toBe('+6281234567890');
    expect(normalizePhone('(0812) 34567890')).toBe('+6281234567890');
  });

  it('tanpa awalan (812…) diterima sebagai seluler Indonesia', () => {
    expect(normalizePhone('812345678901')).toBe('+62812345678901');
  });

  it('ketiga format merujuk nomor yang sama', () => {
    expect(samePhone('081234567890', '+6281234567890')).toBe(true);
    expect(samePhone('6281234567890', '0812-3456-7890')).toBe(true);
    expect(samePhone('081234567890', '+6281333444555')).toBe(false);
  });

  it('nomor terlalu pendek/ngawur ditolak, bukan disimpan', () => {
    expect(normalizePhone('0812')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
  });

  it('internasional non-Indonesia dibiarkan utuh bila wajar', () => {
    expect(normalizePhone('+14155552671')).toBe('+14155552671');
    expect(normalizePhone('+1abc')).toBeNull();
  });
});
