// Drives the real game in Chrome: guests sign in, share a room, and play a round.
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const base = process.env.URL ?? 'http://localhost:3000';
const mapId = process.argv[2] ?? 'print_works';
const out = process.argv[3] ?? 'test-output';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const issues: string[] = [];

async function player(name: string, path = '/'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`${name} ${m.type()}: ${m.text()}`); });
  page.on('requestfailed', (r) => issues.push(`${name}: ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  return page;
}
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });

const a = await player('Ann');
await a.waitForTimeout(2500);
await shot(a, '01-title');
await a.getByRole('button', { name: 'Play as guest' }).click();
await a.waitForTimeout(1500);
await shot(a, '02-home');
console.log('home buttons:', await a.getByRole('button').allInnerTexts());
await a.evaluate(() => 0);
await a.getByRole('button', { name: /create|open/i }).first().click();
await a.waitForTimeout(1500);
await shot(a, '03-lobby');
console.log('lobby url:', a.url());
console.log('lobby buttons:', await a.getByRole('button').allInnerTexts());
console.log(await a.locator('#ui').innerText());
void mapId;
console.log('issues:', issues);
await browser.close();
