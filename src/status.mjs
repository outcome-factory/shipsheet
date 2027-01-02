// status.json: Shipsheet's numbers, published on the branch `status`.
//   { writtenAt, lines: { "<name>": { value, items: [{ name, ok }], error? } } }
// Each ticket that adds a number adds one entry to LINES (a function returning { value, items }). The job rewrites only the lines it
// owns and keeps every other line already in the file. A case that did not run is left out of `items`, never marked ok. A line whose
// part fails is published with value 0, no items and the reason in `error`.
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { replay } from './replay.mjs';
import { setupCases } from './setup.mjs';
import { styleTests } from './styletests.mjs';
import { readmeFromFile } from './readme.mjs';
import { drillsLine } from './drills.mjs';
import { realReleases, realGh } from './realreleases.mjs';
import { realNotes } from './realnotes.mjs';

export const PAST_NOTES = new URL('./fixtures/past-notes.json', import.meta.url);

export function pastNotes(inputs = JSON.parse(readFileSync(PAST_NOTES, 'utf8')).entries, expected = inputs) {
  const items = replay(inputs, expected);
  return { value: items.filter(i => i.ok).length, items };
}

// setupTests: the four cases of the one-command setup, run as tests; value is how many passed.
export function setupTests(items = setupCases()) {
  return { value: items.filter(i => i.ok).length, items };
}

export const LINES = { pastNotes: () => pastNotes(), styleTests: () => styleTests(), setupTests: () => setupTests(), drills: () => drillsLine(), realReleases: () => realReleases(), realNotes: () => realNotes({ gh: realGh, cacheDir: process.env.SHIPSHEET_CACHE_DIR ?? join(tmpdir(), 'shipsheet-real-notes') }), readme: () => readmeFromFile() };

// existing: the parsed status.json already published (or null). Returns the new file content.
export function buildStatus(existing, now = new Date(), lines = LINES) {
  const out = { ...(existing?.lines ?? {}) };
  for (const [name, run] of Object.entries(lines)) {
    try { out[name] = run(); } catch (e) {
      const why = String(e?.message ?? e);
      // A refused read (the GitHub rate limit) keeps the last published answer, marked stale, so one refusal never turns a good line into an error.
      const last = existing?.lines?.[name];
      if (/rate limit/i.test(why) && last && !last.error) out[name] = { ...last, stale: why.split('\n')[0] };
      else out[name] = { value: 0, items: [], error: why };
    }
  }
  return { writtenAt: now.toISOString(), lines: out };
}
