import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../db/database';
import {
  buildCareerCellAriaLabel,
  buildCareerDailyScoreChartData,
  buildCareerMonthlyAvgChartData,
  buildMoneyCellAriaLabel,
  buildMoneyDailyNetChartData,
  buildMoneyMonthlyNetChartData,
  computeCareerPeriodSummary,
  getEditEligibility,
  getIsoWeekDates,
  getMonthCalendarGrid,
  getPeriodDateRange,
  getYearCalendarGrid,
  mapCareerHeatmapStatus,
  mapMoneyHeatmapStatus,
  resolveCareerFirstUsedDate,
} from '../history';
import { computePeriodAggregates } from '../money';
import type { Goal, GoalDay, MoneyDay } from '../types';

function makeMoneyDay(overrides: Partial<MoneyDay> & { date: string }): MoneyDay {
  return {
    currency: 'GHS',
    incomes: [],
    expenses: [],
    closed: false,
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
  goalId: string,
  result: 'green' | 'red' | 'rest',
  score: number,
  extra: Partial<GoalDay> = {}
): GoalDay {
  return {
    date,
    goalId,
    activities:
      result === 'rest'
        ? []
        : [
            {
              id: `a-${date}`,
              skillTag: 'AWS',
              mode: result === 'green' ? 'build' : 'study',
              minutes: result === 'green' ? 180 : 60,
              description: 'Worked on AWS labs',
            },
          ],
    pipelineActions: {
      applications: 0,
      cvUpdate: false,
      githubPublish: result === 'green',
      outreach: 0,
      interviewPrep: false,
      contentPost: false,
    },
    committedTaskText: null,
    committedTaskDone: result === 'green' ? 'yes' : null,
    proofLinks: [],
    proofNote: '',
    artifactTypes: [],
    tomorrowTask: '',
    score,
    breakdown: {
      execution: result === 'green' ? 36 : result === 'red' ? 14 : 0,
      skillDepth: result === 'green' ? 25 : result === 'red' ? 20 : 0,
      pipeline: result === 'green' ? 5 : 0,
      specificity: result === 'green' ? 14 : result === 'red' ? 6 : 0,
      reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
      missedPoints: [],
    },
    result,
    lateEntry: false,
    advice: null,
    ...extra,
  };
}

describe('domain/history — date-range & calendar grid generation', () => {
  it('generates Monday-to-Sunday ISO week dates', () => {
    // 2026-12-05 is Saturday -> Monday is Nov 30, Sunday is Dec 6
    const week = getIsoWeekDates('2026-12-05');
    expect(week).toHaveLength(7);
    expect(week[0]).toBe('2026-11-30');
    expect(week[6]).toBe('2026-12-06');
  });

  it('generates month grids with accurate leading blanks and leap-year handling', () => {
    // Feb 2024 is a leap year; Feb 1, 2024 is Thursday -> 3 leading blanks (Mon, Tue, Wed)
    const febLeap = getMonthCalendarGrid('2024-02');
    expect(febLeap.daysInMonth).toBe(29);
    expect(febLeap.leadingBlanks).toBe(3);
    expect(febLeap.cells.slice(0, 3)).toEqual([null, null, null]);
    expect(febLeap.cells[3]).toBe('2024-02-01');
    expect(febLeap.cells[febLeap.cells.length - 1]).toBe('2024-02-29');

    // Feb 2026 is not a leap year; Feb 1, 2026 is Sunday -> 6 leading blanks
    const febNormal = getMonthCalendarGrid('2026-02');
    expect(febNormal.daysInMonth).toBe(28);
    expect(febNormal.leadingBlanks).toBe(6);
    expect(febNormal.endDate).toBe('2026-02-28');
  });

  it('generates full 12-month year grids (366 days for leap year, 365 for normal)', () => {
    const leapYear = getYearCalendarGrid('2024');
    expect(leapYear.months).toHaveLength(12);
    expect(leapYear.months.reduce((s, m) => s + m.daysInMonth, 0)).toBe(366);

    const normalYear = getYearCalendarGrid('2026');
    expect(normalYear.months).toHaveLength(12);
    expect(normalYear.months.reduce((s, m) => s + m.daysInMonth, 0)).toBe(365);

    expect(getPeriodDateRange('year', '2026-12-05')).toMatchObject({
      periodKey: '2026',
      start: '2026-01-01',
      end: '2026-12-31',
    });
  });
});

describe('domain/history — heatmap status mapping & accessible labels', () => {
  it('maps every Money heatmap status cleanly', () => {
    expect(mapMoneyHeatmapStatus(undefined)).toBe('none');
    expect(mapMoneyHeatmapStatus(makeMoneyDay({ date: '2026-12-01', closed: false }))).toBe('open');
    expect(
      mapMoneyHeatmapStatus(makeMoneyDay({ date: '2026-12-02', closed: true, isNoSpend: true }))
    ).toBe('no-spend');

    const profitDay = makeMoneyDay({
      date: '2026-12-03',
      closed: true,
      incomes: [{ id: '1', amount: 150, currency: 'GHS', createdAt: '' }],
      expenses: [{ id: '2', amount: 50, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
    });
    expect(mapMoneyHeatmapStatus(profitDay)).toBe('profit');
    expect(buildMoneyCellAriaLabel('2026-12-03', profitDay)).toContain('profit day');
    expect(buildMoneyCellAriaLabel('2026-12-03', profitDay)).toContain('+GH₵100.00');

    const lossDay = makeMoneyDay({
      date: '2026-12-04',
      closed: true,
      expenses: [{ id: '3', amount: 45, categoryId: 'food', type: 'need', currency: 'GHS', createdAt: '' }],
    });
    expect(mapMoneyHeatmapStatus(lossDay)).toBe('loss');
    expect(buildMoneyCellAriaLabel('2026-12-04', lossDay)).toContain('loss day');
  });

  it('maps every Career heatmap status cleanly', () => {
    expect(mapCareerHeatmapStatus(undefined)).toBe('unlogged');
    expect(buildCareerCellAriaLabel('2026-12-01', undefined)).toBe('Dec 1, 2026, not logged');

    const green = makeGoalDay('2026-12-02', 'g1', 'green', 82);
    expect(mapCareerHeatmapStatus(green)).toBe('emerald');
    expect(buildCareerCellAriaLabel('2026-12-02', green)).toBe('Dec 2, 2026, emerald day, score 82');

    const red = makeGoalDay('2026-12-03', 'g1', 'red', 48);
    expect(mapCareerHeatmapStatus(red)).toBe('crimson');
    expect(buildCareerCellAriaLabel('2026-12-03', red)).toBe('Dec 3, 2026, crimson day, score 48');

    const rest = makeGoalDay('2026-12-04', 'g1', 'rest', 0);
    expect(mapCareerHeatmapStatus(rest)).toBe('rest');
    expect(buildCareerCellAriaLabel('2026-12-04', rest)).toBe('Dec 4, 2026, rest day');

    // With firstUsedDate = Dec 9 and today = Dec 13:
    // - Dec 8 (before first use) stays unlogged
    // - Dec 11 & Dec 12 (on/after first use, before today, unlogged) -> marked crimson (red)
    // - Dec 13 before cutoff -> open; after cutoff -> unlogged (recoverable tonight)
    // - Dec 14 (future day after today) -> unlogged
    const dec13Afternoon = new Date(2026, 11, 13, 14, 0, 0);
    const dec13Late = new Date(2026, 11, 13, 22, 30, 0);
    expect(
      mapCareerHeatmapStatus(undefined, {
        date: '2026-12-08',
        now: dec13Afternoon,
        firstUsedDate: '2026-12-09',
      })
    ).toBe('unlogged');
    expect(
      mapCareerHeatmapStatus(undefined, {
        date: '2026-12-11',
        now: dec13Afternoon,
        firstUsedDate: '2026-12-09',
      })
    ).toBe('crimson');
    expect(
      buildCareerCellAriaLabel('2026-12-11', undefined, {
        now: dec13Afternoon,
        firstUsedDate: '2026-12-09',
      })
    ).toBe('Dec 11, 2026, missed red day');
    expect(
      mapCareerHeatmapStatus(undefined, {
        date: '2026-12-13',
        now: dec13Afternoon,
        cutoffTime: '21:00',
        firstUsedDate: '2026-12-09',
      })
    ).toBe('open');
    expect(
      mapCareerHeatmapStatus(undefined, {
        date: '2026-12-13',
        now: dec13Late,
        cutoffTime: '21:00',
        firstUsedDate: '2026-12-09',
      })
    ).toBe('unlogged');
    expect(
      mapCareerHeatmapStatus(undefined, {
        date: '2026-12-14',
        now: dec13Afternoon,
        firstUsedDate: '2026-12-09',
      })
    ).toBe('unlogged');

    expect(
      resolveCareerFirstUsedDate({
        createdAt: '2026-12-10',
        goals: [{ startDate: '2026-12-09' } as Goal],
      })
    ).toBe('2026-12-09');
  });
});

describe('domain/history — edit-window boundary eligibility', () => {
  const today = '2026-12-20';

  it('locks all past and future Money days (strictly today editable)', () => {
    expect(getEditEligibility('money', '2026-12-20', today).canEdit).toBe(true);
    expect(getEditEligibility('money', '2026-12-19', today)).toMatchObject({
      canEdit: false,
      isLateEntry: true,
    });
    expect(getEditEligibility('money', '2026-12-05', today)).toMatchObject({
      canEdit: false,
    });
    expect(getEditEligibility('money', '2026-12-21', today).canEdit).toBe(false);
  });

  it('locks all past and future Career days (strictly today editable)', () => {
    expect(getEditEligibility('career', '2026-12-20', today).canEdit).toBe(true);
    expect(getEditEligibility('career', '2026-12-19', today)).toMatchObject({
      canEdit: false,
      isLateEntry: true,
    });
    expect(getEditEligibility('career', '2026-12-12', today)).toMatchObject({
      canEdit: false,
    });
    expect(getEditEligibility('career', '2026-12-21', today).canEdit).toBe(false);
  });
});

describe('domain/history — period aggregation across goal changes, mixed currencies & empty periods', () => {
  it('aggregates Career period spanning a completed goal and a new active goal, including extensions', () => {
    const goal1: Goal = {
      id: 'g1',
      jobTitle: 'Junior Cloud Engineer',
      startDate: '2026-11-01',
      deadline: '2026-12-05',
      dailyTargetHours: 4,
      greensNeeded: 10,
      skillTags: ['AWS', 'Linux', 'Docker/Containers', 'Terraform/IaC'],
      status: 'completed',
      completedAt: '2026-12-02',
      extensions: [
        {
          date: '2026-12-01',
          type: 'deadline_extended',
          previousValue: '2026-12-01',
          newValue: '2026-12-05',
        },
      ],
    };
    const goal2: Goal = {
      id: 'g2',
      jobTitle: 'Platform Engineer',
      startDate: '2026-12-03',
      deadline: '2027-02-01',
      dailyTargetHours: 4,
      greensNeeded: 40,
      skillTags: ['AWS', 'Kubernetes', 'Terraform/IaC', 'CI/CD'],
      status: 'active',
      completedAt: null,
      extensions: [],
    };

    const dates = getIsoWeekDates('2026-12-05'); // Nov 30 .. Dec 6
    const goalDays = [
      makeGoalDay('2026-12-01', 'g1', 'green', 80),
      makeGoalDay('2026-12-02', 'g1', 'red', 40),
      makeGoalDay('2026-12-03', 'g2', 'rest', 0),
      makeGoalDay('2026-12-04', 'g2', 'green', 90, {
        activities: [
          { id: 'k1', skillTag: 'Kubernetes', mode: 'practice', minutes: 120, description: 'EKS lab' },
        ],
      }),
    ];

    const summary = computeCareerPeriodSummary({
      datesInPeriod: dates,
      goalDays,
      goals: [goal1, goal2],
      today: '2026-12-05',
    });

    expect(summary.greens).toBe(2);
    expect(summary.reds).toBe(1);
    expect(summary.restDays).toBe(1);
    // Dates <= Dec 5 in week: Nov 30, Dec 1, 2, 3, 4, 5 (6 dates); 4 logged -> 2 not logged (Nov 30 & Dec 5)
    expect(summary.notLoggedDays).toBe(2);
    expect(summary.averageScore).toBe(70); // (80+40+90)/3 = 70
    expect(summary.totalHours).toBe(6); // (180+60+120)/60 = 6.0h
    expect(summary.bestDay).toEqual({
      date: '2026-12-04',
      score: 90,
      jobTitle: 'Platform Engineer',
    });
    expect(summary.goalsIncluded).toEqual([
      'Junior Cloud Engineer',
      'Platform Engineer',
    ]);
    expect(summary.goalAdjustments).toHaveLength(1);
    expect(summary.goalAdjustments[0].jobTitle).toBe('Junior Cloud Engineer');
    expect(summary.weakestPillar?.name).toBe('Hiring Pipeline');
    expect(summary.skillSplit[0]).toMatchObject({ skillTag: 'AWS', minutes: 240 });
  });

  it('handles empty periods cleanly for both Money and Career', () => {
    const emptyCareer = computeCareerPeriodSummary({
      datesInPeriod: getIsoWeekDates('2026-12-05'),
      goalDays: [],
      goals: [],
      today: '2026-12-05',
    });
    expect(emptyCareer.greens).toBe(0);
    expect(emptyCareer.averageScore).toBeNull();
    expect(emptyCareer.bestDay).toBeNull();
    expect(emptyCareer.weakestPillar).toBeNull();

    const emptyMoney = computePeriodAggregates([], DEFAULT_CATEGORIES);
    expect(emptyMoney.daysClosed).toBe(0);
    expect(emptyMoney.byCurrency).toEqual([]);
  });

  it('builds Money and Career chart series with exact integer money precision', () => {
    const days = [
      makeMoneyDay({
        date: '2026-12-01',
        currency: 'USD',
        closed: true,
        incomes: [
          { id: '1', amount: 0.1, currency: 'USD', createdAt: '' },
          { id: '2', amount: 0.2, currency: 'USD', createdAt: '' },
        ],
        expenses: [{ id: '3', amount: 0.1, categoryId: 'food', type: 'need', currency: 'USD', createdAt: '' }],
      }),
    ];

    const dailyChart = buildMoneyDailyNetChartData(['2026-12-01', '2026-12-02'], days, 'USD');
    expect(dailyChart[0].net).toBe(0.2);
    expect(dailyChart[1].net).toBe(0);

    const monthlyChart = buildMoneyMonthlyNetChartData('2026', days, 'USD');
    expect(monthlyChart).toHaveLength(12);
    expect(monthlyChart[11].net).toBe(0.2); // Dec

    const careerDays = [
      makeGoalDay('2026-12-01', 'g1', 'green', 80),
      makeGoalDay('2026-12-02', 'g1', 'rest', 0),
    ];
    const scoreChart = buildCareerDailyScoreChartData(['2026-12-01', '2026-12-02'], careerDays);
    expect(scoreChart[0].score).toBe(80);
    expect(scoreChart[1].score).toBeNull();

    const yearCareer = buildCareerMonthlyAvgChartData('2026', careerDays);
    expect(yearCareer[11]).toMatchObject({ monthKey: '2026-12', avgScore: 80, greens: 1, reds: 0 });
  });
});
