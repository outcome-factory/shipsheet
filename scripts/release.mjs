#!/usr/bin/env node
// Picks the version of the next release, writes its text and the two feeds, and uploads them to the release.
// Usage: node scripts/release.mjs --repo <owner/name> [--also <owner/name>]... [--done <outcome,...>] [--cancelled <outcome,...>] [--upload] [tag ...]
//   --also:  a second repository whose merged pull requests send notes too (its notes carry its name in `from`).
//   --done / --cancelled: the outcomes whose state is known; a note whose outcome is in neither stays held.
//   tags such as v0.3.0; other tags are ignored. Writes release-notes.md, notes.json, shipsheet.json and held.json in the working folder.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseDescription } from '../src/change.mjs';
import { nextVersion, newestTag } from '../src/version.mjs';
import { buildRelease } from '../src/notes.mjs';

export const OUTCOME = /^[A-Z][A-Z0-9]*-\d+$/;
// The outcome a change belongs to, from its "Outcome: <id>" line, or null (announced at once).
export function outcomeOf(body) {
  const v = [...String(body ?? '').replace(/<!--[\s\S]*?-->/g, '').matchAll(/^[ \t]*Outcome:[ \t]*(\S+)[ \t]*\r?$/gim)].map(m => m[1]);
  return v.length === 1 && OUTCOME.test(v[0]) ? v[0] : null;
}
// The change of one merged pull request; a description the reader refuses counts as a fix with no note.
export function changeOf(pr, from) {
  let rec;
  try { rec = parseDescription(pr.body); } catch { rec = { kind: 'fix' }; }
  return { ...rec, from, outcome: rec.kind === 'feature' ? outcomeOf(pr.body) : null, merged: pr.merged_at };
}

// The pull requests merged into a repository after a time (ISO), newest update first, read page by page.
export function mergedPulls(repo, since, gh, tagSha = null) {
  const merged = [];
  for (let page = 1; ; page++) {
    const prs = JSON.parse(gh(['api', `repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`]));
    for (const p of prs) if (p.merged_at && p.merged_at > since && p.merge_commit_sha !== tagSha) merged.push(p);
    if (prs.length < 100 || prs.at(-1).updated_at <= since) return merged;
  }
}

const list = v => (v ?? '').split(',').map(s => s.trim()).filter(Boolean);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = name => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
  const many = name => { const out = []; for (let v; (v = opt(name)) !== null;) out.push(v); return out; };
  const flag = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const repo = opt('--repo'), also = many('--also'), done = list(opt('--done')), cancelled = list(opt('--cancelled')), upload = flag('--upload');
  if (!repo) { console.error('usage: release.mjs --repo <owner/name> [--also <owner/name>]... [--done ids] [--cancelled ids] [--upload] [tag ...]'); process.exit(2); }
  const gh = a => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
  const tag = newestTag(args);
  let feed = null, held = [], changes = [];
  if (!tag) {
    // An empty product: the first release announces every merged change, and the feed starts from the old notes the setup saved.
    if (existsSync('.shipsheet/feed.json')) feed = JSON.parse(readFileSync('.shipsheet/feed.json', 'utf8'));
    for (const r of [repo, ...also]) changes.push(...mergedPulls(r, '', gh).map(p => changeOf(p, r)));
  } else {
    const { sha, since } = JSON.parse(gh(['api', `repos/${repo}/commits/v${tag}`, '--jq', '{sha: .sha, since: .commit.committer.date}']));
    const assets = JSON.parse(gh(['release', 'view', `v${tag}`, '--repo', repo, '--json', 'assets'])).assets.map(a => a.name);
    const asset = name => {
      if (!assets.includes(name)) return null;
      const dir = mkdtempSync(join(tmpdir(), 'feed-'));
      gh(['release', 'download', `v${tag}`, '--repo', repo, '--pattern', name, '--dir', dir]);
      return JSON.parse(readFileSync(join(dir, name), 'utf8'));
    };
    feed = asset('notes.json');
    held = asset('held.json')?.held ?? [];
    for (const r of [repo, ...also]) changes.push(...mergedPulls(r, since, gh, r === repo ? sha : null).map(p => changeOf(p, r)));
  }
  const version = nextVersion(args, changes.map(c => c.kind), '0.1.0');
  const states = Object.fromEntries([...done.map(i => [i, 'done']), ...cancelled.map(i => [i, 'cancelled'])]);
  const r = buildRelease({ version, date: new Date().toISOString().slice(0, 10), changes, feed, held, states });
  writeFileSync('release-notes.md', r.text);
  writeFileSync('notes.json', `${JSON.stringify(r.feed, null, 1)}\n`);
  writeFileSync('shipsheet.json', `${JSON.stringify(r.shipsheet, null, 1)}\n`);
  writeFileSync('held.json', `${JSON.stringify({ held: r.held }, null, 1)}\n`);
  console.error(`v${version}: ${r.shipsheet.notes.length} new notes, ${r.feed.entries.length} in the feed, ${r.held.length} held`);
  console.log(version);
  if (upload) gh(['release', 'upload', `v${version}`, 'notes.json', 'shipsheet.json', 'held.json', '--repo', repo, '--clobber']);
}
