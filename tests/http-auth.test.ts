import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, type RawData } from 'ws';
import { cleanName } from '../server/auth/name.ts';
import { createSigner } from '../server/auth/session.ts';
import type { Hub, LevelBook, Logger, MapStore } from '../server/contracts.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { createApp } from '../server/http/app.ts';
import { readConfig, resolveSessionSecret } from '../server/http/config.ts';
import { MapImportError } from '../shared/maps/glb.ts';
import type { Identity } from '../shared/types.ts';

const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const fn of cleanups.splice(0).reverse()) await fn(); });

const DISCORD = { DISCORD_CLIENT_ID: '123', DISCORD_CLIENT_SECRET: 'top-secret' };
const GLB = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(5000, 7)]);

function memoryLog() {
  const lines: string[] = [];
  const add = (msg: string, extra?: unknown) => { lines.push(msg + JSON.stringify(extra ?? '')); };
  return { lines, info: add, warn: add, error: add } satisfies Logger & { lines: string[] };
}

async function tempDir() {
  const dir = await mkdtemp(path.join(tmpdir(), 'propergander-'));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

async function start(opts: {
  env?: Record<string, string>; maps?: Partial<MapStore>; fetch?: typeof fetch; maxUploadBytes?: number; levels?: LevelBook;
} = {}) {
  const dir = await tempDir();
  const clientDir = path.join(dir, 'dist');
  await mkdir(path.join(clientDir, 'assets'), { recursive: true });
  await writeFile(path.join(clientDir, 'index.html'), '<h1>game</h1>');
  await writeFile(path.join(clientDir, 'assets', 'a-1.js'), 'x();'.repeat(500));
  await writeFile(path.join(dir, 'private.txt'), 'private');
  const attached: { ws: WebSocket; identity: Identity; device?: string | null }[] = [];
  const hub: Hub = {
    attach: (ws, identity, device) => { attached.push({ ws, identity, device }); ws.send('attached'); },
    publicRooms: () => [], stats: () => ({ rooms: 0, players: 0 }), close: () => {},
  };
  const maps: MapStore = {
    list: () => [], has: () => false, get: async () => null, glbPath: () => null, remove: async () => false,
    propChoices: () => null, setPropChoices: async () => null,
    importGlb: async (_bytes, name, ownerId) => ({
      summary: { id: 'm1', name, tagline: '', description: '', imported: true, propCount: 0, ownerId }, warnings: [],
    }),
    ...opts.maps,
  };
  const log = memoryLog();
  const config = readConfig({ DATA_DIR: path.join(dir, 'data'), PUBLIC_URL: 'http://game.test', ...opts.env }, log);
  const app = await createApp({
    config, sessionSecret: 's'.repeat(32), maps, hub, levels: opts.levels, log, clientDir, fetch: opts.fetch, maxUploadBytes: opts.maxUploadBytes,
  });
  const port = await app.listen(0);
  cleanups.push(() => app.close());
  const base = `http://127.0.0.1:${port}`;
  const get = (url: string, init?: RequestInit) => fetch(base + url, { redirect: 'manual', ...init });
  const cookies = (res: Response) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const guest = async (name = 'Ada', cookie = '') => {
    const res = await get('/api/guest', { method: 'POST', body: JSON.stringify({ name }), headers: { cookie } });
    return { res, cookie: cookies(res), identity: ((await res.json()) as { identity: Identity }).identity };
  };
  const upload = (cookie: string, body: Uint8Array = GLB, name = 'Depot') =>
    get(`/api/maps?name=${encodeURIComponent(name)}`, { method: 'POST', body: body as BodyInit, headers: { cookie } });
  return { app, port, base, get, guest, upload, cookies, attached, log, dir };
}

describe('settings', () => {
  it('treats empty as unset', () => {
    const log = memoryLog();
    const c = readConfig({ PORT: '', PUBLIC_URL: '', TRUST_PROXY: '', DISCORD_CLIENT_ID: '', DISCORD_CLIENT_SECRET: ' ', SESSION_SECRET: '' }, log);
    expect(c).toMatchObject({ port: 3000, publicUrl: 'http://localhost:3000', secureCookies: false, trustProxy: false, discord: null, sessionSecret: null });
    expect(log.lines).toEqual([]);
  });

  it('explains bad values and half a Discord setup', () => {
    const log = memoryLog();
    expect(() => readConfig({ PUBLIC_URL: 'game.example.com' }, log)).toThrow(/PUBLIC_URL/);
    expect(() => readConfig({ PORT: 'abc' }, log)).toThrow(/PORT/);
    expect(readConfig({ DISCORD_CLIENT_ID: '1' }, log).discord).toBeNull();
    expect(log.lines.join()).toContain('Discord sign-in is off');
  });

  it('keeps one generated secret', async () => {
    const config = readConfig({ DATA_DIR: await tempDir() }, memoryLog());
    const secret = await resolveSessionSecret(config);
    expect(secret.length).toBeGreaterThanOrEqual(32);
    expect(await resolveSessionSecret(config)).toBe(secret);
  });
});

describe('names and tokens', () => {
  it('cleans names', () => {
    expect(cleanName('  Ada \n\t Love\u202Elace\u200B ', 20)).toBe('Ada Lovelace');
    expect(cleanName('x'.repeat(50), 20)).toHaveLength(20);
    expect(cleanName('🪑'.repeat(20), 5)).toBe('🪑🪑');
    expect(cleanName('\u200B\u0000', 20)).toBe('');
    expect(cleanName({}, 20)).toBe('');
  });

  it('rejects changed, expired and misused tokens', () => {
    const signer = createSigner('secret');
    const token = signer.sign('session', { a: 1 }, 60);
    expect(signer.verify('session', token)).toEqual({ a: 1 });
    expect(signer.verify('discord', token)).toBeNull();
    expect(signer.verify('session', `A${token}`)).toBeNull();
    expect(signer.verify('session', 'junk')).toBeNull();
    expect(createSigner('other').verify('session', token)).toBeNull();
    expect(signer.verify('session', signer.sign('session', 1, -1))).toBeNull();
  });
});

describe('the mark on a browser', () => {
  it('stays the same through signing out and coming back under another name', async () => {
    const s = await start();
    const mark = s.cookies(await s.get('/api/me'));
    expect(mark).toMatch(/^propergander-device=[\w-]{22}$/);
    expect(s.cookies(await s.get('/api/me', { headers: { cookie: mark } }))).toBe('');

    const play = async (name: string) => {
      const { cookie, identity } = await s.guest(name, mark);
      const ws = new WebSocket(`${s.base.replace('http', 'ws')}/ws`, { headers: { cookie: `${mark}; ${cookie}` } });
      await once(ws, 'message');
      ws.terminate();
      const out = await s.get('/api/logout', { method: 'POST', headers: { cookie: `${mark}; ${cookie}` } });
      expect(s.cookies(out)).not.toContain('device');
      return { identity, device: s.attached.at(-1)!.device };
    };
    const first = await play('Ada'), second = await play('Bea');
    expect(second.identity.id).not.toBe(first.identity.id);
    expect(first.device).toBe(mark.split('=')[1]);
    expect(second.device).toBe(first.device);
  });
});

describe('guests', () => {
  it('signs in, renames and signs out', async () => {
    const s = await start();
    expect(await (await s.get('/api/me')).json()).toEqual({ identity: null, discordEnabled: false });
    const { res, cookie, identity } = await s.guest(' Ada ');
    expect(identity).toMatchObject({ name: 'Ada', kind: 'guest', avatarUrl: null });
    expect(identity.id).toMatch(/^g_/);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax$/);
    const me = async (c: string) => ((await (await s.get('/api/me', { headers: { cookie: c } })).json()) as { identity: Identity | null }).identity;
    expect(await me(cookie)).toEqual(identity);
    expect((await s.guest('Bea', cookie)).identity).toMatchObject({ id: identity.id, name: 'Bea' });
    await s.get('/api/logout', { method: 'POST', headers: { cookie } });
    expect(await me(cookie)).toBeNull();
  });

  it('refuses empty names, bad bodies and other websites', async () => {
    const s = await start();
    expect((await s.guest('  ')).res.status).toBe(400);
    expect((await s.get('/api/guest', { method: 'POST', body: '{' })).status).toBe(400);
    expect((await s.get('/api/guest', { method: 'POST', body: 'x'.repeat(9000) })).status).toBe(413);
    const evil = await s.get('/api/guest', { method: 'POST', body: '{"name":"A"}', headers: { origin: 'https://evil.test' } });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toHaveProperty('error');
  });

  it('uses HTTPS-only cookies for an https address', async () => {
    const s = await start({ env: { PUBLIC_URL: 'https://game.test' } });
    expect((await s.guest()).res.headers.get('set-cookie')).toMatch(/^__Host-propergander=.*; Path=\/;.*Secure/);
  });

  it('limits by the address the proxy reports, only when told to', async () => {
    const statuses = async (trust: string) => {
      const s = await start({ env: { TRUST_PROXY: trust } });
      const seen = new Set<number>();
      for (let i = 0; i < 70; i++) {
        const res = await s.get('/api/guest', { method: 'POST', body: '{"name":"A"}', headers: { 'x-forwarded-for': `9.9.9.9, 10.0.0.${i}` } });
        seen.add(res.status);
      }
      return [...seen];
    };
    expect(await statuses('1')).toEqual([200]);
    expect(await statuses('')).toEqual([200, 429]);
  });
});

describe('Discord', () => {
  type Call = { url: string; init: RequestInit };
  function fakeDiscord(calls: Call[], tokenStatus = 200): typeof fetch {
    return async (input, init) => {
      calls.push({ url: String(input), init: init! });
      return String(input).endsWith('/token')
        ? Response.json({ access_token: 'tok' }, { status: tokenStatus })
        : Response.json({ id: '80351110224678912', username: 'nelly', global_name: 'Nelly', avatar: 'a_1269e74af4df7417b13759eae50c83dc' });
    };
  }
  /** Starts sign-in and returns what Discord would send back. */
  async function begin(s: Awaited<ReturnType<typeof start>>, query = '') {
    const res = await s.get(`/api/auth/discord?moved=1${query}`);
    const to = new URL(res.headers.get('location')!);
    return { cookie: s.cookies(res), to, state: to.searchParams.get('state')! };
  }

  it('is off without settings', async () => {
    const s = await start();
    expect((await s.get('/api/auth/discord')).headers.get('location')).toBe('/?error=discord');
    expect((await s.get('/api/auth/discord/callback?code=x')).headers.get('location')).toBe('/?error=discord');
  });

  it('signs a player in and returns them to their invite', async () => {
    const calls: Call[] = [];
    const s = await start({ env: DISCORD, fetch: fakeDiscord(calls) });
    const { cookie, to, state } = await begin(s, '&room=ABCD');
    expect(to.origin + to.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      client_id: '123', scope: 'identify', response_type: 'code', code_challenge_method: 'S256',
      redirect_uri: 'http://game.test/api/auth/discord/callback',
    });
    const back = await s.get(`/api/auth/discord/callback?code=abc&state=${state}`, { headers: { cookie } });
    expect(back.headers.get('location')).toBe('/?room=ABCD');
    const body = calls[0]!.init.body as URLSearchParams;
    expect(body.get('code')).toBe('abc');
    expect(body.get('code_verifier')!.length).toBeGreaterThanOrEqual(43);
    const me = await (await s.get('/api/me', { headers: { cookie: s.cookies(back) } })).json();
    expect(me).toEqual({
      discordEnabled: true,
      identity: {
        id: 'd_80351110224678912', name: 'Nelly', kind: 'discord',
        avatarUrl: 'https://cdn.discordapp.com/avatars/80351110224678912/a_1269e74af4df7417b13759eae50c83dc.png?size=128',
      },
    });
    expect(s.log.lines.join()).not.toContain('top-secret');
  });

  it('keeps the level of a guest who signs in', async () => {
    const levels = createLevelBook();
    const s = await start({ env: DISCORD, fetch: fakeDiscord([]), levels });
    const { cookie: guest, identity } = await s.guest();
    levels.award(identity.id, 130, false);
    const { cookie, state } = await begin(s);
    await s.get(`/api/auth/discord/callback?code=abc&state=${state}`, { headers: { cookie: `${guest}; ${cookie}` } });
    expect(levels.get('d_80351110224678912').xp).toBe(130);
    expect(levels.get(identity.id).xp).toBe(0);
  });

  it('refuses a wrong state, a missing cookie, a cancel and a Discord error', async () => {
    const calls: Call[] = [];
    const s = await start({ env: DISCORD, fetch: fakeDiscord(calls, 401) });
    const { cookie, state } = await begin(s);
    const callback = async (query: string, c = cookie) =>
      (await s.get(`/api/auth/discord/callback?${query}`, { headers: { cookie: c } })).headers.get('location');
    expect(await callback('code=x&state=wrong')).toBe('/?error=discord');
    expect(await callback(`code=x&state=${state}`, '')).toBe('/?error=discord');
    expect(await callback(`error=access_denied&state=${state}`)).toBe('/?error=discord');
    expect(calls).toHaveLength(0);
    expect(await callback(`code=x&state=${state}`)).toBe('/?error=discord');
    expect(calls).toHaveLength(1);
    expect(s.log.lines.join()).toContain('401');
  });

  it('moves to the public address first, once', async () => {
    const s = await start({ env: DISCORD });
    expect((await s.get('/api/auth/discord?room=AB12')).headers.get('location')).toBe('http://game.test/api/auth/discord?moved=1&room=AB12');
    expect((await begin(s, '&room=%2F%2Fevil')).to.host).toBe('discord.com');
  });
});

describe('files', () => {
  it('serves the client with sensible caching', async () => {
    const s = await start();
    const page = await s.get('/?room=ABCD');
    expect(await page.text()).toBe('<h1>game</h1>');
    expect(page.headers.get('cache-control')).toBe('no-cache');
    const script = await s.get('/assets/a-1.js');
    expect(script.headers.get('content-encoding')).toBe('gzip');
    expect(script.headers.get('cache-control')).toContain('immutable');
    expect((await script.text()).length).toBe(2000);
    expect((await s.get('/', { headers: { 'if-none-match': page.headers.get('etag')! } })).status).toBe(304);
    expect((await s.get('/', { method: 'HEAD' })).status).toBe(200);
  });

  it('never leaves the client folder', async () => {
    const s = await start();
    for (const p of ['/%2e%2e%2fprivate.txt', '/..%5cprivate.txt', '/%00', '/%zz', '/assets']) {
      expect((await s.get(p)).status, p).toBe(404);
    }
  });

  it('answers health, rooms and unknown routes', async () => {
    const s = await start();
    const health = await s.get('/api/health');
    expect([health.status, await health.json()]).toEqual([200, { ok: true }]);
    expect(await (await s.get('/api/rooms')).json()).toEqual([]);
    const missing = await s.get('/api/nothing');
    expect([missing.status, Object.keys((await missing.json()) as object)]).toEqual([404, ['error']]);
  });
});

describe('maps', () => {
  it('needs a session, and passes on the owner and a clean name', async () => {
    const s = await start();
    expect((await s.upload('')).status).toBe(401);
    const { cookie, identity } = await s.guest();
    const res = await s.upload(cookie, GLB, ' My\n  Depot ');
    expect(await res.json()).toMatchObject({ summary: { name: 'My Depot', ownerId: identity.id }, warnings: [] });
    expect(await readdir(path.join(s.dir, 'data', 'uploads'))).toEqual([]);
  });

  it('imports one at a time and queues the rest', async () => {
    let running = 0, most = 0, done = 0;
    const s = await start({
      maps: {
        importGlb: async (bytes, name, ownerId) => {
          expect(Buffer.from(bytes).equals(GLB)).toBe(true);
          most = Math.max(most, ++running);
          await new Promise((r) => setTimeout(r, 40));
          running--; done++;
          if (name === 'bad') throw new MapImportError('No spawns in this map');
          return { summary: { id: 'x', name, tagline: '', description: '', imported: true, propCount: 0, ownerId }, warnings: [] };
        },
      },
    });
    const players = await Promise.all(['a', 'b', 'bad', 'd'].map(async (n) => ({ n, c: (await s.guest(n)).cookie })));
    const results = await Promise.all(players.map((p) => s.upload(p.c, GLB, p.n)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 422, 200]);
    expect(await results[2]!.json()).toEqual({ error: 'No spawns in this map' });
    expect([most, done]).toEqual([1, 4]);
  });

  it('allows one upload per player and a few in total', async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const s = await start({ maps: { importGlb: async (_b, name) => { await gate; return { summary: { id: 'x', name, tagline: '', description: '', imported: true, propCount: 0 }, warnings: [] }; } } });
    const people = [];
    for (let i = 0; i < 7; i++) people.push((await s.guest(`p${i}`)).cookie);
    const waiting = people.slice(0, 6).map((c) => s.upload(c));
    await expect.poll(async () => (await readdir(path.join(s.dir, 'data', 'uploads'))).length).toBe(6);
    expect((await s.upload(people[0]!)).status).toBe(429);
    expect((await s.upload(people[6]!)).status).toBe(503);
    release();
    expect((await Promise.all(waiting)).map((r) => r.status)).toEqual(Array(6).fill(200));
  });

  it('refuses files that are too large or not GLB', async () => {
    const s = await start({ maxUploadBytes: 3 * 1024 * 1024 });
    const { cookie } = await s.guest();
    const large = await s.upload(cookie, Buffer.concat([GLB, Buffer.alloc(8 * 1024 * 1024)]));
    expect([large.status, await large.json()]).toEqual([413, { error: 'That map is too large. The limit is 3 MB.' }]);
    // No Content-Length: the size is only known as it arrives.
    const stream = new ReadableStream({ start(c) { c.enqueue(GLB); for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(1024 * 1024)); c.close(); } });
    const chunked = await s.get('/api/maps', { method: 'POST', body: stream, duplex: 'half', headers: { cookie } } as RequestInit);
    expect(chunked.status).toBe(413);
    expect((await s.upload(cookie, Buffer.alloc(100_000, 1))).status).toBe(400);
    expect((await s.upload(cookie, Buffer.from('gl'))).status).toBe(400);
    expect((await s.upload(cookie)).status).toBe(200);
  });

  it('cleans up when the player leaves halfway', async () => {
    const s = await start();
    const { cookie } = await s.guest();
    const socket = connect(s.port, '127.0.0.1');
    socket.write(`POST /api/maps HTTP/1.1\r\nHost: x\r\nCookie: ${cookie}\r\nContent-Length: 100000\r\n\r\nglTFabc`);
    const files = async () => (await readdir(path.join(s.dir, 'data', 'uploads'))).length;
    await expect.poll(files).toBe(1);
    socket.destroy();
    await expect.poll(files).toBe(0);
    expect((await s.upload(cookie)).status).toBe(200);
  });

  it('lets only the uploader change a map\'s props', async () => {
    const calls: unknown[] = [];
    let owner = '';
    const s = await start({ maps: {
      has: (id) => id === 'm1',
      propChoices: () => ({ on: [3], off: [] }),
      setPropChoices: async (id, choices, ownerId) => {
        if (ownerId !== owner) return null;
        if (choices.on.includes(666)) throw new MapImportError('Nothing solid is left.');
        calls.push([id, choices]);
        return { summary: { id, name: 'Depot', tagline: '', description: '', imported: true, propCount: 1, ownerId }, warnings: ['few'] };
      },
    } });
    const ada = await s.guest('Ada'), eve = await s.guest('Eve');
    owner = ada.identity.id;
    const put = (body: unknown, cookie = ada.cookie, id = 'm1', headers = {}) =>
      s.get(`/api/maps/${id}/props`, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { cookie, ...headers } });
    const good = { on: [2, 1], off: [7] };

    expect(await (await s.get('/api/maps/m1/props')).json()).toEqual({ on: [3], off: [] });
    expect((await s.get('/api/maps/nope/props')).status).toBe(404);
    expect((await put(good, '')).status).toBe(401);
    expect((await put(good, eve.cookie)).status).toBe(403);
    expect((await put(good, ada.cookie, 'nope')).status).toBe(404);
    expect((await put(good, ada.cookie, 'm1', { origin: 'https://evil.test' })).status).toBe(403);
    for (const bad of ['{', '[]', { on: [1, 1], off: [] }, { on: [1.5], off: [] }, { on: [1], off: [1] }]) expect((await put(bad)).status).toBe(400);
    expect((await put({ on: Array.from({ length: 20_000 }, (_, i) => i), off: [] })).status).toBe(413);
    expect(calls).toEqual([]);
    const refused = await put({ on: [666], off: [] });
    expect([refused.status, await refused.json()]).toEqual([422, { error: 'Nothing solid is left.' }]);
    expect(await (await put(good)).json()).toMatchObject({ summary: { id: 'm1', propCount: 1 }, warnings: ['few'] });
    expect(calls).toEqual([['m1', { on: [1, 2], off: [7] }]]);
  });

  it('serves and deletes imported maps', async () => {
    const file = path.join(await tempDir(), 'm.glb');
    await writeFile(file, GLB);
    let owner = '';
    const s = await start({ maps: { has: (id) => id === 'm1', glbPath: (id) => (id === 'm1' ? file : null), remove: async (_id, who) => who === owner } });
    const res = await s.get('/api/maps/m1/file.glb');
    expect(res.headers.get('content-type')).toBe('model/gltf-binary');
    expect(Buffer.from(await res.arrayBuffer()).equals(GLB)).toBe(true);
    expect((await s.get('/api/maps/m2/file.glb')).status).toBe(404);
    const { cookie, identity } = await s.guest();
    const del = async (id: string, c: string) => (await s.get(`/api/maps/${id}`, { method: 'DELETE', headers: { cookie: c } })).status;
    expect([await del('m1', ''), await del('m2', cookie), await del('m1', cookie)]).toEqual([401, 404, 403]);
    owner = identity.id;
    expect(await del('m1', cookie)).toBe(200);
  });
});

describe('/ws', () => {
  const open = (port: number, headers: Record<string, string>, where = '/ws') => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${where}`, { headers });
    ws.on('error', () => {});
    return ws;
  };

  it('attaches signed-in players and closes them on sign-out', async () => {
    const s = await start();
    const { cookie, identity } = await s.guest();
    const ws = open(s.port, { cookie });
    expect(String((await once(ws, 'message'))[0] as RawData)).toBe('attached');
    expect(s.attached[0]!.identity).toEqual(identity);
    const closed = once(ws, 'close');
    await s.get('/api/logout', { method: 'POST', headers: { cookie } });
    expect((await closed)[0]).toBe(1000);
  });

  it('tells strangers to sign in and refuses other websites and paths', async () => {
    const s = await start();
    const stranger = open(s.port, {});
    const closed = once(stranger, 'close');
    expect(JSON.parse(String((await once(stranger, 'message'))[0]))).toMatchObject({ t: 'error', code: 'not_signed_in' });
    expect((await closed)[0]).toBe(4401);
    const { cookie } = await s.guest();
    const status = async (ws: WebSocket) => ((await once(ws, 'unexpected-response'))[1] as { statusCode: number }).statusCode;
    expect(await status(open(s.port, { cookie, origin: 'https://evil.test' }))).toBe(403);
    expect(await status(open(s.port, { cookie }, '/other'))).toBe(404);
    expect(s.attached).toHaveLength(0);
  });

  it('closes quickly with players connected and an upload running', async () => {
    const s = await start();
    const { cookie } = await s.guest();
    const ws = open(s.port, { cookie });
    await once(ws, 'message');
    const socket = connect(s.port, '127.0.0.1');
    socket.on('error', () => {});
    socket.write(`POST /api/maps HTTP/1.1\r\nHost: x\r\nCookie: ${cookie}\r\nContent-Length: 100000\r\n\r\nglTFabc`);
    await expect.poll(async () => (await readdir(path.join(s.dir, 'data', 'uploads'))).length).toBe(1);
    const gone = once(ws, 'close');
    const from = Date.now();
    await s.app.close();
    expect(Date.now() - from).toBeLessThan(4000);
    expect((await gone)[0]).toBe(1001);
  });
});

describe('the real process', () => {
  it('starts with empty settings, writes only its data folder and exits cleanly on SIGTERM', async () => {
    const dataDir = path.join(await tempDir(), 'data');
    // Windows cannot send SIGTERM, so there a line of input raises it inside the process.
    const windows = process.platform === 'win32';
    const helper = "data:text/javascript,process.stdin.once('data',()=>process.emit('SIGTERM','SIGTERM'))";
    const child = spawn(process.execPath, [...(windows ? ['--import', helper] : []), '--import', 'tsx', 'server/index.ts'], {
      env: {
        ...process.env, PORT: '0', DATA_DIR: dataDir, PUBLIC_URL: '', TRUST_PROXY: '',
        DISCORD_CLIENT_ID: '', DISCORD_CLIENT_SECRET: '', SESSION_SECRET: '',
      },
    });
    cleanups.push(() => { child.kill('SIGKILL'); });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    await expect.poll(() => output, { timeout: 15_000 }).toMatch(/running on port \d+/);
    const port = /running on port (\d+)/.exec(output)![1];
    expect(await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).toEqual({ ok: true });
    expect((await readFile(path.join(dataDir, 'session-secret'), 'utf8')).length).toBeGreaterThan(32);
    const exit = once(child, 'exit');
    const from = Date.now();
    if (windows) child.stdin.write('stop\n');
    else child.kill('SIGTERM');
    expect((await exit)[0], output).toBe(0);
    expect(Date.now() - from).toBeLessThan(5000);
  }, 30_000);
});
