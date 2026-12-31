// Plays a round of Musical Chairs in hidden Chrome, against a running server: Ann hides on a computer, Bob on a
// pretend phone, and Cat hunts. Ann runs and copies whatever she passes while music plays; Bob does nothing,
// so he is late. Takes pictures before, during and after the music, and notes when the tune plays.
//
//   npx tsx tools/playtest-chairs.ts [output folder]     (env URL, default http://localhost:3000)
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { devices, type Page } from 'playwright-core';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });
const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const browser = await launchChrome();

/** Notes when the tune starts and stops. It is known by its length. */
const LISTEN = `(() => {
  window.tunes = [];
  const { start, stop } = AudioBufferSourceNode.prototype;
  const mine = (n) => n.buffer && Math.abs(n.buffer.duration - 15) < 0.05;
  AudioBufferSourceNode.prototype.start = function (...a) { if (mine(this)) window.tunes.push('on ' + this.context.state); return start.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { if (mine(this)) window.tunes.push('off'); return stop.apply(this, a); };
})()`;

async function player(name: string, path: string, phone = false): Promise<Page> {
  const context = await browser.newContext(phone ? { ...devices['Pixel 7 landscape'] } : { viewport: { width: 1280, height: 720 } });
  await context.addInitScript(LISTEN);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`${name}: ${m.text()}`); });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page, phone ? 'tap' : 'click');
  return page;
}
const words = async (p: Page) => (await p.locator('.screen.game').innerText()).replace(/\s*\n\s*/g, ' | ');
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });

try {
  const ann = await player('Ann', '/');
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.locator('.lobby').waitFor();
  await ann.locator('.lobby').getByLabel('Game mode').selectOption('musical_chairs');
  const less = ann.locator('.lobby').getByRole('button', { name: 'Time to hide: less' });
  for (let i = 0; i < 40 && await less.isEnabled(); i++) await less.click();
  const code = await ann.locator('strong.code').innerText();
  const bob = await player('Bob', `/?room=${code}`, true), cat = await player('Cat', `/?room=${code}`);
  await ann.getByRole('button', { name: 'Prop', exact: true }).click();
  await bob.getByRole('button', { name: 'Prop', exact: true }).tap();
  await cat.getByRole('button', { name: 'Hunter', exact: true }).click();
  await bob.getByRole('button', { name: 'Ready' }).tap();
  await cat.getByRole('button', { name: 'Ready' }).click();
  await ann.waitForTimeout(600);
  await shot(ann, 'lobby');
  await ann.getByRole('button', { name: 'Start' }).click();

  const all: [string, Page][] = [['ann', ann], ['bob', bob], ['cat', cat]];
  const snap = async (when: string) => {
    await Promise.all(all.map(([n, p]) => shot(p, `${when}-${n}`)));
    for (const [n, p] of all) log(when, n, await words(p), '| tune:', await p.evaluate('window.tunes.join()'));
  };
  await Promise.all(all.map(async ([, p]) => {
    await p.locator('.clock').waitFor({ timeout: 60_000 });
    const focus = p.locator('.focus-button');
    if (await focus.isVisible()) await focus.click();
  }));
  await ann.waitForTimeout(1500);
  await snap('1-hiding');

  /** Ann runs about and copies what she passes. */
  let x = 640, way = 1;
  const run = async (until: () => Promise<boolean>, max: number) => {
    await ann.keyboard.down('ShiftLeft');
    await ann.keyboard.down('KeyW');
    for (let n = 0, t = Date.now(); Date.now() - t < max && !(await until()); n++) {
      // A long turn now and then, so that she does not stay in a corner.
      const turn = n % 6 === 5 ? 560 : 60;
      if (x + way * turn < 20 || x + way * turn > 1260) way = -way;
      x += way * turn;
      await ann.mouse.move(x, 360 + (n % 2) * 14, { steps: 4 });
      await ann.keyboard.press('KeyE');
      if (n % 3 === 1) await ann.keyboard.press('Space');
      await ann.waitForTimeout(150);
    }
    await ann.keyboard.up('KeyW');
    await ann.keyboard.up('ShiftLeft');
  };
  await run(async () => false, 6000);
  const card = ann.locator('.chairs');
  await card.filter({ hasText: 'Music in' }).waitFor({ timeout: 30_000 });
  await snap('2-waiting');
  // Out of the stairwell, to where there are things to copy.
  await run(() => ann.locator('.chairs.playing').isVisible(), 50_000);
  await ann.locator('.chairs.playing').waitFor({ timeout: 60_000 });
  log('the music plays');
  await ann.waitForTimeout(1200);
  await snap('3-music');
  await run(() => ann.locator('.chairs.done').isVisible(), 9500);
  await snap('4-later');
  await ann.locator('.chairs.playing').waitFor({ state: 'hidden', timeout: 15_000 });
  await ann.waitForTimeout(500);
  await snap('5-stopped');
  for (const [n, p] of all) {
    const tunes = await p.evaluate('window.tunes.join()') as string;
    if (!/^on running,off$/.test(tunes)) issues.push(`${n}: the tune should have played once and stopped, but: ${tunes || 'nothing'}`);
  }
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, `x-stuck${++i}`).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'no browser errors');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
