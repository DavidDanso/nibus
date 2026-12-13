import { describe, expect, it } from 'vitest';
import {
  canEditCareerDate,
  computeCareerPace,
  computeCareerStreak,
  computeJourneyProgress,
  getRestTokenStatus,
  getYesterdayCommittedTask,
} from '../career';
import type { Goal, GoalDay } from '../types';

const SAMPLE_GOAL: Goal = {
  id: 'goal-1',
  jobTitle: 'Cloud Engineer',
  startDate: '2026-12-01',
  deadline: '2026-12-10',
  dailyTargetHours: 4,
  greensNeeded: 6,
  skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
  status: 'active',
  completedAt: null,
  extensions: [],
};

function makeGoalDay(
  date: string,
  result: 'green' | 'red' | 'rest',
  extra: Partial<GoalDay> = {}
): GoalDay {
  return {
    date,
    goalId: SAMPLE_GOAL.id,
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
    score: result === 'green' ? 85 : result === 'red' ? 45 : 0,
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
    ...extra,
  };
}

describe('domain/career — Journey bar, red/rest/unlogged semantics, streaks & quotas', () => {
  it('red day never fills a segment and never removes an existing green', () => {
    const beforeRed = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'green'),
    ];
    const afterRed = [...beforeRed, makeGoalDay('2026-12-03', 'red')];

    const progBefore = computeJourneyProgress(SAMPLE_GOAL, beforeRed, '2026-12-03', 1);
    const progAfter = computeJourneyProgress(SAMPLE_GOAL, afterRed, '2026-12-03', 1);

    expect(progBefore.greensCount).toBe(2);
    expect(progAfter.greensCount).toBe(2); // unchanged
    expect(progAfter.redsCount).toBe(1);
    expect(progAfter.timeline.find((t) => t.date === '2026-12-03')?.status).toBe('red');
  });

  it('rest day is neither green nor red and does not break the career streak', () => {
    const days = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'green'),
      makeGoalDay('2026-12-03', 'rest'),
      makeGoalDay('2026-12-04', 'red'),
    ];

    const progress = computeJourneyProgress(SAMPLE_GOAL, days, '2026-12-04', 1);
    expect(progress.greensCount).toBe(2);
    expect(progress.redsCount).toBe(1);
    expect(progress.restCount).toBe(1);
    expect(progress.timeline.find((t) => t.date === '2026-12-03')?.status).toBe('rest');

    // Streak across Mon(green), Tue(green), Wed(rest), Thu(red) = 3 work days, not broken
    const streak = computeCareerStreak(days, '2026-12-04');
    expect(streak.current).toBe(3);
    expect(streak.isBroken).toBe(false);

    // Even if today (Dec 5) is still unlogged, streak stays 3 from yesterday
    expect(computeCareerStreak(days, '2026-12-05').current).toBe(3);
    // Missing Dec 5 and arriving on Dec 6 breaks the streak
    expect(computeCareerStreak(days, '2026-12-06')).toMatchObject({
      current: 0,
      isBroken: true,
    });
  });

  it('unlogged days stay unlogged (neither green nor red) and count as lost days in projection', () => {
    const days = [makeGoalDay('2026-12-01', 'green')];
    const progress = computeJourneyProgress(SAMPLE_GOAL, days, '2026-12-04', 1);

    expect(progress.greensCount).toBe(1);
    expect(progress.redsCount).toBe(0);
    expect(progress.restCount).toBe(0);
    expect(progress.timeline.map((t) => t.status)).toEqual([
      'green',
      'unlogged',
      'unlogged',
      'unlogged',
    ]);
  });

  it('computes projection, at-risk detection, and early completion', () => {
    // Strong pace: 3/3 greens so far -> on track to finish before Dec 10
    const onTrackDays = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'green'),
      makeGoalDay('2026-12-03', 'green'),
    ];
    const onTrack = computeJourneyProgress(SAMPLE_GOAL, onTrackDays, '2026-12-03', 1);
    expect(onTrack.isAtRisk).toBe(false);
    expect(onTrack.isCompleted).toBe(false);
    expect(onTrack.projectionText).toContain('On track to finish around');

    // At risk: on Dec 8 (only Dec 8, 9, 10 = 3 loggable days left) with only 1 green (needs 5 more)
    const atRiskDays = [makeGoalDay('2026-12-01', 'green')];
    const atRisk = computeJourneyProgress(SAMPLE_GOAL, atRiskDays, '2026-12-08', 1);
    expect(atRisk.isAtRisk).toBe(true);
    expect(atRisk.greensRemaining).toBe(5);
    expect(atRisk.remainingLoggableDays).toBe(3);
    expect(atRisk.projectionText).toBe('You need 5 greens in 3 days');

    // Early completion: 6 greens earned by Dec 6 (before Dec 10 deadline)
    const completedDays = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'green'),
      makeGoalDay('2026-12-03', 'green'),
      makeGoalDay('2026-12-04', 'green'),
      makeGoalDay('2026-12-05', 'green'),
      makeGoalDay('2026-12-06', 'green'),
    ];
    const completed = computeJourneyProgress(SAMPLE_GOAL, completedDays, '2026-12-06', 1);
    expect(completed.isCompleted).toBe(true);
    expect(completed.isAtRisk).toBe(false);
    expect(completed.completionPercent).toBe(100);
  });

  it('enforces weekly rest token quota per ISO week including strict mode (0)', () => {
    const days = [makeGoalDay('2026-12-02', 'rest')]; // Wed of 2026-W49

    // Default quota 1: already used 1 in 2026-W49
    expect(getRestTokenStatus(days, '2026-12-05', 1)).toMatchObject({
      weekKey: '2026-W49',
      quota: 1,
      used: 1,
      remaining: 0,
      canUseRest: false,
      isStrictMode: false,
    });

    // Next ISO week (2026-W50, Monday Dec 7) resets quota
    expect(getRestTokenStatus(days, '2026-12-07', 1)).toMatchObject({
      weekKey: '2026-W50',
      quota: 1,
      used: 0,
      remaining: 1,
      canUseRest: true,
    });

    // Strict mode (quota = 0) never allows rest tokens
    expect(getRestTokenStatus([], '2026-12-07', 0)).toMatchObject({
      quota: 0,
      used: 0,
      remaining: 0,
      canUseRest: false,
      isStrictMode: true,
    });
  });

  it('locks past days (strictly today only) and reads yesterday committed task', () => {
    const today = '2026-12-10';
    expect(canEditCareerDate('2026-12-10', today)).toBe(true);
    expect(canEditCareerDate('2026-12-09', today)).toBe(false); // yesterday locked
    expect(canEditCareerDate('2026-12-03', today)).toBe(false); // 7 days back locked
    expect(canEditCareerDate('2026-12-11', today)).toBe(false); // future locked

    const days = [
      makeGoalDay('2026-12-09', 'green', {
        tomorrowTask: 'Deploy Terraform VPC module to AWS',
      }),
    ];
    expect(getYesterdayCommittedTask(days, '2026-12-10')).toBe(
      'Deploy Terraform VPC module to AWS'
    );
    expect(getYesterdayCommittedTask(days, '2026-12-09')).toBeNull();
  });

  it('subtracts missed days from days to deadline cleanly (e.g. 65 days to deadline, 4 missed -> 61 days left)', () => {
    // Exact user example: 65 days from today to Feb 14, 2027 with 4 days missed -> 61 days left
    const febDeadlinePace = computeCareerPace({
      startDate: '2026-12-09',
      deadline: '2027-02-14',
      greensNeeded: 60,
      greensCount: 1,
      redsCount: 2,
      unloggedCount: 2,
      openCount: 1,
      remainingLoggableDays: 65,
      isCompleted: false,
    });
    expect(febDeadlinePace.failedDays).toBe(4);
    expect(febDeadlinePace.effectiveDaysLeft).toBe(61);
    expect(febDeadlinePace.headline).toBe('4 days missed · 61 days left to reach your deadline');
    expect(febDeadlinePace.badgeLabel).toBe('4 missed');

    // Falling behind when effective days left < greens remaining
    const behindPace = computeCareerPace({
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      greensNeeded: 20,
      greensCount: 5,
      redsCount: 2,
      unloggedCount: 3,
      openCount: 1,
      remainingLoggableDays: 15,
      isCompleted: false,
    });
    expect(behindPace.failedDays).toBe(5);
    expect(behindPace.effectiveDaysLeft).toBe(10);
    expect(behindPace.paceState).toBe('at_risk');
    expect(behindPace.badgeLabel).toBe('Falling behind');
    expect(behindPace.headline).toBe('5 days missed · 10 days left to reach your deadline');

    // Clean start with 0 missed
    const cleanPace = computeCareerPace({
      startDate: '2026-12-09',
      deadline: '2027-02-14',
      greensNeeded: 60,
      greensCount: 3,
      redsCount: 0,
      unloggedCount: 0,
      openCount: 1,
      remainingLoggableDays: 65,
      isCompleted: false,
    });
    expect(cleanPace.failedDays).toBe(0);
    expect(cleanPace.effectiveDaysLeft).toBe(65);
    expect(cleanPace.badgeLabel).toBe('Clean streak');
    expect(cleanPace.headline).toBe('0 days missed · 65 days left to reach your deadline');
  });
});
