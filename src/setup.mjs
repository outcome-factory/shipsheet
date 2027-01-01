// One command adds Shipsheet to a product: node scripts/setup.mjs [--notes <old-notes.json>] [--dir <folder>]
// It writes the settings file, one workflow (the check and the release step) and a one-line pointer in the agent rules.
// It asks nothing, replaces no file that is there, says what it wrote, and a second run changes nothing.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkChange, failed } from './check.mjs';
import { nextVersion } from './version.mjs';
import { buildRelease, once } from './notes.mjs';
import { parseChangeFile } from './change.mjs';

export const ACTION = 'outcome-factory/shipsheet';
export const GUIDE = 'https://github.com/outcome-factory/shipsheet#readme';
export const SETTINGS = '.shipsheet/settings.json';
export const WORKFLOW = '.github/workflows/shipsheet.yml';
export const FEED = '.shipsheet/feed.json';
export const SETTINGS_TEXT = `${JSON.stringify({ writing: 'default', pictures: 'default' }, null, 2)}\n`;
export const POINTER = `Release notes: every change needs a change file under .shipsheet/changes/; see ${GUIDE}`;
export const REFUSED = 'Shipsheet was not added: this repository is private, and Shipsheet works only on a public repository.';

export const workflowText = commit => `name: shipsheet
on:
  pull_request:
  push: { branches: [main] }
permissions: { contents: write, pull-requests: read }
jobs:
  check:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: ${ACTION}@${commit}
        with: { mode: check, trial: 'false' }
  release:
    if: github.event_name == 'push'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: ${ACTION}@${commit}
        with: { mode: release, trial: 'false' }
        env: { GH_TOKEN: \${{ github.token }} }
`;

// dir: the product folder. commit: the full commit this command runs from. isPrivate: true, false, or null when unknown.
// notes: old notes ({ version, date, title, sentence, picture? }[]) for the feed, or null.
export function setup({ dir, commit, isPrivate, notes = null }) {
  if (isPrivate !== false) {
    return { refused: true, wrote: [], kept: [], say: isPrivate ? REFUSED : 'Shipsheet was not added: the repository could not be read, so it is not known to be public.' };
  }
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('the commit must be a full 40-character commit id');
  const wrote = [], kept = [];
  const put = (rel, text) => {
    const p = join(dir, rel);
    if (existsSync(p)) { kept.push(rel); return; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
    wrote.push(rel);
  };
  put(SETTINGS, SETTINGS_TEXT);
  put(WORKFLOW, workflowText(commit));
  if (notes) put(FEED, `${JSON.stringify({ entries: once(notes) }, null, 1)}\n`);
  const rules = ['AGENTS.md', 'CLAUDE.md'].find(f => existsSync(join(dir, f))) ?? 'AGENTS.md';
  const rp = join(dir, rules);
  const had = existsSync(rp) ? readFileSync(rp, 'utf8') : '';
  if (had.includes(ACTION) || had.includes(GUIDE)) kept.push(rules);
  else {
    appendFileSync(rp, `${had && !had.endsWith('\n') ? '\n' : ''}${POINTER}\n`);
    wrote.push(rules);
  }
  const say = [...wrote.map(f => `wrote ${f}`), ...kept.map(f => `kept ${f}`)].join('\n');
  return { refused: false, wrote, kept, say };
}

// The first change of an empty product: no tag, no feed. Runs the check, the version and the notes code.
export function firstChange() {
  const changeText = '---\nkind: feature\ntitle: Export a board\nsentence: Export a board as CSV from its menu.\npicture: .github/notes/export.svg\n---\n';
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><text x="5" y="30" font-size="24">Board</text></svg>';
  const checks = checkChange({ changeText, files: ['src/app.js', '.shipsheet/changes/export.md'], notShipped: [], picture, existingTitles: [], privateWords: [] });
  const version = nextVersion([], ['feature']);
  const rec = parseChangeFile(changeText);
  const r = buildRelease({ version, date: '2027-01-01', changes: [{ ...rec, from: 'org/app' }] });
  return { version, notes: r.shipsheet.notes, failedRules: failed(checks).map(c => c.rule) };
}

// The four named cases of the setupTests status line; each returns true when it holds.
export function setupCases() {
  const commit = 'a'.repeat(40);
  const tmp = () => mkdtempSync(join(tmpdir(), 'setup-'));
  const cases = [
    ['first change gets a note and a version', () => {
      const f = firstChange();
      return f.version === '0.1.0' && f.notes.length === 1 && f.failedRules.length === 0;
    }],
    ['files already there stay', () => {
      const d = tmp();
      try {
        mkdirSync(join(d, '.shipsheet'), { recursive: true });
        writeFileSync(join(d, SETTINGS), '{"writing":"mine"}\n');
        writeFileSync(join(d, 'AGENTS.md'), '# Rules\n');
        const r = setup({ dir: d, commit, isPrivate: false });
        return readFileSync(join(d, SETTINGS), 'utf8') === '{"writing":"mine"}\n' && r.kept.includes(SETTINGS) && r.wrote.includes(WORKFLOW)
          && readFileSync(join(d, 'AGENTS.md'), 'utf8').startsWith('# Rules\n');
      } finally { rmSync(d, { recursive: true, force: true }); }
    }],
    ['a second run changes nothing', () => {
      const d = tmp();
      try {
        setup({ dir: d, commit, isPrivate: false });
        const second = setup({ dir: d, commit, isPrivate: false });
        return second.wrote.length === 0 && readFileSync(join(d, 'AGENTS.md'), 'utf8').split(GUIDE).length === 2;
      } finally { rmSync(d, { recursive: true, force: true }); }
    }],
    ['a private repository is refused', () => {
      const d = tmp();
      try {
        const r = setup({ dir: d, commit, isPrivate: true });
        return r.refused && r.wrote.length === 0 && !existsSync(join(d, SETTINGS));
      } finally { rmSync(d, { recursive: true, force: true }); }
    }],
  ];
  return cases.map(([name, fn]) => { let ok = false; try { ok = fn() === true; } catch { /* a case that throws is not ok */ } return { name, ok }; });
}
