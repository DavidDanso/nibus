import { db } from './database';
import { getBudgetLockStatus, makeBudgetId } from '../domain/budgets';
import { getLocalToday } from '../domain/dates';
import { roundMoney } from '../domain/money-math';
import type { BudgetPeriod, BudgetRecord, CurrencyCode } from '../domain/types';

export const BUDGET_INVALID_AMOUNT_ERROR = 'Enter a budget amount greater than 0.';
export const BUDGET_LOCKED_ERROR = 'This budget is locked and can no longer be edited.';

/**
 * Creates or updates a per-day, per-week, or per-month budget record.
 * - Daily budgets lock immediately upon setting and cannot be edited again.
 * - Weekly & monthly budgets can be edited on the set day plus the next 2 days;
 *   editing preserves the original `setOnDate` so the 2-day window cannot be extended.
 */
export async function setOrUpdateBudget(params: {
  period: BudgetPeriod;
  periodKey: string;
  amount: number;
  currency: CurrencyCode;
  today?: string;
}): Promise<BudgetRecord> {
  const today = params.today ?? getLocalToday();
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error(BUDGET_INVALID_AMOUNT_ERROR);
  }

  const rounded = roundMoney(params.amount);
  const id = makeBudgetId(params.period, params.periodKey);
  let saved!: BudgetRecord;

  await db.transaction('rw', [db.budgets, db.moneyDays], async () => {
    const existing = await db.budgets.get(id);
    const dayRecord =
      params.period === 'day' ? await db.moneyDays.get(params.periodKey) : undefined;

    const status = getBudgetLockStatus({
      period: params.period,
      periodKey: params.periodKey,
      record: existing,
      today,
      isDayClosed: Boolean(dayRecord?.closed),
    });

    if (!existing && !status.canSet) {
      throw new Error(status.reason ?? BUDGET_LOCKED_ERROR);
    }
    if (existing && !status.canEdit) {
      throw new Error(status.reason ?? BUDGET_LOCKED_ERROR);
    }

    const nowIso = new Date().toISOString();
    if (!existing) {
      saved = {
        id,
        period: params.period,
        periodKey: params.periodKey,
        amount: rounded,
        currency: params.currency,
        setOnDate: today,
        setAt: nowIso,
      };
    } else {
      saved = {
        ...existing,
        amount: rounded,
        currency: params.currency,
        updatedAt: nowIso,
      };
    }

    await db.budgets.put(saved);
  });

  return saved;
}
