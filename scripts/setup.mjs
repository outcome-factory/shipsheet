#!/usr/bin/env node
// Usage (in the product's folder): node <path>/scripts/setup.mjs [--notes <old-notes.json>] [--dir <folder>]
// --notes: a JSON list of old notes ({ version, date, title, sentence, picture? }), or { entries: [...] }, to fill the feed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from '../src/setup.mjs';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const notesPath = opt('--notes'), dir = resolve(opt('--dir') ?? '.');
const here = dirname(fileURLToPath(import.meta.url));
const commit = execFileSync('git', ['-C', here, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
let isPrivate = null;
try { isPrivate = JSON.parse(execFileSync('gh', ['repo', 'view', '--json', 'isPrivate'], { cwd: dir, encoding: 'utf8' })).isPrivate; } catch { /* unknown */ }
let notes = null;
if (notesPath) { const j = JSON.parse(readFileSync(notesPath, 'utf8')); notes = Array.isArray(j) ? j : j.entries; }
const r = setup({ dir, commit, isPrivate, notes });
console.log(r.say);
process.exit(r.refused ? 1 : 0);
