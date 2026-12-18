import type { Page, Route } from '@playwright/test';

export const MOCK_QUIZ_TOKEN =
  'NimbusMockQuizToken_0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefgh';

export interface MockQuizController {
  generateCalls: number;
  gradeCalls: number;
  healthCalls: number;
  setGenerateErrorOnce: (status: number, code: string, message: string, retryable?: boolean) => void;
  setGeneratePersistentError: (status: number, code: string, message: string, retryable?: boolean) => void;
  clearGenerateError: () => void;
  setGenerateDelayMs: (ms: number) => void;
  setScoreRule: (fn: (item: { questionId: string; topicKey: string; answer: string; dontKnow: boolean }, idx: number) => 0 | 1 | 2 | 3) => void;
}

function corsHeaders(route: Route): Record<string, string> {
  const origin = route.request().headers()['origin'] || 'http://localhost:4173';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Max-Age': '3600',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': 'application/json',
  };
}

/**
 * Installs a strict-JSON, CORS-accurate Playwright route mock for the AI Quiz Lambda proxy.
 * Optionally seeds the Bearer token directly into IndexedDB `secrets` so the browser starts connected.
 */
export async function installMockQuizApi(
  page: Page,
  options?: {
    seedToken?: boolean;
    defaultScore?: 0 | 1 | 2 | 3;
    generateDelayMs?: number;
  }
): Promise<MockQuizController> {
  let generateCalls = 0;
  let gradeCalls = 0;
  let healthCalls = 0;
  let generateDelayMs = options?.generateDelayMs ?? 0;
  let oneShotError: { status: number; code: string; message: string; retryable: boolean } | null = null;
  let persistentError: { status: number; code: string; message: string; retryable: boolean } | null = null;

  let scoreRule: (
    item: { questionId: string; topicKey: string; answer: string; dontKnow: boolean },
    idx: number
  ) => 0 | 1 | 2 | 3 = (item) => {
    if (item.dontKnow || !item.answer.trim()) return 0;
    return options?.defaultScore ?? 3;
  };

  await page.route('**/v1/**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = req.url();
    const headers = corsHeaders(route);

    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }

    const auth = req.headers()['authorization'] || '';
    if (!auth.startsWith('Bearer ') || auth.slice(7).trim().length < 32) {
      await route.fulfill({
        status: 401,
        headers,
        body: JSON.stringify({
          error: { code: 'UNAUTHORIZED', message: 'Invalid token.', retryable: false },
        }),
      });
      return;
    }

    if (url.endsWith('/v1/health') && method === 'GET') {
      healthCalls += 1;
      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          ok: true,
          model: 'gemini-3.6-flash',
          fallbackModel: 'gemini-3.5-flash-lite',
          promptVersion: 'v1.0.0',
          usage: {
            date: '2026-12-18',
            generateUsed: generateCalls,
            generateLimit: 8,
            gradeUsed: gradeCalls,
            gradeLimit: 10,
          },
        }),
      });
      return;
    }

    if (url.endsWith('/v1/quiz/questions') && method === 'POST') {
      if (generateDelayMs > 0) {
        await new Promise((r) => setTimeout(r, generateDelayMs));
      }
      if (oneShotError) {
        const err = oneShotError;
        oneShotError = null;
        await route.fulfill({
          status: err.status,
          headers,
          body: JSON.stringify({
            error: { code: err.code, message: err.message, retryable: err.retryable },
          }),
        });
        return;
      }
      if (persistentError) {
        await route.fulfill({
          status: persistentError.status,
          headers,
          body: JSON.stringify({
            error: {
              code: persistentError.code,
              message: persistentError.message,
              retryable: persistentError.retryable,
            },
          }),
        });
        return;
      }

      generateCalls += 1;
      const body = req.postDataJSON() as {
        date: string;
        topics: Array<{ topicKey: string; topic: string; skillTag: string; count: number }>;
      };

      const angles = [
        'outage scenario',
        'cost versus performance tradeoff',
        'security implication',
        'troubleshooting a symptom',
        'compare with an alternative',
        'scaling scenario',
        'step-by-step reasoning',
        'misconfiguration',
      ];

      const templates = [
        (topic: string, skill: string) =>
          `During an availability zone blackout in ${skill}, what breaks first in ${topic} and how should failover preserve state?`,
        (topic: string, skill: string) =>
          `Compare monthly spend versus latency overhead when tuning ${topic} for bursty ${skill} workloads.`,
        (topic: string, skill: string) =>
          `Which least-privilege boundary prevents lateral movement if credentials touching ${topic} leak in ${skill}?`,
        (topic: string, skill: string) =>
          `Operators report intermittent 504 timeouts linked to ${topic}; walk through two diagnostic checks in ${skill}.`,
        (topic: string, skill: string) =>
          `When should an engineering team pick a managed alternative instead of custom ${topic} inside ${skill}?`,
        (topic: string, skill: string) =>
          `If request volume grows tenfold overnight, which bottleneck hits ${topic} first and how do you scale ${skill} cleanly?`,
        (topic: string, skill: string) =>
          `Trace packet or permission evaluation order step by step when a client invokes ${topic} across ${skill}.`,
        (topic: string, skill: string) =>
          `Spot the subtle misconfiguration that silently exposes internal data when deploying ${topic} in ${skill}.`,
      ];

      const topics = body.topics.map((t, tIdx) => ({
        topicKey: t.topicKey,
        questions: Array.from({ length: t.count }, (_, i) => {
          const angleIdx = (tIdx * 3 + i) % angles.length;
          const angle = angles[angleIdx];
          return {
            id: `q-${tIdx + 1}-${i + 1}`,
            angle,
            type: 'scenario',
            text: templates[angleIdx](t.topic, t.skillTag),
            modelAnswer: `For ${t.topic}, verify route or policy scope, isolate blast radius across availability zones, and confirm observable telemetry before failover.`,
            rubric: [
              { point: `Identifies primary ${t.topic} constraint`, weight: 1 },
              { point: 'Explains operational tradeoff clearly', weight: 1 },
              { point: 'Describes concrete verification step', weight: 1 },
            ],
            commonMistake: `Assuming default settings in ${t.topic} prevent misconfiguration.`,
          };
        }),
      }));

      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          topics,
          usage: {
            date: body.date,
            generateUsed: generateCalls,
            generateLimit: 8,
            gradeUsed: gradeCalls,
            gradeLimit: 10,
          },
        }),
      });
      return;
    }

    if (url.endsWith('/v1/quiz/grade') && method === 'POST') {
      gradeCalls += 1;
      const body = req.postDataJSON() as {
        date: string;
        items: Array<{
          questionId: string;
          topicKey: string;
          topic: string;
          answer: string;
          dontKnow: boolean;
          rubric: Array<{ point: string; weight: number }>;
        }>;
      };

      const topicSummaries: Record<string, string> = {};
      const grades = body.items.map((item, idx) => {
        const score = scoreRule(item, idx);
        if (!topicSummaries[item.topicKey]) {
          topicSummaries[item.topicKey] = `Reviewed ${item.topic} with scenario reasoning.`;
        }
        return {
          questionId: item.questionId,
          score,
          keyPointsHit: score >= 2 ? item.rubric.slice(0, 2).map((r) => r.point) : [],
          keyPointsMissed: score <= 1 ? item.rubric.map((r) => r.point) : [],
          misconception: score === 1 ? 'Missed secondary failover condition.' : null,
          feedback:
            score === 3
              ? 'Clear reasoning covering all key points.'
              : score === 2
                ? 'Good grasp with one minor detail to tighten.'
                : score === 1
                  ? 'Partial answer; revisit the core mechanism.'
                  : 'Review the model answer and key rubric points.',
          improveHint:
            score === 3
              ? 'Test this pattern in a small lab.'
              : `Review ${item.rubric[0]?.point ?? item.topic} before tomorrow's session.`,
          disputeLikely: false,
          scoredLocally: item.dontKnow || !item.answer.trim(),
        };
      });

      const totalScore = grades.reduce((s, g) => s + g.score, 0);
      const pct = Math.floor((100 * totalScore) / Math.max(1, grades.length * 3));

      await route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify({
          model: 'gemini-3.6-flash',
          promptVersion: 'v1.0.0',
          grades,
          topicSummaries,
          overallNote: `Scored ${pct}% across ${grades.length} questions. Next step: review any missed rubric points before tomorrow's block.`,
          usage: {
            date: body.date,
            generateUsed: generateCalls,
            generateLimit: 8,
            gradeUsed: gradeCalls,
            gradeLimit: 10,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 404,
      headers,
      body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Unknown route', retryable: false } }),
    });
  });

  if (options?.seedToken) {
    await seedQuizTokenInBrowser(page, MOCK_QUIZ_TOKEN);
  }

  return {
    get generateCalls() {
      return generateCalls;
    },
    get gradeCalls() {
      return gradeCalls;
    },
    get healthCalls() {
      return healthCalls;
    },
    setGenerateErrorOnce(status, code, message, retryable = true) {
      oneShotError = { status, code, message, retryable };
    },
    setGeneratePersistentError(status, code, message, retryable = false) {
      persistentError = { status, code, message, retryable };
    },
    clearGenerateError() {
      oneShotError = null;
      persistentError = null;
    },
    setGenerateDelayMs(ms) {
      generateDelayMs = ms;
    },
    setScoreRule(fn) {
      scoreRule = fn;
    },
  };
}

/**
 * Seeds the quiz token into `nimbus_db.secrets` on the current origin.
 */
export async function seedQuizTokenInBrowser(
  page: Page,
  token: string = MOCK_QUIZ_TOKEN
): Promise<void> {
  await page.evaluate(async (tok) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('nimbus_db');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains('secrets')) {
          idb.close();
          resolve();
          return;
        }
        const tx = idb.transaction(['secrets'], 'readwrite');
        tx.objectStore('secrets').put({
          key: 'quiz_api_token',
          value: tok,
          updatedAt: new Date().toISOString(),
        });
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          reject(tx.error);
        };
      };
    });
  }, token);
}
