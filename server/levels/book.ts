/**
 * Everyone's experience and chosen hunter, kept in one file in the data folder.
 * Only Discord accounts are saved. Guests have a level while they play, in
 * memory, and it is forgotten soon after they go.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_HUNTER, unlocked } from '../../shared/hunters.ts';
import { levelFor, XP } from '../../shared/levels.ts';
import type { LevelBook, Logger } from '../contracts.ts';

const DAY_MS = 24 * 3600_000;
/** A guest who is back within this time, after a reload or a lost connection, still has their level. */
export const GUEST_MS = 5 * 60_000;
const isGuest = (id: string): boolean => id.startsWith('g_');
/** Changes come in bursts at the end of a round, and are saved together. */
const SAVE_AFTER_MS = 1000;

interface Saved {
  xp: number;
  hunter: string;
  /** The day, counted from 1970, on which `bots` was earned without other people. */
  day: number;
  bots: number;
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);

function readSaved(v: unknown): Saved | null {
  if (typeof v !== 'object' || v === null) return null;
  const s = v as Partial<Saved>;
  return {
    xp: count(s.xp), hunter: typeof s.hunter === 'string' ? s.hunter : DEFAULT_HUNTER,
    day: count(s.day), bots: count(s.bots),
  };
}

export async function openLevelBook(opts: { file: string; log: Logger; now?: () => number }): Promise<LevelBook> {
  const { file, log } = opts;
  const now = opts.now ?? Date.now;
  const players = new Map<string, Saved>();
  const text = await readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (text !== null) {
    try {
      const { players: all } = JSON.parse(text) as { players: Record<string, unknown> };
      for (const [id, v] of Object.entries(all)) {
        const s = readSaved(v);
        if (s && !isGuest(id)) players.set(id, s);
      }
    } catch (err) {
      const aside = `${file}.broken-${now()}`;
      log.error('The levels could not be read. They were set aside and a new file begun', { file: aside, error: String(err) });
      players.clear();
      await rename(file, aside);
    }
  }

  let dirty = false;
  let timer: NodeJS.Timeout | null = null;
  let writing: Promise<boolean> | null = null;
  async function write(): Promise<boolean> {
    let ok = true;
    // Changes made during a write go into the next one.
    while (dirty && ok) {
      dirty = false;
      try {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify({ version: 1, players: Object.fromEntries([...players].filter(([id]) => !isGuest(id))) }), { mode: 0o600 });
        await rename(`${file}.tmp`, file);
      } catch (err) {
        ok = false;
        dirty = true;
        log.error('The levels could not be saved', { error: String(err) });
      }
    }
    writing = null;
    return ok;
  }
  const flush = (): Promise<boolean> => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!writing && !dirty) return Promise.resolve(true);
    return (writing ??= write());
  };
  return createLevelBook({
    players, now, flush,
    changed() {
      dirty = true;
      if (timer) return;
      timer = setTimeout(() => void flush(), SAVE_AFTER_MS);
      timer.unref();
    },
  });
}

/** Without the options, levels last as long as the server runs. */
export function createLevelBook(opts: {
  players?: Map<string, Saved>; now?: () => number; changed?: () => void; flush?: () => Promise<boolean>;
} = {}): LevelBook {
  const players = opts.players ?? new Map<string, Saved>();
  const now = opts.now ?? Date.now;
  /** Guests with a level who are not connected, and since when. */
  const left = new Map<string, number>();
  const drop = (id: string): void => {
    if (now() - (left.get(id) ?? Infinity) <= GUEST_MS) return;
    if (!left.delete(id)) return;
    players.delete(id);
  };
  const edit = (id: string): Saved => {
    let s = players.get(id);
    if (!s) players.set(id, (s = { xp: 0, hunter: DEFAULT_HUNTER, day: 0, bots: 0 }));
    if (!isGuest(id)) opts.changed?.();
    return s;
  };
  return {
    get(id) {
      const s = players.get(id);
      const xp = s?.xp ?? 0;
      // Looked at each time, because a level can be lost again and the list of hunters can change.
      return { xp, hunter: s && unlocked(s.hunter, levelFor(xp)) ? s.hunter : DEFAULT_HUNTER };
    },
    award(id, xp, alone) {
      let given = Math.max(0, Math.floor(xp));
      const today = Math.floor(now() / DAY_MS);
      const had = players.get(id);
      const used = had?.day === today ? had.bots : 0;
      if (alone) given = Math.min(given, Math.max(0, XP.botsPerDay - used));
      if (!given) return 0;
      const s = edit(id);
      s.xp += given;
      if (alone) {
        s.day = today;
        s.bots = used + given;
      }
      return given;
    },
    takeBack(id, xp) {
      if (xp <= 0 || !players.has(id)) return;
      const s = edit(id);
      s.xp = Math.max(0, s.xp - xp);
    },
    choose(id, hunter) {
      if (!unlocked(hunter, levelFor(players.get(id)?.xp ?? 0))) return false;
      if ((players.get(id)?.hunter ?? DEFAULT_HUNTER) !== hunter) edit(id).hunter = hunter;
      return true;
    },
    present(id, here) {
      if (!isGuest(id)) return;
      if (here) {
        drop(id);
        left.delete(id);
      } else {
        for (const other of [...left.keys()]) drop(other);
        if (players.has(id)) left.set(id, now());
      }
    },
    flush: opts.flush ?? (() => Promise.resolve(true)),
  };
}
