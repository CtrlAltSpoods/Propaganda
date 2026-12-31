// Props that pin themselves and fly a camera, with keyboard and by touch, next to a hunter.
//
//   npx tsx tools/playtest-fly.ts [output folder]     (env URL, default http://localhost:3000)
//
// Four guests, two of them on touch screens, and one hunter, so that there is always
// a prop of each kind. MAP='Merriment Sands' picks one of the drawn maps. Spectators
// stay switched off, as flying must not depend on them. Saves screenshots and exits 1
// on problems. The disguise is asked for directly, because aiming is not the point here.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { BUILTIN_MAPS, activeProps } from '../shared/maps/index.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (what: string, ok: boolean) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };
const far = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

const browser = await launchChrome();

interface Player { name: string; touch: boolean; page: Page; sent: any[]; got: any[] }

async function player(name: string, touch: boolean): Promise<Player> {
  const small: BrowserContextOptions = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
  const context = await browser.newContext(touch ? small : { viewport: { width: 1280, height: 720 } });
  await context.addInitScript(`{ const W = WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); window.gameSocket = this; } }; }`);
  // Every name tag is written on a canvas when it first appears, so this tells which appeared, and when.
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
  return { name, touch, page, sent, got };
}
const shot = (p: Player, n: string) => p.page.screenshot({ path: `${out}/fly-${n}-${p.touch ? 'touch' : 'keys'}.png` });
const last = (p: Player, t: string) => p.got.filter((m) => m.t === t).at(-1);
const self = (p: Player) => last(p, 'snap').self;
const id = (p: Player): string => last(p, 'welcome').id;
const cam = (p: Player): number[] => p.sent.filter((m) => m.t === 'camera').at(-1)?.pos ?? [0, 0, 0];
const say = (p: Player, msg: object) => p.page.evaluate((text) => (window as any).gameSocket.send(text), JSON.stringify(msg));
async function hold(p: Player, key: string, ms: number) {
  await p.page.keyboard.down(key);
  await p.page.waitForTimeout(ms);
  await p.page.keyboard.up(key);
  await p.page.waitForTimeout(250);
}

/** Copies the nearest object, walking on until one is close enough. */
async function disguise(p: Player): Promise<boolean> {
  const round = last(p, 'round');
  const map = BUILTIN_MAPS.find((m) => m.id === round.mapId)!;
  const objects = activeProps(map, round.layoutSeed);
  for (let i = 0; i < 12; i++) {
    const at = self(p).move.pos;
    const near = [...objects].sort((a, b) => far(a.pos, at) - far(b.pos, at));
    for (const o of near.slice(0, 3)) {
      if (far(o.pos, at) > 3) break;
      await say(p, { t: 'disguise', propIndex: o.index });
      await p.page.waitForTimeout(350);
      if (self(p).prop) return true;
    }
    // Walk towards the nearest, with whichever key goes closest to its way.
    const [o] = near;
    const yaw = p.sent.filter((m) => m.t === 'input').at(-1).cmds.at(-1).yaw;
    const turn = Math.atan2(at[0] - o!.pos[0], at[2] - o!.pos[2]) - yaw;
    await hold(p, ['KeyW', 'KeyA', 'KeyS', 'KeyD'][((Math.round(turn / (Math.PI / 2)) % 4) + 4) % 4]!, 400);
  }
  return false;
}

try {
  const [ann, bob, tia, tom] = await Promise.all([player('Ann', false), player('Bob', false), player('Tia', true), player('Tom', true)]) as [Player, Player, Player, Player];
  const all = [ann, bob, tia, tom];
  await ann.page.getByRole('button', { name: 'Create a private room' }).click();
  await ann.page.locator('.lobby').waitFor();
  await say(ann, { t: 'settings', settings: { hunters: 1, bots: 0, hideSeconds: 30, hideProps: false } });
  if (process.env.MAP) await say(ann, { t: 'settings', settings: { mapId: BUILTIN_MAPS.find((m) => m.name === process.env.MAP)!.id } });
  const code = await ann.page.locator('strong.code').innerText();
  await Promise.all(all.slice(1).map((p) => say(p, { t: 'join', code })));
  await ann.page.getByText('4 of').waitFor();
  await ann.page.getByRole('button', { name: 'Start' }).click();
  await Promise.all(all.map((p) => p.page.waitForFunction(() => !document.querySelector<HTMLElement>('.clock')?.hidden && !!document.querySelector('.screen.game')?.checkVisibility(), null, { timeout: 60_000 })));
  await ann.page.waitForTimeout(800);

  const hunter = all.find((p) => last(p, 'round').role === 'hunter')!;
  const props = all.filter((p) => p !== hunter);
  const keys = props.find((p) => !p.touch)!, finger = props.find((p) => p.touch)!;
  log('hunter:', hunter.name, ' keyboard prop:', keys.name, ' touch prop:', finger.name);
  await keys.page.mouse.click(640, 360);
  await keys.page.keyboard.press('KeyX');
  await keys.page.waitForTimeout(300);
  check('an undisguised prop cannot fly', !self(keys).flying);
  const [a, b] = await Promise.all([disguise(keys), disguise(finger)]);
  check('both props have a disguise', a && b);

  // ---- keyboard
  await keys.page.waitForTimeout(500);
  const body = self(keys).move.pos;
  await shot(keys, '1-pinned');
  await keys.page.keyboard.press('KeyX');
  await keys.page.waitForTimeout(400);
  check('X pins the prop and frees the camera', self(keys).flying && self(keys).locked);
  await hold(keys, 'Space', 350);
  await hold(keys, 'KeyS', 700);
  check(`the camera leaves the prop (${far(cam(keys), body).toFixed(1)} m)`, far(cam(keys), body) > 4);
  check('the prop has not moved', far(self(keys).move.pos, body) < 0.05);
  check('the way back is on screen', await keys.page.locator('.flying').getByText('back to your prop').isVisible());
  await shot(keys, '2-flying');

  // ---- touch
  const at = (await finger.page.locator('.touch-pad [data-touch="fly"]').boundingBox())!;
  const tap = (x: number, y: number) => finger.page.touchscreen.tap(x, y);
  await tap(at.x + at.width / 2, at.y + at.height / 2);
  await finger.page.waitForTimeout(400);
  check('the button does the same', self(finger).flying);
  const cdp = await finger.page.context().newCDPSession(finger.page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const before = cam(finger);
  await touch('touchStart', 120, 250);
  for (let i = 1; i <= 5; i++) await touch('touchMove', 120, 250 + i * 9);
  await finger.page.waitForTimeout(700);
  await touch('touchEnd');
  await finger.page.waitForTimeout(300);
  check(`the stick flies (${far(cam(finger), before).toFixed(1)} m)`, far(cam(finger), before) > 1.5);
  await shot(finger, '2-flying');
  const covered = () => finger.page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.tp-actions .tp-btn, .flying, .status-card, .clock')].filter((e) => e.checkVisibility()).map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() }));
    return boxes.flatMap((p, i) => boxes.slice(i + 1).filter((q) => p.r.left < q.r.right && q.r.left < p.r.right && p.r.top < q.r.bottom && q.r.top < p.r.bottom).map((q) => `${p.n} / ${q.n}`));
  });
  const tidy = async (when: string) => {
    for (const [way, width, height] of [['upright', 390, 844], ['sideways', 844, 390]] as const) {
      await finger.page.setViewportSize({ width, height });
      await finger.page.waitForTimeout(300);
      await shot(finger, `${when}-${way}`);
      const over = await covered();
      check(`${when}, ${way}: nothing covers anything else${over.length ? `: ${over.join('; ')}` : ''}`, !over.length);
    }
  };
  await tidy('flying');

  // ---- who sees what
  check('nobody is sent another\'s camera while they hide', props.every((p) => p.got.filter((m) => m.t === 'snap').every((m) => m.cameras.length === 0)));
  await hunter.page.locator('.blindfold').waitFor({ state: 'hidden', timeout: 40_000 });
  await hunter.page.waitForTimeout(500);
  const seen = (p: Player) => last(p, 'snap').cameras.map((c: any) => c.id);
  check('each prop is sent the other\'s camera', seen(keys).includes(id(finger)) && seen(finger).includes(id(keys)));
  const third = props.find((p) => p !== keys && p !== finger)!;
  check('so is a prop that is not flying', seen(third).length === 2);

  // ---- the host hides the props' names
  const names = (p: Player) => p.page.evaluate(() => (window as any).written as string[]);
  const since = async (p: Player, act: () => Promise<unknown>) => {
    await p.page.evaluate(() => { (window as any).written.length = 0; });
    await act();
    await p.page.waitForTimeout(700);
    return names(p);
  };
  const setNames = async (on: boolean) => {
    await ann.page.keyboard.press('KeyH');
    await ann.page.locator('dialog.host-menu').getByLabel('Props see each other').setChecked(on);
    await ann.page.waitForTimeout(400);
    if (!on) await ann.page.screenshot({ path: `${out}/fly-names-menu.png` });
    await ann.page.locator('dialog.host-menu').getByRole('button', { name: 'Back to the game' }).click();
  };
  await shot(keys, 'names-on');
  await setNames(false);
  check('the setting reaches everyone in the middle of a round', all.every((p) => last(p, 'room').room.settings.propNames === false));
  await third.page.waitForTimeout(300);
  await shot(keys, 'names-off');
  // Whoever is drawn again gets a new tag, so the one who comes back has theirs written only if it is shown.
  const back = await since(third, () => setNames(true));
  check(`turned on again, the tags of both props come back (${back.join(', ')})`, [keys, finger].every((p) => back.includes(p.name)));
  check('a tag on a camera never went away', !back.some((n, i) => back.indexOf(n) !== i));
  const off = await since(third, () => setNames(false));
  check('and turned off, none is written', off.length === 0);
  // Tags on cameras show from close by only, so one is held in front of the prop that watches.
  const stand = self(third).move.pos, yaw = third.sent.filter((m) => m.t === 'input').at(-1).cmds.at(-1).yaw;
  const near = [stand[0] - Math.sin(yaw) * 3, stand[1] + 1.7, stand[2] - Math.cos(yaw) * 3];
  // Only a tag that appears anew is noticed, so a camera already close by goes to the far corner of the map first.
  const away = far(cam(keys), stand);
  const met = await since(third, async () => {
    for (let i = 0; i < 5; i++) {
      await say(keys, { t: 'camera', pos: [stand[0] > 0 ? -999 : 999, 999, stand[2] > 0 ? -999 : 999], yaw, pitch: 0 });
      await keys.page.waitForTimeout(60);
    }
    for (let i = 0; i < 12; i++) {
      await say(keys, { t: 'camera', pos: near, yaw, pitch: 0 });
      if (i === 9) await shot(third, 'names-off-camera');
      await keys.page.waitForTimeout(60);
    }
  });
  check(`a camera that comes near meanwhile still carries its name (${met.join(', ')}; it came from ${away.toFixed(1)} m)`, met.length > 0 && met.every((n) => n === keys.name));
  check('the hunter has never been sent a camera', hunter.got.filter((m) => m.t === 'snap').every((m) => m.cameras.length === 0));

  // ---- taunts
  const n = hunter.got.length;
  await keys.page.keyboard.press('Digit3');
  await keys.page.waitForTimeout(400);
  const taunt = hunter.got.slice(n).filter((m) => m.t === 'snap').flatMap((m) => m.events).find((e: any) => e.e === 'taunt' && e.by === id(keys));
  check('a taunt comes from the prop, not from the camera', !!taunt && far(taunt.pos, body) < 0.1 && far(taunt.pos, cam(keys)) > 4);

  // ---- back
  await keys.page.keyboard.press('KeyX');
  await keys.page.waitForTimeout(400);
  check('X comes back', !self(keys).flying && !(await keys.page.locator('.flying').isVisible()));
  await shot(keys, '3-back');
  const from = self(keys).move.pos;
  await hold(keys, 'KeyW', 500);
  await hold(keys, 'KeyS', 900);
  check('and the prop can walk again', far(self(keys).move.pos, from) > 0.3);
  const again = (await finger.page.locator('.touch-pad [data-touch="fly"]').boundingBox())!;
  await tap(again.x + again.width / 2, again.y + again.height / 2);
  await finger.page.waitForTimeout(400);
  check('so does the button', !self(finger).flying);
  await tidy('landed');
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.stack : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
