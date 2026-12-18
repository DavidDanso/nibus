#!/usr/bin/env node
/**
 * Manages the AI Quiz bearer token without ever committing or logging secrets:
 *  - `node scripts/quiz-token.mjs rotate`:
 *      1. Generates a cryptographically random 32-byte base64url token
 *      2. Stores ONLY its SHA-256 hex digest in AWS SSM SecureString
 *      3. Writes the raw token to gitignored .quiz-token (mode 0600)
 *      4. Copies raw token to macOS clipboard via pbcopy and clears clipboard after 90s
 *      5. Prints a QR code for https://<site>/#connect=<token> (never printing the raw token string)
 *  - `node scripts/quiz-token.mjs sync-env`:
 *      Writes VITE_QUIZ_API_URL from `terraform output -raw quiz_api_url` into gitignored .env.local
 */
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-terminal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function getTerraformOutput(name, fallback = '') {
  try {
    return execFileSync('terraform', ['-chdir=infra/terraform', 'output', '-raw', name], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return fallback;
  }
}

function syncLocalEnv() {
  const apiUrl = process.env.QUIZ_API_URL || getTerraformOutput('quiz_api_url');
  if (!apiUrl) {
    console.error('Could not determine quiz_api_url from terraform output or QUIZ_API_URL.');
    process.exit(1);
  }
  const envPath = path.join(rootDir, '.env.local');
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const lines = existing
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith('VITE_QUIZ_API_URL='));
  lines.push(`VITE_QUIZ_API_URL=${apiUrl.replace(/\/+$/, '')}`);
  fs.writeFileSync(envPath, `${lines.join('\n')}\n`, { mode: 0o600 });
  console.log(`Updated .env.local with VITE_QUIZ_API_URL (${new URL(apiUrl).origin}).`);
}

function copyToClipboardAndAutoClear(token) {
  if (process.platform !== 'darwin') {
    console.log('Clipboard auto-copy skipped (not macOS). Raw token saved in .quiz-token (mode 600).');
    return;
  }
  const copy = spawnSync('pbcopy', [], { input: token, encoding: 'utf8' });
  if (copy.status !== 0) {
    console.warn('Warning: pbcopy failed; token is still saved in .quiz-token (mode 600).');
    return;
  }
  // Detached background cleaner that clears clipboard after 90s ONLY if it still contains this token's hash
  const tokenHash = crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  const cleanerCode = `
    const { spawnSync } = require('node:child_process');
    const crypto = require('node:crypto');
    setTimeout(() => {
      try {
        const cur = spawnSync('pbpaste', [], { encoding: 'utf8' }).stdout || '';
        const h = crypto.createHash('sha256').update(cur, 'utf8').digest('hex');
        if (h === ${JSON.stringify(tokenHash)}) {
          spawnSync('pbcopy', [], { input: '' });
        }
      } catch {}
    }, 90000);
  `;
  const child = spawn(process.execPath, ['-e', cleanerCode], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  console.log('Token copied to macOS clipboard via pbcopy (auto-clears in 90 seconds).');
}

function rotateToken() {
  const region = process.env.AWS_REGION || getTerraformOutput('aws_region', 'eu-west-1');
  const paramName =
    process.env.TOKEN_HASH_SSM_PARAM ||
    getTerraformOutput('token_hash_ssm_param', '/nimbus/quiz/token-hash');
  const siteUrl = (process.env.SITE_URL || getTerraformOutput('site_url')).replace(/\/+$/, '');

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const hashHex = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');

  const put = spawnSync(
    'aws',
    [
      'ssm',
      'put-parameter',
      '--region',
      region,
      '--name',
      paramName,
      '--type',
      'SecureString',
      '--value',
      hashHex,
      '--overwrite',
    ],
    {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  if (put.status !== 0) {
    console.error('Failed to store token hash in AWS SSM:', put.stderr);
    process.exit(1);
  }

  const tokenPath = path.join(rootDir, '.quiz-token');
  fs.writeFileSync(tokenPath, `${rawToken}\n`, { mode: 0o600 });
  fs.chmodSync(tokenPath, 0o600);

  console.log(`Rotated quiz token: SHA-256 hash stored in SSM (${paramName}, ${region}).`);
  console.log('Saved raw token locally to gitignored .quiz-token (mode 600).');

  copyToClipboardAndAutoClear(rawToken);

  if (siteUrl) {
    const connectUrl = `${siteUrl}/#connect=${rawToken}`;
    console.log(`\nScan this QR code to connect Safari on ${siteUrl} (or use Paste token in Settings for the installed iPhone app via Universal Clipboard):`);
    qrcode.generate(connectUrl, { small: true });
  } else {
    console.log('\nSite URL not available from Terraform output yet; use Settings -> Paste token from your clipboard.');
  }
}

const cmd = process.argv[2];
if (cmd === 'rotate') {
  rotateToken();
} else if (cmd === 'sync-env') {
  syncLocalEnv();
} else {
  console.error('Usage: node scripts/quiz-token.mjs <rotate|sync-env>');
  process.exit(1);
}
