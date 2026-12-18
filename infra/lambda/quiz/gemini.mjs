const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiApiError extends Error {
  constructor(message, { statusCode = 502, code = 'UPSTREAM_ERROR', retryable = true } = {}) {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

function isModelUnavailableResponse(status, bodyText) {
  if (status === 404 || status === 503 || status === 429) return true;
  if (status === 400) {
    const lower = String(bodyText ?? '').toLowerCase();
    return (
      lower.includes('model') &&
      (lower.includes('not found') ||
        lower.includes('unavailable') ||
        lower.includes('deprecated') ||
        lower.includes('not supported'))
    );
  }
  return false;
}

export async function callGeminiJson({
  apiKey,
  model,
  fallbackModel,
  prompt,
  responseJsonSchema,
  temperature,
  maxOutputTokens,
  timeoutMs = 35_000,
  fetchFn = fetch,
  apiBase = DEFAULT_GEMINI_BASE,
  validateParsed,
}) {
  if (!apiKey || apiKey === 'PLACEHOLDER_SET_VIA_SCRIPT') {
    throw new GeminiApiError('Gemini API key is not configured.', {
      statusCode: 502,
      code: 'GEMINI_NOT_CONFIGURED',
      retryable: false,
    });
  }

  const modelsToTry = [model];
  if (fallbackModel && fallbackModel !== model) {
    modelsToTry.push(fallbackModel);
  }

  let lastError = null;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    const activeModel = modelsToTry[mIdx];
    const hasNextModel = mIdx < modelsToTry.length - 1;

    // Retry once on invalid JSON or non-STOP finish reason
    const perModelTimeoutMs = hasNextModel ? Math.min(timeoutMs, 15_000) : timeoutMs;
    const supportsLowThinking =
      !activeModel.includes('lite') &&
      (activeModel.startsWith('gemini-3') || activeModel.startsWith('gemini-4'));
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), perModelTimeoutMs);

      try {
        const url = `${apiBase.replace(/\/+$/, '')}/${encodeURIComponent(activeModel)}:generateContent`;
        const generationConfig = {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
          responseJsonSchema,
          ...(supportsLowThinking ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}),
        };
        const res = await fetchFn(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig,
          }),
          signal: controller.signal,
        });

        const rawText = await res.text();
        if (!res.ok) {
          if (hasNextModel && isModelUnavailableResponse(res.status, rawText)) {
            lastError = new GeminiApiError(`Model ${activeModel} unavailable (${res.status})`, {
              statusCode: 502,
              code: 'MODEL_UNAVAILABLE',
              retryable: true,
            });
            break; // switch to fallbackModel
          }
          if (res.status === 429) {
            throw new GeminiApiError('Gemini upstream rate limit reached.', {
              statusCode: 502,
              code: 'UPSTREAM_RATE_LIMIT',
              retryable: true,
            });
          }
          throw new GeminiApiError(`Gemini upstream returned HTTP ${res.status}.`, {
            statusCode: 502,
            code: 'UPSTREAM_HTTP_ERROR',
            retryable: res.status >= 500 || res.status === 408,
          });
        }

        let envelope;
        try {
          envelope = JSON.parse(rawText);
        } catch {
          lastError = new GeminiApiError('Gemini returned non-JSON envelope.', {
            statusCode: 502,
            code: 'INVALID_MODEL_OUTPUT',
            retryable: true,
          });
          continue;
        }

        const candidate = envelope?.candidates?.[0];
        const finishReason = candidate?.finishReason;
        const textPart = candidate?.content?.parts
          ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
          .join('')
          .trim();

        if (!textPart || (finishReason && finishReason !== 'STOP')) {
          lastError = new GeminiApiError(
            `Gemini candidate incomplete (finishReason=${String(finishReason ?? 'UNKNOWN')}).`,
            {
              statusCode: 502,
              code: 'INVALID_MODEL_OUTPUT',
              retryable: true,
            }
          );
          continue;
        }

        let parsed;
        try {
          parsed = JSON.parse(textPart);
        } catch {
          lastError = new GeminiApiError('Gemini returned invalid structured JSON.', {
            statusCode: 502,
            code: 'INVALID_MODEL_OUTPUT',
            retryable: true,
          });
          continue;
        }

        if (validateParsed) {
          const check = validateParsed(parsed);
          if (!check.ok) {
            lastError = new GeminiApiError(check.error || 'Model output failed schema validation.', {
              statusCode: 502,
              code: 'INVALID_MODEL_OUTPUT',
              retryable: true,
            });
            continue;
          }
          return { data: check.data, model: activeModel };
        }

        return { data: parsed, model: activeModel };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          if (hasNextModel) {
            lastError = new GeminiApiError(`Model ${activeModel} timed out.`, {
              statusCode: 504,
              code: 'UPSTREAM_TIMEOUT',
              retryable: true,
            });
            break; // switch to fallbackModel
          }
          throw new GeminiApiError('Gemini request timed out.', {
            statusCode: 504,
            code: 'UPSTREAM_TIMEOUT',
            retryable: true,
          });
        }
        if (err instanceof GeminiApiError) {
          if (err.code === 'INVALID_MODEL_OUTPUT' && attempt === 0) {
            lastError = err;
            continue;
          }
          throw err;
        }
        throw new GeminiApiError('Failed to reach Gemini API.', {
          statusCode: 502,
          code: 'UPSTREAM_NETWORK_ERROR',
          retryable: true,
        });
      } finally {
        clearTimeout(timer);
      }
    }
  }

  throw (
    lastError ??
    new GeminiApiError('Gemini failed to return a valid response.', {
      statusCode: 502,
      code: 'INVALID_MODEL_OUTPUT',
      retryable: true,
    })
  );
}
