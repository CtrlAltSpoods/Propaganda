/**
 * Takes pictures of the people's test stage in Chrome, several in one go.
 *
 *   npx tsx tools/realistic/people-shot.ts [WIDTHxHEIGHT] <name> "<query>" [<name> "<query>" ...]
 *
 * writes test-output/<name>.png for each. The query is the one
 * client/render/people-preview.ts takes. Each line printed ends with the
 * stage's own count of frames a second, after five seconds of running.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const [w, h] = /^\d+x\d+$/.test(args[0] ?? '') ? args.shift()!.split('x').map(Number) : [1600, 900];
const server = await createServer({ server: { port: 5196, strictPort: false }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
mkdirSync('test-output', { recursive: true });
for (let i = 0; i + 1 < args.length; i += 2) {
  const page = await browser.newPage({ viewport: { width: w!, height: h! }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
  await page.goto(`http://localhost:${server.config.server.port}/render/people-preview.html?${args[i + 1]}`);
  await page.waitForFunction(() => /fps/.test(document.title), null, { timeout: 120_000 });
  // The title is rewritten every second; the fifth is past the loading hitches.
  await page.waitForTimeout(/show=crowd/.test(args[i + 1]!) ? 5200 : 1500);
  await page.screenshot({ path: `test-output/${args[i]}.png` });
  console.log(`${args[i]}: ${await page.title()}`);
  await page.close();
}
await browser.close();
await server.close();
