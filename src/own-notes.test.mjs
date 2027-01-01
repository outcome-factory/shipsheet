// Shipsheet's own three features carry their notes and pictures, and the next release publishes them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkChange, failed } from './check.mjs';
import { parseChangeFile } from './change.mjs';
import { readLate } from './release-run.mjs';
import { runRelease } from '../scripts/action.mjs';

const NAMES = ['github-step', 'one-command-adds', 'style-settings'];
const text = n => readFileSync(`.shipsheet/changes/${n}.md`, 'utf8');

test('each of the three change files passes the change check with its picture', () => {
  for (const n of NAMES) {
    const rec = parseChangeFile(text(n));
    assert.ok(rec.title && rec.sentence && /\.svg$/.test(rec.picture), n);
    const results = checkChange({ changeText: text(n), files: [`.shipsheet/changes/${n}.md`], picture: readFileSync(rec.picture, 'utf8'), existingTitles: [] });
    assert.deepEqual(failed(results), [], n);
  }
});

test('the text in each picture is at least 10 px on the phone card, 358 px wide at 390 px', () => {
  for (const n of NAMES) {
    const svg = readFileSync(parseChangeFile(text(n)).picture, 'utf8');
    const smallest = Math.min(...[...svg.matchAll(/font-size\s*[=:]\s*["']?\s*([\d.]+)/gi)].map(m => Number(m[1])));
    assert.ok(smallest * 358 / 640 >= 10, `${n}: ${smallest}`);
  }
});

// A fake GitHub holding release v0.7.1 whose cursor is newer than the merges of the three features.
function fake(feed) {
  const files = { 'cursor.json': JSON.stringify({ upto: '2027-01-01T00:00:00Z' }), 'notes.json': JSON.stringify(feed) };
  return a => {
    const [cmd, sub] = a;
    if (cmd === 'api' && /\/pulls\?/.test(sub)) return '[]';
    if (cmd === 'api' && /\/commits\/v/.test(sub)) return JSON.stringify({ sha: 's1', since: '2026-12-01T00:00:00Z' });
    if (cmd === 'release' && sub === 'list') return JSON.stringify([{ tagName: 'v0.7.1' }]);
    if (cmd === 'release' && sub === 'view') return JSON.stringify({ assets: Object.keys(files).map(name => ({ name })) });
    if (cmd === 'release' && sub === 'download') return files[a[a.indexOf('--pattern') + 1]];
    throw new Error(`unexpected gh call: ${a.join(' ')}`);
  };
}
const trial = feed => {
  const out = {};
  const r = runRelease({ env: { INPUT_REPO: 'o/r', INPUT_TRIAL: 'true' }, gh: fake(feed), write: (n, t) => { out[n] = t; }, log: () => {}, late: readLate('.shipsheet/changes', 'o/r') });
  return { r, out };
};

test('a trial release on this tree gives 3 entries in notes.json, though the merges are older than the cursor', () => {
  const { r, out } = trial({ entries: [] });
  assert.equal(r.plan.version, '0.8.0');
  const feed = JSON.parse(out['notes.json']);
  assert.equal(feed.entries.length, 3);
  assert.deepEqual(feed.entries.map(e => e.title).sort(), ['Pick your note style', 'Release on every merge', 'Set up Shipsheet in one command']);
  assert.ok(feed.entries.every(e => /^https:\/\/raw\.githubusercontent\.com\/o\/r\/v0\.8\.0\/\.github\/notes\/.+\.svg$/.test(e.picture)));
  assert.equal(JSON.parse(out['shipsheet.json']).notes.length, 3);
});

test('a note the feed already holds is not announced again', () => {
  const first = trial({ entries: [] });
  const again = trial(JSON.parse(first.out['notes.json']));
  assert.equal(again.r.plan.changes, 0);
  assert.equal(JSON.parse(again.out['notes.json']).entries.length, 3);
  assert.deepEqual(JSON.parse(again.out['shipsheet.json']).notes, []);
});
