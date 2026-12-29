/**
 * Shapes for the Breaker's Yard that the kit does not have: weathered boxes,
 * girders, pipes, curved plating, steel stairs and railings. Everything drawn
 * carries a colour at each corner that multiplies its scan, which is how large
 * surfaces get their dirt, rust and paint. Solid shapes go to the kit.
 */
import type { Material } from '@gltf-transform/core';
import type { Builder, V3 } from './kit.ts';

export type { V3 };

export type Surf =
  | 'mud' | 'sand' | 'concrete' | 'antifoul' | 'topside' | 'white' | 'rust' | 'deck' | 'crane'
  | 'box' | 'iron' | 'planks' | 'steel' | 'rope' | 'glass' | 'lit' | 'puddle' | 'water' | 'hill' | 'letters';

/**
 * Which scan each surface is, how wide one repeat of it is in metres, and a
 * flat colour to stand in for it. `grey` takes the colour out of the scan, so
 * that one picture can be painted any colour.
 */
export const SURFACES: Record<Surf, { scan: string; tile: number; flat: V3; tint?: V3; roughness?: number; metal?: number; alpha?: number; grey?: true; glow?: V3 }> = {
  mud: { scan: 'brown_mud_rocks_01', tile: 3.2, flat: [0.2, 0.17, 0.13] },
  sand: { scan: 'coast_sand_05', tile: 3.5, flat: [0.2, 0.18, 0.15] },
  concrete: { scan: 'concrete_floor_damaged_01', tile: 4, flat: [0.35, 0.33, 0.3] },
  antifoul: { scan: 'rusty_metal_05', tile: 3, flat: [0.35, 0.12, 0.07] },
  topside: { scan: 'rusty_metal_04', tile: 3, flat: [0.5, 0.5, 0.5], grey: true },
  white: { scan: 'rusty_metal_02', tile: 2.6, flat: [0.7, 0.7, 0.7], grey: true },
  rust: { scan: 'rust_coarse_01', tile: 2.2, flat: [0.3, 0.17, 0.1] },
  deck: { scan: 'metal_plate', tile: 1.5, flat: [0.2, 0.19, 0.17] },
  crane: { scan: 'rusty_metal_03', tile: 2.4, flat: [0.6, 0.38, 0.06] },
  box: { scan: 'container_side', tile: 2.2, flat: [0.7, 0.7, 0.7], grey: true },
  iron: { scan: 'worn_corrugated_iron', tile: 2.6, flat: [0.45, 0.42, 0.4] },
  planks: { scan: 'weathered_planks', tile: 1.6, flat: [0.3, 0.24, 0.18] },
  steel: { scan: '', tile: 1, flat: [0.09, 0.09, 0.095], roughness: 0.55, metal: 0.6 },
  rope: { scan: '', tile: 1, flat: [0.07, 0.06, 0.05], roughness: 0.9 },
  glass: { scan: '', tile: 1, flat: [0.62, 0.72, 0.72], roughness: 0.05, alpha: 0.12 },
  lit: { scan: '', tile: 1, flat: [1, 0.9, 0.7], roughness: 0.5, glow: [1, 0.78, 0.45] },
  puddle: { scan: '', tile: 1, flat: [0.028, 0.024, 0.018], roughness: 0.07 },
  water: { scan: '', tile: 9, flat: [0.022, 0.032, 0.03], roughness: 0.12 },
  letters: { scan: '', tile: 1, flat: [1, 1, 1], roughness: 0.8 },
  hill: { scan: '', tile: 1, flat: [0.09, 0.1, 0.075], roughness: 1 },
};

// ---- numbers
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const u = clamp(t); return u * u * (3 - 2 * u); };
/** The same number from 0 to 1 for the same whole numbers, on every computer. */
export function hash(a: number, b = 0, c = 0): number {
  let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise from 0 to 1 over a plane. */
export function noise(x: number, y: number, seed = 0): number {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j);
  return mix(mix(hash(i, j, seed), hash(i + 1, j, seed), u), mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u), v);
}
export function dice(seed: number): () => number {
  let n = 0;
  return () => hash(seed, n++, 77);
}

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The colour a corner multiplies its scan by, from 0 to 1 each. */
export type Shade = (p: V3, n: V3) => V3;

/** Dirt: uneven all over, darker towards the ground. */
export const dirt = (tint: V3 = [1, 1, 1], seed = 0): Shade => (p) => {
  const n = 0.72 + 0.28 * noise((p[0] + p[2] * 0.7) * 0.6, p[1] * 0.45 + p[2] * 0.3, seed);
  const low = p[1] < 0.5 ? mix(0.62, 1, clamp(p[1] / 0.5)) : 1;
  return [tint[0] * n * low, tint[1] * n * low * 0.985, tint[2] * n * low * 0.96];
};

/** Paint of any colour over iron, coming away in patches and along the foot of whatever it is on. */
export const painted = (paint: V3, seed = 0, foot = -99, worn = 0.62): Shade => (p) => {
  const patch = clamp((noise(p[0] * 0.9 + p[2] * 0.9, p[1] * 0.8, seed) - worn) * 4), r = clamp(patch + clamp(1 - (p[1] - foot) / 0.5) * 0.5);
  const k = (0.7 + 0.3 * noise(p[0] * 0.5, p[1] + p[2] * 0.5, seed + 1)) * 1.4;
  return [mix(paint[0], 0.26, r) * k, mix(paint[1], 0.12, r) * k, mix(paint[2], 0.06, r) * k];
};

export interface Area {  min: V3; max: V3 }
export interface Zone extends Area { id: string; indoor: boolean }
export interface YardLamp { id: string; pos: V3; color: V3; candela: number; range: number }
export interface Rect { a0: number; a1: number; b0: number; b1: number }

/** What is left of a rectangle after holes are cut in it, as rectangles. */
export function cut(whole: Rect, holes: readonly Rect[]): Rect[] {
  let left = [whole];
  for (const h of holes) {
    left = left.flatMap((r) => {
      const a0 = Math.max(r.a0, h.a0), a1 = Math.min(r.a1, h.a1), b0 = Math.max(r.b0, h.b0), b1 = Math.min(r.b1, h.b1);
      if (a1 - a0 < 1e-6 || b1 - b0 < 1e-6) return [r];
      return [
        { a0: r.a0, a1: a0, b0: r.b0, b1: r.b1 }, { a0: a1, a1: r.a1, b0: r.b0, b1: r.b1 },
        { a0, a1, b0: r.b0, b1: b0 }, { a0, a1, b0: b1, b1: r.b1 },
      ].filter((q) => q.a1 - q.a0 > 1e-6 && q.b1 - q.b0 > 1e-6);
    });
  }
  return left;
}

interface Geometry { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[]; surf: Surf }

export interface BoxStyle { shade?: Shade; turn?: boolean; cell?: number }
export interface LoftStyle {
  /** Turns the surface to face the other way. */
  flip?: boolean;
  /** One colour for a whole cell, on top of `shade`. */
  plate?: (i: number, j: number) => V3 | null;
  shade?: Shade;
  /** Metres along the two directions, for the scan. */
  uv?: (i: number, j: number) => [number, number];
}

export class Yard {
  readonly zones: Zone[] = [];
  readonly lamps: YardLamp[] = [];
  readonly solids: Area[] = [];
  readonly flights: { name: string; rise: number; run: number }[] = [];
  private readonly batches = new Map<string, Geometry>();

  constructor(readonly b: Builder, private readonly material: (id: Surf) => Material) {}

  private batch(group: string, surf: Surf): Geometry {
    const key = `${group}_${surf}`;
    let g = this.batches.get(key);
    if (!g) this.batches.set(key, (g = { pos: [], nor: [], uv: [], col: [], idx: [], surf }));
    return g;
  }

  private corner(g: Geometry, p: V3, n: V3, u: number, v: number, c: V3): number {
    const at = g.pos.length / 3;
    g.pos.push(...p);
    g.nor.push(...n);
    g.uv.push(u, v);
    g.col.push(clamp(c[0]), clamp(c[1]), clamp(c[2]));
    return at;
  }

  // ---------------------------------------------------------------- drawn

  /** A flat sheet from `o` along `u` and `v` (u x v faces the viewer), split into pieces no longer than `cell`. */
  sheet(group: string, surf: Surf, o: V3, u: V3, v: V3, st: BoxStyle = {}): void {
    const g = this.batch(group, surf), tile = SURFACES[surf].tile, shade = st.shade ?? dirt();
    const lu = Math.hypot(...u), lv = Math.hypot(...v), n = unit(cross(u, v)), uu = unit(u), vv = unit(v);
    const nu = Math.max(1, Math.ceil(lu / (st.cell ?? 2.5) - 1e-6)), nv = Math.max(1, Math.ceil(lv / (st.cell ?? 2.5) - 1e-6));
    const first = g.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const p = add(add(o, u, i / nu), v, j / nv), s = dot(p, uu) / tile, t = -dot(p, vv) / tile;
        this.corner(g, p, n, st.turn ? t : s, st.turn ? s : t, shade(p, n));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i, d = a + nu + 1;
        g.idx.push(a, a + 1, d + 1, a, d + 1, d);
      }
    }
  }

  box(group: string, surf: Surf, min: V3, max: V3, st: BoxStyle = {}): void {
    const [x0, y0, z0] = min, [x1, y1, z1] = max, X = x1 - x0, Y = y1 - y0, Z = z1 - z0;
    if (X < 1e-6 || Y < 1e-6 || Z < 1e-6) throw new Error(`An empty box in ${group}: ${min} to ${max}`);
    this.sheet(group, surf, [x1, y0, z1], [0, 0, -Z], [0, Y, 0], st);
    this.sheet(group, surf, [x0, y0, z0], [0, 0, Z], [0, Y, 0], st);
    this.sheet(group, surf, [x0, y1, z1], [X, 0, 0], [0, 0, -Z], st);
    if (y0 > 0.02) this.sheet(group, surf, [x0, y0, z0], [X, 0, 0], [0, 0, Z], st);
    this.sheet(group, surf, [x0, y0, z1], [X, 0, 0], [0, Y, 0], st);
    this.sheet(group, surf, [x1, y0, z0], [-X, 0, 0], [0, Y, 0], st);
  }

  /** A box that is solid too. */
  block(group: string, surf: Surf, min: V3, max: V3, st: BoxStyle = {}): void {
    this.box(group, surf, min, max, st);
    this.solid(min, max);
  }

  /** A bar from `p` to `q`, `w` wide and `h` high (as nearly upright as it can be). */
  beam(group: string, surf: Surf, p: V3, q: V3, w: number, h: number, shade: Shade = dirt()): void {
    const d = sub(q, p), dir = unit(d);
    const side = unit(Math.abs(dir[1]) > 0.98 ? cross([1, 0, 0], dir) : cross([0, 1, 0], dir)), up = cross(dir, side);
    const o = (a: number, b: number): V3 => add(add(p, side, (a * w) / 2), up, (b * h) / 2);
    const W: V3 = [side[0] * w, side[1] * w, side[2] * w], H: V3 = [up[0] * h, up[1] * h, up[2] * h];
    const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];
    const st: BoxStyle = { shade, cell: 4 };
    this.sheet(group, surf, o(1, -1), H, d, st);
    this.sheet(group, surf, o(-1, 1), neg(H), d, st);
    this.sheet(group, surf, o(1, 1), neg(W), d, st);
    this.sheet(group, surf, o(-1, -1), W, d, st);
    this.sheet(group, surf, add(o(-1, -1), d), W, H, st);
    this.sheet(group, surf, o(1, -1), neg(W), H, st);
  }

  /** A round pipe or rope through a list of points, with closed ends. */
  tube(group: string, surf: Surf, points: readonly V3[], r: number | ((i: number) => number), sides = 8, shade: Shade = dirt()): void {
    const g = this.batch(group, surf), tile = SURFACES[surf].tile;
    const rad = typeof r === 'number' ? () => r : r;
    let along = 0, before = -1, ref: V3 | null = null;
    points.forEach((p, i) => {
      const prev = points[Math.max(0, i - 1)]!, next = points[Math.min(points.length - 1, i + 1)]!;
      const dir = unit(sub(next, prev));
      // Each ring starts from the last one's side, so a bent pipe does not twist.
      let side: V3 = ref ? unit(add(ref, dir, -dot(ref, dir))) : unit(Math.abs(dir[1]) > 0.9 ? cross([1, 0, 0], dir) : cross([0, 1, 0], dir));
      ref = side;
      const up = cross(dir, side);
      if (i > 0) along += Math.hypot(...sub(p, prev));
      const first = g.pos.length / 3;
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, n = unit(add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], up, Math.sin(a)));
        const at = add(p, n, rad(i));
        this.corner(g, at, n, (a * rad(i)) / tile, along / tile, shade(at, n));
      }
      if (before >= 0) for (let k = 0; k < sides; k++) g.idx.push(before + k, before + k + 1, first + k + 1, before + k, first + k + 1, first + k);
      before = first;
      if ((i === 0 || i === points.length - 1) && rad(i) > 0.03) {
        const n: V3 = i === 0 ? [-dir[0], -dir[1], -dir[2]] : dir, mid = this.corner(g, p, n, 0, 0, shade(p, n)), rim: number[] = [];
        for (let k = 0; k <= sides; k++) {
          const a = (k / sides) * Math.PI * 2, c = Math.cos(a) * rad(i), s = Math.sin(a) * rad(i), at = add(add(p, side, c), up, s);
          rim.push(this.corner(g, at, n, c / tile, s / tile, shade(at, n)));
        }
        for (let k = 0; k < sides; k++) g.idx.push(...(i === 0 ? [mid, rim[k + 1]!, rim[k]!] : [mid, rim[k]!, rim[k + 1]!]));
      }
      side = up;
    });
  }

  /** A curved surface over a grid of points; cells for which `plate` gives null are left open. */
  loft(group: string, surf: Surf | ((i: number, j: number) => Surf), ni: number, nj: number, at: (i: number, j: number) => V3, st: LoftStyle = {}): void {
    const shade = st.shade ?? ((): V3 => [1, 1, 1]);
    const P: V3[][] = Array.from({ length: ni + 1 }, (_, i) => Array.from({ length: nj + 1 }, (__, j) => at(i, j)));
    // From the cells round a corner, so that points lying on each other do no harm: a corner without
    // a direction would draw black, and spoil the reflected light of the whole map.
    const N: V3[][] = P.map((row) => row.map((): V3 => [0, 0, 0]));
    for (let i = 0; i < ni; i++) {
      for (let j = 0; j < nj; j++) {
        const n = cross(sub(P[i + 1]![j + 1]!, P[i]![j]!), sub(P[i]![j + 1]!, P[i + 1]![j]!));
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) N[i + a]![j + b] = add(N[i + a]![j + b]!, n);
      }
    }
    const normal = (i: number, j: number): V3 => {
      const n = N[i]![j]!;
      if (Math.hypot(...n) < 1e-9) return [0, 1, 0];
      return unit(st.flip ? [-n[0], -n[1], -n[2]] : n);
    };
    for (let i = 0; i < ni; i++) {
      for (let j = 0; j < nj; j++) {
        const tone = st.plate ? st.plate(i, j) : ([1, 1, 1] as V3);
        if (!tone) continue;
        const s = typeof surf === 'function' ? surf(i, j) : surf, g = this.batch(group, s), tile = SURFACES[s].tile;
        const ids = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b]) => {
          const p = P[i + a]![j + b]!, n = normal(i + a, j + b), c = shade(p, n), [u, v] = st.uv ? st.uv(i + a, j + b) : [i + a, j + b];
          return this.corner(g, p, n, u / tile, v / tile, [c[0] * tone[0], c[1] * tone[1], c[2] * tone[2]]);
        });
        const [a, b, c, d] = ids as [number, number, number, number];
        // Cells squeezed to nothing at an end would only cost download.
        const flat = (x: V3, y: V3, z: V3) => Math.hypot(...cross(sub(y, x), sub(z, x))) < 1e-6;
        const tri = (x: number, y: number, z: number, p: V3, q: V3, r: V3) => { if (!flat(p, q, r)) g.idx.push(...(st.flip ? [x, z, y] : [x, y, z])); };
        const [pa, pb, pc, pd] = [P[i]![j]!, P[i + 1]![j]!, P[i + 1]![j + 1]!, P[i]![j + 1]!];
        tri(a, b, c, pa, pb, pc);
        tri(a, c, d, pa, pc, pd);
      }
    }
  }

  // ---------------------------------------------------------------- solid

  solid(min: V3, max: V3): void {
    if (max[0] - min[0] < 1e-6 || max[1] - min[1] < 1e-6 || max[2] - min[2] < 1e-6) throw new Error(`An empty solid: ${min} to ${max}`);
    this.solids.push({ min, max });
    this.b.col('Yard', min, max);
  }

  /** Corners in any order round the shape, bottom[i] under top[i]. */
  solidHex(bottom: V3[], top: V3[]): void {
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const p = add(bottom[i]!, top[i]!), q = add(bottom[(i + 1) % 4]!, top[(i + 1) % 4]!);
      area += p[0] * q[2] - q[0] * p[2];
    }
    if (area < 0) this.b.colWedge('Yard', bottom, top);
    else this.b.colWedge('Yard', [...bottom].reverse(), [...top].reverse());
  }

  /** A slanted solid slab whose top runs from `y0` at `a0` to `y1` at `a1` along an axis. */
  ramp(axis: 'x' | 'z', a0: number, a1: number, s0: number, s1: number, y0: number, y1: number, thick: number): void {
    const at = (a: number, s: number, y: number): V3 => (axis === 'x' ? [a, y, s] : [s, y, a]);
    this.solidHex([at(a0, s0, y0 - thick), at(a0, s1, y0 - thick), at(a1, s1, y1 - thick), at(a1, s0, y1 - thick)], [at(a0, s0, y0), at(a0, s1, y0), at(a1, s1, y1), at(a1, s0, y1)]);
  }

  // ---------------------------------------------------------------- both

  /** A pipe railing from `p` to `q`, both at foot height. */
  rail(group: string, p: V3, q: V3, surf: Surf = 'crane', height = 1.05): void {
    const d = sub(q, p), flat = Math.hypot(d[0], d[2]), n = Math.max(1, Math.round(flat / 1.3)), up = (v: V3, y: number): V3 => [v[0], v[1] + y, v[2]];
    this.tube(group, surf, [up(p, height), up(q, height)], 0.024, 6);
    this.tube(group, surf, [up(p, height * 0.52), up(q, height * 0.52)], 0.018, 5);
    for (let i = 0; i <= n; i++) {
      const at = add(p, d, i / n);
      this.tube(group, surf, [at, up(at, height)], 0.022, 5);
    }
    const s: V3 = [(-d[2] / flat) * 0.05, 0, (d[0] / flat) * 0.05], c = (v: V3, k: number, y: number): V3 => [v[0] + s[0] * k, v[1] + y, v[2] + s[2] * k];
    this.solidHex([c(p, -1, 0), c(p, 1, 0), c(q, 1, 0), c(q, -1, 0)], [c(p, -1, height), c(p, 1, height), c(q, 1, height), c(q, -1, height)]);
  }

  /** Open steel stairs climbing from `from` to `to` along an axis, `s0` to `s1` across. */
  stairs(group: string, name: string, axis: 'x' | 'z', from: number, to: number, s0: number, s1: number, lo: number, hi: number, rails: 'both' | 'low' | 'high' | 'none' = 'both'): void {
    const n = Math.round((hi - lo) / 0.2), rise = (hi - lo) / n, run = Math.abs(to - from), going = run / n, dir = Math.sign(to - from);
    const at = (a: number, s: number, y: number): V3 => (axis === 'x' ? [a, y, s] : [s, y, a]);
    this.flights.push({ name, rise: hi - lo, run });
    for (let i = 1; i <= n; i++) {
      const a0 = from + dir * (i - 1) * going, a1 = from + dir * i * going, y = lo + i * rise;
      const p = at(Math.min(a0, a1) - 0.01, s0 + 0.04, y - 0.045), q = at(Math.max(a0, a1) + 0.01, s1 - 0.04, y);
      this.box(group, 'deck', [Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2])], [Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2])], { shade: dirt([0.95, 0.9, 0.85]) });
    }
    for (const s of [s0 + 0.03, s1 - 0.03]) this.beam(group, 'crane', at(from, s, lo + 0.02), at(to, s, hi - 0.1), 0.06, 0.26);
    const r0 = from - (dir * going) / 2, r1 = to - (dir * going) / 2;
    this.ramp(axis, r0, r1, s0, s1, lo, hi, 0.3);
    const p = at(r1, s0, hi - 0.3), q = at(to, s1, hi);
    this.solid([Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2])], [Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2])]);
    if (rails === 'both' || rails === 'low') this.rail(group, at(from, s0 + 0.04, lo), at(to, s0 + 0.04, hi));
    if (rails === 'both' || rails === 'high') this.rail(group, at(from, s1 - 0.04, lo), at(to, s1 - 0.04, hi));
  }

  /** A gangway of boards on two girders, level or sloping, with railings. */
  gangway(group: string, axis: 'x' | 'z', a0: number, a1: number, s0: number, s1: number, y0: number, y1: number): void {
    const at = (a: number, s: number, y: number): V3 => (axis === 'x' ? [a, y, s] : [s, y, a]);
    const n = Math.max(2, Math.round((a1 - a0) / 0.24));
    for (let i = 0; i < n; i++) {
      const a = mix(a0, a1, (i + 0.5) / n), y = mix(y0, y1, (i + 0.5) / n), k = 0.7 + 0.3 * hash(i, n, 5), over = 0.05 * hash(i, n, 9);
      this.beam(group, 'planks', at(a, s0 - over, y - 0.025), at(a, s1 + over, y - 0.025), 0.225, 0.05, () => [k, k * 0.97, k * 0.93]);
    }
    for (const s of [s0 + 0.12, s1 - 0.12]) this.beam(group, 'crane', at(a0, s, y0 - 0.17), at(a1, s, y1 - 0.17), 0.1, 0.24);
    this.ramp(axis, a0, a1, s0, s1, y0, y1, 0.25);
    this.rail(group, at(a0, s0 + 0.04, y0), at(a1, s0 + 0.04, y1));
    this.rail(group, at(a0, s1 - 0.04, y0), at(a1, s1 - 0.04, y1));
  }

  /** A square lattice girder. */
  lattice(group: string, surf: Surf, p: V3, q: V3, w0: number, w1: number, bay: number, thick = 0.11): void {
    const d = sub(q, p), length = Math.hypot(...d), dir = unit(d);
    const side = unit(Math.abs(dir[1]) > 0.98 ? cross([1, 0, 0], dir) : cross([0, 1, 0], dir)), up = cross(dir, side);
    const n = Math.max(1, Math.round(length / bay));
    const at = (i: number, k: number): V3 => {
      const w = mix(w0, w1, i / n) / 2, [a, b] = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)[k % 4]!;
      return add(add(add(p, d, i / n), side, a * w), up, b * w);
    };
    for (let k = 0; k < 4; k++) {
      this.beam(group, surf, at(0, k), at(n, k), thick, thick);
      for (let i = 0; i < n; i++) this.beam(group, surf, at(i, i % 2 ? k : k + 1), at(i + 1, i % 2 ? k + 1 : k), thick * 0.55, thick * 0.55);
      this.beam(group, surf, at(n, k), at(n, k + 1), thick * 0.7, thick * 0.7);
    }
  }

  lamp(id: string, pos: V3, candela: number, range: number, color: V3 = [1, 0.74, 0.42]): void {
    this.lamps.push({ id, pos, color, candela, range });
  }

  zone(id: string, x: [number, number], y: [number, number], z: [number, number], indoor = false): void {
    this.zones.push({ id, indoor, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  /** Turns everything drawn into objects of the map. */
  flush(): number {
    const doc = this.b.doc, buffer = doc.getRoot().listBuffers()[0]!;
    let triangles = 0;
    for (const [name, g] of this.batches) {
      const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) =>
        doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      const prim = doc.createPrimitive().setMaterial(this.material(g.surf))
        .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)))
        .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv))).setAttribute('COLOR_0', acc('VEC3', new Float32Array(g.col)))
        .setIndices(acc('SCALAR', g.pos.length / 3 > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx)));
      this.b.scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
      triangles += g.idx.length / 3;
    }
    this.batches.clear();
    return triangles;
  }
}
