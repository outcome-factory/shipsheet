// status.json: Shipsheet's numbers, published on the branch `status`.
//   { writtenAt, lines: { "<name>": { value, items: [{ name, ok }], error? } } }
// Each ticket that adds a number adds one entry to LINES (a function returning { value, items }). The job rewrites only the lines it
// owns and keeps every other line already in the file. A case that did not run is left out of `items`, never marked ok. A line whose
// part fails is published with value 0, no items and the reason in `error`.
import { readFileSync } from 'node:fs';
import { replay } from './replay.mjs';
import { styleTests } from './styletests.mjs';

export const PAST_NOTES = new URL('./fixtures/past-notes.json', import.meta.url);

export function pastNotes(inputs = JSON.parse(readFileSync(PAST_NOTES, 'utf8')).entries, expected = inputs) {
  const items = replay(inputs, expected);
  return { value: items.filter(i => i.ok).length, items };
}

export const LINES = { pastNotes: () => pastNotes(), styleTests: () => styleTests() };

// existing: the parsed status.json already published (or null). Returns the new file content.
export function buildStatus(existing, now = new Date(), lines = LINES) {
  const out = { ...(existing?.lines ?? {}) };
  for (const [name, run] of Object.entries(lines)) {
    try { out[name] = run(); } catch (e) { out[name] = { value: 0, items: [], error: String(e?.message ?? e) }; }
  }
  return { writtenAt: now.toISOString(), lines: out };
}
