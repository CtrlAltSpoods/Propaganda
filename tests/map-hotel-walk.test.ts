// The Grand Hotel under the game's own movement: stairs, doorways and corners.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { hotelForTests, solidOf, stroll } from './map-hotel-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';

const FRONT: Vec3 = [0, 0, 7];
const small: PropDef = { id: 'vase', name: 'Vase', size: [0.3, 0.5, 0.3], parts: [] };
const wide: PropDef = { id: 'sofa', name: 'Sofa', size: [2, 0.9, 0.9], parts: [] };

describe('Grand Hotel on foot', () => {
  it.each([
    ['the main stairs to the east gallery', FRONT, [5.9, 4, 2] as Vec3],
    ['the main stairs to the west gallery', FRONT, [-5.9, 4, 2] as Vec3],
    ['the west stairs to the upper corridor', [-21.4, 0, 0] as Vec3, [-21.4, 4, 0] as Vec3],
    ['the east stairs to the upper corridor', [21.4, 0, 0] as Vec3, [21.4, 4, 0] as Vec3],
    ['the east gallery down to the lobby', [5.9, 4, 2] as Vec3, FRONT],
    ['the upper west corridor down the back stairs to the kitchen', [-15, 4, 0] as Vec3, [-11, 0, -5] as Vec3],
    ['room 205 round to room 210, the far ends of the upper floor', [-20.7, 4, 5] as Vec3, [20.7, 4, 5] as Vec3],
    ['the kitchen through the office, the lobby and the luggage room to the bar', [-11, 0, -5] as Vec3, [13, 0, -4] as Vec3],
  ])('a person walks %s', async (_name, from, to) => {
    const h = await hotelForTests();
    const went = stroll(h, from, to);
    expect(went.end.map((v) => +v.toFixed(1))).toEqual(to.map((v, i) => (i === 1 ? v : expect.closeTo(v, 0))));
    expect(went.arrived).toBe(true);
  });

  it.each([['a small prop', small], ['a wide prop', wide]])('%s climbs every staircase', async (_name, prop) => {
    const h = await hotelForTests();
    for (const [from, to] of [[FRONT, [5.9, 4, 2]], [[-21.4, 0, 0], [-21.4, 4, 0]], [[21.4, 0, 0], [21.4, 4, 0]]] as [Vec3, Vec3][]) {
      expect(stroll(h, from, to, prop).arrived, to.join(', ')).toBe(true);
    }
  });

  it('keeps people off the balustrades unless they jump, and lets no one walk through a wall or a window', async () => {
    const h = await hotelForTests();
    // Walking straight at each of these from a metre or two away must stop short.
    const walls: [string, Vec3, number][] = [
      ['east gallery balustrade', [5.9, 4, 2], Math.PI / 2],
      ['south gallery balustrade', [0, 4, 9.9], 0],
      ['front door', [0, 0, 9], Math.PI],
      ['dining room window', [-15.3, 0, 7], Math.PI],
      ['west end of the upper corridor', [-21, 4, 0], Math.PI / 2],
      ['top of the west stairs, over the lower flight', [-20.4, 4, -2.4], 0],
    ];
    for (const [name, from, yaw] of walls) {
      const state = { pos: [...from] as Vec3, vel: [0, 0, 0] as Vec3, grounded: false };
      const params = { collider: PERSON, walkSpeed: 4.6, sprintSpeed: 6.4, jumpSpeed: 7.6, frozen: false };
      for (let i = 0; i < 180; i++) h.world.step(state, { seq: i, mx: 0, mz: 1, yaw, pitch: 0, buttons: 2 }, params);
      expect(Math.hypot(state.pos[0] - from[0], state.pos[2] - from[2]), name).toBeLessThan(2.6);
      expect(state.pos[1], name).toBeCloseTo(from[1], 1);
    }
  });

  it('has a floor under every room and nothing to fall out of', async () => {
    const { hotel, map } = await hotelForTests();
    const solid = solidOf(map);
    for (const r of hotel.rooms) {
      if (r.id.endsWith('_stairs')) continue;
      for (const [fx, fz] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
        const x = r.min[0] + (r.max[0] - r.min[0]) * fx!, z = r.min[2] + (r.max[2] - r.min[2]) * fz!;
        const hit = firstHit(solid, [x, r.min[1] + 1.2, z], [0, -1, 0]);
        // Counters and the main stairs stand on some of these spots; nothing may be lower than the floor.
        expect(hit && hit.distance <= 1.2 + 1e-3, `${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
      }
    }
  });

  it('has nowhere a person can get stuck', async () => {
    const { map } = await hotelForTests();
    const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(15_000);
    // The roof can be stood on in principle, but nobody can get there.
    const inside = w.trapped.filter((p) => p[1] < 7.3);
    expect([...new Set(inside.map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
    expect(w.walked.has(w.nearest([0, 7.5, 0]))).toBe(false);
  }, 120_000);
});
