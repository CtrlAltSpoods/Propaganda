import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, HUNTER_HP, SCORE_CATCH, SCORE_SURVIVE } from '../shared/constants.ts';
import { builtinMap } from '../shared/maps/index.ts';
import { MODE_IDS, MODES, isBuiltMode, modeInfo, modeRules } from '../shared/modes/index.ts';
import { OUTBREAK_HELD_OUT, OUTBREAK_LAST, OUTBREAK_OUTLAST, OUTBREAK_TOP_RATE, outbreakRate } from '../shared/modes/outbreak.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap, RoomSettings } from '../shared/types.ts';
import type { MapStore } from '../server/contracts.ts';
import { createBot } from '../server/game/bots.ts';
import type { GameMode, ModeDef, ModePlayer, ModeRoom } from '../server/game/modes/api.ts';
import { SERVER_MODES } from '../server/game/modes/index.ts';
import { Room, type Link } from '../server/game/room.ts';
import { mergeSettings, parseClientMsg } from '../server/game/validate.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { CLIENT_MODES } from '../client/modes/index.ts';
import type { Hud } from '../client/contracts.ts';

const def = builtinMap('print_works')!;

type Snap = Extract<ServerMsg, { t: 'snap' }>;

/** A room on the Print Works with real physics, and people who do nothing unless told. */
function room(settings: Partial<RoomSettings>, seed = 3) {
  const loaded: LoadedMap = { def };
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id, get: async (id: string) => (id === def.id ? loaded : null), propChoices: () => null,
  } as unknown as MapStore;
  const clock = { t: 1_000_000 };
  const r = new Room('MODES', { ...DEFAULT_SETTINGS, mapId: def.id, hideSeconds: 10, huntSeconds: 120, rounds: 2, ...settings }, {
    maps, log: { info() {}, warn() {}, error() {} }, levels: createLevelBook({ now: () => clock.t }), now: () => clock.t, rng: createRng(seed),
    createWorld: createCollisionWorld, createBot, buildNav: () => null, onMemberGone() {}, onClosed() {},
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
  /** Starts the match and plays on into the hunt. */
  const start = async (names: string[]) => {
    ids.push(...names.map(join));
    r.handle(ids[0]!, { t: 'start' });
    await new Promise((done) => setTimeout(done, 0));
    for (const id of ids) r.handle(id, { t: 'loaded', round: r.round });
    run(100);
  };
  const got = <T extends ServerMsg['t']>(id: string, t: T) => heard.get(id)!.filter((m): m is Extract<ServerMsg, { t: T }> => m.t === t);
  const member = (id: string) => r.members.get(id) as unknown as ModePlayer;
  const side = (role: 'prop' | 'hunter') => ids.filter((id) => member(id).role === role && member(id).alive);
  /** What a stamp that takes the last of a prop's health does. */
  const catchOne = (victim: string, by: string) => (r as unknown as { caught(v: ModePlayer, b: ModePlayer): void }).caught(member(victim), member(by));
  /** The mode's state as a player's page has it: the last one sent. */
  const view = (id: string) => got(id, 'snap').filter((s: Snap) => s.mode !== undefined).at(-1)?.mode;
  return { r, run, start, ids, got, member, side, catchOne, view, clock };
}

describe('the list of modes', () => {
  it('offers only modes that are built, classic first', () => {
    expect(MODES[0]!.id).toBe('classic');
    expect(MODES.every((m) => m.built && m.name && m.blurb.length > 20)).toBe(true);
    for (const id of MODE_IDS) {
      expect(modeInfo(id).id).toBe(isBuiltMode(id) ? id : 'classic');
      expect(SERVER_MODES[id].id).toBe(id);
      expect(CLIENT_MODES[id].id).toBe(id);
    }
    expect(DEFAULT_SETTINGS.mode).toBe('classic');
    expect(modeRules(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it('takes a mode from the host only when it is built', () => {
    const merge = (mode: unknown) => mergeSettings(DEFAULT_SETTINGS, { mode }, () => true).settings.mode;
    expect(merge('outbreak')).toBe('outbreak');
    for (const bad of ['nonsense', '__proto__', 'constructor', 7, null, ...MODE_IDS.filter((id) => !isBuiltMode(id))]) expect(merge(bad)).toBe('classic');
    expect(mergeSettings({ ...DEFAULT_SETTINGS, mode: 'outbreak' }, { rounds: 3 }, () => true).settings.mode).toBe('outbreak');
  });

  it('checks a mode\'s own message', () => {
    const parse = (m: object) => parseClientMsg(JSON.stringify({ t: 'mode', ...m }));
    expect(parse({ kind: 'grab', n: 2, id: 'g_x', pos: [1, 2, 3], extra: 'dropped' })).toEqual({ t: 'mode', kind: 'grab', n: 2, id: 'g_x', pos: [1, 2, 3] });
    expect(parse({ kind: 'grab' })).toEqual({ t: 'mode', kind: 'grab' });
    for (const bad of [{}, { kind: '' }, { kind: 'x'.repeat(33) }, { kind: 'a', n: 'two' }, { kind: 'a', n: 1e9 }, { kind: 'a', id: 5 }, { kind: 'a', pos: [1, 2] }, { kind: 'a', pos: [1, 2, null] }]) {
      expect(parse(bad)).toBeNull();
    }
  });
});

describe('classic', () => {
  it('plays as before, and says which mode it is', async () => {
    const { r, run, start, ids, got, side, catchOne, member } = room({ hunters: 1, caughtBecomeHunters: false });
    await start(['ann', 'bob', 'cat']);
    expect(r.state().mode).toBe('classic');
    expect(r.summary().mode).toBe('classic');
    expect(got(ids[0]!, 'round')[0]!.mode).toBe('classic');
    run(10_500);
    expect(r.phase).toBe('hunting');
    // The mode has nothing to show, and says so once.
    expect(got(ids[0]!, 'snap').filter((s: Snap) => s.mode !== undefined).map((s: Snap) => s.mode)).toEqual([null]);
    const [hunter] = side('hunter'), [first, second] = side('prop');
    const before = r.phaseEndsAt;
    catchOne(first!, hunter!);
    expect(member(first!)).toMatchObject({ role: 'prop', alive: false });
    expect(member(hunter!).score).toBe(SCORE_CATCH);
    expect(r.phaseEndsAt).toBe(before);
    run(121_000);
    expect(got(ids[0]!, 'roundEnd')[0]).toEqual({ t: 'roundEnd', winner: 'props', reason: 'time', survivors: [second] });
    expect(member(second!).score).toBe(SCORE_SURVIVE);
    r.close();
  });
});

describe('outbreak', () => {
  it('runs its clock faster as survivors fall', () => {
    expect(outbreakRate(5, 5)).toBe(1);
    expect(outbreakRate(5, 3)).toBe(1.5);
    expect(outbreakRate(5, 2)).toBeGreaterThan(2);
    expect(outbreakRate(5, 1)).toBe(OUTBREAK_TOP_RATE);
    expect(outbreakRate(5, 0)).toBe(OUTBREAK_TOP_RATE);
    expect(outbreakRate(1, 1)).toBe(1);
    expect(outbreakRate(0, 0)).toBe(1);
    expect(outbreakRate(4, 9)).toBe(1);
  });

  it('starts with one hunter whatever the host set, and everyone caught joins the hunt', async () => {
    const { r, run, start, ids, got, side, catchOne, member, view, clock } = room({ mode: 'outbreak', hunters: 3, caughtBecomeHunters: false });
    await start(['ann', 'bob', 'cat', 'dan', 'eve']);
    expect(r.state()).toMatchObject({ mode: 'outbreak', settings: { hunters: 3, caughtBecomeHunters: false } });
    expect(side('hunter').length).toBe(1);
    expect(side('prop').length).toBe(4);
    run(10_500);
    expect(r.phase).toBe('hunting');
    expect(view(ids[0]!)).toEqual({ id: 'outbreak', rate: 1, start: 4, left: 4 });

    const zero = side('hunter')[0]!;
    const props = side('prop');
    const clockLeft = (rate: number) => ((r.phaseEndsAt - clock.t) / 1000) * rate;
    const shown = clockLeft(1);
    catchOne(props[0]!, zero);
    expect(member(props[0]!)).toMatchObject({ role: 'hunter', alive: true, hp: HUNTER_HP });
    expect(member(zero).score).toBe(SCORE_CATCH);
    // Those still hiding are paid for outlasting someone, and the clock shows the same time, running faster.
    for (const id of props.slice(1)) expect(member(id).score).toBe(OUTBREAK_OUTLAST);
    const rate = outbreakRate(4, 3);
    expect(clockLeft(rate)).toBeCloseTo(shown, 6);
    run(100);
    expect(view(ids[0]!)).toEqual({ id: 'outbreak', rate, start: 4, left: 3 });
    expect(got(ids[0]!, 'snap').flatMap((s: Snap) => s.events).filter((e) => e.e === 'mode')).toEqual([{ e: 'mode', mode: 'outbreak', kind: 'spread', victim: props[0], n: 3 }]);
    // The state is sent when it changes, not with every snapshot.
    expect(got(ids[0]!, 'snap').filter((s: Snap) => s.mode !== undefined).length).toBeLessThanOrEqual(3);

    // One who joined the hunt can catch as well.
    catchOne(props[1]!, props[0]!);
    catchOne(props[2]!, zero);
    run(100);
    expect(view(ids[0]!)).toMatchObject({ rate: OUTBREAK_TOP_RATE, left: 1 });
    expect(got(ids[0]!, 'snap').flatMap((s: Snap) => s.events).some((e) => e.e === 'mode' && e.kind === 'last' && e.victim === props[3])).toBe(true);

    // The hunt was 120 s. Three times as fast from here, it is over in a third of that.
    run(40_500);
    expect(r.phase).toBe('roundEnd');
    const end = got(ids[0]!, 'roundEnd')[0]!;
    expect(end).toMatchObject({ winner: 'props', reason: 'time', survivors: [props[3]], winners: [props[3]], headline: 'dan is the last survivor'.replace('dan', member(props[3]!).name) });
    expect(member(props[3]!).score).toBe(3 * OUTBREAK_OUTLAST + SCORE_SURVIVE + OUTBREAK_LAST);
    r.close();
  });

  it('is won by those who spread it when nobody survives', async () => {
    const { r, run, start, ids, got, side, catchOne, member } = room({ mode: 'outbreak' }, 11);
    await start(['ann', 'bob', 'cat', 'dan']);
    run(10_500);
    const zero = side('hunter')[0]!;
    const props = side('prop');
    catchOne(props[0]!, zero);
    catchOne(props[1]!, props[0]!);
    catchOne(props[2]!, zero);
    // The last one caught stays caught: there is nobody left to hunt.
    expect(member(props[2]!)).toMatchObject({ role: 'prop', alive: false });
    run(50);
    expect(r.phase).toBe('roundEnd');
    const end = got(ids[0]!, 'roundEnd')[0]!;
    expect(end).toMatchObject({ winner: 'hunters', reason: 'allCaught', survivors: [], headline: 'The outbreak wins' });
    expect([...end.winners!].sort()).toEqual([zero, props[0]].sort());
    expect(end.text).toContain(member(props[2]!).name);
    expect(member(props[2]!).score).toBe(2 * OUTBREAK_OUTLAST + OUTBREAK_HELD_OUT);
    r.close();
  });

  it('never loses its hunter to stamping furniture', async () => {
    const { r, run, start, side, member } = room({ mode: 'outbreak' });
    await start(['ann', 'bob', 'cat']);
    run(10_500);
    const zero = member(side('hunter')[0]!);
    zero.hp = 1;
    const out = (r as unknown as { mode: GameMode }).mode.hunterDown!(zero);
    expect(out).toBe(true);
    expect(zero).toMatchObject({ alive: true, hp: HUNTER_HP });
    expect(zero.shootReadyAt).toBeGreaterThan(1_010_000);
    run(200);
    expect(r.phase).toBe('hunting');
    r.close();
  });

  it('changes with the next round when the host picks it during a match', async () => {
    const { r, run, start, ids, got } = room({ hunters: 1 });
    await start(['ann', 'bob', 'cat']);
    r.handle(ids[0]!, { t: 'settings', settings: { mode: 'outbreak' } });
    run(100);
    expect(r.state()).toMatchObject({ mode: 'classic', settings: { mode: 'outbreak' } });
    r.handle(ids[0]!, { t: 'matchControl', what: 'end', round: 1 });
    await new Promise((done) => setTimeout(done, 0));
    expect(r.state()).toMatchObject({ mode: 'outbreak', round: 2 });
    expect(got(ids[0]!, 'round').at(-1)!.mode).toBe('outbreak');
    r.close();
  });

  it('shows its own clock and count on the HUD', () => {
    const hud = { phase: 'hunting', role: 'prop', secondsLeft: 60 } as Hud;
    const ctx = { selfId: 'g_a', room: null, now: 1000, phaseEndsAt: 61_000 };
    const shown = CLIENT_MODES.outbreak.hud!(hud, { id: 'outbreak', rate: 2, start: 5, left: 3 }, ctx)!;
    expect(shown).toMatchObject({ secondsLeft: 120, left: { n: 3, word: 'survivors' }, alert: false });
    expect(CLIENT_MODES.outbreak.hud!(hud, { id: 'outbreak', rate: 3, start: 5, left: 1 }, ctx)).toMatchObject({ left: { n: 1, word: 'survivor' }, alert: true });
    expect(CLIENT_MODES.outbreak.hud!({ ...hud, phase: 'hiding' }, { id: 'outbreak', rate: 1, start: 5, left: 5 }, ctx)!.secondsLeft).toBeUndefined();
    expect(CLIENT_MODES.outbreak.hud!(hud, null, ctx)).toBeNull();
  });
});

describe('the hooks a mode is given', () => {
  const classic = SERVER_MODES.classic;
  afterEach(() => { SERVER_MODES.classic = classic; });
  /** Plays classic with these hooks in its place. */
  const using = (create: ModeDef['create']) => { SERVER_MODES.classic = { id: 'classic', create }; };

  it('lets a mode choose sides, lengths, and when and how the round ends', async () => {
    const calls: string[] = [];
    let api!: ModeRoom;
    using((room) => {
      api = room;
      return {
        roles(order, hunters) {
          calls.push(`roles ${order.length} ${hunters}`);
          // The one whose turn is least due hunts, alone.
          order.forEach((p, i) => { p.role = i === order.length - 1 ? 'hunter' : 'prop'; });
        },
        hideSeconds: () => 0,
        huntSeconds: () => 20,
        roundStart: () => void calls.push('roundStart'),
        huntStart: () => void calls.push('huntStart'),
        winCheck: ({ timeUp, props, hunters }) => (timeUp ? { winner: 'nobody', reason: 'mode', winners: [room.live('prop')[0]!.id], headline: 'Time', text: `${props} and ${hunters}`, scored: true } : null),
        roundEnd(result) { calls.push(`roundEnd ${result.reason}`); },
        view: (viewer) => ({ id: 'classic', you: viewer?.id ?? 'spectator' }),
        act(p, msg) { calls.push(`act ${p.id} ${msg.kind} ${msg.n}`); },
      };
    });
    const { r, run, start, ids, got, side, member, view } = room({ hunters: 2 });
    await start(['ann', 'bob', 'cat', 'dan']);
    expect(side('hunter').length).toBe(1);
    run(200);
    expect(r.phase).toBe('hunting');
    expect(calls).toEqual(['roles 4 2', 'roundStart', 'huntStart']);
    expect(Math.round((r.phaseEndsAt - api.now()) / 1000)).toBe(20);
    // Each is sent their own view.
    for (const id of ids) expect(view(id)).toEqual({ id: 'classic', you: id });
    r.handle(ids[1]!, { t: 'mode', kind: 'grab', n: 4 });
    expect(calls.at(-1)).toBe(`act ${ids[1]} grab 4`);
    // No side is left without players, yet the mode says the round goes on.
    for (const id of side('prop')) member(id).alive = false;
    run(500);
    expect(r.phase).toBe('hunting');
    for (const id of ids) member(id).alive = true;
    const first = api.live('prop')[0]!;
    run(21_000);
    expect(r.phase).toBe('roundEnd');
    expect(calls.at(-1)).toBe('roundEnd mode');
    expect(got(ids[0]!, 'roundEnd')[0]).toEqual({ t: 'roundEnd', winner: 'nobody', reason: 'mode', winners: [first.id], headline: 'Time', text: '3 and 1', survivors: side('prop') });
    // The mode said it had given the points itself.
    expect(ids.map((id) => member(id).score)).toEqual([0, 0, 0, 0]);
    r.close();
  });

  it('lets a mode take over a hit, a catch and a hunter who is out, and move players between sides', async () => {
    let api!: ModeRoom;
    const seen: string[] = [];
    using((room) => {
      api = room;
      return {
        catch(victim, by) {
          seen.push(`catch ${victim.id} ${by.id}`);
          // They swap sides where they stand.
          room.setRole(victim, 'hunter', true);
          room.setRole(by, 'prop', true);
          room.emit('swap', { victim: victim.id, by: by.id }, [victim.id]);
          return true;
        },
        caught: () => void seen.push('caught'),
        mayShoot: () => false,
        taunted: () => true,
      };
    });
    const { r, run, start, ids, got, side, member, catchOne } = room({ hunters: 1 });
    await start(['ann', 'bob', 'cat']);
    run(10_500);
    const [hunter] = side('hunter'), [victim, other] = side('prop');
    const at = [...member(victim!).move.pos];
    catchOne(victim!, hunter!);
    expect(seen).toEqual([`catch ${victim} ${hunter}`]);
    expect(member(victim!)).toMatchObject({ role: 'hunter', alive: true, hp: HUNTER_HP, decoys: 0 });
    expect(member(hunter!)).toMatchObject({ role: 'prop', alive: true, decoys: 2, score: 0, catches: 0 });
    expect(member(victim!).move.pos[0]).toBeCloseTo(at[0]!, 1);
    run(100);
    const events = (id: string) => got(id, 'snap').flatMap((s: Snap) => s.events).filter((e) => e.e === 'mode');
    expect(events(victim!)).toEqual([{ e: 'mode', mode: 'classic', kind: 'swap', victim, by: hunter }]);
    expect(events(other!)).toEqual([]);
    expect(r.state().players.find((p) => p.id === victim)!.role).toBe('hunter');
    // A shot the mode refuses is not fired, and a taunt it pays for itself earns nothing more.
    r.handle(victim!, { t: 'shoot', yaw: 0, pitch: 0, at: api.now() });
    r.handle(other!, { t: 'taunt', id: 1 });
    run(400);
    expect(got(ids[0]!, 'snap').flatMap((s: Snap) => s.events).some((e) => e.e === 'shot')).toBe(false);
    expect(member(other!).score).toBe(0);
    r.close();
  });
});
