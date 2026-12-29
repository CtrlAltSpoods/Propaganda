/**
 * Shapes for the theme park. The hotel is made of upright boxes; rides are
 * beams, tubes, cones and bent sheets at every angle, so they get their own
 * small set of tools. Everything is joined by zone and material as it is made,
 * and every corner carries a colour: the tint of the paint, broken up by
 * weather and dirt, so one scan serves many painted things.
 */
import type { Document, Material, Node, Scene } from '@gltf-transform/core';
import { Matrix4, Vector3 } from 'three';
import { createRng } from '../../shared/rng.ts';
import type { V3 } from './kit.ts';

interface Batch { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }

/** A solid shape as players meet it, kept so that things can be placed clear of it. */
export interface Solid { zone: string; min: V3; max: V3; ring: [number, number][] }

/** An unlit corner: surfaces inside are darkened, because no lamp or probe knows about it. */
export interface Shade { min: V3; max: V3; dark: number }

export type Tint = V3 | ((p: V3) => V3);

export interface MaterialInfo {
  /** Metres the picture covers. */
  tile: number;
  /** The scan's boards lie across it, not up it. */
  across?: boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, t: number) => { const s = clamp01((t - a) / (b - a)); return s * s * (3 - 2 * s); };

function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0 to 1, about one bump a metre. */
export function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const l = (dy: number, dz: number) => lerp(hash(xi, yi + dy, zi + dz), hash(xi + 1, yi + dy, zi + dz), u);
  return lerp(lerp(l(0, 0), l(1, 0), v), lerp(l(0, 1), l(1, 1), v), w);
}

export class Mesher {
  private readonly batches = new Map<string, Batch>();
  private readonly cols = new Map<string, { pos: number[]; idx: number[] }>();
  readonly solids: Solid[] = [];
  readonly shades: Shade[] = [];
  readonly rng = createRng(1887);
  private m = new Matrix4();
  private zone = 'park';
  private readonly v = new Vector3();

  constructor(private readonly info: Record<string, MaterialInfo>) {}

  /** Runs `make` with the origin moved and turned, `yaw` anticlockwise from above. */
  at(x: number, y: number, z: number, yaw: number, make: () => void): void {
    this.within(new Matrix4().makeRotationY(yaw).setPosition(x, y, z), make);
  }

  within(matrix: Matrix4, make: () => void): void {
    const before = this.m;
    this.m = before.clone().multiply(matrix);
    make();
    this.m = before;
  }

  /** Everything made inside belongs to one object a material, so a zone behind the camera is not drawn. */
  inZone(zone: string, make: () => void): void {
    const before = this.zone;
    this.zone = zone;
    make();
    this.zone = before;
  }

  world(p: V3): V3 {
    return this.v.set(...p).applyMatrix4(this.m).toArray() as V3;
  }

  random(lo: number, hi: number): number {
    return lo + this.rng() * (hi - lo);
  }

  private batch(mat: string): Batch {
    if (!this.info[mat]) throw new Error(`Unknown surface ${mat}`);
    const key = `${this.zone}|${mat}`;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, (b = { pos: [], nor: [], uv: [], col: [], idx: [] }));
    return b;
  }

  private corner(b: Batch, p: V3, n: V3, uv: readonly [number, number], tint: Tint, alpha: number): void {
    const w = this.world(p);
    const d = new Vector3(...n).transformDirection(this.m);
    // The point of a cone has no direction of its own, and one without any would spoil the light of its whole surroundings.
    if (!(d.length() > 0.5)) d.set(0, 1, 0);
    const c = typeof tint === 'function' ? tint(p) : tint;
    // Weather: broad patches, finer ones, dirt splashed up from the ground, and grime beneath things.
    let k = 0.72 + 0.32 * noise(w[0] * 0.7, w[1] * 0.7, w[2] * 0.7) + 0.16 * noise(w[0] * 2.9, w[1] * 1.3, w[2] * 2.9);
    const low = smooth(0.9, 0, w[1]) * (0.35 + 0.3 * noise(w[0] * 1.7, 3, w[2] * 1.7));
    k *= 1 - low * 0.55;
    if (d.y < -0.5) k *= 0.7;
    for (const s of this.shades) {
      const inside = Math.min(w[0] - s.min[0], s.max[0] - w[0], w[1] - s.min[1], s.max[1] - w[1], w[2] - s.min[2], s.max[2] - w[2]);
      if (inside > -0.001) k *= s.dark;
    }
    b.pos.push(...w);
    b.nor.push(d.x, d.y, d.z);
    b.uv.push(uv[0], uv[1]);
    // Dirt is brown and a little green, not grey.
    b.col.push(c[0] * k, c[1] * k * (1 - low * 0.06), c[2] * k * (1 - low * 0.22), alpha);
  }

  /** A flat four-cornered face, anticlockwise from its front. The picture's height runs from a to d. */
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, o: { c?: Tint; uv?: [number, number][]; both?: boolean; shift?: [number, number] } = {}): void {
    const g = this.batch(mat), { tile, across } = this.info[mat]!;
    const A = new Vector3(...a), u = new Vector3(...b).sub(A), v = new Vector3(...d).sub(A);
    const n = new Vector3(...c).sub(A).cross(v).add(new Vector3().copy(u).cross(new Vector3(...c).sub(A))).normalize();
    const lu = u.length() / tile, lv = v.length() / tile;
    const [s, t] = o.shift ?? [this.rng(), this.rng()];
    const flat: [number, number][] = o.uv ?? [[s, t], [s + lu, t], [s + lu, t - lv], [s, t - lv]].map(([x, y]) => (across && !o.uv ? [y!, x!] : [x!, y!]));
    for (const side of o.both ? [1, -1] : [1]) {
      const at = g.pos.length / 3, N = [n.x * side, n.y * side, n.z * side] as V3;
      [a, b, c, d].forEach((p, i) => this.corner(g, p, N, flat[i]!, o.c ?? [1, 1, 1], 1));
      g.idx.push(...(side > 0 ? [at, at + 1, at + 2, at, at + 2, at + 3] : [at, at + 2, at + 1, at, at + 3, at + 2]));
    }
  }

  /** A box. The grain runs along `grain`, by default its longest side. */
  box(mat: string, min: V3, max: V3, o: { c?: Tint; grain?: 0 | 1 | 2; solid?: boolean; skip?: string; cut?: number } = {}): void {
    const size = max.map((v, i) => v - min[i]!) as V3;
    const grain = o.grain ?? (size.indexOf(Math.max(...size)) as 0 | 1 | 2);
    const at = (i: number, j: number, k: number): V3 => [i ? max[0] : min[0], j ? max[1] : min[1], k ? max[2] : min[2]];
    const shift: [number, number] = [this.rng(), this.rng()];
    // Each face starts at a corner from which its second side runs along the grain.
    const faces: [string, V3, V3, V3, V3, 0 | 1 | 2][] = [
      ['+x', at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(1, 1, 1), 1], ['-x', at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0), 1],
      ['+y', at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0), 2], ['-y', at(0, 0, 0), at(1, 0, 0), at(1, 0, 1), at(0, 0, 1), 2],
      ['+z', at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), 1], ['-z', at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0), 1],
    ];
    for (const [name, a, b, c, d, up] of faces) {
      if (o.skip?.includes(name)) continue;
      const normal = 'xyz'.indexOf(name[1]!);
      const turn = grain !== up && grain !== normal;
      const [p, q, r, s] = turn ? [b, c, d, a] : [a, b, c, d];
      this.split(mat, p!, q!, r!, s!, o.c, shift, o.cut ?? 1.6);
    }
    if (o.solid) this.solid(min, max);
  }

  /** Cuts a big face into squares, so that its weathering has somewhere to be. */
  private split(mat: string, a: V3, b: V3, c: V3, d: V3, tint: Tint | undefined, shift: [number, number], step: number): void {
    const { tile, across } = this.info[mat]!;
    const len = (p: V3, q: V3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const lu = len(a, b), lv = len(a, d);
    const nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step));
    const at = (s: number, t: number): V3 => [0, 1, 2].map((i) => lerp(lerp(a[i]!, b[i]!, s), lerp(d[i]!, c[i]!, s), t)) as V3;
    const uv = (s: number, t: number): [number, number] => {
      const x = shift[0] + (s * lu) / tile, y = shift[1] - (t * lv) / tile;
      return across ? [y, x] : [x, y];
    };
    this.sheet(mat, nu, nv, at, { ...(tint && { c: tint }), uv, flat: true });
  }

  /** A bent sheet: `f` gives the point for u and v from 0 to 1. Its front has u x v towards the viewer. */
  sheet(mat: string, nu: number, nv: number, f: (u: number, v: number) => V3, o: {
    c?: Tint | undefined; tint?: (u: number, v: number) => V3; alpha?: (u: number, v: number) => number;
    uv?: (u: number, v: number) => [number, number]; both?: boolean; flat?: boolean; keep?: (i: number, j: number) => boolean;
  } = {}): void {
    const g = this.batch(mat), { tile, across } = this.info[mat]!;
    const grid: V3[][] = [];
    for (let j = 0; j <= nv; j++) grid.push(Array.from({ length: nu + 1 }, (_, i) => f(i / nu, j / nv)));
    const dist = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const s0 = this.rng(), t0 = this.rng();
    // Lengths along the middle of the sheet keep the picture at its own scale.
    const mid = Math.floor(nv / 2), us = [0], vs = [0];
    for (let i = 1; i <= nu; i++) us.push(us[i - 1]! + Math.max(dist(grid[mid]![i]!, grid[mid]![i - 1]!), dist(grid[nv]![i]!, grid[nv]![i - 1]!)));
    for (let j = 1; j <= nv; j++) vs.push(vs[j - 1]! + dist(grid[j]![0]!, grid[j - 1]![0]!));
    const whole = nu > 2 && us[nu]! > 1e-4 && dist(grid[mid]![0]!, grid[mid]![nu]!) < 1e-4;
    // A closed ring must meet itself, so its picture repeats a whole number of times.
    const fit = whole ? Math.max(1, Math.round(us[nu]! / tile)) / us[nu]! : 1 / tile;
    for (const side of o.both ? [1, -1] : [1]) {
      const at = g.pos.length / 3;
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const l = whole && i === 0 ? grid[j]![nu - 1]! : grid[j]![Math.max(0, i - 1)]!, r = whole && i === nu ? grid[j]![1]! : grid[j]![Math.min(nu, i + 1)]!;
          let d = grid[Math.max(0, j - 1)]![i]!, u = grid[Math.min(nv, j + 1)]![i]!;
          const across0 = dist(l, r) < 1e-6;
          const lj = across0 ? grid[j === 0 ? 1 : j - 1] ?? null : null;
          const a = lj ? new Vector3(...lj[Math.min(nu, i + 1)]!).sub(new Vector3(...lj[Math.max(0, i - 1)]!)) : new Vector3(r[0] - l[0], r[1] - l[1], r[2] - l[2]);
          const n = a.cross(new Vector3(u[0] - d[0], u[1] - d[1], u[2] - d[2])).normalize().multiplyScalar(side);
          const s = s0 + us[i]! * fit, t = t0 - vs[j]! / tile;
          const uv = o.uv ? o.uv(i / nu, j / nv) : across ? [t, s] as [number, number] : [s, t] as [number, number];
          this.corner(g, grid[j]![i]!, n.toArray() as V3, uv, o.tint ? o.tint(i / nu, j / nv) : o.c ?? [1, 1, 1], o.alpha ? o.alpha(i / nu, j / nv) : 1);
        }
      }
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          if (o.keep && !o.keep(i, j)) continue;
          const p = at + j * (nu + 1) + i, q = p + 1, r = q + nu + 1, s = r - 1;
          for (const t of [[p, q, r], [p, r, s]]) {
            const [A, B, C] = t.map((k) => g.pos.slice(k! * 3, k! * 3 + 3) as V3);
            if (dist(A!, B!) < 1e-5 || dist(B!, C!) < 1e-5 || dist(A!, C!) < 1e-5) continue;
            g.idx.push(...(side > 0 ? t : [t[0]!, t[2]!, t[1]!]));
          }
        }
      }
    }
  }

  /** A squared timber or bar from a to b, `w` across and `h` deep. `up` is roughly the way its depth points. */
  beam(mat: string, a: V3, b: V3, w: number, h = w, o: { c?: Tint; up?: V3; solid?: boolean; ends?: boolean } = {}): void {
    const { tile, across } = this.info[mat]!;
    const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A), len = dir.length();
    if (len < 1e-4) return;
    dir.divideScalar(len);
    let up = new Vector3(...(o.up ?? [0, 1, 0]));
    if (Math.abs(up.dot(dir)) > 0.98) up = new Vector3(1, 0, 0);
    const side = dir.clone().cross(up).normalize();
    up = side.clone().cross(dir).normalize();
    const ring = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([s, t]) => side.clone().multiplyScalar((s * w) / 2).addScaledVector(up, (t * h) / 2));
    const p = (end: Vector3, i: number) => end.clone().add(ring[i % 4]!).toArray() as V3;
    const g = this.batch(mat), s0 = this.rng(), t0 = this.rng(), nv = Math.max(1, Math.round(len / 2));
    let run = s0;
    for (let i = 0; i < 4; i++) {
      // Seen end-on from b, the corners run anticlockwise, so the faces look outwards.
      const n = ring[i]!.clone().add(ring[(i + 1) % 4]!).normalize().toArray() as V3, width = (i % 2 ? h : w) / tile, at = g.pos.length / 3;
      for (let j = 0; j <= nv; j++) {
        const end = A.clone().lerp(B, j / nv), t = t0 - (len * j) / nv / tile;
        const uv = (s: number): [number, number] => (across ? [t, s] : [s, t]);
        this.corner(g, p(end, i), n, uv(run), o.c ?? [1, 1, 1], 1);
        this.corner(g, p(end, i + 1), n, uv(run + width), o.c ?? [1, 1, 1], 1);
      }
      for (let j = 0; j < nv; j++) {
        const k = at + j * 2;
        g.idx.push(k, k + 3, k + 1, k, k + 2, k + 3);
      }
      run += width;
    }
    if (o.ends !== false) {
      this.quad(mat, p(B, 3), p(B, 2), p(B, 1), p(B, 0), { ...(o.c && { c: o.c }) });
      this.quad(mat, p(A, 0), p(A, 1), p(A, 2), p(A, 3), { ...(o.c && { c: o.c }) });
    }
    if (o.solid) this.solidBeam(a, b, Math.max(w, h));
  }

  /** A round bar through the points. */
  tube(mat: string, points: readonly V3[], r: number | ((t: number) => number), sides = 6, o: { c?: Tint; closed?: boolean } = {}): void {
    const P = points.map((p) => new Vector3(...p)), n = P.length;
    if (o.closed) P.push(P[0]!.clone());
    const frames: { p: Vector3; a: Vector3; b: Vector3 }[] = [];
    let ref: Vector3 | null = null;
    P.forEach((p, i) => {
      const before = i === 0 ? (o.closed ? P[n - 1]! : p) : P[i - 1]!, after = i === P.length - 1 ? (o.closed ? P[1]! : p) : P[i + 1]!;
      const d = after.clone().sub(before).normalize();
      if (!ref) ref = Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
      const a = ref.clone().addScaledVector(d, -ref.dot(d)).normalize();
      ref = a;
      frames.push({ p, a, b: d.clone().cross(a) });
    });
    const last = frames.length - 1;
    this.sheet(mat, sides, last, (u, v) => {
      const f = frames[Math.round(v * last)]!, t = u * Math.PI * 2, rr = typeof r === 'number' ? r : r(v);
      return f.p.clone().addScaledVector(f.a, Math.cos(t) * rr).addScaledVector(f.b, Math.sin(t) * rr).toArray() as V3;
    }, { c: o.c });
  }

  /** A shape turned about the upright axis: `profile` is [radius, height] from bottom to top. */
  lathe(mat: string, profile: readonly [number, number][], sides: number, o: {
    c?: Tint; tint?: (u: number, v: number) => V3; from?: number; to?: number; both?: boolean; keep?: (i: number, j: number) => boolean; hard?: boolean;
  } = {}): void {
    const from = o.from ?? 0, to = o.to ?? Math.PI * 2;
    const part = (rows: readonly [number, number][], v0: number, v1: number) => this.sheet(mat, sides, rows.length - 1, (u, v) => {
      const [r, y] = rows[Math.round(v * (rows.length - 1))]!, a = from + (to - from) * u;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    }, {
      c: o.c, ...(o.tint && { tint: (u: number, v: number) => o.tint!(u, lerp(v0, v1, v)) }), ...(o.both && { both: true }), ...(o.keep && { keep: o.keep }),
    });
    if (o.hard) for (let i = 1; i < profile.length; i++) part([profile[i - 1]!, profile[i]!], (i - 1) / (profile.length - 1), i / (profile.length - 1));
    else part(profile, 0, 1);
  }

  /** A flat round plate looking up. */
  disc(mat: string, r: number, y: number, sides = 24, o: { c?: Tint; inner?: number; down?: boolean } = {}): void {
    const { tile } = this.info[mat]!, inner = o.inner ?? 0;
    const at = (u: number, v: number): V3 => {
      const a = u * Math.PI * 2, rr = lerp(r, inner, v);
      return [Math.sin(a) * rr, y, Math.cos(a) * rr * (o.down ? -1 : 1)];
    };
    this.sheet(mat, sides, Math.max(1, Math.round((r - inner) / 1.5)), at, { c: o.c, uv: (u, v) => { const p = at(u, v); return [p[0] / tile, p[2] / tile]; } });
  }

  // ---- what players stand on and walk into

  /** An invisible prism: `bottom` and `top` go anticlockwise seen from above. */
  prism(bottom: readonly V3[], top: readonly V3[]): void {
    let c = this.cols.get(this.zone);
    if (!c) this.cols.set(this.zone, (c = { pos: [], idx: [] }));
    const n = bottom.length, at = c.pos.length / 3;
    const lower = bottom.map((p) => this.world(p)), upper = top.map((p) => this.world(p));
    for (const p of [...lower, ...upper]) c.pos.push(...p);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      c.idx.push(at + i, at + j, at + n + j, at + i, at + n + j, at + n + i);
      if (i > 0 && i < n - 1) c.idx.push(at + n, at + n + i, at + n + i + 1, at, at + i + 1, at + i);
    }
    const all = [...lower, ...upper], pick = (f: (...v: number[]) => number) => [0, 1, 2].map((i) => f(...all.map((p) => p[i]!))) as V3;
    this.solids.push({ zone: this.zone, min: pick(Math.min), max: pick(Math.max), ring: (hull(all)) });
  }

  solid(min: V3, max: V3): void {
    const ring = (y: number): V3[] => [[min[0], y, max[2]], [max[0], y, max[2]], [max[0], y, min[2]], [min[0], y, min[2]]];
    this.prism(ring(min[1]), ring(max[1]));
  }

  /** A round pillar or platform. */
  solidRound(r: number, y0: number, y1: number, sides = 12, r1 = r): void {
    const ring = (y: number, rr: number) => Array.from({ length: sides }, (_, i): V3 => {
      const a = (i / sides) * Math.PI * 2;
      return [Math.sin(a) * rr, y, Math.cos(a) * rr];
    });
    this.prism(ring(y0, r), ring(y1, r1));
  }

  /** A leaning post: a square of side `w` slid from a to b. */
  solidBeam(a: V3, b: V3, w: number): void {
    const [lo, hi] = a[1] <= b[1] ? [a, b] : [b, a], h = w / 2;
    if (hi[1] - lo[1] < Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) * 0.5) {
      // Lying down: a box along its length.
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * h, nz = (dx / l) * h;
      const ring = (d: number): V3[] => [[a[0] + nx, a[1] + d, a[2] + nz], [b[0] + nx, b[1] + d, b[2] + nz], [b[0] - nx, b[1] + d, b[2] - nz], [a[0] - nx, a[1] + d, a[2] - nz]];
      this.prism(ring(-h), ring(h));
      return;
    }
    const ring = (p: V3): V3[] => [[p[0] - h, p[1], p[2] + h], [p[0] + h, p[1], p[2] + h], [p[0] + h, p[1], p[2] - h], [p[0] - h, p[1], p[2] - h]];
    this.prism(ring(lo), ring(hi));
  }

  // ---- into the file

  triangles(): number {
    let n = 0;
    for (const b of this.batches.values()) n += b.idx.length / 3;
    return n;
  }

  flush(doc: Document, scene: Scene, material: (name: string) => Material): Node[] {
    const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer(), made: Node[] = [];
    const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    for (const [key, b] of this.batches) {
      const [zone, mat] = key.split('|') as [string, string], name = `NOCOL_${zone}_${mat}`;
      const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(b.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(b.nor)))
        .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(b.uv))).setIndices(acc('SCALAR', new Uint32Array(b.idx))).setMaterial(material(mat));
      prim.setAttribute('COLOR_0', acc('VEC4', new Float32Array(b.col.map((v) => clamp01(v)))));
      made.push(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    }
    for (const [zone, c] of this.cols) {
      const name = `COL_${zone}`;
      const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(c.pos))).setIndices(acc('SCALAR', new Uint32Array(c.idx)));
      made.push(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    }
    for (const n of made) scene.addChild(n);
    return made;
  }
}

/** The outline of some points seen from above. */
function hull(points: readonly V3[]): [number, number][] {
  const p = points.map((q) => [q[0], q[2]] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 1e-9) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** How far a spot on the ground is from a solid's outline; 0 inside. */
export function clearance(s: Solid, x: number, z: number): number {
  let best = Infinity, inside = true;
  const n = s.ring.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = s.ring[i]!, [bx, bz] = s.ring[(i + 1) % n]!;
    const dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    if (dx * (z - az) - dz * (x - ax) < 0) inside = false;
  }
  return inside ? 0 : best;
}
