import { describe, expect, it } from 'vitest';
import {
  addDays,
  defaultGreensNeeded,
  diffDays,
  formatLocalDate,
  getIsoWeekKey,
  getLastNDays,
  getMonthKey,
  getWeekDateRange,
  getYearKey,
  isLateEntryDate,
  isWithinEditWindow,
  parseLocalDate,
} from '../dates';

describe('domain/dates', () => {
  it('formats and parses local dates without timezone drift', () => {
    const parsed = parseLocalDate('2026-12-05');
    expect(formatLocalDate(parsed)).toBe('2026-12-05');
  });

  it('throws on invalid date strings', () => {
    expect(() => parseLocalDate('2026/12/05')).toThrow();
    expect(() => parseLocalDate('not-a-date')).toThrow();
  });

  it('adds days accurately across month and leap-year boundaries', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('computes exact calendar day differences', () => {
    expect(diffDays('2026-01-01', '2026-01-01')).toBe(0);
    expect(diffDays('2026-01-01', '2026-03-02')).toBe(60);
    expect(diffDays('2026-03-02', '2026-01-01')).toBe(-60);
  });

  it('computes ISO week keys and Monday-Sunday ranges', () => {
    // 2026-12-05 is a Saturday in ISO week 49
    expect(getIsoWeekKey('2026-12-05')).toBe('2026-W49');
    expect(getWeekDateRange('2026-12-05')).toEqual({
      start: '2026-11-30',
      end: '2026-12-06',
    });
    // Sunday belongs to the same ISO week ending that Sunday
    expect(getIsoWeekKey('2026-12-06')).toBe('2026-W49');
    expect(getWeekDateRange('2026-12-06')).toEqual({
      start: '2026-11-30',
      end: '2026-12-06',
    });
  });

  it('extracts month and year keys', () => {
    expect(getMonthKey('2026-12-05')).toBe('2026-12');
    expect(getYearKey('2026-12-05')).toBe('2026');
  });

  it('enforces late-entry edit windows (14d money, 7d career)', () => {
    const today = '2026-12-05';
    expect(isWithinEditWindow('2026-12-05', today, 14)).toBe(true);
    expect(isWithinEditWindow('2026-11-21', today, 14)).toBe(true);
    expect(isWithinEditWindow('2026-11-20', today, 14)).toBe(false);
    expect(isWithinEditWindow('2026-12-06', today, 14)).toBe(false);

    expect(isWithinEditWindow('2026-11-28', today, 7)).toBe(true);
    expect(isWithinEditWindow('2026-11-27', today, 7)).toBe(false);

    expect(isLateEntryDate('2026-12-05', today)).toBe(false);
    expect(isLateEntryDate('2026-12-04', today)).toBe(true);
  });

  it('returns the last N calendar days ending at endDate', () => {
    expect(getLastNDays('2026-12-05', 3)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
  });

  it('automatically sets greens needed to the number of days until the deadline', () => {
    expect(defaultGreensNeeded('2026-12-18', '2027-02-09')).toBe(53);
    expect(defaultGreensNeeded('2026-12-05', '2027-03-05')).toBe(90);
    expect(defaultGreensNeeded('2026-12-05', '2026-12-06')).toBe(1);
  });
});
