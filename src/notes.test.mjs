import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRelease } from './notes.mjs';

const feat = (title, extra = {}) => ({ kind: 'feature', title, sentence: `${title} now works.`, picture: `https://example.test/${title}.svg`, from: 'org/app', merged: '2027-01-01T00:00:00Z', ...extra });
const base = { version: '0.4.0', date: '2027-01-02' };

test('a feature note is in the text, the feed and shipsheet.json', () => {
  const r = buildRelease({ ...base, changes: [feat('Export'), { kind: 'fix', from: 'org/app' }] });
  assert.match(r.text, /^## What's new in v0\.4\.0/);
  assert.deepEqual(r.feed.entries.map(e => e.title), ['Export']);
  assert.deepEqual(r.shipsheet, { version: '0.4.0', notes: [{ title: 'Export', sentence: 'Export now works.', kind: 'feature', from: 'org/app' }] });
});

test('a release with nothing new still has shipsheet.json with an empty list, and carries the feed forward', () => {
  const feed = { entries: [{ version: '0.3.0', date: '2026-12-01', title: 'Old', sentence: 'Old works.' }] };
  const r = buildRelease({ version: '0.3.1', date: '2027-01-02', changes: [{ kind: 'fix', from: 'org/app' }], feed });
  assert.deepEqual(r.shipsheet, { version: '0.3.1', notes: [] });
  assert.equal(r.text, '');
  assert.deepEqual(r.feed, feed);
});

test('new notes go on top of the carried feed, and a repeated title keeps only the oldest', () => {
  const feed = { entries: [{ version: '0.3.0', date: '2026-12-01', title: 'Export', sentence: 'Other.' }] };
  const r = buildRelease({ ...base, changes: [feat('Share'), feat('export')], feed });
  assert.deepEqual(r.feed.entries.map(e => `${e.version} ${e.title}`), ['0.4.0 Share', '0.3.0 Export']);
});

test('a second repository sends notes, named by its full name', () => {
  const r = buildRelease({ ...base, changes: [feat('One'), feat('Two', { from: 'org/other' })] });
  assert.deepEqual(r.shipsheet.notes.map(n => n.from).sort(), ['org/app', 'org/other']);
});

test('a note is held until its outcome is done, then announced by the next release', () => {
  const held = buildRelease({ ...base, changes: [feat('Later', { outcome: 'OUT-1' })], states: { 'OUT-1': 'open' } });
  assert.equal(held.feed.entries.length, 0);
  assert.equal(held.held.length, 1);
  const next = buildRelease({ version: '0.4.1', date: '2027-01-03', changes: [], held: held.held, states: { 'OUT-1': 'done' } });
  assert.deepEqual(next.feed.entries.map(e => `${e.version} ${e.title}`), ['0.4.1 Later']);
  assert.equal(next.shipsheet.notes[0].from, 'org/app');
  const gone = buildRelease({ version: '0.4.1', date: '2027-01-03', held: held.held, states: { 'OUT-1': 'cancelled' } });
  assert.equal(gone.feed.entries.length, 0);
  assert.equal(gone.dropped.length, 1);
});

test('an outcome whose state is unknown keeps its note held', () => {
  const r = buildRelease({ ...base, changes: [feat('Later', { outcome: 'OUT-2' })] });
  assert.equal(r.held.length, 1);
  assert.deepEqual(r.unread, ['OUT-2']);
});

test('the same note from two changes is announced once', () => {
  const c = { kind: 'feature', title: 'Export a board', sentence: 'Export a board as CSV.', picture: 'a.svg', from: 'o/r' };
  const r = buildRelease({ version: '0.2.0', date: '2027-01-01', changes: [{ ...c, number: 1, merged: '' }, { ...c, number: 2, merged: '2027-01-01T00:00:00Z' }] });
  assert.equal(r.shipsheet.notes.length, 1);
  assert.equal(r.feed.entries.length, 1);
});

test('a picture path becomes the address of the file at the release tag, in the feed and the text', () => {
  const r = buildRelease({ version: '1.2.0', date: '2027-01-02', repo: 'owner/repo', changes: [feat('Pic', { picture: '.github/notes/x.svg', from: 'owner/repo' })] });
  const url = 'https://raw.githubusercontent.com/owner/repo/v1.2.0/.github/notes/x.svg';
  assert.equal(r.feed.entries[0].picture, url);
  assert.match(r.text, new RegExp(`\\[Picture\\]\\(${url.replace(/\./g, '\\.')}\\)`));
});

test('an address that already opens stays as it is, and a carried relative path gets the tag of its own release', () => {
  const feed = { entries: [{ version: '1.0.0', date: '2026-12-01', title: 'Old', sentence: 'Old works.', picture: '.github/notes/old.svg' }] };
  const r = buildRelease({ version: '1.2.0', date: '2027-01-02', repo: 'owner/repo', feed, changes: [feat('Url', { from: 'owner/repo' })] });
  assert.equal(r.feed.entries[0].picture, 'https://example.test/Url.svg');
  assert.equal(r.feed.entries[1].picture, 'https://raw.githubusercontent.com/owner/repo/v1.0.0/.github/notes/old.svg');
});
