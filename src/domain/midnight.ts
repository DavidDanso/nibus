import { formatLocalDate } from './dates';
import { isAtOrAfterCutoff, parseCutoffHoursMinutes } from './day-status';

/**
 * Pure midnight rollover & career cutoff boundary helpers.
 * Keeps all local-day transitions deterministic, DST-safe, and directly unit-testable.
 */
export function hasLocalDateRolledOver(
  knownLocalDate: string,
  now: Date
): boolean {
  return formatLocalDate(now) !== knownLocalDate;
}

/**
 * Milliseconds remaining until the next local midnight (+250ms buffer so
 * `formatLocalDate(new Date())` is guaranteed to reflect the new calendar day).
 * Uses local calendar components rather than adding 86,400,000 ms so 23h/25h DST days are exact.
 */
export function msUntilNextLocalMidnight(now: Date): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    250
  );
  return Math.max(250, nextMidnight.getTime() - now.getTime());
}

export interface NextCareerBoundary {
  delayMs: number;
  nextBoundary: 'cutoff' | 'midnight';
  targetTimestamp: number;
}

/**
 * Computes the next Career clock boundary (today's local cutoff time if still upcoming,
 * otherwise next local midnight) using local date components so DST transitions and
 * system clock adjustments are handled accurately without 1-second polling.
 */
export function msUntilNextCareerBoundary(
  now: Date,
  cutoffTime?: string | null
): NextCareerBoundary {
  const { hours, minutes } = parseCutoffHoursMinutes(cutoffTime);
  const todayCutoff = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hours,
    minutes,
    0,
    250
  );

  if (!isAtOrAfterCutoff(now, cutoffTime) && todayCutoff.getTime() > now.getTime()) {
    return {
      delayMs: Math.max(250, todayCutoff.getTime() - now.getTime()),
      nextBoundary: 'cutoff',
      targetTimestamp: todayCutoff.getTime(),
    };
  }

  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    250
  );
  return {
    delayMs: Math.max(250, nextMidnight.getTime() - now.getTime()),
    nextBoundary: 'midnight',
    targetTimestamp: nextMidnight.getTime(),
  };
}
