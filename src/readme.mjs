// The status line `readme`: one named item for each Readmerlin check that ran, `ok` when no page failed it, and `value` is how many
// checks failed. A check that did not run is left out of `items` and listed under `notRun` with the reason.
import { readFileSync } from 'node:fs';

// Checks that depend on a switch of the run: when one is missing from `ran`, this is why.
export const OPTIONAL = {
  'badges/count-source': 'the count commands are off unless the run gives --exec',
  'links/external': 'external links are not checked when the run gives --no-links',
  'badges/logo-renders': 'badge logos are not fetched when the run gives --no-links',
};

// results: the parsed `readmerlin check --pages --format json` output, one entry for each page ({ file, findings, ran }).
export function readmeLine(results) {
  if (!Array.isArray(results) || results.length === 0) throw new Error('the Readmerlin check gave no result');
  const ran = new Set();
  const failed = new Set();
  for (const page of results) {
    for (const id of page.ran ?? []) ran.add(id);
    for (const f of page.findings ?? []) if (f.level === 'fail') failed.add(f.id);
  }
  const items = [...ran].sort().map(name => ({ name, ok: !failed.has(name) }));
  const notRun = Object.entries(OPTIONAL).filter(([id]) => !ran.has(id)).map(([name, why]) => ({ name, why }));
  return { value: items.filter(i => !i.ok).length, items, notRun };
}

export function readmeFromFile(path = process.env.README_CHECK_JSON) {
  if (!path) throw new Error('README_CHECK_JSON names no result file: the Readmerlin check did not run');
  return readmeLine(JSON.parse(readFileSync(path, 'utf8')));
}
