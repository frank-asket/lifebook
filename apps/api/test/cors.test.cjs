const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allowedOrigins } = require('../dist/config/cors');

/** Run allowedOrigins with a temporary CORS_ORIGINS value, then restore the real environment. */
function withOrigins(value, run) {
  const previous = process.env.CORS_ORIGINS;
  if (value === undefined) delete process.env.CORS_ORIGINS; else process.env.CORS_ORIGINS = value;
  try { return run(); } finally {
    if (previous === undefined) delete process.env.CORS_ORIGINS; else process.env.CORS_ORIGINS = previous;
  }
}

test('production refuses to start without an explicit origin list', () => {
  for (const value of [undefined, '', '   ', ' , , ']) {
    withOrigins(value, () => assert.throws(() => allowedOrigins('production'), /CORS_ORIGINS must list/));
  }
});

test('invalid origins are rejected instead of silently allowed', () => {
  for (const value of ['https://lifebook.example/path', 'lifebook.example', '*', 'ftp://lifebook.example', 'https://lifebook.example,not-an-origin']) {
    withOrigins(value, () => assert.throws(() => allowedOrigins('production'), /invalid origin/));
  }
});

test('development falls back to the two local Next.js ports', () => {
  withOrigins(undefined, () => assert.deepEqual(allowedOrigins('development'), ['http://localhost:3000', 'http://localhost:3001']));
  withOrigins('', () => assert.deepEqual(allowedOrigins(undefined), ['http://localhost:3000', 'http://localhost:3001']));
});

test('configured origins are trimmed, de-duplicated and used as given', () => {
  withOrigins(' https://lifebook.example ,https://lifebook.example, https://marketing.example ', () =>
    assert.deepEqual(allowedOrigins('production'), ['https://lifebook.example', 'https://marketing.example']));
});
