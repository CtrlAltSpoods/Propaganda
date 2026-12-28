/** Building helpers for the harbour, on top of the ones Central Station uses. */
import { Builder, GLOW, TRIM } from './metro_build.ts';
import type { InkName } from '../palette.ts';

export { GLOW, TRIM };
export type { Hole } from './metro_build.ts';

/** Heights: quays and piers, the harbour bed at low tide, the water over it, and upper floors. */
export const QUAY = 0;
export const BED = -2.4;
export const SEA = -2.18;
export const UP = 4;
/** The cargo ship's hold, deck and bridge. */
export const HOLD = -2.1;
export const DECK = 1.4;
export const BRIDGE = 4.4;
/** The cannery's catwalk and quota office. */
export const LOFT = 3.2;
/** The trawler's deck, the sand bank and the floor of an open container. */
export const TRAWLER = -1.2;
export const SAND = -2.05;
export const BOX_FLOOR = 0.1;

type Axis = 'x' | 'z';

export class HarbourBuilder extends Builder {
  /** Box with its long side along `axis`; `c0`-`c1` is the span across it. */
  private along(axis: Axis, a: number, b: number, y0: number, y1: number, c0: number, c1: number, ink: InkName, opts = {}): void {
    if (axis === 'x') this.box(a, b, y0, y1, c0, c1, ink, opts);
    else this.box(c0, c1, y0, y1, a, b, ink, opts);
  }

  /** Waist-high barrier with a contrasting cap. */
  fence(axis: Axis, at: number, from: number, to: number, y: number, ink: InkName = 'navy', cap: InkName = 'mustard'): void {
    this.along(axis, from, to, y, y + 0.92, at - 0.06, at + 0.06, ink);
    this.along(axis, from, to, y + 0.92, y + 1, at - 0.11, at + 0.11, cap);
  }

  /** Striped ramp from `low` (at y0) to `high` (at y1) along `axis`, with an optional rail on either side. */
  stairs(
    axis: Axis, low: number, high: number, y0: number, y1: number, c0: number, c1: number,
    ink: InkName, stripe: InkName, rails: number[] = [],
  ): void {
    const run = Math.abs(high - low), rise = y1 - y0, sign = Math.sign(high - low);
    const mid = (low + high) / 2, y = (y0 + y1) / 2, across = (c0 + c1) / 2, width = c1 - c0;
    const slope = Math.atan2(rise, run) * sign, length = Math.hypot(run, rise);
    const x = axis === 'x';
    this.add('wedge', [width, rise, run], x ? [mid, y, across] : [across, y, mid], ink, {
      rot: [0, x ? (sign * Math.PI) / 2 : sign > 0 ? 0 : Math.PI, 0],
    });
    const lean = (x ? [0, 0, slope] : [-slope, 0, 0]) as [number, number, number];
    const steps = Math.round(rise / 0.25);
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps, a = low + (high - low) * t, tread = (length / steps) * 0.45;
      this.add(
        'box', x ? [tread, 0.03, width - 0.3] : [width - 0.3, 0.03, tread],
        x ? [a, y0 + rise * t, across] : [across, y0 + rise * t, a], stripe, { ...TRIM, rot: lean },
      );
    }
    for (const r of rails) {
      this.add('box', x ? [length, 0.95, 0.1] : [0.1, 0.95, length], x ? [mid, y + 0.5, r] : [r, y + 0.5, mid], 'navy', { rot: lean });
    }
  }

  /** A gangplank along z with rope rails, thin enough to walk under. */
  gangway(x0: number, x1: number, zLow: number, zHigh: number, y0: number, y1: number): void {
    const run = zHigh - zLow, rise = y1 - y0, length = Math.hypot(run, rise), tilt = -Math.atan2(rise, run);
    const y = (y0 + y1) / 2, z = (zLow + zHigh) / 2, x = (x0 + x1) / 2;
    this.add('box', [x1 - x0, 0.12, length], [x, y - 0.06, z], 'brown', { rot: [tilt, 0, 0] });
    for (let i = 1; i < 12; i++) {
      this.add('box', [x1 - x0 - 0.2, 0.03, 0.08], [x, y0 + (rise * i) / 12 + 0.005, zLow + (run * i) / 12], 'mustard', { ...TRIM, rot: [tilt, 0, 0] });
    }
    for (const side of [x0 + 0.04, x1 - 0.04]) {
      this.add('box', [0.05, 0.06, length], [side, y + 0.95, z], 'cream', { ...TRIM, rot: [tilt, 0, 0] });
      for (const t of [0.08, 0.36, 0.64, 0.92]) this.post(side, zLow + run * t, y0 + rise * t - 0.05, y0 + rise * t + 0.98, 0.07, 'charcoal', { solid: false });
    }
  }

  /** Closed shipping containers, stacked. Six metres long along x. */
  container(x: number, z: number, ...inks: InkName[]): void {
    inks.forEach((ink, level) => {
      const y = level * 2.6, slip = level * 0.12;
      this.box(x + slip, x + 6 + slip, y, y + 2.6, z - 1.2, z + 1.2, ink);
      this.ribs(x + slip, z, y, ink);
    });
  }

  /** An empty container with both ends open. */
  openContainer(x: number, z: number, ink: InkName): void {
    this.box(x, x + 6, 0, BOX_FLOOR, z - 1.2, z + 1.2, 'darkBrown');
    this.box(x, x + 6, 2.5, 2.6, z - 1.2, z + 1.2, ink);
    for (const s of [-1, 1]) this.box(x, x + 6, BOX_FLOOR, 2.5, Math.min(z + s * 1.2, z + s * 1.12), Math.max(z + s * 1.2, z + s * 1.12), ink);
    // Doors folded flat against the sides.
    for (const s of [-1, 1]) this.box(x - 1.05, x - 0.02, 0.15, 2.45, z + s * 1.2 - 0.04, z + s * 1.2 + 0.04, ink);
    this.ribs(x, z, 0, ink);
  }

  private ribs(x: number, z: number, y: number, ink: InkName): void {
    const dark: InkName = ink === 'navy' ? 'steel' : ink === 'red' ? 'darkRed' : 'navy';
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [z - 1.25, z - 1.2] : [z + 1.2, z + 1.25];
      for (let i = 0; i < 8; i++) this.box(x + 0.35 + i * 0.74, x + 0.47 + i * 0.74, y + 0.2, y + 2.4, a, b, dark, TRIM);
      this.box(x, x + 6, y + 0.02, y + 0.16, a, b, dark, TRIM);
      this.box(x, x + 6, y + 2.44, y + 2.58, a, b, dark, TRIM);
    }
  }

  /** Lamp hung from a ceiling. */
  pendant(x: number, z: number, ceiling: number, drop: number): void {
    this.post(x, z, ceiling - drop, ceiling, 0.05, 'charcoal', TRIM);
    this.add('cone', [0.9, 0.35, 0.9], [x, ceiling - drop + 0.1, z], 'red', TRIM);
    this.add('sphere', [0.4, 0.4, 0.4], [x, ceiling - drop - 0.1, z], 'cream', GLOW);
  }
}
