import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDatabaseSeeded } from '../../db/database';
import {
  MONEY_DAY_LOCKED_ERROR,
  addExpenseToDay,
  addIncomeToDay,
  closeMoneyDay,
  deleteExpenseFromDay,
  deleteIncomeFromDay,
} from '../../db/money-actions';
import {
  CAREER_DAY_LOCKED_ERROR,
  logRestDay,
  saveCareerDay,
  saveCareerDraft,
} from '../../db/career-actions';
import { getEditEligibility } from '../history';
import type { Goal } from '../types';

const TEST_TODAY = '2026-12-05';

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
    });
    const inc1 = await addIncomeToDay({
      date: TEST_TODAY,
      amount: 100,
      source: 'Freelance',
      currency: 'GHS',
    });

    // While open, editing/deleting is allowed
    const exp2 = await addExpenseToDay({
      date: TEST_TODAY,
      amount: 15,
      categoryId: 'transport',
      type: 'need',
      currency: 'GHS',
    });
    await deleteExpenseFromDay(TEST_TODAY, exp2.id);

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
    });

    // Once closed, every mutation must reject and leave the closed record intact
    await expect(
      addExpenseToDay({
        date: TEST_TODAY,
        amount: 10,
        categoryId: 'food',
        type: 'need',
        currency: 'GHS',
      })
    ).rejects.toThrow(MONEY_DAY_LOCKED_ERROR);

    await expect(
      addIncomeToDay({
        date: TEST_TODAY,
        amount: 50,
        source: 'Bonus',
        currency: 'GHS',
      })
    ).rejects.toThrow(MONEY_DAY_LOCKED_ERROR);

    await expect(deleteExpenseFromDay(TEST_TODAY, exp1.id)).rejects.toThrow(
      MONEY_DAY_LOCKED_ERROR
    );

    await expect(deleteIncomeFromDay(TEST_TODAY, inc1.id)).rejects.toThrow(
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
    });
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
      })
    ).rejects.toThrow(CAREER_DAY_LOCKED_ERROR);

    await expect(
      logRestDay({
        date: TEST_TODAY,
        goal: SAMPLE_GOAL,
        committedTaskText: null,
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
    });
    expect(await db.careerDrafts.get(TEST_TODAY)).toBeUndefined();
  });
});
