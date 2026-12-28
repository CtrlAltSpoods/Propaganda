/**
 * Proves that a change to the renderer left the poster and natural looks alone.
 *
 *   npx tsx tools/render/compare.ts shoot <folder>     pictures of this tree, into <folder>
 *   npx tsx tools/render/compare.ts diff <a> <b>       counts pixels that differ
 *
 * `shoot` serves the tree it is run from, so run it once in a checkout of the
 * old code and once in the new one. Every picture is a fixed number of frames
 * at a frozen clock with a seeded Math.random, so two runs of the same code
 * give the same bytes.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { createServer } from 'vite';
import { BUILTIN_MAPS } from '../../shared/maps/index.ts';

const [mode = '', a = '', b = ''] = process.argv.slice(2);

interface Shot { name: string; query: string; width: number; height: number; scale: number }

function shots(): Shot[] {
  const out: Shot[] = [];
  const add = (name: string, query: string, width = 1280, height = 720, scale = 1) =>
    out.push({ name, query: `${query}&t=3&frames=40&panel=0`, width, height, scale });
  const ids = BUILTIN_MAPS.map((m) => m.id);
  for (const id of ids) add(`poster-${id}-medium`, `map=${id}&q=medium`);
  for (const id of ids.slice(0, 3)) {
    add(`poster-${id}-low`, `map=${id}&q=low`);
    add(`poster-${id}-high`, `map=${id}&q=high`);
    add(`poster-${id}-fp`, `map=${id}&q=medium&fp=1`);
    add(`poster-${id}-phone`, `map=${id}&q=low`, 844, 390, 3);
    for (const q of ['low', 'medium', 'high']) add(`natural-${id}-${q}`, `map=${id}&style=natural&q=${q}`);
    add(`natural-${id}-fp`, `map=${id}&style=natural&q=medium&fp=1`);
  }
  // An imported file with textures, lamps and its own props, drawn as a natural map.
  const room = 'glb=/packs/realistic-room/map.glb&style=natural';
  for (const q of ['low', 'medium', 'high']) add(`natural-room-${q}`, `${room}&q=${q}&cam=-2.6,1.7,2.4,-0.9,-0.15,75`);
  add('natural-room-fp', `${room}&q=medium&fp=1`);
  add('natural-room-phone', `${room}&q=low&cam=-2.6,1.7,2.4,-0.9,-0.15,75`, 844, 390, 3);
  return out;
}

async function shoot(folder: string): Promise<void> {
  const dir = resolve(folder);
  mkdirSync(dir, { recursive: true });
  const server = await createServer({ server: { port: 5230, strictPort: false }, logLevel: 'warn' });
  await server.listen();
  const port = server.config.server.port;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const s of shots()) {
    const page = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale });
    await page.addInitScript(() => {
      let seed = 0x2f6e2b1;
      // three.js draws on Math.random for the id of everything it makes, so the
      // page restarts the sequence once the map is loaded.
      (window as unknown as { reseed: () => void }).reseed = () => { seed = 0x2f6e2b1; };
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    page.on('pageerror', (e) => console.log(`[page error] ${s.name}: ${e.message}`));
    await page.goto(`http://localhost:${port}/render/preview.html?${s.query}`);
    await page.waitForFunction(() => document.title.startsWith('done'), null, { timeout: 180_000 });
    // The canvas's own pixels, not a screenshot: the browser's compositor adds a step of noise here and there.
    const url = await page.evaluate(() => (window as unknown as { shot: string }).shot);
    writeFileSync(join(dir, `${s.name}.png`), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    await page.close();
    console.log(s.name);
  }
  await browser.close();
  await server.close();
}

async function diff(one: string, two: string): Promise<void> {
  const names = readdirSync(one).filter((n) => n.endsWith('.png'));
  let bad = 0;
  for (const name of names) {
    const [x, y] = await Promise.all([one, two].map((d) => sharp(join(d, name)).raw().toBuffer({ resolveWithObject: true })));
    let n = 0, most = 0;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    if (x!.info.width !== y!.info.width || x!.info.height !== y!.info.height) n = -1;
    else {
      const ch = x!.info.channels, w = x!.info.width;
      for (let i = 0; i < x!.data.length; i += ch) {
        let step = 0;
        for (let c = 0; c < ch; c++) step = Math.max(step, Math.abs(x!.data[i + c]! - y!.data[i + c]!));
        if (!step) continue;
        n++;
        most = Math.max(most, step);
        const px = (i / ch) % w, py = Math.floor(i / ch / w);
        box[0] = Math.min(box[0]!, px); box[1] = Math.min(box[1]!, py);
        box[2] = Math.max(box[2]!, px); box[3] = Math.max(box[3]!, py);
      }
    }
    if (n) {
      bad++;
      console.log(`${name}: ${n < 0 ? 'different size' : `${n} pixels differ, by up to ${most} of 255, inside ${box.join(',')}`}`);
    }
  }
  console.log(`${names.length} pictures compared, ${bad} differ.`);
  if (bad) process.exitCode = 1;
}

if (mode === 'shoot' && a) await shoot(a);
else if (mode === 'diff' && a && b) await diff(a, b);
else console.log('Usage: compare.ts shoot <folder> | diff <a> <b>');
