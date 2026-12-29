/**
 * Which lamps of a realistic map are lit. A map may have a lamp in every room,
 * far more than can be drawn at once, so a fixed number of lights is handed to
 * the lamps that matter most to the camera, and the nearest of those cast shadows.
 */
import type { Vec3 } from '../../shared/types.ts';

export interface LampSpot {
  pos: Vec3;
  color: number;
  /** Candela. */
  intensity: number;
  /** Metres; 0 for no limit. */
  range: number;
  /** The probe zone the lamp hangs in, or -1. */
  zone: number;
  /** How deep a fire's light dips as it burns, 0 to 1. Left out for a lamp that burns steadily. */
  flicker?: number;
}

/**
 * Hands `slots.length` lights to lamps. `slots` holds the lamp each light has
 * now (-1 for none) and the result has the same shape. The first `shadows`
 * lights are the ones that cast shadows, so the nearest lamps are steered
 * there. A lamp keeps its light until another is clearly more deserving, so
 * walking along a border does not make lights flicker between lamps.
 */
export function assignLamps(lamps: readonly LampSpot[], cam: Vec3, zone: number, slots: readonly number[], shadows: number): number[] {
  const n = Math.min(slots.length, lamps.length);
  const held = new Set(slots.filter((i) => i >= 0 && i < lamps.length));
  const score = lamps.map((l, i) => {
    let d = Math.hypot(l.pos[0] - cam[0], l.pos[1] - cam[1], l.pos[2] - cam[2]);
    // A lamp whose light cannot reach the camera's surroundings matters less, and one in another room less again.
    if (l.range > 0) d += Math.max(0, d - l.range);
    if (zone >= 0 && l.zone >= 0 && l.zone !== zone) d = d * 1.5 + 2;
    return held.has(i) ? d * 0.85 - 0.5 : d;
  });
  const order = lamps.map((_, i) => i).sort((a, b) => score[a]! - score[b]! || a - b);
  const chosen = new Set(order.slice(0, n));
  const out = slots.map((i) => (chosen.has(i) ? i : -1));
  // A lamp held twice keeps only its first light.
  const seen = new Set<number>();
  out.forEach((i, s) => {
    if (i < 0) return;
    if (seen.has(i)) out[s] = -1;
    seen.add(i);
  });
  const fresh = order.slice(0, n).filter((i) => !seen.has(i));
  for (let s = 0; s < out.length && fresh.length; s++) if (out[s]! < 0) out[s] = fresh.shift()!;

  // The shadow lights should hold the nearest lamps; trade places only for a clear gain.
  const k = Math.min(shadows, n);
  for (let s = 0; s < k; s++) {
    let best = -1;
    for (let t = k; t < out.length; t++) {
      if (out[t]! < 0) continue;
      if (best < 0 || score[out[t]!]! < score[out[best]!]!) best = t;
    }
    if (best < 0) break;
    const mine = out[s]! < 0 ? Infinity : score[out[s]!]!;
    if (score[out[best]!]! < mine * 0.75 - 0.5) [out[s], out[best]] = [out[best]!, out[s]!];
  }
  return out;
}
