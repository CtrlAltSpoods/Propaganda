/** Seaside furniture for Merriment Sands, on top of the town's building blocks. */
import { INK } from '../palette.ts';
import type { MapPiece, Vec3 } from '../types.ts';
import { TownKit, TRIM } from './town_kit.ts';

export { door, FACE, TRIM, window } from './town_kit.ts';

/** Seen and collided with, but too low or thin to need a shadow. */
export const LOW = { shadow: false } as const;

export class ResortKit extends TownKit {
  /** An upright cylinder standing on `y0`. */
  post(x: number, z: number, y0: number, y1: number, d: number, color: string, extra: Partial<MapPiece> = {}): void {
    this.pieces.push({ shape: 'cylinder', size: [d, y1 - y0, d], pos: [x, (y0 + y1) / 2, z], color, ...extra });
  }

  /** A palm. Only the trunk is solid. */
  palm(x: number, z: number, h: number): void {
    const parts: MapPiece[] = [
      { shape: 'cylinder', size: [0.34, h, 0.34], pos: [0, h / 2, 0], color: INK.brown, seg: 7 },
      { shape: 'sphere', size: [0.6, 0.5, 0.6], pos: [0, h, 0], color: INK.darkBrown, seg: 6, solid: false },
    ];
    for (let y = 0.7; y < h - 0.3; y += 0.7) parts.push({ shape: 'cylinder', size: [0.42, 0.1, 0.42], pos: [0, y, 0], color: INK.darkBrown, seg: 7, ...TRIM });
    this.put([x, 0, z], x + z, parts);
    for (let i = 0; i < 7; i++) {
      const yaw = x + z + (i * Math.PI * 2) / 7;
      this.put([x, h, z], yaw, [
        { shape: 'box', size: [0.5, 0.06, 1.3], pos: [0, 0.26, 0.6], rot: [-0.2, 0, 0], color: INK.green, solid: false },
        { shape: 'box', size: [0.42, 0.06, 1.3], pos: [0, 0.1, 1.72], rot: [0.5, 0, 0], color: INK.olive, solid: false },
      ]);
    }
  }

  parasol(x: number, z: number, a: string, b: string, y = 0): void {
    this.post(x, z, y, y + 2.5, 0.09, INK.cream, { seg: 6 });
    this.post(x, z, y, y + 0.12, 0.5, INK.charcoal, { seg: 8, ...LOW });
    this.pieces.push({ shape: 'cone', size: [2.8, 0.7, 2.8], pos: [x, y + 2.55, z], color: a, seg: 8, solid: false });
    this.pieces.push({ shape: 'cone', size: [1.5, 0.4, 1.5], pos: [x, y + 2.76, z], color: b, seg: 8, ...TRIM });
  }

  /** A fixed sun lounger, head at local -Z. It belongs to the state and is never anyone. */
  lounger(x: number, z: number, yaw: number, color: string): void {
    this.put([x, 0, z], yaw, [
      { shape: 'box', size: [0.7, 0.3, 1.8], pos: [0, 0.15, 0], color: INK.cream, ...LOW },
      { shape: 'box', size: [0.62, 0.05, 1.2], pos: [0, 0.325, 0.26], color, ...TRIM },
      { shape: 'box', size: [0.7, 0.07, 0.75], pos: [0, 0.52, -0.62], rot: [0.6, 0, 0], color, ...TRIM },
    ]);
  }

  /** A made bed: 1 m wide, 2 m long, top at 0.55 m, pillow at local -Z. */
  bed(x: number, y: number, z: number, yaw: number, blanket: string): void {
    this.put([x, y, z], yaw, [
      { shape: 'box', size: [1, 0.55, 2], pos: [0, 0.275, 0], color: INK.cream },
      { shape: 'box', size: [1.04, 0.3, 1.3], pos: [0, 0.405, 0.36], color: blanket, ...TRIM },
      { shape: 'box', size: [0.7, 0.1, 0.4], pos: [0, 0.6, -0.72], color: INK.paper, ...TRIM },
      { shape: 'box', size: [1.04, 1, 0.06], pos: [0, 0.5, -1.0], color: INK.brown, ...TRIM },
    ]);
  }

  /** A low planted bed, knee high. */
  flowers(x0: number, z0: number, x1: number, z1: number, bloom: string): void {
    this.box([x0, 0, z0], [x1, 0.4, z1], INK.cream);
    this.box([x0 + 0.12, 0.4, z0 + 0.12], [x1 - 0.12, 0.5, z1 - 0.12], INK.green, LOW);
    const along = x1 - x0 > z1 - z0, len = along ? x1 - x0 : z1 - z0, n = Math.floor(len / 0.55);
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (len * (i + 0.5)) / n, w = i % 2 ? 0.14 : -0.14;
      this.pieces.push({
        shape: 'sphere', size: [0.28, 0.28, 0.28], color: i % 3 ? bloom : INK.cream, seg: 5, ...TRIM,
        pos: [(x0 + x1) / 2 + (along ? t : w), 0.6, (z0 + z1) / 2 + (along ? w : t)],
      });
    }
  }

  /** A signboard on two posts, facing `yaw`. */
  board(text: string, x: number, z: number, yaw: number, width: number, letters: number, back: string, ink: string): void {
    const h = letters * 1.9;
    this.put([x, 0, z], yaw, [
      { shape: 'box', size: [width, h, 0.08], pos: [0, 1.5 + h / 2, 0], color: back },
      ...[-1, 1].map((s): MapPiece => ({ shape: 'box', size: [0.1, 1.5 + h, 0.1], pos: [s * (width / 2 - 0.15), (1.5 + h) / 2, -0.09], color: INK.darkBrown })),
    ]);
    this.sign(text, [x + Math.sin(yaw) * 0.04, 1.5 + h / 2, z + Math.cos(yaw) * 0.04], yaw, letters, ink);
  }

  /** A round disc standing upright and facing `yaw`. */
  disc(pos: Vec3, yaw: number, d: number, thick: number, color: string, extra: Partial<MapPiece> = {}): void {
    this.put(pos, yaw, [{ shape: 'cylinder', size: [d, thick, d], pos: [0, 0, 0], rot: [Math.PI / 2, 0, 0], color, seg: 24, ...TRIM, ...extra }]);
  }
}
