import { APP_CONFIG } from '../config/app-config';
import { adviceForDay } from './advice';
import { addDays } from './dates';
import { computeDayTotals } from './money';
import { addMoney, subMoney } from './money-math';
import { evaluateCareerDay } from './scoring';
import type { CurrencyCode, ExpenseEntry, Goal, GoalDay, IncomeEntry, MoneyDay } from './types';

export interface DemoDataset {
  moneyDays: MoneyDay[];
  goalDays: GoalDay[];
}

const DEMO_DAYS_COUNT = 45;

/**
 * Pure deterministic generator producing 45 days of realistic Money & Career history
 * ending yesterday (`today - 45` through `today - 1`). Every record is tagged `demo: true`.
 */
export function generateDemoDataset(params: {
  today: string;
  currency: CurrencyCode;
  dailyCap: number | null;
  goal: Goal;
  restTokensPerWeek: number;
}): DemoDataset {
  const { today, currency, dailyCap, goal, restTokensPerWeek } = params;
  const smallThresh = APP_CONFIG.moneyLeaks.smallExpenseThresholdByCurrency[currency];
  // Scale sample amounts cleanly relative to currency's small-expense scale
  const unit = Math.max(1, Math.round(smallThresh / 5));

  const moneyDays: MoneyDay[] = [];
  const goalDays: GoalDay[] = [];
  const lastVariantByRule: Record<string, number> = {};

  let runningBalance = unit * 25;
  const skills = goal.skillTags.length >= 4
    ? goal.skillTags
    : ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'];

  for (let offset = DEMO_DAYS_COUNT; offset >= 1; offset -= 1) {
    const date = addDays(today, -offset);
    const dayIndex = DEMO_DAYS_COUNT - offset; // 0..44 (44 = yesterday)

    // ==================== MONEY DAY ====================
    const incomes: IncomeEntry[] = [];
    const expenses: ExpenseEntry[] = [];
    let isNoSpend = false;
    let unknownAmount: number | null = null;

    // Specific crafted days for clear demo inspection:
    // - Day 38 (7 days ago): Wallet check shortfall with Unknown expense
    // - Days 4, 15, 29, 41: No-spend days
    // - Days 35, 36, 37, 42, 43, 44: include repeated small Food expenses (leaks)
    // - Irregular income every ~5 days
    const isNoSpendDay = dayIndex === 4 || dayIndex === 15 || dayIndex === 29 || dayIndex === 41;
    const isWalletShortfallDay = dayIndex === 38;

    if (dayIndex % 5 === 0 || dayIndex === 43) {
      incomes.push({
        id: `demo-inc-${date}-1`,
        amount: unit * (dayIndex % 10 === 0 ? 18 : 11),
        source: dayIndex % 10 === 0 ? 'Freelance milestone' : 'Side support gig',
        currency,
        createdAt: `${date}T10:30:00Z`,
      });
    }

    if (isNoSpendDay) {
      isNoSpend = true;
    } else {
      // Small Food expense (triggers Money Leaks in weeks with 3+ occurrences)
      if (dayIndex % 2 === 0 || dayIndex >= 35) {
        expenses.push({
          id: `demo-exp-${date}-food`,
          amount: unit * 2,
          categoryId: 'food',
          type: 'need',
          note: 'Quick lunch',
          currency,
          createdAt: `${date}T13:00:00Z`,
        });
      }

      if (dayIndex % 3 === 1) {
        expenses.push({
          id: `demo-exp-${date}-transport`,
          amount: unit * 1.5,
          categoryId: 'transport',
          type: 'need',
          note: 'Commute fare',
          currency,
          createdAt: `${date}T08:45:00Z`,
        });
      }

      if (dayIndex % 4 === 2) {
        expenses.push({
          id: `demo-exp-${date}-data`,
          amount: unit * 2.5,
          categoryId: 'data-airtime',
          type: 'need',
          note: 'Weekly internet bundle',
          currency,
          createdAt: `${date}T11:15:00Z`,
        });
      }

      if (dayIndex % 6 === 3) {
        expenses.push({
          id: `demo-exp-${date}-ent`,
          amount: unit * 4,
          categoryId: 'entertainment',
          type: 'want',
          note: 'Evening hangout',
          currency,
          createdAt: `${date}T19:00:00Z`,
        });
      }

      if (dayIndex % 10 === 0) {
        expenses.push({
          id: `demo-exp-${date}-sav`,
          amount: unit * 3,
          categoryId: 'savings',
          type: 'savings',
          note: 'Fixed payday transfer',
          currency,
          createdAt: `${date}T14:00:00Z`,
        });
      }

      if (isWalletShortfallDay) {
        unknownAmount = unit * 2;
        expenses.push({
          id: `demo-exp-${date}-unknown`,
          amount: unknownAmount,
          categoryId: 'unknown',
          type: 'need',
          note: 'Wallet check reconciliation',
          currency,
          isUnknown: true,
          createdAt: `${date}T21:30:00Z`,
        });
      }
    }

    const draftMoneyDay: MoneyDay = {
      date,
      currency,
      incomes,
      expenses,
      closed: true,
      isNoSpend,
      closingBalance: null,
      unknownAmount,
      lateEntry: false,
      advice: null,
      demo: true,
    };

    const totals = computeDayTotals(draftMoneyDay);
    runningBalance = Math.max(
      unit * 5,
      subMoney(addMoney(runningBalance, totals.income), totals.allOutflows)
    );
    draftMoneyDay.closingBalance = runningBalance;

    const moneyAdvice = adviceForDay(
      {
        feature: 'money',
        day: draftMoneyDay,
        dailyCap: dailyCap ?? unit * 8,
      },
      { lastVariantByRule }
    );
    lastVariantByRule[moneyAdvice.ruleId] = moneyAdvice.variantIndex;
    draftMoneyDay.advice = moneyAdvice;
    moneyDays.push(draftMoneyDay);

    // ==================== CAREER DAY ====================
    // Crafted realistic pattern across 45 days ending yesterday (index 0..44):
    // - 0..2: 3-day green streak (hits 3-green milestone on index 2)
    // - 3: First red after streak
    // - 4..10: 7-day green streak (hits 3 on index 6, 7 on index 10!)
    // - 11: Rest day (preserves streak!)
    // - 12: First red after streak
    // - 13: Second red in a row (triggers career_two_reds!)
    // - 14..16: 3 days with zero pipeline actions (triggers career_no_pipeline_3_days on index 16)
    // - 17..44: Realistic mix including another 7-day green streak (33..39),
    //   first red after streak (40), two reds in a row (41), rest day (42),
    //   strong green days on 43 and 44 (yesterday) with tomorrowTask set for today!
    const isRest = dayIndex === 11 || dayIndex === 26 || dayIndex === 42;
    const isTwoRedsSecond = dayIndex === 13 || dayIndex === 41;
    const isRedAfterStreak = dayIndex === 3 || dayIndex === 12 || dayIndex === 21 || dayIndex === 40;
    const isNoPipelineRun = dayIndex === 14 || dayIndex === 15 || dayIndex === 16;
    const isWeakDay = isRedAfterStreak || isTwoRedsSecond || dayIndex === 28;

    const prevCareer = goalDays[goalDays.length - 1];
    const committedTaskText =
      prevCareer && prevCareer.tomorrowTask.trim().length > 0
        ? prevCareer.tomorrowTask
        : null;

    if (isRest) {
      const restDay: GoalDay = {
        date,
        goalId: goal.id,
        activities: [],
        pipelineActions: {
          applications: 0,
          cvUpdate: false,
          githubPublish: false,
          outreach: 0,
          interviewPrep: false,
          contentPost: false,
        },
        committedTaskText,
        committedTaskDone: null,
        proofLinks: [],
        proofNote: '',
        artifactTypes: [],
        tomorrowTask: committedTaskText ?? 'Deploy Terraform VPC module with 2 private subnets',
        score: 0,
        breakdown: {
          execution: 0,
          skillDepth: 0,
          pipeline: 0,
          specificity: 0,
          reasons: {
            execution: 'Rest token used — day skipped.',
            skillDepth: 'Rest token used — day skipped.',
            pipeline: 'Rest token used — day skipped.',
            specificity: 'Rest token used — day skipped.',
          },
          missedPoints: [],
        },
        result: 'rest',
        lateEntry: false,
        advice: null,
        demo: true,
      };
      const restAdvice = adviceForDay(
        {
          feature: 'career',
          day: restDay,
          goal,
          allGoalDays: goalDays,
          restTokensPerWeek,
        },
        { lastVariantByRule }
      );
      lastVariantByRule[restAdvice.ruleId] = restAdvice.variantIndex;
      restDay.advice = restAdvice;
      goalDays.push(restDay);
      continue;
    }

    const primarySkill = skills[dayIndex % skills.length];
    const secondarySkill = skills[(dayIndex + 1) % skills.length];

    const activities = isWeakDay
      ? [
          {
            id: `demo-act-${date}-1`,
            skillTag: primarySkill,
            mode: 'study' as const,
            minutes: isTwoRedsSecond ? 90 : 120,
            description: `Reviewed ${primarySkill} notes`,
          },
        ]
      : [
          {
            id: `demo-act-${date}-1`,
            skillTag: primarySkill,
            mode: 'build' as const,
            minutes: 150,
            description: `Built and deployed ${primarySkill} lab module using Terraform and Docker with 0 configuration errors.`,
          },
          {
            id: `demo-act-${date}-2`,
            skillTag: secondarySkill,
            mode: dayIndex % 3 === 0 ? ('practice' as const) : ('build' as const),
            minutes: 90,
            description: `Configured ${secondarySkill} IAM policies and automated 4 health check tests in GitHub Actions.`,
          },
        ];

    const pipelineActions =
      isWeakDay || isNoPipelineRun
        ? {
            applications: 0,
            cvUpdate: false,
            githubPublish: false,
            outreach: 0,
            interviewPrep: false,
            contentPost: false,
          }
        : {
            applications: dayIndex % 4 === 0 ? 1 : 0,
            cvUpdate: dayIndex % 9 === 0,
            githubPublish: true,
            outreach: dayIndex % 3 === 0 ? 1 : 0,
            interviewPrep: dayIndex % 7 === 0,
            contentPost: false,
          };

    const proofLinks = isWeakDay
      ? []
      : [`https://github.com/example/cloud-portfolio/commit/demo${dayIndex}`];
    const artifactTypes = isWeakDay ? [] : (['repo_commit'] as const);
    const committedTaskDone = committedTaskText
      ? isWeakDay
        ? ('no' as const)
        : ('yes' as const)
      : null;

    const evaluation = evaluateCareerDay({
      activities,
      pipelineActions,
      committedTaskDone,
      proofLinks,
      proofNote: isWeakDay ? '' : `Verified ${primarySkill} deployment output`,
      artifactTypes: [...artifactTypes],
      dailyTargetHours: goal.dailyTargetHours,
      goalSkillTags: goal.skillTags,
    });

    const tomorrowTask =
      dayIndex === DEMO_DAYS_COUNT - 1
        ? 'Deploy containerized API behind an AWS Application Load Balancer and verify health checks'
        : `Ship ${secondarySkill} hands-on lab and push clean Terraform state to GitHub`;

    const careerDay: GoalDay = {
      date,
      goalId: goal.id,
      activities,
      pipelineActions,
      committedTaskText,
      committedTaskDone,
      proofLinks,
      proofNote: isWeakDay ? '' : `Verified ${primarySkill} deployment output`,
      artifactTypes: [...artifactTypes],
      tomorrowTask,
      score: evaluation.score,
      breakdown: evaluation.breakdown,
      result: evaluation.result,
      lateEntry: false,
      advice: null,
      demo: true,
    };

    const careerAdvice = adviceForDay(
      {
        feature: 'career',
        day: careerDay,
        goal,
        allGoalDays: goalDays,
        restTokensPerWeek,
      },
      { lastVariantByRule }
    );
    lastVariantByRule[careerAdvice.ruleId] = careerAdvice.variantIndex;
    careerDay.advice = careerAdvice;
    goalDays.push(careerDay);
  }

  return { moneyDays, goalDays };
}
