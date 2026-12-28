/**
 * A long scripted run used to prove physics gives the same bits everywhere.
 * Imported by the Node tests and, through Vite, by a real browser.
 */
import { moveParams, STEP_HEIGHT } from '../shared/constants.ts';
import { activeProps } from '../shared/maps/index.ts';
import { starterMap } from '../shared/maps/starter.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { sinCos } from '../shared/physics/trig.ts';
import { getProp } from '../shared/props/catalog.ts';
import { createRng } from '../shared/rng.ts';
import type { InputCmd, LoadedMap, MapPiece, MoveParams, MoveState, Vec3 } from '../shared/types.ts';

const piece = (shape: MapPiece['shape'], size: Vec3, pos: Vec3, rot?: Vec3): MapPiece =>
  ({ shape, size, pos, color: '#888888', ...(rot && { rot }) });

/** The starter room plus stairs, slopes and every round shape, some of them tilted. */
export function scenarioMap(): LoadedMap {
  const def = starterMap({ id: 'physics_test', name: 'Test', tagline: '', description: '' });
  def.pieces.push(
    // Stairs: five steps of STEP_HEIGHT going up towards -X.
    ...[0, 1, 2, 3, 4].map((i) =>
      piece('box', [0.6, STEP_HEIGHT * (i + 1), 3], [-6 - i * 0.6, (STEP_HEIGHT * (i + 1)) / 2, -8])),
    piece('wedge', [3, 4, 2], [0, 2, -9]), // 63 degrees: too steep
    piece('cylinder', [1.2, 2.5, 1.2], [3, 1.25, 4]),
    piece('sphere', [2, 2, 2], [-3, 0.4, 6]),
    piece('cone', [1.5, 1.5, 1.5], [8, 0.75, 8]),
    piece('torus', [2.4, 0.5, 2.4], [-8, 0.25, 8]),
    piece('box', [2, 0.3, 2], [8, 0.6, 2], [0.3, 0.5, 0.2]),
    piece('cylinder', [0.6, 4, 0.6], [-9, 0.6, 2], [0, 0, 1.2]),
    // A very thin wall.
    piece('box', [0.02, 3, 4], [4, 1.5, -1]),
  );
  // An imported-style triangle: a single-sided wall.
  const triangles = new Float32Array([-2, 0, 2, -2, 3, 2, -5, 0, 2.5]);
  return { def, triangles };
}

export function scenarioWorld() {
  const map = scenarioMap();
  const active = activeProps(map.def, 7);
  return { map, active, world: createCollisionWorld(map, active) };
}

function movers(map: LoadedMap): MoveParams[] {
  return [
    moveParams('hunter', null, false),
    moveParams('prop', getProp(map, 'radio'), false),
    moveParams('prop', getProp(map, 'table'), false),
    moveParams('prop', getProp(map, 'globe'), false),
    { collider: { radius: 0.12, height: 0.24 }, walkSpeed: 4.8, sprintSpeed: 6.7, jumpSpeed: 7.6, frozen: false },
    moveParams('prop', null, true),
  ];
}

export interface ScenarioResult {
  /** Hash of every position and velocity bit of every step. */
  hash: string;
  steps: number;
  final: Vec3[];
  /** Lowest height reached and furthest distance from the centre, to check nothing escaped. */
  minY: number;
  maxAbs: number;
  rayHash: string;
}

export function runScenario(steps = 2400): ScenarioResult {
  const { map, world } = scenarioWorld();
  const rng = createRng(20261228);
  const f64 = new Float64Array(1);
  const u32 = new Uint32Array(f64.buffer);
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  const mix = (v: number) => {
    f64[0] = v;
    h1 = Math.imul(h1 ^ u32[0]!, 0x01000193);
    h2 = Math.imul(h2 ^ u32[1]!, 0x85ebca6b) ^ (h2 >>> 13);
  };

  const final: Vec3[] = [];
  let minY = Infinity, maxAbs = 0;
  movers(map).forEach((params, who) => {
    const state: MoveState = { pos: [-6 + who * 2.5, 0.5, -3], vel: [0, 0, 0], grounded: false };
    const cmd: InputCmd = { seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0 };
    for (let i = 0; i < steps; i++) {
      if (i % 24 === 0) {
        cmd.mx = Math.round(rng() * 2 - 1);
        cmd.mz = rng() < 0.75 ? 1 : Math.round(rng() * 2 - 1);
        cmd.buttons = (rng() < 0.3 ? 1 : 0) | (rng() < 0.5 ? 2 : 0) | (rng() < 0.1 ? 4 : 0);
      }
      cmd.yaw += (rng() - 0.5) * 0.3;
      cmd.seq = i;
      world.step(state, cmd, params);
      for (const v of state.pos) mix(v);
      for (const v of state.vel) mix(v);
      mix(state.grounded ? 1 : 0);
      minY = Math.min(minY, state.pos[1]);
      maxAbs = Math.max(maxAbs, Math.abs(state.pos[0]), Math.abs(state.pos[2]));
    }
    final.push([...state.pos]);
  });

  let r1 = 0x811c9dc5;
  const sc: [number, number] = [0, 0];
  for (let i = 0; i < 400; i++) {
    const origin: Vec3 = [rng() * 20 - 10, 0.3 + rng() * 3, rng() * 20 - 10];
    const a = rng() * 6.283, y = rng() * 1.2 - 0.9;
    const l = Math.sqrt(1 + y * y);
    sinCos(a, sc);
    const hit = world.raycast(origin, [sc[1] / l, y / l, sc[0] / l], 60);
    for (const v of hit ? [hit.distance, ...hit.point, ...hit.normal, hit.propIndex] : [-1]) {
      f64[0] = v;
      r1 = Math.imul(r1 ^ u32[0]!, 0x01000193);
      r1 = Math.imul(r1 ^ u32[1]!, 0x01000193);
    }
  }
  world.dispose();

  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return { hash: hex(h1) + hex(h2), steps, final, minY, maxAbs, rayHash: hex(r1) };
}
