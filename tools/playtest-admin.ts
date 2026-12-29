// Checks the admin menu in Chrome against a real server: a cheat is banned, and the admin sees, extends and lifts it.
//
//   npm run build && npx tsx tools/playtest-admin.ts [output folder]
//
// It starts its own server on port 3177 with an empty data folder. Exits 1 on problems.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { WebSocket } from 'ws';
import { createSigner } from '../server/auth/session.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { Identity } from '../shared/types.ts';

const PORT = '3177', base = `http://localhost:${PORT}`, SECRET = 'playtest-secret-of-no-value-whatever', BOSS = '80351110224678912';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'propergander-playtest-'));

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) failed = true;
};
const until = async <T>(what: string, get: () => T | undefined | null | false, ms = 20_000): Promise<T> => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    const v = get();
    if (v) return v;
  }
  throw new Error(`Timed out waiting for ${what}`);
};
const sign = (identity: Identity) => createSigner(SECRET).sign('session', { sid: identity.id, identity, issued: Date.now() }, 600);

/** A player without a page. */
function player(name: string) {
  const sent: ServerMsg[] = [];
  const token = sign({ id: `g_${name}`, name, avatarUrl: null, kind: 'guest' });
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: `propergander=${token}` } });
  ws.on('message', (d) => { sent.push(JSON.parse(String(d)) as ServerMsg); });
  const say = (msg: ClientMsg) => ws.send(JSON.stringify(msg));
  ws.on('open', () => say({ t: 'hello', v: PROTOCOL_VERSION }));
  const wait = <T extends ServerMsg['t']>(t: T, ok: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true) =>
    until(`${t} for ${name}`, () => sent.find((m) => m.t === t && ok(m as never)) as Extract<ServerMsg, { t: T }> | undefined);
  return { say, wait, sent, close: () => ws.terminate() };
}

const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  env: {
    ...process.env, PORT, PUBLIC_URL: '', DATA_DIR: data, SESSION_SECRET: SECRET, ADMIN_DISCORD_ID: BOSS, DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: '2',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let said = '';
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { said += String(d); });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  await until('the server', () => said.includes('is running'), 30_000);
  check(said.includes('"admins":1'), 'the log says there is one admin');

  // ---- somebody cheats. Sides are drawn at random, so it may take a few rooms.
  const host = player('Host'), pete = player('Pete');
  await host.wait('welcome');
  await pete.wait('welcome');
  let code = '';
  for (let i = 0; i < 6 && !code; i++) {
    host.sent.length = pete.sent.length = 0;
    host.say({ t: 'create', settings: { hideSeconds: 10, isPublic: false } });
    const { room } = await host.wait('room');
    pete.say({ t: 'join', code: room.code });
    await pete.wait('room');
    pete.say({ t: 'prefer', role: 'hunter' });
    host.say({ t: 'prefer', role: 'prop' });
    host.say({ t: 'start' });
    const { role } = await pete.wait('round');
    for (const p of [host, pete]) p.say({ t: 'loaded', round: 1 });
    await pete.wait('phase', (m) => m.phase === 'hiding');
    if (role === 'hunter') code = room.code;
    else {
      pete.say({ t: 'leave' });
      await pete.wait('left');
      await new Promise((r) => setTimeout(r, 2000)); // the server limits how fast rooms are made
    }
  }
  pete.say({ t: 'tampered', what: 'blindfold' });
  check((await pete.wait('left')).reason === 'cheating', 'the cheat is banned from the room');

  // ---- the admin
  const as = async (identity: Identity, viewport = { width: 1280, height: 720 }) => {
    const context = await browser.newContext({ viewport });
    await context.addCookies([{ name: 'propergander', value: sign(identity), url: base }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
    await page.goto(base);
    await page.locator('.home').waitFor();
    return page;
  };
  const other = await as({ id: 'g_other', name: 'Other', avatarUrl: null, kind: 'guest' });
  check(!await other.getByRole('button', { name: 'Admin' }).isVisible(), 'a guest is not offered the menu');
  check(await other.evaluate(`fetch('/api/admin/bans').then((r) => r.status)`) === 403, 'a guest is refused the ban list');

  const boss = await as({ id: `d_${BOSS}`, name: 'Boss', avatarUrl: null, kind: 'discord' });
  await boss.getByRole('button', { name: 'Admin' }).click();
  const [current, past] = [boss.locator('.ban-lists section').nth(0), boss.locator('.ban-lists section').nth(1)];
  await current.getByText('Pete').waitFor();
  check((await current.innerText()).includes(`Caught cheating in room ${code}`), 'the ban is listed with its room and reason');
  await boss.screenshot({ path: join(out, 'admin-current.png') });

  await current.getByRole('button', { name: 'Ban from server' }).click();
  await current.getByText('whole server until you lift it').waitFor();
  pete.sent.length = 0;
  pete.say({ t: 'create', settings: {} });
  check((await pete.wait('error')).code === 'banned', 'a player banned from the server cannot open a room');

  await current.getByRole('button', { name: 'Lift ban' }).click();
  await past.getByText('Lifted by the admin').waitFor();
  await boss.screenshot({ path: join(out, 'admin-past.png') });
  pete.sent.length = 0;
  await new Promise((r) => setTimeout(r, 2000));
  pete.say({ t: 'join', code });
  check((await pete.wait('room')).room.code === code, 'after the ban is lifted the player can come back, even to that room');

  await past.getByRole('button', { name: 'Remove' }).click();
  await past.getByRole('button', { name: 'Remove for good?' }).click();
  await past.getByText('No past bans.').waitFor();
  check(true, 'a past ban can be removed');
  await boss.keyboard.press('Escape');
  await boss.getByRole('button', { name: 'Settings' }).click();
  await boss.getByRole('button', { name: 'Admin menu' }).click();
  check(await boss.locator('.admin').isVisible() && !await boss.locator('.settings').isVisible(), 'the menu also opens from the settings window');
  host.close();
  pete.close();
} catch (err) {
  check(false, String(err));
  console.log(said);
} finally {
  await browser.close();
  server.kill();
  await new Promise((r) => { if (server.exitCode !== null || server.signalCode) r(0); else server.once('exit', r); });
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
