import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drills, drillsLine, BAD } from './drills.mjs';
import { checkChange } from './check.mjs';
import { buildStatus } from './status.mjs';

const off = tag => input => checkChange(input).filter(r => !tag.test(`${r.rule} ${r.message}`));

test('12 named bad notes are all refused', () => {
  const r = drills();
  assert.equal(r.items.length, 12);
  assert.equal(new Set(r.items.map(i => i.name)).size, 12);
  assert.ok(r.items.every(i => i.ok), JSON.stringify(r.items.filter(i => !i.ok)));
  assert.equal(r.value, 0);
});

test('with one rule switched off, the line shows 1', () => {
  for (const c of BAD) {
    const r = drills(off(c.tag));
    assert.equal(r.value, 1, c.name);
    assert.deepEqual(r.items.filter(i => !i.ok).map(i => i.name), [c.name]);
  }
});

test('a refused good note gives a line with no value and no items', () => {
  const line = drillsLine(input => [...checkChange(input), { rule: 'wording', status: 'fail', message: 'x' }]);
  assert.equal(line.value, undefined);
  assert.deepEqual(line.items, []);
  assert.match(line.error, /good note/);
});

test('a case that did not run is left out', () => {
  let n = 0;
  const r = drills(input => { if (++n === 3) throw new Error('boom'); return checkChange(input); });
  assert.equal(r.items.length, 11);
});

test('the status file holds the drills line and keeps the others', () => {
  const s = buildStatus({ lines: { other: { value: 5, items: [] } } }, new Date(0), { drills: () => drillsLine() });
  assert.equal(s.lines.other.value, 5);
  assert.equal(s.lines.drills.items.length, 12);
});
