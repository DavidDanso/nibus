import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../db/database';
import { adviceForDay } from '../advice';
import { generateDemoDataset } from '../demo-data';
import { computePeriodAggregates } from '../money';
import type { Goal, GoalDay } from '../types';

const DEMO_GOAL: Goal = {
  id: 'demo-goal',
  jobTitle: 'Cloud Engineer',
  startDate: '2026-10-21',
  deadline: '2027-03-01',
  dailyTargetHours: 4,
  greensNeeded: 60,
  skillTags: [
    'AWS',
    'Linux',
    'Networking',
    'Terraform/IaC',
    'Docker/Containers',
    'CI/CD',
    'Scripting (Python/Bash)',
    'Cloud Security',
  ],
  status: 'active',
  completedAt: null,
  extensions: [],
};

describe('domain/demo-data — 45-day dev-only generator', () => {
  it('generates 45 tagged days ending yesterday covering all key Money and Career advice scenarios', () => {
    const today = '2026-12-05';
    const { moneyDays, goalDays, openQuestions, reRates, pipelineLogs, quizSessions } = generateDemoDataset({
      today,
      currency: 'GHS',
      dailyCap: 150,
      goal: DEMO_GOAL,
      restTokensPerWeek: 1,
    });

    expect(moneyDays).toHaveLength(45);
    expect(goalDays).toHaveLength(45);
    expect(moneyDays[moneyDays.length - 1].date).toBe('2026-12-04'); // ends yesterday
    expect(goalDays[goalDays.length - 1].date).toBe('2026-12-04');

    // Every single record tagged demo: true
    expect(moneyDays.every((d) => d.demo === true)).toBe(true);
    expect(goalDays.every((d) => d.demo === true)).toBe(true);
    expect(openQuestions.every((q) => q.demo === true)).toBe(true);
    expect(reRates.every((r) => r.demo === true)).toBe(true);
    expect(pipelineLogs.every((p) => p.demo === true)).toBe(true);
    expect(quizSessions.every((s) => s.demo === true)).toBe(true);
    expect(quizSessions.length).toBeGreaterThanOrEqual(4);

    // Mixed v1 legacy + v2 Understanding Log + v3 AI Quiz records present
    expect(goalDays.some((d) => (d.scoringVersion ?? 1) === 1)).toBe(true);
    expect(goalDays.some((d) => d.scoringVersion === 2)).toBe(true);
    expect(goalDays.some((d) => d.scoringVersion === 3 && d.aiStatus === 'graded')).toBe(true);
    expect(goalDays.some((d) => d.scoringVersion === 3 && d.aiStatus === 'unavailable')).toBe(true);
    expect(goalDays.some((d) => d.scoringVersion === 3 && d.result === 'pendingQuiz')).toBe(true);
    expect(quizSessions.some((s) => s.disputes.length > 0)).toBe(true);
    expect(openQuestions.some((q) => q.status === 'resolved')).toBe(true);
    expect(openQuestions.some((q) => q.status === 'open')).toBe(true);
    expect(reRates.some((r) => r.status === 'done')).toBe(true);
    expect(reRates.some((r) => r.status === 'due' && r.dueDate <= today)).toBe(true);
    expect(pipelineLogs.length).toBeGreaterThan(0);

    // Money scenarios present
    expect(moneyDays.some((d) => d.isNoSpend)).toBe(true);
    expect(moneyDays.some((d) => d.advice?.ruleId === 'money_wallet_unknown')).toBe(true);
    const agg = computePeriodAggregates(moneyDays, DEFAULT_CATEGORIES).byCurrency[0];
    expect(agg.moneyLeaks.some((l) => l.categoryId === 'food')).toBe(true);

    // Career scenarios present (including both v1 and v2 rules)
    const careerRuleIds = new Set(goalDays.map((d) => d.advice?.ruleId));
    expect(careerRuleIds.has('career_green_streak_milestone')).toBe(true);
    expect(careerRuleIds.has('career_first_red_after_streak')).toBe(true);
    expect(careerRuleIds.has('career_two_reds')).toBe(true);
    expect(careerRuleIds.has('career_no_pipeline_3_days')).toBe(true);
    expect(careerRuleIds.has('career_gate_held')).toBe(true);
    expect(goalDays.some((d) => d.result === 'rest')).toBe(true);

    // Yesterday has a tomorrowTask so today's Career log shows Yesterday's Committed Task
    expect(goalDays[goalDays.length - 1].tomorrowTask.length).toBeGreaterThan(10);
  });

  it('regenerating real day advice after removing demo days clears demo-derived streak citations', () => {
    const today = '2026-12-05';
    const { goalDays: demoGoalDays } = generateDemoDataset({
      today,
      currency: 'GHS',
      dailyCap: 150,
      goal: DEMO_GOAL,
      restTokensPerWeek: 1,
    });

    // Suppose the user logs a real green day on `today` while demo data is loaded.
    // Demo data has greens on Dec 3 and Dec 4 -> with demo data, today completes a 3-day green streak!
    const realToday: GoalDay = {
      ...demoGoalDays[demoGoalDays.length - 1],
      date: today,
      demo: undefined,
    };

    const noteWithDemo = adviceForDay({
      feature: 'career',
      day: realToday,
      goal: DEMO_GOAL,
      allGoalDays: demoGoalDays,
      restTokensPerWeek: 1,
    });
    expect(noteWithDemo.ruleId).toBe('career_green_streak_milestone');
    expect(noteWithDemo.message).toContain('3');

    // After removing all `demo: true` records and regenerating realToday's advice with only real days:
    const remainingRealDays = [realToday].filter((d) => d.demo !== true);
    const noteAfterCleanup = adviceForDay({
      feature: 'career',
      day: realToday,
      goal: { ...DEMO_GOAL, startDate: today },
      allGoalDays: remainingRealDays.filter((d) => d.date !== today),
      restTokensPerWeek: 1,
    });
    expect(noteAfterCleanup.ruleId).not.toBe('career_green_streak_milestone');
    expect(noteAfterCleanup.message).not.toContain('3 consecutive emerald days');
  });
});
