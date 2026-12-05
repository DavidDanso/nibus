import { formatLocalDate } from './dates';

/**
 * Pure midnight rollover helpers.
 * Keeps all local-day transitions deterministic and directly unit-testable.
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
