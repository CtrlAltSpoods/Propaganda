/** Hide and Hunt played in a real room, with real physics: what the players are sent, and how a round ends. */
import { describe, expect, it } from 'vitest';
import { AUTO_TAUNT_MS, DEFAULT_SETTINGS, HUNTER_HP, SCORE_CATCH, SCORE_SURVIVE, SCORE_TAUNT } from '../shared/constants.ts';
import { builtinMap } from '../shared/maps/index.ts';
import { isBuiltMode, modeRules } from '../shared/modes/index.ts';
import { GUARD_GRACE_MS, GUARD_RADIUS, HEAD_START_MS, SCORE_LAST, type HideAndHuntView } from '../shared/modes/hide_and_hunt.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { GameEvent, PlayerSnap, ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap, RoomSettings, Vec3 } from '../shared/types.ts';
import type { MapStore } from '../server/contracts.ts';
import { buildNav, createBot } from '../server/game/bots.ts';
import type { ModePlayer } from '../server/game/modes/api.ts';
import { Room, type Link } from '../server/game/room.ts';
import { createLevelBook } from '../server/levels/book.ts';

const def = builtinMap('print_works')!;
const loaded: LoadedMap = { def };

type Snap = Extract<ServerMsg, { t: 'snap' }>;

function room(settings: Partial<RoomSettings> = {}, seed = 3) {
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id, get: async (id: string) => (id === def.id ? loaded : null), propChoices: () => null,
  } as unknown as MapStore;
  const clock = { t: 1_000_000 };
  const warned: unknown[][] = [];
  const r = new Room('HUNTS', { ...DEFAULT_SETTINGS, mapId: def.id, mode: 'hide_and_hunt', hideSeconds: 10, huntSeconds: 120, rounds: 2, ...settings }, {
    maps, log: { info() {}, warn: (...a: unknown[]) => void warned.push(a), error() {} }, levels: createLevelBook({ now: () => clock.t }), now: () => clock.t, rng: createRng(seed),
    createWorld: createCollisionWorld, createBot, buildNav: (world, map) => buildNav(world, map), onMemberGone() {}, onClosed() {},
  }, { huntSeconds: 120 });
  const heard = new Map<string, ServerMsg[]>();
  const join = (name: string) => {
    const got: ServerMsg[] = [];
    heard.set(`g_${name}`, got);
    const link: Link = { ping: 0, send: (m) => got.push(m), raw: (text) => got.push(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false };
    r.addHuman({ id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }, link);
    return `g_${name}`;
  };
  const run = (ms: number) => {
    for (const end = clock.t + ms; clock.t < end;) {
      clock.t += 1000 / 60;
      r.tick(clock.t);
    }
  };
  const ids: string[] = [];
  /** Starts the match and plays on into the hiding. */
  const start = async (names: string[]) => {
    ids.push(...names.map(join));
    r.handle(ids[0]!, { t: 'start' });
    for (let i = 0; i < 50 && r.state().phase !== 'loading' && r.state().phase !== 'hiding'; i++) await new Promise((done) => setTimeout(done, 5));
    for (const id of ids) r.handle(id, { t: 'loaded', round: r.round });
    for (let i = 0; i < 400 && r.state().phase === 'loading'; i++) {
      await new Promise((done) => setTimeout(done, 5));
      run(20);
    }
    run(100);
  };
  /** Plays on until the hunt is on and stamps are allowed. */
  const hunt = () => run(10_000 + HEAD_START_MS + 200);
  const got = <T extends ServerMsg['t']>(id: string, t: T) => heard.get(id)!.filter((m): m is Extract<ServerMsg, { t: T }> => m.t === t);
  const member = (id: string) => r.members.get(id) as unknown as ModePlayer;
  const last = (id: string) => got(id, 'snap').at(-1)!;
  const view = (id: string) => got(id, 'snap').filter((s: Snap) => s.mode !== undefined).at(-1)?.mode as HideAndHuntView | undefined;
  const events = (id: string, from = 0) => got(id, 'snap').slice(from).flatMap((s: Snap) => s.events);
  /** The statues a player is sent: everyone among the players who is not in the room. */
  const statues = (id: string) => last(id).players.filter((p) => !r.members.has(p.id));
  const size = (s: PlayerSnap) => getProp(loaded, s.prop!)!.size;
  /** Stands a player on top of a statue and has them stamp straight down at it. */
  const stamp = (id: string, s: PlayerSnap) => {
    const m = member(id);
    m.move.pos = [s.p[0], s.p[1] + size(s)[1] + 0.05, s.p[2]];
    m.move.vel = [0, 0, 0];
    r.handle(id, { t: 'shoot', yaw: 0, pitch: -Math.PI / 2, at: clock.t });
    run(400);
  };
  /** The statue a player left, as another player is sent it. */
  const statueOf = (owner: string, seenBy: string) => statues(seenBy).find((s) => s.id === view(owner)!.mine)!;
  return { r, run, start, hunt, ids, got, member, last, view, events, statues, stamp, statueOf, clock, warned };
}

const kinds = (list: GameEvent[]) => list.filter((e) => e.e === 'mode').map((e) => (e as { kind: string }).kind);

describe('hide and hunt in a room', () => {
  it('is built, and has no sides to choose', () => {
    expect(isBuiltMode('hide_and_hunt')).toBe(true);
    expect(modeRules({ ...DEFAULT_SETTINGS, mode: 'hide_and_hunt', hunters: 3, caughtBecomeHunters: true })).toMatchObject({ hunters: 0, caughtBecomeHunters: false });
  });

  it('has everyone hide, and then everyone hunt with their props left where they stood', async () => {
    const { r, start, hunt, ids, member, last, view, statues, run } = room();
    await start(['ann', 'bob', 'cat']);
    expect(r.state().phase).toBe('hiding');
    expect(ids.map((id) => member(id).role)).toEqual(['prop', 'prop', 'prop']);
    expect(view(ids[0]!)).toMatchObject({ hid: 0, standing: 0, mine: null, found: false });
    run(3000);
    const hidAt = ids.map((id) => [...member(id).move.pos]);
    hunt();

    expect(r.state().phase).toBe('hunting');
    expect(ids.map((id) => member(id).role)).toEqual(['hunter', 'hunter', 'hunter']);
    const mine = ids.map((id) => view(id)!.mine);
    expect(new Set(mine).size).toBe(3);
    for (const id of ids) {
      expect(view(id)).toMatchObject({ hid: 3, standing: 3, found: false });
      expect(view(id)!.owners).toBeUndefined();
      const sent = statues(id);
      // Bait may be among them, which looks the same on purpose. The three statues are.
      expect(sent.map((s) => s.id)).toEqual(expect.arrayContaining(mine));
      for (const s of sent) expect(s).toMatchObject({ role: 'prop', moving: false });
      // The players themselves are all hunters now.
      expect(last(id).players.filter((p) => r.members.has(p.id)).every((p) => p.role === 'hunter')).toBe(true);
    }
    // Each stands where its player hid, give or take the stepping aside of those who hid in one spot.
    ids.forEach((id, i) => {
      const s = statues(ids[(i + 1) % 3]!).find((x) => x.id === mine[i])!;
      expect(Math.hypot(s.p[0] - hidAt[i]![0]!, s.p[2] - hidAt[i]![2]!)).toBeLessThan(4);
    });
  });

  it('does not fire a stamp at your own prop', async () => {
    const { start, hunt, ids, member, events, statueOf, stamp, view, got } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    const [ann, bob] = ids as [string, string];
    const from = got(ann, 'snap').length, bobFrom = got(bob, 'snap').length;
    stamp(ann, statueOf(ann, bob));
    expect(events(ann, from).some((e) => e.e === 'shot')).toBe(false);
    expect(events(bob, bobFrom).some((e) => e.e === 'shot')).toBe(false);
    expect(kinds(events(ann, from))).toEqual(['own']);
    expect(kinds(events(bob, bobFrom))).toEqual([]);
    expect(member(ann)).toMatchObject({ hp: HUNTER_HP, score: 0, catches: 0 });
    expect(view(ann)).toMatchObject({ standing: 3, found: false });
  });

  it('finds a prop with one stamp, keeps its owner hunting, and ends with the last prop standing', async () => {
    const { r, start, hunt, ids, member, events, statueOf, stamp, view, got, statues } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    const [ann, bob, cat] = ids as [string, string, string];
    const from = got(bob, 'snap').length;
    const target = statueOf(bob, ann);
    stamp(ann, target);

    expect(member(ann)).toMatchObject({ score: SCORE_CATCH, catches: 1 });
    expect(member(bob)).toMatchObject({ role: 'hunter', alive: true });
    expect(view(bob)).toMatchObject({ standing: 2, mine: null, found: true });
    expect(view(cat)).toMatchObject({ standing: 2, found: false });
    expect(statues(cat).some((s) => s.id === target.id)).toBe(false);
    expect(events(bob, from)).toEqual(expect.arrayContaining([
      expect.objectContaining({ e: 'caught', victim: bob, by: ann }),
      expect.objectContaining({ e: 'mode', kind: 'found', by: ann }),
    ]));
    expect(r.state().phase).toBe('hunting');

    stamp(bob, statueOf(ann, bob));
    expect(r.state().phase).toBe('roundEnd');
    expect(got(ann, 'roundEnd').at(-1)).toMatchObject({ winner: 'nobody', reason: 'mode', winners: [cat], headline: 'cat wins' });
    expect(member(cat).score).toBe(SCORE_SURVIVE + SCORE_LAST);
    expect(member(bob).score).toBe(SCORE_CATCH);
  });

  it('shares the win among the props still standing when time runs out', async () => {
    const { r, start, hunt, ids, member, got, run, warned } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    run(120_000);
    expect(r.state().phase).not.toBe('hunting');
    const end = got(ids[0]!, 'roundEnd')[0]!;
    expect(end).toMatchObject({ winner: 'nobody', reason: 'mode' });
    expect([...end.winners!].sort()).toEqual([...ids].sort());
    expect(ids.map((id) => member(id).score)).toEqual([SCORE_SURVIVE, SCORE_SURVIVE, SCORE_SURVIVE]);
    // Nobody was thrown out for standing about.
    expect(ids.every((id) => r.members.has(id))).toBe(true);
    expect(warned).toEqual([]);
  });

  it('takes a prop away with the player who leaves', async () => {
    const { r, start, hunt, ids, view, statues, run, got } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    const [ann, bob, cat] = ids as [string, string, string];
    const gone = view(cat)!.mine;
    r.remove(cat, 'left');
    run(200);
    expect(view(ann)).toMatchObject({ hid: 3, standing: 2 });
    expect(statues(ann).some((s) => s.id === gone)).toBe(false);
    expect(r.state().phase).toBe('hunting');
    r.remove(bob, 'left');
    run(200);
    expect(got(ann, 'roundEnd').at(-1)).toMatchObject({ winner: 'nobody', reason: 'mode', winners: [ann] });
  });

  it('has a prop taunt when its owner hangs about it, and on its own now and then', async () => {
    const { start, hunt, ids, member, events, statueOf, got, run, view } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    const [ann, bob] = ids as [string, string];
    const mine = statueOf(ann, bob);
    const from = got(bob, 'snap').length;
    member(ann).move.pos = [mine.p[0], mine.p[1] + 3, mine.p[2]];
    expect(Math.hypot(0, 3, 0)).toBeLessThan(GUARD_RADIUS);
    run(GUARD_GRACE_MS / 2 + 300);
    expect(view(ann)!.lurking).toBe(true);
    expect(events(bob, from).some((e) => e.e === 'taunt')).toBe(false);
    run(GUARD_GRACE_MS / 2);
    const taunts = events(bob, from).filter((e) => e.e === 'taunt');
    expect(taunts.length).toBeGreaterThanOrEqual(1);
    // It is heard from the prop, under its owner's name only as any taunt is.
    expect(taunts[0]).toMatchObject({ forced: true, pos: mine.p.map((v) => expect.closeTo(v, 1)) });

    const later = got(bob, 'snap').length;
    run(AUTO_TAUNT_MS + 1000);
    const heard = events(bob, later).filter((e) => e.e === 'taunt') as Extract<GameEvent, { e: 'taunt' }>[];
    expect(new Set(heard.map((e) => e.by)).size).toBe(3);
  });

  it('lets a hunter have their prop taunt for points', async () => {
    const { r, start, hunt, ids, member, events, statueOf, got, run, stamp } = room();
    await start(['ann', 'bob', 'cat']);
    hunt();
    const [ann, bob, cat] = ids as [string, string, string];
    const from = got(bob, 'snap').length;
    r.handle(ann, { t: 'mode', kind: 'taunt', n: 2 });
    r.handle(ann, { t: 'mode', kind: 'taunt', n: 2 }); // too soon
    run(200);
    expect(member(ann).score).toBe(SCORE_TAUNT);
    const at: Vec3 = statueOf(ann, bob).p;
    expect(events(bob, from).filter((e) => e.e === 'taunt')).toEqual([expect.objectContaining({ by: ann, id: 2, forced: false, pos: at.map((v) => expect.closeTo(v, 1)) })]);
    // Not once it is found.
    stamp(cat, statueOf(bob, cat));
    r.handle(bob, { t: 'mode', kind: 'taunt', n: 1 });
    run(200);
    expect(member(bob).score).toBe(0);
  });

  it('plays whole rounds with bots, and throws nobody out', async () => {
    const { r, start, ids, got, run, warned, member } = room({ bots: 4, huntSeconds: 90, rounds: 1 }, 7);
    await start(['ann']);
    expect(r.state().players.length).toBe(5);
    run(10_000 + 91_000);
    const end = got(ids[0]!, 'roundEnd')[0]!;
    expect(end).toMatchObject({ winner: 'nobody', reason: 'mode' });
    expect(r.members.has(ids[0]!)).toBe(true);
    expect(warned).toEqual([]);
    // The bots did hunt: someone was found, or someone stamped the furniture.
    const all = [...r.members.values()] as unknown as ModePlayer[];
    expect(all.some((p) => p.catches > 0 || p.hp < HUNTER_HP)).toBe(true);
    expect(member(ids[0]!).inRound).toBe(true);
  }, 60_000);
});
