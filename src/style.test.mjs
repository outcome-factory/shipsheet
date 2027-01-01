import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStyle, StyleError } from './style.mjs';
import { ruleWording, rulePicture, checkChange, failed } from './check.mjs';
import { parseChangeFile } from './change.mjs';
import { MIXES, styleTests, releaseUnder, repoOf, CHANGE, SVG } from './styletests.mjs';
import { buildStatus } from './status.mjs';

const feat = { kind: 'feature', title: 'Export a board', sentence: 'Export a board as CSV from its menu.', picture: 'a.svg', noNote: null };

test('no settings file gives the default guides', () => {
  const s = loadStyle(() => null);
  assert.deepEqual(s.writing.titleWords, [2, 6]);
  assert.equal(s.writing.sentenceWords, 25);
  assert.equal(s.pictures.minTextPx, 10);
});

test('settings point at own guides, or turn pictures off', () => {
  const s = loadStyle(repoOf({ writing: 'own', pictures: 'own' }));
  assert.deepEqual(s.writing.titleWords, [1, 3]);
  assert.equal(s.pictures.minTextPx, 12);
  assert.equal(loadStyle(repoOf({ writing: 'default', pictures: 'off' })).pictures, 'off');
});

test('a wrong setting is refused with one plain sentence', () => {
  assert.throws(() => loadStyle(() => '{nope'), StyleError);
  assert.throws(() => loadStyle(p => (p.endsWith('settings.json') ? '{"writing":"missing.md"}' : null)), /not in the repository/);
  assert.throws(() => loadStyle(p => (p.endsWith('settings.json') ? '{"writing":"g.md"}' : '# no block')), /no json block/);
  assert.throws(() => loadStyle(p => (p.endsWith('settings.json') ? '{"writing":"g.md"}' : '```json\n{"titleWords":[3,1],"sentenceWords":5,"bannedWords":[]}\n```')), /titleWords/);
});

test('the active writing style sets the limits of the check', () => {
  const own = loadStyle(repoOf({ writing: 'own', pictures: 'default' })).writing;
  const def = loadStyle(() => null).writing;
  const long = { ...feat, title: 'Export a whole board now' };
  assert.equal(ruleWording(long, def).status, 'pass');
  assert.equal(ruleWording(long, own).status, 'fail');
  const gizmo = { ...feat, sentence: 'Export a gizmo as CSV.' };
  assert.equal(ruleWording(gizmo, def).status, 'pass');
  assert.equal(ruleWording(gizmo, own).status, 'fail');
  assert.equal(ruleWording({ ...feat, sentence: 'Export a board as JSON.' }, own).status, 'pass');
});

test('the active picture style sets the limits of the check', () => {
  const small = `<svg viewBox="0 0 400 200"><text font-size="11" fill="#ffffff">x</text></svg>`;
  const def = loadStyle(() => null).pictures;
  const own = loadStyle(repoOf({ writing: 'default', pictures: 'own' })).pictures;
  assert.equal(rulePicture(feat, small.replace('11', '16'), def).status, 'pass');
  assert.equal(rulePicture(feat, small.replace('11', '14'), own).status, 'fail');
  assert.equal(rulePicture(feat, `<svg viewBox="0 0 400 200"><rect fill="#123456"/></svg>`, own).status, 'fail');
  assert.equal(rulePicture(feat, SVG, own).status, 'pass');
});

test('with pictures off a note with no picture passes the check and the release', () => {
  const text = CHANGE({ picture: false });
  assert.throws(() => parseChangeFile(text), /picture/);
  const style = loadStyle(repoOf({ writing: 'default', pictures: 'off' }));
  const r = checkChange({ changeText: text, files: ['src/a.mjs'], picture: null, style });
  assert.deepEqual(failed(r), []);
  const rel = releaseUnder({ writing: 'default', pictures: 'off' }, { text, svg: null });
  assert.deepEqual(rel.failed, []);
  assert.equal(rel.entry.title, 'Export boards');
  assert.equal(rel.entry.picture, undefined);
  const withPicture = releaseUnder({ writing: 'default', pictures: 'off' }, { text: CHANGE() });
  assert.equal(withPicture.entry.picture, undefined);
  const still = checkChange({ changeText: text, files: ['src/a.mjs'], picture: null });
  assert.deepEqual(failed(still).map(x => x.rule), ['change-fields']);
});

test('fixed in every style: the kind, a title and a sentence, no repeated title', () => {
  const style = loadStyle(repoOf({ writing: 'own', pictures: 'off' }));
  const noTitle = '---\nkind: feature\nsentence: Export a board.\n---\n';
  assert.equal(checkChange({ changeText: noTitle, files: ['src/a.mjs'], style }).at(-1).rule, 'change-fields');
  const dup = checkChange({ changeText: CHANGE({ picture: false }), files: ['src/a.mjs'], style, existingTitles: ['Export boards'] });
  assert.deepEqual(failed(dup).map(r => r.rule), ['title-unique']);
});

test('a broken settings file fails the check with a style rule', () => {
  const r = checkChange({ changeText: CHANGE(), files: ['src/a.mjs'], styleError: 'Rule style: broken.' });
  assert.deepEqual(failed(r).map(x => x.rule), ['style']);
});

test('a release works under each of the 6 combinations', () => {
  assert.equal(MIXES.length, 6);
  for (const mix of MIXES) {
    const r = releaseUnder(mix);
    assert.deepEqual(r.failed, [], JSON.stringify(mix));
    assert.equal(r.entry.title, 'Export boards');
    assert.equal(r.shipsheet.notes.length, 1);
    assert.equal(Boolean(r.entry.picture), mix.pictures !== 'off');
  }
});

test('the styleTests line has 6 named items and a planted break makes one not ok', () => {
  const line = styleTests();
  assert.equal(line.items.length, 6);
  assert.equal(new Set(line.items.map(i => i.name)).size, 6);
  assert.equal(line.value, 6);
  assert.ok(line.items.every(i => i.ok));
  const s = buildStatus(null, new Date(), { styleTests: () => styleTests() });
  assert.equal(s.lines.styleTests.value, 6);
  // a picture that breaks the own guide's colours makes the own-picture mixes not ok
  const bad = releaseUnder({ writing: 'default', pictures: 'own' }, { svg: SVG.replace('#f5a623', '#123456') });
  assert.deepEqual(bad.failed, ['picture']);
});
