import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, parseWords, WORDS_SECRET } from './run.mjs';

const change = '---\nkind: feature\ntitle: Export a board\nsentence: Export a board as CSV from its menu.\npicture: .github/notes/a.svg\n---\n';
const svg = '<svg viewBox="0 0 400 200"><text font-size="20">Board</text></svg>';
const mk = ({ files, body = '', user = { type: 'User', login: 'pat' }, read = {}, base = {} }) => ({
  event: { pull_request: { base: { sha: 'b' }, head: { sha: 'h' }, body, user } },
  io: {
    git: a => (a[0] === 'diff' ? files.join('\n') : a[0] === 'ls-tree' ? Object.keys(base).join('\n') : base[a[1].split(':')[1]] ?? ''),
    read: p => read[p] ?? null,
  },
});

test('run: bad example fails with a plain sentence, good example passes', () => {
  const bad = run({ ...mk({ files: ['src/a.mjs'] }), env: {} });
  assert.equal(bad.ok, false); assert.match(bad.lines[0], /change-file/);
  const good = run({ ...mk({ files: ['src/a.mjs', '.shipsheet/changes/x.md'], read: { '.shipsheet/changes/x.md': change, '.github/notes/a.svg': svg } }), env: { [WORDS_SECRET]: 'zzword' } });
  assert.equal(good.ok, true); assert.deepEqual(good.lines, []);
});

test('run: bot and not-shipped pull requests need no change file', () => {
  assert.equal(run({ ...mk({ files: ['src/a.mjs'], user: { type: 'Bot', login: 'dependabot[bot]' } }), env: {} }).ok, true);
  assert.equal(run({ ...mk({ files: ['docs/a.md'], read: { '.shipsheet/not-shipped': '# docs\ndocs/**\n' } }), env: {} }).ok, true);
});

test('run: a repeated title fails; no word list leaves out the private-word rule with no warning', () => {
  const m = mk({ files: ['.shipsheet/changes/x.md'], read: { '.shipsheet/changes/x.md': change, '.github/notes/a.svg': svg }, base: { '.shipsheet/changes/old.md': change } });
  const r = run({ ...m, env: {} });
  assert.equal(r.ok, false);
  assert.ok(r.lines.some(l => /title-unique/.test(l)));
  assert.ok(!r.lines.some(l => /private-words|did not run/.test(l)));
});

test('parseWords: one word a line, empty gives null', () => {
  assert.deepEqual(parseWords('a\n\n b \n'), ['a', 'b']);
  assert.equal(parseWords(''), null);
  assert.equal(parseWords(undefined), null);
});

test('run: a change file with an unknown field fails its check with the field named', () => {
  const bad = '---\nkind: feature\ncolour: red\n---\n';
  const r = run({ ...mk({ files: ['.shipsheet/changes/x.md'], read: { '.shipsheet/changes/x.md': bad } }), env: {} });
  assert.equal(r.ok, false);
  assert.ok(r.lines.some(l => /change-fields/.test(l) && /colour/.test(l)));
});
