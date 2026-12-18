const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for',
  'from', 'how', 'if', 'in', 'into', 'is', 'it', 'its', 'of', 'on', 'or', 'that',
  'the', 'their', 'them', 'this', 'to', 'what', 'when', 'where', 'which', 'why',
  'will', 'with', 'would', 'you', 'your',
]);

export function normalizeTopicKey(topic) {
  return String(topic ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stemWord(raw) {
  let word = String(raw ?? '').toLowerCase();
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

export function tokenizeStemmed(text) {
  const cleaned = String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return new Set();

  const tokens = new Set();
  for (const part of cleaned.split(' ')) {
    if (!part || part.length < 2 || STOP_WORDS.has(part)) continue;
    const stemmed = stemWord(part);
    if (stemmed.length >= 2 && !STOP_WORDS.has(stemmed)) {
      tokens.add(stemmed);
    }
  }
  return tokens;
}

export function jaccardSimilarity(a, b) {
  const setA = tokenizeStemmed(a);
  const setB = tokenizeStemmed(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function findDuplicateQuestionEntries(topicsPayload, priorStemsByTopic, threshold = 0.6) {
  const duplicates = [];

  for (const topicEntry of topicsPayload) {
    const prior = priorStemsByTopic.get(topicEntry.topicKey) ?? [];
    const seenInBatch = [];

    for (const q of topicEntry.questions) {
      let maxSim = 0;
      for (const stem of prior) {
        const sim = jaccardSimilarity(q.text, stem);
        if (sim > maxSim) maxSim = sim;
      }
      for (const prevText of seenInBatch) {
        const sim = jaccardSimilarity(q.text, prevText);
        if (sim > maxSim) maxSim = sim;
      }

      if (maxSim >= threshold) {
        duplicates.push({
          topicKey: topicEntry.topicKey,
          question: q,
          similarity: maxSim,
        });
      } else {
        seenInBatch.push(q.text);
      }
    }
  }

  return duplicates;
}
