import { db } from './database';
import { generateMoneyDayAdvice } from './advice-actions';
import { syncProgression, type ProgressionSyncResult } from './progression-actions';
import { getLocalToday, isLateEntryDate } from '../domain/dates';
import {
  computeDayTotalsForCurrency,
  computeWalletCheck,
  type WalletCheckResult,
} from '../domain/money';
import { roundMoney } from '../domain/money-math';
import type { CurrencyCode, ExpenseEntry, ExpenseType, IncomeEntry, MoneyDay } from '../domain/types';

export const MONEY_DAY_LOCKED_ERROR =
  'This money day is closed and locked. Closed days cannot be modified.';

export const MONEY_PAST_DAY_LOCKED_ERROR =
  'Past days are locked. You can only log or edit money entries for today.';

function assertTodayEditable(date: string, today: string): void {
  if (date !== today) {
    throw new Error(MONEY_PAST_DAY_LOCKED_ERROR);
  }
}

function emptyMoneyDay(date: string, currency: CurrencyCode, today: string): MoneyDay {
  return {
    date,
    currency,
    incomes: [],
    expenses: [],
    closed: false,
    isNoSpend: false,
    closingBalance: null,
    unknownAmount: null,
    lateEntry: isLateEntryDate(date, today),
    advice: null,
  };
}

export async function addExpenseToDay(params: {
  date: string;
  amount: number;
  categoryId: string;
  type: ExpenseType;
  note?: string;
  currency: CurrencyCode;
  today?: string;
}): Promise<ExpenseEntry> {
  const today = params.today ?? getLocalToday();
  assertTodayEditable(params.date, today);
  const rounded = roundMoney(params.amount);
  const entry: ExpenseEntry = {
    id: crypto.randomUUID(),
    amount: rounded,
    categoryId: params.categoryId,
    type: params.type,
    note: params.note?.trim() || undefined,
    currency: params.currency,
    createdAt: new Date().toISOString(),
  };

  await db.transaction('rw', db.moneyDays, db.settings, async () => {
    const existing =
      (await db.moneyDays.get(params.date)) ??
      emptyMoneyDay(params.date, params.currency, today);

    if (existing.closed) {
      throw new Error(MONEY_DAY_LOCKED_ERROR);
    }

    const updated: MoneyDay = {
      ...existing,
      expenses: [...existing.expenses, entry],
      isNoSpend: false,
      lateEntry: existing.lateEntry || isLateEntryDate(params.date, today),
    };
    await db.moneyDays.put(updated);

    const settings = await db.settings.get('default');
    if (settings && !settings.starterChecklist.firstExpense) {
      await db.settings.update('default', {
        starterChecklist: { ...settings.starterChecklist, firstExpense: true },
      });
    }
  });

  return entry;
}

export async function addIncomeToDay(params: {
  date: string;
  amount: number;
  source?: string;
  currency: CurrencyCode;
  today?: string;
}): Promise<IncomeEntry> {
  const today = params.today ?? getLocalToday();
  assertTodayEditable(params.date, today);
  const rounded = roundMoney(params.amount);
  const entry: IncomeEntry = {
    id: crypto.randomUUID(),
    amount: rounded,
    source: params.source?.trim() || undefined,
    currency: params.currency,
    createdAt: new Date().toISOString(),
  };

  await db.transaction('rw', db.moneyDays, async () => {
    const existing =
      (await db.moneyDays.get(params.date)) ??
      emptyMoneyDay(params.date, params.currency, today);

    if (existing.closed) {
      throw new Error(MONEY_DAY_LOCKED_ERROR);
    }

    const updated: MoneyDay = {
      ...existing,
      incomes: [...existing.incomes, entry],
      lateEntry: existing.lateEntry || isLateEntryDate(params.date, today),
    };
    await db.moneyDays.put(updated);
  });

  return entry;
}

export async function deleteExpenseFromDay(
  date: string,
  expenseId: string,
  today: string = getLocalToday()
): Promise<void> {
  assertTodayEditable(date, today);
  const existing = await db.moneyDays.get(date);
  if (!existing) return;
  if (existing.closed) {
    throw new Error(MONEY_DAY_LOCKED_ERROR);
  }
  await db.moneyDays.put({
    ...existing,
    expenses: existing.expenses.filter((e) => e.id !== expenseId),
  });
}

export async function deleteIncomeFromDay(
  date: string,
  incomeId: string,
  today: string = getLocalToday()
): Promise<void> {
  assertTodayEditable(date, today);
  const existing = await db.moneyDays.get(date);
  if (!existing) return;
  if (existing.closed) {
    throw new Error(MONEY_DAY_LOCKED_ERROR);
  }
  await db.moneyDays.put({
    ...existing,
    incomes: existing.incomes.filter((i) => i.id !== incomeId),
  });
}

export async function closeMoneyDay(params: {
  date: string;
  currency: CurrencyCode;
  isNoSpend: boolean;
  actualBalance: number | null;
  previousClosingBalance: number | null;
  surplusMode: 'log_income' | 'accept_only';
  today?: string;
}): Promise<{
  day: MoneyDay;
  walletCheck: WalletCheckResult | null;
  progression: ProgressionSyncResult;
}> {
  const today = params.today ?? getLocalToday();
  assertTodayEditable(params.date, today);
  let savedDay!: MoneyDay;
  let walletCheckResult: WalletCheckResult | null = null;

  await db.transaction('rw', db.moneyDays, db.settings, async () => {
    const existing =
      (await db.moneyDays.get(params.date)) ??
      emptyMoneyDay(params.date, params.currency, today);

    if (existing.closed) {
      throw new Error(MONEY_DAY_LOCKED_ERROR);
    }

    // Remove any prior auto-generated wallet reconciliation entries if any exist
    const baseExpenses = existing.expenses.filter((e) => !e.isUnknown);
    const baseIncomes = existing.incomes.filter(
      (i) => i.source !== 'Unrecorded income'
    );

    const expenses = [...baseExpenses];
    const incomes = [...baseIncomes];
    let unknownAmount: number | null = null;

    if (params.actualBalance !== null && Number.isFinite(params.actualBalance)) {
      const totals = computeDayTotalsForCurrency(incomes, expenses, params.currency);
      walletCheckResult = computeWalletCheck({
        previousClosingBalance: params.previousClosingBalance,
        incomesTotal: totals.income,
        allExpensesIncludingSavingsTotal: totals.allOutflows,
        actualBalance: params.actualBalance,
      });

      if (walletCheckResult.status === 'shortfall' && walletCheckResult.unknownExpenseAmount > 0) {
        unknownAmount = walletCheckResult.unknownExpenseAmount;
        expenses.push({
          id: crypto.randomUUID(),
          amount: walletCheckResult.unknownExpenseAmount,
          categoryId: 'unknown',
          type: 'need',
          note: 'Wallet check reconciliation',
          currency: params.currency,
          isUnknown: true,
          createdAt: new Date().toISOString(),
        });
      } else if (
        walletCheckResult.status === 'surplus' &&
        walletCheckResult.unrecordedIncomeAmount > 0 &&
        params.surplusMode === 'log_income'
      ) {
        incomes.push({
          id: crypto.randomUUID(),
          amount: walletCheckResult.unrecordedIncomeAmount,
          source: 'Unrecorded income',
          currency: params.currency,
          createdAt: new Date().toISOString(),
        });
      }
    }

    const finalTotals = computeDayTotalsForCurrency(incomes, expenses, params.currency);
    const isNoSpendFinal =
      params.isNoSpend || (finalTotals.spent === 0 && expenses.length === 0);

    savedDay = {
      ...existing,
      currency: params.currency,
      incomes,
      expenses,
      closed: true,
      isNoSpend: isNoSpendFinal,
      closingBalance:
        params.actualBalance !== null && Number.isFinite(params.actualBalance)
          ? roundMoney(params.actualBalance)
          : existing.closingBalance,
      unknownAmount,
      lateEntry: existing.lateEntry || isLateEntryDate(params.date, today),
    };

    await db.moneyDays.put(savedDay);

    const settings = await db.settings.get('default');
    if (settings && !settings.starterChecklist.firstDayClosed) {
      await db.settings.update('default', {
        starterChecklist: { ...settings.starterChecklist, firstDayClosed: true },
      });
    }
  });

  const advice = await generateMoneyDayAdvice(savedDay);
  savedDay = { ...savedDay, advice };
  const progression = await syncProgression({ today });

  return { day: savedDay, walletCheck: walletCheckResult, progression };
}
