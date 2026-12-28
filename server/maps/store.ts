import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { MAX_GLB_BYTES } from '../../shared/constants.ts';
import { readChoices } from '../../shared/maps/glb-assets.ts';
import { cleanText, MapImportError } from '../../shared/maps/glb.ts';
import { BUILTIN_MAPS, builtinMap, summarise } from '../../shared/maps/index.ts';
import type { LoadedMap, MapSummary, PropChoices } from '../../shared/types.ts';
import type { Logger, MapStore } from '../contracts.ts';
import { loadPackedMaps } from './packs.ts';
import type { ParseJob, ParseResult } from './worker.ts';

export const STORE_LIMITS = {
  /** Kept maps, so that uploads cannot fill the disk. */
  maps: 200,
  mapsPerOwner: 20,
  totalBytes: 20 * 1024 ** 3,
  /** Uploads that may wait while another is read; each holds its file in memory. */
  waiting: 3,
  parseMs: 90_000,
  /** Collision data kept in memory for maps in use recently. */
  cacheBytes: 192 * 1024 ** 2,
  cacheMaps: 8,
} as const;

const ID = /^m_[0-9a-f]{16}$/;

/** What is saved next to each GLB, as `<id>.json`. */
interface Saved {
  summary: MapSummary;
  ownerId: string;
  createdAt: number;
  bytes: number;
  /** Which assets the uploader made props, or stopped being props. */
  propChoices?: PropChoices;
}

/** `packsDir` holds the maps that ship as baked files; without it there are none. */
export async function createMapStore(opts: { dir: string; log: Logger; packsDir?: string }): Promise<MapStore> {
  const dir = resolve(opts.dir);
  const { log } = opts;
  await mkdir(dir, { recursive: true });
  const saved = await readSaved(dir, log);
  // Kept in memory for good: there are few, and any room may pick one.
  const packed = opts.packsDir ? await loadPackedMaps(resolve(opts.packsDir), log, parseInWorker) : new Map<string, never>();
  const glbFile = (id: string) => join(dir, `${id}.glb`);
  const jsonFile = (id: string) => join(dir, `${id}.json`);

  // ---- parsed maps, most recently used last
  const cache = new Map<string, LoadedMap>();
  const loading = new Map<string, Promise<LoadedMap | null>>();
  const size = (m: LoadedMap) => m.triangles?.byteLength ?? 0;
  const remember = (id: string, map: LoadedMap) => {
    cache.delete(id);
    cache.set(id, map);
    let total = [...cache.values()].reduce((n, m) => n + size(m), 0);
    for (const [old, m] of cache) {
      if (old === id || (total <= STORE_LIMITS.cacheBytes && cache.size <= STORE_LIMITS.cacheMaps)) break;
      cache.delete(old);
      total -= size(m);
    }
  };

  const load = async (id: string, entry: Saved): Promise<LoadedMap | null> => {
    try {
      const { map } = await parseInWorker({ file: glbFile(id), opts: { id, name: entry.summary.name, glbUrl: glbUrl(id), propChoices: entry.propChoices } });
      // Not if it was deleted or its props were changed meanwhile.
      if (saved.get(id) === entry) remember(id, map);
      return map;
    } catch (e) {
      log.error('A saved map could not be read', { id, error: String(e) });
      return null;
    }
  };

  // ---- imports, one at a time
  let queue: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  const checkRoom = (ownerId: string, bytes: number) => {
    const all = [...saved.values()];
    if (all.filter((s) => s.ownerId === ownerId).length >= STORE_LIMITS.mapsPerOwner) {
      throw new MapImportError(`You already have ${STORE_LIMITS.mapsPerOwner} maps here. Delete one first.`);
    }
    if (all.length >= STORE_LIMITS.maps || all.reduce((n, s) => n + s.bytes, bytes) > STORE_LIMITS.totalBytes) {
      throw new MapImportError('The server has no room for more maps. An older one must be deleted first.');
    }
  };

  const writeEntry = async (id: string, entry: Saved) => {
    await writeFile(`${jsonFile(id)}.tmp`, JSON.stringify(entry));
    await rename(`${jsonFile(id)}.tmp`, jsonFile(id));
  };

  /** Reading a map takes a lot of memory, so these jobs run one after another. */
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    if (waiting > STORE_LIMITS.waiting) throw new MapImportError('Several maps are being imported already. Try again in a minute.');
    waiting++;
    const job = queue.then(work).finally(() => waiting--);
    queue = job.catch(() => {});
    return job;
  };

  const chooseNow = async (id: string, choices: PropChoices, ownerId: string) => {
    const old = saved.get(id);
    if (old?.ownerId !== ownerId) return null;
    const { map, warnings } = await parseInWorker({ file: glbFile(id), opts: { id, name: old.summary.name, glbUrl: glbUrl(id), propChoices: choices } });
    if (saved.get(id) !== old) return null;
    const { propChoices: _, ...rest } = old;
    const entry: Saved = { ...rest, summary: summarise(map.def, ownerId), ...(map.def.propChoices && { propChoices: map.def.propChoices }) };
    try {
      await writeEntry(id, entry);
    } catch (e) {
      log.error('Prop choices could not be saved', { id, error: String(e) });
      throw new MapImportError('The server could not save the change. Try again later.');
    }
    if (saved.get(id) !== old) {
      // Deleted while its description was being written.
      await rm(jsonFile(id), { force: true }).catch(() => {});
      return null;
    }
    saved.set(id, entry);
    loading.delete(id);
    remember(id, map);
    log.info('Map props changed', { id, props: map.def.props.length });
    return { summary: entry.summary, warnings };
  };

  const importNow = async (bytes: Uint8Array, name: string, ownerId: string) => {
    checkRoom(ownerId, bytes.length);
    const id = `m_${randomBytes(8).toString('hex')}`;
    const temporary = `${glbFile(id)}.tmp`;
    try {
      await writeFile(temporary, bytes, { flag: 'wx' });
      const { map, warnings } = await parseInWorker({ file: temporary, opts: { id, name, glbUrl: glbUrl(id), checkAll: true } });
      // A BSP was converted by the worker, so the file kept is not the one sent.
      const entry: Saved = { summary: summarise(map.def, ownerId), ownerId, createdAt: Date.now(), bytes: (await stat(temporary)).size };
      // The JSON goes last: a GLB without one is an unfinished import.
      await rename(temporary, glbFile(id));
      await writeEntry(id, entry);
      saved.set(id, entry);
      remember(id, map);
      log.info('Map imported', { id, bytes: bytes.length, props: map.def.props.length });
      return { summary: entry.summary, warnings };
    } catch (e) {
      await Promise.all([temporary, glbFile(id), `${jsonFile(id)}.tmp`].map((f) => rm(f, { force: true }).catch(() => {})));
      if (e instanceof MapImportError) throw e;
      log.error('Map import failed', { error: String(e) });
      throw new MapImportError((e as NodeJS.ErrnoException).code === 'ENOSPC'
        ? 'The server has run out of disk space.' : 'The server could not save the map. Try again later.');
    }
  };

  return {
    list: () => [
      ...BUILTIN_MAPS.map((m) => summarise(m)),
      ...[...packed.values()].map((p) => p.summary),
      ...[...saved.values()].sort((a, b) => b.createdAt - a.createdAt).map((s) => s.summary),
    ],
    has: (id) => builtinMap(id) !== null || packed.has(id) || saved.has(id),
    get: async (id) => {
      const def = builtinMap(id);
      if (def) return { def };
      const pack = packed.get(id);
      if (pack) return pack.map;
      const entry = saved.get(id);
      if (!entry) return null;
      const ready = cache.get(id);
      if (ready) {
        remember(id, ready);
        return ready;
      }
      let job = loading.get(id);
      if (!job) {
        const mine = load(id, entry).finally(() => { if (loading.get(id) === mine) loading.delete(id); });
        job = mine;
        loading.set(id, job);
      }
      return job;
    },
    importGlb: async (bytes, name, ownerId) => {
      if (bytes.length > MAX_GLB_BYTES) throw new MapImportError(`The file is too big. The limit is ${MAX_GLB_BYTES / 1024 / 1024} MB.`);
      const title = cleanText(name, 40);
      if (!title) throw new MapImportError('Give the map a name.');
      checkRoom(ownerId, bytes.length);
      return enqueue(() => importNow(bytes, title, ownerId));
    },
    propChoices: (id) => saved.get(id)?.propChoices ?? null,
    setPropChoices: async (id, choices, ownerId) => {
      if (saved.get(id)?.ownerId !== ownerId) return null;
      const clean = readChoices(choices);
      if (!clean) throw new MapImportError('Those choices could not be read.');
      return enqueue(() => chooseNow(id, clean, ownerId));
    },
    glbPath: (id) => (saved.has(id) ? glbFile(id) : null),
    remove: async (id, ownerId) => {
      if (saved.get(id)?.ownerId !== ownerId) return false;
      saved.delete(id);
      cache.delete(id);
      // JSON first, so a half-finished delete is cleared up at the next start.
      for (const file of [jsonFile(id), glbFile(id)]) {
        await rm(file, { force: true }).catch((e) => log.warn('A deleted map left a file behind', { id, error: String(e) }));
      }
      return true;
    },
  };
}

const glbUrl = (id: string) => `/api/maps/${id}/file.glb`;

async function readSaved(dir: string, log: Logger): Promise<Map<string, Saved>> {
  const saved = new Map<string, Saved>();
  const names = new Set(await readdir(dir));
  for (const name of names) {
    // Only ever touch files this store could have made.
    const m = /^(m_[0-9a-f]{16})\.(glb|json)(\.tmp)?$/.exec(name);
    if (!m) continue;
    const id = m[1]!;
    if (m[3] || !names.has(`${id}.json`) || !names.has(`${id}.glb`)) {
      await rm(join(dir, name), { force: true }).catch(() => {});
      continue;
    }
    if (m[2] !== 'json') continue;
    try {
      const entry = JSON.parse(await readFile(join(dir, name), 'utf8')) as Saved;
      if (entry.summary?.id !== id || !ID.test(id) || typeof entry.summary.name !== 'string' || typeof entry.ownerId !== 'string') throw new Error('unexpected content');
      entry.bytes = (await stat(join(dir, `${id}.glb`))).size;
      entry.createdAt = Number(entry.createdAt) || 0;
      const choices = entry.propChoices === undefined ? null : readChoices(entry.propChoices);
      if (choices) entry.propChoices = choices;
      else delete entry.propChoices;
      saved.set(id, entry);
    } catch (e) {
      log.warn('Skipped a saved map', { id, error: String(e) });
    }
  }
  return saved;
}

/** The worker needs its own TypeScript loader; the parent's options are not always passed on. */
const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;

function parseInWorker(job: ParseJob): Promise<{ map: LoadedMap; warnings: string[] }> {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      workerData: job, execArgv: ['--import', tsx], resourceLimits: { maxOldGenerationSizeMb: 1536 },
    });
    // Do not hold up shutdown.
    worker.unref();
    const finish = (act: () => void) => {
      clearTimeout(timer);
      worker.removeAllListeners();
      worker.on('error', () => {});
      void worker.terminate();
      act();
    };
    const timer = setTimeout(() => finish(() => fail(new MapImportError('The map took too long to read. Simplify it and try again.'))), STORE_LIMITS.parseMs);
    timer.unref();
    worker.on('message', (r: ParseResult) => finish(() => {
      if (r.ok) done({ map: r.map, warnings: r.warnings });
      else fail(r.forPlayers ? new MapImportError(r.message) : new Error(r.message));
    }));
    worker.on('error', (e: NodeJS.ErrnoException) => finish(() => fail(
      e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? new MapImportError('The map is too big for the server to read. Simplify it and try again.') : e,
    )));
    worker.on('exit', (code) => finish(() => fail(new Error(`The map reader stopped (${code})`))));
  });
}
