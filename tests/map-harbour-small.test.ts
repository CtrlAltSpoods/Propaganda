// Its own file so that it runs beside the harbour's other walking test.
import { expect, it } from 'vitest';
import { harbour } from '../shared/maps/harbour.ts';
import { walk } from './map-harbour-walk.ts';

const w = walk({ radius: 0.14, height: 0.32 }, harbour.spawns.hunters[0]!.pos);

it('never traps a teapot', () => {
  const home = w.back(1.1);
  expect([...w.reach(1.3)].filter((c) => !home.has(c)).map(w.at)).toEqual([]);
});
