import {
  addDays,
  diffDays,
  formatDateWithYear,
  getIsoWeekKey,
  getMonthKey,
  getWeekDateRange,
  parseLocalDate,
} from './dates';
import { computeDailyCapStatus, type DailyCapStatus } from './money';
import type { BudgetPeriod, BudgetRecord } from './types';

export const BUDGET_RULES = {
  /** Daily budgets lock immediately upon being set (0 edit days). */
  dayEditGraceDays: 0,
  /** Weekly budgets can be edited on the set day plus the next 2 days (locked from day 3 onward). */
  weekEditGraceDays: 2,
  /** Monthly budgets can be edited on the set day plus the next 2 days (locked from day 3 onward). */
  monthEditGraceDays: 2,
} as const;

export interface BudgetPeriodBounds {
  start: string;
  end: string;
  label: string;
}

export interface BudgetLockStatus {
  isSet: boolean;
  canSet: boolean;
  canEdit: boolean;
  isLocked: boolean;
  /** Remaining edit days for week/month (2, 1, or 0 = last day today). Null when unset or locked. */
  editDaysRemaining: number | null;
  /** Local YYYY-MM-DD when a week/month budget locks (setOnDate + 3 days). */
  locksOnDate: string | null;
  statusLabel: string;
  reason: string | null;
}

export function makeBudgetId(period: BudgetPeriod, periodKey: string): string {
  return `${period}:${periodKey}`;
}

export function getBudgetPeriodKeyForDate(
  period: BudgetPeriod,
  date: string
): string {
  if (period === 'day') return date;
  if (period === 'week') return getIsoWeekKey(date);
  return getMonthKey(date);
}

/**
 * Resolves start/end YYYY-MM-DD boundaries and a readable label for a day, ISO week, or month key.
 */
export function getBudgetPeriodBounds(
  period: BudgetPeriod,
  periodKey: string
): BudgetPeriodBounds {
  if (period === 'day') {
    return {
      start: periodKey,
      end: periodKey,
      label: formatDateWithYear(periodKey),
    };
  }

  if (period === 'month') {
    const match = /^(\d{4})-(\d{2})$/.exec(periodKey);
    if (!match) {
      throw new Error(`Invalid month key: "${periodKey}"`);
    }
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const start = `${match[1]}-${match[2]}-01`;
    const end = `${match[1]}-${match[2]}-${String(daysInMonth).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
    }).format(parseLocalDate(start));
    return { start, end, label };
  }

  // ISO week `YYYY-Www`: Jan 4 is always in ISO week 1
  const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
  if (!match) {
    throw new Error(`Invalid ISO week key: "${periodKey}"`);
  }
  const isoYear = Number(match[1]);
  const isoWeek = Number(match[2]);
  const jan4 = `${String(isoYear).padStart(4, '0')}-01-04`;
  const week1 = getWeekDateRange(jan4);
  const start = addDays(week1.start, (isoWeek - 1) * 7);
  const end = addDays(start, 6);
  return {
    start,
    end,
    label: `${formatDateWithYear(start)} – ${formatDateWithYear(end)}`,
  };
}

/**
 * Pure lock & editability evaluator for per-day, per-week, and per-month budgets:
 * - No automatic carryover: each day/week/month requires its own explicit record.
 * - Daily budget: once set, locked immediately and cannot be edited again.
 * - Weekly & monthly budgets: editable on set day + next 2 days (daysSinceSet <= 2);
 *   permanently locked from day 3 onward (daysSinceSet >= 3) or once the period ends.
 */
export function getBudgetLockStatus(params: {
  period: BudgetPeriod;
  periodKey: string;
  record?: BudgetRecord;
  today: string;
  isDayClosed?: boolean;
}): BudgetLockStatus {
  const { period, periodKey, record, today, isDayClosed = false } = params;
  const bounds = getBudgetPeriodBounds(period, periodKey);

  // Case 1: Budget not set yet for this period
  if (!record) {
    if (bounds.start > today) {
      return {
        isSet: false,
        canSet: false,
        canEdit: false,
        isLocked: true,
        editDaysRemaining: null,
        locksOnDate: null,
        statusLabel: 'Future period',
        reason: 'Budgets cannot be set for future periods.',
      };
    }

    if (bounds.end < today) {
      return {
        isSet: false,
        canSet: false,
        canEdit: false,
        isLocked: true,
        editDaysRemaining: null,
        locksOnDate: null,
        statusLabel: 'Not set',
        reason: `This ${period} has already ended.`,
      };
    }

    if (period === 'day' && isDayClosed) {
      return {
        isSet: false,
        canSet: false,
        canEdit: false,
        isLocked: true,
        editDaysRemaining: null,
        locksOnDate: null,
        statusLabel: 'Day closed',
        reason: 'This day is already closed and locked.',
      };
    }

    return {
      isSet: false,
      canSet: true,
      canEdit: false,
      isLocked: false,
      editDaysRemaining: null,
      locksOnDate: null,
      statusLabel: 'Not set',
      reason: null,
    };
  }

  // Case 2: Daily budget is already set -> permanently locked immediately
  if (period === 'day') {
    return {
      isSet: true,
      canSet: false,
      canEdit: false,
      isLocked: true,
      editDaysRemaining: null,
      locksOnDate: record.setOnDate,
      statusLabel: 'Locked',
      reason: 'Daily budgets lock immediately once set and cannot be changed.',
    };
  }

  // Case 3: Weekly or monthly budget is already set -> editable for next 2 days, locked from day 3
  const graceDays =
    period === 'week'
      ? BUDGET_RULES.weekEditGraceDays
      : BUDGET_RULES.monthEditGraceDays;
  const locksOnDate = addDays(record.setOnDate, graceDays + 1);

  if (today > bounds.end) {
    return {
      isSet: true,
      canSet: false,
      canEdit: false,
      isLocked: true,
      editDaysRemaining: null,
      locksOnDate,
      statusLabel: 'Locked',
      reason: `This ${period} has ended and its budget is permanently locked.`,
    };
  }

  const daysSinceSet = Math.max(0, diffDays(record.setOnDate, today));
  if (daysSinceSet > graceDays) {
    return {
      isSet: true,
      canSet: false,
      canEdit: false,
      isLocked: true,
      editDaysRemaining: null,
      locksOnDate,
      statusLabel: 'Locked',
      reason: `Locked from day 3 onward (${formatDateWithYear(locksOnDate)}). ${period === 'week' ? 'Weekly' : 'Monthly'} budgets can only be edited within 2 days of being set.`,
    };
  }

  const editDaysRemaining = graceDays - daysSinceSet;
  const statusLabel =
    editDaysRemaining === 0
      ? 'Last day to edit'
      : editDaysRemaining === 1
        ? 'Editable · 1 day left'
        : `Editable · ${editDaysRemaining} days left`;

  return {
    isSet: true,
    canSet: false,
    canEdit: true,
    isLocked: false,
    editDaysRemaining,
    locksOnDate,
    statusLabel,
    reason: null,
  };
}

/**
 * Computes spending progress against a day, week, or month budget using integer minor units.
 */
export function computeBudgetProgress(
  spent: number,
  budgetAmount: number | null
): DailyCapStatus | null {
  return computeDailyCapStatus(spent, budgetAmount);
}

/**
 * Returns the previous period's key strictly for optional read-only reference display (never carried over).
 */
export function getPreviousBudgetPeriodKey(
  period: BudgetPeriod,
  periodKey: string
): string {
  const bounds = getBudgetPeriodBounds(period, periodKey);
  const dayBeforeStart = addDays(bounds.start, -1);
  return getBudgetPeriodKeyForDate(period, dayBeforeStart);
}
