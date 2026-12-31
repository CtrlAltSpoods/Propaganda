// Plays Prop Heist in Chrome: a thief at a desktop walks to a golden egg and steals it, a hunter sees where, and a
// third player looks on from a phone, held both ways. Bots fill the room. Saves pictures and exits 1 on problems.
//
//   npx vite build && npx tsx tools/playtest-heist.ts [map id] [output folder]     (env PORT, default 3489)
//   HIDE_PROPS=0 lets the props know each other.
//
// It starts its own server. A realistic map needs its packs.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { LOOK_SPEED } from '../client/game/camera.ts';
import { buildNav } from '../server/game/bots.ts';
import { createMapStore } from '../server/maps/store.ts';
import { activeProps } from '../shared/maps/index.ts';
import type { HeistView } from '../shared/modes/heist.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import type { Vec3 } from '../shared/types.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const mapId = process.argv[2] ?? 'town';
const out = resolve(process.argv[3] ?? 'test-output');
mkdirSync(out, { recursive: true });
const port = process.env.PORT ?? '3489';
const base = `http://localhost:${port}`;
const root = fileURLToPath(new URL('..', import.meta.url));
const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (what: string, ok: boolean) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };

const data = mkdtempSync(join(tmpdir(), 'propergander-heist-'));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: port, DATA_DIR: data, PUBLIC_URL: base },
});
process.on('exit', () => server.kill());
for (let i = 0; !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) {
  if (i > 150) throw new Error('The server did not start.');
  await new Promise((r) => setTimeout(r, 200));
}
const store = await createMapStore({ dir: join(data, 'none'), log: { info() {}, warn() {}, error() {} }, packsDir: join(root, 'packs') });
const map = await store.get(mapId);
if (!map) throw new Error(`There is no map ${mapId} here.`);

interface Player { name: string; page: Page; id: string; role: string; phase: string; seed: number; at: Vec3; yaw: number; view: HeistView | null; kinds: string[]; result: Extract<ServerMsg, { t: 'roundEnd' }> | null }
const browser = await launchChrome();

async function enter(name: string, wants: 'prop' | 'hunter', path = '/', phone = false): Promise<Player> {
  const context = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const p: Player = { name, page, id: '', role: '', phase: '', seed: 0, at: [0, 0, 0], yaw: 0, view: null, kinds: [], result: null };
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`${name}: ${m.text()}`); });
  await context.routeWebSocket(/\/ws$/, (ws) => {
    const up = ws.connectToServer();
    let asked = false;
    up.onMessage((text) => {
      const msg = JSON.parse(String(text)) as ServerMsg;
      if (msg.t === 'welcome') p.id = msg.id;
      if (msg.t === 'room' && !asked) { asked = true; up.send(JSON.stringify({ t: 'prefer', role: wants })); }
      if (msg.t === 'round') { p.role = msg.role; p.seed = msg.layoutSeed; }
      if (msg.t === 'phase') p.phase = msg.phase;
      if (msg.t === 'roundEnd') p.result = msg;
      if (msg.t === 'snap') {
        if (msg.self) p.at = msg.self.move.pos;
        if (msg.mode !== undefined) p.view = msg.mode as HeistView | null;
        for (const e of msg.events) if (e.e === 'mode') p.kinds.push(e.kind);
      }
      ws.send(String(text));
    });
    ws.onMessage((text) => {
      const msg = JSON.parse(String(text)) as { t: string; settings?: object; cmds?: { yaw: number }[] };
      if (msg.t === 'create') msg.settings = { ...msg.settings, mapId, hideSeconds: 10, huntSeconds: 90, bots: 2, hunters: 1, rounds: 1, isPublic: false, hideProps: process.env.HIDE_PROPS !== '0' };
      if (msg.t === 'input' && msg.cmds?.length) p.yaw = msg.cmds.at(-1)!.yaw;
      up.send(JSON.stringify(msg));
    });
  });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page, phone ? 'tap' : 'click');
  return p;
}
const shot = (p: Player, what: string) => p.page.screenshot({ path: `${out}/heist-${mapId}-${p.name}-${what}.png` });

try {
  let thief!: Player, hunter!: Player, phone!: Player;
  for (let go = 0; ; go++) {
    if (go === 6) throw new Error('the sides never fell as asked');
    hunter = await enter('Hana', 'hunter');
    await hunter.page.getByRole('button', { name: 'Create a private room' }).click();
    await hunter.page.locator('.lobby').waitFor();
    const code = await hunter.page.locator('strong.code').innerText();
    [thief, phone] = await Promise.all([enter('Theo', 'prop', `/?room=${code}`), enter('Phil', 'prop', `/?room=${code}`, true)]);
    await phone.page.locator('.lobby').waitFor();
    await hunter.page.getByLabel('Game mode').first().selectOption('heist');
    await hunter.page.waitForTimeout(900);
    if (go === 0) await shot(hunter, 'lobby');
    check('the lobby hides the rule the mode decides', !(await hunter.page.getByText('Caught props become hunters').first().isVisible()));
    await hunter.page.getByRole('button', { name: 'Start' }).click();
    while (!hunter.phase || hunter.phase === 'lobby' || hunter.phase === 'loading') await hunter.page.waitForTimeout(200);
    if (hunter.role === 'hunter') break;
    await Promise.all([hunter, thief, phone].map((p) => p.page.context().close()));
  }
  await Promise.all([thief, hunter].map((p) => p.page.locator('.focus-button').click()));
  await thief.page.waitForTimeout(1500);
  await shot(thief, '1-hiding');
  check('hiding says how many eggs there are to steal', /golden eggs/.test(await thief.page.locator('.mode-note').innerText()));
  while (thief.phase !== 'hunting') await thief.page.waitForTimeout(200);
  await thief.page.waitForTimeout(700);
  await Promise.all([shot(thief, '2-markers'), shot(hunter, '2-hunt'), shot(phone, '2-phone')]);
  check('the thief sees a marker for every egg', await thief.page.locator('.heist-mark').count() === thief.view!.eggs.length && thief.view!.eggs.length >= 3);
  check('the hunter sees none', await hunter.page.locator('.heist-mark').count() === 0);
  await phone.page.setViewportSize({ width: 390, height: 844 });
  await phone.page.waitForTimeout(600);
  await shot(phone, '3-phone-upright');

  // To the egg, by the way a bot would take, with the keyboard and the mouse.
  const world = createCollisionWorld(map, activeProps(map.def, thief.seed));
  const nav = buildNav(world, map);
  const { page } = thief;
  let stolen = false, pictured = false;
  const until = Date.now() + 50_000;
  while (Date.now() < until && !stolen && thief.phase === 'hunting') {
    const eggs = [...(thief.view?.eggs ?? [])].sort((a, b) => Math.hypot(a.p[0] - thief.at[0], a.p[2] - thief.at[2]) - Math.hypot(b.p[0] - thief.at[0], b.p[2] - thief.at[2]));
    const egg = eggs[0];
    if (!egg) { await page.waitForTimeout(200); continue; }
    const way = nav.path(thief.at, egg.p) ?? [egg.p];
    const next = way.find((q) => Math.hypot(q[0] - thief.at[0], q[2] - thief.at[2]) > 0.6) ?? egg.p;
    const left = Math.hypot(egg.p[0] - thief.at[0], egg.p[2] - thief.at[2]);
    let turn = Math.atan2(-(next[0] - thief.at[0]), -(next[2] - thief.at[2])) - thief.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (left < 1) {
      await page.keyboard.up('KeyW');
      if (egg.mine && !pictured && await page.locator('.heist-bar').isVisible()) { pictured = true; await page.waitForTimeout(900); await shot(thief, '4-stealing'); }
    } else {
      // The real pointer would run into the edge of the window.
      await page.evaluate((dx) => document.body.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, bubbles: true })), Math.round(-turn / LOOK_SPEED));
      if (Math.abs(turn) < 0.7) await page.keyboard.down('KeyW');
      else await page.keyboard.up('KeyW');
    }
    await page.waitForTimeout(80);
    stolen = thief.kinds.includes('yours');
  }
  await page.keyboard.up('KeyW');
  world.dispose();
  check('the thief walked to an egg and stole it', stolen);
  check('the theft was shown while it went on', pictured);
  await page.waitForTimeout(300);
  await Promise.all([shot(thief, '5-stolen'), shot(hunter, '5-alarm')]);
  check('the hunter is shown where', await hunter.page.locator('.heist-mark.theft').isVisible());
  while (!thief.result) await page.waitForTimeout(300);
  await page.waitForTimeout(900);
  await Promise.all([shot(thief, '6-result'), shot(phone, '6-result')]);
  log(`result: ${JSON.stringify(thief.result)}`);
  check('the result is worded by the mode', !!thief.result.headline);
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'all good');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
server.kill();
process.exit(issues.length ? 1 : 0);
