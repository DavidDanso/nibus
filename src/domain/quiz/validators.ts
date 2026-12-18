import { APP_CONFIG } from '../../config/app-config';
import { normalizeTopicKey } from '../scoring-v2';
import type {
  QuizQuestion,
  QuizQuestionGrade,
  QuizUsageSummary,
} from '../types';

/**
 * Shared runtime validators for AI Quiz API payloads, Bearer token format,
 * and sanitized Open Question text.
 */

const TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]{32,128}$/;

export function isValidQuizTokenFormat(raw: string): boolean {
  return TOKEN_FORMAT_RE.test(raw.trim());
}

export function sanitizeMissedPointsForOpenQuestion(
  missedPoints: readonly string[],
  fallbackTopic: string
): string {
  const cleaned = missedPoints
    .map((p) =>
      p
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => p.length > 0);

  if (cleaned.length === 0) {
    return `Review core concepts and trade-offs for ${fallbackTopic.trim()}`;
  }
  return cleaned.slice(0, 3).join('; ').slice(0, 260);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export interface QuizHealthResponse {
  ok: true;
  model: string;
  fallbackModel?: string;
  promptVersion: string;
  usage: QuizUsageSummary;
}

export interface QuizQuestionsApiResponse {
  model: string;
  promptVersion: string;
  topics: Array<{
    topicKey: string;
    questions: QuizQuestion[];
  }>;
  usage: QuizUsageSummary;
}

export interface QuizGradeApiResponse {
  model: string;
  promptVersion: string;
  grades: QuizQuestionGrade[];
  topicSummaries: Record<string, string>;
  overallNote: string;
  usage: QuizUsageSummary;
}

export function validateUsageSummary(raw: unknown): QuizUsageSummary | null {
  if (!isRecord(raw)) return null;
  const generateUsed = raw.generateUsed;
  const generateLimit = raw.generateLimit;
  const gradeUsed = raw.gradeUsed;
  const gradeLimit = raw.gradeLimit;
  if (
    typeof generateUsed !== 'number' ||
    typeof generateLimit !== 'number' ||
    typeof gradeUsed !== 'number' ||
    typeof gradeLimit !== 'number' ||
    !Number.isFinite(generateUsed) ||
    !Number.isFinite(generateLimit) ||
    !Number.isFinite(gradeUsed) ||
    !Number.isFinite(gradeLimit)
  ) {
    return null;
  }
  return {
    date: typeof raw.date === 'string' ? raw.date : undefined,
    generateUsed: Math.max(0, Math.floor(generateUsed)),
    generateLimit: Math.max(1, Math.floor(generateLimit)),
    gradeUsed: Math.max(0, Math.floor(gradeUsed)),
    gradeLimit: Math.max(1, Math.floor(gradeLimit)),
  };
}

export function validateHealthResponse(
  raw: unknown
): { ok: true; data: QuizHealthResponse } | { ok: false; error: string } {
  if (!isRecord(raw) || raw.ok !== true) {
    return { ok: false, error: 'Invalid health response.' };
  }
  if (typeof raw.model !== 'string' || !raw.model.trim()) {
    return { ok: false, error: 'Health response missing model.' };
  }
  if (typeof raw.promptVersion !== 'string' || !raw.promptVersion.trim()) {
    return { ok: false, error: 'Health response missing promptVersion.' };
  }
  const usage = validateUsageSummary(raw.usage);
  if (!usage) {
    return { ok: false, error: 'Health response missing usage summary.' };
  }
  return {
    ok: true,
    data: {
      ok: true,
      model: raw.model.trim(),
      fallbackModel:
        typeof raw.fallbackModel === 'string' ? raw.fallbackModel.trim() : undefined,
      promptVersion: raw.promptVersion.trim(),
      usage,
    },
  };
}

export function validateQuestionsApiResponse(
  raw: unknown,
  expectedTopicMeta: ReadonlyMap<string, { topic: string; skillTag: string; count: number }>
): { ok: true; data: QuizQuestionsApiResponse } | { ok: false; error: string } {
  const cfg = APP_CONFIG.aiQuiz;
  if (!isRecord(raw)) {
    return { ok: false, error: 'Quiz response must be a JSON object.' };
  }
  if (typeof raw.model !== 'string' || !raw.model.trim()) {
    return { ok: false, error: 'Quiz response missing model.' };
  }
  if (typeof raw.promptVersion !== 'string' || !raw.promptVersion.trim()) {
    return { ok: false, error: 'Quiz response missing promptVersion.' };
  }
  const usage = validateUsageSummary(raw.usage);
  if (!usage) {
    return { ok: false, error: 'Quiz response missing valid usage.' };
  }
  if (!Array.isArray(raw.topics) || raw.topics.length === 0) {
    return { ok: false, error: 'Quiz response missing topics array.' };
  }

  const seenIds = new Set<string>();
  const validatedTopics: Array<{ topicKey: string; questions: QuizQuestion[] }> = [];

  for (const tRaw of raw.topics) {
    if (!isRecord(tRaw) || typeof tRaw.topicKey !== 'string' || !Array.isArray(tRaw.questions)) {
      return { ok: false, error: 'Malformed topic entry in quiz response.' };
    }
    const key = normalizeTopicKey(tRaw.topicKey);
    const meta = expectedTopicMeta.get(key);
    if (!meta) {
      return { ok: false, error: `Unexpected topicKey "${tRaw.topicKey}" in quiz response.` };
    }
    if (tRaw.questions.length !== meta.count) {
      return {
        ok: false,
        error: `Topic "${meta.topic}" returned ${tRaw.questions.length} questions, expected ${meta.count}.`,
      };
    }

    const qs: QuizQuestion[] = [];
    for (const qRaw of tRaw.questions) {
      if (!isRecord(qRaw)) {
        return { ok: false, error: 'Malformed question item.' };
      }
      if (
        typeof qRaw.id !== 'string' ||
        !qRaw.id.trim() ||
        seenIds.has(qRaw.id) ||
        typeof qRaw.angle !== 'string' ||
        typeof qRaw.type !== 'string' ||
        typeof qRaw.text !== 'string' ||
        typeof qRaw.modelAnswer !== 'string' ||
        typeof qRaw.commonMistake !== 'string' ||
        !Array.isArray(qRaw.rubric) ||
        qRaw.rubric.length < 3 ||
        qRaw.rubric.length > 5
      ) {
        return { ok: false, error: 'Question failed schema validation.' };
      }
      const text = qRaw.text.trim();
      const modelAnswer = qRaw.modelAnswer.trim();
      if (!text || text.length > cfg.maxQuestionChars) {
        return { ok: false, error: 'Question text outside length limits.' };
      }
      if (!modelAnswer || modelAnswer.length > cfg.maxModelAnswerChars) {
        return { ok: false, error: 'Model answer outside length limits.' };
      }

      const rubric = [];
      for (const r of qRaw.rubric) {
        if (
          !isRecord(r) ||
          typeof r.point !== 'string' ||
          !r.point.trim() ||
          typeof r.weight !== 'number' ||
          !Number.isFinite(r.weight) ||
          r.weight <= 0
        ) {
          return { ok: false, error: 'Malformed rubric item.' };
        }
        rubric.push({ point: r.point.trim(), weight: r.weight });
      }

      seenIds.add(qRaw.id);
      qs.push({
        id: qRaw.id.trim(),
        topicKey: key,
        topic: meta.topic,
        skillTag: meta.skillTag,
        angle: qRaw.angle.trim(),
        type: qRaw.type.trim(),
        text,
        modelAnswer,
        rubric,
        commonMistake: qRaw.commonMistake.trim(),
      });
    }
    validatedTopics.push({ topicKey: key, questions: qs });
  }

  if (validatedTopics.length !== expectedTopicMeta.size) {
    return { ok: false, error: 'Quiz response did not cover all requested topics.' };
  }

  return {
    ok: true,
    data: {
      model: raw.model.trim(),
      promptVersion: raw.promptVersion.trim(),
      topics: validatedTopics,
      usage,
    },
  };
}

export function validateGradeApiResponse(
  raw: unknown,
  expectedQuestionIds: ReadonlySet<string>,
  topicKeyByQuestionId: ReadonlyMap<string, string>
): { ok: true; data: QuizGradeApiResponse } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Grade response must be a JSON object.' };
  }
  if (typeof raw.model !== 'string' || !raw.model.trim()) {
    return { ok: false, error: 'Grade response missing model.' };
  }
  if (typeof raw.promptVersion !== 'string' || !raw.promptVersion.trim()) {
    return { ok: false, error: 'Grade response missing promptVersion.' };
  }
  const usage = validateUsageSummary(raw.usage);
  if (!usage) {
    return { ok: false, error: 'Grade response missing usage.' };
  }
  if (!Array.isArray(raw.grades)) {
    return { ok: false, error: 'Grade response missing grades array.' };
  }
  if (typeof raw.overallNote !== 'string') {
    return { ok: false, error: 'Grade response missing overallNote.' };
  }

  const seenIds = new Set<string>();
  const grades: QuizQuestionGrade[] = [];
  for (const gRaw of raw.grades) {
    if (!isRecord(gRaw) || typeof gRaw.questionId !== 'string') {
      return { ok: false, error: 'Malformed grade item.' };
    }
    const qid = gRaw.questionId.trim();
    if (!expectedQuestionIds.has(qid) || seenIds.has(qid)) {
      return { ok: false, error: `Unexpected or duplicate graded questionId "${qid}".` };
    }
    if (
      typeof gRaw.score !== 'number' ||
      !Number.isInteger(gRaw.score) ||
      gRaw.score < 0 ||
      gRaw.score > 3
    ) {
      return { ok: false, error: `Invalid score for question "${qid}".` };
    }
    if (
      !Array.isArray(gRaw.keyPointsHit) ||
      !Array.isArray(gRaw.keyPointsMissed) ||
      typeof gRaw.feedback !== 'string' ||
      typeof gRaw.improveHint !== 'string'
    ) {
      return { ok: false, error: `Grade item "${qid}" missing required feedback fields.` };
    }
    seenIds.add(qid);
    grades.push({
      questionId: qid,
      topicKey: topicKeyByQuestionId.get(qid) ?? '',
      score: gRaw.score as 0 | 1 | 2 | 3,
      keyPointsHit: gRaw.keyPointsHit.filter((x): x is string => typeof x === 'string'),
      keyPointsMissed: gRaw.keyPointsMissed.filter((x): x is string => typeof x === 'string'),
      misconception: typeof gRaw.misconception === 'string' && gRaw.misconception.trim()
        ? gRaw.misconception.trim()
        : null,
      feedback: gRaw.feedback.trim(),
      improveHint: gRaw.improveHint.trim(),
      disputeLikely: Boolean(gRaw.disputeLikely),
      scoredLocally: Boolean(gRaw.scoredLocally),
    });
  }

  if (grades.length !== expectedQuestionIds.size) {
    return {
      ok: false,
      error: `Expected ${expectedQuestionIds.size} grades, got ${grades.length}.`,
    };
  }

  const topicSummaries: Record<string, string> = {};
  if (isRecord(raw.topicSummaries)) {
    for (const [k, v] of Object.entries(raw.topicSummaries)) {
      if (typeof v === 'string') {
        topicSummaries[normalizeTopicKey(k)] = v.trim();
      }
    }
  } else if (Array.isArray(raw.topicSummaries)) {
    for (const item of raw.topicSummaries) {
      if (isRecord(item) && typeof item.topicKey === 'string' && typeof item.summary === 'string') {
        topicSummaries[normalizeTopicKey(item.topicKey)] = item.summary.trim();
      }
    }
  }

  return {
    ok: true,
    data: {
      model: raw.model.trim(),
      promptVersion: raw.promptVersion.trim(),
      grades,
      topicSummaries,
      overallNote: raw.overallNote.trim(),
      usage,
    },
  };
}
