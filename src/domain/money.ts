import { APP_CONFIG } from '../config/app-config';
import { CATEGORY_COLORS } from './contrast';
import { addDays, diffDays, getIsoWeekKey } from './dates';
import { addMoney, fromMinorUnits, subMoney, sumMoney, toMinorUnits } from './money-math';
import type { Category, CurrencyCode, ExpenseEntry, IncomeEntry, MoneyDay } from './types';

export interface DayTotals {
  currency: CurrencyCode;
  income: number;
  needSpent: number;
  wantSpent: number;
  /** Need + Want spending only. Savings is tracked separately and never counted as loss. */
  spent: number;
  savings: number;
  /** All cash outflows including savings (used for Wallet Check balance reconciliation). */
  allOutflows: number;
  /** Day Result = Income - (Need + Want). */
  net: number;
  entryCount: number;
}

export interface WalletCheckResult {
  status: 'baseline' | 'reconciled' | 'shortfall' | 'surplus';
  previousClosingBalance: number | null;
  expectedBalance: number;
  actualBalance: number;
  /** actualBalance - expectedBalance (negative = shortfall, positive = surplus). */
  difference: number;
  /** Positive amount to log as an "Unknown" expense when actual < expected. */
  unknownExpenseAmount: number;
  /** Positive amount to log as "Unrecorded income" when actual > expected. */
  unrecordedIncomeAmount: number;
}

export interface DailyCapStatus {
  cap: number;
  spent: number;
  remaining: number;
  ratio: number;
  percent: number;
  state: 'neutral' | 'amber' | 'red';
}

export interface CategoryAggregate {
  categoryId: string;
  name: string;
  color: string;
  amount: number;
  count: number;
  sharePercent: number;
}

export interface MoneyLeak {
  categoryId: string;
  name: string;
  color: string;
  weekKey: string;
  count: number;
  totalAmount: number;
  threshold: number;
}

export interface CurrencyPeriodAggregate {
  currency: CurrencyCode;
  income: number;
  spent: number;
  net: number;
  savings: number;
  needSpent: number;
  wantSpent: number;
  needSharePercent: number;
  wantSharePercent: number;
  bestDay: { date: string; net: number } | null;
  worstDay: { date: string; net: number } | null;
  topCategory: CategoryAggregate | null;
  categoryBreakdown: CategoryAggregate[];
  moneyLeaks: MoneyLeak[];
}

export interface MoneyPeriodSummary {
  daysClosed: number;
  noSpendDays: number;
  byCurrency: CurrencyPeriodAggregate[];
}

export interface MoneyStreakStatus {
  current: number;
  isBroken: boolean;
  lastClosedDate: string | null;
  daysSinceLastClosed: number | null;
}

export type MoneyDayVisualStatus = 'open' | 'no-spend' | 'profit' | 'loss';

export function computeDayTotalsForCurrency(
  incomes: readonly IncomeEntry[],
  expenses: readonly ExpenseEntry[],
  currency: CurrencyCode
): DayTotals {
  const filteredIncomes = incomes.filter((i) => i.currency === currency);
  const filteredExpenses = expenses.filter((e) => e.currency === currency);

  const income = sumMoney(filteredIncomes.map((i) => i.amount));
  const needSpent = sumMoney(
    filteredExpenses.filter((e) => e.type === 'need').map((e) => e.amount)
  );
  const wantSpent = sumMoney(
    filteredExpenses.filter((e) => e.type === 'want').map((e) => e.amount)
  );
  const savings = sumMoney(
    filteredExpenses.filter((e) => e.type === 'savings').map((e) => e.amount)
  );
  const spent = addMoney(needSpent, wantSpent);
  const allOutflows = addMoney(spent, savings);
  const net = subMoney(income, spent);

  return {
    currency,
    income,
    needSpent,
    wantSpent,
    spent,
    savings,
    allOutflows,
    net,
    entryCount: filteredIncomes.length + filteredExpenses.length,
  };
}

export function computeDayTotals(day: MoneyDay): DayTotals {
  return computeDayTotalsForCurrency(day.incomes, day.expenses, day.currency);
}

export function getDayCurrencies(day: MoneyDay): CurrencyCode[] {
  const set = new Set<CurrencyCode>();
  for (const inc of day.incomes) set.add(inc.currency);
  for (const exp of day.expenses) set.add(exp.currency);
  if (set.size === 0) set.add(day.currency);
  return Array.from(set);
}

/**
 * Wallet Check reconciliation using exact integer minor-unit arithmetic.
 * - First check ever (`previousClosingBalance === null`) sets the baseline.
 * - `actual < expected`: produces an `unknownExpenseAmount` to log as an "Unknown" expense.
 * - `actual > expected`: produces an `unrecordedIncomeAmount` (default one-click reconciliation).
 */
export function computeWalletCheck(params: {
  previousClosingBalance: number | null;
  incomesTotal: number;
  allExpensesIncludingSavingsTotal: number;
  actualBalance: number;
}): WalletCheckResult {
  const actualMinor = toMinorUnits(params.actualBalance);
  const actual = fromMinorUnits(actualMinor);

  if (params.previousClosingBalance === null) {
    return {
      status: 'baseline',
      previousClosingBalance: null,
      expectedBalance: actual,
      actualBalance: actual,
      difference: 0,
      unknownExpenseAmount: 0,
      unrecordedIncomeAmount: 0,
    };
  }

  const prevMinor = toMinorUnits(params.previousClosingBalance);
  const incMinor = toMinorUnits(params.incomesTotal);
  const outMinor = toMinorUnits(params.allExpensesIncludingSavingsTotal);

  const expectedMinor = prevMinor + incMinor - outMinor;
  const diffMinor = actualMinor - expectedMinor;

  const expectedBalance = fromMinorUnits(expectedMinor);
  const difference = fromMinorUnits(diffMinor);

  if (diffMinor === 0) {
    return {
      status: 'reconciled',
      previousClosingBalance: fromMinorUnits(prevMinor),
      expectedBalance,
      actualBalance: actual,
      difference: 0,
      unknownExpenseAmount: 0,
      unrecordedIncomeAmount: 0,
    };
  }

  if (diffMinor < 0) {
    return {
      status: 'shortfall',
      previousClosingBalance: fromMinorUnits(prevMinor),
      expectedBalance,
      actualBalance: actual,
      difference,
      unknownExpenseAmount: fromMinorUnits(Math.abs(diffMinor)),
      unrecordedIncomeAmount: 0,
    };
  }

  return {
    status: 'surplus',
    previousClosingBalance: fromMinorUnits(prevMinor),
    expectedBalance,
    actualBalance: actual,
    difference,
    unknownExpenseAmount: 0,
    unrecordedIncomeAmount: fromMinorUnits(diffMinor),
  };
}

/**
 * Finds the latest closed MoneyDay before `beforeDate` that recorded a closingBalance
 * in the matching currency.
 */
export function getPreviousClosingBalance(
  days: readonly MoneyDay[],
  beforeDate: string,
  currency: CurrencyCode
): { date: string; closingBalance: number } | null {
  const candidates = days
    .filter(
      (d) =>
        d.closed &&
        d.currency === currency &&
        d.closingBalance !== null &&
        d.date < beforeDate
    )
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  if (candidates.length === 0) return null;
  return {
    date: candidates[0].date,
    closingBalance: candidates[0].closingBalance as number,
  };
}

export function computeDailyCapStatus(
  spent: number,
  dailyCap: number | null
): DailyCapStatus | null {
  if (dailyCap === null || dailyCap <= 0) return null;

  const spentMinor = toMinorUnits(spent);
  const capMinor = toMinorUnits(dailyCap);
  const remaining = fromMinorUnits(capMinor - spentMinor);
  const ratio = capMinor > 0 ? spentMinor / capMinor : 0;
  const percent = Math.round(ratio * 100);

  let state: 'neutral' | 'amber' | 'red' = 'neutral';
  if (ratio >= APP_CONFIG.dailyCapThresholds.redRatio) {
    state = 'red';
  } else if (ratio >= APP_CONFIG.dailyCapThresholds.amberRatio) {
    state = 'amber';
  }

  return {
    cap: fromMinorUnits(capMinor),
    spent: fromMinorUnits(spentMinor),
    remaining,
    ratio,
    percent,
    state,
  };
}

export function getMoneyDayVisualStatus(
  day: MoneyDay | undefined
): MoneyDayVisualStatus {
  if (!day || !day.closed) return 'open';
  const totals = computeDayTotals(day);
  if (day.isNoSpend || (totals.spent === 0 && totals.income === 0)) {
    return 'no-spend';
  }
  return totals.net >= 0 ? 'profit' : 'loss';
}

/**
 * Money leaks: 3+ small non-savings expenses in the same category within a single ISO week.
 * Excludes Rent/Bills and system Unknown categories.
 */
export function detectMoneyLeaks(
  days: readonly MoneyDay[],
  currency: CurrencyCode,
  categoryMap: Map<string, Category>
): MoneyLeak[] {
  const threshold = APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency[currency];
  const thresholdMinor = toMinorUnits(threshold);
  const minCount = APP_CONFIG.moneyLeaks.minCountPerWeek;

  // Group by `${weekKey}::${categoryId}`
  const buckets = new Map<
    string,
    { weekKey: string; categoryId: string; count: number; totalMinor: number }
  >();

  for (const day of days) {
    const weekKey = getIsoWeekKey(day.date);
    for (const exp of day.expenses) {
      if (exp.currency !== currency) continue;
      if (exp.type === 'savings') continue;
      if (exp.isUnknown || exp.categoryId === 'unknown' || exp.categoryId === 'rent-bills') {
        continue;
      }
      const minor = toMinorUnits(exp.amount);
      if (minor <= 0 || minor > thresholdMinor) continue;

      const key = `${weekKey}::${exp.categoryId}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalMinor += minor;
      } else {
        buckets.set(key, {
          weekKey,
          categoryId: exp.categoryId,
          count: 1,
          totalMinor: minor,
        });
      }
    }
  }

  const leaks: MoneyLeak[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.count >= minCount) {
      const cat = categoryMap.get(bucket.categoryId);
      leaks.push({
        categoryId: bucket.categoryId,
        name: cat?.name ?? bucket.categoryId,
        color: cat?.color ?? CATEGORY_COLORS.light.other,
        weekKey: bucket.weekKey,
        count: bucket.count,
        totalAmount: fromMinorUnits(bucket.totalMinor),
        threshold,
      });
    }
  }

  return leaks.sort((a, b) => b.totalAmount - a.totalAmount);
}

/**
 * Period aggregates across a set of MoneyDays.
 * Strictly preserves per-currency totals with zero FX conversion.
 */
export function computePeriodAggregates(
  days: readonly MoneyDay[],
  categories: readonly Category[]
): MoneyPeriodSummary {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const closedDays = days.filter((d) => d.closed);
  const daysClosed = closedDays.length;
  const noSpendDays = closedDays.filter((d) => {
    const totals = computeDayTotals(d);
    return d.isNoSpend || totals.spent === 0;
  }).length;

  // Discover all currencies present across incomes, expenses, or closed days
  const currenciesSet = new Set<CurrencyCode>();
  for (const day of days) {
    for (const inc of day.incomes) currenciesSet.add(inc.currency);
    for (const exp of day.expenses) currenciesSet.add(exp.currency);
    if (day.closed && day.incomes.length === 0 && day.expenses.length === 0) {
      currenciesSet.add(day.currency);
    }
  }

  const byCurrency: CurrencyPeriodAggregate[] = [];

  for (const currency of currenciesSet) {
    let incomeMinor = 0;
    let needMinor = 0;
    let wantMinor = 0;
    let savingsMinor = 0;

    const categoryTotals = new Map<string, { minor: number; count: number }>();
    let bestDay: { date: string; net: number } | null = null;
    let worstDay: { date: string; net: number } | null = null;

    for (const day of days) {
      const dayTotals = computeDayTotalsForCurrency(day.incomes, day.expenses, currency);
      incomeMinor += toMinorUnits(dayTotals.income);
      needMinor += toMinorUnits(dayTotals.needSpent);
      wantMinor += toMinorUnits(dayTotals.wantSpent);
      savingsMinor += toMinorUnits(dayTotals.savings);

      for (const exp of day.expenses) {
        if (exp.currency !== currency || exp.type === 'savings') continue;
        const curr = categoryTotals.get(exp.categoryId) ?? { minor: 0, count: 0 };
        curr.minor += toMinorUnits(exp.amount);
        curr.count += 1;
        categoryTotals.set(exp.categoryId, curr);
      }

      const dayHasCurrency =
        dayTotals.entryCount > 0 || (day.closed && day.currency === currency);
      if (day.closed && dayHasCurrency) {
        if (!bestDay || dayTotals.net > bestDay.net) {
          bestDay = { date: day.date, net: dayTotals.net };
        }
        if (!worstDay || dayTotals.net < worstDay.net) {
          worstDay = { date: day.date, net: dayTotals.net };
        }
      }
    }

    const spentMinor = needMinor + wantMinor;
    const netMinor = incomeMinor - spentMinor;

    const needSharePercent =
      spentMinor > 0 ? Math.round((needMinor / spentMinor) * 100) : 0;
    const wantSharePercent =
      spentMinor > 0 ? Math.round((wantMinor / spentMinor) * 100) : 0;

    const categoryBreakdown: CategoryAggregate[] = Array.from(categoryTotals.entries())
      .map(([categoryId, data]) => {
        const cat = categoryMap.get(categoryId);
        return {
          categoryId,
          name: cat?.name ?? categoryId,
          color: cat?.color ?? CATEGORY_COLORS.light.other,
          amount: fromMinorUnits(data.minor),
          count: data.count,
          sharePercent: spentMinor > 0 ? Math.round((data.minor / spentMinor) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const moneyLeaks = detectMoneyLeaks(days, currency, categoryMap);

    byCurrency.push({
      currency,
      income: fromMinorUnits(incomeMinor),
      spent: fromMinorUnits(spentMinor),
      net: fromMinorUnits(netMinor),
      savings: fromMinorUnits(savingsMinor),
      needSpent: fromMinorUnits(needMinor),
      wantSpent: fromMinorUnits(wantMinor),
      needSharePercent,
      wantSharePercent,
      bestDay,
      worstDay,
      topCategory: categoryBreakdown[0] ?? null,
      categoryBreakdown,
      moneyLeaks,
    });
  }

  return {
    daysClosed,
    noSpendDays,
    byCurrency,
  };
}

/**
 * Money streak = consecutive closed days ending at today (if closed) or yesterday (while today is still open).
 */
export function computeMoneyStreak(
  days: readonly MoneyDay[],
  today: string
): MoneyStreakStatus {
  const closedSet = new Set(days.filter((d) => d.closed).map((d) => d.date));
  const sortedClosed = Array.from(closedSet).sort();
  const lastClosedDate = sortedClosed.length > 0 ? sortedClosed[sortedClosed.length - 1] : null;

  if (!lastClosedDate) {
    return {
      current: 0,
      isBroken: false,
      lastClosedDate: null,
      daysSinceLastClosed: null,
    };
  }

  const daysSinceLastClosed = diffDays(lastClosedDate, today);
  const yesterday = addDays(today, -1);

  let cursor: string | null = null;
  if (closedSet.has(today)) {
    cursor = today;
  } else if (closedSet.has(yesterday)) {
    cursor = yesterday;
  }

  if (!cursor) {
    return {
      current: 0,
      isBroken: daysSinceLastClosed >= 2,
      lastClosedDate,
      daysSinceLastClosed,
    };
  }

  let streak = 0;
  while (closedSet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    current: streak,
    isBroken: false,
    lastClosedDate,
    daysSinceLastClosed,
  };
}

export function computeNoSpendStreak(
  days: readonly MoneyDay[],
  today: string
): number {
  const noSpendSet = new Set(
    days
      .filter((d) => {
        if (!d.closed) return false;
        const totals = computeDayTotals(d);
        return d.isNoSpend || totals.spent === 0;
      })
      .map((d) => d.date)
  );

  const yesterday = addDays(today, -1);
  let cursor: string | null = noSpendSet.has(today)
    ? today
    : noSpendSet.has(yesterday)
      ? yesterday
      : null;

  if (!cursor) return 0;

  let streak = 0;
  while (noSpendSet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
