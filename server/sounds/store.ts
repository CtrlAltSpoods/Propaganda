/** Keeps the admin's sounds in the data folder: one file each, and `index.json` that says which is which. */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { type CustomSounds, isSoundId, isTaunt, lengthProblem, MAX_TAUNT_NAME, sizeProblem, SOUND_IDS, type SoundId } from '../../shared/sounds.ts';
import { cleanName } from '../auth/name.ts';
import type { Logger, SoundStore } from '../contracts.ts';
import { probeSound, SoundError } from './probe.ts';

const FILE = /^([a-z_0-9]+)-[0-9a-f]{16}\.(mp3|wav|m4a)$/;
const INDEX = 'index.json';

interface Saved {
  file: string;
  name: string;
  seconds: number;
  bytes: number;
  label?: string;
}

export async function createSoundStore(opts: { dir: string; log: Logger }): Promise<SoundStore> {
  const dir = path.resolve(opts.dir);
  const { log } = opts;
  await mkdir(dir, { recursive: true });
  let saved = await readSaved(dir, log);
  let queue: Promise<unknown> = Promise.resolve();

  /** Changes happen one after another. The index is written last, so a crash leaves the old sound in place. */
  function change(id: SoundId, make: (old: Saved | undefined) => Saved | null, bytes?: Uint8Array): Promise<void> {
    const job = queue.then(async () => {
      const old = saved.get(id);
      const next = make(old);
      if (next && bytes) {
        const partial = path.join(dir, `${next.file}.tmp`);
        await writeFile(partial, bytes);
        await rename(partial, path.join(dir, next.file));
      }
      const after = new Map(saved);
      if (next) after.set(id, next);
      else after.delete(id);
      const temporary = path.join(dir, `${INDEX}.tmp`);
      await writeFile(temporary, JSON.stringify(Object.fromEntries(after), null, 1));
      await rename(temporary, path.join(dir, INDEX));
      saved = after;
      if (old && old.file !== next?.file) {
        await rm(path.join(dir, old.file), { force: true }).catch((e) => log.warn('A replaced sound left a file behind', { file: old.file, error: String(e) }));
      }
    });
    queue = job.catch(() => {});
    return job;
  }
  /** Turns a failure to write into words for the admin. */
  const saving = (id: SoundId, job: Promise<void>) => job.catch((e: unknown) => {
    if (e instanceof SoundError) throw e;
    log.error('A sound could not be saved', { id, error: String(e) });
    throw new SoundError((e as NodeJS.ErrnoException).code === 'ENOSPC'
      ? 'The server has run out of disk space.' : 'The server could not save that. Try again later.');
  });

  return {
    list() {
      const out: CustomSounds = {};
      for (const [id, s] of saved) out[id] = { url: `/api/sounds/${s.file}`, name: s.name, seconds: s.seconds, bytes: s.bytes, ...(s.label && { label: s.label }) };
      return out;
    },
    filePath: (file) => ([...saved.values()].some((s) => s.file === file) ? path.join(dir, file) : null),
    async save(id, bytes, name) {
      const large = sizeProblem(id, bytes.length);
      if (large) throw new SoundError(large);
      const { ext, seconds } = probeSound(bytes);
      const long = lengthProblem(id, seconds);
      if (long) throw new SoundError(long);
      const file = `${id}-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.${ext}`;
      await saving(id, change(id, (old) => ({ file, name, seconds: Math.round(seconds * 100) / 100, bytes: bytes.length, label: old?.label }), bytes));
      log.info('Sound replaced', { id, ext, bytes: bytes.length });
    },
    async label(id, label) {
      if (!isTaunt(id)) throw new SoundError('Only taunts have a name that players see.');
      await saving(id, change(id, (old) => {
        if (!old) throw new SoundError('Upload a sound for this taunt first, then name it.');
        return { ...old, label: label || undefined };
      }));
      log.info('Taunt named', { id });
    },
    async reset(id) {
      if (!saved.has(id)) return;
      await change(id, () => null);
      log.info('Sound back to its default', { id });
    },
  };
}

async function readSaved(dir: string, log: Logger): Promise<Map<SoundId, Saved>> {
  const saved = new Map<SoundId, Saved>();
  let index: Record<string, Partial<Saved> | null>;
  try {
    index = JSON.parse(await readFile(path.join(dir, INDEX), 'utf8')) as typeof index;
    if (!index || typeof index !== 'object') throw new Error('unexpected content');
  } catch (e) {
    // Files are left alone, so that a damaged index can still be repaired by hand.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') log.error('The list of custom sounds could not be read, so the defaults play', { error: String(e) });
    return saved;
  }
  for (const [id, s] of Object.entries(index)) {
    // Never trusts the index as a path.
    if (!isSoundId(id) || typeof s?.file !== 'string' || FILE.exec(s.file)?.[1] !== id) continue;
    const info = await stat(path.join(dir, s.file)).catch(() => null);
    if (!info?.isFile()) {
      log.warn('A custom sound is missing, so its default plays', { id });
      continue;
    }
    const label = isTaunt(id) ? cleanName(s.label, MAX_TAUNT_NAME) : '';
    saved.set(id, { file: s.file, name: String(s.name ?? ''), seconds: Number(s.seconds) || 0, bytes: info.size, label: label || undefined });
  }
  const used = new Set([...saved.values()].map((s) => s.file));
  for (const name of await readdir(dir)) {
    const id = FILE.exec(name.replace(/\.tmp$/, ''))?.[1];
    if (!id || used.has(name) || !(SOUND_IDS as string[]).includes(id)) continue;
    await rm(path.join(dir, name), { force: true }).catch(() => {});
  }
  return saved;
}
