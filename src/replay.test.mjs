import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replay } from './replay.mjs';
import { buildStatus, pastNotes } from './status.mjs';

const past = JSON.parse(readFileSync(new URL('./fixtures/past-notes.json', import.meta.url), 'utf8')).entries;

test('the replay gives 51 of 51 equal notes', () => {
  assert.equal(past.length, 51);
  const items = replay(past);
  assert.equal(items.length, 51);
  assert.equal(items.filter(i => i.ok).length, 51);
});

test('a planted changed title makes the replay fail', () => {
  const planted = structuredClone(past);
  planted[7].title = `${planted[7].title} changed`;
  const items = replay(past, planted);
  assert.equal(items.filter(i => !i.ok).length, 1);
  assert.equal(items[7].ok, false);
});

test('the pastNotes line has 51 named items, and one planted title makes one not ok', () => {
  const line = pastNotes();
  assert.equal(line.items.length, 51);
  assert.equal(line.value, 51);
  assert.ok(line.items.every(i => i.name === `${past[line.items.indexOf(i)].version} ${past[line.items.indexOf(i)].title}` && i.ok === true));
  const planted = structuredClone(past);
  planted[3].title = 'A different title';
  const bad = pastNotes(past, planted);
  assert.equal(bad.items.length, 51);
  assert.equal(bad.items.filter(i => !i.ok).length, 1);
  assert.equal(bad.items[3].ok, false);
  assert.equal(bad.value, 50);
});

test('the job keeps a line another ticket added and publishes a failure reason', () => {
  const existing = { writtenAt: 'old', lines: { other: { value: 2, items: [{ name: 'a', ok: true }] } } };
  const s = buildStatus(existing, new Date('2027-01-01T00:00:00Z'));
  assert.equal(s.writtenAt, '2027-01-01T00:00:00.000Z');
  assert.deepEqual(s.lines.other, existing.lines.other);
  assert.equal(s.lines.pastNotes.value, 51);
  const failed = buildStatus(null, new Date(), { pastNotes: () => { throw new Error('fixture unreadable'); } });
  assert.deepEqual(failed.lines.pastNotes, { value: 0, items: [], error: 'fixture unreadable' });
});
