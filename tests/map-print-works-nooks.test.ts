import { expect, it } from 'vitest';
import { colliderFor } from '../shared/constants.ts';
import { printWorks as map } from '../shared/maps/print_works.ts';
import { PROPS } from '../shared/props/catalog.ts';
import { buildSolid, walk } from './map-print-works-walk.ts';

// Small props fit into gaps that people do not, and sofas fit under things people cannot.
it.each([['sofa', 0.2], ['telephone', 0.15]] as const)('Print Works has nowhere a %s can get stuck', { timeout: 120_000 }, (id, cell) => {
  const w = walk(map, buildSolid(map, map.props), colliderFor(PROPS.get(id)!), map.spawns.hunters[0]!.pos, cell);
  expect([...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(0)).join(', ')))]).toEqual([]);
});