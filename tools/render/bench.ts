/**
 * Times the renderer in Chrome at a phone's screen size, with the frame rate
 * cap off and the processor slowed down.
 *
 *   npx tsx tools/render/bench.ts [seconds] [slowdown] [query ...]
 *
 * Each query is one for preview.html; without any, the realistic test maps
 * found in client/public/packs are run on Low, Medium and High. This is not a
 * phone: the graphics card is this computer's, so it only shows what the
 * processor has to do each frame (draw calls, animation, shadows). For a real
 * device, open preview.html with ?bench=10 on it and read the result there.
 */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const [seconds = '30', slowdown = '4', ...asked] = process.argv.slice(2);
const queries = asked.length ? asked : ['hotel']
  .filter((id) => existsSync(`client/public/packs/${id}/map.glb`))
  .flatMap((id) => ['low', 'medium', 'high'].map((q) => `glb=/packs/${id}/map${q === 'low' ? '.lite' : ''}.glb&q=${q}&tour=1&fp=1&panel=0`));

const server = await createServer({ server: { port: 5240, strictPort: false }, logLevel: 'error' });
await server.listen();
const port = server.config.server.port;
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
for (const query of queries) {
  // A phone held sideways: 844 by 390 points, three pixels to the point.
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slowdown) });
  page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
  const started = Date.now();
  await page.goto(`http://localhost:${port}/render/preview.html?${query}&bench=${seconds}`);
  await page.waitForFunction(() => /fps/.test(document.title), null, { timeout: 180_000 });
  const load = (Date.now() - started) / 1000;
  await page.waitForFunction(() => 'bench' in window, null, { timeout: 180_000 });
  const r = await page.evaluate(() => (window as unknown as { bench: Record<string, number> }).bench);
  console.log(`${query}\n  loaded in ${load.toFixed(1)} s; ${r.fps!.toFixed(0)} frames a second; middle ${r.median!.toFixed(1)} ms, slowest 5% ${r.slow5!.toFixed(1)} ms, slowest 1% ${r.slow1!.toFixed(1)} ms, worst ${r.worst!.toFixed(1)} ms; at most ${r.calls} calls and ${r.triangles} triangles in a frame`);
  await context.close();
}
await browser.close();
await server.close();
