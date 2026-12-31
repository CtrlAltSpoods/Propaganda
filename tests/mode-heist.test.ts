// Prop Heist: the thefts themselves, and places for the eggs on every kind of map.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { project } from '../client/game/markers.ts';
import { buildNav } from '../server/game/bots.ts';
import { eggSpots, Heist, type EggSpot, type Thief } from '../server/game/heist.ts';
import { createMapStore } from '../server/maps/store.ts';
import { EGG_BACK_MS, eggGoal, eggsOut, GUARD_MS, ROCK_RANGE, STEAL_MS } from '../shared/modes/heist.ts';
import { activeProps, BUILTIN_MAPS } from '../shared/maps/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap, Vec3 } from '../shared/types.ts';
import { hall } from '../tools/sample-bsp.ts';
import { hills, workshop } from '../tools/sample-map.ts';

const TICK = 1 / 60;
const spots = (n: number): EggSpot[] => Array.from({ length: n }, (_, i) => ({ pos: [i * 20, 0, 0] as Vec3, cover: 2 }));
/** `wall`: something solid stands between everything. */
const world = (wall = false) => ({ raycast: () => (wall ? { distance: 0.5 } : null) }) as unknown as CollisionWorld;

function setup({ goal = 4, out = 3, places = 9, wall = false } = {}) {
  let now = 1000;
  const heist = new Heist(world(wall), spots(places), createRng(3), goal, out, now);
  const run = (ms: number, thieves: Thief[] = [], hunters: Vec3[] = []) => {
    const thefts = [];
    for (let t = 0; t < ms; t += TICK * 1000) thefts.push(...heist.tick(now += TICK * 1000, TICK, thieves, hunters));
    return thefts;
  };
  run(20);
  return { heist, run, first: () => heist.eggs[0]!.spot.pos };
}
const thief = (id: string, at: Vec3, more: Partial<Thief> = {}): Thief => ({ id, pos: [at[0] + 1, at[1], at[2]], radius: 0.3, height: 1, able: true, ...more });

describe('stealing', () => {
  it('takes the whole time beside the egg, and puts another out elsewhere afterwards', () => {
    const { heist, run, first } = setup();
    const at = first();
    expect(run(STEAL_MS - 200, [thief('a', at)])).toEqual([]);
    expect(run(400, [thief('a', at)])).toEqual([{ by: 'a', pos: at }]);
    expect(heist.stolen).toBe(1);
    expect(heist.eggs).toHaveLength(2);
    run(EGG_BACK_MS + 100);
    expect(heist.eggs).toHaveLength(3);
    expect(heist.eggs.map((e) => e.spot.pos)).not.toContainEqual(at);
  });

  it('starts again after walking off, being hit or taking off to fly', () => {
    const { heist, run, first } = setup();
    const at = first();
    run(STEAL_MS - 300, [thief('a', at)]);
    run(50, [thief('a', [at[0] + 5, 0, 0])]);
    expect(run(STEAL_MS - 300, [thief('a', at)])).toEqual([]);
    heist.hit('a');
    expect(run(STEAL_MS - 300, [thief('a', at)])).toEqual([]);
    run(50, [thief('a', at, { able: false })]);
    expect(run(STEAL_MS - 300, [thief('a', at)])).toEqual([]);
  });

  it('works neither through walls nor from another floor', () => {
    const walled = setup({ wall: true });
    expect(walled.run(STEAL_MS * 2, [thief('a', walled.first())])).toEqual([]);
    const { run, first } = setup();
    expect(run(STEAL_MS * 2, [thief('a', [first()[0], 2.5, 0])])).toEqual([]);
  });

  it('is no faster for two, and pays only the one who began', () => {
    const { run, first } = setup();
    const at = first();
    const both = [thief('b', at), thief('a', at)];
    run(500, [both[1]!]);
    expect(run(STEAL_MS - 700, both)).toEqual([]);
    expect(run(400, both).map((t) => t.by)).toEqual(['a']);
  });

  it('is won at the goal and never counts past it', () => {
    const { heist, run } = setup({ goal: 2 });
    for (let i = 0; i < 6 && !heist.won; i++) {
      run(EGG_BACK_MS + 100);
      run(STEAL_MS + 100, [thief('a', heist.eggs[0]!.spot.pos), ...heist.eggs.slice(1).map((e, k) => thief(`z${k}`, e.spot.pos))]);
    }
    expect(heist.won).toBe(true);
    expect(heist.stolen).toBe(2);
  });
});

describe('hunters', () => {
  it('who stand guard have the egg moved, but not one that is being stolen', () => {
    const { heist, run, first } = setup();
    const at = first(), id = heist.eggs[0]!.id;
    run(GUARD_MS - 500, [], [at]);
    expect(heist.eggs[0]!.id).toBe(id);
    run(1000, [], [at]);
    expect(heist.eggs.some((e) => e.id === id)).toBe(false);
    expect(heist.stolen).toBe(0);
    run(EGG_BACK_MS + 100, [], [at]);
    expect(heist.eggs).toHaveLength(3);
    for (const e of heist.eggs) expect(Math.abs(e.spot.pos[0] - at[0])).toBeGreaterThan(ROCK_RANGE / 2);
  });

  it('are told of a theft only from near by, and nobody is told who the thief is', () => {
    const { heist, run, first } = setup();
    const at = first();
    run(1500, [thief('a', at)]);
    const busy = (id: string, eye: Vec3 | null) => heist.snap(id, eye).eggs.filter((e) => e.busy).length;
    expect(busy('h', [at[0], 0, ROCK_RANGE - 1])).toBe(1);
    expect(busy('h', [at[0], 0, ROCK_RANGE + 1])).toBe(0);
    expect(busy('w', null)).toBe(1);
    expect(heist.snap('a', at).eggs[0]!.mine).toBeCloseTo(1020 + STEAL_MS, -2);
    expect(JSON.stringify(heist.snap('h', at))).not.toMatch(/mine|"a"/);
  });
});

it('asks more of more props and of longer hunts, and keeps more eggs out than hunters can guard', () => {
  expect(eggGoal(1, 60)).toBe(3);
  expect(eggGoal(6, 420)).toBe(eggGoal(12, 210));
  for (let n = 2; n <= 16; n++) expect(eggsOut(n - Math.max(1, Math.round(n / 4)))).toBeGreaterThan(Math.max(1, Math.round(n / 4)));
});

// ------------------------------------------------------------------- places

function places(map: LoadedMap, seed: number) {
  const active = activeProps(map.def, seed);
  const physics = createCollisionWorld(map, active);
  const nav = buildNav(physics, map);
  const work = eggSpots(nav, map, active, createRng(seed));
  let step = work.next();
  while (!step.done) step = work.next();
  const found = step.value;
  const cutOff = found.filter((s) => [...map.def.spawns.props, ...map.def.spawns.hunters].some((h) => {
    const end = nav.path(h.pos, s.pos)?.at(-1);
    return !end || Math.hypot(end[0] - s.pos[0], end[1] - s.pos[1], end[2] - s.pos[2]) > 0.6 || !nav.path(s.pos, h.pos);
  }));
  physics.dispose();
  return { found, cutOff };
}

describe('places for eggs', () => {
  it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('%s: enough, and all can be walked to and away from', (_id, def) => {
    const { found, cutOff } = places({ def }, 5);
    expect(found.length).toBeGreaterThanOrEqual(eggsOut(12) + 2);
    expect(cutOff).toEqual([]);
  });

  it('imported maps need nothing special', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'heist-'));
    try {
      const store = await createMapStore({ dir, log: { info() {}, warn() {}, error() {} } });
      for (const [name, bytes] of [['Workshop', await workshop().write()], ['Hills', await hills().write()], ['Hall', hall()]] as const) {
        const { summary } = await store.importGlb(bytes, name, 'g_1');
        const { found, cutOff } = places((await store.get(summary.id))!, 5);
        expect(found.length, name).toBeGreaterThanOrEqual(5);
        expect(cutOff, name).toEqual([]);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

// ------------------------------------------------------------------ markers

describe('markers', () => {
  const view = { pos: [0, 0, 0] as Vec3, yaw: 0, pitch: 0, fov: 75, aspect: 16 / 9 };
  it('stand on what is in view', () => {
    expect(project(view, [0, 0, -10])).toEqual({ x: 0.5, y: 0.5, turn: null });
    expect(project(view, [3, 0, -10]).x).toBeGreaterThan(0.5);
    expect(project(view, [0, 2, -10]).y).toBeLessThan(0.5);
    // Looking down at something straight below the line of sight.
    const down = project({ ...view, pitch: -Math.PI / 4 }, [0, -10, -10]);
    expect([down.x, down.y]).toEqual([expect.closeTo(0.5), expect.closeTo(0.5)]);
    // Turned a quarter to the left, which faces -X.
    expect(project({ ...view, yaw: Math.PI / 2 }, [-10, 0, 0])).toMatchObject({ x: expect.closeTo(0.5), turn: null });
  });
  it('point the right way to what is not', () => {
    const right = project(view, [10, 0, 0]), left = project(view, [-10, 0, 0]), behind = project(view, [0, 0, 10]);
    expect(right.x).toBeGreaterThan(0.9);
    expect(left.x).toBeLessThan(0.1);
    expect(Math.abs(behind.turn!)).toBeCloseTo(180);
    for (const s of [right, left, behind]) for (const v of [s.x, s.y]) expect(v > 0 && v < 1).toBe(true);
  });
});
