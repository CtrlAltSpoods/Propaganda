/** Building blocks for Contentment Square: walls with openings, stairs, signs, street furniture. */
import * as THREE from 'three';
import { INK } from '../palette.ts';
import type { PropId } from '../props/catalog.ts';
import type { Lamp, MapPiece, Poster, PropPlacement, Vec3 } from '../types.ts';

/** Yaw for a prop, poster or sign whose front faces this way. North is -Z. */
export const FACE = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 } as const;

/** A hole in a wall. `c` is its centre along the wall; `y0`/`y1` are world heights. */
export interface Opening {
  c: number;
  w: number;
  y0: number;
  y1: number;
}

export const door = (c: number, w = 1.6, y0 = 0, h = 2.5): Opening => ({ c, w, y0, y1: y0 + h });
export const window = (c: number, w = 2, y0 = 1, y1 = 2.6): Opening => ({ c, w, y0, y1 });

export interface RoomWalls {
  n?: Opening[];
  s?: Opening[];
  e?: Opening[];
  w?: Opening[];
}

type Extra = Partial<Pick<MapPiece, 'solid' | 'shadow' | 'surface' | 'rot' | 'seg'>>;

/** Flat decoration: drawn, but neither collides nor casts a shadow. */
export const TRIM: Extra = { solid: false, shadow: false };

// Five rows per glyph, top to bottom.
const FONT: Record<string, string> = {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '###|#..|#..|#..|###', D: '##.|#.#|#.#|#.#|##.',
  E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..', G: '###|#..|#.#|#.#|###', H: '#.#|#.#|###|#.#|#.#',
  I: '#|#|#|#|#', J: '..#|..#|..#|#.#|###', K: '#.#|#.#|##.|#.#|#.#', L: '#..|#..|#..|#..|###',
  M: '#...#|##.##|#.#.#|#...#|#...#', N: '#..#|##.#|#.##|#..#|#..#', O: '###|#.#|#.#|#.#|###',
  P: '###|#.#|###|#..|#..', Q: '###|#.#|#.#|###|..#', R: '##.|#.#|##.|#.#|#.#', S: '###|#..|###|..#|###',
  T: '###|.#.|.#.|.#.|.#.', U: '#.#|#.#|#.#|#.#|###', V: '#.#|#.#|#.#|#.#|.#.',
  W: '#...#|#...#|#.#.#|##.##|#...#', X: '#.#|#.#|.#.|#.#|#.#', Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
  '.': '.|.|.|.|#', '!': '#|#|#|.|#', ' ': '..|..|..|..|..',
};

/** Covers a glyph's filled cells with as few rectangles as is easy: [col, row, cols, rows]. */
function glyphRects(glyph: string): { width: number; rects: [number, number, number, number][] } {
  const rows = glyph.split('|').map((r) => [...r].map((ch) => ch === '#'));
  const width = rows[0]!.length;
  const rects: [number, number, number, number][] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < width; c++) {
      if (!rows[r]![c]) continue;
      let w = 1, h = 1;
      while (c + w < width && rows[r]![c + w]) w++;
      if (w === 1) while (r + h < 5 && rows[r + h]![c]) h++;
      for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) rows[r + i]![c + j] = false;
      rects.push([c, r, w, h]);
    }
  }
  return { width, rects };
}

export class TownKit {
  readonly pieces: MapPiece[] = [];
  readonly props: PropPlacement[] = [];
  readonly posters: Poster[] = [];
  readonly lamps: Lamp[] = [];

  /** A box from its lowest corner to its highest corner. */
  box(lo: Vec3, hi: Vec3, color: string, extra: Extra = {}): void {
    this.pieces.push({
      shape: 'box',
      size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      pos: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
      color,
      ...extra,
    });
  }

  /** Paint on the ground. Use different layers (1, 2, 3) where paint overlaps. */
  paint(x0: number, z0: number, x1: number, z1: number, color: string, layer = 1, y = 0): void {
    this.box([x0, y, z0], [x1, y + layer * 0.012, z1], color, TRIM);
  }

  /** Adds parts modelled around the origin, facing +Z, at a place and yaw. */
  put(origin: Vec3, yaw: number, parts: MapPiece[]): void {
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    for (const part of parts) {
      const pos = new THREE.Vector3(...part.pos).applyQuaternion(turn);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(part.rot ?? [0, 0, 0]), 'XYZ'));
      const e = new THREE.Euler().setFromQuaternion(q.premultiply(turn), 'XYZ');
      this.pieces.push({
        ...part,
        pos: [origin[0] + pos.x, origin[1] + pos.y, origin[2] + pos.z],
        rot: [e.x, e.y, e.z],
      });
    }
  }

  /** A straight wall along x or z, centred on `at`, with openings cut out. */
  wall(axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, color: string, openings: Opening[] = [], t = 0.2): void {
    const cuts = [a0, a1, ...openings.flatMap((o) => [o.c - o.w / 2, o.c + o.w / 2])]
      .filter((v) => v >= a0 && v <= a1)
      .sort((p, q) => p - q);
    const fill = (p: number, q: number, lo: number, hi: number) => {
      if (q - p < 1e-6 || hi - lo < 1e-6) return;
      if (axis === 'x') this.box([p, lo, at - t / 2], [q, hi, at + t / 2], color);
      else this.box([at - t / 2, lo, p], [at + t / 2, hi, q], color);
    };
    for (let i = 0; i + 1 < cuts.length; i++) {
      const p = cuts[i]!, q = cuts[i + 1]!, mid = (p + q) / 2;
      const holes = openings.filter((o) => Math.abs(mid - o.c) < o.w / 2).sort((m, n) => m.y0 - n.y0);
      let y = y0;
      for (const o of holes) {
        fill(p, q, y, o.y0);
        y = o.y1;
      }
      fill(p, q, y, y1);
    }
  }

  /** Four walls, 0.3 m thick, one colour outside and another inside, with framed openings. */
  room(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, outer: string, inner: string, frame: string, walls: RoomWalls): void {
    const h = 0.15;
    for (const [inset, color] of [[0, outer], [h, inner]] as const) {
      const [l, r, n, s] = [x0 + inset, x1 - inset, z0 + inset, z1 - inset];
      this.wall('x', n + h / 2, l, r, y0, y1, color, walls.n, h);
      this.wall('x', s - h / 2, l, r, y0, y1, color, walls.s, h);
      this.wall('z', l + h / 2, n + h, s - h, y0, y1, color, walls.w, h);
      this.wall('z', r - h / 2, n + h, s - h, y0, y1, color, walls.e, h);
    }
    walls.n?.forEach((o) => this.frame('x', z0, -1, o, frame));
    walls.s?.forEach((o) => this.frame('x', z1, 1, o, frame));
    walls.w?.forEach((o) => this.frame('z', x0, -1, o, frame));
    walls.e?.forEach((o) => this.frame('z', x1, 1, o, frame));
  }

  /** Raised trim around an opening, on the outside face only. */
  private frame(axis: 'x' | 'z', face: number, out: 1 | -1, o: Opening, color: string): void {
    const lo = Math.min(face, face + out * 0.06), hi = Math.max(face, face + out * 0.06);
    const strip = (p: number, q: number, a: number, b: number) => {
      if (axis === 'x') this.box([p, a, lo], [q, b, hi], color, TRIM);
      else this.box([lo, a, p], [hi, b, q], color, TRIM);
    };
    const l = o.c - o.w / 2, r = o.c + o.w / 2, b = 0.14;
    strip(l - b, l, o.y0, o.y1);
    strip(r, r + b, o.y0, o.y1);
    strip(l - b, r + b, o.y1, o.y1 + b);
    if (o.y1 - o.y0 < 2.2) strip(l - b, r + b, o.y0 - b, o.y0);
  }

  /** A railing along x or z, standing on height y. */
  rail(axis: 'x' | 'z', at: number, a0: number, a1: number, y: number, color: string = INK.charcoal): void {
    const post = (a: number) => (axis === 'x' ? [a, at] : [at, a]) as [number, number];
    const n = Math.max(1, Math.round((a1 - a0) / 1.2));
    for (let i = 0; i <= n; i++) {
      const [x, z] = post(a0 + ((a1 - a0) * i) / n);
      this.box([x - 0.04, y, z - 0.04], [x + 0.04, y + 1, z + 0.04], color, { shadow: false });
    }
    for (const h of [0.35, 0.68, 1]) {
      if (axis === 'x') this.box([a0, y + h - 0.04, at - 0.04], [a1, y + h + 0.04, at + 0.04], color, { shadow: false });
      else this.box([at - 0.04, y + h - 0.04, a0], [at + 0.04, y + h + 0.04, a1], color, { shadow: false });
    }
  }

  /** A solid ramp with painted treads. Starts at `foot` (middle of the low edge) and climbs towards `yaw`. */
  stair(foot: Vec3, yaw: number, run: number, rise: number, width: number, color: string, tread: string, rails: ('l' | 'r')[] = []): void {
    const slope = Math.atan2(rise, run), len = Math.hypot(rise, run);
    const parts: MapPiece[] = [{ shape: 'wedge', size: [width, rise, run], pos: [0, rise / 2, run / 2], color }];
    const n = Math.round(rise / 0.3);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      parts.push({ shape: 'box', size: [width - 0.1, 0.02, 0.16], pos: [0, rise * t, run * t], rot: [-slope, 0, 0], color: tread, ...TRIM });
    }
    for (const side of rails) {
      const x = (side === 'l' ? 1 : -1) * (width / 2 - 0.05);
      parts.push({ shape: 'box', size: [0.07, 0.07, len], pos: [x, rise / 2 + 0.95, run / 2], rot: [-slope, 0, 0], color: INK.charcoal, shadow: false });
      for (const t of [0.03, 0.35, 0.67, 0.97]) {
        parts.push({ shape: 'box', size: [0.07, 0.95, 0.07], pos: [x, rise * t + 0.475, run * t], color: INK.charcoal, shadow: false });
      }
    }
    this.put(foot, yaw, parts);
  }

  /** Raised block lettering, centred on `pos`, readable from the side it faces. */
  sign(text: string, pos: Vec3, yaw: number, height: number, color: string, surface?: MapPiece['surface']): void {
    const px = height / 5;
    const glyphs = [...text].map((ch) => {
      const g = FONT[ch];
      if (!g) throw new Error(`No glyph for "${ch}"`);
      return glyphRects(g);
    });
    const total = glyphs.reduce((sum, g) => sum + g.width + 1, -1);
    let col = -total / 2;
    const parts: MapPiece[] = [];
    for (const g of glyphs) {
      for (const [c, r, w, h] of g.rects) {
        parts.push({
          shape: 'box', size: [w * px, h * px, 0.06],
          pos: [(col + c + w / 2) * px, (2.5 - r - h / 2) * px, 0.03],
          color, ...TRIM, ...(surface && { surface }),
        });
      }
      col += g.width + 1;
    }
    this.put(pos, yaw, parts);
  }

  /** Striped canvas sloping down and out from a wall. `pos` is the middle of the top edge. */
  awning(pos: Vec3, yaw: number, width: number, depth: number, a: string, b: string): void {
    const n = Math.max(3, Math.round(width / 0.5)), w = width / n, tilt = 0.3;
    const parts: MapPiece[] = [];
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + w * (i + 0.5), color = i % 2 ? b : a;
      parts.push({ shape: 'box', size: [w, 0.06, depth], pos: [x, (-Math.sin(tilt) * depth) / 2, (Math.cos(tilt) * depth) / 2], rot: [tilt, 0, 0], color });
      parts.push({ shape: 'box', size: [w, 0.2, 0.04], pos: [x, -Math.sin(tilt) * depth - 0.09, Math.cos(tilt) * depth], color, ...TRIM });
    }
    this.put(pos, yaw, parts);
  }

  /** A market stall. The counter top is 0.9 m high; the shopkeeper stands behind it at -Z. */
  stall(pos: Vec3, yaw: number, a: string, b: string): void {
    const post = (x: number, z: number, h: number): MapPiece => ({ shape: 'box', size: [0.1, h, 0.1], pos: [x, h / 2, z], color: INK.darkBrown });
    this.put(pos, yaw, [
      { shape: 'box', size: [2.6, 0.82, 0.8], pos: [0, 0.41, 0], color: INK.brown },
      { shape: 'box', size: [2.8, 0.08, 1], pos: [0, 0.86, 0], color: INK.tan },
      { shape: 'box', size: [2.3, 0.4, 0.03], pos: [0, 0.42, 0.41], color: a, ...TRIM },
      post(-1.35, 0.45, 2.5), post(1.35, 0.45, 2.5), post(-1.35, -1.2, 2.95), post(1.35, -1.2, 2.95),
    ]);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    this.awning([pos[0] - 1.35 * s, 3, pos[2] - 1.35 * c], yaw, 3, 2.1, a, b);
  }

  tree(x: number, z: number, h: number, leaf: string): void {
    const ball = (dx: number, y: number, dz: number, d: number): MapPiece => ({ shape: 'sphere', size: [d, d * 0.85, d], pos: [dx, y, dz], color: leaf, solid: false, seg: 7 });
    this.put([x, 0, z], x * 1.7 + z, [
      { shape: 'cylinder', size: [0.4, h, 0.4], pos: [0, h / 2, 0], color: INK.brown, seg: 7 },
      ball(0, h + 0.7, 0, 3), ball(0.9, h + 0.1, 0.4, 1.9), ball(-0.8, h + 0.2, -0.5, 2.1),
    ]);
  }

  hedge(x0: number, z0: number, x1: number, z1: number, h = 1.1): void {
    this.box([x0, 0, z0], [x1, h, z1], INK.green);
    this.box([x0 + 0.08, h, z0 + 0.08], [x1 - 0.08, h + 0.05, z1 - 0.08], INK.olive);
  }

  streetLamp(x: number, z: number, lit = false): void {
    this.put([x, 0, z], 0, [
      { shape: 'cylinder', size: [0.4, 0.3, 0.4], pos: [0, 0.15, 0], color: INK.charcoal, seg: 8 },
      { shape: 'cylinder', size: [0.13, 3.4, 0.13], pos: [0, 1.7, 0], color: INK.charcoal, seg: 6 },
      { shape: 'sphere', size: [0.5, 0.55, 0.5], pos: [0, 3.6, 0], color: INK.mustard, surface: 'glow', solid: false, seg: 8 },
      { shape: 'cone', size: [0.6, 0.25, 0.6], pos: [0, 3.95, 0], color: INK.charcoal, solid: false, seg: 8 },
    ]);
    if (lit) this.lamp([x, 3.4, z], 6, 8);
  }

  /** A mast of horns, for announcements nobody asked for. */
  hornMast(x: number, z: number): void {
    const horns: MapPiece[] = [0, 1, 2, 3].flatMap((i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4, s = Math.sin(a), c = Math.cos(a);
      // Tip the cone's point towards the mast so the bell faces outwards.
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-s, 0.15, -c).normalize());
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
      return [{ shape: 'cone' as const, size: [0.75, 0.9, 0.75] as Vec3, pos: [s * 0.5, 4.8, c * 0.5] as Vec3, rot: [e.x, e.y, e.z] as Vec3, color: i % 2 ? INK.red : INK.mustard, solid: false, seg: 8 }];
    });
    this.put([x, 0, z], 0, [
      { shape: 'box', size: [0.6, 0.5, 0.6], pos: [0, 0.25, 0], color: INK.grey },
      { shape: 'cylinder', size: [0.18, 5, 0.18], pos: [0, 2.5, 0], color: INK.navy, seg: 6 },
      ...horns,
    ]);
  }

  /** Flags on a string between two points, sagging in the middle. */
  bunting(a: Vec3, b: Vec3): void {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(len / 0.75);
    const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    const colors = [INK.red, INK.cream, INK.teal, INK.mustard];
    const at = (t: number): Vec3 => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t - (i === 1 ? Math.sin(Math.PI * t) * len * 0.05 : 0)) as Vec3;
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.5) / n), l = at(i / n), r = at((i + 1) / n);
      const tilt = Math.atan2(r[1] - l[1], len / n);
      this.put(p, yaw, [
        { shape: 'box', size: [len / n + 0.03, 0.03, 0.03], pos: [0, 0, 0], rot: [0, 0, tilt], color: INK.charcoal, ...TRIM },
        { shape: 'cone', size: [0.42, 0.45, 0.05], pos: [0, -0.23, 0], rot: [Math.PI, 0, 0], color: colors[i % 4]!, ...TRIM, seg: 4 },
      ]);
    }
  }

  /** A pitched roof filling the footprint, ridge along x or z. */
  gable(axis: 'x' | 'z', x0: number, z0: number, x1: number, z1: number, y: number, h: number, color: string): void {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    const half = (axis === 'x' ? d : w) / 2, long = axis === 'x' ? w : d;
    for (const yaw of axis === 'x' ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2]) {
      this.put([cx, y, cz], yaw, [{ shape: 'wedge', size: [long, h, half], pos: [0, h / 2, -half / 2], color }]);
    }
  }

  /** One solid town house for the edge of the map. `pos` is the middle of its front, at the ground. */
  house(pos: Vec3, yaw: number, w: number, h: number, wall: string, trim: string, roof: string, seed: number): void {
    const parts: MapPiece[] = [
      { shape: 'box', size: [w, h, 2], pos: [0, h / 2, -1], color: wall },
      { shape: 'box', size: [w, 0.5, 0.06], pos: [0, 0.25, 0.03], color: trim, ...TRIM },
      { shape: 'box', size: [w, 0.25, 0.2], pos: [0, h - 0.12, 0.1], color: trim, ...TRIM },
      // The front half of a pitched roof; nobody sees the back.
      { shape: 'wedge', size: [w, 2.2, 2], pos: [0, h + 1.1, -1], rot: [0, Math.PI, 0], color: roof },
      { shape: 'box', size: [0.7, 1.8, 0.7], pos: [(seed % 2 ? 1 : -1) * w * 0.28, h + 1.7, -1.2], color: trim, solid: false },
    ];
    const cols = Math.max(2, Math.floor(w / 2.4)), rows = Math.floor((h - 3) / 2.7);
    const doorCol = seed % cols;
    for (let c = 0; c < cols; c++) {
      const x = ((c + 0.5) / cols - 0.5) * (w - 0.6);
      if (c === doorCol) {
        parts.push({ shape: 'box', size: [1.4, 2.5, 0.05], pos: [x, 1.25, 0.025], color: trim, ...TRIM });
        parts.push({ shape: 'box', size: [1.1, 2.3, 0.05], pos: [x, 1.15, 0.05], color: roof, ...TRIM });
      }
      for (let r = 0; r <= rows; r++) {
        if (r === 0 && c === doorCol) continue;
        const y = 1.75 + r * 2.8, lit = (seed * 7 + r * 5 + c * 3) % 6 === 0;
        if (y + 0.9 > h) continue;
        parts.push({ shape: 'box', size: [1.25, 1.6, 0.05], pos: [x, y, 0.025], color: trim, ...TRIM });
        parts.push({ shape: 'box', size: [0.97, 1.32, 0.05], pos: [x, y, 0.045], color: lit ? INK.mustard : INK.navy, ...TRIM, ...(lit && { surface: 'glow' as const }) });
        parts.push({ shape: 'box', size: [0.07, 1.32, 0.05], pos: [x, y, 0.06], color: trim, ...TRIM });
      }
    }
    this.put(pos, yaw, parts);
  }

  poster(x: number, y: number, z: number, yaw: number, art: number, width = 1.2): void {
    this.posters.push({ pos: [x, y, z], yaw, width, height: width * 1.5, art });
  }

  lamp(pos: Vec3, intensity = 9, range = 12, color = '#ffd9a0'): void {
    this.lamps.push({ pos, color, intensity, range });
  }

  /** An indoor light on a cord. `y` is the bulb, `ceiling` where the cord starts. */
  pendant(x: number, y: number, z: number, ceiling: number, intensity = 9, range = 11, color?: string): void {
    this.box([x - 0.02, y, z - 0.02], [x + 0.02, ceiling, z + 0.02], INK.charcoal, TRIM);
    this.pieces.push({ shape: 'cone', size: [0.7, 0.3, 0.7], pos: [x, y + 0.2, z], color: INK.charcoal, seg: 10, ...TRIM });
    this.pieces.push({ shape: 'sphere', size: [0.26, 0.26, 0.26], pos: [x, y + 0.02, z], color: INK.mustard, surface: 'glow', seg: 8, ...TRIM });
    this.lamp([x, y - 0.25, z], intensity, range, color);
  }

  /** A prop that is there every round. Anything another prop stands on must be one of these. */
  prop(prop: PropId, x: number, z: number, yaw = 0, y = 0): void {
    this.props.push({ prop, pos: [x, y, z], yaw });
  }

  /** A prop left out of some rounds. */
  maybe(prop: PropId, x: number, z: number, yaw = 0, y = 0): void {
    this.props.push({ prop, pos: [x, y, z], yaw, optional: true });
  }
}
