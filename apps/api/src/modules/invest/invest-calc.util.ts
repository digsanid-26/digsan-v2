/**
 * INV-02 — pure calculation core for investment pages. The SAME module runs
 * on the server (statistics shown as-is) and in the browser (interactive
 * calculator), so figures can never disagree. Every function is total:
 * missing or invalid input yields null/empty cells, never NaN or throws —
 * a half-filled page must still render.
 */

export type VariableKind = 'money' | 'percent' | 'number' | 'text' | 'date';

export interface RawVariable { key: string; kind: string; value: string }

/** money/percent/number become numbers (percent stays 0-100 scale, not 0-1);
 * text/date stay strings. Invalid entries are absent from the result. */
export function castVariables(vars: RawVariable[]): Map<string, number | string> {
  const out = new Map<string, number | string>();
  for (const v of vars) {
    if (v.kind === 'money' || v.kind === 'percent' || v.kind === 'number') {
      const n = Number(v.value);
      if (Number.isFinite(n)) out.set(v.key, n);
    } else if (v.kind === 'text' || v.kind === 'date') {
      const t = v.value.trim();
      if (t) out.set(v.key, t);
    }
  }
  return out;
}

const num = (vars: Map<string, number | string>, key: string): number | null => {
  const v = vars.get(key);
  return typeof v === 'number' ? v : null;
};

/** Equity fraction an investment buys: amount / (preMoney + amount). */
export function equityForInvestment(amount: number | null, preMoney: number | null): number | null {
  if (amount == null || preMoney == null || amount <= 0 || preMoney < 0) return null;
  return amount / (preMoney + amount);
}

export function postMoneyValuation(amount: number | null, preMoney: number | null): number | null {
  if (amount == null || preMoney == null) return null;
  return preMoney + amount;
}

export interface FundsAllocation { category: string; percent: number; amount: number }

/** useOfFunds.<category> percents × the investment amount, in fixed display order. */
export function fundsAllocation(vars: Map<string, number | string>, amount: number | null): FundsAllocation[] {
  const order = ['product', 'marketing', 'operations', 'reserve'];
  const out: FundsAllocation[] = [];
  for (const cat of order) {
    const pct = num(vars, `useOfFunds.${cat}`);
    if (pct == null) continue;
    out.push({ category: cat, percent: pct, amount: amount != null ? (amount * pct) / 100 : 0 });
  }
  return out;
}

/** Projection of what an equity stake is worth at a future valuation, and the multiple. */
export function roiProjection(
  amount: number | null,
  preMoney: number | null,
  futureValuation: number | null,
): { equityFraction: number; value: number; multiple: number } | null {
  const eq = equityForInvestment(amount, preMoney);
  if (eq == null || futureValuation == null || amount == null || amount <= 0) return null;
  const value = eq * futureValuation;
  return { equityFraction: eq, value, multiple: value / amount };
}

export interface YearProjection {
  year: number;
  users: number | null;
  premiumUsers: number | null;
  subscriptionRevenue: number | null;
  adRevenue: number | null;
  totalRevenue: number | null;
}

/**
 * Y1–Y5 projection derived from assumptions — never typed by hand:
 *   premiumUsers(y)        = users(y) × conversionRate/100
 *   subscriptionRevenue(y) = premiumUsers(y) × premiumPrice × 12   (+ clanUsers × clanPrice × 12 when present)
 *   adRevenue(y)           = users(y) × adImpressionsPerUser × cpm/1000 × 12   (when both present)
 */
export function projectYears(vars: Map<string, number | string>): YearProjection[] {
  const conv = num(vars, 'conversionRate');
  const premiumPrice = num(vars, 'premiumPrice');
  const clanShare = num(vars, 'clanShare');
  const clanPrice = num(vars, 'clanPrice');
  const impPerUser = num(vars, 'adImpressionsPerUser');
  const cpm = num(vars, 'cpmRate');
  const out: YearProjection[] = [];
  for (let y = 1; y <= 5; y++) {
    const users = num(vars, `usersY${y}`);
    const premiumUsers = users != null && conv != null ? (users * conv) / 100 : null;
    let subscription: number | null = null;
    if (premiumUsers != null && premiumPrice != null) {
      const clanFrac = clanShare != null ? clanShare / 100 : 0;
      const clanPart = clanPrice != null ? premiumUsers * clanFrac * clanPrice * 12 : 0;
      subscription = premiumUsers * (1 - clanFrac) * premiumPrice * 12 + clanPart;
    }
    const ad = users != null && impPerUser != null && cpm != null ? (users * impPerUser * (cpm / 1000) * 12) : null;
    out.push({
      year: y, users, premiumUsers,
      subscriptionRevenue: subscription,
      adRevenue: ad,
      totalRevenue: subscription != null || ad != null ? (subscription ?? 0) + (ad ?? 0) : null,
    });
  }
  return out;
}
