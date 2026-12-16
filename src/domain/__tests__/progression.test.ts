import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, createDefaultSettings } from '../../db/database';
import {
  BADGE_DEFINITIONS,
  computeBackupReminder,
  computeStarterWeekStatus,
  computeTotalXp,
  dismissV4UpgradeBackupBannerPatch,
  evaluateNewlyEarnedBadges,
  getLevelForXp,
  selectNewMilestoneMoments,
  shouldShowV4UpgradeBackupBanner,
} from '../progression';
import type { Goal, GoalDay, MoneyDay } from '../types';

function makeMoneyDay(date: string, overrides: Partial<MoneyDay> = {}): MoneyDay {
  return {
    date,
    currency: 'GHS',
    incomes: [],
    expenses: [],
    closed: true,
    isNoSpend: false,
    closingBalance: null,
    unknownAmount: null,
    lateEntry: false,
    advice: null,
    ...overrides,
  };
}

function makeGoalDay(
  date: string,
  result: 'green' | 'red' | 'rest',
  goalId: string = 'g1'
): GoalDay {
  return {
    date,
    goalId,
    activities: [],
    pipelineActions: {
      applications: 0,
      cvUpdate: false,
      githubPublish: false,
      outreach: 0,
      interviewPrep: false,
      contentPost: false,
    },
    committedTaskText: null,
    committedTaskDone: null,
    proofLinks: [],
    proofNote: '',
    artifactTypes: [],
    tomorrowTask: '',
    score: result === 'green' ? 84 : result === 'red' ? 50 : 0,
    breakdown: {
      execution: 0,
      skillDepth: 0,
      pipeline: 0,
      specificity: 0,
      reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
      missedPoints: [],
    },
    result,
    lateEntry: false,
    advice: null,
  };
}

describe('domain/progression — idempotent XP, 5 levels & exact 6 badges', () => {
  it('computes XP idempotently per calendar day and never mints XP from edits or duplicates', () => {
    const m1 = makeMoneyDay('2026-12-01', {
      incomes: [{ id: 'i1', amount: 50, currency: 'GHS', createdAt: '' }],
      expenses: [{ id: 'e1', amount: 20, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
    }); // +10
    const m2 = makeMoneyDay('2026-12-02', { isNoSpend: true }); // +10 +5 = 15
    const mOpen = makeMoneyDay('2026-12-03', { closed: false }); // 0
    const c1 = makeGoalDay('2026-12-01', 'green'); // +15 +15 = 30
    const c2 = makeGoalDay('2026-12-02', 'red'); // +15
    const c3 = makeGoalDay('2026-12-03', 'rest'); // 0

    const first = computeTotalXp([m1, m2, mOpen], [c1, c2, c3]);
    expect(first).toBe(70);

    // Duplicate same-date entries cannot double-award
    const withDupes = computeTotalXp([m1, m1, m2], [c1, c1, c2, c3]);
    expect(withDupes).toBe(70);

    // Editing a green day down to red recomputes cleanly without leaving extra XP
    const editedDown = computeTotalXp([m1, m2], [{ ...c1, result: 'red' }, c2, c3]);
    expect(editedDown).toBe(55);
  });

  it('maps exact level boundaries across all 5 levels', () => {
    expect(getLevelForXp(0)).toMatchObject({ level: 1, name: 'Foundation' });
    expect(getLevelForXp(149)).toMatchObject({ level: 1, name: 'Foundation' });
    expect(getLevelForXp(150)).toMatchObject({ level: 2, name: 'Builder' });
    expect(getLevelForXp(450)).toMatchObject({ level: 3, name: 'Operator' });
    expect(getLevelForXp(1000)).toMatchObject({ level: 4, name: 'Engineer' });
    expect(getLevelForXp(2000)).toMatchObject({ level: 5, name: 'Architect', nextLevelMinXp: null });
  });

  it('awards each of the exact 6 badges under its precise trigger rules', () => {
    expect(BADGE_DEFINITIONS).toHaveLength(6);

    // 1. First Day Closed
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: [makeMoneyDay('2026-12-01')],
        goalDays: [],
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-02',
      })
    ).toContain('first_day_closed');

    // 2. 7-Day Streak (Career logged streak with a rest day bridging — rest day does NOT break it)
    const careerStreakDays = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'red'),
      makeGoalDay('2026-12-03', 'green'),
      makeGoalDay('2026-12-04', 'rest'), // rest bridge
      makeGoalDay('2026-12-05', 'green'),
      makeGoalDay('2026-12-06', 'red'),
      makeGoalDay('2026-12-07', 'green'),
      makeGoalDay('2026-12-08', 'green'),
    ];
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: [],
        goalDays: careerStreakDays,
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-08',
      })
    ).toContain('seven_day_streak');

    // 3. First Profit Week (requires ended ISO week, net > 0, and >= 4 closed days)
    const threeClosedProfitDays = [
      makeMoneyDay('2026-11-30', { incomes: [{ id: '1', amount: 100, currency: 'GHS', createdAt: '' }] }),
      makeMoneyDay('2026-12-01', { incomes: [{ id: '2', amount: 50, currency: 'GHS', createdAt: '' }] }),
      makeMoneyDay('2026-12-02', { incomes: [{ id: '3', amount: 50, currency: 'GHS', createdAt: '' }] }),
    ];
    // Only 3 closed days -> NOT awarded
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: threeClosedProfitDays,
        goalDays: [],
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-07',
      })
    ).not.toContain('first_profit_week');

    const fourClosedProfitDays = [
      ...threeClosedProfitDays,
      makeMoneyDay('2026-12-03', { expenses: [{ id: 'e1', amount: 20, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }] }),
    ];
    // Mid-week (Dec 5, week ends Dec 6) -> NOT awarded yet
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: fourClosedProfitDays,
        goalDays: [],
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-05',
      })
    ).not.toContain('first_profit_week');

    // After week ends (Dec 7) -> AWARDED!
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: fourClosedProfitDays,
        goalDays: [],
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-07',
      })
    ).toContain('first_profit_week');

    // 4 & 5. First Green & 7 Greens across multiple goals
    const sevenGreensAcrossGoals = [
      makeGoalDay('2026-11-01', 'green', 'g1'),
      makeGoalDay('2026-11-03', 'green', 'g1'),
      makeGoalDay('2026-11-05', 'green', 'g1'),
      makeGoalDay('2026-11-07', 'green', 'g1'),
      makeGoalDay('2026-12-01', 'green', 'g2'),
      makeGoalDay('2026-12-02', 'green', 'g2'),
      makeGoalDay('2026-12-03', 'green', 'g2'),
    ];
    const greenBadges = evaluateNewlyEarnedBadges({
      moneyDays: [],
      goalDays: sevenGreensAcrossGoals,
      categories: DEFAULT_CATEGORIES,
      existingBadges: [],
      today: '2026-12-05',
    });
    expect(greenBadges).toContain('first_green');
    expect(greenBadges).toContain('seven_greens');

    // 6. Comeback (green is the next logged non-rest day after a red day, ignoring rest days in between)
    const comebackDays = [
      makeGoalDay('2026-12-01', 'red'),
      makeGoalDay('2026-12-02', 'rest'),
      makeGoalDay('2026-12-03', 'green'),
    ];
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: [],
        goalDays: comebackDays,
        categories: DEFAULT_CATEGORIES,
        existingBadges: [],
        today: '2026-12-03',
      })
    ).toContain('comeback');

    // Already earned badges are never re-awarded
    expect(
      evaluateNewlyEarnedBadges({
        moneyDays: [],
        goalDays: comebackDays,
        categories: DEFAULT_CATEGORIES,
        existingBadges: [
          { id: 'first_green', earnedAt: '2026-12-03T12:00:00Z' },
          { id: 'comeback', earnedAt: '2026-12-03T12:00:00Z' },
        ],
        today: '2026-12-03',
      })
    ).toEqual([]);
  });

  it('fires each of the 4 confetti milestone moments at most once ever', () => {
    expect(
      selectNewMilestoneMoments({
        newlyEarnedBadges: ['first_green', 'comeback'],
        justCompletedGoal: false,
        celebratedMilestones: [],
      })
    ).toEqual(['first_green']);

    expect(
      selectNewMilestoneMoments({
        newlyEarnedBadges: ['first_green'],
        justCompletedGoal: true,
        celebratedMilestones: ['first_green', 'goal_completion'],
      })
    ).toEqual([]);
  });

  it('tracks starter week 7 items and backup reminder rules cleanly', () => {
    const settings = createDefaultSettings('2026-12-01');
    const goal: Goal = {
      id: 'g1',
      jobTitle: 'Cloud Engineer',
      startDate: '2026-12-01',
      deadline: '2027-03-01',
      dailyTargetHours: 4,
      greensNeeded: 70,
      skillTags: ['AWS', 'Linux', 'Docker/Containers', 'Terraform/IaC'],
      status: 'active',
      completedAt: null,
      extensions: [],
    };

    const day2 = computeStarterWeekStatus({
      settings,
      moneyDays: [],
      goalDays: [],
      goals: [goal],
      today: '2026-12-03',
    });
    expect(day2.visible).toBe(true);
    expect(day2.completedCount).toBe(1);

    // Day 8 (outside first 7 days) hides starter week and triggers never-backed-up reminder
    const day8 = computeStarterWeekStatus({
      settings,
      moneyDays: [],
      goalDays: [],
      goals: [goal],
      today: '2026-12-08',
    });
    expect(day8.visible).toBe(false);

    expect(computeBackupReminder(settings, '2026-12-06').shouldRemind).toBe(false);
    expect(computeBackupReminder(settings, '2026-12-08')).toMatchObject({
      shouldRemind: true,
      reason: 'never_backed_up',
    });
    // Default backup reminder interval is 7 days (configurable per settings)
    expect(
      computeBackupReminder({ createdAt: '2026-10-01', lastBackupAt: '2026-11-24' }, '2026-12-01')
        .shouldRemind
    ).toBe(false); // exactly 7 days
    expect(
      computeBackupReminder({ createdAt: '2026-10-01', lastBackupAt: '2026-11-23' }, '2026-12-01')
    ).toMatchObject({
      shouldRemind: true,
      reason: 'overdue',
      daysSinceBackup: 8,
    });
    // User-configured 30-day interval overrides the 7-day default
    expect(
      computeBackupReminder(
        { createdAt: '2026-10-01', lastBackupAt: '2026-11-01', backupReminderDays: 30 },
        '2026-12-01'
      ).shouldRemind
    ).toBe(false);
    expect(
      computeBackupReminder(
        { createdAt: '2026-10-01', lastBackupAt: '2026-11-01', backupReminderDays: 30 },
        '2026-12-02'
      )
    ).toMatchObject({
      shouldRemind: true,
      reason: 'overdue',
      daysSinceBackup: 31,
    });
  });

  it('shows the one-time v4 upgrade backup banner only when pending and hides it permanently after dismiss/export', () => {
    const fresh = createDefaultSettings('2026-12-01');
    expect(shouldShowV4UpgradeBackupBanner(fresh)).toBe(false);
    expect(shouldShowV4UpgradeBackupBanner(undefined)).toBe(false);
    expect(shouldShowV4UpgradeBackupBanner({ v4UpgradeBackupBannerPending: undefined })).toBe(false);
    expect(shouldShowV4UpgradeBackupBanner({ v4UpgradeBackupBannerPending: false })).toBe(false);

    const upgraded = { ...fresh, v4UpgradeBackupBannerPending: true };
    expect(shouldShowV4UpgradeBackupBanner(upgraded)).toBe(true);

    const dismissed = { ...upgraded, ...dismissV4UpgradeBackupBannerPatch() };
    expect(dismissed.v4UpgradeBackupBannerPending).toBe(false);
    expect(shouldShowV4UpgradeBackupBanner(dismissed)).toBe(false);
  });
});
