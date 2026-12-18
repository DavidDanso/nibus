import { APP_CONFIG } from '../config/app-config';
import { db } from './database';
import { syncEndedPeriodAdvice } from './advice-actions';
import { syncProgression } from './progression-actions';
import { adviceForDay } from '../domain/advice';
import { generateDemoDataset } from '../domain/demo-data';
import { getLocalToday } from '../domain/dates';

/**
 * Dev-only helper: loads 45 days of tagged demo data ending yesterday without overwriting
 * any real (non-demo) user records, then generates ended-period advice tagged demo: true.
 */
export async function loadDemoData(
  today: string = getLocalToday()
): Promise<{ moneyAdded: number; careerAdded: number; periodAdviceAdded: number }> {
  const [settings, activeGoal] = await Promise.all([
    db.settings.get('default'),
    db.goals.where('status').equals('active').first(),
  ]);

  if (!settings || !activeGoal) {
    throw new Error('Complete onboarding before loading demo data.');
  }

  const dataset = generateDemoDataset({
    today,
    currency: settings.currency,
    dailyCap: settings.dailyCap,
    goal: activeGoal,
    restTokensPerWeek:
      settings.restTokensPerWeek ?? APP_CONFIG.defaults.restTokensPerWeek,
  });

  let moneyAdded = 0;
  let careerAdded = 0;

  await db.transaction(
    'rw',
    [
      db.moneyDays,
      db.goalDays,
      db.goals,
      db.settings,
      db.openQuestions,
      db.reRates,
      db.pipelineLogs,
      db.quizSessions,
    ],
    async () => {
      const earliestDemoDate = dataset.goalDays[0]?.date;
      if (earliestDemoDate && activeGoal.startDate > earliestDemoDate) {
        if (!settings.demoPreStartDate) {
          await db.settings.update('default', {
            demoPreStartDate: activeGoal.startDate,
          });
        }
        await db.goals.update(activeGoal.id, { startDate: earliestDemoDate });
      }

      for (const day of dataset.moneyDays) {
        const existing = await db.moneyDays.get(day.date);
        if (!existing || existing.demo === true) {
          await db.moneyDays.put(day);
          moneyAdded += 1;
        }
      }

      for (const day of dataset.goalDays) {
        const existing = await db.goalDays.get(day.date);
        if (!existing || existing.demo === true) {
          await db.goalDays.put(day);
          careerAdded += 1;
        }
      }

      if (dataset.openQuestions.length > 0) {
        await db.openQuestions.bulkPut(dataset.openQuestions);
      }
      if (dataset.reRates.length > 0) {
        await db.reRates.bulkPut(dataset.reRates);
      }
      if (dataset.pipelineLogs.length > 0) {
        await db.pipelineLogs.bulkPut(dataset.pipelineLogs);
      }
      if (dataset.quizSessions.length > 0) {
        await db.quizSessions.bulkPut(dataset.quizSessions);
      }
    }
  );

  const periodAdviceAdded = await syncEndedPeriodAdvice(today);

  return { moneyAdded, careerAdded, periodAdviceAdded };
}

/**
 * Deletes ONLY records tagged with `demo: true` (including demo-tainted periodAdvice),
 * restores goal startDate if shifted for demo, and regenerates saved day advice for every
 * remaining real closed Money day and logged Career day so zero demo-derived numbers linger.
 */
export async function removeDemoData(today: string = getLocalToday()): Promise<{
  moneyRemoved: number;
  careerRemoved: number;
  periodAdviceRemoved: number;
  realNotesRegenerated: number;
}> {
  let moneyRemoved = 0;
  let careerRemoved = 0;
  let periodAdviceRemoved = 0;
  let realNotesRegenerated = 0;

  await db.transaction(
    'rw',
    [
      db.moneyDays,
      db.goalDays,
      db.periodAdvice,
      db.goals,
      db.settings,
      db.openQuestions,
      db.reRates,
      db.pipelineLogs,
      db.quizSessions,
    ],
    async () => {
      const demoMoney = await db.moneyDays.filter((d) => d.demo === true).toArray();
      moneyRemoved = demoMoney.length;
      await db.moneyDays.bulkDelete(demoMoney.map((d) => d.date));

      const demoCareer = await db.goalDays.filter((d) => d.demo === true).toArray();
      careerRemoved = demoCareer.length;
      await db.goalDays.bulkDelete(demoCareer.map((d) => d.date));

      const demoAdvice = await db.periodAdvice.filter((p) => p.demo === true).toArray();
      periodAdviceRemoved = demoAdvice.length;
      await db.periodAdvice.bulkDelete(demoAdvice.map((p) => p.id));

      const demoQuestions = await db.openQuestions.filter((q) => q.demo === true).toArray();
      if (demoQuestions.length > 0) {
        await db.openQuestions.bulkDelete(demoQuestions.map((q) => q.id));
      }

      const demoReRates = await db.reRates.filter((r) => r.demo === true).toArray();
      if (demoReRates.length > 0) {
        await db.reRates.bulkDelete(demoReRates.map((r) => r.id));
      }

      const demoPipelines = await db.pipelineLogs.filter((p) => p.demo === true).toArray();
      if (demoPipelines.length > 0) {
        await db.pipelineLogs.bulkDelete(demoPipelines.map((p) => p.id));
      }

      const demoQuizSessions = await db.quizSessions.filter((s) => s.demo === true).toArray();
      if (demoQuizSessions.length > 0) {
        await db.quizSessions.bulkDelete(demoQuizSessions.map((s) => s.id));
      }

      const settings = await db.settings.get('default');
      const goals = await db.goals.toArray();
      const activeGoal = goals.find((g) => g.status === 'active') ?? goals[0];

      if (settings?.demoPreStartDate && activeGoal) {
        await db.goals.update(activeGoal.id, {
          startDate: settings.demoPreStartDate,
        });
        await db.settings.update('default', { demoPreStartDate: null });
      }

      const lastVariantByRule: Record<string, number> = {
        ...(settings?.lastAdviceVariantByRule ?? {}),
      };

      // Regenerate saved day advice for every remaining REAL closed Money day
      const realMoneyDays = (await db.moneyDays.toArray())
        .filter((d) => d.closed && d.demo !== true)
        .sort((a, b) => (a.date < b.date ? -1 : 1));

      for (const mDay of realMoneyDays) {
        const note = adviceForDay(
          {
            feature: 'money',
            day: mDay,
            dailyCap: settings?.dailyCap ?? null,
          },
          { lastVariantByRule }
        );
        lastVariantByRule[note.ruleId] = note.variantIndex;
        await db.moneyDays.update(mDay.date, { advice: note });
        realNotesRegenerated += 1;
      }

      // Regenerate saved day advice for every remaining REAL logged Career day
      const goalMap = new Map(
        (await db.goals.toArray()).map((g) => [g.id, g])
      );
      const realGoalDays = (await db.goalDays.toArray())
        .filter((d) => d.demo !== true)
        .sort((a, b) => (a.date < b.date ? -1 : 1));

      const chronologicalRealGoalDays = [];
      for (const gDay of realGoalDays) {
        const goal = goalMap.get(gDay.goalId) ?? activeGoal;
        if (!goal) continue;
        const note = adviceForDay(
          {
            feature: 'career',
            day: gDay,
            goal,
            allGoalDays: chronologicalRealGoalDays,
            restTokensPerWeek:
              settings?.restTokensPerWeek ?? APP_CONFIG.defaults.restTokensPerWeek,
          },
          { lastVariantByRule }
        );
        lastVariantByRule[note.ruleId] = note.variantIndex;
        await db.goalDays.update(gDay.date, { advice: note });
        chronologicalRealGoalDays.push({ ...gDay, advice: note });
        realNotesRegenerated += 1;
      }

      if (settings) {
        await db.settings.update('default', {
          lastAdviceVariantByRule: lastVariantByRule,
        });
      }
    }
  );

  // Re-sync any ended periods that contain remaining real days and refresh XP/level
  await syncEndedPeriodAdvice(today);
  await syncProgression({ today });

  return {
    moneyRemoved,
    careerRemoved,
    periodAdviceRemoved,
    realNotesRegenerated,
  };
}
