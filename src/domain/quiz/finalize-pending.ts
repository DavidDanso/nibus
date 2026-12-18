import { APP_CONFIG } from '../../config/app-config';
import { addDays, formatLocalDate } from '../dates';
import { evaluateQuizDayV3 } from './scoring-v3';
import type { GoalDay, GuardMode, QuizSession } from '../types';

/**
 * Pure, DST-safe pending-quiz deadline & midnight finalizer.
 * Tested across Africa/Accra and America/New_York including spring-forward (23h) and fall-back (25h) days.
 */

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const lookup = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour') % 24,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

/**
 * Resolves YYYY-MM-DD 00:00:00 in an explicit IANA timezone into an exact UTC Date.
 * Uses iterative offset refinement so DST transitions (23h/25h days) are exact to the millisecond.
 */
export function zonedMidnightToUtcDate(dateStr: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const desiredUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0);

  let guessMs = desiredUtcMs;
  for (let i = 0; i < 4; i += 1) {
    const observed = getZonedParts(new Date(guessMs), timeZone);
    const observedUtcMs = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
      0
    );
    const diff = desiredUtcMs - observedUtcMs;
    if (diff === 0) break;
    guessMs += diff;
  }

  return new Date(guessMs);
}

/**
 * Computes the next local midnight (00:00:00.000 of the next local calendar day)
 * after `startedAt` as an ISO-8601 UTC timestamp.
 *
 * When `timeZone` is omitted, uses the device's local timezone via local Date components
 * (never adding 86,400,000 ms). When `timeZone` is supplied, uses exact IANA timezone rules.
 */
export function computeNextLocalMidnightIso(
  startedAt: Date,
  timeZone?: string
): string {
  if (!timeZone) {
    const nextMidnight = new Date(
      startedAt.getFullYear(),
      startedAt.getMonth(),
      startedAt.getDate() + 1,
      0,
      0,
      0,
      0
    );
    return nextMidnight.toISOString();
  }

  const parts = getZonedParts(startedAt, timeZone);
  const localDateStr = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  const nextDateStr = addDays(localDateStr, 1);
  return zonedMidnightToUtcDate(nextDateStr, timeZone).toISOString();
}

export function formatDateInTimeZone(date: Date, timeZone?: string): string {
  if (!timeZone) return formatLocalDate(date);
  const p = getZonedParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Returns true if a pendingQuiz GoalDay has passed its local-midnight deadline at `now`.
 */
export function isPendingQuizExpired(params: {
  day: GoalDay;
  session?: QuizSession | null;
  now: Date;
  timeZone?: string;
}): boolean {
  const { day, session, now, timeZone } = params;
  if (day.result !== 'pendingQuiz') return false;

  const deadlineIso = day.pendingDeadlineAt ?? session?.deadlineAt ?? null;
  if (deadlineIso) {
    const deadlineMs = Date.parse(deadlineIso);
    if (Number.isFinite(deadlineMs)) {
      return now.getTime() >= deadlineMs;
    }
  }

  // Fallback for legacy/incomplete pending records without explicit deadlineAt:
  // expired as soon as local calendar date moves past day.date.
  const todayStr = formatDateInTimeZone(now, timeZone);
  return todayStr > day.date;
}

export interface FinalizePendingResult {
  goalDay: GoalDay;
  session: QuizSession | null;
}

/**
 * Pure, idempotent finalizer for an expired pendingQuiz day.
 * - Returns null if the day is not `pendingQuiz` or its deadline has not yet passed.
 * - Otherwise converts the day to a finalized v3 day capped at 74 with
 *   `aiStatus: 'incomplete'` (if quiz questions were loaded / started) or `'unavailable'`,
 *   and visible note "AI check not completed" or "AI check unavailable".
 */
export function finalizeExpiredPendingDay(params: {
  day: GoalDay;
  session?: QuizSession | null;
  dailyTargetHours: number;
  guardMode?: GuardMode;
  now: Date;
  timeZone?: string;
}): FinalizePendingResult | null {
  const { day, session, dailyTargetHours, guardMode, now, timeZone } = params;

  if (day.result !== 'pendingQuiz') return null;
  if (!isPendingQuizExpired({ day, session, now, timeZone })) return null;

  const hasStartedQuiz = Boolean(
    session &&
      (session.questions.length > 0 ||
        Object.values(session.answers).some((a) => a.answer.trim().length > 0 || a.dontKnow))
  );

  const aiStatus = hasStartedQuiz ? 'incomplete' : 'unavailable';
  const aiNote = hasStartedQuiz ? 'AI check not completed' : 'AI check unavailable';

  const evaluated = evaluateQuizDayV3({
    entries: day.entries ?? [],
    dailyTargetHours,
    guardMode,
    unquizzedTopicKeys: day.unquizzedTopicKeys,
    questions: session?.questions ?? [],
    grades: [],
    disputes: session?.disputes ?? [],
    aiStatus,
    overallNote: aiNote,
    model: session?.model ?? day.model ?? null,
    promptVersion: session?.promptVersion ?? day.promptVersion ?? APP_CONFIG.aiQuiz.promptVersion,
  });

  const finalizedDay: GoalDay = {
    ...day,
    scoringVersion: 3,
    score: evaluated.finalScore,
    finalScore: evaluated.finalScore,
    learningGrade: evaluated.selfGrade,
    selfGrade: evaluated.selfGrade,
    quizPercent: null,
    perTopic: evaluated.perTopic,
    qualityMinutes: evaluated.qualityMinutes,
    entries: evaluated.entries,
    gate: evaluated.gate,
    result: evaluated.result,
    aiStatus: evaluated.aiStatus,
    aiNote,
    weights: evaluated.weights,
    model: evaluated.model,
    promptVersion: evaluated.promptVersion,
    sealed: true,
    pendingDeadlineAt: day.pendingDeadlineAt ?? session?.deadlineAt ?? null,
  };

  const finalizedSession: QuizSession | null = session
    ? {
        ...session,
        status: 'unavailable',
        updatedAt: now.toISOString(),
        lastError: session.lastError ?? aiNote,
      }
    : null;

  return {
    goalDay: finalizedDay,
    session: finalizedSession,
  };
}
