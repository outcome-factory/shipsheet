// Runs the change checks for one pull request in the gate workflow. No import from the engine.
// Reads the pull request event and the git checkout; the private word list comes from the SHIPSHEET_PRIVATE_WORDS environment value
// (the repository secret of the same name), one word per line, and is never printed.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { checkChange, failed } from './check.mjs';
import { parseChangeFile } from './change.mjs';
import { loadStyle, StyleError } from './style.mjs';

export const CHANGES_DIR = '.shipsheet/changes/';
export const NOT_SHIPPED_FILE = '.shipsheet/not-shipped';
export const WORDS_SECRET = 'SHIPSHEET_PRIVATE_WORDS';

export const parseWords = raw => {
  const list = String(raw ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  return list.length ? list : null;
};
export const parseList = raw => String(raw ?? '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));

// io: { git(args) -> text, read(path) -> text | null }
export function collect({ event, env = {}, io }) {
  const pr = event.pull_request || {};
  const base = pr.base?.sha, head = pr.head?.sha;
  const files = io.git(['diff', '--name-only', `${base}...${head}`]).split('\n').filter(Boolean);
  const changeFiles = files.filter(f => f.startsWith(CHANGES_DIR) && f.endsWith('.md'));
  const changeText = changeFiles.length ? io.read(changeFiles[0]) : null;
  let style = null, styleError = null;
  try { style = loadStyle(io.read); } catch (e) { if (!(e instanceof StyleError)) throw e; styleError = e.message; }
  let picture = null;
  if (changeText != null && style) {
    try {
      const p = parseChangeFile(changeText, { pictures: style.pictures !== 'off' }).picture;
      if (p) picture = io.read(p);
    } catch { /* change-fields reports it */ }
  }
  const others = io.git(['ls-tree', '-r', '--name-only', base, CHANGES_DIR]).split('\n').filter(f => f.endsWith('.md'));
  const existingTitles = others.map(f => { try { return parseChangeFile(io.git(['show', `${base}:${f}`])).title; } catch { return null; } }).filter(Boolean);
  return {
    changeText, description: pr.body || '', files,
    notShipped: parseList(io.read(NOT_SHIPPED_FILE)),
    bot: pr.user?.type === 'Bot' || /\[bot\]$/.test(pr.user?.login || ''),
    picture, existingTitles, privateWords: parseWords(env[WORDS_SECRET]), ...(style ? { style } : { styleError }),
  };
}

export function run({ event, env, io }) {
  const results = checkChange(collect({ event, env, io }));
  const lines = results.filter(r => r.status !== 'pass').map(r => `${r.status}: ${r.message}`);
  return { ok: !failed(results).length, results, lines };
}

export function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (!event.pull_request) { console.log('Not a pull request; nothing to check.'); return 0; }
  const io = {
    git: args => execFileSync('git', args, { encoding: 'utf8' }),
    read: p => (existsSync(p) ? readFileSync(p, 'utf8') : null),
  };
  const { ok, results, lines } = run({ event, env: process.env, io });
  for (const r of results) console.log(`${r.status.padEnd(7)} ${r.rule}`);
  for (const l of lines) console.log(l.startsWith('fail') ? `::error::${l.slice(6)}` : `::warning::${l.slice(9)}`);
  return ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exit(main());
