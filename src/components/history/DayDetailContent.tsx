import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  Lock,
  PenLine,
  Plus,
  Target,
} from 'lucide-react';
import { CoachNoteCard } from '../advice/CoachNoteCard';
import { CategoryIcon } from '../money/CategoryIcon';
import { EmptyStateIllustration } from '../ui/EmptyStateIllustration';
import { computeBudgetProgress } from '../../domain/budgets';
import { formatMoney } from '../../domain/currencies';
import { formatDateWithYear } from '../../domain/dates';
import {
  getEditEligibility,
  mapCareerHeatmapStatus,
  mapMoneyHeatmapStatus,
  type HistoryFeature,
} from '../../domain/history';
import { computeDayTotals } from '../../domain/money';
import { SCORING_CONFIG } from '../../domain/scoring';
import type { BudgetRecord, Category, Goal, GoalDay, MoneyDay } from '../../domain/types';

interface DayDetailContentProps {
  feature: HistoryFeature;
  date: string;
  today: string;
  moneyDay?: MoneyDay;
  goalDay?: GoalDay;
  dayBudget?: BudgetRecord;
  weekBudget?: BudgetRecord;
  monthBudget?: BudgetRecord;
  categories: readonly Category[];
  goals: readonly Goal[];
  onEditMoneyExpense: (date: string) => void;
  onEditMoneyIncome: (date: string) => void;
  onEditMoneyClose: (date: string) => void;
  onEditCareerLog: (date: string) => void;
}

export function DayDetailContent({
  feature,
  date,
  today,
  moneyDay,
  goalDay,
  dayBudget,
  weekBudget,
  monthBudget,
  categories,
  goals,
  onEditMoneyExpense,
  onEditMoneyIncome,
  onEditMoneyClose,
  onEditCareerLog,
}: DayDetailContentProps) {
  const isClosed = feature === 'money' ? Boolean(moneyDay?.closed) : Boolean(goalDay);
  const eligibility = getEditEligibility(feature, date, today, isClosed);
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const goalMap = new Map(goals.map((g) => [g.id, g]));

  if (feature === 'money') {
    const status = mapMoneyHeatmapStatus(moneyDay);
    const totals = moneyDay ? computeDayTotals(moneyDay) : null;
    const isDemo = import.meta.env.DEV && moneyDay?.demo === true;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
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
              {status === 'none' ? 'No entries' : status}
            </span>
            {moneyDay?.lateEntry && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }}
              >
                Late entry
              </span>
            )}
            {isDemo && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }}
              >
                Demo
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {eligibility.canEdit ? (
              <>
                <button
                  type="button"
                  onClick={() => onEditMoneyExpense(date)}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Expense
                </button>
                <button
                  type="button"
                  onClick={() => onEditMoneyIncome(date)}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Income
                </button>
                <button
                  type="button"
                  onClick={() => onEditMoneyClose(date)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--accent-solid)',
                    color: 'var(--accent-solid-fg)',
                  }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Close day
                </button>
              </>
            ) : (
              <span
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                {isClosed ? 'Closed & locked' : 'Read-only'}
              </span>
            )}
          </div>
        </div>

        {!eligibility.canEdit && eligibility.reason && (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {eligibility.reason}
          </p>
        )}

        {(dayBudget || weekBudget || monthBudget) && (
          <div
            className="rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            {dayBudget && (() => {
              const prog = computeBudgetProgress(totals?.spent ?? 0, dayBudget.amount);
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Lock className="h-3 w-3" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                    Daily budget:{' '}
                    <strong className="font-mono-num">
                      {formatMoney(dayBudget.amount, dayBudget.currency)}
                    </strong>
                  </span>
                  {prog && (
                    <span
                      className="font-mono-num font-medium"
                      style={{
                        color:
                          prog.state === 'red'
                            ? 'var(--crimson-text)'
                            : prog.state === 'amber'
                              ? 'var(--amber-text)'
                              : 'var(--emerald-text)',
                      }}
                    >
                      {prog.percent}% used (
                      {prog.remaining >= 0
                        ? `${formatMoney(prog.remaining, dayBudget.currency)} left`
                        : `${formatMoney(Math.abs(prog.remaining), dayBudget.currency)} over`}
                      )
                    </span>
                  )}
                </div>
              );
            })()}
            {(weekBudget || monthBudget) && (
              <div
                className="flex flex-wrap gap-3 font-mono-num text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {weekBudget && (
                  <span>
                    Week budget: <strong>{formatMoney(weekBudget.amount, weekBudget.currency)}</strong>
                  </span>
                )}
                {monthBudget && (
                  <span>
                    Month budget: <strong>{formatMoney(monthBudget.amount, monthBudget.currency)}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {!moneyDay || !totals ? (
          <div
            className="rounded-lg border py-8 px-4 text-center space-y-2.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex justify-center">
              <EmptyStateIllustration kind="calendar" />
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              No money entries were recorded on {formatDateWithYear(date)}.
            </p>
            {eligibility.canEdit && (
              <button
                type="button"
                onClick={() => onEditMoneyExpense(date)}
                className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium"
                style={{ backgroundColor: 'var(--accent-solid)', color: 'var(--accent-solid-fg)' }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Log this day
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border p-3.5 text-xs"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Income</div>
                <div className="font-mono-num text-sm font-semibold mt-0.5">
                  {formatMoney(totals.income, moneyDay.currency)}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Need + Want</div>
                <div className="font-mono-num text-sm font-semibold mt-0.5">
                  {formatMoney(totals.spent, moneyDay.currency)}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Savings</div>
                <div className="font-mono-num text-sm font-semibold mt-0.5" style={{ color: 'var(--emerald-text)' }}>
                  {formatMoney(totals.savings, moneyDay.currency)}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)' }}>Day Result</div>
                <div
                  className="font-mono-num text-sm font-semibold mt-0.5"
                  style={{ color: totals.net >= 0 ? 'var(--emerald-text)' : 'var(--crimson-text)' }}
                >
                  {totals.net > 0 ? '+' : ''}
                  {formatMoney(totals.net, moneyDay.currency)}
                </div>
              </div>
            </div>

            {(moneyDay.closingBalance !== null || (moneyDay.unknownAmount ?? 0) > 0) && (
              <div
                className="rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap justify-between gap-2"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                {moneyDay.closingBalance !== null && (
                  <span>
                    Wallet closing balance:{' '}
                    <strong className="font-mono-num">
                      {formatMoney(moneyDay.closingBalance, moneyDay.currency)}
                    </strong>
                  </span>
                )}
                {(moneyDay.unknownAmount ?? 0) > 0 && (
                  <span style={{ color: 'var(--amber-text)' }}>
                    Unknown reconciliation:{' '}
                    <strong className="font-mono-num">
                      {formatMoney(moneyDay.unknownAmount ?? 0, moneyDay.currency)}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {moneyDay.advice && <CoachNoteCard note={moneyDay.advice} label="Saved coach note" />}

            {/* Income entries */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Income ({moneyDay.incomes.length})
              </h3>
              {moneyDay.incomes.length > 0 ? (
                <ul className="divide-y rounded-lg border px-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  {moneyDay.incomes.map((inc) => (
                    <li
                      key={inc.id}
                      className="flex items-center justify-between py-2 text-xs"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span className="font-medium">{inc.source || 'Income'}</span>
                      <span className="font-mono-num font-semibold" style={{ color: 'var(--emerald-text)' }}>
                        +{formatMoney(inc.amount, inc.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No income logged.</p>
              )}
            </div>

            {/* Expense entries */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Expenses ({moneyDay.expenses.length})
              </h3>
              {moneyDay.expenses.length > 0 ? (
                <ul className="divide-y rounded-lg border px-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  {moneyDay.expenses.map((exp) => {
                    const cat = categoryMap.get(exp.categoryId);
                    return (
                      <li
                        key={exp.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CategoryIcon icon={cat?.icon ?? 'Tag'} color={cat?.color} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium truncate">{cat?.name ?? exp.categoryId}</span>
                              <span
                                className="rounded px-1 py-0.5 text-[10px] uppercase"
                                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
                              >
                                {exp.type}
                              </span>
                            </div>
                            {exp.note && (
                              <div className="truncate" style={{ color: 'var(--text-muted)' }}>
                                {exp.note}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="font-mono-num shrink-0 font-medium">
                          {formatMoney(exp.amount, exp.currency)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No expenses logged.</p>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ==================== CAREER DAY DETAILS ====================
  const status = mapCareerHeatmapStatus(goalDay);
  const dayGoal = goalDay ? goalMap.get(goalDay.goalId) : undefined;
  const isDemo = import.meta.env.DEV && goalDay?.demo === true;
  const dayExtensions = goals.flatMap((g) =>
    g.extensions
      .filter((ext) => ext.date === date)
      .map((ext) => ({ ...ext, jobTitle: g.jobTitle }))
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
            style={{
              backgroundColor:
                status === 'emerald'
                  ? 'var(--emerald-soft)'
                  : status === 'crimson'
                    ? 'var(--crimson-soft)'
                    : status === 'rest'
                      ? 'var(--amber-soft)'
                      : 'var(--bg-subtle)',
              color:
                status === 'emerald'
                  ? 'var(--emerald-text)'
                  : status === 'crimson'
                    ? 'var(--crimson-text)'
                    : status === 'rest'
                      ? 'var(--amber-text)'
                      : 'var(--text-secondary)',
            }}
          >
            {status === 'unlogged'
              ? 'Not logged'
              : status === 'rest'
                ? 'Rest day'
                : `${status} · ${goalDay?.score ?? 0}/100`}
          </span>
          {dayGoal && (
            <span
              className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            >
              {dayGoal.jobTitle}
            </span>
          )}
          {goalDay?.lateEntry && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }}
            >
              Late entry
            </span>
          )}
          {isDemo && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }}
            >
              Demo
            </span>
          )}
        </div>

        {eligibility.canEdit ? (
          <button
            type="button"
            onClick={() => onEditCareerLog(date)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-solid)', color: 'var(--accent-solid-fg)' }}
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            Log this day
          </button>
        ) : (
          <span
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <Lock className="h-3 w-3" aria-hidden="true" />
            {isClosed ? 'Closed & locked' : 'Read-only'}
          </span>
        )}
      </div>

      {!eligibility.canEdit && eligibility.reason && (
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {eligibility.reason}
        </p>
      )}

      {!goalDay ? (
        <div
          className="rounded-lg border py-8 px-4 text-center space-y-2.5"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
        >
          <Target className="h-6 w-6 mx-auto" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            No career log recorded on {formatDateWithYear(date)}.
          </p>
          {eligibility.canEdit && (
            <button
              type="button"
              onClick={() => onEditCareerLog(date)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--accent-solid)', color: 'var(--accent-solid-fg)' }}
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              Log this day
            </button>
          )}
        </div>
      ) : (
        <>
          {goalDay.result === 'rest' ? (
            <div
              className="rounded-lg border p-3.5 text-xs"
              style={{ backgroundColor: 'var(--amber-soft)', borderColor: 'var(--border-subtle)' }}
            >
              Rest token used on this day — neither green nor red, and streak preserved.
            </div>
          ) : (
            <>
              {/* Four Pillar Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  {
                    label: 'Execution & Output',
                    val: goalDay.breakdown.execution,
                    max: SCORING_CONFIG.pillarMax.execution,
                    reason: goalDay.breakdown.reasons.execution,
                  },
                  {
                    label: 'Skill Depth',
                    val: goalDay.breakdown.skillDepth,
                    max: SCORING_CONFIG.pillarMax.skillDepth,
                    reason: goalDay.breakdown.reasons.skillDepth,
                  },
                  {
                    label: 'Hiring Pipeline',
                    val: goalDay.breakdown.pipeline,
                    max: SCORING_CONFIG.pillarMax.pipeline,
                    reason: goalDay.breakdown.reasons.pipeline,
                  },
                  {
                    label: 'Specificity & Clarity',
                    val: goalDay.breakdown.specificity,
                    max: SCORING_CONFIG.pillarMax.specificity,
                    reason: goalDay.breakdown.reasons.specificity,
                  },
                ].map((p) => (
                  <div
                    key={p.label}
                    className="rounded-lg border p-3 text-xs space-y-1"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex justify-between font-semibold">
                      <span>{p.label}</span>
                      <span className="font-mono-num">{p.val}/{p.max}</span>
                    </div>
                    <p style={{ color: 'var(--text-secondary)' }}>{p.reason}</p>
                  </div>
                ))}
              </div>

              {goalDay.breakdown.missedPoints.length > 0 && (
                <div
                  className="rounded-lg border p-3 text-xs space-y-1"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="font-semibold">What would have added points</div>
                  <ul className="space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {goalDay.breakdown.missedPoints.slice(0, 4).map((m) => (
                      <li key={m}>• {m}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {goalDay.advice && <CoachNoteCard note={goalDay.advice} label="Saved coach note" />}

          {goalDay.result !== 'rest' && (
            <>
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Activities ({goalDay.activities.length})
                </h3>
                {goalDay.activities.length > 0 ? (
                  <ul className="divide-y rounded-lg border px-3" style={{ borderColor: 'var(--border-subtle)' }}>
                    {goalDay.activities.map((a) => (
                      <li key={a.id} className="py-2 text-xs space-y-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
                        <div className="flex justify-between gap-2">
                          <span className="font-medium">
                            {a.skillTag}{' '}
                            <span className="uppercase text-[10px]" style={{ color: 'var(--text-muted)' }}>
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
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No activities recorded.</p>
                )}
              </div>

              <div className="space-y-1.5 text-xs">
                <h3 className="font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Pipeline, proof &amp; tasks
                </h3>
                <div
                  className="rounded-lg border p-3 space-y-1.5"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                >
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Pipeline: </span>
                    <span>{goalDay.breakdown.reasons.pipeline}</span>
                  </div>
                  {goalDay.committedTaskText && (
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Committed task: </span>
                      <span>
                        {goalDay.committedTaskText} ({goalDay.committedTaskDone ?? 'unanswered'})
                      </span>
                    </div>
                  )}
                  {goalDay.proofLinks.length > 0 && (
                    <div className="space-y-0.5">
                      {goalDay.proofLinks.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-num inline-flex items-center gap-1 underline break-all"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          {url}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  )}
                  {goalDay.proofNote && (
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Proof note: </span>
                      <span>{goalDay.proofNote}</span>
                    </div>
                  )}
                  {goalDay.tomorrowTask && (
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Tomorrow&apos;s task: </span>
                      <span className="font-medium">{goalDay.tomorrowTask}</span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}

      {dayExtensions.length > 0 && (
        <div
          className="rounded-lg border p-3 text-xs space-y-1"
          style={{ backgroundColor: 'var(--amber-soft)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--amber-text)' }}>
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Goal adjustment recorded on this date</span>
          </div>
          {dayExtensions.map((ext, idx) => (
            <div key={idx} style={{ color: 'var(--text-secondary)' }}>
              {ext.jobTitle}:{' '}
              {ext.type === 'deadline_extended'
                ? `Deadline extended from ${formatDateWithYear(String(ext.previousValue))} to ${formatDateWithYear(String(ext.newValue))}`
                : `Daily target raised from ${ext.previousValue}h to ${ext.newValue}h`}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
