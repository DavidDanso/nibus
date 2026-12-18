import { APP_CONFIG } from '../config/app-config';
import { diffDays } from './dates';
import { isValidProofUrl } from './scoring';
import type {
  EvaluatedLearningEntry,
  GoalDay,
  GuardMode,
  LearningEntry,
  UnderstandingGateResult,
  UnderstandingRating,
} from './types';

/**
 * Pure Understanding Log (scoring v2) engine.
 * Zero React or Dexie imports. All constants come from APP_CONFIG.understandingLog.
 */

export interface EntryRatingEvaluation {
  effectiveRating: UnderstandingRating;
  downgradeReason: string | null;
  countedSharePercent: number;
  qualityMinutesX100: number;
  qualityMinutes: number;
}

export interface UnderstandingDayEvaluation {
  scoringVersion: 2;
  learningGrade: number;
  finalScore: number;
  result: 'green' | 'red';
  totalMinutes: number;
  qualityMinutes: number;
  weakMinutes: number;
  weakSharePercent: number;
  averageEffectiveRating: number;
  entries: EvaluatedLearningEntry[];
  gate: UnderstandingGateResult;
  sanityWarning: string | null;
}

export interface SkillMasteryStats {
  masteryPercent: number | null;
  ratingCount: number;
  lastStudiedDate: string | null;
  daysSinceStudied: number | null;
  needsAttention: boolean;
}

/**
 * Normalizes a topic into a canonical key for cross-day matching:
 * lowercase, trimmed, punctuation-stripped, whitespace-collapsed.
 */
export function normalizeTopicKey(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text?: string | null): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Parses a duration input accepting plain minutes ("45", "90m") or hours + minutes
 * ("1h 30", "1h30m", "2h", "1.5h"). Returns rounded integer minutes or null if invalid.
 */
export function parseDurationMinutes(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // Plain integer / decimal minutes (e.g. "45", "90m", "90 min")
  const plainMatch = /^(\d+)(?:\s*(?:m|min|mins|minutes))?$/.exec(trimmed);
  if (plainMatch) {
    const mins = Number(plainMatch[1]);
    return Number.isFinite(mins) && mins > 0 ? Math.round(mins) : null;
  }

  // Hours with optional minutes (e.g. "1h", "1h 30", "1h30m", "1.5h", "2 hrs 15 min")
  const hmMatch =
    /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)(?:\s*(\d+)\s*(?:m|min|mins|minutes)?)?$/.exec(
      trimmed
    );
  if (hmMatch) {
    const hours = Number(hmMatch[1]);
    const extraMins = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (!Number.isFinite(hours) || !Number.isFinite(extraMins)) return null;
    const total = Math.round(hours * 60 + extraMins);
    return total > 0 ? total : null;
  }

  // Colon format "1:30" -> 90 minutes
  const colonMatch = /^(\d+):([0-5]\d)$/.exec(trimmed);
  if (colonMatch) {
    const total = Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
    return total > 0 ? total : null;
  }

  return null;
}

export function hasEntryProof(entry: Pick<LearningEntry, 'proofLink' | 'proofNote'>): boolean {
  const linkValid = Boolean(entry.proofLink && isValidProofUrl(entry.proofLink));
  const noteValid = Boolean(entry.proofNote && entry.proofNote.trim().length > 0);
  return linkValid || noteValid;
}

/**
 * Evaluates a single learning entry's effective rating and quality minutes:
 * - Rating 4 or 5 requires an explanation of >= 8 words in your own words; otherwise counts as 3.
 * - Rating 5 also requires a valid proof link or short proof note; otherwise counts as 4.
 * - Rating 1, 2, 3 keep their picked rating.
 */
export function evaluateEntryRating(entry: LearningEntry): EntryRatingEvaluation {
  const cfg = APP_CONFIG.understandingLog;
  const minutes = Math.max(0, Math.round(entry.minutes));
  const explanationWords = countWords(entry.explanation);
  const hasExplanation = explanationWords >= cfg.explanationMinWords;
  const hasProof = hasEntryProof(entry);

  let effectiveRating: UnderstandingRating = entry.rating;
  let downgradeReason: string | null = null;

  if (entry.rating === 5) {
    if (!hasExplanation) {
      effectiveRating = 3;
      downgradeReason = `Counts as a 3: add an explanation of at least ${cfg.explanationMinWords} words in your own words.`;
    } else if (!hasProof) {
      effectiveRating = 4;
      downgradeReason = 'Counts as a 4: add a proof link or short proof note to count as 5.';
    }
  } else if (entry.rating === 4) {
    if (!hasExplanation) {
      effectiveRating = 3;
      downgradeReason = `Counts as a 3: add an explanation of at least ${cfg.explanationMinWords} words in your own words.`;
    }
  }

  const countedSharePercent = cfg.ratings[effectiveRating].sharePercent;
  const qualityMinutesX100 = minutes * countedSharePercent;
  const qualityMinutes = Math.round(qualityMinutesX100) / 100;

  return {
    effectiveRating,
    downgradeReason,
    countedSharePercent,
    qualityMinutesX100,
    qualityMinutes,
  };
}

/**
 * Pure Understanding Log (v2) day grade & understanding gate computation.
 * - learningGrade = floor(min(qualityMinutes / dailyTargetMinutes, 1) * 100), computed with
 *   exact integer percent-minutes so exact boundaries (e.g. 150m * 90% / 180m = 75) never drift.
 * - Standard gate holds at 74 if:
 *   (a) entries with effectiveRating <= 2 make up >= 25% of total minutes, OR
 *   (b) any entry linked to yesterday's focus topic (focusTopicId) has effectiveRating <= 2.
 * - Strict gate also holds if any single entry with effectiveRating <= 2 took >= 30 minutes.
 */
export function evaluateUnderstandingDay(params: {
  entries: readonly LearningEntry[];
  dailyTargetHours: number;
  guardMode?: GuardMode;
}): UnderstandingDayEvaluation {
  const cfg = APP_CONFIG.understandingLog;
  const guardMode: GuardMode = params.guardMode ?? cfg.defaultGuardMode;
  const dailyTargetMinutes = Math.max(1, Math.round(params.dailyTargetHours * 60));

  let totalMinutes = 0;
  let totalQualityMinutesX100 = 0;
  let weakMinutes = 0;
  let effectiveRatingSum = 0;

  const evaluatedEntries: EvaluatedLearningEntry[] = [];
  const weakTopics: string[] = [];
  const weakFocusTopics: string[] = [];
  const strictLongWeakTopics: string[] = [];

  for (const raw of params.entries) {
    const minutes = Math.max(0, Math.round(raw.minutes));
    if (minutes <= 0) continue;

    const ev = evaluateEntryRating({ ...raw, minutes });
    const topicKey = raw.topicKey || normalizeTopicKey(raw.topic);

    evaluatedEntries.push({
      ...raw,
      topicKey,
      minutes,
      effectiveRating: ev.effectiveRating,
      downgradeReason: ev.downgradeReason,
      countedSharePercent: ev.countedSharePercent,
      qualityMinutes: ev.qualityMinutes,
    });

    totalMinutes += minutes;
    totalQualityMinutesX100 += ev.qualityMinutesX100;
    effectiveRatingSum += ev.effectiveRating;

    if (ev.effectiveRating <= 2) {
      weakMinutes += minutes;
      weakTopics.push(raw.topic);
      if (raw.focusTopicId) {
        weakFocusTopics.push(raw.topic);
      }
      if (minutes >= cfg.strictGateWeakEntryMinMinutes) {
        strictLongWeakTopics.push(raw.topic);
      }
    }
  }

  // Exact integer floor: floor(min(qualityMinutes / dailyTargetMinutes, 1) * 100)
  const cappedQualityX100 = Math.min(totalQualityMinutesX100, dailyTargetMinutes * 100);
  const learningGrade = Math.floor(cappedQualityX100 / dailyTargetMinutes);
  const qualityMinutes = Math.round(totalQualityMinutesX100) / 100;

  const weakSharePercent =
    totalMinutes > 0 ? Math.round((weakMinutes / totalMinutes) * 1000) / 10 : 0;

  const gateReasons: string[] = [];
  const triggeringTopics = new Set<string>();

  // Rule (a): weak entries (effective <= 2) >= 25% of total minutes (exact cross-multiplication)
  const weakShareHeld =
    totalMinutes > 0 &&
    weakMinutes * 100 >= cfg.standardGateWeakSharePercent * totalMinutes;
  if (weakShareHeld) {
    gateReasons.push(
      `${weakMinutes}m of ${totalMinutes}m (${Math.round(weakSharePercent)}%) were rated 2 or lower (limit ${cfg.standardGateWeakSharePercent}%).`
    );
    for (const t of weakTopics) triggeringTopics.add(t);
  }

  // Rule (b): any entry linked to yesterday's focus topic has effective rating <= 2
  if (weakFocusTopics.length > 0) {
    gateReasons.push(
      `Focus topic ${weakFocusTopics.map((t) => `"${t}"`).join(', ')} ended at rating 2 or lower.`
    );
    for (const t of weakFocusTopics) triggeringTopics.add(t);
  }

  // Strict guard mode: any single weak entry >= 30 minutes
  if (guardMode === 'strict' && strictLongWeakTopics.length > 0) {
    gateReasons.push(
      `Strict mode: ${strictLongWeakTopics.map((t) => `"${t}"`).join(', ')} spent ${cfg.strictGateWeakEntryMinMinutes}+ minutes at rating 2 or lower.`
    );
    for (const t of strictLongWeakTopics) triggeringTopics.add(t);
  }

  const gateHeld = gateReasons.length > 0;
  const finalScore = gateHeld ? Math.min(learningGrade, cfg.gateCapScore) : learningGrade;
  const result: 'green' | 'red' =
    finalScore >= cfg.greenThreshold ? 'green' : 'red';

  const averageEffectiveRating =
    evaluatedEntries.length > 0
      ? Math.round((effectiveRatingSum / evaluatedEntries.length) * 100) / 100
      : 0;

  const sanityWarning =
    totalMinutes > cfg.dailyMinutesSanityWarning
      ? `Total logged time is ${Math.round((totalMinutes / 60) * 10) / 10}h (over 10h) — double-check your minutes if that looks high.`
      : null;

  return {
    scoringVersion: 2,
    learningGrade,
    finalScore,
    result,
    totalMinutes,
    qualityMinutes,
    weakMinutes,
    weakSharePercent,
    averageEffectiveRating,
    entries: evaluatedEntries,
    gate: {
      held: gateHeld,
      reasons: gateReasons,
      triggeringTopics: Array.from(triggeringTopics),
    },
    sanityWarning,
  };
}

/**
 * Validates post-save sealed revision rules (when sealAfterSave is true):
 * - No new entries may be added.
 * - Existing entries may be deleted.
 * - Existing entries may only keep or LOWER their rating (never raise).
 * - Existing entries may only keep or LOWER their minutes (never raise).
 */
export function validateSealedRevision(
  previousEntries: readonly LearningEntry[],
  nextEntries: readonly LearningEntry[],
  sealAfterSave: boolean = APP_CONFIG.understandingLog.sealAfterSave
): { ok: true } | { ok: false; error: string } {
  if (!sealAfterSave) return { ok: true };

  const prevById = new Map(previousEntries.map((e) => [e.id, e]));
  if (nextEntries.length > previousEntries.length) {
    return {
      ok: false,
      error: 'Sealed day: new topics cannot be added after saving.',
    };
  }

  const seenIds = new Set<string>();
  for (const next of nextEntries) {
    if (seenIds.has(next.id)) {
      return { ok: false, error: 'Sealed day: duplicate entry ID detected.' };
    }
    seenIds.add(next.id);

    const prev = prevById.get(next.id);
    if (!prev) {
      return {
        ok: false,
        error: 'Sealed day: new topics cannot be added after saving.',
      };
    }
    if (next.rating > prev.rating) {
      return {
        ok: false,
        error: `Sealed day: rating for "${prev.topic}" cannot be raised after saving (use a later re-rate instead).`,
      };
    }
    if (next.minutes > prev.minutes) {
      return {
        ok: false,
        error: `Sealed day: minutes for "${prev.topic}" cannot be increased after saving.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Computes recency-weighted skill mastery from the last 10 effective ratings for `skillTag`.
 * Rating 1 maps to 0%, Rating 5 maps to 100%. Newer ratings receive higher linear weights (1..N).
 */
export function computeSkillMastery(
  goalDays: readonly GoalDay[],
  skillTag: string,
  today: string,
  openQuestionsCountForSkill: number = 0
): SkillMasteryStats {
  const cfg = APP_CONFIG.understandingLog;
  const targetLower = skillTag.trim().toLowerCase();

  const matchingRatings: Array<{ date: string; effectiveRating: UnderstandingRating }> = [];
  const sortedDays = [...goalDays]
    .filter((d) => (d.scoringVersion ?? 1) >= 2 && d.entries && d.entries.length > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (const day of sortedDays) {
    for (const entry of day.entries ?? []) {
      if (entry.skillTag.trim().toLowerCase() === targetLower) {
        matchingRatings.push({
          date: day.date,
          effectiveRating: entry.effectiveRating,
        });
      }
    }
  }

  const recent = matchingRatings.slice(-cfg.masteryRecentRatingsCount);
  if (recent.length === 0) {
    return {
      masteryPercent: null,
      ratingCount: 0,
      lastStudiedDate: null,
      daysSinceStudied: null,
      needsAttention: openQuestionsCountForSkill > 0,
    };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  recent.forEach((item, idx) => {
    const weight = idx + 1; // linear recency weight: oldest=1 .. newest=N
    weightedSum += item.effectiveRating * weight;
    weightTotal += weight;
  });

  const weightedAvg = weightedSum / weightTotal; // 1.0 .. 5.0
  const masteryPercent = Math.max(
    0,
    Math.min(100, Math.round(((weightedAvg - 1) / 4) * 100))
  );
  const lastStudiedDate = recent[recent.length - 1].date;
  const daysSinceStudied = Math.max(0, diffDays(lastStudiedDate, today));
  const needsAttention =
    openQuestionsCountForSkill > 0 ||
    daysSinceStudied >= cfg.skillUntouchedAttentionDays;

  return {
    masteryPercent,
    ratingCount: recent.length,
    lastStudiedDate,
    daysSinceStudied,
    needsAttention,
  };
}

/**
 * Formats the clipboard prompt for a stuck Open Question (3+ days open). Zero API calls.
 */
export function buildGetUnstuckPrompt(topic: string, unclearText: string): string {
  return APP_CONFIG.understandingLog.unstuckPromptTemplate
    .replace('{{topic}}', topic.trim())
    .replace('{{unclear}}', unclearText.trim());
}

/**
 * Deterministic stable hash mapping any custom skill name to one of the 6 Harbor & Sky pastel tiles.
 */
const SKILL_TILE_IDS = ['sky', 'aqua', 'periwinkle', 'mist', 'sand', 'blush'] as const;
export type SkillTilePaletteId = (typeof SKILL_TILE_IDS)[number];

export function pickSkillTilePalette(skillTag: string): SkillTilePaletteId {
  const normalized = skillTag.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return SKILL_TILE_IDS[Math.abs(hash) % SKILL_TILE_IDS.length];
}
