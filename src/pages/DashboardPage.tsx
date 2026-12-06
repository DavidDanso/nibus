import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  Lock,
  PenLine,
  Plus,
  Target,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { AnimatedMoney, AnimatedNumber } from '../components/ui/AnimatedNumber';
import { StreakFlame } from '../components/ui/StreakFlame';
import { PageSkeleton } from '../components/ui/Skeleton';
import { useMotionLevel } from '../motion/MotionProvider';
import { MOTION_DURATIONS, MOTION_EASINGS, MOTION_LIMITS } from '../motion/tokens';
import { DailyCapRing } from '../components/money/DailyCapRing';
import { JourneyProgressRing } from '../components/career/JourneyProgressRing';
import { StarterWeekChecklist } from '../components/dashboard/StarterWeekChecklist';
import { APP_CONFIG } from '../config/app-config';
import { downloadNimbusBackup } from '../db/backup';
import { setOrUpdateBudget } from '../db/budget-actions';
import { db } from '../db/database';
import { CURRENCY_MAP, formatMoney } from '../domain/currencies';
import {
  formatDateWithYear,
  formatDisplayDate,
  getGreeting,
  getLastNDays,
} from '../domain/dates';
import {
  computeDailyCapStatus,
  computeDayTotals,
  computeMoneyStreak,
  getMoneyDayVisualStatus,
} from '../domain/money';
import {
  computeCareerStreak,
  computeJourneyProgress,
  getYesterdayCommittedTask,
} from '../domain/career';
import {
  computeBackupReminder,
  computeStarterWeekStatus,
} from '../domain/progression';
import { useToday } from '../hooks/useToday';

interface DashboardPageProps {
  onNewExpense: () => void;
  onNewIncome: () => void;
  onCloseDay: (date: string) => void;
  onLogCareer: (date: string) => void;
  onToast: (message: string) => void;
}

// Play Dashboard staggered entrance once per browser session, not on every re-render
let hasPlayedDashboardEntrance = false;

export function DashboardPage({
  onNewExpense,
  onNewIncome,
  onCloseDay,
  onLogCareer,
  onToast,
}: DashboardPageProps) {
  const today = useToday();
  const { level: motionLevel } = useMotionLevel();
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [quickBudgetInput, setQuickBudgetInput] = useState('');
  const [quickBudgetError, setQuickBudgetError] = useState<string | null>(null);
  const [savingQuickBudget, setSavingQuickBudget] = useState(false);
  const [shouldStagger] = useState(() => !hasPlayedDashboardEntrance);

  useEffect(() => {
    hasPlayedDashboardEntrance = true;
  }, []);

  // Single combined live query prevents cascading re-renders on multi-table writes
  const dashboardData = useLiveQuery(async () => {
    const [settings, goals, allMoneyDays, allGoalDays, todayBudget] = await Promise.all([
      db.settings.get('default'),
      db.goals.toArray(),
      db.moneyDays.toArray(),
      db.goalDays.toArray(),
      db.budgets.get(`day:${today}`),
    ]);
    return { settings, goals, allMoneyDays, allGoalDays, todayBudget };
  }, [today]);

  const last7 = useMemo(() => getLastNDays(today, 7), [today]);

  const derived = useMemo(() => {
    if (!dashboardData?.settings) return null;
    const { settings, goals, allMoneyDays, allGoalDays, todayBudget } = dashboardData;

    const activeGoal =
      goals.find((g) => g.status === 'active') ?? goals[0] ?? null;

    const moneyDayMap = new Map(allMoneyDays.map((d) => [d.date, d]));
    const goalDayMap = new Map(
      allGoalDays
        .filter((d) => !activeGoal || d.goalId === activeGoal.id)
        .map((d) => [d.date, d])
    );

    const todayMoney = moneyDayMap.get(today);
    const todayCareer = goalDayMap.get(today);

    const moneyStreak = computeMoneyStreak(allMoneyDays, today);
    const careerStreak = computeCareerStreak(allGoalDays, today);

    const careerProgress = activeGoal
      ? computeJourneyProgress(
          activeGoal,
          allGoalDays,
          today,
          settings.restTokensPerWeek ?? APP_CONFIG.defaults.restTokensPerWeek
        )
      : null;

    const committedTaskToday = getYesterdayCommittedTask(allGoalDays, today);
    const starterStatus = computeStarterWeekStatus({
      settings,
      moneyDays: allMoneyDays.filter((d) => d.demo !== true),
      goalDays: allGoalDays.filter((d) => d.demo !== true),
      goals,
      today,
    });
    const backupReminder = computeBackupReminder(settings, today);

    return {
      settings,
      activeGoal,
      moneyDayMap,
      goalDayMap,
      todayMoney,
      todayBudget,
      todayCareer,
      moneyStreak,
      careerStreak,
      careerProgress,
      committedTaskToday,
      starterStatus,
      backupReminder,
    };
  }, [dashboardData, today]);

  if (!derived) {
    return <PageSkeleton />;
  }

  const {
    settings,
    activeGoal,
    moneyDayMap,
    goalDayMap,
    todayMoney,
    todayBudget,
    todayCareer,
    moneyStreak,
    careerStreak,
    careerProgress,
    committedTaskToday,
    starterStatus,
    backupReminder,
  } = derived;

  const todayTotals = todayMoney ? computeDayTotals(todayMoney) : null;
  const todayVisualStatus = getMoneyDayVisualStatus(todayMoney);
  const effectiveCurrency = todayMoney?.currency ?? settings.currency;
  const capStatus =
    todayBudget && todayBudget.currency === effectiveCurrency
      ? computeDailyCapStatus(todayTotals?.spent ?? 0, todayBudget.amount)
      : null;

  const handleSetQuickTodayBudget = async (e: FormEvent) => {
    e.preventDefault();
    setQuickBudgetError(null);
    const parsed = Number(quickBudgetInput);
    if (!quickBudgetInput.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      setQuickBudgetError('Enter an amount > 0.');
      return;
    }
    setSavingQuickBudget(true);
    try {
      const saved = await setOrUpdateBudget({
        period: 'day',
        periodKey: today,
        amount: parsed,
        currency: effectiveCurrency,
        today,
      });
      setQuickBudgetInput('');
      onToast(
        `Today's budget locked at ${formatMoney(saved.amount, saved.currency)}.`
      );
    } catch (err) {
      setQuickBudgetError(
        err instanceof Error && err.message ? err.message : 'Could not set budget.'
      );
    } finally {
      setSavingQuickBudget(false);
    }
  };

  const showWelcomeBack =
    !welcomeDismissed &&
    moneyStreak.daysSinceLastClosed !== null &&
    moneyStreak.daysSinceLastClosed >= 2 &&
    !todayMoney?.closed;

  const showTodayReminder = (!todayMoney?.closed || !todayCareer) && !showWelcomeBack;

  const handleQuickBackup = async () => {
    await downloadNimbusBackup(today);
    onToast(`Exported nimbus-backup-${today}.json.`);
  };

  const entrance = (index: number) =>
    shouldStagger && motionLevel !== 'off'
      ? {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: MOTION_DURATIONS.normal,
            delay: index * MOTION_LIMITS.staggerStep,
            ease: MOTION_EASINGS.out,
          },
        }
      : {};

  return (
    <div className="space-y-6">
      {/* Header row */}
      <motion.div
        {...entrance(0)}
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {getGreeting()}
          </h1>
          <p className="font-mono-num mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            {formatDisplayDate(today)}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {todayMoney?.closed ? (
            <span
              data-testid="dashboard-money-locked"
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Today&apos;s money closed
            </span>
          ) : (
            <>
              <button
                type="button"
                onClick={onNewExpense}
                className="btn-primary-sheen btn-tactile inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--accent-solid)',
                  color: 'var(--accent-solid-fg)',
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Expense
                <kbd className="font-mono-num ml-1 rounded bg-white/15 px-1.5 py-0.5 text-[11px]">
                  E
                </kbd>
              </button>
              <button
                type="button"
                onClick={onNewIncome}
                className="btn-tactile inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Income
                <kbd
                  className="font-mono-num ml-1 rounded border px-1.5 py-0.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  I
                </kbd>
              </button>
            </>
          )}
        </div>
      </motion.div>

      {/* Gentle 30-day / Post-7-day Backup Reminder Banner */}
      {backupReminder.shouldRemind && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs"
          style={{
            backgroundColor: 'var(--amber-soft)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div style={{ color: 'var(--amber-text)' }}>
            <span className="font-semibold">
              {backupReminder.reason === 'overdue'
                ? `Last backup was ${backupReminder.daysSinceBackup} days ago.`
                : 'No backup exported yet.'}
            </span>{' '}
            <span style={{ color: 'var(--text-secondary)' }}>
              All Nimbus data lives locally in this browser — export a quick JSON copy to keep it safe.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleQuickBackup()}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            style={{
              backgroundColor: 'var(--accent-solid)',
              color: 'var(--accent-solid-fg)',
            }}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export backup
          </button>
        </div>
      )}

      {/* Starter Week Checklist (first 7 days; auto-hides when complete) */}
      <StarterWeekChecklist status={starterStatus} />

      {/* Committed Task Banner if one exists for today */}
      {committedTaskToday && (
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
              Today&apos;s committed task
            </div>
            <div className="mt-0.5 font-medium truncate">{committedTaskToday}</div>
          </div>
          {!todayCareer && (
            <button
              type="button"
              onClick={() => onLogCareer(today)}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              Log career (L)
            </button>
          )}
        </div>
      )}

      {/* Gentle Welcome-Back Banner after absence */}
      {showWelcomeBack && (
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div>
            <div className="font-medium">Welcome back</div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              You can catch up on recent days or start fresh today — no backfill required.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/money"
              className="rounded-lg border px-3 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              Catch up
            </Link>
            <button
              type="button"
              onClick={() => setWelcomeDismissed(true)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--accent-solid)',
                color: 'var(--accent-solid-fg)',
              }}
            >
              Start fresh today
            </button>
          </div>
        </div>
      )}

      {/* Subtle Today Unclosed/Unlogged Reminder */}
      {showTodayReminder && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>
            {!todayMoney?.closed && !todayCareer
              ? "Today's money and career logs are still open."
              : !todayMoney?.closed
                ? "Today's money log is still open."
                : "Today's career log hasn't been recorded yet."}
          </span>
          <div className="flex items-center gap-3">
            {!todayMoney?.closed && (
              <button
                type="button"
                onClick={() => onCloseDay(today)}
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--accent-text)' }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Close money (C)
              </button>
            )}
            {!todayCareer && (
              <button
                type="button"
                onClick={() => onLogCareer(today)}
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--emerald-text)' }}
              >
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                Log career (L)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Streaks strip with layered SVG flame tiers */}
      <motion.div {...entrance(1)} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card interactive className="flex items-center justify-between gap-3 py-3.5">
          <div className="flex items-center gap-3">
            <StreakFlame
              streak={moneyStreak.current}
              variant="money"
              isBroken={moneyStreak.isBroken}
            />
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Money streak
              </div>
              <div className="font-mono-num text-base font-semibold">
                <AnimatedNumber value={moneyStreak.current} /> closed {moneyStreak.current === 1 ? 'day' : 'days'}
              </div>
            </div>
          </div>

          {moneyStreak.isBroken ? (
            <motion.button
              type="button"
              initial={motionLevel !== 'off' ? { scale: 1 } : false}
              animate={motionLevel !== 'off' ? { scale: [1, 1.04, 1] } : undefined}
              transition={{ duration: 0.45, ease: MOTION_EASINGS.out }}
              onClick={() => onCloseDay(today)}
              className="btn-tactile rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-solid)',
                color: 'var(--accent-text)',
              }}
            >
              Get back on track
            </motion.button>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {todayMoney?.closed ? 'Today closed' : 'Close today to grow'}
            </span>
          )}
        </Card>

        <Card interactive className="flex items-center justify-between gap-3 py-3.5">
          <div className="flex items-center gap-3">
            <StreakFlame
              streak={careerStreak.current}
              variant="career"
              isBroken={careerStreak.isBroken}
            />
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Career streak
              </div>
              <div className="font-mono-num text-base font-semibold">
                <AnimatedNumber value={careerStreak.current} /> logged {careerStreak.current === 1 ? 'day' : 'days'}
              </div>
            </div>
          </div>

          {careerStreak.isBroken ? (
            <motion.button
              type="button"
              initial={motionLevel !== 'off' ? { scale: 1 } : false}
              animate={motionLevel !== 'off' ? { scale: [1, 1.04, 1] } : undefined}
              transition={{ duration: 0.45, ease: MOTION_EASINGS.out }}
              onClick={() => onLogCareer(today)}
              className="btn-tactile rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                backgroundColor: 'var(--emerald-soft)',
                borderColor: 'var(--emerald-solid)',
                color: 'var(--emerald-text)',
              }}
            >
              Get back on track
            </motion.button>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {todayCareer
                ? todayCareer.result === 'rest'
                  ? 'Rest day (streak intact)'
                  : 'Today logged'
                : 'Log today to grow'}
            </span>
          )}
        </Card>
      </motion.div>

      {/* Primary Today Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <motion.div {...entrance(2)} className="flex flex-col">
        <Card interactive className="flex-1 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <Wallet className="h-4 w-4" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
              <h2 className="text-base font-semibold">Money Today</h2>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                backgroundColor:
                  todayVisualStatus === 'profit' || todayVisualStatus === 'no-spend'
                    ? 'var(--emerald-soft)'
                    : todayVisualStatus === 'loss'
                      ? 'var(--crimson-soft)'
                      : 'var(--bg-subtle)',
                color:
                  todayVisualStatus === 'profit' || todayVisualStatus === 'no-spend'
                    ? 'var(--emerald-text)'
                    : todayVisualStatus === 'loss'
                      ? 'var(--crimson-text)'
                      : 'var(--text-secondary)',
              }}
            >
              {todayVisualStatus === 'open'
                ? 'Open'
                : todayVisualStatus === 'no-spend'
                  ? 'Closed · No-spend'
                  : todayVisualStatus === 'profit'
                    ? 'Closed · Profit'
                    : 'Closed · Loss'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {!todayMoney || (!todayMoney.closed && (todayTotals?.entryCount ?? 0) === 0) ? (
              <div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No entries logged yet today. Open days are never treated as zero.
                </p>
                <div className="mt-2.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Currency:{' '}
                  <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                    {settings.currency}
                  </strong>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {todayMoney.closed ? 'Day Result' : 'Running net'}
                </div>
                <div
                  data-flip-money-total="true"
                  data-confetti-origin="money"
                  className="text-2xl font-semibold"
                  style={{
                    color:
                      (todayTotals?.net ?? 0) >= 0
                        ? 'var(--emerald-text)'
                        : 'var(--crimson-text)',
                  }}
                >
                  <AnimatedMoney
                    amount={todayTotals?.net ?? 0}
                    currency={todayMoney.currency}
                    showPlusSign
                  />
                </div>
                <div className="flex flex-wrap gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <span>
                    In:{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      <AnimatedMoney amount={todayTotals?.income ?? 0} currency={todayMoney.currency} />
                    </strong>
                  </span>
                  <span>
                    Out:{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      <AnimatedMoney amount={todayTotals?.spent ?? 0} currency={todayMoney.currency} />
                    </strong>
                  </span>
                  {(todayTotals?.savings ?? 0) > 0 && (
                    <span>
                      Saved:{' '}
                      <strong className="font-mono-num" style={{ color: 'var(--emerald-text)' }}>
                        <AnimatedMoney amount={todayTotals?.savings ?? 0} currency={todayMoney.currency} />
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}

            {capStatus && (
              <DailyCapRing
                status={capStatus}
                currency={effectiveCurrency}
                size={58}
                label="Daily budget"
              />
            )}
          </div>

          {!todayBudget && !todayMoney?.closed && (
            <form
              onSubmit={handleSetQuickTodayBudget}
              className="rounded-lg border px-3 py-2.5 space-y-1.5"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  How much is today&apos;s budget?
                </span>
                <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Locks once set
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <span
                    className="font-mono-num pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {CURRENCY_MAP[effectiveCurrency].symbol}
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    required
                    aria-label="Today's budget amount"
                    placeholder="0.00"
                    value={quickBudgetInput}
                    onChange={(e) => setQuickBudgetInput(e.target.value)}
                    className="font-mono-num w-full rounded-md border py-1.5 pr-2.5 pl-8 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingQuickBudget}
                  className="btn-tactile shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--accent-solid)',
                    color: 'var(--accent-solid-fg)',
                  }}
                >
                  {savingQuickBudget ? 'Setting…' : 'Set budget'}
                </button>
              </div>
              {quickBudgetError && (
                <p role="alert" className="text-[11px] font-medium" style={{ color: 'var(--crimson-text)' }}>
                  {quickBudgetError}
                </p>
              )}
            </form>
          )}

          {/* 7-day Money strip */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Last 7 days</span>
              <div className="flex items-center gap-3">
                {todayMoney?.closed ? (
                  <span
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Locked
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCloseDay(today)}
                    className="font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Close day
                  </button>
                )}
                <Link to="/money" className="font-medium" style={{ color: 'var(--accent-text)' }}>
                  Open Money →
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {last7.map((d) => {
                const status = getMoneyDayVisualStatus(moneyDayMap.get(d));
                const dotColor =
                  status === 'profit'
                    ? 'var(--emerald-solid)'
                    : status === 'loss'
                      ? 'var(--crimson-solid)'
                      : status === 'no-spend'
                        ? 'var(--accent-solid)'
                        : 'var(--border-strong)';
                return (
                  <div
                    key={d}
                    title={`${formatDateWithYear(d)}: ${status}`}
                    className="flex flex-col items-center rounded-md border py-1.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: d === today ? 'var(--accent-solid)' : 'var(--border-subtle)',
                    }}
                  >
                    <span className="font-mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {d.slice(8)}
                    </span>
                    <span
                      className="mt-1 h-2 w-2 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
        </motion.div>

        <motion.div {...entrance(3)} className="flex flex-col">
        <Card interactive className="flex-1 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <Target className="h-4 w-4" style={{ color: 'var(--emerald-text)' }} aria-hidden="true" />
              <h2 className="text-base font-semibold">Career Today</h2>
            </div>
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                backgroundColor:
                  todayCareer?.result === 'green'
                    ? 'var(--emerald-soft)'
                    : todayCareer?.result === 'red'
                      ? 'var(--crimson-soft)'
                      : todayCareer?.result === 'rest'
                        ? 'var(--amber-soft)'
                        : 'var(--bg-subtle)',
                color:
                  todayCareer?.result === 'green'
                    ? 'var(--emerald-text)'
                    : todayCareer?.result === 'red'
                      ? 'var(--crimson-text)'
                      : todayCareer?.result === 'rest'
                        ? 'var(--amber-text)'
                        : 'var(--text-secondary)',
              }}
            >
              {todayCareer
                ? todayCareer.result === 'rest'
                  ? 'Rest day'
                  : `${todayCareer.result === 'green' ? 'Green' : 'Red'} · ${todayCareer.score}`
                : 'Not logged'}
            </span>
          </div>

          {activeGoal && careerProgress ? (
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="text-sm font-semibold truncate">{activeGoal.jobTitle}</div>
                {todayCareer && todayCareer.result !== 'rest' ? (
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="text-2xl font-semibold"
                      style={{
                        color:
                          todayCareer.result === 'green'
                            ? 'var(--emerald-text)'
                            : 'var(--crimson-text)',
                      }}
                    >
                      <AnimatedNumber value={Math.round(todayCareer.score)} />
                    </span>
                    <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                      / 100 today
                    </span>
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {careerProgress.projectionText}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <span>
                    Greens:{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      <AnimatedNumber value={careerProgress.greensCount} /> / {careerProgress.greensNeeded}
                    </strong>
                  </span>
                  <span>
                    Deadline:{' '}
                    <strong className="font-mono-num" style={{ color: 'var(--text-primary)' }}>
                      {formatDateWithYear(activeGoal.deadline)} ({careerProgress.daysLeft}d)
                    </strong>
                  </span>
                </div>
              </div>

              <JourneyProgressRing
                greensCount={careerProgress.greensCount}
                greensNeeded={careerProgress.greensNeeded}
              />
            </div>
          ) : (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No active career goal set.
            </p>
          )}

          {/* 7-day Career strip */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Last 7 days</span>
              <div className="flex items-center gap-3">
                {todayCareer ? (
                  <span
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Locked
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onLogCareer(today)}
                    className="font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Log day (L)
                  </button>
                )}
                <Link to="/career" className="font-medium" style={{ color: 'var(--accent-text)' }}>
                  Open Career →
                </Link>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {last7.map((d) => {
                const entry = goalDayMap.get(d);
                const status = entry?.result ?? 'unlogged';
                const dotColor =
                  status === 'green'
                    ? 'var(--emerald-solid)'
                    : status === 'red'
                      ? 'var(--crimson-solid)'
                      : status === 'rest'
                        ? 'var(--amber-solid)'
                        : 'var(--border-strong)';
                return (
                  <div
                    key={d}
                    title={`${formatDateWithYear(d)}: ${status}${entry && entry.result !== 'rest' ? ` (${entry.score})` : ''}`}
                    className="flex flex-col items-center rounded-md border py-1.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: d === today ? 'var(--accent-solid)' : 'var(--border-subtle)',
                    }}
                  >
                    <span className="font-mono-num text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {d.slice(8)}
                    </span>
                    <span
                      className="mt-1 h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: status === 'rest' ? 'transparent' : dotColor,
                        border: status === 'rest' ? `1.5px solid ${dotColor}` : 'none',
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
        </motion.div>
      </div>
    </div>
  );
}

export default DashboardPage;
