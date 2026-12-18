import { APP_CONFIG } from '../config/app-config';
import { formatMoney } from './currencies';
import {
  addDays,
  diffDays,
  formatDateWithYear,
  formatLocalDate,
  formatShortDate,
  getIsoWeekKey,
  getMonthKey,
  getWeekDateRange,
  getYearKey,
  isWithinEditWindow,
  parseLocalDate,
} from './dates';
import { isAtOrAfterCutoff } from './day-status';
import { computeDayTotals, computeDayTotalsForCurrency } from './money';
import { fromMinorUnits, toMinorUnits } from './money-math';
import { SCORING_CONFIG } from './scoring';
import type {
  ActivityMode,
  CurrencyCode,
  Goal,
  GoalDay,
  MoneyDay,
} from './types';

export type HistoryFeature = 'money' | 'career';
export type HistoryPeriod = 'day' | 'week' | 'month' | 'year';

export type MoneyHeatmapStatus = 'profit' | 'loss' | 'no-spend' | 'open' | 'none';
export type CareerHeatmapStatus = 'emerald' | 'crimson' | 'rest' | 'unlogged' | 'open';

export interface PeriodDateRange {
  period: HistoryPeriod;
  periodKey: string;
  start: string;
  end: string;
  label: string;
}

export interface MonthCalendarGrid {
  monthKey: string; // YYYY-MM
  year: number;
  monthIndex: number; // 0..11
  label: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
  daysInMonth: number;
  /** Number of blank cells before day 1 (Monday = 0 .. Sunday = 6). */
  leadingBlanks: number;
  /** Ordered dates YYYY-MM-DD for every day in the month. */
  dates: string[];
  /** Grid cells including leading nulls so index % 7 maps to Mon..Sun. */
  cells: Array<string | null>;
}

export interface YearCalendarGrid {
  yearKey: string;
  year: number;
  startDate: string;
  endDate: string;
  months: MonthCalendarGrid[];
}

export interface EditEligibility {
  canEdit: boolean;
  isLateEntry: boolean;
  reason: string | null;
}

export interface CareerModeSplit {
  mode: ActivityMode;
  label: string;
  minutes: number;
  hours: number;
  sharePercent: number;
}

export interface CareerSkillSplit {
  skillTag: string;
  minutes: number;
  hours: number;
  sharePercent: number;
}

export interface CareerGoalAdjustmentItem {
  date: string;
  goalId: string;
  jobTitle: string;
  type: 'deadline_extended' | 'target_raised';
  previousValue: string | number;
  newValue: string | number;
}

export interface CareerPeriodSummary {
  greens: number;
  reds: number;
  restDays: number;
  notLoggedDays: number;
  scoredDays: number;
  averageScore: number | null;
  totalHours: number;
  bestDay: { date: string; score: number; jobTitle: string } | null;
  weakestPillar: {
    name: string;
    avgValue: number;
    max: number;
    avgPercent: number;
  } | null;
  modeSplit: CareerModeSplit[];
  skillSplit: CareerSkillSplit[];
  goalAdjustments: CareerGoalAdjustmentItem[];
  goalsIncluded: string[];
}

export interface MoneyDailyChartPoint {
  date: string;
  label: string;
  net: number;
  status: MoneyHeatmapStatus;
}

export interface MoneyMonthlyChartPoint {
  monthKey: string;
  label: string;
  net: number;
}

export interface CareerDailyChartPoint {
  date: string;
  label: string;
  score: number | null;
  status: CareerHeatmapStatus;
}

export interface CareerMonthlyChartPoint {
  monthKey: string;
  label: string;
  avgScore: number | null;
  greens: number;
  reds: number;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

// ============================================================================
// DATE-RANGE & CALENDAR GRID GENERATORS
// ============================================================================

export function getIsoWeekDates(anchorDate: string): string[] {
  const { start } = getWeekDateRange(anchorDate);
  const dates: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    dates.push(addDays(start, i));
  }
  return dates;
}

export function getMonthCalendarGrid(monthKey: string): MonthCalendarGrid {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key: "${monthKey}"`);
  }
  const year = Number(match[1]);
  const monthNum = Number(match[2]); // 1..12
  const monthIndex = monthNum - 1;
  const daysInMonth = new Date(year, monthNum, 0).getDate();

  const startDate = `${match[1]}-${match[2]}-01`;
  const endDate = `${match[1]}-${match[2]}-${String(daysInMonth).padStart(2, '0')}`;

  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const jsDow = parseLocalDate(startDate).getDay();
  const leadingBlanks = jsDow === 0 ? 6 : jsDow - 1;

  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    dates.push(`${match[1]}-${match[2]}-${String(day).padStart(2, '0')}`);
  }

  const cells: Array<string | null> = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...dates,
  ];

  return {
    monthKey,
    year,
    monthIndex,
    label: `${LONG_MONTHS[monthIndex]} ${year}`,
    shortLabel: SHORT_MONTHS[monthIndex],
    startDate,
    endDate,
    daysInMonth,
    leadingBlanks,
    dates,
    cells,
  };
}

export function getYearCalendarGrid(yearKey: string): YearCalendarGrid {
  const year = Number(yearKey);
  if (!Number.isInteger(year) || year < 1970 || year > 2999) {
    throw new Error(`Invalid year key: "${yearKey}"`);
  }
  const months: MonthCalendarGrid[] = [];
  for (let m = 1; m <= 12; m += 1) {
    months.push(getMonthCalendarGrid(`${yearKey}-${String(m).padStart(2, '0')}`));
  }
  return {
    yearKey,
    year,
    startDate: `${yearKey}-01-01`,
    endDate: `${yearKey}-12-31`,
    months,
  };
}

export function getPeriodDateRange(
  period: HistoryPeriod,
  anchorDate: string
): PeriodDateRange {
  if (period === 'day') {
    return {
      period,
      periodKey: anchorDate,
      start: anchorDate,
      end: anchorDate,
      label: formatDateWithYear(anchorDate),
    };
  }
  if (period === 'week') {
    const { start, end } = getWeekDateRange(anchorDate);
    return {
      period,
      periodKey: getIsoWeekKey(anchorDate),
      start,
      end,
      label: `${formatDateWithYear(start)} – ${formatDateWithYear(end)}`,
    };
  }
  if (period === 'month') {
    const grid = getMonthCalendarGrid(getMonthKey(anchorDate));
    return {
      period,
      periodKey: grid.monthKey,
      start: grid.startDate,
      end: grid.endDate,
      label: grid.label,
    };
  }
  const yearKey = getYearKey(anchorDate);
  return {
    period,
    periodKey: yearKey,
    start: `${yearKey}-01-01`,
    end: `${yearKey}-12-31`,
    label: yearKey,
  };
}

export function stepHistoryAnchor(
  period: HistoryPeriod,
  anchorDate: string,
  direction: -1 | 1,
  today: string
): string {
  let candidate: string;
  if (period === 'day') {
    candidate = addDays(anchorDate, direction);
  } else if (period === 'week') {
    candidate = addDays(anchorDate, direction * 7);
  } else if (period === 'month') {
    const d = parseLocalDate(anchorDate);
    d.setDate(1);
    d.setMonth(d.getMonth() + direction);
    candidate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  } else {
    const year = Number(getYearKey(anchorDate)) + direction;
    candidate = `${year}-01-01`;
  }
  if (direction > 0 && candidate > today) {
    return today;
  }
  return candidate;
}

// ============================================================================
// HEATMAP STATUS MAPPING & ACCESSIBLE LABELS
// ============================================================================

export function mapMoneyHeatmapStatus(
  day: MoneyDay | undefined
): MoneyHeatmapStatus {
  if (!day) return 'none';
  if (!day.closed) return 'open';
  const totals = computeDayTotals(day);
  if (day.isNoSpend || (totals.spent === 0 && totals.income === 0)) {
    return 'no-spend';
  }
  return totals.net >= 0 ? 'profit' : 'loss';
}

/**
 * Resolves the earliest local date (YYYY-MM-DD) when the user first started using
 * Nimbus / tracking Career (minimum of settings.createdAt, goal startDates, and logged dates).
 */
export function resolveCareerFirstUsedDate(params: {
  createdAt?: string | null;
  goals?: readonly Goal[];
  goalDays?: readonly GoalDay[];
}): string | null {
  const candidates: string[] = [];
  const isDate = (v?: string | null): v is string =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  if (isDate(params.createdAt)) candidates.push(params.createdAt);
  for (const g of params.goals ?? []) {
    if (isDate(g.startDate)) candidates.push(g.startDate);
  }
  for (const d of params.goalDays ?? []) {
    if (isDate(d.date)) candidates.push(d.date);
  }
  if (candidates.length === 0) return null;
  candidates.sort();
  return candidates[0];
}

export function mapCareerHeatmapStatus(
  day: GoalDay | undefined,
  options?: {
    date?: string;
    now?: Date;
    cutoffTime?: string | null;
    firstUsedDate?: string | null;
  }
): CareerHeatmapStatus {
  if (!day) {
    if (options?.date && options?.now) {
      const today = formatLocalDate(options.now);
      if (options.date === today) {
        return isAtOrAfterCutoff(options.now, options.cutoffTime)
          ? 'unlogged'
          : 'open';
      }
      // Any past day on/after the user first started using Nimbus left unlogged is marked red
      if (
        options.firstUsedDate &&
        options.date >= options.firstUsedDate &&
        options.date < today
      ) {
        return 'crimson';
      }
    }
    return 'unlogged';
  }
  if (day.result === 'green') return 'emerald';
  if (day.result === 'red') return 'crimson';
  if (day.result === 'pendingQuiz') return 'open';
  return 'rest';
}

export function buildMoneyCellAriaLabel(
  date: string,
  day: MoneyDay | undefined
): string {
  const dateLabel = formatDateWithYear(date);
  const status = mapMoneyHeatmapStatus(day);
  if (status === 'none' || !day) {
    return `${dateLabel}, no entries`;
  }
  if (status === 'open') {
    return `${dateLabel}, open day`;
  }
  if (status === 'no-spend') {
    return `${dateLabel}, no-spend day`;
  }
  const totals = computeDayTotals(day);
  const formatted = `${totals.net > 0 ? '+' : ''}${formatMoney(totals.net, day.currency)}`;
  return `${dateLabel}, ${status} day, net ${formatted}`;
}

export function buildCareerCellAriaLabel(
  date: string,
  day: GoalDay | undefined,
  options?: { now?: Date; cutoffTime?: string | null; firstUsedDate?: string | null }
): string {
  const dateLabel = formatDateWithYear(date);
  const status = mapCareerHeatmapStatus(day, options ? { date, ...options } : undefined);
  if (day?.result === 'pendingQuiz') {
    return `${dateLabel}, AI check pending`;
  }
  if (status === 'open') {
    return `${dateLabel}, open`;
  }
  if (!day && status === 'crimson') {
    return `${dateLabel}, missed red day`;
  }
  if (status === 'unlogged' || !day) {
    return `${dateLabel}, not logged`;
  }
  if (status === 'rest') {
    return `${dateLabel}, rest day`;
  }
  return `${dateLabel}, ${status} day, score ${day.score}`;
}

// ============================================================================
// EDIT WINDOW ELIGIBILITY
// ============================================================================

export function getEditEligibility(
  feature: HistoryFeature,
  targetDate: string,
  today: string,
  isClosed: boolean = false
): EditEligibility {
  const maxDays =
    feature === 'money'
      ? APP_CONFIG.lateEntryWindows.moneyDays
      : APP_CONFIG.lateEntryWindows.careerDays;

  if (targetDate > today) {
    return {
      canEdit: false,
      isLateEntry: false,
      reason: 'Future dates cannot be logged.',
    };
  }

  if (isClosed) {
    return {
      canEdit: false,
      isLateEntry: targetDate < today,
      reason:
        feature === 'money'
          ? 'Locked: This money day is closed and can no longer be edited.'
          : 'Locked: This career day is closed and can no longer be edited.',
    };
  }

  const eligible = isWithinEditWindow(targetDate, today, maxDays);
  const daysBack = diffDays(targetDate, today);
  if (!eligible) {
    return {
      canEdit: false,
      isLateEntry: true,
      reason:
        maxDays === 0
          ? 'Locked: Past days are sealed and can no longer be logged or edited.'
          : feature === 'money'
            ? `Read-only: Money entries can only be edited within ${maxDays} days (${daysBack} days ago).`
            : `Read-only: Career logs can only be edited within ${maxDays} days (${daysBack} days ago).`,
    };
  }

  return {
    canEdit: true,
    isLateEntry: daysBack > 0,
    reason: null,
  };
}

// ============================================================================
// CAREER PERIOD AGGREGATION (ACROSS ALL GOALS)
// ============================================================================

export function computeCareerPeriodSummary(params: {
  datesInPeriod: readonly string[];
  goalDays: readonly GoalDay[];
  goals: readonly Goal[];
  today: string;
  firstUsedDate?: string | null;
}): CareerPeriodSummary {
  const { datesInPeriod, goalDays, goals, today, firstUsedDate } = params;
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  const dateSet = new Set(datesInPeriod);
  const periodDays = goalDays.filter((d) => dateSet.has(d.date));
  const loggedDates = new Set(periodDays.map((d) => d.date));

  const greens = periodDays.filter((d) => d.result === 'green').length;
  const loggedReds = periodDays.filter((d) => d.result === 'red').length;
  const restDays = periodDays.filter((d) => d.result === 'rest').length;

  // Missed past days on/after firstUsedDate count as reds; earlier days & today count as notLogged
  const missedPastReds = firstUsedDate
    ? datesInPeriod.filter(
        (d) => d >= firstUsedDate && d < today && !loggedDates.has(d)
      ).length
    : 0;
  const reds = loggedReds + missedPastReds;

  const notLoggedDays = firstUsedDate
    ? datesInPeriod.filter(
        (d) =>
          !loggedDates.has(d) &&
          (d < firstUsedDate || d === today)
      ).length
    : datesInPeriod.filter((d) => d <= today && !loggedDates.has(d)).length;

  const scored = periodDays.filter((d) => d.result === 'green' || d.result === 'red');
  const averageScore =
    scored.length > 0
      ? Math.round(scored.reduce((s, d) => s + d.score, 0) / scored.length)
      : null;

  let bestDay: { date: string; score: number; jobTitle: string } | null = null;
  for (const d of scored) {
    if (!bestDay || d.score > bestDay.score) {
      bestDay = {
        date: d.date,
        score: d.score,
        jobTitle: goalMap.get(d.goalId)?.jobTitle ?? 'Career Goal',
      };
    }
  }

  let weakestPillar: CareerPeriodSummary['weakestPillar'] = null;
  if (scored.length > 0) {
    const avgExec = scored.reduce((s, d) => s + d.breakdown.execution, 0) / scored.length;
    const avgDepth = scored.reduce((s, d) => s + d.breakdown.skillDepth, 0) / scored.length;
    const avgPipe = scored.reduce((s, d) => s + d.breakdown.pipeline, 0) / scored.length;
    const avgSpec = scored.reduce((s, d) => s + d.breakdown.specificity, 0) / scored.length;

    const list = [
      {
        name: 'Execution & Output',
        avgValue: Math.round(avgExec),
        max: SCORING_CONFIG.pillarMax.execution,
        ratio: avgExec / SCORING_CONFIG.pillarMax.execution,
      },
      {
        name: 'Skill Depth',
        avgValue: Math.round(avgDepth),
        max: SCORING_CONFIG.pillarMax.skillDepth,
        ratio: avgDepth / SCORING_CONFIG.pillarMax.skillDepth,
      },
      {
        name: 'Hiring Pipeline',
        avgValue: Math.round(avgPipe),
        max: SCORING_CONFIG.pillarMax.pipeline,
        ratio: avgPipe / SCORING_CONFIG.pillarMax.pipeline,
      },
      {
        name: 'Specificity & Clarity',
        avgValue: Math.round(avgSpec),
        max: SCORING_CONFIG.pillarMax.specificity,
        ratio: avgSpec / SCORING_CONFIG.pillarMax.specificity,
      },
    ].sort((a, b) => a.ratio - b.ratio);

    weakestPillar = {
      name: list[0].name,
      avgValue: list[0].avgValue,
      max: list[0].max,
      avgPercent: Math.round(list[0].ratio * 100),
    };
  }

  const modeMinutes: Record<ActivityMode, number> = {
    build: 0,
    practice: 0,
    study: 0,
  };
  const skillMinutes = new Map<string, number>();
  let totalMinutes = 0;

  for (const d of periodDays) {
    if ((d.scoringVersion ?? 1) >= 2 && d.entries && d.entries.length > 0) {
      for (const entry of d.entries) {
        if (entry.minutes <= 0) continue;
        totalMinutes += entry.minutes;
        skillMinutes.set(
          entry.skillTag,
          (skillMinutes.get(entry.skillTag) ?? 0) + entry.minutes
        );
      }
      continue;
    }
    for (const act of d.activities) {
      if (act.minutes <= 0) continue;
      totalMinutes += act.minutes;
      modeMinutes[act.mode] += act.minutes;
      skillMinutes.set(act.skillTag, (skillMinutes.get(act.skillTag) ?? 0) + act.minutes);
    }
  }

  const modeSplit: CareerModeSplit[] = (
    [
      { mode: 'build', label: 'Build' },
      { mode: 'practice', label: 'Practice' },
      { mode: 'study', label: 'Study' },
    ] as const
  ).map(({ mode, label }) => ({
    mode,
    label,
    minutes: modeMinutes[mode],
    hours: Math.round((modeMinutes[mode] / 60) * 10) / 10,
    sharePercent: totalMinutes > 0 ? Math.round((modeMinutes[mode] / totalMinutes) * 100) : 0,
  }));

  const skillSplit: CareerSkillSplit[] = Array.from(skillMinutes.entries())
    .map(([skillTag, minutes]) => ({
      skillTag,
      minutes,
      hours: Math.round((minutes / 60) * 10) / 10,
      sharePercent: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  const goalAdjustments: CareerGoalAdjustmentItem[] = [];
  for (const g of goals) {
    for (const ext of g.extensions) {
      if (dateSet.has(ext.date)) {
        goalAdjustments.push({
          date: ext.date,
          goalId: g.id,
          jobTitle: g.jobTitle,
          type: ext.type,
          previousValue: ext.previousValue,
          newValue: ext.newValue,
        });
      }
    }
  }
  goalAdjustments.sort((a, b) => (a.date < b.date ? 1 : -1));

  const goalsIncluded = Array.from(
    new Set(
      periodDays.map((d) => goalMap.get(d.goalId)?.jobTitle ?? 'Career Goal')
    )
  );

  return {
    greens,
    reds,
    restDays,
    notLoggedDays,
    scoredDays: scored.length,
    averageScore,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    bestDay,
    weakestPillar,
    modeSplit,
    skillSplit,
    goalAdjustments,
    goalsIncluded,
  };
}

// ============================================================================
// CHART DATA BUILDERS
// ============================================================================

export function buildMoneyDailyNetChartData(
  dates: readonly string[],
  days: readonly MoneyDay[],
  currency: CurrencyCode
): MoneyDailyChartPoint[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return dates.map((date) => {
    const day = byDate.get(date);
    const status = mapMoneyHeatmapStatus(day);
    if (!day) {
      return { date, label: formatShortDate(date), net: 0, status };
    }
    const totals = computeDayTotalsForCurrency(day.incomes, day.expenses, currency);
    return {
      date,
      label: formatShortDate(date),
      net: totals.net,
      status,
    };
  });
}

export function buildMoneyMonthlyNetChartData(
  yearKey: string,
  days: readonly MoneyDay[],
  currency: CurrencyCode
): MoneyMonthlyChartPoint[] {
  const monthMinorNet = Array.from({ length: 12 }, () => 0);

  for (const day of days) {
    if (getYearKey(day.date) !== yearKey) continue;
    const monthIdx = Number(day.date.slice(5, 7)) - 1;
    if (monthIdx < 0 || monthIdx > 11) continue;
    const totals = computeDayTotalsForCurrency(day.incomes, day.expenses, currency);
    monthMinorNet[monthIdx] += toMinorUnits(totals.net);
  }

  return SHORT_MONTHS.map((label, idx) => ({
    monthKey: `${yearKey}-${String(idx + 1).padStart(2, '0')}`,
    label,
    net: fromMinorUnits(monthMinorNet[idx]),
  }));
}

export function buildCareerDailyScoreChartData(
  dates: readonly string[],
  days: readonly GoalDay[]
): CareerDailyChartPoint[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return dates.map((date) => {
    const day = byDate.get(date);
    const status = mapCareerHeatmapStatus(day);
    return {
      date,
      label: formatShortDate(date),
      score: day && (day.result === 'green' || day.result === 'red') ? day.score : null,
      status,
    };
  });
}

export function buildCareerMonthlyAvgChartData(
  yearKey: string,
  days: readonly GoalDay[]
): CareerMonthlyChartPoint[] {
  const buckets = Array.from({ length: 12 }, () => ({
    scoreSum: 0,
    scoredCount: 0,
    greens: 0,
    reds: 0,
  }));

  for (const day of days) {
    if (getYearKey(day.date) !== yearKey) continue;
    const idx = Number(day.date.slice(5, 7)) - 1;
    if (idx < 0 || idx > 11) continue;
    if (day.result === 'green') {
      buckets[idx].greens += 1;
      buckets[idx].scoreSum += day.score;
      buckets[idx].scoredCount += 1;
    } else if (day.result === 'red') {
      buckets[idx].reds += 1;
      buckets[idx].scoreSum += day.score;
      buckets[idx].scoredCount += 1;
    }
  }

  return SHORT_MONTHS.map((label, idx) => ({
    monthKey: `${yearKey}-${String(idx + 1).padStart(2, '0')}`,
    label,
    avgScore:
      buckets[idx].scoredCount > 0
        ? Math.round(buckets[idx].scoreSum / buckets[idx].scoredCount)
        : null,
    greens: buckets[idx].greens,
    reds: buckets[idx].reds,
  }));
}
