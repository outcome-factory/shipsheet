import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setup, setupCases, firstChange, SETTINGS, WORKFLOW, FEED, GUIDE } from './setup.mjs';
import { setupTests } from './status.mjs';

const commit = 'b'.repeat(40);
const tmp = () => mkdtempSync(join(tmpdir(), 'setup-test-'));

test('it writes the settings, the workflow with the commit and the pointer', () => {
  const d = tmp();
  const r = setup({ dir: d, commit, isPrivate: false });
  assert.deepEqual(JSON.parse(readFileSync(join(d, SETTINGS), 'utf8')), { writing: 'default', pictures: 'default' });
  const wf = readFileSync(join(d, WORKFLOW), 'utf8');
  assert.match(wf, new RegExp(`uses: outcome-factory/shipsheet@${commit}`));
  assert.match(wf, /mode: check/); assert.match(wf, /mode: release/);
  assert.ok(readFileSync(join(d, 'AGENTS.md'), 'utf8').includes(GUIDE));
  assert.equal(r.wrote.length, 3);
});

test('old notes fill the feed, and a second run changes nothing', () => {
  const d = tmp();
  const notes = [{ version: '0.1.0', date: '2026-01-01', title: 'Export a board', sentence: 'Export a board as CSV.' }];
  setup({ dir: d, commit, isPrivate: false, notes });
  assert.equal(JSON.parse(readFileSync(join(d, FEED), 'utf8')).entries.length, 1);
  const again = setup({ dir: d, commit, isPrivate: false, notes });
  assert.deepEqual(again.wrote, []);
});

test('it adds the pointer to the rules file that is there, once', () => {
  const d = tmp();
  writeFileSync(join(d, 'CLAUDE.md'), '# Mine');
  setup({ dir: d, commit, isPrivate: false });
  const t = readFileSync(join(d, 'CLAUDE.md'), 'utf8');
  assert.ok(t.startsWith('# Mine\n') && t.includes(GUIDE));
  assert.ok(!existsSync(join(d, 'AGENTS.md')));
});

test('a private or unknown repository is refused with one sentence and nothing written', () => {
  for (const isPrivate of [true, null]) {
    const d = tmp();
    const r = setup({ dir: d, commit, isPrivate });
    assert.ok(r.refused && !r.say.includes('\n'));
    assert.ok(!existsSync(join(d, '.shipsheet')));
  }
});

test('the first change of an empty product gets a note and a version', () => {
  const f = firstChange();
  assert.equal(f.version, '0.1.0');
  assert.equal(f.notes.length, 1);
  assert.deepEqual(f.failedRules, []);
});

test('the setupTests line has 4 named items that all pass', () => {
  const line = setupTests();
  assert.equal(line.items.length, 4);
  assert.ok(line.items.every(i => i.name && i.ok));
  assert.equal(line.value, 4);
  assert.equal(setupCases().length, 4);
});

test('the first release of an empty product starts its feed from the old notes', async () => {
  const { planRelease } = await import('./release-run.mjs');
  const seed = { entries: [{ version: '0.1.0', date: '2026-01-01', title: 'Old thing', sentence: 'Do the old thing.' }] };
  const gh = a => (a[0] === 'api' ? '[]' : '[]');
  const r = planRelease({ repo: 'org/app', tags: [], date: '2027-01-01', gh, seed });
  assert.equal(r.version, '0.1.0');
  assert.deepEqual(r.feed.entries.map(e => e.title), ['Old thing']);
});
