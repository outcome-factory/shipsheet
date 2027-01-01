import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readmeLine, readmeFromFile } from './readme.mjs';
import { buildStatus, LINES } from './status.mjs';

const page = (file, ran, findings = []) => ({ file, ran, findings });

test('one item for each check that ran, value is how many failed', () => {
  const line = readmeLine([
    page('README.md', ['hero/exists', 'links/relative'], [{ id: 'links/relative', level: 'fail' }]),
    page('docs/a.md', ['links/relative', 'badges/linked'], [{ id: 'badges/linked', level: 'warn' }]),
  ]);
  assert.deepEqual(line.items, [
    { name: 'badges/linked', ok: true },
    { name: 'hero/exists', ok: true },
    { name: 'links/relative', ok: false },
  ]);
  assert.equal(line.value, 1);
});

test('a check that did not run is left out and the line says why', () => {
  const line = readmeLine([page('README.md', ['hero/exists'])]);
  assert.ok(!line.items.some(i => i.name === 'links/external'));
  assert.ok(line.notRun.some(n => n.name === 'links/external' && n.why.length > 0));
  const all = readmeLine([page('README.md', ['hero/exists', 'links/external', 'badges/logo-renders', 'badges/count-source'])]);
  assert.deepEqual(all.notRun, []);
});

test('no result is an error, so the status line says it failed', () => {
  assert.throws(() => readmeLine([]), /no result/);
  assert.throws(() => readmeFromFile(''), /did not run/);
});

test('reads the result file and joins the status lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rm-'));
  const file = join(dir, 'r.json');
  writeFileSync(file, JSON.stringify([page('README.md', ['hero/exists'])]));
  assert.equal(readmeFromFile(file).items[0].name, 'hero/exists');
  assert.ok('readme' in LINES);
  const out = buildStatus(null, new Date(0), { readme: () => readmeFromFile(file) });
  assert.equal(out.lines.readme.value, 0);
  const missing = buildStatus(null, new Date(0), { readme: () => readmeFromFile(join(dir, 'none.json')) });
  assert.equal(missing.lines.readme.value, 0);
  assert.ok(missing.lines.readme.error);
});
