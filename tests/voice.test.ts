import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { STEP } from '../shared/constants.ts';
import type { CollisionWorld } from '../shared/physics/index.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { Identity, InputCmd, LoadedMap, MapDef, Vec3 } from '../shared/types.ts';
import {
  VOICE_MAX_PACKET, VOICE_MAX_PACKETS, VOICE_MAX_UP, VOICE_NEAR, VOICE_RANGE, VOICE_TAG, isVoiceUp, packVoiceDown,
  packVoiceUp, parseVoiceDown, voiceGain, voiceRoute, type VoiceParty,
} from '../shared/voice.ts';
import type { Logger, MapStore } from '../server/contracts.ts';
import { buildNav } from '../server/game/bots.ts';
import { createHub, type GameHub } from '../server/game/hub.ts';

// ------------------------------------------------------------------ fakes

const look = {
  skyTop: '#000000', skyHorizon: '#000000', fog: '#000000', fogNear: 1, fogFar: 2, sunColor: '#ffffff',
  sunIntensity: 1, sunDir: [0, 1, 0] as Vec3, ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
};

/** A flat field. Hunters start at z = +10 and props at z = -10: 20 m apart, within earshot. */
const field: MapDef = {
  id: 'field', name: 'Test Field', tagline: '', description: '', look,
  bounds: { min: [-60, -1, -60], max: [60, 10, 60] }, killY: -5, pieces: [],
  props: [{ prop: 'crate', pos: [20, 0, 0], yaw: 0 }],
  posters: [], lamps: [],
  spawns: { props: [{ pos: [0, 0, -10], yaw: 0 }], hunters: [{ pos: [0, 0, 10], yaw: 0 }] },
};

function fakeMaps(): MapStore {
  const loaded: LoadedMap = { def: field };
  return {
    list: () => [{ id: field.id, name: field.name, tagline: '', description: '', imported: false, propCount: 1 }],
    has: (id) => id === field.id,
    get: async (id) => (id === field.id ? loaded : null),
    importGlb: async () => { throw new Error('not here'); },
    glbPath: () => null,
    propChoices: () => null, setPropChoices: async () => null,
    remove: async () => false,
  };
}

/** Flat ground with exact movement, so distances are easy to work out. */
function fakeWorld(): CollisionWorld {
  return {
    step(state, cmd, params) {
      if (!params.frozen) {
        const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
        state.pos[0] += (-s * cmd.mz + c * cmd.mx) * params.walkSpeed * STEP;
        state.pos[2] += (-c * cmd.mz - s * cmd.mx) * params.walkSpeed * STEP;
      }
      state.pos[1] = 0;
      state.grounded = true;
    },
    raycast: () => null,
    fits: () => true,
    unstick: (pos) => pos,
    dispose() {},
  };
}

class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMsg[] = [];
  voices: Uint8Array[] = [];
  send(data: string | Uint8Array) {
    if (typeof data === 'string') this.sent.push(JSON.parse(data) as ServerMsg);
    else this.voices.push(data);
  }
  close() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.emit('close');
  }
  terminate() { this.close(); }
  ping() { this.emit('pong'); }
}

const quiet: Logger = { info() {}, warn() {}, error(msg, extra) { console.error(msg, extra); } };

class Harness {
  t = 1_000_000;
  hub: GameHub;
  constructor() {
    let a = 7;
    const rng = () => {
      a = (a * 1664525 + 1013904223) >>> 0;
      return a / 4294967296;
    };
    this.hub = createHub({ maps: fakeMaps(), log: quiet, now: () => this.t, rng, manualTick: true, createWorld: fakeWorld, buildNav });
  }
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
  join(name: string, hello = true): Client {
    const c = new Client(this, { id: `g_${name}`, name, avatarUrl: null, kind: 'guest' });
    if (hello) c.say({ t: 'hello', v: PROTOCOL_VERSION });
    return c;
  }
}

/** One 20 ms packet's worth of made-up Opus. */
const packet = (fill: number, length = 60) => new Uint8Array(length).fill(fill);

class Client {
  ws = new FakeSocket();
  seq = 0;
  constructor(readonly h: Harness, readonly identity: Identity) {
    h.hub.attach(this.ws as unknown as WebSocket, identity);
  }
  get id() { return this.identity.id; }
  say(msg: ClientMsg) { this.ws.emit('message', Buffer.from(JSON.stringify(msg)), false); }
  /** Sends bytes as a binary frame. */
  bytes(data: Uint8Array) { this.ws.emit('message', Buffer.from(data), true); }
  /** Says something, and returns what was said. */
  speak(fill = 7): Uint8Array[] {
    const packets = [packet(fill), packet(fill + 1, 44)];
    this.bytes(packUpOrThrow(packets));
    return packets;
  }
  last<T extends ServerMsg['t']>(t: T) { return (this.ws.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]).at(-1); }
  get code() { return this.last('room')!.room.code; }
  /** What arrived since the last call. */
  heard() {
    const out = this.ws.voices.map((v) => parseVoiceDown(v));
    this.ws.voices = [];
    return out;
  }
  walk(steps: number, partial: Partial<InputCmd>) {
    for (let i = 0; i < steps; i++) {
      this.say({ t: 'input', cmds: [{ seq: ++this.seq, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, ...partial }] });
      this.h.run(1);
    }
  }
}

function packUpOrThrow(packets: Uint8Array[]): Uint8Array {
  const frame = packVoiceUp(packets);
  if (!frame) throw new Error('nothing to pack');
  return frame;
}

/** Two players in a round that has reached the hiding phase. */
async function startedPair() {
  const h = new Harness();
  const a = h.join('ann'), b = h.join('bob');
  a.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 120, rounds: 1, caughtBecomeHunters: false } });
  h.hub.tick();
  b.say({ t: 'join', code: a.code });
  a.say({ t: 'start' });
  await h.settle();
  for (const c of [a, b]) c.say({ t: 'loaded', round: 1 });
  h.run(50);
  const hunter = a.last('round')!.role === 'hunter' ? a : b;
  const prop = hunter === a ? b : a;
  for (const c of [a, b]) c.heard();
  return { h, hunter, prop };
}

// ------------------------------------------------------------------ tests

describe('voice frames', () => {
  it('carries packets there and back unchanged', () => {
    const packets = [packet(1), packet(2, 1), packet(3, VOICE_MAX_PACKET)];
    const up = packUpOrThrow(packets);
    expect(up[0]).toBe(VOICE_TAG);
    expect(isVoiceUp(up)).toBe(true);
    for (const flat of [true, false]) {
      const down = parseVoiceDown(packVoiceDown(flat, 'd_123456789012345678', up));
      expect(down).toEqual({ flat, id: 'd_123456789012345678', packets });
    }
  });

  it('leaves out packets that are empty or too long, and sends nothing when none are left', () => {
    expect(packVoiceUp([])).toBeNull();
    expect(packVoiceUp([new Uint8Array(0), new Uint8Array(VOICE_MAX_PACKET + 1)])).toBeNull();
    const up = packUpOrThrow([new Uint8Array(0), packet(4, 10), ...new Array<Uint8Array>(10).fill(packet(5, 3))]);
    expect(parseVoiceDown(packVoiceDown(false, 'g_a', up))!.packets).toHaveLength(VOICE_MAX_PACKETS);
  });

  it('refuses frames that are not well formed', () => {
    const good = packUpOrThrow([packet(1, 20)]);
    const wrongTag = good.slice();
    wrongTag[0] = 2;
    const tooMany = new Uint8Array(1 + (VOICE_MAX_PACKETS + 1) * 2);
    tooMany[0] = VOICE_TAG;
    for (let i = 1; i < tooMany.length; i += 2) tooMany[i] = 1;
    for (const bad of [
      new Uint8Array(0), new Uint8Array([VOICE_TAG]), wrongTag, good.subarray(0, good.length - 1),
      new Uint8Array([VOICE_TAG, 0]), new Uint8Array([VOICE_TAG, 5, 1, 2]), tooMany, new Uint8Array(VOICE_MAX_UP + 1).fill(1),
    ]) expect(isVoiceUp(bad), String(bad.subarray(0, 8))).toBe(false);
    for (const bad of [
      new Uint8Array(0), new Uint8Array([VOICE_TAG, 0, 0, 1, 1]), new Uint8Array([VOICE_TAG, 0, 3, 65, 66, 67]),
      new Uint8Array([VOICE_TAG, 0, 200, 65, 2, 1, 1]), new Uint8Array([9, 0, 1, 65, 1, 1]), new Uint8Array([VOICE_TAG, 0, 1, 65, 4, 1]),
    ]) expect(parseVoiceDown(bad), String(bad)).toBeNull();
  });
});

describe('who hears whom', () => {
  const at = (role: VoiceParty['role'], live: boolean, z = 0): VoiceParty => ({ role, live, pos: [0, 0, z] });

  it('is loudest up close and silent at the edge of earshot', () => {
    expect(voiceGain(0)).toBe(1);
    expect(voiceGain(VOICE_NEAR)).toBe(1);
    expect(voiceGain(VOICE_RANGE)).toBe(0);
    expect(voiceGain(VOICE_RANGE * 3)).toBe(0);
    expect(voiceGain(NaN)).toBe(0);
    let before = 1;
    for (let d = VOICE_NEAR + 1; d < VOICE_RANGE; d++) {
      const g = voiceGain(d);
      expect(g).toBeLessThan(before);
      expect(g).toBeGreaterThan(0);
      before = g;
    }
  });

  it('lets everyone talk together outside the hiding and the hunt', () => {
    for (const phase of ['lobby', 'loading', 'roundEnd', 'matchEnd'] as const) {
      expect(voiceRoute(phase, at('prop', true), at('hunter', true, 500))).toBe('flat');
      expect(voiceRoute(phase, at('spectator', false), at('prop', true))).toBe('flat');
    }
  });

  it('carries a voice as far as earshot during the hunt, for either side', () => {
    expect(voiceRoute('hunting', at('prop', true), at('hunter', true, VOICE_RANGE - 1))).toBe('near');
    expect(voiceRoute('hunting', at('hunter', true), at('prop', true, VOICE_RANGE - 1))).toBe('near');
    expect(voiceRoute('hunting', at('prop', true), at('prop', true, 5))).toBe('near');
    expect(voiceRoute('hunting', at('prop', true), at('hunter', true, VOICE_RANGE + 5))).toBeNull();
    expect(voiceRoute('hunting', at('hunter', true), at('hunter', true, VOICE_RANGE + 5))).toBeNull();
  });

  it('lets hiding props hear each other the same from anywhere, and nobody else hear them', () => {
    expect(voiceRoute('hiding', at('prop', true), at('hunter', true, 1))).toBeNull();
    expect(voiceRoute('hiding', at('prop', true), at('spectator', false, 1))).toBeNull();
    for (const z of [0, 5, 900]) expect(voiceRoute('hiding', at('prop', true), at('prop', true, z))).toBe('flat');
    expect(voiceRoute('hiding', at('hunter', true), at('prop', true, 5))).toBeNull();
    expect(voiceRoute('hiding', at('hunter', true), at('hunter', true, 5))).toBe('near');
  });

  it('never lets those who are out be heard by those still playing', () => {
    expect(voiceRoute('hunting', at('prop', false), at('prop', true, 1))).toBeNull();
    expect(voiceRoute('hunting', at('hunter', false), at('hunter', true, 1))).toBeNull();
    expect(voiceRoute('hunting', at('spectator', false), at('hunter', true, 1))).toBeNull();
    expect(voiceRoute('hunting', at('prop', false), at('hunter', false, 900))).toBe('flat');
  });

  it('lets a hunter who is out hear the hunters only, as they watch only hunters', () => {
    expect(voiceRoute('hunting', at('prop', true), at('hunter', false, 1))).toBeNull();
    expect(voiceRoute('hunting', at('hunter', true), at('hunter', false, 900))).toBe('near');
    expect(voiceRoute('hunting', at('prop', true), at('prop', false, 900))).toBe('near');
    expect(voiceRoute('hunting', at('hunter', true), at('spectator', false, 900))).toBe('near');
  });
});

describe('voice through the server', () => {
  it('passes a voice to everyone else in the lobby, and not back to the speaker', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob'), c = h.join('cat'), elsewhere = h.join('dee');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    h.hub.tick();
    for (const x of [b, c]) x.say({ t: 'join', code: a.code });
    elsewhere.say({ t: 'create', settings: { mapId: 'field' } });
    const said = a.speak();
    expect(a.heard()).toEqual([]);
    expect(elsewhere.heard()).toEqual([]);
    for (const x of [b, c]) expect(x.heard()).toEqual([{ flat: true, id: 'g_ann', packets: said }]);
  });

  it('drops what is malformed, oversized, unannounced or roomless without complaint', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob'), silent = h.join('eve', false), alone = h.join('sol');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    h.hub.tick();
    b.say({ t: 'join', code: a.code });
    const errors = () => a.ws.sent.filter((m) => m.t === 'error').length;
    const before = errors();
    a.bytes(new Uint8Array([VOICE_TAG, 9, 1]));
    a.bytes(new Uint8Array([4, 1, 1]));
    a.bytes(new Uint8Array(VOICE_MAX_UP + 1).fill(1));
    silent.speak();
    alone.speak();
    expect(b.heard()).toEqual([]);
    expect(errors()).toBe(before);
    expect(a.ws.readyState).toBe(1);
  });

  it('stops passing on a flood of frames, and takes them up again after', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    h.hub.tick();
    b.say({ t: 'join', code: a.code });
    for (let i = 0; i < 1000; i++) a.speak();
    const passed = b.heard().length;
    expect(passed).toBeGreaterThan(50);
    expect(passed).toBeLessThan(200);
    // Voice is metered apart from the game, so a flood of it does not hold up play.
    a.say({ t: 'chat', text: 'still here' });
    expect(b.last('chat')?.text).toBe('still here');
    h.run(2000);
    a.speak();
    expect(b.heard()).toHaveLength(1);
  });

  it('skips a listener whose connection is backed up', () => {
    const h = new Harness();
    const a = h.join('ann'), b = h.join('bob');
    a.say({ t: 'create', settings: { mapId: 'field' } });
    h.hub.tick();
    b.say({ t: 'join', code: a.code });
    b.ws.bufferedAmount = 10_000_000;
    a.speak();
    expect(b.heard()).toEqual([]);
  });

  it('hides a hiding prop from the hunter, then carries it only within earshot', async () => {
    const { h, hunter, prop } = await startedPair();
    // Hiding: the hunter is blindfolded and is shown no props.
    prop.speak();
    expect(hunter.heard()).toEqual([]);
    // Nor is the prop shown the hunter, so it could not tell where the voice came from.
    hunter.speak();
    expect(prop.heard()).toEqual([]);

    // The hunt: they stand 20 m apart.
    h.run(10_500);
    expect(hunter.last('phase')?.phase).toBe('hunting');
    const again = prop.speak();
    expect(hunter.heard()).toEqual([{ flat: false, id: prop.id, packets: again }]);

    // The prop walks 12 m further away along -Z, out of earshot. Both directions go quiet.
    prop.walk(Math.ceil(12 / (4.6 * STEP)), { mz: 1 });
    prop.speak();
    hunter.speak();
    expect(hunter.heard()).toEqual([]);
    expect(prop.heard()).toEqual([]);

    // And comes back.
    prop.walk(Math.ceil(12 / (4.6 * STEP)), { mz: -1 });
    prop.speak();
    expect(hunter.heard()).toHaveLength(1);
  });

  it('keeps someone who joined mid-round apart from the players, and lets all talk when the round ends', async () => {
    const { h, hunter, prop } = await startedPair();
    h.run(10_500);
    const late = h.join('zed');
    late.say({ t: 'join', code: hunter.code });
    h.run(50);
    late.speak();
    expect(hunter.heard()).toEqual([]);
    expect(prop.heard()).toEqual([]);
    // They watch, so they hear the players from wherever they are looking.
    prop.speak();
    expect(late.heard().map((v) => v?.flat)).toEqual([false]);
    hunter.heard();

    // The prop leaves, which ends the round: now everyone hears everyone.
    prop.say({ t: 'leave' });
    h.run(100);
    expect(hunter.last('phase')?.phase).toBe('roundEnd');
    const said = late.speak();
    expect(hunter.heard()).toEqual([{ flat: true, id: 'g_zed', packets: said }]);
  });
});
