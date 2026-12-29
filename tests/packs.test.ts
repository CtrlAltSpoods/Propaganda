import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBanBook } from '../server/admin/bans.ts';
import { openSettings } from '../server/admin/settings.ts';
import type { Hub, Logger } from '../server/contracts.ts';
import { createApp } from '../server/http/app.ts';
import { readConfig } from '../server/http/config.ts';
import { createMapStore } from '../server/maps/store.ts';
import type { MapLoaderDeps } from '../client/game/maps.ts';
import { wantsLite } from '../client/net/packs.ts';
import { downloadText } from '../client/ui/format.ts';
import { BUILTIN_MAPS } from '../shared/maps/index.ts';
import { downloadBytes, packUrl, type PackIndex, peopleFiles, readPackIndex } from '../shared/packs.ts';
import { workshop } from '../tools/sample-map.ts';
import type { Lock } from '../tools/realistic/fetch.ts';
import { ledger, mergeLocks } from '../tools/realistic/ledger.ts';
import { writeIndex } from '../tools/realistic/pack-index.ts';

const lines: string[] = [];
const say = (m: string, x?: unknown) => { lines.push(m + JSON.stringify(x ?? '')); };
const log: Logger = { info: say, warn: say, error: say };

/** A map that brings all its own props, in a desktop and a lite file that differ only in a comment. */
async function mapFiles(change = false): Promise<[Uint8Array, Uint8Array]> {
  const make = async (lite: boolean) => {
    const b = workshop();
    b.scene.listChildren().find((n) => n.getName() === 'PROP_gramophone')!.dispose();
    b.doc.getRoot().getAsset().generator = lite ? 'lite' : 'desktop';
    if (lite && change) for (const n of b.scene.listChildren()) if (n.getName().startsWith('COL_')) n.setTranslation([0, 0.5, 0]);
    return b.write();
  };
  return [await make(false), await make(true)];
}

let root: string, dir: string, index: PackIndex, full: Uint8Array;
async function fill(at: string, change = false) {
  const [a, b] = await mapFiles(change);
  await mkdir(join(at, 'inn'), { recursive: true });
  await mkdir(join(at, 'people'), { recursive: true });
  await writeFile(join(at, 'inn', 'map.glb'), a);
  await writeFile(join(at, 'inn', 'map.lite.glb'), b);
  await writeFile(join(at, 'people', 'guest.glb'), 'a guest in full detail');
  await writeFile(join(at, 'people', 'guest.lite.glb'), 'a guest');
  await writeFile(join(at, 'people', 'clips.glb'), 'walking');
  return a;
}
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'propergander-packs-'));
  dir = join(root, 'packs');
  full = await fill(dir);
  index = await writeIndex(dir, () => {});
});
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));

describe('the index', () => {
  it('lists maps by folder and title, and picks each variant', () => {
    expect(index.maps).toEqual([{ id: 'inn', name: 'Workshop', file: 'inn/map.glb', lite: 'inn/map.lite.glb' }]);
    // A file with no lighter twin is needed by everyone.
    expect(peopleFiles(index, false).sort()).toEqual(['people/clips.glb', 'people/guest.glb']);
    expect(peopleFiles(index, true).sort()).toEqual(['people/clips.glb', 'people/guest.lite.glb']);
    expect(downloadBytes(index, index.maps[0]!, false)).toBe(full.length + 22 + 7);
  });

  it('refuses variants whose walls differ', async () => {
    const at = join(root, 'differ');
    await fill(at, true);
    await expect(writeIndex(at, () => {})).rejects.toThrow(/different walls/);
  });

  it('refuses names that leave the folder or look like an import', () => {
    const file = { hash: '0'.repeat(16), bytes: 1 };
    const ok = { version: 1, maps: [], files: { 'people/a.glb': file } };
    expect(readPackIndex(ok)).toBe(ok);
    for (const name of ['../a.glb', 'people/../../a', '/etc/a', 'a.glb', 'people\\a.glb']) expect(readPackIndex({ ...ok, files: { [name]: file } }), name).toBeNull();
    expect(readPackIndex({ ...ok, maps: [{ id: 'm_00000000000000aa', name: 'x', file: 'people/a.glb', lite: 'people/a.glb' }] })).toBeNull();
    for (const bad of [null, 1, {}, { version: 2 }]) expect(readPackIndex(bad)).toBeNull();
  });
});

describe('the server', () => {
  it('lists a packed map as built in, and nobody can delete it', async () => {
    const store = await createMapStore({ dir: join(root, 'maps'), log, packsDir: dir });
    expect(store.list().map((m) => m.id)).toEqual([...BUILTIN_MAPS.map((m) => m.id), 'inn']);
    expect(store.list().at(-1)).toMatchObject({ name: 'Workshop', imported: false, style: 'natural', propCount: 48, download: { bytes: full.length + 29 } });
    expect(store.has('inn')).toBe(true);
    const map = (await store.get('inn'))!;
    expect(map.def).toMatchObject({ packed: true, glbUrl: packUrl(index, 'inn/map.glb'), glbLiteUrl: packUrl(index, 'inn/map.lite.glb') });
    expect(map.triangles!.length).toBeGreaterThan(0);
    expect(store.glbPath('inn')).toBeNull();
    expect(await store.remove('inn', 'g_1')).toBe(false);
  }, 60_000);

  it('goes on without packs that are missing, broken or half there', async () => {
    const list = async (packsDir: string) => (await createMapStore({ dir: join(root, 'maps'), log, packsDir })).list().length;
    expect(await list(join(root, 'nowhere'))).toBe(BUILTIN_MAPS.length);
    const at = join(root, 'broken');
    await fill(at);
    await writeIndex(at, () => {});
    await writeFile(join(at, 'inn', 'map.glb'), 'cut short');
    lines.length = 0;
    expect(await list(at)).toBe(BUILTIN_MAPS.length);
    expect(lines.join()).toContain('left out');
    await writeFile(join(at, 'index.json'), '{');
    expect(await list(at)).toBe(BUILTIN_MAPS.length);
  }, 60_000);

  it('serves files for good by their hash, and nothing outside the folder', async () => {
    const maps = await createMapStore({ dir: join(root, 'maps'), log });
    const hub: Hub = { attach: () => {}, inRoom: () => false, publicRooms: () => [], stats: () => ({ rooms: 0, players: 0 }), close: () => {} };
    await writeFile(join(root, 'private.txt'), 'private');
    const config = readConfig({ DATA_DIR: join(root, 'data') }, log);
    const bans = await createBanBook({ file: join(root, 'bans.json'), log, admins: config.admins });
    const settings = await openSettings({ file: join(root, 'settings.json'), log, discord: false });
    const app = await createApp({ config, sessionSecret: 's'.repeat(32), maps, hub, bans, settings, log, clientDir: join(root, 'dist'), packsDir: dir });
    try {
      const base = `http://127.0.0.1:${await app.listen(0)}`;
      const file = await fetch(base + packUrl(index, 'inn/map.glb'));
      expect([file.status, file.headers.get('cache-control'), file.headers.get('content-type'), file.headers.get('content-length')])
        .toEqual([200, 'public, max-age=31536000, immutable', 'model/gltf-binary', String(full.length)]);
      expect(Buffer.from(await file.arrayBuffer()).equals(full)).toBe(true);
      const list = await fetch(`${base}/packs/index.json`);
      expect([list.headers.get('cache-control'), await list.json()]).toEqual(['no-cache', index]);
      expect((await fetch(`${base}/packs/inn/map.glb`)).headers.get('cache-control')).toBe('no-cache');
      for (const p of ['/packs/inn/map.glb?v=0000000000000000', '/packs/%2e%2e%2fprivate.txt', '/packs/..%5cprivate.txt', '/packs/', '/packs/inn', '/packs/%zz']) {
        expect((await fetch(base + p)).status, p).toBe(404);
      }
    } finally {
      await app.close();
    }
  }, 60_000);
});

describe('the client', () => {
  /** Answers like the server, in pieces, and keeps count. */
  const asked: string[] = [];
  let fail = 0;
  /** Keeps a download from finishing, however fast the computer is. */
  let stall = false;
  const server = async (input: string, init?: RequestInit): Promise<Response> => {
    asked.push(input);
    if (input === '/packs/index.json') return Response.json(index);
    const name = input.slice('/packs/'.length).split('?')[0]!;
    if (input !== packUrl(index, name)) return new Response(null, { status: 404 });
    if (fail > 0) { fail--; throw new TypeError('network'); }
    const bytes = await readFile(join(dir, name));
    return new Response(new ReadableStream({
      async start(c) {
        for (let i = 0; i < bytes.length; i += 65536) {
          await new Promise((r) => setImmediate(r));
          while (stall && !init?.signal?.aborted) await new Promise((r) => setTimeout(r, 1));
          if (init?.signal?.aborted) return c.error(init.signal.reason);
          c.enqueue(new Uint8Array(bytes.subarray(i, i + 65536)));
        }
        c.close();
      },
    }));
  };
  const begin = async (lite = false) => {
    vi.resetModules();
    const { createMapLoader } = await import('../client/game/maps.ts');
    const { packFile } = await import('../client/net/packs.ts');
    const seen: Parameters<MapLoaderDeps['onDownload']>[0][] = [];
    const device = { lite };
    const loader = createMapLoader({ nameOf: () => 'x', lite: () => device.lite, onDownload: (s) => seen.push(s) });
    return { loader, seen, device, packFile };
  };
  beforeEach(() => {
    asked.length = 0;
    fail = 0;
    stall = false;
    vi.stubGlobal('fetch', server);
    return () => vi.unstubAllGlobals();
  });
  const count = (part: string) => asked.filter((a) => a.includes(part)).length;

  it('downloads once in the lobby, with progress, and builds the same map as the server', async () => {
    const { loader, seen, packFile } = await begin();
    loader.prefetch('inn');
    const map = await loader.load('inn');
    await vi.waitFor(() => expect(seen.at(-1)).toBeNull());
    const steps = seen.filter((s) => s !== null);
    const total = downloadBytes(index, index.maps[0]!, false);
    expect(steps[0]).toEqual({ done: 0, total });
    expect(steps.at(-1)).toEqual({ done: total, total });
    expect(steps.every((s, i) => i === 0 || s.done >= steps[i - 1]!.done)).toBe(true);

    const theirs = (await (await createMapStore({ dir: join(root, 'maps'), log, packsDir: dir })).get('inn'))!;
    expect(map.triangles).toEqual(theirs.triangles);
    expect(map.def.props).toEqual(theirs.def.props);
    vi.unstubAllGlobals();
    // The renderer reads it from memory.
    expect(map.def.glbUrl).toMatch(/^blob:/);
    expect((await (await fetch(map.def.glbUrl!)).arrayBuffer()).byteLength).toBe(full.length);
    expect(await (await fetch(await packFile('people/guest.glb', false))).text()).toBe('a guest in full detail');
    expect([count('/inn/'), count('/people/')]).toEqual([1, 2]);
  }, 60_000);

  it('takes the lite files where they are enough, and changes over in the lobby only', async () => {
    const { loader, device } = await begin(true);
    await loader.load('inn');
    expect(asked.some((a) => a.includes('inn/map.lite.glb'))).toBe(true);
    device.lite = false;
    await loader.load('inn');
    expect(count('/inn/map.glb')).toBe(0);
    loader.prefetch('inn');
    await loader.load('inn');
    expect(count('/inn/map.glb')).toBe(1);
  }, 60_000);

  it('stops when another map is chosen', async () => {
    const { loader, seen } = await begin();
    stall = true;
    const map = loader.load('inn');
    await vi.waitFor(() => expect(count('/inn/')).toBe(1));
    loader.prefetch(BUILTIN_MAPS[0]!.id);
    await expect(map).rejects.toThrow();
    expect(seen.at(-1)).toBeNull();
    expect(count('/people/')).toBe(0);
  });

  it('tries again after a dropped connection, and says when the server has no such map', async () => {
    const { loader } = await begin();
    fail = 1;
    await loader.load('inn');
    expect(count('/inn/')).toBe(2);
    await expect(loader.load('gone')).rejects.toThrow(/does not have the files/);
  }, 60_000);

  it('picks the lite files for touch and Low, and words the progress', () => {
    expect([wantsLite('low', false), wantsLite('high', true), wantsLite('high', false)]).toEqual([true, true, false]);
    expect(downloadText({ done: 12.9 * 1048576, total: 35 * 1048576 })).toBe('Downloading the map: 12 of 35 MB');
  });
});

describe('the asset record', () => {
  const lock = JSON.parse(readFileSync('tools/realistic/sources.lock.json', 'utf8')) as Lock;

  it('is what docs/ASSETS.md shows', () => {
    // If this fails: npx tsx tools/realistic/ledger.ts
    expect(readFileSync('docs/ASSETS.md', 'utf8')).toBe(ledger(lock));
  });

  it('joins what several branches recorded, unless they disagree', () => {
    const [a, b] = Object.keys(lock) as [string, string];
    expect(mergeLocks([{ [a]: lock[a]! }, { [b]: lock[b]! }, lock])).toEqual(lock);
    const files = Object.fromEntries(Object.entries(lock[a]!.files).map(([n, f]) => [n, { ...f, sha256: 'other' }]));
    expect(() => mergeLocks([lock, { [a]: { ...lock[a]!, files } }])).toThrow(/disagree/);
  });
});
