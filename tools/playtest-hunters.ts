// Plays a round in which eight hunters wear every model, and takes pictures of them and of the
// first-person hands. Build the client first; a realistic map needs its packs.
//
//   npx vite build && npx tsx tools/playtest-hunters.ts [map id] [output folder] [swap]     (env PORT, default 3473)
//
// It starts its own server. Two computers and two pretend phones each wear one model; "swap" gives
// them others. Four players without a screen wear the rest, and line up in front of each screen in
// turn. Exits 1 when a page reports an error or a warning. Takes about a minute.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import WebSocket from 'ws';
import { createSigner } from '../server/auth/session.ts';
import { PROTOCOL_VERSION, type ClientMsg, type PlayerSnap, type ServerMsg } from '../shared/protocol.ts';
import { launchChrome } from './chrome.ts';

const mapId = process.argv[2] ?? 'hotel';
const out = resolve(process.argv[3] ?? 'test-output');
const swap = process.argv[4] === 'swap';
mkdirSync(out, { recursive: true });
const port = process.env.PORT ?? '3473';
const base = `http://localhost:${port}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const screens = swap
  ? [{ worn: 'robot', phone: false }, { worn: 'gander', phone: false }, { worn: 'police', phone: true }, { worn: 'gorilla', phone: true }]
  : [{ worn: 'gorilla', phone: false }, { worn: 'police', phone: false }, { worn: 'gander', phone: true }, { worn: 'knight', phone: true }];
const others = swap ? ['inspector', 'gorilla', 'police', 'knight'] : ['inspector', 'gander', 'robot', 'knight'];
const worn = [...screens.map((s) => s.worn), ...others, 'inspector'];
const PROP = worn.length - 1;

const data = mkdtempSync(join(tmpdir(), 'propergander-hunters-'));
const secret = 'only-for-this-playtest'.repeat(2);
writeFileSync(join(data, 'levels.json'), JSON.stringify({
  version: 1, players: Object.fromEntries(worn.map((hunter, i) => [`d_${i}`, { xp: 20_000, hunter, day: 0, bots: 0 }])),
}));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, PORT: port, DATA_DIR: data, PUBLIC_URL: base, SESSION_SECRET: secret },
});
process.on('exit', () => server.kill());
for (let i = 0; !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) {
  if (i > 150) throw new Error('The server did not start.');
  await wait(200);
}
const cookie = (i: number) => createSigner(secret).sign('session', {
  sid: `s${i}`, identity: { id: `d_${i}`, name: `${worn[i]} ${i}`, avatarUrl: null, kind: 'discord' }, issued: Date.now(),
}, 3600);

const issues: string[] = [];
let code = '', phase = 'lobby', round = 0;
const roles = new Map<string, string>();
/** Where everybody is, as the screenless hunters are told. */
const seen = new Map<string, PlayerSnap>();

// ---- players without a screen
interface Walker { say(m: ClientMsg): void; id: string; seq: number; goal: { x: number; z: number; look: [number, number] } | null }
async function walker(i: number): Promise<Walker> {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { headers: { cookie: `propergander=${cookie(i)}`, origin: base } });
  const w: Walker = { id: `d_${i}`, seq: 0, goal: null, say: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (raw: Buffer, binary) => {
    if (binary) return;
    const m = JSON.parse(raw.toString()) as ServerMsg;
    if (m.t === 'room') { code = m.room.code; phase = m.room.phase; }
    if (m.t === 'phase') phase = m.phase;
    if (m.t === 'round') { round = m.round; roles.set(w.id, m.role); w.say({ t: 'loaded', round }); }
    if (m.t === 'snap' && i !== PROP) for (const p of m.players) { seen.set(p.id, p); roles.set(p.id, p.role); }
    if (m.t === 'error') issues.push(`${w.id}: ${m.message}`);
  });
  await new Promise<void>((ok, bad) => { ws.once('open', () => ok()); ws.once('error', bad); });
  w.say({ t: 'hello', v: PROTOCOL_VERSION });
  return w;
}
const walkers: Walker[] = [];
const steps = setInterval(() => {
  if (phase !== 'hunting') return;
  for (const w of walkers) {
    const me = seen.get(w.id);
    if (!w.goal || !me) continue;
    const dx = w.goal.x - me.p[0], dz = w.goal.z - me.p[2], far = Math.hypot(dx, dz) > 0.2;
    const [x, z] = far ? [dx, dz] : [w.goal.look[0] - me.p[0], w.goal.look[1] - me.p[2]];
    const yaw = Math.atan2(-x, -z);
    w.say({ t: 'input', cmds: [0, 1, 2].map(() => ({ seq: ++w.seq, mx: 0, mz: far ? 1 : 0, yaw, pitch: 0, buttons: 0 })) });
  }
}, 50);
/** Sends the walkers to a row in front of somebody. */
function lineUp(id: string, distance: number): void {
  const at = seen.get(id);
  if (!at) return void issues.push(`nobody saw ${id}`);
  const ahead = [-Math.sin(at.yaw), -Math.cos(at.yaw)] as const;
  walkers.filter((w) => w.id !== `d_${PROP}`).forEach((w, i) => {
    const side = (i - 1.5) * 0.85;
    w.goal = { x: at.p[0] + ahead[0] * distance - ahead[1] * side, z: at.p[2] + ahead[1] * distance + ahead[0] * side, look: [at.p[0], at.p[2]] };
  });
}

// ---- players with one
const browser = await launchChrome();
async function screen(i: number): Promise<Page> {
  const { phone } = screens[i]!;
  const context = await browser.newContext(phone
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 720 } });
  await context.addCookies([{ name: 'propergander', value: cookie(i), url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(`${worn[i]}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') issues.push(`${worn[i]} ${m.type()}: ${m.text()}`); });
  page.on('response', (r) => { if (r.url().includes('/packs/hunters/')) console.log(worn[i], phone ? 'phone' : 'computer', 'fetched', new URL(r.url()).pathname, r.status()); });
  await page.goto(`${base}/?room=${code}`);
  await page.locator('.lobby .code').waitFor();
  return page;
}

try {
  walkers.push(await walker(4));
  walkers[0]!.say({ t: 'create', settings: { mapId, bots: 0, hunters: 8, maxPlayers: 12, hideSeconds: 10, huntSeconds: 90, rounds: 1 } });
  while (!code) await wait(50);
  for (const i of [5, 6, 7, PROP]) { const w = await walker(i); w.say({ t: 'join', code }); walkers.push(w); }
  const pages = await Promise.all(screens.map((_, i) => screen(i)));
  // A preference makes a side likely, not certain, so begin again until the prop is the one meant to be.
  for (const w of walkers) w.say({ t: 'prefer', role: w.id === `d_${PROP}` ? 'prop' : 'hunter' });
  await Promise.all(pages.map((p) => p.locator('.side-choice').getByRole('button', { name: 'Hunter' }).click()));
  await wait(500);
  for (let tries = 0; roles.get(`d_${PROP}`) !== 'prop'; tries++) {
    if (tries > 8) throw new Error('The roles never fell right.');
    if (tries) { walkers[0]!.say({ t: 'matchControl', what: 'lobby', round }); await wait(1500); }
    roles.clear();
    walkers[0]!.say({ t: 'start' });
    while (!roles.has(`d_${PROP}`)) await wait(50);
  }
  for (let i = 0; phase !== 'hunting'; i++) { if (i > 900) throw new Error(`The hunt did not begin: ${phase}`); await wait(100); }
  for (const [i, p] of pages.entries()) if (!screens[i]!.phone) await p.locator('.focus-button').click();
  await wait(1500);
  for (const [i, p] of pages.entries()) {
    const name = `hunters-${mapId}-${screens[i]!.phone ? 'phone' : 'computer'}-${worn[i]}`;
    lineUp(`d_${i}`, 2.6);
    await wait(1200);
    await p.screenshot({ path: `${out}/${name}-walking.png` });
    await wait(5500);
    await p.screenshot({ path: `${out}/${name}.png` });
    const speed = await p.evaluate(`new Promise((done) => { const t0 = performance.now(); let n = 0; requestAnimationFrame(function f(t) { n++; if (t - t0 < 1500) requestAnimationFrame(f); else done(Math.round(n / (t - t0) * 1000)); }); })`);
    const near = walkers.filter((w) => w.goal && Math.hypot(seen.get(w.id)!.p[0] - w.goal.x, seen.get(w.id)!.p[2] - w.goal.z) < 0.5).length;
    console.log(name, `${near} of 4 in line,`, speed, 'frames a second');
  }
  if (phase !== 'hunting') issues.push(`the hunt was over before the last picture: ${phase}`);
} catch (err) {
  issues.push(err instanceof Error ? err.message : String(err));
}
clearInterval(steps);
await browser.close();
server.kill();
await new Promise((r) => server.once('exit', r));
rmSync(data, { recursive: true, force: true, maxRetries: 5 });
console.log(issues.length ? `Problems:\n  ${[...new Set(issues)].join('\n  ')}` : 'No problems.');
process.exit(issues.length ? 1 : 0);
