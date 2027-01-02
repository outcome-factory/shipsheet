// The status line `realNotes`: the newest published notes, checked again with the newest rules and the settings of their own product.
// Products are found by looking: each public repository of the owners that holds .shipsheet/settings.json on main.
// A note comes from a release that holds shipsheet.json. Each note is one item, named `<product>: <version> <title>`, with the broken
// rules in plain words after it. `value` is how many notes break a rule. A note whose check throws is an item with ok false and the fault in words.
// A note's picture is a repository path, or a full address (https://raw.githubusercontent.com/<repo>/<ref>/<path>); the file is read at that address.
// The private word rule needs a word list that only the product holds, so it does not run here (`notice` says so).
// `gh(args) -> text` is given by the caller and throws when the call fails, so the line runs on a fake in tests.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadStyle, SETTINGS_FILE, StyleError } from './style.mjs';
import { findProducts } from './realreleases.mjs';
import { ruleWording, ruleTitleUnique, rulePicture } from './check.mjs';

export const NEWEST = 10;
export const MAX_RELEASES = 100;
export const NOTICE = 'The private word rule did not run: its word list is a secret that only each product holds.';

const missing = e => /\b404\b|not found/i.test(String(e?.message ?? e) + String(e?.stderr ?? ''));
const RAW = ['-H', 'Accept: application/vnd.github.raw'];

// The text of a file of a repository at a ref, or null when the file is not there. Any other fault throws.
export function fileAt(repo, path, ref, gh) {
  try { return gh(['api', `repos/${repo}/contents/${path}?ref=${ref}`, ...RAW]); } catch (e) { if (missing(e)) return null; throw e; }
}

// The releases of one product that carry notes, newest first. One call lists the newest MAX_RELEASES releases with their assets (a call for each release spent the GitHub rate limit).
export function releasesOf(repo, gh) {
  const releases = JSON.parse(gh(['api', `repos/${repo}/releases?per_page=${MAX_RELEASES}`, '--jq', '[.[] | select(.draft | not) | {tagName: .tag_name, publishedAt: .published_at, assets: [.assets[] | {name, id}]}]']));
  return releases.filter(r => r.assets.some(a => a.name === 'shipsheet.json')).map(rel => ({ repo, rel }));
}

// The newest notes of all products: { repo, version, date, title, sentence, kind, picture, feed, tag }.
// The release files are read only for the newest releases of all products together, so a run costs about 2 calls for each of the newest 10 notes, whatever the number of products.
export function newestNotes(repos, gh, limit = NEWEST) {
  const all = repos.flatMap(repo => releasesOf(repo, gh));
  all.sort((a, b) => String(b.rel.publishedAt).localeCompare(String(a.rel.publishedAt)));
  const out = [];
  for (const { repo, rel } of all) {
    // A release older than the newest `limit` notes already read cannot change the newest `limit`.
    if (out.length >= limit && String(rel.publishedAt) < String(out[limit - 1].date)) break;
    readRelease(repo, rel, gh, out);
    out.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.order - b.order);
  }
  return out;
}

function readRelease(repo, rel, gh, out) {
  const assets = rel.assets;
  if (!assets.some(a => a.name === 'shipsheet.json')) return;
  // One call for each asset, by its id: `gh release download` looked the release up first, which doubled the calls.
  const get = name => { const a = assets.find(x => x.name === name); return a ? JSON.parse(gh(['api', `repos/${repo}/releases/assets/${a.id}`, '-H', 'Accept: application/octet-stream'])) : null; };
  const ship = get('shipsheet.json');
  if (!ship?.notes?.length) return;
  const feed = get('notes.json')?.entries ?? [];
  for (const [i, n] of (ship?.notes ?? []).entries()) {
    const version = ship.version ?? rel.tagName.replace(/^v/, '');
    const entry = feed.find(e => e.version === version && e.title === n.title);
    out.push({ repo, tag: rel.tagName, version, date: rel.publishedAt, order: i, title: n.title, sentence: n.sentence, kind: n.kind ?? 'feature', picture: entry?.picture ?? null, feed });
  }
}

// Checks one note with the rules of its own product. Returns the broken rules as plain sentences.
// Where a picture lives: { repo, path, ref }. A full raw address names its own repository and ref.
export function pictureAt(note) {
  const m = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/(.+)$/.exec(note.picture);
  if (m) return { repo: m[1], ref: m[2], path: m[3] };
  // A release download address names the file the release carries: the notes folder holds it at that tag.
  const d = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/([^/]+)$/.exec(note.picture);
  return d ? { repo: d[1], ref: d[2], path: `.github/notes/${d[3]}` } : { repo: note.repo, ref: note.tag, path: note.picture };
}

export function checkNote(note, gh) {
  const repoRead = p => fileAt(note.repo, p, 'main', gh);
  let style;
  try { style = loadStyle(repoRead); } catch (e) { if (e instanceof StyleError) return [e.message]; throw e; }
  const rec = { kind: note.kind, title: note.title, sentence: note.sentence };
  const at = note.feed.findIndex(e => e.version === note.version && e.title === note.title);
  const older = (at >= 0 ? note.feed.slice(at + 1) : note.feed).map(e => e.title);
  const bad = [ruleWording(rec, style.writing), ruleTitleUnique(rec, older)];
  if (style.pictures !== 'off' && rec.kind === 'feature') {
    if (!note.picture) bad.push({ status: 'fail', message: 'Rule picture: the note has no picture; add one, or set pictures to off.' });
    else {
      const at = pictureAt(note);
      const svg = fileAt(at.repo, at.path, at.ref, gh);
      bad.push(svg == null ? { status: 'fail', message: 'Rule picture: the picture file is not in the repository at the release; the note shows no picture.' } : rulePicture(rec, svg, style.pictures));
    }
  }
  return bad.filter(r => r.status === 'fail').map(r => r.message);
}

// Repeats of one file read (a product's settings, guides or picture) are answered from memory, a 404 too, so ten notes of one product cost one read of each file.
export function memoFiles(gh) {
  const seen = new Map();
  return a => {
    if (a[0] !== 'api' || !/\/contents\//.test(a[1])) return gh(a);
    const key = a.join('\0');
    if (!seen.has(key)) { try { seen.set(key, { v: gh(a) }); } catch (e) { if (!missing(e)) throw e; seen.set(key, { e }); } }
    const hit = seen.get(key);
    if (hit.e) throw hit.e;
    return hit.v;
  };
}

// Each read is kept on disk for an hour, so a proof read again and again spends no rate limit. When a read fails (the limit is spent,
// GitHub is down) the last answer stands in, however old, so the line still reads. The paged product query is kept too.
// The folder of the kept reads. The temporary folder of a Mac is emptied, and then a run that starts when the limit is spent has no last answer to stand on, so the default is a folder that stays.
export function defaultCacheDir(env = process.env, home = homedir()) {
  return env.SHIPSHEET_CACHE_DIR || join(env.XDG_CACHE_HOME || join(home, '.cache'), 'shipsheet', 'real-notes');
}

export const CACHE_MS = 60 * 60 * 1000;
// A release asset by its id, and a file at a release tag, never change: such a read is kept for good, so a run after the limit resets
// reads only the lists, and a run that the limit cuts short keeps what it read.
export const immutable = a => a[0] === 'api' && (/\/releases\/assets\/\d+$/.test(a[1]) || /\/contents\/.*\?ref=v?\d+\.\d+\.\d+/.test(a[1]));
export function diskReads(gh, dir, now = Date.now) {
  return a => {
    const file = join(dir, `${createHash('sha256').update(a.join('\0')).digest('hex')}.json`);
    let kept = null;
    try { kept = JSON.parse(readFileSync(file, 'utf8')); } catch { /* nothing kept yet */ }
    if (kept && (immutable(a) || now() - kept.at < CACHE_MS)) return kept.text;
    try {
      const text = gh(a);
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, JSON.stringify({ at: now(), text }));
      return text;
    } catch (e) { if (kept && !missing(e)) return kept.text; throw e; }
  };
}

// The line as last published on the branch `status`, read over plain HTTPS (that read spends no GitHub API limit). Null when it cannot be read.
export const PUBLISHED = 'https://raw.githubusercontent.com/outcome-factory/shipsheet/status/status.json';
export function publishedNotes(url = PUBLISHED) {
  try {
    const text = execFileSync('curl', ['-sfL', '--max-time', '20', url], { encoding: 'utf8' });
    const line = JSON.parse(text)?.lines?.realNotes;
    return line && !line.error && Array.isArray(line.items) ? line : null;
  } catch { return null; }
}

// When the GitHub rate limit is spent and no kept read is there to stand on, the last published answer stands in, marked stale.
export function realNotes(opts = {}) {
  const { published } = opts;
  try { return readNotes(opts); } catch (e) {
    const why = String(e?.message ?? e);
    const last = published && /rate limit/i.test(why) ? published() : null;
    if (!last) throw e;
    return { ...last, stale: why.split('\n')[0] };
  }
}

function readNotes({ gh: rawGh, owners, home, limit = NEWEST, cacheDir, now } = {}) {
  const gh = memoFiles(cacheDir ? diskReads(rawGh, cacheDir, now) : rawGh);
  const all = newestNotes(findProducts({ gh, ...(owners && { owners }), ...(home !== undefined && { home }) }), gh, limit);
  const items = [];
  for (const note of all.slice(0, limit)) {
    let broken;
    try { broken = checkNote(note, gh); } catch (e) { broken = [`The note could not be checked: ${String(e?.message ?? e).split('\n')[0]}`]; }
    const base = `${note.repo.split('/').pop()}: ${note.version} ${note.title}`;
    items.push({ name: broken.length ? `${base} - ${broken.join(' ')}` : base, ok: !broken.length });
  }
  return { value: items.filter(i => !i.ok).length, items, notice: NOTICE };
}
