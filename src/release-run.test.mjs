import { test } from 'node:test';
import assert from 'node:assert/strict';
import { release, backfill, planRelease, ships } from './release-run.mjs';
import { runRelease } from '../scripts/action.mjs';

const fix = { number: 1, merged_at: '2027-01-01T08:00:00Z', updated_at: '2027-01-01T08:00:00Z', merge_commit_sha: 'c1', body: 'Kind: fix\n' };
const feat = { number: 2, merged_at: '2027-01-01T09:00:00Z', updated_at: '2027-01-01T09:00:00Z', merge_commit_sha: 'c2', body: 'Kind: feature\nTitle: Export a board\nNote: Export a board as CSV from its menu.\nPicture: .github/notes/a.svg\n' };
const dev = { number: 3, merged_at: '2027-01-01T10:00:00Z', updated_at: '2027-01-01T10:00:00Z', merge_commit_sha: 'c3', body: 'Kind: feature\nNo note: developers only\n' };

// A fake GitHub: pull requests, releases with their files, and a log of every call.
function fake(prs, refused = [], changeFiles = {}, fileTexts = {}) {
  const releases = new Map(), log = [];
  const commit = { c1: '2027-01-01T08:00:00Z', c2: '2027-01-01T09:00:00Z', c3: '2027-01-01T10:00:00Z' };
  const gh = a => {
    log.push(a.join(' '));
    const [cmd, sub] = a;
    const flag = n => (a.includes(n) ? a[a.indexOf(n) + 1] : undefined);
    if (cmd === 'api' && /\/pulls\?/.test(sub)) return JSON.stringify(prs);
    if (cmd === 'api' && /\/pulls\/\d+\/files/.test(sub)) return JSON.stringify(changeFiles[/pulls\/(\d+)\//.exec(sub)[1]]?.map(filename => ({ filename, status: 'added' })) ?? []);
    if (cmd === 'api' && /\/contents\//.test(sub)) return fileTexts[sub.split('/contents/')[1].split('?')[0]];
    if (cmd === 'api' && /\/compare\//.test(sub)) { // main is c1, c2, c3, ...: a later number came later
      const [target, sha] = sub.split('/compare/')[1].split('...'), n = x => Number(/^c(\d+)$/.exec(x)?.[1] ?? Infinity);
      return JSON.stringify({ status: target === sha ? 'identical' : n(sha) <= n(target) ? 'behind' : 'ahead' });
    }
    if (cmd === 'api' && /\/commits\/v/.test(sub)) {
      const rel = releases.get(sub.split('/commits/')[1]);
      return JSON.stringify({ sha: rel.target, since: commit[rel.target] ?? '2099-01-01T00:00:00Z' });
    }
    if (cmd === 'release' && sub === 'list') return JSON.stringify([...releases.keys()].map(tagName => ({ tagName })));
    if (cmd === 'release' && sub === 'view') {
      const rel = releases.get(a[2]);
      if (!rel) throw new Error('release not found');
      return JSON.stringify({ tagName: a[2], assets: Object.keys(rel.files).map(name => ({ name })) });
    }
    if (cmd === 'release' && sub === 'download') return releases.get(a[2]).files[flag('--pattern')];
    if (cmd === 'release' && sub === 'create') { if (refused.includes(flag('--target'))) throw new Error('HTTP 403: Resource not accessible by integration'); releases.set(a[2], { target: flag('--target'), files: {} }); return ''; }
    if (cmd === 'release' && sub === 'upload') { for (const n of a.slice(3, a.indexOf('--repo'))) releases.get(a[2]).files[n] = files[n]; return ''; }
    throw new Error(`unexpected gh call: ${a.join(' ')}`);
  };
  const files = {};
  const write = (n, t) => { files[n] = t; };
  return { gh, write, releases, log, files };
}

test('trial release gives a version and notes and publishes nothing', () => {
  const f = fake([fix, feat]);
  f.releases.set('v0.3.1', { target: 'c1', files: {} });
  const r = release({ repo: 'o/r', trial: true, upload: true, gh: f.gh, write: f.write, target: 'c2' });
  assert.equal(r.version, '0.4.0');
  assert.match(f.files['release-notes.md'], /Export a board/);
  assert.equal(JSON.parse(f.files['shipsheet.json']).notes.length, 1);
  assert.deepEqual(f.log.filter(l => /release (create|upload)/.test(l)), []);
  assert.deepEqual([...f.releases.keys()], ['v0.3.1']);
});

test('action trial on a repository with no release publishes nothing either', () => {
  const f = fake([fix, feat]);
  const out = runRelease({ env: { INPUT_REPO: 'o/r', INPUT_TRIAL: 'true' }, gh: f.gh, write: f.write, log: () => {} });
  assert.deepEqual(out.made, ['0.1.0']);
  assert.equal(f.releases.size, 0);
  assert.deepEqual(f.log.filter(l => /release (create|upload)/.test(l)), []);
});

test('backfill makes one release for each merged pull request, oldest first, each holding shipsheet.json', () => {
  const f = fake([dev, feat, fix]);
  const made = backfill({ repo: 'o/r', gh: f.gh, write: f.write });
  assert.deepEqual(made, ['0.1.0', '0.2.0', '0.3.0']);
  assert.deepEqual([...f.releases.keys()], ['v0.1.0', 'v0.2.0', 'v0.3.0']);
  assert.deepEqual([...f.releases.values()].map(r => r.target), ['c1', 'c2', 'c3']);
  for (const r of f.releases.values()) assert.ok(r.files['shipsheet.json']);
  // the feed of the later releases carries the earlier note forward
  assert.equal(JSON.parse(f.releases.get('v0.3.0').files['notes.json']).entries.length, 1);
  assert.equal(JSON.parse(f.releases.get('v0.2.0').files['shipsheet.json']).notes[0].title, 'Export a board');
});

test('a merge that changes only not-shipped files makes no release; a later merge does', () => {
  const f = fake([fix]);
  f.releases.set('v0.1.0', { target: 'c1', files: {} });
  const newer = { ...dev, merged_at: '2027-01-02T00:00:00Z', updated_at: '2027-01-02T00:00:00Z' };
  const g = fake([fix, newer]);
  g.releases.set('v0.1.0', { target: 'c1', files: {} });
  const env = { INPUT_REPO: 'o/r', INPUT_TARGET: 'c3' };
  const skip = runRelease({ env, gh: g.gh, write: g.write, files: ['docs/a.md'], log: () => {} });
  assert.deepEqual(skip.made, []);
  assert.deepEqual(g.log.filter(l => /release create/.test(l)), []);
  const done = runRelease({ env, gh: g.gh, write: g.write, files: ['src/a.mjs'], log: () => {} });
  assert.deepEqual(done.made, ['0.2.0']);
  assert.ok(g.releases.get('v0.2.0').files['shipsheet.json']);
});

test('planRelease: nothing new gives an empty note list', () => {
  const f = fake([fix]);
  f.releases.set('v0.1.0', { target: 'c1', files: {} });
  const r = planRelease({ repo: 'o/r', tags: ['v0.1.0'], gh: f.gh });
  assert.equal(r.changes, 0);
  assert.deepEqual(r.shipsheet.notes, []);
});

test('planRelease: a newest release with no notes.json starts the feed from the seed', () => {
  const f = fake([fix]);
  f.releases.set('v0.1.0', { target: 'c1', files: {} });
  const seed = { entries: [{ version: '0.0.1', date: '2026-01-01', title: 'Old thing', sentence: 'Do the old thing.' }] };
  const r = planRelease({ repo: 'o/r', tags: ['v0.1.0'], date: '2027-01-02', gh: f.gh, seed });
  assert.ok(r.feed.entries.some(e => e.title === 'Old thing'));
});

const seven = Array.from({ length: 7 }, (_, i) => ({ version: `0.0.${i + 1}`, date: '2026-01-01', title: `Old thing ${i + 1}`, sentence: `Do old thing ${i + 1}.` }));

test('planRelease: a newest release whose notes.json is empty gets the seed notes', () => {
  const f = fake([fix]);
  f.releases.set('v0.1.0', { target: 'c1', files: { 'notes.json': JSON.stringify({ entries: [] }) } });
  const r = planRelease({ repo: 'o/r', tags: ['v0.1.0'], date: '2027-01-02', gh: f.gh, seed: { entries: seven } });
  assert.equal(r.feed.entries.length, 7);
  assert.equal(r.feed.entries[0].version, '0.0.7');
});

test('planRelease: a feed that holds the seed notes gets no second copy', () => {
  const f = fake([fix]);
  f.releases.set('v0.1.0', { target: 'c1', files: { 'notes.json': JSON.stringify({ entries: seven }) } });
  const r = planRelease({ repo: 'o/r', tags: ['v0.1.0'], date: '2027-01-02', gh: f.gh, seed: { entries: seven } });
  assert.equal(r.feed.entries.length, 7);
});

test('ships: docs and tests alone are not shipped', () => {
  assert.equal(ships({ files: ['docs/a.md', 'src/x.test.mjs'], notShipped: ['docs/**', '**/*.test.mjs'] }), false);
  assert.equal(ships({ files: ['src/x.mjs'], notShipped: ['docs/**'] }), true);
});

test('an old commit the token may not tag: the release still comes, and its cursor keeps the next release right', () => {
  const f = fake([dev, feat, fix], ['c1', 'c2']);
  const made = backfill({ repo: 'o/r', gh: f.gh, write: f.write });
  assert.deepEqual(made, ['0.1.0', '0.2.0', '0.3.0']);
  assert.equal(f.releases.get('v0.1.0').target, undefined);
  assert.equal(JSON.parse(f.releases.get('v0.2.0').files['cursor.json']).upto, feat.merged_at);
  // a later pull request is counted once, after the cursor of the newest release
  const later = { ...fix, number: 4, merged_at: '2027-01-02T00:00:00Z', updated_at: '2027-01-02T00:00:00Z', merge_commit_sha: 'c4' };
  const g = fake([later, dev, feat, fix]);
  g.releases.set('v0.3.0', { target: 'c3', files: { 'cursor.json': JSON.stringify({ upto: dev.merged_at }), 'notes.json': '{"entries":[]}' } });
  const r = planRelease({ repo: 'o/r', tags: ['v0.3.0'], gh: g.gh });
  assert.equal(r.changes, 1);
  assert.equal(r.version, '0.3.1');
});

test('a release with a note holding a listed word fails, publishes nothing and never prints the word', () => {
  const word = 'zorblax';
  const leaky = { ...feat, number: 9, body: `Kind: feature\nTitle: Export a board\nNote: Export a board for ${word} from its menu.\nPicture: .github/notes/a.svg\n` };
  const f = fake([leaky]);
  f.releases.set('v0.1.0', { target: 'c1', files: {} });
  const env = { INPUT_REPO: 'o/r', INPUT_TARGET: 'c2', SHIPSHEET_PRIVATE_WORDS: `other\n${word}\n` };
  let err;
  try { runRelease({ env, gh: f.gh, write: f.write, files: ['src/a.mjs'], log: () => {} }); } catch (e) { err = e; }
  assert.ok(err, 'the release must fail');
  assert.match(err.message, /o\/r#9/);
  assert.ok(!err.message.includes(word));
  assert.deepEqual(f.log.filter(l => /release (create|upload)/.test(l)), []);
  // the same release passes with no list, and with a list that holds no match
  const ok = runRelease({ env: { ...env, SHIPSHEET_PRIVATE_WORDS: 'other' }, gh: f.gh, write: f.write, files: ['src/a.mjs'], log: () => {} });
  assert.equal(ok.made.length, 1);
});

// A real git repository: a shipped change, then a not-shipped one, after the newest tag.
import { mkdtempSync, writeFileSync as wf, mkdirSync, appendFileSync, readFileSync as rf } from 'node:fs';
import { execFileSync as ex } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeOutputs } from '../scripts/action.mjs';

function repoWithTag() {
  const dir = mkdtempSync(join(tmpdir(), 'ship-'));
  const git = (...a) => ex('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q'); git('config', 'user.email', 'a@b.invalid'); git('config', 'user.name', 'T');
  const commit = (file, text) => { mkdirSync(join(dir, file, '..'), { recursive: true }); wf(join(dir, file), text); git('add', '-A'); git('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', file); return git('rev-parse', 'HEAD'); };
  const c1 = commit('src/a.mjs', '1');
  git('tag', 'v0.1.0');
  commit('policy.json', '2');
  const c3 = commit('docs/b.md', '3');
  return { dir, c1, c3, git };
}

test('trial and real give the same release answer; a shipped change earlier since the tag counts', () => {
  const { dir, c3 } = repoWithTag();
  const here = process.cwd();
  process.chdir(dir);
  try {
    for (const trial of ['true', 'false']) {
      const g = fake([fix]);
      g.releases.set('v0.1.0', { target: 'c1', files: {} });
      const newer = { ...feat, merged_at: '2027-01-03T00:00:00Z', updated_at: '2027-01-03T00:00:00Z' };
      const h = fake([newer]);
      h.releases.set('v0.1.0', { target: 'c1', files: {} });
      const out = runRelease({ env: { INPUT_REPO: 'o/r', INPUT_TARGET: c3, INPUT_TRIAL: trial }, gh: h.gh, write: h.write, log: () => {} });
      assert.equal(out.release, true, `trial=${trial}`);
      assert.equal(out.version, '0.2.0');
    }
  } finally { process.chdir(here); }
});

test('no shipped change since the tag: trial and real both say false', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ship-'));
  const git = (...a) => ex('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q'); git('config', 'user.email', 'a@b.invalid'); git('config', 'user.name', 'T');
  wf(join(dir, 'a.mjs'), '1'); git('add', '-A'); git('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'one'); git('tag', 'v0.1.0');
  mkdirSync(join(dir, 'docs')); wf(join(dir, 'docs/x.md'), '2'); mkdirSync(join(dir, '.shipsheet')); wf(join(dir, '.shipsheet/not-shipped'), 'docs/**\n.shipsheet/**\n');
  git('add', '-A'); git('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'two');
  const target = git('rev-parse', 'HEAD');
  const here = process.cwd();
  process.chdir(dir);
  try {
    const answers = ['true', 'false'].map(trial => {
      const f = fake([{ ...feat, merged_at: '2027-01-03T00:00:00Z', updated_at: '2027-01-03T00:00:00Z' }]);
      f.releases.set('v0.1.0', { target: 'c1', files: {} });
      const o = runRelease({ env: { INPUT_REPO: 'o/r', INPUT_TARGET: target, INPUT_TRIAL: trial }, gh: f.gh, write: f.write, log: () => {} });
      return [o.release, o.version];
    });
    assert.deepEqual(answers, [[false, ''], [false, '']]);
  } finally { process.chdir(here); }
});

test('the outputs release and version are written for the trial case, and action.yml declares them', () => {
  const f = fake([fix, feat]);
  f.releases.set('v0.3.1', { target: 'c1', files: {} });
  const out = runRelease({ env: { INPUT_REPO: 'o/r', INPUT_TRIAL: 'true' }, gh: f.gh, write: f.write, log: () => {} });
  const path = join(mkdtempSync(join(tmpdir(), 'out-')), 'gh-output');
  writeOutputs(out, path);
  assert.equal(rf(path, 'utf8'), 'release=true\nversion=0.4.0\n');
  const yml = rf(new URL('../action.yml', import.meta.url), 'utf8');
  assert.match(yml, /^outputs:\n  release:/m);
  assert.match(yml, /\n  version:\n/);
});

test('a merge that came after the released commit waits for the next release, with everything merged since it', () => {
  const main = { ref: 'main', repo: { default_branch: 'main' } }, late = { ...feat, base: main };
  const app = { number: 9, merged_at: '2027-01-01T09:30:00Z', updated_at: '2027-01-01T09:30:00Z', merge_commit_sha: 'x9', body: 'Kind: feature\nTitle: See a board\nNote: See a board at a glance.\nPicture: https://example.test/b.svg\n' };
  const f = fake([{ ...fix, base: main }, late]);
  const gh = a => (a[0] === 'api' && a[1].startsWith('repos/o/app/pulls') ? JSON.stringify([app]) : f.gh(a));
  f.releases.set('v0.1.0', { target: 'c0', files: { 'cursor.json': JSON.stringify({ upto: '2027-01-01T07:00:00Z' }), 'notes.json': '{"entries":[]}' } });
  const r = release({ repo: 'o/r', also: ['o/app'], target: 'c1', upload: true, gh, write: f.write });
  assert.deepEqual([r.version, r.shipsheet.notes.length, r.cursor.upto], ['0.1.1', 0, fix.merged_at], 'only the fix is in the commit');
  const next = release({ repo: 'o/r', also: ['o/app'], target: 'c2', upload: true, gh, write: f.write });
  assert.deepEqual([next.version, next.shipsheet.notes.map(n => n.title).sort()], ['0.2.0', ['Export a board', 'See a board']]);
});

test('a pull request with only a feature change file and a plain description is released as that feature', () => {
  const plain = { number: 180, merged_at: '2027-01-01T09:00:00Z', updated_at: '2027-01-01T09:00:00Z', merge_commit_sha: 'c2', body: 'Adds the impact cards to the page.\n' };
  const path = '.shipsheet/changes/impact.md';
  const text = '---\nkind: feature\ntitle: Show impact cards\nsentence: See the impact of each change on a card.\npicture: .github/notes/a.svg\n---\nDetails.\n';
  const f = fake([plain], [], { 180: [path] }, { [path]: text });
  f.releases.set('v0.3.1', { target: 'c1', files: {} });
  const r = release({ repo: 'o/r', trial: true, gh: f.gh, write: f.write, target: 'c2' });
  assert.equal(r.version, '0.4.0');
  assert.equal(JSON.parse(f.files['shipsheet.json']).notes[0].title, 'Show impact cards');
  assert.ok(f.log.some(l => l.includes('contents/.shipsheet/changes/impact.md?ref=c2')));
});
