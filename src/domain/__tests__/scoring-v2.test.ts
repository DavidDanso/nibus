import { describe, expect, it } from 'vitest';
import {
  buildGetUnstuckPrompt,
  computeSkillMastery,
  evaluateEntryRating,
  evaluateUnderstandingDay,
  normalizeTopicKey,
  parseDurationMinutes,
  validateSealedRevision,
} from '../scoring-v2';
import {
  applyReRateAnswer,
  computeBankedTopics,
  computeCalibrationStats,
  computeWeeklyPipelineProgress,
  isOpenQuestionStuck,
  reconcileOpenQuestionsForDay,
  scheduleReRatesForDay,
  selectNextMove,
} from '../learning';
import type {
  GoalDay,
  LearningEntry,
  OpenQuestion,
  PipelineLog,
  ReRateRecord,
  UnderstandingRating,
} from '../types';

const EXPLANATION_8_WORDS =
  'A route table directs subnet packets to an internet gateway cleanly.';
const UNCLEAR_4_WORDS = 'Route propagation order is unclear';

function makeEntry(
  overrides: Partial<LearningEntry> & {
    id: string;
    topic: string;
    rating: UnderstandingRating;
    minutes: number;
  }
): LearningEntry {
  return {
    skillTag: 'AWS',
    topicKey: normalizeTopicKey(overrides.topic),
    ...overrides,
  };
}

describe('domain/scoring-v2 — Understanding Log formulas, 8 canonical fixtures & gate boundaries', () => {
  it('passes all 8 canonical fixtures with a 180-minute (3h) daily target', () => {
    const targetHours = 3; // 180 minutes

    // Fixture (1): 170m rated 4 with explanation + 40m rated 2 (focus-linked) + 20m rated 1
    // -> learningGrade 90, held at 74 red
    const f1 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f1-a',
          topic: 'VPC Subnets',
          rating: 4,
          minutes: 170,
          explanation: EXPLANATION_8_WORDS,
        }),
        makeEntry({
          id: 'f1-b',
          topic: 'IAM AssumeRole',
          rating: 2,
          minutes: 40,
          unclearText: UNCLEAR_4_WORDS,
          focusTopicId: 'focus-iam',
        }),
        makeEntry({
          id: 'f1-c',
          topic: 'Transit Gateway',
          rating: 1,
          minutes: 20,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(f1.learningGrade).toBe(90);
    expect(f1.gate.held).toBe(true);
    expect(f1.finalScore).toBe(74);
    expect(f1.result).toBe('red');

    // Fixture (2): 150m rated 4 with explanation -> 75 green
    const f2 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f2-a',
          topic: 'Docker Multi-stage',
          rating: 4,
          minutes: 150,
          explanation: EXPLANATION_8_WORDS,
        }),
      ],
    });
    expect(f2.learningGrade).toBe(75);
    expect(f2.gate.held).toBe(false);
    expect(f2.finalScore).toBe(75);
    expect(f2.result).toBe('green');

    // Fixture (3): 149m rated 4 with explanation -> 74.5 floored to 74 red
    const f3 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f3-a',
          topic: 'Terraform State Locking',
          rating: 4,
          minutes: 149,
          explanation: EXPLANATION_8_WORDS,
        }),
      ],
    });
    expect(f3.learningGrade).toBe(74);
    expect(f3.finalScore).toBe(74);
    expect(f3.result).toBe('red');

    // Fixture (4): 120m rated 5 with proof -> 66 red (floor(66.666) = 66)
    const f4 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f4-a',
          topic: 'ECS Fargate Deploy',
          rating: 5,
          minutes: 120,
          explanation: EXPLANATION_8_WORDS,
          proofLink: 'https://github.com/example/ecs-lab',
        }),
      ],
    });
    expect(f4.learningGrade).toBe(66);
    expect(f4.finalScore).toBe(66);
    expect(f4.result).toBe('red');

    // Fixture (5): 180m rated 5 with proof -> 100 green
    const f5 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f5-a',
          topic: 'Terraform VPC Module',
          rating: 5,
          minutes: 180,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed staging VPC with zero drift',
        }),
      ],
    });
    expect(f5.learningGrade).toBe(100);
    expect(f5.finalScore).toBe(100);
    expect(f5.result).toBe('green');

    // Fixture (6): 150m rated 4 WITHOUT explanation -> counts as 3 -> 50 red
    const f6 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f6-a',
          topic: 'Linux systemd',
          rating: 4,
          minutes: 150,
          explanation: 'too short',
        }),
      ],
    });
    expect(f6.entries[0].effectiveRating).toBe(3);
    expect(f6.entries[0].downgradeReason).toContain('Counts as a 3');
    expect(f6.learningGrade).toBe(50);
    expect(f6.finalScore).toBe(50);
    expect(f6.result).toBe('red');

    // Fixture (7): 240m rated 3 -> 80 green
    const f7 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f7-a',
          topic: 'DNS Resolution',
          rating: 3,
          minutes: 240,
        }),
      ],
    });
    expect(f7.learningGrade).toBe(80);
    expect(f7.finalScore).toBe(80);
    expect(f7.result).toBe('green');

    // Fixture (8): 200m all rated 1 or 2 -> red
    const f8 = evaluateUnderstandingDay({
      dailyTargetHours: targetHours,
      entries: [
        makeEntry({
          id: 'f8-a',
          topic: 'BGP Peering',
          rating: 2,
          minutes: 120,
          unclearText: UNCLEAR_4_WORDS,
        }),
        makeEntry({
          id: 'f8-b',
          topic: 'KMS Grants',
          rating: 1,
          minutes: 80,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(f8.gate.held).toBe(true);
    expect(f8.result).toBe('red');
    expect(f8.finalScore).toBeLessThan(75);
  });

  it('enforces effective rating downgrade cascade for 5 -> 4 (no proof) and 5 -> 3 (no explanation)', () => {
    const r5NoProof = evaluateEntryRating(
      makeEntry({
        id: 'e1',
        topic: 'IAM Policies',
        rating: 5,
        minutes: 60,
        explanation: EXPLANATION_8_WORDS,
      })
    );
    expect(r5NoProof.effectiveRating).toBe(4);
    expect(r5NoProof.downgradeReason).toContain('Counts as a 4');
    expect(r5NoProof.countedSharePercent).toBe(90);

    const r5NoExplain = evaluateEntryRating(
      makeEntry({
        id: 'e2',
        topic: 'IAM Policies',
        rating: 5,
        minutes: 60,
        proofLink: 'https://github.com/example/iam',
      })
    );
    expect(r5NoExplain.effectiveRating).toBe(3);
    expect(r5NoExplain.downgradeReason).toContain('Counts as a 3');
    expect(r5NoExplain.countedSharePercent).toBe(60);
  });

  it('enforces exact 25% standard gate boundary (45/180 holds, 44/180 does not) and strict 30m rule', () => {
    // Exactly 45m of 180m = 25.0% -> standard gate HOLDS
    const exact25 = evaluateUnderstandingDay({
      dailyTargetHours: 2, // 120m target so grade > 75
      guardMode: 'standard',
      entries: [
        makeEntry({
          id: 'a',
          topic: 'ECS Services',
          rating: 5,
          minutes: 135,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed service',
        }),
        makeEntry({
          id: 'b',
          topic: 'NAT Gateway',
          rating: 2,
          minutes: 45,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(exact25.gate.held).toBe(true);
    expect(exact25.finalScore).toBe(74);

    // 44m of 180m = 24.44% -> standard gate DOES NOT HOLD
    const under25 = evaluateUnderstandingDay({
      dailyTargetHours: 2,
      guardMode: 'standard',
      entries: [
        makeEntry({
          id: 'a',
          topic: 'ECS Services',
          rating: 5,
          minutes: 136,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed service',
        }),
        makeEntry({
          id: 'b',
          topic: 'NAT Gateway',
          rating: 2,
          minutes: 44,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(under25.gate.held).toBe(false);
    expect(under25.finalScore).toBe(100);
    expect(under25.result).toBe('green');

    // Same 44m under STRICT mode (>= 30m weak entry) -> HOLDS
    const strictHeld = evaluateUnderstandingDay({
      dailyTargetHours: 2,
      guardMode: 'strict',
      entries: [
        makeEntry({
          id: 'a',
          topic: 'ECS Services',
          rating: 5,
          minutes: 136,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed service',
        }),
        makeEntry({
          id: 'b',
          topic: 'NAT Gateway',
          rating: 2,
          minutes: 30,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(strictHeld.gate.held).toBe(true);
    expect(strictHeld.finalScore).toBe(74);

    // 29m weak entry (< 30m and < 25%) under STRICT mode -> DOES NOT HOLD
    const strictClear = evaluateUnderstandingDay({
      dailyTargetHours: 2,
      guardMode: 'strict',
      entries: [
        makeEntry({
          id: 'a',
          topic: 'ECS Services',
          rating: 5,
          minutes: 151,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed service',
        }),
        makeEntry({
          id: 'b',
          topic: 'NAT Gateway',
          rating: 2,
          minutes: 29,
          unclearText: UNCLEAR_4_WORDS,
        }),
      ],
    });
    expect(strictClear.gate.held).toBe(false);
    expect(strictClear.result).toBe('green');

    // Focus-linked weak entry (even 10m out of 180m) holds in standard mode
    const focusHeld = evaluateUnderstandingDay({
      dailyTargetHours: 2,
      guardMode: 'standard',
      entries: [
        makeEntry({
          id: 'a',
          topic: 'ECS Services',
          rating: 5,
          minutes: 170,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Deployed service',
        }),
        makeEntry({
          id: 'b',
          topic: 'IAM Role Trust',
          rating: 2,
          minutes: 10,
          unclearText: UNCLEAR_4_WORDS,
          focusTopicId: 'focus-1',
        }),
      ],
    });
    expect(focusHeld.gate.held).toBe(true);
    expect(focusHeld.finalScore).toBe(74);
  });

  it('normalizes topic keys, parses durations ("1h 30"), computes mastery, and enforces sealing rules', () => {
    expect(normalizeTopicKey('  AWS: VPC / Subnets!!  ')).toBe('aws vpc subnets');
    expect(parseDurationMinutes('45')).toBe(45);
    expect(parseDurationMinutes('1h 30')).toBe(90);
    expect(parseDurationMinutes('1h30m')).toBe(90);
    expect(parseDurationMinutes('2h')).toBe(120);
    expect(parseDurationMinutes('1:15')).toBe(75);
    expect(parseDurationMinutes('abc')).toBeNull();

    const prompt = buildGetUnstuckPrompt('VPC Peering', 'CIDR overlap rules');
    expect(prompt).toContain('VPC Peering');
    expect(prompt).toContain('CIDR overlap rules');
    expect(prompt).toContain('5 short questions');

    const prev: LearningEntry[] = [
      makeEntry({ id: 'e1', topic: 'VPC', rating: 4, minutes: 90, explanation: EXPLANATION_8_WORDS }),
      makeEntry({ id: 'e2', topic: 'IAM', rating: 3, minutes: 60 }),
    ];

    // Allowed: lower rating, lower minutes, or delete an entry
    expect(
      validateSealedRevision(prev, [
        { ...prev[0], rating: 3, minutes: 60 },
      ])
    ).toEqual({ ok: true });

    // Blocked: raising rating
    expect(
      validateSealedRevision(prev, [
        { ...prev[0], rating: 5 },
        prev[1],
      ]).ok
    ).toBe(false);

    // Blocked: raising minutes
    expect(
      validateSealedRevision(prev, [
        { ...prev[0], minutes: 95 },
        prev[1],
      ]).ok
    ).toBe(false);

    // Blocked: adding a new entry
    expect(
      validateSealedRevision(prev, [
        ...prev,
        makeEntry({ id: 'e3', topic: 'S3', rating: 3, minutes: 30 }),
      ]).ok
    ).toBe(false);

    // Recency-weighted mastery: older rating 1 (weight 1), newer rating 5 (weight 2)
    // avg = (1*1 + 5*2)/3 = 11/3 = 3.666 -> (2.666/4)*100 = 67%
    const mockDays: GoalDay[] = [
      {
        date: '2026-12-01',
        goalId: 'g1',
        activities: [],
        pipelineActions: { applications: 0, cvUpdate: false, githubPublish: false, outreach: 0, interviewPrep: false, contentPost: false },
        committedTaskText: null,
        committedTaskDone: null,
        proofLinks: [],
        proofNote: '',
        artifactTypes: [],
        tomorrowTask: '',
        score: 40,
        breakdown: { execution: 0, skillDepth: 0, pipeline: 0, specificity: 0, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: [] },
        result: 'red',
        lateEntry: false,
        advice: null,
        scoringVersion: 2,
        entries: [
          {
            ...makeEntry({ id: 'a', skillTag: 'AWS', topic: 'IAM', rating: 1, minutes: 30 }),
            effectiveRating: 1,
            downgradeReason: null,
            countedSharePercent: 0,
            qualityMinutes: 0,
          },
        ],
      },
      {
        date: '2026-12-03',
        goalId: 'g1',
        activities: [],
        pipelineActions: { applications: 0, cvUpdate: false, githubPublish: false, outreach: 0, interviewPrep: false, contentPost: false },
        committedTaskText: null,
        committedTaskDone: null,
        proofLinks: [],
        proofNote: '',
        artifactTypes: [],
        tomorrowTask: '',
        score: 100,
        breakdown: { execution: 0, skillDepth: 0, pipeline: 0, specificity: 0, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: [] },
        result: 'green',
        lateEntry: false,
        advice: null,
        scoringVersion: 2,
        entries: [
          {
            ...makeEntry({ id: 'b', skillTag: 'AWS', topic: 'VPC', rating: 5, minutes: 180 }),
            effectiveRating: 5,
            downgradeReason: null,
            countedSharePercent: 100,
            qualityMinutes: 180,
          },
        ],
      },
    ];
    const mastery = computeSkillMastery(mockDays, 'AWS', '2026-12-08');
    expect(mastery.masteryPercent).toBe(67);
    expect(mastery.daysSinceStudied).toBe(5);
    expect(mastery.needsAttention).toBe(true); // untouched >= 5 days
  });
});

describe('domain/learning — open questions, 3/10-day re-rates, calibration & weekly job-hunt targets', () => {
  it('manages the Open Question lifecycle: create on <=2, update duplicate topicKey, stuck at 3+ days, auto-resolve on >=3', () => {
    const day1Eval = evaluateUnderstandingDay({
      dailyTargetHours: 3,
      entries: [
        makeEntry({
          id: 'e1',
          topic: 'VPC Peering',
          rating: 2,
          minutes: 45,
          unclearText: 'Route table propagation is unclear',
        }),
      ],
    });

    const step1 = reconcileOpenQuestionsForDay({
      goalId: 'g1',
      date: '2026-12-01',
      entries: day1Eval.entries,
      existingQuestions: [],
      makeId: () => 'oq-1',
    });
    expect(step1.createdOrUpdated).toHaveLength(1);
    expect(step1.createdOrUpdated[0]).toMatchObject({
      id: 'oq-1',
      topicKey: 'vpc peering',
      status: 'open',
      createdDate: '2026-12-01',
    });

    // Not stuck at 2 days, stuck at 3 days
    expect(isOpenQuestionStuck(step1.createdOrUpdated[0], '2026-12-03')).toBe(false);
    expect(isOpenQuestionStuck(step1.createdOrUpdated[0], '2026-12-04')).toBe(true);

    // Same topicKey rated 1 again updates existing open question rather than duplicating
    const day2Eval = evaluateUnderstandingDay({
      dailyTargetHours: 3,
      entries: [
        makeEntry({
          id: 'e2',
          topic: 'VPC Peering!',
          rating: 1,
          minutes: 30,
          unclearText: 'CIDR conflict handling is unclear',
        }),
      ],
    });
    const step2 = reconcileOpenQuestionsForDay({
      goalId: 'g1',
      date: '2026-12-02',
      entries: day2Eval.entries,
      existingQuestions: step1.toUpsert,
      makeId: () => 'oq-2',
    });
    expect(step2.toUpsert).toHaveLength(1);
    expect(step2.toUpsert[0].id).toBe('oq-1');
    expect(step2.toUpsert[0].text).toBe('CIDR conflict handling is unclear');

    // Rated 3 on a later day auto-resolves it
    const day3Eval = evaluateUnderstandingDay({
      dailyTargetHours: 3,
      entries: [
        makeEntry({
          id: 'e3',
          topic: 'VPC Peering',
          rating: 3,
          minutes: 60,
        }),
      ],
    });
    const step3 = reconcileOpenQuestionsForDay({
      goalId: 'g1',
      date: '2026-12-04',
      entries: day3Eval.entries,
      existingQuestions: step2.toUpsert,
    });
    expect(step3.resolved).toHaveLength(1);
    expect(step3.resolved[0]).toMatchObject({
      id: 'oq-1',
      status: 'resolved',
      resolvedDate: '2026-12-04',
    });

    const nextMove = selectNextMove({
      entries: day1Eval.entries,
      openQuestions: step1.toUpsert,
    });
    expect(nextMove?.topic).toBe('VPC Peering');
    expect(nextMove?.focusCandidate.sourceOpenQuestionId).toBe('oq-1');
  });

  it('schedules 3-day & 10-day re-rates, handles yes/mostly/no outcomes, Banked status & calibration math', () => {
    const ev = evaluateUnderstandingDay({
      dailyTargetHours: 3,
      entries: [
        makeEntry({
          id: 'e-bank-1',
          topic: 'Docker Volumes',
          rating: 4,
          minutes: 90,
          explanation: EXPLANATION_8_WORDS,
        }),
        makeEntry({
          id: 'e-bank-2',
          topic: 'IAM Roles',
          rating: 5,
          minutes: 90,
          explanation: EXPLANATION_8_WORDS,
          proofNote: 'Configured STS assume role',
        }),
      ],
    });

    let seq = 0;
    const sched = scheduleReRatesForDay({
      goalId: 'g1',
      date: '2026-12-01',
      entries: ev.entries,
      existingReRates: [],
      makeId: () => `rr-${++seq}`,
    });
    expect(sched.toUpsert).toHaveLength(4); // 2 topics x (3d, 10d)
    expect(sched.toUpsert[0].dueDate).toBe('2026-12-04');
    expect(sched.toUpsert[1].dueDate).toBe('2026-12-11');

    // Answer 'mostly' for Docker Volumes (gap = 1) and 'no' for IAM Roles (gap = 2, opens Re-learn question)
    const rMostly = applyReRateAnswer({
      record: sched.toUpsert[0],
      answer: 'mostly',
      today: '2026-12-04',
      existingQuestions: [],
    });
    expect(rMostly.openQuestionToUpsert).toBeNull();

    const rNo = applyReRateAnswer({
      record: sched.toUpsert[2],
      answer: 'no',
      today: '2026-12-04',
      existingQuestions: [],
      makeId: () => 'oq-relearn',
    });
    expect(rNo.openQuestionToUpsert).toMatchObject({
      id: 'oq-relearn',
      text: 'Re-learn: IAM Roles',
      status: 'open',
    });

    // Calibration across those two checks: gaps 1 and 2 -> avg = 1.5 (>= 0.5 -> overconfident!)
    const cal = computeCalibrationStats([rMostly.updatedReRate, rNo.updatedReRate]);
    expect(cal.checkedCount).toBe(2);
    expect(cal.averageGap).toBe(1.5);
    expect(cal.isOverconfident).toBe(true);

    // Banked topics: Docker Volumes is 'shaky', IAM Roles is removed by 'no'
    const goalDay: GoalDay = {
      date: '2026-12-01',
      goalId: 'g1',
      activities: [],
      pipelineActions: { applications: 0, cvUpdate: false, githubPublish: false, outreach: 0, interviewPrep: false, contentPost: false },
      committedTaskText: null,
      committedTaskDone: null,
      proofLinks: [],
      proofNote: '',
      artifactTypes: [],
      tomorrowTask: '',
      score: 100,
      breakdown: { execution: 0, skillDepth: 0, pipeline: 0, specificity: 0, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: [] },
      result: 'green',
      lateEntry: false,
      advice: null,
      scoringVersion: 2,
      entries: ev.entries,
    };
    const banked = computeBankedTopics(
      [goalDay],
      [rMostly.updatedReRate, sched.toUpsert[1], rNo.updatedReRate, sched.toUpsert[3]],
      'g1'
    );
    expect(banked).toHaveLength(1);
    expect(banked[0]).toMatchObject({ topic: 'Docker Volumes', status: 'shaky' });

    // 'yes' keeps banked cleanly with gap 0
    const rYes = applyReRateAnswer({
      record: sched.toUpsert[1],
      answer: 'yes',
      today: '2026-12-11',
      existingQuestions: [],
    });
    const bankedAfterYes = computeBankedTopics([goalDay], [rMostly.updatedReRate, rYes.updatedReRate], 'g1');
    expect(bankedAfterYes[0].status).toBe('banked');
    expect(computeCalibrationStats([rYes.updatedReRate]).averageGap).toBe(0);
  });

  it('aggregates weekly Job-Hunt targets across ISO weeks combining pipelineLogs and legacy v1 GoalDays', () => {
    // 2026-12-03 is Thursday of ISO week 2026-W49 (Mon Nov 30 .. Sun Dec 6)
    const legacyV1Day: GoalDay = {
      date: '2026-12-01',
      goalId: 'g1',
      activities: [],
      pipelineActions: {
        applications: 2,
        outreach: 1,
        githubPublish: true,
        cvUpdate: false,
        interviewPrep: false,
        contentPost: false,
      },
      committedTaskText: null,
      committedTaskDone: null,
      proofLinks: [],
      proofNote: '',
      artifactTypes: [],
      tomorrowTask: '',
      score: 80,
      breakdown: { execution: 35, skillDepth: 25, pipeline: 10, specificity: 10, reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' }, missedPoints: [] },
      result: 'green',
      lateEntry: false,
      advice: null,
      scoringVersion: 1,
    };
    const logs: PipelineLog[] = [
      { id: 'p1', date: '2026-12-02', type: 'applications', count: 1 },
      { id: 'p2', date: '2026-12-03', type: 'outreach', count: 1 },
      // Previous week log should NOT be counted in 2026-W49
      { id: 'p-old', date: '2026-11-28', type: 'applications', count: 5 },
    ];

    const progThu = computeWeeklyPipelineProgress({
      anchorDate: '2026-12-03',
      pipelineLogs: logs,
      goalDays: [legacyV1Day],
    });
    // Total default target = 5+3+2+1+2+1 = 14. Logged = 2+1+1 (v1) + 1+1 (v2) = 6 (< 7 -> behind from Thu!)
    expect(progThu.weekKey).toBe('2026-W49');
    expect(progThu.totalCount).toBe(6);
    expect(progThu.totalTarget).toBe(14);
    expect(progThu.isBehindFromThursday).toBe(true);
    expect(progThu.isWeekDone).toBe(false);

    // Add 8 more actions -> 14/14 -> week done!
    const doneProg = computeWeeklyPipelineProgress({
      anchorDate: '2026-12-04',
      pipelineLogs: [
        ...logs,
        { id: 'p3', date: '2026-12-04', type: 'applications', count: 2 },
        { id: 'p4', date: '2026-12-04', type: 'outreach', count: 1 },
        { id: 'p5', date: '2026-12-04', type: 'githubPublish', count: 1 },
        { id: 'p6', date: '2026-12-04', type: 'cvUpdate', count: 1 },
        { id: 'p7', date: '2026-12-04', type: 'interviewPrep', count: 2 },
        { id: 'p8', date: '2026-12-04', type: 'contentPost', count: 1 },
      ],
      goalDays: [legacyV1Day],
    });
    expect(doneProg.totalCount).toBe(14);
    expect(doneProg.isWeekDone).toBe(true);
    expect(doneProg.isBehindFromThursday).toBe(false);

    // Type check helper reference
    const _q: OpenQuestion | null = null;
    const _r: ReRateRecord | null = null;
    void _q;
    void _r;
  });
});
