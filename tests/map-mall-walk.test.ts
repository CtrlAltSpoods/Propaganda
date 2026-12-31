// Moonglow Mall under the game's own movement: stairs, escalators and corners.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { type Built as Hotel, solidOf, stroll } from './map-hotel-build.ts';
import { mallForTests } from './map-mall-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';

const small: PropDef = { id: 'pot', name: 'Pot', size: [0.4, 0.4, 0.4], parts: [] };
const wide: PropDef = { id: 'cart', name: 'Cart', size: [1.6, 1.3, 1], parts: [] };
const ROUTES: [string, Vec3, Vec3][] = [
  ['the entrance up the big stairs to the food court', [0, 0, 11.5], [18, 4.5, 8]],
  ['the south side up the escalator to the cinema', [-15, 0, 4.5], [-14, 4.5, -10]],
  ['the back corridor up the service stairs to the staff room', [2, 0, -18], [14, 4.5, -11]],
  ['the entrance through the halls to the arcade', [0, 0, 11.5], [-22, 0, -8.5]],
  ['the video shop to the department store', [-22.2, 0, 10], [23.5, 0, 6]],
  ['the food court round the galleries to the cinema', [18, 4.5, 8], [-14, 4.5, -10]],
];

describe('Moonglow Mall on foot', () => {
  it.each(ROUTES)('a person walks %s', async (_name, from, to) => {
    const h = (await mallForTests()) as unknown as Hotel;
    const went = stroll(h, from, to);
    expect(went.arrived, `ended at ${went.end.map((v) => v.toFixed(1))}`).toBe(true);
  });

  it.each([['a small prop', small], ['a wide prop', wide]])('%s climbs the stairs and the escalator', async (_name, prop) => {
    const h = (await mallForTests()) as unknown as Hotel;
    for (const [name, from, to] of ROUTES.slice(0, 2)) {
      const went = stroll(h, from, to, prop);
      expect(went.top, name).toBeGreaterThan(4.3);
    }
  });

  it('has a floor under every room', async () => {
    const { mall, map } = await mallForTests(), solid = solidOf(map);
    const lost: string[] = [];
    for (const r of mall.rooms) {
      for (const [fx, fz] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
        const x = r.min[0] + (r.max[0] - r.min[0]) * fx!, z = r.min[2] + (r.max[2] - r.min[2]) * fz!;
        const hit = firstHit(solid, [x, r.min[1] + 1.2, z], [0, -1, 0]);
        if (!hit || hit.distance > 1.2 + 0.01) lost.push(`${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it('has nowhere a person can get stuck', async () => {
    const { map } = await mallForTests();
    const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(15_000);
    // Left over: the roof of the ground floor, walled off on every side, and three shelf ends too tight to climb to.
    const closed = (p: Vec3) => Math.abs(p[1] - 4.4) < 0.02 || Math.abs(p[1] - 2.2) < 0.06;
    expect([...new Set(w.trapped.filter((p) => !closed(p)).map((p) => p.map((v) => v.toFixed(1)).join(', ')))].slice(0, 60)).toEqual([]);
  }, 120_000);
});
