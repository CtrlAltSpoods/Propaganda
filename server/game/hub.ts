/** Owns every room and every game socket. */
import { randomInt } from 'node:crypto';
import type { WebSocket } from 'ws';
import { DEFAULT_SETTINGS } from '../../shared/constants.ts';
import { createCollisionWorld } from '../../shared/physics/index.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ErrorCode, type ServerMsg } from '../../shared/protocol.ts';
import type { Identity, RoomSummary } from '../../shared/types.ts';
import { isVoiceUp, VOICE_MAX_UP } from '../../shared/voice.ts';
import { hunterModel } from '../../shared/hunters.ts';
import type { BanBook, Hub, LevelBook, Logger, MapStore } from '../contracts.ts';
import { createLevelBook } from '../levels/book.ts';
import { buildNavSliced, createBot } from './bots.ts';
import { Room, type Link, type RoomDeps } from './room.ts';
import { Bucket, CODE_ALPHABET, CODE_LENGTH, cleanCode, MAX_FRAME, mergeSettings, parseClientMsg } from './validate.ts';

export interface HubOptions {
  maps: MapStore;
  log: Logger;
  /** Experience and hunters. Without it they last as long as the hub. */
  levels?: LevelBook;
  /** Remembers every ban, and holds those that cover the whole server. */
  bans?: BanBook;
  /** When false, guests keep the room they are in but may enter no other. Default: always true. */
  guestsAllowed?: () => boolean;
  /** Server clock in ms. Tests pass their own. */
  now?: () => number;
  /** Random numbers in [0, 1). */
  rng?: () => number;
  /** True: nothing runs until `tick()` is called. For tests. */
  manualTick?: boolean;
  createWorld?: RoomDeps['createWorld'];
  createBot?: RoomDeps['createBot'];
  buildNav?: RoomDeps['buildNav'];
}

export interface GameHub extends Hub {
  /** Advances every room to the current time. Runs by itself unless `manualTick` is set. */
  tick(): void;
}

/** Said to a guest while the admin has guests turned off. */
export const GUESTS_OFF = 'This server now needs a Discord sign-in. Sign in with Discord to play.';

const TICK_MS = 1000 / 60;
const MAX_ROOMS = 200;
const PING_EVERY_MS = 3000;
const SILENT_MS = 20_000;
const HELLO_MS = 10_000;
const MAX_BUFFERED = 512 * 1024;
const OPEN = 1;
const BANNED = {
  cheating: 'You were caught cheating in that room, so you cannot come back to it. You can still join or create another.',
  host: 'The host banned you from that room. You can still join or create another.',
};
const NO_WATCHING: Record<Exclude<ReturnType<Room['refusesWatcher']>, 'banned' | 'kicked' | 'locked' | null>, string> = {
  discord_only: 'Only players signed in with Discord can watch. Sign out, then sign in with Discord.',
  no_spectators: 'The host of that room does not allow spectators.',
  room_full: 'That room has all the spectators it can take.',
  no_room: 'No room has that code.',
};

class Conn implements Link {
  ping = 0;
  helloed = false;
  closed = false;
  readonly openedAt: number;
  lastPong: number;
  pingSentAt = 0;
  lastRateError = 0;
  strikes = 0;
  /** Everything a client sends. Movement is at most about 60 messages a second. */
  readonly messages = new Bucket(120, 240);
  /** Creating and joining rooms, which also slows guessing of room codes. */
  readonly joins = new Bucket(0.5, 6);
  /** Voice frames, which arrive about 25 times a second while someone talks. */
  readonly voice = new Bucket(60, 120);

  constructor(readonly ws: WebSocket, readonly identity: Identity, readonly device: string | null, now: number) {
    this.openedAt = now;
    this.lastPong = now;
  }

  send(msg: ServerMsg): void {
    this.raw(JSON.stringify(msg));
  }

  raw(text: string): void {
    if (this.closed || this.ws.readyState !== OPEN) return;
    try {
      this.ws.send(text);
    } catch {
      // The close handler tidies up.
    }
  }

  binary(data: Uint8Array): void {
    if (this.closed || this.ws.readyState !== OPEN) return;
    try {
      this.ws.send(data);
    } catch {
      // The close handler tidies up.
    }
  }

  congested(): boolean {
    return this.ws.bufferedAmount > MAX_BUFFERED;
  }

  error(code: ErrorCode, message: string): void {
    this.send({ t: 'error', code, message });
  }

  close(code: number, reason: string): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.ws.close(code, reason);
    } catch {
      // Already gone.
    }
  }
}

export function createHub(opts: HubOptions): GameHub {
  const { maps, log, bans } = opts;
  const guestsAllowed = opts.guestsAllowed ?? (() => true);
  const now = opts.now ?? Date.now;
  const rng = opts.rng ?? Math.random;
  const levels = opts.levels ?? createLevelBook({ now });
  const conns = new Map<string, Conn>();
  const rooms = new Map<string, Room>();
  /** Which room each person belongs to, connected or not. */
  const memberRoom = new Map<string, Room>();
  let lastPingRound = 0;
  let shut = false;

  const deps: RoomDeps = {
    maps, log, now, rng, levels,
    createWorld: opts.createWorld ?? createCollisionWorld,
    createBot: opts.createBot ?? createBot,
    buildNav: opts.buildNav ?? buildNavSliced,
    onMemberGone: (id) => memberRoom.delete(id),
    onClosed: (room) => {
      rooms.delete(room.code);
      bans?.roomClosed(room.code);
      log.info('Room closed', { room: room.code });
    },
    onBan: (room, ban, device) => bans?.add(room.code, ban, device),
    onHostUnban: (room, id) => bans?.hostLifted(room.code, id),
  };

  bans?.watch({
    lifted: (code, id) => void rooms.get(code)?.pardon(id),
    extended() {
      for (const room of [...rooms.values()]) room.expel(bans.onServer);
    },
  });

  function newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
  }

  function leaveCurrent(conn: Conn): void {
    memberRoom.get(conn.identity.id)?.remove(conn.identity.id, 'left');
  }

  /** Says why this person may not come in. False when they may. A lock does not stop those who are in the room already. */
  function turnAway(conn: Conn, room: Room, belongs = false): boolean {
    const { id } = conn.identity;
    switch (room.shuns(id, conn.device, belongs)) {
      case 'banned':
        conn.error('banned', BANNED[room.banOn(id, conn.device)!.reason]);
        return true;
      case 'kicked':
        conn.error('kicked', `The host removed you from that room. You can come back in ${Math.ceil(room.kickedFor(id) / 1000)} seconds.`);
        return true;
      case 'locked':
        conn.error('locked', 'The host has locked that room, so nobody new can come in.');
        return true;
      default:
        return false;
    }
  }

  function enter(conn: Conn, room: Room, belongs = false): void {
    const refused = room.addHuman(conn.identity, conn, conn.device, belongs);
    if (refused === 'room_full') conn.error('room_full', 'That room is full.');
    else if (refused) turnAway(conn, room, belongs);
    else memberRoom.set(conn.identity.id, room);
  }

  /** Lets someone in to watch. Everything is checked before they give up the room they are in. */
  function watch(conn: Conn, room: Room): void {
    const { id } = conn.identity;
    const belongs = memberRoom.get(id) === room;
    const refuse = (): boolean => {
      if (turnAway(conn, room, belongs)) return true;
      const why = room.refusesWatcher(conn.identity, conn.device, belongs);
      if (why === 'banned' || why === 'kicked' || why === 'locked') return true; // told above
      if (why) conn.error(why, NO_WATCHING[why]);
      return why !== null;
    };
    if (refuse()) return;
    if (belongs && room.humans === 1) return conn.error('bad_request', 'You are the only player here, so there would be nobody to watch.');
    leaveCurrent(conn);
    if (refuse()) return;
    room.addWatcher(conn.identity, conn, conn.device);
    memberRoom.set(id, room);
  }

  function create(conn: Conn, partial: unknown): void {
    if (rooms.size >= MAX_ROOMS) return conn.error('rate_limited', 'The Ministry has no rooms to spare right now. Try again shortly.');
    const fallback = maps.has(DEFAULT_SETTINGS.mapId) ? DEFAULT_SETTINGS.mapId : maps.list()[0]?.id;
    if (!fallback) return conn.error('bad_map', 'There are no maps to play on.');
    const { settings, badMap } = mergeSettings({ ...DEFAULT_SETTINGS, mapId: fallback }, partial, (id) => maps.has(id));
    leaveCurrent(conn);
    const room = new Room(newCode(), settings, deps, partial);
    rooms.set(room.code, room);
    log.info('Room opened', { room: room.code, map: settings.mapId });
    enter(conn, room);
    if (badMap) conn.error('bad_map', 'That map is not on file, so the room uses another.');
  }

  function onMessage(conn: Conn, msg: ClientMsg): void {
    const id = conn.identity.id;
    if (!conn.helloed) {
      if (msg.t !== 'hello') return conn.error('bad_request', 'Say hello first.');
      if (msg.v !== PROTOCOL_VERSION) {
        conn.error('version', 'The game has been updated. Refresh the page to carry on.');
        return conn.close(4002, 'version');
      }
      conn.helloed = true;
      conn.send({ t: 'welcome', id, now: now() });
      conn.send({ t: 'progress', progress: { ...levels.get(id), gain: null } });
      memberRoom.get(id)?.reattach(id, conn);
      return;
    }
    if ((msg.t === 'create' || msg.t === 'join' || msg.t === 'watch' || msg.t === 'quick') && bans?.onServer(id, conn.device)) {
      return conn.error('banned', 'The admin banned you from this server.');
    }
    if ((msg.t === 'create' || msg.t === 'join' || msg.t === 'quick') && conn.identity.kind === 'guest' && !guestsAllowed()) {
      // After a drop the page asks for its own room again, which is no new room.
      const own = memberRoom.get(id);
      if (msg.t !== 'join' || !own || own.code !== cleanCode(msg.code)) return conn.error('not_signed_in', GUESTS_OFF);
    }
    switch (msg.t) {
      case 'hello':
        return;
      case 'ping':
        return conn.send({ t: 'pong', at: msg.at, now: now() });
      case 'create':
        if (!conn.joins.take(now())) return conn.error('rate_limited', 'One moment, then try again.');
        return create(conn, msg.settings);
      case 'join': {
        if (!conn.joins.take(now())) return conn.error('rate_limited', 'One moment, then try again.');
        const code = cleanCode(msg.code);
        const room = code ? rooms.get(code) : undefined;
        if (!room) return conn.error('no_room', 'No room has that code.');
        // Clients rejoin by code after a drop, but hello has already put them back.
        const belongs = memberRoom.get(id) === room;
        // A spectator who asks to join gives up watching to play.
        if (belongs && !room.isWatching(id)) return room.resend(id);
        if (turnAway(conn, room, belongs)) return;
        if (!room.hasSpace) return conn.error('room_full', 'That room is full.');
        leaveCurrent(conn);
        if (room.closed) return conn.error('no_room', 'No room has that code.');
        return enter(conn, room, belongs);
      }
      case 'watch': {
        if (!conn.joins.take(now())) return conn.error('rate_limited', 'One moment, then try again.');
        const code = cleanCode(msg.code);
        const room = code ? rooms.get(code) : undefined;
        if (!room) return conn.error('no_room', 'No room has that code.');
        if (room.isWatching(id)) return room.resend(id);
        return watch(conn, room);
      }
      case 'quick': {
        if (!conn.joins.take(now())) return conn.error('rate_limited', 'One moment, then try again.');
        const current = memberRoom.get(id);
        // Prefer a room still in its lobby, then the busiest.
        const rank = (r: Room) => (r.phase === 'lobby' ? 1000 : 0) + r.humans;
        let best: Room | null = null;
        for (const room of rooms.values()) {
          if (!room.settings.isPublic || !room.hasSpace || room === current || room.shuns(id, conn.device)) continue;
          if (!best || rank(room) > rank(best)) best = room;
        }
        if (!best) return create(conn, { isPublic: true });
        leaveCurrent(conn);
        return enter(conn, best);
      }
      case 'hunter': {
        if (!levels.choose(id, msg.id)) {
          const model = hunterModel(msg.id);
          return conn.error('hunter_locked', model ? `${model.name} unlocks at level ${model.level}.` : 'There is no such hunter.');
        }
        conn.send({ t: 'progress', progress: { ...levels.get(id), gain: null } });
        memberRoom.get(id)?.hunterChosen(id);
        return;
      }
      case 'leave': {
        const room = memberRoom.get(id);
        if (room) room.remove(id, 'left');
        else conn.send({ t: 'left', reason: 'left' });
        return;
      }
      default: {
        const room = memberRoom.get(id);
        if (!room) {
          if (msg.t !== 'input' && msg.t !== 'loaded' && msg.t !== 'camera') conn.error('no_room', 'You are not in a room.');
          return;
        }
        room.handle(id, msg);
      }
    }
  }

  /** Binary frames are voice. Anything wrong with one is dropped without a word: it is only sound. */
  function onVoice(conn: Conn, data: unknown): void {
    if (!conn.helloed) return;
    const frame = Buffer.isBuffer(data) ? data : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
    if (!frame || frame.length > VOICE_MAX_UP || !conn.voice.take(now()) || !isVoiceUp(frame)) return;
    try {
      memberRoom.get(conn.identity.id)?.voice(conn.identity.id, frame);
    } catch (err) {
      log.error('A voice frame could not be passed on', { err: String(err) });
    }
  }

  function onData(conn: Conn, data: unknown, isBinary: boolean): void {
    if (conn.closed) return;
    if (isBinary) return onVoice(conn, data);
    const t = now();
    if (!conn.messages.take(t)) {
      // Honest clients never get here. Keep ignoring, and hang up on a flood.
      if (++conn.strikes > 600) return conn.close(4008, 'rate_limited');
      if (t - conn.lastRateError > 1000) {
        conn.lastRateError = t;
        conn.error('rate_limited', 'You are sending too much. Slow down.');
      }
      return;
    }
    let text: string | null = null;
    if (!isBinary) {
      if (typeof data === 'string') text = data;
      else if (Buffer.isBuffer(data)) text = data.length <= MAX_FRAME * 4 ? data.toString('utf8') : null;
      else if (Array.isArray(data)) {
        const whole = Buffer.concat(data as Buffer[]);
        text = whole.length <= MAX_FRAME * 4 ? whole.toString('utf8') : null;
      } else if (data instanceof ArrayBuffer) text = data.byteLength <= MAX_FRAME * 4 ? Buffer.from(data).toString('utf8') : null;
    }
    const msg = text === null ? null : parseClientMsg(text);
    if (!msg) {
      if (++conn.strikes > 600) return conn.close(4008, 'bad_request');
      return conn.error('bad_request', 'That message made no sense.');
    }
    try {
      onMessage(conn, msg);
    } catch (err) {
      log.error('A message could not be handled', { type: msg.t, err: String(err) });
    }
  }

  function onGone(conn: Conn): void {
    conn.closed = true;
    const id = conn.identity.id;
    if (conns.get(id) !== conn) return; // replaced by a newer socket
    conns.delete(id);
    levels.present(id, false);
    memberRoom.get(id)?.detach(id);
  }

  function attach(ws: WebSocket, identity: Identity, device: string | null = null): void {
    if (shut) return ws.close(1001, 'closing');
    const conn = new Conn(ws, identity, device, now());
    const old = conns.get(identity.id);
    conns.set(identity.id, conn);
    levels.present(identity.id, true);
    if (old) {
      old.error('replaced', 'You joined from another window, so this one was disconnected.');
      old.close(4001, 'replaced');
    }
    ws.on('message', (data, isBinary) => onData(conn, data, isBinary));
    ws.on('pong', () => {
      const t = now();
      conn.lastPong = t;
      if (conn.pingSentAt) conn.ping = conn.ping ? conn.ping * 0.7 + (t - conn.pingSentAt) * 0.3 : t - conn.pingSentAt;
      conn.pingSentAt = 0;
    });
    ws.on('close', () => onGone(conn));
    ws.on('error', (err) => log.warn('Socket error', { err: String(err) }));
  }

  function heartbeat(t: number): void {
    for (const conn of conns.values()) {
      if (t - conn.lastPong > SILENT_MS || (!conn.helloed && t - conn.openedAt > HELLO_MS)) {
        conn.closed = true;
        try {
          conn.ws.terminate();
        } catch {
          // Already gone.
        }
        onGone(conn);
        continue;
      }
      if (conn.ws.readyState !== OPEN) continue;
      try {
        conn.pingSentAt ||= t;
        conn.ws.ping();
      } catch {
        // The close handler tidies up.
      }
    }
  }

  function tick(): void {
    if (shut) return;
    const t = now();
    if (t - lastPingRound >= PING_EVERY_MS) {
      lastPingRound = t;
      heartbeat(t);
    }
    for (const room of [...rooms.values()]) {
      try {
        room.tick(t);
      } catch (err) {
        log.error('A room broke and was closed', { room: room.code, err: String(err), stack: (err as Error)?.stack });
        room.close();
      }
    }
  }

  const timer = opts.manualTick ? null : setInterval(tick, TICK_MS);

  return {
    attach,
    tick,
    inRoom: (id) => memberRoom.has(id),
    publicRooms(): RoomSummary[] {
      const out: RoomSummary[] = [];
      for (const room of rooms.values()) if (room.settings.isPublic && !room.settings.locked) out.push(room.summary());
      return out;
    },
    stats: () => ({ rooms: rooms.size, players: conns.size }),
    close(): void {
      if (shut) return;
      shut = true;
      if (timer) clearInterval(timer);
      for (const room of [...rooms.values()]) room.close();
      for (const conn of conns.values()) conn.close(1001, 'closing');
      conns.clear();
    },
  };
}
