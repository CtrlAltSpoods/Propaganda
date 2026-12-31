// Plays a short round with two players and two spectators, one of them on a touch screen.
//
//   npx tsx tools/playtest-spectators.ts [output folder]
//
// Needs a server on this computer that was started with the same SESSION_SECRET
// (env URL, default http://localhost:3000): the spectators' sessions are signed
// here, because nobody can sign in to Discord from a test. So this shows
// everything but the Discord sign-in itself. MAP='Merriment Sands' picks a map.
// Saves screenshots and exits 1 on problems.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { createSigner } from '../server/auth/session.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const secret = process.env.SESSION_SECRET;
if (!secret || new URL(base).hostname !== 'localhost') throw new Error('Set SESSION_SECRET to that of a test server on localhost.');
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (what: string, ok: boolean) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };

const browser = await launchChrome();

// The room of an earlier run may still be open and keep places for those who were in it.
const run = Math.floor(Math.random() * 900) + 100;
const hostName = `Hosta${run}`;

interface Person { name: string; page: Page; sent: any[]; got: any[] }

async function person(name: string, discord: boolean, path = '/', more: BrowserContextOptions = {}): Promise<Person> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...more });
  if (discord) {
    const session = { sid: randomBytes(16).toString('base64url'), identity: { id: `d_test_${name}_${run}`, name, avatarUrl: null, kind: 'discord' }, issued: Date.now() };
    await context.addCookies([{ name: 'propergander', value: createSigner(secret!).sign('session', session, 3600), url: base }]);
  }
  // Every name tag is written on a canvas when it first appears.
  await context.addInitScript('{ const P = CanvasRenderingContext2D.prototype, f = P.fillText; window.written = []; P.fillText = function (t, ...a) { window.written.push(t); return f.call(this, t, ...a); }; }');
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const sent: any[] = [], got: any[] = [];
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`${name} error: ${m.text()}`); });
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => { try { sent.push(JSON.parse(String(f.payload))); } catch { /* voice */ } });
    ws.on('framereceived', (f) => { try { got.push(JSON.parse(String(f.payload))); } catch { /* voice */ } });
  });
  await page.goto(base + path);
  if (!discord) {
    await page.getByLabel('Your name').fill(name);
    await enterAsGuest(page);
  }
  return { name, page, sent, got };
}
const shot = (p: Person, n: string) => p.page.screenshot({ path: `${out}/spectate-${n}-${p.name}.png` });
const cams = (p: Person) => p.sent.filter((m) => m.t === 'camera');
const at = (p: Person): number[] => cams(p).at(-1)?.pos ?? [0, 0, 0];
const last = (p: Person, t: string) => p.got.filter((m) => m.t === t).at(-1);
const snap = (p: Person) => last(p, 'snap');
const far = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
async function hold(p: Person, key: string, ms: number) {
  const from = at(p);
  await p.page.keyboard.down(key);
  await p.page.waitForTimeout(ms);
  await p.page.keyboard.up(key);
  await p.page.waitForTimeout(400);
  return { from, to: at(p) };
}

try {
  const [host, pip, wanda, gus] = await Promise.all([person(hostName, false), person('Pip', false), person('Wanda', true), person('Gus', false)]);
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await host.page.locator('.lobby').waitFor();
  const code = await host.page.locator('strong.code').innerText();
  const box = host.page.locator('.lobby').getByLabel('Allow spectators');
  check('spectators are off in a new room', !(await box.isChecked()));
  await wanda.page.getByRole('button', { name: 'Refresh' }).click();
  const row = (p: Person) => p.page.locator('.rooms li').filter({ hasText: hostName });
  await row(wanda).waitFor();
  check('no Watch button while they are off', !(await row(wanda).getByRole('button', { name: 'Watch' }).isVisible()));
  await wanda.page.getByLabel('Join a friend').fill(code);
  await wanda.page.getByRole('button', { name: 'Watch instead of playing' }).click();
  await wanda.page.getByText('does not allow spectators').waitFor();
  check('the code does not let a spectator in either', await wanda.page.locator('.home').isVisible());

  await box.check();
  const less = host.page.getByRole('button', { name: 'Time to hide: less' });
  for (let i = 0; i < 20 && await less.isEnabled(); i++) await less.click();
  if (process.env.MAP) {
    await host.page.getByRole('button', { name: 'Change map' }).click();
    await host.page.locator('dialog.picker article.map').filter({ hasText: process.env.MAP }).getByRole('button').first().click();
  }
  const names = host.page.locator('.lobby').getByLabel('Props see each other');
  check('names on props are no choice while props are hidden from each other', await names.isDisabled());
  await host.page.locator('.lobby').getByLabel('Hide props from each other').uncheck();
  await names.uncheck();
  await host.page.waitForTimeout(600);

  // A guest is sent to Discord. The request is stopped here, so nothing leaves this computer.
  let asked = '';
  await gus.page.route('**/api/auth/discord**', (r) => { asked = r.request().url(); return r.fulfill({ status: 204 }); });
  await gus.page.getByRole('button', { name: 'Refresh' }).click();
  await row(gus).getByRole('button', { name: 'Sign in to watch' }).click();
  await gus.page.waitForTimeout(300);
  check('a guest who wants to watch is taken to the Discord sign-in, and back to this room', asked.endsWith(`/api/auth/discord?room=${code}`));
  check('and will come back as a spectator', await gus.page.evaluate(() => sessionStorage.getItem('propergander.watch') === '1'));
  await shot(gus, '1-home');
  await gus.page.context().close();

  await wanda.page.getByRole('button', { name: 'Refresh' }).click();
  await row(wanda).getByRole('button', { name: 'Watch', exact: true }).click();
  await wanda.page.locator('.lobby').waitFor();
  await pip.page.getByLabel('Join a friend').fill(code);
  await pip.page.getByRole('button', { name: 'Join', exact: true }).first().click();
  await pip.page.locator('.lobby').waitFor();
  const vic = await person('Vic', true, `/?room=${code}&watch`, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await vic.page.locator('.lobby').waitFor();
  await host.page.getByText('2 spectators').waitFor();
  check('two players and two spectators', (await host.page.locator('.lobby-players h2').innerText()).startsWith('2 of'));
  await Promise.all([host, wanda, vic].map((p) => shot(p, '1-lobby')));

  // Off and on again sends them out and lets them back.
  await box.uncheck();
  await wanda.page.locator('.home').waitFor();
  await wanda.page.getByText('turned spectators off').waitFor();
  check('turning spectators off sends them out', true);
  await box.check();
  await host.page.waitForTimeout(500);
  for (const p of [wanda, vic]) await p.page.goto(`${base}/?room=${code}&watch`);
  await host.page.getByText('2 spectators').waitFor();

  await host.page.getByRole('button', { name: 'Start' }).click();
  await wanda.page.locator('.flying').waitFor({ timeout: 90_000 });
  await vic.page.locator('.flying').waitFor({ timeout: 60_000 });
  await wanda.page.waitForTimeout(500);
  await wanda.page.mouse.click(640, 360);
  await wanda.page.waitForTimeout(500);
  check('the pointer is held for flying', await wanda.page.evaluate(() => document.pointerLockElement !== null));
  await shot(wanda, '2-hiding');
  check('no props are shown while they hide', snap(wanda).players.every((p: any) => p.role === 'hunter'));
  const w = await hold(wanda, 'KeyW', 700);
  check(`W flies (${far(w.from, w.to).toFixed(1)} m)`, far(w.from, w.to) > 2);
  const up = await hold(wanda, 'Space', 400);
  check('Space goes up', up.to[1]! > up.from[1]! + 1);
  const down = await hold(wanda, 'KeyC', 300);
  check('C goes down', down.to[1]! < down.from[1]! - 0.7);
  await shot(wanda, '3-flown');

  // By touch: the stick, and the Up button.
  const cdp = await vic.page.context().newCDPSession(vic.page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const t0 = at(vic);
  await finger('touchStart', 120, 280);
  for (let i = 1; i <= 5; i++) await finger('touchMove', 120, 280 - i * 9);
  await vic.page.waitForTimeout(500);
  await shot(vic, '3-touch');
  await finger('touchEnd');
  await vic.page.waitForTimeout(400);
  const t1 = at(vic);
  check(`the stick flies (${far(t0, t1).toFixed(1)} m)`, far(t0, t1) > 1.5);
  const button = (await vic.page.locator('.touch-pad [data-touch="up"]').boundingBox())!;
  await finger('touchStart', button.x + 20, button.y + 20);
  await vic.page.waitForTimeout(400);
  await finger('touchEnd');
  await vic.page.waitForTimeout(400);
  check('the Up button lifts the camera', at(vic)[1]! > t1[1]! + 1);
  check('jump and stamp are not shown to a spectator', !(await vic.page.locator('.touch-pad [data-touch="jump"]').isVisible()) && !(await vic.page.locator('.touch-pad [data-touch="stamp"]').isVisible()));

  // The hunt: go to the hunter, who turns round and sees nothing.
  const hunter = host.got.filter((m) => m.t === 'round').at(-1).role === 'hunter' ? host : pip;
  const prop = hunter === host ? pip : host;
  await hunter.page.locator('.blindfold').waitFor({ state: 'hidden', timeout: 30_000 });
  await hunter.page.mouse.click(640, 360);
  await hunter.page.waitForTimeout(500);
  const written = (p: Person) => p.page.evaluate(() => (window as any).written as string[]);
  check('names on props are off', last(wanda, 'room').room.settings.propNames === false);
  check('spectators see the prop\'s name all the same', (await written(wanda)).includes(prop.name) && (await written(vic)).includes(prop.name));
  check('the hunter does not', !(await written(hunter)).includes(prop.name));
  await wanda.page.mouse.down();
  await wanda.page.mouse.up();
  await finger('touchStart', 640, 150);
  await finger('touchEnd');
  await wanda.page.waitForTimeout(600);
  const me = snap(hunter).players.find((p: any) => p.id === hunter.got.find((m) => m.t === 'welcome').id);
  check(`a click goes to the hunter (${far(at(wanda), me.p).toFixed(1)} m away)`, far(at(wanda), me.p) < 6);
  check('and so does a tap', far(at(vic), me.p) < 6);
  await shot(wanda, '4-hunter');
  await hold(wanda, 'Space', 120);
  await hold(wanda, 'KeyA', 180);
  // Half a turn is more than the page is wide, so the movement is told to the game directly.
  for (let i = 0; i < 24; i++) await hunter.page.evaluate(() => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: 60 })); });
  await hunter.page.waitForTimeout(500);
  await shot(hunter, '4-sees-none');
  check('the prop is sent both cameras, the hunter none', snap(prop).cameras.length === 2 && snap(hunter).cameras.length === 0);
  check('spectators are sent each other', snap(wanda).cameras.length === 2);
  await shot(prop, '4-prop');

  // What a spectator writes stays with spectators.
  await wanda.page.keyboard.press('Enter');
  await wanda.page.keyboard.type('behind the crate');
  await wanda.page.keyboard.press('Enter');
  await vic.page.waitForTimeout(400);
  const read = (p: Person) => p.got.some((m) => m.t === 'chat' && m.text === 'behind the crate');
  check('other spectators read the message, players do not', read(vic) && !read(host) && !read(pip));

  await wanda.page.reload();
  await wanda.page.locator('.flying').waitFor({ timeout: 60_000 });
  check('loading the page again carries on watching', (await wanda.page.evaluate(() => location.search)).endsWith('&watch'));
  const calls = await host.page.evaluate(() => (document.querySelector('.meters') as HTMLElement | null)?.textContent ?? '');
  log('host meters:', calls || 'off');
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.stack : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
