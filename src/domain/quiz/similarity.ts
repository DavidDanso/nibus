import { APP_CONFIG } from '../../config/app-config';
import type { QuizQuestion } from '../types';

/**
 * Pure text normalization, lightweight stemming, and Jaccard token-set similarity
 * used to prevent repeated or paraphrased AI quiz questions across days.
 */

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'do',
  'does',
  'for',
  'from',
  'how',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'that',
  'the',
  'their',
  'them',
  'this',
  'to',
  'what',
  'when',
  'where',
  'which',
  'why',
  'will',
  'with',
  'would',
  'you',
  'your',
]);

/**
 * Lightweight deterministic English stemmer suitable for technical cloud/engineering text.
 */
export function stemWord(raw: string): string {
  let word = raw.toLowerCase();
  if (word.length <= 3) return word;

  if (word.endsWith('ies') && word.length > 4) {
    word = `${word.slice(0, -3)}y`;
  } else if (word.endsWith('ation') && word.length > 6) {
    word = word.slice(0, -5);
  } else if (word.endsWith('ment') && word.length > 5) {
    word = word.slice(0, -4);
  } else if (word.endsWith('ing') && word.length > 5) {
    word = word.slice(0, -3);
  } else if (word.endsWith('ed') && word.length > 4) {
    word = word.slice(0, -2);
  } else if (word.endsWith('es') && word.length > 4 && /(s|x|z|ch|sh)es$/.test(word)) {
    word = word.slice(0, -2);
  } else if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    word = word.slice(0, -1);
  } else if (word.endsWith('ly') && word.length > 4) {
    word = word.slice(0, -2);
  }

  return word;
}

/**
 * Normalizes a question or stem into a set of stemmed content tokens.
 */
export function tokenizeStemmed(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return new Set();

  const tokens = new Set<string>();
  for (const part of cleaned.split(' ')) {
    if (!part || part.length < 2 || STOP_WORDS.has(part)) continue;
    const stemmed = stemWord(part);
    if (stemmed.length >= 2 && !STOP_WORDS.has(stemmed)) {
      tokens.add(stemmed);
    }
  }
  return tokens;
}

/**
 * Computes Jaccard similarity |A ∩ B| / |A ∪ B| over stemmed token sets.
 */
export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenizeStemmed(a);
  const setB = tokenizeStemmed(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface SimilarityCheckResult {
  isDuplicate: boolean;
  maxSimilarity: number;
  matchedStem: string | null;
}

export function checkQuestionSimilarity(
  candidateText: string,
  priorStems: readonly string[],
  threshold: number = APP_CONFIG.aiQuiz.similarityThreshold
): SimilarityCheckResult {
  let maxSimilarity = 0;
  let matchedStem: string | null = null;

  for (const stem of priorStems) {
    const sim = jaccardSimilarity(candidateText, stem);
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
      matchedStem = stem;
    }
  }

  return {
    isDuplicate: maxSimilarity >= threshold,
    maxSimilarity,
    matchedStem,
  };
}

/**
 * Client-side secondary uniqueness guard:
 * Drops questions whose similarity against prior stems (or earlier accepted questions in the same batch)
 * meets or exceeds `threshold`, while NEVER dropping a topic below `minCountByTopic` (if dropping would
 * go below the minimum, keeps the least-similar candidates).
 */
export function filterDuplicateQuestionsClientSide(params: {
  questions: readonly QuizQuestion[];
  priorStemsByTopic: ReadonlyMap<string, readonly string[]> | Record<string, readonly string[]>;
  minCountByTopic: ReadonlyMap<string, number> | Record<string, number>;
  threshold?: number;
}): {
  kept: QuizQuestion[];
  droppedIds: string[];
} {
  const threshold = params.threshold ?? APP_CONFIG.aiQuiz.similarityThreshold;
  const getPrior = (key: string): readonly string[] => {
    const src = params.priorStemsByTopic;
    if (src instanceof Map) return src.get(key) ?? [];
    return (src as Record<string, readonly string[]>)[key] ?? [];
  };
  const getMin = (key: string): number => {
    const src = params.minCountByTopic;
    if (src instanceof Map) return src.get(key) ?? APP_CONFIG.aiQuiz.minQuestionsPerQuizzedTopic;
    return (src as Record<string, number>)[key] ?? APP_CONFIG.aiQuiz.minQuestionsPerQuizzedTopic;
  };

  const byTopic = new Map<string, QuizQuestion[]>();
  for (const q of params.questions) {
    const list = byTopic.get(q.topicKey) ?? [];
    list.push(q);
    byTopic.set(q.topicKey, list);
  }

  const kept: QuizQuestion[] = [];
  const droppedIds: string[] = [];

  for (const [topicKey, topicQuestions] of byTopic.entries()) {
    const prior = getPrior(topicKey);
    const minRequired = Math.min(getMin(topicKey), topicQuestions.length);

    const scored = topicQuestions.map((q, index) => {
      const priorCheck = checkQuestionSimilarity(q.text, prior, threshold);
      let intraMax = 0;
      for (let j = 0; j < index; j += 1) {
        const sim = jaccardSimilarity(q.text, topicQuestions[j].text);
        if (sim > intraMax) intraMax = sim;
      }
      const maxSim = Math.max(priorCheck.maxSimilarity, intraMax);
      return { question: q, index, maxSim, isDup: maxSim >= threshold };
    });

    const unique = scored.filter((s) => !s.isDup);
    if (unique.length >= minRequired) {
      for (const s of scored) {
        if (s.isDup) {
          droppedIds.push(s.question.id);
        } else {
          kept.push(s.question);
        }
      }
    } else {
      // Keep all unique ones, then fill remaining slots with least-similar duplicates
      const dupsSorted = scored
        .filter((s) => s.isDup)
        .sort((a, b) => a.maxSim - b.maxSim || a.index - b.index);
      const needed = minRequired - unique.length;
      const keepIdSet = new Set([
        ...unique.map((u) => u.question.id),
        ...dupsSorted.slice(0, needed).map((d) => d.question.id),
      ]);
      for (const s of scored) {
        if (keepIdSet.has(s.question.id)) {
          kept.push(s.question);
        } else {
          droppedIds.push(s.question.id);
        }
      }
    }
  }

  return { kept, droppedIds };
}

/**
 * Truncates a question text into a stored history stem (first 160 chars).
 */
export function toHistoryStem(text: string): string {
  const max = APP_CONFIG.aiQuiz.historyStemMaxChars;
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}
