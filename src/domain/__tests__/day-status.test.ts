import { describe, expect, it } from 'vitest';
import {
  CUTOFF_COPY,
  VERDICT_COPY,
  buildComebackPlan,
  buildVerdictAriaAnnouncement,
  canLogCareerDay,
  computeCareerStreak,
  computeJourneyProgress,
  dayStatus,
  getCareerCutoffOptions,
  isAtOrAfterCutoff,
  isCareerLateEntry,
  isValidCareerCutoffTime,
  pointsToGreenThreshold,
  resolveCareerCutoffTime,
  shouldPlayVerdictAnimation,
  verdictTier,
} from '../career';
import { formatLocalDate } from '../dates';
import { msUntilNextCareerBoundary } from '../midnight';
import { evaluateCareerDay } from '../scoring';
import type { Goal, GoalDay } from '../types';

const BANNED_SHAMING_PATTERNS = [
  /\blazy\b/i,
  /\bfailed\b/i,
  /\bfailure\b/i,
  /\bshould have\b/i,
  /\bbad\b/i,
  /\bwasted\b/i,
  /\bterrible\b/i,
  /\bpathetic\b/i,
  /\bdisappointing\b/i,
  /\bshame\b/i,
  /\bguilty\b/i,
  /\bguilt\b/i,
  /\bstupid\b/i,
  /\bworthless\b/i,
  /\birresponsible\b/i,
  /\breckless\b/i,
  /\bslacking\b/i,
  /\bexcuse\b/i,
  /\bawful\b/i,
  /\bhorrible\b/i,
  /\bdisaster\b/i,
  /\bruined\b/i,
];

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function localDateTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0
): Date {
  return new Date(year, month - 1, day, hour, minute, second, 0);
}

const BASE_GOAL: Goal = {
  id: 'goal-1',
  jobTitle: 'Cloud Engineer',
  startDate: '2026-12-01',
  createdAt: localDateTime(2026, 12, 1, 9, 0, 0).toISOString(),
  deadline: '2026-12-20',
  dailyTargetHours: 4,
  greensNeeded: 10,
  skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
  status: 'active',
  completedAt: null,
  extensions: [],
};

function makeGoalDay(
  date: string,
  score: number,
  result: 'green' | 'red' | 'rest' = score >= 75 ? 'green' : 'red',
  extra: Partial<GoalDay> = {}
): GoalDay {
  return {
    date,
    goalId: BASE_GOAL.id,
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
    score: result === 'rest' ? 0 : score,
    breakdown: {
      execution: result === 'rest' ? 0 : Math.min(40, Math.round(score * 0.4)),
      skillDepth: result === 'rest' ? 0 : Math.min(25, Math.round(score * 0.25)),
      pipeline: result === 'rest' ? 0 : Math.min(20, Math.round(score * 0.2)),
      specificity: result === 'rest' ? 0 : Math.min(15, Math.round(score * 0.15)),
      reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
      missedPoints:
        result === 'red'
          ? ['+8 pts: Log a pipeline action (application sent, GitHub publish, or outreach).']
          : [],
    },
    result,
    lateEntry: false,
    advice: null,
    ...extra,
  };
}

describe('domain/day-status — pure Career dayStatus model', () => {
  it('returns green (>=75), red (<75 logged), and rest strictly by logged result & score', () => {
    const now = localDateTime(2026, 12, 5, 14, 0, 0);
    const days = [
      makeGoalDay('2026-12-01', 75, 'green'),
      makeGoalDay('2026-12-02', 74, 'red'),
      makeGoalDay('2026-12-03', 0, 'rest'),
      // Even if a day improves from 40 to 65, it is STILL red (never relative improvement)
      makeGoalDay('2026-12-04', 65, 'red'),
    ];

    expect(dayStatus('2026-12-01', now, BASE_GOAL, days)).toBe('green');
    expect(dayStatus('2026-12-02', now, BASE_GOAL, days)).toBe('red');
    expect(dayStatus('2026-12-03', now, BASE_GOAL, days)).toBe('rest');
    expect(dayStatus('2026-12-04', now, BASE_GOAL, days)).toBe('red');
  });

  it('transitions today from open at 20:59:59 to unlogged at 21:00:00 and handles midnight rollover', () => {
    const oneSecBefore = localDateTime(2026, 12, 5, 20, 59, 59);
    const exactCutoff = localDateTime(2026, 12, 5, 21, 0, 0);
    const beforeMidnight = localDateTime(2026, 12, 5, 23, 59, 59);
    const afterMidnight = localDateTime(2026, 12, 6, 0, 0, 0);

    expect(dayStatus('2026-12-05', oneSecBefore, BASE_GOAL, [])).toBe('open');
    expect(isCareerLateEntry('2026-12-05', oneSecBefore)).toBe(false);

    expect(dayStatus('2026-12-05', exactCutoff, BASE_GOAL, [])).toBe('unlogged');
    expect(isCareerLateEntry('2026-12-05', exactCutoff)).toBe(true);

    // Still recoverable until local midnight
    expect(canLogCareerDay('2026-12-05', beforeMidnight, BASE_GOAL, [])).toMatchObject({
      canLog: true,
      isLateEntry: true,
      status: 'unlogged',
    });

    // After midnight rollover, Dec 5 is past unlogged and Dec 6 is open
    expect(dayStatus('2026-12-05', afterMidnight, BASE_GOAL, [])).toBe('unlogged');
    expect(dayStatus('2026-12-06', afterMidnight, BASE_GOAL, [])).toBe('open');
  });

  it('respects custom cutoff times (e.g. 19:00) and defaults to 21:00 when missing or invalid', () => {
    expect(resolveCareerCutoffTime(undefined)).toBe('21:00');
    expect(resolveCareerCutoffTime(null)).toBe('21:00');
    expect(resolveCareerCutoffTime('17:00')).toBe('21:00');
    expect(resolveCareerCutoffTime('23:30')).toBe('21:00');
    expect(resolveCareerCutoffTime('19:00')).toBe('19:00');
    expect(isValidCareerCutoffTime('18:00')).toBe(true);
    expect(isValidCareerCutoffTime('23:00')).toBe(true);
    expect(isValidCareerCutoffTime('17:59')).toBe(false);
    expect(isValidCareerCutoffTime('23:01')).toBe(false);
    expect(getCareerCutoffOptions()[0]).toBe('18:00');
    expect(getCareerCutoffOptions()[getCareerCutoffOptions().length - 1]).toBe('23:00');

    const before19 = localDateTime(2026, 12, 5, 18, 59, 59);
    const at19 = localDateTime(2026, 12, 5, 19, 0, 0);

    expect(dayStatus('2026-12-05', before19, BASE_GOAL, [], { cutoffTime: '19:00' })).toBe('open');
    expect(dayStatus('2026-12-05', at19, BASE_GOAL, [], { cutoffTime: '19:00' })).toBe('unlogged');
    expect(isCareerLateEntry('2026-12-05', at19, '19:00')).toBe(true);
  });

  it('marks goal start day as outside when goal was created at/after cutoff, otherwise normal', () => {
    const goalAfterCutoff: Goal = {
      ...BASE_GOAL,
      startDate: '2026-12-01',
      createdAt: localDateTime(2026, 12, 1, 21, 15, 0).toISOString(),
    };
    const goalBeforeCutoff: Goal = {
      ...BASE_GOAL,
      startDate: '2026-12-01',
      createdAt: localDateTime(2026, 12, 1, 20, 45, 0).toISOString(),
    };
    const nextDayNoon = localDateTime(2026, 12, 2, 12, 0, 0);

    expect(dayStatus('2026-12-01', nextDayNoon, goalAfterCutoff, [])).toBe('outside');
    expect(dayStatus('2026-12-01', nextDayNoon, goalBeforeCutoff, [])).toBe('unlogged');

    // Legacy goal without createdAt counts start day normally
    const legacyGoal: Goal = { ...BASE_GOAL, createdAt: undefined };
    expect(dayStatus('2026-12-01', nextDayNoon, legacyGoal, [])).toBe('unlogged');

    // Journey progress excludes an outside start day from timeline & unloggedCount
    const progressAfter = computeJourneyProgress(
      goalAfterCutoff,
      [],
      '2026-12-02',
      1,
      { now: nextDayNoon, cutoffTime: '21:00' }
    );
    expect(progressAfter.timeline.map((t) => `${t.date}:${t.status}`)).toEqual([
      '2026-12-02:open',
    ]);
    expect(progressAfter.unloggedCount).toBe(0);
  });

  it('handles outside range, upcoming days, completed goals, and strict past-day lock', () => {
    const now = localDateTime(2026, 12, 12, 14, 0, 0);

    // Null goal, before startDate, future upcoming
    expect(dayStatus('2026-12-05', now, null, [])).toBe('outside');
    expect(dayStatus('2026-11-30', now, BASE_GOAL, [])).toBe('outside');
    expect(dayStatus('2026-12-13', now, BASE_GOAL, [])).toBe('upcoming');

    // Past unlogged day (even yesterday) is locked by default (0-day window)
    expect(canLogCareerDay('2026-12-11', now, BASE_GOAL, [])).toMatchObject({
      canLog: false,
      status: 'unlogged',
      reason: CUTOFF_COPY.lockedWindowReason,
    });
    expect(canLogCareerDay('2026-12-05', now, BASE_GOAL, [])).toMatchObject({
      canLog: false,
      status: 'unlogged',
      reason: CUTOFF_COPY.lockedWindowReason,
    });

    // Already logged past day stays green/red/rest when read
    const converted = [makeGoalDay('2026-12-05', 82, 'green', { lateEntry: true })];
    expect(dayStatus('2026-12-05', now, BASE_GOAL, converted)).toBe('green');

    // Explicit custom lateEntryWindowDays config still works when overridden in tests
    expect(
      canLogCareerDay('2026-12-05', now, BASE_GOAL, [], { lateEntryWindowDays: 7 })
    ).toMatchObject({
      canLog: true,
      isLateEntry: true,
      status: 'unlogged',
    });
    expect(
      canLogCareerDay('2026-12-04', now, BASE_GOAL, [], { lateEntryWindowDays: 7 })
    ).toMatchObject({
      canLog: false,
      status: 'unlogged',
    });

    // Completed goal: days after completedAt are outside
    const completedGoal: Goal = {
      ...BASE_GOAL,
      status: 'completed',
      completedAt: '2026-12-08',
    };
    const logged = [makeGoalDay('2026-12-08', 88, 'green')];
    expect(dayStatus('2026-12-08', now, completedGoal, logged)).toBe('green');
    expect(dayStatus('2026-12-09', now, completedGoal, logged)).toBe('outside');
    expect(dayStatus('2026-12-07', now, completedGoal, logged)).toBe('unlogged');
  });

  it('computes DST-safe local cutoff and midnight boundaries across spring-forward and fall-back days', () => {
    // 2026-03-08 is US Eastern spring-forward DST day (23h day); Africa/Accra is UTC+0 (24h day)
    const springMorning = localDateTime(2026, 3, 8, 1, 30, 0);
    const springNext = msUntilNextCareerBoundary(springMorning, '21:00');
    expect(springNext.nextBoundary).toBe('cutoff');
    const springCutoffAt = new Date(springMorning.getTime() + springNext.delayMs);
    expect(formatLocalDate(springCutoffAt)).toBe('2026-03-08');
    expect(springCutoffAt.getHours()).toBe(21);
    expect(springCutoffAt.getMinutes()).toBe(0);
    expect(isAtOrAfterCutoff(springCutoffAt, '21:00')).toBe(true);

    // After cutoff on spring-forward day, next boundary is local midnight 2026-03-09 00:00
    const springEvening = localDateTime(2026, 3, 8, 21, 5, 0);
    const springMidnight = msUntilNextCareerBoundary(springEvening, '21:00');
    expect(springMidnight.nextBoundary).toBe('midnight');
    const springRolloverAt = new Date(springEvening.getTime() + springMidnight.delayMs);
    expect(formatLocalDate(springRolloverAt)).toBe('2026-03-09');
    expect(springRolloverAt.getHours()).toBe(0);
    expect(springRolloverAt.getMinutes()).toBe(0);

    // 2026-11-01 is US Eastern fall-back DST day (25h day)
    const fallEarly = localDateTime(2026, 11, 1, 0, 30, 0);
    const fallNext = msUntilNextCareerBoundary(fallEarly, '21:00');
    expect(fallNext.nextBoundary).toBe('cutoff');
    const fallCutoffAt = new Date(fallEarly.getTime() + fallNext.delayMs);
    expect(formatLocalDate(fallCutoffAt)).toBe('2026-11-01');
    expect(fallCutoffAt.getHours()).toBe(21);
    expect(fallCutoffAt.getMinutes()).toBe(0);

    const fallLate = localDateTime(2026, 11, 1, 22, 0, 0);
    const fallMid = msUntilNextCareerBoundary(fallLate, '21:00');
    expect(fallMid.nextBoundary).toBe('midnight');
    const fallRolloverAt = new Date(fallLate.getTime() + fallMid.delayMs);
    expect(formatLocalDate(fallRolloverAt)).toBe('2026-11-02');
    expect(fallRolloverAt.getHours()).toBe(0);
    expect(fallRolloverAt.getMinutes()).toBe(0);
  });
});

describe('domain/career — streak, Journey bar, projection & scoring boundaries with unlogged days', () => {
  it('keeps unlogged days out of reds/greens, breaks streak on past unlogged day, and marks Streak at risk after cutoff', () => {
    const days = [
      makeGoalDay('2026-12-01', 80, 'green'),
      // Dec 2 unlogged -> breaks streak before Dec 3
      makeGoalDay('2026-12-03', 82, 'green'),
      makeGoalDay('2026-12-04', 0, 'rest'),
      makeGoalDay('2026-12-05', 68, 'red'),
    ];

    const beforeCutoff = localDateTime(2026, 12, 6, 18, 0, 0);
    const afterCutoff = localDateTime(2026, 12, 6, 21, 30, 0);

    // Streak from Dec 5 back: Dec 5 (red) + Dec 4 (rest bridges) + Dec 3 (green) = 2 work days; Dec 2 unlogged stops it
    const streakBefore = computeCareerStreak(days, '2026-12-06', {
      now: beforeCutoff,
      cutoffTime: '21:00',
    });
    expect(streakBefore.current).toBe(2);
    expect(streakBefore.isBroken).toBe(false);
    expect(streakBefore.isAtRiskToday).toBe(false);

    // After cutoff on Dec 6, streak is NOT broken yet (today is recoverable until midnight), but isAtRiskToday = true
    const streakAfter = computeCareerStreak(days, '2026-12-06', {
      now: afterCutoff,
      cutoffTime: '21:00',
    });
    expect(streakAfter.current).toBe(2);
    expect(streakAfter.isBroken).toBe(false);
    expect(streakAfter.isAtRiskToday).toBe(true);

    // Journey bar before cutoff: Dec 2 is unlogged, Dec 6 is open
    const progBefore = computeJourneyProgress(BASE_GOAL, days, '2026-12-06', 1, {
      now: beforeCutoff,
      cutoffTime: '21:00',
    });
    expect(progBefore.greensCount).toBe(2);
    expect(progBefore.redsCount).toBe(1);
    expect(progBefore.restCount).toBe(1);
    expect(progBefore.unloggedCount).toBe(1);
    expect(progBefore.openCount).toBe(1);
    expect(progBefore.timeline.find((m) => m.date === '2026-12-02')?.status).toBe('unlogged');
    expect(progBefore.timeline.find((m) => m.date === '2026-12-06')?.status).toBe('open');

    // Journey bar after cutoff: Dec 6 flips to unlogged (never red!), still available in remainingLoggableDays
    const progAfter = computeJourneyProgress(BASE_GOAL, days, '2026-12-06', 1, {
      now: afterCutoff,
      cutoffTime: '21:00',
    });
    expect(progAfter.greensCount).toBe(2);
    expect(progAfter.redsCount).toBe(1);
    expect(progAfter.unloggedCount).toBe(2);
    expect(progAfter.openCount).toBe(0);
    expect(progAfter.remainingLoggableDays).toBe(progBefore.remainingLoggableDays);
  });

  it('preserves exact scoring threshold boundaries (74 red, 75 green)', () => {
    const specificDescription =
      'Built reusable Terraform VPC module with private subnets and deployed staging cluster with 0 drift.';

    const eval74 = evaluateCareerDay({
      activities: [
        { id: '1', skillTag: 'AWS', mode: 'build', minutes: 120, description: specificDescription },
      ],
      pipelineActions: {
        applications: 1,
        cvUpdate: false,
        githubPublish: false,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskDone: 'yes',
      proofLinks: ['https://github.com/example/vpc'],
      proofNote: '',
      artifactTypes: ['repo_commit'],
      dailyTargetHours: 4,
      goalSkillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
    });
    // 14 (2h/4h) + 12 (task yes) = 26 exec + 25 depth + 8 pipe + 15 spec = 74
    expect(eval74.score).toBe(74);
    expect(eval74.result).toBe('red');

    const eval75 = evaluateCareerDay({
      activities: [
        { id: '1', skillTag: 'AWS', mode: 'build', minutes: 130, description: specificDescription },
      ],
      pipelineActions: {
        applications: 1,
        cvUpdate: false,
        githubPublish: false,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskDone: 'yes',
      proofLinks: ['https://github.com/example/vpc'],
      proofNote: '',
      artifactTypes: ['repo_commit'],
      dailyTargetHours: 4,
      goalSkillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
    });
    // 15 (130/240 * 28 = 15.17 -> 15) + 12 = 27 exec + 25 depth + 8 pipe + 15 spec = 75
    expect(eval75.score).toBe(75);
    expect(eval75.result).toBe('green');
  });
});

describe('domain/day-status — verdictTier, replay guard, comeback plan & tone quality', () => {
  it('classifies verdictTier accurately at every boundary (59, 60, 74, 75, 89, 90)', () => {
    expect(verdictTier(0)).toBe('reset');
    expect(verdictTier(59)).toBe('reset');
    expect(verdictTier(60)).toBe('close');
    expect(verdictTier(74)).toBe('close');
    expect(verdictTier(75)).toBe('emerald');
    expect(verdictTier(89)).toBe('emerald');
    expect(verdictTier(90)).toBe('outstanding');
    expect(verdictTier(100)).toBe('outstanding');

    expect(pointsToGreenThreshold(74)).toBe(1);
    expect(pointsToGreenThreshold(60)).toBe(15);
    expect(pointsToGreenThreshold(75)).toBe(0);

    expect(buildVerdictAriaAnnouncement(82)).toBe('Emerald day, score 82');
    expect(buildVerdictAriaAnnouncement(94)).toBe('Outstanding day, score 94');
    expect(buildVerdictAriaAnnouncement(68)).toBe('So close, score 68');
    expect(buildVerdictAriaAnnouncement(42)).toBe('Reset day, score 42');
  });

  it('plays verdict animation only on first log or green/red flip, never on plain edit or rest/unlogged', () => {
    expect(shouldPlayVerdictAnimation({ previousResult: null, nextResult: 'green' })).toBe(true);
    expect(shouldPlayVerdictAnimation({ previousResult: undefined, nextResult: 'red' })).toBe(true);
    expect(shouldPlayVerdictAnimation({ previousResult: 'red', nextResult: 'green' })).toBe(true);
    expect(shouldPlayVerdictAnimation({ previousResult: 'green', nextResult: 'red' })).toBe(true);

    // Plain edit with no flip -> static verdict card
    expect(shouldPlayVerdictAnimation({ previousResult: 'green', nextResult: 'green' })).toBe(false);
    expect(shouldPlayVerdictAnimation({ previousResult: 'red', nextResult: 'red' })).toBe(false);

    // Rest token & unlogged -> never animate verdict
    expect(shouldPlayVerdictAnimation({ previousResult: null, nextResult: 'rest' })).toBe(false);
    expect(shouldPlayVerdictAnimation({ previousResult: null, nextResult: null })).toBe(false);
  });

  it('passes strict tone, banned-word, no-emoji, and no-exclamation checks on all verdict, cutoff, and comeback copy', () => {
    const allStrings: string[] = [
      ...Object.values(VERDICT_COPY).flatMap((v) => [v.stamp, v.subtitle, v.ariaPrefix]),
      ...Object.values(CUTOFF_COPY),
    ];

    const redDay = makeGoalDay('2026-12-05', 52, 'red', {
      breakdown: {
        execution: 18,
        skillDepth: 20,
        pipeline: 0,
        specificity: 14,
        reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
        missedPoints: [
          '+8 pts: Log a pipeline action (application sent, GitHub publish, or outreach).',
        ],
      },
    });
    const comeback = buildComebackPlan(redDay);
    expect(comeback.pillarName).toBe('Hiring Pipeline');
    expect(comeback.nextAction).toContain('worth up to 8 points');
    expect(/^\+\d+\s*pts?:/i.test(comeback.nextAction)).toBe(false);
    allStrings.push(comeback.headline, comeback.nextAction);

    // Also test fallback comeback copy when missedPoints is empty
    const emptyMissedDay = makeGoalDay('2026-12-05', 30, 'red', {
      breakdown: {
        execution: 5,
        skillDepth: 10,
        pipeline: 8,
        specificity: 7,
        reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
        missedPoints: [],
      },
    });
    const fallbackComeback = buildComebackPlan(emptyMissedDay);
    expect(fallbackComeback.pillarName).toBe('Execution & Output');
    allStrings.push(fallbackComeback.headline, fallbackComeback.nextAction);

    for (const text of allStrings) {
      expect(text.trim().length).toBeGreaterThan(2);
      expect(EMOJI_REGEX.test(text), `Emoji found in: "${text}"`).toBe(false);
      expect(text.includes('!'), `Exclamation found in: "${text}"`).toBe(false);
      for (const banned of BANNED_SHAMING_PATTERNS) {
        expect(banned.test(text), `Banned pattern ${banned} matched: "${text}"`).toBe(false);
      }
    }
  });
});
