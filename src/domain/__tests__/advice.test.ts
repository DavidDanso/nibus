import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../db/database';
import {
  ALL_ADVICE_RULE_IDS,
  adviceForDay,
  adviceForMonth,
  adviceForWeek,
  adviceForYear,
  getAllVariantsForRuleSample,
  selectMissingEndedPeriods,
} from '../advice';
import { addDays } from '../dates';
import type { Goal, GoalDay, MoneyDay } from '../types';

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

const SAMPLE_GOAL: Goal = {
  id: 'goal-1',
  jobTitle: 'Cloud Engineer',
  startDate: '2026-11-01',
  deadline: '2027-02-01',
  dailyTargetHours: 4,
  greensNeeded: 40,
  skillTags: ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'],
  status: 'active',
  completedAt: null,
  extensions: [],
};

function makeMoneyDay(overrides: Partial<MoneyDay> & { date: string }): MoneyDay {
  return {
    currency: 'GHS',
    incomes: [],
    expenses: [],
    closed: true,
    isNoSpend: false,
    closingBalance: 200,
    unknownAmount: null,
    lateEntry: false,
    advice: null,
    ...overrides,
  };
}

function makeGoalDay(
  date: string,
  result: 'green' | 'red' | 'rest',
  overrides: Partial<GoalDay> = {}
): GoalDay {
  const isGreen = result === 'green';
  return {
    date,
    goalId: SAMPLE_GOAL.id,
    activities:
      result === 'rest'
        ? []
        : [
            {
              id: `act-${date}`,
              skillTag: 'AWS',
              mode: isGreen ? 'build' : 'study',
              minutes: isGreen ? 240 : 120,
              description: isGreen
                ? 'Built Terraform VPC and deployed ECS service with zero drift.'
                : 'Watched videos',
            },
          ],
    pipelineActions: {
      applications: isGreen ? 1 : 0,
      cvUpdate: false,
      githubPublish: isGreen,
      outreach: 0,
      interviewPrep: false,
      contentPost: false,
    },
    committedTaskText: null,
    committedTaskDone: isGreen ? 'yes' : null,
    proofLinks: isGreen ? ['https://github.com/example/repo'] : [],
    proofNote: '',
    artifactTypes: isGreen ? ['repo_commit'] : [],
    tomorrowTask: 'Ship next module',
    score: isGreen ? 88 : result === 'red' ? 45 : 0,
    breakdown: {
      execution: isGreen ? 40 : result === 'red' ? 14 : 0,
      skillDepth: isGreen ? 25 : result === 'red' ? 25 : 0,
      pipeline: isGreen ? 8 : 0,
      specificity: isGreen ? 15 : result === 'red' ? 6 : 0,
      reasons: {
        execution: 'Execution reason',
        skillDepth: 'Depth reason',
        pipeline: 'Pipeline reason',
        specificity: 'Specificity reason',
      },
      missedPoints: isGreen
        ? ['+8 pts: Log a pipeline action (application sent, GitHub publish, or outreach).']
        : ['+14 pts: Log more Build/Practice time toward your 4h daily target.'],
    },
    result,
    lateEntry: false,
    advice: null,
    ...overrides,
  };
}

describe('domain/advice — exhaustive content quality across all 34 rules & variants', () => {
  it('has >= 4 genuinely distinct variants per rule with real numbers, concrete nextAction, no emoji, no exclamation marks, and zero banned shaming words', () => {
    expect(ALL_ADVICE_RULE_IDS).toHaveLength(34);

    for (const ruleId of ALL_ADVICE_RULE_IDS) {
      const variants = getAllVariantsForRuleSample(ruleId);
      expect(variants.length, `${ruleId} should have >= 4 variants`).toBeGreaterThanOrEqual(4);

      const messages = new Set<string>();
      for (const v of variants) {
        expect(v.headline.trim().length, `${ruleId} headline`).toBeGreaterThan(3);
        expect(v.message.trim().length, `${ruleId} message`).toBeGreaterThan(20);
        expect(v.nextAction.trim().length, `${ruleId} nextAction`).toBeGreaterThan(10);

        // Must cite at least one real number in the message
        expect(/\d/.test(v.message), `${ruleId} must cite a number: "${v.message}"`).toBe(true);

        // Next step must be a natural sentence, never starting with "+N pts:"
        expect(
          /^\+\d+\s*pts?:/i.test(v.nextAction.trim()),
          `${ruleId} nextAction must read as a natural sentence: "${v.nextAction}"`
        ).toBe(false);

        const combined = `${v.headline} ${v.message} ${v.nextAction}`;
        expect(EMOJI_REGEX.test(combined), `${ruleId} must contain no emoji`).toBe(false);
        expect(combined.includes('!'), `${ruleId} must contain no exclamation marks`).toBe(false);

        for (const banned of BANNED_SHAMING_PATTERNS) {
          expect(
            banned.test(combined),
            `${ruleId} matched banned word ${banned}: "${combined}"`
          ).toBe(false);
        }

        messages.add(v.message);
      }

      // All variants must be distinct strings
      expect(messages.size, `${ruleId} variants must be distinct`).toBe(variants.length);
    }
  });
});

describe('domain/advice — every Money rule triggers cleanly', () => {
  it('fires all 8 Money Day rules on crafted inputs', () => {
    // 1. Wallet check unknown
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({ date: '2026-12-05', unknownAmount: 15, closingBalance: 185 }),
        dailyCap: 100,
      }).ruleId
    ).toBe('money_wallet_unknown');

    // 2. Over daily cap
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          incomes: [{ id: 'i1', amount: 200, currency: 'GHS', createdAt: '' }],
          expenses: [{ id: 'e1', amount: 120, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
        }),
        dailyCap: 80,
      }).ruleId
    ).toBe('money_over_cap');

    // 3. Loss day (income > 0 && net < 0)
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          incomes: [{ id: 'i1', amount: 40, currency: 'GHS', createdAt: '' }],
          expenses: [{ id: 'e1', amount: 70, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
        }),
        dailyCap: 200,
      }).ruleId
    ).toBe('money_loss_day');

    // 4. Want spending > 35%
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          incomes: [{ id: 'i1', amount: 200, currency: 'GHS', createdAt: '' }],
          expenses: [
            { id: 'e1', amount: 30, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
            { id: 'e2', amount: 50, categoryId: 'entertainment', type: 'want', currency: 'GHS', createdAt: '' },
          ],
        }),
        dailyCap: 200,
      }).ruleId
    ).toBe('money_want_high');

    // 5. No-income day
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          expenses: [{ id: 'e1', amount: 35, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
        }),
        dailyCap: 200,
      }).ruleId
    ).toBe('money_no_income_day');

    // 6. Savings < 10% of income
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          incomes: [{ id: 'i1', amount: 200, currency: 'GHS', createdAt: '' }],
          expenses: [
            { id: 'e1', amount: 30, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
            { id: 'e2', amount: 5, categoryId: 'savings', type: 'savings', currency: 'GHS', createdAt: '' },
          ],
        }),
        dailyCap: 200,
      }).ruleId
    ).toBe('money_savings_low');

    // 7. No-spend day
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({ date: '2026-12-05', isNoSpend: true }),
        dailyCap: 100,
      }).ruleId
    ).toBe('money_no_spend_day');

    // 8. Profit day (income > 0, savings >= 10%, want <= 35%, under cap)
    expect(
      adviceForDay({
        feature: 'money',
        day: makeMoneyDay({
          date: '2026-12-05',
          incomes: [{ id: 'i1', amount: 200, currency: 'GHS', createdAt: '' }],
          expenses: [
            { id: 'e1', amount: 40, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
            { id: 'e2', amount: 30, categoryId: 'savings', type: 'savings', currency: 'GHS', createdAt: '' },
          ],
        }),
        dailyCap: 200,
      }).ruleId
    ).toBe('money_profit_day');
  });

  it('fires Money week (leaks + week vs last week), month, and year rules', () => {
    const leakWeekDays = [
      makeMoneyDay({
        date: '2026-12-01',
        expenses: [
          { id: '1', amount: 20, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
          { id: '2', amount: 25, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
          { id: '3', amount: 15, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' },
        ],
      }),
    ];
    expect(
      adviceForWeek({
        feature: 'money',
        periodKey: '2026-W49',
        currency: 'GHS',
        days: leakWeekDays,
        previousWeekDays: [],
        categories: DEFAULT_CATEGORIES,
      }).ruleId
    ).toBe('money_leaks_week');

    const cleanWeekDays = [
      makeMoneyDay({
        date: '2026-12-01',
        incomes: [{ id: 'i1', amount: 300, currency: 'GHS', createdAt: '' }],
        expenses: [{ id: '1', amount: 60, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
      }),
    ];
    const prevWeekDays = [
      makeMoneyDay({
        date: '2026-11-24',
        incomes: [{ id: 'i0', amount: 250, currency: 'GHS', createdAt: '' }],
        expenses: [{ id: '0', amount: 110, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
      }),
    ];
    const weekNote = adviceForWeek({
      feature: 'money',
      periodKey: '2026-W49',
      currency: 'GHS',
      days: cleanWeekDays,
      previousWeekDays: prevWeekDays,
      categories: DEFAULT_CATEGORIES,
    });
    expect(weekNote.ruleId).toBe('money_week_vs_last_week');
    expect(weekNote.message).toContain('GH₵50.00 less');

    expect(
      adviceForMonth({
        feature: 'money',
        periodKey: '2026-12',
        currency: 'GHS',
        days: cleanWeekDays,
        categories: DEFAULT_CATEGORIES,
      }).ruleId
    ).toBe('money_month_biggest_category');

    expect(
      adviceForYear({
        feature: 'money',
        periodKey: '2026',
        currency: 'GHS',
        days: [...prevWeekDays, ...cleanWeekDays],
        categories: DEFAULT_CATEGORIES,
      }).ruleId
    ).toBe('money_year_summary');
  });
});

describe('domain/advice — every Career rule triggers cleanly', () => {
  it('fires all 9 Career Day rules and 3 Career Period rules', () => {
    // 1. At risk
    const tightGoal: Goal = { ...SAMPLE_GOAL, deadline: '2026-12-08', greensNeeded: 20 };
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'green'),
        goal: tightGoal,
        allGoalDays: [],
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_at_risk');

    // 2. Two reds in a row
    const prevRed = makeGoalDay('2026-12-04', 'red');
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'red'),
        goal: SAMPLE_GOAL,
        allGoalDays: [prevRed],
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_two_reds');

    // 3. First red after a streak
    const streakDays = [
      makeGoalDay('2026-12-02', 'green'),
      makeGoalDay('2026-12-03', 'green'),
      makeGoalDay('2026-12-04', 'green'),
    ];
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'red'),
        goal: SAMPLE_GOAL,
        allGoalDays: streakDays,
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_first_red_after_streak');

    // 4. High hours, low output
    const highHoursLowOutputDay = makeGoalDay('2026-12-05', 'red', {
      activities: [
        { id: '1', skillTag: 'AWS', mode: 'study', minutes: 240, description: 'Watched AWS videos' },
      ],
      committedTaskDone: null,
      artifactTypes: [],
      pipelineActions: {
        applications: 1,
        cvUpdate: false,
        githubPublish: false,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      breakdown: {
        execution: 14,
        skillDepth: 25,
        pipeline: 8,
        specificity: 3,
        reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
        missedPoints: ['+12 pts: Finish yesterday task'],
      },
      score: 50,
    });
    expect(
      adviceForDay({
        feature: 'career',
        day: highHoursLowOutputDay,
        goal: SAMPLE_GOAL,
        allGoalDays: [],
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_high_hours_low_output');

    // 5. No pipeline action for 3 days (legacy v1)
    // Use an on-track goal and a 4-day streak (non-milestone) so neither pace_behind nor green_streak_milestone outranks it.
    const onTrackGoalForNoPipe: Goal = {
      ...SAMPLE_GOAL,
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      greensNeeded: 6,
    };
    const noPipe = {
      applications: 0,
      cvUpdate: false,
      githubPublish: false,
      outreach: 0,
      interviewPrep: false,
      contentPost: false,
    };
    const noPipeDays = [
      makeGoalDay('2026-12-02', 'green', {
        goalId: onTrackGoalForNoPipe.id,
        pipelineActions: noPipe,
        breakdown: { execution: 40, skillDepth: 25, pipeline: 0, specificity: 15, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: ['+8 pts: pipeline'] },
        score: 80,
      }),
      makeGoalDay('2026-12-03', 'green', {
        goalId: onTrackGoalForNoPipe.id,
        pipelineActions: noPipe,
        breakdown: { execution: 40, skillDepth: 25, pipeline: 0, specificity: 15, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: ['+8 pts: pipeline'] },
        score: 80,
      }),
      makeGoalDay('2026-12-04', 'green', {
        goalId: onTrackGoalForNoPipe.id,
        pipelineActions: noPipe,
        breakdown: { execution: 40, skillDepth: 25, pipeline: 0, specificity: 15, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: ['+8 pts: pipeline'] },
        score: 80,
      }),
    ];
    const noPipeToday = makeGoalDay('2026-12-05', 'green', {
      goalId: onTrackGoalForNoPipe.id,
      pipelineActions: noPipe,
      breakdown: { execution: 40, skillDepth: 25, pipeline: 0, specificity: 15, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: ['+8 pts: pipeline'] },
      score: 80,
    });
    expect(
      adviceForDay({
        feature: 'career',
        day: noPipeToday,
        goal: onTrackGoalForNoPipe,
        allGoalDays: noPipeDays,
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_no_pipeline_3_days');

    // 6. Green streak milestone (3)
    const twoGreens = [
      makeGoalDay('2026-12-03', 'green'),
      makeGoalDay('2026-12-04', 'green'),
    ];
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'green'),
        goal: SAMPLE_GOAL,
        allGoalDays: twoGreens,
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_green_streak_milestone');

    // 7. Weakest pillar with specific fix (on-track goal so pace_behind does not override)
    const onTrackGoal: Goal = {
      ...SAMPLE_GOAL,
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      greensNeeded: 6,
    };
    const singleGreen = makeGoalDay('2026-12-05', 'green');
    const weakPillarNote = adviceForDay({
      feature: 'career',
      day: singleGreen,
      goal: onTrackGoal,
      allGoalDays: [
        makeGoalDay('2026-12-01', 'green'),
        makeGoalDay('2026-12-03', 'green'),
      ],
      restTokensPerWeek: 1,
    });
    expect(weakPillarNote.ruleId).toBe('career_weakest_pillar');
    expect(weakPillarNote.nextAction).toContain('worth up to 8 points');
    expect(/^\+\d+\s*pts?:/i.test(weakPillarNote.nextAction)).toBe(false);

    // 8. Pace behind beats weakest pillar when a day has BOTH behind-pace projection AND missed points
    const behindWithMissedPoints = adviceForDay({
      feature: 'career',
      day: singleGreen,
      goal: SAMPLE_GOAL,
      allGoalDays: [],
      restTokensPerWeek: 1,
    });
    expect(behindWithMissedPoints.ruleId).toBe('career_pace_behind');

    // 9. Pace on track (rest day when projection finishes before deadline)
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'rest'),
        goal: onTrackGoal,
        allGoalDays: [
          makeGoalDay('2026-12-01', 'green'),
          makeGoalDay('2026-12-02', 'green'),
          makeGoalDay('2026-12-03', 'green'),
          makeGoalDay('2026-12-04', 'green'),
        ],
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_pace_on_track');

    // 10-12. Week, Month, Year summaries
    expect(
      adviceForWeek({
        feature: 'career',
        periodKey: '2026-W49',
        goal: SAMPLE_GOAL,
        days: [singleGreen],
      }).ruleId
    ).toBe('career_week_summary');

    expect(
      adviceForMonth({
        feature: 'career',
        periodKey: '2026-12',
        goal: SAMPLE_GOAL,
        days: [singleGreen],
      }).ruleId
    ).toBe('career_month_summary');

    expect(
      adviceForYear({
        feature: 'career',
        periodKey: '2026',
        goal: SAMPLE_GOAL,
        days: [singleGreen],
      }).ruleId
    ).toBe('career_year_summary');
  });
});

describe('domain/advice — variant rotation, priority selection, idempotency & catch-up caps', () => {
  it('never repeats the same variant index consecutively across 50 runs', () => {
    const lastVariantByRule: Record<string, number> = {};
    let previousIdx: number | undefined;
    const day = makeMoneyDay({ date: '2026-12-05', isNoSpend: true });

    for (let i = 0; i < 50; i += 1) {
      const note = adviceForDay(
        { feature: 'money', day, dailyCap: 100 },
        { lastVariantByRule, seed: i % 2 }
      );
      if (previousIdx !== undefined) {
        expect(note.variantIndex).not.toBe(previousIdx);
      }
      previousIdx = note.variantIndex;
      lastVariantByRule[note.ruleId] = note.variantIndex;
    }
  });

  it('applies priority order when multiple rules trigger simultaneously', () => {
    // Unknown amount + over cap + loss + high Want -> money_wallet_unknown wins
    const multiMoney = makeMoneyDay({
      date: '2026-12-05',
      unknownAmount: 20,
      closingBalance: 100,
      incomes: [{ id: 'i1', amount: 50, currency: 'GHS', createdAt: '' }],
      expenses: [{ id: 'e1', amount: 120, categoryId: 'entertainment', type: 'want', currency: 'GHS', createdAt: '' }],
    });
    expect(
      adviceForDay({ feature: 'money', day: multiMoney, dailyCap: 80 }).ruleId
    ).toBe('money_wallet_unknown');

    // Over cap + loss + high Want (no unknown) -> money_over_cap wins
    expect(
      adviceForDay({
        feature: 'money',
        day: { ...multiMoney, unknownAmount: null },
        dailyCap: 80,
      }).ruleId
    ).toBe('money_over_cap');

    // At risk + two reds -> career_at_risk wins
    const atRiskGoal: Goal = { ...SAMPLE_GOAL, deadline: '2026-12-06', greensNeeded: 20 };
    expect(
      adviceForDay({
        feature: 'career',
        day: makeGoalDay('2026-12-05', 'red'),
        goal: atRiskGoal,
        allGoalDays: [makeGoalDay('2026-12-04', 'red')],
        restTokensPerWeek: 1,
      }).ruleId
    ).toBe('career_at_risk');
  });

  it('enforces idempotency and 8-week / 3-month / 1-year catch-up caps in chronological order', () => {
    // Generate 15 months of active dates (one per week for ~65 weeks ending before 2026-12-05)
    const activeDates: string[] = [];
    for (let w = 65; w >= 1; w -= 1) {
      activeDates.push(addDays('2026-12-05', -w * 7));
    }

    const firstPass = selectMissingEndedPeriods({
      feature: 'money',
      activeDates,
      existingIds: new Set(),
      today: '2026-12-05',
    });

    const weeks = firstPass.filter((p) => p.type === 'week');
    const months = firstPass.filter((p) => p.type === 'month');
    const years = firstPass.filter((p) => p.type === 'year');

    expect(weeks).toHaveLength(8);
    expect(months).toHaveLength(3);
    expect(years).toHaveLength(1);

    // Chronological order check
    expect(weeks.map((w) => w.periodKey)).toEqual([...weeks.map((w) => w.periodKey)].sort());
    expect(months.map((m) => m.periodKey)).toEqual([...months.map((m) => m.periodKey)].sort());

    // Idempotency: passing all created IDs back returns empty array
    const existingIds = new Set(firstPass.map((p) => p.id));
    const secondPass = selectMissingEndedPeriods({
      feature: 'money',
      activeDates,
      existingIds,
      today: '2026-12-05',
    });
    expect(secondPass).toHaveLength(0);
  });

  it('does not falsely cite consecutive streaks or two-reds across unlogged calendar gaps', () => {
    // Dec 1, 2, 3 green -> Dec 4 UNLOGGED -> Dec 5 red: must NOT fire career_first_red_after_streak
    const gappedGreenStreak = [
      makeGoalDay('2026-12-01', 'green'),
      makeGoalDay('2026-12-02', 'green'),
      makeGoalDay('2026-12-03', 'green'),
    ];
    const redAfterGap = adviceForDay({
      feature: 'career',
      day: makeGoalDay('2026-12-05', 'red'),
      goal: SAMPLE_GOAL,
      allGoalDays: gappedGreenStreak,
      restTokensPerWeek: 1,
    });
    expect(redAfterGap.ruleId).not.toBe('career_first_red_after_streak');

    // Dec 3 red -> Dec 4 UNLOGGED -> Dec 5 red: must NOT fire career_two_reds
    const redAfterRedWithGap = adviceForDay({
      feature: 'career',
      day: makeGoalDay('2026-12-05', 'red'),
      goal: SAMPLE_GOAL,
      allGoalDays: [makeGoalDay('2026-12-03', 'red')],
      restTokensPerWeek: 1,
    });
    expect(redAfterRedWithGap.ruleId).not.toBe('career_two_reds');

    // Dec 1, 2 green -> Dec 3 UNLOGGED -> Dec 4 green: must NOT fire 3-day green streak milestone
    const greenAfterGap = adviceForDay({
      feature: 'career',
      day: makeGoalDay('2026-12-04', 'green'),
      goal: SAMPLE_GOAL,
      allGoalDays: [
        makeGoalDay('2026-12-01', 'green'),
        makeGoalDay('2026-12-02', 'green'),
      ],
      restTokensPerWeek: 1,
    });
    expect(greenAfterGap.ruleId).not.toBe('career_green_streak_milestone');
  });

  it('triggers all 6 Understanding Log (v2) advice rules in priority order and builds v2 period summaries', () => {
    const v2Base = (overrides: Partial<GoalDay> = {}): GoalDay => ({
      ...makeGoalDay('2026-12-05', 'red'),
      scoringVersion: 2,
      learningGrade: 88,
      finalScore: 74,
      score: 74,
      qualityMinutes: 160,
      gate: { held: false, reasons: [], triggeringTopics: [] },
      entries: [
        {
          id: 'e1',
          skillTag: 'AWS',
          topic: 'VPC Peering',
          topicKey: 'vpc peering',
          rating: 4,
          effectiveRating: 4,
          downgradeReason: null,
          countedSharePercent: 90,
          minutes: 150,
          qualityMinutes: 135,
        },
      ],
      ...overrides,
    });

    // 1. career_gate_held beats career_two_reds & hours_without_understanding
    const gateNote = adviceForDay({
      feature: 'career',
      day: v2Base({
        gate: { held: true, reasons: ['Weak focus topic'], triggeringTopics: ['IAM Policies'] },
      }),
      goal: SAMPLE_GOAL,
      allGoalDays: [makeGoalDay('2026-12-04', 'red')],
      restTokensPerWeek: 1,
    });
    expect(gateNote.ruleId).toBe('career_gate_held');
    expect(gateNote.message).toContain('IAM Policies');

    // 2. career_hours_without_understanding (>= 75% target mins, avg rating < 3)
    const hoursNoUnder = adviceForDay({
      feature: 'career',
      day: v2Base({
        score: 42,
        learningGrade: 42,
        finalScore: 42,
        entries: [
          {
            id: 'e-low',
            skillTag: 'AWS',
            topic: 'Transit Gateway',
            topicKey: 'transit gateway',
            rating: 2,
            effectiveRating: 2,
            downgradeReason: null,
            countedSharePercent: 25,
            minutes: 200,
            qualityMinutes: 50,
          },
        ],
      }),
      goal: SAMPLE_GOAL,
      allGoalDays: [],
      restTokensPerWeek: 1,
    });
    expect(hoursNoUnder.ruleId).toBe('career_hours_without_understanding');

    // On-track goal so lower-priority v2 rules are not shadowed by career_pace_behind
    const onTrackGoal: Goal = {
      ...SAMPLE_GOAL,
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      greensNeeded: 6,
    };
    const onTrackPriorDays: GoalDay[] = [
      makeGoalDay('2026-12-02', 'green', { goalId: onTrackGoal.id }),
      makeGoalDay('2026-12-03', 'green', { goalId: onTrackGoal.id }),
    ];

    // 3. career_open_question_stuck (open >= 3 days)
    const stuckNote = adviceForDay({
      feature: 'career',
      day: v2Base({ result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: onTrackGoal,
      allGoalDays: onTrackPriorDays,
      restTokensPerWeek: 1,
      openQuestions: [
        {
          id: 'oq-stuck',
          goalId: onTrackGoal.id,
          skillTag: 'AWS',
          topic: 'IAM Role Trust',
          topicKey: 'iam role trust',
          text: 'Policy evaluation order is unclear',
          createdDate: '2026-12-01',
          status: 'open',
          resolvedDate: null,
          sourceEntryId: 'e0',
        },
      ],
    });
    expect(stuckNote.ruleId).toBe('career_open_question_stuck');
    expect(stuckNote.message).toContain('IAM Role Trust');

    // 4. career_overconfident_calibration (avg gap >= 0.5)
    const calNote = adviceForDay({
      feature: 'career',
      day: v2Base({ result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: onTrackGoal,
      allGoalDays: onTrackPriorDays,
      restTokensPerWeek: 1,
      reRates: [
        {
          id: 'rr1',
          goalId: onTrackGoal.id,
          skillTag: 'AWS',
          topic: 'ECS',
          topicKey: 'ecs',
          entryId: 'e1',
          originalRating: 5,
          intervalDays: 3,
          createdDate: '2026-12-01',
          dueDate: '2026-12-04',
          status: 'done',
          answer: 'no',
          doneDate: '2026-12-04',
        },
      ],
    });
    expect(calNote.ruleId).toBe('career_overconfident_calibration');

    // 5. career_pipeline_behind_week (Saturday Dec 5, <50% of 14 target)
    const pipeBehindNote = adviceForDay({
      feature: 'career',
      day: v2Base({ result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: onTrackGoal,
      allGoalDays: onTrackPriorDays,
      restTokensPerWeek: 1,
      pipelineLogs: [{ id: 'p1', date: '2026-12-02', type: 'applications', count: 2 }],
    });
    expect(pipeBehindNote.ruleId).toBe('career_pipeline_behind_week');

    // 6. career_pipeline_week_done (>= 100% of weekly target)
    const pipeDoneNote = adviceForDay({
      feature: 'career',
      day: v2Base({ result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: onTrackGoal,
      allGoalDays: onTrackPriorDays,
      restTokensPerWeek: 1,
      pipelineLogs: [{ id: 'p2', date: '2026-12-05', type: 'applications', count: 14 }],
    });
    expect(pipeDoneNote.ruleId).toBe('career_pipeline_week_done');

    // 7. Priority assertions: streak milestone and pace_behind both outrank career_pipeline_behind_week
    const streakBeatsPipeline = adviceForDay({
      feature: 'career',
      day: v2Base({ date: '2026-12-05', result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: onTrackGoal,
      allGoalDays: [
        makeGoalDay('2026-12-03', 'green', { goalId: onTrackGoal.id }),
        makeGoalDay('2026-12-04', 'green', { goalId: onTrackGoal.id }),
      ],
      restTokensPerWeek: 1,
      pipelineLogs: [], // 0/14 on Saturday Dec 5 -> pipeline_behind_week also eligible
    });
    expect(streakBeatsPipeline.ruleId).toBe('career_green_streak_milestone');

    const paceBehindBeatsPipeline = adviceForDay({
      feature: 'career',
      day: v2Base({ date: '2026-12-05', result: 'green', score: 85, finalScore: 85, learningGrade: 85 }),
      goal: SAMPLE_GOAL, // behind pace (1/40 greens, 40 days left)
      allGoalDays: [],
      restTokensPerWeek: 1,
      pipelineLogs: [], // 0/14 on Saturday Dec 5 -> pipeline_behind_week also eligible
    });
    expect(paceBehindBeatsPipeline.ruleId).toBe('career_pace_behind');

    // 8. Mixed v1 + v2 week summary reports v2 gate holds & average rating
    const mixedWeek = adviceForWeek({
      feature: 'career',
      periodKey: '2026-W49',
      goal: SAMPLE_GOAL,
      days: [
        makeGoalDay('2026-12-01', 'green'),
        v2Base({
          date: '2026-12-02',
          gate: { held: true, reasons: ['Weak focus topic'], triggeringTopics: ['IAM'] },
        }),
      ],
    });
    expect(mixedWeek.ruleId).toBe('career_week_summary');
    expect(mixedWeek.message).toContain('/5');
    expect(mixedWeek.message).toContain('AWS');
  });

  it('triggers all 4 AI Quiz (v3) advice rules in priority order', () => {
    const onTrackGoal: Goal = {
      ...SAMPLE_GOAL,
      startDate: '2026-12-01',
      deadline: '2026-12-20',
      greensNeeded: 6,
    };
    const prior = [
      makeGoalDay('2026-12-02', 'green', { goalId: onTrackGoal.id }),
      makeGoalDay('2026-12-03', 'green', { goalId: onTrackGoal.id }),
    ];

    const v3Base = (overrides: Partial<GoalDay> = {}): GoalDay => ({
      ...makeGoalDay('2026-12-05', 'red', { goalId: onTrackGoal.id }),
      scoringVersion: 3,
      selfGrade: 88,
      learningGrade: 88,
      quizPercent: 72,
      finalScore: 77,
      score: 77,
      aiStatus: 'graded',
      gate: { held: false, reasons: [], triggeringTopics: [] },
      entries: [
        {
          id: 'e1',
          skillTag: 'AWS',
          topic: 'VPC Routing',
          topicKey: 'vpc routing',
          rating: 4,
          effectiveRating: 4,
          downgradeReason: null,
          countedSharePercent: 90,
          minutes: 120,
          qualityMinutes: 108,
        },
      ],
      ...overrides,
    });

    // 1. career_ai_overconfident (self rating 4/5 + topicPercent < 50)
    const overconfident = adviceForDay({
      feature: 'career',
      day: v3Base({
        result: 'red',
        score: 58,
        finalScore: 58,
        quizPercent: 42,
        perTopic: [
          {
            topicKey: 'vpc routing',
            topic: 'VPC Routing',
            skillTag: 'AWS',
            minutes: 120,
            selfRating: 5,
            countedQuestions: 3,
            disputedQuestions: 0,
            scoreSum: 3,
            maxScore: 9,
            topicPercent: 33,
            banked: false,
            heldByGate: false,
          },
        ],
      }),
      goal: onTrackGoal,
      allGoalDays: prior,
      restTokensPerWeek: 1,
    });
    expect(overconfident.ruleId).toBe('career_ai_overconfident');

    // 2. career_ai_topic_weak (self rating <= 3 + topicPercent < 50)
    const weakTopic = adviceForDay({
      feature: 'career',
      day: v3Base({
        result: 'red',
        score: 60,
        finalScore: 60,
        quizPercent: 44,
        perTopic: [
          {
            topicKey: 'vpc routing',
            topic: 'VPC Routing',
            skillTag: 'AWS',
            minutes: 120,
            selfRating: 3,
            countedQuestions: 3,
            disputedQuestions: 0,
            scoreSum: 4,
            maxScore: 9,
            topicPercent: 44,
            banked: false,
            heldByGate: false,
          },
        ],
      }),
      goal: onTrackGoal,
      allGoalDays: prior,
      restTokensPerWeek: 1,
    });
    expect(weakTopic.ruleId).toBe('career_ai_topic_weak');

    // 3. career_ai_check_unavailable
    const unavailable = adviceForDay({
      feature: 'career',
      day: v3Base({
        result: 'red',
        score: 74,
        finalScore: 74,
        quizPercent: null,
        aiStatus: 'unavailable',
        aiNote: 'AI check unavailable',
      }),
      goal: onTrackGoal,
      allGoalDays: prior,
      restTokensPerWeek: 1,
    });
    expect(unavailable.ruleId).toBe('career_ai_check_unavailable');

    // 4. career_ai_strong_check (quizPercent >= 85)
    const strong = adviceForDay({
      feature: 'career',
      day: v3Base({
        result: 'green',
        score: 91,
        finalScore: 91,
        quizPercent: 93,
        perTopic: [
          {
            topicKey: 'vpc routing',
            topic: 'VPC Routing',
            skillTag: 'AWS',
            minutes: 120,
            selfRating: 4,
            countedQuestions: 4,
            disputedQuestions: 0,
            scoreSum: 11,
            maxScore: 12,
            topicPercent: 91,
            banked: true,
            heldByGate: false,
          },
        ],
      }),
      goal: onTrackGoal,
      allGoalDays: prior,
      restTokensPerWeek: 1,
    });
    expect(strong.ruleId).toBe('career_ai_strong_check');
  });
});
