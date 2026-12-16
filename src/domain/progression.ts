import { APP_CONFIG } from '../config/app-config';
import {
  addDays,
  diffDays,
  getIsoWeekKey,
  getWeekDateRange,
} from './dates';
import { computeDayTotals, computePeriodAggregates } from './money';
import type {
  Badge,
  BadgeId,
  Category,
  Goal,
  GoalDay,
  MilestoneMomentId,
  MoneyDay,
  Settings,
  StarterChecklist,
} from './types';

export interface LevelInfo {
  level: 1 | 2 | 3 | 4 | 5;
  name: string;
  xp: number;
  currentLevelMinXp: number;
  nextLevelMinXp: number | null;
  progressPercent: number;
}

export interface BadgeDefinition {
  id: BadgeId;
  name: string;
  howTo: string;
}

export const BADGE_DEFINITIONS: readonly BadgeDefinition[] = [
  {
    id: 'first_day_closed',
    name: 'First Day Closed',
    howTo: 'Close your first Money day.',
  },
  {
    id: 'seven_day_streak',
    name: '7-Day Streak',
    howTo: 'Reach a 7-day Money closed streak or Career logged streak.',
  },
  {
    id: 'first_profit_week',
    name: 'First Profit Week',
    howTo: 'Finish an ISO week with positive net and at least 4 closed days.',
  },
  {
    id: 'first_green',
    name: 'First Green',
    howTo: 'Earn your first emerald (75+) Career day.',
  },
  {
    id: 'seven_greens',
    name: '7 Greens',
    howTo: 'Earn 7 total emerald Career days across your goals.',
  },
  {
    id: 'comeback',
    name: 'Comeback',
    howTo: 'Earn an emerald Career day on the next logged work day after a red day.',
  },
] as const;

export interface StarterWeekItem {
  key: keyof StarterChecklist;
  label: string;
  done: boolean;
}

export interface StarterWeekStatus {
  visible: boolean;
  allComplete: boolean;
  completedCount: number;
  totalCount: number;
  daysElapsed: number;
  items: StarterWeekItem[];
}

export interface BackupReminderStatus {
  shouldRemind: boolean;
  reason: 'overdue' | 'never_backed_up' | null;
  daysSinceBackup: number | null;
}

/**
 * Pure, idempotent XP computation derived strictly from persisted calendar days.
 * Re-saving, editing, or deleting a day always recomputes the exact earned XP —
 * never double-awarding and never creating XP out of nothing.
 */
export function computeTotalXp(
  moneyDays: readonly MoneyDay[],
  goalDays: readonly GoalDay[]
): number {
  const awards = APP_CONFIG.progression.xpAwards;
  let xp = 0;

  // Deduplicate by calendar date defensively
  const seenMoneyDates = new Set<string>();
  for (const day of moneyDays) {
    if (!day.closed || seenMoneyDates.has(day.date)) continue;
    seenMoneyDates.add(day.date);
    xp += awards.moneyDayClosed;
    const totals = computeDayTotals(day);
    if (day.isNoSpend || totals.spent === 0) {
      xp += awards.moneyNoSpendBonus;
    }
  }

  const seenCareerDates = new Set<string>();
  for (const day of goalDays) {
    if (day.result === 'rest' || seenCareerDates.has(day.date)) continue;
    seenCareerDates.add(day.date);
    xp += awards.careerDayLogged;
    if (day.result === 'green') {
      xp += awards.careerGreenBonus;
    }
  }

  return xp;
}

export function getLevelForXp(xp: number): LevelInfo {
  const levels = APP_CONFIG.progression.levels;
  const safeXp = Math.max(0, Math.floor(xp));

  let currentIdx = 0;
  for (let i = 0; i < levels.length; i += 1) {
    if (safeXp >= levels[i].minXp) {
      currentIdx = i;
    }
  }

  const current = levels[currentIdx];
  const next = levels[currentIdx + 1] ?? null;
  const progressPercent = next
    ? Math.min(
        100,
        Math.round(
          ((safeXp - current.minXp) / (next.minXp - current.minXp)) * 100
        )
      )
    : 100;

  return {
    level: current.level,
    name: current.name,
    xp: safeXp,
    currentLevelMinXp: current.minXp,
    nextLevelMinXp: next ? next.minXp : null,
    progressPercent,
  };
}

function getMaxMoneyClosedStreak(moneyDays: readonly MoneyDay[]): number {
  const closedDates = Array.from(
    new Set(moneyDays.filter((d) => d.closed).map((d) => d.date))
  ).sort();
  if (closedDates.length === 0) return 0;

  let best = 1;
  let current = 1;
  for (let i = 1; i < closedDates.length; i += 1) {
    if (diffDays(closedDates[i - 1], closedDates[i]) === 1) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

/**
 * Longest consecutive Career work-day streak where rest days bridge across
 * without breaking the streak and without inflating the count.
 */
function getMaxCareerLoggedStreak(goalDays: readonly GoalDay[]): number {
  if (goalDays.length === 0) return 0;
  const byDate = new Map(goalDays.map((d) => [d.date, d]));
  const sortedDates = Array.from(byDate.keys()).sort();
  const minDate = sortedDates[0];
  const maxDate = sortedDates[sortedDates.length - 1];

  let best = 0;
  let current = 0;
  let cursor = minDate;

  while (cursor <= maxDate) {
    const entry = byDate.get(cursor);
    if (!entry) {
      current = 0;
    } else if (entry.result === 'green' || entry.result === 'red') {
      current += 1;
      if (current > best) best = current;
    }
    // entry.result === 'rest': preserves `current` without incrementing
    cursor = addDays(cursor, 1);
  }

  return best;
}

function hasEarnedFirstProfitWeek(
  moneyDays: readonly MoneyDay[],
  categories: readonly Category[],
  today: string
): boolean {
  const minClosed = APP_CONFIG.progression.badges.profitWeekMinClosedDays;
  const closedDays = moneyDays.filter((d) => d.closed);
  const byWeek = new Map<string, MoneyDay[]>();

  for (const day of closedDays) {
    const wk = getIsoWeekKey(day.date);
    const list = byWeek.get(wk) ?? [];
    list.push(day);
    byWeek.set(wk, list);
  }

  for (const days of byWeek.values()) {
    if (days.length < minClosed) continue;
    const weekEnd = getWeekDateRange(days[0].date).end;
    const weekClosedSet = new Set(days.map((d) => d.date));
    const weekHasEnded =
      weekEnd < today || (weekEnd === today && weekClosedSet.has(weekEnd));
    if (!weekHasEnded) continue;

    const summary = computePeriodAggregates(days, categories);
    if (summary.byCurrency.some((agg) => agg.net > 0)) {
      return true;
    }
  }
  return false;
}

function hasEarnedComeback(goalDays: readonly GoalDay[]): boolean {
  const nonRestSorted = goalDays
    .filter((d) => d.result === 'green' || d.result === 'red')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (let i = 1; i < nonRestSorted.length; i += 1) {
    if (
      nonRestSorted[i - 1].result === 'red' &&
      nonRestSorted[i].result === 'green'
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates which of the exact 6 badges are newly earned (not already present in `existingBadges`).
 * Badges are awarded once and never duplicated.
 */
export function evaluateNewlyEarnedBadges(params: {
  moneyDays: readonly MoneyDay[];
  goalDays: readonly GoalDay[];
  categories: readonly Category[];
  existingBadges: readonly Badge[];
  today: string;
}): BadgeId[] {
  const { moneyDays, goalDays, categories, existingBadges, today } = params;
  const existingSet = new Set(existingBadges.map((b) => b.id));
  const cfg = APP_CONFIG.progression.badges;
  const newlyEarned: BadgeId[] = [];

  const check = (id: BadgeId, condition: boolean) => {
    if (!existingSet.has(id) && condition) {
      newlyEarned.push(id);
    }
  };

  check('first_day_closed', moneyDays.some((d) => d.closed));

  check(
    'seven_day_streak',
    getMaxMoneyClosedStreak(moneyDays) >= cfg.streakTargetDays ||
      getMaxCareerLoggedStreak(goalDays) >= cfg.streakTargetDays
  );

  check(
    'first_profit_week',
    hasEarnedFirstProfitWeek(moneyDays, categories, today)
  );

  const greenCount = goalDays.filter((d) => d.result === 'green').length;
  check('first_green', greenCount >= 1);
  check('seven_greens', greenCount >= cfg.greensMilestoneCount);
  check('comeback', hasEarnedComeback(goalDays));

  return newlyEarned;
}

/**
 * Maps newly earned badges / goal completion to the 4 restrained confetti milestone moments.
 * Filters out any milestone already present in `celebratedMilestones` so each fires at most once ever.
 */
export function selectNewMilestoneMoments(params: {
  newlyEarnedBadges: readonly BadgeId[];
  justCompletedGoal: boolean;
  celebratedMilestones: readonly MilestoneMomentId[];
}): MilestoneMomentId[] {
  const already = new Set(params.celebratedMilestones);
  const candidates: MilestoneMomentId[] = [];

  if (params.newlyEarnedBadges.includes('first_green')) {
    candidates.push('first_green');
  }
  if (params.newlyEarnedBadges.includes('seven_greens')) {
    candidates.push('seven_greens');
  }
  if (params.newlyEarnedBadges.includes('first_profit_week')) {
    candidates.push('first_profit_week');
  }
  if (params.justCompletedGoal) {
    candidates.push('goal_completion');
  }

  return candidates.filter((m) => !already.has(m));
}

export function computeStarterWeekStatus(params: {
  settings: Settings;
  moneyDays: readonly MoneyDay[];
  goalDays: readonly GoalDay[];
  goals: readonly Goal[];
  today: string;
}): StarterWeekStatus {
  const { settings, moneyDays, goalDays, goals, today } = params;
  const cl = settings.starterChecklist;

  const items: StarterWeekItem[] = [
    {
      key: 'firstExpense',
      label: 'Log your first expense',
      done: cl.firstExpense || moneyDays.some((d) => d.expenses.length > 0),
    },
    {
      key: 'firstDayClosed',
      label: 'Close your first day',
      done: cl.firstDayClosed || moneyDays.some((d) => d.closed),
    },
    {
      key: 'goalSet',
      label: 'Set your career goal',
      done: cl.goalSet || goals.length > 0,
    },
    {
      key: 'firstCareerDay',
      label: 'Log your first career day',
      done: cl.firstCareerDay || goalDays.length > 0,
    },
    {
      key: 'usedTomorrowTask',
      label: 'Use "Tomorrow’s one big task"',
      done:
        cl.usedTomorrowTask ||
        goalDays.some((d) => d.tomorrowTask.trim().length > 0),
    },
    {
      key: 'viewedHistory',
      label: 'View your History',
      done: cl.viewedHistory,
    },
    {
      key: 'exportedBackup',
      label: 'Export a backup',
      done: cl.exportedBackup || settings.lastBackupAt !== null,
    },
  ];

  const completedCount = items.filter((i) => i.done).length;
  const allComplete = completedCount === items.length;
  const daysElapsed = Math.max(0, diffDays(settings.createdAt, today));
  const withinWindow = daysElapsed < APP_CONFIG.progression.starterWeekDays;

  return {
    visible: withinWindow && !allComplete,
    allComplete,
    completedCount,
    totalCount: items.length,
    daysElapsed,
    items,
  };
}

export function computeBackupReminder(
  settings: Pick<Settings, 'createdAt' | 'lastBackupAt' | 'backupReminderDays'>,
  today: string
): BackupReminderStatus {
  const configured = settings.backupReminderDays;
  const reminderDays =
    typeof configured === 'number' && Number.isFinite(configured) && configured >= 1
      ? Math.floor(configured)
      : APP_CONFIG.backupReminderDays;
  const starterDays = APP_CONFIG.progression.starterWeekDays;

  if (settings.lastBackupAt) {
    const daysSince = Math.max(0, diffDays(settings.lastBackupAt, today));
    if (daysSince > reminderDays) {
      return {
        shouldRemind: true,
        reason: 'overdue',
        daysSinceBackup: daysSince,
      };
    }
    return {
      shouldRemind: false,
      reason: null,
      daysSinceBackup: daysSince,
    };
  }

  const daysSinceCreated = Math.max(0, diffDays(settings.createdAt, today));
  if (daysSinceCreated >= starterDays) {
    return {
      shouldRemind: true,
      reason: 'never_backed_up',
      daysSinceBackup: null,
    };
  }

  return {
    shouldRemind: false,
    reason: null,
    daysSinceBackup: null,
  };
}

/**
 * Pure predicate for the one-time schema-v4 upgrade backup safety-net banner.
 * Returns true strictly when Dexie upgraded an existing database to v4 and the
 * user has not yet exported a backup or dismissed the banner.
 */
export function shouldShowV4UpgradeBackupBanner(
  settings: Pick<Settings, 'v4UpgradeBackupBannerPending'> | null | undefined
): boolean {
  return settings?.v4UpgradeBackupBannerPending === true;
}

/**
 * Settings patch applied when the user exports a backup from or dismisses the
 * one-time schema-v4 upgrade banner so it never reappears.
 */
export function dismissV4UpgradeBackupBannerPatch(): Pick<
  Settings,
  'v4UpgradeBackupBannerPending'
> {
  return { v4UpgradeBackupBannerPending: false };
}
