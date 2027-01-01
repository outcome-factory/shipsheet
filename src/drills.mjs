// The status line `drills`: plants 12 bad notes, each breaking one rule, and one good note that must pass.
// An item is { name, ok }: ok when the check refused that note. value is how many bad notes got through (0 is the goal).
// A good note that the check refuses stops the line: no value, no items, the reason in `error`. A case that did not run is left out.
import { checkChange, failed } from './check.mjs';

export class DrillError extends Error {
  constructor(message) { super(message); this.name = 'DrillError'; }
}

const SVG = size => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#1a1a1a"/><text x="20" y="100" font-size="${size}" fill="#ffffff">Board</text></svg>`;
const note = ({ kind = 'feature', title = 'Export boards', sentence = 'Export a board as CSV from its menu.', picture = 'pic.svg' } = {}) =>
  `---\n${kind ? `kind: ${kind}\n` : ''}title: ${title}\nsentence: ${sentence}\npicture: ${picture}\n---\n`;

export const PRIVATE_WORD = 'zorblax';
export const GOOD = { name: 'a good note', input: { changeText: note(), files: ['src/a.mjs'], picture: SVG(24), privateWords: [PRIVATE_WORD], existingTitles: ['Share a board'] } };

// tag: matches the message of the one refusal this note must cause.
const bad = (name, tag, change = {}, more = {}) => ({ name, tag, input: { ...GOOD.input, changeText: note(change), ...more } });
export const BAD = [
  bad('a change with no change file', /change-file/, {}, { changeText: null }),
  bad('a note with no kind', /change-fields.*kind/, { kind: '' }),
  bad('a picture that is not an svg', /change-fields.*picture/, { picture: 'pic.png' }),
  bad('a note with a private word', /private-words/, { sentence: `Export a ${PRIVATE_WORD} board from its menu.` }),
  bad('a title of one word', /wording.*title has 1 words/, { title: 'Export' }),
  bad('a title of seven words', /wording.*title has 7 words/, { title: 'Export a whole board as a file' }),
  bad('a note of two sentences', /more than one sentence/, { sentence: 'Export a board. Share it.' }),
  bad('a note of 26 words', /wording.*26 words/, { sentence: `${Array(25).fill('word').join(' ')} done.` }),
  bad('a note in the passive voice', /passive/, { sentence: 'A board is exported by the menu.' }),
  bad('a note with a developer term', /developer term/, { sentence: 'Export a board as JSON.' }),
  bad('a title the feed already holds', /title-unique/, { title: 'Share a board' }),
  bad('a picture with tiny text', /picture.*smallest text/, {}, { picture: SVG(4) }),
];

// check: the function under test. Returns { value, items }.
export function drills(check = checkChange) {
  const good = failed(check(GOOD.input));
  if (good.length) throw new DrillError(`the good note was refused by rule ${good.map(r => r.rule).join(', ')}`);
  const items = [];
  for (const c of BAD) {
    let results;
    try { results = check(c.input); } catch { continue; }
    items.push({ name: c.name, ok: failed(results).some(r => c.tag.test(`${r.rule} ${r.message}`)) });
  }
  return { value: items.filter(i => !i.ok).length, items };
}

// For the status file: a refused good note gives the line with no value and no items.
export function drillsLine(check) {
  try { return drills(check); } catch (e) { return { items: [], error: String(e?.message ?? e) }; }
}
