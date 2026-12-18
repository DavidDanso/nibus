import { APP_CONFIG } from '../config/app-config';
import { adviceForDay } from './advice';
import { addDays } from './dates';
import {
  applyReRateAnswer,
  reconcileOpenQuestionsForDay,
  scheduleReRatesForDay,
} from './learning';
import { computeDayTotals } from './money';
import { addMoney, subMoney } from './money-math';
import { evaluateCareerDay } from './scoring';
import { evaluateUnderstandingDay, normalizeTopicKey } from './scoring-v2';
import { evaluateQuizDayV3 } from './quiz/scoring-v3';
import type {
  CurrencyCode,
  ExpenseEntry,
  FocusTopic,
  Goal,
  GoalDay,
  IncomeEntry,
  LearningEntry,
  MoneyDay,
  OpenQuestion,
  PipelineLog,
  QuizDisputeRecord,
  QuizQuestion,
  QuizQuestionGrade,
  QuizSession,
  ReRateRecord,
} from './types';

export interface DemoDataset {
  moneyDays: MoneyDay[];
  goalDays: GoalDay[];
  openQuestions: OpenQuestion[];
  reRates: ReRateRecord[];
  pipelineLogs: PipelineLog[];
  quizSessions: QuizSession[];
}

const DEMO_DAYS_COUNT = 45;
const V2_START_DAY_INDEX = 18; // Days 0..17 stay legacy v1 for mixed-data testing; 18..44 are v2

const DEMO_TOPICS_BY_SKILL: Record<string, string[]> = {
  AWS: ['IAM role trust policies', 'VPC route tables and NAT', 'ALB health checks and targets', 'S3 bucket lifecycle rules'],
  Linux: ['systemd unit files and logs', 'Linux file permissions and ACLs', 'Process signals and cgroups', 'SSH agent forwarding'],
  Networking: ['CIDR subnet calculation', 'DNS A vs CNAME and TTL', 'TLS handshake flow', 'TCP 3-way handshake and RST'],
  'Terraform/IaC': ['Remote state locking in S3', 'Terraform module outputs', 'Lifecycle prevent_destroy', 'Count vs for_each blocks'],
  'Docker/Containers': ['Multi-stage Dockerfile builds', 'Container bridge networking', 'Non-root user hardening', 'Docker layer caching'],
  'CI/CD': ['GitHub Actions matrix builds', 'OIDC deploy without static keys', 'Artifact caching workflows', 'Branch protection checks'],
  'Scripting (Python/Bash)': ['Bash set -euo pipefail traps', 'Python boto3 pagination', 'Structured JSON log parsing', 'CLI argument parsing'],
  'Cloud Security': ['Least-privilege IAM conditions', 'Security group vs NACL rules', 'KMS envelope encryption', 'Secrets Manager rotation'],
};

/**
 * Pure deterministic generator producing 45 days of realistic Money & Career history
 * ending yesterday (`today - 45` through `today - 1`), with mixed v1 (days 0..17) and v2 (days 18..44)
 * career data, open questions (some resolved, one stuck), re-rates (some done + due today),
 * and weekly pipeline logs. Every record is tagged `demo: true`.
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
  const unit = Math.max(1, Math.round(smallThresh / 5));

  const moneyDays: MoneyDay[] = [];
  const goalDays: GoalDay[] = [];
  let openQuestions: OpenQuestion[] = [];
  let reRates: ReRateRecord[] = [];
  const pipelineLogs: PipelineLog[] = [];
  const quizSessions: QuizSession[] = [];
  const lastVariantByRule: Record<string, number> = {};

  let runningBalance = unit * 25;
  const skills =
    goal.skillTags.length >= 4
      ? goal.skillTags
      : ['AWS', 'Linux', 'Terraform/IaC', 'Docker/Containers'];

  let idSeq = 1;
  const nextId = (prefix: string) => `demo-${prefix}-${idSeq++}`;

  const pickTopic = (skill: string, idx: number) => {
    const bank = DEMO_TOPICS_BY_SKILL[skill];
    if (bank && bank.length > 0) return bank[idx % bank.length];
    return `${skill} architecture concept ${idx + 1}`;
  };

  for (let offset = DEMO_DAYS_COUNT; offset >= 1; offset -= 1) {
    const date = addDays(today, -offset);
    const dayIndex = DEMO_DAYS_COUNT - offset; // 0..44 (44 = yesterday)

    // ==================== MONEY DAY (unchanged) ====================
    const incomes: IncomeEntry[] = [];
    const expenses: ExpenseEntry[] = [];
    let isNoSpend = false;
    let unknownAmount: number | null = null;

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

    // ==================== CAREER DAY (Mixed v1: 0..17, v2: 18..44) ====================
    const isRest = dayIndex === 11 || dayIndex === 26 || dayIndex === 42;
    const isTwoRedsSecond = dayIndex === 13 || dayIndex === 41;
    const isRedAfterStreak =
      dayIndex === 3 || dayIndex === 12 || dayIndex === 21 || dayIndex === 40;
    const isNoPipelineRun =
      dayIndex === 14 || dayIndex === 15 || dayIndex === 16 || dayIndex === 17;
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
        scoringVersion: dayIndex >= V2_START_DAY_INDEX ? 2 : 1,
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
        tomorrowTask:
          committedTaskText ?? 'Deploy Terraform VPC module with 2 private subnets',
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

    // ---------- LEGACY V1 DAYS (indices 0..17) ----------
    if (dayIndex < V2_START_DAY_INDEX) {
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

      const careerDay: GoalDay = {
        date,
        goalId: goal.id,
        scoringVersion: 1,
        activities,
        pipelineActions,
        committedTaskText,
        committedTaskDone,
        proofLinks,
        proofNote: isWeakDay ? '' : `Verified ${primarySkill} deployment output`,
        artifactTypes: [...artifactTypes],
        tomorrowTask: `Ship ${secondarySkill} hands-on lab and push clean Terraform state to GitHub`,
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
      continue;
    }

    // ---------- V2 UNDERSTANDING LOG DAYS (indices 18..44) ----------
    const targetMinutes = Math.max(60, Math.round(goal.dailyTargetHours * 60));
    const entries: LearningEntry[] = [];
    const focusTopics: FocusTopic[] = [];

    if (dayIndex === 40) {
      // Crafted gate-held day (high learningGrade held at 74 by >= 25% weak share)
      const weakTopic = 'KMS envelope encryption';
      entries.push(
        {
          id: `demo-v2-${date}-1`,
          skillTag: primarySkill,
          topic: pickTopic(primarySkill, dayIndex),
          topicKey: normalizeTopicKey(pickTopic(primarySkill, dayIndex)),
          rating: 5,
          minutes: Math.round(targetMinutes * 0.8),
          explanation:
            'Explained end-to-end architecture, routing rules, and failure recovery from memory cleanly.',
          proofLink: `https://github.com/example/cloud-portfolio/commit/demo-v2-${dayIndex}`,
        },
        {
          id: `demo-v2-${date}-2`,
          skillTag: 'Cloud Security',
          topic: weakTopic,
          topicKey: normalizeTopicKey(weakTopic),
          rating: 2,
          minutes: Math.round(targetMinutes * 0.35),
          unclearText:
            'How the data key is decrypted locally without sending plaintext to KMS',
        }
      );
    } else if (dayIndex === 28) {
      // Opens a question that resolves 2 days later on dayIndex 30
      const resolveLaterTopic = 'CIDR subnet calculation';
      entries.push({
        id: `demo-v2-${date}-1`,
        skillTag: 'Networking',
        topic: resolveLaterTopic,
        topicKey: normalizeTopicKey(resolveLaterTopic),
        rating: 2,
        minutes: Math.round(targetMinutes * 0.5),
        unclearText:
          'Calculating host mask boundaries cleanly for /26 and /27 subnets',
      });
    } else if (dayIndex === 30) {
      // Resolves the day-28 open question + hits green
      const resolvedTopic = 'CIDR subnet calculation';
      entries.push(
        {
          id: `demo-v2-${date}-1`,
          skillTag: 'Networking',
          topic: resolvedTopic,
          topicKey: normalizeTopicKey(resolvedTopic),
          rating: 4,
          minutes: Math.round(targetMinutes * 0.6),
          explanation:
            'Split a /24 network into four /26 subnets by stepping block sizes of 64 addresses.',
        },
        {
          id: `demo-v2-${date}-2`,
          skillTag: secondarySkill,
          topic: pickTopic(secondarySkill, dayIndex),
          topicKey: normalizeTopicKey(pickTopic(secondarySkill, dayIndex)),
          rating: 5,
          minutes: Math.round(targetMinutes * 0.45),
          explanation:
            'Built and verified the service configuration from scratch without checking reference docs.',
          proofNote: 'Verified output in local sandbox with passing checks',
        }
      );
    } else if (isWeakDay) {
      // Clean red day (below 75)
      const topic = pickTopic(primarySkill, dayIndex);
      entries.push({
        id: `demo-v2-${date}-1`,
        skillTag: primarySkill,
        topic,
        topicKey: normalizeTopicKey(topic),
        rating: 2,
        minutes: Math.round(targetMinutes * 0.5),
        unclearText: `How ${topic} behaves under failover and timeout conditions`,
      });
    } else {
      // Strong green day (effective 4 and 5)
      const topic1 =
        dayIndex === 42
          ? 'VPC route tables and NAT'
          : pickTopic(primarySkill, dayIndex);
      const topic2 = pickTopic(secondarySkill, dayIndex + 1);
      entries.push(
        {
          id: `demo-v2-${date}-1`,
          skillTag: primarySkill,
          topic: topic1,
          topicKey: normalizeTopicKey(topic1),
          rating: 5,
          minutes: Math.round(targetMinutes * 0.55),
          explanation:
            'Built the configuration from scratch and explained every component and trade-off clearly.',
          proofLink: `https://github.com/example/cloud-portfolio/commit/demo-v2-${dayIndex}`,
        },
        {
          id: `demo-v2-${date}-2`,
          skillTag: secondarySkill,
          topic: topic2,
          topicKey: normalizeTopicKey(topic2),
          rating: 4,
          minutes: Math.round(targetMinutes * 0.45),
          explanation:
            'Walked through the full workflow from memory and identified two common edge cases.',
        }
      );
    }

    if (dayIndex === DEMO_DAYS_COUNT - 1) {
      focusTopics.push({
        id: nextId('focus'),
        skillTag: 'Cloud Security',
        topic: 'KMS envelope encryption',
        topicKey: normalizeTopicKey('KMS envelope encryption'),
      });
    }

    const v2Eval = evaluateUnderstandingDay({
      entries,
      dailyTargetHours: goal.dailyTargetHours,
      guardMode: 'standard',
    });

    const tomorrowTask =
      dayIndex === DEMO_DAYS_COUNT - 1
        ? 'Walk through KMS envelope encryption diagram and explain data-key caching without notes'
        : `Revisit ${secondarySkill} fundamentals and test recall from memory`;

    const careerDay: GoalDay = {
      date,
      goalId: goal.id,
      scoringVersion: 2,
      entries: v2Eval.entries,
      learningGrade: v2Eval.learningGrade,
      finalScore: v2Eval.finalScore,
      qualityMinutes: v2Eval.qualityMinutes,
      gate: v2Eval.gate,
      focusTopics,
      sealed: true,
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
      tomorrowTask,
      score: v2Eval.finalScore,
      breakdown: {
        execution: 0,
        skillDepth: 0,
        pipeline: 0,
        specificity: 0,
        reasons: {
          execution: `Understanding Log v2: ${v2Eval.qualityMinutes}m quality time.`,
          skillDepth: `Learning grade ${v2Eval.learningGrade}/100.`,
          pipeline: 'Tracked weekly independently.',
          specificity: v2Eval.gate.held ? v2Eval.gate.reasons[0] : 'Understanding gate passed.',
        },
        missedPoints: [],
      },
      result: v2Eval.result,
      lateEntry: false,
      advice: null,
      demo: true,
    };

    // Reconcile open questions & schedule re-rates deterministically
    const oqRes = reconcileOpenQuestionsForDay({
      goalId: goal.id,
      date,
      entries: v2Eval.entries,
      existingQuestions: openQuestions,
      makeId: () => nextId('oq'),
      demo: true,
    });
    const oqMap = new Map(openQuestions.map((q) => [q.id, q]));
    for (const q of oqRes.toUpsert) oqMap.set(q.id, { ...q, demo: true });
    openQuestions = Array.from(oqMap.values());

    const rrRes = scheduleReRatesForDay({
      goalId: goal.id,
      date,
      entries: v2Eval.entries,
      existingReRates: reRates,
      makeId: () => nextId('rr'),
      demo: true,
    });
    const rrMap = new Map(reRates.map((r) => [r.id, r]));
    for (const r of rrRes.toUpsert) rrMap.set(r.id, { ...r, demo: true });
    reRates = Array.from(rrMap.values());

    // Complete historical re-rates that came due well before today (leave checks due near today open!)
    const cutoffCompleteDate = addDays(today, -3);
    for (let i = 0; i < reRates.length; i += 1) {
      const r = reRates[i];
      if (r.status === 'due' && r.dueDate <= date && r.dueDate <= cutoffCompleteDate) {
        const answer = i % 5 === 0 ? 'mostly' : 'yes';
        const applied = applyReRateAnswer({
          record: r,
          answer,
          today: r.dueDate,
          existingQuestions: openQuestions,
          makeId: () => nextId('oq'),
        });
        reRates[i] = { ...applied.updatedReRate, demo: true };
      }
    }

    // Add realistic pipelineLogs on non-weak v2 days
    if (!isWeakDay && dayIndex % 2 === 0) {
      pipelineLogs.push({
        id: nextId('pl'),
        date,
        type: 'applications',
        count: 1,
        demo: true,
      });
    }
    if (!isWeakDay && dayIndex % 3 === 0) {
      pipelineLogs.push({
        id: nextId('pl'),
        date,
        type: 'outreach',
        count: 1,
        demo: true,
      });
    }
    if (!isWeakDay && dayIndex % 5 === 0) {
      pipelineLogs.push({
        id: nextId('pl'),
        date,
        type: 'githubPublish',
        count: 1,
        demo: true,
      });
    }

    const careerAdvice = adviceForDay(
      {
        feature: 'career',
        day: careerDay,
        goal,
        allGoalDays: goalDays,
        restTokensPerWeek,
        openQuestions,
        reRates,
        pipelineLogs,
      },
      { lastVariantByRule }
    );
    lastVariantByRule[careerAdvice.ruleId] = careerAdvice.variantIndex;
    careerDay.advice = careerAdvice;

    // ---------- V3 AI QUIZ DEMO EXAMPLES (indices 36=pending, 37=unavailable, 38=disputed, 43=graded green) ----------
    if (dayIndex === 36 || dayIndex === 37 || dayIndex === 38 || dayIndex === 43) {
      const sessionId = `demo-quiz-${date}`;
      const primaryEntry = v2Eval.entries[0];
      const topicKey = primaryEntry?.topicKey ?? 'vpc route tables and nat';
      const topicName = primaryEntry?.topic ?? 'VPC route tables and NAT';
      const skillName = primaryEntry?.skillTag ?? 'AWS';

      const makeDemoQuestions = (): QuizQuestion[] => [
        {
          id: `${sessionId}-q1`,
          topicKey,
          topic: topicName,
          skillTag: skillName,
          angle: 'failure_scenario',
          type: 'scenario',
          text: `In a production setup using ${topicName}, a private workload loses outbound connectivity after a route change. How would you isolate the root cause?`,
          modelAnswer: `Check the subnet route table default route, verify the NAT gateway lives in a public subnet with an internet gateway route, and inspect NACL return traffic rules.`,
          rubric: [
            { point: 'Verify subnet route table 0.0.0.0/0 target', weight: 1 },
            { point: 'Confirm NAT placement in public subnet with IGW', weight: 1 },
            { point: 'Check stateless NACL ephemeral return ports', weight: 1 },
          ],
          commonMistake: 'Confusing security group statefulness with stateless NACL rules.',
        },
        {
          id: `${sessionId}-q2`,
          topicKey,
          topic: topicName,
          skillTag: skillName,
          angle: 'cost_vs_performance',
          type: 'tradeoff',
          text: `When scaling ${topicName} across three Availability Zones, what cost versus resilience tradeoff should guide your design?`,
          modelAnswer: `Deploying one gateway per AZ avoids cross-AZ data transfer fees and removes single-AZ blast radius, at the cost of higher fixed hourly charges.`,
          rubric: [
            { point: 'Identifies single-AZ failure blast radius', weight: 1 },
            { point: 'Notes cross-AZ data transfer cost', weight: 1 },
            { point: 'Balances hourly fixed cost against resilience', weight: 1 },
          ],
          commonMistake: 'Sharing one gateway across AZs without accounting for cross-AZ transfer costs.',
        },
        {
          id: `${sessionId}-q3`,
          topicKey,
          topic: topicName,
          skillTag: skillName,
          angle: 'security_implication',
          type: 'scenario',
          text: `Why does ${topicName} reduce inbound exposure compared with assigning public IPs to backend instances, and what residual risk remains?`,
          modelAnswer: `It blocks unsolicited inbound internet connections while permitting outbound calls, though compromised workloads can still exfiltrate data unless egress is filtered.`,
          rubric: [
            { point: 'Blocks unsolicited inbound connections', weight: 1 },
            { point: 'Allows stateful outbound connectivity', weight: 1 },
            { point: 'Recognizes outbound exfiltration risk', weight: 1 },
          ],
          commonMistake: 'Assuming private subnets automatically prevent data exfiltration.',
        },
        {
          id: `${sessionId}-q4`,
          topicKey,
          topic: topicName,
          skillTag: skillName,
          angle: 'troubleshooting',
          type: 'scenario',
          text: `How can you tell from flow logs whether a timeout in ${topicName} is caused by a security group or a missing return route?`,
          modelAnswer: `REJECT records point to security groups or NACLs, while ACCEPT outbound with no inbound response indicates asymmetric or missing return routing.`,
          rubric: [
            { point: 'Maps REJECT to SG or NACL', weight: 1 },
            { point: 'Maps ACCEPT without return traffic to routing', weight: 1 },
            { point: 'Checks both ingress and egress entries', weight: 1 },
          ],
          commonMistake: 'Looking only at outbound ACCEPT entries and missing the return path.',
        },
      ];

      if (dayIndex === 36) {
        // Pending AI check demo example
        const demoQuestions = makeDemoQuestions();
        const futureDeadline = `${addDays(today, 2)}T00:00:00.000Z`;
        const pendingSession: QuizSession = {
          id: sessionId,
          date,
          goalId: goal.id,
          status: 'answering',
          startedAt: `${date}T19:30:00.000Z`,
          deadlineAt: futureDeadline,
          updatedAt: `${date}T19:32:00.000Z`,
          generationAttempts: 1,
          model: 'gemini-3.5-flash-lite',
          promptVersion: APP_CONFIG.aiQuiz.promptVersion,
          questions: demoQuestions,
          answers: {
            [demoQuestions[0].id]: {
              questionId: demoQuestions[0].id,
              answer: 'Check route table target and NAT gateway subnet association.',
              dontKnow: false,
              updatedAt: `${date}T19:32:00.000Z`,
            },
          },
          grades: [],
          topicSummaries: {},
          disputes: [],
          demo: true,
        };
        quizSessions.push(pendingSession);
        careerDay.scoringVersion = 3;
        careerDay.result = 'pendingQuiz';
        careerDay.score = 0;
        careerDay.finalScore = undefined;
        careerDay.selfGrade = v2Eval.learningGrade;
        careerDay.quizPercent = null;
        careerDay.quizSessionId = sessionId;
        careerDay.pendingDeadlineAt = futureDeadline;
        careerDay.weights = { ...APP_CONFIG.aiQuiz.weights };
        careerDay.model = 'gemini-3.5-flash-lite';
        careerDay.promptVersion = APP_CONFIG.aiQuiz.promptVersion;
      } else if (dayIndex === 37) {
        // Unavailable AI check fallback example (capped at 74)
        const v3Unavailable = evaluateQuizDayV3({
          entries,
          dailyTargetHours: goal.dailyTargetHours,
          guardMode: 'standard',
          aiStatus: 'unavailable',
          overallNote: 'AI check unavailable',
          promptVersion: APP_CONFIG.aiQuiz.promptVersion,
        });
        const unavailableSession: QuizSession = {
          id: sessionId,
          date,
          goalId: goal.id,
          status: 'unavailable',
          startedAt: `${date}T21:00:00.000Z`,
          deadlineAt: `${addDays(date, 1)}T00:00:00.000Z`,
          updatedAt: `${addDays(date, 1)}T00:00:05.000Z`,
          generationAttempts: 2,
          lastError: 'AI check unavailable',
          model: null,
          promptVersion: APP_CONFIG.aiQuiz.promptVersion,
          questions: [],
          answers: {},
          grades: [],
          topicSummaries: {},
          overallNote: 'AI check unavailable',
          disputes: [],
          demo: true,
        };
        quizSessions.push(unavailableSession);
        careerDay.scoringVersion = 3;
        careerDay.selfGrade = v3Unavailable.selfGrade;
        careerDay.quizPercent = null;
        careerDay.perTopic = v3Unavailable.perTopic;
        careerDay.score = v3Unavailable.finalScore;
        careerDay.finalScore = v3Unavailable.finalScore;
        careerDay.result = v3Unavailable.result;
        careerDay.aiStatus = 'unavailable';
        careerDay.aiNote = 'AI check unavailable';
        careerDay.weights = v3Unavailable.weights;
        careerDay.quizSessionId = sessionId;
        careerDay.promptVersion = APP_CONFIG.aiQuiz.promptVersion;
        careerDay.advice = adviceForDay(
          {
            feature: 'career',
            day: careerDay,
            goal,
            allGoalDays: goalDays,
            restTokensPerWeek,
            openQuestions,
            reRates,
            pipelineLogs,
          },
          { lastVariantByRule }
        );
      } else {
        // Graded v3 day (dayIndex 38 includes 1 disputed question; dayIndex 43 is clean high-scoring green)
        const demoQuestions = makeDemoQuestions();
        const isDisputedDay = dayIndex === 38;
        const grades: QuizQuestionGrade[] = demoQuestions.map((q, idx) => ({
          questionId: q.id,
          topicKey: q.topicKey,
          score: (isDisputedDay && idx === 3 ? 1 : idx === 2 ? 2 : 3) as 0 | 1 | 2 | 3,
          keyPointsHit: q.rubric.slice(0, idx === 2 ? 2 : 3).map((r) => r.point),
          keyPointsMissed: idx === 2 ? [q.rubric[2].point] : [],
          misconception: null,
          feedback:
            idx === 2
              ? 'Solid core explanation covering inbound isolation and stateful egress. Mention outbound exfiltration controls to complete the security model.'
              : 'Clear, accurate reasoning across all key points.',
          improveHint:
            idx === 2
              ? 'Include egress filtering or VPC endpoints when discussing private-subnet security.'
              : 'Keep tying design choices back to blast radius and observability.',
          disputeLikely: isDisputedDay && idx === 3,
        }));
        const disputes: QuizDisputeRecord[] = isDisputedDay
          ? [
              {
                questionId: demoQuestions[3].id,
                reason: 'Alternative flow-log interpretation valid per AWS docs',
                disputedAt: `${date}T20:15:00.000Z`,
              },
            ]
          : [];
        const overallNote = `Strong closed-book check on ${topicName}. Review egress filtering tomorrow before your next lab.`;
        const v3Eval = evaluateQuizDayV3({
          entries,
          dailyTargetHours: goal.dailyTargetHours,
          guardMode: 'standard',
          questions: demoQuestions,
          grades,
          disputes,
          aiStatus: 'graded',
          topicSummaries: {
            [topicKey]: `Demonstrated solid operational command of ${topicName} across failure and tradeoff scenarios.`,
          },
          overallNote,
          model: 'gemini-3.5-flash-lite',
          promptVersion: APP_CONFIG.aiQuiz.promptVersion,
        });

        const gradedSession: QuizSession = {
          id: sessionId,
          date,
          goalId: goal.id,
          status: 'done',
          startedAt: `${date}T19:45:00.000Z`,
          deadlineAt: `${addDays(date, 1)}T00:00:00.000Z`,
          updatedAt: `${date}T20:10:00.000Z`,
          submittedAt: `${date}T20:08:00.000Z`,
          gradedAt: `${date}T20:10:00.000Z`,
          generationAttempts: 1,
          model: 'gemini-3.5-flash-lite',
          promptVersion: APP_CONFIG.aiQuiz.promptVersion,
          questions: demoQuestions,
          answers: Object.fromEntries(
            demoQuestions.map((q) => [
              q.id,
              {
                questionId: q.id,
                answer: q.modelAnswer,
                dontKnow: false,
                updatedAt: `${date}T20:05:00.000Z`,
              },
            ])
          ),
          grades,
          topicSummaries: {
            [topicKey]: `Demonstrated solid operational command of ${topicName} across failure and tradeoff scenarios.`,
          },
          overallNote,
          disputes,
          demo: true,
        };
        quizSessions.push(gradedSession);
        careerDay.scoringVersion = 3;
        careerDay.selfGrade = v3Eval.selfGrade;
        careerDay.quizPercent = v3Eval.quizPercent;
        careerDay.perTopic = v3Eval.perTopic;
        careerDay.score = v3Eval.finalScore;
        careerDay.finalScore = v3Eval.finalScore;
        careerDay.result = v3Eval.result;
        careerDay.gate = v3Eval.gate;
        careerDay.aiStatus = 'graded';
        careerDay.aiNote = overallNote;
        careerDay.weights = v3Eval.weights;
        careerDay.model = 'gemini-3.5-flash-lite';
        careerDay.promptVersion = APP_CONFIG.aiQuiz.promptVersion;
        careerDay.quizSessionId = sessionId;
        careerDay.advice = adviceForDay(
          {
            feature: 'career',
            day: careerDay,
            goal,
            allGoalDays: goalDays,
            restTokensPerWeek,
            openQuestions,
            reRates,
            pipelineLogs,
          },
          { lastVariantByRule }
        );
      }
    }

    goalDays.push(careerDay);
  }

  // Ensure at least one due recall check exists on `today` for immediate demo inspection
  const hasDueToday = reRates.some((r) => r.status === 'due' && r.dueDate <= today);
  if (!hasDueToday) {
    reRates.push({
      id: nextId('rr'),
      goalId: goal.id,
      skillTag: skills[0],
      topic: pickTopic(skills[0], 0),
      topicKey: normalizeTopicKey(pickTopic(skills[0], 0)),
      entryId: `demo-v2-${addDays(today, -3)}-1`,
      originalRating: 4,
      intervalDays: 3,
      createdDate: addDays(today, -3),
      dueDate: today,
      status: 'due',
      answer: null,
      doneDate: null,
      demo: true,
    });
  }

  return { moneyDays, goalDays, openQuestions, reRates, pipelineLogs, quizSessions };
}
