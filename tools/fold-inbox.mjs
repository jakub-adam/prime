/* Folds the iPhone Shortcut's exports into health.json. Runs in the data repo's workflow on every
   push to inbox/, with plain Node 22.18+ and no dependencies:

     node tools/fold-inbox.mjs <path to the data repo> [--all]

   The Shortcut overwrites inbox/latest.json, so the exports are read from the git history: the last 20
   by default, which also picks up any whose own run was skipped, or all of them with --all (backfill). */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { foldExport, INBOX_DIR } from '../src/core/live.ts';

const [repo = '.', flag] = process.argv.slice(2);
const git = (args, input) => execFileSync('git', ['-C', repo, ...args], { input, maxBuffer: 1 << 30 });

const log = git(['log', ...(flag === '--all' ? [] : ['-n', '20']), '--format=>%H', '--name-only', '--diff-filter=AM', '--', INBOX_DIR]).toString();
const wanted = [];
let commit = '';
for (const line of log.split('\n')) {
  if (line.startsWith('>')) commit = line.slice(1);
  else if (line.endsWith('.json')) wanted.push({ name: line.split('/').pop(), spec: `${commit}:${line}` });
}

// One git process for all files: "<sha> blob <size>\n<content>\n" each.
const out = wanted.length ? git(['cat-file', '--batch'], wanted.map(w => w.spec).join('\n') + '\n') : Buffer.alloc(0);
const exports = [];
let at = 0;
for (const { name } of wanted) {
  const eol = out.indexOf(10, at), size = Number(out.subarray(at, eol).toString().split(' ')[2]);
  try { exports.push({ name, x: JSON.parse(out.subarray(eol + 1, eol + 1 + size).toString()) }); } catch { /* a half-written export: skip it */ }
  at = eol + 1 + size + 1;
}
exports.sort((a, b) => (Date.parse(a.x.exported_at) || 0) - (Date.parse(b.x.exported_at) || 0));

const path = join(repo, 'health.json');
const before = readFileSync(path, 'utf8');
const health = JSON.parse(before);
for (const { name, x } of exports) foldExport(health, x, name);
const after = JSON.stringify(health, null, 1) + '\n';
if (after !== before) writeFileSync(path, after);
console.log(after === before ? 'health.json is up to date' : 'health.json updated');
