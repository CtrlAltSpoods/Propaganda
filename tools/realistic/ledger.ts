/**
 * Writes docs/ASSETS.md from tools/realistic/sources.lock.json: every
 * downloaded asset, where it came from, who made it and its licence. fetch.ts
 * does this by itself whenever it records something new.
 *
 *   npx tsx tools/realistic/ledger.ts                  write it again
 *   npx tsx tools/realistic/ledger.ts merge <ref>...   first add what other branches recorded
 *
 * When joining a branch stops on conflicts in these two files, run
 * `npx tsx tools/realistic/ledger.ts merge HEAD MERGE_HEAD` and add them.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Lock, LockEntry } from './fetch.ts';

const SELF = fileURLToPath(import.meta.url);
const ROOT = join(dirname(SELF), '..', '..');
const LOCK = 'tools/realistic/sources.lock.json';

/** One record holding everything the given ones do. Two that disagree about a file are an error. */
export function mergeLocks(locks: Lock[]): Lock {
  const out: Lock = {};
  for (const lock of locks) {
    for (const [key, entry] of Object.entries(lock)) {
      const files = { ...out[key]?.files };
      for (const [name, f] of Object.entries(entry.files)) {
        if (files[name] && files[name].sha256 !== f.sha256) throw new Error(`Two records of ${key} disagree about ${name}. Check which one is right.`);
        files[name] = f;
      }
      out[key] = { ...entry, files };
    }
  }
  return out;
}

const mb = (e: LockEntry) => (Object.values(e.files).reduce((n, f) => n + f.bytes, 0) / 1048576).toFixed(1);
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The text of docs/ASSETS.md. */
export function ledger(lock: Lock): string {
  const entries = Object.values(lock).sort((a, b) => order(a.source, b.source) || order(a.kind, b.kind) || order(a.id.toLowerCase(), b.id.toLowerCase()));
  const lines = [
    '# Downloaded assets',
    '',
    'Written by `tools/realistic/ledger.ts`; do not edit by hand. Only the realistic',
    'map style uses downloaded assets. None of these files is in the repository:',
    '`tools/realistic/sources.lock.json` pins each one by address and SHA-256, and',
    'the bake tools fetch them from their source.',
    '',
    '| Licence | Source | What it allows |',
    '| --- | --- | --- |',
    '| CC0 1.0 | [Poly Haven](https://polyhaven.com/license) | Any use and redistribution, no credit required. |',
    '| MIT | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md) | Any use and redistribution, as long as the copyright and licence notice below travels with the copies. |',
    '',
    '| Asset | Kind | Source | Authors | Licence | Source size |',
    '| --- | --- | --- | --- | --- | --- |',
    ...entries.map((e) => `| [${e.id}](${e.page}) | ${e.kind} | ${e.source} | ${e.authors?.join(', ') || (e.source === 'Microsoft Rocketbox' ? 'Microsoft' : '')} | ${e.licence} | ${mb(e)} MB |`),
    '',
    '## Microsoft Rocketbox notice',
    '',
    'The people are converted from the Microsoft Rocketbox avatar library. Its licence:',
    '',
    '    MIT License',
    '',
    '    Copyright (c) 2020 Microsoft',
    '',
    '    Permission is hereby granted, free of charge, to any person obtaining a copy',
    '    of this software and associated documentation files (the "Software"), to deal',
    '    in the Software without restriction, including without limitation the rights',
    '    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
    '    copies of the Software, and to permit persons to whom the Software is',
    '    furnished to do so, subject to the following conditions:',
    '',
    '    The above copyright notice and this permission notice shall be included in all',
    '    copies or substantial portions of the Software.',
    '',
    '    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    '    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
    '    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
    '    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
    '    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
    '    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
    '    SOFTWARE.',
    '',
  ];
  return lines.join('\n');
}

async function main([command, ...refs]: string[]): Promise<void> {
  const { writeLock } = await import('./fetch.ts');
  const lock = command === 'merge'
    ? mergeLocks(refs.map((ref) => JSON.parse(execFileSync('git', ['show', `${ref}:${LOCK}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })) as Lock))
    : JSON.parse(readFileSync(join(ROOT, LOCK), 'utf8')) as Lock;
  writeLock(lock);
  console.log(`${Object.keys(lock).length} assets listed`);
}

// Not awaited: fetch.ts imports this file, so it could never finish loading.
if (process.argv[1] && resolve(process.argv[1]) === SELF) void main(process.argv.slice(2));
