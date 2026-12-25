import { validateLedgerInput, nextLedgerStatus, isOverdue, gentleReminderText } from './family-ledger.util';

describe('validateLedgerInput — pagar tanpa bunga', () => {
  it('menolak segala bentuk bunga secara struktural', () => {
    expect(validateLedgerInput({ amount: 1000, interestRate: 5 }).ok).toBe(false);
    expect(validateLedgerInput({ amount: 1000, interest: 500 }).ok).toBe(false);
    expect(validateLedgerInput({ amount: 1000, interestRate: 0 }).ok).toBe(false); // 0 pun dilarang — prinsip
  });
  it('menerima catatan bersih', () => {
    expect(validateLedgerInput({ amount: 50000, note: 'buat obat ibu' }).ok).toBe(true);
  });
  it('menolak jumlah nol/negatif/tidak masuk akal', () => {
    expect(validateLedgerInput({ amount: 0 }).ok).toBe(false);
    expect(validateLedgerInput({ amount: -5 }).ok).toBe(false);
    expect(validateLedgerInput({ amount: 1e13 }).ok).toBe(false);
  });
});

describe('nextLedgerStatus', () => {
  it('confirm: DIAJUKAN → DIKONFIRMASI', () => {
    expect(nextLedgerStatus('DIAJUKAN', 'confirm', 'debtor').status).toBe('DIKONFIRMASI');
  });
  it('confirm dua kali ditolak', () => {
    expect(nextLedgerStatus('DIKONFIRMASI', 'confirm', 'debtor').ok).toBe(false);
  });
  it('settle oleh kreditur langsung LUNAS; debitur hanya usulan', () => {
    expect(nextLedgerStatus('DIKONFIRMASI', 'settle', 'creditor').status).toBe('LUNAS');
    const d = nextLedgerStatus('DIKONFIRMASI', 'settle', 'debtor');
    expect(d.needsCounterpart).toBe(true);
    expect(d.status).toBeUndefined();
  });
  it('settle sebelum konfirmasi ditolak; cancel setelah konfirmasi ditolak', () => {
    expect(nextLedgerStatus('DIAJUKAN', 'settle', 'creditor').ok).toBe(false);
    expect(nextLedgerStatus('DIKONFIRMASI', 'cancel', 'creditor').ok).toBe(false);
    expect(nextLedgerStatus('DIAJUKAN', 'cancel', 'debtor').status).toBe('BATAL');
  });
  it('status terminal tidak berubah', () => {
    expect(nextLedgerStatus('LUNAS', 'settle', 'creditor').ok).toBe(false);
    expect(nextLedgerStatus('BATAL', 'confirm', 'debtor').ok).toBe(false);
  });
});

describe('pengingat santun', () => {
  it('nada santun tanpa denda/ancaman', () => {
    const t = gentleReminderText({ amount: 100000, daysLate: 3 });
    expect(t).toContain('santun');
    expect(t).toContain('musyawarah');
    expect(t).not.toContain('denda');
    expect(t).not.toContain('bunga');
  });
  it('isOverdue benar', () => {
    expect(isOverdue(new Date(Date.now() - 1000))).toBe(true);
    expect(isOverdue(new Date(Date.now() + 100000))).toBe(false);
    expect(isOverdue(null)).toBe(false);
  });
});
