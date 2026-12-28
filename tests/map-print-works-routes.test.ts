import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import { printWorks as map } from '../shared/maps/print_works.ts';
import type { Vec3 } from '../shared/types.ts';
import { buildSolid, walk } from './map-print-works-walk.ts';

describe('Print Works routes', () => {
  const start = map.spawns.hunters[0]!.pos;

  const w = walk(map, buildSolid(map, map.props), PERSON, start, 0.2);
  const stuck = [...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(0)).join(', ')))];

  it('lets a person walk to every room and every spawn with all props out', () => {
    const places: Record<string, Vec3> = {
      'press hall west': [-6, 0, 0], 'press hall east': [6, 0, 0], 'through the press': [0, 0, -6.45],
      bridge: [0, 3.2, -1.5], 'catwalk north': [6, 3.2, -13], 'catwalk south': [-6, 3.2, 11],
      'paper store': [-20, 0, -6], 'under the loft': [-22, 0, -20], loft: [-22, 3.2, -19.5],
      'ink room': [-20, 0, 7], 'vat walkway': [-23.2, 1.6, 12], canteen: [0, 0, -19.5], kitchen: [-0.5, 0, -22.6],
      archive: [-2, 3.2, -20], 'post room': [21, 0, -16.5], newsroom: [24, 0, -5], 'slogan department': [20, 3.2, -6],
      "director's office": [20, 3.2, -18], 'fire escape': [25, 3.2, 5.2], yard: [19.6, 0, 17], dock: [24.9, 1, 22.2],
      'inside the truck': [22.5, 1, 18.5], dispatch: [6, 0, 18], 'dispatch balcony': [2, 3.2, 13.2],
      'under the fire escape': [25.5, 0, 6.6],
    };
    const missed = Object.entries(places).filter(([, p]) => !w.walked.has(w.nearest(p))).map(([name]) => name);
    expect(missed).toEqual([]);
    for (const s of map.spawns.props) expect(w.walked.has(w.nearest(s.pos)), `${s.pos}`).toBe(true);
  });

  it('has nowhere a person can get stuck', () => expect(stuck).toEqual([]));
});
