// The active style: which writing guide and which picture guide the check and the release use.
// .shipsheet/settings.json: { "writing": "default" | "<path of an own guide>", "pictures": "default" | "<path of an own guide>" | "off" }.
// A guide is Markdown with one ```json block of limits that code reads. The default guides ship in src/styles/.
// Fixed in every style (not set here): the kind, a title and a sentence on a feature people see, no private words, no repeated title.
import { readFileSync } from 'node:fs';

export const SETTINGS_FILE = '.shipsheet/settings.json';
export const DEFAULT_GUIDES = { writing: new URL('./styles/writing.md', import.meta.url), pictures: new URL('./styles/pictures.md', import.meta.url) };

export class StyleError extends Error {
  constructor(message) { super(message); this.name = 'StyleError'; }
}

const isCount = n => Number.isInteger(n) && n > 0;
const isList = a => Array.isArray(a) && a.every(x => typeof x === 'string' && x);

// The limits block of a guide's text.
export function limitsOf(text, what) {
  const m = /```json[ \t]*\n([\s\S]*?)\n```/.exec(String(text ?? ''));
  if (!m) throw new StyleError(`Rule style: the ${what} guide has no json block of limits; add one.`);
  try { return JSON.parse(m[1]); } catch { throw new StyleError(`Rule style: the limits block of the ${what} guide is not valid json; fix it.`); }
}

export function checkWriting(l) {
  const t = l.titleWords;
  if (!Array.isArray(t) || t.length !== 2 || !t.every(isCount) || t[0] > t[1]) throw new StyleError('Rule style: titleWords in the writing guide must be two counts, the fewest and the most words.');
  if (!isCount(l.sentenceWords)) throw new StyleError('Rule style: sentenceWords in the writing guide must be a count.');
  if (!isList(l.bannedWords)) throw new StyleError('Rule style: bannedWords in the writing guide must be a list of words.');
  return l;
}

export function checkPictures(l) {
  if (typeof l.minTextPx !== 'number' || !(l.minTextPx > 0)) throw new StyleError('Rule style: minTextPx in the picture guide must be a number above 0.');
  if (!Array.isArray(l.viewports) || !l.viewports.length || !l.viewports.every(isCount)) throw new StyleError('Rule style: viewports in the picture guide must be a list of widths.');
  if (!l.cardWidth || !l.viewports.every(v => isCount(l.cardWidth[v]))) throw new StyleError('Rule style: cardWidth in the picture guide must give a width for each viewport.');
  if (l.colours != null && !isList(l.colours)) throw new StyleError('Rule style: colours in the picture guide must be a list of colours or null.');
  return l;
}

// read(path) -> text | null, reading from the repository root.
// Returns { writing: limits, pictures: limits | 'off' }.
export function loadStyle(read = () => null, defaults = p => readFileSync(p, 'utf8')) {
  const raw = read(SETTINGS_FILE);
  let s = {};
  if (raw != null) {
    try { s = JSON.parse(raw); } catch { throw new StyleError('Rule style: .shipsheet/settings.json is not valid json; fix it.'); }
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new StyleError('Rule style: .shipsheet/settings.json must hold an object with writing and pictures.');
  }
  const pick = (key, what, check) => {
    const v = s[key] ?? 'default';
    if (typeof v !== 'string') throw new StyleError(`Rule style: ${key} in .shipsheet/settings.json must be default, a path${key === 'pictures' ? ' or off' : ''}.`);
    if (key === 'pictures' && v === 'off') return 'off';
    let text;
    if (v === 'default') text = defaults(DEFAULT_GUIDES[key]);
    else {
      text = read(v);
      if (text == null) throw new StyleError(`Rule style: the ${what} guide at ${v} is not in the repository; add it or set ${key} to default.`);
    }
    return check(limitsOf(text, what));
  };
  return { writing: pick('writing', 'writing', checkWriting), pictures: pick('pictures', 'picture', checkPictures) };
}

let cached;
export const defaultStyle = () => (cached ??= loadStyle(() => null));
