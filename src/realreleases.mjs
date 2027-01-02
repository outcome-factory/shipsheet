// realReleases: the newest 10 real releases across all products, each checked once a day.
// A product is a public repository of an owner in OWNERS that holds .shipsheet/settings.json on its default branch (the repository
// that runs the job always counts). A release is right when its version fits its notes, each change file merged since the release
// before it is in its notes, and each picture it adds to the feed opens.
// `gh(args) -> text` and `opens(url) -> boolean` are given by the caller, so the line runs on fakes in tests.
import { execFileSync } from 'node:child_process';
import { compare } from './version.mjs';
import { parseChangeFile } from './change.mjs';
import { same } from './notes.mjs';

// The owners to look in: the repository variable SHIPSHEET_OWNERS (names split by spaces); without it, the owner of HOME only.
export const OWNERS = (process.env.SHIPSHEET_OWNERS ?? '').split(/[\s,]+/).filter(Boolean);
export const HOME = 'outcome-factory/shipsheet';
export const SETTINGS = '.shipsheet/settings.json';
export const CHANGES = /^\.shipsheet\/changes\/[^/]+\.md$/;
export const COUNT = 10;

export const realGh = args => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
export const realOpens = url => {
  try { return /^2/.test(execFileSync('curl', ['-s', '-L', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '20', url], { encoding: 'utf8' })); } catch { return false; }
};

const short = repo => repo.split('/').at(-1);
const parse = v => /^v?(\d+\.\d+\.\d+)$/.exec(String(v))?.[1] ?? null;

const PRODUCT_QUERY = `query($owner: String!, $endCursor: String) { repositoryOwner(login: $owner) { repositories(first: 100, after: $endCursor, privacy: PUBLIC, isArchived: false) { nodes { nameWithOwner object(expression: "HEAD:${SETTINGS}") { id } } pageInfo { hasNextPage endCursor } } } }`;
const PRODUCT_JQ = '.data.repositoryOwner.repositories.nodes[] | select(.object != null) | .nameWithOwner';

// The products: public repositories of the owners that hold the settings file, and the repository that runs the job.
export function findProducts({ gh, owners = OWNERS.length ? OWNERS : [HOME.split('/')[0]], home = HOME }) {
  const found = new Set(home ? [home] : []);
  for (const owner of owners) {
    // One paged query for the whole owner: a call for each repository spent the hourly GitHub rate limit.
    const names = gh(['api', 'graphql', '--paginate', '-f', `query=${PRODUCT_QUERY}`, '-F', `owner=${owner}`, '--jq', PRODUCT_JQ]);
    for (const name of names.split('\n').map(l => l.trim()).filter(Boolean)) found.add(name);
  }
  return [...found];
}

// The version the notes call for, from the release before: a feature note raises the middle number. Without one, the last number
// rises; the middle number may too, as a feature only a developer feels has no note.
export function versionFault(version, before, notes) {
  if (!before) return null;
  const [a, b, c] = before.split('.').map(Number);
  const patch = `${a}.${b}.${c + 1}`, minor = `${a}.${b + 1}.0`;
  if (notes.some(n => n.kind === 'feature')) return version === minor ? null : `the version should be ${minor} after ${before} because a feature is in it`;
  return version === patch || version === minor ? null : `the version should be ${patch} after ${before}`;
}

const asset = (gh, repo, tag, name) => JSON.parse(gh(['release', 'download', tag, '--repo', repo, '--pattern', name, '--output', '-']));

// The faults of one release: [] when it is right. Throws when it cannot be read.
export function releaseFaults({ gh, opens, repo, tag, version, before, beforeTag }) {
  const faults = [];
  const ship = asset(gh, repo, tag, 'shipsheet.json');
  const notes = Array.isArray(ship?.notes) ? ship.notes : [];
  const fault = versionFault(version, before, notes);
  if (fault) faults.push(fault);
  if (beforeTag) {
    const files = JSON.parse(gh(['api', `repos/${repo}/compare/${beforeTag}...${tag}`, '--jq', '[.files[] | {filename, status}]']));
    const missing = [];
    for (const f of files.filter(x => x.status === 'added' && CHANGES.test(x.filename))) {
      let rec;
      try { rec = parseChangeFile(gh(['api', `repos/${repo}/contents/${f.filename}?ref=${tag}`, '-H', 'Accept: application/vnd.github.raw']), { pictures: false }); } catch { continue; }
      if (rec.kind === 'feature' && !rec.noNote && !notes.some(n => same(n, rec))) missing.push(rec.title);
    }
    if (missing.length) faults.push(`${missing.length === 1 ? 'a note is' : `${missing.length} notes are`} missing from the release: ${missing.join('; ')}`);
  }
  const feed = asset(gh, repo, tag, 'notes.json');
  const shut = (feed?.entries ?? []).filter(e => e.version === version && e.picture && !opens(e.picture)).map(e => e.picture);
  if (shut.length) faults.push(`${shut.length === 1 ? 'a picture does' : `${shut.length} pictures do`} not open: ${shut.join(', ')}`);
  return faults;
}

// The line: value is the number of releases that are wrong; a release that could not be read is left out of items and named in error.
export function realReleases({ gh = realGh, opens = realOpens, products = null, count = COUNT, owners } = {}) {
  const list = products ?? findProducts({ gh, owners });
  const all = [], unread = [];
  for (const repo of list) {
    try {
      const rels = JSON.parse(gh(['api', `repos/${repo}/releases?per_page=100`, '--jq', '[.[] | select(.draft | not) | {tag: .tag_name, at: .published_at, assets: [.assets[].name]}]']))
        .map(r => ({ ...r, repo, version: parse(r.tag) })).filter(r => r.version)
        .sort((x, y) => compare(y.version, x.version));
      rels.forEach((r, i) => { r.before = rels[i + 1]?.version ?? null; r.beforeTag = rels[i + 1]?.tag ?? null; });
      all.push(...rels.filter(r => r.assets.includes('shipsheet.json')));
    } catch (e) { unread.push(`${short(repo)} (${String(e?.message ?? e).split('\n')[0]})`); }
  }
  const newest = all.sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, count);
  const items = [];
  for (const r of newest) {
    const name = `${short(r.repo)}: ${r.version}`;
    try {
      const faults = releaseFaults({ gh, opens, repo: r.repo, tag: r.tag, version: r.version, before: r.before, beforeTag: r.beforeTag });
      items.push({ name: faults.length ? `${name} - ${faults.join('; ')}` : name, ok: faults.length === 0 });
    } catch (e) { unread.push(`${name} (${String(e?.message ?? e).split('\n')[0]})`); }
  }
  return { value: items.filter(i => !i.ok).length, items, ...(unread.length && { error: `could not read: ${unread.join(', ')}` }) };
}
