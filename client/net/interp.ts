/** Snapshot buffer: draws other players smoothly, a little in the past. */
import type { PlayerSnap } from '../../shared/protocol.ts';
import type { Vec3 } from '../../shared/types.ts';

interface Sample {
  t: number;
  s: PlayerSnap;
}

const KEEP_MS = 1000;
/** How far past the newest snapshot a player may be carried on. */
const MAX_EXTRAPOLATE_MS = 100;
/** A jump this long between snapshots is a respawn, not movement. */
const TELEPORT = 5;

const TAU = Math.PI * 2;

export function lerpAngle(a: number, b: number, k: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return a + d * k;
}

function mix(a: Vec3, b: Vec3, k: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function far(a: Vec3, b: Vec3): boolean {
  const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
  return x * x + y * y + z * z > TELEPORT * TELEPORT;
}

export class InterpBuffer {
  private tracks = new Map<string, Sample[]>();

  clear(): void {
    this.tracks.clear();
  }

  /** Adds one snapshot. Players missing from it are forgotten. */
  push(t: number, players: readonly PlayerSnap[]): void {
    const seen = new Set<string>();
    for (const s of players) {
      seen.add(s.id);
      let track = this.tracks.get(s.id);
      if (!track) this.tracks.set(s.id, (track = []));
      const last = track[track.length - 1];
      if (last && t <= last.t) continue;
      track.push({ t, s });
      while (track.length > 2 && track[0]!.t < t - KEEP_MS) track.shift();
    }
    for (const id of this.tracks.keys()) if (!seen.has(id)) this.tracks.delete(id);
  }

  /** Everyone as they were at time `t`. */
  sample(t: number): PlayerSnap[] {
    const out: PlayerSnap[] = [];
    for (const track of this.tracks.values()) out.push(sampleTrack(track, t));
    return out;
  }

  one(id: string, t: number): PlayerSnap | null {
    const track = this.tracks.get(id);
    return track ? sampleTrack(track, t) : null;
  }
}

function sampleTrack(track: Sample[], t: number): PlayerSnap {
  const first = track[0]!;
  if (track.length === 1 || t <= first.t) return first.s;
  let i = track.length - 1;
  while (i > 0 && track[i]!.t > t) i--;
  const a = track[i]!;
  const b = track[i + 1];
  if (b) {
    if (far(a.s.p, b.s.p)) return a.s;
    const k = (t - a.t) / (b.t - a.t);
    return { ...a.s, p: mix(a.s.p, b.s.p, k), yaw: lerpAngle(a.s.yaw, b.s.yaw, k), pitch: a.s.pitch + (b.s.pitch - a.s.pitch) * k };
  }
  // Past the newest snapshot: carry on briefly along the last movement, then hold.
  const prev = track[i - 1]!;
  const span = a.t - prev.t;
  if (span <= 0 || span > 250 || far(prev.s.p, a.s.p)) return a.s;
  const k = Math.min(t - a.t, MAX_EXTRAPOLATE_MS) / span;
  return { ...a.s, p: mix(prev.s.p, a.s.p, 1 + k) };
}
