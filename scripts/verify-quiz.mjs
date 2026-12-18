#!/usr/bin/env node
/**
 * Live verification & selftest for the AI Quiz Lambda Function URL.
 *  - Always checks:
 *      1. Unauthenticated GET /v1/health returns HTTP 401
 *      2. CORS preflight OPTIONS from SITE_URL succeeds with expected headers
 *  - When local .quiz-token is present (never in CI):
 *      3. Authenticated GET /v1/health returns 200 with model + usage counts
 *      4. Tiny real generation + grading round with a throwaway topic (prints ONLY pass/fail & counts, never model text or secrets)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function getTerraformOutput(name) {
  try {
    return execFileSync('terraform', ['-chdir=infra/terraform', 'output', '-raw', name], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

async function main() {
  const apiUrl = (process.env.QUIZ_API_URL || getTerraformOutput('quiz_api_url')).replace(/\/+$/, '');
  const siteUrl = (process.env.SITE_URL || getTerraformOutput('site_url')).replace(/\/+$/, '');
  const isCi = Boolean(process.env.CI);
  const runSelftest = process.argv.includes('--selftest') || !isCi;

  if (!apiUrl || !siteUrl) {
    console.error('Usage: QUIZ_API_URL=https://... SITE_URL=https://... node scripts/verify-quiz.mjs [--selftest]');
    process.exit(1);
  }

  const siteOrigin = new URL(siteUrl).origin;
  const apiOrigin = new URL(apiUrl).origin;
  console.log(`Verifying AI Quiz API at ${apiOrigin} (allowed origin ${siteOrigin})...`);

  // 1. Unauthenticated request must return 401
  {
    const res = await fetch(`${apiUrl}/v1/health`, {
      method: 'GET',
      headers: { Origin: siteOrigin },
    });
    assert.equal(res.status, 401, `Unauthenticated /v1/health: expected 401, got ${res.status}`);
    const body = await res.json();
    assert.equal(body?.error?.code, 'UNAUTHORIZED');
    console.log('  OK  Unauthenticated GET /v1/health -> 401 UNAUTHORIZED');
  }

  // 2. CORS preflight from allowed origin must succeed
  {
    const res = await fetch(`${apiUrl}/v1/quiz/questions`, {
      method: 'OPTIONS',
      headers: {
        Origin: siteOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert.ok(
      res.status === 200 || res.status === 204,
      `CORS preflight: expected 200/204, got ${res.status}`
    );
    const acao = res.headers.get('access-control-allow-origin');
    assert.equal(acao, siteOrigin, `CORS preflight: expected Access-Control-Allow-Origin=${siteOrigin}, got "${acao}"`);
    console.log(`  OK  OPTIONS /v1/quiz/questions preflight -> ${res.status} (ACAO=${siteOrigin})`);
  }

  const tokenFile = path.join(rootDir, '.quiz-token');
  if (isCi || !runSelftest || !fs.existsSync(tokenFile)) {
    console.log('Unauthenticated checks passed (authenticated selftest skipped in CI or without .quiz-token).');
    return;
  }

  const token = fs.readFileSync(tokenFile, 'utf8').trim();
  assert.ok(token.length >= 32, '.quiz-token is empty or invalid');

  // 3. Authenticated /v1/health
  {
    const res = await fetch(`${apiUrl}/v1/health`, {
      method: 'GET',
      headers: {
        Origin: siteOrigin,
        Authorization: `Bearer ${token}`,
      },
    });
    assert.equal(res.status, 200, `Authenticated /v1/health: expected 200, got ${res.status}`);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.model === 'string' && body.model.length > 0);
    console.log(
      `  OK  Authenticated GET /v1/health -> 200 (model=${body.model}, usage: gen ${body.usage.generateUsed}/${body.usage.generateLimit}, grade ${body.usage.gradeUsed}/${body.usage.gradeLimit})`
    );
  }

  // 4. Tiny real generation + grading selftest (never prints model text or secrets)
  const todayStr = new Date().toISOString().slice(0, 10);
  const genRes = await fetch(`${apiUrl}/v1/quiz/questions`, {
    method: 'POST',
    headers: {
      Origin: siteOrigin,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      date: todayStr,
      topics: [
        {
          topicKey: 'selftest dns ttl',
          topic: 'DNS TTL caching',
          skillTag: 'Networking',
          minutes: 25,
          selfRating: 3,
          unclear: 'Propagation delay during record cutover',
          count: 1,
          history: [],
          recentAngles: [],
        },
      ],
    }),
  });
  assert.equal(genRes.status, 200, `Selftest generate: expected 200, got ${genRes.status}`);
  const genBody = await genRes.json();
  const q = genBody?.topics?.[0]?.questions?.[0];
  assert.ok(q && typeof q.id === 'string' && typeof q.text === 'string', 'Selftest generate returned no valid question');
  console.log(
    `  OK  Selftest POST /v1/quiz/questions -> 200 (model=${genBody.model}, questions=${genBody.topics[0].questions.length}, usage gen=${genBody.usage.generateUsed}/${genBody.usage.generateLimit})`
  );

  const gradeRes = await fetch(`${apiUrl}/v1/quiz/grade`, {
    method: 'POST',
    headers: {
      Origin: siteOrigin,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      date: todayStr,
      items: [
        {
          questionId: q.id,
          topicKey: 'selftest dns ttl',
          topic: 'DNS TTL caching',
          skillTag: 'Networking',
          text: q.text,
          modelAnswer: q.modelAnswer,
          rubric: q.rubric,
          answer: 'Lower the TTL well ahead of the cutover so resolvers refresh quickly, then raise it back afterward to reduce lookup latency and query load.',
          dontKnow: false,
        },
      ],
    }),
  });
  assert.equal(gradeRes.status, 200, `Selftest grade: expected 200, got ${gradeRes.status}`);
  const gradeBody = await gradeRes.json();
  assert.equal(gradeBody.grades?.length, 1, 'Selftest grade expected 1 grade');
  console.log(
    `  OK  Selftest POST /v1/quiz/grade -> 200 (model=${gradeBody.model}, grades=${gradeBody.grades.length}, usage grade=${gradeBody.usage.gradeUsed}/${gradeBody.usage.gradeLimit})`
  );
  console.log('\nAll AI Quiz live verification & selftest checks PASSED.');
}

main().catch((err) => {
  console.error('\nAI Quiz verification FAILED:', err.message);
  process.exit(1);
});
