// Plays a round of Hot Potato in Chrome with two guests and bots, against a running server.
//
//   npx tsx tools/playtest-hot-potato.ts [output folder]     (env URL, default http://localhost:3000)
//
// The guests wander without a disguise, so that the bots catch them and they get the stamp in the middle
// of the hunt. Checks the picker, the blindfold, the hunting times and the result. Exits 1 on problems.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (ok: boolean, what: string) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };

const browser = await launchChrome();
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });
const words = async (p: Page) => (await p.locator('#ui').innerText()).replace(/\s*\n\s*/g, ' | ');
const seconds = (clock: string) => { const m = /(\d+):(\d\d) you hunted/.exec(clock.replace(/ \| /g, ' ')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

async function player(name: string, path = '/', size = { width: 1280, height: 720 }): Promise<Page> {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`${name} ${m.type()}: ${m.text()}`); });
  page.on('websocket', (ws) => ws.on('framesent', (f) => { if (String(f.payload).includes('"tampered"')) issues.push(`${name} reported a cover: ${f.payload}`); }));
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return page;
}
async function press(page: Page, label: string, times: number) {
  const b = page.getByRole('button', { name: label });
  for (let i = 0; i < times && await b.isEnabled(); i++) await b.click();
}

let stamped = 0, blind = 0;
try {
  const ann = await player('Ann');
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.locator('.lobby').waitFor();
  check(await ann.getByRole('button', { name: 'Hunters: more' }).isVisible(), 'the classic mode offers a number of hunters');
  await ann.locator('.lobby').getByLabel('Game mode').selectOption('hot_potato');
  await ann.getByRole('button', { name: 'Hunters: more' }).waitFor({ state: 'hidden' });
  check(true, 'Hot Potato hides the number of hunters');
  await press(ann, 'Time to hide: less', 40);
  await press(ann, 'Time to hunt: less', 40);
  await press(ann, 'Time to hunt: more', 3);
  await press(ann, 'Rounds: less', 40);
  await press(ann, 'Bots: more', 5);
  await ann.waitForTimeout(500);
  // Bob plays in a window the size of a phone held sideways, where the wording has the least room.
  const bob = await player('Bob', `/?room=${await ann.locator('strong.code').innerText()}`, { width: 844, height: 390 });
  await bob.getByRole('button', { name: 'Ready' }).click();
  await ann.waitForTimeout(500);
  await shot(ann, '1-lobby-host');
  await shot(bob, '1-lobby-guest');
  log('lobby:', await words(bob));
  await ann.getByRole('button', { name: 'Start' }).click();

  await Promise.all(([['Ann', ann], ['Bob', bob]] as const).map(async ([name, p]) => {
    const { width, height } = p.viewportSize()!;
    await p.locator('.focus-button').waitFor({ timeout: 90_000 });
    await p.locator('.focus-button').click();
    await p.waitForTimeout(800);
    await shot(p, `2-${name}-start`);
    log(name, 'start:', await words(p));
    let x = width / 2, way = 1, was = false, before: number | null = null, note = '', turns = 0;
    const until = Date.now() + 260_000;
    for (let n = 0; Date.now() < until; n++) {
      if (await p.locator('[data-winner]').first().isVisible().catch(() => false)) break;
      if (await p.locator('.focus-button').isVisible()) await p.locator('.focus-button').click().catch(() => {});
      const said = await p.locator('.mode-note').innerText().catch(() => '');
      if (said && said.replace(/\d+/g, '') !== note) { note = said.replace(/\d+/g, ''); log(name, 'note:', said); }
      const dark = await p.locator('.blindfold').isVisible();
      if (dark && !was) {
        before = seconds(await words(p));
        await p.waitForTimeout(700);
        const text = (await p.locator('.blindfold').innerText()).replace(/\s*\n\s*/g, ' | ');
        log(name, 'blindfold:', text);
        await shot(p, `3-${name}-blindfold${++turns}`);
        if (/caught|went away|furniture/.test(text)) { blind++; if (/caught/.test(text)) stamped++; }
      } else if (!dark && was) {
        const after = seconds(await words(p));
        log(name, `blindfold off, hunting time went from ${before} to ${after} s`);
        await shot(p, `3-${name}-hunting${turns}`);
      }
      was = dark;
      // Whoever starts with the stamp does nothing, so that it goes to somebody else.
      if (/Catch anyone/.test(said) && !blind) { await p.waitForTimeout(500); continue; }
      await p.keyboard.down('KeyW');
      await p.waitForTimeout(350);
      if (x + way * 140 < 20 || x + way * 140 > width - 20) way = -way;
      x += way * 140;
      await p.mouse.move(x, height / 2 + ((n % 3) - 1) * 15, { steps: 6 });
      await p.keyboard.up('KeyW');
      if (n % 3 === 0) { await p.mouse.down(); await p.waitForTimeout(50); await p.mouse.up(); }
      if (n === 12) await shot(p, `4-${name}-play`);
    }
    await p.waitForTimeout(900);
    await shot(p, `5-${name}-end`);
    log(name, 'end:', await words(p));
    check(await p.locator('[data-winner]').first().isVisible().catch(() => false), `${name} saw the round end`);
  }));
  check(blind > 0, `somebody took the stamp in the middle of the hunt (${blind}, ${stamped} by being caught)`);
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, `x-stuck${++i}`).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
