import { describe, expect, it } from 'vitest';
import type { Hud } from '../client/contracts.ts';
import { CLIENT_MODES } from '../client/modes/index.ts';
import type { MapStore } from '../server/contracts.ts';
import type { ModePlayer } from '../server/game/modes/api.ts';
import { createBot } from '../server/game/bots.ts';
import { Room, type Link } from '../server/game/room.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { HOT_POTATO, StampClock, firstHunter, hunted, nameList, quietFor, safePoints, type HotPotatoView } from '../shared/modes/hot_potato.ts';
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
  }, { huntSeconds: 60, ...settings });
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
  const role = (id: string) => room.state().players.find((p) => p.id === id)?.role;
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
/** A round of Hot Potato, on into the hunt. */
async function potato(names: string[], settings: Partial<RoomSettings> = {}) {
  const g = await play(names, { mode: 'hot_potato', ...settings });
  const member = (id: string) => g.room.members.get(id) as unknown as ModePlayer;
  /** What a stamp that takes the last of a prop's health does. */
  const catchOne = (victim: string) => {
    const by = g.hunter();
    (g.room as unknown as { caught(v: ModePlayer, b: ModePlayer): void }).caught(member(victim), member(by));
    return by;
  };
  const view = (id: string) => g.heard.get(id)!.filter((m): m is Snap => m.t === 'snap' && !!m.mode).at(-1)!.mode as HotPotatoView;
  const prop = (not = '') => g.ids.find((id) => g.role(id) === 'prop' && id !== not)!;
  /** Seconds each has hunted. */
  const times = () => Object.fromEntries(hunted(view(g.ids.find((id) => g.room.members.get(id)?.link)!), g.clock.t).map((h) => [h.id, Math.round(h.ms / 1000)]));
  /** Keeps the hunter from looking asleep. */
  const awake = (ms: number) => {
    for (let left = ms; left > 0; left -= 5000) {
      const h = g.hunter();
      if (h) (g.room.members.get(h) as unknown as { yaw: number }).yaw += 0.1;
      g.run(Math.min(5000, left));
    }
  };
  const end = () => g.heard.get(g.ids[0]!)!.filter((m) => m.t === 'roundEnd').at(-1);
  return { ...g, member, catchOne, view, prop, times, awake, end };
}

describe('hot potato', () => {
  it('always has one hunter, whatever the host set', async () => {
    const g = await potato(['ann', 'bob', 'cat', 'dan', 'eve'], { hunters: 3, caughtBecomeHunters: false });
    expect(g.ids.filter((id) => g.role(id) === 'hunter').length).toBe(1);
    g.room.close();
  });

  it('swaps the two: the catcher hides where they stand, and the caught one starts far off under a blindfold', async () => {
    const g = await potato(['ann', 'bob', 'cat']);
    g.awake(20_000);
    const caught = g.prop();
    g.room.handle(caught, { t: 'taunt', id: 0 });
    const first = g.hunter(), at = [...g.member(first).move.pos];
    g.catchOne(caught);
    g.run(100);
    expect([g.hunter(), g.role(first)]).toEqual([caught, 'prop']);
    expect(Math.hypot(g.member(first).move.pos[0] - at[0]!, g.member(first).move.pos[2] - at[2]!)).toBeLessThan(0.1);
    expect(def.spawns.hunters.some((s) => Math.hypot(s.pos[0] - g.member(caught).move.pos[0], s.pos[2] - g.member(caught).move.pos[2]) < 1)).toBe(true);
    // The new hunter is shown nobody and cannot stamp, and the old one has a body and a kit of their own.
    expect(g.snap(caught).players.map((p) => p.id)).toEqual([caught]);
    expect(g.snap(caught).self!.foldedUntil - g.clock.t).toBeGreaterThan(HOT_POTATO.foldMs - 200);
    expect(g.member(caught).shootReadyAt).toBe(g.member(caught).foldedUntil);
    expect(g.snap(first).self).toMatchObject({ hp: 100, prop: null, decoys: 2, leaflets: 1, foldedUntil: 0 });
    expect(g.view(caught).why).toBe('caught');
    // Points come at the end only.
    expect(g.ids.map((id) => g.member(id).score)).toEqual([0, 0, 0]);
    expect(g.member(first).catches).toBe(1);
    g.awake(10_000);
    expect(g.snap(caught).players.length).toBeGreaterThanOrEqual(3);
    expect(g.times()).toEqual({ [first]: 10, [caught]: 10, [g.ids.find((id) => id !== first && id !== caught)!]: 0 });
    g.room.close();
  });

  it('does not let the new hunter catch the old one straight back', async () => {
    const g = await potato(['ann', 'bob', 'cat']);
    g.run(10_500);
    const caught = g.prop(), first = g.catchOne(caught);
    const mode = (g.room as unknown as { mode: { hit(h: ModePlayer, v: ModePlayer): boolean } }).mode;
    const other = g.ids.find((id) => id !== first && id !== caught)!;
    g.run(HOT_POTATO.safeMs - 500);
    expect([mode.hit(g.member(caught), g.member(first)), mode.hit(g.member(caught), g.member(other))]).toEqual([true, false]);
    g.run(600);
    expect(g.snap(caught).events).toBeDefined();
    expect(mode.hit(g.member(caught), g.member(first))).toBe(false);
    expect(g.view(first).safe).toBeNull();
    g.room.close();
  });

  it('makes props taunt more often the longer a turn lasts, but not all at once', async () => {
    expect([quietFor(0), quietFor(45_000), quietFor(89_000), quietFor(200_000)]).toEqual([null, 20_000, 20_000, 12_000]);
    const g = await potato(['ann', 'bob', 'cat', 'dan'], { huntSeconds: 120 });
    g.run(10_500);
    g.awake(50_000);
    const due = g.ids.filter((id) => g.role(id) === 'prop').map((id) => g.member(id).autoTauntAt - g.clock.t);
    expect(due.every((ms) => ms > 0 && ms <= 20_000)).toBe(true);
    expect(new Set(due.map(Math.round)).size).toBe(3);
    g.room.close();
  });

  it('hands out no new decoys or leaflets for a catch', async () => {
    const g = await potato(['ann', 'bob']);
    g.run(10_500);
    const a = g.hunter(), b = g.prop();
    g.member(b).decoys = 1;
    g.member(b).leaflets = 0;
    g.catchOne(b);
    g.run(12_000);
    g.catchOne(a);
    expect(g.member(b)).toMatchObject({ role: 'prop', decoys: 1, leaflets: 0 });
    g.room.close();
  });

  it('puts a hunter without health at a desk for a while, and never out', async () => {
    const g = await potato(['ann', 'bob', 'cat']);
    g.run(10_500);
    const h = g.hunter();
    // The room asks the mode when a wrong stamp takes the last of a hunter's health.
    const mode = (g.room as unknown as { mode: { hunterDown(p: ModePlayer): boolean } }).mode;
    g.member(h).hp = 0;
    expect(mode.hunterDown(g.member(h))).toBe(true);
    g.run(1000);
    expect(g.member(h)).toMatchObject({ role: 'hunter', alive: true, hp: 100 });
    expect(g.snap(h).players.map((p) => p.id)).toEqual([h]);
    expect(g.view(h).why).toBe('desk');
    g.run(HOT_POTATO.deskMs);
    expect(g.snap(h).players.length).toBeGreaterThanOrEqual(3);
    expect(g.room.phase).toBe('hunting');
    g.room.close();
  });

  it('passes the stamp on when the hunter leaves, before the hunt or during it', async () => {
    const g = await potato(['ann', 'bob', 'cat', 'dan']);
    const first = g.hunter();
    g.room.remove(first, 'left');
    g.run(100);
    expect(g.room.phase).toBe('hiding');
    const second = g.hunter();
    expect(second).toBeTruthy();
    g.awake(20_000);
    g.room.remove(second, 'left');
    g.run(100);
    expect(g.room.phase).toBe('hunting');
    const third = g.hunter();
    expect(g.snap(third).self!.foldedUntil).toBeGreaterThan(g.clock.t);
    expect(g.view(third)).toMatchObject({ holder: third, why: 'dropped' });
    // One player cannot pass it to anybody.
    g.room.remove(third, 'left');
    g.run(100);
    expect(g.room.phase).toBe('roundEnd');
    g.room.close();
  });

  it('tells nobody where anyone hides, not even when the stamp changes hands while they do', async () => {
    const g = await potato(['ann', 'bob', 'cat', 'dan']);
    const first = g.hunter();
    g.run(500);
    g.room.remove(first, 'left');
    const ids = g.ids.filter((id) => id !== first);
    for (let i = 0; i < 40; i++) {
      g.run(50);
      expect(g.room.phase).toBe('hiding');
      for (const id of ids) {
        // Everyone is sent only themself, whoever has the stamp.
        expect(g.snap(id).players.map((p) => p.id)).toEqual([id]);
        expect(JSON.stringify(g.view(id))).not.toMatch(/pos|"p"/);
      }
    }
    expect(g.hunter()).not.toBe(first);
  });

  it('passes it on from a hunter who drops out or falls asleep, and that costs them', async () => {
    const g = await potato(['ann', 'bob', 'cat'], { huntSeconds: 120 });
    g.run(10_500);
    const lost = g.hunter();
    g.room.detach(lost);
    g.run(HOT_POTATO.awayMs - 1000);
    expect(g.hunter()).toBe(lost);
    g.run(1500);
    const next = g.hunter();
    expect(next).not.toBe(lost);
    // Ten seconds hunting and thirty for letting go. The one who is away is not chosen again.
    expect(g.times()[lost]).toBeGreaterThanOrEqual(40);
    // A connected hunter who does nothing at all: the blindfold does not count as sleep.
    g.run(HOT_POTATO.foldMs + HOT_POTATO.idleMs - 2000);
    expect(g.hunter()).toBe(next);
    g.run(3000);
    expect(g.hunter()).not.toBe(next);
    expect(g.hunter()).not.toBe(lost);
    g.room.close();
  });

  it('lets the least time win, gives a point a second, and starts the next round with the leader', async () => {
    const g = await potato(['ann', 'bob', 'cat'], { huntSeconds: 60 });
    g.awake(30_000);
    const first = g.hunter(), second = g.prop();
    const third = g.ids.find((id) => id !== first && id !== second)!;
    for (const id of g.ids) g.member(id).tally.acted = true;
    g.catchOne(second);
    while (g.room.phase === 'hunting') g.awake(1000);
    expect(g.end()).toMatchObject({ winner: 'nobody', reason: 'time', winners: [third], headline: `${third.slice(2)} wins` });
    const score = (id: string) => g.member(id).score;
    expect(score(third)).toBe(60);
    expect(score(first) + score(second)).toBe(60);
    const gains = Object.fromEntries(g.ids.map((id) => {
      const m = g.heard.get(id)!.filter((x) => x.t === 'progress').at(-1);
      return [id, m?.t === 'progress' ? m.progress.gain!.parts.map((p) => p.why) : []];
    }));
    expect(gains[third]).toEqual(['part', 'win', 'hiding']);
    expect(gains[first]).toEqual(['part', 'hiding', 'catch']);
    g.run(9500);
    await g.load();
    expect(g.room.round).toBe(2);
    expect(g.hunter()).toBe(third);
    g.room.close();
  });

  it('breaks a tie by taunts of their own accord, which give no points here', async () => {
    const g = await potato(['ann', 'bob', 'cat'], { huntSeconds: 60 });
    g.run(10_500);
    const brave = g.prop();
    g.room.handle(brave, { t: 'taunt', id: 1 });
    expect(g.member(brave).score).toBe(0);
    while (g.room.phase === 'hunting') g.awake(1000);
    expect(g.end()).toMatchObject({ winners: [brave] });
    g.room.close();
  });

  it('bans nobody for a stamp or a cover left over from before a swap', async () => {
    const g = await potato(['ann', 'bob', 'cat']);
    g.awake(20_000);
    const old = g.hunter();
    g.catchOne(g.prop());
    g.run(500);
    for (let i = 0; i < 10; i++) {
      g.room.handle(old, { t: 'shoot', yaw: i, pitch: 0, at: g.clock.t });
      g.room.handle(old, { t: 'megaphone' });
      g.run(300);
    }
    g.room.handle(old, { t: 'tampered', what: 'blindfold' });
    g.room.handle(old, { t: 'tampered', what: 'leaflets' });
    expect(g.room.members.size).toBe(3);
    g.room.close();
  });

  it('shows each player their own time and the least', () => {
    const view: HotPotatoView = { id: 'hot_potato', holder: 'b', since: 1000, spent: { a: 5000, b: 2000 }, why: 'desk', safe: null };
    const hud = (selfId: string) => CLIENT_MODES.hot_potato.hud!({ phase: 'hunting' } as Hud, view, { selfId, room: null, now: 11_000, phaseEndsAt: 0 })!;
    expect(hud('a')).toMatchObject({ left: { n: '0:05' }, right: { n: '0:05' }, note: 'Someone hunts. You are in the lead.' });
    expect(hud('b')).toMatchObject({ left: { n: '0:12' }, note: 'Catch anyone to swap places with them.' });
    expect(hud('b').blindfold).toMatch(/forms/);
    expect(hud('a').blindfold).toBeUndefined();
    expect([nameList(['A']), nameList(['A', 'B']), nameList(['A', 'B', 'C'])]).toEqual(['A', 'A and B', 'A, B and C']);
  });
});