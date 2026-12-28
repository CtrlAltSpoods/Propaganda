import type { ActiveProp, LoadedMap } from '../types.ts';
import type { CollisionWorld } from './contract.ts';
import { buildSoup } from './soup.ts';
import { World } from './world.ts';

export type { CollisionWorld } from './contract.ts';

/**
 * Builds collision for a map plus the props present this round.
 *
 * Solid map pieces and imported triangles collide as drawn. Each active prop
 * collides, and is hit by rays, as its `size` box turned by its yaw; a ray hit
 * reports the prop's index in MapDef.props. Players are not part of the world.
 */
export function createCollisionWorld(map: LoadedMap, active: readonly ActiveProp[]): CollisionWorld {
  return new World(buildSoup(map, active));
}
