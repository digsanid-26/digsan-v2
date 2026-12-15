import {
  creditsForCost, priceForTask, settleAdjustment, balanceOf, endOfMonth, plus12Months,
  expiryFor, quotaExpiryAmount, validateExchange, refKey, DEFAULT_CREDIT_CONFIG,
} from './ai-credit.util';

describe('creditsForCost', () => {
  it('ceil(biaya/usdPerCredit × margin)', () => {
    // 0.0042 USD / 0.01 × 1.3 = 0.546 → 1 kredit
    expect(creditsForCost(0.0042)).toBe(1);
    // 0.02 / 0.01 × 1.3 = 2.6 → 3
    expect(creditsForCost(0.02)).toBe(3);
  });
  it('biaya 0 = 0 kredit, biaya positif minimum 1', () => {
    expect(creditsForCost(0)).toBe(0);
    expect(creditsForCost(0.0000001)).toBe(1);
  });
  it('usdPerCredit nolak nol', () => {
    expect(() => creditsForCost(1, { usdPerCredit: 0, margin: 1 })).toThrow();
  });
});

describe('priceForTask', () => {
  it('creditCost tetap menang atas formula', () => {
    expect(priceForTask({ creditCost: 5, creditFormula: 'x' }, 99)).toBe(5);
  });
  it('formula dari perkiraan biaya, minimum 1', () => {
    expect(priceForTask({}, 0.0042)).toBe(1);
    expect(priceForTask({ creditCost: null, creditFormula: null }, 0.02)).toBe(3);
  });
});

describe('settleAdjustment', () => {
  it('mengembalikan kelebihan cadangan', () => {
    expect(settleAdjustment(5, 3)).toBe(2);
  });
  it('biaya melebihi cadangan: koreksi 0 — saldo tidak pernah negatif', () => {
    expect(settleAdjustment(3, 5)).toBe(0);
    expect(settleAdjustment(3, 3)).toBe(0);
  });
});

describe('balanceOf', () => {
  it('jumlah seluruh baris', () => {
    expect(balanceOf([{ amount: 10 }, { amount: -4 }, { amount: 2 }])).toBe(8);
    expect(balanceOf([])).toBe(0);
  });
});

describe('kedaluwarsa', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  it('kuota hangus di awal bulan berikutnya (UTC)', () => {
    expect(endOfMonth(now).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
  it('tukar poin berlaku 12 bulan', () => {
    expect(plus12Months(now).toISOString()).toBe('2038-12-15T00:00:00.000Z');
  });
  it('expiryFor per jenis', () => {
    expect(expiryFor('quota_grant', now)!.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(expiryFor('exchange', now)!.getUTCFullYear()).toBe(2038);
    expect(expiryFor('reserve', now)).toBeNull();
  });
});

describe('quotaExpiryAmount', () => {
  it('FIFO: konsumsi memakai kuota dulu', () => {
    expect(quotaExpiryAmount(100, 30)).toBe(70);
    expect(quotaExpiryAmount(100, 0)).toBe(100);
  });
  it('konsumsi melebihi kuota: tidak ada yang hangus, tidak pernah negatif', () => {
    expect(quotaExpiryAmount(100, 150)).toBe(0);
    expect(quotaExpiryAmount(0, 0)).toBe(0);
  });
});

describe('validateExchange', () => {
  const base = { points: 100, pointsPerCredit: 20, creditsToday: 0, creditsThisMonth: 0, dailyLimit: 20, monthlyLimit: 100, balance: 500 };
  it('penukaran sah → null', () => {
    expect(validateExchange(base)).toBeNull();
  });
  it('harus kelipatan kurs', () => {
    expect(validateExchange({ ...base, points: 90 })).toMatch('kelipatan');
  });
  it('poin tidak cukup', () => {
    expect(validateExchange({ ...base, balance: 50 })).toMatch('mencukupi');
  });
  it('batas harian dan bulanan', () => {
    expect(validateExchange({ ...base, creditsToday: 19 })).toMatch('harian');
    expect(validateExchange({ ...base, creditsThisMonth: 99 })).toMatch('bulanan');
  });
  it('kurs belum diatur', () => {
    expect(validateExchange({ ...base, pointsPerCredit: 0 })).toMatch('kurs');
  });
  it('jumlah tidak valid', () => {
    expect(validateExchange({ ...base, points: -20 })).toMatch('tidak valid');
    expect(validateExchange({ ...base, points: 20.5 })).toMatch('tidak valid');
  });
});

describe('refKey', () => {
  it('format standar', () => {
    expect(refKey('reserve', 'gen1')).toBe('reserve:gen1');
    expect(refKey('settle', 'gen1')).toBe('settle:gen1');
    expect(refKey('refund', 'gen1')).toBe('refund:gen1');
  });
});

describe('DEFAULT_CREDIT_CONFIG', () => {
  it('masuk akal', () => {
    expect(DEFAULT_CREDIT_CONFIG.usdPerCredit).toBeGreaterThan(0);
    expect(DEFAULT_CREDIT_CONFIG.margin).toBeGreaterThanOrEqual(1);
  });
});
