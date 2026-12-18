#!/usr/bin/env node
/**
 * Asserts strict parity between:
 *  - infra/terraform/headers/csp.txt (single source of truth for CSP)
 *  - infra/terraform/cloudfront.tf (CloudFront Response Headers Policy)
 *  - public/_headers (Netlify / Cloudflare Pages)
 *  - vercel.json (Vercel)
 *
 * Exits 0 on exact normalized parity, or prints a clear diff and exits 1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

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

function parseNetlifyHeaders(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const headers = {};
  let inRootBlock = false;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (!line.startsWith(' ') && !line.startsWith('\t')) {
      inRootBlock = trimmed === '/*';
      continue;
    }

    if (inRootBlock) {
      const idx = trimmed.indexOf(':');
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim().toLowerCase();
        const val = trimmed.slice(idx + 1).trim();
        headers[key] = val;
      }
    }
  }
  return headers;
}

function parseVercelHeaders(filePath) {
  const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const rootRule = (json.headers ?? []).find((rule) => rule.source === '/(.*)');
  const headers = {};
  for (const item of rootRule?.headers ?? []) {
    headers[String(item.key).toLowerCase()] = String(item.value);
  }
  return headers;
}

const STATIC_QUIZ_ORIGIN_WILDCARD = 'https://*.lambda-url.eu-west-1.on.aws';

function resolveStaticCsp(cspTemplate) {
  return cspTemplate.replaceAll('__QUIZ_ORIGIN__', STATIC_QUIZ_ORIGIN_WILDCARD);
}

function parseVitePreviewCsp(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  const match = src.match(/'Content-Security-Policy'\s*:\s*\n?\s*"([^"]+)"/);
  if (!match) {
    throw new Error('Could not find Content-Security-Policy in vite.config.ts');
  }
  return { 'content-security-policy': match[1] };
}

function parseTerraformHeaders(cloudfrontTfPath, cspTxtPath) {
  const tf = fs.readFileSync(cloudfrontTfPath, 'utf8');
  const cspRaw = fs.readFileSync(cspTxtPath, 'utf8');

  if (!tf.includes('file("${path.module}/headers/csp.txt")')) {
    throw new Error(
      'infra/terraform/cloudfront.tf must load CSP directly from headers/csp.txt'
    );
  }
  if (!cspRaw.includes('__QUIZ_ORIGIN__') || !tf.includes('"__QUIZ_ORIGIN__"')) {
    throw new Error(
      'infra/terraform/headers/csp.txt and cloudfront.tf must wire the __QUIZ_ORIGIN__ placeholder'
    );
  }

  const extractQuoted = (pattern, label) => {
    const match = tf.match(pattern);
    if (!match) {
      throw new Error(`Could not find ${label} in infra/terraform/cloudfront.tf`);
    }
    return match[1];
  };

  const headers = {
    'content-security-policy': resolveStaticCsp(cspRaw),
    'x-content-type-options': tf.includes('content_type_options') ? 'nosniff' : '',
    'x-frame-options': extractQuoted(/frame_option\s*=\s*"([^"]+)"/, 'frame_option'),
    'referrer-policy': extractQuoted(/referrer_policy\s*=\s*"([^"]+)"/, 'referrer_policy'),
    'permissions-policy': extractQuoted(
      /permissions_policy_header\s*=\s*"([^"]+)"/,
      'permissions_policy_header'
    ),
    'x-robots-tag': extractQuoted(/robots_tag_header\s*=\s*"([^"]+)"/, 'robots_tag_header'),
  };

  return headers;
}

const cspTxtPath = path.join(rootDir, 'infra/terraform/headers/csp.txt');
const cloudfrontTfPath = path.join(rootDir, 'infra/terraform/cloudfront.tf');
const netlifyHeadersPath = path.join(rootDir, 'public/_headers');
const vercelJsonPath = path.join(rootDir, 'vercel.json');
const viteConfigPath = path.join(rootDir, 'vite.config.ts');

const expected = parseTerraformHeaders(cloudfrontTfPath, cspTxtPath);
const targets = [
  { name: 'public/_headers', headers: parseNetlifyHeaders(netlifyHeadersPath), keys: null },
  { name: 'vercel.json', headers: parseVercelHeaders(vercelJsonPath), keys: null },
  { name: 'vite.config.ts', headers: parseVitePreviewCsp(viteConfigPath), keys: ['content-security-policy'] },
];

const SHARED_HEADERS = [
  'content-security-policy',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
  'x-robots-tag',
];

const mismatches = [];

for (const target of targets) {
  const keysToCheck = target.keys ?? SHARED_HEADERS;
  for (const key of keysToCheck) {
    const expectedVal =
      key === 'content-security-policy'
        ? normalizeCsp(expected[key])
        : normalize(expected[key]);
    const actualVal =
      key === 'content-security-policy'
        ? normalizeCsp(target.headers[key])
        : normalize(target.headers[key]);

    if (expectedVal !== actualVal) {
      mismatches.push({
        target: target.name,
        header: key,
        expected: expectedVal || '<missing>',
        actual: actualVal || '<missing>',
      });
    }
  }
}

if (mismatches.length > 0) {
  console.error('Security header parity check FAILED:\n');
  for (const m of mismatches) {
    console.error(`  [${m.target}] ${m.header}`);
    console.error(`    expected (Terraform): ${m.expected}`);
    console.error(`    actual              : ${m.actual}\n`);
  }
  process.exit(1);
}

console.log(
  `Header parity OK across infra/terraform/headers/csp.txt, infra/terraform/cloudfront.tf, public/_headers, vercel.json, and vite.config.ts (${SHARED_HEADERS.length} headers verified).`
);
