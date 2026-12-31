/**
 * Carpentry for the Wild West town, on top of the shapes in `park_mesh.ts`:
 * walls with doors and windows cut in them, floors with stairwells, stairs,
 * railings and roofs. Boards line up across a whole wall because their picture
 * is laid out by place, not by piece.
 */
import { Matrix4 } from 'three';
import type { V3 } from './kit.ts';
import type { MaterialInfo, Mesher, Tint } from './park_mesh.ts';

/** How large each surface's picture is. Its scan and colour are in wildwest.ts. */
export const SURFACE: Record<string, MaterialInfo> = {
  clap: { tile: 1.9 }, barn: { tile: 2.2 }, deck: { tile: 2, across: true }, floor: { tile: 2.2, across: true }, timber: { tile: 1.6 }, paint: { tile: 1.6 }, brick: { tile: 1.7 },
  adobe: { tile: 2.4 }, stone: { tile: 1.5 }, wallpaper: { tile: 2 }, panel: { tile: 2.6 }, shingle: { tile: 2.4 }, corrugated: { tile: 2 }, iron: { tile: 1.8 }, rust: { tile: 1.8 },
  brass: { tile: 1 }, canvas: { tile: 1.4 }, sack: { tile: 0.8 }, hay: { tile: 1.5 }, leather: { tile: 1 }, velvet: { tile: 0.9 }, ballast: { tile: 2.2 }, bark: { tile: 1.2 },
  glass: { tile: 1 }, glow: { tile: 1 }, plain: { tile: 1 }, bottle: { tile: 1 }, mirror: { tile: 1 }, water: { tile: 1 }, sign: { tile: 1 }, cactus: { tile: 1 },
};

export interface Skin { mat: string; c?: Tint }
/** An opening in a wall, from `a` to `b` along it. Windows are glazed and solid; a gap has bare edges. */
export interface Hole { a: number; b: number; y0?: number; y1: number; kind?: 'door' | 'window' | 'gap'; panes?: number }

export interface WallSpec {
  /** 0: runs along x and stands at z = `at`. 2: the other way about. */
  ax: 0 | 2;
  at: number;
  a: number;
  b: number;
  y0: number;
  y1: number;
  t?: number;
  /** Which side of it is outside: 1 for +x or +z. */
  face: 1 | -1;
  out: Skin;
  in?: Skin;
  holes?: Hole[];
  /** Colour of the frames round its doors and windows. */
  trim?: Tint;
  /** Draws its top edge, for walls that end in the open air. */
  cap?: boolean;
  /** Draws its two upright ends. */
  ends?: boolean;
}

export type Heading = '+x' | '-x' | '+z' | '-z';
export const YAW: Record<Heading, number> = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 };

export class Carpenter {
  constructor(readonly p: Mesher) {}

  /** A flat rectangle whose picture is laid out by place. Its front is `u` x `v`. */
  face(mat: string, o: V3, u: V3, v: V3, lu: number, lv: number, c?: Tint): void {
    if (lu < 1e-3 || lv < 1e-3) return;
    const { tile, across } = SURFACE[mat]!, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const s0 = dot(o, u) / tile, t0 = -dot(o, v) / tile;
    this.p.sheet(mat, Math.max(1, Math.round(lu / 1.4)), Math.max(1, Math.round(lv / 1.4)), (s, t) => [0, 1, 2].map((i) => o[i]! + u[i]! * lu * s + v[i]! * lv * t) as V3, {
      ...(c && { c }), uv: (s, t) => { const x = s0 + (s * lu) / tile, y = t0 - (t * lv) / tile; return across ? [y, x] : [x, y]; },
    });
  }

  wall(w: WallSpec): void {
    const { p } = this, t = w.t ?? 0.18, holes = [...(w.holes ?? [])].sort((a, b) => a.a - b.a), inner = w.in ?? w.out;
    const at = (s: number, y: number, d: number): V3 => (w.ax === 0 ? [s, y, w.at + d] : [w.at + d, y, s]);
    const side = (skin: Skin, s0: number, s1: number, y0: number, y1: number, dir: 1 | -1) => {
      const right = w.ax === 0 ? dir : -dir, u: V3 = w.ax === 0 ? [right, 0, 0] : [0, 0, right];
      this.face(skin.mat, at(right > 0 ? s0 : s1, y0, (dir * t) / 2), u, [0, 1, 0], s1 - s0, y1 - y0, skin.c);
    };
    const piece = (s0: number, s1: number, y0: number, y1: number, solid: boolean) => {
      if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
      side(w.out, s0, s1, y0, y1, w.face);
      side(inner, s0, s1, y0, y1, -w.face as 1 | -1);
      if (solid) this.block(at(s0, y0, -t / 2), at(s1, y1, t / 2));
    };
    let s = w.a, solidFrom = w.a;
    for (const h of holes) {
      const y0 = h.y0 ?? w.y0, open = h.kind !== 'window';
      piece(s, h.a, w.y0, w.y1, false);
      piece(h.a, h.b, w.y0, y0, open);
      piece(h.a, h.b, h.y1, w.y1, open);
      if (open) {
        if (h.a > solidFrom) this.block(at(solidFrom, w.y0, -t / 2), at(h.a, w.y1, t / 2));
        solidFrom = h.b;
      }
      s = h.b;
      this.hole(w, h, y0, t, at);
    }
    piece(s, w.b, w.y0, w.y1, false);
    if (w.b > solidFrom) this.block(at(solidFrom, w.y0, -t / 2), at(w.b, w.y1, t / 2));
    if (w.cap) this.p.box(w.out.mat, at(w.a, w.y1 - 0.01, -t / 2 - 0.03), at(w.b, w.y1 + 0.05, t / 2 + 0.03), { ...(w.trim && { c: w.trim }), skip: '-y' });
    if (w.ends) for (const [e, d] of [[w.a, -1], [w.b, 1]] as const) {
      if (w.ax === 0) this.face(w.out.mat, [e, w.y0, w.at + (d * t) / 2], [0, 0, -d], [0, 1, 0], t, w.y1 - w.y0, w.out.c);
      else this.face(w.out.mat, [w.at - (d * t) / 2, w.y0, e], [d, 0, 0], [0, 1, 0], t, w.y1 - w.y0, w.out.c);
    }
  }

  private hole(w: WallSpec, h: Hole, y0: number, t: number, at: (s: number, y: number, d: number) => V3): void {
    const { p } = this, trim = w.trim ?? [0.7, 0.62, 0.5];
    if (h.kind === 'gap') return;
    const D = t / 2 + 0.035, F = 0.1, c = { c: trim, cut: 3 };
    const bar = (a: number, b: number, lo: number, hi: number, d = D) => p.box('paint', at(a, lo, -d), at(b, hi, d), c);
    bar(h.a - F, h.a + 0.02, y0, h.y1 + F);
    bar(h.b - 0.02, h.b + F, y0, h.y1 + F);
    bar(h.a + 0.02, h.b - 0.02, h.y1 - 0.02, h.y1 + F);
    if (h.kind !== 'window') return;
    bar(h.a - F - 0.03, h.b + F + 0.03, y0 - 0.07, y0 + 0.02, D + 0.05);
    const mid = (y0 + h.y1) / 2, n = h.panes ?? 2;
    bar(h.a, h.b, mid - 0.025, mid + 0.025, 0.03);
    for (let i = 1; i < n; i++) { const x = h.a + ((h.b - h.a) * i) / n; bar(x - 0.018, x + 0.018, y0, h.y1, 0.022); }
    this.pane(at(h.a, y0, 0), at(h.b, y0, 0), h.y1 - y0);
  }

  /** A sheet of old window glass, standing on the line from a to b. */
  pane(a: V3, b: V3, high: number): void {
    this.p.quad('glass', a, b, [b[0], b[1] + high, b[2]], [a[0], a[1] + high, a[2]], { both: true, c: [0.8, 0.84, 0.8] });
  }

  /** Something solid between two corners given in any order. */
  block(a: V3, b: V3): void {
    this.p.solid([0, 1, 2].map((i) => Math.min(a[i]!, b[i]!)) as V3, [0, 1, 2].map((i) => Math.max(a[i]!, b[i]!)) as V3);
  }

  /** A floor from x0,z0 to x1,z1 with its top at `y`, holes left out, and a ceiling beneath. */
  floor(o: { x: [number, number]; z: [number, number]; y: number; t?: number; top: Skin; under?: Skin; holes?: { x: [number, number]; z: [number, number] }[]; edge?: Skin; solid?: boolean }): void {
    const t = o.t ?? 0.22, holes = o.holes ?? [], cuts = (k: 'x' | 'z') => [...new Set([...o[k], ...holes.flatMap((h) => h[k])])].filter((v) => v >= o[k][0] && v <= o[k][1]).sort((a, b) => a - b);
    const xs = cuts('x'), zs = cuts('z'), gone = (x: number, z: number) => x < o.x[0] || x > o.x[1] || z < o.z[0] || z > o.z[1] || holes.some((h) => x > h.x[0] && x < h.x[1] && z > h.z[0] && z < h.z[1]);
    for (let j = 0; j + 1 < zs.length; j++) {
      const z0 = zs[j]!, z1 = zs[j + 1]!, mz = (z0 + z1) / 2;
      // Neighbours in a row become one piece.
      for (let i = 0; i + 1 < xs.length; i++) {
        if (gone((xs[i]! + xs[i + 1]!) / 2, mz)) continue;
        let k = i;
        while (k + 2 < xs.length && !gone((xs[k + 1]! + xs[k + 2]!) / 2, mz)) k++;
        const x0 = xs[i]!, x1 = xs[k + 1]!;
        this.face(o.top.mat, [x0, o.y, z1], [1, 0, 0], [0, 0, -1], x1 - x0, z1 - z0, o.top.c);
        if (o.under) this.face(o.under.mat, [x0, o.y - t, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, o.under.c);
        if (o.solid !== false) this.p.solid([x0, o.y - t, z0], [x1, o.y, z1]);
        if (o.edge) {
          if (gone(x0 - 0.01, mz)) this.face(o.edge.mat, [x0, o.y - t, z0], [0, 0, 1], [0, 1, 0], z1 - z0, t, o.edge.c);
          if (gone(x1 + 0.01, mz)) this.face(o.edge.mat, [x1, o.y - t, z1], [0, 0, -1], [0, 1, 0], z1 - z0, t, o.edge.c);
          for (let q = i; q <= k; q++) {
            const a = xs[q]!, b = xs[q + 1]!, m = (a + b) / 2;
            if (gone(m, z1 + 0.01)) this.face(o.edge.mat, [a, o.y - t, z1], [1, 0, 0], [0, 1, 0], b - a, t, o.edge.c);
            if (gone(m, z0 - 0.01)) this.face(o.edge.mat, [b, o.y - t, z0], [-1, 0, 0], [0, 1, 0], b - a, t, o.edge.c);
          }
        }
        i = k;
      }
    }
  }

  /** A flight climbing from `y0` to `y1` over `run` metres, `w` wide, its foot in the middle at x, z. */
  stairs(o: { x: number; z: number; go: Heading; y0: number; y1: number; run: number; w: number; skin: Skin; rails?: (-1 | 1)[]; closed?: boolean; rail?: Skin }): void {
    const { p } = this, rise = o.y1 - o.y0, n = Math.max(2, Math.round(rise / 0.19)), h = rise / n, d = o.run / n, W = o.w / 2;
    p.at(o.x, o.y0, o.z, YAW[o.go], () => {
      for (let i = 0; i < n; i++) {
        p.box(o.skin.mat, [-W, (i + 1) * h - 0.045, i * d - 0.03], [W, (i + 1) * h, (i + 1) * d + (i === n - 1 ? 0 : 0.01)], { ...(o.skin.c && { c: o.skin.c }), grain: 0, cut: 3 });
        if (o.closed !== false) p.quad(o.skin.mat, [W, i * h, i * d], [-W, i * h, i * d], [-W, (i + 1) * h - 0.04, i * d], [W, (i + 1) * h - 0.04, i * d], { c: [0.55, 0.5, 0.45] });
      }
      const slope = Math.hypot(rise, o.run);
      for (const s of [-1, 1]) p.beam('timber', [s * (W + 0.03), -0.02, -0.05], [s * (W + 0.03), rise - 0.1, o.run], 0.06, 0.3, { ...(o.skin.c && { c: o.skin.c }) });
      for (const s of o.rails ?? []) {
        this.rail([s * (W - 0.03), 0, 0], [s * (W - 0.03), rise, o.run], o.rail ?? { mat: 'timber' }, { solid: false });
        // Solid along the slope, in lengths that follow it.
        const x0 = s * (W - 0.03) - 0.04, x1 = x0 + 0.08;
        const ring = (up: number): V3[] => [[x0, rise + up, o.run], [x1, rise + up, o.run], [x1, up, 0], [x0, up, 0]];
        p.prism(ring(0), ring(1));
      }
      // Under a closed flight nobody can stand; an open one is a sloping slab.
      const thick = 0.24 * (slope / o.run), low = (y: number) => (o.closed === false ? y - thick : 0);
      p.prism([[-W, low(rise), o.run], [W, low(rise), o.run], [W, low(0) - 0.01, 0], [-W, low(0) - 0.01, 0]], [[-W, rise, o.run], [W, rise, o.run], [W, 0.01, 0], [-W, 0.01, 0]]);
    });
  }

  /** A railing between two points: posts, a hand rail, and balusters or a cross. */
  rail(a: V3, b: V3, skin: Skin, o: { h?: number; solid?: boolean; gap?: number; style?: 'bars' | 'cross' | 'planks' } = {}): void {
    const { p } = this, h = o.h ?? 1, len = Math.hypot(b[0] - a[0], b[2] - a[2]), c = skin.c ? { c: skin.c } : {};
    const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
    const posts = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= posts; i++) p.beam(skin.mat, at(i / posts, 0), at(i / posts, h + 0.05), 0.09, 0.09, { ...c, ends: true });
    p.beam(skin.mat, at(0, h), at(1, h), 0.09, 0.06, c);
    if (o.style === 'planks') for (const y of [0.35, 0.68]) p.beam(skin.mat, at(0, y), at(1, y), 0.03, 0.15, { ...c, ends: false });
    else {
      p.beam(skin.mat, at(0, 0.12), at(1, 0.12), 0.05, 0.06, { ...c, ends: false });
      if (o.style === 'cross') for (let i = 0; i < posts; i++) for (const f of [0, 1]) p.beam(skin.mat, at((i + f) / posts, 0.14), at((i + 1 - f) / posts, h - 0.04), 0.035, 0.06, { ...c, ends: false });
      else {
        const n = Math.round(len / (o.gap ?? 0.2));
        for (let i = 1; i < n; i++) p.beam(skin.mat, at(i / n, 0.12), at(i / n, h), 0.035, 0.035, { ...c, ends: false });
      }
    }
    if (o.solid !== false) this.upright(a, b, h);
  }

  /** The solid of a railing or fence: a thin upright slab. */
  upright(a: V3, b: V3, h: number, t = 0.08): void {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = ((-dz / l) * t) / 2, nz = ((dx / l) * t) / 2;
    const ring = (y: number): V3[] => [[a[0] + nx, a[1] + y, a[2] + nz], [b[0] + nx, b[1] + y, b[2] + nz], [b[0] - nx, b[1] + y, b[2] - nz], [a[0] - nx, a[1] + y, a[2] - nz]];
    this.p.prism(ring(0), ring(h));
  }

  post(x: number, z: number, y0: number, y1: number, w: number, skin: Skin, solid = true): void {
    this.p.beam(skin.mat, [x, y0, z], [x, y1, z], w, w, { ...(skin.c && { c: skin.c }) });
    if (solid) this.p.solid([x - w / 2, y0, z - w / 2], [x + w / 2, y1, z + w / 2]);
  }

  /** A sloping sheet of roof: corners anticlockwise from above, starting along its lower edge. */
  roof(mat: string, q: [V3, V3, V3, V3], o: { c?: Tint; under?: Skin; t?: number; solid?: boolean } = {}): void {
    const t = o.t ?? 0.1, [a, b, c, d] = q, down = (v: V3): V3 => [v[0], v[1] - t, v[2]];
    const len = (m: V3, n: V3) => Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]), lu = len(a, b), lv = len(a, d), { tile } = SURFACE[mat]!;
    const at = (u: number, v: number): V3 => [0, 1, 2].map((i) => (a[i]! + (b[i]! - a[i]!) * u) * (1 - v) + (d[i]! + (c[i]! - d[i]!) * u) * v) as V3;
    this.p.sheet(mat, Math.max(1, Math.round(lu / 1.5)), Math.max(1, Math.round(lv / 1.5)), at, { ...(o.c && { c: o.c }), uv: (u, v) => [(u * lu) / tile, (-v * lv) / tile] });
    const under = o.under ?? { mat: 'barn', c: [0.6, 0.55, 0.5] as V3 };
    this.p.quad(under.mat, down(b), down(a), down(d), down(c), { ...(under.c && { c: under.c }) });
    for (const [m, n] of [[a, b], [b, c], [c, d], [d, a]] as const) this.p.quad('timber', down(m), down(n), n, m, { c: [0.6, 0.52, 0.44] });
    if (o.solid !== false) this.p.prism([a, b, c, d].map(down), [a, b, c, d]);
  }

  /** Runs `make` in a frame turned so that a lathe's upright axis lies along x, y pointing to +x. */
  lying(x: number, y: number, z: number, make: () => void): void {
    this.p.within(new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(x, y, z), make);
  }

  /** The same, along z. */
  facing(x: number, y: number, z: number, make: () => void): void {
    this.p.within(new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), make);
  }
}
