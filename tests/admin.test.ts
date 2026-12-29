import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { createBanBook, MAX_PAST, PAST_MS } from '../server/admin/bans.ts';
import { createSigner } from '../server/auth/session.ts';
import type { Logger, MapStore } from '../server/contracts.ts';
import { createHub } from '../server/game/hub.ts';
import { createApp } from '../server/http/app.ts';
import { readConfig } from '../server/http/config.ts';
import { banState, banWho } from '../client/ui/format.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { BanRecord, Identity } from '../shared/types.ts';

const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const fn of cleanups.splice(0).reverse()) await fn(); });

const BOSS = '80351110224678912', OTHER = '80351110224678913';
const DISCORD = { DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: '2' };
const SECRET = 's'.repeat(32);

function memoryLog() {
  const lines: string[] = [];
  const add = (msg: string, extra?: unknown) => { lines.push(msg + JSON.stringify(extra ?? '')); };
  return { lines, info: add, warn: add, error: add } satisfies Logger & { lines: string[] };
}
const discord = (id: string, name = 'Boss'): Identity => ({ id: `d_${id}`, name, avatarUrl: null, kind: 'discord' });
const guest = (id: string, name = 'Ada'): Identity => ({ id, name, avatarUrl: null, kind: 'guest' });
const cookie = (identity: Identity, secret = SECRET) =>
  `propergander=${createSigner(secret).sign('session', { sid: `s-${identity.id}`, identity, issued: Date.now() }, 60)}`;

async function start(env: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'propergander-admin-'));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  await mkdir(path.join(dir, 'dist'));
  await writeFile(path.join(dir, 'dist', 'index.html'), 'game');
  const maps: MapStore = {
    list: () => [{ id: 'field', name: 'Field', tagline: '', description: '', imported: false, propCount: 1 }], has: (id) => id === 'field', get: async () => null, glbPath: () => null, remove: async () => false,
    propChoices: () => null, setPropChoices: async () => null, importGlb: async () => { throw new Error('not here'); },
  };
  const log = memoryLog();
  const config = readConfig({ DATA_DIR: path.join(dir, 'data'), ...env }, log);
  const file = path.join(dir, 'data', 'bans.json');
  const bans = await createBanBook({ file, log, admins: config.admins });
  const hub = createHub({ maps, log, bans, manualTick: true });
  const app = await createApp({ config, sessionSecret: SECRET, maps, hub, bans, log, clientDir: path.join(dir, 'dist') });
  const port = await app.listen(0);
  cleanups.push(() => app.close());
  const call = (url: string, who: string, init: RequestInit = {}) =>
    fetch(`http://127.0.0.1:${port}${url}`, { ...init, headers: { cookie: who, ...init.headers } });
  /** A player on a made-up socket. */
  const play = (identity: Identity, device: string | null = null) => {
    const sent: ServerMsg[] = [];
    const ws = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, send: (t: string) => sent.push(JSON.parse(t)), close() {}, terminate() {}, ping() {} });
    hub.attach(ws as unknown as WebSocket, identity, device);
    const say = (msg: ClientMsg) => ws.emit('message', Buffer.from(JSON.stringify(msg)), false);
    say({ t: 'hello', v: PROTOCOL_VERSION });
    const last = <T extends ServerMsg['t']>(t: T) => sent.findLast((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined;
    /** What came of asking to come in. */
    const enter = (msg: ClientMsg) => {
      sent.length = 0;
      say(msg);
      hub.tick();
      return last('error')?.code ?? (last('room') ? 'in' : 'nothing');
    };
    return { say, last, enter };
  };
  return { call, log, bans, file, play };
}
describe('who is the admin', () => {
  it('reads one Discord user ID or several, and explains what is not one', () => {
    const log = memoryLog();
    const ids = (value: string) => [...readConfig({ ...DISCORD, ADMIN_DISCORD_ID: value }, log).admins];
    expect(ids('')).toEqual([]);
    expect(ids(` ${BOSS} `)).toEqual([`d_${BOSS}`]);
    expect(ids(`${BOSS}, ${OTHER}`)).toEqual([`d_${BOSS}`, `d_${OTHER}`]);
    expect(log.lines).toEqual([]);
    expect(ids('jake#1234')).toEqual([]);
    expect(log.lines.join()).toContain('jake#1234');
    readConfig({ ADMIN_DISCORD_ID: BOSS }, log);
    expect(log.lines.at(-1)).toContain('no effect');
  });

  it('lets nobody else past /api/admin/', async () => {
    const s = await start({ ...DISCORD, ADMIN_DISCORD_ID: BOSS });
    const status = async (who: string, method = 'GET') => (await s.call('/api/admin/nothing', who, { method })).status;
    // Past the check there is simply no such page.
    expect(await status(cookie(discord(BOSS)))).toBe(404);
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      expect(await status('', method)).toBe(401);
      expect(await status(cookie(discord(OTHER)), method)).toBe(403);
      expect(await status(cookie(guest(`d_${BOSS}`)), method)).toBe(403);
      expect(await status(cookie(discord(BOSS), 'x'.repeat(32)), method)).toBe(401);
    }
    const elsewhere = await s.call('/api/admin/nothing', cookie(discord(BOSS)), { method: 'POST', headers: { origin: 'https://evil.test' } });
    expect(elsewhere.status).toBe(403);
  });

  it('tells only the admin that there is a menu', async () => {
    const s = await start({ ...DISCORD, ADMIN_DISCORD_ID: BOSS });
    const me = async (who: string) => (await (await s.call('/api/me', who)).json()) as { admin?: boolean };
    expect((await me(cookie(discord(BOSS)))).admin).toBe(true);
    for (const who of ['', cookie(discord(OTHER)), cookie(guest('g_1'))]) expect(await me(who)).not.toHaveProperty('admin');
  });

  it('has no admin without the setting', async () => {
    const s = await start(DISCORD);
    expect((await s.call('/api/admin/nothing', cookie(discord(BOSS)))).status).toBe(403);
  });
});

describe('the ban list', () => {
  const at = async (now = { t: 1_000_000 }, file?: string) => {
    if (!file) {
      const dir = await mkdtemp(path.join(tmpdir(), 'propergander-bans-'));
      cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
      file = path.join(dir, 'deeper', 'bans.json');
    }
    const log = memoryLog();
    const open = () => createBanBook({ file: file!, log, admins: new Set([`d_${BOSS}`]), now: () => now.t });
    return { book: await open(), open, now, log, file };
  };
  const ada = { id: 'g_ada', name: 'Ada', reason: 'cheating' as const };

  it('moves a ban from current to past, however it ends', async () => {
    const { book, now } = await at();
    book.add('ROOMA', ada, 'pc');
    book.add('ROOMA', { id: 'd_5', name: 'Bob', reason: 'host' }, null);
    book.add('ROOMB', { ...ada, name: 'Ada again' }, 'pc');
    expect(book.list().map((b) => [b.name, b.ended])).toEqual([['Ada again', null], ['Bob', null], ['Ada', null]]);
    now.t += 1000;
    book.hostLifted('ROOMA', 'd_5');
    book.roomClosed('ROOMB');
    expect(book.lift(book.list()[2]!.id)).toBe('ok');
    expect(book.list().map((b) => b.ended)).toEqual([{ at: now.t, how: 'room' }, { at: now.t, how: 'host' }, { at: now.t, how: 'admin' }]);
    expect(JSON.stringify(book.list())).not.toContain('pc');
  });

  it('keeps bans over a restart: those of a room end, those of the server stay', async () => {
    const { book, open, now } = await at();
    book.add('ROOMA', ada, 'pc');
    book.add('ROOMA', { id: 'g_bob', name: 'Bob', reason: 'host' }, 'phone');
    expect(book.extend(book.list()[1]!.id)).toBe('ok');
    expect(await book.flush()).toBe(true);
    now.t += 5000;
    const next = await open();
    expect(next.list().map((b) => [b.name, b.server, b.ended?.how])).toEqual([['Bob', false, 'room'], ['Ada', true, undefined]]);
    expect([next.onServer('g_ada', null), next.onServer('g_new', 'pc'), next.onServer('g_bob', 'phone'), next.onServer('g_new', null)]).toEqual([true, true, false, false]);
    await next.flush();
  });

  it('extends past bans too, but never to an admin', async () => {
    const { book } = await at();
    book.add('ROOMA', ada, 'pc');
    book.roomClosed('ROOMA');
    const [{ id }] = book.list() as [BanRecord];
    expect([book.extend(id), book.extend(id), book.forget(id)]).toEqual(['ok', 'done', 'current']);
    // The admin tried the game as a guest in the same browser.
    expect([book.onServer('g_ada', null), book.onServer(`d_${BOSS}`, 'pc')]).toEqual([true, false]);
    book.add('ROOMB', { id: `d_${BOSS}`, name: 'Boss', reason: 'host' }, null);
    expect(book.extend(book.list()[0]!.id)).toBe('admin');
    // The room closing does not end a ban from the server.
    book.roomClosed('ROOMA');
    expect(book.onServer('g_ada', null)).toBe(true);
    expect([book.lift(id), book.lift(id), book.onServer('g_ada', 'pc'), book.forget(id), book.forget(id)]).toEqual(['ok', 'done', false, 'ok', 'missing']);
  });

  it('forgets old bans, never current ones', async () => {
    const { book, now } = await at();
    book.add('STAYS', { ...ada, name: 'Stays' }, null);
    for (let i = 0; i < MAX_PAST + 5; i++) book.add('ROOMA', { ...ada, name: `n${i}` }, null);
    book.roomClosed('ROOMA');
    expect(book.list()).toHaveLength(MAX_PAST + 1);
    expect(book.list().some((b) => b.name === 'n4')).toBe(false);
    now.t += PAST_MS + 1;
    book.add('ROOMB', ada, null);
    expect(book.list().map((b) => b.name)).toEqual(['Ada', 'Stays']);
    await book.flush();
  });

  it('sets a broken file aside instead of losing it', async () => {
    const { book, open, file, log } = await at();
    book.add('ROOMA', ada, null);
    await book.flush();
    await writeFile(file, '{"bans": [');
    expect((await open()).list()).toEqual([]);
    expect(await readFile(`${file}.broken`, 'utf8')).toBe('{"bans": [');
    expect(log.lines.join()).toContain('set aside');
  });

  it('reads well', () => {
    const ban: BanRecord = { ...ada, id: '1', playerId: `d_${BOSS}`, room: 'ROOMA', at: 0, server: false, ended: null };
    expect(banWho(ban)).toBe(`Discord ID ${BOSS}`);
    expect(banState(ban, String)).toContain('until it closes');
    expect(banState({ ...ban, server: true }, String)).toContain('whole server');
    expect(banState({ ...ban, ended: { at: 7, how: 'room' } }, String)).toBe('Ended when the room closed, 7');
  });
});

describe('bans through the server', () => {
  it('removes a player from every room, keeps them out and lets them back', async () => {
    const s = await start({ ...DISCORD, ADMIN_DISCORD_ID: BOSS });
    const boss = cookie(discord(BOSS));
    const ask = async (url: string, method = 'GET', who = boss) => {
      const res = await s.call(`/api/admin/bans${url}`, who, { method });
      return { status: res.status, body: (await res.json()) as BanRecord[] };
    };
    const host = s.play(guest('g_host', 'Host')), ada = s.play(guest('g_ada'), 'pc');
    expect(host.enter({ t: 'create', settings: { mapId: 'field' } })).toBe('in');
    const { code } = host.last('room')!.room;
    expect(ada.enter({ t: 'join', code })).toBe('in');

    s.bans.add('OTHER', { id: 'g_ada', name: 'Ada', reason: 'cheating' }, 'pc');
    const { id } = (await ask('')).body[0]!;
    for (const [url, method] of [['', 'GET'], [`/${id}/lift`, 'POST'], [`/${id}/extend`, 'POST'], [`/${id}`, 'DELETE']] as const) {
      expect((await ask(url, method, cookie(discord(OTHER)))).status).toBe(403);
      expect((await ask(url, method, cookie(guest('g_ada')))).status).toBe(403);
    }
    expect((await ask(`/${id}/lift`)).status).toBe(404);
    expect((await ask('/none/lift', 'POST')).status).toBe(404);
    expect((await ask(`/${id}`, 'DELETE')).status).toBe(409);
    expect(s.bans.list()[0]).toMatchObject({ server: false, ended: null });

    expect((await ask(`/${id}/extend`, 'POST')).body[0]).toMatchObject({ id, server: true, ended: null });
    expect(ada.last('left')!.reason).toBe('server');
    expect(host.last('chat')!.text).toContain('banned from this server');
    expect(JSON.parse(await readFile(s.file, 'utf8')).bans[0]).toMatchObject({ id, server: true });
    const renamed = s.play(guest('g_new', 'Innocent'), 'pc');
    for (const p of [ada, renamed]) {
      for (const msg of [{ t: 'join', code }, { t: 'quick' }, { t: 'create', settings: {} }] as ClientMsg[]) expect(p.enter(msg)).toBe('banned');
    }
    const upload = await s.call('/api/maps?name=x', cookie(guest('g_ada')), { method: 'POST', body: 'glTF' });
    expect(upload.status).toBe(403);

    expect((await ask(`/${id}/lift`, 'POST')).body[0]!.ended!.how).toBe('admin');
    expect(ada.enter({ t: 'join', code })).toBe('in');
    expect((await ask(`/${id}`, 'DELETE')).body).toEqual([]);
  });

  it('removes a spectator as well, and keeps them from watching', async () => {
    const s = await start({ ...DISCORD, ADMIN_DISCORD_ID: BOSS });
    const host = s.play(guest('g_host', 'Host')), eve = s.play(discord(OTHER, 'Eve'), 'pc');
    expect(host.enter({ t: 'create', settings: { mapId: 'field', allowSpectators: true } })).toBe('in');
    const { code } = host.last('room')!.room;
    expect(eve.enter({ t: 'watch', code })).toBe('in');

    s.bans.add('OTHER', { id: `d_${OTHER}`, name: 'Eve', reason: 'cheating' }, 'pc');
    const { id } = s.bans.list()[0]!;
    expect(s.bans.extend(id)).toBe('ok');
    expect(eve.last('left')!.reason).toBe('server');
    expect(host.last('chat')!.text).toContain('banned from this server');
    const renamed = s.play(discord('80351110224678914', 'Innocent'), 'pc');
    for (const p of [eve, renamed]) expect(p.enter({ t: 'watch', code })).toBe('banned');

    expect(s.bans.lift(id)).toBe('ok');
    expect(eve.enter({ t: 'watch', code })).toBe('in');
  });
});
