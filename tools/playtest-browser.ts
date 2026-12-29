// Plays a real round in Chrome with two guests and bots, against a running server.
//
//   npx tsx tools/playtest-browser.ts <map name | file.glb | file.bsp> [output folder]     (env URL, default http://localhost:3000)
//
// A .glb or .bsp is imported through the game's own import screen first. Prints what each
// player saw and any browser errors, and saves screenshots. Exits 1 on problems.
// With EDIT=1 the import's props are changed in the prop editor before the round.
// SIZE=2560x1271 sets the window size.
import { mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const map = process.argv[2] ?? 'The Print Works';
const out = resolve(process.argv[3] ?? 'test-output');
mkdirSync(out, { recursive: true });
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number) as [number, number];

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);

const browser = await launchChrome();

// A stand-in for pointer lock, so that a test never takes the real mouse of whoever is using the computer.
const FAKE_LOCK = `{
  let held = null;
  const change = (el) => { held = el; document.dispatchEvent(new Event('pointerlockchange')); };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => held });
  Element.prototype.requestPointerLock = function () { setTimeout(() => change(this)); return Promise.resolve(); };
  Document.prototype.exitPointerLock = function () { if (held) setTimeout(() => change(null)); };
}`;

async function player(name: string, path = '/'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript(FAKE_LOCK);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`${name} ${m.type()}: ${m.text()}`); });
  // A realistic map works out which rooms see which on a second thread, which ends once it has answered.
  page.on('worker', (w) => {
    if (!w.url().includes('sight-worker')) return;
    const at = Date.now();
    log(name, 'second thread started');
    w.on('close', () => log(name, `second thread ended after ${Date.now() - at} ms`));
  });
  page.on('requestfailed', (r) => issues.push(`${name}: ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  return page;
}
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });
const words = async (p: Page) => (await p.locator('#ui').innerText()).replace(/\s*\n\s*/g, ' | ');
/** Frames per second over two seconds, and the longest single frame. */
const speed = (p: Page) => p.evaluate(`new Promise((done) => {
  const t0 = performance.now(); let last = t0, n = 0, worst = 0;
  requestAnimationFrame(function f(t) {
    worst = Math.max(worst, t - last); last = t; n++;
    if (t - t0 < 2000) requestAnimationFrame(f); else done(Math.round(n / (t - t0) * 1000) + ' fps, worst ' + Math.round(worst) + ' ms');
  });
})`);

async function least(page: Page, label: string) {
  const less = page.getByRole('button', { name: `${label}: less` });
  for (let i = 0; i < 40 && await less.isEnabled(); i++) await less.click();
}

try {
  const ann = await player('Ann');
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.locator('.lobby').waitFor();

  await ann.getByRole('button', { name: 'Change map' }).click();
  let mapName = map;
  if (/\.(glb|bsp)$/i.test(map)) {
    mapName = `Test ${basename(map).replace(/\.\w+$/, '')} ${began % 10_000}`;
    await ann.locator('dialog.picker input[type=file]').setInputFiles(resolve(map));
    await ann.locator('dialog.picker').getByLabel('Map name').fill(mapName);
    await ann.getByRole('button', { name: 'Import map' }).click();
    await ann.locator('dialog.picker .outcome .good').waitFor({ timeout: 60_000 });
    log('import:', (await ann.locator('dialog.picker .outcome').innerText()).replace(/\n+/g, ' | '));
    await shot(ann, '0-import');
    if (process.env.EDIT) {
      await ann.getByRole('button', { name: 'Choose its props' }).click();
      const editor = ann.locator('dialog.prop-editor[open]');
      await editor.locator('.asset').first().waitFor({ timeout: 60_000 });
      await editor.getByRole('button', { name: 'Everything' }).click();
      const boxes = editor.locator('.asset input:not(:disabled)');
      const on: number[] = [], off: number[] = [];
      for (let i = 0; i < await boxes.count(); i++) (await boxes.nth(i).isChecked() ? on : off).push(i);
      for (const i of [on[0], off[0]]) if (i !== undefined) await boxes.nth(i).click();
      log('props:', on.length, 'were ticked,', off.length, 'were not; changed one of each where there was one');
      await editor.getByRole('button', { name: 'Save props' }).click();
      await ann.getByText(/^Saved\. /).first().waitFor({ timeout: 60_000 });
      await shot(ann, '0-props');
      log('props saved:', (await editor.locator('.prop-foot').innerText()).replace(/\s*\n+\s*/g, ' | '));
      await editor.getByRole('button', { name: 'Close' }).click();
    }
  }
  await ann.locator('dialog.picker article.map').filter({ hasText: mapName }).getByRole('button').first().click();

  await least(ann, 'Time to hide');
  await least(ann, 'Time to hunt');
  await least(ann, 'Rounds');
  for (let i = 0; i < 2; i++) await ann.getByRole('button', { name: 'Hunters: more' }).click();
  for (let i = 0; i < 6; i++) await ann.getByRole('button', { name: 'Bots: more' }).click();
  await ann.waitForTimeout(1000);
  const code = await ann.locator('strong.code').innerText();
  const bob = await player('Bob', `/?room=${code}`);
  await bob.getByRole('button', { name: 'Ready' }).click();
  await ann.waitForTimeout(500);
  await shot(bob, '1-lobby');
  log('lobby:', await words(ann));
  await ann.getByRole('button', { name: 'Start' }).click();

  const people: [string, Page][] = [['Ann', ann], ['Bob', bob]];
  await Promise.all(people.map(async ([name, p]) => {
    await p.locator('.focus-button').waitFor({ timeout: 60_000 });
    log(name, 'in the round');
    await p.locator('.focus-button').click();
    await p.waitForTimeout(800);
    const locked = await p.evaluate('!!document.pointerLockElement');
    if (!locked) issues.push(`${name}: the pointer was not taken`);
    await shot(p, `2-${name}-start`);
    log(name, 'start:', await words(p));

    // Wander, look about, and keep trying the keys a player would use.
    let x = width / 2, y = height / 2, way = 1, shots = 0, n = 0;
    while (Date.now() - began < 170_000) {
      if (await p.locator('.focus-button').isHidden() === false && !(await p.evaluate('!!document.pointerLockElement'))) await p.locator('.focus-button').click().catch(() => {});
      const over = await p.locator('[data-winner]').first().isVisible().catch(() => false);
      if (over) break;
      await p.keyboard.down('KeyW');
      if (n % 4 === 1) await p.keyboard.press('Space');
      await p.waitForTimeout(500);
      const turn = n % 5 === 4 ? 420 : 120;
      // The mouse has to stay on the page, or the game never hears of it.
      if (x + way * turn < 20 || x + way * turn > width - 20) way = -way;
      x += way * turn; y = height / 2 + ((n % 3) - 1) * 20;
      await p.mouse.move(x, y, { steps: 8 });
      await p.keyboard.press('KeyE');
      await p.keyboard.up('KeyW');
      await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
      if (n === 6) await p.keyboard.press('KeyT');
      if (n === 9) await p.keyboard.press('KeyQ');
      if (n % 9 === 4 && shots < 5) {
        await shot(p, `3-${name}-play${++shots}`);
        log(name, `play${shots}:`, await words(p), '|', await speed(p));
      }
      n++;
    }
    await p.waitForTimeout(700);
    await shot(p, `4-${name}-end`);
    const text = await words(p);
    log(name, 'end:', text);
    if (!(await p.locator('[data-winner]').first().isVisible().catch(() => false))) issues.push(`${name}: never saw the round end`);
  }));
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, `x-stuck${++i}`).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'no browser errors');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
