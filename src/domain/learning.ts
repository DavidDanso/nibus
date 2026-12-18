import { APP_CONFIG } from '../config/app-config';
import {
  addDays,
  diffDays,
  getIsoWeekKey,
  getWeekDateRange,
  parseLocalDate,
} from './dates';
import { normalizeTopicKey } from './scoring-v2';
import { sanitizeMissedPointsForOpenQuestion } from './quiz/validators';
import type {
  EvaluatedLearningEntry,
  FocusTopic,
  GoalDay,
  OpenQuestion,
  PipelineActionType,
  PipelineLog,
  QuizDisputeRecord,
  QuizQuestion,
  QuizQuestionGrade,
  QuizTopicResult,
  ReRateAnswer,
  ReRateRecord,
  WeeklyTargets,
} from './types';

/**
 * Pure domain logic for:
 * - Open Questions lifecycle (create, update, auto-resolve, stuck detection, next move)
 * - 3-day / 10-day Re-rates & Calibration math
 * - Banked vs Shaky topic status
 * - Weekly Job-Hunt Targets across ISO weeks (combining pipelineLogs + legacy v1 pipelineActions)
 *
 * Zero React or Dexie imports.
 */

export const PIPELINE_ACTION_META: ReadonlyArray<{
  type: PipelineActionType;
  label: string;
  shortLabel: string;
}> = [
  { type: 'applications', label: 'Applications sent', shortLabel: 'Applications' },
  { type: 'outreach', label: 'Outreach messages', shortLabel: 'Outreach' },
  { type: 'githubPublish', label: 'GitHub / portfolio publish', shortLabel: 'GitHub' },
  { type: 'cvUpdate', label: 'CV / LinkedIn update', shortLabel: 'CV / LinkedIn' },
  { type: 'interviewPrep', label: 'Interview prep', shortLabel: 'Interview prep' },
  { type: 'contentPost', label: 'Public content post', shortLabel: 'Content post' },
];

// ============================================================================
// OPEN QUESTIONS LIFECYCLE
// ============================================================================

export function isOpenQuestionStuck(
  question: Pick<OpenQuestion, 'status' | 'createdDate'>,
  today: string
): boolean {
  if (question.status !== 'open') return false;
  return diffDays(question.createdDate, today) >= APP_CONFIG.understandingLog.openQuestionStuckDays;
}

export function getOpenQuestionAgeDays(
  question: Pick<OpenQuestion, 'createdDate'>,
  today: string
): number {
  return Math.max(0, diffDays(question.createdDate, today));
}

/**
 * Reconciles Open Questions when a v2 GoalDay is saved:
 * - Every entry with effectiveRating <= 2 creates an open question (or updates the existing open one for the same topicKey).
 * - Every entry with effectiveRating >= 3 auto-resolves any open question matching its topicKey or linked openQuestionId.
 */
export function reconcileOpenQuestionsForDay(params: {
  goalId: string;
  date: string;
  entries: readonly EvaluatedLearningEntry[];
  existingQuestions: readonly OpenQuestion[];
  makeId?: () => string;
  demo?: boolean;
}): {
  toUpsert: OpenQuestion[];
  createdOrUpdated: OpenQuestion[];
  resolved: OpenQuestion[];
} {
  const makeId = params.makeId ?? (() => crypto.randomUUID());
  const byId = new Map(params.existingQuestions.map((q) => [q.id, { ...q }]));
  const openByTopicKey = new Map<string, OpenQuestion>();

  for (const q of byId.values()) {
    if (q.goalId === params.goalId && q.status === 'open') {
      openByTopicKey.set(q.topicKey, q);
    }
  }

  const touchedIds = new Set<string>();
  const createdOrUpdated: OpenQuestion[] = [];
  const resolved: OpenQuestion[] = [];

  for (const entry of params.entries) {
    const topicKey = entry.topicKey || normalizeTopicKey(entry.topic);
    if (!topicKey) continue;

    if (entry.effectiveRating <= 2) {
      const unclearText =
        entry.unclearText?.trim() || APP_CONFIG.understandingLog.defaultUnclearChipText;
      const existing =
        (entry.openQuestionId ? byId.get(entry.openQuestionId) : undefined) ??
        openByTopicKey.get(topicKey);

      if (existing && existing.status === 'open') {
        const updated: OpenQuestion = {
          ...existing,
          skillTag: entry.skillTag,
          topic: entry.topic,
          text: unclearText,
          sourceEntryId: entry.id,
        };
        byId.set(updated.id, updated);
        openByTopicKey.set(topicKey, updated);
        touchedIds.add(updated.id);
        createdOrUpdated.push(updated);
      } else {
        const created: OpenQuestion = {
          id: makeId(),
          goalId: params.goalId,
          skillTag: entry.skillTag,
          topic: entry.topic,
          topicKey,
          text: unclearText,
          createdDate: params.date,
          status: 'open',
          resolvedDate: null,
          sourceEntryId: entry.id,
          ...(params.demo ? { demo: true } : {}),
        };
        byId.set(created.id, created);
        openByTopicKey.set(topicKey, created);
        touchedIds.add(created.id);
        createdOrUpdated.push(created);
      }
    } else if (entry.effectiveRating >= 3) {
      // Resolve by explicit link OR matching topicKey
      const candidates: OpenQuestion[] = [];
      if (entry.openQuestionId) {
        const linked = byId.get(entry.openQuestionId);
        if (linked && linked.status === 'open') candidates.push(linked);
      }
      const byKey = openByTopicKey.get(topicKey);
      if (byKey && byKey.status === 'open' && !candidates.some((c) => c.id === byKey.id)) {
        candidates.push(byKey);
      }

      for (const target of candidates) {
        const closed: OpenQuestion = {
          ...target,
          status: 'resolved',
          resolvedDate: params.date,
        };
        byId.set(closed.id, closed);
        openByTopicKey.delete(target.topicKey);
        touchedIds.add(closed.id);
        resolved.push(closed);
      }
    }
  }

  return {
    toUpsert: Array.from(touchedIds)
      .map((id) => byId.get(id)!)
      .filter(Boolean),
    createdOrUpdated,
    resolved,
  };
}

/**
 * Reconciles Open Questions from AI Quiz (v3) grading results:
 * - Any non-disputed question scored 0 or 1 (including "I don't know") creates or updates
 *   an Open Question for that topic using the sanitized missed rubric points.
 * - Topics that scored >= 70% (Banked) with no 0/1 questions resolve any open question for that topic.
 */
export function reconcileOpenQuestionsForQuizDay(params: {
  goalId: string;
  date: string;
  entries: readonly EvaluatedLearningEntry[];
  questions: readonly QuizQuestion[];
  grades: readonly QuizQuestionGrade[];
  disputes?: readonly QuizDisputeRecord[];
  perTopic?: readonly QuizTopicResult[];
  existingQuestions: readonly OpenQuestion[];
  makeId?: () => string;
  demo?: boolean;
}): {
  toUpsert: OpenQuestion[];
  createdOrUpdated: OpenQuestion[];
  resolved: OpenQuestion[];
} {
  const makeId = params.makeId ?? (() => crypto.randomUUID());
  const disputedIds = new Set((params.disputes ?? []).map((d) => d.questionId));
  const questionById = new Map(params.questions.map((q) => [q.id, q]));
  const entryByTopicKey = new Map<string, EvaluatedLearningEntry>();
  for (const e of params.entries) {
    if (!entryByTopicKey.has(e.topicKey)) entryByTopicKey.set(e.topicKey, e);
  }

  const byId = new Map(params.existingQuestions.map((q) => [q.id, { ...q }]));
  const openByTopicKey = new Map<string, OpenQuestion>();
  for (const q of byId.values()) {
    if (q.goalId === params.goalId && q.status === 'open') {
      openByTopicKey.set(q.topicKey, q);
    }
  }

  const missedByTopic = new Map<string, { topic: string; skillTag: string; points: string[]; sourceEntryId: string }>();
  for (const g of params.grades) {
    if (disputedIds.has(g.questionId)) continue;
    if (g.score > 1) continue;
    const q = questionById.get(g.questionId);
    const topicKey = q?.topicKey || g.topicKey;
    if (!topicKey) continue;
    const entry = entryByTopicKey.get(topicKey);
    const bucket = missedByTopic.get(topicKey) ?? {
      topic: q?.topic ?? entry?.topic ?? topicKey,
      skillTag: q?.skillTag ?? entry?.skillTag ?? 'General',
      points: [],
      sourceEntryId: entry?.id ?? g.questionId,
    };
    for (const mp of g.keyPointsMissed) {
      if (mp.trim() && !bucket.points.includes(mp.trim())) {
        bucket.points.push(mp.trim());
      }
    }
    if (g.improveHint?.trim() && bucket.points.length === 0) {
      bucket.points.push(g.improveHint.trim());
    }
    missedByTopic.set(topicKey, bucket);
  }

  const touchedIds = new Set<string>();
  const createdOrUpdated: OpenQuestion[] = [];
  const resolved: OpenQuestion[] = [];

  for (const [topicKey, info] of missedByTopic.entries()) {
    const sanitizedText = sanitizeMissedPointsForOpenQuestion(info.points, info.topic);
    const existing = openByTopicKey.get(topicKey);
    if (existing && existing.status === 'open') {
      const updated: OpenQuestion = {
        ...existing,
        skillTag: info.skillTag,
        topic: info.topic,
        text: sanitizedText,
        sourceEntryId: info.sourceEntryId,
      };
      byId.set(updated.id, updated);
      openByTopicKey.set(topicKey, updated);
      touchedIds.add(updated.id);
      createdOrUpdated.push(updated);
    } else {
      const created: OpenQuestion = {
        id: makeId(),
        goalId: params.goalId,
        skillTag: info.skillTag,
        topic: info.topic,
        topicKey,
        text: sanitizedText,
        createdDate: params.date,
        status: 'open',
        resolvedDate: null,
        sourceEntryId: info.sourceEntryId,
        ...(params.demo ? { demo: true } : {}),
      };
      byId.set(created.id, created);
      openByTopicKey.set(topicKey, created);
      touchedIds.add(created.id);
      createdOrUpdated.push(created);
    }
  }

  // Topics that passed >= 70% with no 0/1 questions resolve open questions
  for (const t of params.perTopic ?? []) {
    if (!t.banked || missedByTopic.has(t.topicKey)) continue;
    const openQ = openByTopicKey.get(t.topicKey);
    if (openQ && openQ.status === 'open') {
      const closed: OpenQuestion = {
        ...openQ,
        status: 'resolved',
        resolvedDate: params.date,
      };
      byId.set(closed.id, closed);
      openByTopicKey.delete(t.topicKey);
      touchedIds.add(closed.id);
      resolved.push(closed);
    }
  }

  return {
    toUpsert: Array.from(touchedIds)
      .map((id) => byId.get(id)!)
      .filter(Boolean),
    createdOrUpdated,
    resolved,
  };
}

/**
 * Selects the single concrete "Next move" for a v2 result screen:
 * prefers the first open question from today (or active open question), otherwise the lowest-rated entry today.
 */
export function selectNextMove(params: {
  entries: readonly EvaluatedLearningEntry[];
  openQuestions: readonly OpenQuestion[];
}): {
  topic: string;
  topicKey: string;
  skillTag: string;
  headline: string;
  action: string;
  focusCandidate: FocusTopic;
} | null {
  const todayWeak = [...params.entries]
    .filter((e) => e.effectiveRating <= 2)
    .sort((a, b) => a.effectiveRating - b.effectiveRating);

  if (todayWeak.length > 0) {
    const first = todayWeak[0];
    const matchingQ = params.openQuestions.find(
      (q) => q.status === 'open' && q.topicKey === first.topicKey
    );
    return {
      topic: first.topic,
      topicKey: first.topicKey,
      skillTag: first.skillTag,
      headline: `Clear up "${first.topic}" (${first.skillTag})`,
      action: matchingQ
        ? `Revisit "${first.topic}" tomorrow focusing on: ${matchingQ.text}`
        : `Revisit "${first.topic}" tomorrow until you can explain it using your notes.`,
      focusCandidate: {
        id: `focus-${first.topicKey}`,
        skillTag: first.skillTag,
        topic: first.topic,
        topicKey: first.topicKey,
        sourceOpenQuestionId: matchingQ?.id,
      },
    };
  }

  const openQ = params.openQuestions.find((q) => q.status === 'open');
  if (openQ) {
    return {
      topic: openQ.topic,
      topicKey: openQ.topicKey,
      skillTag: openQ.skillTag,
      headline: `Resolve open question: "${openQ.topic}"`,
      action: `Spend a focused block on "${openQ.topic}" (${openQ.skillTag}) and test your explanation.`,
      focusCandidate: {
        id: `focus-${openQ.topicKey}`,
        skillTag: openQ.skillTag,
        topic: openQ.topic,
        topicKey: openQ.topicKey,
        sourceOpenQuestionId: openQ.id,
      },
    };
  }

  if (params.entries.length === 0) return null;
  const lowest = [...params.entries].sort(
    (a, b) => a.effectiveRating - b.effectiveRating
  )[0];
  return {
    topic: lowest.topic,
    topicKey: lowest.topicKey,
    skillTag: lowest.skillTag,
    headline: `Deepen "${lowest.topic}" (${lowest.skillTag})`,
    action:
      lowest.effectiveRating < 5
        ? `Practice "${lowest.topic}" hands-on tomorrow and write a short proof note.`
        : `Keep building on "${lowest.topic}" or move to the next core skill in your plan.`,
    focusCandidate: {
      id: `focus-${lowest.topicKey}`,
      skillTag: lowest.skillTag,
      topic: lowest.topic,
      topicKey: lowest.topicKey,
    },
  };
}

// ============================================================================
// 3-DAY & 10-DAY RE-RATES + CALIBRATION + BANKED TOPICS
// ============================================================================

/**
 * Schedules 3-day and 10-day re-rate checks when entries with effectiveRating 4 or 5 are saved.
 * If the topic is studied again on a later day, existing pending ('due') checks for that topicKey
 * are superseded (marked skipped) and freshly scheduled from the new date.
 */
export function scheduleReRatesForDay(params: {
  goalId: string;
  date: string;
  entries: readonly EvaluatedLearningEntry[];
  existingReRates: readonly ReRateRecord[];
  /** For v3 AI Quiz days, only topics banked through the quiz (>= 70%) get scheduled. */
  bankedTopicKeys?: ReadonlySet<string>;
  makeId?: () => string;
  demo?: boolean;
}): {
  toUpsert: ReRateRecord[];
} {
  const makeId = params.makeId ?? (() => crypto.randomUUID());
  const intervals = APP_CONFIG.understandingLog.reRateIntervalsDays;
  const toUpsert: ReRateRecord[] = [];
  const studiedKeys = new Set(params.entries.map((e) => e.topicKey || normalizeTopicKey(e.topic)));

  // Reschedule: mark any pending ('due') re-rates for re-studied topics as skipped so duplicates don't pile up
  for (const existing of params.existingReRates) {
    if (
      existing.goalId === params.goalId &&
      existing.status === 'due' &&
      studiedKeys.has(existing.topicKey)
    ) {
      toUpsert.push({
        ...existing,
        status: 'skipped',
        doneDate: params.date,
      });
    }
  }

  // Schedule fresh 3-day and 10-day checks for every banked entry:
  // - v3 days: topics banked via AI quiz (topicPercent >= 70)
  // - v2 days: entries with effective rating 4 or 5
  const scheduledKeys = new Set<string>();
  for (const entry of params.entries) {
    const topicKey = entry.topicKey || normalizeTopicKey(entry.topic);
    if (!topicKey) continue;

    if (params.bankedTopicKeys) {
      if (!params.bankedTopicKeys.has(topicKey) || scheduledKeys.has(topicKey)) continue;
      scheduledKeys.add(topicKey);
    } else if (entry.effectiveRating < 4) {
      continue;
    }

    const originalRating: 4 | 5 = entry.effectiveRating >= 5 ? 5 : 4;
    for (const days of intervals) {
      toUpsert.push({
        id: makeId(),
        goalId: params.goalId,
        skillTag: entry.skillTag,
        topic: entry.topic,
        topicKey,
        entryId: entry.id,
        originalRating,
        intervalDays: days,
        createdDate: params.date,
        dueDate: addDays(params.date, days),
        status: 'due',
        answer: null,
        doneDate: null,
        ...(params.demo ? { demo: true } : {}),
      });
    }
  }

  return { toUpsert };
}

/**
 * Applies a user's answer ('yes' | 'mostly' | 'no') to a due ReRateRecord.
 * - 'yes': keeps topic banked.
 * - 'mostly': marks topic Shaky (handled in computeBankedTopics).
 * - 'no': removes from Banked and creates/updates an Open question "Re-learn: <topic>".
 * Never mutates any past GoalDay score, result, or XP.
 */
export function applyReRateAnswer(params: {
  record: ReRateRecord;
  answer: ReRateAnswer;
  today: string;
  existingQuestions: readonly OpenQuestion[];
  makeId?: () => string;
}): {
  updatedReRate: ReRateRecord;
  openQuestionToUpsert: OpenQuestion | null;
} {
  const makeId = params.makeId ?? (() => crypto.randomUUID());
  const updatedReRate: ReRateRecord = {
    ...params.record,
    status: 'done',
    answer: params.answer,
    doneDate: params.today,
  };

  if (params.answer !== 'no') {
    return { updatedReRate, openQuestionToUpsert: null };
  }

  const existingOpen = params.existingQuestions.find(
    (q) =>
      q.goalId === params.record.goalId &&
      q.topicKey === params.record.topicKey &&
      q.status === 'open'
  );

  const relearnText = `Re-learn: ${params.record.topic}`;
  const openQuestionToUpsert: OpenQuestion = existingOpen
    ? {
        ...existingOpen,
        text: relearnText,
      }
    : {
        id: makeId(),
        goalId: params.record.goalId,
        skillTag: params.record.skillTag,
        topic: params.record.topic,
        topicKey: params.record.topicKey,
        text: relearnText,
        createdDate: params.today,
        status: 'open',
        resolvedDate: null,
        sourceEntryId: params.record.entryId,
      };

  return { updatedReRate, openQuestionToUpsert };
}

export interface CalibrationStats {
  checkedCount: number;
  averageGap: number | null;
  isOverconfident: boolean;
  summarySentence: string;
}

/**
 * Maps an AI quiz topic percent (0..100) to an implied 1..5 understanding rating
 * for calibration against self-ratings.
 */
export function impliedRatingFromQuizPercent(percent: number): 1 | 2 | 3 | 4 | 5 {
  if (percent >= 85) return 5;
  if (percent >= 70) return 4;
  if (percent >= 50) return 3;
  if (percent >= 25) return 2;
  return 1;
}

/**
 * Derived calibration across the last 10 checks:
 * - Uses AI Quiz (v3) per-topic quiz percent vs self-rating when v3 graded days exist.
 * - Falls back to (or combines with) completed 3/10-day re-rate recall checks.
 */
export function computeCalibrationStats(
  reRates: readonly ReRateRecord[],
  goalDays?: readonly GoalDay[]
): CalibrationStats {
  const cfg = APP_CONFIG.understandingLog;
  const samples: Array<{ date: string; gap: number; source: 'quiz' | 'rerate' }> = [];

  if (goalDays && goalDays.length > 0) {
    for (const day of goalDays) {
      if (day.scoringVersion !== 3 || day.aiStatus !== 'graded' || !day.perTopic) continue;
      for (const t of day.perTopic) {
        if (t.topicPercent === null || t.countedQuestions <= 0) continue;
        const implied = impliedRatingFromQuizPercent(t.topicPercent);
        samples.push({
          date: day.date,
          gap: t.selfRating - implied,
          source: 'quiz',
        });
      }
    }
  }

  for (const r of reRates) {
    if (r.status !== 'done' || r.answer === null) continue;
    const implied =
      r.answer === 'yes'
        ? r.originalRating
        : r.answer === 'mostly'
          ? Math.max(1, r.originalRating - 1)
          : Math.max(1, r.originalRating - 2);
    samples.push({
      date: r.doneDate ?? r.dueDate,
      gap: r.originalRating - implied,
      source: 'rerate',
    });
  }

  const recent = samples
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-cfg.calibrationWindowSize);

  if (recent.length === 0) {
    return {
      checkedCount: 0,
      averageGap: null,
      isOverconfident: false,
      summarySentence: 'Complete a few AI checks or 3-day recall checks to measure how well your ratings hold up.',
    };
  }

  const gapSum = recent.reduce((sum, item) => sum + item.gap, 0);
  const averageGap = Math.round((gapSum / recent.length) * 100) / 100;
  const isOverconfident = averageGap >= cfg.calibrationOverconfidentThreshold;
  const hasQuiz = recent.some((s) => s.source === 'quiz');
  const checkNoun = hasQuiz
    ? recent.length === 1
      ? 'check'
      : 'checks'
    : recent.length === 1
      ? 'recall check'
      : 'recall checks';

  const summarySentence =
    averageGap <= 0
      ? `Across your last ${recent.length} ${checkNoun}, your self-ratings matched performance cleanly.`
      : isOverconfident
        ? `Across your last ${recent.length} ${checkNoun}, your ratings averaged ${averageGap.toFixed(1)} points above tested performance — try checking from memory before picking 4 or 5.`
        : `Across your last ${recent.length} ${checkNoun}, your average calibration gap is ${averageGap.toFixed(1)} points, which stays well calibrated.`;

  return {
    checkedCount: recent.length,
    averageGap,
    isOverconfident,
    summarySentence,
  };
}

export interface BankedTopicItem {
  topicKey: string;
  topic: string;
  skillTag: string;
  effectiveRating: 4 | 5;
  lastBankedDate: string;
  status: 'banked' | 'shaky';
  nextReRateDate: string | null;
}

/**
 * Computes currently banked topics (effective rating 4 or 5) and whether a 'mostly' re-rate
 * marked them 'shaky' or a 'no' re-rate removed them until re-banked on a later date.
 */
export function computeBankedTopics(
  goalDays: readonly GoalDay[],
  reRates: readonly ReRateRecord[],
  goalId: string
): BankedTopicItem[] {
  const byTopic = new Map<
    string,
    {
      topicKey: string;
      topic: string;
      skillTag: string;
      effectiveRating: 4 | 5;
      lastBankedDate: string;
      entryId: string;
    }
  >();

  const sortedDays = [...goalDays]
    .filter((d) => d.goalId === goalId && (d.scoringVersion ?? 1) >= 2 && d.entries && d.result !== 'pendingQuiz')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (const day of sortedDays) {
    if (day.scoringVersion === 3) {
      // For v3 days, Banked requires topicPercent >= 70% (replaces rating 4 or 5)
      if (day.aiStatus === 'graded' && day.perTopic) {
        const entryByKey = new Map((day.entries ?? []).map((e) => [e.topicKey, e]));
        for (const t of day.perTopic) {
          const key = t.topicKey || normalizeTopicKey(t.topic);
          if (!key) continue;
          if (t.banked && t.topicPercent !== null) {
            const matchedEntry = entryByKey.get(key);
            byTopic.set(key, {
              topicKey: key,
              topic: t.topic,
              skillTag: t.skillTag,
              effectiveRating: t.topicPercent >= 85 ? 5 : 4,
              lastBankedDate: day.date,
              entryId: matchedEntry?.id ?? `v3-${day.date}-${key}`,
            });
          } else if (t.topicPercent !== null && t.topicPercent < APP_CONFIG.aiQuiz.topicGateMinPercent) {
            byTopic.delete(key);
          }
        }
      }
      continue;
    }

    for (const entry of day.entries ?? []) {
      const key = entry.topicKey || normalizeTopicKey(entry.topic);
      if (!key) continue;
      if (entry.effectiveRating >= 4) {
        byTopic.set(key, {
          topicKey: key,
          topic: entry.topic,
          skillTag: entry.skillTag,
          effectiveRating: entry.effectiveRating as 4 | 5,
          lastBankedDate: day.date,
          entryId: entry.id,
        });
      } else if (entry.effectiveRating <= 2) {
        // Later confusion removes from banked until understood again
        byTopic.delete(key);
      }
    }
  }

  const results: BankedTopicItem[] = [];
  for (const item of byTopic.values()) {
    const topicChecks = reRates
      .filter((r) => r.goalId === goalId && r.topicKey === item.topicKey)
      .sort((a, b) => ((a.doneDate ?? a.dueDate) < (b.doneDate ?? b.dueDate) ? -1 : 1));

    const checksAfterBanked = topicChecks.filter(
      (r) => r.status === 'done' && (r.doneDate ?? '') >= item.lastBankedDate
    );
    const latestDone = checksAfterBanked[checksAfterBanked.length - 1];

    // 'no' removes from Banked until re-banked on a later date
    if (latestDone?.answer === 'no') {
      continue;
    }

    const nextDue = topicChecks.find((r) => r.status === 'due');
    results.push({
      topicKey: item.topicKey,
      topic: item.topic,
      skillTag: item.skillTag,
      effectiveRating: item.effectiveRating,
      lastBankedDate: item.lastBankedDate,
      status: latestDone?.answer === 'mostly' ? 'shaky' : 'banked',
      nextReRateDate: nextDue?.dueDate ?? null,
    });
  }

  return results.sort((a, b) => (a.lastBankedDate < b.lastBankedDate ? 1 : -1));
}

// ============================================================================
// WEEKLY JOB-HUNT TARGETS (ISO WEEK MON-SUN, MIXED V1 + V2)
// ============================================================================

export function resolveWeeklyTargets(targets?: Partial<WeeklyTargets> | null): WeeklyTargets {
  const def = APP_CONFIG.weeklyTargets;
  const clamp = (val: unknown, fallback: number) =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0
      ? Math.floor(val)
      : fallback;
  return {
    applications: clamp(targets?.applications, def.applications),
    outreach: clamp(targets?.outreach, def.outreach),
    githubPublish: clamp(targets?.githubPublish, def.githubPublish),
    cvUpdate: clamp(targets?.cvUpdate, def.cvUpdate),
    interviewPrep: clamp(targets?.interviewPrep, def.interviewPrep),
    contentPost: clamp(targets?.contentPost, def.contentPost),
  };
}

export interface WeeklyPipelineItem {
  type: PipelineActionType;
  label: string;
  shortLabel: string;
  count: number;
  target: number;
  percent: number;
}

export interface WeeklyPipelineProgress {
  weekKey: string;
  weekStart: string;
  weekEnd: string;
  daysLeftInWeek: number;
  isoDayOfWeek: number; // Mon=1 .. Sun=7
  items: WeeklyPipelineItem[];
  totalCount: number;
  totalTarget: number;
  overallPercent: number;
  isBehindFromThursday: boolean;
  isWeekDone: boolean;
}

/**
 * Computes weekly Job-Hunt progress for the ISO week containing `anchorDate`,
 * combining new `pipelineLogs` entries AND legacy v1 `goalDays.pipelineActions` so
 * historical weeks remain completely consistent. Never affects daily grade or gate.
 */
export function computeWeeklyPipelineProgress(params: {
  anchorDate: string;
  pipelineLogs: readonly PipelineLog[];
  goalDays: readonly GoalDay[];
  weeklyTargets?: Partial<WeeklyTargets> | null;
}): WeeklyPipelineProgress {
  const targets = resolveWeeklyTargets(params.weeklyTargets);
  const weekKey = getIsoWeekKey(params.anchorDate);
  const { start: weekStart, end: weekEnd } = getWeekDateRange(params.anchorDate);

  const counts: Record<PipelineActionType, number> = {
    applications: 0,
    outreach: 0,
    githubPublish: 0,
    cvUpdate: 0,
    interviewPrep: 0,
    contentPost: 0,
  };

  // 1. Count all v2 pipelineLogs within this ISO week
  for (const log of params.pipelineLogs) {
    if (log.date >= weekStart && log.date <= weekEnd && log.count > 0) {
      counts[log.type] += Math.floor(log.count);
    }
  }

  // 2. Also count legacy v1 GoalDay.pipelineActions (scoringVersion === 1) so past weeks stay consistent
  for (const day of params.goalDays) {
    if ((day.scoringVersion ?? 1) >= 2) continue;
    if (day.date < weekStart || day.date > weekEnd) continue;
    const pa = day.pipelineActions;
    if (!pa) continue;
    if (pa.applications > 0) counts.applications += Math.floor(pa.applications);
    if (pa.outreach > 0) counts.outreach += Math.floor(pa.outreach);
    if (pa.githubPublish) counts.githubPublish += 1;
    if (pa.cvUpdate) counts.cvUpdate += 1;
    if (pa.interviewPrep) counts.interviewPrep += 1;
    if (pa.contentPost) counts.contentPost += 1;
  }

  const items: WeeklyPipelineItem[] = PIPELINE_ACTION_META.map((meta) => {
    const count = counts[meta.type];
    const target = targets[meta.type];
    const percent = target > 0 ? Math.min(100, Math.round((count / target) * 100)) : 100;
    return {
      type: meta.type,
      label: meta.label,
      shortLabel: meta.shortLabel,
      count,
      target,
      percent,
    };
  });

  const totalTarget = items.reduce((s, i) => s + i.target, 0);
  // Overall progress counts each action up to its target (or raw sum for display)
  const totalCount = items.reduce((s, i) => s + i.count, 0);
  const overallPercent =
    totalTarget > 0 ? Math.min(100, Math.round((totalCount / totalTarget) * 100)) : 100;

  const jsDow = parseLocalDate(params.anchorDate).getDay(); // Sun=0..Sat=6
  const isoDayOfWeek = jsDow === 0 ? 7 : jsDow; // Mon=1..Sun=7
  const daysLeftInWeek = Math.max(0, diffDays(params.anchorDate, weekEnd));

  const isWeekDone = totalTarget > 0 && totalCount >= totalTarget;
  const isBehindFromThursday =
    totalTarget > 0 && isoDayOfWeek >= 4 && totalCount * 2 < totalTarget;

  return {
    weekKey,
    weekStart,
    weekEnd,
    daysLeftInWeek,
    isoDayOfWeek,
    items,
    totalCount,
    totalTarget,
    overallPercent,
    isBehindFromThursday,
    isWeekDone,
  };
}
