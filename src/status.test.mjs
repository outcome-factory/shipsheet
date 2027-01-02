import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStatus } from './status.mjs';

const limit = () => { throw new Error('gh: API rate limit exceeded for user ID 1. If you reach out to GitHub Support for help'); };
const published = { lines: { realNotes: { value: 0, items: [{ name: 'a: 1.0.0 t', ok: true }] } } };

test('a line refused by the GitHub rate limit keeps its last published answer', () => {
  const out = buildStatus(published, new Date(0), { realNotes: limit });
  assert.equal(out.lines.realNotes.value, 0);
  assert.equal(out.lines.realNotes.items.length, 1);
  assert.match(out.lines.realNotes.stale, /rate limit/i);
  assert.equal(out.lines.realNotes.error, undefined);
});

test('a rate limit with nothing published before is still an error line', () => {
  const out = buildStatus(null, new Date(0), { realNotes: limit });
  assert.match(out.lines.realNotes.error, /rate limit/i);
});

test('another fault is still an error line', () => {
  const out = buildStatus(published, new Date(0), { realNotes: () => { throw new Error('boom'); } });
  assert.equal(out.lines.realNotes.error, 'boom');
});
