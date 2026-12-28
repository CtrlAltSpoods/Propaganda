/** Physics interface. CONTRACT FILE. Implemented in ./index.ts. */
import type { Collider, InputCmd, MoveParams, MoveState, RayHit, Vec3 } from '../types.ts';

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
  dispose(): void;
}
