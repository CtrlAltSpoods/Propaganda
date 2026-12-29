/** Camera maths. No DOM, so it can be tested in Node. */
import { forward } from '../../shared/geometry.ts';
import type { CollisionWorld } from '../../shared/physics/contract.ts';
import { CAMERA_MARGIN } from '../../shared/constants.ts';
import { Button, type Vec3 } from '../../shared/types.ts';

/** Radians turned per pixel of mouse movement at sensitivity 1. */
export const LOOK_SPEED = 0.0022;
export const FIRST_PERSON_PITCH = 1.5;
/** Third person: how far down and up the camera may look. */
export const ORBIT_PITCH: readonly [number, number] = [-1.35, 1.0];
export const ORBIT_DISTANCE: readonly [number, number] = [1.4, 6];
/** Gap kept between the camera and whatever is behind it. */
const WALL_GAP = 0.25;
const MIN_DISTANCE = 0.25;

const TAU = Math.PI * 2;

export interface Look {
  yaw: number;
  pitch: number;
}

/** Turns the view by a mouse movement. Yaw grows counter-clockwise; pitch up is positive. */
export function applyLook(
  look: Look, dx: number, dy: number, sensitivity: number, invertY: boolean, limits: readonly [number, number],
): Look {
  const k = LOOK_SPEED * sensitivity;
  let yaw = (look.yaw - dx * k) % TAU;
  if (yaw > Math.PI) yaw -= TAU;
  else if (yaw < -Math.PI) yaw += TAU;
  const pitch = look.pitch + (invertY ? dy : -dy) * k;
  return { yaw, pitch: Math.min(limits[1], Math.max(limits[0], pitch)) };
}

/**
 * Where a camera circling `target` sits: `distance` behind it along the view,
 * pulled in so nothing solid is between the two.
 */
export function orbitCamera(world: CollisionWorld | null, target: Vec3, look: Look, distance: number): Vec3 {
  const f = forward(look.yaw, look.pitch);
  const back: Vec3 = [-f[0], -f[1], -f[2]];
  let d = distance;
  const hit = world?.raycast(target, back, distance + WALL_GAP);
  if (hit) d = Math.max(MIN_DISTANCE, Math.min(distance, hit.distance - WALL_GAP));
  return [target[0] + back[0] * d, target[1] + back[1] * d, target[2] + back[2] * d];
}

/** A spectator's free camera. */
export interface Flight {
  pos: Vec3;
  vel: Vec3;
}

const FLY_SPEED = 7;
const FLY_FAST = 17;

/** One frame of flight: forwards is wherever the camera looks, and nothing is in its way. */
export function flyStep(
  f: Flight, look: Look, move: { mx: number; mz: number; buttons: number }, dt: number, bounds: { min: Vec3; max: Vec3 },
): Flight {
  const ahead = forward(look.yaw, look.pitch);
  const lift = (move.buttons & Button.Jump ? 1 : 0) - (move.buttons & Button.Crouch ? 1 : 0);
  const want: Vec3 = [
    ahead[0] * move.mz + Math.cos(look.yaw) * move.mx,
    ahead[1] * move.mz + lift,
    ahead[2] * move.mz - Math.sin(look.yaw) * move.mx,
  ];
  const speed = (move.buttons & Button.Sprint ? FLY_FAST : FLY_SPEED) / Math.max(1, Math.hypot(...want));
  // A little weight, so the camera glides and does not jerk.
  const k = 1 - Math.exp(-dt * 10);
  const vel = f.vel.map((v, i) => v + (want[i]! * speed - v) * k) as Vec3;
  const pos = f.pos.map((p, i) =>
    Math.min(bounds.max[i]! + CAMERA_MARGIN, Math.max(bounds.min[i]! - CAMERA_MARGIN, p + vel[i]! * dt))) as Vec3;
  return { pos, vel };
}

/**
 * Start of the aiming ray for a third-person camera: the point on the view
 * line level with the player, so things between camera and player are skipped.
 */
export function aimOrigin(camera: Vec3, look: Look, target: Vec3): { origin: Vec3; dir: Vec3 } {
  const dir = forward(look.yaw, look.pitch);
  const along = Math.max(
    0,
    (target[0] - camera[0]) * dir[0] + (target[1] - camera[1]) * dir[1] + (target[2] - camera[2]) * dir[2],
  );
  return { origin: [camera[0] + dir[0] * along, camera[1] + dir[1] * along, camera[2] + dir[2] * along], dir };
}
