#!/usr/bin/env node
// The entry of the GitHub action (action.yml). Reads its inputs from the INPUT_* environment values.
//   mode check:   checks the change file of a pull request (src/run.mjs).
//   mode release: makes the release of a merge to the main branch, or, when the repository has no release yet,
//                 one release for each merged pull request, oldest first. With trial on, it makes the version, the notes
//                 and the files and publishes nothing.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { main as check, parseList, parseWords, WORDS_SECRET, NOT_SHIPPED_FILE } from '../src/run.mjs';
import { release, backfill, releasedTags, ships, readLate } from '../src/release-run.mjs';
import { ghCli } from './release.mjs';

const input = (name, fallback = '') => (process.env[`INPUT_${name.toUpperCase()}`] ?? fallback).trim();
const list = v => v.split(',').map(s => s.trim()).filter(Boolean);
const on = v => /^(true|1|yes)$/i.test(v);

export function runRelease({ env = {}, gh = ghCli, write = writeFileSync, files = null, log = console.log, late = [] } = {}) {
  const get = (n, d = '') => (env[`INPUT_${n.toUpperCase()}`] ?? d).trim();
  const repo = get('repo'), trial = on(get('trial')), target = get('target') || null;
  const args = { repo, also: list(get('also')), done: list(get('done')), cancelled: list(get('cancelled')), gh, write, privateWords: parseWords(env[WORDS_SECRET]) };
  const tags = releasedTags(repo, gh);
  const newest = tags.filter(t => /^v\d+\.\d+\.\d+$/.test(t)).sort((x, y) => cmpVersion(y, x))[0] ?? null;
  if (!trial && !newest) {
    const made = backfill(args);
    log(`No release yet: made ${made.length} releases from the merged pull requests (${made.map(v => `v${v}`).join(', ')}).`);
    return { made, release: made.length > 0, version: made.at(-1) ?? '' };
  }
  // Trial and real judge the same way: the shipped files changed from the newest release tag to the target.
  if (newest && target) {
    const changed = files ?? changedSince(newest, target);
    const notShipped = parseList(existsSync(NOT_SHIPPED_FILE) ? readFileSync(NOT_SHIPPED_FILE, 'utf8') : '');
    if (!ships({ files: changed, notShipped })) { log(`No shipped file changed since ${newest}; no release.`); return { made: [], release: false, version: '', trial }; }
  }
  const r = release({ ...args, tags, target, trial, upload: !trial, skipEmpty: true, late });
  if (r.changes === 0) { log('Nothing new since the last release; no release made.'); return { made: [], release: false, version: '', trial, plan: r }; }
  log(trial ? `Trial: v${r.version} with ${r.shipsheet.notes.length} notes; nothing published.` : `Released v${r.version} with ${r.shipsheet.notes.length} notes.`);
  return { made: [r.version], release: true, version: r.version, trial, plan: r };
}

const cmpVersion = (x, y) => { const a = x.slice(1).split('.').map(Number), b = y.slice(1).split('.').map(Number); return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; };

// The files changed from a release tag to the target commit; when the tag is not in the checkout, the files of the target commit alone.
function changedSince(tag, target) {
  const git = a => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
  try { return git(['diff', '--name-only', `refs/tags/${tag}`, target]); } catch {}
  try { execFileSync('git', ['fetch', '--no-tags', 'origin', `refs/tags/${tag}:refs/tags/${tag}`], { stdio: 'ignore' }); return git(['diff', '--name-only', `refs/tags/${tag}`, target]); } catch {}
  return git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', target]);
}

// The outputs of the step (release, version) for the jobs that follow.
export function writeOutputs(out, path = process.env.GITHUB_OUTPUT) {
  if (path) appendFileSync(path, `release=${out.release ? 'true' : 'false'}\nversion=${out.version ?? ''}\n`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const mode = input('mode');
  if (mode === 'check') process.exit(check());
  if (mode === 'release') { writeOutputs(runRelease({ env: process.env, late: readLate('.shipsheet/changes', input('repo')) })); process.exit(0); }
  console.error(`mode must be check or release, not "${mode}"`);
  process.exit(2);
}
