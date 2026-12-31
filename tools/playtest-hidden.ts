// Checks in Chrome that props give nothing away to each other: two props and a hunter.
//
//   npx tsx tools/playtest-hidden.ts [output folder]     (env URL, default http://localhost:3000)
//
// Reads what the server sends to every page. Both props take the same object and walk into
// each other while they hide, which neither can see, and must stand apart once the hunt begins.
// Saves screenshots and exits 1 on problems. MAP='Merriment Sands' picks one of the drawn maps.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { buildNav } from '../server/game/bots.ts';
import { overlaps } from '../server/game/crowd.ts';
import { BUILTIN_MAPS, activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (what: string, ok: boolean) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };
const flat = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

const browser = await launchChrome();

interface Player { name: string; page: Page; sent: any[]; got: any[] }

async function player(name: string): Promise<Player> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(`{ const W = WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); window.gameSocket = this; } }; }`);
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
  await page.goto(base);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  await page.locator('.home').waitFor();
  return { name, page, sent, got };
}
const shot = (p: Player, n: string) => p.page.screenshot({ path: `${out}/hidden-${n}-${p.name}.png` });
const last = (p: Player, t: string) => p.got.filter((m) => m.t === t).at(-1);
const snaps = (p: Player): any[] => p.got.filter((m) => m.t === 'snap');
const self = (p: Player) => last(p, 'snap').self;
const id = (p: Player): string => last(p, 'welcome').id;
const say = (p: Player, msg: object) => p.page.evaluate((text) => (window as any).gameSocket.send(text), JSON.stringify(msg));
const written = (p: Player) => p.page.evaluate(() => (window as any).written as string[]);
const view = (p: Player) => p.sent.filter((m) => m.t === 'input').at(-1).cmds.at(-1) as { yaw: number; pitch: number };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turns the view by moving the pointer, a little at a time, until it looks that way. */
async function look(p: Player, yaw: number, pitch: number) {
  for (let i = 0; i < 25; i++) {
    const v = view(p);
    const dx = wrap(v.yaw - yaw), dy = v.pitch - pitch;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    const step = (d: number) => Math.max(-150, Math.min(150, Math.round(d * 350)));
    await p.page.evaluate(([x, y]) => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })); }, [step(dx), step(dy)]);
    await p.page.waitForTimeout(70);
  }
}
let nav: ReturnType<typeof buildNav>;
/** Walks to a place by the bots' paths. How close it got. */
async function walk(p: Player, to: () => any, close: number, tries = 40): Promise<number> {
  for (let i = 0; i < tries; i++) {
    const at = self(p).move.pos, end = to();
    if (flat(at, end) < close) return flat(at, end);
    const goal = flat(at, end) < 1.5 ? end : nav.path(at, end)?.find((q) => flat(q, at) > 0.7) ?? end;
    const d = flat(at, goal);
    await look(p, Math.atan2(at[0] - goal[0]!, at[2] - goal[2]!), 0);
    await p.page.keyboard.down('KeyW');
    await p.page.waitForTimeout(Math.max(40, Math.min(700, d * 130)));
    await p.page.keyboard.up('KeyW');
    await p.page.waitForTimeout(180);
  }
  return flat(self(p).move.pos, to());
}

try {
  const [ann, bob, tia] = await Promise.all(['Ann', 'Bob', 'Tia'].map(player)) as [Player, Player, Player];
  const all = [ann, bob, tia];
  await ann.page.getByRole('button', { name: 'Create a private room' }).click();
  const lobby = ann.page.locator('.lobby');
  await lobby.waitFor();
  const hide = lobby.getByLabel('Hide props from each other'), names = lobby.getByLabel('Props see each other');
  check('props are hidden from each other in a new room', await hide.isChecked());
  check('and names are then no choice', await names.isDisabled() && !(await names.isChecked()));
  await shot(ann, '0-lobby');
  await hide.uncheck();
  await ann.page.waitForTimeout(400);
  check('switched off, names are a choice again', await names.isEnabled() && await names.isChecked());
  await hide.check();
  await say(ann, { t: 'settings', settings: { hunters: 1, bots: 0, hideSeconds: 45, mapId: BUILTIN_MAPS.find((m) => m.name === (process.env.MAP ?? 'Merriment Sands'))!.id } });
  const code = await ann.page.locator('strong.code').innerText();
  await Promise.all([bob, tia].map((p) => say(p, { t: 'join', code })));
  await ann.page.getByText('3 of').waitFor();
  await ann.page.getByRole('button', { name: 'Start' }).click();
  await Promise.all(all.map((p) => p.page.waitForFunction(() => !document.querySelector<HTMLElement>('.clock')?.hidden && !!document.querySelector('.screen.game')?.checkVisibility(), null, { timeout: 60_000 })));
  await ann.page.waitForTimeout(800);

  const hunter = all.find((p) => last(p, 'round').role === 'hunter')!;
  const [a, b] = all.filter((p) => p !== hunter) as [Player, Player];
  log('hunter:', hunter.name, ' props:', a.name, b.name);
  await Promise.all([a, b].map((p) => p.page.mouse.click(640, 360)));
  const { mapId, layoutSeed } = last(a, 'round');
  const map = BUILTIN_MAPS.find((m) => m.id === mapId)!;
  const objects = activeProps(map, layoutSeed);
  nav = buildNav(createCollisionWorld({ def: map }, objects), { def: map });
  const from = self(a).move.pos;
  const further = (o: { pos: number[] }) => Math.max(flat(o.pos, from), flat(o.pos, self(b).move.pos));
  const middling = (o: { prop: string }) => { const s = getProp(map, o.prop)!.size; return Math.max(...s) < 1.6 && Math.min(...s) > 0.4; };
  const goal = objects.filter(middling).sort((p, q) => further(p) - further(q))[0]!;
  log(`both make for a ${goal.prop}, ${flat(goal.pos, from).toFixed(1)} m and ${flat(goal.pos, self(b).move.pos).toFixed(1)} m away`);
  await Promise.all([a, b].map(async (p) => {
    for (const close of [2, 1.5, 1.1]) {
      const d = await walk(p, () => goal.pos, close, 20);
      await say(p, { t: 'disguise', propIndex: goal.index });
      await p.page.waitForTimeout(400);
      if (self(p).prop) return;
      log(`${p.name} cannot copy it from ${d.toFixed(1)} m`);
    }
  }));
  check('both took the same disguise', self(a).prop === goal.prop && self(b).prop === goal.prop);
  const gap = await walk(b, () => self(a).move.pos, 0.15);
  await b.page.waitForTimeout(500);
  const size = getProp(map, goal.prop)!.size;
  /** Where the hunter sees a prop. */
  const body = (p: Player) => { const s = last(hunter, 'snap').players.find((o: any) => o.id === id(p)); return { pos: s.p, yaw: s.yaw, size }; };
  log(`they stand ${gap.toFixed(2)} m apart`);
  check('they stand in each other, and do not know it', gap < Math.min(size[0], size[2]));
  await shot(b, '1-hiding');
  const hidden = [a, b].flatMap((p) => snaps(p).filter((s) => s.players.some((o: any) => o.id !== id(p)) || s.cameras.length || s.decoys?.length));
  check(`hiding props were sent nobody else (${snaps(a).length + snaps(b).length} snapshots)`, !hidden.length && last(hunter, 'room').room.phase === 'hiding');
  check('nor was the hunter sent a prop', snaps(hunter).every((s) => s.players.every((o: any) => o.id === id(hunter))));

  await hunter.page.locator('.blindfold').waitFor({ state: 'hidden', timeout: 50_000 });
  await b.page.waitForTimeout(700);
  const seen = last(b, 'snap').players.find((o: any) => o.id === id(a));
  check('in the hunt they are sent each other', !!seen && seen.prop === goal.prop);
  check(`and stand apart (${flat(self(a).move.pos, self(b).move.pos).toFixed(2)} m)`, !overlaps(body(a), body(b)));
  await shot(b, '2-hunt');

  // b goes and becomes something else, comes back, turns to a, and copies it like any object.
  const spot = self(b).move.pos;
  for (const o of objects.filter((q) => q.prop !== goal.prop && middling(q)).sort((p, q) => flat(p.pos, spot) - flat(q.pos, spot)).slice(0, 4)) {
    if (self(b).prop !== goal.prop) break;
    await walk(b, () => o.pos, 1.8, 12);
    await say(b, { t: 'disguise', propIndex: o.index });
    await b.page.waitForTimeout(500);
  }
  const changed = self(b).prop;
  check(`one of them is now something else (${changed})`, changed !== goal.prop);
  await walk(b, () => self(a).move.pos, 2.3);
  const [me, other] = [self(b).move.pos, self(a).move.pos];
  await look(b, Math.atan2(me[0] - other[0], me[2] - other[2]), -0.25);
  await b.page.waitForTimeout(400);
  await shot(b, '3-other-prop');
  await b.page.keyboard.press('KeyE');
  await b.page.waitForTimeout(500);
  check('pointing at the other prop copies it, like an object', self(b).prop === goal.prop);
  await shot(b, '3-copied');
  check('no name was ever written for a prop', !(await written(b)).includes(a.name) && !(await written(a)).includes(b.name));

  // The host lets them see each other after all: the names come.
  await ann.page.keyboard.press('KeyH');
  const menu = ann.page.locator('dialog.host-menu');
  await menu.getByLabel('Hide props from each other').uncheck();
  await ann.page.waitForTimeout(300);
  await shot(ann, '4-menu');
  await menu.getByRole('button', { name: 'Back to the game' }).click();
  await b.page.waitForTimeout(600);
  await shot(b, '5-shown');
  check('switched off in the round, the name appears', (await written(b)).includes(a.name));
  check('but not for the hunter', !(await written(hunter)).some((n) => n === a.name || n === b.name));
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.stack : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
