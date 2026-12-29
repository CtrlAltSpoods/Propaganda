// The Antarctic station on foot: nowhere to get stuck, on the snow or off it.
import { expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import { stationForTests } from './map-antarctic-build.ts';
import { solidOf } from './map-hotel-build.ts';
import { walk } from './map-print-works-walk.ts';

it('has nowhere a person can get stuck', async () => {
  const { map } = await stationForTests();
  const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.3);
  expect(w.walked.size).toBeGreaterThan(12_000);
  // Beyond the invisible walls, under the floors and on the tops of those walls nobody can ever be.
  const real = w.trapped.filter((p) => Math.abs(p[0]) < 27.3 && Math.abs(p[2]) < 21.3 && p[1] > -0.1 && p[1] < 6.5);
  expect([...new Set(real.map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
  // The roofs cannot be walked onto.
  const roofs = [...w.walked].map((n) => w.nodes[n]!).filter((p) => p[1] > 2.4 && Math.abs(p[0]) < 24.2 && Math.abs(p[2]) < 18);
  expect(roofs.slice(0, 5)).toEqual([]);
}, 120_000);
