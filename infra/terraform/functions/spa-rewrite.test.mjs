import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fnPath = path.join(__dirname, 'spa-rewrite.js');
const source = fs.readFileSync(fnPath, 'utf8');

function invokeHandler(uri) {
  const context = vm.createContext({});
  vm.runInContext(source, context, { filename: 'spa-rewrite.js' });
  const event = { request: { uri, method: 'GET', headers: {} } };
  return context.handler(event);
}

test('CloudFront SPA viewer-request rewrite function', () => {
  const cases = [
    { input: '/', expected: '/index.html' },
    { input: '/history', expected: '/index.html' },
    { input: '/career/', expected: '/index.html' },
    { input: '/settings', expected: '/index.html' },
    { input: '/money/week', expected: '/index.html' },
    { input: '/assets/a.js', expected: '/assets/a.js' },
    { input: '/manifest.webmanifest', expected: '/manifest.webmanifest' },
    { input: '/sw.js', expected: '/sw.js' },
    { input: '/nope.js', expected: '/nope.js' },
    { input: '/assets/does-not-exist.js', expected: '/assets/does-not-exist.js' },
    { input: '/favicon.svg', expected: '/favicon.svg' },
    { input: '/icons/icon-512.png', expected: '/icons/icon-512.png' },
  ];

  for (const { input, expected } of cases) {
    const result = invokeHandler(input);
    assert.equal(
      result.uri,
      expected,
      `Expected URI "${input}" to rewrite to "${expected}", got "${result.uri}"`
    );
  }
});
