/**
 * KP-15 — pure calculation core for participation pages (penyertaan bagi-hasil
 * kekeluargaan). Migrated from the old equity/PT framing: there is NO share
 * valuation, NO equity appreciation, NO dividends here. In a syirkah the
 * participant contributes capital to a venture, profit is shared per the
 * agreed nisbah, losses are borne by capital proportionally, and the principal
 * returns at the end of the akad — it never "grows" by itself.
 *
 * The SAME module runs on the server (statistics shown as-is) and in the
 * browser (interactive calculator), so figures can never disagree. Every
 * function is total: missing or invalid input yields null/empty cells, never
 * NaN or throws — a half-filled page must still render.
 *
 * Honesty rules kept from the old model (they are entity-agnostic):
 * - nothing is shared until losses of earlier years are covered;
 * - a missing margin breaks the chain instead of guessing.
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

/** Fraction of the participation pool a contribution represents: amount / poolTarget.
 * In syirkah this fraction only decides how the penyerta PROFIT pool is split —
 * it is not ownership and it does not appreciate. */
export function poolShareForContribution(amount: number | null, poolTarget: number | null): number | null {
  if (amount == null || poolTarget == null || amount <= 0 || poolTarget <= 0) return null;
  return amount / poolTarget;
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

export interface YearProjection {
  year: number;
  users: number | null;
  premiumUsers: number | null;
  subscriptionRevenue: number | null;
  adRevenue: number | null;
  totalRevenue: number | null;
  /** totalRevenue × netMarginY{y}/100 — negative in loss years. */
  netProfit: number | null;
  /** Part of the year's profit shared with ALL participants collectively (see projectYears). */
  bagiHasilPool: number | null;
  /** Retained earnings (saldo laba) at year end, after the payout. */
  retainedEarnings: number | null;
}

/**
 * Y1–Y5 projection derived from assumptions — never typed by hand:
 *   premiumUsers(y)        = users(y) × conversionRate/100
 *   subscriptionRevenue(y) = premiumUsers(y) × premiumPrice × 12   (+ clanUsers × clanPrice × 12 when present)
 *   adRevenue(y)           = users(y) × adImpressionsPerUser × cpm/1000 × 12   (when both present)
 *   netProfit(y)           = totalRevenue(y) × netMarginY{y}/100                (when the margin is present)
 *   bagiHasilPool(y)       = distributable(y) × nisbahPenyerta/100
 * where distributable(y) = max(0, min(netProfit(y), retained + netProfit(y))):
 * in syirkah losses are borne by capital — nothing is shared until losses of
 * earlier years are covered, exactly because participants must never receive
 * "profit" that is actually their own capital returning.
 */
export function projectYears(vars: Map<string, number | string>): YearProjection[] {
  const conv = num(vars, 'conversionRate');
  const premiumPrice = num(vars, 'premiumPrice');
  const clanShare = num(vars, 'clanShare');
  const clanPrice = num(vars, 'clanPrice');
  const impPerUser = num(vars, 'adImpressionsPerUser');
  const cpm = num(vars, 'cpmRate');
  const nisbah = num(vars, 'nisbahPenyerta');
  let retained = 0;
  let retainedKnown = true;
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
    const total = subscription != null || ad != null ? (subscription ?? 0) + (ad ?? 0) : null;
    const margin = num(vars, `netMarginY${y}`);
    const netProfit = total != null && margin != null ? (total * margin) / 100 : null;
    // A year without a profit figure breaks the retained-earnings chain: later
    // payouts can no longer be computed honestly, so they stay empty.
    if (netProfit == null) retainedKnown = false;
    let bagiHasilPool: number | null = null;
    let retainedEarnings: number | null = null;
    if (retainedKnown && netProfit != null) {
      const distributable = Math.max(0, Math.min(netProfit, retained + netProfit));
      bagiHasilPool = nisbah != null ? (distributable * nisbah) / 100 : 0;
      retained += netProfit - bagiHasilPool;
      retainedEarnings = retained;
      if (nisbah == null) bagiHasilPool = null;
    }
    out.push({
      year: y, users, premiumUsers,
      subscriptionRevenue: subscription,
      adRevenue: ad,
      totalRevenue: total,
      netProfit, bagiHasilPool, retainedEarnings,
    });
  }
  return out;
}

/**
 * A participant's share of the projected profit pools: per year and 5-year total
 * (null when no pool could be computed). poolFraction = their contribution ÷
 * the total participation pool — profit only, never principal.
 */
export function bagiHasilForShare(poolFraction: number | null, years: YearProjection[]): { perYear: (number | null)[]; total: number | null } {
  const perYear = years.map((y) => (poolFraction != null && y.bagiHasilPool != null ? poolFraction * y.bagiHasilPool : null));
  const known = perYear.filter((v): v is number => v != null);
  return { perYear, total: known.length ? known.reduce((a, b) => a + b, 0) : null };
}

/**
 * Total pengembalian jujur untuk penyerta: pokok kembali UTUH (dalam syirkah
 * pokok tidak tumbuh dengan sendirinya) plus akumulasi bagi hasil proyeksi.
 * Bukan janji — hanya penjumlahan dari asumsi yang tertera.
 */
export function totalPengembalian(pokok: number | null, bagiHasilTotal: number | null): number | null {
  if (pokok == null) return null;
  return pokok + (bagiHasilTotal ?? 0);
}
