/**
 * Takes pictures of the renderer's test stage in Chrome.
 *
 *   npx tsx tools/realistic/shot.ts <name> "<query>" [width] [height] [scale] [wait ms]
 *
 * writes test-output/<name>.png. The query is the one preview.html takes.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [name = 'shot', query = '', w = '1600', h = '900', scale = '1', wait = '2500'] = process.argv.slice(2);
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'warn' });
await server.listen();
const port = server.config.server.port;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(scale) });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
await page.goto(`http://localhost:${port}/render/preview.html?${query}`);
await page.waitForFunction(() => /fps/.test(document.title), null, { timeout: 120_000 });
await page.waitForTimeout(Number(wait));
mkdirSync('test-output', { recursive: true });
await page.screenshot({ path: `test-output/${name}.png` });
console.log(await page.title());
await browser.close();
await server.close();
