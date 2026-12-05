import { describe, expect, it } from 'vitest';
import {
  hasLocalDateRolledOver,
  msUntilNextLocalMidnight,
} from '../midnight';

describe('domain/midnight — local midnight rollover detection & scheduling', () => {
  it('detects when local calendar date crosses midnight (including month and year boundaries)', () => {
    const beforeMidnight = new Date(2026, 11, 31, 23, 59, 58, 0); // Dec 31, 2026 23:59:58
    const afterMidnight = new Date(2027, 0, 1, 0, 0, 1, 0); // Jan 1, 2027 00:00:01

    expect(hasLocalDateRolledOver('2026-12-31', beforeMidnight)).toBe(false);
    expect(hasLocalDateRolledOver('2026-12-31', afterMidnight)).toBe(true);
    expect(hasLocalDateRolledOver('2027-01-01', afterMidnight)).toBe(false);
  });

  it('computes accurate milliseconds until the next local midnight plus safety buffer', () => {
    const tenSecondsBefore = new Date(2026, 11, 5, 23, 59, 50, 0);
    expect(msUntilNextLocalMidnight(tenSecondsBefore)).toBe(10_250);

    const noon = new Date(2026, 11, 5, 12, 0, 0, 0);
    expect(msUntilNextLocalMidnight(noon)).toBe(12 * 3_600_000 + 250);
  });
});
