import { describe, expect, it } from 'vitest';
import {
  checkQuestionSimilarity,
  filterDuplicateQuestionsClientSide,
  jaccardSimilarity,
  stemWord,
  toHistoryStem,
} from '../similarity';
import type { QuizQuestion } from '../../types';

function makeQ(id: string, topicKey: string, text: string): QuizQuestion {
  return {
    id,
    topicKey,
    topic: 'VPC Routing',
    skillTag: 'AWS',
    angle: 'failure_scenario',
    type: 'scenario',
    text,
    modelAnswer: 'Check route table and NAT placement.',
    rubric: [
      { point: 'Route table', weight: 1 },
      { point: 'NAT subnet', weight: 1 },
      { point: 'NACL return', weight: 1 },
    ],
    commonMistake: 'Ignoring return traffic.',
  };
}

describe('domain/quiz/similarity — stemming, Jaccard & client-side dedupe', () => {
  it('detects paraphrased or near-duplicate stems above 0.6 threshold and passes distinct scenarios', () => {
    expect(stemWord('routing')).toBe('rout');
    expect(stemWord('gateways')).toBe('gateway');

    const prior =
      'A private subnet instance loses outbound internet access after editing route tables and NAT gateway placement.';
    const paraphrase =
      'Private subnet instances lose outbound internet access after modifying route tables and NAT gateway placement.';
    const distinct =
      'Compare using VPC interface endpoints versus a NAT gateway for high-volume S3 and ECR traffic cost tradeoffs.';

    expect(jaccardSimilarity(prior, paraphrase)).toBeGreaterThanOrEqual(0.6);
    expect(checkQuestionSimilarity(paraphrase, [prior]).isDuplicate).toBe(true);
    expect(checkQuestionSimilarity(distinct, [prior]).isDuplicate).toBe(false);
  });

  it('drops duplicate questions client-side while never dropping below minimum count per topic', () => {
    const prior = ['How does a NAT gateway route private subnet traffic to an internet gateway?'];
    const questions: QuizQuestion[] = [
      makeQ('q1', 'vpc', 'How does NAT gateway route private subnet traffic through internet gateway?'),
      makeQ('q2', 'vpc', 'Explain security group statefulness versus stateless NACL return port failures.'),
      makeQ('q3', 'vpc', 'Compare single-AZ NAT gateway cost against multi-AZ failover resilience.'),
    ];

    const res = filterDuplicateQuestionsClientSide({
      questions,
      priorStemsByTopic: { vpc: prior },
      minCountByTopic: { vpc: 2 },
    });
    expect(res.droppedIds).toEqual(['q1']);
    expect(res.kept.map((q) => q.id)).toEqual(['q2', 'q3']);

    // When dropping would go below minimum count (3), keep the least similar duplicate
    const resMin3 = filterDuplicateQuestionsClientSide({
      questions,
      priorStemsByTopic: { vpc: prior },
      minCountByTopic: { vpc: 3 },
    });
    expect(resMin3.kept).toHaveLength(3);
    expect(resMin3.droppedIds).toHaveLength(0);
  });

  it('truncates history stems cleanly to 160 characters', () => {
    const long = 'a'.repeat(220);
    expect(toHistoryStem(long)).toHaveLength(160);
  });
});
