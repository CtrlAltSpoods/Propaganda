import type { CollisionWorld } from '../../shared/physics/index.ts';
import type { LoadedMap } from '../../shared/types.ts';
import type { BotBrain, NavGrid } from '../contracts.ts';

export function buildNav(_world: CollisionWorld, map: LoadedMap): NavGrid {
  return { path: () => null, randomPoint: () => map.def.spawns.props[0]?.pos ?? [0, 0, 0] };
}

/** Placeholder: a bot that stands still. */
export function createBot(_seed: number): BotBrain {
  let seq = 0;
  return { think: () => ({ cmd: { seq: ++seq, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0 }, actions: [] }) };
}
