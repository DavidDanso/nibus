import { APP_CONFIG } from '../config/app-config';
import { formatLocalDate, isWithinEditWindow } from './dates';
import { SCORING_CONFIG } from './scoring';
import type { Goal, GoalDay } from './types';

/**
 * Pure Career day-status, cutoff-time, and verdict domain logic.
 * Zero React or Dexie imports. All date/time evaluations use the device's LOCAL time.
 */

export type CareerDayStatus =
  | 'green'
  | 'red'
  | 'rest'
  | 'pendingQuiz'
  | 'unlogged'
  | 'open'
  | 'upcoming'
  | 'outside';

export interface DayStatusConfig {
  /** Local cutoff time formatted as "HH:mm" (defaults to APP_CONFIG.careerCutoff.defaultTime). */
  cutoffTime?: string | null;
  /** Late-entry lookback window in local calendar days (defaults to APP_CONFIG.lateEntryWindows.careerDays). */
  lateEntryWindowDays?: number;
}

export type VerdictTier = 'outstanding' | 'emerald' | 'close' | 'reset';

export interface VerdictCopyEntry {
  tier: VerdictTier;
  isGreen: boolean;
  stamp: string;
  subtitle: string;
  ariaPrefix: string;
}

export interface ComebackPlan {
  pillarName: string;
  pillarScore: number;
  pillarMax: number;
  headline: string;
  nextAction: string;
}

/**
 * Single source of truth for all Verdict tier stamps and calm motivating copy.
 * Must remain free of shaming words, emoji, and exclamation marks.
 */
export const VERDICT_COPY: Record<VerdictTier, VerdictCopyEntry> = {
  outstanding: {
    tier: 'outstanding',
    isGreen: true,
    stamp: 'Outstanding day',
    subtitle: 'Strong execution across your core pillars.',
    ariaPrefix: 'Outstanding day',
  },
  emerald: {
    tier: 'emerald',
    isGreen: true,
    stamp: 'Emerald day',
    subtitle: 'Threshold cleared and added to your goal journey.',
    ariaPrefix: 'Emerald day',
  },
  close: {
    tier: 'close',
    isGreen: false,
    stamp: 'So close',
    subtitle: 'Just shy of 75 today. One focused adjustment closes the gap tomorrow.',
    ariaPrefix: 'So close',
  },
  reset: {
    tier: 'reset',
    isGreen: false,
    stamp: 'Reset day',
    subtitle: 'Logged honestly and locked in. Tomorrow starts with a clean slate.',
    ariaPrefix: 'Reset day',
  },
};

/**
 * Single source of truth for cutoff & unlogged-day UI copy.
 */
export const CUTOFF_COPY = {
  toastMessage: 'Today is now unlogged. Log it before midnight to recover it.',
  bannerMessage: 'Today is now unlogged. Log it before midnight to recover it.',
  notLoggedLabel: 'Not logged',
  openLabel: 'Open',
  streakAtRiskLabel: 'Streak at risk',
  lockedWindowReason:
    'Locked — past days are sealed and can no longer be logged. Only today can be recorded.',
  browserLimitationNote:
    'The daily cutoff is evaluated whenever the app is open or reopened; it cannot wake a closed browser.',
} as const;

const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

function parseRawTimeMinutes(value: string): number | null {
  const match = TIME_PATTERN.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Validates that a cutoff string is formatted as "HH:mm" within the allowed config range (18:00–23:00).
 */
export function isValidCareerCutoffTime(value: string): boolean {
  const parsed = parseRawTimeMinutes(value);
  if (parsed === null) return false;
  const min = parseRawTimeMinutes(APP_CONFIG.careerCutoff.minTime) ?? 18 * 60;
  const max = parseRawTimeMinutes(APP_CONFIG.careerCutoff.maxTime) ?? 23 * 60;
  return parsed >= min && parsed <= max;
}

/**
 * Resolves a stored or optional cutoff time string, falling back cleanly to the configured default ("21:00").
 */
export function resolveCareerCutoffTime(value?: string | null): string {
  if (typeof value === 'string' && isValidCareerCutoffTime(value)) {
    return value;
  }
  return APP_CONFIG.careerCutoff.defaultTime;
}

/**
 * Parses a resolved cutoff time into local hours and minutes.
 */
export function parseCutoffHoursMinutes(cutoffTime?: string | null): {
  hours: number;
  minutes: number;
} {
  const resolved = resolveCareerCutoffTime(cutoffTime);
  const [hStr, mStr] = resolved.split(':');
  return { hours: Number(hStr), minutes: Number(mStr) };
}

/**
 * Returns the selectable cutoff options from APP_CONFIG.careerCutoff (e.g. 18:00 to 23:00 in 30-min steps).
 */
export function getCareerCutoffOptions(): string[] {
  const min = parseRawTimeMinutes(APP_CONFIG.careerCutoff.minTime) ?? 18 * 60;
  const max = parseRawTimeMinutes(APP_CONFIG.careerCutoff.maxTime) ?? 23 * 60;
  const step = Math.max(15, APP_CONFIG.careerCutoff.stepMinutes);
  const options: string[] = [];
  for (let m = min; m <= max; m += step) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    options.push(`${hh}:${mm}`);
  }
  return options;
}

/**
 * Returns true if the device's local wall-clock time on `now` is at or after the cutoff time.
 * Exactly at cutoff (e.g. 21:00:00) returns true; one second before (20:59:59) returns false.
 */
export function isAtOrAfterCutoff(
  now: Date,
  cutoffTime?: string | null
): boolean {
  const { hours, minutes } = parseCutoffHoursMinutes(cutoffTime);
  const nowSeconds =
    now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const cutoffSeconds = hours * 3600 + minutes * 60;
  return nowSeconds >= cutoffSeconds;
}

/**
 * Returns true when a goal was created on its startDate at or after that day's cutoff time.
 * Legacy goals without a `createdAt` timestamp return false (start day counts normally).
 */
export function wasGoalCreatedAfterStartDayCutoff(
  goal: Goal,
  cutoffTime?: string | null
): boolean {
  if (!goal.createdAt) return false;
  const created = new Date(goal.createdAt);
  if (Number.isNaN(created.getTime())) return false;
  if (formatLocalDate(created) !== goal.startDate) return false;
  return isAtOrAfterCutoff(created, cutoffTime);
}

/**
 * Pure Career day status evaluator.
 *
 * Rules:
 * - Before goal startDate or after goal completion -> `outside` (never counted).
 * - Logged day -> `rest` (rest token), `green` (score >= 75), or `red` (logged score < 75).
 *   Green always means the day's own score >= 75. Red is ONLY a logged day below 75, never unlogged.
 * - Goal start day created at/after cutoff (and not logged) -> `outside`.
 * - After today -> `upcoming`.
 * - Before today with no log -> `unlogged` (derived, never stored).
 * - Today with no log -> `open` until cutoff, `unlogged` from cutoff onward (stays loggable until local midnight).
 */
export function dayStatus(
  date: string,
  now: Date,
  goal: Goal | null,
  goalDays: readonly GoalDay[],
  config?: DayStatusConfig
): CareerDayStatus {
  if (!goal) return 'outside';

  if (date < goal.startDate) return 'outside';
  if (goal.completedAt && date > goal.completedAt) return 'outside';

  const entry = goalDays.find((d) => d.goalId === goal.id && d.date === date);
  if (entry) {
    if (entry.result === 'rest') return 'rest';
    if (entry.result === 'pendingQuiz') return 'pendingQuiz';
    return entry.score >= SCORING_CONFIG.greenThreshold ? 'green' : 'red';
  }

  if (
    date === goal.startDate &&
    wasGoalCreatedAfterStartDayCutoff(goal, config?.cutoffTime)
  ) {
    return 'outside';
  }

  const today = formatLocalDate(now);
  if (date > today) return 'upcoming';
  if (date < today) return 'unlogged';

  return isAtOrAfterCutoff(now, config?.cutoffTime) ? 'unlogged' : 'open';
}

/**
 * Returns true if logging `date` at local wall-clock time `now` should be flagged as a late entry:
 * - any past date (`date < today`), OR
 * - today at or after the daily cutoff time (still recoverable until local midnight).
 */
export function isCareerLateEntry(
  date: string,
  now: Date,
  cutoffTime?: string | null
): boolean {
  const today = formatLocalDate(now);
  if (date < today) return true;
  if (date === today) return isAtOrAfterCutoff(now, cutoffTime);
  return false;
}

export interface CareerLogEligibility {
  canLog: boolean;
  isLateEntry: boolean;
  status: CareerDayStatus;
  reason: string | null;
}

/**
 * Evaluates whether a Career day can be logged at local time `now`.
 */
export function canLogCareerDay(
  date: string,
  now: Date,
  goal: Goal | null,
  goalDays: readonly GoalDay[],
  config?: DayStatusConfig
): CareerLogEligibility {
  const status = dayStatus(date, now, goal, goalDays, config);
  const today = formatLocalDate(now);
  const windowDays =
    config?.lateEntryWindowDays ?? APP_CONFIG.lateEntryWindows.careerDays;

  if (!goal) {
    return {
      canLog: false,
      isLateEntry: false,
      status,
      reason: 'No active career goal.',
    };
  }

  if (status === 'pendingQuiz') {
    return {
      canLog: false,
      isLateEntry: date < today,
      status,
      reason: 'AI check pending: resume the AI check to finalize today.',
    };
  }

  if (status === 'green' || status === 'red' || status === 'rest') {
    return {
      canLog: false,
      isLateEntry: date < today,
      status,
      reason: 'Locked: This career day is closed and can no longer be edited.',
    };
  }

  if (goal.status !== 'active') {
    return {
      canLog: false,
      isLateEntry: date < today,
      status,
      reason: 'This career goal is completed or archived.',
    };
  }

  if (status === 'outside') {
    return {
      canLog: false,
      isLateEntry: false,
      status,
      reason: 'Outside the active goal range.',
    };
  }

  if (status === 'upcoming') {
    return {
      canLog: false,
      isLateEntry: false,
      status,
      reason: 'Future dates cannot be logged.',
    };
  }

  // status is 'open' or 'unlogged'
  if (!isWithinEditWindow(date, today, windowDays)) {
    return {
      canLog: false,
      isLateEntry: true,
      status,
      reason:
        windowDays === 0
          ? CUTOFF_COPY.lockedWindowReason
          : `Locked — outside the ${windowDays}-day late-entry window.`,
    };
  }

  return {
    canLog: true,
    isLateEntry: isCareerLateEntry(date, now, config?.cutoffTime),
    status,
    reason: null,
  };
}

/**
 * Pure verdict tier classification for scored Career days:
 * - 90..100: outstanding (green)
 * - 75..89: emerald (green)
 * - 60..74: close (red)
 * - 0..59: reset (red)
 */
export function verdictTier(score: number): VerdictTier {
  if (score >= 90) return 'outstanding';
  if (score >= SCORING_CONFIG.greenThreshold) return 'emerald';
  if (score >= 60) return 'close';
  return 'reset';
}

/**
 * Points needed to reach the 75-point green threshold (0 when already green).
 */
export function pointsToGreenThreshold(score: number): number {
  return Math.max(0, SCORING_CONFIG.greenThreshold - Math.round(score));
}

/**
 * Builds the screen-reader final-result announcement (never announcing intermediate animation steps).
 */
export function buildVerdictAriaAnnouncement(score: number): string {
  const tier = verdictTier(score);
  return `${VERDICT_COPY[tier].ariaPrefix}, score ${Math.round(score)}`;
}

/**
 * Determines whether the dramatic verdict animation should play:
 * - Never plays for rest-token days or unlogged days.
 * - Plays when a day is logged for the first time (including late-logged days).
 * - Plays when an edit flips the result between green and red.
 * - Does NOT play on a plain edit that keeps the same green/red result.
 */
export function shouldPlayVerdictAnimation(params: {
  previousResult: 'green' | 'red' | 'rest' | 'pendingQuiz' | null | undefined;
  nextResult: 'green' | 'red' | 'rest' | 'pendingQuiz' | null | undefined;
}): boolean {
  const { previousResult, nextResult } = params;
  if (!nextResult || nextResult === 'rest' || nextResult === 'pendingQuiz') return false;
  if (!previousResult || previousResult === 'pendingQuiz') return true;
  return previousResult !== nextResult;
}

const FALLBACK_PILLAR_ACTIONS: Record<string, string> = {
  'Execution & Output':
    'Schedule a focused Build block tomorrow and finish one committed task with proof.',
  'Skill Depth':
    'Spend the majority of tomorrow in hands-on Build or Practice work on your goal skills.',
  'Hiring Pipeline':
    'Complete one concrete pipeline action tomorrow such as an application, outreach, or GitHub update.',
  'Specificity & Clarity':
    'Add a clear proof note or artifact link and write one concrete task for tomorrow.',
};

function normalizeMissedPointToAction(rawTip: string, fallback: string): string {
  const cleaned = rawTip.trim();
  const match = /^\+(\d+)\s*pts?:\s*(.+)$/i.exec(cleaned);
  if (!match) {
    return cleaned.length > 0 ? cleaned : fallback;
  }
  const pts = match[1];
  const body = match[2].trim().replace(/\.+$/, '');
  const capitalized = body.charAt(0).toUpperCase() + body.slice(1);
  return `${capitalized} tomorrow (worth up to ${pts} points).`;
}

/**
 * Builds the concrete "Comeback plan" shown after a red verdict using the day's weakest pillar
 * and existing advice / missed-points guidance.
 */
export function buildComebackPlan(day: GoalDay): ComebackPlan {
  // V3 AI Quiz days derive the comeback plan from the weakest quizzed topic when available
  if (day.scoringVersion === 3 && day.perTopic && day.perTopic.length > 0) {
    const gradedTopics = day.perTopic.filter((t) => t.topicPercent !== null);
    if (gradedTopics.length > 0) {
      const weakestTopic = [...gradedTopics].sort(
        (a, b) => (a.topicPercent ?? 100) - (b.topicPercent ?? 100)
      )[0];
      const nextAction =
        day.advice?.nextAction?.trim() ||
        `Revisit "${weakestTopic.topic}" (${weakestTopic.skillTag}) tomorrow focusing on the missed rubric points.`;
      return {
        pillarName: weakestTopic.skillTag,
        pillarScore: weakestTopic.topicPercent ?? 0,
        pillarMax: 100,
        headline: `Next focus: ${weakestTopic.topic} (${weakestTopic.topicPercent ?? 0}% AI check)`,
        nextAction,
      };
    }
  }

  // V2/V3 Understanding Log days derive the comeback plan from the weakest topic / open question (never 4 pillars)
  if ((day.scoringVersion ?? 1) >= 2 && day.entries && day.entries.length > 0) {
    const lowest = [...day.entries].sort(
      (a, b) => a.effectiveRating - b.effectiveRating
    )[0];
    const nextAction =
      day.advice?.nextAction?.trim() ||
      (lowest.effectiveRating <= 2
        ? `Revisit "${lowest.topic}" (${lowest.skillTag}) tomorrow until you can explain it using your notes.`
        : `Spend a focused block on "${lowest.topic}" (${lowest.skillTag}) tomorrow and test your recall without notes.`);
    return {
      pillarName: lowest.skillTag,
      pillarScore: lowest.effectiveRating,
      pillarMax: 5,
      headline: `Next focus: ${lowest.topic} (${lowest.effectiveRating}/5)`,
      nextAction,
    };
  }

  const pillars = [
    {
      name: 'Execution & Output',
      score: day.breakdown.execution,
      max: SCORING_CONFIG.pillarMax.execution,
      ratio: day.breakdown.execution / SCORING_CONFIG.pillarMax.execution,
    },
    {
      name: 'Skill Depth',
      score: day.breakdown.skillDepth,
      max: SCORING_CONFIG.pillarMax.skillDepth,
      ratio: day.breakdown.skillDepth / SCORING_CONFIG.pillarMax.skillDepth,
    },
    {
      name: 'Hiring Pipeline',
      score: day.breakdown.pipeline,
      max: SCORING_CONFIG.pillarMax.pipeline,
      ratio: day.breakdown.pipeline / SCORING_CONFIG.pillarMax.pipeline,
    },
    {
      name: 'Specificity & Clarity',
      score: day.breakdown.specificity,
      max: SCORING_CONFIG.pillarMax.specificity,
      ratio: day.breakdown.specificity / SCORING_CONFIG.pillarMax.specificity,
    },
  ].sort((a, b) => a.ratio - b.ratio);

  const weakest = pillars[0];
  const fallbackAction =
    FALLBACK_PILLAR_ACTIONS[weakest.name] ??
    'Focus your next session on your lowest-scoring pillar and log proof.';

  const nextAction =
    day.advice?.nextAction?.trim() ||
    (day.breakdown.missedPoints[0]
      ? normalizeMissedPointToAction(day.breakdown.missedPoints[0], fallbackAction)
      : fallbackAction);

  return {
    pillarName: weakest.name,
    pillarScore: weakest.score,
    pillarMax: weakest.max,
    headline: `Focus tomorrow: ${weakest.name} (${weakest.score}/${weakest.max})`,
    nextAction,
  };
}
