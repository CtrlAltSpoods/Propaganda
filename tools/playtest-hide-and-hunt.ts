// Plays a round of Hide and Hunt in Chrome: three players who all hide and then all hunt.
//
//   npx tsx tools/playtest-hide-and-hunt.ts [output folder]     (env URL, default http://localhost:3000)
//
// Ann and Bob each become an object, Cat does not choose one and is on a touch screen. In the hunt Ann stamps her own prop, which
// must do nothing, stands by it until it taunts, has it taunt herself, and finds Bob's. Bob then finds
// hers, which leaves Cat's the last one standing. Saves screenshots and exits 1 on problems.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { buildNav } from '../server/game/bots.ts';
import { EYE_HEIGHT } from '../shared/constants.ts';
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

async function player(name: string, touch = false): Promise<Player> {
  const context = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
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
  await enterAsGuest(page, touch ? 'tap' : 'click');
  await page.locator('.home').waitFor();
  return { name, page, sent, got };
}
const shot = (p: Player, n: string) => p.page.screenshot({ path: `${out}/hunt-${n}-${p.name}.png` });
const last = (p: Player, t: string) => p.got.filter((m) => m.t === t).at(-1);
const snaps = (p: Player): any[] => p.got.filter((m) => m.t === 'snap');
const self = (p: Player) => snaps(p).filter((s) => s.self).at(-1).self;
const mode = (p: Player) => snaps(p).filter((s) => s.mode !== undefined).at(-1)?.mode;
const events = (p: Player, from = 0): any[] => snaps(p).slice(from).flatMap((s) => s.events);
const id = (p: Player): string => last(p, 'welcome').id;
const say = (p: Player, msg: object) => p.page.evaluate((text) => (window as any).gameSocket.send(text), JSON.stringify(msg));
const written = (p: Player) => p.page.evaluate(() => (window as any).written as string[]);
const view = (p: Player) => p.sent.filter((m) => m.t === 'input').at(-1).cmds.at(-1) as { yaw: number; pitch: number };
const tagged = (texts: string[]) => texts.some((t) => /your prop/i.test(t));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const hudText = (p: Player) => p.page.locator('.screen.game').innerText();

async function look(p: Player, yaw: number, pitch: number) {
  for (let i = 0; i < 30; i++) {
    const v = view(p);
    const dx = wrap(v.yaw - yaw), dy = v.pitch - pitch;
    if (Math.abs(dx) < 0.008 && Math.abs(dy) < 0.008) return;
    const step = (d: number) => Math.max(-150, Math.min(150, Math.round(d * 350)));
    await p.page.evaluate(([x, y]) => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })); }, [step(dx), step(dy)]);
    await p.page.waitForTimeout(70);
  }
}
let nav: ReturnType<typeof buildNav>;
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
  const [ann, bob, cat] = await Promise.all(['Ann', 'Bob', 'Cat'].map((name) => player(name, name === 'Cat'))) as [Player, Player, Player];
  const all = [ann, bob, cat];
  await ann.page.getByRole('button', { name: 'Create a private room' }).click();
  const lobby = ann.page.locator('.lobby');
  await lobby.waitFor();
  await lobby.getByLabel('Game mode').selectOption({ label: 'Hide and Hunt' });
  await ann.page.waitForTimeout(400);
  check('the lobby says what the mode is', (await lobby.innerText()).includes('The last prop standing wins'));
  check('and the number of hunters is no choice', !(await lobby.getByLabel('Hunters').isEnabled().catch(() => false)));
  await shot(ann, '0-lobby');
  await say(ann, { t: 'settings', settings: { bots: 0, hideSeconds: 60, huntSeconds: 240, rounds: 1, mapId: BUILTIN_MAPS.find((m) => m.name === (process.env.MAP ?? 'Merriment Sands'))!.id } });
  const code = await ann.page.locator('strong.code').innerText();
  await Promise.all([bob, cat].map((p) => say(p, { t: 'join', code })));
  await ann.page.getByText('3 of').waitFor();
  await ann.page.getByRole('button', { name: 'Start' }).click();
  await Promise.all(all.map((p) => p.page.waitForFunction(() => !document.querySelector<HTMLElement>('.clock')?.hidden && !!document.querySelector('.screen.game')?.checkVisibility(), null, { timeout: 60_000 })));
  await ann.page.waitForTimeout(800);
  await Promise.all([ann, bob].map((p) => p.page.mouse.click(640, 360)));

  check('everyone hides', all.every((p) => last(p, 'round').role === 'prop'));
  check('nobody is blindfolded', !(await Promise.all(all.map((p) => p.page.locator('.blindfold').isVisible()))).some(Boolean));
  const { mapId, layoutSeed } = last(ann, 'round');
  const map = BUILTIN_MAPS.find((m) => m.id === mapId)!;
  const objects = activeProps(map, layoutSeed);
  const sizeOf = (prop: string) => getProp({ def: map }, prop)!.size;
  nav = buildNav(createCollisionWorld({ def: map }, objects), { def: map });
  const middling = (o: { prop: string }) => { const s = sizeOf(o.prop); return Math.max(...s) < 1.6 && Math.min(...s) > 0.5; };
  const from = self(ann).move.pos;
  const near = objects.filter(middling).sort((p, q) => flat(p.pos, from) - flat(q.pos, from));
  const goals = [near[0]!, near.find((o) => flat(o.pos, near[0]!.pos) > 5)!];
  await Promise.all([ann, bob].map(async (p, i) => {
    for (const close of [2, 1.5, 1.1, 0.9, 1.3]) {
      await walk(p, () => goals[i]!.pos, close, 20);
      await say(p, { t: 'disguise', propIndex: goals[i]!.index });
      await p.page.waitForTimeout(400);
      if (self(p).prop) break;
    }
    // A few steps off, so that the prop does not stand in the object it copies.
    await p.page.keyboard.down('KeyS');
    await p.page.waitForTimeout(900);
    await p.page.keyboard.up('KeyS');
  }));
  check('Ann and Bob took a disguise, Cat none', !!self(ann).prop && !!self(bob).prop && !self(cat).prop);
  check('the page says the prop stays', (await hudText(ann)).includes('Everyone is hiding'));
  await shot(ann, '1-hiding');
  check('hiding players were sent nobody else', all.every((p) => snaps(p).every((s) => s.players.every((o: any) => o.id === id(p)))));

  await ann.page.waitForFunction(() => document.querySelector('.screen.game')?.textContent?.includes('standing'), null, { timeout: 60_000 });
  await ann.page.waitForTimeout(1200);
  check('everyone hunts', all.every((p) => last(p, 'snap').players.find((o: any) => o.id === id(p))?.role === 'hunter'));
  const mine = all.map((p) => mode(p)?.mine as string);
  check('each has a prop standing, under a name of its own', new Set(mine.filter(Boolean)).size === 3 && all.every((p) => mode(p).standing === 3));
  const statue = (owner: Player, seenBy: Player) => last(seenBy, 'snap').players.find((o: any) => o.id === mine[all.indexOf(owner)]);
  check('Ann\'s and Bob\'s stand as what they became, Cat\'s as something near', statue(ann, bob)?.prop === self(ann).prop || statue(ann, bob)?.prop === goals[0]!.prop);
  log(`statues: ${all.map((p) => statue(p, p === ann ? bob : ann)?.prop).join(', ')}`);
  check('nobody is told whose is whose', all.every((p) => mode(p).owners === undefined && !JSON.stringify(snaps(p).at(-1).players.filter((o: any) => o.role === 'prop')).includes(id(all[(all.indexOf(p) + 1) % 3]!))));
  await shot(ann, '2-hunt');
  check('the page counts the props', /3\s*props standing/.test(await hudText(ann)));

  // Cat, by touch.
  await shot(cat, '2-touch-before');
  const button = cat.page.locator('.touch-pad [data-touch="taunt"]');
  check('on a touch screen a hunter has the taunt button', await button.isVisible());
  const before = snaps(ann).length;
  await button.tap();
  await cat.page.locator('.tp-taunts [data-taunt="2"]').tap();
  await cat.page.waitForTimeout(600);
  await shot(cat, '2-touch');
  check('which has their prop taunt', cat.sent.some((m) => m.t === 'mode' && m.kind === 'taunt' && m.n === 2) && events(ann, before).some((e) => e.e === 'taunt' && e.by === id(cat) && e.id === 2));

  /** The same until the statue is gone: something may stand in the way of the first try. */
  const find = async (p: Player, s: any) => {
    for (const close of [2.6, 2, 1.5, 3.5]) {
      await stamp(p, s, close);
      if (!last(p, 'snap').players.some((o: any) => o.id === s.id) || last(p, 'roundEnd')) return;
      log(`${p.name} missed from ${close} m`);
    }
  };
  /** Walks up to a statue, looks at its middle and presses the button. */
  const stamp = async (p: Player, s: any, close = 2.6) => {
    await walk(p, () => s.p, close);
    const at = self(p).move.pos, h = sizeOf(s.prop)[1];
    await look(p, Math.atan2(at[0] - s.p[0], at[2] - s.p[2]), Math.atan2(s.p[1] + h / 2 - at[1] - EYE_HEIGHT, flat(at, s.p)));
    await p.page.waitForTimeout(300);
    await p.page.mouse.down();
    await p.page.waitForTimeout(90);
    await p.page.mouse.up();
    await p.page.waitForTimeout(700);
  };

  // Ann and her own prop.
  let mark = snaps(ann).length;
  const bobMark = snaps(bob).length;
  const own = statue(ann, bob);
  await stamp(ann, own);
  await shot(ann, '3-own-prop');
  check('a stamp at your own prop is not fired', !events(ann, mark).some((e) => e.e === 'shot') && !events(bob, bobMark).some((e) => e.e === 'shot'));
  check('and the page says it is yours', events(ann, mark).some((e) => e.e === 'mode' && e.kind === 'own') && self(ann).hp === 100);
  check('her prop carries a tag for her, and no other prop has a name', tagged(await written(ann)) && !(await written(ann)).some((t) => /someone|prop$/i.test(t) && !/your prop/i.test(t)));
  // Walking into it: it is in the way, and the page agrees with the server about where she stands.
  await look(ann, Math.atan2(self(ann).move.pos[0] - own.p[0], self(ann).move.pos[2] - own.p[2]), 0);
  await ann.page.keyboard.down('KeyW');
  await ann.page.waitForTimeout(1500);
  await ann.page.keyboard.up('KeyW');
  await ann.page.waitForTimeout(300);
  const size = sizeOf(own.prop);
  check(`her prop is in the way (${flat(self(ann).move.pos, own.p).toFixed(2)} m from its middle)`, flat(self(ann).move.pos, own.p) > Math.min(size[0], size[2]) / 2);
  mark = snaps(bob).length;
  await ann.page.waitForTimeout(6500);
  check('the page warns her to move away', (await hudText(ann)).includes('Move away from your prop'));
  check('and her prop taunts while she stays', events(bob, mark).some((e) => e.e === 'taunt' && e.forced && flat(e.pos, own.p) < 0.1));
  await shot(ann, '4-lurking');

  // Away from it, she has it taunt herself.
  // Somewhere on her side of it: the paths know the furniture, not the props left among it.
  const here = self(ann).move.pos;
  const behind = (o: { pos: number[] }) => (o.pos[0]! - here[0]) * (own.p[0] - here[0]) + (o.pos[2]! - here[2]) * (own.p[2] - here[2]) < 0;
  const far = objects.filter((o) => flat(o.pos, own.p) > 9 && behind(o)).sort((p, q) => flat(p.pos, own.p) - flat(q.pos, own.p))[0]!;
  await ann.page.keyboard.down('KeyS');
  await ann.page.waitForTimeout(900);
  await ann.page.keyboard.up('KeyS');
  await walk(ann, () => far.pos, 2.5);
  log(`Ann is ${flat(self(ann).move.pos, own.p).toFixed(1)} m from her prop`);
  await ann.page.waitForTimeout(6500);
  mark = snaps(bob).length;
  await ann.page.keyboard.press('KeyT');
  await ann.page.waitForTimeout(500);
  check('the taunt key has her prop taunt', ann.sent.some((m) => m.t === 'mode' && m.kind === 'taunt') && events(bob, mark).some((e) => e.e === 'taunt' && !e.forced && flat(e.pos, own.p) < 0.1));

  // Ann finds Bob's.
  mark = snaps(bob).length;
  await find(ann, statue(bob, ann));
  check('one stamp finds Bob\'s prop', events(bob, mark).some((e) => e.e === 'caught' && e.victim === id(bob) && e.by === id(ann)) && mode(bob).found && mode(cat).standing === 2);
  check('Bob goes on hunting', self(bob).hp === 100 && (await hudText(bob)).includes('Your prop was found'));
  await bob.page.waitForTimeout(300);
  await shot(bob, '5-found');

  // Bob finds Ann's, and Cat's is the last.
  await find(bob, own);
  await cat.page.waitForTimeout(1000);
  const end = last(cat, 'roundEnd');
  check('the last prop standing wins', end?.reason === 'mode' && end.winners?.join() === id(cat) && end.headline === 'Cat wins');
  await shot(cat, '6-won');
  await shot(ann, '6-lost');
  check('the page says who won', (await hudText(cat)).includes('Cat wins'));
  check('nobody was thrown out', all.every((p) => !last(p, 'left') && !last(p, 'cheater')));
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.stack : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
