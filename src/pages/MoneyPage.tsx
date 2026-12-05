import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Card } from '../components/ui/Card';
import { AnimatedMoney } from '../components/ui/AnimatedNumber';
import { EmptyStateIllustration } from '../components/ui/EmptyStateIllustration';
import { CoachNoteCard } from '../components/advice/CoachNoteCard';
import { CategoryIcon } from '../components/money/CategoryIcon';
import { DailyCapRing } from '../components/money/DailyCapRing';
import { MoneyInsights } from '../components/money/MoneyInsights';
import { APP_CONFIG } from '../config/app-config';
import { db } from '../db/database';
import { deleteExpenseFromDay, deleteIncomeFromDay } from '../db/money-actions';
import { formatMoney } from '../domain/currencies';
import {
  addDays,
  formatDateWithYear,
  formatDisplayDate,
  getIsoWeekKey,
  getMonthKey,
  getWeekDateRange,
  getYearKey,
  isWithinEditWindow,
  parseLocalDate,
} from '../domain/dates';
import { useToday } from '../hooks/useToday';
import {
  computeDailyCapStatus,
  computeDayTotals,
  computeNoSpendStreak,
  computePeriodAggregates,
  getMoneyDayVisualStatus,
} from '../domain/money';
import type { CurrencyCode } from '../domain/types';

type PeriodView = 'day' | 'week' | 'month' | 'year';

interface MoneyPageProps {
  onNewExpense: (date?: string) => void;
  onNewIncome: (date?: string) => void;
  onCloseDay: (date: string) => void;
}

export function MoneyPage({
  onNewExpense,
  onNewIncome,
  onCloseDay,
}: MoneyPageProps) {
  const today = useToday();
  const [period, setPeriod] = useState<PeriodView>('day');
  const [anchorDate, setAnchorDate] = useState(today);

  const settings = useLiveQuery(() => db.settings.get('default'));
  const categories = useLiveQuery(() => db.categories.toArray());
  const allDays = useLiveQuery(() => db.moneyDays.toArray());

  const activePeriodKey =
    period === 'week'
      ? getIsoWeekKey(anchorDate)
      : period === 'month'
        ? getMonthKey(anchorDate)
        : period === 'year'
          ? getYearKey(anchorDate)
          : null;

  const activePeriodAdvice = useLiveQuery(
    () =>
      activePeriodKey
        ? db.periodAdvice.get(`money:${period}:${activePeriodKey}`)
        : undefined,
    [period, activePeriodKey]
  );

  const categoryMap = useMemo(
    () => new Map((categories ?? []).map((c) => [c.id, c])),
    [categories]
  );

  const activeDay = useMemo(
    () => allDays?.find((d) => d.date === anchorDate),
    [allDays, anchorDate]
  );

  const currency: CurrencyCode = activeDay?.currency ?? settings?.currency ?? 'GHS';
  const canEditSelectedDay = isWithinEditWindow(
    anchorDate,
    today,
    APP_CONFIG.lateEntryWindows.moneyDays
  );

  const dayTotals = useMemo(() => {
    if (!activeDay) {
      return {
        currency,
        income: 0,
        needSpent: 0,
        wantSpent: 0,
        spent: 0,
        savings: 0,
        allOutflows: 0,
        net: 0,
        entryCount: 0,
      };
    }
    return computeDayTotals(activeDay);
  }, [activeDay, currency]);

  const capStatus = useMemo(() => {
    if (!settings || settings.dailyCap === null || settings.currency !== currency) {
      return null;
    }
    return computeDailyCapStatus(dayTotals.spent, settings.dailyCap);
  }, [settings, currency, dayTotals.spent]);

  const navigatePeriod = (dir: -1 | 1) => {
    if (period === 'day') {
      const next = addDays(anchorDate, dir);
      if (next <= today) setAnchorDate(next);
      return;
    }
    if (period === 'week') {
      const next = addDays(anchorDate, dir * 7);
      if (dir < 0 || next <= today) setAnchorDate(next > today ? today : next);
      return;
    }
    if (period === 'month') {
      const d = parseLocalDate(anchorDate);
      d.setMonth(d.getMonth() + dir);
      const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      if (dir < 0 || next <= today) setAnchorDate(next > today ? today : next);
      return;
    }
    const d = parseLocalDate(anchorDate);
    d.setFullYear(d.getFullYear() + dir);
    const next = `${d.getFullYear()}-01-01`;
    if (dir < 0 || next <= today) setAnchorDate(next > today ? today : next);
  };

  const periodFilter = useMemo(() => {
    if (period === 'week') {
      const { start, end } = getWeekDateRange(anchorDate);
      return {
        label: `${formatDateWithYear(start)} – ${formatDateWithYear(end)}`,
        days: (allDays ?? []).filter((d) => d.date >= start && d.date <= end),
      };
    }
    if (period === 'month') {
      const key = getMonthKey(anchorDate);
      const label = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
      }).format(parseLocalDate(anchorDate));
      return {
        label,
        days: (allDays ?? []).filter((d) => getMonthKey(d.date) === key),
      };
    }
    if (period === 'year') {
      const key = getYearKey(anchorDate);
      return {
        label: key,
        days: (allDays ?? []).filter((d) => getYearKey(d.date) === key),
      };
    }
    return {
      label: formatDisplayDate(anchorDate),
      days: activeDay ? [activeDay] : [],
    };
  }, [period, anchorDate, allDays, activeDay]);

  const periodSummary = useMemo(
    () => computePeriodAggregates(periodFilter.days, categories ?? []),
    [periodFilter.days, categories]
  );

  const noSpendStreak = useMemo(
    () => computeNoSpendStreak(allDays ?? [], today),
    [allDays, today]
  );

  const visualStatus = getMoneyDayVisualStatus(activeDay);

  return (
    <div className="space-y-6">
      {/* Header + Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Money</h1>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Log fast during the day, reconcile in the evening, and track clear profit or loss.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNewExpense(period === 'day' && canEditSelectedDay ? anchorDate : today)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Expense
          </button>
          <button
            type="button"
            onClick={() => onNewIncome(period === 'day' && canEditSelectedDay ? anchorDate : today)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Income
          </button>
          {period === 'day' && canEditSelectedDay && (
            <button
              type="button"
              onClick={() => onCloseDay(anchorDate)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium"
              style={{
                backgroundColor: activeDay?.closed ? 'var(--bg-subtle)' : 'var(--emerald-soft)',
                borderColor: activeDay?.closed ? 'var(--border-subtle)' : 'var(--emerald-solid)',
                color: activeDay?.closed ? 'var(--text-primary)' : 'var(--emerald-text)',
              }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {activeDay?.closed ? 'Update close' : 'Close day'}
            </button>
          )}
        </div>
      </div>

      {/* Period Switcher + Date Navigator */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex rounded-lg border p-1 self-start"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
          role="tablist"
          aria-label="Money period view"
        >
          {(['day', 'week', 'month', 'year'] as PeriodView[]).map((p) => {
            const active = period === p;
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(p)}
                className="rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: active ? 'var(--shadow-card)' : 'none',
                }}
              >
                {p}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigatePeriod(-1)}
            aria-label={`Previous ${period}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="font-mono-num text-sm font-medium min-w-[180px] text-center">
            {periodFilter.label}
          </span>
          <button
            type="button"
            onClick={() => navigatePeriod(1)}
            disabled={anchorDate >= today}
            aria-label={`Next ${period}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {anchorDate !== today && (
            <button
              type="button"
              onClick={() => setAnchorDate(today)}
              className="rounded-lg border px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              Today
            </button>
          )}
        </div>
      </div>

      {/* DAY VIEW */}
      {period === 'day' ? (
        <div className="space-y-5">
          {/* Status + Summary Row */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                  style={{
                    backgroundColor:
                      visualStatus === 'profit' || visualStatus === 'no-spend'
                        ? 'var(--emerald-soft)'
                        : visualStatus === 'loss'
                          ? 'var(--crimson-soft)'
                          : 'var(--bg-subtle)',
                    color:
                      visualStatus === 'profit' || visualStatus === 'no-spend'
                        ? 'var(--emerald-text)'
                        : visualStatus === 'loss'
                          ? 'var(--crimson-text)'
                          : 'var(--text-secondary)',
                  }}
                >
                  {visualStatus === 'open'
                    ? 'Open day'
                    : visualStatus === 'no-spend'
                      ? 'Closed · No-spend'
                      : visualStatus === 'profit'
                        ? 'Closed · Profit'
                        : 'Closed · Loss'}
                </span>
                {activeDay?.lateEntry && (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--amber-soft)',
                      color: 'var(--amber-text)',
                    }}
                  >
                    Late entry
                  </span>
                )}
              </div>

              {activeDay?.closingBalance !== null && activeDay?.closingBalance !== undefined && (
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Wallet closing balance:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {formatMoney(activeDay.closingBalance, currency)}
                  </strong>
                </div>
              )}
            </div>

            {!activeDay || (!activeDay.closed && dayTotals.entryCount === 0) ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                <div className="flex items-center gap-4">
                  <EmptyStateIllustration kind="wallet" />
                  <div className="space-y-1">
                    <div className="text-sm font-medium">No entries logged yet</div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Open days are never displayed as zero. Add an entry as you spend, or close as a no-spend day in the evening.
                    </p>
                  </div>
                </div>
                {capStatus && <DailyCapRing status={capStatus} currency={currency} />}
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
                  <div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Income</div>
                    <div className="font-mono-num text-lg font-semibold mt-0.5">
                      <AnimatedMoney amount={dayTotals.income} currency={currency} />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Need + Want</div>
                    <div className="font-mono-num text-lg font-semibold mt-0.5">
                      <AnimatedMoney amount={dayTotals.spent} currency={currency} />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Savings</div>
                    <div
                      className="font-mono-num text-lg font-semibold mt-0.5"
                      style={{ color: 'var(--emerald-text)' }}
                    >
                      <AnimatedMoney amount={dayTotals.savings} currency={currency} />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Day Result</div>
                    <div
                      data-flip-money-total="true"
                      data-confetti-origin="money"
                      className="font-mono-num text-lg font-semibold mt-0.5"
                      style={{
                        color:
                          dayTotals.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)',
                      }}
                    >
                      <AnimatedMoney amount={dayTotals.net} currency={currency} showPlusSign />
                    </div>
                  </div>
                </div>

                {capStatus && <DailyCapRing status={capStatus} currency={currency} />}
              </div>
            )}
          </Card>

          {activeDay?.advice && (
            <CoachNoteCard note={activeDay.advice} label="Day coach note" />
          )}

          {/* Entries Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Expenses */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Expenses ({activeDay?.expenses.length ?? 0})
                </h2>
                {canEditSelectedDay && (
                  <button
                    type="button"
                    onClick={() => onNewExpense(anchorDate)}
                    className="text-xs font-medium"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    + Add expense
                  </button>
                )}
              </div>

              {activeDay && activeDay.expenses.length > 0 ? (
                <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {activeDay.expenses.map((exp) => {
                    const cat = categoryMap.get(exp.categoryId);
                    return (
                      <li
                        key={exp.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: 'var(--bg-subtle)' }}
                          >
                            <CategoryIcon icon={cat?.icon ?? 'Tag'} color={cat?.color} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium truncate">
                                {cat?.name ?? exp.categoryId}
                              </span>
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-medium uppercase"
                                style={{
                                  backgroundColor:
                                    exp.type === 'savings'
                                      ? 'var(--emerald-soft)'
                                      : exp.isUnknown
                                        ? 'var(--amber-soft)'
                                        : 'var(--bg-subtle)',
                                  color:
                                    exp.type === 'savings'
                                      ? 'var(--emerald-text)'
                                      : exp.isUnknown
                                        ? 'var(--amber-text)'
                                        : 'var(--text-muted)',
                                }}
                              >
                                {exp.type}
                              </span>
                            </div>
                            {exp.note && (
                              <div
                                className="text-xs truncate"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {exp.note}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono-num font-medium">
                            {formatMoney(exp.amount, exp.currency)}
                          </span>
                          {canEditSelectedDay && (
                            <button
                              type="button"
                              aria-label={`Delete ${cat?.name ?? 'expense'}`}
                              onClick={() => void deleteExpenseFromDay(anchorDate, exp.id)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Wallet className="h-6 w-6 mb-2" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No expenses logged for this date.
                  </p>
                </div>
              )}
            </Card>

            {/* Incomes */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">
                  Income ({activeDay?.incomes.length ?? 0})
                </h2>
                {canEditSelectedDay && (
                  <button
                    type="button"
                    onClick={() => onNewIncome(anchorDate)}
                    className="text-xs font-medium"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    + Add income
                  </button>
                )}
              </div>

              {activeDay && activeDay.incomes.length > 0 ? (
                <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {activeDay.incomes.map((inc) => (
                    <li
                      key={inc.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">
                          {inc.source || 'Income'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="font-mono-num font-medium"
                          style={{ color: 'var(--emerald-text)' }}
                        >
                          +{formatMoney(inc.amount, inc.currency)}
                        </span>
                        {canEditSelectedDay && (
                          <button
                            type="button"
                            aria-label={`Delete ${inc.source || 'income'}`}
                            onClick={() => void deleteIncomeFromDay(anchorDate, inc.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Wallet className="h-6 w-6 mb-2" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    No income logged for this date.
                  </p>
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {activePeriodAdvice && (
            <CoachNoteCard
              note={activePeriodAdvice.advice}
              label={`${period} coach note · ${activePeriodAdvice.periodKey}`}
            />
          )}
          <MoneyInsights
            summary={periodSummary}
            noSpendStreak={noSpendStreak}
            periodLabel={periodFilter.label}
          />
        </div>
      )}
    </div>
  );
}

export default MoneyPage;
