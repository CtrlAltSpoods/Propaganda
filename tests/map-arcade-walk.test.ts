// Hyperglow Arcade under the game's own movement: stairs, the tunnel's ramp and corners.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { type Built as Hotel, solidOf, stroll } from './map-hotel-build.ts';
import { arcadeForTests } from './map-arcade-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';

const sarcade: PropDef = { id: 'pot', name: 'Pot', size: [0.4, 0.4, 0.4], parts: [] };
const wide: PropDef = { id: 'cart', name: 'Cart', size: [1.6, 1.3, 1], parts: [] };
const ROUTES: [string, Vec3, Vec3][] = [
  ['the lobby up the east stair to the balcony', [0, 0, 17], [12, 4.5, 11]],
  ['the lobby up the warp tunnel to the balcony', [0, 0, 17], [-18, 4.5, -10.5]],
  ['the party room up the back stairs to the Byte Bar', [0, 0, -17], [3, 4.5, -16]],
  ['the prize shop up its stair to the chill zone', [23.5, 0, 0], [23, 4.5, -3]],
  ['the lobby up the west stair and round to the office', [0, 0, 17], [0, 4.5, 17.5]],
  ['the vault to the workshop', [-23.5, 0, -10.5], [24.6, 0, -11.6]],
];
describe('Hyperglow Arcade on foot', () => {
  it.each(ROUTES)('a person walks %s', async (_name, from, to) => {
    const h = (await arcadeForTests()) as unknown as Hotel;
    const went = stroll(h, from, to);
    expect(went.arrived, `ended at ${went.end.map((v) => v.toFixed(1))}`).toBe(true);
  });

  it.each([['a sarcade prop', sarcade], ['a wide prop', wide]])('%s climbs the stairs and the tunnel', async (_name, prop) => {
    const h = (await arcadeForTests()) as unknown as Hotel;
    for (const [name, from, to] of ROUTES.slice(0, 2)) {
      const went = stroll(h, from, to, prop);
      expect(went.top, name).toBeGreaterThan(4.3);
    }
  });

  it('has a floor under every room', async () => {
    const { arcade, map } = await arcadeForTests(), solid = solidOf(map);
    const lost: string[] = [];
    // The tunnel's floor is a ramp, which the walks above cover.
    for (const r of arcade.rooms.filter((r) => r.id !== 'ramp')) {
      for (const [fx, fz] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
        const x = r.min[0] + (r.max[0] - r.min[0]) * fx!, z = r.min[2] + (r.max[2] - r.min[2]) * fz!;
        const hit = firstHit(solid, [x, r.min[1] + 1.2, z], [0, -1, 0]);
        if (!hit || hit.distance > 1.2 + 0.01) lost.push(`${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
    // Two corners are the holes where the back stairs and the prize shop's stair come up.
    expect(lost.filter((l) => !/^stairhead at -20\.0, -19\.3|^lounge at 26\.3, 11\.1/.test(l))).toEqual([]);
  });

  it('has nowhere a person can get stuck', async () => {
    const { map } = await arcadeForTests();
    const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(15_000);
    // Left over: the roof of the ground floor, walled off on every side, and three shelf ends too tight to climb to.
    const closed = (p: Vec3) => Math.abs(p[1] - 4.4) < 0.02 || Math.abs(p[1] - 2.2) < 0.06;
    expect([...new Set(w.trapped.filter((p) => !closed(p)).map((p) => p.map((v) => v.toFixed(1)).join(', ')))].slice(0, 60)).toEqual([]);
  }, 120_000);
});
