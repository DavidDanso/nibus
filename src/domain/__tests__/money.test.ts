import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../db/database';
import {
  computeDailyCapStatus,
  computeDayTotals,
  computeMoneyStreak,
  computeNoSpendStreak,
  computePeriodAggregates,
  computeWalletCheck,
  getPreviousClosingBalance,
} from '../money';
import { addMoney, subMoney, sumMoney } from '../money-math';
import type { MoneyDay } from '../types';

function makeDay(overrides: Partial<MoneyDay> & { date: string }): MoneyDay {
  return {
    currency: 'GHS',
    incomes: [],
    expenses: [],
    closed: false,
    isNoSpend: false,
    closingBalance: null,
    unknownAmount: null,
    lateEntry: false,
    advice: null,
    ...overrides,
  };
}

describe('domain/money-math & decimal precision', () => {
  it('avoids IEEE-754 floating-point drift on 0.1 + 0.2 style arithmetic', () => {
    expect(addMoney(0.1, 0.2)).toBe(0.3);
    expect(subMoney(0.3, 0.1)).toBe(0.2);
    expect(sumMoney([0.1, 0.2, 0.3, 19.99, 0.01])).toBe(20.6);

    const day = makeDay({
      date: '2026-12-05',
      currency: 'USD',
      incomes: [
        { id: 'i1', amount: 0.1, currency: 'USD', createdAt: '2026-12-05T08:00:00Z' },
        { id: 'i2', amount: 0.2, currency: 'USD', createdAt: '2026-12-05T09:00:00Z' },
      ],
      expenses: [
        { id: 'e1', amount: 0.1, categoryId: 'food', type: 'need', currency: 'USD', createdAt: '2026-12-05T10:00:00Z' },
        { id: 'e2', amount: 0.2, categoryId: 'food', type: 'need', currency: 'USD', createdAt: '2026-12-05T11:00:00Z' },
      ],
    });

    const totals = computeDayTotals(day);
    expect(totals.income).toBe(0.3);
    expect(totals.spent).toBe(0.3);
    expect(totals.net).toBe(0);
  });

  it('reconciles Wallet Check cleanly with 0.1 + 0.2 decimal edge cases', () => {
    const exact = computeWalletCheck({
      previousClosingBalance: 10.1,
      incomesTotal: 0.2,
      allExpensesIncludingSavingsTotal: 0.3,
      actualBalance: 10.0,
    });
    expect(exact.status).toBe('reconciled');
    expect(exact.expectedBalance).toBe(10);
    expect(exact.difference).toBe(0);

    const shortfall = computeWalletCheck({
      previousClosingBalance: 10.1,
      incomesTotal: 0.2,
      allExpensesIncludingSavingsTotal: 0.1,
      actualBalance: 9.9,
    });
    expect(shortfall.status).toBe('shortfall');
    expect(shortfall.expectedBalance).toBe(10.2);
    expect(shortfall.unknownExpenseAmount).toBe(0.3);

    const surplus = computeWalletCheck({
      previousClosingBalance: 10.1,
      incomesTotal: 0.2,
      allExpensesIncludingSavingsTotal: 0.3,
      actualBalance: 10.3,
    });
    expect(surplus.status).toBe('surplus');
    expect(surplus.expectedBalance).toBe(10);
    expect(surplus.unrecordedIncomeAmount).toBe(0.3);
  });
});

describe('domain/money — Day Result, Wallet Check, Aggregates & Streaks', () => {
  it('excludes Savings from Day Result loss while including it in total outflows for Wallet Check', () => {
    const day = makeDay({
      date: '2026-12-05',
      incomes: [{ id: '1', amount: 100, currency: 'GHS', createdAt: '2026-12-05T09:00:00Z' }],
      expenses: [
        { id: '2', amount: 30, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '2026-12-05T10:00:00Z' },
        { id: '3', amount: 20, categoryId: 'entertainment', type: 'want', currency: 'GHS', createdAt: '2026-12-05T12:00:00Z' },
        { id: '4', amount: 40, categoryId: 'savings', type: 'savings', currency: 'GHS', createdAt: '2026-12-05T15:00:00Z' },
      ],
    });

    const totals = computeDayTotals(day);
    expect(totals.spent).toBe(50);
    expect(totals.savings).toBe(40);
    expect(totals.net).toBe(50); // 100 - (30 + 20), NOT 10
    expect(totals.allOutflows).toBe(90); // 50 + 40 for wallet check
  });

  it('handles Wallet Check baseline, shortfall (Unknown expense), and surplus (Unrecorded income)', () => {
    // First check ever sets baseline
    const baseline = computeWalletCheck({
      previousClosingBalance: null,
      incomesTotal: 100,
      allExpensesIncludingSavingsTotal: 30,
      actualBalance: 250,
    });
    expect(baseline.status).toBe('baseline');
    expect(baseline.unknownExpenseAmount).toBe(0);
    expect(baseline.unrecordedIncomeAmount).toBe(0);

    // Shortfall creates Unknown expense equal to difference
    const shortfall = computeWalletCheck({
      previousClosingBalance: 250,
      incomesTotal: 50,
      allExpensesIncludingSavingsTotal: 80, // expected = 220
      actualBalance: 205, // missing 15
    });
    expect(shortfall.status).toBe('shortfall');
    expect(shortfall.expectedBalance).toBe(220);
    expect(shortfall.unknownExpenseAmount).toBe(15);
    expect(shortfall.unrecordedIncomeAmount).toBe(0);

    // After adding Unknown expense of 15, day reconciles to 205
    const afterUnknown = computeWalletCheck({
      previousClosingBalance: 250,
      incomesTotal: 50,
      allExpensesIncludingSavingsTotal: 80 + shortfall.unknownExpenseAmount,
      actualBalance: 205,
    });
    expect(afterUnknown.status).toBe('reconciled');
    expect(afterUnknown.difference).toBe(0);

    // Surplus produces Unrecorded income equal to difference
    const surplus = computeWalletCheck({
      previousClosingBalance: 205,
      incomesTotal: 0,
      allExpensesIncludingSavingsTotal: 25, // expected = 180
      actualBalance: 212.5, // +32.50 surplus
    });
    expect(surplus.status).toBe('surplus');
    expect(surplus.expectedBalance).toBe(180);
    expect(surplus.unrecordedIncomeAmount).toBe(32.5);
    expect(surplus.unknownExpenseAmount).toBe(0);

    // After adding Unrecorded income of 32.50, day reconciles to 212.50
    const afterUnrecorded = computeWalletCheck({
      previousClosingBalance: 205,
      incomesTotal: surplus.unrecordedIncomeAmount,
      allExpensesIncludingSavingsTotal: 25,
      actualBalance: 212.5,
    });
    expect(afterUnrecorded.status).toBe('reconciled');
  });

  it('finds the latest previous closing balance in the same currency', () => {
    const days: MoneyDay[] = [
      makeDay({ date: '2026-12-01', currency: 'GHS', closed: true, closingBalance: 100 }),
      makeDay({ date: '2026-12-03', currency: 'GHS', closed: true, closingBalance: 145 }),
      makeDay({ date: '2026-12-04', currency: 'USD', closed: true, closingBalance: 500 }),
      makeDay({ date: '2026-12-05', currency: 'GHS', closed: false, closingBalance: null }),
    ];

    expect(getPreviousClosingBalance(days, '2026-12-05', 'GHS')).toEqual({
      date: '2026-12-03',
      closingBalance: 145,
    });
    expect(getPreviousClosingBalance(days, '2026-12-05', 'USD')).toEqual({
      date: '2026-12-04',
      closingBalance: 500,
    });
  });

  it('computes mixed-currency aggregates without conversion and detects Money Leaks', () => {
    const days: MoneyDay[] = [
      makeDay({
        date: '2026-12-01',
        currency: 'GHS',
        closed: true,
        incomes: [{ id: 'i1', amount: 200, currency: 'GHS', createdAt: '2026-12-01T08:00:00Z' }],
        expenses: [
          { id: 'e1', amount: 25, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '2026-12-01T09:00:00Z' },
          { id: 'e2', amount: 30, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '2026-12-01T13:00:00Z' },
        ],
      }),
      makeDay({
        date: '2026-12-02',
        currency: 'GHS',
        closed: true,
        expenses: [
          { id: 'e3', amount: 20, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '2026-12-02T12:00:00Z' },
          { id: 'e4', amount: 50, categoryId: 'entertainment', type: 'want', currency: 'GHS', createdAt: '2026-12-02T19:00:00Z' },
        ],
      }),
      makeDay({
        date: '2026-12-03',
        currency: 'USD',
        closed: true,
        incomes: [{ id: 'i2', amount: 80, currency: 'USD', createdAt: '2026-12-03T10:00:00Z' }],
        expenses: [
          { id: 'e5', amount: 10, categoryId: 'learning', type: 'need', currency: 'USD', createdAt: '2026-12-03T14:00:00Z' },
        ],
      }),
    ];

    const summary = computePeriodAggregates(days, DEFAULT_CATEGORIES);
    expect(summary.daysClosed).toBe(3);
    expect(summary.byCurrency).toHaveLength(2);

    const ghs = summary.byCurrency.find((c) => c.currency === 'GHS')!;
    expect(ghs.income).toBe(200);
    expect(ghs.spent).toBe(125);
    expect(ghs.net).toBe(75);
    expect(ghs.needSpent).toBe(75);
    expect(ghs.wantSpent).toBe(50);
    expect(ghs.needSharePercent).toBe(60);
    expect(ghs.wantSharePercent).toBe(40);
    expect(ghs.topCategory?.categoryId).toBe('food');
    expect(ghs.bestDay).toEqual({ date: '2026-12-01', net: 145 });
    expect(ghs.worstDay).toEqual({ date: '2026-12-02', net: -70 });
    expect(ghs.moneyLeaks).toHaveLength(1);
    expect(ghs.moneyLeaks[0]).toMatchObject({
      categoryId: 'food',
      count: 3,
      totalAmount: 75,
    });

    const usd = summary.byCurrency.find((c) => c.currency === 'USD')!;
    expect(usd.income).toBe(80);
    expect(usd.spent).toBe(10);
    expect(usd.net).toBe(70);
    expect(usd.moneyLeaks).toHaveLength(0);
  });

  it('computes Money closed streaks, broken streaks, no-spend streaks, and Daily Cap states', () => {
    const days: MoneyDay[] = [
      makeDay({ date: '2026-12-03', closed: true, isNoSpend: true }),
      makeDay({ date: '2026-12-04', closed: true, isNoSpend: true }),
    ];

    // Today (Dec 5) still open — streak remains 2 from yesterday
    expect(computeMoneyStreak(days, '2026-12-05')).toMatchObject({
      current: 2,
      isBroken: false,
    });
    expect(computeNoSpendStreak(days, '2026-12-05')).toBe(2);

    // If Dec 6 arrives without Dec 5 closed, streak is broken
    expect(computeMoneyStreak(days, '2026-12-06')).toMatchObject({
      current: 0,
      isBroken: true,
      daysSinceLastClosed: 2,
    });

    expect(computeDailyCapStatus(50, 100)?.state).toBe('neutral');
    expect(computeDailyCapStatus(75, 100)?.state).toBe('amber');
    expect(computeDailyCapStatus(100, 100)?.state).toBe('red');
    expect(computeDailyCapStatus(120, 100)?.remaining).toBe(-20);
  });
});
