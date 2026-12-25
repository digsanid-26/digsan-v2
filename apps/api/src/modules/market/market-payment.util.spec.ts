import { resolveRails, validatePaymentMethod, nextPaymentStatus, paymentRequired } from './market-payment.util';

describe('resolveRails', () => {
  it('manual otomatis aktif dan menjadi default selama gateway absen', () => {
    const r = resolveRails({});
    expect(r.manual).toBe(true);
    expect(r.gateway).toBe(false);
    expect(r.defaultRail).toBe('MANUAL');
  });
  it('gateway baru aktif bila KUNCI dan VA keduanya terpasang', () => {
    expect(resolveRails({ ipaymuKey: 'k' }).gateway).toBe(false);
    expect(resolveRails({ ipaymuVa: 'v' }).gateway).toBe(false);
    const r = resolveRails({ ipaymuKey: 'k', ipaymuVa: 'v' });
    expect(r.gateway).toBe(true);
    expect(r.defaultRail).toBe('GATEWAY');
    expect(r.manual).toBe(true); // manual tetap tersedia
  });
});

describe('validatePaymentMethod', () => {
  it('BANK lengkap diterima', () => {
    expect(validatePaymentMethod({ kind: 'BANK', bankName: 'BSI', accountNumber: '1234567890', accountHolder: 'Ahmad' }).ok).toBe(true);
  });
  it('BANK tanpa pemilik rekening ditolak', () => {
    expect(validatePaymentMethod({ kind: 'BANK', bankName: 'BSI', accountNumber: '1234567890' }).ok).toBe(false);
  });
  it('nomor rekening harus digit', () => {
    expect(validatePaymentMethod({ kind: 'BANK', bankName: 'BSI', accountNumber: 'abc', accountHolder: 'A' }).ok).toBe(false);
  });
  it('QRIS wajib gambar', () => {
    expect(validatePaymentMethod({ kind: 'QRIS' }).ok).toBe(false);
    expect(validatePaymentMethod({ kind: 'QRIS', qrisImageUrl: '/uploads/x.webp' }).ok).toBe(true);
  });
  it('jenis lain ditolak', () => {
    expect(validatePaymentMethod({ kind: 'PAYPAL' }).ok).toBe(false);
  });
});

describe('nextPaymentStatus', () => {
  it('mark dari kosong → DIAJUKAN', () => {
    expect(nextPaymentStatus(null, 'mark', 'payer')).toEqual({ ok: true, next: 'DIAJUKAN' });
  });
  it('pembeli TIDAK bisa mengonfirmasi', () => {
    const r = nextPaymentStatus('DIAJUKAN', 'confirm', 'payer');
    expect(r.ok).toBe(false);
  });
  it('penerima mengonfirmasi → DIKONFIRMASI', () => {
    expect(nextPaymentStatus('DIAJUKAN', 'confirm', 'receiver')).toEqual({ ok: true, next: 'DIKONFIRMASI' });
  });
  it('penerima boleh konfirmasi tunai langsung tanpa pengajuan', () => {
    expect(nextPaymentStatus(null, 'confirm', 'receiver')).toEqual({ ok: true, next: 'DIKONFIRMASI' });
  });
  it('yang sudah dikonfirmasi tidak bisa diubah lagi', () => {
    expect(nextPaymentStatus('DIKONFIRMASI', 'mark', 'payer').ok).toBe(false);
    expect(nextPaymentStatus('DIKONFIRMASI', 'reject', 'receiver').ok).toBe(false);
  });
  it('reject hanya saat DIAJUKAN dan hanya oleh penerima', () => {
    expect(nextPaymentStatus(null, 'reject', 'receiver').ok).toBe(false);
    expect(nextPaymentStatus('DIAJUKAN', 'reject', 'payer').ok).toBe(false);
    expect(nextPaymentStatus('DIAJUKAN', 'reject', 'receiver')).toEqual({ ok: true, next: 'DITOLAK' });
  });
  it('setelah ditolak pembeli bisa menandai ulang', () => {
    expect(nextPaymentStatus('DITOLAK', 'mark', 'payer')).toEqual({ ok: true, next: 'DIAJUKAN' });
  });
});

describe('paymentRequired', () => {
  it('JUAL berharga wajib lunas tercatat', () => {
    expect(paymentRequired('JUAL', 50000)).toBe(true);
  });
  it('SEWA wajib, TUKAR dengan selisih wajib', () => {
    expect(paymentRequired('SEWA', 10000)).toBe(true);
    expect(paymentRequired('TUKAR', 5000)).toBe(true);
  });
  it('BERI/PINJAM tidak pernah wajib walau ada angka', () => {
    expect(paymentRequired('BERI', 99999)).toBe(false);
    expect(paymentRequired('PINJAM', 99999)).toBe(false);
  });
  it('tanpa harga tidak wajib', () => {
    expect(paymentRequired('JUAL', 0)).toBe(false);
    expect(paymentRequired('JUAL', null)).toBe(false);
  });
});
