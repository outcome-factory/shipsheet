import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleChangeFile, ruleWording, ruleTitleUnique, rulePicture, rulePrivateWords, checkChange, failed } from './check.mjs';

const feat = { kind: 'feature', title: 'Export a board', sentence: 'Export a board as CSV from its menu.', picture: 'a.svg', noNote: null, developer: '' };
const svg = (size, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200"/>${extra}<text x="5" y="20" font-size="${size}">Board</text></svg>`;

test('change-file: bad example fails, good example passes', () => {
  const bad = ruleChangeFile({ files: ['src/a.mjs'], notShipped: ['docs/**'], hasChange: false });
  assert.equal(bad.status, 'fail'); assert.match(bad.message, /change-file/); assert.match(bad.message, /\.shipsheet\/changes/);
  assert.equal(ruleChangeFile({ files: ['docs/a.md'], notShipped: ['docs/**'], hasChange: false }).status, 'pass');
  assert.equal(ruleChangeFile({ files: ['src/a.mjs'], bot: true, hasChange: false }).status, 'pass');
  assert.equal(ruleChangeFile({ files: ['src/a.mjs'], hasChange: true }).status, 'pass');
});

test('wording: bad examples fail, good example passes', () => {
  assert.equal(ruleWording(feat).status, 'pass');
  assert.equal(ruleWording({ ...feat, title: 'Export' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, title: 'Export a whole board as a file today' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, sentence: 'Export a board. Share it.' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, sentence: Array(26).fill('word').join(' ') + '.' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, sentence: 'A board is exported by the menu.' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, sentence: 'Export a board as JSON.' }).status, 'fail');
  assert.equal(ruleWording({ ...feat, kind: 'fix' }).status, 'pass');
  assert.match(ruleWording({ ...feat, title: 'Export' }).message, /wording.*2 to 6 words/);
});

test('title-unique: bad example fails, good example passes', () => {
  assert.equal(ruleTitleUnique(feat, ['export a BOARD']).status, 'fail');
  assert.equal(ruleTitleUnique(feat, ['Share a board']).status, 'pass');
});

test('picture: bad examples fail, good example passes', () => {
  assert.equal(rulePicture(feat, svg(24)).status, 'pass');
  const small = rulePicture(feat, svg(10));
  assert.equal(small.status, 'fail'); assert.match(small.message, /700 px|1000 px|1440 px/);
  assert.equal(rulePicture(feat, svg(24, '<animate attributeName="x"/>')).status, 'fail');
  assert.equal(rulePicture(feat, svg(24, '<image href="a.png"/>')).status, 'fail');
  assert.equal(rulePicture(feat, null).status, 'fail');
  assert.equal(rulePicture(feat, '<svg><text font-size="20">x</text></svg>').status, 'fail');
});

test('private-words: bad example fails without showing the word, good passes, no list skips', () => {
  const bad = rulePrivateWords({ ...feat, sentence: 'Export the zorblax board.' }, ['zorblax']);
  assert.equal(bad.status, 'fail'); assert.ok(!bad.message.includes('zorblax'));
  assert.equal(rulePrivateWords(feat, ['zorblax']).status, 'pass');
  assert.equal(rulePrivateWords(feat, null).status, 'skipped');
});

test('check mode with no list gives no private-words result; a configured list still refuses and hides the word', () => {
  const text = '---\nkind: feature\ntitle: Export a board\nsentence: Export a zorblax board as CSV from its menu.\npicture: a.svg\n---\n';
  const none = checkChange({ changeText: text, files: ['src/a.mjs'], picture: svg(24), privateWords: null });
  assert.ok(!none.some(r => r.rule === 'private-words'));
  assert.deepEqual(failed(none), []);
  const set = checkChange({ changeText: text, files: ['src/a.mjs'], picture: svg(24), privateWords: ['zorblax'] });
  const f = failed(set).filter(r => r.rule === 'private-words');
  assert.equal(f.length, 1); assert.ok(!f[0].message.includes('zorblax'));
});

test('every message is one plain sentence', () => {
  for (const r of [ruleChangeFile({ files: ['x'], hasChange: false }), ruleWording({ ...feat, title: 'X' }), ruleTitleUnique(feat, ['Export a board']), rulePicture(feat, null), rulePrivateWords(feat, null)]) {
    assert.equal((r.message.match(/[.!?](\s|$)/g) || []).length, 1, r.message);
  }
});

test('checkChange runs all rules on a change file and on old lines', () => {
  const text = '---\nkind: feature\ntitle: Export a board\nsentence: Export a board as CSV from its menu.\npicture: a.svg\n---\n';
  const ok = checkChange({ changeText: text, files: ['src/a.mjs'], picture: svg(24), privateWords: ['zorblax'] });
  assert.deepEqual(failed(ok), []);
  const bad = checkChange({ changeText: text, files: ['src/a.mjs'], picture: svg(24), existingTitles: ['Export a board'] });
  assert.deepEqual(failed(bad).map(r => r.rule), ['title-unique']);
  assert.equal(checkChange({ changeText: '---\nkind: nope\n---\n', files: [] }).at(-1).rule, 'change-fields');
  assert.equal(checkChange({ files: ['src/a.mjs'] })[0].status, 'fail');
  assert.equal(checkChange({ description: 'Kind: fix', files: ['src/a.mjs'] }).length, 4);
});
