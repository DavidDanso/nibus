import { APP_CONFIG } from '../../config/app-config';
import { evaluateUnderstandingDay, normalizeTopicKey } from '../scoring-v2';
import type {
  AiQuizStatus,
  EvaluatedLearningEntry,
  GuardMode,
  LearningEntry,
  QuizDisputeRecord,
  QuizQuestion,
  QuizQuestionGrade,
  QuizTopicResult,
  UnderstandingGateResult,
  UnderstandingRating,
} from '../types';

/**
 * Pure AI Quiz Scoring v3 engine.
 * Strict integer arithmetic only. All constants live in APP_CONFIG.aiQuiz & APP_CONFIG.understandingLog.
 */

export interface EvaluateQuizDayV3Params {
  entries: readonly LearningEntry[];
  dailyTargetHours: number;
  guardMode?: GuardMode;
  unquizzedTopicKeys?: readonly string[];
  questions?: readonly QuizQuestion[];
  grades?: readonly QuizQuestionGrade[];
  disputes?: readonly QuizDisputeRecord[];
  aiStatus?: AiQuizStatus;
  topicSummaries?: Record<string, string>;
  overallNote?: string | null;
  model?: string | null;
  promptVersion?: string | null;
}

export interface QuizDayV3Evaluation {
  scoringVersion: 3;
  selfGrade: number; // L (0..100)
  quizPercent: number | null; // Q (0..100) or null if unavailable/incomplete
  blendedScore: number | null;
  finalScore: number; // 0..100
  result: 'green' | 'red';
  totalMinutes: number;
  qualityMinutes: number;
  entries: EvaluatedLearningEntry[];
  perTopic: QuizTopicResult[];
  countedQuestions: number;
  disputedQuestions: number;
  gate: UnderstandingGateResult;
  aiStatus: AiQuizStatus;
  aiNote: string | null;
  weights: { self: number; quiz: number };
  model: string | null;
  promptVersion: string | null;
  unquizzedTopicKeys: string[];
  sanityWarning: string | null;
}

/**
 * Computes integer quiz percentage Q = floor(100 * sum / (3 * counted)).
 */
export function computeQuizPercentInt(scoreSum: number, countedQuestions: number): number | null {
  if (countedQuestions <= 0) return null;
  const safeSum = Math.max(0, Math.min(countedQuestions * 3, Math.floor(scoreSum)));
  return Math.floor((100 * safeSum) / (3 * countedQuestions));
}

/**
 * Computes integer blended score = floor((35 * L + 65 * Q) / 100).
 */
export function computeBlendedScoreInt(selfGrade: number, quizPercent: number): number {
  const { self, quiz, denominator } = APP_CONFIG.aiQuiz.weights;
  const safeL = Math.max(0, Math.min(100, Math.floor(selfGrade)));
  const safeQ = Math.max(0, Math.min(100, Math.floor(quizPercent)));
  return Math.floor((self * safeL + quiz * safeQ) / denominator);
}

/**
 * Pure v3 day evaluation combining v2 self-assessment (35%) and AI Quiz (65%) with
 * integer math, dispute exclusions, v2 + quiz gates, and unavailable/incomplete fallbacks.
 */
export function evaluateQuizDayV3(params: EvaluateQuizDayV3Params): QuizDayV3Evaluation {
  const cfg = APP_CONFIG.aiQuiz;
  const unquizzedSet = new Set(
    (params.unquizzedTopicKeys ?? []).map((k) => normalizeTopicKey(k)).filter(Boolean)
  );

  // Topics not quizzed count in the self grade at an effective rating of at most 3.
  const entriesForSelfEval: LearningEntry[] = params.entries.map((entry) => {
    const key = entry.topicKey || normalizeTopicKey(entry.topic);
    if (unquizzedSet.has(key) && entry.rating > cfg.unquizzedTopicRatingCap) {
      return {
        ...entry,
        topicKey: key,
        rating: cfg.unquizzedTopicRatingCap,
      };
    }
    return { ...entry, topicKey: key };
  });

  const v2Eval = evaluateUnderstandingDay({
    entries: entriesForSelfEval,
    dailyTargetHours: params.dailyTargetHours,
    guardMode: params.guardMode,
  });

  // Preserve original user-chosen rating on entries while keeping capped effectiveRating
  const originalById = new Map(params.entries.map((e) => [e.id, e]));
  const evaluatedEntries: EvaluatedLearningEntry[] = v2Eval.entries.map((ev) => {
    const orig = originalById.get(ev.id);
    if (orig && unquizzedSet.has(ev.topicKey) && orig.rating > cfg.unquizzedTopicRatingCap) {
      return {
        ...ev,
        rating: orig.rating,
        downgradeReason:
          ev.downgradeReason ??
          `Not quizzed today: capped at rating ${cfg.unquizzedTopicRatingCap} in self grade.`,
      };
    }
    return ev;
  });

  const selfGrade = v2Eval.learningGrade;
  const weights = { self: cfg.weights.self, quiz: cfg.weights.quiz };
  const questions = params.questions ?? [];
  const grades = params.grades ?? [];

  // Enforce max disputes per day (2)
  const disputedIds = new Set(
    (params.disputes ?? [])
      .slice(0, cfg.maxDisputesPerDay)
      .map((d) => d.questionId)
  );

  const gradeByQuestionId = new Map<string, QuizQuestionGrade>();
  for (const g of grades) {
    gradeByQuestionId.set(g.questionId, g);
  }

  // Group topic metadata from evaluated entries
  const topicMeta = new Map<
    string,
    { topic: string; skillTag: string; minutes: number; selfRating: UnderstandingRating }
  >();
  for (const entry of evaluatedEntries) {
    const existing = topicMeta.get(entry.topicKey);
    if (existing) {
      existing.minutes += entry.minutes;
      if (entry.rating < existing.selfRating) {
        existing.selfRating = entry.rating;
      }
    } else {
      topicMeta.set(entry.topicKey, {
        topic: entry.topic,
        skillTag: entry.skillTag,
        minutes: entry.minutes,
        selfRating: entry.rating,
      });
    }
  }

  // Aggregate per-topic question grades excluding disputes
  const questionsByTopic = new Map<string, QuizQuestion[]>();
  for (const q of questions) {
    const key = normalizeTopicKey(q.topicKey || q.topic);
    const list = questionsByTopic.get(key) ?? [];
    list.push({ ...q, topicKey: key });
    questionsByTopic.set(key, list);
  }

  const perTopic: QuizTopicResult[] = [];
  let totalCounted = 0;
  let totalDisputed = 0;
  let totalScoreSum = 0;

  for (const [topicKey, topicQuestions] of questionsByTopic.entries()) {
    const meta = topicMeta.get(topicKey) ?? {
      topic: topicQuestions[0]?.topic ?? topicKey,
      skillTag: topicQuestions[0]?.skillTag ?? 'General',
      minutes: 0,
      selfRating: 3 as UnderstandingRating,
    };

    let counted = 0;
    let disputed = 0;
    let scoreSum = 0;

    for (const q of topicQuestions) {
      if (disputedIds.has(q.id)) {
        disputed += 1;
        continue;
      }
      const g = gradeByQuestionId.get(q.id);
      if (!g) continue;
      const clampedScore = Math.max(0, Math.min(3, Math.floor(g.score)));
      counted += 1;
      scoreSum += clampedScore;
    }

    totalCounted += counted;
    totalDisputed += disputed;
    totalScoreSum += scoreSum;

    const topicPercent = computeQuizPercentInt(scoreSum, counted);
    const heldByGate =
      counted >= cfg.topicGateMinQuestions &&
      topicPercent !== null &&
      topicPercent < cfg.topicGateMinPercent;
    const banked = topicPercent !== null && topicPercent >= cfg.topicBankedMinPercent;

    perTopic.push({
      topicKey,
      topic: meta.topic,
      skillTag: meta.skillTag,
      minutes: meta.minutes,
      selfRating: meta.selfRating,
      countedQuestions: counted,
      disputedQuestions: disputed,
      scoreSum,
      maxScore: counted * 3,
      topicPercent,
      banked,
      heldByGate,
      summary: params.topicSummaries?.[topicKey],
    });
  }

  const requestedStatus = params.aiStatus ?? 'graded';
  const fallbackToUnavailable =
    requestedStatus === 'unavailable' ||
    requestedStatus === 'incomplete' ||
    totalCounted < cfg.minCountedQuestionsOverall;

  if (fallbackToUnavailable) {
    const effectiveAiStatus: AiQuizStatus =
      requestedStatus === 'incomplete' ? 'incomplete' : 'unavailable';
    const fallbackNote =
      effectiveAiStatus === 'incomplete' ? 'AI check not completed' : 'AI check unavailable';
    const cappedFinal = Math.min(v2Eval.finalScore, cfg.unavailableCapScore);

    return {
      scoringVersion: 3,
      selfGrade,
      quizPercent: null,
      blendedScore: null,
      finalScore: cappedFinal,
      result: cappedFinal >= cfg.greenThreshold ? 'green' : 'red',
      totalMinutes: v2Eval.totalMinutes,
      qualityMinutes: v2Eval.qualityMinutes,
      entries: evaluatedEntries,
      perTopic,
      countedQuestions: totalCounted,
      disputedQuestions: totalDisputed,
      gate: {
        held: v2Eval.gate.held,
        reasons: [...v2Eval.gate.reasons],
        triggeringTopics: [...v2Eval.gate.triggeringTopics],
      },
      aiStatus: effectiveAiStatus,
      aiNote: params.overallNote?.trim() || fallbackNote,
      weights,
      model: params.model ?? null,
      promptVersion: params.promptVersion ?? cfg.promptVersion,
      unquizzedTopicKeys: Array.from(unquizzedSet),
      sanityWarning: v2Eval.sanityWarning,
    };
  }

  const quizPercent = computeQuizPercentInt(totalScoreSum, totalCounted)!;
  const blendedScore = computeBlendedScoreInt(selfGrade, quizPercent);

  const gateReasons = [...v2Eval.gate.reasons];
  const triggeringTopics = new Set<string>(v2Eval.gate.triggeringTopics);

  for (const t of perTopic) {
    if (t.heldByGate && t.topicPercent !== null) {
      gateReasons.push(
        `AI check on "${t.topic}" finished at ${t.topicPercent}% (below the ${cfg.topicGateMinPercent}% topic minimum).`
      );
      triggeringTopics.add(t.topic);
    }
  }

  const gateHeld = gateReasons.length > 0;
  const finalScore = gateHeld ? Math.min(blendedScore, cfg.gateCapScore) : blendedScore;
  const result: 'green' | 'red' = finalScore >= cfg.greenThreshold ? 'green' : 'red';

  return {
    scoringVersion: 3,
    selfGrade,
    quizPercent,
    blendedScore,
    finalScore,
    result,
    totalMinutes: v2Eval.totalMinutes,
    qualityMinutes: v2Eval.qualityMinutes,
    entries: evaluatedEntries,
    perTopic,
    countedQuestions: totalCounted,
    disputedQuestions: totalDisputed,
    gate: {
      held: gateHeld,
      reasons: gateReasons,
      triggeringTopics: Array.from(triggeringTopics),
    },
    aiStatus: 'graded',
    aiNote: params.overallNote?.trim() || null,
    weights,
    model: params.model ?? null,
    promptVersion: params.promptVersion ?? cfg.promptVersion,
    unquizzedTopicKeys: Array.from(unquizzedSet),
    sanityWarning: v2Eval.sanityWarning,
  };
}
