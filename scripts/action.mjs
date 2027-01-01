#!/usr/bin/env node
// The entry of the GitHub action (action.yml). Reads its inputs from the INPUT_* environment values.
//   mode check:   checks the change file of a pull request (src/run.mjs).
//   mode release: makes the release of a merge to the main branch, or, when the repository has no release yet,
//                 one release for each merged pull request, oldest first. With trial on, it makes the version, the notes
//                 and the files and publishes nothing.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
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
  if (!trial && !tags.some(t => /^v\d+\.\d+\.\d+$/.test(t))) {
    const made = backfill(args);
    log(`No release yet: made ${made.length} releases from the merged pull requests (${made.map(v => `v${v}`).join(', ')}).`);
    return { made };
  }
  if (!trial && target) {
    const changed = files ?? execFileSync('git', ['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', target], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const notShipped = parseList(existsSync(NOT_SHIPPED_FILE) ? readFileSync(NOT_SHIPPED_FILE, 'utf8') : '');
    if (!ships({ files: changed, notShipped })) { log('This merge changes no shipped file; no release.'); return { made: [] }; }
  }
  const r = release({ ...args, tags, target, trial, upload: !trial, skipEmpty: true, late });
  if (!trial && r.changes === 0) { log('Nothing new since the last release; no release made.'); return { made: [] }; }
  log(trial ? `Trial: v${r.version} with ${r.shipsheet.notes.length} notes; nothing published.` : `Released v${r.version} with ${r.shipsheet.notes.length} notes.`);
  return { made: [r.version], trial, plan: r };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const mode = input('mode');
  if (mode === 'check') process.exit(check());
  if (mode === 'release') { runRelease({ env: process.env, late: readLate('.shipsheet/changes', input('repo')) }); process.exit(0); }
  console.error(`mode must be check or release, not "${mode}"`);
  process.exit(2);
}
