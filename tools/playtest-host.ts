// Uses the host menu in Chrome during a real match: a computer host, then a phone host.
//
//   npx tsx tools/playtest-host.ts [output folder]     (env URL, default http://localhost:3000)
//
// With SESSION_SECRET set to that of a test server on localhost, a pretend Discord
// player comes to watch too. Exits 1 on problems. Screenshots go to the output folder. Takes about a minute.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Locator, type Page } from 'playwright-core';
import { createSigner } from '../server/auth/session.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const secret = new URL(base).hostname === 'localhost' ? process.env.SESSION_SECRET : undefined;
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const issues: string[] = [];
const began = Date.now();
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (ok: boolean, what: string) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

const FAKE_LOCK = `(() => {
  let held = null;
  const set = (el) => { held = el; setTimeout(() => document.dispatchEvent(new Event('pointerlockchange'))); };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => held });
  Element.prototype.requestPointerLock = function () { set(this); return Promise.resolve(); };
  Document.prototype.exitPointerLock = () => { if (held) set(null); };
})()`;

interface Seat { page: Page; sent: string[]; snaps: number; mapId: string; round: number; room: any }
async function guest(name: string, path = '/', phone = false, discord = false): Promise<Seat> {
  const context = await browser.newContext(phone
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 720 } });
  if (discord) {
    const session = { sid: randomBytes(16).toString('base64url'), identity: { id: `d_test_${name}_${began}`, name, avatarUrl: null, kind: 'discord' }, issued: Date.now() };
    await context.addCookies([{ name: 'propergander', value: createSigner(secret!).sign('session', session, 3600), url: base }]);
  }
  // Pages believe they hold the pointer; the mouse of whoever is at this computer is left alone.
  await context.addInitScript(FAKE_LOCK);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const seat: Seat = { page, sent: [], snaps: 0, mapId: '', round: 0, room: null };
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => { const s = String(f.payload); if (!s.includes('"input"')) seat.sent.push(s); });
    ws.on('framereceived', (f) => {
      if (typeof f.payload !== 'string') return;
      const m = JSON.parse(f.payload);
      if (m.t === 'snap') seat.snaps++;
      else if (m.t === 'round') { seat.mapId = m.mapId; seat.round++; } else if (m.t === 'room') seat.room = m.room;
    });
  });
  await page.goto(base + path);
  if (discord) return seat;
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  return seat;
}
async function until(what: string, ok: () => boolean | Promise<boolean>, ms = 15_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ok()) { check(true, what); return true; }
    await new Promise((r) => setTimeout(r, 50));
  }
  check(false, what);
  return false;
}
const menu = (s: Seat) => s.page.locator('dialog.host-menu');
const row = (s: Seat, name: string): Locator => menu(s).locator('.host-people li').filter({ hasText: name });
const button = (at: Locator, name: string) => at.getByRole('button', { name, exact: false }).filter({ visible: true });
const has = (s: Seat, name: string) => s.room?.players.some((p: any) => p.name === name) ?? false;
/** Answers the question that is open. */
const yes = (at: Locator) => at.locator('.host-ask .btn.primary').filter({ visible: true }).click();
const inGame = (s: Seat) => s.page.locator('.clock').waitFor({ timeout: 60_000 });

try {
  // ---- a room of four
  const ann = await guest('Ann');
  await ann.page.getByRole('button', { name: 'Create a private room' }).click();
  await ann.page.locator('.lobby').waitFor();
  const hunters = ann.page.locator('.lobby').getByRole('button', { name: 'Hunters: more' });
  await hunters.click(); await hunters.click(); await hunters.click();
  for (let i = 0; i < 12; i++) await ann.page.locator('.lobby').getByRole('button', { name: 'Time to hide: more' }).click();
  await ann.page.waitForTimeout(400);
  const code = await ann.page.locator('strong.code').innerText();
  const path = `/?room=${code}`;
  const [bob, cat, dan] = await Promise.all([guest('Bob', path), guest('Cat', path, true), guest('Dan', path)]);
  await until('four are in the lobby', () => ann.room?.players.length === 4);
  check(!(await bob.page.getByRole('button', { name: 'Host menu' }).filter({ visible: true }).count()), 'a guest has no host menu in the lobby');
  await ann.page.getByRole('button', { name: 'Start' }).click();
  await Promise.all([ann, bob, cat, dan].map(inGame));

  // ---- the host is a hunter under the blindfold; restart until they are
  const blind = () => ann.page.locator('.blindfold').isVisible();
  await ann.page.waitForTimeout(500);
  for (let go = 0; go < 6 && !(await blind()); go++) {
    log('the host drew props, so the round is started again');
    const was = bob.round;
    await ann.page.keyboard.press('h');
    await button(menu(ann), 'Restart round').click();
    await yes(menu(ann));
    await until('restart loads the round again for others', () => bob.round > was);
    await ann.page.waitForTimeout(2600);
    await inGame(ann);
    if (await menu(ann).isVisible()) await ann.page.keyboard.press('Escape');
    await ann.page.waitForTimeout(400);
  }
  check(await blind(), 'the host is a blindfolded hunter');

  await ann.page.keyboard.press('h');
  await menu(ann).waitFor();
  const before = bob.snaps;
  await ann.page.waitForTimeout(3000);
  await ann.page.screenshot({ path: `${out}/host-blindfold.png` });
  check(bob.snaps - before > 30, `the game goes on for the others (${bob.snaps - before} updates in 3 s)`);
  check(!ann.sent.some((s) => s.includes('tampered')), 'the menu over the blindfold is not taken for cheating');
  const words = (await menu(ann).innerText()).toLowerCase();
  check(!/disguis|\balive\b|\bcaught by\b/.test(words) && !(await row(ann, 'Bob').innerText()).match(/hunter|prop/i), 'the menu gives no sides away');
  check(await bob.page.keyboard.press('h').then(() => bob.page.waitForTimeout(300)).then(() => menu(bob).isVisible()) === false, 'H does nothing for a guest');

  // ---- slips do nothing
  const kick = button(row(ann, 'Dan'), 'Kick');
  const at = (await kick.boundingBox())!;
  await ann.page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
  await ann.page.waitForTimeout(300);
  check(has(ann, 'Dan'), 'a double click on Kick only asks');
  const ok = (await row(ann, 'Dan').locator('.host-ask .btn.primary').boundingBox())!;
  await ann.page.waitForTimeout(400);
  await row(ann, 'Dan').getByRole('button', { name: 'Cancel' }).click();
  await kick.click();
  await ann.page.mouse.click(ok.x + ok.width / 2, ok.y + ok.height / 2);
  await ann.page.waitForTimeout(200);
  check(has(ann, 'Dan'), 'an answer given at once does not count');

  // ---- mute, kick, ban, lift
  await button(row(ann, 'Cat'), 'Mute voice').click();
  await until('everyone is told that Cat is muted', () => bob.room.players.find((p: any) => p.name === 'Cat').muted);
  await ann.page.waitForTimeout(400);
  await yes(row(ann, 'Dan'));
  await until('Dan is out', () => !has(ann, 'Dan'));
  await dan.page.getByText('You can come back in a minute').first().waitFor();
  await button(row(ann, 'Bob'), 'Ban').click();
  await ann.page.waitForTimeout(600);
  await yes(row(ann, 'Bob'));
  await until('Bob is out', () => !has(ann, 'Bob'));
  await ann.page.screenshot({ path: `${out}/host-bans.png` });
  await Promise.all([dan, bob].map((s) => s.page.goto(base + path)));
  await dan.page.getByText(/You can come back in \d+ seconds/).first().waitFor();
  await bob.page.getByText('The host banned you from that room').first().waitFor();
  check(true, 'both are told why they cannot come back yet');
  await button(menu(ann), 'Lift ban').click();
  await menu(ann).locator('.host-bans').waitFor({ state: 'hidden' });
  await bob.page.goto(base + path);
  await until('Bob is back once the ban is lifted', () => has(ann, 'Bob'));
  await inGame(bob);

  // ---- a spectator
  if (secret) {
    await menu(ann).getByLabel('Allow spectators').check();
    await until('spectators are allowed in the middle of a round', () => ann.room.settings.allowSpectators);
    const wes = await guest('Wes', `${path}&watch`, false, true);
    await until('the spectator is let in', () => ann.room.watchers.length === 1);
    check((await row(ann, 'Wes').innerText()).includes('Spectator') && !(await button(row(ann, 'Wes'), 'Make host').count()), 'the menu lists them as a spectator, who cannot be made host');
    await ann.page.screenshot({ path: `${out}/host-spectator.png` });
    await button(row(ann, 'Wes'), 'Kick').click();
    await ann.page.waitForTimeout(600);
    await yes(row(ann, 'Wes'));
    await until('the spectator is out', () => ann.room.watchers.length === 0);
    await wes.page.context().close();
  } else log('no SESSION_SECRET, so no spectator was tried');

  // ---- lock, and another map for the next round
  await menu(ann).getByLabel('Lock the room').check();
  await until('the room is locked', () => ann.room.settings.locked);
  const eve = await guest('Eve', path);
  await eve.page.getByText('has locked that room').first().waitFor();
  check(!has(ann, 'Eve'), 'nobody new comes into a locked room');
  await eve.page.context().close();
  const now = cat.mapId;
  const other = await menu(ann).locator('#host-map option').evaluateAll((all, id) => (all as any[]).map((o) => o.value).find((v) => v !== id && v !== 'hotel')!, now);
  await menu(ann).locator('#host-map').selectOption(other);
  await until('the chosen map is sent', () => cat.room.settings.mapId === other);
  check(cat.room.mapId === now, 'the round being played keeps its map');
  await button(menu(ann), 'End round').click();
  await ann.page.waitForTimeout(600);
  await yes(menu(ann));
  await until('the next round is on the chosen map', () => cat.mapId === other && cat.room.round === 2);
  await Promise.all([ann, bob, cat].map(inGame));

  // ---- hand over to the phone
  if (!(await menu(ann).isVisible())) await ann.page.keyboard.press('h');
  await button(row(ann, 'Cat'), 'Make host').click();
  await ann.page.waitForTimeout(600);
  await yes(row(ann, 'Cat'));
  await menu(ann).waitFor({ state: 'hidden' });
  check(true, 'the menu closes for the old host');
  await cat.page.getByText('You are the host now').first().waitFor();
  await cat.page.locator('.tp-left button', { hasText: 'Menu' }).tap();
  await cat.page.waitForTimeout(300);
  await cat.page.screenshot({ path: `${out}/host-phone-pause.png` });
  await cat.page.locator('.pause').getByRole('button', { name: 'Host menu' }).tap();
  await menu(cat).waitFor();
  await cat.page.waitForTimeout(300);
  await cat.page.screenshot({ path: `${out}/host-phone.png` });
  await cat.page.setViewportSize({ width: 390, height: 844 });
  await button(row(cat, 'Bob'), 'Kick').tap();
  await cat.page.waitForTimeout(300);
  await cat.page.screenshot({ path: `${out}/host-phone-tall.png` });
  const wide = await menu(cat).evaluate((d) => (d as any).scrollWidth - (d as any).clientWidth);
  check(wide <= 0, 'nothing runs off the side of an upright phone');
  await row(cat, 'Bob').getByRole('button', { name: 'Cancel' }).tap();
  await menu(cat).getByRole('button', { name: 'Back to the game' }).tap();
  check(!(await menu(cat).isVisible()) && !(await cat.page.locator('.pause').isVisible()), 'one tap goes back to the game');

  // ---- stop the match, then the host walks out
  await cat.page.locator('.tp-left button', { hasText: 'Menu' }).tap();
  await cat.page.locator('.pause').getByRole('button', { name: 'Host menu' }).tap();
  await button(menu(cat), 'Back to the lobby').tap();
  await cat.page.waitForTimeout(600);
  await menu(cat).locator('.host-ask .btn.primary').filter({ visible: true }).tap();
  await Promise.all([ann, bob, cat].map((s) => s.page.locator('.lobby').waitFor()));
  check(true, 'everyone is back in the lobby');
  await cat.page.context().close();
  await until('the role passes on when the host is gone', () => ann.room.hostId === ann.room.players.find((p: any) => p.name === 'Ann').id, 20_000);
  await ann.page.locator('.lobby').getByRole('button', { name: 'Host menu' }).waitFor();
  check(true, 'the new host has the menu in the lobby');
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${out}/host-stuck${++i}.png` }).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'all good');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
