import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import type { Logger, MapStore } from '../server/contracts.ts';
import { buildNav } from '../server/game/bots.ts';
import { bodyOf, overlaps, spread, type Body, type Hider } from '../server/game/crowd.ts';
import { createHub } from '../server/game/hub.ts';
import { moveParams } from '../shared/constants.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { Identity, MapDef, MapPiece, PropDef, RoomSettings, Vec3 } from '../shared/types.ts';
import { packVoiceUp, parseVoiceDown } from '../shared/voice.ts';

const box = (size: Vec3, pos: Vec3): MapPiece => ({ shape: 'box', size, pos, color: '#808080' });

/** A floor with a wall along x = -2. Two crates near the props' only spawn; hunters start 25 m away. */
const field: MapDef = {
  id: 'field', name: 'Test Field', tagline: '', description: '',
  look: {
    skyTop: '#000000', skyHorizon: '#000000', fog: '#000000', fogNear: 1, fogFar: 2, sunColor: '#ffffff',
    sunIntensity: 1, sunDir: [0, 1, 0], ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
  },
  bounds: { min: [-30, -1, -30], max: [30, 10, 30] }, killY: -5,
  pieces: [box([60, 1, 60], [0, -0.5, 0]), box([0.2, 3, 60], [-2, 1.5, 0])],
  props: [{ prop: 'crate', pos: [0, 0, -12], yaw: 0 }, { prop: 'barrel', pos: [2, 0, -12], yaw: 0 }], posters: [], lamps: [],
  spawns: { props: [{ pos: [0, 0, -10], yaw: 0 }], hunters: [{ pos: [0, 0, 15], yaw: 0 }] },
};
const maps: MapStore = {
  list: () => [{ id: field.id, name: field.name, tagline: '', description: '', imported: false, propCount: 2 }],
  has: (id) => id === field.id, get: async () => ({ def: field }),
  importGlb: async () => { throw new Error('not here'); },
  glbPath: () => null, propChoices: () => null, setPropChoices: async () => null, remove: async () => false,
};
const log: Logger = { info() {}, warn() {}, error(msg, extra) { console.error(msg, extra); } };

class Socket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMsg[] = [];
  heard: { id: string; flat: boolean }[] = [];
  send(data: string | Uint8Array) {
    if (typeof data === 'string') return void this.sent.push(JSON.parse(data) as ServerMsg);
    const { id, flat } = parseVoiceDown(data)!;
    this.heard.push({ id, flat });
  }
  close() { this.readyState = 3; this.emit('close'); }
  terminate() { this.close(); }
  ping() { this.emit('pong'); }
}

class Stage {
  t = 1_000_000;
  hub;
  constructor() {
    let a = 7;
    const rng = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
    this.hub = createHub({ maps, log, now: () => this.t, rng, manualTick: true, buildNav });
  }
  run(ms: number) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 1000 / 60;
      this.hub.tick();
    }
  }
}

class Client {
  ws = new Socket();
  seq = 0;
  constructor(readonly stage: Stage, readonly identity: Identity) {
    stage.hub.attach(this.ws as unknown as WebSocket, identity);
    this.say({ t: 'hello', v: PROTOCOL_VERSION });
  }
  get id() { return this.identity.id; }
  say(msg: ClientMsg) { this.ws.emit('message', Buffer.from(JSON.stringify(msg)), false); }
  speak() { this.ws.emit('message', Buffer.from(packVoiceUp([new Uint8Array([1, 2, 3])])!), true); }
  all<T extends ServerMsg['t']>(t: T) { return this.ws.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]; }
  last<T extends ServerMsg['t']>(t: T) { return this.all(t).at(-1)!; }
  get room() { return this.last('room').room; }
  get snap() { return this.last('snap'); }
  get at() { return this.snap.self!.move.pos; }
  events() { return this.all('snap').flatMap((m) => m.events); }
  clear() { this.ws.sent = this.ws.sent.filter((m) => m.t !== 'snap'); this.ws.heard = []; }
}

/** Three guests and one hunter, in the hiding phase, with a spectator watching. */
async function round(settings: Partial<RoomSettings> = {}) {
  const s = new Stage();
  const guests = ['ann', 'bob', 'cat'].map((name) => new Client(s, { id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }));
  const host = guests[0]!;
  host.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 2, hunters: 1, allowSpectators: true, ...settings } });
  const { code } = host.room;
  for (const c of guests.slice(1)) c.say({ t: 'join', code });
  const watcher = new Client(s, { id: 'd_wanda', name: 'wanda', avatarUrl: null, kind: 'discord' });
  watcher.say({ t: 'watch', code });
  host.say({ t: 'start' });
  await new Promise((r) => setTimeout(r, 0));
  s.hub.tick();
  for (const c of guests) c.say({ t: 'loaded', round: 1 });
  s.run(100);
  const hunter = guests.find((c) => c.last('round').role === 'hunter')!;
  const [prop, mate] = guests.filter((c) => c !== hunter) as [Client, Client];
  return { s, host, hunter, prop, mate, watcher };
}

const bodyIn = (c: Client, id: string): Body => {
  const p = c.snap.players.find((q) => q.id === id)!;
  return bodyOf(p.p, p.yaw, getProp({ def: field }, p.prop));
};

describe('hiding blind', () => {
  it('sends a prop nothing at all about the other props until the hunt', async () => {
    const { s, hunter, prop, mate, watcher } = await round();
    for (const c of [prop, mate, hunter, watcher]) c.clear();
    prop.say({ t: 'disguise', propIndex: 0 });
    s.run(100);
    prop.say({ t: 'taunt', id: 1 });
    prop.say({ t: 'decoy' });
    prop.say({ t: 'fly', on: true });
    prop.say({ t: 'camera', pos: [9, 6, 9], yaw: 0, pitch: 0 });
    watcher.say({ t: 'camera', pos: [1, 2, 3], yaw: 0, pitch: 0 });
    s.run(300);
    prop.speak();
    for (const c of [mate, hunter, watcher]) {
      const told = JSON.stringify(c.all('snap'));
      expect(told).not.toContain(prop.id);
      expect(c.all('snap').every((m) => m.decoys.length === 0 && m.events.length === 0)).toBe(true);
    }
    expect(mate.snap.players.map((p) => p.id)).toEqual([mate.id]);
    expect(mate.snap.cameras.map((c) => c.id)).toEqual([watcher.id]);
    // The prop has its own things, and the voice of a mate comes from nowhere.
    expect(prop.snap.decoys).toHaveLength(1);
    expect(prop.events().map((e) => e.e)).toEqual(['disguise', 'taunt']);
    expect([mate.ws.heard, hunter.ws.heard, watcher.ws.heard]).toEqual([[{ id: prop.id, flat: true }], [], []]);
    hunter.speak();
    expect(prop.ws.heard).toEqual([]);

    s.run(10_000);
    expect(mate.room.phase).toBe('hunting');
    expect(mate.snap.players).toHaveLength(3);
    expect(mate.snap.decoys).toHaveLength(1);
    expect(Object.keys(mate.snap.decoys[0]!).sort()).toEqual(['id', 'pos', 'prop', 'yaw']);
  });

  it('lets a prop copy a disguised player in the hunt, but never feel for one while hiding', async () => {
    const { s, prop, mate } = await round();
    prop.say({ t: 'disguise', propIndex: 0 });
    s.run(400);
    expect(prop.snap.self!.prop).toBe('crate');
    // The mate walks out of reach of the crate itself, and the prop comes along.
    for (const c of [prop, mate]) {
      for (let i = 0; i < 90; i++) {
        c.say({ t: 'input', cmds: [{ seq: ++c.seq, mx: 0, mz: -1, yaw: 0, pitch: 0, buttons: 0 }] });
        s.run(1);
      }
    }
    expect(mate.at[2] + 12).toBeGreaterThan(5.5);
    mate.say({ t: 'disguise', propIndex: 0 });
    s.run(400);
    expect(mate.snap.self!.prop).toBeNull();
    s.run(9_000);
    expect(mate.room.phase).toBe('hunting');
    mate.say({ t: 'disguise', propIndex: 1 }); // nobody here is a barrel
    s.run(400);
    expect(mate.snap.self!.prop).toBeNull();
    mate.say({ t: 'disguise', propIndex: 0 });
    s.run(400);
    expect(mate.snap.self!.prop).toBe('crate');
  });

  it('moves two props out of each other before anyone is shown them', async () => {
    const { s, hunter, prop, mate } = await round();
    for (const c of [prop, mate]) c.say({ t: 'disguise', propIndex: 0 });
    s.run(9_000);
    expect(prop.at).toEqual(mate.at);
    const spot = [...prop.at];
    hunter.clear();
    s.run(1_200);
    const first = hunter.all('snap').find((m) => m.players.length === 3)!;
    const [a, b] = [prop, mate].map((c) => first.players.find((p) => p.id === c.id)!);
    expect(a!.p).not.toEqual(b!.p);
    expect(overlaps(bodyIn(hunter, prop.id), bodyIn(hunter, mate.id))).toBe(false);
    // One stays; the other is only just beside it.
    const gone = [prop, mate].map((c) => Math.hypot(c.at[0] - spot[0]!, c.at[2] - spot[2]!)).sort((x, y) => x - y);
    expect(gone[0]).toBe(0);
    expect(gone[1]).toBeLessThan(1.5);
  });

  it('brings a caught prop back as a hunter at the hunters\' entrance', async () => {
    const { s, hunter, prop, mate } = await round();
    prop.say({ t: 'disguise', propIndex: 0 });
    s.run(10_300);
    for (let i = 0; i < 12 && ![prop, mate].some((c) => c.last('round') && c.snap.players.find((p) => p.id === c.id)?.role === 'hunter'); i++) {
      const from = hunter.at, { pos, size } = bodyIn(hunter, prop.id);
      const dx = pos[0] - from[0], dz = pos[2] - from[2];
      hunter.say({ t: 'shoot', yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(pos[1] + size[1] / 2 - from[1] - 1.6, Math.hypot(dx, dz)), at: s.t });
      s.run(500);
    }
    const caught = hunter.events().find((e) => e.e === 'caught')!;
    const back = [prop, mate].find((c) => c.id === (caught as { victim: string }).victim)!;
    expect(back.snap.players.find((p) => p.id === back.id)!.role).toBe('hunter');
    const start = field.spawns.hunters[0]!.pos;
    expect(Math.hypot(back.at[0] - start[0], back.at[2] - start[2])).toBeLessThan(0.1);
  });
});

describe('parting a crowd', () => {
  const world = createCollisionWorld({ def: field }, []);
  const hider = (prop: PropDef | null, pos: Vec3, yaw = 0, avoid: Body[] = []): Hider => ({
    move: { pos: [...pos], vel: [0, 0, 0], grounded: true }, yaw, prop, params: moveParams('prop', prop, false), avoid,
  });
  const crate = getProp({ def: field }, 'crate')!;
  const long: PropDef = { id: 'long', name: 'Long', size: [2.4, 0.8, 0.8], parts: [] };
  const clash = (hs: Hider[]) => hs.some((a, i) => hs.slice(i + 1).some((b) => overlaps(bodyOf(a.move.pos, a.yaw, a.prop), bodyOf(b.move.pos, b.yaw, b.prop))));

  it('knows when turned boxes overlap', () => {
    const at = (x: number, z: number, yaw: number): Body => ({ pos: [x, 0, z], yaw, size: [2, 1, 0.5] });
    expect(overlaps(at(0, 0, 0), at(0, 0.4, 0))).toBe(true);
    expect(overlaps(at(0, 0, 0), at(0, 0.6, 0))).toBe(false);
    expect(overlaps(at(0, 0, 0), at(0, 1, Math.PI / 2))).toBe(true);
    expect(overlaps(at(0, 0, 0), at(1.4, 0.9, -Math.PI / 4))).toBe(true);
    expect(overlaps(at(0, 0, 0), at(1.4, 0.9, Math.PI / 4))).toBe(false);
    expect(overlaps(at(0, 0, 0), { ...at(0, 0, 0), pos: [0, 1, 0] })).toBe(false);
  });

  it('leaves everyone alone who is not in someone\'s way', () => {
    const hs = [hider(crate, [0, 0, 0]), hider(crate, [crate.size[0] + 0.01, 0, 0]), hider(null, [5, 0, 5])];
    expect(spread(world, hs)).toEqual([]);
  });

  it('parts a whole room in one spot, and moves away from other players\' decoys', () => {
    const hs = Array.from({ length: 12 }, (_, i) => hider(i % 3 ? crate : null, [5, 0, 5], i));
    expect(spread(world, hs).length).toBeGreaterThan(5);
    expect(clash(hs)).toBe(false);
    const decoy = bodyOf([5, 0, -5], 0, crate);
    const one = hider(crate, [5, 0, -5], 0, [decoy]);
    expect(spread(world, [one])).toEqual([one]);
    expect(overlaps(bodyOf(one.move.pos, 0, crate), decoy)).toBe(false);
  });

  it('never goes into or through a wall', () => {
    // The wall's near face is at x = -1.9.
    for (const [prop, x, yaw] of [[crate, -1.9 + crate.size[0] / 2 + 0.01, 0], [long, -1.9 + 1.21, 0], [long, -1.9 + 0.41, Math.PI / 2]] as const) {
      const hs = [hider(prop, [x, 0, 0], yaw), hider(prop, [x, 0, 0], yaw), hider(prop, [x, 0, 0.1], yaw)];
      spread(world, hs);
      expect(clash(hs)).toBe(false);
      for (const h of hs) {
        const half = (Math.abs(Math.cos(yaw)) * prop.size[0] + Math.abs(Math.sin(yaw)) * prop.size[2]) / 2;
        expect(h.move.pos[0] - half).toBeGreaterThan(-1.9 - 0.03);
        expect(h.move.pos[1]).toBeCloseTo(0, 2);
      }
    }
  });

  it('stays put where there is no room, and does not fall off a shelf', () => {
    const def: MapDef = { ...field, pieces: [box([60, 1, 60], [0, -0.5, 0]), box([crate.size[0], 2, crate.size[2]], [0, 1, 0])] };
    const shelf = createCollisionWorld({ def }, []);
    const hs = [hider(crate, [0, 2, 0]), hider(crate, [0, 2, 0])];
    expect(spread(shelf, hs)).toEqual([]);
    expect(hs.map((h) => h.move.pos)).toEqual([[0, 2, 0], [0, 2, 0]]);
  });
});
