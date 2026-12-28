// Its own file so that it runs beside the harbour's other tests.
import { expect, it } from 'vitest';
import { moveParams, STEP } from '../shared/constants.ts';
import { harbour, HARBOUR_PLACES } from '../shared/maps/harbour.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import { createRng } from '../shared/rng.ts';
import { Button, type MoveState, type Vec3 } from '../shared/types.ts';

const world = createCollisionWorld({ def: harbour }, harbour.props.map((p, index) => ({ ...p, index })));
const RUNNERS = Number(process.env.RUNNERS ?? 160);

/** Sprints and jumps about from `start` with the real physics; says where it left the harbour, if it did. */
function run(start: Vec3, seconds: number, seed: number, heading?: number): string | null {
  const rng = createRng(seed);
  const params = moveParams('prop', rng() < 0.5 ? null : getProp(harbour, 'teapot'), false);
  const state: MoveState = { pos: [...start], vel: [0, 0, 0], grounded: true };
  let yaw = heading ?? rng() * Math.PI * 2;
  for (let seq = 0; seq < seconds / STEP; seq++) {
    if (heading === undefined && rng() < 0.012) yaw = rng() * Math.PI * 2;
    const before = state.pos.map((v) => v.toFixed(1)).join(' ');
    world.step(state, { seq, mx: 0, mz: 1, yaw, pitch: 0, buttons: Button.Sprint | (heading !== undefined || rng() < 0.1 ? Button.Jump : 0) }, params);
    const [x, y, z] = state.pos;
    if (y < -2.6 || Math.abs(x) > 50 || Math.abs(z) > 40) return `from ${start} over the edge at ${before}`;
  }
  return null;
}

it('keeps runners from the lighthouse gallery out of the sea', () => {
  const out: (string | null)[] = [];
  for (const from of [[-44.8, 4, 34.9], [-44.8, 4, 39.3], [-48.9, 4, 34.8], [-49.4, 4, 38], [-48.9, 2.4, 31.8]] as Vec3[]) {
    for (let k = 0; k < 48; k++) out.push(run(from, 4, k, (k * Math.PI) / 24));
  }
  expect(out.filter(Boolean)).toEqual([]);
});

it('keeps runners anywhere from leaving the harbour or falling through it', () => {
  const places = Object.values(HARBOUR_PLACES);
  const out = Array.from({ length: RUNNERS }, (_, i) => run(places[i % places.length]!, 40, i + 1));
  expect(out.filter(Boolean)).toEqual([]);
}, 60_000);
