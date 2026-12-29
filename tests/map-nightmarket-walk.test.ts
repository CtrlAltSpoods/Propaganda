// The Night Market under the game's own movement: stairs, bridges and corners.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { type Built as Hotel, solidOf, stroll } from './map-hotel-build.ts';
import { marketForTests } from './map-nightmarket-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';

const STREET: Vec3 = [0, 0, -3];
const small: PropDef = { id: 'pot', name: 'Pot', size: [0.4, 0.4, 0.4], parts: [] };
const wide: PropDef = { id: 'cart', name: 'Cart', size: [1.6, 1.3, 1], parts: [] };
const ROUTES: [string, Vec3, Vec3][] = [
  ['the street up the inside stairs to the tea room', STREET, [-9.2, 4, -7.6]],
  ['the alley up the steel stairs to the west roof', [-16, 0, -16.6], [-20.4, 4, -8]],
  ['the alley up the steel stairs to the east roof', [7, 0, -16.6], [9.6, 4, -9.4]],
  ['the west roof over both bridges to the east roof', [-20.4, 4, -8], [9.6, 4, -9.4]],
  ['the yard through the depot to the food court', [21.4, 0, 15.6], [-3, 0, 12]],
  ['the covered hall through the street to the repair shop', [-20.6, 0, 7.6], [22, 0, -10.8]],
];

describe('Night Market on foot', () => {
  it.each(ROUTES)('a person walks %s', async (_name, from, to) => {
    const h = (await marketForTests()) as unknown as Hotel;
    const went = stroll(h, from, to);
    expect(went.arrived, `ended at ${went.end.map((v) => v.toFixed(1))}`).toBe(true);
  });

  it.each([['a small prop', small], ['a wide prop', wide]])('%s climbs every staircase', async (_name, prop) => {
    const h = (await marketForTests()) as unknown as Hotel;
    for (const [name, from, to] of ROUTES.slice(0, 3)) {
      const went = stroll(h, from, to, prop);
      expect(went.top, name).toBeGreaterThan(3.8);
    }
  });

  it('has a floor under every room', async () => {
    const { market, map } = await marketForTests(), solid = solidOf(map);
    for (const r of market.rooms) {
      if (r.id === 'landing') continue;
      for (const [fx, fz] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
        const x = r.min[0] + (r.max[0] - r.min[0]) * fx!, z = r.min[2] + (r.max[2] - r.min[2]) * fz!;
        const hit = firstHit(solid, [x, r.min[1] + 1.2, z], [0, -1, 0]);
        expect(hit && hit.distance <= 1.2 + 1e-3, `${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
      }
    }
  });

  it('has nowhere a person can get stuck, and no way out over the roofs', async () => {
    const { map } = await marketForTests();
    const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(15_000);
    // The depot's roof can be stood on in principle, but high walls close it in on every side.
    const roof = (p: Vec3) => p[0] > 10 && p[0] < 18 && p[2] > 5 && p[1] > 3.9;
    expect([...w.walked].some((n) => roof(w.nodes[n]!))).toBe(false);
    expect([...new Set(w.trapped.filter((p) => !roof(p)).map((p) => p.map((v) => v.toFixed(1)).join(', ')))].slice(0, 40)).toEqual([]);
  }, 120_000);
});
