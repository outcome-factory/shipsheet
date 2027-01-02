import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realReleases, versionFault, findProducts } from './realreleases.mjs';

const change = (title, extra = '') => `---\nkind: feature\ntitle: ${title}\nsentence: Do ${title} now.\npicture: a.svg\n${extra}---\nbody\n`;
const note = (title, kind = 'feature') => ({ title, sentence: `Do ${title} now.`, kind, from: 'o/p' });

// world: { repo: { releases: [{ tag, at, notes, feed, added: [{ file, text }] }] } }, newest release first.
function fake(world, { products = [], settings = [] } = {}) {
  return args => {
    const a = args.join(' ');
    let m;
    if (args[0] === 'api' && args[1] === 'graphql') { const owner = args[args.indexOf('-F') + 1].replace('owner=', ''); return products.filter(p => p.startsWith(`${owner}/`) && settings.includes(p)).join('\n'); }
    if ((m = /^api repos\/(.+)\/releases\?/.exec(a))) return JSON.stringify(world[m[1]].releases.map(r => ({ tag: r.tag, at: r.at, assets: r.noShip ? [] : ['shipsheet.json', 'notes.json'] })));
    if ((m = /^release download (\S+) --repo (\S+) --pattern (\S+)/.exec(a))) {
      const r = world[m[2]]?.releases.find(x => x.tag === m[1]);
      if (!r || r.broken) throw new Error('not found');
      return JSON.stringify(m[3] === 'shipsheet.json' ? { version: m[1].slice(1), notes: r.notes } : { entries: r.feed });
    }
    if ((m = /^api repos\/(.+)\/compare\/(\S+)\.\.\.(\S+)/.exec(a))) {
      const r = world[m[1]].releases.find(x => x.tag === m[3]);
      return JSON.stringify((r.added ?? []).map(x => ({ filename: x.file, status: 'added' })));
    }
    if ((m = /^api repos\/(.+)\/contents\/(\S+)\?ref=(\S+)/.exec(a))) return world[m[1]].releases.find(x => x.tag === m[3]).added.find(x => x.file === m[2]).text;
    throw new Error(`unexpected gh ${a}`);
  };
}
const good = { 'o/p': { releases: [
  { tag: 'v0.2.0', at: '2027-01-02', notes: [note('Export a board')], feed: [{ version: '0.2.0', title: 'Export a board', picture: 'https://x/ok.svg' }], added: [{ file: '.shipsheet/changes/export.md', text: change('Export a board') }] },
  { tag: 'v0.1.1', at: '2027-01-01', notes: [], feed: [], added: [] },
  { tag: 'v0.1.0', at: '2026-12-31', notes: [], feed: [], added: [] },
] } };
const opens = url => !url.includes('gone');
const run = (world, o = {}) => realReleases({ gh: fake(world, o), opens, products: o.products ?? ['o/p'] });
const clone = w => JSON.parse(JSON.stringify(w));

test('one named item for each release read', () => {
  const r = run(good);
  assert.deepEqual(r.items.map(i => i.name), ['p: 0.2.0', 'p: 0.1.1', 'p: 0.1.0']);
  assert.equal(r.value, 0);
  assert.equal(r.error, undefined);
});

test('a planted wrong version shows as 1', () => {
  const w = clone(good); w['o/p'].releases[0].tag = 'v0.1.2';
  const r = run(w);
  assert.equal(r.value, 1);
  assert.match(r.items[0].name, /^p: 0\.1\.2 - the version should be 0\.2\.0/);
  assert.equal(r.items[0].ok, false);
});

test('a planted missing note shows as 1', () => {
  const w = clone(good); w['o/p'].releases[0].notes = [];
  const r = run(w);
  assert.equal(r.value, 1);
  assert.match(r.items[0].name, /missing from the release: Export a board/);
});

test('a planted picture that does not open shows as 1', () => {
  const w = clone(good); w['o/p'].releases[0].feed[0].picture = 'https://x/gone.svg';
  const r = run(w);
  assert.equal(r.value, 1);
  assert.match(r.items[0].name, /picture does not open: https:\/\/x\/gone\.svg/);
});

test('a release that cannot be read is left out and the reason is published', () => {
  const w = clone(good); w['o/p'].releases[1].broken = true;
  const r = run(w);
  assert.deepEqual(r.items.map(i => i.name), ['p: 0.2.0', 'p: 0.1.0']);
  assert.match(r.error, /could not read: p: 0\.1\.1/);
  assert.equal(r.value, 0);
});

test('only the newest 10 across products count, and a new product needs no change', () => {
  const many = n => ({ releases: Array.from({ length: n }, (_, i) => ({ tag: `v0.1.${n - i}`, at: `2027-01-${String(20 - i).padStart(2, '0')}`, notes: [], feed: [], added: [] })).concat({ tag: 'v0.1.0', at: '2026-01-01', notes: [], feed: [] }) });
  const world = { 'outcome-factory/a': many(7), 'other-org/b': many(7), 'outcome-factory/shipsheet': { releases: [] } };
  const r = realReleases({ gh: fake(world, { products: ['outcome-factory/a', 'other-org/b'], settings: ['outcome-factory/a', 'other-org/b'] }), opens, products: null, owners: ['outcome-factory', 'other-org'] });
  assert.equal(r.items.length, 10);
});

test('a product found by its settings file appears with no change here', () => {
  const found = findProducts({ gh: fake({}, { products: ['outcome-factory/new-app', 'other-org/plain'], settings: ['outcome-factory/new-app'] }), home: 'outcome-factory/shipsheet', owners: ['outcome-factory', 'other-org'] });
  assert.deepEqual(found.sort(), ['outcome-factory/new-app', 'outcome-factory/shipsheet']);
  const world = { 'outcome-factory/new-app': { releases: [{ tag: 'v0.1.0', at: '2027-01-03', notes: [], feed: [] }] } };
  const r = realReleases({ gh: fake(world, { products: ['outcome-factory/new-app'], settings: ['outcome-factory/new-app'] }), opens, products: ['outcome-factory/new-app'] });
  assert.deepEqual(r.items.map(i => i.name), ['new-app: 0.1.0']);
});

test('finding products costs one call for each owner, never one for each repository', () => {
  const calls = [];
  const inner = fake({}, { products: ['o/a', 'o/b', 'o/c'], settings: ['o/b'] });
  const found = findProducts({ gh: args => { calls.push(args); return inner(args); }, home: null, owners: ['o'] });
  assert.deepEqual(found, ['o/b']);
  assert.equal(calls.length, 1);
});

test('version rule', () => {
  assert.equal(versionFault('0.2.0', '0.1.4', [{ kind: 'feature' }]), null);
  assert.ok(versionFault('0.1.5', '0.1.4', [{ kind: 'feature' }]));
  assert.equal(versionFault('0.1.5', '0.1.4', []), null);
  assert.ok(versionFault('0.1.6', '0.1.4', []));
  assert.equal(versionFault('0.1.0', null, []), null);
});
