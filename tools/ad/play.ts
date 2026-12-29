/**
 * Photographs real rounds for the advertisement. Two hidden browsers join a room with bots:
 * a prop who flies the game's own prop camera in front of the hunters, and a hunter.
 *
 *   npx tsx tools/ad/play.ts <map id> [seconds to hunt]     (env URL, default http://localhost:3377)
 *
 * Writes test-output/play/<map>/*.jpg. Names are made up. About a minute for each map.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { forward } from '../../shared/geometry.ts';
import { activeProps, builtinMap } from '../../shared/maps/index.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { createCollisionWorld, type CollisionWorld } from '../../shared/physics/index.ts';
import type { PlayerSnap, ServerMsg } from '../../shared/protocol.ts';
import type { ActiveProp, LoadedMap, Vec3 } from '../../shared/types.ts';
import { enterAsGuest, launchChrome } from '../chrome.ts';

const base = process.env.URL ?? 'http://localhost:3377';
const id = process.argv[2] ?? 'town';
const seconds = Number(process.argv[3] ?? 24);
const out = `test-output/play/${id}`;
mkdirSync(out, { recursive: true });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const began = Date.now();
const log = (...a: unknown[]) => console.log(id, ((Date.now() - began) / 1000).toFixed(1), ...a);

const built = builtinMap(id);
const map: LoadedMap = built ? { def: built }
  : (await parseGlbMap(new Uint8Array(readFileSync(`packs/${id}/map.glb`)), { id, name: id, glbUrl: 'x' })).map;

interface Seat { page: Page; name: string; id: string; role: string; phase: string; seed: number; players: PlayerSnap[]; cam: Vec3 | null; yaw: number; pitch: number; code: string; me: Vec3 | null }
const browser = await launchChrome();

async function seat(name: string, path = '/'): Promise<Seat> {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await context.addInitScript(`localStorage.setItem('propergander.settings.v1', JSON.stringify({ quality: 'high', fov: 75, master: 0 }));
    { const Real = WebSocket; window.WebSocket = class extends Real { constructor(...a) { super(...a); window.__ws = this; } }; }`);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const s: Seat = { page, name, id: '', role: '', phase: 'lobby', seed: 0, players: [], cam: null, yaw: 0, pitch: 0, code: '', me: null };
  page.on('pageerror', (e) => log(name, 'page error', e.message));
  page.on('websocket', (ws) => {
    ws.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const m = JSON.parse(payload) as ServerMsg;
      if (m.t === 'welcome') s.id = m.id;
      if (m.t === 'room') { s.code = m.room.code; s.phase = m.room.phase; }
      if (m.t === 'phase') s.phase = m.phase;
      if (m.t === 'round') { s.role = m.role; s.seed = m.layoutSeed; }
      if (m.t === 'error') log(name, 'refused:', m.code, m.message);
      if (m.t === 'snap') { s.players = m.players; s.me = m.players.find((p) => p.id === s.id)?.p ?? null; }
    });
    ws.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string') return;
      const m = JSON.parse(payload);
      if (m.t === 'camera') { s.cam = m.pos; s.yaw = m.yaw; s.pitch = m.pitch; }
      if (m.t === 'input' && !s.cam) { const c = m.cmds.at(-1); s.yaw = c.yaw; s.pitch = c.pitch; }
    });
  });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return s;
}
const send = (s: Seat, m: object) => s.page.evaluate((text) => (window as unknown as { __ws: WebSocket }).__ws.send(text), JSON.stringify(m));
const bare = '#ui { visibility: hidden !important }';
let n = 0;
const shot = (s: Seat, kind: string, style?: string) =>
  s.page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${kind}.jpg`, type: 'jpeg', quality: 93, ...(style && { style }) });

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Turns the view towards a point, as a mouse movement would. */
async function aim(s: Seat, from: Vec3, to: Vec3, share = 1) {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const yaw = Math.atan2(-d[0], -d[2]), pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
  const dx = -wrap(yaw - s.yaw) * share / 0.0022, dy = -(pitch - s.pitch) * share / 0.0022;
  await s.page.evaluate(([x, y]) => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: Math.round(x!), movementY: Math.round(y!) })); }, [dx, dy]);
}
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
let world: CollisionWorld;
const clear = (a: Vec3, b: Vec3) => {
  const d = dist(a, b);
  const hit = world.raycast(a, [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d], d);
  return !hit || hit.distance > d - 0.5;
};

try {
  let eye: Seat, hunter: Seat;
  eye = await seat('Velvet Ottoman');
  await eye.page.getByRole('button', { name: 'Create a private room' }).click();
  await eye.page.locator('.lobby').waitFor();
  hunter = await seat('Inspector Plum', `/?room=${eye.code}`);
  await hunter.page.locator('.lobby').waitFor();
  await send(eye, { t: 'settings', settings: { mapId: id, maxPlayers: 14, bots: 11, hunters: 5, hideSeconds: 12, huntSeconds: 120, rounds: 4 } });
  await send(eye, { t: 'prefer', role: 'prop' });
  await send(hunter, { t: 'prefer', role: 'hunter' });
  await wait(500);
  // Sides are drawn at random with a lean; draw again until each has the right one.
  for (let go = 0; go < 8; go++) {
    await send(eye, { t: 'start' });
    while (eye.phase !== 'hiding') await wait(100);
    if (eye.role === 'prop' && hunter.role === 'hunter') break;
    log('drew', eye.role, hunter.role);
    await send(eye, { t: 'matchControl', what: 'lobby', round: 1 });
    while ((eye.phase as string) !== 'lobby') await wait(100);
    await wait(1200);
  }
  log('hiding');
  const active: ActiveProp[] = activeProps(map.def, eye.seed);
  world = createCollisionWorld(map, active);
  for (const s of [eye, hunter]) {
    await s.page.locator('.focus-button').waitFor({ timeout: 30_000 }).catch(() => {});
    await s.page.locator('.focus-button').click().catch(() => log(s.name, 'no focus button'));
  }

  // Become the nearest object, then let the camera go.
  while (!eye.me) await wait(50);
  const near = [...active].sort((a, b) => dist(a.pos, eye.me!) - dist(b.pos, eye.me!)).slice(0, 6);
  for (const p of near) {
    await send(eye, { t: 'disguise', propIndex: p.index });
    await wait(300);
    if (eye.players.find((q) => q.id === eye.id)?.prop) break;
  }
  await shot(eye, 'disguised');
  await eye.page.keyboard.press('KeyX');
  await wait(500);
  log('flying', eye.cam !== null);

  const keys = new Set<string>();
  const hold = async (key: string, on: boolean) => {
    if (keys.has(key) === on) return;
    if (on) { keys.add(key); await eye.page.keyboard.down(key); } else { keys.delete(key); await eye.page.keyboard.up(key); }
  };
  /** One step of flying to `goal`; true once there. */
  async function flyTo(goal: Vec3): Promise<boolean> {
    if (!eye.cam) return false;
    const d = dist(eye.cam, goal);
    if (d < 0.6) { await hold('KeyW', false); await hold('ShiftLeft', false); return true; }
    await aim(eye, eye.cam, goal);
    await hold('ShiftLeft', d > 5);
    await hold('KeyW', true);
    return false;
  }
  /** A clear spot in front of someone, preferring a long view behind them. */
  function spotFor(p: PlayerSnap, lead: number): Vec3 | null {
    let best: Vec3 | null = null, top = -1;
    const f = forward(p.yaw, 0);
    const head: Vec3 = [p.p[0] + f[0] * lead, p.p[1] + 1.2, p.p[2] + f[2] * lead];
    for (const turn of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 0.1]) for (const r of [2.6, 3.4, 4.4]) for (const up of [0.1, 0.7]) {
      const g = forward(p.yaw + turn, 0);
      const c: Vec3 = [head[0] + g[0] * r, head[1] + up, head[2] + g[2] * r];
      if (!clear(head, c)) continue;
      const behind = world.raycast(head, [-g[0], 0.05, -g[2]], 30)?.distance ?? 30;
      const mates = eye.players.filter((q) => q.id !== p.id && dist(q.p, p.p) < 9 && ((q.p[0] - c[0]) * -g[0] + (q.p[2] - c[2]) * -g[2]) > dist(q.p, c) * 0.75).length;
      const score = behind / 6 + mates * 1.5 - Math.abs(turn) - Math.abs(r - 3.4) * 0.3;
      if (score > top) { top = score; best = c; }
    }
    return best;
  }

  const hunters = () => eye.players.filter((p) => p.role === 'hunter');
  // The hunters wait in a group: two pictures of them while the furniture scatters.
  const waiting = hunters();
  if (waiting.length) {
    const goal = spotFor(waiting[Math.floor(waiting.length / 2)]!, 0);
    if (goal) {
      const until = Date.now() + 7000;
      while (Date.now() < until && !(await flyTo(goal))) await wait(60);
      await wait(350);
      for (const h of waiting.slice(0, 2)) { await aim(eye, eye.cam!, [h.p[0], h.p[1] + 1.15, h.p[2]]); await wait(200); await shot(eye, 'squad', bare); }
    }
  }
  while (eye.phase === 'hiding') await wait(50);
  log('hunting');
  const end = Date.now() + seconds * 1000;

  const cameraman = (async () => {
    let turn = 0;
    while (Date.now() < end && eye.phase === 'hunting') {
      const list = hunters();
      if (!list.length || !eye.cam) { await wait(100); continue; }
      const who = list[turn++ % list.length]!.id;
      const until = Date.now() + 4500;
      while (Date.now() < until && Date.now() < end) {
        const p = eye.players.find((q) => q.id === who && q.role === 'hunter');
        if (!p) break;
        const body: Vec3 = [p.p[0], p.p[1] + 1.15, p.p[2]];
        const d = dist(eye.cam!, body);
        // Close enough, in front of them and unblocked: take it.
        const f = forward(p.yaw, 0);
        const ahead = ((eye.cam![0] - p.p[0]) * f[0] + (eye.cam![2] - p.p[2]) * f[2]) / d;
        if (d > 2 && d < 6 && ahead > 0.4 && clear(eye.cam!, body)) {
          await hold('KeyW', false); await hold('ShiftLeft', false);
          await aim(eye, eye.cam!, [body[0] + f[0] * 0.5, body[1], body[2] + f[2] * 0.5]);
          await wait(70);
          await shot(eye, 'hunter', bare);
          await wait(150);
          await shot(eye, 'hunter', bare);
          break;
        }
        const goal = spotFor(p, p.moving ? 2 : 0);
        if (!goal) break;
        await flyTo(goal);
        await wait(60);
      }
    }
  })();

  const stamper = (async () => {
    await wait(300);
    let i = 0;
    while (Date.now() < end && hunter.phase === 'hunting' && hunter.me) {
      const at: Vec3 = [hunter.me[0], hunter.me[1] + 1.6, hunter.me[2]];
      const seen = [
        ...hunter.players.filter((p) => p.role === 'prop' && p.prop).map((p) => ({ pos: p.p, bonus: 8 })),
        ...active.map((p) => ({ pos: p.pos, bonus: 0 })),
      ].map((t) => ({ to: [t.pos[0], t.pos[1] + 0.45, t.pos[2]] as Vec3, bonus: t.bonus })).filter((t) => dist(at, t.to) < 14 && dist(at, t.to) > 1.8 && clear(at, t.to))
        .sort((a, b) => dist(at, a.to) - a.bonus - dist(at, b.to) + b.bonus);
      const to = seen[Math.min(i % 3, seen.length - 1)]?.to;
      if (to) await aim(hunter, at, to);
      else await hunter.page.evaluate(() => { document.dispatchEvent(new MouseEvent('mousemove', { movementX: 500 })); });
      await hunter.page.keyboard.down('KeyW');
      await wait(700);
      await hunter.page.keyboard.up('KeyW');
      if (to && hunter.me && ++i % 3 === 0) {
        await aim(hunter, [hunter.me[0], hunter.me[1] + 1.6, hunter.me[2]], to);
        await hunter.page.evaluate(() => { document.dispatchEvent(new MouseEvent('mousedown', { button: 0 })); });
        await wait(90);
        await hunter.page.evaluate(() => { document.dispatchEvent(new MouseEvent('mouseup', { button: 0 })); });
        await shot(hunter, 'stamp');
      }
    }
  })();
  await Promise.all([cameraman, stamper]);
  log(`${n} pictures`);
} catch (err) {
  log('stopped:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
process.exit();
