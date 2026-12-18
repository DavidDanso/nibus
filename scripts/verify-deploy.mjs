#!/usr/bin/env node
/**
 * Post-deploy live verification script for Nimbus on CloudFront/HTTPS.
 * Reads SITE_URL from process.env.SITE_URL (or argv[2]).
 *
 * Verifies:
 *  - HTTP 200 and exact security headers (CSP equal to infra/terraform/headers/csp.txt,
 *    HSTS, nosniff, DENY, no-referrer, Permissions-Policy, X-Robots-Tag) on /, /history, /settings
 *  - Cache-Control: no-cache on /index.html (and /)
 *  - Real /assets/*.js chunk returns JS content-type + immutable cache header
 *  - /assets/does-not-exist.js returns HTTP 404 (not HTML)
 *  - /manifest.webmanifest returns HTTP 200 with application/manifest+json
 *  - HTTP -> HTTPS redirect on http://<host>/
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const rawSiteUrl = process.env.SITE_URL || process.argv[2];
if (!rawSiteUrl) {
  console.error('Usage: SITE_URL=https://<domain> node scripts/verify-deploy.mjs');
  process.exit(1);
}

const siteUrl = rawSiteUrl.replace(/\/+$/, '');
const parsedUrl = new URL(siteUrl);
if (parsedUrl.protocol !== 'https:') {
  console.error(`SITE_URL must use https:// (got ${siteUrl})`);
  process.exit(1);
}

function normalize(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeCsp(value) {
  return normalize(value)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .join('; ');
}

const rawCspTemplate = fs.readFileSync(
  path.join(rootDir, 'infra/terraform/headers/csp.txt'),
  'utf8'
);
const rawQuizApiUrl = (process.env.QUIZ_API_URL || '').trim();
const expectedQuizOrigin = rawQuizApiUrl ? new URL(rawQuizApiUrl).origin : null;
const expectedCsp = expectedQuizOrigin
  ? normalizeCsp(rawCspTemplate.replaceAll('__QUIZ_ORIGIN__', expectedQuizOrigin))
  : null;

function assertCspMatches(actualHeader, routeLabel) {
  const normalizedActual = normalizeCsp(actualHeader);
  if (expectedCsp) {
    assert.equal(
      normalizedActual,
      expectedCsp,
      `${routeLabel}: Content-Security-Policy does not match infra/terraform/headers/csp.txt with QUIZ_API_URL origin`
    );
    return;
  }
  const escapedTemplate = normalizeCsp(rawCspTemplate)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace('__QUIZ_ORIGIN__', 'https://[a-z0-9-]+\\.lambda-url\\.[a-z0-9-]+\\.on\\.aws');
  assert.match(
    normalizedActual,
    new RegExp(`^${escapedTemplate}$`),
    `${routeLabel}: Content-Security-Policy does not match infra/terraform/headers/csp.txt pattern`
  );
}

function assertSecurityHeaders(res, routeLabel) {
  const h = res.headers;
  assertCspMatches(h.get('content-security-policy'), routeLabel);
  assert.match(
    normalize(h.get('strict-transport-security')),
    /max-age=31536000/i,
    `${routeLabel}: missing or invalid Strict-Transport-Security`
  );
  assert.equal(
    normalize(h.get('x-content-type-options')).toLowerCase(),
    'nosniff',
    `${routeLabel}: X-Content-Type-Options must be nosniff`
  );
  assert.equal(
    normalize(h.get('x-frame-options')).toUpperCase(),
    'DENY',
    `${routeLabel}: X-Frame-Options must be DENY`
  );
  assert.equal(
    normalize(h.get('referrer-policy')).toLowerCase(),
    'no-referrer',
    `${routeLabel}: Referrer-Policy must be no-referrer`
  );
  assert.equal(
    normalize(h.get('permissions-policy')),
    'camera=(), microphone=(), geolocation=(), payment=()',
    `${routeLabel}: Permissions-Policy mismatch`
  );
  assert.equal(
    normalize(h.get('x-robots-tag')).toLowerCase(),
    'noindex, nofollow',
    `${routeLabel}: X-Robots-Tag must be noindex, nofollow`
  );
}

async function main() {
  console.log(`Verifying live deployment at ${siteUrl}...`);

  // 1. Verify SPA routes return HTTP 200, text/html, and all security headers
  let rootHtml = '';
  for (const route of ['/', '/history', '/settings']) {
    const res = await fetch(`${siteUrl}${route}`, { redirect: 'manual' });
    assert.equal(res.status, 200, `${route}: expected HTTP 200, got ${res.status}`);
    assert.match(
      res.headers.get('content-type') ?? '',
      /text\/html/i,
      `${route}: expected text/html`
    );
    assertSecurityHeaders(res, route);
    const body = await res.text();
    if (route === '/') {
      rootHtml = body;
      assert.match(
        res.headers.get('cache-control') ?? '',
        /no-cache/i,
        '/: expected Cache-Control to include no-cache'
      );
    }
    console.log(`  OK  GET ${route} -> 200 + all security headers`);
  }

  // 2. Verify /index.html explicitly serves no-cache
  {
    const res = await fetch(`${siteUrl}/index.html`, { redirect: 'manual' });
    assert.equal(res.status, 200, `/index.html: expected HTTP 200, got ${res.status}`);
    assert.match(
      res.headers.get('cache-control') ?? '',
      /no-cache/i,
      '/index.html: expected Cache-Control to include no-cache'
    );
    console.log('  OK  GET /index.html -> 200 + Cache-Control: no-cache');
  }

  // 3. Verify a real built JS asset under /assets/ has JS MIME type + immutable cache
  const assetMatch = rootHtml.match(/(?:src|href)="(\/assets\/[^"]+\.js)"/);
  assert.ok(assetMatch, 'Could not locate a /assets/*.js script tag inside / HTML');
  const assetPath = assetMatch[1];
  {
    const res = await fetch(`${siteUrl}${assetPath}`, { redirect: 'manual' });
    assert.equal(res.status, 200, `${assetPath}: expected HTTP 200, got ${res.status}`);
    assert.match(
      res.headers.get('content-type') ?? '',
      /javascript/i,
      `${assetPath}: expected JavaScript content-type, got ${res.headers.get('content-type')}`
    );
    const cc = res.headers.get('cache-control') ?? '';
    assert.match(cc, /immutable/i, `${assetPath}: expected immutable Cache-Control, got "${cc}"`);
    assert.match(
      cc,
      /max-age=31536000/i,
      `${assetPath}: expected max-age=31536000 Cache-Control, got "${cc}"`
    );
    assertSecurityHeaders(res, assetPath);
    console.log(`  OK  GET ${assetPath} -> 200 + JS MIME + immutable cache`);
  }

  // 4. Verify missing asset returns true HTTP 404 (not SPA HTML fallback)
  {
    const res = await fetch(`${siteUrl}/assets/does-not-exist.js`, { redirect: 'manual' });
    assert.equal(
      res.status,
      404,
      `/assets/does-not-exist.js: expected HTTP 404, got ${res.status}`
    );
    const ct = res.headers.get('content-type') ?? '';
    assert.ok(
      !ct.toLowerCase().includes('text/html'),
      `/assets/does-not-exist.js: expected non-HTML 404 response, got content-type "${ct}"`
    );
    console.log('  OK  GET /assets/does-not-exist.js -> 404 (not HTML)');
  }

  // 5. Verify web app manifest content-type
  {
    const res = await fetch(`${siteUrl}/manifest.webmanifest`, { redirect: 'manual' });
    assert.equal(
      res.status,
      200,
      `/manifest.webmanifest: expected HTTP 200, got ${res.status}`
    );
    assert.match(
      res.headers.get('content-type') ?? '',
      /application\/manifest\+json/i,
      `/manifest.webmanifest: expected application/manifest+json, got ${res.headers.get('content-type')}`
    );
    console.log('  OK  GET /manifest.webmanifest -> 200 + application/manifest+json');
  }

  // 6. Verify HTTP -> HTTPS redirect
  {
    const httpUrl = `http://${parsedUrl.host}/`;
    const res = await fetch(httpUrl, { redirect: 'manual' });
    assert.ok(
      res.status === 301 || res.status === 308 || res.status === 302,
      `HTTP redirect: expected 301/308/302 from ${httpUrl}, got ${res.status}`
    );
    const location = res.headers.get('location') ?? '';
    assert.ok(
      location.startsWith(`https://${parsedUrl.host}`),
      `HTTP redirect: expected Location starting with https://${parsedUrl.host}, got "${location}"`
    );
    console.log(`  OK  GET ${httpUrl} -> ${res.status} -> ${location}`);
  }

  console.log('\nAll live deployment verification checks passed.');
}

main().catch((err) => {
  console.error('\nLive deployment verification FAILED:', err.message);
  process.exit(1);
});
