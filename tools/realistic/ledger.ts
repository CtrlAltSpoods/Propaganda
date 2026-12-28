/**
 * Writes docs/ASSETS.md from tools/realistic/sources.lock.json: every
 * downloaded asset, where it came from, who made it and its licence.
 *
 *   npx tsx tools/realistic/ledger.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LockEntry } from './fetch.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lock = JSON.parse(readFileSync(join(ROOT, 'tools', 'realistic', 'sources.lock.json'), 'utf8')) as Record<string, LockEntry>;
const entries = Object.values(lock).sort((a, b) => a.source.localeCompare(b.source) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
const mb = (e: LockEntry) => (Object.values(e.files).reduce((n, f) => n + f.bytes, 0) / 1048576).toFixed(1);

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
writeFileSync(join(ROOT, 'docs', 'ASSETS.md'), lines.join('\n'));
console.log(`${entries.length} assets listed`);
