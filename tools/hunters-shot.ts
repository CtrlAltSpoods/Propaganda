/**
 * Takes pictures of the hunter models' test stage in headless Chrome, several in one go.
 *
 *   npx tsx tools/hunters-shot.ts [WIDTHxHEIGHT] <name> "<query>" [<name> "<query>" ...]
 *
 * writes test-output/<name>.png for each. The query is the one
 * client/render/hunters-preview.ts takes. The page never asks for the pointer,
 * and no window is shown. Each line printed ends with the stage's own count of
 * frames a second.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const [w, h] = /^\d+x\d+$/.test(args[0] ?? '') ? args.shift()!.split('x').map(Number) : [1600, 900];
const server = await createServer({ server: { port: 5194, strictPort: false }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
mkdirSync('test-output', { recursive: true });
for (let i = 0; i + 1 < args.length; i += 2) {
  const page = await browser.newPage({ viewport: { width: w!, height: h! }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
  await page.goto(`http://localhost:${server.config.server.port}/render/hunters-preview.html?${args[i + 1]}`);
  await page.waitForFunction(() => /fps/.test(document.title), null, { timeout: 120_000 });
  // Models arrive a moment after they are first asked for.
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `test-output/${args[i]}.png` });
  console.log(`${args[i]}: ${await page.title()}`);
  await page.close();
}
await browser.close();
await server.close();
