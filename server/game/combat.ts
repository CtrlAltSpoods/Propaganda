/** Position history and shot resolution. Pure: no sockets, no timers. */
import { PERSON, SHOT_RANGE } from '../../shared/constants.ts';
import { rayBox } from '../../shared/geometry.ts';
import type { Decoy, PropDef, RayHit, Vec3 } from '../../shared/types.ts';

export interface Pose {
  pos: Vec3;
  yaw: number;
  /** Disguise at that time, or null when shown as a person. */
  prop: PropDef | null;
}

interface Sample extends Pose {
  t: number;
}

const KEEP_MS = 1000;

function lerpAngle(a: number, b: number, k: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

/**
 * Where a player was, as other clients saw it. Samples are taken when
 * snapshots are sent and interpolated the way clients interpolate them.
 */
export class History {
  private samples: Sample[] = [];

  clear(): void {
    this.samples.length = 0;
  }

  push(t: number, pos: Vec3, yaw: number, prop: PropDef | null): void {
    this.samples.push({ t, pos: [pos[0], pos[1], pos[2]], yaw, prop });
    while (this.samples.length > 2 && this.samples[0]!.t < t - KEEP_MS) this.samples.shift();
  }

  at(t: number): Pose | null {
    const s = this.samples;
    if (s.length === 0) return null;
    if (t <= s[0]!.t) return s[0]!;
    for (let i = s.length - 1; i >= 0; i--) {
      const a = s[i]!;
      if (a.t > t) continue;
      const b = s[i + 1];
      if (!b) return a;
      const k = (t - a.t) / (b.t - a.t || 1);
      return {
        pos: [a.pos[0] + (b.pos[0] - a.pos[0]) * k, a.pos[1] + (b.pos[1] - a.pos[1]) * k, a.pos[2] + (b.pos[2] - a.pos[2]) * k],
        yaw: lerpAngle(a.yaw, b.yaw, k),
        prop: k < 0.5 ? a.prop : b.prop,
      };
    }
    return s[0]!;
  }
}

/** Hit box of a prop player who has not picked a disguise yet. */
export const PERSON_BOX: Vec3 = [PERSON.radius * 2, PERSON.height, PERSON.radius * 2];

export interface ShotTarget {
  id: string;
  pose: Pose;
}

export type ShotResult =
  | { hit: 'none' | 'world'; distance: number }
  | { hit: 'prop'; distance: number; propIndex: number }
  | { hit: 'decoy'; distance: number; decoy: Decoy }
  | { hit: 'player'; distance: number; id: string };

/**
 * The nearest thing along a shot. `targets` are the hiding players at the
 * time the shooter was looking at; `worldHit` is the map and its real props.
 */
export function resolveShot(
  origin: Vec3, dir: Vec3, worldHit: RayHit | null,
  decoys: readonly Decoy[], decoySize: (d: Decoy) => Vec3 | null, targets: readonly ShotTarget[],
): ShotResult {
  let best: ShotResult = { hit: 'none', distance: SHOT_RANGE };
  if (worldHit && worldHit.distance < best.distance) {
    best = worldHit.propIndex >= 0
      ? { hit: 'prop', distance: worldHit.distance, propIndex: worldHit.propIndex }
      : { hit: 'world', distance: worldHit.distance };
  }
  for (const decoy of decoys) {
    const size = decoySize(decoy);
    if (!size) continue;
    const d = rayBox(origin, dir, decoy.pos, decoy.yaw, size);
    if (d !== null && d < best.distance) best = { hit: 'decoy', distance: d, decoy };
  }
  for (const target of targets) {
    const { pos, yaw, prop } = target.pose;
    const d = rayBox(origin, dir, pos, prop ? yaw : 0, prop ? prop.size : PERSON_BOX);
    if (d !== null && d < best.distance) best = { hit: 'player', distance: d, id: target.id };
  }
  return best;
}
