// Tries voice chat in Chrome with two guests, each given a pretend microphone that beeps.
//
//   npx tsx tools/playtest-voice.ts [output folder]     (env URL, default http://localhost:3000)
//
// The address must be localhost or HTTPS: browsers give a page no microphone anywhere else.
// Checks that a voice crosses the lobby both ways, by the talk key and by an open microphone,
// that a hiding prop is not heard by the hunter, and that nothing goes wrong in a round.
// Saves screenshots. Exits 1 on problems.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
const MAP = process.env.MAP ?? 'The Model Home';
mkdirSync(out, { recursive: true });

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: [
    '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    // A microphone that beeps about once a second, and no question about using it.
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
  ],
});

async function player(name: string, path = '/'): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`${name} ${m.type()}: ${m.text()}`); });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  return page;
}
const shot = (p: Page, n: string) => p.screenshot({ path: `${out}/${n}.png` });
const chip = (p: Page) => p.locator('.voice');
const mic = (p: Page) => p.locator('.voice-mic');
/** Packets sent and played, and the loudest sample decoded. */
async function counts(p: Page) {
  const read = async (name: string) => Number(await chip(p).getAttribute(name));
  return { sent: await read('data-sent'), played: await read('data-played'), peak: await read('data-peak'), heard: await read('data-heard') };
}
const expect = (ok: boolean, what: string) => { if (!ok) issues.push(what); log(ok ? 'ok:  ' : 'FAIL:', what); };

async function least(page: Page, label: string) {
  const less = page.getByRole('button', { name: `${label}: less` });
  for (let i = 0; i < 40 && await less.isEnabled(); i++) await less.click();
}

try {
  const ann = await player('Ann');
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.locator('.lobby').waitFor();
  const code = await ann.locator('strong.code').innerText();
  const bob = await player('Bob', `/?room=${code}`);
  await bob.locator('.lobby').waitFor();

  // ---- microphones on
  for (const [name, p] of [['Ann', ann], ['Bob', bob]] as const) {
    expect(await mic(p).innerText() === 'Turn on microphone', `${name} is offered the microphone in the lobby`);
    await mic(p).click();
    await p.locator('.voice[data-mic=on]').waitFor();
    expect((await mic(p).innerText()).includes('hold V'), `${name}'s microphone is on and waits for the talk key`);
  }
  await ann.waitForTimeout(2500);
  expect((await counts(ann)).sent === 0 && (await counts(bob)).played === 0, 'nothing is sent while the talk key is up');

  // ---- the talk key
  await ann.keyboard.down('KeyV');
  await ann.waitForTimeout(3000);
  expect(await mic(ann).innerText() === 'Talking', 'Ann is shown as talking while she holds the key');
  expect((await chip(bob).innerText()).includes('Speaking: Ann'), 'Bob is told that Ann is speaking');
  await shot(bob, 'voice-1-lobby-hearing');
  await shot(ann, 'voice-1-lobby-talking');
  await ann.keyboard.up('KeyV');
  await ann.waitForTimeout(1200);
  let a = await counts(ann), b = await counts(bob);
  log('after the talk key: Ann', a, 'Bob', b);
  expect(a.sent > 100, `Ann sent about three seconds of voice (${a.sent} packets)`);
  expect(b.played > a.sent * 0.9, `Bob played nearly all of it (${b.played} packets)`);
  expect(b.peak > 0.02, `what Bob played was sound, not silence (loudest ${b.peak})`);
  expect(!(await chip(bob).innerText()).includes('Speaking'), 'Bob is no longer told anyone is speaking');
  expect(a.played === 0, 'Ann does not hear herself');

  // ---- an open microphone
  await bob.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('propergander.settings.v1') ?? '{}');
    localStorage.setItem('propergander.settings.v1', JSON.stringify({ ...raw, voiceMode: 'open' }));
  });
  await bob.reload();
  await bob.locator('.lobby').waitFor();
  // The microphone was left on, and the browser has already allowed it, so the first click anywhere brings it back.
  await bob.locator('.lobby').click({ position: { x: 5, y: 5 } });
  await bob.locator('.voice[data-mic=on]').waitFor();
  expect(await mic(bob).innerText() !== 'Turn on microphone', 'Bob\'s microphone came back by itself after a reload');
  await bob.waitForTimeout(4000);
  a = await counts(ann);
  b = await counts(bob);
  log('open microphone: Ann', a, 'Bob', b);
  expect(b.sent > 20, `Bob's open microphone sent his beeps without a key (${b.sent} packets)`);
  expect(a.played > 20 && a.peak > 0.02, `Ann heard them (${a.played} packets, loudest ${a.peak})`);

  // ---- microphone off and on again
  await mic(ann).click();
  await ann.locator('.voice[data-mic=off]').waitFor();
  expect(await mic(ann).innerText() === 'Turn on microphone', 'Ann can turn her microphone off');
  await mic(ann).click();
  await ann.locator('.voice[data-mic=on]').waitFor();

  // ---- a round on a small map, where the two start within earshot
  await ann.getByRole('button', { name: 'Change map' }).click();
  await ann.locator('dialog.picker article.map').filter({ hasText: MAP }).getByRole('button').first().click();
  await least(ann, 'Time to hunt');
  await least(ann, 'Rounds');
  await bob.getByRole('button', { name: 'Ready' }).click();
  await ann.getByRole('button', { name: 'Start' }).click();
  for (const p of [ann, bob]) {
    await p.locator('.focus-button').waitFor({ timeout: 60_000 });
    await p.locator('.focus-button').click();
  }
  await ann.waitForTimeout(1500);
  const annHunts = await ann.locator('.blindfold').isVisible();
  const [hunter, prop] = annHunts ? [ann, bob] : [bob, ann];
  log(annHunts ? 'Ann hunts, Bob hides' : 'Bob hunts, Ann hides');
  const before = await counts(hunter), propBefore = await counts(prop);
  // Both talk for a while: Bob's microphone is open, and Ann holds the key.
  await ann.keyboard.down('KeyV');
  await ann.waitForTimeout(5000);
  await ann.keyboard.up('KeyV');
  await shot(hunter, 'voice-2-hiding-hunter');
  await shot(prop, 'voice-2-hiding-prop');
  const after = await counts(hunter), propAfter = await counts(prop);
  log('hiding: hunter', before, '->', after, 'prop', propBefore, '->', propAfter);
  expect(propAfter.sent > propBefore.sent + 20, 'the hiding prop was talking');
  expect(after.played === before.played, 'the hunter heard nothing of the hiding prop');
  expect(!(await chip(hunter).innerText()).includes('Speaking'), 'the hunter is not told the prop is speaking');
  expect(propAfter.played > propBefore.played + 20, `the prop heard the waiting hunter from across the room (${propAfter.played - propBefore.played} packets)`);

  // ---- the hunt: now the hunter hears the prop, from where it is, without being told who it is
  await hunter.locator('.blindfold').waitFor({ state: 'hidden', timeout: 100_000 });
  const huntBefore = await counts(hunter);
  await ann.keyboard.down('KeyV');
  await ann.waitForTimeout(3000);
  const huntAfter = await counts(hunter);
  log('hunt begins: hunter', huntBefore, '->', huntAfter, (await chip(hunter).innerText()).replace(/\n/g, ' | '));
  expect(huntAfter.played > huntBefore.played + 50, `the hunter heard the prop once the hunt began (${huntAfter.played - huntBefore.played} packets)`);
  expect(huntAfter.heard === 1, 'the prop\'s voice is loud enough for the hunter to hear');
  expect(!(await chip(hunter).innerText()).includes('Speaking'), 'the hunter is still not told who is speaking');
  for (const p of [ann, bob]) {
    await p.keyboard.down('KeyW');
    await p.waitForTimeout(1500);
    await p.keyboard.up('KeyW');
  }
  await ann.waitForTimeout(2000);
  await ann.keyboard.up('KeyV');
  await shot(hunter, 'voice-3-hunt-hunter');
  await shot(prop, 'voice-3-hunt-prop');
  log('hunt: hunter', await counts(hunter), (await chip(hunter).innerText()).replace(/\n/g, ' | '));
  log('hunt: prop  ', await counts(prop), (await chip(prop).innerText()).replace(/\n/g, ' | '));

} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, `voice-x-stuck${++i}`).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
