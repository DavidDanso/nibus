import crypto from 'node:crypto';

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

export function constantTimeHexEqual(aHex, bHex) {
  if (typeof aHex !== 'string' || typeof bHex !== 'string') return false;
  const aClean = aHex.trim().toLowerCase();
  const bClean = bHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(aClean) || !/^[0-9a-f]{64}$/.test(bClean)) {
    return false;
  }
  const bufA = Buffer.from(aClean, 'hex');
  const bufB = Buffer.from(bClean, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function extractBearerToken(headers = {}) {
  const entry = Object.entries(headers).find(
    ([k]) => k.toLowerCase() === 'authorization'
  );
  if (!entry || typeof entry[1] !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(entry[1].trim());
  return match ? match[1] : null;
}

export function createSsmSecretProvider({
  getParameter,
  geminiKeyParam,
  tokenHashParam,
  cacheTtlMs = 60_000,
  nowFn = () => Date.now(),
}) {
  let cached = null;
  let expiresAt = 0;

  return {
    async getSecrets() {
      const now = nowFn();
      if (cached && now < expiresAt) {
        return cached;
      }
      const [geminiApiKey, tokenHash] = await Promise.all([
        getParameter(geminiKeyParam),
        getParameter(tokenHashParam),
      ]);
      cached = {
        geminiApiKey: String(geminiApiKey ?? '').trim(),
        tokenHash: String(tokenHash ?? '').trim().toLowerCase(),
      };
      expiresAt = now + cacheTtlMs;
      return cached;
    },
    clearCache() {
      cached = null;
      expiresAt = 0;
    },
  };
}
