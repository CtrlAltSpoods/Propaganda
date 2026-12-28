/** Building helpers for the museum, on top of the station's box-and-wall kit. */
import type { InkName } from '../palette.ts';
import type { Vec3 } from '../types.ts';
import { Builder, TRIM, type Hole, type Opts } from './metro_build.ts';

type Axis = 'x' | 'z';
export type Picture = 'chair' | 'lamp' | 'turnip' | 'teapot' | 'nothing';

const BRASS: Opts = { surface: 'metal' };
const BRASS_TRIM: Opts = { ...TRIM, surface: 'metal' };

export class MuseumBuilder extends Builder {
  /** A strip against a wall face, `depth` thick, left open at the holes. `dir` is the way the face looks. */
  private strip(axis: Axis, face: number, dir: 1 | -1, from: number, to: number, y0: number, y1: number, depth: number, ink: InkName, holes: Hole[]): void {
    const near = Math.min(face, face + dir * depth), far = Math.max(face, face + dir * depth);
    const put = (a: number, b: number, lo: number, hi: number) => {
      if (b - a < 0.001 || hi - lo < 0.001) return;
      if (axis === 'x') this.box(a, b, lo, hi, near, far, ink, TRIM);
      else this.box(near, far, lo, hi, a, b, ink, TRIM);
    };
    let cursor = from;
    for (const h of [...holes].sort((p, q) => p.a - q.a)) {
      const lo = h.lo ?? y0, hi = h.hi ?? lo + 2.5;
      // Holes are listed per wall, which may run on past this room.
      if (lo >= y1 || hi <= y0 || h.b <= from || h.a >= to) continue;
      put(cursor, h.a, y0, y1);
      put(h.a, h.b, y0, lo);
      put(h.a, h.b, hi, y1);
      cursor = h.b;
    }
    put(cursor, to, y0, y1);
  }

  /** Paints one face of a wall: colour above, darker panelling below, a brass line between. */
  dress(axis: Axis, face: number, dir: 1 | -1, from: number, to: number, y0: number, y1: number, ink: InkName, dado: InkName, holes: Hole[] = []): void {
    const open = holes.map((h) => ({ ...h, lo: h.lo ?? y0, hi: h.hi ?? (h.lo ?? y0) + 2.5 }));
    this.strip(axis, face, dir, from, to, y0 + 1, y1, 0.02, ink, open);
    this.strip(axis, face, dir, from, to, y0, y0 + 1, 0.035, dado, open);
    this.strip(axis, face, dir, from, to, y0 + 1, y0 + 1.08, 0.05, 'mustard', open);
  }

  /** Architrave round a doorway, showing on both faces of a wall `thick` deep. */
  surround(axis: Axis, at: number, h: Hole, floor: number, ink: InkName, thick = 0.3): void {
    const lo = h.lo ?? floor, hi = h.hi ?? lo + 2.5, t = thick / 2 + 0.07, w = 0.14;
    const put = (a: number, b: number, y0: number, y1: number) => {
      if (axis === 'x') this.box(a, b, y0, y1, at - t, at + t, ink, TRIM);
      else this.box(at - t, at + t, y0, y1, a, b, ink, TRIM);
    };
    // A lip over the wall's cut edge, so the two never share a plane.
    const lip = 0.012;
    put(h.a - w, h.a + lip, lo, hi + w);
    put(h.b - lip, h.b + w, lo, hi + w);
    put(h.a + lip, h.b - lip, hi - lip, hi + w);
  }

  /** Stairs along z: a smooth ramp to walk on, striped so it reads as steps. */
  stairsZ(x0: number, x1: number, zLow: number, zHigh: number, y0: number, y1: number, ink: InkName, tread: InkName, rails: { x: number; ink: InkName }[]): void {
    const run = Math.abs(zHigh - zLow), rise = y1 - y0, sign = Math.sign(zHigh - zLow);
    const tilt = -Math.atan2(rise, run) * sign;
    const midY = (y0 + y1) / 2, midZ = (zLow + zHigh) / 2, length = Math.hypot(run, rise);
    this.add('wedge', [x1 - x0, rise, run], [(x0 + x1) / 2, midY, midZ], ink, { rot: [0, sign > 0 ? 0 : Math.PI, 0] });
    const steps = Math.round(rise / 0.25);
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      this.add('box', [x1 - x0 - 0.3, 0.03, (length / steps) * 0.45], [(x0 + x1) / 2, y0 + rise * t, zLow + (zHigh - zLow) * t], tread, { ...TRIM, rot: [tilt, 0, 0] });
    }
    for (const r of rails) {
      this.add('box', [0.12, 0.95, length], [r.x, midY + 0.5, midZ], r.ink, { rot: [tilt, 0, 0] });
      this.add('box', [0.22, 0.08, length], [r.x, midY + 0.5 + Math.cos(tilt) * 0.51, midZ + Math.sin(tilt) * 0.51], 'mustard', { rot: [tilt, 0, 0], ...BRASS });
    }
  }

  /** Display plinth with a brass edge and a label nobody has read. `front` is the side the label is on. */
  plinth(x: number, z: number, w: number, d: number, y: number, h: number, front: '+x' | '-x' | '+z' | '-z', ink: InkName = 'cream'): void {
    this.box(x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, ink);
    this.box(x - w / 2 - 0.02, x + w / 2 + 0.02, y + h - 0.09, y + h - 0.03, z - d / 2 - 0.02, z + d / 2 + 0.02, 'mustard', BRASS_TRIM);
    const s = front[0] === '+' ? 1 : -1, y0 = y + h * 0.3, y1 = y + h * 0.6;
    if (front[1] === 'x') {
      const f = x + (s * w) / 2;
      this.box(Math.min(f, f + s * 0.02), Math.max(f, f + s * 0.02), y0, y1, z - 0.18, z + 0.18, 'charcoal', TRIM);
    } else {
      const f = z + (s * d) / 2;
      this.box(x - 0.18, x + 0.18, y0, y1, Math.min(f, f + s * 0.02), Math.max(f, f + s * 0.02), 'charcoal', TRIM);
    }
  }

  /** Brass posts with a red rope between them. Small objects fit underneath. */
  rope(axis: Axis, at: number, from: number, to: number, y = 0): void {
    const n = Math.max(1, Math.round((to - from) / 1.6));
    for (let i = 0; i <= n; i++) {
      const p = from + ((to - from) * i) / n;
      const [x, z] = axis === 'x' ? [p, at] : [at, p];
      this.post(x, z, y, y + 0.05, 0.3, 'mustard', { ...BRASS_TRIM, seg: 8 });
      this.post(x, z, y, y + 0.9, 0.07, 'mustard', { ...BRASS, seg: 6 });
      this.add('sphere', [0.13, 0.13, 0.13], [x, y + 0.94, z], 'mustard', { ...BRASS_TRIM, seg: 8 });
    }
    if (axis === 'x') this.box(from, to, y + 0.7, y + 0.77, at - 0.03, at + 0.03, 'red');
    else this.box(at - 0.03, at + 0.03, y + 0.7, y + 0.77, from, to, 'red');
  }

  /** A framed masterpiece. `yaw` as for posters, in quarter turns. */
  painting(x: number, y: number, z: number, yaw: number, w: number, h: number, picture: Picture, ground: InkName): void {
    const s = Math.round(Math.sin(yaw)), c = Math.round(Math.cos(yaw));
    const at = (d: number, right: number, up: number): Vec3 => [x + s * d + c * right, y + up, z + c * d - s * right];
    const flat = (right: number, up: number, pw: number, ph: number, ink: InkName, d = 0.075, opts: Opts = {}) =>
      this.add('box', [pw, ph, 0.02], at(d, right, up), ink, { ...TRIM, rot: [0, yaw, 0], ...opts });
    this.add('box', [w + 0.24, h + 0.24, 0.06], at(0.03, 0, 0), 'mustard', { ...BRASS_TRIM, rot: [0, yaw, 0] });
    flat(0, 0, w, h, ground, 0.062);
    const u = Math.min(w, h);
    // Discs are thin upright cylinders turned to face the room.
    const disc = (right: number, up: number, dw: number, dh: number, ink: InkName, d = 0.08) =>
      this.add('sphere', c !== 0 ? [dw, dh, 0.03] : [0.03, dh, dw], at(d, right, up), ink, { ...TRIM, seg: 14 });
    switch (picture) {
      case 'chair':
        flat(-0.17 * u, 0.02 * u, 0.09 * u, 0.7 * u, 'red');
        flat(0.17 * u, -0.2 * u, 0.09 * u, 0.28 * u, 'red');
        flat(0, -0.04 * u, 0.44 * u, 0.09 * u, 'red', 0.085);
        break;
      case 'lamp':
        disc(0, 0.12 * u, 0.6 * u, 0.6 * u, 'mustard', 0.07);
        flat(0, -0.08 * u, 0.06 * u, 0.5 * u, 'charcoal', 0.09);
        flat(0, -0.34 * u, 0.34 * u, 0.06 * u, 'charcoal', 0.09);
        flat(0, 0.2 * u, 0.4 * u, 0.2 * u, 'red', 0.1);
        break;
      case 'turnip':
        flat(-0.08 * u, 0.28 * u, 0.07 * u, 0.26 * u, 'green');
        flat(0.08 * u, 0.28 * u, 0.07 * u, 0.26 * u, 'green');
        disc(0, -0.05 * u, 0.58 * u, 0.48 * u, 'darkRed', 0.09);
        flat(0, -0.32 * u, 0.05 * u, 0.16 * u, 'darkRed');
        break;
      case 'teapot':
        disc(0, -0.06 * u, 0.54 * u, 0.44 * u, 'teal', 0.09);
        flat(0.32 * u, 0.02 * u, 0.2 * u, 0.07 * u, 'teal');
        flat(-0.33 * u, -0.04 * u, 0.07 * u, 0.26 * u, 'teal');
        flat(0, 0.18 * u, 0.24 * u, 0.06 * u, 'red', 0.1);
        break;
      case 'nothing': // Removed for its own protection.
        flat(0, -0.02 * u, 0.3 * u, 0.12 * u, 'cream');
        break;
    }
  }

  /** Hanging globe lamp from `top` down to `y`. */
  pendant(x: number, y: number, z: number, top: number, size: number, shade: InkName): void {
    if (top - y > size / 2) this.post(x, z, y, top, 0.05, 'charcoal', TRIM);
    this.add('sphere', [size, size, size], [x, y, z], 'cream', { ...TRIM, surface: 'glow', seg: 12 });
    this.add('cone', [size * 1.35, size * 0.5, size * 1.35], [x, y + size * 0.55, z], shade, TRIM);
  }
}
