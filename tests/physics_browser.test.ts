/**
 * Runs the scripted physics scenario in a real browser and checks it matches
 * Node bit for bit. Uses the Edge or Chrome already installed on the machine;
 * the test is skipped where neither can be started.
 */
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { runScenario, type ScenarioResult } from './physics_scenario.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const PAGE = `<!doctype html><meta charset="utf-8"><script type="module">
import { runScenario } from '/tests/physics_scenario.ts';
try { window.__result = runScenario(); } catch (e) { window.__error = String(e && e.stack || e); }
</script>`;

async function launch(): Promise<Browser | null> {
  for (const channel of ['msedge', 'chrome', undefined]) {
    try {
      return await chromium.launch({ headless: true, ...(channel && { channel }) });
    } catch {
      // try the next one
    }
  }
  return null;
}

describe('physics in a browser', () => {
  let server: ViteDevServer | undefined;
  let browser: Browser | null = null;

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('matches Node bit for bit', async (ctx) => {
    browser = await launch();
    if (!browser) return ctx.skip();

    server = await createServer({
      configFile: false,
      root,
      logLevel: 'silent',
      appType: 'custom',
      cacheDir: 'node_modules/.vite-physics-test',
      optimizeDeps: { include: ['three', 'three-mesh-bvh'] },
      server: { port: 0, host: '127.0.0.1', strictPort: false, hmr: false, watch: null },
      plugins: [{
        name: 'physics-test-page',
        configureServer(s) {
          s.middlewares.use('/physics-test.html', (_req, res) => {
            res.setHeader('Content-Type', 'text/html');
            res.end(PAGE);
          });
        },
      }],
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('The test server did not start');

    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/physics-test.html`);
    await page.waitForFunction('window.__result || window.__error', undefined, { timeout: 60_000 });
    const error = await page.evaluate('window.__error');
    expect(error).toBeUndefined();
    const inBrowser = (await page.evaluate('window.__result')) as ScenarioResult;

    const inNode = runScenario();
    expect(inBrowser.steps).toBe(inNode.steps);
    expect(inBrowser.hash).toBe(inNode.hash);
    expect(inBrowser.rayHash).toBe(inNode.rayHash);
    expect(inBrowser.final).toEqual(inNode.final);
  }, 120_000);
});
