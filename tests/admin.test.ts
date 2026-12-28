import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSigner } from '../server/auth/session.ts';
import type { Hub, Logger, MapStore } from '../server/contracts.ts';
import { createApp } from '../server/http/app.ts';
import { readConfig } from '../server/http/config.ts';
import type { Identity } from '../shared/types.ts';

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
  const hub: Hub = { attach() {}, publicRooms: () => [], stats: () => ({ rooms: 0, players: 0 }), close() {} };
  const maps: MapStore = {
    list: () => [], has: () => false, get: async () => null, glbPath: () => null, remove: async () => false,
    propChoices: () => null, setPropChoices: async () => null, importGlb: async () => { throw new Error('not here'); },
  };
  const log = memoryLog();
  const config = readConfig({ DATA_DIR: path.join(dir, 'data'), ...env }, log);
  const app = await createApp({ config, sessionSecret: SECRET, maps, hub, log, clientDir: path.join(dir, 'dist') });
  const port = await app.listen(0);
  cleanups.push(() => app.close());
  const call = (url: string, who: string, init: RequestInit = {}) =>
    fetch(`http://127.0.0.1:${port}${url}`, { ...init, headers: { cookie: who, ...init.headers } });
  return { call, log };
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
