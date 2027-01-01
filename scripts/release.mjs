#!/usr/bin/env node
// Picks the version of the next release, writes its text and the two feeds, and uploads them to the release.
// Usage: node scripts/release.mjs --repo <owner/name> [--also <owner/name>]... [--done <outcome,...>] [--cancelled <outcome,...>]
//                                 [--upload] [--trial] [--target <sha>] [--upto <iso time>] [tag ...]
//   --also:  a second repository whose merged pull requests send notes too (its notes carry its name in `from`).
//   --done / --cancelled: the outcomes whose state is known; a note whose outcome is in neither stays held.
//   --upload: make the release v<version> at --target (when it does not exist) and add the feeds to it.
//   --trial: make the version, the notes and the files, and publish nothing (it wins over --upload).
//   tags such as v0.3.0 (when none is given, the release tags of the repository are read); other tags are ignored.
//   late notes: a change file in .shipsheet/changes/ with `pull: <number>` is announced once, even when that merge is older than the cursor.
// Writes release-notes.md, notes.json, shipsheet.json and held.json in the working folder.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { release, readLate } from '../src/release-run.mjs';

export { outcomeOf, changeOf, mergedPulls } from '../src/release-run.mjs';

const list = v => (v ?? '').split(',').map(s => s.trim()).filter(Boolean);
export const ghCli = a => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 64 << 20 });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = name => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
  const many = name => { const out = []; for (let v; (v = opt(name)) !== null;) out.push(v); return out; };
  const flag = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const repo = opt('--repo'), also = many('--also'), done = list(opt('--done')), cancelled = list(opt('--cancelled'));
  const upload = flag('--upload'), trial = flag('--trial'), target = opt('--target'), upto = opt('--upto');
  if (!repo) { console.error('usage: release.mjs --repo <owner/name> [--also <owner/name>]... [--done ids] [--cancelled ids] [--upload] [--trial] [--target sha] [--upto time] [tag ...]'); process.exit(2); }
  const r = release({ repo, also, done, cancelled, tags: args.length ? args : undefined, upto, target, trial, upload, gh: ghCli, write: writeFileSync, late: readLate('.shipsheet/changes', repo) });
  console.error(`v${r.version}: ${r.shipsheet.notes.length} new notes, ${r.feed.entries.length} in the feed, ${r.held.length} held${trial ? ' (trial: nothing published)' : ''}`);
  console.log(r.version);
}
