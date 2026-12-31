/**
 * Statues and grave goods of the Sunken Tomb. No free scan of any exists, so
 * they are sculpted here by formula (see sculpt.ts) and painted from Poly
 * Haven's scans of stone, plaster and wood. Nobody real is shown.
 *
 * Each is written to the asset cache as a GLB, which the kit then places like
 * any other model. All look along +Z.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, Logger, type NodeIO } from '@gltf-transform/core';
import { CACHE, texture } from './fetch.ts';
import type { V3 } from './kit.ts';
import { clamp, type Dab, fbm, hull, join, lerp, meet, noise, painted, pick, type Rgb, roundBox, scan, type Sdf, smooth, type View } from './sculpt.ts';

type Scans = Record<'stone' | 'plaster' | 'grain', Awaited<ReturnType<typeof scan>>>;
interface Skin { color: Rgb; metal?: number; rough?: number; height?: number }
interface Model {
  min: V3; max: V3; cell: number; triangles: number; error: number; side: number;
  sdf: Sdf;
  /** What is painted at a spot of one of the four pictures; null is bare. */
  paint: (view: View, a: number, b: number) => Skin | null;
  bare: 'stone' | 'plaster' | 'grain';
  tint: Rgb;
  /** Share of the paint that has worn off. */
  worn: number;
}

const GOLD: Skin = { color: [0.86, 0.62, 0.26], metal: 0.85, rough: 0.34 }, BLUE: Skin = { color: [0.1, 0.24, 0.42], rough: 0.5 }, RED: Skin = { color: [0.5, 0.16, 0.1], rough: 0.6 };
const BLACK: Skin = { color: [0.045, 0.04, 0.04], rough: 0.38 }, WHITE: Skin = { color: [0.84, 0.78, 0.66], rough: 0.7 }, GREEN: Skin = { color: [0.16, 0.36, 0.28], rough: 0.55 };

const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const k = Math.hypot(x / rx, y / ry, z / rz);
  return (k - 1) * Math.min(rx, ry, rz);
};
/** A stick with round ends, thicker at one of them if asked. */
const limb = (x: number, y: number, z: number, a: V3, b: V3, ra: number, rb = ra): number => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], p = [x - a[0], y - a[1], z - a[2]];
  const t = clamp((p[0]! * d[0]! + p[1]! * d[1]! + p[2]! * d[2]!) / (d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2));
  return Math.hypot(p[0]! - d[0]! * t, p[1]! - d[1]! * t, p[2]! - d[2]! * t) - lerp(ra, rb, t);
};
/** Radius at a height, along straight lines between the points given. */
const profile = (line: [number, number][], y: number): number => {
  for (let i = 1; i < line.length; i++) if (y <= line[i]![0]) {
    const [y0, r0] = line[i - 1]!, [y1, r1] = line[i]!;
    return lerp(r0, r1, smooth(0, 1, (y - y0) / (y1 - y0)));
  }
  return line[line.length - 1]![1];
};
const lathe = (line: [number, number][]): Sdf => (x, y, z) => Math.max((Math.hypot(x, z) - profile(line, y)) * 0.8, line[0]![0] - y, y - line[line.length - 1]![0]);

/** A head with the striped headcloth of a king, its chin at the origin, one unit high. */
const head = (x: number, y: number, z: number): number => {
  const w = Math.abs(x);
  let d = ball(x, y - 0.42, z - 0.05, 0.3, 0.44, 0.34);
  d = join(d, ball(x, y - 0.12, z - 0.16, 0.16, 0.15, 0.17), 0.12);
  // Brow, nose, lips, eyes, ears, beard.
  d = join(d, ball(x, y - 0.56, z - 0.31, 0.2, 0.035, 0.06), 0.06);
  d = join(d, limb(x, y, z, [0, 0.54, 0.35], [0, 0.34, 0.45], 0.03, 0.05), 0.04);
  d = join(d, ball(x, y - 0.21, z - 0.35, 0.1, 0.035, 0.05), 0.02);
  d = join(d, ball(w - 0.12, y - 0.47, z - 0.33, 0.062, 0.03, 0.04), 0.01);
  d = join(d, ball(w - 0.32, y - 0.42, z - 0.02, 0.05, 0.12, 0.08), 0.02);
  d = Math.min(d, limb(x, y, z, [0, 0.04, 0.24], [0, -0.28, 0.27], 0.045, 0.06));
  // The cloth: over the brow, wide at the ears, two flaps in front.
  const cap = Math.max(ball(x, y - 0.5, z + 0.04, 0.37, 0.45, 0.42), 0.6 - y + Math.max(0, -z) * 0.4 - Math.max(0, w - 0.26) * 6);
  d = Math.min(d, cap);
  const wing = Math.max(Math.abs(w - lerp(0.42, 0.36, smooth(0.6, 0, y))) - lerp(0.05, 0.17, smooth(0.75, 0.05, y)), Math.abs(z + 0.02) - 0.13, y - 0.78, -0.02 - y);
  d = join(d, wing, 0.05);
  d = join(d, roundBox(w - 0.24, y + 0.18, z - 0.14, 0.11, 0.24, 0.06, 0.04), 0.06);
  d = Math.min(d, limb(x, y, z, [0, 0.74, 0.34], [0, 0.95, 0.4], 0.035, 0.05));
  return d;
};
const stripes = (v: number, wide: number): Skin => (Math.floor(v / wide) % 2 ? GOLD : BLUE);

/** Lying on its back it would be a coffin; it stands. */
const coffinLine: [number, number][] = [[0, 0.2], [0.14, 0.23], [0.5, 0.2], [0.95, 0.27], [1.3, 0.35], [1.44, 0.34], [1.53, 0.24], [1.62, 0.23], [1.76, 0.235], [1.86, 0.17], [1.92, 0.05]];

const MODELS = {
  /** A mummy's case, upright on its foot. */
  coffin: {
    min: [-0.42, -0.04, -0.3], max: [0.42, 1.98, 0.42], cell: 0.016, triangles: 7000, error: 0.004, side: 1024, bare: 'grain', tint: [1, 0.86, 0.66], worn: 0.18,
    sdf: (x, y, z) => {
      const half = profile(coffinLine, y);
      let d = Math.max((Math.hypot(x, (z - 0.02) * (half / Math.max(0.12, half * 0.72))) - half) * 0.72, -y, y - 1.92);
      d = join(d, roundBox(x, y - 0.09, z - 0.08, 0.17, 0.09, 0.2, 0.05), 0.08);
      d = join(d, head(x / 0.36, (y - 1.5) / 0.36, (z - 0.09) / 0.36) * 0.36, 0.02);
      // Crossed arms.
      for (const s of [-1, 1]) d = join(d, limb(x, y, z, [s * 0.29, 1.2, 0.12], [-s * 0.08, 1.27, 0.27], 0.05, 0.04), 0.03);
      return d;
    },
    paint: (view, a, b) => {
      if (view === 'top') return GOLD;
      const w = Math.abs(a);
      if (b > 1.5) return view === 'side' && w < 0.1 && b < 1.71 ? (Math.abs(b - 1.67) < 0.008 && Math.abs(w - 0.043) < 0.024 ? BLACK : GOLD) : stripes(b, 0.028);
      if (b > 1.33) return stripes(b + w * 0.6, 0.028);
      if (b > 1.18 && b < 1.33 && view === 'side') return GOLD;
      if (b > 1.02) return [RED, GOLD, BLUE, GOLD, GREEN][Math.floor((b + w * w) * 38) % 5]!;
      if (view === 'side' && w < 0.055 && b > 0.16) return Math.abs(w - 0.048) < 0.006 ? BLACK : noise(a * 70, b * 60, 3) > 0.62 ? BLACK : WHITE;
      if (b < 0.16) return BLACK;
      return Math.abs(((b * 5.2) % 1) - 0.5) < 0.09 ? GOLD : [BLUE, RED, GREEN][Math.floor(b * 26 + w * 9) % 3]!;
    },
  },
  /** A guardian on a gilded shrine. */
  jackal: {
    min: [-0.24, -0.03, -0.52], max: [0.24, 0.92, 0.56], cell: 0.0125, triangles: 5500, error: 0.004, side: 1024, bare: 'grain', tint: [0.8, 0.7, 0.55], worn: 0.1,
    sdf: (x, y, z) => {
      const w = Math.abs(x);
      let d = roundBox(x, y - 0.14, z, 0.2, 0.14, 0.46, 0.012);
      d = Math.min(d, roundBox(x, y - 0.29, z, 0.22, 0.02, 0.48, 0.01));
      let j = limb(x, y, z, [0, 0.42, -0.26], [0, 0.47, 0.1], 0.1, 0.095);
      j = join(j, limb(x, y, z, [0, 0.48, 0.1], [0, 0.66, 0.17], 0.08, 0.06), 0.06);
      j = join(j, ball(x, y - 0.7, z - 0.2, 0.062, 0.06, 0.085), 0.04);
      j = join(j, limb(x, y, z, [0, 0.69, 0.25], [0, 0.665, 0.4], 0.04, 0.022), 0.03);
      j = join(j, limb(w, y, z, [0.036, 0.74, 0.17], [0.052, 0.88, 0.15], 0.026, 0.007), 0.015);
      j = join(j, ball(w - 0.09, y - 0.38, z + 0.24, 0.06, 0.09, 0.14), 0.04);
      j = join(j, limb(w, y, z, [0.065, 0.42, 0.12], [0.065, 0.335, 0.2], 0.035, 0.03), 0.03);
      j = join(j, limb(w, y, z, [0.065, 0.33, 0.16], [0.065, 0.328, 0.44], 0.026, 0.022), 0.02);
      j = join(j, limb(x, y, z, [0, 0.42, -0.36], [0, 0.33, -0.47], 0.025, 0.02), 0.03);
      return Math.min(d, j);
    },
    paint: (view, a, b) => {
      if (view === 'top') return Math.abs(b) > 0.45 || Math.abs(a) > 0.13 ? GOLD : BLACK;
      if (b > 0.31) return b > 0.79 && view === 'side' ? GOLD : Math.abs(b - 0.555) < 0.016 ? GOLD : BLACK;
      if (b > 0.27 || b < 0.03) return GOLD;
      return Math.abs(((a * 12) % 1 + 1) % 1 - 0.5) < 0.28 && b > 0.07 && b < 0.23 ? BLUE : GOLD;
    },
  },
  /** A jar whose lid is a head. */
  jar: {
    min: [-0.16, -0.02, -0.16], max: [0.16, 0.54, 0.17], cell: 0.008, triangles: 3600, error: 0.003, side: 512, bare: 'plaster', tint: [1.25, 1.12, 0.92], worn: 0.3,
    sdf: (x, y, z) => Math.min(lathe([[0, 0.085], [0.03, 0.092], [0.2, 0.128], [0.29, 0.132], [0.33, 0.11], [0.345, 0.1]])(x, y, z), head(x / 0.19, (y - 0.345) / 0.19, (z + 0.005) / 0.19) * 0.19 + 0.001),
    paint: (view, a, b) => {
      const w = Math.abs(a);
      if (b > 0.345) return view === 'side' && w < 0.05 && b < 0.45 ? (Math.abs(b - 0.434) < 0.004 && Math.abs(w - 0.023) < 0.012 ? BLACK : null) : stripes(b, 0.014);
      if (view === 'side' && w < 0.045 && b > 0.06 && b < 0.27) return w > 0.041 || noise(a * 120, b * 90, 5) > 0.6 ? BLACK : null;
      return Math.abs(b - 0.32) < 0.008 ? BLUE : null;
    },
  },
  /** The same with a jackal's head. */
  jackalJar: {
    min: [-0.16, -0.02, -0.16], max: [0.16, 0.58, 0.22], cell: 0.008, triangles: 3400, error: 0.003, side: 512, bare: 'plaster', tint: [1.25, 1.12, 0.92], worn: 0.3,
    sdf: (x, y, z) => {
      const w = Math.abs(x);
      let h = join(ball(x, y - 0.39, z, 0.085, 0.075, 0.08), ball(x, y - 0.44, z - 0.02, 0.05, 0.05, 0.065), 0.03);
      h = join(h, limb(x, y, z, [0, 0.435, 0.05], [0, 0.42, 0.16], 0.032, 0.019), 0.02);
      h = join(h, limb(w, y, z, [0.034, 0.47, 0.0], [0.045, 0.55, -0.01], 0.02, 0.006), 0.012);
      return Math.min(lathe([[0, 0.085], [0.03, 0.092], [0.2, 0.128], [0.29, 0.132], [0.33, 0.11], [0.345, 0.1]])(x, y, z), h);
    },
    paint: (view, a, b) => {
      const w = Math.abs(a);
      if (b > 0.4) return BLACK;
      if (b > 0.345) return stripes(b, 0.014);
      if (view === 'side' && w < 0.045 && b > 0.06 && b < 0.27) return w > 0.041 || noise(a * 120, b * 90, 9) > 0.6 ? BLACK : null;
      return Math.abs(b - 0.32) < 0.008 ? BLUE : null;
    },
  },
  /** One of the little servants buried with their master. */
  servant: {
    min: [-0.13, -0.02, -0.1], max: [0.13, 0.48, 0.13], cell: 0.0066, triangles: 3200, error: 0.003, side: 512, bare: 'plaster', tint: [0.4, 0.95, 1.0], worn: 0.5,
    sdf: (x, y, z) => {
      const s = 0.25, half = profile(coffinLine, y / s) * s;
      let d = Math.max((Math.hypot(x, z * 1.3) - half) * 0.7, -y, y - 0.46);
      d = join(d, roundBox(x, y - 0.02, z - 0.02, 0.05, 0.02, 0.05, 0.01), 0.02);
      d = join(d, head(x / 0.1, (y - 0.365) / 0.1, (z - 0.012) / 0.1) * 0.1, 0.006);
      for (const k of [-1, 1]) d = join(d, limb(x, y, z, [k * 0.072, 0.3, 0.02], [-k * 0.02, 0.315, 0.066], 0.013, 0.011), 0.008);
      return d;
    },
    paint: (view, a, b) => (view === 'top' ? null : b > 0.36 && !(view === 'side' && Math.abs(a) < 0.028 && b < 0.42) ? BLACK : view === 'side' && b < 0.27 && b > 0.04 && Math.abs(((b * 32) % 1) - 0.5) < 0.42 && noise(a * 190, b * 110, 2) > 0.62 ? BLACK : null),
  },
  /** A king's bust, gilded, on a block. */
  bust: {
    min: [-0.3, -0.02, -0.22], max: [0.3, 0.76, 0.28], cell: 0.01, triangles: 6500, error: 0.003, side: 1024, bare: 'grain', tint: [0.9, 0.7, 0.45], worn: 0.03,
    sdf: (x, y, z) => {
      let d = roundBox(x, y - 0.05, z, 0.2, 0.05, 0.14, 0.01);
      const chest = Math.max(ball(x, y - 0.2, z, 0.26, 0.17, 0.14), 0.09 - y);
      d = Math.min(d, join(chest, limb(x, y, z, [0, 0.3, 0], [0, 0.4, 0.02], 0.07), 0.05));
      return join(d, head(x / 0.38, (y - 0.36) / 0.38, (z - 0.01) / 0.38) * 0.38, 0.015);
    },
    paint: (view, a, b) => {
      const w = Math.abs(a);
      if (b < 0.1) return BLACK;
      if (view === 'top') return GOLD;
      if (b < 0.3 && view === 'side') return [GOLD, BLUE, GOLD, RED, GOLD, GREEN][Math.floor((b + w * w * 1.4) * 42) % 6]!;
      if (view === 'side' && w < 0.108 && b < 0.59 && b > 0.36) return (Math.abs(b - 0.539) < 0.009 && Math.abs(w - 0.046) < 0.028) || (Math.abs(b - 0.576) < 0.005 && Math.abs(w - 0.048) < 0.034) ? BLUE : GOLD;
      return stripes(b, 0.022);
    },
  },
  scarab: {
    min: [-0.2, -0.02, -0.26], max: [0.2, 0.22, 0.27], cell: 0.0085, triangles: 3000, error: 0.003, side: 512, bare: 'plaster', tint: [0.24, 0.5, 0.62], worn: 1,
    sdf: (x, y, z) => {
      const w = Math.abs(x);
      let d = roundBox(x, y - 0.025, z, 0.16, 0.025, 0.21, 0.02);
      let s = Math.max(ball(x, y - 0.05, z + 0.05, 0.145, 0.14, 0.17), 0.04 - y);
      s = Math.min(s, Math.max(ball(x, y - 0.05, z - 0.1, 0.12, 0.105, 0.075), 0.04 - y), Math.max(ball(x, y - 0.06, z - 0.18, 0.07, 0.055, 0.055), 0.03 - y));
      s = Math.max(s, -(Math.hypot(w, z - 0.055) > 0.2 ? 1 : Math.max(w - 0.004, z - 0.05, 0.14 - y)));
      for (const [z0, z1] of [[0.12, 0.2], [0, 0.03], [-0.1, -0.17]] as const) s = Math.min(s, limb(w, y, z, [0.1, 0.07, z0], [0.165, 0.055, z1], 0.017, 0.012));
      d = Math.min(d, s);
      return d;
    },
    paint: () => null,
  },
  /** A stand for bread and beer. */
  offering: {
    min: [-0.38, -0.02, -0.38], max: [0.38, 0.86, 0.38], cell: 0.015, triangles: 3000, error: 0.004, side: 512, bare: 'stone', tint: [0.86, 0.8, 0.7], worn: 0.6,
    sdf: (x, y, z) => {
      let d = lathe([[0, 0.2], [0.06, 0.19], [0.14, 0.12], [0.4, 0.085], [0.68, 0.12], [0.74, 0.16]])(x, y, z);
      d = Math.min(d, Math.max(Math.hypot(x, z) - 0.35, Math.abs(y - 0.77) - 0.045));
      return Math.max(d, -Math.max(Math.hypot(x, z) - 0.31, 0.8 - y));
    },
    paint: (view, a, b) => (view === 'top' ? null : b > 0.72 ? (Math.floor((a + 1) * 22) % 2 ? BLUE : RED) : Math.abs(((b * 7) % 1) - 0.5) < 0.12 ? RED : null),
  },
  /** A small needle of stone. */
  obelisk: {
    min: [-0.24, -0.02, -0.24], max: [0.24, 1.42, 0.24], cell: 0.016, triangles: 1800, error: 0.004, side: 512, bare: 'stone', tint: [0.62, 0.5, 0.46], worn: 0.3,
    sdf: (x, y, z) => {
      const h = lerp(0.15, 0.1, y / 1.25), w = Math.max(Math.abs(x), Math.abs(z));
      return Math.min(roundBox(x, y - 0.07, z, 0.2, 0.07, 0.2, 0.01), Math.max((w - Math.min(h, (1.38 - y) * 0.75)) * 0.8, -y));
    },
    paint: (view, a, b) => (b > 1.24 ? GOLD : view !== 'top' && Math.abs(a) < 0.06 && b > 0.2 && b < 1.18 && noise(a * 42, b * 34, 1) > 0.58 ? { color: [0.2, 0.15, 0.13], height: -6 } : null),
  },
  /** The stone chest that the whole tomb is for, its lid pushed aside. */
  sarcophagus: {
    min: [-0.86, -0.04, -1.56], max: [1.02, 1.58, 1.56], cell: 0.034, triangles: 9000, error: 0.006, side: 1024, bare: 'stone', tint: [0.66, 0.6, 0.55], worn: 0.35,
    sdf: (x, y, z) => {
      let d = roundBox(x, y - 0.5, z, 0.7, 0.5, 1.42, 0.03);
      d = Math.min(d, roundBox(x, y - 0.06, z, 0.78, 0.07, 1.5, 0.02), roundBox(x, y - 0.93, z, 0.74, 0.05, 1.46, 0.02));
      d = Math.max(d, -roundBox(x, y - 0.8, z, 0.52, 0.62, 1.22, 0.05));
      // The lid lies askew: a slab with a sleeper carved on it.
      const c = Math.cos(0.09), s = Math.sin(0.09), lx = (x - 0.12) * c - z * s, lz = z * c + (x - 0.12) * s, ly = y - 0.985;
      let l = roundBox(lx, ly - 0.07, lz, 0.74, 0.075, 1.46, 0.03);
      const half = profile(coffinLine, (1.28 - lz) / 1.36) * 1.42;
      const man = Math.max((Math.hypot(lx, (ly - 0.1) * 1.35) - half) * 0.7, Math.abs(lz) - 1.32);
      l = join(l, man, 0.04);
      l = join(l, head(lx / 0.46, (-lz - 0.74) / 0.46, (ly - 0.16) / 0.46) * 0.46, 0.02);
      return Math.min(d, l);
    },
    paint: (view, a, b) => {
      if (view === 'top') return Math.hypot(a - 0.1, b * 0.45) < 0.56 && b < -0.66 && Math.abs(a - 0.1) < 0.4 ? (Math.abs(a - 0.12) < 0.13 && b > -1.05 ? GOLD : stripes(b, 0.04)) : Math.abs(a - 0.1) < 0.36 ? [GOLD, BLUE, GOLD, RED][Math.floor((b + 4) * 7) % 4]! : null;
      const len = view === 'side' ? 0.6 : 1.3;
      if (b > 0.2 && b < 0.82 && Math.abs(a) < len) return Math.abs(((a * 7) % 1 + 1) % 1 - 0.5) > 0.46 ? { color: [0.1, 0.2, 0.32], height: -4 } : noise(a * 24, b * 26, 7) > 0.6 ? { color: [0.17, 0.13, 0.11], height: -7 } : null;
      return b > 0.88 && b < 1 ? BLUE : null;
    },
  },
  /** A king on his throne, cut from the cliff and long weathered. */
  colossus: {
    min: [-1.3, -0.05, -1.25], max: [1.3, 4.95, 1.75], cell: 0.05, triangles: 10000, error: 0.004, side: 1024, bare: 'stone', tint: [0.9, 0.9, 0.86], worn: 1,
    sdf: (x, y, z) => {
      const w = Math.abs(x);
      let d = roundBox(x, y - 0.75, z + 0.3, 1.02, 0.75, 0.82, 0.05);
      d = Math.min(d, roundBox(x, y - 1.3, z + 0.98, 1.0, 1.3, 0.22, 0.05), roundBox(x, y - 0.09, z - 0.3, 1.1, 0.09, 1.35, 0.03));
      // Lap, shins and feet.
      let m = limb(w, y, z, [0.4, 1.68, -0.4], [0.42, 1.62, 0.78], 0.36, 0.3);
      m = join(m, limb(w, y, z, [0.42, 1.5, 0.86], [0.42, 0.3, 0.84], 0.27, 0.2), 0.12);
      m = join(m, roundBox(w - 0.42, y - 0.28, z - 1.12, 0.18, 0.12, 0.36, 0.08), 0.1);
      m = join(m, roundBox(x, y - 1.72, z - 0.15, 0.62, 0.2, 0.68, 0.12), 0.1);
      // Body, shoulders and arms down to the knees.
      m = join(m, meet(ball(x, y - 2.55, z + 0.42, 0.78, 1.05, 0.46), y - 3.35, 0.2), 0.12);
      m = join(m, limb(w, y, z, [0.55, 3.12, -0.42], [0.84, 3.02, -0.42], 0.27, 0.25), 0.15);
      m = join(m, limb(w, y, z, [0.9, 2.95, -0.42], [0.86, 2.12, -0.32], 0.22, 0.19), 0.1);
      m = join(m, limb(w, y, z, [0.86, 2.12, -0.32], [0.46, 2.0, 0.62], 0.19, 0.13), 0.08);
      m = join(m, limb(x, y, z, [0, 3.2, -0.36], [0, 3.55, -0.32], 0.26), 0.12);
      m = join(m, head(x / 1.28, (y - 3.46) / 1.28, (z + 0.34) / 1.28) * 1.28, 0.05);
      d = join(d, m, 0.05);
      // Four thousand years of sand and wind.
      return d + 0.07 * (fbm(x * 1.3 + 3, y * 1.3, z * 1.3, 4) - 0.42) + 0.03 * (Math.abs(Math.sin(y * 5.3 + noise(x, z) * 2)) - 0.5) * smooth(0.4, 0.7, noise(x * 0.8, y * 0.8, z * 0.8 + 9));
    },
    paint: () => null,
  },
} satisfies Record<string, Model>;

export type SculptKey = keyof typeof MODELS;

function dab(m: Model, scans: Scans): (view: View, a: number, b: number) => Dab {
  const s = scans[m.bare], big = Math.max(...[0, 1, 2].map((i) => m.max[i]! - m.min[i]!)), tile = big > 2.5 ? 2.4 : big > 1.2 ? 1.3 : 0.6, k = 1 / big;
  return (view, a, b) => {
    const off = view === 'side' ? 0 : view === 'top' ? 0.31 : view === 'front' ? 0.57 : 0.83;
    const g = m.bare === 'grain' ? pick(s, b / tile + off, a / tile) : pick(s, a / tile + off, b / tile), grain = (g.color[0] + g.color[1] + g.color[2]) / 3;
    const blotch = fbm(a * k * 9 + off * 40, b * k * 9, big, 5), stain = lerp(0.72, 1.08, fbm(a * k * 5 + off * 9, b * k * 3, 4, 4));
    const bare = g.color.map((v, i) => clamp(v * m.tint[i]! * stain)) as Rgb, on = m.paint(view, a, b);
    if (!on) return { color: bare, rough: clamp(g.rough * 0.95), metal: 0, height: 0, normal: [g.normal[0] * 0.8, g.normal[1] * 0.8] };
    const gone = smooth(0.0, 0.03, blotch * 0.85 + (grain - 0.4) * 0.25 - (0.78 - m.worn * 0.55)), dust = 0.3 * smooth(0.4, 0.7, fbm(a * k * 14, b * k * 14 + 9, off, 3)) + (view === 'top' ? 0.12 : 0);
    const color = on.color.map((v, i) => lerp(lerp(v * lerp(0.86, 1.05, grain * 2), [0.62, 0.5, 0.35][i]!, dust), bare[i]!, gone)) as Rgb;
    return { color, rough: lerp(lerp(on.rough ?? 0.6, 0.9, dust), 0.92, gone), metal: (on.metal ?? 0) * (1 - gone) * (1 - dust), height: (on.height ?? 0.4) * (1 - gone), normal: [g.normal[0] * lerp(0.2, 0.8, gone), g.normal[1] * lerp(0.2, 0.8, gone)] };
  };
}

/** Bakes one of them and says where it is. */
export async function sculpted(io: NodeIO, key: SculptKey): Promise<string> {
  const here = fileURLToPath(new URL('.', import.meta.url)), m: Model = MODELS[key];
  // Only what this one is made of decides whether it has to be made again.
  const shared = readFileSync(path(here, 'tomb_models.ts'), 'utf8').replace(/const MODELS = \{[\s\S]*?\n\} satisfies/, '');
  const recipe = createHash('sha256').update(shared).update(JSON.stringify(m)).update(String(m.sdf)).update(String(m.paint)).update(readFileSync(path(here, 'sculpt.ts'))).digest('hex').slice(0, 10);
  const dir = path(CACHE, 'tomb'), file = path(dir, `${key}-${recipe}.glb`);
  // Asked for even when the cache has the model, so the record of sources is complete.
  const sets = [await texture('sandstone_cracks'), await texture('clay_plaster'), await texture('weathered_planks')] as const;
  if (existsSync(file)) return file;
  console.log(`  sculpting ${key}`);
  const doc = new Document();
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  doc.createBuffer();
  doc.getRoot().setDefaultScene(doc.createScene(key));
  const scans: Scans = { stone: await scan(sets[0]), plaster: await scan(sets[1]), grain: await scan(sets[2]) };
  const h = await hull(m.sdf, m.min, m.max, m.cell, m.triangles, m.error);
  await painted(doc, `tomb_${key}`, h, m.min, m.max, m.side, dab(m, scans));
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, await io.writeBinary(doc));
  return file;
}
export const SCULPTS = Object.keys(MODELS) as SculptKey[];
