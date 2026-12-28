import type { CollisionWorld } from './contract.ts';
import type { ActiveProp, LoadedMap } from '../types.ts';

export type { CollisionWorld } from './contract.ts';

/** Builds collision for a map plus the props present this round. */
export function createCollisionWorld(_map: LoadedMap, _active: readonly ActiveProp[]): CollisionWorld {
  throw new Error('Physics is not built yet');
}
