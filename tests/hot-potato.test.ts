import { describe, expect, it } from 'vitest';
import type { MapStore } from '../server/contracts.ts';
import { createBot } from '../server/game/bots.ts';
import { Room, type Link } from '../server/game/room.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { StampClock, firstHunter, safePoints } from '../shared/hot-potato.ts';
import { builtinMap } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { RoomSettings } from '../shared/types.ts';

const none = () => 0;

describe('the stamp clock', () => {
  it('counts only the holder, and only during the hunt', () => {
    const c = new StampClock('a');
    expect(c.of('a', 5000)).toBe(0);
    c.start(10_000);
    expect(c.of('a', 14_000)).toBe(4000);
    c.pass('b', 15_000);
    c.pass('a', 18_000);
    c.stop(20_000);
    expect([c.of('a', 99_000), c.of('b', 99_000), c.of('c', 99_000)]).toEqual([7000, 3000, 0]);
    expect([c.turnsOf('a'), c.turnsOf('b'), c.turnsOf('c')]).toEqual([2, 1, 0]);
  });

  it('charges nothing for a stamp passed on before the hunt', () => {
    const c = new StampClock('a');
    c.pass('b', 1000);
    c.start(5000);
    expect([c.holder, c.of('a', 6000), c.of('b', 6000), c.turnsOf('a')]).toEqual(['b', 0, 1000, 0]);
  });

  it('gives a dropped stamp to whoever has hunted least, and never back to the holder', () => {
    const c = new StampClock('a');
    c.start(0);
    c.pass('b', 5000);
    c.pass('c', 6000);
    expect(c.next(['a', 'b', 'c'], 7000, () => 0.99)).toBe('b');
    expect(c.next(['a', 'b', 'c', 'd'], 7000, () => 0)).toBe('d');
    expect(c.next(['c'], 7000, () => 0)).toBeNull();
  });

  it('lets the least time win, then the most taunts, then shares it', () => {
    const c = new StampClock('a');
    c.start(0);
    c.pass('b', 30_000);
    c.stop(60_400);
    expect(c.winners(['a', 'b'], 60_400, none)).toEqual(['a', 'b']);
    expect(c.winners(['a', 'b'], 60_400, (id) => (id === 'b' ? 1 : 0))).toEqual(['b']);
    expect(c.winners(['a', 'b', 'c', 'd'], 60_400, none)).toEqual(['c', 'd']);
    // No number of taunts makes up for a second of hunting.
    c.charge('c', 1000);
    expect(c.winners(['c', 'd'], 60_400, (id) => (id === 'c' ? 500 : 0))).toEqual(['d']);
  });
});

describe('points and turns', () => {
  it('is a point for each second not spent hunting', () => {
    expect([safePoints(0, 210_000), safePoints(60_000, 210_000), safePoints(240_000, 210_000)]).toEqual([210, 150, 0]);
  });

  it('starts with whoever leads and is here', () => {
    const p = (id: string, score: number, due: number, here = true) => ({ id, score, due, here });
    expect(firstHunter([p('a', 0, 0.5), p('b', 0, 0.2), p('c', 0, 0.9)])).toBe('b');
    expect(firstHunter([p('a', 100, 0.5), p('b', 90, 0.2), p('c', 210, 0.1, false)])).toBe('a');
  });
});

// ------------------------------------------------------------ in a room

const def = builtinMap('print_works')!;
type Snap = Extract<ServerMsg, { t: 'snap' }>;

/** A room of people only, in the middle of a round. */
async function play(names: string[], settings: Partial<RoomSettings> = {}, seed = 3) {
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id, get: async (id: string) => (id === def.id ? { def } : null), propChoices: () => null,
  } as unknown as MapStore;
  const clock = { t: 1_000_000 };
  const room = new Room('POTAT', { ...DEFAULT_SETTINGS, mapId: def.id, hideSeconds: 10, huntSeconds: 60, hunters: 1, rounds: 2, ...settings }, {
    maps, log: { info() {}, warn() {}, error() {} }, levels: createLevelBook({ now: () => clock.t }), now: () => clock.t, rng: createRng(seed),
    createWorld: createCollisionWorld, createBot, buildNav: () => null, onMemberGone() {}, onClosed() {},
  });
  const heard = new Map<string, ServerMsg[]>();
  const ids = names.map((name) => {
    const got: ServerMsg[] = [];
    const id = `g_${name}`;
    heard.set(id, got);
    const link: Link = { ping: 0, send: (m) => got.push(m), raw: (text) => got.push(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false };
    room.addHuman({ id, name, avatarUrl: null, kind: 'guest' }, link);
    return id;
  });
  const run = (ms: number) => {
    for (const end = clock.t + ms; clock.t < end;) {
      clock.t += 1000 / 60;
      room.tick(clock.t);
    }
  };
  const load = async () => {
    await new Promise((done) => setTimeout(done, 0));
    for (const id of ids) room.handle(id, { t: 'loaded', round: room.round });
    run(50);
  };
  room.handle(ids[0]!, { t: 'start' });
  await load();
  const snap = (id: string) => heard.get(id)!.filter((m): m is Snap => m.t === 'snap').at(-1)!;
  const role = (id: string) => room.state().players.find((p) => p.id === id)!.role;
  const hunter = () => ids.find((id) => role(id) === 'hunter')!;
  return { room, ids, run, load, heard, clock, snap, role, hunter };
}

/** The parts of a room these tests reach into. */
interface Inside { fold(m: unknown, now: number, ms: number): void }

describe('a blindfold in the middle of the hunt', () => {
  it('freezes the hunter and shows them no props, no bait and no taunts, until it is over', async () => {
    const g = await play(['ann', 'bob', 'cat']);
    g.run(10_500);
    expect(g.room.phase).toBe('hunting');
    const h = g.hunter(), prop = g.ids.find((id) => id !== h)!;
    expect(g.snap(h).players.some((p) => p.role === 'prop')).toBe(true);

    const member = g.room.members.get(h)!;
    (g.room as unknown as Inside).fold(member, g.clock.t, 5000);
    const at = [...member.move.pos];
    g.heard.get(h)!.length = 0;
    g.room.handle(prop, { t: 'taunt', id: 1 });
    for (let i = 1; i <= 60; i++) {
      g.room.handle(h, { t: 'input', cmds: [{ seq: i, mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: 0 }] });
      g.run(16);
    }
    g.room.handle(h, { t: 'megaphone' });
    g.run(200);
    const snaps = g.heard.get(h)!.filter((m): m is Snap => m.t === 'snap');
    expect(snaps.length).toBeGreaterThan(10);
    expect(snaps.every((s) => s.players.every((p) => p.role === 'hunter') && s.decoys.length === 0)).toBe(true);
    expect(snaps.flatMap((s) => s.events).filter((e) => e.e === 'taunt' || e.e === 'megaphone')).toEqual([]);
    expect(snaps.at(-1)!.self!.foldedUntil).toBeGreaterThan(g.clock.t);
    expect(Math.hypot(member.move.pos[0] - at[0]!, member.move.pos[2] - at[2]!)).toBeLessThan(0.01);
    // The props still heard the taunt.
    expect(g.heard.get(prop)!.some((m) => m.t === 'snap' && m.events.some((e) => e.e === 'taunt'))).toBe(true);

    g.run(5000);
    expect(g.snap(h).players.some((p) => p.role === 'prop')).toBe(true);
    g.room.close();
  });

  it('bans whoever hides it, and nobody who has none on', async () => {
    const g = await play(['ann', 'bob', 'cat']);
    g.run(14_000);
    const h = g.hunter(), prop = g.ids.find((id) => id !== h)!;
    g.room.handle(h, { t: 'tampered', what: 'blindfold' });
    expect(g.room.members.has(h)).toBe(true);
    (g.room as unknown as Inside).fold(g.room.members.get(h)!, g.clock.t, 5000);
    g.run(1000);
    g.room.handle(prop, { t: 'tampered', what: 'blindfold' });
    expect(g.room.members.has(prop)).toBe(true);
    g.room.handle(h, { t: 'tampered', what: 'blindfold' });
    expect(g.room.members.has(h)).toBe(false);
    g.room.close();
  });
});