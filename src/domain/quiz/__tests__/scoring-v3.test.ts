import { describe, expect, it } from 'vitest';
import {
  computeBlendedScoreInt,
  computeQuizPercentInt,
  evaluateQuizDayV3,
} from '../scoring-v3';
import { validateSealedRevision } from '../../scoring-v2';
import { finalizeExpiredPendingDay } from '../finalize-pending';
import type {
  GoalDay,
  LearningEntry,
  QuizQuestion,
  QuizQuestionGrade,
} from '../../types';

function makeEntriesForSelfGrade(targetL: number): LearningEntry[] {
  // With dailyTargetHours = 1 (60m) and rating 5 (100% share) with explanation + proof,
  // minutes = M -> L = floor(min(M, 60) * 100 / 60).
  // Use dailyTargetHours = 100/60 (100m target) so minutes directly equals L!
  return [
    {
      id: 'e1',
      skillTag: 'AWS',
      topic: 'VPC Routing',
      topicKey: 'vpc routing',
      rating: 5,
      minutes: targetL,
      explanation: 'Explained route tables, NAT gateways, and internet gateways clearly from memory.',
      proofNote: 'Verified in lab',
    },
  ];
}

function makeQuestionsAndGrades(
  specs: Array<{ id: string; topicKey: string; topic: string; score: 0 | 1 | 2 | 3 }>
): { questions: QuizQuestion[]; grades: QuizQuestionGrade[] } {
  const questions: QuizQuestion[] = specs.map((s) => ({
    id: s.id,
    topicKey: s.topicKey,
    topic: s.topic,
    skillTag: 'AWS',
    angle: 'failure_scenario',
    type: 'scenario',
    text: `Scenario question ${s.id} for ${s.topic}`,
    modelAnswer: 'Detailed model answer explaining root cause and tradeoff.',
    rubric: [
      { point: 'Point 1', weight: 1 },
      { point: 'Point 2', weight: 1 },
      { point: 'Point 3', weight: 1 },
    ],
    commonMistake: 'Skipping route table inspection.',
  }));
  const grades: QuizQuestionGrade[] = specs.map((s) => ({
    questionId: s.id,
    topicKey: s.topicKey,
    score: s.score,
    keyPointsHit: s.score >= 2 ? ['Point 1', 'Point 2'] : [],
    keyPointsMissed: s.score < 3 ? ['Point 3'] : [],
    misconception: null,
    feedback: 'Clear explanation.',
    improveHint: 'Add failure recovery details.',
  }));
  return { questions, grades };
}

describe('domain/quiz/scoring-v3 — integer math, gates, disputes & fallbacks', () => {
  it('verifies all exact integer formula fixtures: L100/Q100=100, L75/Q75=75, L90/Q60=70, L40/Q100=79, L100/Q50=67', () => {
    expect(computeBlendedScoreInt(100, 100)).toBe(100);
    expect(computeBlendedScoreInt(75, 75)).toBe(75);
    expect(computeBlendedScoreInt(90, 60)).toBe(70);
    expect(computeBlendedScoreInt(40, 100)).toBe(79);
    expect(computeBlendedScoreInt(100, 50)).toBe(67);

    // End-to-end through evaluateQuizDayV3 (target 100 minutes => 100/60 hours)
    const targetHours100m = 100 / 60;

    // L=100, Q=100 -> 100 (green)
    const q100 = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
    ]);
    const r1 = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(100),
      dailyTargetHours: targetHours100m,
      ...q100,
    });
    expect(r1.selfGrade).toBe(100);
    expect(r1.quizPercent).toBe(100);
    expect(r1.finalScore).toBe(100);
    expect(r1.result).toBe('green');
    expect(r1.perTopic[0].banked).toBe(true);

    // L=75, Q=75 -> 75 (green; 9/12 = 75%)
    const q75 = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q4', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
    ]);
    const r2 = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(75),
      dailyTargetHours: targetHours100m,
      ...q75,
    });
    expect(r2.selfGrade).toBe(75);
    expect(r2.quizPercent).toBe(75);
    expect(r2.finalScore).toBe(75);
    expect(r2.result).toBe('green');

    // L=90, Q=60 -> 70 (red; 9/15 = 60%)
    const q60 = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q4', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q5', topicKey: 'vpc routing', topic: 'VPC Routing', score: 1 },
    ]);
    const r3 = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(90),
      dailyTargetHours: targetHours100m,
      ...q60,
    });
    expect(r3.selfGrade).toBe(90);
    expect(r3.quizPercent).toBe(60);
    expect(r3.finalScore).toBe(70);
    expect(r3.result).toBe('red');
    expect(r3.perTopic[0].banked).toBe(false);

    // L=40, Q=100 -> 79 (green)
    const r4 = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(40),
      dailyTargetHours: targetHours100m,
      ...q100,
    });
    expect(r4.selfGrade).toBe(40);
    expect(r4.quizPercent).toBe(100);
    expect(r4.finalScore).toBe(79);
    expect(r4.result).toBe('green');

    // L=100, Q=50 -> 67 (red; 6/12 = 50%)
    const q50 = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 2 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 1 },
      { id: 'q4', topicKey: 'vpc routing', topic: 'VPC Routing', score: 1 },
    ]);
    const r5 = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(100),
      dailyTargetHours: targetHours100m,
      ...q50,
    });
    expect(r5.selfGrade).toBe(100);
    expect(r5.quizPercent).toBe(50);
    expect(r5.finalScore).toBe(67);
    expect(r5.result).toBe('red');
  });

  it('holds L90/Q~75+ at 74 when any quizzed topic with >= 2 counted questions scores 33% (< 50%)', () => {
    const targetHours100m = 100 / 60;
    // Topic A: 5 questions all 3/3 = 15/15 (100%). Topic B: 2 questions scoring 1 and 1 = 2/6 = 33%.
    // Overall Q = floor(100 * 17 / 21) = 80%, blended = floor((35*90 + 65*80)/100) = 83, held at 74!
    const { questions, grades } = makeQuestionsAndGrades([
      { id: 'a1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'a2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'a3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'a4', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'a5', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'b1', topicKey: 'iam roles', topic: 'IAM Roles', score: 1 },
      { id: 'b2', topicKey: 'iam roles', topic: 'IAM Roles', score: 1 },
    ]);
    const entries: LearningEntry[] = [
      ...makeEntriesForSelfGrade(60),
      {
        id: 'e2',
        skillTag: 'AWS',
        topic: 'IAM Roles',
        topicKey: 'iam roles',
        rating: 5,
        minutes: 30,
        explanation: 'Explained trust policies and permission policies cleanly from memory.',
        proofNote: 'Built lab role',
      },
    ];
    const res = evaluateQuizDayV3({
      entries,
      dailyTargetHours: targetHours100m,
      questions,
      grades,
    });
    expect(res.selfGrade).toBe(90);
    expect(res.blendedScore).toBeGreaterThanOrEqual(80);
    expect(res.gate.held).toBe(true);
    expect(res.gate.triggeringTopics).toContain('IAM Roles');
    expect(res.finalScore).toBe(74);
    expect(res.result).toBe('red');
  });

  it('removes a disputed question from score & counts and recomputes immediately', () => {
    const targetHours100m = 100 / 60;
    const { questions, grades } = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q4', topicKey: 'vpc routing', topic: 'VPC Routing', score: 0 },
    ]);

    const before = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(80),
      dailyTargetHours: targetHours100m,
      questions,
      grades,
    });
    expect(before.quizPercent).toBe(75); // 9/12
    expect(before.countedQuestions).toBe(4);

    const after = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(80),
      dailyTargetHours: targetHours100m,
      questions,
      grades,
      disputes: [{ questionId: 'q4', disputedAt: '2026-12-10T20:00:00Z' }],
    });
    expect(after.countedQuestions).toBe(3);
    expect(after.disputedQuestions).toBe(1);
    expect(after.quizPercent).toBe(100); // 9/9
    expect(after.finalScore).toBe(computeBlendedScoreInt(80, 100)); // 93
    expect(after.result).toBe('green');
  });

  it('treats fewer than 3 counted questions overall as unavailable (cap 74)', () => {
    const targetHours100m = 100 / 60;
    const { questions, grades } = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q2', topicKey: 'vpc routing', topic: 'VPC Routing', score: 3 },
      { id: 'q3', topicKey: 'vpc routing', topic: 'VPC Routing', score: 0 },
    ]);
    // Disputing 1 of 3 leaves only 2 counted questions -> unavailable cap 74
    const res = evaluateQuizDayV3({
      entries: makeEntriesForSelfGrade(100),
      dailyTargetHours: targetHours100m,
      questions,
      grades,
      disputes: [{ questionId: 'q3', disputedAt: '2026-12-10T20:00:00Z' }],
    });
    expect(res.aiStatus).toBe('unavailable');
    expect(res.quizPercent).toBeNull();
    expect(res.finalScore).toBe(74);
    expect(res.result).toBe('red');
    expect(res.aiNote).toBe('AI check unavailable');
  });

  it('caps unquizzed topics at effective rating 3 in self grade', () => {
    const targetHours100m = 100 / 60;
    const entries: LearningEntry[] = [
      {
        id: 'e1',
        skillTag: 'AWS',
        topic: 'Unquizzed Topic',
        topicKey: 'unquizzed topic',
        rating: 5,
        minutes: 100,
        explanation: 'Explained full setup clearly in own words from memory.',
        proofNote: 'GitHub commit',
      },
    ];
    const { questions, grades } = makeQuestionsAndGrades([
      { id: 'q1', topicKey: 'other', topic: 'Other', score: 3 },
      { id: 'q2', topicKey: 'other', topic: 'Other', score: 3 },
      { id: 'q3', topicKey: 'other', topic: 'Other', score: 3 },
    ]);
    const res = evaluateQuizDayV3({
      entries,
      dailyTargetHours: targetHours100m,
      unquizzedTopicKeys: ['unquizzed topic'],
      questions,
      grades,
    });
    // Rating 3 share is 60% -> 100m * 60% / 100m = 60
    expect(res.selfGrade).toBe(60);
    expect(res.entries[0].effectiveRating).toBe(3);
    expect(res.entries[0].rating).toBe(5);
  });

  it('sealing rules still prevent raising ratings after save, and pending midnight fallback caps at min(v2, 74)', () => {
    const prev: LearningEntry[] = makeEntriesForSelfGrade(90).map((e) => ({ ...e, rating: 3 }));
    const raised: LearningEntry[] = prev.map((e) => ({ ...e, rating: 4 }));
    expect(validateSealedRevision(prev, raised).ok).toBe(false);

    const pendingDay: GoalDay = {
      date: '2026-12-10',
      goalId: 'g1',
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
      score: 0,
      breakdown: {
        execution: 0,
        skillDepth: 0,
        pipeline: 0,
        specificity: 0,
        reasons: { execution: '', skillDepth: '', pipeline: '', specificity: '' },
        missedPoints: [],
      },
      result: 'pendingQuiz',
      lateEntry: false,
      advice: null,
      scoringVersion: 3,
      entries: makeEntriesForSelfGrade(90).map((e) => ({
        ...e,
        effectiveRating: 5,
        downgradeReason: null,
        countedSharePercent: 100,
        qualityMinutes: 90,
      })),
      pendingDeadlineAt: '2026-12-11T00:00:00.000Z',
    };

    const finalized = finalizeExpiredPendingDay({
      day: pendingDay,
      dailyTargetHours: 100 / 60,
      now: new Date('2026-12-11T00:01:00.000Z'),
    });
    expect(finalized).not.toBeNull();
    expect(finalized?.goalDay.finalScore).toBe(74);
    expect(finalized?.goalDay.aiStatus).toBe('unavailable');
    expect(finalized?.goalDay.aiNote).toBe('AI check unavailable');
    expect(computeQuizPercentInt(0, 0)).toBeNull();
  });
});
