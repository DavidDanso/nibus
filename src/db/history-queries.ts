import { db } from './database';
import type { BudgetRecord, GoalDay, MoneyDay, PeriodAdvice } from '../domain/types';

/**
 * Indexed Dexie date-range queries for History.
 * Always queries via the `&date` primary key index rather than scanning entire tables.
 */
export function queryMoneyDaysInRange(
  startDate: string,
  endDate: string
): Promise<MoneyDay[]> {
  return db.moneyDays.where('date').between(startDate, endDate, true, true).toArray();
}

export function queryGoalDaysInRange(
  startDate: string,
  endDate: string
): Promise<GoalDay[]> {
  return db.goalDays.where('date').between(startDate, endDate, true, true).toArray();
}

export function queryPeriodAdviceById(
  feature: 'money' | 'career',
  type: 'week' | 'month' | 'year',
  periodKey: string
): Promise<PeriodAdvice | undefined> {
  return db.periodAdvice.get(`${feature}:${type}:${periodKey}`);
}

export function queryAllBudgets(): Promise<BudgetRecord[]> {
  return db.budgets.toArray();
}
