/**
 * Pure budget math (rancangan §3.7). Budgets are monthly, in USD.
 * warn at >= 80%, stop at >= 100% — a soft stop that fires before the
 * OpenRouter per-key hard ceiling is ever reached.
 */

export type BudgetStatus = 'ok' | 'warn' | 'exhausted';

export interface BudgetCheck {
  status: BudgetStatus;
  spentUsd: number;
  limitUsd: number;
  percentUsed: number;
  message?: string;
}

export function checkBudget(spentUsd: number, limitUsd: number | null | undefined): BudgetCheck {
  if (limitUsd == null || limitUsd <= 0) {
    return { status: 'ok', spentUsd, limitUsd: limitUsd ?? 0, percentUsed: 0 };
  }
  const percentUsed = (spentUsd / limitUsd) * 100;
  if (spentUsd >= limitUsd) {
    return {
      status: 'exhausted',
      spentUsd,
      limitUsd,
      percentUsed,
      message: 'Anggaran AI bulan ini telah habis — fitur dihentikan sementara',
    };
  }
  if (percentUsed >= 80) {
    return {
      status: 'warn',
      spentUsd,
      limitUsd,
      percentUsed,
      message: 'Pemakaian AI bulan ini sudah melewati 80% anggaran',
    };
  }
  return { status: 'ok', spentUsd, limitUsd, percentUsed };
}

/** UTC month boundaries for aggregating AiGeneration rows of the current month. */
export function monthStartUtc(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}
