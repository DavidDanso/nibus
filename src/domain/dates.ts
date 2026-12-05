import { APP_CONFIG } from '../config/app-config';

/**
 * Pure local-date utilities. All Nimbus day boundaries use the device's local calendar date
 * formatted strictly as YYYY-MM-DD.
 */

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalToday(now: Date = new Date()): string {
  return formatLocalDate(now);
}

export function parseLocalDate(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid local date string: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  // Use noon local time to remain immune to DST midnight shifts
  return new Date(year, month, day, 12, 0, 0, 0);
}

export function addDays(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

/**
 * Whole-day difference: `toDate - fromDate`.
 * Positive when `toDate` is after `fromDate`.
 */
export function diffDays(fromDate: string, toDate: string): number {
  const a = parseLocalDate(fromDate);
  const b = parseLocalDate(toDate);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * ISO 8601 week key in local calendar coordinates: e.g. "2026-W49" (Monday-Sunday).
 */
export function getIsoWeekKey(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeekDateRange(dateStr: string): { start: string; end: string } {
  const d = parseLocalDate(dateStr);
  const dayOfWeek = d.getDay(); // Sun=0, Mon=1..Sat=6
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const start = addDays(dateStr, diffToMonday);
  const end = addDays(start, 6);
  return { start, end };
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getYearKey(dateStr: string): string {
  return dateStr.slice(0, 4);
}

/**
 * Returns true if `targetDate` is today or within the past `maxDaysBack` calendar days.
 * Future dates return false.
 */
export function isWithinEditWindow(
  targetDate: string,
  today: string,
  maxDaysBack: number
): boolean {
  const delta = diffDays(targetDate, today);
  return delta >= 0 && delta <= maxDaysBack;
}

export function isLateEntryDate(targetDate: string, today: string): boolean {
  return diffDays(targetDate, today) > 0;
}

/**
 * Returns an array of N consecutive local dates ending at `endDate` (oldest -> newest).
 */
export function getLastNDays(endDate: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    result.push(addDays(endDate, -i));
  }
  return result;
}

export function formatDisplayDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function formatShortDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(d);
}

export function formatDateWithYear(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function getGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function defaultGreensNeeded(startDate: string, deadline: string): number {
  const totalDays = Math.max(1, diffDays(startDate, deadline));
  return Math.max(1, Math.round(totalDays * APP_CONFIG.defaultGreensRatio));
}
