/**
 * Every ban, current and past, kept in one file in the data folder. Rooms
 * decide who may enter them; this remembers what they did, and holds the bans
 * that the admin extended to the whole server.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Ban, BanRecord } from '../../shared/types.ts';
import type { BanBook, BanWatcher, Logger } from '../contracts.ts';

/** Past bans are forgotten after this long, and the oldest when there are too many. Current ones never are. */
export const PAST_MS = 90 * 24 * 3600_000;
export const MAX_PAST = 500;

/** `device` marks the browser. It never leaves the server. */
type Saved = BanRecord & { device: string | null };

function readRecord(value: unknown): Saved | null {
  const r = value as Partial<Saved> | null;
  const ended = r?.ended ?? null;
  if (typeof r !== 'object' || !r || typeof r.id !== 'string' || typeof r.playerId !== 'string' || typeof r.name !== 'string'
    || typeof r.room !== 'string' || typeof r.at !== 'number' || (r.reason !== 'cheating' && r.reason !== 'host')
    || (ended !== null && (typeof ended.at !== 'number' || !['admin', 'host', 'room'].includes(ended.how)))) return null;
  return {
    id: r.id, playerId: r.playerId, name: r.name, reason: r.reason, room: r.room, at: r.at, server: r.server === true,
    ended: ended && { at: ended.at, how: ended.how }, device: typeof r.device === 'string' ? r.device : null,
    ...(typeof r.detail === 'string' && { detail: r.detail.slice(0, 300) }),
  };
}

/** `admins` can never be banned from the whole server, even through a browser they share with someone who is. */
export async function createBanBook(opts: {
  file: string; log: Logger; admins: ReadonlySet<string>; now?: () => number;
}): Promise<BanBook> {
  const { file, log, admins } = opts;
  const now = opts.now ?? Date.now;
  /** Oldest first. */
  let records: Saved[] = [];
  let watcher: BanWatcher | null = null;

  // ---- the file
  let dirty = false;
  let writing: Promise<boolean> | null = null;

  async function write(): Promise<boolean> {
    let ok = true;
    // Changes made during a write go into the next one.
    while (dirty && ok) {
      dirty = false;
      try {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify({ version: 1, bans: records }), { mode: 0o600 });
        await rename(`${file}.tmp`, file);
      } catch (err) {
        ok = false;
        dirty = true;
        log.error('The ban list could not be saved', { error: String(err) });
      }
    }
    writing = null;
    return ok;
  }
  const flush = (): Promise<boolean> => {
    if (!writing && !dirty) return Promise.resolve(true);
    return (writing ??= write());
  };

  function changed(): void {
    const t = now();
    let past = records.filter((r) => r.ended).length;
    records = records.filter((r) => {
      if (!r.ended || (past <= MAX_PAST && t - r.ended.at <= PAST_MS)) return true;
      past--;
      return false;
    });
    dirty = true;
    void flush();
  }

  const text = await readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (text !== null) {
    try {
      const { bans } = JSON.parse(text) as { bans: unknown[] };
      records = bans.map(readRecord).filter((r) => r !== null);
    } catch (err) {
      log.error('The ban list could not be read. It was set aside and a new one begun', { file: `${file}.broken`, error: String(err) });
      await rename(file, `${file}.broken`);
    }
    // Rooms do not outlive the server, and nor do the bans that were only theirs.
    let closed = false;
    for (const r of records) {
      if (r.ended || r.server) continue;
      r.ended = { at: now(), how: 'room' };
      closed = true;
    }
    if (closed) changed();
  }

  const find = (id: string) => records.find((r) => r.id === id);
  const inRoom = (room: string) => records.filter((r) => r.room === room && !r.ended && !r.server);

  return {
    watch(w) { watcher = w; },
    add(room: string, ban: Ban, device) {
      records.push({
        id: randomBytes(9).toString('base64url'), playerId: ban.id, name: ban.name, reason: ban.reason, room, at: now(),
        server: false, ended: null, device, ...(ban.detail && { detail: ban.detail }),
      });
      changed();
    },
    hostLifted(room, playerId) {
      const open = inRoom(room).filter((r) => r.playerId === playerId);
      for (const r of open) r.ended = { at: now(), how: 'host' };
      if (open.length) changed();
    },
    roomClosed(room) {
      const open = inRoom(room);
      for (const r of open) r.ended = { at: now(), how: 'room' };
      if (open.length) changed();
    },
    onServer(playerId, device) {
      if (admins.has(playerId)) return false;
      return records.some((r) => r.server && !r.ended && (r.playerId === playerId || (device !== null && r.device === device)));
    },
    list: () => records.map(({ device: _, ...r }) => ({ ...r })).reverse(),
    lift(id) {
      const r = find(id);
      if (!r) return 'missing';
      if (r.ended) return 'done';
      r.ended = { at: now(), how: 'admin' };
      changed();
      watcher?.lifted(r.room, r.playerId);
      return 'ok';
    },
    extend(id) {
      const r = find(id);
      if (!r) return 'missing';
      if (admins.has(r.playerId)) return 'admin';
      if (records.some((o) => o.server && !o.ended && o.playerId === r.playerId)) return 'done';
      r.server = true;
      r.ended = null;
      changed();
      watcher?.extended();
      return 'ok';
    },
    forget(id) {
      const r = find(id);
      if (!r) return 'missing';
      if (!r.ended) return 'current';
      records = records.filter((o) => o !== r);
      changed();
      return 'ok';
    },
    flush,
  };
}
