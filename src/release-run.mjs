// The release step: pick the version, write the text and the feeds, and (unless it is a trial) publish the release.
// No import from the engine. `gh(args) -> text` is given by the caller, so the step runs on a fake in tests.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { parseDescription, parseChangeFile } from './change.mjs';
import { nextVersion, newestTag } from './version.mjs';
import { buildRelease, same } from './notes.mjs';
import { shippedFiles, rulePrivateWords } from './check.mjs';

export const OUTCOME = /^[A-Z][A-Z0-9]*-\d+$/;
export const ASSETS = ['notes.json', 'shipsheet.json', 'held.json', 'cursor.json'];

// The outcome a change belongs to, from its "Outcome: <id>" line, or null (announced at once).
export function outcomeOf(body) {
  const v = [...String(body ?? '').replace(/<!--[\s\S]*?-->/g, '').matchAll(/^[ \t]*Outcome:[ \t]*(\S+)[ \t]*\r?$/gim)].map(m => m[1]);
  return v.length === 1 && OUTCOME.test(v[0]) ? v[0] : null;
}
// The change file a merged pull request adds under .shipsheet/changes/ (the file the check passes), read at its merge commit, or null.
// A GitHub read that fails is not caught: a release must not quietly count the change as a fix.
const CHANGE_PATH = /^\.shipsheet\/changes\/[^/]+\.md$/;
function changeFileOf(pr, repo, gh) {
  if (!repo || !gh || !pr.merge_commit_sha) return null;
  const files = JSON.parse(gh(['api', `repos/${repo}/pulls/${pr.number}/files?per_page=100`]));
  const f = files.find(x => x.status !== 'removed' && CHANGE_PATH.test(x.filename));
  if (!f) return null;
  const text = gh(['api', `repos/${repo}/contents/${f.filename}?ref=${pr.merge_commit_sha}`, '-H', 'Accept: application/vnd.github.raw']);
  try { return parseChangeFile(text, { pictures: false }); } catch { return null; }
}
// The change of one merged pull request: its change file when it adds one (the same reader as the check), else its description;
// a description the reader refuses counts as a fix with no note.
export function changeOf(pr, from, gh = null) {
  let rec = changeFileOf(pr, from, gh);
  if (!rec) { try { rec = parseDescription(pr.body); } catch { rec = { kind: 'fix' }; } }
  return { ...rec, from, number: pr.number, outcome: rec.kind === 'feature' ? outcomeOf(pr.body) : null, merged: pr.merged_at };
}

// The pull requests merged into a repository after a time (ISO) and up to a time, newest update first, read page by page.
export function mergedPulls(repo, since, gh, tagSha = null, upto = null) {
  const merged = [];
  for (let page = 1; ; page++) {
    const prs = JSON.parse(gh(['api', `repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`]));
    for (const p of prs) if (p.merged_at && p.merged_at > since && (!upto || p.merged_at <= upto) && p.merge_commit_sha !== tagSha) merged.push(p);
    if (prs.length < 100 || prs.at(-1).updated_at <= since) return merged;
  }
}

// True when a merge is in the history of the commit the release is made at.
const isIn = (repo, sha, target, gh) => ['behind', 'identical'].includes(JSON.parse(gh(['api', `repos/${repo}/compare/${target}...${sha}`, '--jq', '{status: .status}'])).status);
// The merges that came to the main branch after the commit a release is made at. A release builds one tested commit, and main may have
// moved since: a change that is not in that commit is not in the release, so its note waits for the next one.
const notYetIn = (repo, prs, target, gh) => (target ? prs.filter(p => p.merge_commit_sha && (!p.base || p.base.ref === p.base.repo?.default_branch) && !isIn(repo, p.merge_commit_sha, target, gh)) : []);

// The versions already released: the release tags of the repository.
export const releasedTags = (repo, gh) => JSON.parse(gh(['release', 'list', '--repo', repo, '--json', 'tagName', '--limit', '1000'])).map(r => r.tagName);

// Plans one release: the version, the text, the feeds. Reads GitHub, writes nothing.
// upto: only pull requests merged up to this time (ISO) count; date: the day on the notes.
// A release keeps a cursor, cursor.json { upto, target }: the time of the newest merge it covers. The next release counts merges after it.
// (The default token cannot tag every old commit, so the tag may sit later than the cursor; the cursor is what counts.)
// seed: the old notes the setup command saved (.shipsheet/feed.json); the feed of the first release starts from them.
export const readSeed = (path = '.shipsheet/feed.json') => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
// privateWords: the word list (array) or null when it could not be read. A change whose text holds a listed word stops the release;
// the error names the pull request and never the word. It is the same rule as the change check (src/check.mjs).
export function refusePrivate(changes, privateWords) {
  const bad = changes.filter(c => rulePrivateWords(c, privateWords).status === 'fail');
  if (bad.length) throw new Error(`Release stopped: the text of ${bad.map(c => `${c.from}#${c.number}`).join(', ')} holds a private word; take it out and use a made-up name.`);
}
// The late notes: change files that name a pull request (`pull: <number>`) whose merge is older than the cursor, so no release counts it.
// They are read from the folder of change files; a file that cannot be read is left out (the change check reports it).
export function readLate(dir = '.shipsheet/changes', repo = null) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const f of readdirSync(dir).filter(n => n.endsWith('.md')).sort()) {
    let rec;
    try { rec = parseChangeFile(readFileSync(`${dir}/${f}`, 'utf8')); } catch { continue; }
    if (rec.pull && rec.kind === 'feature' && !rec.noNote) out.push({ ...rec, from: repo, number: Number(rec.pull), outcome: null, merged: '' });
  }
  return out;
}
// A late note counts once: it is left out when the feed or the held notes already hold it (the same title or line).
export const lateChanges = (late, feed, held) => late.filter(c => ![...(feed?.entries ?? []), ...held.map(h => h.entry)].some(e => same(e, c)));

// The feed of the release before, plus each seed note it lacks (the same title or line); the feed keeps its order by version, newest first.
const versionParts = v => String(v).split('.').map(n => Number(n) || 0);
const newer = (a, b) => { const x = versionParts(a.version), y = versionParts(b.version); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0); return 0; };
export function withSeed(feed, seed) {
  if (!feed) return seed;
  const missing = (seed?.entries ?? []).filter(s => !feed.entries.some(e => same(e, s)));
  if (!missing.length) return feed;
  return { ...feed, entries: [...feed.entries, ...missing].sort(newer) };
}

export function planRelease({ repo, also = [], tags, done = [], cancelled = [], upto = null, target = null, date, gh, seed = readSeed(), privateWords = null, late = [] }) {
  const tag = newestTag(tags);
  let feed = tag ? null : seed, held = [], since = '', tagSha = null;
  if (tag) {
    const c = JSON.parse(gh(['api', `repos/${repo}/commits/v${tag}`, '--jq', '{sha: .sha, since: .commit.committer.date}']));
    tagSha = c.sha; since = c.since;
    const assets = JSON.parse(gh(['release', 'view', `v${tag}`, '--repo', repo, '--json', 'assets'])).assets.map(a => a.name);
    const asset = name => (assets.includes(name) ? JSON.parse(gh(['release', 'download', `v${tag}`, '--repo', repo, '--pattern', name, '--output', '-'])) : null);
    since = asset('cursor.json')?.upto ?? since;
    // A release made before Shipsheet has no notes.json: the feed then starts from the seed.
    feed = withSeed(asset('notes.json'), seed);
    held = asset('held.json')?.held ?? [];
  }
  const changes = [];
  const own = mergedPulls(repo, since, gh, tagSha, upto);
  // The cursor is one time for every repository, so nothing merged at or after the first change that waits is counted now.
  const waits = notYetIn(repo, own, target, gh).map(p => p.merged_at).sort()[0] ?? null;
  const pulls = [[repo, own], ...also.map(r => [r, mergedPulls(r, since, gh, null, upto)])];
  for (const [r, prs] of pulls) changes.push(...prs.filter(p => !waits || p.merged_at < waits).map(p => changeOf(p, r, gh)));
  changes.push(...lateChanges(late.map(c => ({ ...c, from: c.from ?? repo })), feed, held));
  refusePrivate(changes, privateWords);
  const version = nextVersion(tags, changes.map(c => c.kind), '0.1.0');
  const states = Object.fromEntries([...done.map(i => [i, 'done']), ...cancelled.map(i => [i, 'cancelled'])]);
  const newest = changes.map(c => c.merged).filter(Boolean).sort().at(-1);
  const cursor = { upto: (waits ? null : upto) ?? newest ?? since, target };
  return { version, cursor, changes: changes.length, ...buildRelease({ version, date: date ?? new Date().toISOString().slice(0, 10), changes, feed, held, states, repo }) };
}

// Writes the four files of a plan with write(name, text).
export function writeRelease(r, write) {
  write('release-notes.md', r.text);
  write('notes.json', `${JSON.stringify(r.feed, null, 1)}\n`);
  write('shipsheet.json', `${JSON.stringify(r.shipsheet, null, 1)}\n`);
  write('held.json', `${JSON.stringify({ held: r.held }, null, 1)}\n`);
  write('cursor.json', `${JSON.stringify(r.cursor, null, 1)}\n`);
}

// Makes the release on GitHub at a commit and adds the feeds to it. A release that already exists is kept and only gets the files.
export function publish({ repo, version, target, gh }) {
  const tag = `v${version}`;
  let exists = true;
  try { gh(['release', 'view', tag, '--repo', repo, '--json', 'tagName']); } catch { exists = false; }
  if (!exists) {
    const create = extra => gh(['release', 'create', tag, '--repo', repo, '--title', tag, '--notes-file', 'release-notes.md', ...extra]);
    // The default token may not tag an old commit; the release then takes the tip of the default branch.
    try { create(target ? ['--target', target] : []); } catch (e) { if (!target) throw e; create([]); }
  }
  gh(['release', 'upload', tag, ...ASSETS, '--repo', repo, '--clobber']);
}

// One release. trial: make the version, the notes and the files, and publish nothing. skipEmpty: publish nothing when no change is new.
export function release({ repo, also, done, cancelled, tags, upto, date, target, trial = false, upload = false, skipEmpty = false, gh, write, privateWords = null, late = [] }) {
  const r = planRelease({ repo, also, tags: tags ?? releasedTags(repo, gh), done, cancelled, upto, target, date, gh, privateWords, late });
  writeRelease(r, write);
  if (!trial && upload && !(skipEmpty && r.changes === 0)) publish({ repo, version: r.version, target, gh });
  return r;
}

// The history of a repository with no release yet: one release for each merged pull request, oldest first.
export function backfill({ repo, also, done, cancelled, gh, write, upto = null, privateWords = null }) {
  const prs = mergedPulls(repo, '', gh, null, upto).sort((a, b) => a.merged_at.localeCompare(b.merged_at));
  const made = [];
  for (const p of prs) {
    const r = release({ repo, also, done, cancelled, tags: releasedTags(repo, gh), upto: p.merged_at, date: p.merged_at.slice(0, 10), target: p.merge_commit_sha, upload: true, gh, write, privateWords });
    made.push(r.version);
  }
  return made;
}

// A push to the main branch: true when the commit changes a file the product ships (so people get it and it makes a release).
export function ships({ files, notShipped }) { return shippedFiles(files, notShipped).length > 0; }
