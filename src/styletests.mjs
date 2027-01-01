// The style tests of the status line `styleTests`: one item for each mix of writing style and picture style.
// A mix is ok when a change made under it passes the check and comes out as a note in a release built with it.
import { readFileSync } from 'node:fs';
import { loadStyle, SETTINGS_FILE } from './style.mjs';
import { checkChange, failed } from './check.mjs';
import { parseChangeFile } from './change.mjs';
import { buildRelease } from './notes.mjs';

export const WRITING = ['default', 'own'];
export const PICTURES = ['default', 'own', 'off'];
export const MIXES = WRITING.flatMap(w => PICTURES.map(p => ({ writing: w, pictures: p })));
const FIXTURES = new URL('./fixtures/styles/', import.meta.url);
const OWN = { writing: 'guides/writing.md', pictures: 'guides/pictures.md' };
const OWN_FILE = { 'guides/writing.md': 'own-writing.md', 'guides/pictures.md': 'own-pictures.md' };

export const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#1a1a1a"/><circle cx="60" cy="60" r="20" fill="#f5a623"/><text x="20" y="150" font-size="40" fill="#ffffff">Board</text></svg>`;
export const CHANGE = ({ picture = true } = {}) => `---\nkind: feature\ntitle: Export boards\nsentence: Export a board as CSV from its menu.\n${picture ? 'picture: .github/notes/export.svg\n' : ''}---\n`;

export const settingsOf = ({ writing, pictures }) => JSON.stringify({ writing: writing === 'own' ? OWN.writing : 'default', pictures: pictures === 'own' ? OWN.pictures : pictures });

// Reads the repository files of a made-up repository that sets the mix.
export const repoOf = mix => p => {
  if (p === SETTINGS_FILE) return settingsOf(mix);
  if (OWN_FILE[p]) return readFileSync(new URL(OWN_FILE[p], FIXTURES), 'utf8');
  if (p === '.github/notes/export.svg') return SVG;
  return null;
};

// Makes one release under a mix. Returns { failed: [rule names], entry } where entry is the note in the feed or undefined.
export function releaseUnder(mix, { text = CHANGE({ picture: mix.pictures !== 'off' }), svg = SVG } = {}) {
  const read = repoOf(mix);
  const style = loadStyle(read);
  const results = checkChange({ changeText: text, files: ['src/a.mjs'], picture: svg, style });
  const opts = { pictures: style.pictures !== 'off' };
  const change = { ...parseChangeFile(text, opts), from: 'made/up' };
  const rel = buildRelease({ version: '0.2.0', date: '2027-01-01', changes: [change] });
  return { failed: failed(results).map(r => r.rule), entry: rel.feed.entries[0], shipsheet: rel.shipsheet };
}

export function styleTests() {
  const items = MIXES.map(mix => {
    const name = `writing ${mix.writing}, pictures ${mix.pictures}`;
    try {
      const r = releaseUnder(mix);
      const ok = !r.failed.length && r.entry?.title === 'Export boards' && r.shipsheet.notes.length === 1 && (mix.pictures === 'off' ? !r.entry.picture : Boolean(r.entry.picture));
      return { name, ok };
    } catch { return { name, ok: false }; }
  });
  return { value: items.filter(i => i.ok).length, items };
}
