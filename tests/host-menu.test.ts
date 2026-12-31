/** What the host may do to a room while people play in it, and that nobody else may. */
import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { KICK_MS, ROUND_END_MS, SCORE_TAUNT } from '../shared/constants.ts';
import type { CollisionWorld } from '../shared/physics/index.ts';
import { PROTOCOL_VERSION, type ClientMsg, type ServerMsg } from '../shared/protocol.ts';
import type { Identity, LoadedMap, MapDef, RoomSettings, RoomState, Vec3 } from '../shared/types.ts';
import { packVoiceUp } from '../shared/voice.ts';
import type { BanBook, Logger, MapStore } from '../server/contracts.ts';
import { createHub, type GameHub } from '../server/game/hub.ts';
import { parseClientMsg } from '../server/game/validate.ts';

// ------------------------------------------------------------------ fakes

const look = {
  skyTop: '#000000', skyHorizon: '#000000', fog: '#000000', fogNear: 1, fogFar: 2, sunColor: '#ffffff',
  sunIntensity: 1, sunDir: [0, 1, 0] as Vec3, ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
};
const flat = (id: string, name: string): MapDef => ({
  id, name, tagline: '', description: '', look,
  bounds: { min: [-60, -1, -60], max: [60, 10, 60] }, killY: -5, pieces: [],
  props: [{ prop: 'crate', pos: [20, 0, 0], yaw: 0 }],
  posters: [], lamps: [],
  spawns: { props: [{ pos: [0, 0, -5], yaw: 0 }], hunters: [{ pos: [0, 0, 5], yaw: 0 }] },
});
const defs = new Map([['field', flat('field', 'Test Field')], ['yard', flat('yard', 'Test Yard')]]);

const fakeMaps = (): MapStore => ({
  list: () => [...defs.values()].map(({ id, name }) => ({ id, name, tagline: '', description: '', imported: false, propCount: 1 })),
  has: (id) => defs.has(id),
  get: async (id): Promise<LoadedMap | null> => (defs.has(id) ? { def: defs.get(id)! } : null),
  importGlb: async () => { throw new Error('not here'); },
  glbPath: () => null,
  propChoices: () => null, setPropChoices: async () => null,
  remove: async () => false,
});

const still = (): CollisionWorld => ({
  step(state) { state.pos[1] = 0; state.grounded = true; },
  raycast: () => null, fits: () => true, unstick: (pos) => pos, dispose() {},
});

class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  sent: ServerMsg[] = [];
  voices = 0;
  send(data: string | Uint8Array) {
    if (typeof data === 'string') this.sent.push(JSON.parse(data) as ServerMsg);
    else this.voices++;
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
  constructor(bans?: BanBook) {
    let a = 7;
    const rng = () => {
      a = (a * 1664525 + 1013904223) >>> 0;
      return a / 4294967296;
    };
    this.hub = createHub({
      maps: fakeMaps(), log: quiet, bans, now: () => this.t, rng, manualTick: true, createWorld: still,
      createBot: () => ({ think: () => ({ cmd: { seq: 1, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0 }, actions: [] }) }),
      buildNav: () => null,
    });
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
  join(name: string, device = `${name}-pc`, kind: Identity['kind'] = 'guest'): Client {
    const c = new Client(this, { id: `g_${name}`, name, avatarUrl: null, kind }, device);
    c.say({ t: 'hello', v: PROTOCOL_VERSION });
    return c;
  }
}

class Client {
  ws = new FakeSocket();
  constructor(readonly h: Harness, readonly identity: Identity, readonly device: string) {
    h.hub.attach(this.ws as unknown as WebSocket, identity, device);
  }
  get id() { return this.identity.id; }
  say(msg: ClientMsg) { this.ws.emit('message', Buffer.from(JSON.stringify(msg)), false); }
  speak() { this.ws.emit('message', Buffer.from(packVoiceUp([new Uint8Array(60).fill(7)])!), true); }
  all<T extends ServerMsg['t']>(t: T) { return this.ws.sent.filter((m) => m.t === t) as Extract<ServerMsg, { t: T }>[]; }
  last<T extends ServerMsg['t']>(t: T) { return this.all(t).at(-1); }
  get room(): RoomState { return this.last('room')!.room; }
  /** Sends a message and gives the code of the error it met, or 'ok'. */
  tries(msg: ClientMsg): string {
    const before = this.all('error').length;
    this.say(msg);
    this.h.hub.tick();
    return this.all('error')[before]?.code ?? 'ok';
  }
  sees(who: Client) { return this.room.players.find((p) => p.id === who.id); }
}

/** Ann is the host; Bob and Cat are guests in her room. */
function lobby(settings: Partial<RoomSettings> = {}, h = new Harness()) {
  const ann = h.join('ann'), bob = h.join('bob'), cat = h.join('cat');
  ann.say({ t: 'create', settings: { mapId: 'field', hideSeconds: 10, huntSeconds: 60, rounds: 2, hunters: 1, ...settings } });
  h.hub.tick();
  const { code } = ann.room;
  bob.say({ t: 'join', code });
  cat.say({ t: 'join', code });
  h.hub.tick();
  return { h, ann, bob, cat, code, all: [ann, bob, cat] };
}

async function load(h: Harness, all: Client[]) {
  await h.settle();
  for (const p of all) p.say({ t: 'loaded', round: p.last('round')!.round });
  h.run(50);
}

async function match(settings: Partial<RoomSettings> = {}) {
  const r = lobby(settings);
  r.ann.say({ t: 'start' });
  await load(r.h, r.all);
  expect(r.ann.room.phase).toBe('hiding');
  return r;
}

// ------------------------------------------------------------------ tests

describe('messages', () => {
  it('refuses host messages that are not whole', () => {
    for (const raw of [
      '{"t":"ban"}', '{"t":"ban","id":5}', '{"t":"unban"}', '{"t":"mute","id":"x"}', '{"t":"mute","id":"x","muted":"yes"}',
      '{"t":"makeHost"}', '{"t":"matchControl","what":"end"}', '{"t":"matchControl","what":"explode","round":1}',
      '{"t":"matchControl","what":"end","round":"1"}',
    ]) expect(parseClientMsg(raw), raw).toBeNull();
    expect(parseClientMsg('{"t":"mute","id":"x","muted":true,"extra":1}')).toEqual({ t: 'mute', id: 'x', muted: true });
  });
});

describe('who may', () => {
  it('refuses every host action from anyone else, and changes nothing', async () => {
    const { ann, bob, cat } = await match();
    const asked: ClientMsg[] = [
      { t: 'settings', settings: { locked: true, rounds: 5 } }, { t: 'kick', id: cat.id }, { t: 'ban', id: cat.id },
      { t: 'unban', id: cat.id }, { t: 'mute', id: cat.id, muted: true }, { t: 'makeHost', id: bob.id },
      { t: 'matchControl', what: 'end', round: 1 }, { t: 'matchControl', what: 'restart', round: 1 }, { t: 'matchControl', what: 'lobby', round: 1 },
    ];
    for (const msg of asked) expect(bob.tries(msg), JSON.stringify(msg)).toBe('not_host');
    expect(ann.room).toMatchObject({ hostId: ann.id, phase: 'hiding', round: 1, settings: { locked: false, rounds: 2 } });
    expect(ann.room.players.map((p) => [p.id, p.muted])).toEqual([[ann.id, false], [bob.id, false], [cat.id, false]]);
  });

  it('goes by who is host now, not by who was', async () => {
    const { ann, bob, cat } = await match();
    expect(ann.tries({ t: 'makeHost', id: bob.id })).toBe('ok');
    expect(cat.room.hostId).toBe(bob.id);
    expect(ann.tries({ t: 'kick', id: cat.id })).toBe('not_host');
    expect(bob.tries({ t: 'kick', id: ann.id })).toBe('ok');
    expect(ann.last('left')!.reason).toBe('kicked');
  });
});

describe('kick and ban', () => {
  it('lets a kicked player back after a minute, and not before', async () => {
    const { h, ann, bob, code } = await match();
    ann.say({ t: 'kick', id: bob.id });
    h.hub.tick();
    expect(bob.last('left')!.reason).toBe('kicked');
    expect(ann.sees(bob)).toBeUndefined();
    expect(bob.tries({ t: 'join', code })).toBe('kicked');
    h.run(KICK_MS - 2000);
    expect(bob.tries({ t: 'join', code })).toBe('kicked');
    h.run(2100);
    expect(bob.tries({ t: 'join', code })).toBe('ok');
    expect(ann.sees(bob)).toBeDefined();
  });

  it('keeps a banned player and their browser out until the host lifts it', async () => {
    const { h, ann, bob, cat, code } = await match();
    ann.say({ t: 'ban', id: bob.id });
    expect(bob.last('left')!.reason).toBe('banned');
    expect(ann.all('cheater')).toHaveLength(0);
    expect(ann.last('bans')!.bans).toEqual([{ id: bob.id, name: 'bob', reason: 'host' }]);
    expect(JSON.stringify([...ann.ws.sent, ...cat.ws.sent])).not.toContain('-pc');
    expect(cat.all('bans')).toHaveLength(0);

    h.run(KICK_MS + 1000);
    expect(bob.tries({ t: 'join', code })).toBe('banned');
    const renamed = h.join('robert', bob.device);
    expect(renamed.tries({ t: 'join', code })).toBe('banned');
    ann.say({ t: 'unban', id: bob.id });
    expect(ann.last('bans')!.bans).toEqual([]);
    expect(renamed.tries({ t: 'join', code })).toBe('ok');
  });

  it('cannot be turned on the host, on bots, or on a ban for cheating', async () => {
    const { h, ann, bob, cat, code } = await match({ bots: 1 });
    ann.say({ t: 'ban', id: ann.id });
    ann.say({ t: 'kick', id: ann.id });
    const bot = ann.room.players.find((p) => p.kind === 'bot')!;
    ann.say({ t: 'ban', id: bot.id });
    expect(ann.tries({ t: 'kick', id: bot.id })).toBe('wrong_phase');
    expect(ann.room.players).toHaveLength(4);

    // Whoever hunts is caught; with one hunter among four that may be the bot, so make them all hunt but one.
    const hunter = [bob, cat].find((p) => ann.sees(p)!.role === 'hunter');
    if (!hunter) {
      ann.say({ t: 'settings', settings: { hunters: 3 } });
      ann.say({ t: 'matchControl', what: 'restart', round: 1 });
      await load(h, [ann, bob, cat]);
    }
    const cheat = [bob, cat].find((p) => ann.sees(p)!.role === 'hunter')!;
    cheat.say({ t: 'tampered', what: 'blindfold' });
    expect(ann.last('bans')!.bans).toEqual([{ id: cheat.id, name: cheat.identity.name, reason: 'cheating', detail: 'Hid the blindfold while the props were hiding' }]);
    expect(ann.tries({ t: 'unban', id: cheat.id })).toBe('bad_request');
    expect(cheat.tries({ t: 'join', code })).toBe('banned');
  });
});

describe('mute', () => {
  it('stops a voice for everyone, says so to all, and outlasts a new name', async () => {
    const { h, ann, bob, cat, code } = lobby();
    bob.speak();
    expect([ann.ws.voices, cat.ws.voices]).toEqual([1, 1]);
    ann.say({ t: 'mute', id: bob.id, muted: true });
    h.hub.tick();
    expect(bob.sees(bob)!.muted).toBe(true);
    bob.speak();
    cat.speak();
    expect([ann.ws.voices, bob.ws.voices, cat.ws.voices]).toEqual([2, 1, 1]);

    bob.say({ t: 'leave' });
    const renamed = h.join('robert', bob.device);
    renamed.say({ t: 'join', code });
    h.hub.tick();
    expect(ann.sees(renamed)!.muted).toBe(true);
    renamed.speak();
    expect(ann.ws.voices).toBe(2);
    ann.say({ t: 'mute', id: renamed.id, muted: false });
    renamed.speak();
    expect(ann.ws.voices).toBe(3);
  });
});

describe('the role of host', () => {
  it('is only handed to someone who is there', () => {
    const { h, ann, bob } = lobby({ bots: 1 });
    ann.say({ t: 'makeHost', id: ann.room.players.find((p) => p.kind === 'bot')!.id });
    ann.say({ t: 'makeHost', id: 'nobody' });
    bob.ws.close();
    h.hub.tick();
    expect(ann.tries({ t: 'makeHost', id: bob.id })).toBe('bad_request');
    expect(ann.room.hostId).toBe(ann.id);
  });

  it('passes on when the host leaves mid-match, with the ban list, and the match goes on', async () => {
    const { h, ann, bob, cat } = await match({ bots: 3 });
    ann.say({ t: 'ban', id: bob.id });
    ann.say({ t: 'leave' });
    h.run(100);
    expect(cat.room.hostId).toBe(cat.id);
    expect(cat.last('bans')!.bans.map((b) => b.name)).toEqual(['bob']);
    expect(cat.room.phase).not.toBe('lobby');
  });

  it('passes on when the host drops out for good, and stays when they only blink', async () => {
    const { h, ann, bob } = await match({ hideSeconds: 60 });
    ann.ws.close();
    h.run(3000);
    const back = h.join('ann');
    h.run(100);
    expect(back.room.hostId).toBe(ann.id);
    expect(back.all('bans')).toHaveLength(1);
    back.ws.close();
    h.run(12_000);
    expect(bob.room.hostId).toBe(bob.id);
  });

  it('goes back to a host who left or dropped out, however late, and even into a locked room', async () => {
    const { h, ann, bob, code } = await match({ hideSeconds: 90, huntSeconds: 600 });
    ann.say({ t: 'ban', id: h.join('cat').id });
    ann.say({ t: 'settings', settings: { locked: true } });
    ann.say({ t: 'leave' });
    h.run(100);
    expect(bob.room.hostId).toBe(bob.id);
    expect(ann.tries({ t: 'join', code })).toBe('ok');
    h.run(100);
    expect(bob.room.hostId).toBe(ann.id);
    expect(ann.last('bans')!.bans.map((b) => b.name)).toEqual(['cat']);
    expect(bob.tries({ t: 'settings', settings: { rounds: 5 } })).toBe('not_host');

    for (const away of [12_000, 200_000]) { // the place is kept at first, and later given up
      h.hub.tick();
      const now = h.join('ann');
      h.run(100);
      now.ws.close();
      h.run(away);
      expect(bob.room.hostId).toBe(bob.id);
      const back = h.join('ann');
      if (!bob.sees(back)) expect(back.tries({ t: 'join', code })).toBe('ok');
      h.run(100);
      expect(bob.room.hostId).toBe(ann.id);
      expect(back.tries({ t: 'settings', settings: { rounds: 4 } })).toBe('ok');
    }
  });

  it('goes by the session, not by the name', () => {
    const { h, ann, bob, code } = lobby();
    ann.say({ t: 'leave' });
    const fake = new Client(h, { id: 'g_other', name: 'ann', avatarUrl: null, kind: 'guest' }, 'other-pc');
    fake.say({ t: 'hello', v: PROTOCOL_VERSION });
    expect(fake.tries({ t: 'join', code })).toBe('ok');
    h.run(100);
    expect(bob.room.hostId).toBe(bob.id);
  });

  it('stays with whoever was handed it on purpose, and goes back to them', () => {
    const { h, ann, bob, cat, code } = lobby();
    ann.say({ t: 'makeHost', id: bob.id });
    ann.say({ t: 'leave' });
    ann.say({ t: 'join', code });
    h.run(100);
    expect(cat.room.hostId).toBe(bob.id);
    bob.say({ t: 'leave' });
    h.run(100);
    expect(cat.room.hostId).toBe(cat.id);
    // A stand-in can pass it on, which takes nothing from Bob.
    cat.say({ t: 'makeHost', id: ann.id });
    h.run(100);
    expect(cat.room.hostId).toBe(ann.id);
    bob.say({ t: 'join', code });
    h.run(100);
    expect(cat.room.hostId).toBe(bob.id);
  });

  it('waits for a host who watches until they play again', () => {
    const h = new Harness();
    const ann = h.join('ann', 'ann-pc', 'discord'), bob = h.join('bob');
    ann.say({ t: 'create', settings: { mapId: 'field', allowSpectators: true } });
    h.hub.tick();
    const { code } = ann.room;
    bob.say({ t: 'join', code });
    ann.say({ t: 'watch', code });
    h.run(100);
    expect(bob.room.hostId).toBe(bob.id);
    ann.say({ t: 'join', code });
    h.run(100);
    expect(bob.room.hostId).toBe(ann.id);
  });

  it('is lost for good with a ban', () => {
    const { h, ann, bob, code } = lobby();
    ann.ws.close();
    h.run(12_000);
    expect(bob.room.hostId).toBe(bob.id);
    bob.say({ t: 'ban', id: ann.id });
    const back = h.join('ann');
    expect(back.tries({ t: 'join', code })).toBe('banned');
    bob.say({ t: 'unban', id: ann.id });
    expect(back.tries({ t: 'join', code })).toBe('ok');
    h.run(100);
    expect(bob.room.hostId).toBe(bob.id);
  });
});

describe('names on props', () => {
  it('are on until the host turns them off, which counts at once', async () => {
    const { h, ann, bob } = await match();
    expect(bob.room.settings.propNames).toBe(true);
    expect(bob.tries({ t: 'settings', settings: { propNames: false } })).toBe('not_host');
    ann.say({ t: 'settings', settings: { propNames: 'no' as never } });
    h.run(50);
    expect(bob.room.settings.propNames).toBe(true);
    ann.say({ t: 'settings', settings: { propNames: false } });
    h.run(50);
    expect(bob.room).toMatchObject({ phase: 'hiding', round: 1, settings: { propNames: false } });
  });
});

describe('hiding props from each other', () => {
  it('is on until the host turns it off, which counts at once', async () => {
    const { h, ann, bob } = await match();
    expect(bob.room.settings.hideProps).toBe(true);
    expect(bob.tries({ t: 'settings', settings: { hideProps: false } })).toBe('not_host');
    ann.say({ t: 'settings', settings: { hideProps: 0 as never } });
    h.run(50);
    expect(bob.room.settings.hideProps).toBe(true);
    ann.say({ t: 'settings', settings: { hideProps: false } });
    h.run(50);
    expect(bob.room).toMatchObject({ phase: 'hiding', round: 1, settings: { hideProps: false, propNames: true } });
  });
});

describe('a locked room', () => {
  it('lets nobody new in, by code, quick play or the public list, but keeps those who belong', async () => {
    const { h, ann, bob, code } = await match({ isPublic: true });
    expect(h.hub.publicRooms()).toHaveLength(1);
    ann.say({ t: 'settings', settings: { locked: true } });
    expect(h.hub.publicRooms()).toHaveLength(0);
    const dan = h.join('dan');
    expect(dan.tries({ t: 'join', code })).toBe('locked');
    dan.say({ t: 'quick' });
    h.hub.tick();
    expect(dan.room.code).not.toBe(code);

    bob.ws.close();
    h.run(2000);
    const back = h.join('bob');
    h.hub.tick();
    expect(back.room.code).toBe(code);
    ann.say({ t: 'settings', settings: { locked: false } });
    expect(h.join('eve').tries({ t: 'join', code })).toBe('ok');
  });

  it('is still open to whoever makes it', () => {
    const h = new Harness();
    const ann = h.join('ann');
    expect(ann.tries({ t: 'create', settings: { mapId: 'field', locked: true } })).toBe('ok');
    expect(ann.room.settings.locked).toBe(true);
  });
});

describe('spectators', () => {
  it('come and go with the switch, even during a match, and can be muted, kicked and banned', async () => {
    const { h, ann, bob, cat, code } = await match();
    const wes = h.join('wes', 'wes-pc', 'discord'), yan = h.join('yan', 'yan-pc', 'discord');
    expect(wes.tries({ t: 'watch', code })).toBe('no_spectators');
    ann.say({ t: 'settings', settings: { allowSpectators: true } });
    for (const w of [wes, yan]) expect(w.tries({ t: 'watch', code })).toBe('ok');
    expect(ann.room.watchers.map((w) => [w.id, w.muted])).toEqual([[wes.id, false], [yan.id, false]]);
    expect(ann.room.phase).toBe('hiding');

    // Spectators hear each other during a round.
    wes.speak();
    expect(yan.ws.voices).toBe(1);
    expect(bob.tries({ t: 'mute', id: wes.id, muted: true })).toBe('not_host');
    ann.say({ t: 'mute', id: wes.id, muted: true });
    wes.speak();
    expect(yan.ws.voices).toBe(1);
    h.hub.tick();
    expect(cat.room.watchers[0]!.muted).toBe(true);
    ann.say({ t: 'makeHost', id: wes.id });
    expect(ann.room.hostId).toBe(ann.id);

    ann.say({ t: 'kick', id: wes.id });
    expect(wes.last('left')!.reason).toBe('kicked');
    expect(wes.tries({ t: 'watch', code })).toBe('kicked');
    h.run(KICK_MS + 1000);
    expect(wes.tries({ t: 'watch', code })).toBe('ok');
    ann.say({ t: 'ban', id: yan.id });
    expect(ann.last('bans')!.bans).toEqual([{ id: yan.id, name: 'yan', reason: 'host' }]);
    expect(yan.tries({ t: 'watch', code })).toBe('banned');

    ann.say({ t: 'settings', settings: { rounds: 3 } });
    expect(wes.last('left')!.reason).toBe('kicked');
    ann.say({ t: 'settings', settings: { allowSpectators: false } });
    expect(wes.last('left')!.reason).toBe('spectators_off');
  });

  it('are kept out by a lock, unless they are in the room already', () => {
    const { h, ann, bob, code } = lobby({ allowSpectators: true });
    const wes = h.join('wes', 'wes-pc', 'discord'), yan = h.join('yan', 'yan-pc', 'discord');
    wes.say({ t: 'watch', code });
    ann.say({ t: 'settings', settings: { locked: true } });
    expect(yan.tries({ t: 'watch', code })).toBe('locked');
    expect(yan.tries({ t: 'join', code })).toBe('locked');
    expect(wes.tries({ t: 'join', code })).toBe('ok');
    expect(bob.sees(wes)).toBeDefined();
    expect(wes.tries({ t: 'watch', code })).toBe('ok');
    expect(bob.room.watchers).toHaveLength(1);
    expect(bob.sees(wes)).toBeUndefined();
  });
});

describe('the admin of the server', () => {
  it('lifts a ban on the host\'s list too, and a ban from the server covers spectators', () => {
    let watcher: Parameters<BanBook['watch']>[0];
    const barred = new Set<string>(), noted: string[] = [];
    const book: BanBook = {
      watch: (w) => { watcher = w; }, add: (_, ban) => void noted.push(ban.id), hostLifted: (_, id) => void noted.push(`-${id}`),
      roomClosed() {}, onServer: (id) => barred.has(id), list: () => [], lift: () => 'ok', extend: () => 'ok', forget: () => 'ok', flush: async () => true,
    };
    const { h, ann, bob, cat, code } = lobby({ allowSpectators: true }, new Harness(book));
    ann.say({ t: 'ban', id: bob.id });
    ann.say({ t: 'ban', id: cat.id });
    ann.say({ t: 'unban', id: cat.id });
    expect(noted).toEqual([bob.id, cat.id, `-${cat.id}`]);
    expect(ann.last('bans')!.bans).toHaveLength(1);
    watcher!.lifted(code, bob.id);
    expect(ann.last('bans')!.bans).toEqual([]);

    const wes = h.join('wes', 'wes-pc', 'discord');
    expect(wes.tries({ t: 'watch', code })).toBe('ok');
    barred.add(wes.id);
    watcher!.extended();
    expect(wes.last('left')!.reason).toBe('server');
    expect(wes.tries({ t: 'watch', code })).toBe('banned');
  });
});

describe('rules during a match', () => {
  it('leave the round being played alone and count from the next', async () => {
    const { h, ann, bob, all } = await match();
    const before = bob.last('phase')!.endsAt;
    ann.say({ t: 'settings', settings: { mapId: 'yard', bots: 2, hideSeconds: 30, huntSeconds: 120, rounds: 3 } });
    h.hub.tick();
    expect(bob.room).toMatchObject({ mapId: 'field', mapName: 'Test Field', settings: { mapId: 'yard', bots: 2 } });
    expect(bob.room.players).toHaveLength(3);
    expect(bob.last('phase')!.endsAt).toBe(before);
    h.run(before - h.t + 50);
    const hunting = bob.last('phase')!;
    expect(hunting.phase).toBe('hunting');
    expect(Math.round((hunting.endsAt - h.t) / 1000)).toBe(60);

    ann.say({ t: 'matchControl', what: 'end', round: 1 });
    await load(h, all);
    expect(bob.last('round')).toMatchObject({ round: 2, mapId: 'yard' });
    expect(bob.room).toMatchObject({ mapId: 'yard', mapName: 'Test Yard' });
    expect(bob.room.players).toHaveLength(5);
    expect(Math.round((bob.last('phase')!.endsAt - h.t) / 1000)).toBe(30);
    ann.say({ t: 'settings', settings: { rounds: 1 } });
    h.hub.tick();
    expect(bob.room.settings.rounds).toBe(2);
  });
});

describe('the match in the host\'s hands', () => {
  it('ends a round without points for surviving, and the last one ends the match', async () => {
    const { h, ann, bob, all } = await match();
    ann.say({ t: 'matchControl', what: 'end', round: 1 });
    expect(bob.all('roundEnd')).toHaveLength(0);
    expect(bob.room.players.every((p) => p.score === 0)).toBe(true);
    await load(h, all);
    expect(bob.room).toMatchObject({ phase: 'hiding', round: 2 });
    ann.say({ t: 'matchControl', what: 'end', round: 2 });
    expect(bob.room.phase).toBe('matchEnd');
  });

  it('plays a round again with its points taken back', async () => {
    const { h, ann, bob, all } = await match();
    h.run(10_100);
    expect(ann.last('phase')!.phase).toBe('hunting');
    const prop = all.find((p) => ann.sees(p)!.role === 'prop')!;
    prop.say({ t: 'taunt', id: 0 });
    h.run(50);
    expect(ann.sees(prop)!.score).toBe(SCORE_TAUNT);
    const seed = bob.last('round')!.layoutSeed;
    ann.say({ t: 'matchControl', what: 'restart', round: 1 });
    await load(h, all);
    expect(bob.room).toMatchObject({ phase: 'hiding', round: 1 });
    expect(bob.last('round')!.layoutSeed).not.toBe(seed);
    expect(ann.sees(prop)!.score).toBe(0);
  });

  it('goes back to the lobby, even while a map loads, with everyone still there', async () => {
    const { h, ann, bob } = lobby();
    ann.say({ t: 'start' });
    ann.say({ t: 'matchControl', what: 'lobby', round: 1 });
    await h.settle();
    h.run(200);
    expect(bob.room).toMatchObject({ phase: 'lobby', round: 0 });
    expect(bob.room.players).toHaveLength(3);
    expect(ann.tries({ t: 'start' })).toBe('ok');
  });

  it('refuses what does not fit the moment', async () => {
    const { h, ann, all } = lobby();
    expect(ann.tries({ t: 'matchControl', what: 'lobby', round: 0 })).toBe('wrong_phase');
    ann.say({ t: 'start' });
    expect(ann.tries({ t: 'matchControl', what: 'end', round: 1 })).toBe('wrong_phase');
    await load(h, all);
    ann.say({ t: 'matchControl', what: 'end', round: 1 });
    // The same press arriving twice must not cost the next round.
    expect(ann.tries({ t: 'matchControl', what: 'end', round: 1 })).toBe('wrong_phase');
    await load(h, all);
    expect(ann.room.round).toBe(2);
  });

  it('cannot keep everyone loading for ever', async () => {
    const { h, ann, all } = await match();
    const got: string[] = [];
    for (let i = 0; i < 5; i++) {
      got.push(ann.tries({ t: 'matchControl', what: 'restart', round: 1 }));
      await load(h, all);
    }
    expect(got.slice(0, 3)).toEqual(['ok', 'ok', 'ok']);
    expect(got.slice(3)).toContain('rate_limited');
    h.run(ROUND_END_MS);
    expect(ann.tries({ t: 'matchControl', what: 'restart', round: 1 })).toBe('ok');
  });
});
