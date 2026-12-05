import { APP_CONFIG } from '../config/app-config';
import { db } from './database';
import { syncEndedPeriodAdvice } from './advice-actions';
import { generateDemoDataset } from '../domain/demo-data';
import { getLocalToday } from '../domain/dates';

/**
 * Dev-only helper: loads 45 days of tagged demo data ending yesterday without overwriting
 * any real (non-demo) user records, then generates ended-period advice.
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

  await db.transaction('rw', [db.moneyDays, db.goalDays, db.goals], async () => {
    // Ensure activeGoal.startDate covers the demo span so Journey timeline displays cleanly
    const earliestDemoDate = dataset.goalDays[0]?.date;
    if (earliestDemoDate && activeGoal.startDate > earliestDemoDate) {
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
  });

  const periodAdviceAdded = await syncEndedPeriodAdvice(today);

  return { moneyAdded, careerAdded, periodAdviceAdded };
}

/**
 * Deletes ONLY records tagged with `demo: true`. Never touches real user data.
 */
export async function removeDemoData(): Promise<{
  moneyRemoved: number;
  careerRemoved: number;
  periodAdviceRemoved: number;
}> {
  let moneyRemoved = 0;
  let careerRemoved = 0;
  let periodAdviceRemoved = 0;

  await db.transaction('rw', [db.moneyDays, db.goalDays, db.periodAdvice], async () => {
    const demoMoney = await db.moneyDays.filter((d) => d.demo === true).toArray();
    moneyRemoved = demoMoney.length;
    await db.moneyDays.bulkDelete(demoMoney.map((d) => d.date));

    const demoCareer = await db.goalDays.filter((d) => d.demo === true).toArray();
    careerRemoved = demoCareer.length;
    await db.goalDays.bulkDelete(demoCareer.map((d) => d.date));

    const demoAdvice = await db.periodAdvice.filter((p) => p.demo === true).toArray();
    periodAdviceRemoved = demoAdvice.length;
    await db.periodAdvice.bulkDelete(demoAdvice.map((p) => p.id));
  });

  return { moneyRemoved, careerRemoved, periodAdviceRemoved };
}
