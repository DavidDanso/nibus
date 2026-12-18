import { describe, expect, it } from 'vitest';
import {
  isValidQuizTokenFormat,
  sanitizeMissedPointsForOpenQuestion,
  validateGradeApiResponse,
  validateHealthResponse,
  validateQuestionsApiResponse,
} from '../validators';

describe('domain/quiz/validators — runtime API payload & token validation', () => {
  it('validates base64url Bearer token format cleanly', () => {
    expect(isValidQuizTokenFormat('A'.repeat(43))).toBe(true);
    expect(isValidQuizTokenFormat('abc_123-XYZ'.repeat(4))).toBe(true);
    expect(isValidQuizTokenFormat('short')).toBe(false);
    expect(isValidQuizTokenFormat('bad token with spaces '.repeat(3))).toBe(false);
  });

  it('sanitizes missed rubric points for Open Questions', () => {
    const out = sanitizeMissedPointsForOpenQuestion(
      ['Check\n\tNACL\u0007 return rules', 'Verify NAT subnet'],
      'VPC Routing'
    );
    expect(out).toBe('Check NACL return rules; Verify NAT subnet');
    expect(sanitizeMissedPointsForOpenQuestion([], 'IAM')).toContain('IAM');
  });

  it('validates health, questions, and grade payloads strictly', () => {
    const hOk = validateHealthResponse({
      ok: true,
      model: 'gemini-3.6-flash',
      promptVersion: 'v1.0.0',
      usage: { generateUsed: 1, generateLimit: 8, gradeUsed: 0, gradeLimit: 10 },
    });
    expect(hOk.ok).toBe(true);
    expect(validateHealthResponse({ ok: false }).ok).toBe(false);

    const expectedMeta = new Map([
      ['vpc routing', { topic: 'VPC Routing', skillTag: 'AWS', count: 1 }],
    ]);
    const qOk = validateQuestionsApiResponse(
      {
        model: 'gemini-3.6-flash',
        promptVersion: 'v1.0.0',
        usage: { generateUsed: 1, generateLimit: 8, gradeUsed: 0, gradeLimit: 10 },
        topics: [
          {
            topicKey: 'vpc routing',
            questions: [
              {
                id: 'q1',
                angle: 'failure_scenario',
                type: 'scenario',
                text: 'Why did outbound traffic stop?',
                modelAnswer: 'Route table missing default route to NAT.',
                rubric: [
                  { point: 'Route table', weight: 1 },
                  { point: 'NAT placement', weight: 1 },
                  { point: 'NACL rules', weight: 1 },
                ],
                commonMistake: 'Blaming security groups.',
              },
            ],
          },
        ],
      },
      expectedMeta
    );
    expect(qOk.ok).toBe(true);

    const gOk = validateGradeApiResponse(
      {
        model: 'gemini-3.6-flash',
        promptVersion: 'v1.0.0',
        usage: { generateUsed: 1, generateLimit: 8, gradeUsed: 1, gradeLimit: 10 },
        grades: [
          {
            questionId: 'q1',
            score: 2,
            keyPointsHit: ['Route table'],
            keyPointsMissed: ['NACL rules'],
            misconception: null,
            feedback: 'Solid answer.',
            improveHint: 'Check stateless NACLs too.',
          },
        ],
        topicSummaries: { 'vpc routing': 'Good grasp of routing.' },
        overallNote: 'Scored 66% overall. Review NACL rules tomorrow.',
      },
      new Set(['q1']),
      new Map([['q1', 'vpc routing']])
    );
    expect(gOk.ok).toBe(true);
  });
});
