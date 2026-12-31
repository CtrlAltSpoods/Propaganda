import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import {
  HUNTER_HP, LOADING_TIMEOUT_MS, MATCH_END_MS, ROUND_END_MS, SCORE_CATCH, SCORE_SURVIVE, SHOT_COOLDOWN_MS,
  SHOT_DAMAGE, STEP, WRONG_HIT_COST,
} from '../shared/constants.ts';
import { rayBox } from '../shared/geometry.ts';
import type { CollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { ActiveProp, Identity, InputCmd, LoadedMap, MapDef, PropChoices, RolePreference, RoomState, Vec3 } from '../shared/types.ts';
import type { BanBook, LevelBook, Logger, MapStore } from '../server/contracts.ts';
import { createBanBook } from '../server/admin/bans.ts';
import { buildNav } from '../server/game/bots.ts';
import { History } from '../server/game/combat.ts';
import { createHub, type GameHub } from '../server/game/hub.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { Room } from '../server/game/room.ts';
import { Bucket, cleanChat, cleanCode, mergeSettings, parseClientMsg } from '../server/game/validate.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';

// ------------------------------------------------------------------ fakes

const look = {
  skyTop: '#000000', skyHorizon: '#000000', fog: '#000000', fogNear: 1, fogFar: 2, sunColor: '#ffffff',
  sunIntensity: 1, sunDir: [0, 1, 0] as Vec3, ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
};

/** A flat field. Hunters start at z = +10 looking along -Z at a crate; props start beyond it. */
const field: MapDef = {
  id: 'field', name: 'Test Field', tagline: '', description: '', look,
  bounds: { min: [-30, -1, -30], max: [30, 10, 30] }, killY: -5, pieces: [],
  props: [
    { prop: 'crate', pos: [0, 0, 0], yaw: 0 },
    { prop: 'barrel', pos: [6, 0, -10], yaw: 0 },
  ],
  posters: [], lamps: [],
  spawns: { props: [{ pos: [0, 0, -10], yaw: 0 }], hunters: [{ pos: [0, 0, 10], yaw: 0 }] },
};

function fakeMaps(): MapStore {
  const loaded: LoadedMap = { def: field };
  return {
    list: () => [{ id: field.id, name: field.name, tagline: '', description: '', imported: false, propCount: field.props.length }],
    has: (id) => id === field.id,
    get: async (id) => (id === field.id ? loaded : null),
    importGlb: async () => { throw new Error('not here'); },
    glbPath: () => null,
    propChoices: () => null, setPropChoices: async () => null,
    remove: async () => false,
  };
}

/** Flat ground at y = 0; real props are boxes. Movement is exact, which makes distances easy to check. */
function fakeWorld(map: LoadedMap, active: readonly ActiveProp[]): CollisionWorld {
  return {
    step(state, cmd, params) {
      if (!params.frozen) {
        const speed = cmd.buttons & 2 ? params.sprintSpeed : params.walkSpeed;
        const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
        state.vel[0] = (-s * cmd.mz + c * cmd.mx) * speed;
        state.vel[2] = (-c * cmd.mz - s * cmd.mx) * speed;
        state.pos[0] += state.vel[0] * STEP;
        state.pos[2] += state.vel[2] * STEP;
      } else state.vel[0] = state.vel[2] = 0;
      state.pos[1] = Math.max(0, state.pos[1] - 10 * STEP);
      state.grounded = state.pos[1] === 0;
    },
    raycast(origin, dir, max) {
      let best: { distance: number; propIndex: number } | null = null;
      if (dir[1] < 0) {
        const d = -origin[1] / dir[1];
        if (d <= max) best = { distance: d, propIndex: -1 };
      }
      for (const a of active) {
        const d = rayBox(origin, dir, a.pos, a.yaw, getProp(map, a.prop)!.size);
        if (d !== null && d <= max && (!best || d < best.distance)) best = { distance: d, propIndex: a.index };
      }
      if (!best) return null;
      const point: Vec3 = [origin[0] + dir[0] * best.distance, origin[1] + dir[1] * best.distance, origin[2] + dir[2] * best.distance];
      return { ...best, point, normal: [0, 1, 0] };
    },
    fits: () => true,
    unstick: (pos) => pos,
    dispose() {},
  };
}

class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMsg[] = [];
  closedWith: number | null = null;
  send(text: string) { this.sent.push(JSON.parse(text) as ServerMsg); }
  close(code = 1000) {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.closedWith = code;
    this.emit('close');
  }
  terminate() { this.close(1006); }
  ping() { this.emit('pong'); }
}

const quiet: Logger = { info() {}, warn() {}, error(msg, extra) { console.error(msg, extra); } };

class Harness {
  t = 1_000_000;
  hub: GameHub;
  constructor(seed = 7, maps = fakeMaps(), bans?: BanBook, levels?: LevelBook) {
    let a = seed;
    const rng = () => {
      a = (a * 1664525 + 1013904223) >>> 0;
      return a / 4294967296;
    };
    this.hub = createHub({ maps, bans, levels, log: quiet, now: () => this.t, rng, manualTick: true, createWorld: fakeWorld, buildNav });
  }
  /** Advances the clock in 1/60 s ticks. */
  run(ms: number) {
    const end = this.t + ms;
    while (this.t < end) {
      this.t += 1000 / 60;
      this.hub.tick();
    }
  }
  async settle() {
    await new Promise((r) => setTimeout(r, 0));
    this.hub.tick();
  }
  join(name: string, hello = true, device?: string): Client {
    const c = new Client(this, { id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }, device);
    if (hello) c.say({ t: 'hello', v: PROTOCOL_VERSION });
    return c;
  }
}

class Client {
  ws = new FakeSocket();
  seq = 0;
  constructor(readonly h: Harness, readonly identity: Identity, device?: string) {
    h.hub.attach(this.ws as unknown as WebSocket, identity, device);
  }
  get id() { return this.identity.id; }
  say(msg: ClientMsg) { this.ws.emit('message', Buffer.from(JSON.stringify(msg)), false); }
  sayRaw(text: string) { this.ws.emit('message', Buffer.from(text), false); }
  all<T extends ServerMsg['t']>(t: T) { return this.ws.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]; }
  last<T extends ServerMsg['t']>(t: T) { return this.all(t).at(-1); }
  get room(): RoomState { return this.last('room')!.room; }
  get me() { return this.room.players.find((p) => p.id === this.id)!; }
  get self() { return this.last('snap')!.self!; }
  clear() { this.ws.sent.length = 0; }
  events() { return this.all('snap').flatMap((s) => s.events); }
  /** Moves for n steps at the pace a real client sends them. */
  walk(n: number, partial: Partial<InputCmd> = {}) {
    for (let i = 0; i < n; i++) {
      this.move(1, partial);
      this.h.run(1);
    }
  }
  move(n: number, partial: Partial<InputCmd> = {}) {
    const cmds: InputCmd[] = [];
    for (let i = 0; i < n; i++) cmds.push({ seq: ++this.seq, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, ...partial });
    for (let i = 0; i < cmds.length; i += 30) this.say({ t: 'input', cmds: cmds.slice(i, i + 30) });
  }
}

/** Two players in a started round, loaded and in the hiding phase. */
async function startedPair(settings: Partial<typeof DEFAULT_SETTINGS> = {}, levels?: LevelBook) {
  const h = new Harness(7, fakeMaps(), undefined, levels);
  const a = h.join('ann'), b = h.join('bob');
  a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 2, ...settings } });
  h.hub.tick();
  b.say({ t: 'join', code: a.room.code });
  a.say({ t: 'start' });
  await h.settle();
  for (const c of [a, b]) c.say({ t: 'loaded', round: 1 });
  h.run(50);
  const hunter = a.last('round')!.role === 'hunter' ? a : b;
  const prop = hunter === a ? b : a;
  return { h, a, b, hunter, prop };
}

// ------------------------------------------------------------------ tests

describe('validation', () => {
  it('rejects malformed messages', () => {
    for (const raw of [
      '', 'null', '[]', '{}', '{"t":5}', '{"t":"nope"}', '{"t":"hello"}', '{"t":"join","code":5}',
      '{"t":"input","cmds":[]}', '{"t":"input","cmds":[{"seq":1,"mx":"1","mz":0,"yaw":0,"pitch":0,"buttons":0}]}',
      '{"t":"input","cmds":[{"seq":1,"mx":0,"mz":0,"yaw":1e999,"pitch":0,"buttons":0}]}',
      '{"t":"input","cmds":[{"seq":-1,"mx":0,"mz":0,"yaw":0,"pitch":0,"buttons":0}]}',
      '{"t":"taunt","id":99}', '{"t":"prefer"}', '{"t":"prefer","role":"spectator"}', '{"t":"shoot","yaw":null,"pitch":0,"at":0}', '{"t":"disguise","propIndex":1.5}',
      `{"t":"chat","text":"${'x'.repeat(20_000)}"}`,
    ]) expect(parseClientMsg(raw), raw).toBeNull();
    expect(parseClientMsg(JSON.stringify({ t: 'input', cmds: new Array(33).fill({ seq: 1, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0 }) }))).toBeNull();
  });

  it('clamps movement and drops unknown fields', () => {
    const m = parseClientMsg('{"t":"input","admin":true,"cmds":[{"seq":3,"mx":9,"mz":-9,"yaw":1,"pitch":7,"buttons":255,"speed":50}]}');
    expect(m).toEqual({ t: 'input', cmds: [{ seq: 3, mx: 1, mz: -1, yaw: 1, pitch: Math.PI / 2, buttons: 7 }] });
  });

  it('keeps settings inside their limits', () => {
    const { settings, badMap } = mergeSettings(DEFAULT_SETTINGS, {
      mapId: '../../etc', maxPlayers: 999, rounds: -4, hideSeconds: 'x', huntSeconds: NaN, bots: 50, hunters: 2.4, isPublic: 'yes',
    }, () => false);
    expect(badMap).toBe(true);
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, maxPlayers: 16, rounds: 1, bots: 12, hunters: 2 });
  });

  it('cleans chat and room codes', () => {
    expect(cleanChat('  hi\u0000\nthere\u202e  ')).toBe('hi there');
    expect(cleanChat('\n\t')).toBe('');
    expect(cleanCode(' abcde ')).toBe('ABCDE');
    expect(cleanCode('ABCD1')).toBeNull();
    expect(cleanCode('ABCDEF')).toBeNull();
  });

  it('meters with a token bucket', () => {
    const b = new Bucket(10, 3);
    expect([b.take(0), b.take(0), b.take(0), b.take(0)]).toEqual([true, true, true, false]);
    expect(b.take(100)).toBe(true);
    expect(b.take(100)).toBe(false);
  });

  it('interpolates history the way clients do', () => {
    const hist = new History();
    hist.push(1000, [0, 0, 0], 0, null);
    hist.push(1050, [1, 0, 0], 1, null);
    expect(hist.at(1025)!.pos[0]).toBeCloseTo(0.5);
    expect(hist.at(900)!.pos[0]).toBe(0);
    expect(hist.at(2000)!.pos[0]).toBe(1);
  });
});

describe('cheating', () => {
  it('names the cheater to everyone, removes them, and keeps them out until there is a new room', async () => {
    const h = new Harness();
    const a = h.join('ann', true, 'laptop'), b = h.join('bob', true, 'phone'), c = h.join('cat', true, 'tablet');
    a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, hunters: 1 } });
    h.hub.tick();
    const { code } = a.room;
    b.say({ t: 'join', code });
    c.say({ t: 'join', code });
    a.say({ t: 'start' });
    await h.settle();
    for (const p of [a, b, c]) p.say({ t: 'loaded', round: 1 });
    h.run(50);
    const cheat = [a, b, c].find((p) => p.me.role === 'hunter')!;
    const others = [a, b, c].filter((p) => p !== cheat);
    cheat.say({ t: 'tampered', what: 'blindfold' });
    h.run(50);
    for (const p of [a, b, c]) expect(p.all('cheater')).toEqual([{ t: 'cheater', id: cheat.id, name: cheat.identity.name }]);
    expect(cheat.last('left')!.reason).toBe('cheating');
    for (const p of others) expect(p.room.players.map((q) => q.id).sort()).toEqual(others.map((q) => q.id).sort());

    const refused = (p: Client, msg: ClientMsg = { t: 'join', code }) => {
      p.clear();
      p.say(msg);
      return p.last('error')?.code ?? 'let in';
    };
    expect(refused(cheat)).toBe('banned');
    // A refresh is a new socket for the same player; a new guest name is a new player on the same browser.
    const { name } = cheat.identity;
    const device = { ann: 'laptop', bob: 'phone', cat: 'tablet' }[name];
    const back = h.join(name, true, device);
    expect(back.last('room')).toBeUndefined();
    expect(refused(back)).toBe('banned');
    const renamed = h.join('innocent', true, device);
    expect(refused(renamed)).toBe('banned');
    // Quick play passes the room by, and any other room is open to them.
    expect(refused(renamed, { t: 'quick' })).toBe('let in');
    expect(renamed.room.code).not.toBe(code);
    expect(refused(h.join('dan', true, 'desktop'))).toBe('let in');
  });

  it('keeps one ban list, with the alarm only for cheating, and can take people off it', () => {
    const now = 1000, sent: ServerMsg[] = [];
    const link = { send: (m: ServerMsg) => void sent.push(m), raw: (t: string) => void sent.push(JSON.parse(t)), binary() {}, congested: () => false, ping: 0 };
    const room = new Room('ABCDE', { ...DEFAULT_SETTINGS, mapId: 'field' }, {
      maps: fakeMaps(), log: quiet, levels: createLevelBook(), now: () => now, rng: () => 0.5, createWorld: fakeWorld,
      createBot: () => { throw new Error('no bots here'); }, buildNav, onMemberGone() {}, onClosed() {},
    });
    const who = (name: string): Identity => ({ id: `g_${name}`, name, avatarUrl: null, kind: 'guest' });
    for (const name of ['ann', 'bob', 'cat']) expect(room.addHuman(who(name), link, `${name}-pc`)).toBeNull();
    sent.length = 0;
    expect(room.ban('g_bob', 'host')).toBe(true);
    expect(sent.some((m) => m.t === 'cheater')).toBe(false);
    expect(sent).toContainEqual({ t: 'left', reason: 'banned' });
    expect(room.ban('g_cat', 'cheating')).toBe(true);
    expect(sent.some((m) => m.t === 'cheater')).toBe(true);
    expect(room.ban('g_nobody', 'host')).toBe(false);
    expect(room.bans).toEqual([{ id: 'g_bob', name: 'bob', reason: 'host' }, { id: 'g_cat', name: 'cat', reason: 'cheating' }]);

    expect(room.addHuman(who('bobby'), link, 'bob-pc')).toBe('banned');
    expect([room.unban('g_bob'), room.unban('g_bob'), room.unban('g_cat')]).toEqual([true, false, false]);
    expect(room.addHuman(who('bobby'), link, 'bob-pc')).toBeNull();
    expect(room.addHuman(who('cat'), link, null)).toBe('banned');
  });

  it('tells the server list about bans, and lets the admin lift one for cheating', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'propergander-rooms-'));
    const bans = await createBanBook({ file: join(dir, 'bans.json'), log: quiet, admins: new Set() });
    const h = new Harness(7, fakeMaps(), bans);
    const a = h.join('ann', true, 'laptop'), b = h.join('bob', true, 'phone');
    a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10 } });
    h.hub.tick();
    const { code } = a.room;
    b.say({ t: 'join', code });
    a.say({ t: 'start' });
    await h.settle();
    for (const p of [a, b]) p.say({ t: 'loaded', round: 1 });
    h.run(50);
    const cheat = a.me.role === 'hunter' ? a : b, other = cheat === a ? b : a;
    cheat.say({ t: 'tampered', what: 'blindfold' });
    const [ban] = bans.list();
    expect(ban).toMatchObject({ playerId: cheat.id, name: cheat.identity.name, reason: 'cheating', room: code, server: false, ended: null });
    cheat.say({ t: 'join', code });
    expect(cheat.last('error')!.code).toBe('banned');
    bans.lift(ban!.id);
    cheat.clear();
    cheat.say({ t: 'join', code });
    expect(cheat.last('error')).toBeUndefined();
    expect(cheat.room.code).toBe(code);

    cheat.say({ t: 'tampered', what: 'blindfold' }); // no cover any more: nothing happens
    bans.add(code, { id: 'g_dan', name: 'dan', reason: 'host' }, null);
    for (const p of [cheat, other]) p.say({ t: 'leave' });
    expect(bans.list().map((r) => r.ended?.how)).toEqual(['room', 'admin']);
    await bans.flush();
    await rm(dir, { recursive: true, force: true });
  });

  it('believes a page only about its own player, and only while a cover is up', async () => {
    const { h, hunter, prop } = await startedPair();
    expect(parseClientMsg('{"t":"tampered","what":"crosshair"}')).toBeNull();
    expect(parseClientMsg(`{"t":"tampered","what":"blindfold","id":"${prop.id}"}`)).toEqual({ t: 'tampered', what: 'blindfold' });
    const report = (p: Client, what: 'blindfold' | 'leaflets') => {
      p.say({ t: 'tampered', what });
      return hunter.all('cheater').length;
    };
    expect(report(prop, 'blindfold')).toBe(0);
    expect(report(hunter, 'leaflets')).toBe(0);
    h.run(14_000); // well into the hunt
    expect(hunter.last('phase')!.phase).toBe('hunting');
    expect(report(hunter, 'blindfold')).toBe(0);
    expect(hunter.room.players).toHaveLength(2);
  });

  it('sends a hunter under leaflets no props, and lets them be reported', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_200);
    expect(hunter.last('phase')!.phase).toBe('hunting');
    // Walk up to the prop: hunters look along -Z.
    hunter.walk(230, { mz: 1 });
    prop.say({ t: 'leaflets' });
    h.run(100);
    const seen = () => hunter.last('snap')!.players.some((p) => p.id === prop.id);
    expect(hunter.self.blindedUntil).toBeGreaterThan(h.t);
    expect(seen()).toBe(false);
    expect(hunter.last('snap')!.players.map((p) => p.id)).toEqual([hunter.id]);
    h.run(hunter.self.blindedUntil - h.t - 750); // before the leaflets begin to clear
    expect(seen()).toBe(true);
    hunter.say({ t: 'tampered', what: 'leaflets' });
    expect(prop.last('cheater')!.id).toBe(hunter.id);
  });
});

describe('rooms', () => {
  it('needs a hello with the right version', () => {
    const h = new Harness();
    const c = h.join('ann', false);
    c.say({ t: 'quick' });
    expect(c.last('error')!.code).toBe('bad_request');
    c.say({ t: 'hello', v: 99 });
    expect(c.last('error')!.code).toBe('version');
    expect(c.ws.closedWith).toBe(4002);
  });

  it('creates, joins, lists and leaves', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob'), c = h.join('cat');
    expect(a.last('welcome')!.id).toBe('g_ann');
    a.say({ t: 'create', settings: { mapId: 'field', maxPlayers: 2 } });
    const code = a.room.code;
    expect(a.room.hostId).toBe(a.id);
    expect(a.room.mapName).toBe('Test Field');
    b.say({ t: 'join', code: 'zzzzz' });
    expect(b.last('error')!.code).toBe('no_room');
    b.say({ t: 'join', code: code.toLowerCase() });
    expect(b.room.players.map((p) => p.name)).toEqual(['ann', 'bob']);
    c.say({ t: 'join', code });
    expect(c.last('error')!.code).toBe('room_full');
    expect(h.hub.publicRooms()).toEqual([{ code, hostName: 'ann', mapName: 'Test Field', mode: 'classic', players: 2, maxPlayers: 2, phase: 'lobby', allowSpectators: false, watchers: 0 }]);
    expect(h.hub.stats()).toEqual({ rooms: 1, players: 3 });

    a.say({ t: 'leave' });
    expect(a.last('left')!.reason).toBe('left');
    h.hub.tick();
    expect(b.room.hostId).toBe(b.id);
    b.say({ t: 'leave' });
    expect(h.hub.stats().rooms).toBe(0);
  });

  it('quick play finds a public room or opens one', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob'), c = h.join('cat');
    a.say({ t: 'create', settings: { isPublic: false } });
    b.say({ t: 'quick' });
    expect(b.room.code).not.toBe(a.room.code);
    c.say({ t: 'quick' });
    expect(c.room.code).toBe(b.room.code);
  });

  it('takes the length of the hunt from the map until the host sets one', () => {
    const maps = fakeMaps(), [one] = maps.list();
    maps.list = () => [one!, { ...one!, id: 'big', suggestedHunt: 300 }];
    maps.has = (id) => id === 'field' || id === 'big';
    const usual = DEFAULT_SETTINGS.huntSeconds;
    const h = new Harness(7, maps);
    const a = h.join('ann');
    const hunt = (settings: object) => {
      a.say({ t: 'settings', settings });
      h.hub.tick();
      return a.room.settings.huntSeconds;
    };
    a.say({ t: 'create', settings: { mapId: 'field' } });
    expect(a.room.settings.huntSeconds).toBe(usual);
    expect([hunt({ mapId: 'big' }), hunt({ rounds: 3 }), hunt({ mapId: 'field' }), hunt({ mapId: 'big' })]).toEqual([300, 300, usual, 300]);
    // Set by hand, even to the usual length, it stays.
    expect([hunt({ huntSeconds: usual }), hunt({ mapId: 'field' }), hunt({ mapId: 'big' })]).toEqual([usual, usual, usual]);

    a.say({ t: 'create', settings: { mapId: 'big' } });
    expect(a.room.settings.huntSeconds).toBe(300);
    a.say({ t: 'create', settings: { mapId: 'big', huntSeconds: 120 } });
    expect([a.room.settings.huntSeconds, hunt({ mapId: 'field' })]).toEqual([120, 120]);
  });

  it('lets only the host change settings, start and kick', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    a.say({ t: 'start' });
    expect(a.last('error')!.code).toBe('need_players');
    b.say({ t: 'join', code: a.room.code });
    b.say({ t: 'settings', settings: { rounds: 9 } });
    expect(b.last('error')!.code).toBe('not_host');
    b.say({ t: 'start' });
    expect(b.last('error')!.code).toBe('not_host');
    a.say({ t: 'settings', settings: { rounds: 9, mapId: 'missing', bots: 3 } });
    expect(a.last('error')!.code).toBe('bad_map');
    h.hub.tick();
    expect(a.room.settings.rounds).toBe(9);
    expect(a.room.settings.mapId).toBe('field');
    expect(a.room.players.filter((p) => p.kind === 'bot')).toHaveLength(3);
    b.say({ t: 'ready', ready: true });
    b.say({ t: 'chat', text: '  hello\u0007 all ' });
    h.hub.tick();
    expect(a.room.players[1]!.ready).toBe(true);
    expect(a.last('chat')).toEqual({ t: 'chat', from: b.id, name: 'bob', text: 'hello all' });

    a.say({ t: 'kick', id: b.id });
    expect(b.last('left')!.reason).toBe('kicked');
    b.say({ t: 'join', code: a.room.code });
    expect(b.last('error')!.code).toBe('kicked');
  });

  it('gives a second window the place and closes the first', () => {
    const h = new Harness();
    const a = h.join('ann');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    const code = a.room.code;
    const again = h.join('ann');
    expect(a.last('error')!.code).toBe('replaced');
    expect(a.ws.closedWith).toBe(4001);
    expect(again.room.code).toBe(code);
    expect(again.room.players).toHaveLength(1);
    expect(h.hub.stats().players).toBe(1);
  });

  it('keeps a dropped player for a while, then lets them go', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    b.say({ t: 'join', code: a.room.code });
    a.ws.close();
    h.run(1100);
    expect(b.room.players[0]).toMatchObject({ name: 'ann', connected: false });
    h.run(11_000);
    expect(b.room.hostId).toBe(b.id);
    h.run(12_000);
    expect(b.room.players.map((p) => p.name)).toEqual(['bob']);
  });

  it('ignores floods and hangs up on persistent ones', () => {
    const h = new Harness();
    const a = h.join('ann');
    for (let i = 0; i < 300; i++) a.sayRaw('{"t":"ping","at":1}');
    expect(a.all('pong').length).toBeLessThanOrEqual(240);
    expect(a.last('error')!.code).toBe('rate_limited');
    for (let i = 0; i < 700; i++) a.sayRaw('junk');
    expect(a.ws.closedWith).toBe(4008);
  });
});

describe('role preference', () => {
  /** Starts many one-round matches and counts who hunts first. */
  function firstHunters(prefers: RolePreference[], matches = 600) {
    const count = prefers.map(() => 0);
    const h = new Harness();
    let a = 7;
    const rng = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    h.hub = createHub({ maps: fakeMaps(), log: quiet, now: () => h.t, rng, manualTick: true, createWorld: fakeWorld, buildNav });
    for (let n = 0; n < matches; n++) {
      const people = prefers.map((_, i) => h.join(`p${i}`));
      people[0]!.say({ t: 'create', settings: { mapId: 'field' } });
      people.slice(1).forEach((p) => p.say({ t: 'join', code: people[0]!.room.code }));
      people.forEach((p, i) => p.say({ t: 'prefer', role: prefers[i]! }));
      people[0]!.say({ t: 'start' });
      const roles = people.map((p) => p.last('round')!.role);
      expect(roles.filter((r) => r === 'hunter')).toHaveLength(1);
      count[roles.indexOf('hunter')]!++;
      people.forEach((p) => p.say({ t: 'leave' }));
      people.forEach((p) => p.ws.close());
    }
    return count.map((c) => c / matches);
  }

  it('makes the wanted side likelier without promising it', () => {
    const even = firstHunters(['any', 'any', 'any', 'any']);
    for (const share of even) expect(share).toBeGreaterThan(0.18), expect(share).toBeLessThan(0.32);
    const hunter = firstHunters(['hunter', 'any', 'any', 'any'])[0]!;
    expect(hunter).toBeGreaterThan(0.5);
    expect(hunter).toBeLessThan(0.7);
    const prop = firstHunters(['prop', 'any', 'any', 'any'])[0]!;
    expect(prop).toBeGreaterThan(0.02);
    expect(prop).toBeLessThan(0.15);
  });

  it('treats everyone alike when all want the same', () => {
    for (const all of ['hunter', 'prop'] as const) {
      for (const share of firstHunters([all, all, all, all])) expect(share).toBeGreaterThan(0.18), expect(share).toBeLessThan(0.32);
    }
  });

  it('is off until asked for, seen by the room, and kept through a match and a dropped connection', async () => {
    const { h, a, b } = await startedPair({ rounds: 1 });
    expect(a.room.players.map((p) => p.prefers)).toEqual(['any', 'any']);
    b.say({ t: 'prefer', role: 'hunter' }); // too late: the match is on
    h.run(10_000 + 60_000 + ROUND_END_MS + MATCH_END_MS + 400);
    expect(a.room).toMatchObject({ phase: 'lobby' });
    expect(a.room.players[1]!.prefers).toBe('any');
    b.say({ t: 'prefer', role: 'hunter' });
    h.hub.tick();
    expect(a.room.players.map((p) => p.prefers)).toEqual(['any', 'hunter']);
    b.ws.close();
    expect(h.join('bob').me.prefers).toBe('hunter');
    a.say({ t: 'start' });
    await h.settle();
    h.run(LOADING_TIMEOUT_MS + 10_000 + 60_000 + ROUND_END_MS + MATCH_END_MS + 400);
    expect(a.room).toMatchObject({ phase: 'lobby' });
    expect(a.room.players[1]!.prefers).toBe('hunter');
  });
});

describe('rounds', () => {
  it('blindfolds hunters while props hide', async () => {
    const { h, hunter, prop } = await startedPair();
    expect(hunter.last('phase')!.phase).toBe('hiding');
    expect(hunter.room.players.map((p) => p.role).sort()).toEqual(['hunter', 'prop']);
    hunter.clear();
    prop.clear();

    prop.say({ t: 'disguise', propIndex: 1 }); // too far away
    prop.walk(30, { mz: 1, yaw: -Math.PI / 2 }); // towards +X, to the barrel
    h.run(200);
    prop.say({ t: 'disguise', propIndex: 1 });
    prop.say({ t: 'taunt', id: 2 });
    prop.say({ t: 'decoy' });
    hunter.move(30, { mz: 1 });
    h.run(300);

    expect(prop.self.prop).toBe('barrel');
    expect(prop.self.decoys).toBe(1);
    expect(prop.self.ack).toBe(30);
    expect(prop.self.move.pos[0]).toBeGreaterThan(2);
    expect(prop.events().map((e) => e.e)).toEqual(['disguise', 'taunt']);
    expect(prop.last('snap')!.players.map((p) => p.id).sort()).toEqual([hunter.id, prop.id].sort());

    // The hunter learns nothing and cannot move.
    for (const snap of hunter.all('snap')) {
      expect(snap.players.map((p) => p.id)).toEqual([hunter.id]);
      expect(snap.decoys).toEqual([]);
      expect(snap.events).toEqual([]);
    }
    expect(hunter.self.move.pos[2]).toBe(10);
    expect(hunter.self.ack).toBeGreaterThan(10);

    h.run(10_000);
    expect(hunter.last('phase')!.phase).toBe('hunting');
    const seen = hunter.last('snap')!;
    expect(seen.players.find((p) => p.id === prop.id)).toMatchObject({ prop: 'barrel', role: 'prop' });
    expect(seen.players).toHaveLength(2);
    expect(seen.decoys).toHaveLength(1);
  });

  it('does not let fast senders move faster', async () => {
    const { h, prop } = await startedPair();
    // Ten seconds of movement sent within one second.
    const t0 = h.t;
    for (let i = 0; i < 20; i++) {
      prop.move(30, { mz: 1 });
      h.run(50);
    }
    const seconds = (h.t - t0) / 1000;
    const moved = -10 - prop.self.move.pos[2];
    expect(moved).toBeGreaterThan(4.6 * seconds * 0.9);
    expect(moved).toBeLessThan(4.6 * (seconds + 0.25)); // real time plus the small burst allowance
    // Resent and stale commands are ignored.
    const before = prop.self.ack;
    prop.say({ t: 'input', cmds: [{ seq: 1, mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: 0 }] });
    h.run(2000);
    expect(prop.self.ack).toBeGreaterThanOrEqual(before);
    expect(prop.self.ack).toBe(prop.seq);
  });

  it('does not leave a player permanently behind after a network stall', async () => {
    const { h, prop } = await startedPair();
    const play = (ticks: number, send: boolean) => {
      let held = 0;
      for (let i = 0; i < ticks; i++) {
        if (send) prop.move(1, { mz: 0.2 }); else held++;
        h.run(1);
      }
      prop.move(held, { mz: 0.2 });
    };
    play(60, true);
    play(36, false); // 600 ms of commands arrive at once
    play(30, true);
    h.run(60);
    prop.clear();
    prop.move(1, { mz: 0.2 });
    h.run(60);
    expect(prop.seq - prop.self.ack).toBeLessThanOrEqual(4);
  });

  it('catches a prop, scores it and ends the round', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_100);
    hunter.clear();
    prop.clear();
    // Hunter at (0,0,10) looks along -Z. The crate at the origin is in the way.
    hunter.say({ t: 'shoot', yaw: 0, pitch: -0.1, at: h.t });
    h.run(SHOT_COOLDOWN_MS + 50);
    expect(hunter.self.hp).toBe(HUNTER_HP - WRONG_HIT_COST);
    expect(hunter.events().find((e) => e.e === 'shot')).toMatchObject({ hit: 'prop', by: hunter.id });
    expect(prop.events().some((e) => e.e === 'damage')).toBe(false);

    // Step round the crate and shoot the prop, who stands at (0,0,-10) as a person.
    hunter.walk(40, { mx: 1 });
    h.run(100);
    const x = hunter.self.move.pos[0];
    expect(x).toBeGreaterThan(2);
    const yaw = Math.atan2(x, 20); // forward = (-sin yaw, 0, -cos yaw)
    let shots = 0;
    while (hunter.last('roundEnd') === undefined && shots < 10) {
      hunter.say({ t: 'shoot', yaw, pitch: -0.03, at: h.t });
      h.run(SHOT_COOLDOWN_MS + 20);
      shots++;
    }
    expect(shots).toBe(100 / SHOT_DAMAGE);
    expect(hunter.last('roundEnd')).toEqual({ t: 'roundEnd', winner: 'hunters', survivors: [], reason: 'allCaught' });
    expect(hunter.events().filter((e) => e.e === 'caught')).toMatchObject([{ victim: prop.id, by: hunter.id }]);
    expect(hunter.me).toMatchObject({ score: SCORE_CATCH, catches: 1 });
    expect(prop.me.alive).toBe(false);

    // Shooting faster than the cooldown does nothing extra.
    expect(hunter.events().filter((e) => e.e === 'shot')).toHaveLength(1 + shots);
  });

  it('rewinds targets to what the shooter saw', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_100);
    hunter.walk(40, { mx: 1 });
    h.run(100);
    const x = hunter.self.move.pos[0];
    const yaw = Math.atan2(x, 20);
    const sawAt = h.t;
    // The prop runs off to the side; 200 ms later the old spot is empty.
    prop.walk(12, { mx: -1, buttons: 2 });
    expect(prop.self.move.pos[0]).toBeLessThan(-1);

    hunter.clear();
    hunter.say({ t: 'shoot', yaw, pitch: -0.03, at: sawAt });
    h.run(SHOT_COOLDOWN_MS + 20);
    expect(hunter.events().find((e) => e.e === 'shot')).toMatchObject({ hit: 'player' });

    hunter.clear();
    hunter.say({ t: 'shoot', yaw, pitch: -0.03, at: h.t });
    // A shot waits a moment for the shooter's next move.
    h.run(200);
    expect(hunter.events().find((e) => e.e === 'shot')).toMatchObject({ hit: 'world' });

    // Claims from too long ago are not honoured.
    h.run(SHOT_COOLDOWN_MS + 400);
    hunter.clear();
    hunter.say({ t: 'shoot', yaw, pitch: -0.03, at: sawAt });
    h.run(200);
    expect(hunter.events().find((e) => e.e === 'shot')).toMatchObject({ hit: 'world' });
  });

  it('lets props win on the clock, rotates hunters and returns to the lobby', async () => {
    const { h, hunter, prop, a } = await startedPair({ rounds: 2 });
    h.run(10_000 + 60_000 + 100);
    expect(a.last('roundEnd')).toEqual({ t: 'roundEnd', winner: 'props', survivors: [prop.id], reason: 'time' });
    expect(prop.me.score).toBe(SCORE_SURVIVE);

    h.run(ROUND_END_MS + 100);
    await h.settle();
    expect(hunter.last('round')).toMatchObject({ round: 2, role: 'prop' });
    expect(prop.last('round')).toMatchObject({ round: 2, role: 'hunter' });
    // Nobody answers "loaded": the round starts anyway after the timeout.
    h.run(LOADING_TIMEOUT_MS + 100);
    expect(a.last('phase')!.phase).toBe('hiding');
    h.run(10_000 + 60_000 + 100);
    h.run(ROUND_END_MS + 100);
    expect(a.last('phase')!.phase).toBe('matchEnd');
    h.run(MATCH_END_MS + 100);
    expect(a.room).toMatchObject({ phase: 'lobby', round: 0 });
    expect(a.room.players.map((p) => p.score)).toEqual([SCORE_SURVIVE, SCORE_SURVIVE]);
  });

  it('brings a reconnecting player back into the round', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_100);
    prop.ws.close();
    h.run(500);
    expect(hunter.room.players.find((p) => p.id === prop.id)!.connected).toBe(false);
    const back = h.join('ann' === prop.identity.name ? 'ann' : 'bob');
    expect(back.last('round')).toMatchObject({ round: 1, role: 'prop', mapId: 'field' });
    expect(back.last('phase')!.phase).toBe('hunting');
    back.say({ t: 'join', code: hunter.room.code }); // what the client does after a drop
    expect(back.all('round')).toHaveLength(1);
    back.move(6, { mz: 1 });
    h.run(200);
    expect(back.self.ack).toBe(6);
    expect(hunter.room.players.find((p) => p.id === prop.id)!.connected).toBe(true);
  });

  it('keeps a round\'s props when the map\'s uploader changes them meanwhile', async () => {
    const imported = (choices: PropChoices | null): LoadedMap => ({
      def: { ...field, props: choices ? field.props.slice(0, 1) : field.props, ...(choices && { propChoices: choices }) },
    });
    let choices: PropChoices | null = { on: [4], off: [] };
    let slow: (() => void) | null = null;
    const maps: MapStore = {
      ...fakeMaps(),
      propChoices: () => choices,
      get: async () => {
        if (slow === null) return imported(choices);
        await new Promise<void>((r) => { slow = r; });
        return imported(choices);
      },
    };
    const h = new Harness(7, maps);
    const a = h.join('ann'), b = h.join('bob');
    a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 3 } });
    h.hub.tick();
    b.say({ t: 'join', code: a.room.code });
    a.say({ t: 'start' });
    await h.settle();
    for (const c of [a, b]) c.say({ t: 'loaded', round: 1 });
    h.run(100);
    expect(b.last('round')!.propChoices).toEqual({ on: [4], off: [] });

    // Changed during the round: whoever joins or comes back still gets the round's own props.
    choices = null;
    h.run(1000);
    b.ws.close();
    h.run(500);
    expect(h.join('bob').last('round')).toMatchObject({ round: 1, propChoices: { on: [4], off: [] } });
    const c = h.join('cat');
    c.say({ t: 'join', code: a.room.code });
    expect(c.last('round')).toMatchObject({ round: 1, propChoices: { on: [4], off: [] } });

    // The next round has the new ones, here none.
    h.run(10_000 + 60_000 + ROUND_END_MS + 200);
    await h.settle();
    expect(a.last('round')!.round).toBe(2);
    expect(a.last('round')).not.toHaveProperty('propChoices');

    // Changed while the server is still reading the map: everyone is told again, and must load again.
    slow = () => {};
    h.run(LOADING_TIMEOUT_MS + 10_000 + 60_000 + ROUND_END_MS + 400);
    expect(a.last('round')).toMatchObject({ round: 3 });
    expect(a.last('round')).not.toHaveProperty('propChoices');
    a.clear();
    choices = { on: [], off: [9] };
    slow!();
    await h.settle();
    expect(a.all('round')).toMatchObject([{ round: 3, propChoices: { on: [], off: [9] } }]);
  });

  it('ends the round when a side walks out', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_100);
    const c = h.join('cat');
    c.say({ t: 'join', code: prop.room.code });
    expect(c.last('round')).toMatchObject({ role: 'spectator' });
    hunter.say({ t: 'leave' });
    h.run(50);
    expect(prop.last('roundEnd')).toMatchObject({ winner: 'props', reason: 'left' });
  });

  it('waits for a slow bot grid, and drops it when the room moves on', async () => {
    const h = new Harness();
    const pending: { finish: () => void; stale: () => boolean }[] = [];
    let open = 0;
    h.hub = createHub({
      maps: fakeMaps(), log: quiet, now: () => h.t, manualTick: true,
      createWorld: (map, active) => {
        open++;
        return { ...fakeWorld(map, active), dispose() { open--; } };
      },
      buildNav: (world, map, stale) => new Promise((resolve) => {
        pending.push({ stale, finish: () => resolve(stale() ? null : buildNav(world, map)) });
      }),
    });
    const begin = async (name: string) => {
      const c = h.join(name);
      c.say({ t: 'create', settings: { mapId: 'field', bots: 1, hideSeconds: 10 } });
      c.say({ t: 'start' });
      await h.settle();
      c.say({ t: 'loaded', round: 1 });
      h.run(1000);
      return c;
    };
    const a = await begin('ann');
    expect(a.last('phase')!.phase).toBe('loading');
    a.say({ t: 'leave' });
    h.run(50);
    expect(pending[0]!.stale()).toBe(true);
    pending[0]!.finish();
    await h.settle();
    expect(open).toBe(0);

    const b = await begin('bob');
    expect(b.last('phase')!.phase).toBe('loading');
    pending[1]!.finish();
    await h.settle();
    h.run(50);
    expect(b.last('phase')!.phase).toBe('hiding');
    expect(open).toBe(1);
  });

  it('plays with bots and never tells a hunter bot what is a player', async () => {
    const h = new Harness();
    const views: { role: string; phase: string; people: number; objects: number; decoys: number }[] = [];
    h.hub = createHub({
      maps: fakeMaps(), log: quiet, now: () => h.t, manualTick: true, createWorld: fakeWorld, buildNav,
      createBot: () => ({
        think(view) {
          views.push({ role: view.role, phase: view.phase, people: view.people.length, objects: view.objects.length, decoys: view.decoys.length });
          expect(view.objects.every((o) => /^o[0-9a-z]+$/.test(o.key))).toBe(true);
          return { cmd: { seq: 1, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0 }, actions: [] };
        },
      }),
    });
    const a = h.join('ann');
    a.say({ t: 'create', settings: { mapId: 'field', bots: 1, hunters: 1, hideSeconds: 10 } });
    a.say({ t: 'start' });
    await h.settle();
    a.say({ t: 'loaded', round: 1 });
    h.run(200);
    expect(a.last('phase')!.phase).toBe('hiding');
    if (a.last('round')!.role === 'prop') {
      a.say({ t: 'disguise', propIndex: 0 }); // out of range, stays a person
      h.run(10_200);
      const hiding = views.filter((v) => v.phase === 'hiding');
      expect(hiding.length).toBeGreaterThan(300);
      expect(hiding.every((v) => v.people === 0 && v.objects === 0)).toBe(true);
      const hunting = views.at(-1)!;
      expect(hunting).toMatchObject({ role: 'hunter', phase: 'hunting', people: 1, objects: 2, decoys: 0 });
    } else {
      h.run(500);
      expect(views.at(-1)).toMatchObject({ role: 'prop', people: 1, objects: 2 });
    }
  });
});

describe('experience', () => {
  const whole = 10_000 + 60_000 + 200;

  it('is given after a round to people who played, and shown to everyone as a level', async () => {
    const { h, hunter, prop } = await startedPair();
    expect(prop.last('progress')!.progress).toEqual({ xp: 0, hunter: 'inspector', gain: null });
    prop.walk(5, { mz: 1 });
    h.run(whole);
    // The hunter never touched anything, so the prop was as good as alone.
    expect(prop.last('progress')!.progress.gain).toMatchObject({ limit: 'bots', total: 15 });
    expect(hunter.last('progress')!.progress.gain).toBeNull();

    h.run(ROUND_END_MS);
    await h.settle();
    for (const c of [hunter, prop]) c.say({ t: 'loaded', round: 2 });
    h.run(50);
    hunter.walk(5, { mz: 1 });
    prop.walk(5, { mz: 1 });
    h.run(whole);
    const gains = [hunter, prop].map((c) => c.last('progress')!.progress.gain!);
    expect(gains.map((g) => g.total).sort((a, b) => a - b)).toEqual([20, 60]);
    expect(gains.find((g) => g.total === 60)!.limit).toBe('short');
    expect(prop.me.level).toBe(1);
  });

  it('lets a player wear what they unlocked, from the next round on', async () => {
    const levels = createLevelBook();
    levels.award('g_ann', 100, false);
    const h = new Harness(7, fakeMaps(), undefined, levels);
    const a = h.join('ann'), b = h.join('bob');
    b.say({ t: 'hunter', id: 'gander' });
    expect(b.last('error')).toMatchObject({ code: 'hunter_locked', message: 'The Gander unlocks at level 2.' });
    a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 2 } });
    a.say({ t: 'hunter', id: 'gander' });
    expect(a.last('progress')!.progress.hunter).toBe('gander');
    b.say({ t: 'join', code: a.room.code });
    expect(b.room.players.find((p) => p.id === a.id)).toMatchObject({ level: 2, hunter: 'gander' });
    a.say({ t: 'start' });
    await h.settle();
    for (const c of [a, b]) c.say({ t: 'loaded', round: 1 });
    h.run(50);
    a.say({ t: 'hunter', id: 'inspector' });
    h.run(whole);
    expect(a.me.hunter).toBe('gander');
    h.run(ROUND_END_MS);
    expect(a.me.hunter).toBe('inspector');
  });

  it('is not given for a round the host ends or restarts, and is kept when a played round is restarted', async () => {
    const levels = createLevelBook();
    const { h, a, b } = await startedPair({ rounds: 4 }, levels);
    const load = async (round: number) => {
      await h.settle();
      for (const c of [a, b]) c.say({ t: 'loaded', round });
      h.run(50);
      for (const c of [a, b]) c.walk(5, { mz: 1 });
    };
    const xp = () => [a, b].map((c) => levels.get(c.id).xp);
    const again = async (what: 'end' | 'restart', round: number) => { h.run(5_000); a.say({ t: 'matchControl', what, round }); await load(what === 'end' ? round + 1 : round); };
    for (const c of [a, b]) c.walk(5, { mz: 1 });
    h.run(40_000);
    await again('restart', 1);
    h.run(40_000);
    await again('end', 1);
    expect(xp()).toEqual([0, 0]);
    h.run(whole);
    const earned = xp();
    expect(Math.min(...earned)).toBeGreaterThan(0);
    a.say({ t: 'matchControl', what: 'restart', round: 2 });
    expect(a.room.phase).toBe('loading');
    expect(xp()).toEqual(earned);
  });

  it('is taken back for the whole match from a player caught cheating', async () => {
    const levels = createLevelBook();
    levels.award('g_ann', 7, false);
    levels.award('g_bob', 7, false);
    const { h, a, b } = await startedPair({ rounds: 4 }, levels);
    for (let round = 1; ; round++) {
      a.walk(5, { mz: 1 });
      b.walk(5, { mz: 1 });
      const hunter = a.last('round')!.role === 'hunter' ? a : b;
      if (round === 3) {
        expect(levels.get(hunter.id).xp).toBeGreaterThan(7);
        hunter.say({ t: 'tampered', what: 'blindfold' });
        expect(hunter.last('left')!.reason).toBe('cheating');
        expect(levels.get(hunter.id).xp).toBe(7);
        const other = hunter === a ? b : a;
        expect(levels.get(other.id).xp).toBeGreaterThan(7);
        return;
      }
      h.run(whole + ROUND_END_MS);
      await h.settle();
      for (const c of [a, b]) c.say({ t: 'loaded', round: round + 1 });
      h.run(50);
    }
  });
});
