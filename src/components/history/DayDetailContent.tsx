import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Lock,
  PenLine,
  Plus,
  Target,
} from 'lucide-react';
import { CoachNoteCard } from '../advice/CoachNoteCard';
import { QuizBreakdownSection } from '../career/QuizBreakdownSection';
import { CategoryIcon } from '../money/CategoryIcon';
import { EmptyStateIllustration } from '../ui/EmptyStateIllustration';
import { StatusChip } from '../ui/StatusChip';
import { APP_CONFIG } from '../../config/app-config';
import { computeBudgetProgress } from '../../domain/budgets';
import { resolveCategoryColor } from '../../domain/contrast';
import { formatMoney } from '../../domain/currencies';
import { useResolvedTheme } from '../../hooks/useTheme';
import { formatDateWithYear } from '../../domain/dates';
import { CUTOFF_COPY } from '../../domain/day-status';
import {
  getEditEligibility,
  mapCareerHeatmapStatus,
  mapMoneyHeatmapStatus,
  type HistoryFeature,
} from '../../domain/history';
import { computeDayTotals } from '../../domain/money';
import { SCORING_CONFIG } from '../../domain/scoring';
import type {
  BudgetRecord,
  Category,
  Goal,
  GoalDay,
  MoneyDay,
  OpenQuestion,
  QuizSession,
} from '../../domain/types';

interface DayDetailContentProps {
  feature: HistoryFeature;
  date: string;
  today: string;
  now?: Date;
  cutoffTime?: string;
  firstUsedDate?: string | null;
  moneyDay?: MoneyDay;
  goalDay?: GoalDay;
  quizSession?: QuizSession | null;
  openQuestions?: readonly OpenQuestion[];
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
  now,
  cutoffTime,
  firstUsedDate,
  moneyDay,
  goalDay,
  quizSession = null,
  openQuestions = [],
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
  const resolvedTheme = useResolvedTheme();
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
            <StatusChip
              variant={
                status === 'profit' || status === 'no-spend'
                  ? 'emerald'
                  : status === 'loss'
                    ? 'rose'
                    : 'neutral'
              }
              className="capitalize"
            >
              {status === 'none' ? 'No entries' : status}
            </StatusChip>
            {moneyDay?.lateEntry && <StatusChip variant="amber">Late entry</StatusChip>}
            {isDemo && <StatusChip variant="amber">Demo</StatusChip>}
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
                  className="btn-ink btn-tactile inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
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
                {isClosed ? 'Closed & locked' : date < today ? 'Past day · Locked' : 'Read-only'}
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
            className={`rounded-lg border py-8 px-4 text-center space-y-2.5 ${!eligibility.canEdit && date < today ? 'nimbus-vault-surface' : ''}`}
            style={{
              backgroundColor: !eligibility.canEdit && date < today ? undefined : 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex justify-center">
              <EmptyStateIllustration kind={!eligibility.canEdit && date < today ? 'vault' : 'calendar'} />
            </div>
            {!eligibility.canEdit && date < today && (
              <div className="text-sm font-semibold tracking-tight">Sealed in the vault</div>
            )}
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              No money entries were recorded on {formatDateWithYear(date)}.
            </p>
            {eligibility.canEdit && (
              <button
                type="button"
                onClick={() => onEditMoneyExpense(date)}
                className="btn-ink btn-tactile inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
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
                          <CategoryIcon
                            icon={cat?.icon ?? 'Tag'}
                            color={resolveCategoryColor(exp.categoryId, resolvedTheme, cat?.color)}
                          />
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
  const status = mapCareerHeatmapStatus(goalDay, {
    date,
    now,
    cutoffTime,
    firstUsedDate,
  });
  const isMissedPastRed = !goalDay && status === 'crimson';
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
          <StatusChip
            variant={
              goalDay?.result === 'pendingQuiz'
                ? 'amber'
                : status === 'emerald'
                  ? 'emerald'
                  : status === 'crimson'
                    ? 'rose'
                    : status === 'rest'
                      ? 'brand'
                      : 'neutral'
            }
            className="capitalize"
          >
            {goalDay?.result === 'pendingQuiz'
              ? 'AI check pending'
              : status === 'open'
                ? CUTOFF_COPY.openLabel
                : isMissedPastRed
                  ? 'Missed · Red'
                  : status === 'unlogged'
                    ? CUTOFF_COPY.notLoggedLabel
                    : status === 'rest'
                      ? 'Rest day'
                      : `${status} · ${goalDay?.score ?? 0}/100`}
          </StatusChip>
          {dayGoal && (
            <StatusChip variant="neutral">{dayGoal.jobTitle}</StatusChip>
          )}
          {goalDay?.lateEntry && <StatusChip variant="amber">Late entry</StatusChip>}
          {isDemo && <StatusChip variant="amber">Demo</StatusChip>}
        </div>

        {eligibility.canEdit ? (
          <button
            type="button"
            onClick={() => onEditCareerLog(date)}
            className="btn-ink btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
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
          className={`rounded-lg border py-8 px-4 text-center space-y-2.5 ${!eligibility.canEdit && date < today ? 'nimbus-vault-surface' : ''}`}
          style={{
            backgroundColor: !eligibility.canEdit && date < today ? undefined : 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex justify-center">
            {!eligibility.canEdit && date < today ? (
              <EmptyStateIllustration kind="vault" />
            ) : (
              <Target className="h-6 w-6 mx-auto" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            )}
          </div>
          <div className="text-sm font-semibold tracking-tight">
            {isMissedPastRed
              ? 'Missed day — marked red'
              : !eligibility.canEdit && date < today
                ? 'Not logged (before start)'
                : status === 'open'
                  ? CUTOFF_COPY.openLabel
                  : CUTOFF_COPY.notLoggedLabel}
          </div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {isMissedPastRed
              ? `${formatDateWithYear(date)} passed without a log, so it is marked red. Past days stay locked.`
              : status === 'unlogged' && date === today && eligibility.canEdit
                ? CUTOFF_COPY.bannerMessage
                : eligibility.canEdit
                  ? `No career log recorded on ${formatDateWithYear(date)}.`
                  : date < today
                    ? `${formatDateWithYear(date)} was before you started tracking in Nimbus.`
                    : eligibility.reason ?? CUTOFF_COPY.lockedWindowReason}
          </p>
          {eligibility.canEdit && (
            <button
              type="button"
              onClick={() => onEditCareerLog(date)}
              className="btn-ink btn-tactile inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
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
          ) : goalDay.result === 'pendingQuiz' ? (
            <div
              data-testid="history-pending-detail"
              className="rounded-lg border p-3.5 text-xs space-y-2"
              style={{
                backgroundColor: 'var(--amber-soft)',
                borderColor: 'color-mix(in srgb, var(--amber-solid) 40%, var(--border-subtle))',
              }}
            >
              <div className="font-semibold" style={{ color: 'var(--amber-text)' }}>
                AI check pending
              </div>
              <p style={{ color: 'var(--text-primary)' }}>
                Self-assessment is sealed ({goalDay.entries?.length ?? 0} topics). Grade remains hidden until the AI check finishes or local midnight passes.
              </p>
            </div>
          ) : (goalDay.scoringVersion ?? 1) >= 2 ? (
            <div
              className="space-y-3"
              data-testid={goalDay.scoringVersion === 3 ? 'history-v3-detail' : 'history-v2-detail'}
            >
              {goalDay.scoringVersion === 3 && (
                <QuizBreakdownSection
                  day={goalDay}
                  quizSession={quizSession}
                  compact
                />
              )}
              {/* V2/V3 Gate Banner if held */}
              {goalDay.gate?.held && (
                <div
                  className="rounded-lg border p-3 text-xs space-y-1"
                  style={{
                    backgroundColor: 'var(--amber-soft)',
                    borderColor: 'color-mix(in srgb, var(--amber-solid) 40%, var(--border-subtle))',
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--amber-text)' }}>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Learning grade {goalDay.learningGrade ?? goalDay.score}, held at {APP_CONFIG.understandingLog.gateCapScore} by the gate
                    </span>
                  </div>
                  <ul className="space-y-0.5" style={{ color: 'var(--text-primary)' }}>
                    {goalDay.gate.reasons.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* V2 Per-Entry Table */}
              <div
                className="rounded-lg border overflow-hidden"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span className="font-semibold">
                    Understanding log ({goalDay.entries?.length ?? 0} topics)
                  </span>
                  <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Quality: {goalDay.qualityMinutes ?? 0}m · Grade: {goalDay.learningGrade ?? goalDay.score}
                  </span>
                </div>
                <div
                  className="responsive-entry-table"
                  tabIndex={0}
                  role="region"
                  aria-label="Understanding log entries"
                >
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                        <th className="px-3 py-1.5 font-medium">Topic</th>
                        <th className="px-2.5 py-1.5 font-medium">Rating</th>
                        <th className="px-2.5 py-1.5 font-medium text-right">Time</th>
                        <th className="px-3 py-1.5 font-medium text-right">Quality</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {(goalDay.entries ?? []).map((entry) => {
                        const effMeta = APP_CONFIG.understandingLog.ratings[entry.effectiveRating];
                        return (
                          <tr key={entry.id} style={{ borderColor: 'var(--border-subtle)' }}>
                            <td className="px-3 py-2 align-top" data-primary="true" data-label="Topic">
                              <div className="font-medium break-words" style={{ overflowWrap: 'anywhere' }}>
                                {entry.topic}
                              </div>
                              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {entry.skillTag}
                              </div>
                            </td>
                            <td className="px-2.5 py-2 align-top" data-label="Rating">
                              <div className="min-w-0">
                                <div className="font-mono-num font-semibold">
                                  {entry.effectiveRating}/5 {effMeta.word}
                                  {entry.effectiveRating !== entry.rating ? ` (from ${entry.rating})` : ''}
                                </div>
                                {entry.downgradeReason && (
                                  <div className="text-[10px] break-words" style={{ color: 'var(--amber-text)' }}>
                                    {entry.downgradeReason}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="px-2.5 py-2 align-top text-right font-mono-num whitespace-nowrap" data-label="Time">
                              {entry.minutes}m
                            </td>
                            <td className="px-3 py-2 align-top text-right font-mono-num font-semibold whitespace-nowrap" data-label="Quality">
                              {entry.qualityMinutes}m
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Open Questions created on this date */}
              {(() => {
                const createdOnDate = openQuestions.filter(
                  (q) => q.goalId === goalDay.goalId && q.createdDate === goalDay.date
                );
                if (createdOnDate.length === 0) return null;
                return (
                  <div
                    className="rounded-lg border p-3 text-xs space-y-1.5"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <HelpCircle className="h-3.5 w-3.5" style={{ color: 'var(--amber-text)' }} aria-hidden="true" />
                      <span>Open questions logged ({createdOnDate.length})</span>
                    </div>
                    <ul className="space-y-1">
                      {createdOnDate.map((q) => (
                        <li key={q.id} className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-medium">{q.topic}: </span>
                            <span style={{ color: 'var(--text-secondary)' }}>{q.text}</span>
                          </div>
                          <StatusChip variant={q.status === 'resolved' ? 'emerald' : 'amber'}>
                            {q.status === 'resolved' ? 'Resolved' : 'Open'}
                          </StatusChip>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}

              {(goalDay.tomorrowTask || (goalDay.focusTopics?.length ?? 0) > 0) && (
                <div
                  className="rounded-lg border p-3 text-xs space-y-1.5"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
                >
                  {goalDay.tomorrowTask && (
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Tomorrow&apos;s task: </span>
                      <span className="font-medium">{goalDay.tomorrowTask}</span>
                    </div>
                  )}
                  {(goalDay.focusTopics?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span style={{ color: 'var(--text-muted)' }}>Focus topics:</span>
                      {(goalDay.focusTopics ?? []).map((ft) => (
                        <StatusChip key={ft.id} variant="brand">
                          {ft.topic}
                        </StatusChip>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4" data-testid="history-v1-detail">
              {/* Legacy v1 Four Pillar Breakdown */}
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
            </div>
          )}

          {goalDay.advice && <CoachNoteCard note={goalDay.advice} label="Saved coach note" />}

          {goalDay.result !== 'rest' && (goalDay.scoringVersion ?? 1) !== 2 && (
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
