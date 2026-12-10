import { APP_CONFIG } from '../config/app-config';
import { db } from './database';
import {
  adviceForDay,
  adviceForMonth,
  adviceForWeek,
  adviceForYear,
  isPeriodLastDay,
  selectMissingEndedPeriods,
} from '../domain/advice';
import {
  addDays,
  getIsoWeekKey,
  getLocalToday,
  getMonthKey,
  getWeekDateRange,
  getYearKey,
} from '../domain/dates';
import type { AdviceNote, Goal, GoalDay, MoneyDay, PeriodAdvice } from '../domain/types';

async function rememberVariant(ruleId: string, variantIndex: number): Promise<void> {
  const settings = await db.settings.get('default');
  if (!settings) return;
  await db.settings.update('default', {
    lastAdviceVariantByRule: {
      ...settings.lastAdviceVariantByRule,
      [ruleId]: variantIndex,
    },
  });
}

async function generateAndStorePeriodAdvice(params: {
  feature: 'money' | 'career';
  type: 'week' | 'month' | 'year';
  periodKey: string;
  forceRegenerate?: boolean;
}): Promise<PeriodAdvice | null> {
  const id = `${params.feature}:${params.type}:${params.periodKey}`;
  if (!params.forceRegenerate) {
    const existing = await db.periodAdvice.get(id);
    if (existing) return existing;
  }

  const settings = await db.settings.get('default');
  if (!settings) return null;

  const lastVariantByRule = settings.lastAdviceVariantByRule;
  let note: AdviceNote | null = null;
  let containsDemoRecords = false;

  if (params.feature === 'money') {
    const [allDays, categories] = await Promise.all([
      db.moneyDays.toArray(),
      db.categories.toArray(),
    ]);
    const periodDays = allDays.filter((d) => {
      if (params.type === 'week') return getIsoWeekKey(d.date) === params.periodKey;
      if (params.type === 'month') return getMonthKey(d.date) === params.periodKey;
      return getYearKey(d.date) === params.periodKey;
    });
    const closedInPeriod = periodDays.filter((d) => d.closed);
    if (closedInPeriod.length === 0) return null;
    containsDemoRecords = closedInPeriod.some((d) => d.demo === true);

    if (params.type === 'week') {
      const sampleDate = closedInPeriod[0].date;
      const prevRange = getWeekDateRange(addDays(getWeekDateRange(sampleDate).start, -1));
      const previousWeekDays = allDays.filter(
        (d) => d.date >= prevRange.start && d.date <= prevRange.end
      );
      note = adviceForWeek(
        {
          feature: 'money',
          periodKey: params.periodKey,
          currency: settings.currency,
          days: periodDays,
          previousWeekDays,
          categories,
        },
        { lastVariantByRule }
      );
    } else if (params.type === 'month') {
      note = adviceForMonth(
        {
          feature: 'money',
          periodKey: params.periodKey,
          currency: settings.currency,
          days: periodDays,
          categories,
        },
        { lastVariantByRule }
      );
    } else {
      note = adviceForYear(
        {
          feature: 'money',
          periodKey: params.periodKey,
          currency: settings.currency,
          days: periodDays,
          categories,
        },
        { lastVariantByRule }
      );
    }
  } else {
    const [allGoalDays, goals] = await Promise.all([
      db.goalDays.toArray(),
      db.goals.toArray(),
    ]);
    const goal = goals.find((g) => g.status === 'active') ?? goals[0];
    if (!goal) return null;

    const periodDays = allGoalDays.filter((d) => {
      if (d.goalId !== goal.id) return false;
      if (params.type === 'week') return getIsoWeekKey(d.date) === params.periodKey;
      if (params.type === 'month') return getMonthKey(d.date) === params.periodKey;
      return getYearKey(d.date) === params.periodKey;
    });
    if (periodDays.length === 0) return null;
    containsDemoRecords = periodDays.some((d) => d.demo === true);

    if (params.type === 'week') {
      note = adviceForWeek(
        { feature: 'career', periodKey: params.periodKey, goal, days: periodDays },
        { lastVariantByRule }
      );
    } else if (params.type === 'month') {
      note = adviceForMonth(
        { feature: 'career', periodKey: params.periodKey, goal, days: periodDays },
        { lastVariantByRule }
      );
    } else {
      note = adviceForYear(
        { feature: 'career', periodKey: params.periodKey, goal, days: periodDays },
        { lastVariantByRule }
      );
    }
  }

  if (!note) return null;

  const record: PeriodAdvice = {
    id,
    feature: params.feature,
    type: params.type,
    periodKey: params.periodKey,
    advice: note,
    createdAt: new Date().toISOString(),
    ...(containsDemoRecords ? { demo: true } : {}),
  };

  await db.periodAdvice.put(record);
  await rememberVariant(note.ruleId, note.variantIndex);
  return record;
}

/**
 * Generates and persists a Money day's Coach Note (regenerating cleanly on re-close).
 * Also generates period advice if this day is the last day of a week, month, or year.
 */
export async function generateMoneyDayAdvice(day: MoneyDay): Promise<AdviceNote> {
  const [settings, dayBudget] = await Promise.all([
    db.settings.get('default'),
    db.budgets.get(`day:${day.date}`),
  ]);
  const effectiveDailyCap =
    dayBudget && dayBudget.currency === day.currency ? dayBudget.amount : null;
  const note = adviceForDay(
    {
      feature: 'money',
      day,
      dailyCap: effectiveDailyCap,
    },
    { lastVariantByRule: settings?.lastAdviceVariantByRule }
  );

  await db.moneyDays.update(day.date, { advice: note });
  await rememberVariant(note.ruleId, note.variantIndex);

  if (isPeriodLastDay(day.date, 'week')) {
    await generateAndStorePeriodAdvice({
      feature: 'money',
      type: 'week',
      periodKey: getIsoWeekKey(day.date),
      forceRegenerate: true,
    });
  }
  if (isPeriodLastDay(day.date, 'month')) {
    await generateAndStorePeriodAdvice({
      feature: 'money',
      type: 'month',
      periodKey: getMonthKey(day.date),
      forceRegenerate: true,
    });
  }
  if (isPeriodLastDay(day.date, 'year')) {
    await generateAndStorePeriodAdvice({
      feature: 'money',
      type: 'year',
      periodKey: getYearKey(day.date),
      forceRegenerate: true,
    });
  }

  return note;
}

/**
 * Generates and persists a Career day's Coach Note (regenerating cleanly on re-save).
 * Also generates period advice if this day is the last day of a week, month, or year.
 */
export async function generateCareerDayAdvice(
  day: GoalDay,
  goal: Goal
): Promise<AdviceNote> {
  const [settings, allGoalDays, openQuestions, reRates, pipelineLogs] =
    await Promise.all([
      db.settings.get('default'),
      db.goalDays.toArray(),
      db.openQuestions.toArray(),
      db.reRates.toArray(),
      db.pipelineLogs.toArray(),
    ]);

  const note = adviceForDay(
    {
      feature: 'career',
      day,
      goal,
      allGoalDays,
      restTokensPerWeek:
        settings?.restTokensPerWeek ?? APP_CONFIG.defaults.restTokensPerWeek,
      openQuestions,
      reRates,
      pipelineLogs,
      weeklyTargets: settings?.weeklyTargets,
    },
    { lastVariantByRule: settings?.lastAdviceVariantByRule }
  );

  await db.goalDays.update(day.date, { advice: note });
  await rememberVariant(note.ruleId, note.variantIndex);

  if (isPeriodLastDay(day.date, 'week')) {
    await generateAndStorePeriodAdvice({
      feature: 'career',
      type: 'week',
      periodKey: getIsoWeekKey(day.date),
      forceRegenerate: true,
    });
  }
  if (isPeriodLastDay(day.date, 'month')) {
    await generateAndStorePeriodAdvice({
      feature: 'career',
      type: 'month',
      periodKey: getMonthKey(day.date),
      forceRegenerate: true,
    });
  }
  if (isPeriodLastDay(day.date, 'year')) {
    await generateAndStorePeriodAdvice({
      feature: 'career',
      type: 'year',
      periodKey: getYearKey(day.date),
      forceRegenerate: true,
    });
  }

  return note;
}

/**
 * Idempotent catch-up sync run on app open: generates period advice for any ended periods
 * with at least one closed/logged day, in chronological order, capped at 8 weeks / 3 months / 1 year.
 * Never duplicates or regenerates already-stored period advice.
 */
export async function syncEndedPeriodAdvice(
  today: string = getLocalToday()
): Promise<number> {
  const [existingPeriodAdvice, moneyDays, goalDays] = await Promise.all([
    db.periodAdvice.toArray(),
    db.moneyDays.toArray(),
    db.goalDays.toArray(),
  ]);

  const existingIds = new Set(existingPeriodAdvice.map((p) => p.id));

  const moneyPending = selectMissingEndedPeriods({
    feature: 'money',
    activeDates: moneyDays.filter((d) => d.closed).map((d) => d.date),
    existingIds,
    today,
  });

  const careerPending = selectMissingEndedPeriods({
    feature: 'career',
    activeDates: goalDays.map((d) => d.date),
    existingIds,
    today,
  });

  let createdCount = 0;
  for (const item of [...moneyPending, ...careerPending]) {
    const created = await generateAndStorePeriodAdvice({
      feature: item.feature,
      type: item.type,
      periodKey: item.periodKey,
      forceRegenerate: false,
    });
    if (created) createdCount += 1;
  }

  return createdCount;
}
