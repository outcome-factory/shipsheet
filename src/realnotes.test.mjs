import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realNotes, defaultCacheDir, NOTICE } from './realnotes.mjs';
import { buildStatus, LINES } from './status.mjs';

const GOOD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><text x="5" y="50" font-size="40">Board</text></svg>';
const notFound = () => new Error('gh: Not Found (HTTP 404)');

// A made-up GitHub: repos = { 'owner/name': { settings, files, releases: [{ tag, date, ship, feed }] } }.
function fake(repos) {
  return a => {
    if (a[0] === 'api' && a[1] === 'graphql') { const owner = a[a.indexOf('-F') + 1].replace('owner=', ''); return Object.keys(repos).filter(r => r.startsWith(`${owner}/`) && repos[r].settings != null).join('\n'); }
    if (a[0] === 'api' && /\/releases\?/.test(a[1])) {
      const r = repos[/^repos\/([^/]+\/[^/]+)\//.exec(a[1])[1]];
      r.listCalls = (r.listCalls ?? 0) + 1;
      return JSON.stringify(r.releases.slice(0, 100).map(x => ({ tagName: x.tag, publishedAt: x.date, assets: [x.ship && 'shipsheet.json', x.feed && 'notes.json'].filter(Boolean).map(name => ({ name, id: `${x.tag}|${name}` })) })));
    }
    if (a[0] === 'api' && /\/releases\/assets\//.test(a[1])) {
      const r = repos[/^repos\/([^/]+\/[^/]+)\//.exec(a[1])[1]];
      r.assetCalls = (r.assetCalls ?? 0) + 1;
      const [tag, name] = a[1].split('/assets/')[1].split('|');
      const rel = r.releases.find(x => x.tag === tag);
      return JSON.stringify(name === 'shipsheet.json' ? rel.ship : { entries: rel.feed });
    }
    if (a[0] === 'api') {
      const file = /contents\/([^?]+)/.exec(a[1])[1];
      const r = repos[/^repos\/([^/]+\/[^/]+)\//.exec(a[1])[1]];
      if (file === '.shipsheet/settings.json') { if (r.settings == null) throw notFound(); return r.settings; }
      if (r.files?.[file] == null) throw notFound();
      return r.files[file];
    }
    throw new Error(`unexpected call: ${a.join(' ')}`);
  };
}

const note = (o = {}) => ({ title: 'Export a board', sentence: 'Export a board as CSV from its menu.', kind: 'feature', from: 'o/p', ...o });
const entry = (version, o = {}) => ({ version, date: '2027-01-01', title: 'Export a board', sentence: 'Export a board as CSV from its menu.', picture: '.github/notes/a.svg', ...o });
const product = (over = {}) => ({
  settings: '{}', files: { '.github/notes/a.svg': GOOD },
  releases: [{ tag: 'v1.0.0', date: '2027-01-01T00:00:00Z', ship: { version: '1.0.0', notes: [note()] }, feed: [entry('1.0.0')] }], ...over,
});
const OWN = ['outcome-factory'];

test('realNotes: one named item for each note read, and a clean note is ok', () => {
  const gh = fake({ 'outcome-factory/alpha': product(), 'outcome-factory/plain': { settings: null, releases: [] } });
  const r = realNotes({ gh, owners: OWN, home: null });
  assert.deepEqual(r.items, [{ name: 'alpha: 1.0.0 Export a board', ok: true }]);
  assert.equal(r.value, 0);
  assert.equal(r.notice, NOTICE);
});

test('realNotes: keeps the newest 10 across products', () => {
  const rel = (major, i) => {
    const version = `${major}.${i}.0`, title = `Export sheet ${major} ${i}`;
    return { tag: `v${version}`, date: `2027-0${major}-${String(i + 1).padStart(2, '0')}T00:00:00Z`, ship: { version, notes: [note({ title })] }, feed: [entry(version, { title })] };
  };
  const gh = fake({
    'outcome-factory/a': product({ releases: Array.from({ length: 8 }, (_, i) => rel(1, i)) }),
    'other-owner/b': product({ releases: Array.from({ length: 6 }, (_, i) => rel(2, i)) }),
  });
  const r = realNotes({ gh, owners: ['outcome-factory', 'other-owner'], home: null });
  assert.equal(r.items.length, 10);
  assert.match(r.items[0].name, /^b: 2\.5\.0/);
  assert.equal(r.items.filter(i => i.name.startsWith('b:')).length, 6);
});

test('realNotes: a repeated title shows as 1', () => {
  const p = product();
  p.releases[0].ship.version = '1.1.0'; p.releases[0].feed = [entry('1.1.0'), entry('1.0.0')];
  const r = realNotes({ gh: fake({ 'outcome-factory/alpha': p }), owners: OWN, home: null });
  assert.equal(r.value, 1);
  assert.equal(r.items[0].ok, false);
  assert.match(r.items[0].name, /^alpha: 1\.1\.0 Export a board - Rule title-unique/);
});

test('realNotes: an unreadable picture shows as 1', () => {
  const r = realNotes({ gh: fake({ 'outcome-factory/alpha': product({ files: { '.github/notes/a.svg': 'not a picture' } }) }), owners: OWN, home: null });
  assert.equal(r.value, 1);
  assert.match(r.items[0].name, /Rule picture/);
});

test('realNotes: with pictures off, a note without a picture is no fault', () => {
  const bare = settings => { const p = product({ settings }); p.releases[0].feed = [entry('1.0.0', { picture: undefined })]; return p; };
  assert.equal(realNotes({ gh: fake({ 'outcome-factory/alpha': bare('{"pictures":"off"}') }), owners: OWN, home: null }).value, 0);
  assert.equal(realNotes({ gh: fake({ 'outcome-factory/alpha': bare('{}') }), owners: OWN, home: null }).value, 1);
});

test('realNotes: a note whose check throws is an item with ok false and its fault', () => {
  const inner = fake({ 'outcome-factory/alpha': product() });
  const gh = a => { if (a[0] === 'api' && a[1].includes('a.svg')) throw new Error('network down'); return inner(a); };
  const r = realNotes({ gh, owners: OWN, home: null });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].ok, false);
  assert.match(r.items[0].name, /could not be checked: network down/);
  assert.equal(r.value, 1);
});

test('realNotes: a picture given as a raw address at the release tag is read and checked', () => {
  const p = product();
  p.releases[0].feed = [entry('1.0.0', { picture: 'https://raw.githubusercontent.com/outcome-factory/alpha/v1.0.0/.github/notes/a.svg' })];
  assert.deepEqual(realNotes({ gh: fake({ 'outcome-factory/alpha': p }), owners: OWN, home: null }).items, [{ name: 'alpha: 1.0.0 Export a board', ok: true }]);
  const bad = product({ files: { '.github/notes/a.svg': 'not a picture' } });
  bad.releases[0].feed = p.releases[0].feed;
  const r = realNotes({ gh: fake({ 'outcome-factory/alpha': bad }), owners: OWN, home: null });
  assert.match(r.items[0].name, /Rule picture/);
});

test('realNotes: a picture given as a release download address is read from the notes folder at the release tag', () => {
  const p = product();
  p.releases[0].feed = [entry('1.0.0', { picture: 'https://github.com/outcome-factory/alpha/releases/download/v1.0.0/a.svg' })];
  assert.deepEqual(realNotes({ gh: fake({ 'outcome-factory/alpha': p }), owners: OWN, home: null }).items, [{ name: 'alpha: 1.0.0 Export a board', ok: true }]);
});

test('status: the job adds realNotes and keeps every other line', () => {
  const lines = { realNotes: () => realNotes({ gh: fake({ 'outcome-factory/alpha': product() }), owners: OWN, home: null }) };
  const out = buildStatus({ lines: { pastNotes: { value: 51, items: [] } } }, new Date(0), lines);
  assert.equal(out.lines.pastNotes.value, 51);
  assert.equal(out.lines.realNotes.items.length, 1);
  assert.equal(typeof LINES.realNotes, 'function');
});

const bare = i => ({ tag: `v2.${i}.0`, date: `2027-01-${String(30 - Math.min(i, 29)).padStart(2, '0')}T00:00:00Z`, ship: { version: `2.${i}.0`, notes: [] }, feed: [] });

test('realNotes: reads back past the newest 10 releases to find notes', () => {
  const old = product().releases[0];
  const releases = [...Array.from({ length: 11 }, (_, i) => bare(i)), old];
  const r = realNotes({ gh: fake({ 'outcome-factory/alpha': product({ releases }) }), owners: OWN, home: null });
  assert.deepEqual(r.items, [{ name: 'alpha: 1.0.0 Export a board', ok: true }]);
});

test('realNotes: stops at 100 releases for each product', () => {
  const repos = { 'outcome-factory/alpha': product({ releases: Array.from({ length: 150 }, (_, i) => bare(i)) }) };
  const r = realNotes({ gh: fake(repos), owners: OWN, home: null });
  assert.equal(r.items.length, 0);
  assert.equal(repos['outcome-factory/alpha'].listCalls, 1);
});

test('realNotes: one call reads all releases of a product, with their assets', () => {
  const repos = { 'outcome-factory/alpha': product({ releases: [...Array.from({ length: 30 }, (_, i) => bare(i)), product().releases[0]] }) };
  realNotes({ gh: fake(repos), owners: OWN, home: null });
  assert.equal(repos['outcome-factory/alpha'].listCalls, 1);
});

test('realNotes: one product with many notes reads its settings file once', () => {
  const rel = i => ({ tag: `v1.${i}.0`, date: `2027-01-0${i + 1}T00:00:00Z`, ship: { version: `1.${i}.0`, notes: [note({ title: `Export sheet ${i}` })] }, feed: [entry(`1.${i}.0`, { title: `Export sheet ${i}` })] });
  const inner = fake({ 'outcome-factory/a': product({ releases: Array.from({ length: 5 }, (_, i) => rel(i)) }) });
  let settingsReads = 0;
  const gh = a => { if (/contents\/\.shipsheet\/settings\.json/.test(a[1] ?? '')) settingsReads++; return inner(a); };
  const r = realNotes({ gh, owners: OWN, home: null });
  assert.equal(r.items.length, 5);
  assert.equal(settingsReads, 1);
});

test('realNotes: one call reads each release file, with no release lookup first', () => {
  const repos = { 'outcome-factory/alpha': product() };
  const r = realNotes({ gh: fake(repos), owners: OWN, home: null });
  assert.equal(r.value, 0);
  assert.equal(repos['outcome-factory/alpha'].assetCalls, 2);
});

test('realNotes: release files are read only for the newest releases of all products', () => {
  const rel = (p, i) => { const version = `1.${i}.0`, title = `Export ${p} ${i}`; return { tag: `v${version}`, date: `2027-0${p}-${String(i + 1).padStart(2, '0')}T00:00:00Z`, ship: { version, notes: [note({ title })] }, feed: [entry(version, { title })] }; };
  const repos = {
    'outcome-factory/a': product({ releases: Array.from({ length: 10 }, (_, i) => rel(1, i)) }),
    'outcome-factory/b': product({ releases: Array.from({ length: 10 }, (_, i) => rel(2, i)) }),
  };
  const r = realNotes({ gh: fake(repos), owners: OWN, home: null });
  assert.equal(r.items.length, 10);
  assert.ok(repos['outcome-factory/a'].assetCalls === undefined, 'the older product needs no file read');
  assert.equal(repos['outcome-factory/b'].assetCalls, 20);
});

test('realNotes: a read is kept on disk for an hour and the last answer stands in when GitHub refuses', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cache-'));
  const inner = fake({ 'outcome-factory/alpha': product() });
  let calls = 0, down = false;
  const gh = a => { calls++; if (down) throw new Error('gh: API rate limit exceeded for user ID 1'); return inner(a); };
  let clock = 1000;
  const first = realNotes({ gh, owners: OWN, home: null, cacheDir: dir, now: () => clock });
  const made = calls;
  assert.ok(made > 0);
  realNotes({ gh, owners: OWN, home: null, cacheDir: dir, now: () => clock + 1000 });
  assert.equal(calls, made, 'a second read inside the hour makes no call');
  clock += 2 * 3600 * 1000; down = true;
  const again = realNotes({ gh, owners: OWN, home: null, cacheDir: dir, now: () => clock });
  assert.deepEqual(again.items, first.items, 'the stale answer stands in while the limit is spent');
  assert.throws(() => realNotes({ gh, owners: OWN, home: null, cacheDir: mkdtempSync(join(tmpdir(), 'notes-cache-')), now: () => clock }), /rate limit/);
});

test('the kept reads live in a folder that stays, not the temporary folder', () => {
  assert.equal(defaultCacheDir({}, 'h'), join('h', '.cache', 'shipsheet', 'real-notes'));
  assert.equal(defaultCacheDir({ XDG_CACHE_HOME: 'x' }, 'h'), join('x', 'shipsheet', 'real-notes'));
  assert.equal(defaultCacheDir({ SHIPSHEET_CACHE_DIR: 'y' }, 'h'), 'y');
});

test('realNotes: the feed of a release with no notes is not read', () => {
  const repos = { 'outcome-factory/alpha': product({ releases: [{ tag: 'v1.0.0', date: '2027-01-01T00:00:00Z', ship: { version: '1.0.0', notes: [] }, feed: [] }] }) };
  realNotes({ gh: fake(repos), owners: OWN, home: null });
  assert.equal(repos['outcome-factory/alpha'].assetCalls, 1);
});

test('realNotes: reads of release files are kept for good, and only the lists are read again after an hour', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-cache-'));
  const inner = fake({ 'outcome-factory/alpha': product() });
  const seen = [];
  const gh = a => { seen.push(a[1]); return inner(a); };
  let clock = 1000;
  realNotes({ gh, owners: OWN, home: null, cacheDir: dir, now: () => clock });
  seen.length = 0; clock += 3 * 3600 * 1000;
  realNotes({ gh, owners: OWN, home: null, cacheDir: dir, now: () => clock });
  assert.ok(seen.length > 0);
  assert.ok(seen.every(s => !/releases\/assets\/\d+$/.test(s) && !/\?ref=v?\d/.test(s)), `read again: ${seen.join(' ')}`);
});

test('realNotes: with the limit spent and nothing kept, the last published answer stands in, marked stale', () => {
  const gh = () => { throw new Error('gh: API rate limit exceeded for user ID 1'); };
  const line = { value: 0, items: [{ name: 'a: 1.0.0 T', ok: true }], notice: NOTICE };
  const r = realNotes({ gh, owners: OWN, home: null, published: () => line });
  assert.deepEqual(r.items, line.items);
  assert.match(r.stale, /rate limit/);
  assert.throws(() => realNotes({ gh, owners: OWN, home: null, published: () => null }), /rate limit/);
  assert.throws(() => realNotes({ gh: () => { throw new Error('boom'); }, owners: OWN, home: null, published: () => line }), /boom/);
});
