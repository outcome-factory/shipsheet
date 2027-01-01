#!/usr/bin/env node
// Usage: node scripts/status.mjs <published status.json or -> <out file>
// Reads the status.json now on the branch `status` (a missing or unreadable file starts fresh), and writes the new one.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildStatus } from '../src/status.mjs';

const [from, out] = process.argv.slice(2);
if (!out) { console.error('usage: status.mjs <published status.json or -> <out file>'); process.exit(2); }
let existing = null;
try { if (from !== '-') existing = JSON.parse(readFileSync(from, 'utf8')); } catch { /* starts fresh */ }
const status = buildStatus(existing);
writeFileSync(out, `${JSON.stringify(status, null, 1)}\n`);
for (const [name, l] of Object.entries(status.lines)) console.error(`${name}: ${l.value}${l.error ? ` (failed: ${l.error})` : ''}`);
// The good note of the drills was refused: the file is written and published with the reason, and the job fails.
if (status.lines.drills?.error) process.exit(1);
