/** Where a place in the world falls on the screen, or at which edge to point to it. */
import type { Vec3 } from '../../shared/types.ts';

export interface View {
  pos: Vec3;
  yaw: number;
  pitch: number;
  /** Upright field of view in degrees. */
  fov: number;
  /** Width over height. */
  aspect: number;
  /** Width in pixels, so that a marker at the edge of a narrow screen keeps clear of it. */
  width?: number;
  /** Height in pixels. On a low screen, a phone held sideways, markers at the edge keep clear of the controls. */
  height?: number;
}

export interface Spot {
  /** 0 - 1 from the left and from the top. */
  x: number;
  y: number;
  /** Null when it is in view. Otherwise the way to it from the middle of the screen, in degrees clockwise from straight up. */
  turn: number | null;
}

/** The share of the screen, from the middle outwards, that markers keep to. The clock is above and the controls below. */
const REACH_X = 0.86, REACH_Y = 0.6;
/** Room for a marker and its arrow, in pixels from the side of the screen to its middle. */
const MARGIN = 42;
/** What counts as a low screen, and how far down markers go there: above the buttons at the sides, above the card in the middle. */
const LOW = 520, LOW_SIDE = 0.02, LOW_MIDDLE = 0.3;

export function project(v: View, at: Vec3): Spot {
  const reachX = Math.min(REACH_X, 1 - (2 * MARGIN) / (v.width ?? Infinity));
  const dx = at[0] - v.pos[0], dy = at[1] - v.pos[1], dz = at[2] - v.pos[2];
  const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = Math.sin(v.pitch), cp = Math.cos(v.pitch);
  const right = dx * cy - dz * sy;
  const ahead = -dx * sy * cp + dy * sp - dz * cy * cp;
  const up = dx * sy * sp + dy * cp + dz * cy * sp;
  const tan = Math.tan((v.fov * Math.PI) / 360);
  if (ahead > 0.05) {
    const x = right / (ahead * tan * v.aspect), y = up / (ahead * tan);
    if (Math.abs(x) <= reachX && Math.abs(y) <= REACH_Y) return { x: (1 + x) / 2, y: (1 - y) / 2, turn: null };
  }
  // Out of view: from the middle towards it, as far as the edge allows. Straight behind is shown below.
  let ex = right / v.aspect, ey = up;
  if (ahead <= 0.05) ey = -Math.abs(ey) - 0.2 * Math.abs(ahead);
  if (Math.hypot(ex, ey) < 1e-6) ey = -1;
  const k = Math.min(reachX / Math.max(1e-9, Math.abs(ex)), REACH_Y / Math.max(1e-9, Math.abs(ey)));
  ex *= k;
  ey *= k;
  const turn = (Math.atan2(ex * v.aspect, ey) * 180) / Math.PI;
  if ((v.height ?? LOW) < LOW) ey = Math.max(ey, -(Math.abs(ex) > 0.5 ? LOW_SIDE : LOW_MIDDLE));
  return { x: (1 + ex) / 2, y: (1 - ey) / 2, turn };
}
