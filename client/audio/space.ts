/**
 * Works out what the listener's surroundings should sound like by measuring
 * them with rays. Nothing here depends on how a map was made or drawn, so
 * imported and built-in maps, realistic or not, are treated alike.
 */
import { createRng } from '../../shared/rng.ts';
import type { CollisionWorld } from '../../shared/physics/contract.ts';
import type { MapDef, Vec3, Weather } from '../../shared/types.ts';
import type { Samples } from './dsp.ts';

export type Probe = Pick<CollisionWorld, 'raycast'>;

export interface Space {
  /** 0 = open sky, 1 = fully indoors. */
  enclosure: number;
  /** Typical distance to the surroundings, metres. */
  size: number;
  /** Share of horizontal directions with a wall within reach. */
  walls: number;
}

/** Used until something has been measured. */
export const UNKNOWN_SPACE: Space = { enclosure: 0.4, size: 9, walls: 0.6 };

export const PROBE_RANGE = 60;

const D = Math.SQRT1_2;
/** The first UPWARD directions look for a ceiling, the rest for walls. */
const UPWARD = 5;
export const PROBE_DIRS: readonly Vec3[] = [
  [0, 1, 0], [D, D, 0], [-D, D, 0], [0, D, D], [0, D, -D],
  [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [D, 0, D], [-D, 0, D], [D, 0, -D], [-D, 0, -D],
];

/** Distances in the order of PROBE_DIRS; Infinity where a ray hit nothing. */
export function describeSpace(distances: readonly number[]): Space {
  const hits = distances.filter(Number.isFinite);
  const share = (d: readonly number[]) => d.filter(Number.isFinite).length / d.length;
  return {
    enclosure: share(distances.slice(0, UPWARD)),
    size: hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : PROBE_RANGE,
    walls: share(distances.slice(UPWARD)),
  };
}

const smooth = (x: number, lo: number, hi: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** How much of each reverb to mix in, and of each background sound. */
export function mixFor(s: Space) {
  const big = smooth(s.size, 4, 14);
  return {
    room: 0.5 * s.enclosure * (1 - big),
    hall: 0.6 * s.enclosure * big,
    street: 0.2 * (1 - s.enclosure) * s.walls,
    wind: (1 - s.enclosure) * (1 - 0.4 * s.walls),
    hum: s.enclosure,
  };
}

/**
 * How loud a map's weather makes the wind and the rain, as multiples of a calm
 * day's wind out of doors. Indoors both are heard through the walls.
 */
export function weatherMix(weather: Weather | undefined, s: Space): { wind: number; rain: number } {
  if (!weather) return { wind: 0, rain: 0 };
  const open = 1 - s.enclosure;
  const heard = 0.22 + 0.78 * open;
  const blow = Math.min(1, Math.hypot(...(weather.wind ?? [0, 0])) / 20);
  return {
    // Falling snow is quiet; it is the wind that howls.
    wind: heard * (4.5 * blow + (weather.kind === 'snow' ? 0.5 * weather.amount : 0)),
    rain: weather.kind === 'rain' ? heard * 3.2 * Math.sqrt(weather.amount) : 0,
  };
}

/** 0 = in plain view, 1 = behind solid scenery. Props do not count: players hide among them. */
export function occlusion(probe: Probe, ear: Vec3, source: Vec3): number {
  let blocked = 0;
  for (const lift of [0.5, 1.6]) {
    const d: Vec3 = [source[0] - ear[0], source[1] + lift - ear[1], source[2] - ear[2]];
    const len = Math.hypot(...d);
    if (len < 1.5) return 0;
    const reach = len - 0.6;
    const hit = probe.raycast(ear, [d[0] / len, d[1] / len, d[2] / len], reach);
    if (hit && hit.propIndex === -1 && hit.distance < reach) blocked += 0.5;
  }
  return blocked;
}

/** Important sounds carry further on maps larger than the built-in ones, up to twice as far. */
export function carryScale(bounds: MapDef['bounds']): number {
  const extent = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]);
  return Math.min(2, Math.max(1, Math.sqrt(extent / 65) || 1));
}

export type Reverb = 'room' | 'hall' | 'street';

/** One channel of a made-up echo of each kind of place. */
export function impulse(kind: Reverb, channel: number, rate: number): Samples {
  const { seconds, decay, dull } = {
    room: { seconds: 0.45, decay: 0.09, dull: 0.45 },
    hall: { seconds: 1.9, decay: 0.42, dull: 0.7 },
    street: { seconds: 0.9, decay: 0.2, dull: 0.8 },
  }[kind];
  const rng = createRng(90 + channel * 17 + kind.length);
  const out: Samples = new Float32Array(Math.round(seconds * rate));
  let low = 0;
  let energy = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    // Out of doors the echo arrives late and in separate slaps.
    const density = kind === 'street' ? (t < 0.05 ? 0 : rng() < 0.02 ? 6 : 0.25) : 1;
    // Echoes lose their treble as they die away.
    const keep = Math.min(0.97, dull + t * 0.25);
    low = low * keep + (rng() * 2 - 1) * density * (1 - keep);
    const x = low * Math.exp(-t / decay) * Math.min(1, (out.length - i) / (0.05 * rate));
    out[i] = x;
    energy += x * x;
  }
  const k = 1 / Math.sqrt(energy);
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

/** Soft background loops: air moving outside, or the hush of a building. */
export function background(kind: 'wind' | 'hum' | 'rain', channel: number, rate: number): Samples {
  const seconds = 9;
  const seam = rate;
  const length = seconds * rate;
  const rng = createRng(40 + channel * 11 + kind.length + (kind === 'rain' ? 5 : 0));
  const raw = new Float32Array(length + seam);
  let a = 0;
  let b = 0;
  let drift = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / rate;
    const gust = kind === 'wind' ? 0.55 + 0.3 * Math.sin(t * 0.7 + channel) + 0.15 * Math.sin(t * 1.9) : 1;
    // Rain is a hiss, far brighter than moving air, and a little uneven.
    const k = kind === 'wind' ? 0.02 + 0.05 * gust : kind === 'rain' ? 0.55 + 0.1 * Math.sin(t * 2.3 + channel) : 0.035;
    a += (rng() * 2 - 1 - a) * k;
    b += (a - b) * k * 2;
    // Rumble too low to hear would only use up headroom.
    drift += (b - drift) * 0.008;
    raw[i] = (b - drift) * gust;
  }
  const out: Samples = new Float32Array(length);
  let sum = 0;
  for (let i = 0; i < length; i++) {
    // Fade the end into what came before the start.
    const x = i < seam ? Math.sqrt(i / seam) * raw[i]! + Math.sqrt(1 - i / seam) * raw[length + i]! : raw[i]!;
    out[i] = x;
    sum += x * x;
  }
  const g = 0.02 / Math.sqrt(sum / length);
  for (let i = 0; i < length; i++) out[i]! *= g;
  return out;
}
