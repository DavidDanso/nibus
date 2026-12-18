import { describe, expect, it } from 'vitest';
import {
  computeNextLocalMidnightIso,
  finalizeExpiredPendingDay,
  isPendingQuizExpired,
} from '../finalize-pending';
import type { GoalDay, QuizSession } from '../../types';

function makePendingDay(date: string, deadlineAt: string): GoalDay {
  return {
    date,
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
    entries: [
      {
        id: 'e1',
        skillTag: 'AWS',
        topic: 'IAM Trust Policies',
        topicKey: 'iam trust policies',
        rating: 5,
        effectiveRating: 5,
        downgradeReason: null,
        countedSharePercent: 100,
        minutes: 240,
        qualityMinutes: 240,
        explanation: 'Explained trust policy principals, sts:AssumeRole, and condition keys from memory.',
        proofNote: 'Tested with Terraform role',
      },
    ],
    pendingDeadlineAt: deadlineAt,
    sealed: true,
  };
}

describe('domain/quiz/finalize-pending — DST-safe deadlines across Africa/Accra and America/New_York', () => {
  it('computes exact next local midnight in Africa/Accra (UTC+0, no DST)', () => {
    const started = new Date('2026-06-15T22:45:00.000Z');
    const deadline = computeNextLocalMidnightIso(started, 'Africa/Accra');
    expect(deadline).toBe('2026-06-16T00:00:00.000Z');
  });

  it('computes exact next local midnight across America/New_York spring-forward (23h DST day: 2026-03-08)', () => {
    // 2026-03-08 00:30 EST = 2026-03-08T05:30:00Z; DST springs forward at 2:00 AM -> EDT (UTC-4)
    // Next midnight is 2026-03-09 00:00 EDT = 2026-03-09T04:00:00Z (22.5 hours later, NOT 23.5)
    const started = new Date('2026-03-08T05:30:00.000Z');
    const deadline = computeNextLocalMidnightIso(started, 'America/New_York');
    expect(deadline).toBe('2026-03-09T04:00:00.000Z');
  });

  it('computes exact next local midnight across America/New_York fall-back (25h DST day: 2026-11-01)', () => {
    // 2026-11-01 00:30 EDT = 2026-11-01T04:30:00Z; DST falls back at 2:00 AM -> EST (UTC-5)
    // Next midnight is 2026-11-02 00:00 EST = 2026-11-02T05:00:00Z (24.5 hours later)
    const started = new Date('2026-11-01T04:30:00.000Z');
    const deadline = computeNextLocalMidnightIso(started, 'America/New_York');
    expect(deadline).toBe('2026-11-02T05:00:00.000Z');
  });

  it('is idempotent and distinguishes unavailable vs incomplete (started but unsubmitted)', () => {
    const deadline = computeNextLocalMidnightIso(
      new Date('2026-03-08T23:00:00.000Z'),
      'America/New_York'
    );
    const day = makePendingDay('2026-03-08', deadline);

    // 1 second before midnight: NOT expired
    const before = new Date(Date.parse(deadline) - 1000);
    expect(isPendingQuizExpired({ day, now: before, timeZone: 'America/New_York' })).toBe(false);
    expect(
      finalizeExpiredPendingDay({ day, dailyTargetHours: 4, now: before, timeZone: 'America/New_York' })
    ).toBeNull();

    // At midnight with no questions started -> unavailable, capped at 74
    const after = new Date(Date.parse(deadline) + 1000);
    const resUnavailable = finalizeExpiredPendingDay({
      day,
      dailyTargetHours: 4,
      now: after,
      timeZone: 'America/New_York',
    });
    expect(resUnavailable).not.toBeNull();
    expect(resUnavailable?.goalDay.result).toBe('red');
    expect(resUnavailable?.goalDay.score).toBe(74);
    expect(resUnavailable?.goalDay.aiStatus).toBe('unavailable');
    expect(resUnavailable?.goalDay.aiNote).toBe('AI check unavailable');

    // Idempotent: running again on finalized day returns null
    expect(
      finalizeExpiredPendingDay({
        day: resUnavailable!.goalDay,
        dailyTargetHours: 4,
        now: after,
        timeZone: 'America/New_York',
      })
    ).toBeNull();

    // With a started session (questions present, unsubmitted) -> incomplete
    const startedSession: QuizSession = {
      id: 'qs-1',
      date: '2026-03-08',
      goalId: 'g1',
      status: 'answering',
      startedAt: '2026-03-08T23:00:00.000Z',
      deadlineAt: deadline,
      updatedAt: '2026-03-08T23:05:00.000Z',
      generationAttempts: 1,
      questions: [
        {
          id: 'q1',
          topicKey: 'iam trust policies',
          topic: 'IAM Trust Policies',
          skillTag: 'AWS',
          angle: 'security_implication',
          type: 'scenario',
          text: 'Question 1',
          modelAnswer: 'Answer 1',
          rubric: [
            { point: 'P1', weight: 1 },
            { point: 'P2', weight: 1 },
            { point: 'P3', weight: 1 },
          ],
          commonMistake: 'Mistake',
        },
      ],
      answers: {},
      grades: [],
      topicSummaries: {},
      disputes: [],
    };
    const resIncomplete = finalizeExpiredPendingDay({
      day,
      session: startedSession,
      dailyTargetHours: 4,
      now: after,
      timeZone: 'America/New_York',
    });
    expect(resIncomplete?.goalDay.aiStatus).toBe('incomplete');
    expect(resIncomplete?.goalDay.aiNote).toBe('AI check not completed');
    expect(resIncomplete?.goalDay.score).toBe(74);
    expect(resIncomplete?.session?.status).toBe('unavailable');
  });
});
