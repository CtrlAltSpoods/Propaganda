/** Small building helpers for Central Station. Boxes are given as min/max per axis. */
import type { InkName } from '../palette.ts';
import { INK } from '../palette.ts';
import type { MapPiece, Vec3 } from '../types.ts';

export type Opts = Partial<Pick<MapPiece, 'solid' | 'shadow' | 'surface' | 'rot' | 'seg'>>;
/** Decoration nobody bumps into, too thin to need a shadow. */
export const TRIM: Opts = { solid: false, shadow: false };
export const GLOW: Opts = { solid: false, shadow: false, surface: 'glow' };

/** An opening from `a` to `b` along a wall. */
export interface Hole {
  a: number;
  b: number;
  /** Bottom and top; default a door: wall base to 2.5 m above it. */
  lo?: number;
  hi?: number;
  /** Fill the opening with a solid pane. */
  glass?: boolean;
}

export class Builder {
  readonly pieces: MapPiece[] = [];

  add(shape: MapPiece['shape'], size: Vec3, pos: Vec3, ink: InkName, opts: Opts = {}): void {
    this.pieces.push({ shape, size, pos, color: INK[ink], ...opts });
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ink: InkName, opts: Opts = {}): void {
    this.add('box', [x1 - x0, y1 - y0, z1 - z0], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], ink, opts);
  }

  /** Upright cylinder standing on `y0`. */
  post(x: number, z: number, y0: number, y1: number, diameter: number, ink: InkName, opts: Opts = {}): void {
    this.add('cylinder', [diameter, y1 - y0, diameter], [x, (y0 + y1) / 2, z], ink, opts);
  }

  /** Wall whose length runs along `axis`, centred on `at` across it. */
  wall(
    axis: 'x' | 'z', at: number, from: number, to: number, y0: number, y1: number,
    ink: InkName, holes: Hole[] = [], thick = 0.3,
  ): void {
    const put = (a: number, b: number, lo: number, hi: number, color: InkName, t: number, opts: Opts = {}) => {
      if (b - a < 0.001 || hi - lo < 0.001) return;
      if (axis === 'x') this.box(a, b, lo, hi, at - t / 2, at + t / 2, color, opts);
      else this.box(at - t / 2, at + t / 2, lo, hi, a, b, color, opts);
    };
    let cursor = from;
    for (const h of [...holes].sort((p, q) => p.a - q.a)) {
      const lo = h.lo ?? y0, hi = h.hi ?? y0 + 2.5;
      put(cursor, h.a, y0, y1, ink, thick);
      put(h.a, h.b, y0, lo, ink, thick);
      put(h.a, h.b, hi, y1, ink, thick);
      if (h.glass) put(h.a, h.b, lo, hi, 'sky', 0.06, { surface: 'glass', shadow: false });
      cursor = h.b;
    }
    put(cursor, to, y0, y1, ink, thick);
  }

  /** Waist-high balustrade with a brass cap. */
  rail(axis: 'x' | 'z', at: number, from: number, to: number, y: number): void {
    if (axis === 'x') {
      this.box(from, to, y, y + 0.95, at - 0.06, at + 0.06, 'teal');
      this.box(from, to, y + 0.95, y + 1.03, at - 0.11, at + 0.11, 'mustard', { surface: 'metal' });
    } else {
      this.box(at - 0.06, at + 0.06, y, y + 0.95, from, to, 'teal');
      this.box(at - 0.11, at + 0.11, y + 0.95, y + 1.03, from, to, 'mustard', { surface: 'metal' });
    }
  }

  /** Stairs along x: a smooth ramp to walk on, striped so it reads as steps. */
  stairsX(xLow: number, xHigh: number, y0: number, y1: number, z0: number, z1: number, rails: number[]): void {
    const run = Math.abs(xHigh - xLow), rise = y1 - y0, sign = Math.sign(xHigh - xLow);
    const tilt = Math.atan2(rise, run) * sign;
    const mid = (xLow + xHigh) / 2, length = Math.hypot(run, rise);
    this.add('wedge', [z1 - z0, rise, run], [mid, (y0 + y1) / 2, (z0 + z1) / 2], 'cream', { rot: [0, (sign * Math.PI) / 2, 0] });
    const steps = Math.round(rise / 0.25);
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      this.add('box', [(length / steps) * 0.45, 0.03, z1 - z0 - 0.3], [xLow + (xHigh - xLow) * t, y0 + rise * t, (z0 + z1) / 2], 'darkRed', { ...TRIM, rot: [0, 0, tilt] });
    }
    for (const z of rails) {
      this.add('box', [length, 0.95, 0.12], [mid, (y0 + y1) / 2 + 0.5, z], 'teal', { rot: [0, 0, tilt] });
      this.add('box', [length, 0.08, 0.22], [mid - Math.sin(tilt) * 0.51, (y0 + y1) / 2 + 0.5 + Math.cos(tilt) * 0.51, z], 'mustard', { rot: [0, 0, tilt], surface: 'metal' });
    }
  }

  /** Fluted deco column with a base and a capital. */
  column(x: number, z: number, y0: number, y1: number, ink: InkName): void {
    this.box(x - 0.45, x + 0.45, y0, y0 + 0.35, z - 0.45, z + 0.45, 'charcoal');
    this.post(x, z, y0 + 0.35, y1 - 0.5, 0.64, ink, { seg: 8 });
    this.box(x - 0.4, x + 0.4, y1 - 0.5, y1 - 0.25, z - 0.4, z + 0.4, 'mustard', { solid: false });
    this.box(x - 0.5, x + 0.5, y1 - 0.25, y1, z - 0.5, z + 0.5, 'cream', { solid: false });
  }

  /** Clock face on a wall. `yaw` as for posters. Every clock shows the approved time, five to twelve. */
  clock(x: number, y: number, z: number, yaw: number, diameter: number): void {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const out = (d: number, right: number, up: number): Vec3 => [x + s * d + c * right, y + up, z + c * d - s * right];
    // XYZ Euler order: a disc facing +Z needs x = 90 degrees; the yaw then becomes a z turn.
    const disc: Vec3 = [Math.PI / 2, 0, -yaw];
    const r = diameter / 2;
    this.add('cylinder', [diameter * 1.14, 0.12, diameter * 1.14], out(0.06, 0, 0), 'mustard', { ...TRIM, surface: 'metal', rot: disc, seg: 20 });
    this.add('cylinder', [diameter, 0.06, diameter], out(0.13, 0, 0), 'cream', { ...GLOW, rot: disc, seg: 20 });
    // Hands lean from vertical by `lean` (clockwise seen from the front).
    const hand = (lean: number, length: number, width: number) => {
      this.add('box', [width, length, 0.04], out(0.18, (Math.sin(lean) * length) / 2, (Math.cos(lean) * length) / 2), 'charcoal', { ...TRIM, rot: [0, yaw, -lean] });
    };
    hand(-Math.PI / 6, r * 0.82, r * 0.09);
    hand(-Math.PI / 72, r * 0.52, r * 0.14);
    this.add('sphere', [r * 0.22, r * 0.22, r * 0.22], out(0.17, 0, 0), 'red', TRIM);
  }
}
