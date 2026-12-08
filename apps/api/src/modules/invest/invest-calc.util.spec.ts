import { castVariables, equityForInvestment, postMoneyValuation, fundsAllocation, roiProjection, projectYears } from './invest-calc.util';

const vars = (entries: [string, number | string][]) => new Map<string, number | string>(entries);

describe('castVariables (INV-02)', () => {
  it('casts numeric kinds, keeps text/date, drops invalid', () => {
    const out = castVariables([
      { key: 'investmentAmount', kind: 'money', value: '500000000' },
      { key: 'equityOffered', kind: 'percent', value: '15' },
      { key: 'runwayMonths', kind: 'number', value: '18' },
      { key: 'targetClose', kind: 'text', value: 'Q2 2026' },
      { key: 'broken', kind: 'money', value: 'abc' },
      { key: 'empty', kind: 'text', value: '  ' },
    ]);
    expect(out.get('investmentAmount')).toBe(500000000);
    expect(out.get('equityOffered')).toBe(15);
    expect(out.get('runwayMonths')).toBe(18);
    expect(out.get('targetClose')).toBe('Q2 2026');
    expect(out.has('broken')).toBe(false);
    expect(out.has('empty')).toBe(false);
  });
});

describe('equity & post-money (INV-02)', () => {
  it('invest 500jt at pre-money 2M gets 20% of post-money 2.5M', () => {
    expect(equityForInvestment(500_000_000, 2_000_000_000)).toBeCloseTo(0.2);
    expect(postMoneyValuation(500_000_000, 2_000_000_000)).toBe(2_500_000_000);
  });
  it('null/zero/negative inputs yield null, never NaN', () => {
    expect(equityForInvestment(null, 1)).toBeNull();
    expect(equityForInvestment(0, 1)).toBeNull();
    expect(equityForInvestment(100, null)).toBeNull();
    expect(postMoneyValuation(null, null)).toBeNull();
  });
});

describe('fundsAllocation (INV-02)', () => {
  it('amounts follow percents of the investment in fixed order', () => {
    const v = vars([['useOfFunds.product', 40], ['useOfFunds.marketing', 25], ['useOfFunds.operations', 20], ['useOfFunds.reserve', 15]]);
    const out = fundsAllocation(v, 1_000_000_000);
    expect(out.map((f) => [f.category, f.amount])).toEqual([
      ['product', 400_000_000], ['marketing', 250_000_000], ['operations', 200_000_000], ['reserve', 150_000_000],
    ]);
  });
  it('skips categories without a percent; missing amount yields 0 amounts', () => {
    const v = vars([['useOfFunds.product', 60], ['useOfFunds.reserve', 40]]);
    const out = fundsAllocation(v, null);
    expect(out.map((f) => f.category)).toEqual(['product', 'reserve']);
    expect(out[0].amount).toBe(0);
  });
});

describe('roiProjection (INV-02)', () => {
  it('equity value and multiple at a future valuation', () => {
    // 500jt at pre 2M = 20%; future valuation 10M -> stake worth 2M -> 4x
    const r = roiProjection(500_000_000, 2_000_000_000, 10_000_000_000)!;
    expect(r.equityFraction).toBeCloseTo(0.2);
    expect(r.value).toBeCloseTo(2_000_000_000);
    expect(r.multiple).toBeCloseTo(4);
  });
  it('missing inputs yield null', () => {
    expect(roiProjection(null, 1, 1)).toBeNull();
    expect(roiProjection(1, 1, null)).toBeNull();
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
    // premium: 270 x 49k x 12 ; clan: 30 x 199k x 12
    expect(y1.subscriptionRevenue).toBeCloseTo(270 * 49_000 * 12 + 30 * 199_000 * 12);
    // ads: 10k users x 20 imp x (15k/1000) x 12 = 36jt
    expect(y1.adRevenue).toBeCloseTo(36_000_000);
    expect(y1.totalRevenue).toBeCloseTo(y1.subscriptionRevenue! + y1.adRevenue!);
    expect(y2.users).toBe(50_000);
    expect(y5.users).toBeNull(); // not filled -> empty cell, not zero
    expect(y5.totalRevenue).toBeNull();
  });
  it('without assumptions the cells stay empty rather than NaN', () => {
    const rows = projectYears(vars([['usersY1', 10_000]]));
    expect(rows[0].premiumUsers).toBeNull();
    expect(rows[0].subscriptionRevenue).toBeNull();
    expect(rows[0].adRevenue).toBeNull();
  });
});
