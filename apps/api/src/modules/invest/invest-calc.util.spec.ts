import { bagiHasilForShare, castVariables, poolShareForContribution, fundsAllocation, projectYears, totalPengembalian } from './invest-calc.util';

const vars = (entries: [string, number | string][]) => new Map<string, number | string>(entries);

describe('castVariables (INV-02)', () => {
  it('casts numeric kinds, keeps text/date, drops invalid', () => {
    const out = castVariables([
      { key: 'kebutuhanModal', kind: 'money', value: '500000000' },
      { key: 'nisbahPenyerta', kind: 'percent', value: '40' },
      { key: 'runwayMonths', kind: 'number', value: '18' },
      { key: 'targetClose', kind: 'text', value: 'Q2 2026' },
      { key: 'broken', kind: 'money', value: 'abc' },
      { key: 'empty', kind: 'text', value: '  ' },
    ]);
    expect(out.get('kebutuhanModal')).toBe(500000000);
    expect(out.get('nisbahPenyerta')).toBe(40);
    expect(out.get('runwayMonths')).toBe(18);
    expect(out.get('targetClose')).toBe('Q2 2026');
    expect(out.has('broken')).toBe(false);
    expect(out.has('empty')).toBe(false);
  });
});

describe('poolShareForContribution (KP-15)', () => {
  it('penyertaan 100jt dari pool 500jt = 20% pool — bukan kepemilikan', () => {
    expect(poolShareForContribution(100_000_000, 500_000_000)).toBeCloseTo(0.2);
  });
  it('null/zero/negative inputs yield null, never NaN', () => {
    expect(poolShareForContribution(null, 1)).toBeNull();
    expect(poolShareForContribution(1, null)).toBeNull();
    expect(poolShareForContribution(0, 1)).toBeNull();
    expect(poolShareForContribution(-5, 1)).toBeNull();
    expect(poolShareForContribution(1, 0)).toBeNull();
  });
});

describe('fundsAllocation (INV-02)', () => {
  it('amounts follow percents of the investment in fixed order', () => {
    const v = vars([['useOfFunds.product', 40], ['useOfFunds.marketing', 30], ['useOfFunds.operations', 20], ['useOfFunds.reserve', 10]]);
    const out = fundsAllocation(v, 500_000_000);
    expect(out.map((f) => f.category)).toEqual(['product', 'marketing', 'operations', 'reserve']);
    expect(out.map((f) => f.amount)).toEqual([200_000_000, 150_000_000, 100_000_000, 50_000_000]);
  });
  it('skips categories without a percent; missing amount yields 0 amounts', () => {
    const out = fundsAllocation(vars([['useOfFunds.product', 40]]), null);
    expect(out).toHaveLength(1);
    expect(out[0].amount).toBe(0);
  });
});

describe('projectYears (INV-02)', () => {
  it('derives premium users and revenue from assumptions', () => {
    const v = vars([
      ['usersY1', 10_000], ['usersY2', 50_000],
      ['conversionRate', 3], ['premiumPrice', 49_000],
      ['clanShare', 10], ['clanPrice', 199_000],
      ['adImpressionsPerUser', 20], ['cpmRate', 15_000],
    ]);
    const [y1, y2, , , y5] = projectYears(v);
    expect(y1.premiumUsers).toBeCloseTo(300);
    expect(y1.subscriptionRevenue).toBeCloseTo(270 * 49_000 * 12 + 30 * 199_000 * 12);
    expect(y1.adRevenue).toBeCloseTo(36_000_000);
    expect(y1.totalRevenue).toBeCloseTo(y1.subscriptionRevenue! + y1.adRevenue!);
    expect(y2.users).toBe(50_000);
    expect(y5.users).toBeNull();
    expect(y5.totalRevenue).toBeNull();
  });
  it('without assumptions the cells stay empty rather than NaN', () => {
    const rows = projectYears(vars([['usersY1', 10_000]]));
    expect(rows[0].premiumUsers).toBeNull();
    expect(rows[0].subscriptionRevenue).toBeNull();
    expect(rows[0].adRevenue).toBeNull();
  });
});

describe('laba & bagi hasil syirkah (KP-15)', () => {
  // revenue 1.200 every year: 100 users × 1 impression × (1000/1000) × 12
  const base: [string, number][] = [
    ['usersY1', 100], ['usersY2', 100], ['usersY3', 100], ['usersY4', 100], ['usersY5', 100],
    ['adImpressionsPerUser', 1], ['cpmRate', 1000],
  ];
  const margins: [string, number][] = [['netMarginY1', -50], ['netMarginY2', -25], ['netMarginY3', 25], ['netMarginY4', 50], ['netMarginY5', 50]];

  it('tidak ada bagi hasil sebelum rugi tahun awal tertutup — rugi ditanggung modal', () => {
    const rows = projectYears(vars([...base, ...margins, ['nisbahPenyerta', 50]]));
    expect(rows.map((r) => r.netProfit)).toEqual([-600, -300, 300, 600, 600]);
    // kumulatif: -600, -900, -600 (laba Y3 baru menutup defisit), 0, +600
    expect(rows.map((r) => r.bagiHasilPool)).toEqual([0, 0, 0, 0, 300]);
    expect(rows.map((r) => r.retainedEarnings)).toEqual([-600, -900, -600, 0, 300]);
  });

  it('penyerta menerima porsi pool-nya dari setiap bagi hasil', () => {
    const rows = projectYears(vars([...base, ...margins, ['nisbahPenyerta', 50]]));
    const d = bagiHasilForShare(0.2, rows);
    expect(d.perYear).toEqual([0, 0, 0, 0, 60]);
    expect(d.total).toBe(60);
  });

  it('tanpa nisbah, laba tampil tapi bagi hasil kosong — tidak mengarang', () => {
    const rows = projectYears(vars([...base, ...margins]));
    expect(rows[4].netProfit).toBe(600);
    expect(rows[4].bagiHasilPool).toBeNull();
    expect(bagiHasilForShare(0.2, rows).total).toBeNull();
  });

  it('margin hilang memutus rantai saldo laba — tidak menebak', () => {
    const rows = projectYears(vars([...base, ['netMarginY1', 10], ['netMarginY3', 50], ['nisbahPenyerta', 50]]));
    expect(rows[0].bagiHasilPool).toBe(60);
    expect(rows[1].netProfit).toBeNull();
    expect(rows[2].netProfit).toBe(600);
    expect(rows[2].bagiHasilPool).toBeNull(); // Y2 tidak diketahui → saldo tidak diketahui
  });
});

describe('totalPengembalian (KP-15)', () => {
  it('pokok kembali utuh plus akumulasi bagi hasil — pokok tidak tumbuh sendiri', () => {
    expect(totalPengembalian(100_000_000, 60_000_000)).toBe(160_000_000);
    // tanpa bagi hasil sama sekali, pokok tetap kembali utuh
    expect(totalPengembalian(100_000_000, null)).toBe(100_000_000);
    expect(totalPengembalian(100_000_000, 0)).toBe(100_000_000);
  });
  it('tanpa pokok tidak ada angka — tidak mengarang', () => {
    expect(totalPengembalian(null, 50)).toBeNull();
  });
});
