import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ChevronDown,
  ChevronRight,
  Lock,
  Search,
  Wallet,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { CategoryIcon } from '../money/CategoryIcon';
import { computeBudgetProgress, makeBudgetId } from '../../domain/budgets';
import { resolveCategoryColor } from '../../domain/contrast';
import { formatMoney } from '../../domain/currencies';
import { useResolvedTheme } from '../../hooks/useTheme';
import {
  formatDateWithYear,
  getMonthKey,
  parseLocalDate,
} from '../../domain/dates';
import {
  mapCareerHeatmapStatus,
  mapMoneyHeatmapStatus,
  type HistoryFeature,
  type HistoryPeriod,
} from '../../domain/history';
import { computeDayTotals } from '../../domain/money';
import type {
  BudgetRecord,
  Category,
  Goal,
  GoalDay,
  MoneyDay,
} from '../../domain/types';

interface HistoryDayLedgerProps {
  feature: HistoryFeature;
  period: Exclude<HistoryPeriod, 'day'>;
  periodKey: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  moneyDays: readonly MoneyDay[];
  goalDays: readonly GoalDay[];
  budgets: readonly BudgetRecord[];
  categories: readonly Category[];
  goals: readonly Goal[];
  onInspectDate: (date: string) => void;
  onJumpToMonth?: (monthStartDate: string) => void;
}

function formatShortWeekday(dateStr: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(
    parseLocalDate(dateStr)
  );
}

function formatMonthLabel(monthKey: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
  }).format(parseLocalDate(`${monthKey}-01`));
}

export function HistoryDayLedger({
  feature,
  period,
  periodKey,
  periodLabel,
  startDate,
  endDate,
  moneyDays,
  goalDays,
  budgets,
  categories,
  goals,
  onInspectDate,
  onJumpToMonth,
}: HistoryDayLedgerProps) {
  const resolvedTheme = useResolvedTheme();
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const budgetMap = useMemo(
    () => new Map(budgets.map((b) => [b.id, b])),
    [budgets]
  );

  const toggleExpand = (date: string) => {
    setExpandedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  // ==================== MONEY LEDGER ====================
  const moneyEntries = useMemo(() => {
    if (feature !== 'money') return [];

    const dayMap = new Map<string, MoneyDay>();
    for (const d of moneyDays) {
      if (d.date >= startDate && d.date <= endDate) {
        dayMap.set(d.date, d);
      }
    }

    // Include any day that has a MoneyDay OR a daily BudgetRecord in this period so nothing is lost
    const dateSet = new Set<string>(dayMap.keys());
    for (const b of budgets) {
      if (b.period === 'day' && b.periodKey >= startDate && b.periodKey <= endDate) {
        dateSet.add(b.periodKey);
      }
    }

    const dates = Array.from(dateSet).sort((a, b) => (a < b ? 1 : -1));
    return dates.map((date) => {
      const day = dayMap.get(date);
      const dayBudget = budgetMap.get(makeBudgetId('day', date));
      const totals = day ? computeDayTotals(day) : null;
      return { date, day, dayBudget, totals };
    });
  }, [feature, moneyDays, budgets, budgetMap, startDate, endDate]);

  // Period-level budgets (week/month/year)
  const activePeriodBudget = useMemo(() => {
    if (period === 'week') return budgetMap.get(makeBudgetId('week', periodKey));
    if (period === 'month') return budgetMap.get(makeBudgetId('month', periodKey));
    return undefined;
  }, [period, periodKey, budgetMap]);

  const activePeriodSpent = useMemo(() => {
    if (!activePeriodBudget) return 0;
    return moneyEntries.reduce((sum, row) => {
      if (row.totals && row.totals.currency === activePeriodBudget.currency) {
        return sum + row.totals.spent;
      }
      return sum;
    }, 0);
  }, [activePeriodBudget, moneyEntries]);

  const yearMonthOverview = useMemo(() => {
    if (feature !== 'money' || period !== 'year') return [];
    const byMonth = new Map<
      string,
      {
        monthKey: string;
        daysEntered: number;
        spent: number;
        income: number;
        net: number;
        currency: string | null;
        monthBudget?: BudgetRecord;
      }
    >();

    for (const row of moneyEntries) {
      const mk = getMonthKey(row.date);
      const existing = byMonth.get(mk) ?? {
        monthKey: mk,
        daysEntered: 0,
        spent: 0,
        income: 0,
        net: 0,
        currency: row.day?.currency ?? row.dayBudget?.currency ?? null,
        monthBudget: budgetMap.get(makeBudgetId('month', mk)),
      };
      existing.daysEntered += 1;
      if (row.totals) {
        existing.spent += row.totals.spent;
        existing.income += row.totals.income;
        existing.net += row.totals.net;
      }
      byMonth.set(mk, existing);
    }

    for (const b of budgets) {
      if (b.period === 'month' && b.periodKey.startsWith(`${periodKey}-`)) {
        if (!byMonth.has(b.periodKey)) {
          byMonth.set(b.periodKey, {
            monthKey: b.periodKey,
            daysEntered: 0,
            spent: 0,
            income: 0,
            net: 0,
            currency: b.currency,
            monthBudget: b,
          });
        }
      }
    }

    return Array.from(byMonth.values()).sort((a, b) =>
      a.monthKey < b.monthKey ? 1 : -1
    );
  }, [feature, period, periodKey, moneyEntries, budgets, budgetMap]);

  const filteredMoneyEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return moneyEntries.filter((row) => {
      if (period === 'year' && monthFilter !== 'all' && getMonthKey(row.date) !== monthFilter) {
        return false;
      }
      if (!q) return true;
      if (row.date.includes(q)) return true;
      if (formatDateWithYear(row.date).toLowerCase().includes(q)) return true;
      if (row.day) {
        for (const e of row.day.expenses) {
          const catName = categoryMap.get(e.categoryId)?.name ?? e.categoryId;
          if (catName.toLowerCase().includes(q)) return true;
          if (e.note?.toLowerCase().includes(q)) return true;
        }
        for (const i of row.day.incomes) {
          if ((i.source ?? 'income').toLowerCase().includes(q)) return true;
        }
      }
      return false;
    });
  }, [moneyEntries, search, monthFilter, period, categoryMap]);

  // ==================== CAREER LEDGER ====================
  const careerEntries = useMemo(() => {
    if (feature !== 'career') return [];
    return goalDays
      .filter((d) => d.date >= startDate && d.date <= endDate)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [feature, goalDays, startDate, endDate]);

  const filteredCareerEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return careerEntries.filter((day) => {
      if (period === 'year' && monthFilter !== 'all' && getMonthKey(day.date) !== monthFilter) {
        return false;
      }
      if (!q) return true;
      if (day.date.includes(q)) return true;
      if (formatDateWithYear(day.date).toLowerCase().includes(q)) return true;
      if (day.result.includes(q)) return true;
      for (const a of day.activities) {
        if (a.skillTag.toLowerCase().includes(q)) return true;
        if (a.description.toLowerCase().includes(q)) return true;
      }
      for (const e of day.entries ?? []) {
        if (e.skillTag.toLowerCase().includes(q)) return true;
        if (e.topic.toLowerCase().includes(q)) return true;
      }
      return false;
    });
  }, [careerEntries, search, monthFilter, period]);

  const availableYearMonths = useMemo(() => {
    if (period !== 'year') return [];
    const set = new Set<string>();
    if (feature === 'money') {
      for (const r of moneyEntries) set.add(getMonthKey(r.date));
    } else {
      for (const d of careerEntries) set.add(getMonthKey(d.date));
    }
    return Array.from(set).sort((a, b) => (a < b ? 1 : -1));
  }, [period, feature, moneyEntries, careerEntries]);

  const activePeriodProgress = activePeriodBudget
    ? computeBudgetProgress(activePeriodSpent, activePeriodBudget.amount)
    : null;

  return (
    <div className="space-y-5">
      {/* Period Budget Summary Strip (Money Week / Month) */}
      {feature === 'money' && activePeriodBudget && activePeriodProgress && (
        <Card className="space-y-3" data-testid="history-period-budget">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
              <h3 className="text-sm font-semibold capitalize">
                {period} budget · {periodLabel}
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor:
                    activePeriodProgress.state === 'red'
                      ? 'var(--crimson-soft)'
                      : activePeriodProgress.state === 'amber'
                        ? 'var(--amber-soft)'
                        : 'var(--emerald-soft)',
                  color:
                    activePeriodProgress.state === 'red'
                      ? 'var(--crimson-text)'
                      : activePeriodProgress.state === 'amber'
                        ? 'var(--amber-text)'
                        : 'var(--emerald-text)',
                }}
              >
                {activePeriodProgress.percent}% used
              </span>
              <span
                className="inline-flex items-center gap-1 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                Set {formatDateWithYear(activePeriodBudget.setOnDate)}
              </span>
            </div>
          </div>

          <div
            className="h-2 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--track-inactive)' }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(activePeriodProgress.percent, 100)}%`,
                backgroundColor:
                  activePeriodProgress.state === 'red'
                    ? 'var(--crimson-solid)'
                    : activePeriodProgress.state === 'amber'
                      ? 'var(--amber-solid)'
                      : 'var(--accent-solid)',
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
            <span>
              Spent{' '}
              <strong>{formatMoney(activePeriodProgress.spent, activePeriodBudget.currency)}</strong>{' '}
              of{' '}
              <strong>{formatMoney(activePeriodProgress.cap, activePeriodBudget.currency)}</strong>
            </span>
            <span
              style={{
                color:
                  activePeriodProgress.remaining >= 0
                    ? 'var(--emerald-text)'
                    : 'var(--crimson-text)',
              }}
            >
              {activePeriodProgress.remaining >= 0
                ? `${formatMoney(activePeriodProgress.remaining, activePeriodBudget.currency)} under budget`
                : `${formatMoney(Math.abs(activePeriodProgress.remaining), activePeriodBudget.currency)} over budget`}
            </span>
          </div>
        </Card>
      )}

      {/* Year Monthly Breakdown Grid (Money Year view) */}
      {feature === 'money' && period === 'year' && yearMonthOverview.length > 0 && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Monthly breakdown ({periodKey})</h3>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Click any month to inspect
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {yearMonthOverview.map((m) => {
              const cur = (m.currency ?? 'GHS') as BudgetRecord['currency'];
              const mProg = m.monthBudget
                ? computeBudgetProgress(m.spent, m.monthBudget.amount)
                : null;
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => onJumpToMonth?.(`${m.monthKey}-01`)}
                  className="text-left rounded-lg border p-3 space-y-1.5 transition-colors hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      {formatMonthLabel(m.monthKey)}
                    </span>
                    <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {m.daysEntered} {m.daysEntered === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 font-mono-num text-xs">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Spent {formatMoney(m.spent, cur)}
                    </span>
                    <span
                      className="font-semibold"
                      style={{
                        color: m.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)',
                      }}
                    >
                      {m.net >= 0 ? '+' : ''}
                      {formatMoney(m.net, cur)}
                    </span>
                  </div>
                  {m.monthBudget && mProg && (
                    <div className="space-y-1 pt-0.5">
                      <div
                        className="h-1 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--track-inactive)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(mProg.percent, 100)}%`,
                            backgroundColor:
                              mProg.state === 'red'
                                ? 'var(--crimson-solid)'
                                : mProg.state === 'amber'
                                  ? 'var(--amber-solid)'
                                  : 'var(--accent-solid)',
                          }}
                        />
                      </div>
                      <div
                        className="flex justify-between font-mono-num text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span>Budget {formatMoney(m.monthBudget.amount, m.monthBudget.currency)}</span>
                        <span>{mProg.percent}%</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Complete Entered Days Ledger (Money OR Career) */}
      <Card className="space-y-4" data-testid="history-day-ledger">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold">
              All entered days · {periodLabel}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {feature === 'money'
                ? `${filteredMoneyEntries.length} ${filteredMoneyEntries.length === 1 ? 'day' : 'days'} recorded — expand any row to see every entry & budget.`
                : `${filteredCareerEntries.length} ${filteredCareerEntries.length === 1 ? 'day' : 'days'} logged — expand any row to see activities & proof.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {period === 'year' && availableYearMonths.length > 1 && (
              <select
                aria-label="Filter entered days by month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="all">All months</option>
                {availableYearMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    {formatMonthLabel(mk)}
                  </option>
                ))}
              </select>
            )}

            {((feature === 'money' && moneyEntries.length > 0) ||
              (feature === 'career' && careerEntries.length > 0)) && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter date or note…"
                  aria-label="Filter entered days"
                  className="w-44 sm:w-52 rounded-lg border py-1.5 pl-8 pr-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {feature === 'money' ? (
          filteredMoneyEntries.length > 0 ? (
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredMoneyEntries.map(({ date, day, dayBudget, totals }) => {
                const status = mapMoneyHeatmapStatus(day);
                const cur = day?.currency ?? dayBudget?.currency ?? 'GHS';
                const expanded = Boolean(expandedDates[date]);
                const budgetProg =
                  dayBudget && totals && dayBudget.currency === cur
                    ? computeBudgetProgress(totals.spent, dayBudget.amount)
                    : null;
                const totalItems = (day?.expenses.length ?? 0) + (day?.incomes.length ?? 0);

                return (
                  <li key={date} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleExpand(date)}
                          aria-expanded={expanded}
                          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${formatDateWithYear(date)}`}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {expanded ? (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-num text-xs font-semibold">
                              {formatDateWithYear(date)}
                            </span>
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {formatShortWeekday(date)}
                            </span>
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-medium capitalize"
                              style={{
                                backgroundColor:
                                  status === 'profit' || status === 'no-spend'
                                    ? 'var(--emerald-soft)'
                                    : status === 'loss'
                                      ? 'var(--crimson-soft)'
                                      : 'var(--bg-subtle)',
                                color:
                                  status === 'profit' || status === 'no-spend'
                                    ? 'var(--emerald-text)'
                                    : status === 'loss'
                                      ? 'var(--crimson-text)'
                                      : 'var(--text-secondary)',
                              }}
                            >
                              {status === 'none' ? 'Budget only' : status}
                            </span>
                            {dayBudget && (
                              <span
                                className="font-mono-num rounded-md border px-1.5 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor:
                                    budgetProg?.state === 'red'
                                      ? 'var(--crimson-soft)'
                                      : 'var(--bg-canvas)',
                                  borderColor: 'var(--border-subtle)',
                                  color:
                                    budgetProg?.state === 'red'
                                      ? 'var(--crimson-text)'
                                      : 'var(--text-secondary)',
                                }}
                              >
                                Budget {formatMoney(dayBudget.amount, dayBudget.currency)}
                                {budgetProg ? ` (${budgetProg.percent}%)` : ''}
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-num"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <span>
                              {totalItems} {totalItems === 1 ? 'entry' : 'entries'}
                            </span>
                            {totals && (
                              <>
                                <span>In {formatMoney(totals.income, cur)}</span>
                                <span>Spent {formatMoney(totals.spent, cur)}</span>
                                {totals.savings > 0 && (
                                  <span style={{ color: 'var(--emerald-text)' }}>
                                    Saved {formatMoney(totals.savings, cur)}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pl-8 sm:pl-0 shrink-0">
                        {totals && (
                          <span
                            className="font-mono-num text-sm font-semibold"
                            style={{
                              color:
                                totals.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)',
                            }}
                          >
                            {totals.net >= 0 ? '+' : ''}
                            {formatMoney(totals.net, cur)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectDate(date)}
                          className="rounded-md border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          Inspect
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div
                        className="mt-3 ml-8 rounded-lg border p-3 space-y-2.5 text-xs"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        {day && day.expenses.length > 0 && (
                          <ul className="space-y-1.5">
                            {day.expenses.map((exp) => {
                              const cat = categoryMap.get(exp.categoryId);
                              return (
                                <li
                                  key={exp.id}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <CategoryIcon
                                      icon={cat?.icon ?? 'Tag'}
                                      color={resolveCategoryColor(exp.categoryId, resolvedTheme, cat?.color)}
                                    />
                                    <span className="font-medium truncate">
                                      {cat?.name ?? exp.categoryId}
                                    </span>
                                    <span
                                      className="rounded px-1 py-0.5 text-[10px] uppercase"
                                      style={{
                                        backgroundColor: 'var(--bg-subtle)',
                                        color: 'var(--text-muted)',
                                      }}
                                    >
                                      {exp.type}
                                    </span>
                                    {exp.note && (
                                      <span
                                        className="truncate"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        · {exp.note}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-mono-num font-medium shrink-0">
                                    -{formatMoney(exp.amount, exp.currency)}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {day && day.incomes.length > 0 && (
                          <ul className="space-y-1.5">
                            {day.incomes.map((inc) => (
                              <li
                                key={inc.id}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <ArrowDownLeft
                                    className="h-3.5 w-3.5"
                                    style={{ color: 'var(--emerald-text)' }}
                                    aria-hidden="true"
                                  />
                                  {inc.source || 'Income'}
                                </span>
                                <span
                                  className="font-mono-num font-medium"
                                  style={{ color: 'var(--emerald-text)' }}
                                >
                                  +{formatMoney(inc.amount, inc.currency)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {(!day || totalItems === 0) && (
                          <p style={{ color: 'var(--text-muted)' }}>
                            {day?.isNoSpend
                              ? 'Closed as a no-spend day.'
                              : 'No transactions logged on this date.'}
                          </p>
                        )}

                        {day?.closingBalance !== null && day?.closingBalance !== undefined && (
                          <div
                            className="border-t pt-2 font-mono-num text-[11px]"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            Wallet closing balance:{' '}
                            <strong style={{ color: 'var(--text-primary)' }}>
                              {formatMoney(day.closingBalance, cur)}
                            </strong>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
              {moneyEntries.length === 0
                ? `No money days recorded in ${periodLabel}.`
                : 'No matching days found for that filter.'}
            </p>
          )
        ) : filteredCareerEntries.length > 0 ? (
          <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {filteredCareerEntries.map((day) => {
              const status = mapCareerHeatmapStatus(day);
              const goal = goalMap.get(day.goalId);
              const isV2 = (day.scoringVersion ?? 1) === 2;
              const v2Entries = day.entries ?? [];
              const totalMinutes = isV2
                ? v2Entries.reduce((s, e) => s + e.minutes, 0)
                : day.activities.reduce((s, a) => s + a.minutes, 0);
              const hours = Number((totalMinutes / 60).toFixed(1));
              const expanded = Boolean(expandedDates[day.date]);

              return (
                <li key={day.date} className="py-3 first:pt-1 last:pb-1">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleExpand(day.date)}
                        aria-expanded={expanded}
                        aria-label={`${expanded ? 'Collapse' : 'Expand'} ${formatDateWithYear(day.date)}`}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-xs font-semibold">
                            {formatDateWithYear(day.date)}
                          </span>
                          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {formatShortWeekday(day.date)}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-medium capitalize"
                            style={{
                              backgroundColor:
                                status === 'emerald'
                                  ? 'var(--emerald-soft)'
                                  : status === 'crimson'
                                    ? 'var(--crimson-soft)'
                                    : 'var(--amber-soft)',
                              color:
                                status === 'emerald'
                                  ? 'var(--emerald-text)'
                                  : status === 'crimson'
                                    ? 'var(--crimson-text)'
                                    : 'var(--amber-text)',
                            }}
                          >
                            {status === 'rest' ? 'Rest day' : `${status} · ${day.score}/100`}
                          </span>
                          {goal && (
                            <span
                              className="text-[11px] truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {goal.jobTitle}
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-0.5 text-[11px] font-mono-num"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {day.result === 'rest'
                            ? 'Rest token used — streak preserved'
                            : isV2
                              ? `${v2Entries.length} ${v2Entries.length === 1 ? 'topic' : 'topics'} · ${hours}h logged${day.gate?.held ? ' · Held by gate' : ''}`
                              : `${day.activities.length} ${day.activities.length === 1 ? 'activity' : 'activities'} · ${hours}h logged`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pl-8 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => onInspectDate(day.date)}
                        className="rounded-md border px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        Inspect
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div
                      className="mt-3 ml-8 rounded-lg border p-3 space-y-2 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {day.result === 'rest' ? (
                        <p style={{ color: 'var(--text-secondary)' }}>
                          Rest token used for this date.
                        </p>
                      ) : isV2 && v2Entries.length > 0 ? (
                        <ul className="space-y-1.5">
                          {v2Entries.map((e) => (
                            <li key={e.id} className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">
                                  {e.topic}{' '}
                                  <span
                                    className="text-[10px]"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    · {e.skillTag} · {e.effectiveRating}/5
                                  </span>
                                </span>
                                <span className="font-mono-num">{e.minutes}m</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : day.activities.length > 0 ? (
                        <ul className="space-y-1.5">
                          {day.activities.map((a) => (
                            <li key={a.id} className="space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">
                                  {a.skillTag}{' '}
                                  <span
                                    className="uppercase text-[10px]"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    · {a.mode}
                                  </span>
                                </span>
                                <span className="font-mono-num">{a.minutes}m</span>
                              </div>
                              {a.description && (
                                <p style={{ color: 'var(--text-secondary)' }}>{a.description}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p style={{ color: 'var(--text-muted)' }}>No activities recorded.</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
            {careerEntries.length === 0
              ? `No career days logged in ${periodLabel}.`
              : 'No matching days found for that filter.'}
          </p>
        )}
      </Card>
    </div>
  );
}
