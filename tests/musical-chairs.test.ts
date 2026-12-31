import { describe, expect, it } from 'vitest';
import { chairsOf, mode as page } from '../client/modes/musical_chairs.ts';
import type { Hud } from '../client/contracts.ts';
import type { MapStore } from '../server/contracts.ts';
import { createBot } from '../server/game/bots.ts';
import type { ModePlayer } from '../server/game/modes/api.ts';
import { Room, type Link } from '../server/game/room.ts';
import { createLevelBook } from '../server/levels/book.ts';
import { getProp } from '../shared/props/catalog.ts';
import { builtinMap } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap, RoomSettings } from '../shared/types.ts';
import { MusicalChairs, type Sitter } from '../server/game/modes/musical_chairs.ts';
import { DEFAULT_SETTINGS } from '../shared/constants.ts';
import { CHANGE_COVER_MS, CHANGE_DISTANCE, CHANGE_EVERY_MS, CHANGE_MS, CHANGE_TAIL_MS, SCORE_CHANGE, changeTimes, seatProgress, type ChairsView } from '../shared/modes/musical_chairs.ts';

const at = (id: string, x: number, prop: string | null): Sitter => ({ id, pos: [x, 0, 0], prop });

describe('musical chairs: the clock and the judging', () => {
  it('plays four times in a hunt of the usual length, and never too near its end', () => {
    expect(changeTimes(0, DEFAULT_SETTINGS.huntSeconds * 1000)).toEqual([45_000, 90_000, 135_000, 180_000]);
    expect(changeTimes(0, 60_000)).toEqual([]);
    for (let s = 60; s <= 600; s++) {
      for (const t of changeTimes(500, 500 + s * 1000)) expect(t + CHANGE_MS + CHANGE_TAIL_MS).toBeLessThanOrEqual(500 + s * 1000);
    }
  });

  it('asks for another kind of object and for the distance, both at once', () => {
    const from = { pos: [0, 0, 0] as [number, number, number], prop: 'crate' };
    expect(seatProgress(from, [0, 0, 0], 'crate')).toEqual({ changed: false, left: CHANGE_DISTANCE, done: false });
    expect(seatProgress(from, [CHANGE_DISTANCE, 0, 0], 'crate').done).toBe(false);
    expect(seatProgress(from, [3, 0, 0], 'barrel')).toEqual({ changed: true, left: CHANGE_DISTANCE - 3, done: false });
    expect(seatProgress(from, [CHANGE_DISTANCE, 0, 0], 'barrel').done).toBe(true);
    expect(seatProgress({ ...from, prop: null }, [9, 0, 0], null).done).toBe(false);
  });

  it('starts, waits and judges, then does it again', () => {
    const m = new MusicalChairs(0, 210_000);
    expect(m.nextAt).toBe(CHANGE_EVERY_MS);
    expect(m.update(CHANGE_EVERY_MS - 1, [at('a', 0, 'crate')])).toBeNull();
    expect(m.settled('a', [0, 0, 0], 'crate')).toBe(true);

    const a = at('a', 0, 'crate');
    expect(m.update(CHANGE_EVERY_MS, [a, at('b', 0, 'crate'), at('c', 0, 'crate')])).toEqual({ what: 'start', endsAt: CHANGE_EVERY_MS + CHANGE_MS });
    a.pos[0] = 9;
    expect(m.seat('a')).toEqual({ pos: [0, 0, 0], prop: 'crate' });
    expect(m.update(CHANGE_EVERY_MS + CHANGE_MS - 1, [])).toBeNull();
    // c was caught meanwhile, and z was never there when it began.
    expect(m.update(CHANGE_EVERY_MS + CHANGE_MS, [at('a', 9, 'barrel'), at('b', 9, 'crate'), at('z', 0, 'crate')]))
      .toEqual({ what: 'stop', made: ['a'], missed: ['b'] });
    expect(m.seat('a')).toBeNull();
    expect(m.nextAt).toBe(CHANGE_EVERY_MS * 2);
  });
});
const def = builtinMap('print_works')!;

/** A room on the Print Works in the middle of a hunt, with real physics and people who do nothing unless told. */
async function hunt(names: string[], settings: Partial<RoomSettings> = {}) {
  const loaded: LoadedMap = { def };
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id, get: async (id: string) => (id === def.id ? loaded : null), propChoices: () => null,
  } as unknown as MapStore;
  const clock = { t: 1_000_000 };
  const r = new Room('CHAIR', { ...DEFAULT_SETTINGS, mode: 'musical_chairs', mapId: def.id, hideSeconds: 10, huntSeconds: 120, rounds: 2, hunters: 1, ...settings }, {
    maps, log: { info() {}, warn() {}, error() {} }, levels: createLevelBook({ now: () => clock.t }), now: () => clock.t, rng: createRng(3),
    createWorld: createCollisionWorld, createBot, buildNav: () => null, onMemberGone() {}, onClosed() {},
  }, { huntSeconds: 120 });
  const heard = new Map<string, ServerMsg[]>();
  const ids = names.map((name) => {
    const got: ServerMsg[] = [];
    heard.set(`g_${name}`, got);
    const link: Link = { ping: 0, send: (m) => got.push(m), raw: (text) => got.push(JSON.parse(text) as ServerMsg), binary() {}, congested: () => false };
    r.addHuman({ id: `g_${name}`, name, avatarUrl: null, kind: 'guest' }, link);
    return `g_${name}`;
  });
  const run = (ms: number) => {
    for (const end = clock.t + ms; clock.t < end;) r.tick(clock.t += 1000 / 60);
  };
  r.handle(ids[0]!, { t: 'start' });
  await new Promise((done) => setTimeout(done, 0));
  for (const id of ids) r.handle(id, { t: 'loaded', round: r.round });
  run(100);
  const member = (id: string) => r.members.get(id) as unknown as ModePlayer & { flying: boolean };
  const snaps = (id: string) => heard.get(id)!.filter((m) => m.t === 'snap');
  const kinds = [...new Set(def.props.map((p) => p.prop))].filter((k) => getProp(loaded, k)).slice(0, 2);
  const become = (id: string, kind: number) => {
    const p = member(id);
    p.prop = getProp(loaded, kinds[kind]!)!;
  };
  const props = ids.filter((id) => member(id).role === 'prop');
  const hunter = ids.find((id) => member(id).role === 'hunter')!;
  for (const id of props) become(id, 0);
  run(r.phaseEndsAt - clock.t + 50);
  expect(r.phase).toBe('hunting');
  /** Runs to just after the music has started, or stopped. */
  const until = (what: 'start' | 'stop') => {
    for (let i = 0; i < 60 * 60; i++) {
      run(16);
      const v = view(hunter);
      if (!!v.endsAt === (what === 'start')) return;
    }
    throw new Error(`no ${what}`);
  };
  const view = (id: string) => snaps(id).filter((s) => s.mode !== undefined).at(-1)!.mode as ChairsView;
  const kindsOf = (id: string) => snaps(id).flatMap((s) => s.events).filter((e) => e.e === 'mode').map((e) => e.kind);
  /** Does all that a change asks for. */
  const change = (id: string, kind: number) => {
    become(id, kind);
    member(id).move.pos[0] += CHANGE_DISTANCE + 1;
  };
  return { r, run, clock, until, member, snaps, view, kindsOf, become, change, props, hunter };
}

describe('musical chairs: in a room', () => {
  it('covers the hunters, gives points to who changed and takes half the health of who did not', async () => {
    const g = await hunt(['ann', 'bob', 'cat', 'dan']);
    const [quick, late] = g.props as [string, string, string];
    expect(g.view(late)).toMatchObject({ endsAt: 0, seat: null });
    g.until('start');
    expect(g.view(late).seat).toMatchObject({ prop: g.member(late).prop!.id });
    // Nobody else is told where a prop was, and hunters are sent no props under the cover.
    expect(g.view(g.hunter).seat).toBeNull();
    g.run(1000);
    expect(g.snaps(g.hunter).at(-1)!.players.map((p) => p.id)).toEqual([g.hunter]);
    g.run(CHANGE_COVER_MS);
    // Bait may be among them, too.
    const shown = g.snaps(g.hunter).at(-1)!.players.map((p) => p.id);
    expect(shown).toEqual(expect.arrayContaining([g.hunter, ...g.props]));

    g.change(quick, 1);
    const before = g.member(quick).score;
    const full = g.member(late).maxHp;
    g.until('stop');
    expect(g.member(quick)).toMatchObject({ score: before + SCORE_CHANGE, alive: true });
    expect(g.member(late).hp).toBe(full - Math.floor(full / 2));
    expect(g.kindsOf(quick)).toEqual(['music', 'stop', 'made']);
    expect(g.kindsOf(late)).toEqual(['music', 'stop', 'missed']);
    expect(g.snaps(g.hunter).flatMap((s) => s.events).filter((e) => e.e === 'taunt' && e.by === late && e.forced).length).toBeGreaterThan(0);
    g.r.close();
  });

  it('puts a prop out at the second miss, with nobody credited, and it joins the hunters if the host said so', async () => {
    const g = await hunt(['ann', 'bob', 'cat'], { caughtBecomeHunters: true });
    const [quick, late] = g.props as [string, string];
    g.until('start');
    g.change(quick, 1);
    g.until('stop');
    g.until('start');
    g.change(quick, 0);
    g.until('stop');
    expect(g.member(late)).toMatchObject({ role: 'hunter', alive: true });
    expect(g.member(g.hunter)).toMatchObject({ score: 0, catches: 0 });
    expect(g.snaps(quick).flatMap((s) => s.events).filter((e) => e.e === 'caught')).toMatchObject([{ victim: late, by: null }]);
    expect(g.r.phase).toBe('hunting');
    g.r.close();
  });

  it('ends the round for the hunters when nobody is left', async () => {
    const g = await hunt(['ann', 'bob', 'cat'], { caughtBecomeHunters: true });
    g.until('start');
    g.until('stop');
    g.until('start');
    g.run(CHANGE_MS + 100);
    expect(g.r.phase).toBe('roundEnd');
    g.r.close();
  });

  it('brings flying props back, and keeps them in their body until they have changed', async () => {
    const g = await hunt(['ann', 'bob', 'cat']);
    const [a] = g.props as [string];
    g.r.handle(a, { t: 'fly', on: true });
    expect(g.member(a).flying).toBe(true);
    g.until('start');
    expect(g.member(a).flying).toBe(false);
    g.r.handle(a, { t: 'fly', on: true });
    expect(g.member(a).flying).toBe(false);
    g.change(a, 1);
    g.r.handle(a, { t: 'fly', on: true });
    expect(g.member(a).flying).toBe(true);
    g.r.close();
  });

  it('holds back the taunts that would fall due while music plays', async () => {
    const g = await hunt(['ann', 'bob', 'cat']);
    const [a] = g.props as [string];
    g.run(44_000);
    g.member(a).autoTauntAt = g.clock.t + 5000;
    g.until('start');
    const stops = g.view(a).endsAt;
    expect(g.member(a).autoTauntAt).toBeGreaterThanOrEqual(stops + 5000);
    expect(g.member(a).autoTauntAt).toBeLessThanOrEqual(stops + 10_000);
    g.r.close();
  });
});

describe('musical chairs: in the page', () => {
  const hud = (h: Partial<Hud>) => ({ phase: 'hunting', role: 'prop', now: 1000, pos: [3, 0, 0], prop: { id: 'crate', name: 'Crate' }, blinded: 0, ...h }) as Hud;
  const view = (v: Partial<ChairsView>): ChairsView => ({ id: 'musical_chairs', endsAt: 0, nextAt: 0, seat: null, ...v });

  it('works out what is still to do from where the player stands', () => {
    expect(chairsOf(hud({}), view({ endsAt: 6000, seat: { pos: [0, 0, 0], prop: 'crate' } })))
      .toEqual({ playing: true, seconds: 5, seat: { changed: false, left: CHANGE_DISTANCE - 3, done: false } });
    expect(chairsOf(hud({}), view({ nextAt: 11_000 }))).toEqual({ playing: false, seconds: 10, seat: null });
    expect(chairsOf(hud({}), view({}))).toBeNull();
    expect(chairsOf(hud({ phase: 'roundEnd' }), view({ endsAt: 6000 }))).toBeNull();
  });

  it('plays the tune only while the music does', () => {
    const tune = (h: Partial<Hud>, v: Partial<ChairsView>) => page.hud!(hud(h), view(v), {} as never)!.tune;
    expect(tune({ phase: 'hiding' }, {})).toBe('ready');
    expect(tune({}, { nextAt: 9000 })).toBe('off');
    expect(tune({}, { endsAt: 9000 })).toBe('on');
    expect(tune({ phase: 'roundEnd' }, { endsAt: 9000 })).toBe('off');
  });
});
