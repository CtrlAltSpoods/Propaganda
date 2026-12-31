// Picks a game mode in the lobby and plays a round of it in Chrome, with two guests and bots, against a running server.
//
//   npx tsx tools/playtest-modes.ts [mode name] [output folder]     (env URL, default http://localhost:3000)
//
// Checks that only built modes are offered, that the guest reads the host's choice, that the rules the
// mode sets itself are hidden, and what the HUD and the result say. Saves screenshots. Exits 1 on problems.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { MODES } from '../shared/modes/index.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const wanted = process.argv[2] ?? 'Outbreak';
const out = resolve(process.argv[3] ?? 'test-output');
mkdirSync(out, { recursive: true });

const mode = MODES.find((m) => m.name === wanted || m.id === wanted);
if (!mode) throw new Error(`No built mode is called ${wanted}. Built: ${MODES.map((m) => m.name).join(', ')}`);

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (what: string, ok: boolean, detail = '') => {
  log(ok ? 'ok  ' : 'FAIL', what, detail);
  if (!ok) issues.push(`${what} ${detail}`);
};

const browser = await launchChrome();

async function player(name: string, path = '/'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`${name} error: ${m.text()}`); });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return page;
}
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });
const text = async (p: Page, selector: string) => ((await p.locator(selector).first().isVisible()) ? (await p.locator(selector).first().innerText()).replace(/\s+/g, ' ').trim() : '');
async function step(page: Page, label: string, dir: 'less' | 'more', times: number) {
  const b = page.getByRole('button', { name: `${label}: ${dir}` });
  for (let i = 0; i < times && await b.isEnabled(); i++) await b.click();
}

try {
  const ann = await player('Ann');
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.locator('.lobby').waitFor();
  const code = (await ann.locator('.room-code .code').innerText()).trim();

  // ---- the lobby
  const picker = ann.locator('.lobby-rules').getByLabel('Game mode');
  const offered = await picker.locator('option').allInnerTexts();
  check('only built modes are offered, classic first', offered.join() === MODES.map((m) => m.name).join(), offered.join(', '));
  check('classic is chosen to begin with', await picker.inputValue() === 'classic');
  check('classic shows every rule', await ann.getByRole('button', { name: 'Hunters: more' }).isVisible());
  await picker.selectOption(mode.id);
  await ann.waitForTimeout(900);
  check('the mode is explained in a line', await text(ann, '.lobby .mode-blurb') === mode.blurb, await text(ann, '.lobby .mode-blurb'));
  if (mode.fixed && 'hunters' in mode.fixed) check('the rules the mode sets itself are hidden', !(await ann.getByRole('button', { name: 'Hunters: more' }).isVisible()));
  await step(ann, 'Bots', 'more', 4);
  await step(ann, 'Time to hide', 'less', 10);
  await step(ann, 'Time to hunt', 'less', 3);
  await ann.waitForTimeout(600);

  const bob = await player('Bob', `/?room=${code}`);
  await bob.locator('.lobby').waitFor();
  check('a guest reads the mode and its line, and cannot change it',
    await text(bob, '.lobby .mode-row output') === mode.name && await text(bob, '.lobby .mode-blurb') === mode.blurb && !(await bob.locator('.lobby-rules').getByLabel('Game mode').isVisible()));
  // Both would rather hide, so that a bot hunts and somebody gets caught.
  for (const p of [ann, bob]) await p.locator('.side-choice').getByRole('button', { name: 'Prop' }).click();
  await ann.waitForTimeout(300);
  await shot(ann, 'modes-1-lobby-host');
  await shot(bob, 'modes-2-lobby-guest');

  // ---- the host menu offers it too
  await ann.getByRole('button', { name: 'Host menu' }).click();
  check('the host menu is open', await ann.locator('dialog.host-menu').isVisible());
  await ann.locator('dialog.host-menu').getByRole('button', { name: 'Close' }).click();

  // ---- a round
  await ann.getByRole('button', { name: 'Start' }).click();
  for (const p of [ann, bob]) await p.locator('.screen.game .clock').waitFor({ state: 'visible', timeout: 60_000 });
  await ann.waitForTimeout(1500);
  log('hiding. Ann:', await text(ann, '.clock'), '|', await text(ann, '.mode-note'), '| Bob:', await text(bob, '.clock'), '|', await text(bob, '.mode-note'));
  await shot(ann, 'modes-3-hiding-ann');
  await shot(bob, 'modes-4-hiding-bob');
  if (mode.id === 'outbreak') {
    const hunters = (await Promise.all([ann, bob].map((p) => text(p, '.tally.side-hunter')))).join(' / ');
    check('one hunter starts', /^1 hunter/.test(hunters), hunters);
    check('the HUD counts survivors', /survivors/.test(await text(ann, '.tally.side-prop')), await text(ann, '.tally.side-prop'));
  }

  // ---- the hunt, until the result
  let lastNote = '', notes = 0;
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) {
    await ann.waitForTimeout(500);
    for (const p of [ann, bob]) {
      const note = await text(p, '.mode-note');
      if (note && !seen.has(note)) {
        seen.add(note);
        log(p === ann ? 'Ann' : 'Bob', 'reads:', note, '| clock', await text(p, '.clock .time'), '|', await text(p, '.tally.side-prop'), '|', await text(p, '.tally.side-hunter'));
        if (note !== lastNote && notes++ < 6) await shot(p, `modes-5-hunt-${notes}`);
        lastNote = note;
      }
    }
    if (await ann.locator('.result').isVisible()) break;
  }
  await ann.waitForTimeout(400);
  const result = await text(ann, '.result');
  log('result:', result);
  log('events Ann saw:', (await ann.locator('.feed').innerText().catch(() => '')).replace(/\n+/g, ' | '));
  check('the round ended with a result', result.length > 0);
  if (mode.id === 'outbreak') {
    check('the clock was seen to speed up', [...seen].some((n) => /times as fast/.test(n)), [...seen].join(' / '));
    check('the result is worded by the mode', /survivor|outbreak wins/i.test(result), result);
  }
  await shot(ann, 'modes-6-result-ann');
  await shot(bob, 'modes-7-result-bob');
} catch (err) {
  issues.push(String(err));
} finally {
  await browser.close();
}
console.log(issues.length ? `\nProblems:\n${[...new Set(issues)].join('\n')}` : '\nNo problems.');
process.exit(issues.length ? 1 : 0);
