import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChangeFile, parseDescription, ChangeError } from './change.mjs';

const file = `---
kind: feature
title: Export a board
sentence: Export a board as CSV from its menu.
picture: .github/notes/export.svg
---
Reads the board rows in order.
`;
const body = `Some text.\nKind: feature\nTitle: Export a board\nNote: Export a board as CSV from its menu.\nPicture: .github/notes/export.svg\n`;

test('both forms give the same record', () => {
  const a = parseChangeFile(file);
  const b = parseDescription(body);
  assert.deepEqual({ ...a, developer: '' }, b);
  assert.equal(a.developer, 'Reads the board rows in order.');
  assert.equal(a.kind, 'feature');
});

test('no-note feature and fix agree in both forms', () => {
  assert.deepEqual(
    parseChangeFile('---\nkind: feature\nno-note: only the API changes\n---\n'),
    parseDescription('Kind: feature\nNo note: only the API changes'));
  assert.deepEqual(parseChangeFile('---\nkind: fix\n---\n'), parseDescription('Kind: fix'));
});

const refused = (fn, field) => assert.throws(fn, e => e instanceof ChangeError && e.field === field && e.message.includes(field));

test('a missing field is refused with its name', () => {
  refused(() => parseChangeFile('---\ntitle: x\n---\n'), 'kind');
  refused(() => parseChangeFile('---\nkind: feature\nsentence: s\npicture: a.svg\n---\n'), 'title');
  refused(() => parseChangeFile('---\nkind: feature\ntitle: t\npicture: a.svg\n---\n'), 'sentence');
  refused(() => parseChangeFile('---\nkind: feature\ntitle: t\nsentence: s\n---\n'), 'picture');
  refused(() => parseDescription('Kind: feature\nTitle: t\nPicture: a.svg'), 'sentence');
});

test('an unknown field or value is refused with its name', () => {
  refused(() => parseChangeFile('---\nkind: fix\ncolour: red\n---\n'), 'colour');
  refused(() => parseChangeFile('---\nkind: bug\n---\n'), 'kind');
  refused(() => parseChangeFile('---\nkind: feature\ntitle: t\nsentence: s\npicture: a.png\n---\n'), 'picture');
  refused(() => parseChangeFile('---\nkind: fix\nkind: fix\n---\n'), 'kind');
});

test('pull: a change file may name the pull request that made it; a bad number is refused', () => {
  const ok = parseChangeFile('---\nkind: feature\ntitle: Export a board\nsentence: Export a board as CSV.\npicture: a.svg\npull: 12\n---\n');
  assert.equal(ok.pull, '12');
  assert.throws(() => parseChangeFile('---\nkind: fix\npull: twelve\n---\n'), /pull: must be the number/);
});
