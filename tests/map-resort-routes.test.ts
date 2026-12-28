import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import { resort as map } from '../shared/maps/resort.ts';
import type { Vec3 } from '../shared/types.ts';
import { buildSolid, walk } from './map-print-works-walk.ts';

describe('Merriment Sands routes', () => {
  const w = walk(map, buildSolid(map, map.props), PERSON, map.spawns.hunters[0]!.pos, 0.25);

  it('lets a person walk to every room and every spawn with all props out', () => {
    const places: Record<string, Vec3> = {
      lobby: [0, 0, -27], dining: [-12, 0, -27], kitchen: [-14, 0, -34.4], games: [8, 0, -26], bureau: [13.6, 0, -34],
      lounge: [0, 3.8, -25.6], 'bedroom north-west': [-13, 3.8, -33], 'bedroom south-west': [-13.5, 3.8, -26],
      'bedroom north-east': [13, 3.8, -33], 'bedroom south-east': [13.5, 3.8, -26], balcony: [0, 3.8, -22], 'service alley': [-4, 0, -38.6],
      'dance floor': [34, 0, -24], stage: [34, 0.8, -33.2], 'dressing room': [24.2, 0, -33.4], 'scenery store': [43.8, 0, -33.4],
      pool: [0, -1, -4], 'diving tower': [12.4, 2.5, -5], bandstand: [0, 0.25, 12.4], windmill: [-40.9, 0, 3.8], 'giant chair': [-28.5, 0, 3.8],
      'chute top': [42.8, 2.8, -7], carousel: [31.6, 0.25, -4.4], 'bumper armchairs': [29.4, 0, 6.4], 'under the wheel': [39.4, 0, 9],
      castle: [5.5, 0, 24.4], lifeguard: [-8.2, 2, 21.8], 'lost fun office': [32, 0, 24], boats: [40.4, 0, 23.4],
      pier: [15.5, 1.6, 30], 'pier end': [15.5, 1.6, 37], 'under the pier': [15.5, -0.8, 37], sea: [-20, -0.8, 38.4],
    };
    for (let i = 0; i < 8; i++) places[`chalet ${i}`] = [i < 4 ? -41.5 : -27.5, 0, -33.6 + (i % 4) * 8.8];
    for (let i = 0; i < 7; i++) places[`hut ${i}`] = [-43.3 + i * 3.8, 0, 20.6];
    [...map.spawns.props, ...map.spawns.hunters].forEach((s, i) => { places[`spawn ${i}`] = s.pos; });
    const missed = Object.entries(places).filter(([, p]) => !w.walked.has(w.nearest(p))).map(([name]) => name);
    expect(missed).toEqual([]);
  });

  it('has nowhere a person can get stuck', () => {
    expect([...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(0)).join(', ')))]).toEqual([]);
  });
});
