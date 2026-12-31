/** Physics interface. CONTRACT FILE. Implemented in ./index.ts. */
import type { Collider, InputCmd, MoveParams, MoveState, RayHit, Vec3 } from '../types.ts';
import type { Solid } from './soup.ts';

export type { Solid } from './soup.ts';

export interface CollisionWorld {
  /**
   * Advances one player by exactly STEP seconds, mutating `state`. Must be
   * deterministic: client prediction replays it and must match the server.
   */
  step(state: MoveState, cmd: InputCmd, params: MoveParams): void;
  /** Nearest hit on the map or its props. `dir` is normalised. */
  raycast(origin: Vec3, dir: Vec3, maxDistance: number): RayHit | null;
  /** True when a capsule standing at `pos` touches nothing (a small skin is allowed). */
  fits(pos: Vec3, collider: Collider): boolean;
  /** Nearest free spot close to `pos` for this collider, or null. */
  unstick(pos: Vec3, collider: Collider): Vec3 | null;
  /**
   * Boxes that are solid from now on, in place of any set before: disguises left standing, which players
   * must bump into as they bump into furniture. Rays pass through them, as they do through any player.
   * The server and the page must be given the same numbers, or prediction is corrected near the boxes.
   */
  setSolids?(solids: readonly Solid[]): void;
  dispose(): void;
}
