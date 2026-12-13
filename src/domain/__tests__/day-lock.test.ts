import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDatabaseSeeded } from '../../db/database';
import {
  MONEY_DAY_LOCKED_ERROR,
  MONEY_PAST_DAY_LOCKED_ERROR,
  addExpenseToDay,
  addIncomeToDay,
  closeMoneyDay,
  deleteExpenseFromDay,
  deleteIncomeFromDay,
} from '../../db/money-actions';
import {
  CAREER_DAY_LOCKED_ERROR,
  CAREER_PAST_DAY_LOCKED_ERROR,
  logRestDay,
  logZeroDayRed,
  reviseSealedCareerDayV2,
  saveCareerDay,
  saveCareerDayV2,
  saveCareerDraft,
} from '../../db/career-actions';
import { getEditEligibility } from '../history';
import type { Goal } from '../types';

const TEST_TODAY = '2026-12-05';
const TEST_YESTERDAY = '2026-12-04';
const TEST_NOW = new Date(2026, 11, 5, 14, 0, 0);

const SAMPLE_GOAL: Goal = {
  id: 'goal-lock-test',
  jobTitle: 'Cloud Engineer',
  startDate: '2026-12-01',
  deadline: '2027-03-05',
  dailyTargetHours: 4,
  greensNeeded: 70,
  skillTags: ['AWS', 'Terraform', 'Docker', 'Linux'],
  status: 'active',
  completedAt: null,
  extensions: [],
};

describe('closed-day edit lock (Money & Career)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await ensureDatabaseSeeded();
    await db.goals.put(SAMPLE_GOAL);
  });

  it('marks open days editable and closed days read-only in getEditEligibility', () => {
    expect(getEditEligibility('money', TEST_TODAY, TEST_TODAY, false).canEdit).toBe(true);
    expect(getEditEligibility('money', TEST_TODAY, TEST_TODAY, true)).toMatchObject({
      canEdit: false,
      reason: expect.stringContaining('closed'),
    });

    expect(getEditEligibility('career', TEST_TODAY, TEST_TODAY, false).canEdit).toBe(true);
    expect(getEditEligibility('career', TEST_TODAY, TEST_TODAY, true)).toMatchObject({
      canEdit: false,
      reason: expect.stringContaining('closed'),
    });
  });

  it('allows Money edits while open and blocks all mutations once closed', async () => {
    const exp1 = await addExpenseToDay({
      date: TEST_TODAY,
      amount: 20,
      categoryId: 'food',
      type: 'need',
      currency: 'GHS',
      today: TEST_TODAY,
    });
    const inc1 = await addIncomeToDay({
      date: TEST_TODAY,
      amount: 100,
      source: 'Freelance',
      currency: 'GHS',
      today: TEST_TODAY,
    });

    // While open, editing/deleting is allowed
    const exp2 = await addExpenseToDay({
      date: TEST_TODAY,
      amount: 15,
      categoryId: 'transport',
      type: 'need',
      currency: 'GHS',
      today: TEST_TODAY,
    });
    await deleteExpenseFromDay(TEST_TODAY, exp2.id, TEST_TODAY);

    const openDay = await db.moneyDays.get(TEST_TODAY);
    expect(openDay?.closed).toBe(false);
    expect(openDay?.expenses).toHaveLength(1);
    expect(openDay?.incomes).toHaveLength(1);

    // Close the day
    await closeMoneyDay({
      date: TEST_TODAY,
      currency: 'GHS',
      isNoSpend: false,
      actualBalance: 500,
      previousClosingBalance: null,
      surplusMode: 'log_income',
      today: TEST_TODAY,
    });

    // Once closed, every mutation must reject and leave the closed record intact
    await expect(
      addExpenseToDay({
        date: TEST_TODAY,
        amount: 10,
        categoryId: 'food',
        type: 'need',
        currency: 'GHS',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_DAY_LOCKED_ERROR);

    await expect(
      addIncomeToDay({
        date: TEST_TODAY,
        amount: 50,
        source: 'Bonus',
        currency: 'GHS',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_DAY_LOCKED_ERROR);

    await expect(deleteExpenseFromDay(TEST_TODAY, exp1.id, TEST_TODAY)).rejects.toThrow(
      MONEY_DAY_LOCKED_ERROR
    );

    await expect(deleteIncomeFromDay(TEST_TODAY, inc1.id, TEST_TODAY)).rejects.toThrow(
      MONEY_DAY_LOCKED_ERROR
    );

    await expect(
      closeMoneyDay({
        date: TEST_TODAY,
        currency: 'GHS',
        isNoSpend: false,
        actualBalance: 450,
        previousClosingBalance: null,
        surplusMode: 'log_income',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_DAY_LOCKED_ERROR);

    const lockedDay = await db.moneyDays.get(TEST_TODAY);
    expect(lockedDay?.closed).toBe(true);
    expect(lockedDay?.expenses).toHaveLength(1);
    expect(lockedDay?.incomes).toHaveLength(1);
    expect(lockedDay?.closingBalance).toBe(500);
  });

  it('allows Career drafts while open and blocks all modifications once closed', async () => {
    // Draft can be saved and updated freely before closing the day
    await saveCareerDraft({
      date: TEST_TODAY,
      goalId: SAMPLE_GOAL.id,
      activities: [
        {
          id: 'a1',
          skillTag: 'AWS',
          mode: 'build',
          minutes: 90,
          description: 'Drafting VPC routing tables',
        },
      ],
      pipelineActions: {
        applications: 0,
        cvUpdate: false,
        githubPublish: false,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskDone: null,
      proofLinksText: '',
      proofNote: '',
      artifactTypes: [],
      tomorrowTask: '',
      updatedAt: new Date().toISOString(),
    }, TEST_TODAY);
    expect(await db.careerDrafts.get(TEST_TODAY)).toBeDefined();

    // Closing the career day saves the scored GoalDay and clears the draft
    const saved = await saveCareerDay({
      date: TEST_TODAY,
      goal: SAMPLE_GOAL,
      activities: [
        {
          id: 'a1',
          skillTag: 'AWS',
          mode: 'build',
          minutes: 180,
          description: 'Built AWS VPC module in Terraform with 3 subnets and automated tests',
        },
      ],
      pipelineActions: {
        applications: 1,
        cvUpdate: false,
        githubPublish: true,
        outreach: 0,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskText: null,
      committedTaskDone: null,
      proofLinks: ['https://github.com/example/vpc/commit/123'],
      proofNote: '',
      artifactTypes: ['repo_commit'],
      tomorrowTask: 'Add RDS module',
      now: TEST_NOW,
    });
    expect(saved.goalDay.date).toBe(TEST_TODAY);
    expect(await db.careerDrafts.get(TEST_TODAY)).toBeUndefined();

    // Once closed, re-saving or logging a rest day must reject
    await expect(
      saveCareerDay({
        date: TEST_TODAY,
        goal: SAMPLE_GOAL,
        activities: [
          {
            id: 'a2',
            skillTag: 'Docker',
            mode: 'study',
            minutes: 60,
            description: 'Attempted overwrite',
          },
        ],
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
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_DAY_LOCKED_ERROR);

    await expect(
      logRestDay({
        date: TEST_TODAY,
        goal: SAMPLE_GOAL,
        committedTaskText: null,
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_DAY_LOCKED_ERROR);

    // Draft writes are also ignored for a closed career day
    await saveCareerDraft({
      date: TEST_TODAY,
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
      committedTaskDone: null,
      proofLinksText: '',
      proofNote: '',
      artifactTypes: [],
      tomorrowTask: '',
      updatedAt: new Date().toISOString(),
    }, TEST_TODAY);
    expect(await db.careerDrafts.get(TEST_TODAY)).toBeUndefined();
  });

  it('blocks logging or editing any unlogged past day for both Money and Career', async () => {
    // Money past day rejects all writes
    await expect(
      addExpenseToDay({
        date: TEST_YESTERDAY,
        amount: 25,
        categoryId: 'food',
        type: 'need',
        currency: 'GHS',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_PAST_DAY_LOCKED_ERROR);

    await expect(
      addIncomeToDay({
        date: TEST_YESTERDAY,
        amount: 100,
        source: 'Late pay',
        currency: 'GHS',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_PAST_DAY_LOCKED_ERROR);

    await expect(
      closeMoneyDay({
        date: TEST_YESTERDAY,
        currency: 'GHS',
        isNoSpend: true,
        actualBalance: null,
        previousClosingBalance: null,
        surplusMode: 'log_income',
        today: TEST_TODAY,
      })
    ).rejects.toThrow(MONEY_PAST_DAY_LOCKED_ERROR);

    expect(await db.moneyDays.get(TEST_YESTERDAY)).toBeUndefined();

    // Career past day rejects drafts, v1/v2 saves, rest tokens, and sealed revisions
    await saveCareerDraft(
      {
        date: TEST_YESTERDAY,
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
        committedTaskDone: null,
        proofLinksText: '',
        proofNote: '',
        artifactTypes: [],
        tomorrowTask: '',
        updatedAt: new Date().toISOString(),
      },
      TEST_TODAY
    );
    expect(await db.careerDrafts.get(TEST_YESTERDAY)).toBeUndefined();

    await expect(
      saveCareerDayV2({
        date: TEST_YESTERDAY,
        goal: SAMPLE_GOAL,
        entries: [
          {
            id: 'e-past',
            skillTag: 'AWS',
            topic: 'VPC peering',
            topicKey: 'vpc peering',
            rating: 4,
            minutes: 120,
            explanation: 'VPC peering links two private networks directly without internet transit.',
          },
        ],
        tomorrowTask: '',
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_PAST_DAY_LOCKED_ERROR);

    await expect(
      logRestDay({
        date: TEST_YESTERDAY,
        goal: SAMPLE_GOAL,
        committedTaskText: null,
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_PAST_DAY_LOCKED_ERROR);

    await expect(
      reviseSealedCareerDayV2({
        date: TEST_YESTERDAY,
        goal: SAMPLE_GOAL,
        nextEntries: [],
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_PAST_DAY_LOCKED_ERROR);

    expect(await db.goalDays.get(TEST_YESTERDAY)).toBeUndefined();
  });

  it('logs a zero-activity day explicitly as a sealed 0/100 red and rejects past dates', async () => {
    await expect(
      logZeroDayRed({
        date: TEST_YESTERDAY,
        goal: SAMPLE_GOAL,
        committedTaskText: null,
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_PAST_DAY_LOCKED_ERROR);

    const res = await logZeroDayRed({
      date: TEST_TODAY,
      goal: SAMPLE_GOAL,
      committedTaskText: 'Review VPC routing',
      now: TEST_NOW,
    });
    expect(res.goalDay.result).toBe('red');
    expect(res.goalDay.score).toBe(0);
    expect(res.goalDay.scoringVersion).toBe(2);
    expect(res.goalDay.sealed).toBe(true);
    expect(res.goalDay.entries).toEqual([]);

    // Cannot log again once sealed red
    await expect(
      logZeroDayRed({
        date: TEST_TODAY,
        goal: SAMPLE_GOAL,
        committedTaskText: null,
        now: TEST_NOW,
      })
    ).rejects.toThrow(CAREER_DAY_LOCKED_ERROR);
  });
});
