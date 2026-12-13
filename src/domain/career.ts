import { APP_CONFIG } from '../config/app-config';
import {
  addDays,
  diffDays,
  formatDateWithYear,
  getIsoWeekKey,
  isWithinEditWindow,
} from './dates';
import {
  dayStatus,
  isAtOrAfterCutoff,
  wasGoalCreatedAfterStartDayCutoff,
} from './day-status';
import { SCORING_CONFIG } from './scoring';
import type { Goal, GoalDay } from './types';

export {
  CUTOFF_COPY,
  VERDICT_COPY,
  buildComebackPlan,
  buildVerdictAriaAnnouncement,
  canLogCareerDay,
  dayStatus,
  getCareerCutoffOptions,
  isAtOrAfterCutoff,
  isCareerLateEntry,
  isValidCareerCutoffTime,
  parseCutoffHoursMinutes,
  pointsToGreenThreshold,
  resolveCareerCutoffTime,
  shouldPlayVerdictAnimation,
  verdictTier,
  wasGoalCreatedAfterStartDayCutoff,
} from './day-status';
export type {
  CareerDayStatus,
  CareerLogEligibility,
  ComebackPlan,
  DayStatusConfig,
  VerdictCopyEntry,
  VerdictTier,
} from './day-status';

export interface JourneyDayMarker {
  date: string;
  status: 'green' | 'red' | 'rest' | 'unlogged' | 'open';
  score: number | null;
}

export type CareerPaceState = 'completed' | 'ahead' | 'on_track' | 'behind' | 'at_risk';

export interface CareerPaceSummary {
  totalTimelineDays: number;
  currentDayNumber: number;
  elapsedDays: number;
  passedDays: number;
  failedDays: number;
  daysLeftToDeadline: number;
  greensRemaining: number;
  bufferDays: number;
  expectedGreensByNow: number;
  scheduleDelta: number;
  timeElapsedPercent: number;
  passRatePercent: number | null;
  paceState: CareerPaceState;
  badgeLabel: string;
  headline: string;
  detail: string;
}

export interface JourneyProgress {
  greensCount: number;
  redsCount: number;
  restCount: number;
  unloggedCount: number;
  openCount: number;
  greensNeeded: number;
  greensRemaining: number;
  completionPercent: number;
  isCompleted: boolean;
  daysLeft: number;
  remainingLoggableDays: number;
  isAtRisk: boolean;
  projectedFinishDate: string | null;
  projectionText: string;
  timeline: JourneyDayMarker[];
  pace: CareerPaceSummary;
}

export interface CareerStreakStatus {
  current: number;
  isBroken: boolean;
  isAtRiskToday: boolean;
  lastLoggedDate: string | null;
  daysSinceLastLogged: number | null;
}

export interface RestTokenStatus {
  weekKey: string;
  quota: number;
  used: number;
  remaining: number;
  canUseRest: boolean;
  isStrictMode: boolean;
}

export interface CareerClockOptions {
  now?: Date;
  cutoffTime?: string | null;
}

export function canEditCareerDate(targetDate: string, today: string): boolean {
  return isWithinEditWindow(targetDate, today, APP_CONFIG.lateEntryWindows.careerDays);
}

/**
 * Computes weekly rest token quota for the ISO week containing `targetDate`.
 * Setting `restTokensPerWeek = 0` enforces strict mode (no rest tokens allowed).
 */
export function getRestTokenStatus(
  goalDays: readonly GoalDay[],
  targetDate: string,
  restTokensPerWeek: number
): RestTokenStatus {
  const weekKey = getIsoWeekKey(targetDate);
  const quota = Math.max(0, Math.floor(restTokensPerWeek));
  const used = goalDays.filter(
    (d) => d.result === 'rest' && getIsoWeekKey(d.date) === weekKey
  ).length;
  const remaining = Math.max(0, quota - used);

  return {
    weekKey,
    quota,
    used,
    remaining,
    canUseRest: quota > 0 && remaining > 0,
    isStrictMode: quota === 0,
  };
}

/**
 * Returns yesterday's committed tomorrowTask if one exists and is non-empty.
 */
export function getYesterdayCommittedTask(
  goalDays: readonly GoalDay[],
  targetDate: string
): string | null {
  const yesterday = addDays(targetDate, -1);
  const prev = goalDays.find((d) => d.date === yesterday);
  const text = prev?.tomorrowTask?.trim() ?? '';
  return text.length > 0 ? text : null;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

/**
 * Computes clear binary Pass/Fail pace & deadline standing for the Career Journey Bar.
 * Treats every unlogged/missed day and every logged red day as a failed/red day so
 * users immediately see how many days they missed, how far behind/ahead they are, and
 * how many days remain before their deadline.
 */
export function computeCareerPace(params: {
  startDate: string;
  deadline: string;
  greensNeeded: number;
  greensCount: number;
  redsCount: number;
  unloggedCount: number;
  openCount: number;
  remainingLoggableDays: number;
  isCompleted: boolean;
}): CareerPaceSummary {
  const totalTimelineDays = Math.max(1, diffDays(params.startDate, params.deadline) + 1);
  const passedDays = params.greensCount;
  const failedDays = params.redsCount + params.unloggedCount;
  const elapsedDays = passedDays + failedDays;
  const currentDayNumber = Math.min(
    totalTimelineDays,
    Math.max(1, elapsedDays + (params.openCount > 0 ? 1 : 0))
  );
  const daysLeftToDeadline = Math.max(0, params.remainingLoggableDays);
  const greensRemaining = Math.max(0, params.greensNeeded - passedDays);
  const bufferDays = daysLeftToDeadline - greensRemaining;

  const expectedGreensByNow =
    elapsedDays > 0
      ? Math.min(
          params.greensNeeded,
          Math.round((elapsedDays / totalTimelineDays) * params.greensNeeded)
        )
      : 0;
  const scheduleDelta = passedDays - expectedGreensByNow;
  const timeElapsedPercent = Math.min(
    100,
    Math.round((elapsedDays / totalTimelineDays) * 100)
  );
  const passRatePercent =
    elapsedDays > 0 ? Math.round((passedDays / elapsedDays) * 100) : null;

  let paceState: CareerPaceState;
  let badgeLabel: string;
  let headline: string;
  let detail: string;

  const dWord = (n: number) => plural(n, 'day', 'days');
  const gWord = (n: number) => plural(n, 'green', 'greens');

  if (params.isCompleted) {
    paceState = 'completed';
    badgeLabel = 'Goal complete';
    headline = `Goal complete — all ${params.greensNeeded} greens earned`;
    detail =
      failedDays > 0
        ? `${failedDays} red across ${elapsedDays} ${dWord(elapsedDays)} (${passRatePercent ?? 100}% pass rate)`
        : `Perfect pass record across ${elapsedDays} ${dWord(elapsedDays)}`;
  } else if (bufferDays < 0) {
    const deficit = Math.abs(bufferDays);
    paceState = 'at_risk';
    badgeLabel = `${deficit} ${dWord(deficit)} behind`;
    headline = `${failedDays} ${dWord(failedDays)} missed · ${daysLeftToDeadline} ${dWord(daysLeftToDeadline)} left to meet your deadline`;
    detail = `${deficit} ${dWord(deficit)} behind deadline — ${greensRemaining} ${gWord(greensRemaining)} needed with ${daysLeftToDeadline} ${dWord(daysLeftToDeadline)} left`;
  } else if (failedDays > 0) {
    const behindSchedule = scheduleDelta < 0;
    paceState = behindSchedule || bufferDays === 0 ? 'behind' : 'on_track';
    badgeLabel =
      bufferDays === 0
        ? 'No buffer left'
        : behindSchedule
          ? `Behind · ${failedDays} missed`
          : `${failedDays} missed · On pace`;
    headline = `${failedDays} ${dWord(failedDays)} missed · ${daysLeftToDeadline} ${dWord(daysLeftToDeadline)} left to meet your deadline`;
    if (bufferDays === 0) {
      detail = `Zero buffer left — every remaining day must be green (${greensRemaining} ${gWord(greensRemaining)} to go)`;
    } else if (behindSchedule) {
      const gap = Math.abs(scheduleDelta);
      detail = `${gap} ${gWord(gap)} behind pace · ${bufferDays}-day buffer left (${greensRemaining} ${gWord(greensRemaining)} to go)`;
    } else {
      detail = `${greensRemaining} ${gWord(greensRemaining)} to go · ${bufferDays}-day buffer left`;
    }
  } else {
    paceState = scheduleDelta > 0 ? 'ahead' : 'on_track';
    badgeLabel = scheduleDelta > 0 ? `+${scheduleDelta} ahead` : 'On pace';
    headline = `0 days missed · ${daysLeftToDeadline} ${dWord(daysLeftToDeadline)} left to meet your deadline`;
    if (passedDays === 0) {
      detail = `Start strong today — ${greensRemaining} ${gWord(greensRemaining)} needed (${bufferDays}-day buffer)`;
    } else if (scheduleDelta > 0) {
      detail = `${scheduleDelta} ${gWord(scheduleDelta)} ahead of pace · ${greensRemaining} ${gWord(greensRemaining)} to go (${bufferDays}-day buffer)`;
    } else {
      detail = `Clean pass record · ${greensRemaining} ${gWord(greensRemaining)} to go (${bufferDays}-day buffer)`;
    }
  }

  return {
    totalTimelineDays,
    currentDayNumber,
    elapsedDays,
    passedDays,
    failedDays,
    daysLeftToDeadline,
    greensRemaining,
    bufferDays,
    expectedGreensByNow,
    scheduleDelta,
    timeElapsedPercent,
    passRatePercent,
    paceState,
    badgeLabel,
    headline,
    detail,
  };
}

function buildFallbackEndOfDay(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 0);
}

/**
 * Computes Career Journey Bar progress, day-by-day timeline, pace projection, and at-risk status.
 * Rules:
 * - Green means a logged day with score >= 75.
 * - Red means a LOGGED day with score < 75; never an unlogged day.
 * - A red day NEVER fills a green segment and NEVER removes an existing green.
 * - A rest day is neither green nor red, and projection accounts for planned rest tokens.
 * - An unlogged day never fills a segment, is never a red mark, and reduces remaining days once past.
 * - Today remains loggable until local midnight even after the daily cutoff.
 */
export function computeJourneyProgress(
  goal: Goal,
  allGoalDays: readonly GoalDay[],
  today: string,
  restTokensPerWeek: number,
  options?: CareerClockOptions
): JourneyProgress {
  const goalDays = allGoalDays.filter((d) => d.goalId === goal.id);
  const byDate = new Map(goalDays.map((d) => [d.date, d]));
  const effectiveNow = options?.now ?? buildFallbackEndOfDay(today);
  const cutoffTime = options?.cutoffTime;

  const greensCount = goalDays.filter(
    (d) => d.result !== 'rest' && d.score >= SCORING_CONFIG.greenThreshold
  ).length;
  const redsCount = goalDays.filter(
    (d) => d.result !== 'rest' && d.score < SCORING_CONFIG.greenThreshold
  ).length;
  const restCount = goalDays.filter((d) => d.result === 'rest').length;

  const greensNeeded = Math.max(1, goal.greensNeeded);
  const greensRemaining = Math.max(0, greensNeeded - greensCount);
  const isCompleted = greensCount >= greensNeeded;
  const completionPercent = Math.min(100, Math.round((greensCount / greensNeeded) * 100));

  const startDayOutside =
    wasGoalCreatedAfterStartDayCutoff(goal, cutoffTime) && !byDate.has(goal.startDate);
  const rawDaysToDeadline = diffDays(today, goal.deadline);
  const daysLeft = Math.max(0, rawDaysToDeadline);
  const todayLogged = byDate.has(today);
  const todayOutside = today === goal.startDate && startDayOutside;
  const remainingLoggableDays =
    rawDaysToDeadline >= 0 ? rawDaysToDeadline + (todayLogged || todayOutside ? 0 : 1) : 0;

  const isAtRisk = !isCompleted && greensRemaining > remainingLoggableDays;

  // Build day-by-day timeline from goal.startDate through today (clamped by completion date)
  const timeline: JourneyDayMarker[] = [];
  const timelineEnd =
    goal.completedAt && goal.completedAt < today ? goal.completedAt : today;

  if (timelineEnd >= goal.startDate) {
    const span = diffDays(goal.startDate, timelineEnd);
    for (let i = 0; i <= span; i += 1) {
      const date = addDays(goal.startDate, i);
      const status = dayStatus(date, effectiveNow, goal, goalDays, { cutoffTime });
      if (status === 'outside' || status === 'upcoming') {
        continue;
      }
      const entry = byDate.get(date);
      timeline.push({
        date,
        status,
        score: entry && (status === 'green' || status === 'red') ? entry.score : null,
      });
    }
  }

  const unloggedCount = timeline.filter((t) => t.status === 'unlogged').length;
  const openCount = timeline.filter((t) => t.status === 'open').length;

  // Projection math (accounting for rest tokens per week; past unlogged days are lost days)
  let projectedFinishDate: string | null = null;
  let projectionText: string;

  if (isCompleted) {
    projectionText = `Goal complete — ${greensCount} of ${greensNeeded} greens earned.`;
  } else if (isAtRisk) {
    projectionText = `You need ${greensRemaining} greens in ${remainingLoggableDays} ${
      remainingLoggableDays === 1 ? 'day' : 'days'
    }`;
  } else if (greensCount > 0) {
    const rawElapsed =
      today >= goal.startDate
        ? diffDays(goal.startDate, today) + (todayLogged ? 1 : 0)
        : 1;
    const elapsedCalendarDays = Math.max(
      1,
      rawElapsed - (startDayOutside ? 1 : 0)
    );
    const elapsedActiveDays = Math.max(1, elapsedCalendarDays - restCount);
    const greenRatePerWorkDay = Math.min(1, greensCount / elapsedActiveDays);
    const weeklyRestClamped = Math.min(Math.max(0, restTokensPerWeek), 6);
    const workDaysPerWeekFraction = (7 - weeklyRestClamped) / 7;
    const effectiveRatePerCalendarDay =
      greenRatePerWorkDay * workDaysPerWeekFraction;

    if (effectiveRatePerCalendarDay > 0) {
      const daysNeeded = Math.ceil(greensRemaining / effectiveRatePerCalendarDay);
      const finishOffset = todayLogged ? daysNeeded : Math.max(0, daysNeeded - 1);
      projectedFinishDate = addDays(today, finishOffset);
      if (projectedFinishDate <= goal.deadline) {
        projectionText = `On track to finish around ${formatDateWithYear(projectedFinishDate)}`;
      } else {
        projectionText = `You need ${greensRemaining} greens in ${remainingLoggableDays} ${
          remainingLoggableDays === 1 ? 'day' : 'days'
        }`;
      }
    } else {
      projectionText = `You need ${greensRemaining} greens in ${remainingLoggableDays} ${
        remainingLoggableDays === 1 ? 'day' : 'days'
      }`;
    }
  } else {
    projectionText = `You need ${greensRemaining} greens in ${remainingLoggableDays} ${
      remainingLoggableDays === 1 ? 'day' : 'days'
    }`;
  }

  const pace = computeCareerPace({
    startDate: goal.startDate,
    deadline: goal.deadline,
    greensNeeded,
    greensCount,
    redsCount,
    unloggedCount,
    openCount,
    remainingLoggableDays,
    isCompleted,
  });

  return {
    greensCount,
    redsCount,
    restCount,
    unloggedCount,
    openCount,
    greensNeeded,
    greensRemaining,
    completionPercent,
    isCompleted,
    daysLeft,
    remainingLoggableDays,
    isAtRisk,
    projectedFinishDate,
    projectionText,
    timeline,
    pace,
  };
}

/**
 * Career streak = consecutive logged work days (green or red).
 * - Rest days count as logged days and bridge the streak without breaking it.
 * - Past unlogged days break the streak.
 * - Today does not break the streak while open or while unlogged-but-recoverable before midnight;
 *   `isAtRiskToday` is true when `current > 0`, today has no log, and `now` is at/after cutoff.
 */
export function computeCareerStreak(
  goalDays: readonly GoalDay[],
  today: string,
  options?: CareerClockOptions
): CareerStreakStatus {
  const byDate = new Map(goalDays.map((d) => [d.date, d]));
  const workDates = goalDays
    .filter((d) => d.result === 'green' || d.result === 'red')
    .map((d) => d.date)
    .sort();

  const lastLoggedDate =
    workDates.length > 0 ? workDates[workDates.length - 1] : null;

  if (!lastLoggedDate) {
    return {
      current: 0,
      isBroken: false,
      isAtRiskToday: false,
      lastLoggedDate: null,
      daysSinceLastLogged: null,
    };
  }

  const daysSinceLastLogged = diffDays(lastLoggedDate, today);
  const yesterday = addDays(today, -1);

  let cursor: string | null = null;
  if (byDate.has(today)) {
    cursor = today;
  } else if (byDate.has(yesterday)) {
    cursor = yesterday;
  }

  if (!cursor) {
    return {
      current: 0,
      isBroken: daysSinceLastLogged >= 2,
      isAtRiskToday: false,
      lastLoggedDate,
      daysSinceLastLogged,
    };
  }

  let streak = 0;
  while (byDate.has(cursor)) {
    const entry = byDate.get(cursor)!;
    if (entry.result === 'green' || entry.result === 'red') {
      streak += 1;
    }
    // If entry.result === 'rest', bridge through without breaking or incrementing
    cursor = addDays(cursor, -1);
  }

  const isAtRiskToday =
    streak > 0 &&
    !byDate.has(today) &&
    options?.now !== undefined &&
    isAtOrAfterCutoff(options.now, options.cutoffTime);

  return {
    current: streak,
    isBroken: streak === 0 && daysSinceLastLogged >= 2,
    isAtRiskToday,
    lastLoggedDate,
    daysSinceLastLogged,
  };
}
