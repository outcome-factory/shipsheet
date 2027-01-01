// The replay of past notes: each published note goes back in as the change that made it, through the same reader and builder a
// release uses, and the note that comes out is compared with the published one.
import { parseDescription } from './change.mjs';
import { buildRelease } from './notes.mjs';

const FIELDS = ['version', 'date', 'title', 'sentence', 'picture'];
const say = e => `${e.version} ${e.title}`;

// One item for each input note: { name, ok }. expected: the notes to equal (default: the inputs themselves).
export function replay(inputs, expected = inputs) {
  return inputs.map((e, i) => {
    const name = say(e);
    try {
      const body = `Kind: feature\nTitle: ${e.title}\nNote: ${e.sentence}\n${e.picture ? `Picture: ${e.picture}\n` : ''}`;
      const change = { ...parseDescription(body), from: 'replay/past' };
      const out = buildRelease({ version: e.version, date: e.date, changes: [change] }).feed.entries[0];
      const want = expected[i];
      return { name, ok: Boolean(out && want && FIELDS.every(f => out[f] === want[f])) };
    } catch {
      return { name, ok: false };
    }
  });
}
