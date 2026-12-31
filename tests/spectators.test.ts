import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { flyStep } from '../client/game/camera.ts';
import type { Logger, MapStore } from '../server/contracts.ts';
import { buildNav } from '../server/game/bots.ts';
import { createHub } from '../server/game/hub.ts';
import { mergeSettings, parseClientMsg } from '../server/game/validate.ts';
import { AUTO_TAUNT_MS, CAMERA_MARGIN, DEFAULT_SETTINGS, MAX_WATCHERS } from '../shared/constants.ts';
import type { CollisionWorld } from '../shared/physics/index.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import { Button, type Identity, type MapDef, type RoomSettings, type RoomState, type Vec3 } from '../shared/types.ts';
import { VOICE_RANGE, packVoiceUp, parseVoiceDown, voiceRoute, type VoiceParty } from '../shared/voice.ts';

const field: MapDef = {
  id: 'field', name: 'Test Field', tagline: '', description: '',
  look: {
    skyTop: '#000000', skyHorizon: '#000000', fog: '#000000', fogNear: 1, fogFar: 2, sunColor: '#ffffff',
    sunIntensity: 1, sunDir: [0, 1, 0], ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
  },
  bounds: { min: [-30, -1, -30], max: [30, 10, 30] }, killY: -5, pieces: [],
  props: [{ prop: 'crate', pos: [0, 0, 0], yaw: 0 }], posters: [], lamps: [],
  spawns: { props: [{ pos: [0, 0, -10], yaw: 0 }], hunters: [{ pos: [0, 0, 10], yaw: 0 }] },
};
const maps: MapStore = {
  list: () => [{ id: field.id, name: field.name, tagline: '', description: '', imported: false, propCount: 1 }],
  has: (id) => id === field.id, get: async () => ({ def: field }),
  importGlb: async () => { throw new Error('not here'); },
  glbPath: () => null, propChoices: () => null, setPropChoices: async () => null, remove: async () => false,
};
const still = (): CollisionWorld => ({ step(s) { s.grounded = true; }, raycast: () => null, fits: () => true, unstick: (p) => p, dispose() {} });
const log: Logger = { info() {}, warn() {}, error(msg, extra) { console.error(msg, extra); } };

class Socket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMsg[] = [];
  heard: string[] = [];
  send(data: string | Uint8Array) {
    if (typeof data === 'string') this.sent.push(JSON.parse(data) as ServerMsg);
    else this.heard.push(parseVoiceDown(data)!.id);
  }
  close() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.emit('close');
  }
  terminate() { this.close(); }
  ping() { this.emit('pong'); }
}

class Stage {
  t = 1_000_000;
  hub;
  constructor() {
    let a = 7;
    const rng = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
    this.hub = createHub({ maps, log, now: () => this.t, rng, manualTick: true, createWorld: still, buildNav });
  }
  run(ms: number) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 1000 / 60;
      this.hub.tick();
    }
  }
  async settle() {
    await new Promise((r) => setTimeout(r, 0));
    this.hub.tick();
  }
  guest(name: string, device?: string) { return new Client(this, { id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }, device); }
  discord(name: string, device?: string) { return new Client(this, { id: `d_${name}`, name, avatarUrl: null, kind: 'discord' }, device); }
}

class Client {
  ws!: Socket;
  constructor(readonly stage: Stage, readonly identity: Identity, readonly device?: string) { this.connect(); }
  connect() {
    this.ws = new Socket();
    this.stage.hub.attach(this.ws as unknown as WebSocket, this.identity, this.device);
    this.say({ t: 'hello', v: PROTOCOL_VERSION });
  }
  get id() { return this.identity.id; }
  say(msg: ClientMsg) { this.ws.emit('message', Buffer.from(JSON.stringify(msg)), false); }
  speak() { this.ws.emit('message', Buffer.from(packVoiceUp([new Uint8Array([1, 2, 3])])!), true); }
  all<T extends ServerMsg['t']>(t: T) { return this.ws.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]; }
  last<T extends ServerMsg['t']>(t: T) { return this.all(t).at(-1); }
  get room(): RoomState { return this.last('room')!.room; }
  get error() { return this.last('error')?.code; }
  watch(code: string) { this.say({ t: 'watch', code }); }
  clear() { this.ws.sent.length = 0; this.ws.heard.length = 0; }
}

/** A lobby with two guests in it, whose host allows spectators unless told otherwise. */
function lobby(settings: Partial<RoomSettings> = {}) {
  const s = new Stage();
  const host = s.guest('host'), other = s.guest('other');
  host.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 2, caughtBecomeHunters: false, allowSpectators: true, ...settings } });
  const { code } = host.room;
  other.say({ t: 'join', code });
  return { s, host, other, code };
}

/** The same, with a spectator, in the hiding phase of round one. */
async function round() {
  const l = lobby();
  const w = l.s.discord('wanda');
  w.watch(l.code);
  l.host.say({ t: 'start' });
  await l.s.settle();
  // The spectator never says it has loaded, and nobody waits for it.
  for (const c of [l.host, l.other]) c.say({ t: 'loaded', round: 1 });
  l.s.run(100);
  const hunter = l.host.last('round')!.role === 'hunter' ? l.host : l.other;
  return { ...l, w, hunter, prop: hunter === l.host ? l.other : l.host };
}

describe('who may watch', () => {
  it('is off until the host turns it on', () => {
    expect(DEFAULT_SETTINGS.allowSpectators).toBe(false);
    expect(mergeSettings(DEFAULT_SETTINGS, { allowSpectators: 'yes' }, () => true).settings.allowSpectators).toBe(false);
    const s = new Stage();
    const host = s.guest('host'), w = s.discord('wanda');
    host.say({ t: 'create', settings: {} });
    const { code } = host.room;
    expect(host.room.settings.allowSpectators).toBe(false);
    w.watch(code);
    expect(w.error).toBe('no_spectators');
    expect(w.all('room')).toHaveLength(0);

    host.say({ t: 'settings', settings: { allowSpectators: true } });
    s.hub.tick();
    w.watch(code);
    expect(w.room.watchers.map((x) => x.name)).toEqual(['wanda']);
  });

  it('only the host has the switch', () => {
    const { s, other, code } = lobby({ allowSpectators: false });
    other.say({ t: 'settings', settings: { allowSpectators: true } });
    expect(other.error).toBe('not_host');
    const w = s.discord('wanda');
    w.watch(code);
    expect(w.error).toBe('no_spectators');
  });

  it('turns guests away, who can still join and play', () => {
    const { s, code } = lobby();
    const g = s.guest('gus');
    g.watch(code);
    expect(g.error).toBe('discord_only');
    expect(g.all('room')).toHaveLength(0);
    g.say({ t: 'join', code });
    expect(g.room.players.map((p) => p.name)).toContain('gus');
  });

  it('has a limit of its own and leaves the players their places', () => {
    const { s, host, code } = lobby({ maxPlayers: 3 });
    for (let i = 0; i < MAX_WATCHERS; i++) s.discord(`w${i}`).watch(code);
    const late = s.discord('late');
    late.watch(code);
    expect(late.error).toBe('room_full');
    const third = s.guest('third');
    third.say({ t: 'join', code });
    s.hub.tick();
    expect(host.room.players).toHaveLength(3);
    expect(host.room.watchers).toHaveLength(MAX_WATCHERS);
    expect(s.hub.publicRooms()[0]).toMatchObject({ players: 3, watchers: MAX_WATCHERS, allowSpectators: true });
  });

  it('keeps the kicked and the banned from coming back to watch', () => {
    const { s, host, code } = lobby();
    const w = s.discord('wanda');
    w.watch(code);
    host.say({ t: 'kick', id: w.id });
    expect(w.last('left')!.reason).toBe('kicked');
    w.watch(code);
    expect(w.error).toBe('kicked');

    // A player whose own page is caught hiding the blindfold is banned, and so is the browser they used.
    const p = s.discord('pat', 'browser-1');
    p.say({ t: 'join', code });
    host.say({ t: 'kick', id: p.id });
    p.watch(code);
    expect(p.error).toBe('kicked');
  });

  it('keeps out whoever was banned for cheating, under any name in that browser', async () => {
    const s = new Stage();
    const host = s.guest('host', 'b1'), other = s.guest('other', 'b2'), third = s.guest('third', 'b3');
    host.say({ t: 'create', settings: { mapId: 'field', allowSpectators: true, hunters: 1 } });
    const { code } = host.room;
    for (const c of [other, third]) c.say({ t: 'join', code });
    host.say({ t: 'start' });
    await s.settle();
    for (const c of [host, other, third]) c.say({ t: 'loaded', round: 1 });
    s.run(50);
    const hunter = [host, other, third].find((c) => c.last('round')!.role === 'hunter')!;
    hunter.say({ t: 'tampered', what: 'blindfold' });
    expect(hunter.last('left')!.reason).toBe('cheating');
    const again = s.discord('innocent', hunter.device);
    again.watch(code);
    expect(again.error).toBe('banned');
    expect(again.all('room')).toHaveLength(0);
  });
});

describe('coming and going', () => {
  it('lets a player watch instead and a spectator play instead, but never leaves a room without players', () => {
    const s = new Stage();
    const a = s.discord('ann');
    a.say({ t: 'create', settings: { allowSpectators: true } });
    const { code } = a.room;
    a.watch(code);
    expect(a.error).toBe('bad_request');
    const b = s.guest('bob');
    b.say({ t: 'join', code });
    a.watch(code);
    s.hub.tick();
    expect(b.room.players.map((p) => p.name)).toEqual(['bob']);
    expect(b.room.watchers.map((p) => p.name)).toEqual(['ann']);
    expect(b.room.hostId).toBe(b.id);
    a.say({ t: 'join', code });
    s.hub.tick();
    expect(b.room.players.map((p) => p.name)).toEqual(['bob', 'ann']);
    expect(b.room.watchers).toEqual([]);
  });

  it('never makes a spectator the host, and closes when the last player leaves', () => {
    const { host, other, s, code } = lobby();
    const w = s.discord('wanda');
    w.watch(code);
    host.say({ t: 'leave' });
    s.hub.tick();
    expect(w.room.hostId).toBe(other.id);
    other.say({ t: 'leave' });
    expect(w.last('left')!.reason).toBe('closed');
    w.watch(code);
    expect(w.error).toBe('no_room');
  });

  it('puts a spectator back after a lost connection, and forgets one who stays away', async () => {
    const { s, w, host } = await round();
    w.ws.close();
    s.run(100);
    expect(host.room.watchers[0]!.connected).toBe(false);
    w.connect();
    expect(w.room.watchers[0]).toMatchObject({ id: w.id, connected: true });
    expect(w.last('round')!.role).toBe('spectator');
    w.ws.close();
    s.run(62_000);
    expect(host.room.watchers).toEqual([]);
  });

  it('sends spectators home when the host turns them off, in the middle of a round too', async () => {
    const { s, host, w, code } = await round();
    // Another setting leaves them where they are.
    host.say({ t: 'settings', settings: { rounds: 5 } });
    expect(host.error).toBeUndefined();
    expect(w.last('left')).toBeUndefined();
    host.say({ t: 'settings', settings: { allowSpectators: false } });
    s.hub.tick();
    expect(w.last('left')!.reason).toBe('spectators_off');
    expect(host.room).toMatchObject({ phase: 'hiding', watchers: [], settings: { allowSpectators: false, rounds: 5 } });
    w.watch(code);
    expect(w.error).toBe('no_spectators');
    host.say({ t: 'settings', settings: { allowSpectators: true } });
    w.watch(code);
    expect(w.last('round')!.role).toBe('spectator');
  });
});

describe('a round with a spectator', () => {
  it('does not count them as a player', async () => {
    const s = new Stage();
    const host = s.guest('host'), w = s.discord('wanda');
    host.say({ t: 'create', settings: { mapId: 'field', allowSpectators: true } });
    w.watch(host.room.code);
    host.say({ t: 'start' });
    expect(host.error).toBe('need_players');
    w.say({ t: 'start' });
    s.hub.tick();
    expect(host.room.phase).toBe('lobby');

    const r = await round();
    expect(r.host.room.phase).toBe('hiding');
    expect(r.host.room.players.map((p) => p.role).sort()).toEqual(['hunter', 'prop']);
  });

  it('shows the camera to props and spectators but never to hunters, held near the map', async () => {
    const { s, w, code, hunter, prop } = await round();
    const v = s.discord('vic');
    v.watch(code);
    w.say({ t: 'camera', pos: [3, 5, -4], yaw: 1, pitch: -0.5 });
    s.run(100);
    const cam = { id: w.id, p: [3, 5, -4], yaw: 1, pitch: -0.5 };
    expect(prop.last('snap')!.cameras).toEqual([cam]);
    s.run(10_000);
    expect(prop.last('snap')!.cameras).toEqual([cam]);
    expect(v.last('snap')!.cameras).toEqual([cam]);
    w.say({ t: 'camera', pos: [9000, 5, -9000], yaw: 1, pitch: 0 });
    s.run(100);
    expect(prop.last('snap')!.cameras[0]!.p).toEqual([30 + CAMERA_MARGIN, 5, -30 - CAMERA_MARGIN]);
    // Players who are not flying have no camera to send.
    hunter.say({ t: 'camera', pos: [0, 0, 0], yaw: 0, pitch: 0 });
    s.run(100);
    expect(prop.last('snap')!.cameras).toHaveLength(1);
    w.ws.close();
    s.run(100);
    expect(prop.last('snap')!.cameras).toEqual([]);
    expect(hunter.all('snap').every((m) => m.cameras.length === 0)).toBe(true);
  });

  it('shows a spectator no props until the hunt', async () => {
    const { s, w, hunter, prop } = await round();
    prop.say({ t: 'taunt', id: 1 });
    s.run(100);
    expect(w.last('snap')!.players.map((p) => p.id)).toEqual([hunter.id]);
    expect(w.last('snap')!.self).toBeNull();
    expect(w.all('snap').flatMap((m) => m.events)).toEqual([]);
    s.run(10_000);
    expect(w.last('snap')!.players.map((p) => p.id).sort()).toEqual([hunter.id, prop.id].sort());
  });

  it('ignores everything a player could do', async () => {
    const { s, w, host } = await round();
    for (const msg of [
      { t: 'settings', settings: { allowSpectators: false } }, { t: 'kick', id: host.id }, { t: 'taunt', id: 0 }, { t: 'shoot', yaw: 0, pitch: 0, at: 0 },
      { t: 'input', cmds: [{ seq: 1, mx: 1, mz: 0, yaw: 0, pitch: 0, buttons: 0 }] }, { t: 'tampered', what: 'blindfold' }, { t: 'loaded', round: 1 },
    ] satisfies ClientMsg[]) w.say(msg);
    s.run(100);
    expect(host.room.players).toHaveLength(2);
    expect(host.room.watchers).toHaveLength(1);
    expect(host.room.settings.allowSpectators).toBe(true);
  });

  it('keeps what spectators write among themselves until the round is over', async () => {
    const { s, w, code, hunter, prop } = await round();
    const v = s.discord('vic');
    v.watch(code);
    w.say({ t: 'chat', text: 'the crate!' });
    expect(v.last('chat')).toEqual({ t: 'chat', from: w.id, name: 'wanda', text: 'the crate!', aside: true });
    for (const c of [hunter, prop]) expect(c.all('chat').some((m) => m.text === 'the crate!')).toBe(false);
    // They read what players write.
    prop.say({ t: 'chat', text: 'hello' });
    expect(w.last('chat')!.text).toBe('hello');
    s.run(71_000);
    expect(hunter.room.phase).toBe('roundEnd');
    w.say({ t: 'chat', text: 'good round' });
    expect(hunter.last('chat')).toEqual({ t: 'chat', from: w.id, name: 'wanda', text: 'good round' });
  });

  it('keeps their voices from the players, and lets them hear who is near the camera', async () => {
    const { s, w, code, hunter, prop } = await round();
    const v = s.discord('vic');
    v.watch(code);
    s.run(10_000);
    for (const c of [w, v, hunter, prop]) c.clear();
    w.speak();
    expect([v.ws.heard, hunter.ws.heard, prop.ws.heard]).toEqual([[w.id], [], []]);
    // Without a camera in the round there is nowhere to hear from.
    v.clear();
    prop.speak();
    expect(v.ws.heard).toEqual([]);
    v.say({ t: 'camera', pos: [0, 2, -8], yaw: 0, pitch: 0 });
    prop.speak();
    expect(v.ws.heard).toEqual([prop.id]);
  });
});

describe('a prop that pins itself and flies', () => {
  /** The hunt, with the prop disguised as the crate and a second prop, no spectators allowed. */
  async function hunt() {
    const { s, host, other, code } = lobby({ allowSpectators: false, hunters: 1 });
    const third = s.guest('third');
    third.say({ t: 'join', code });
    host.say({ t: 'start' });
    await s.settle();
    const all = [host, other, third];
    for (const c of all) c.say({ t: 'loaded', round: 1 });
    s.run(100);
    const hunter = all.find((c) => c.last('round')!.role === 'hunter')!;
    const [prop, mate] = all.filter((c) => c !== hunter) as [Client, Client];
    return { s, host, code, hunter, prop, mate };
  }
  const body = (of: Client, seenBy: Client) => seenBy.last('snap')!.players.find((p) => p.id === of.id)!;
  const near = { ...field, props: [{ prop: 'crate', pos: [0, 0, -9] as Vec3, yaw: 0 }] };

  /** The same, flying, with the camera at `pos`. */
  async function aloft(pos: Vec3 = [5, 6, 5]) {
    const get = maps.get;
    maps.get = async () => ({ def: near });
    const h = await hunt().finally(() => { maps.get = get; });
    h.prop.say({ t: 'fly', on: true });
    h.s.run(100);
    expect(h.prop.last('snap')!.self!.flying).toBe(false); // nothing to pin yet
    h.prop.say({ t: 'disguise', propIndex: 0 });
    h.prop.say({ t: 'fly', on: true });
    h.prop.say({ t: 'camera', pos, yaw: 0, pitch: 0 });
    h.s.run(100);
    expect(h.prop.last('snap')!.self).toMatchObject({ flying: true, locked: true, prop: 'crate' });
    return h;
  }

  it('shows the camera to the other props and never to a hunter', async () => {
    const { s, host, hunter, prop, mate } = await aloft();
    host.say({ t: 'settings', settings: { hideProps: false } });
    // Not while they hide: it would show where the prop is.
    expect(mate.all('snap').every((m) => m.cameras.length === 0)).toBe(true);
    s.run(10_000);
    expect(hunter.room.phase).toBe('hunting');
    expect(mate.last('snap')!.cameras).toEqual([{ id: prop.id, p: [5, 6, 5], yaw: 0, pitch: 0 }]);
    expect(hunter.all('snap').every((m) => m.cameras.length === 0)).toBe(true);
    // Nor in the hunt, when props are hidden from each other.
    host.say({ t: 'settings', settings: { hideProps: true } });
    s.run(100);
    expect(mate.last('snap')!.cameras).toEqual([]);
  });

  it('shows spectators the camera only once it has left the prop', async () => {
    const { s, host, code, prop } = await aloft([0, 1, -9]);
    host.say({ t: 'settings', settings: { allowSpectators: true } });
    const w = s.discord('wanda');
    w.watch(code);
    prop.say({ t: 'camera', pos: [0, 6, 0], yaw: 0, pitch: 0 });
    s.run(100);
    expect(w.last('snap')!.cameras).toEqual([]); // the props are still hiding
    prop.say({ t: 'camera', pos: [0, 1, -9], yaw: 0, pitch: 0 });
    s.run(10_000);
    expect(w.last('snap')!.cameras).toEqual([]);
    prop.say({ t: 'camera', pos: [0, 6, 0], yaw: 0, pitch: 0 });
    s.run(100);
    expect(w.last('snap')!.cameras.map((c) => c.id)).toEqual([prop.id]);
  });

  it('leaves the prop where it is, taunting and speaking from there', async () => {
    const { s, hunter, prop, mate } = await aloft([0, 5, 29]);
    s.run(10_000);
    const before = body(prop, hunter);
    expect(before.prop).toBe('crate');
    prop.say({ t: 'taunt', id: 2 });
    prop.say({ t: 'disguise', propIndex: 0 });
    s.run(100);
    const taunt = hunter.all('snap').flatMap((m) => m.events).find((e) => e.e === 'taunt')!;
    expect(taunt).toMatchObject({ by: prop.id, pos: before.p });
    expect(body(prop, hunter)).toEqual(before);
    // The mate stands by the prop: it hears the prop, but the prop listens from its camera, far away.
    for (const c of [prop, mate]) c.clear();
    prop.speak();
    mate.speak();
    expect(mate.ws.heard).toEqual([prop.id]);
    expect(prop.ws.heard).toEqual([]);
    prop.say({ t: 'fly', on: false });
    mate.speak();
    expect(prop.ws.heard).toEqual([mate.id]);
  });

  it('is made to taunt by itself, from the prop', async () => {
    const { s, hunter, prop } = await aloft([0, 5, 29]);
    s.run(10_000 + AUTO_TAUNT_MS + 200);
    const forced = hunter.all('snap').flatMap((m) => m.events).find((e) => e.e === 'taunt' && e.by === prop.id);
    expect(forced).toMatchObject({ forced: true, pos: body(prop, hunter).p });
  });

  it('comes back when asked, when it lets go, when hit and when the connection drops', async () => {
    const { s, hunter, prop, mate } = await aloft();
    const flying = () => { s.run(100); return prop.last('snap')!.self!.flying; };
    prop.say({ t: 'fly', on: false });
    expect(flying()).toBe(false);
    expect(prop.last('snap')!.self!.locked).toBe(true);
    expect(mate.last('snap')!.cameras).toEqual([]);
    prop.say({ t: 'fly', on: true });
    prop.say({ t: 'lock', locked: false });
    expect(flying()).toBe(false);
    prop.say({ t: 'fly', on: true });
    s.run(10_000);
    // The hunter stands 20 m from the props and looks straight at them.
    hunter.say({ t: 'shoot', yaw: 0, pitch: -0.05, at: s.t });
    s.run(300);
    const hurt = [prop, mate].find((c) => c.all('snap').some((m) => m.events.some((e) => e.e === 'damage')))!;
    expect(hurt).toBe(prop);
    expect(prop.last('snap')!.self!.flying).toBe(false);
    prop.say({ t: 'fly', on: true });
    expect(flying()).toBe(true);
    prop.ws.close();
    s.run(100);
    expect(mate.last('snap')!.cameras).toEqual([]);
  });

  it('is not for hunters', async () => {
    const { s, hunter, mate } = await hunt();
    s.run(10_000);
    hunter.say({ t: 'fly', on: true });
    hunter.say({ t: 'camera', pos: [0, 5, 0], yaw: 0, pitch: 0 });
    s.run(100);
    expect(hunter.last('snap')!.self!.flying).toBe(false);
    expect(mate.last('snap')!.cameras).toEqual([]);
  });
});

describe('voice rules for spectators', () => {
  const at = (z: number, more: Partial<VoiceParty>): VoiceParty => ({ live: true, role: 'hunter', pos: [0, 0, z], ...more });
  const watcher = at(0, { live: false, watching: true, role: 'spectator' });
  it('hold in every phase', () => {
    expect(voiceRoute('lobby', watcher, at(0, {}))).toBe('flat');
    expect(voiceRoute('roundEnd', watcher, at(0, {}))).toBe('flat');
    for (const phase of ['hiding', 'hunting'] as const) {
      expect(voiceRoute(phase, watcher, watcher)).toBe('flat');
      expect(voiceRoute(phase, watcher, at(0, {}))).toBeNull();
      // Someone who is out may know where the others hide, so they are kept apart both ways.
      const out = at(0, { live: false, role: 'prop' });
      expect(voiceRoute(phase, watcher, out)).toBeNull();
      expect(voiceRoute(phase, out, watcher)).toBeNull();
      expect(voiceRoute(phase, at(5, {}), watcher)).toBe('near');
      expect(voiceRoute(phase, at(VOICE_RANGE + 10, {}), watcher)).toBeNull();
    }
    expect(voiceRoute('hiding', at(2, { role: 'prop' }), watcher)).toBeNull();
    expect(voiceRoute('hunting', at(2, { role: 'prop' }), watcher)).toBe('near');
  });
});

describe('messages', () => {
  it('refuses broken cameras', () => {
    for (const raw of [
      '{"t":"watch"}', '{"t":"camera"}', '{"t":"camera","pos":[1,2],"yaw":0,"pitch":0}', '{"t":"camera","pos":[1,2,"3"],"yaw":0,"pitch":0}',
      '{"t":"camera","pos":[1,2,1e999],"yaw":0,"pitch":0}', '{"t":"camera","pos":[1,2,3],"yaw":1e9,"pitch":0}', '{"t":"camera","pos":[1,2,3],"yaw":0}',
    ]) expect(parseClientMsg(raw), raw).toBeNull();
    expect(parseClientMsg('{"t":"camera","pos":[1,2,3],"yaw":0,"pitch":9,"x":1}')).toEqual({ t: 'camera', pos: [1, 2, 3], yaw: 0, pitch: Math.PI / 2 });
  });
});

describe('flying', () => {
  const bounds = { min: [-10, 0, -10] as Vec3, max: [10, 5, 10] as Vec3 };
  const fly = (seconds: number, look: { yaw: number; pitch: number }, move: { mx: number; mz: number; buttons: number }, fps = 60) => {
    let f = { pos: [0, 2, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
    for (let i = 0; i < seconds * fps; i++) f = flyStep(f, look, move, 1 / fps, bounds);
    return f.pos;
  };
  it('goes where the camera looks, and up and down', () => {
    const ahead = fly(1, { yaw: 0, pitch: 0 }, { mx: 0, mz: 1, buttons: 0 });
    expect(ahead[2]).toBeLessThan(-4);
    expect(ahead[1]).toBeCloseTo(2);
    expect(fly(0.5, { yaw: 0, pitch: 1 }, { mx: 0, mz: 1, buttons: 0 })[1]).toBeGreaterThan(3);
    expect(fly(0.5, { yaw: 0, pitch: -1.2 }, { mx: 0, mz: 0, buttons: Button.Jump })[1]).toBeGreaterThan(3);
    expect(fly(0.5, { yaw: 0, pitch: 0 }, { mx: 0, mz: 0, buttons: Button.Crouch })[1]).toBeLessThan(1);
    expect(fly(1, { yaw: 0, pitch: 0 }, { mx: 1, mz: 0, buttons: 0 })[0]).toBeGreaterThan(4);
  });
  it('is faster with sprint, about the same at any frame rate, and stays near the map', () => {
    const slow = fly(1, { yaw: 0, pitch: 0 }, { mx: 0, mz: 1, buttons: 0 })[2];
    expect(fly(1, { yaw: 0, pitch: 0 }, { mx: 0, mz: 1, buttons: Button.Sprint })[2]).toBeLessThan(slow * 1.7);
    expect(Math.abs(fly(1, { yaw: 0, pitch: 0 }, { mx: 0, mz: 1, buttons: 0 }, 20)[2] - slow)).toBeLessThan(0.6);
    expect(fly(30, { yaw: 0, pitch: 0 }, { mx: 0, mz: 1, buttons: Button.Sprint })[2]).toBe(-10 - CAMERA_MARGIN);
  });
});
