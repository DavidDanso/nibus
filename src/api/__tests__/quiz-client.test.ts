import { describe, expect, it, vi } from 'vitest';
import viteConfigText from '../../../vite.config.ts?raw';
import quizClientText from '../quiz-client.ts?raw';
import {
  fetchQuizHealth,
  generateQuizQuestions,
  gradeQuizAnswers,
  isQuizApiConfigured,
} from '../quiz-client';

const MOCK_BASE = 'https://abc123.lambda-url.eu-west-1.on.aws';
const MOCK_TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

describe('quiz-client', () => {
  it('validates configured API URLs strictly', () => {
    expect(isQuizApiConfigured(MOCK_BASE)).toBe(true);
    expect(isQuizApiConfigured('http://localhost:8787')).toBe(true);
    expect(isQuizApiConfigured('')).toBe(false);
    expect(isQuizApiConfigured('http://example.com')).toBe(false);
  });

  it('skips fetch and returns offline error immediately when navigator.onLine is false', async () => {
    const fetchSpy = vi.fn();
    const res = await fetchQuizHealth(MOCK_TOKEN, {
      baseUrl: MOCK_BASE,
      isOnline: () => false,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.offline).toBe(true);
      expect(res.code).toBe('OFFLINE');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends Bearer header, cache no-store, referrerPolicy no-referrer, credentials omit, and validates health', async () => {
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.cache).toBe('no-store');
      expect(init?.referrerPolicy).toBe('no-referrer');
      expect(init?.credentials).toBe('omit');
      expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${MOCK_TOKEN}`);
      return new Response(
        JSON.stringify({
          ok: true,
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          usage: { generateUsed: 1, generateLimit: 8, gradeUsed: 2, gradeLimit: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await fetchQuizHealth(MOCK_TOKEN, {
      baseUrl: MOCK_BASE,
      isOnline: () => true,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.model).toBe('gemini-3.6-flash');
      expect(res.data.usage.generateUsed).toBe(1);
    }
  });

  it('retries once with jitter on 502 and succeeds on second attempt', async () => {
    let calls = 0;
    const sleepSpy = vi.fn(async () => {});
    const fetchSpy = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({ error: { code: 'UPSTREAM_ERROR', message: 'Temporary', retryable: true } }),
          { status: 502, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          usage: { generateUsed: 0, generateLimit: 8, gradeUsed: 0, gradeLimit: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const res = await fetchQuizHealth(MOCK_TOKEN, {
      baseUrl: MOCK_BASE,
      isOnline: () => true,
      fetchImpl: fetchSpy as unknown as typeof fetch,
      sleep: sleepSpy,
      random: () => 0.5,
    });
    expect(calls).toBe(2);
    expect(sleepSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
  });

  it('does not retry 401 or 429 errors', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: { code: 'DAILY_LIMIT', message: 'Daily limit', retryable: false } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const res = await generateQuizQuestions(
      MOCK_TOKEN,
      {
        date: '2026-12-18',
        topics: [
          {
            topicKey: 'vpc routing',
            topic: 'VPC routing',
            skillTag: 'AWS',
            minutes: 60,
            selfRating: 4,
            count: 3,
            history: [],
            recentAngles: [],
          },
        ],
      },
      {
        baseUrl: MOCK_BASE,
        isOnline: () => true,
        fetchImpl: fetchSpy as unknown as typeof fetch,
      }
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(429);
      expect(res.retryable).toBe(false);
    }
  });

  it('validates grade response schema strictly', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          grades: [
            {
              questionId: 'q1',
              score: 3,
              keyPointsHit: ['Route table priority'],
              keyPointsMissed: [],
              misconception: null,
              feedback: 'Clear reasoning on longest-prefix match.',
              improveHint: 'None needed.',
              disputeLikely: false,
            },
          ],
          topicSummaries: { 'vpc routing': 'Solid grasp of VPC routing.' },
          overallNote: 'Strong check (100%). Keep building tomorrow.',
          usage: { generateUsed: 1, generateLimit: 8, gradeUsed: 1, gradeLimit: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await gradeQuizAnswers(
      MOCK_TOKEN,
      {
        date: '2026-12-18',
        items: [
          {
            topicKey: 'vpc routing',
            topic: 'VPC routing',
            skillTag: 'AWS',
            questionId: 'q1',
            text: 'Why did traffic bypass NAT?',
            modelAnswer: 'Because a more specific route matched.',
            rubric: [
              { point: 'Longest prefix match', weight: 1 },
              { point: 'Local route precedence', weight: 1 },
              { point: 'Subnet association', weight: 1 },
            ],
            answer: 'Longest prefix match wins in VPC route tables.',
            dontKnow: false,
          },
        ],
      },
      {
        baseUrl: MOCK_BASE,
        isOnline: () => true,
        fetchImpl: fetchSpy as unknown as typeof fetch,
      }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.grades[0].score).toBe(3);
      expect(res.data.grades[0].topicKey).toBe('vpc routing');
    }
  });

  it('Workbox Service Worker config never caches or intercepts the Quiz API origin', () => {
    // Workbox generateSW with empty runtimeCaching never intercepts cross-origin API fetches
    expect(viteConfigText).toContain('runtimeCaching: []');
    expect(viteConfigText).not.toMatch(/lambda-url.*CacheFirst|NetworkFirst|StaleWhileRevalidate/i);
    // And quiz-client always sends cache: 'no-store'
    expect(quizClientText).toContain("cache: 'no-store'");
  });
});
