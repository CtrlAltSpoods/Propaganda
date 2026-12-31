// Checks in Chrome that bait cannot be seen. Bait is an ordinary object that hunters are told is a
// hiding player (see server/game/room.ts), so the page draws it twice in the same place. This makes
// every object near the hunter bait at once, far more than the server ever does, and compares
// pictures taken with and without it. As a control it then moves the bait a little, which must show.
//
//   npx vite build && npx tsx tools/playtest-bait.ts [map id] [output folder]     (env PORT, default 3487)
//
// It starts its own server. A realistic map needs its packs. Exits 1 when bait changes the picture.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { baitable } from '../server/game/room.ts';
import { createMapStore } from '../server/maps/store.ts';
import { activeProps } from '../shared/maps/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { PlayerSnap, ServerMsg } from '../shared/protocol.ts';
import type { ActiveProp, LoadedMap, Vec3 } from '../shared/types.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const mapId = process.argv[2] ?? 'print_works';
const out = resolve(process.argv[3] ?? 'test-output');
mkdirSync(out, { recursive: true });
const port = process.env.PORT ?? '3487';
const base = `http://localhost:${port}`;
const root = fileURLToPath(new URL('..', import.meta.url));
const quiet = { info() {}, warn() {}, error() {} };

const data = mkdtempSync(join(tmpdir(), 'propergander-bait-'));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: port, DATA_DIR: data, PUBLIC_URL: base },
});
/** What the server's cheat checks wrote in its log. */
const noticed: string[] = [];
server.stdout!.on('data', (chunk: Buffer) => {
  for (const line of String(chunk).split('\n')) if (/Cheat checks|caught cheating/.test(line)) noticed.push(line.trim());
});
process.on('exit', () => server.kill());
for (let i = 0; !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) {
  if (i > 150) throw new Error('The server did not start.');
  await new Promise((r) => setTimeout(r, 200));
}
const maps = await createMapStore({ dir: join(data, 'none'), log: quiet, packsDir: join(root, 'packs') });
const map: LoadedMap | null = await maps.get(mapId);
if (!map) throw new Error(`There is no map ${mapId} here.`);

const issues: string[] = [];
const began = Date.now();
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

let selfId = '', role = '', phase = '';
let active: ActiveProp[] = [];
let at: Vec3 = [0, 0, 0];
let mode: 'none' | 'bait' | 'moved' = 'none';
let baits: PlayerSnap[] = [];
let reports = 0, shots = 0;

const browser = await launchChrome();
async function hunter(): Promise<Page> {
  for (let go = 0; go < 12; go++) {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
    await context.routeWebSocket(/\/ws$/, (ws) => {
      const up = ws.connectToServer();
      up.onMessage((text) => {
        const msg = JSON.parse(String(text)) as ServerMsg;
        if (msg.t === 'welcome') selfId = msg.id;
        if (msg.t === 'room' && msg.room.phase === 'lobby' && !role) up.send(JSON.stringify({ t: 'prefer', role: 'hunter' }));
        if (msg.t === 'round') {
          role = msg.role;
          active = activeProps(map!.def, msg.layoutSeed);
        }
        if (msg.t === 'phase') phase = msg.phase;
        if (msg.t === 'snap') {
          if (msg.self) at = msg.self.move.pos;
          // Nothing else may move in the picture.
          msg.players = msg.players.filter((p) => p.id === selfId);
          msg.decoys = [];
          msg.events = [];
          if (mode !== 'none') msg.players.push(...baits.map((b) => (mode === 'moved' ? { ...b, p: [b.p[0] + 0.25, b.p[1], b.p[2]] as Vec3 } : b)));
        }
        ws.send(JSON.stringify(msg));
      });
      ws.onMessage((text) => {
        const msg = JSON.parse(String(text)) as { t: string; settings?: object };
        if (msg.t === 'tampered') return void reports++;
        if (msg.t === 'shoot') shots++;
        if (msg.t === 'create') msg.settings = { ...msg.settings, mapId, hideSeconds: 10, huntSeconds: 120, bots: 1, hunters: 1, rounds: 1, isPublic: false };
        up.send(JSON.stringify(msg));
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.on('pageerror', (e) => issues.push(e.message));
    role = '';
    await page.goto(base);
    await page.getByLabel('Your name').fill('Eve');
    await enterAsGuest(page);
    await page.getByRole('button', { name: 'Create a private room' }).click();
    await page.locator('.lobby').waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.locator('.focus-button').waitFor({ timeout: 240_000 });
    if (role === 'hunter') return page;
    await context.close();
  }
  throw new Error('never became a hunter');
}

/** How many pixels differ between two pictures by more than a shade. */
async function differ(a: Buffer, b: Buffer): Promise<number> {
  const [x, y] = await Promise.all([a, b].map((p) => sharp(p).removeAlpha().raw().toBuffer()));
  let n = 0;
  for (let i = 0; i < x!.length; i += 3) {
    if (Math.abs(x![i]! - y![i]!) > 6 || Math.abs(x![i + 1]! - y![i + 1]!) > 6 || Math.abs(x![i + 2]! - y![i + 2]!) > 6) n++;
  }
  return n;
}

try {
  const page = await hunter();
  await page.locator('.focus-button').click();
  while (phase !== 'hunting') await page.waitForTimeout(250);
  await page.waitForTimeout(1500);
  // The clock and the rest of the interface change by themselves.
  await page.addStyleTag({ content: '#ui { visibility: hidden !important; }' });
  let x = 640, shown = 0, worst = 0;
  for (let view = 0; view < 8; view++) {
    if (view) {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(view % 2 ? 1500 : 300);
      await page.keyboard.up('KeyW');
      x = x > 900 ? 300 : x + 330;
      await page.mouse.move(x, 360, { steps: 6 });
      await page.waitForTimeout(900);
    }
    // The same objects the server may choose from.
    const near = active.filter((a) => baitable(getProp(map, a.prop), a) && Math.hypot(a.pos[0] - at[0], a.pos[1] - at[1], a.pos[2] - at[2]) < 40);
    baits = near.map((a, i) => ({
      id: `g_bait${view}x${i}`, p: [r3(a.pos[0]), r3(a.pos[1]), r3(a.pos[2])], yaw: r3(a.yaw), pitch: -0.2, prop: a.prop, role: 'prop', moving: false, grounded: true,
    }));
    const take = async (m: typeof mode, name: string) => {
      mode = m;
      await page.waitForTimeout(700);
      const png = await page.screenshot({ path: `${out}/bait-${mapId}-${view}-${name}.png` });
      return png;
    };
    const plain = await take('none', 'plain');
    const again = await take('none', 'again');
    const withBait = await take('bait', 'bait');
    const moved = await take('moved', 'moved');
    await take('none', 'after');
    const noise = await differ(plain, again), bait = await differ(again, withBait), control = await differ(again, moved);
    log(`view ${view}: ${near.length} baits near. Pixels that differ: ${noise} between two plain pictures, ${bait} with bait, ${control} with the bait moved 25 cm`);
    if (control > noise * 2 + 200) shown++;
    worst = Math.max(worst, bait - noise);
    if (bait > noise * 2 + 60) issues.push(`view ${view}: bait changed ${bait} pixels, against ${noise} without it`);
  }
  if (!shown) issues.push('the control never showed, so no bait was in view and nothing is proven');
  if (reports) log(`the page reported its covers ${reports} times, which was not passed on`);
  log(`bait was in view in ${shown} of 8 views; at worst it changed ${worst} pixels more than nothing did`);

  // Then an honest player at their wildest: firing all the while, turning in sweeps, flicks and single jumps.
  await page.mouse.down();
  for (const until = Date.now() + 40_000; Date.now() < until && phase === 'hunting';) {
    const far = (30 + Math.random() * 500) * (x > 640 ? -1 : 1);
    x = Math.min(1250, Math.max(30, x + far));
    await page.mouse.move(x, 340 + Math.random() * 40, { steps: 1 + Math.floor(Math.random() * 12) });
    await page.waitForTimeout(20 + Math.random() * 130);
  }
  await page.mouse.up();
  while (phase === 'hunting') await page.waitForTimeout(250);
  await page.waitForTimeout(1500);
  log(`fired ${shots} shots while turning; the server's cheat checks noticed ${noticed.length ? 'this:' : 'nothing'}`);
  for (const line of noticed) issues.push(`the server suspected an honest page: ${line}`);
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'all good');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
server.kill();
process.exit(issues.length ? 1 : 0);
