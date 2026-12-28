// Its own file so that it runs beside the harbour's other walking test.
import { expect, it } from 'vitest';
import { PERSON, STEP_HEIGHT } from '../shared/constants.ts';
import { harbour, HARBOUR_PLACES } from '../shared/maps/harbour.ts';
import type { Vec3 } from '../shared/types.ts';
import { walk } from './map-harbour-walk.ts';

const w = walk(PERSON, harbour.spawns.hunters[0]!.pos);

it('lets a person walk to every area and back without jumping', () => {
  const out = w.reach(STEP_HEIGHT), home = w.back(STEP_HEIGHT);
  const places: Record<string, Vec3> = { ...HARBOUR_PLACES };
  harbour.spawns.props.forEach((s, i) => { places[`propSpawn${i}`] = s.pos; });
  harbour.spawns.hunters.forEach((s, i) => { places[`hunterSpawn${i}`] = s.pos; });
  const bad = Object.entries(places).filter(([, p]) => !out.has(w.find(p)) || !home.has(w.find(p)))
    .map(([name, p]) => `${name} ${w.find(p) < 0 ? 'has no standing room' : 'is cut off'} at ${p}`);
  expect(bad).toEqual([]);
  expect(w.count).toBeGreaterThan(40_000);
});

it('never traps a person', () => {
  const home = w.back(1.1);
  expect([...w.reach(1.3)].filter((c) => !home.has(c)).map(w.at)).toEqual([]);
});
