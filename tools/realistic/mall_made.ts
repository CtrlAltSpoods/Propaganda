/**
 * The mall's things that no free scan exists of: arcade machines, a jukebox, a
 * rack of records, a teddy bear. Each is built from soft-edged shapes standing on
 * the ground at the origin, its front along +Z.
 */
import type { Document, NodeIO } from '@gltf-transform/core';
import { ball, type Drawing, drawing, pipe, plate, PRINT, type Rect, rounded, SCREENS, SIGNS, tilt, word } from './mall_art.ts';
import { Builder, type Geometry, type V3 } from './kit.ts';
import { ALL_LOOKS, materials } from './mall_paint.ts';
import { bulge, c, type Look, type NeonColour, SURFACES, type SurfaceId, T } from './mall_shell.ts';
import { lathe, panel, put, tube } from './market_art.ts';
import { random } from './sculpt.ts';

type P = [number, number];

export class Make {
  constructor(private readonly b: Builder, private readonly material: (id: Look) => ReturnType<Builder['plain']>) {}

  add(look: Look, g: Geometry, tint: V3 = [1, 1, 1], at: V3 = [0, 0, 0], yaw = 0): void {
    const moved = at.some((v) => v) || yaw ? put(g, at, yaw) : g, tile = look in SURFACES ? SURFACES[look as SurfaceId].tile : 1;
    const paint = look in SURFACES || look === 'print';
    this.b.shape('thing', this.material(look), tile === 1 ? moved : { ...moved, uv: moved.uv.map((v) => v / tile) }, paint ? tint : undefined);
  }

  /** A box with soft edges. */
  box(look: Look, tint: V3, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 0.012): void {
    this.add(look, rounded([x0, y0, z0], [x1, y1, z1], r), tint);
  }

  turn(look: Look, tint: V3, outline: P[], at: V3 = [0, 0, 0], sides = 24): void {
    this.add(look, lathe(outline, sides), tint, at);
  }

  bar(look: Look, tint: V3, points: V3[], r: number | ((t: number) => number), sides = 8): void {
    this.add(look, pipe(points, r, sides), tint);
  }

  /** A picture facing +Z, or leaning back by `lean`. */
  show(look: 'signs' | 'screens' | 'print', r: Rect, w: number, h: number, at: V3, lean = 0, yaw = 0): void {
    this.add(look, tilt(panel(w, h, r), -lean), [1, 1, 1], at, yaw);
  }

  neon(k: NeonColour, lines: P[][], at: V3, r = 0.008, yaw = 0): void {
    this.add(`neon_${k}`, tube(lines, r, 0), [1, 1, 1], at, yaw);
  }
}

export const ringOf = (r: number, y: number, t: number, sides = 6): Geometry => pipe(Array.from({ length: 29 }, (_, i): V3 => [Math.cos((i / 28) * Math.PI * 2) * r, y, Math.sin((i / 28) * Math.PI * 2) * r]), t, sides, false);
/** An outline seen from the side (z forward, y up) pulled across from x0 to x1. */
export const across = (outline: P[], x0: number, x1: number): Geometry => put({ ...plate(outline.map(([z, y]): P => [-z, y]).reverse(), 0, x1 - x0) }, [x0, 0, 0], Math.PI / 2);
/** Rolls a thing onto its side about Z. */
export const roll = (g: Geometry, a: number): Geometry => {
  const k = Math.cos(a), s = Math.sin(a), spin = (l: number[]) => l.map((v, i) => (i % 3 === 0 ? v * k - l[i + 1]! * s : i % 3 === 1 ? l[i - 1]! * s + v * k : v));
  return { ...g, pos: spin(g.pos), nor: spin(g.nor) };
};

function cabinet(m: Make, game: 'duck' | 'sock' | 'race', side: V3, trim: NeonColour, wheel = false): void {
  // From the side: base, sloping deck, screen that leans back, lit head.
  const edge: P[] = [[-0.4, 0.04], [0.32, 0.04], [0.32, 0.82], [0.42, 0.94], [0.4, 1.0], [0.1, 1.1], [0.0, 1.5], [0.24, 1.6], [0.24, 1.82], [-0.4, 1.82]];
  const sideways = (x0: number, x1: number, inset: number, tint: V3, look: Look) => {
    // Cut into slices, as the outline bends inwards.
    for (let i = 1; i + 2 < edge.length; i++) {
      const a = edge[i]!, b = edge[i + 1]!;
      m.add(look, across([[-0.4 + inset, a[1]], [a[0] - inset, a[1]], [b[0] - inset, b[1]], [-0.4 + inset, b[1]]], x0, x1), tint);
    }
  };
  for (const s of [-1, 1]) {
    sideways(s < 0 ? -0.36 : 0.33, s < 0 ? -0.33 : 0.36, 0, side, 'gloss');
    m.add(`neon_${trim}`, pipe(edge.slice(1, 9).map(([z, y]): V3 => [s * 0.345, y, z + 0.004]), 0.007, 5));
    m.add('print', put(panel(0.5, 0.5, PRINT.cover1), [s * 0.3625, 0.62, -0.06], (s * Math.PI) / 2));
    m.neon(trim, [[[-0.27, 0], [0.27, 0]]], [s * 0.364, 0.34, -0.06], 0.006, (s * Math.PI) / 2);
  }
  sideways(-0.33, 0.33, 0.03, T.ink, 'paint');
  m.box('paint', T.dark, -0.32, 0.32, 0, 0.05, -0.36, 0.28);
  // Screen in a moulded surround.
  const at = (t: number, off: number): V3 => [0, 1.12 + 0.36 * t, 0.075 - 0.1 * t + off];
  m.add('screens', tilt(bulge(0.52, 0.36, SCREENS[game === 'race' ? 'race' : game]), -0.25), [1, 1, 1], at(0.5, 0.0));
  for (const s of [-1, 1]) m.bar('paint', T.dark, [[s * 0.29, 1.1, 0.1], [s * 0.29, 1.5, -0.005]], 0.028);
  m.bar('paint', T.dark, [[-0.3, 1.105, 0.095], [0.3, 1.105, 0.095]], 0.022);
  m.show('screens', SCREENS[`${game}Top`], 0.64, 0.17, [0, 1.71, 0.222]);
  m.box('chrome', T.white, -0.33, 0.33, 1.6, 1.618, 0.2, 0.235, 0.004);
  // Controls.
  const deck = (x: number, d: number): V3 => [x, 1.005 + (0.41 - d) * 0.33, d];
  if (wheel) {
    const g = tilt(pipe(Array.from({ length: 25 }, (_, i): V3 => [Math.cos((i / 24) * 6.2832) * 0.14, Math.sin((i / 24) * 6.2832) * 0.14, 0]), 0.018, 8, false), -0.5);
    m.add('gloss', g, T.ink, [0, 1.13, 0.32]);
    for (const a of [0, 2.09, 4.19]) m.add('chrome', tilt(pipe([[0, 0, 0], [Math.sin(a) * 0.13, Math.cos(a) * 0.13, 0]], 0.012, 6), -0.5), T.white, [0, 1.13, 0.32]);
    m.bar('chrome', T.white, [[0, 1.02, 0.24], [0, 1.13, 0.32]], 0.022);
  } else {
    const p = deck(-0.16, 0.27);
    m.bar('chrome', T.white, [p, [p[0], p[1] + 0.09, p[2] + 0.015]], 0.009);
    m.add('gloss', ball([p[0], p[1] + 0.105, p[2] + 0.017], [0.026, 0.026, 0.026], 12, 8), T.red);
    for (let i = 0; i < 6; i++) m.add('gloss', tilt(lathe([[0.024, 0], [0.024, 0.014], [0.019, 0.02], [0.001, 0.02]], 14), 0.31), [T.red, T.sun, T.teal][i % 3]!, deck(0.02 + (i % 3) * 0.07, 0.31 - (i > 2 ? 0.075 : 0)));
  }
  // Coin door.
  m.box('paint', T.dark, -0.15, 0.15, 0.36, 0.72, 0.27, 0.31, 0.01);
  for (const x of [-0.06, 0.06]) {
    m.box('chrome', T.white, x - 0.035, x + 0.035, 0.58, 0.67, 0.3, 0.318, 0.004);
    m.box('neon_red', T.white, x - 0.014, x + 0.014, 0.6, 0.63, 0.31, 0.322, 0.003);
  }
}

const MADE = {
  arcadeDuck: (m: Make) => cabinet(m, 'duck', T.blue, 'sun'),
  arcadeSock: (m: Make) => cabinet(m, 'sock', T.red, 'pink'),
  arcadeRace: (m: Make) => cabinet(m, 'race', T.plum, 'teal', true),
  pongTable: (m: Make) => {
    m.box('walnut', [1, 1, 1], -0.38, 0.38, 0.06, 0.66, -0.27, 0.27, 0.02);
    m.box('paint', T.ink, -0.45, 0.45, 0.66, 0.72, -0.32, 0.32, 0.02);
    m.box('paint', T.dark, -0.34, 0.34, 0, 0.07, -0.23, 0.23);
    m.add('screens', { pos: [-0.25, 0.7225, 0.2, 0.25, 0.7225, 0.2, 0.25, 0.7225, -0.2, -0.25, 0.7225, -0.2], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [SCREENS.pong[0], SCREENS.pong[3], SCREENS.pong[2], SCREENS.pong[3], SCREENS.pong[2], SCREENS.pong[1], SCREENS.pong[0], SCREENS.pong[1]], idx: [0, 1, 2, 0, 2, 3] });
    for (const s of [-1, 1]) {
      m.box('chrome', T.white, s * 0.42 - 0.06, s * 0.42 + 0.06, 0.52, 0.6, -0.16, 0.16, 0.01);
      for (const z of [-0.08, 0.08]) m.add('gloss', roll(lathe([[0.03, 0], [0.03, 0.03], [0.001, 0.034]], 14), (-s * Math.PI) / 2), T.sun, [s * 0.48, 0.56, z]);
    }
    m.show('screens', SCREENS.pongTop, 0.6, 0.15, [0, 0.45, 0.273]);
  },
  claw: (m: Make) => {
    m.box('gloss', T.rose, -0.45, 0.45, 0.05, 0.82, -0.45, 0.45, 0.03);
    m.box('paint', T.dark, -0.4, 0.4, 0, 0.06, -0.4, 0.4);
    m.box('gloss', T.rose, -0.45, 0.45, 1.68, 1.98, -0.45, 0.45, 0.03);
    m.show('signs', SIGNS.claw, 0.78, 0.24, [0, 1.83, 0.453]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.box('chrome', T.white, x * 0.425 - 0.022, x * 0.425 + 0.022, 0.8, 1.7, z * 0.425 - 0.022, z * 0.425 + 0.022, 0.006);
    for (const [yaw, x, z] of [[0, 0, 0.43], [Math.PI, 0, -0.43], [Math.PI / 2, 0.43, 0], [-Math.PI / 2, -0.43, 0]] as const) m.add('glass', panel(0.8, 0.86), undefined, [x, 1.25, z], yaw);
    // A heap of little stuffed things.
    const r = random(5), tints = [T.sun, T.teal, T.lilac, T.white, T.orange, T.pink, T.sky];
    for (let i = 0; i < 26; i++) {
      const x = (r() - 0.5) * 0.66, z = (r() - 0.5) * 0.66, y = 0.86 + r() * 0.14 + 0.1 * (1 - Math.hypot(x, z)), q = 0.075 + r() * 0.03, t = tints[i % 7]!;
      m.add('pile', ball([x, y, z], [q, q * 0.95, q], 10, 7), t);
      for (const s of [-1, 1]) m.add('pile', ball([x + s * q * 0.7, y + q * 0.8, z], [q * 0.36, q * 0.36, q * 0.2], 7, 5), t);
      for (const s of [-1, 1]) m.add('gloss', ball([x + s * q * 0.35, y + q * 0.25, z + q * 0.88], [0.01, 0.01, 0.01], 6, 4), T.ink);
    }
    m.box('gloss', T.white, 0.16, 0.42, 0.8, 1.0, 0.16, 0.42, 0.01);
    m.bar('chrome', T.white, [[-0.42, 1.62, 0], [0.42, 1.62, 0]], 0.012);
    m.bar('chrome', T.white, [[-0.1, 1.62, 0], [-0.1, 1.4, 0]], 0.014);
    for (const a of [0, 2.09, 4.19]) m.bar('chrome', T.white, [[-0.1, 1.41, 0], [-0.1 + Math.cos(a) * 0.1, 1.34, Math.sin(a) * 0.1], [-0.1 + Math.cos(a) * 0.09, 1.25, Math.sin(a) * 0.09], [-0.1 + Math.cos(a) * 0.03, 1.21, Math.sin(a) * 0.03]], 0.008, 6);
    m.box('gloss', T.white, -0.36, 0.1, 0.74, 0.83, 0.42, 0.54, 0.02);
    m.bar('chrome', T.white, [[-0.24, 0.82, 0.48], [-0.24, 0.92, 0.49]], 0.009);
    m.add('gloss', ball([-0.24, 0.93, 0.49], [0.028, 0.028, 0.028], 12, 8), T.red);
    m.turn('gloss', T.sun, [[0.03, 0], [0.03, 0.016], [0.001, 0.02]], [-0.06, 0.83, 0.48], 14);
    m.box('paint', T.ink, 0.12, 0.38, 0.2, 0.52, 0.44, 0.456, 0.006);
    for (const s of [-1, 1]) m.neon('sun', [[[0, 0], [0, 0.86]]], [s * 0.44, 0.82, 0.46], 0.008);
  },
  gumball: (m: Make) => {
    m.turn('gloss', T.red, [[0.001, 0], [0.19, 0], [0.2, 0.02], [0.18, 0.045], [0.05, 0.09], [0.04, 0.13], [0.04, 0.6], [0.06, 0.64], [0.15, 0.67], [0.16, 0.7], [0.15, 0.88], [0.13, 0.91], [0.001, 0.91]]);
    m.turn('glass', T.white, [[0.12, 0.9], [0.19, 0.97], [0.215, 1.07], [0.2, 1.17], [0.12, 1.25]], [0, 0, 0], 28);
    m.turn('gloss', T.red, [[0.13, 1.23], [0.14, 1.26], [0.1, 1.31], [0.03, 1.33], [0.02, 1.36], [0.001, 1.365]]);
    const r = random(8), t = [T.red, T.sun, T.teal, T.white, T.pink, T.blue, T.green];
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.28, y = 0.93 + r() * 0.2, most = Math.sqrt(Math.max(0.004, 0.2 ** 2 - (y - 1.07) ** 2)) - 0.012, d = most * (0.72 + r() * 0.28);
      m.add('gloss', ball([Math.cos(a) * d, y, Math.sin(a) * d], [0.021, 0.021, 0.021], 7, 5), t[i % 7]!);
    }
    m.box('chrome', T.white, -0.06, 0.06, 0.72, 0.86, 0.13, 0.17, 0.012);
    m.bar('chrome', T.white, [[-0.035, 0.81, 0.185], [0.035, 0.81, 0.185]], 0.009);
    m.box('chrome', T.grey, -0.03, 0.03, 0.735, 0.77, 0.16, 0.182, 0.006);
  },
  photoBooth: (m: Make) => {
    m.box('gloss', T.white, -0.85, 0.85, 0.04, 2.02, -0.4, -0.35, 0.015);
    m.box('gloss', T.sun, -0.85, 0.02, 0.04, 2.02, -0.38, 0.38, 0.03);
    m.box('gloss', T.white, 0.8, 0.86, 0.04, 2.02, -0.38, 0.38, 0.02);
    m.box('gloss', T.plum, -0.86, 0.87, 1.7, 2.06, -0.4, 0.4, 0.03);
    m.box('paint', T.dark, -0.84, 0.84, 0, 0.09, -0.37, 0.37);
    m.show('signs', SIGNS.photos, 1.5, 0.3, [0, 1.88, 0.404]);
    // Curtain in folds, a stool behind it.
    const n = 48, w = 0.76, folds: P[] = Array.from({ length: n + 1 }, (_, i) => [0.03 + (w * i) / n, 0.31 + Math.sin((i / 8) * Math.PI * 2) * 0.028]);
    const g: Geometry = { pos: [], nor: [], uv: [], idx: [] };
    folds.forEach(([x, z], i) => { const s = Math.cos((i / 8) * Math.PI * 2) * 0.028 * ((Math.PI * 2 * n) / 8 / w), l = Math.hypot(1, s); for (const y of [0.62, 1.7]) { g.pos.push(x, y, z); g.nor.push(-s / l, 0, 1 / l); g.uv.push(x, -y); } });
    for (let i = 0; i < n; i++) g.idx.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
    m.add('pile', g, T.red);
    m.turn('chrome', T.white, [[0.15, 0.09], [0.15, 0.11], [0.025, 0.13], [0.025, 0.5]], [0.42, 0, 0], 16);
    m.turn('gloss', T.red, [[0.001, 0.5], [0.16, 0.5], [0.17, 0.53], [0.16, 0.56], [0.001, 0.57]], [0.42, 0, 0], 18);
    for (const [i, k] of (['cuts', 'cover4', 'toyBear'] as const).entries()) m.show('print', PRINT[k], 0.22, k === 'cuts' ? 0.11 : 0.22, [-0.62 + i * 0.26, 1.42, 0.384]);
    m.box('chrome', T.white, -0.56, -0.28, 0.86, 1.18, 0.37, 0.395, 0.01);
    m.box('paint', T.ink, -0.52, -0.32, 0.9, 1.0, 0.385, 0.4, 0.006);
    m.show('signs', SIGNS.open, 0.18, 0.1, [-0.42, 1.09, 0.398]);
    m.neon('pink', [[[-0.84, 0], [0.84, 0]]], [0, 1.695, 0.405], 0.009);
  },
  directory: (m: Make) => {
    m.box('marble', T.pink, -0.55, 0.55, 0, 0.12, -0.18, 0.18, 0.02);
    m.box('gloss', T.plum, -0.52, 0.52, 0.12, 1.86, -0.09, 0.09, 0.03);
    for (const s of [0, Math.PI]) {
      const z = s ? -0.094 : 0.094;
      m.show('signs', SIGNS.plan, 0.92, 1.12, [0, 1.08, z], 0, s);
      m.show('signs', SIGNS.open, 0.3, 0.2, [0, 0.36, z], 0, s);
      m.add('neon_sun', tube(drawing('moon', 0.14), 0.007, 0), undefined, [0, 1.68, s ? -0.1 : 0.1], s);
    }
    for (const s of [-1, 1]) m.bar('brass', T.sun, [[s * 0.53, 0.12, 0], [s * 0.53, 1.86, 0]], 0.022);
  },
  drinks: (m: Make) => {
    m.box('gloss', T.red, -0.47, 0.47, 0.08, 1.86, -0.38, 0.34, 0.035);
    m.box('paint', T.dark, -0.44, 0.44, 0, 0.1, -0.35, 0.3);
    m.box('paint', T.ink, -0.42, 0.42, 0.56, 1.8, 0.32, 0.346, 0.01);
    m.show('signs', SIGNS.drinks, 0.8, 0.2, [0, 1.68, 0.35]);
    m.show('signs', SIGNS.cans, 0.56, 0.92, [-0.12, 1.08, 0.35]);
    m.box('chrome', T.white, 0.2, 0.39, 0.7, 1.5, 0.34, 0.356, 0.008);
    for (let i = 0; i < 6; i++) m.box('gloss', [T.red, T.blue, T.green, T.sun, T.plum, T.white][i]!, 0.225, 0.365, 1.38 - i * 0.075, 1.435 - i * 0.075, 0.35, 0.37, 0.008);
    m.box('paint', T.ink, 0.26, 0.33, 0.84, 0.87, 0.352, 0.36, 0.002);
    m.box('paint', T.ink, -0.32, 0.32, 0.2, 0.46, 0.33, 0.346, 0.01);
    m.box('chrome', T.grey, -0.3, 0.3, 0.3, 0.45, 0.34, 0.36, 0.008);
    for (const s of [-1, 1]) m.neon('cool', [[[0, 0], [0, 1.2]]], [s * 0.445, 0.58, 0.346], 0.008);
  },
  rocketRide: (m: Make) => {
    m.box('gloss', T.plum, -0.55, 0.55, 0, 0.3, -0.36, 0.36, 0.05);
    m.bar('chrome', T.white, [[0, 0.28, 0], [0, 0.55, 0]], 0.06, 12);
    // Lying body, nose to +X.
    m.add('gloss', roll(lathe([[0.12, -0.68], [0.2, -0.6], [0.27, -0.35], [0.29, 0], [0.26, 0.3], [0.18, 0.55], [0.07, 0.74], [0.001, 0.78]], 24), -Math.PI / 2), T.white, [0, 0.78, 0]);
    m.add('gloss', roll(lathe([[0.215, 0.46], [0.19, 0.55], [0.08, 0.745], [0.001, 0.79]], 24), -Math.PI / 2), T.red, [0, 0.78, 0]);
    for (const x of [-0.42, 0.34]) m.add('gloss', roll(lathe([[0.27, -0.03], [0.288, 0], [0.27, 0.03]], 24), -Math.PI / 2), T.teal, [x, 0.78, 0]);
    m.add('chrome', roll(lathe([[0.001, 0], [0.13, -0.09], [0.15, -0.1], [0.12, 0.02]], 20), -Math.PI / 2), T.grey, [-0.68, 0.78, 0]);
    const fin: P[] = [[-0.68, 0], [-0.3, 0], [-0.42, 0.2], [-0.74, 0.34]];
    m.add('gloss', plate(fin.slice(), -0.02, 0.02), T.red, [0, 1.0, 0]);
    for (const s of [-1, 1]) m.add('gloss', tilt(plate(fin.slice(), -0.02, 0.02), (s * 2 * Math.PI) / 3), T.red, [0, 0.78 - 0.13, s * 0.2]);
    m.box('paint', T.ink, -0.24, 0.16, 0.98, 1.09, -0.15, 0.15, 0.03);
    m.box('pile', T.red, -0.3, -0.2, 1.0, 1.32, -0.15, 0.15, 0.04);
    m.bar('chrome', T.white, [[0.14, 1.04, -0.12], [0.1, 1.24, -0.1], [0.1, 1.24, 0.1], [0.14, 1.04, 0.12]], 0.013);
    m.add('gloss', ball([0.34, 0.86, 0.22], [0.07, 0.07, 0.04], 14, 8), T.sun);
    m.box('gloss', T.sun, 0.3, 0.5, 0.3, 0.92, 0.2, 0.34, 0.02);
    m.box('chrome', T.white, 0.35, 0.45, 0.68, 0.84, 0.33, 0.35, 0.006);
    m.show('signs', SIGNS.open, 0.14, 0.09, [0.4, 0.58, 0.344]);
  },
  bin: (m: Make) => {
    m.box('terrazzo', [1, 1, 1], -0.24, 0.24, 0.03, 0.72, -0.24, 0.24, 0.03);
    m.box('paint', T.dark, -0.21, 0.21, 0, 0.04, -0.21, 0.21);
    m.box('brass', T.sun, -0.25, 0.25, 0.72, 0.76, -0.25, 0.25, 0.012);
    m.box('gloss', T.teal, -0.23, 0.23, 0.75, 0.96, -0.23, 0.23, 0.07);
    for (const yaw of [0, Math.PI]) m.add('paint', rounded([-0.13, 0.79, 0.215], [0.13, 0.88, 0.236], 0.01), T.ink, [0, 0, 0], yaw);
  },
  recordBin: (m: Make) => {
    const w = 0.55;
    for (const x of [-w + 0.03, w - 0.03]) for (const z of [-0.27, 0.27]) m.box('walnut', [1, 1, 1], x - 0.03, x + 0.03, 0, 0.62, z - 0.03, z + 0.03, 0.006);
    m.box('walnut', [1, 1, 1], -w, w, 0.14, 0.17, -0.3, 0.3, 0.006);
    m.box('walnut', [1, 1, 1], -w, w, 0.5, 0.54, -0.32, 0.32, 0.008);
    for (const z of [-0.32, 0.29]) m.box('walnut', [1, 1, 1], -w, w, 0.5, z < 0 ? 0.86 : 0.7, z, z + 0.03, 0.008);
    for (const x of [-w, -0.183, 0.155, w - 0.028]) m.add('walnut', across([[-0.32, 0.5], [0.32, 0.5], [0.32, 0.7], [-0.32, 0.86]], x, x + 0.028));
    const r = random(3), t = [T.red, T.blue, T.sun, T.plum, T.teal, T.orange, T.white];
    for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) {
      const x = -0.36 + k * 0.363, z = -0.25 + i * 0.056, up = 0.8 + r() * 0.03 - i * 0.012;
      const g = tilt(rounded([-0.15, -0.15, -0.005], [0.15, 0.15, 0.005], 0.002), -0.2);
      m.add('paint', g, t[Math.floor(r() * 7)]!, [x, up - 0.1, z]);
      m.show('print', PRINT[`cover${1 + ((i * 3 + k * 2) % 8)}` as 'cover1'], 0.296, 0.296, [x, up - 0.1, z + 0.0065], 0.2);
      if (i === 4) m.add('paint', tilt(rounded([-0.15, 0.14, -0.003], [0.15, 0.2, 0.003], 0.002), -0.2), T.white, [x, up - 0.1, z + 0.02]);
    }
  },
  clothesRack: (m: Make) => {
    for (const s of [-1, 1]) {
      m.bar('chrome', T.white, [[s * 0.6, 0.06, 0], [s * 0.6, 1.42, 0]], 0.016);
      m.bar('chrome', T.white, [[s * 0.6, 0.07, -0.24], [s * 0.6, 0.07, 0.24]], 0.016);
      for (const z of [-0.22, 0.22]) m.add('paint', ball([s * 0.6, 0.032, z], [0.03, 0.032, 0.03], 10, 6), T.ink);
    }
    m.bar('chrome', T.white, [[-0.62, 1.42, 0], [0.62, 1.42, 0]], 0.016);
    const r = random(17), t = [T.pink, T.teal, T.sun, T.plum, T.white, T.red, T.sky];
    for (let i = 0; i < 15; i++) {
      const x = -0.53 + i * 0.075, w = 0.2 + r() * 0.03, l = 0.72 + r() * 0.35, y = 1.4, f = r() * 0.05;
      const g = plate([[-w - f, -l], [w + f, -l], [w * 0.8, -0.42], [w * 1.05, -0.14], [w, -0.07], [0.05, -0.03], [-0.05, -0.03], [-w, -0.07], [-w * 1.05, -0.14], [-w * 0.8, -0.42]], -0.018, 0.018);
      m.add('pile', g, t[Math.floor(i / 2.2 + r()) % 7]!, [x, y, 0], Math.PI / 2 + (r() - 0.5) * 0.25);
      m.bar('chrome', T.white, [[x, y + 0.01, 0], [x, y - 0.035, 0]], 0.004, 5);
    }
  },
  dressForm: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.18, 0], [0.18, 0.012], [0.03, 0.03], [0.018, 0.05], [0.018, 0.75]]);
    const body = (o: P[], tint: V3, look: Look) => { const g = lathe(o, 28); for (let i = 2; i < g.pos.length; i += 3) g.pos[i]! *= 0.66; m.add(look, g, tint); };
    body([[0.34, 0.5], [0.33, 0.52], [0.27, 0.75], [0.2, 0.95], [0.155, 1.04]], T.rose, 'pile');
    body([[0.158, 1.0], [0.165, 1.04], [0.16, 1.07]], T.ink, 'gloss');
    body([[0.155, 1.05], [0.17, 1.14], [0.205, 1.25], [0.21, 1.33], [0.2, 1.4]], T.teal, 'pile');
    body([[0.2, 1.38], [0.17, 1.45], [0.08, 1.485], [0.055, 1.5], [0.05, 1.58], [0.055, 1.6], [0.001, 1.62]], T.cream, 'gloss');
    for (const s of [-1, 1]) m.add('pile', ball([s * 0.225, 1.4, 0], [0.09, 0.065, 0.1], 14, 8), T.teal);
    m.add('brass', tilt(ringOf(0.1, 0, 0.007), 0.5), T.sun, [0, 1.46, 0.02]);
  },
  popcorn: (m: Make) => {
    m.box('gloss', T.red, -0.34, 0.34, 0.3, 0.86, -0.27, 0.27, 0.02);
    m.show('signs', SIGNS.pop, 0.5, 0.42, [0, 0.58, 0.273]);
    for (const s of [-1, 1]) {
      const wheel = (r: number, t: number) => roll(ringOf(r, 0, t), Math.PI / 2);
      m.add('brass', wheel(0.24, 0.014), T.sun, [s * 0.36, 0.255, -0.04]);
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4; m.bar('brass', T.sun, [[s * 0.36, 0.255 - Math.cos(a) * 0.24, -0.04 - Math.sin(a) * 0.24], [s * 0.36, 0.255 + Math.cos(a) * 0.24, -0.04 + Math.sin(a) * 0.24]], 0.007, 5); }
      m.bar('gloss', T.ink, [[s * 0.3, 0, 0.24], [s * 0.3, 0.32, 0.24]], 0.018);
      for (const z of [-0.25, 0.25]) m.box('brass', T.sun, s * 0.32 - 0.014, s * 0.32 + 0.014, 0.86, 1.52, z - 0.014, z + 0.014, 0.004);
    }
    m.box('chrome', T.white, -0.34, 0.34, 0.86, 0.9, -0.27, 0.27, 0.008);
    for (const [yaw, x, z, w] of [[0, 0, 0.255, 0.62], [Math.PI, 0, -0.255, 0.62], [Math.PI / 2, 0.325, 0, 0.48], [-Math.PI / 2, -0.325, 0, 0.48]] as const) m.add('glass', panel(w, 0.62), undefined, [x, 1.21, z], yaw);
    m.box('gloss', T.red, -0.36, 0.36, 1.52, 1.62, -0.29, 0.29, 0.02);
    m.add('gloss', { ...plate([[-0.36, 1.62], [0.36, 1.62], [0.24, 1.74], [-0.24, 1.74]], -0.2, 0.2) }, T.white);
    m.turn('chrome', T.grey, [[0.001, 1.24], [0.1, 1.24], [0.13, 1.28], [0.13, 1.4], [0.04, 1.43], [0.02, 1.52]], [0.02, 0, 0], 18);
    const r = random(4);
    for (let i = 0; i < 170; i++) {
      const x = (r() - 0.5) * 0.56, z = (r() - 0.5) * 0.42, y = 0.9 + r() * 0.13 * (1 + 0.6 * Math.cos(x * 5));
      m.add('paint', ball([x, y, z], [0.02 + r() * 0.012, 0.018 + r() * 0.01, 0.02 + r() * 0.01], 5, 4), r() < 0.75 ? T.white : T.sun);
    }
    m.add('bulb', ball([0, 1.49, 0.12], [0.03, 0.02, 0.03], 8, 5));
  },
  jukebox: (m: Make) => {
    const arch = (r: number, h: number): P[] => [[-r, 0.08], [r, 0.08], ...Array.from({ length: 15 }, (_, i): P => [Math.cos((i / 14) * Math.PI) * r, h + Math.sin((i / 14) * Math.PI) * r * 0.92])];
    m.add('walnut', plate(arch(0.46, 1.08), -0.3, 0.2));
    m.add('gloss', plate(arch(0.41, 1.08), 0.19, 0.24), T.ink);
    for (const [r, k] of [[0.435, 'sun'], [0.395, 'pink'], [0.355, 'violet']] as const) m.add(`neon_${k}`, pipe([[-r, 0.2, 0.25], ...Array.from({ length: 19 }, (_, i): V3 => [-Math.cos((i / 18) * Math.PI) * r, 1.08 + Math.sin((i / 18) * Math.PI) * r * 0.92, 0.25]), [r, 0.2, 0.25]], 0.014, 8));
    m.show('signs', SIGNS.juke, 0.56, 0.5, [0, 1.12, 0.243]);
    m.box('chrome', T.white, -0.33, 0.33, 0.74, 0.86, 0.22, 0.32, 0.03);
    for (let i = 0; i < 10; i++) m.box('gloss', i % 2 ? T.white : T.red, -0.29 + i * 0.06, -0.24 + i * 0.06, 0.8, 0.875, 0.27, 0.315, 0.008);
    m.box('pile', T.red, -0.3, 0.3, 0.2, 0.68, 0.22, 0.25, 0.01);
    for (let i = 0; i < 5; i++) m.bar('chrome', T.white, [[-0.24 + i * 0.12, 0.2, 0.262], [-0.24 + i * 0.12, 0.68, 0.262]], 0.012);
    m.box('chrome', T.white, -0.47, 0.47, 0, 0.1, -0.31, 0.27, 0.02);
  },
  tray: (m: Make) => {
    m.box('gloss', T.orange, -0.21, 0.21, 0, 0.018, -0.15, 0.15, 0.008);
    for (const [a, b, d, e] of [[-0.21, 0.21, 0.14, 0.15], [-0.21, 0.21, -0.15, -0.14], [0.2, 0.21, -0.15, 0.15], [-0.21, -0.2, -0.15, 0.15]] as const) m.box('gloss', T.orange, a, b, 0.004, 0.032, d, e, 0.004);
    const B: V3 = [-0.1, 0.018, 0.03];
    m.turn('paint', c('#c98a44'), [[0.001, 0], [0.055, 0], [0.062, 0.01], [0.06, 0.02], [0.001, 0.02]], B, 18);
    m.turn('paint', c('#5a2e1a'), [[0.063, 0.02], [0.067, 0.03], [0.063, 0.04], [0.001, 0.04]], B, 18);
    m.add('gloss', rounded([-0.06, 0.04, -0.06], [0.06, 0.045, 0.06], 0.002), T.sun, B, 0.5);
    m.turn('paint', c('#6fae3c'), [[0.06, 0.045], [0.072, 0.049], [0.06, 0.054], [0.001, 0.054]], B, 11);
    m.turn('paint', c('#c98a44'), [[0.062, 0.053], [0.064, 0.064], [0.055, 0.084], [0.035, 0.097], [0.001, 0.102]], B, 18);
    m.turn('print', [1, 1, 1], [[0.03, 0.018], [0.042, 0.15]], [0.11, 0, -0.05], 20);
    m.turn('gloss', T.white, [[0.044, 0.148], [0.045, 0.158], [0.001, 0.16]], [0.11, 0, -0.05], 18);
    m.bar('gloss', T.red, [[0.115, 0.15, -0.05], [0.125, 0.235, -0.055]], 0.004, 6);
    m.box('gloss', T.red, 0.06, 0.15, 0.018, 0.08, 0.045, 0.085, 0.006);
    const r = random(2);
    for (let i = 0; i < 16; i++) m.bar('paint', c('#e8b850'), [[0.07 + (i % 8) * 0.01, 0.06, 0.055 + (i > 7 ? 0.018 : 0)], [0.066 + (i % 8) * 0.0115 + (r() - 0.5) * 0.01, 0.1 + r() * 0.03, 0.055 + (i > 7 ? 0.02 : 0)]], 0.0042, 4);
  },
  basket: (m: Make) => {
    const w0 = 0.17, w1 = 0.22, d0 = 0.115, d1 = 0.16, h = 0.22;
    for (const y of [0.05, 0.1, 0.15]) { const f = y / h, w = w0 + (w1 - w0) * f, d = d0 + (d1 - d0) * f; m.bar('gloss', T.red, [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d], [-w, y, -d]], 0.006, 5); }
    m.bar('gloss', T.red, [[-w1, h, -d1], [w1, h, -d1], [w1, h, d1], [-w1, h, d1], [-w1, h, -d1]], 0.012, 8);
    for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) { const f = i / 4 - 1; m.bar('gloss', T.red, [[f * w0, 0.01, s * d0], [f * w1, h, s * d1]], 0.005, 5); }
    for (let i = 1; i < 6; i++) for (const s of [-1, 1]) { const f = i / 3 - 1; m.bar('gloss', T.red, [[s * w0, 0.01, f * d0], [s * w1, h, f * d1]], 0.005, 5); }
    m.box('gloss', T.red, -w0, w0, 0, 0.014, -d0, d0, 0.005);
    m.bar('chrome', T.white, [[-w1, h, 0], [-0.13, 0.36, 0.02], [0.13, 0.36, 0.02], [w1, h, 0]], 0.006, 6);
    m.box('gloss', T.ink, -0.07, 0.07, 0.35, 0.372, 0.005, 0.035, 0.008);
    m.box('print', T.teal, -0.12, -0.02, 0.014, 0.2, -0.06, 0.04, 0.004);
    m.turn('gloss', T.sun, [[0.035, 0.014], [0.035, 0.13], [0.014, 0.16], [0.014, 0.18], [0.001, 0.182]], [0.05, 0, -0.02], 14);
    m.add('gloss', ball([0.08, 0.05, 0.06], [0.036, 0.036, 0.036], 12, 8), T.red);
  },
  queuePost: (m: Make) => {
    m.turn('brass', T.sun, [[0.001, 0], [0.17, 0], [0.175, 0.012], [0.15, 0.03], [0.05, 0.045], [0.026, 0.07], [0.026, 0.88], [0.036, 0.89], [0.036, 0.93], [0.026, 0.94]]);
    m.add('brass', ball([0, 0.975, 0], [0.045, 0.045, 0.045], 16, 10), T.sun);
    // The rope hangs looped back on its own post.
    m.bar('pile', T.red, Array.from({ length: 13 }, (_, i): V3 => { const t = (i / 12) * Math.PI; return [0.035 + Math.sin(t) * 0.07, 0.9 - (i / 12) * 0 - Math.sin(t) * 0.42 * (1 - 0.1 * i / 12), Math.cos(t) * 0.05]; }), 0.018, 8);
  },
  gameBoxes: (m: Make) => {
    const face = [PRINT.toyGame, PRINT.toyRocket, PRINT.toyRobot, PRINT.toyBear], t = [T.orange, T.night, T.blue, T.pink];
    let y = 0;
    for (const [i, h] of [0.07, 0.06, 0.055, 0.05].entries()) {
      const w = 0.2 - i * 0.012, d = 0.15 - i * 0.01, yaw = [0.02, -0.12, 0.16, -0.05][i]!;
      m.add('paint', rounded([-w, 0, -d], [w, h, d], 0.004), t[i]!, [0, y, 0], yaw);
      for (const s of [0, Math.PI]) m.add('print', put(panel(w * 1.9, h * 0.86, [face[i]![0], face[i]![1], face[i]![2], face[i]![1] + 0.06]), [0, h / 2, 0], 0), [1, 1, 1], [Math.sin(yaw + s) * (d + 0.001), y, Math.cos(yaw + s) * (d + 0.001)], yaw + s);
      y += h;
      if (i === 3) {
        const [l, a, r, b] = face[1]!;
        m.add('print', put({ pos: [-w, 0, d, w, 0, d, w, 0, -d, -w, 0, -d], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [l, b, r, b, r, a, l, a], idx: [0, 1, 2, 0, 2, 3] }, [0, y + 0.001, 0], yaw));
      }
    }
  },
  tapes: (m: Make) => {
    const t = [T.red, T.white, T.blue, T.sun, T.plum, T.teal, T.white, T.orange];
    for (let i = 0; i < 8; i++) {
      const y = i * 0.027, yaw = [0, 0.06, -0.09, 0.14, -0.04, 0.2, -0.12, 0.05][i]!, [l, a, , b] = PRINT.tapes, u = l + i / 32;
      m.add('paint', rounded([-0.1, 0, -0.06], [0.1, 0.0265, 0.06], 0.003), T.ink, [0, y, 0], yaw);
      m.add('print', { ...panel(0.198, 0.025), uv: [u, b, u, a, u + 1 / 32, a, u + 1 / 32, b] }, t[i]!, [Math.sin(yaw) * 0.061, y + 0.0133, Math.cos(yaw) * 0.061], yaw);
    }
  },
  teddy: (m: Make) => {
    const fur = c('#b07a44'), light = c('#e2bd8a');
    m.add('pile', ball([0, 0.2, 0], [0.155, 0.18, 0.135], 22, 14), fur);
    m.add('pile', ball([0, 0.19, 0.05], [0.105, 0.125, 0.1], 18, 12), light);
    m.add('pile', ball([0, 0.44, 0.02], [0.14, 0.125, 0.125], 22, 14), fur);
    m.add('pile', ball([0, 0.41, 0.125], [0.06, 0.047, 0.05], 16, 10), light);
    m.add('gloss', ball([0, 0.43, 0.172], [0.02, 0.014, 0.012], 12, 7), T.ink);
    for (const s of [-1, 1]) {
      m.add('pile', ball([s * 0.112, 0.54, 0], [0.052, 0.052, 0.03], 16, 9), fur);
      m.add('pile', ball([s * 0.112, 0.538, 0.016], [0.033, 0.033, 0.02], 12, 7), light);
      m.add('gloss', ball([s * 0.052, 0.468, 0.13], [0.014, 0.015, 0.01], 10, 7), T.ink);
      m.bar('pile', fur, [[s * 0.12, 0.31, 0.02], [s * 0.19, 0.24, 0.07], [s * 0.2, 0.17, 0.12]], (t) => 0.05 + Math.sin(t * Math.PI) * 0.006, 12);
      m.add('pile', ball([s * 0.202, 0.155, 0.125], [0.052, 0.05, 0.05], 14, 9), fur);
      m.bar('pile', fur, [[s * 0.09, 0.08, 0.04], [s * 0.13, 0.07, 0.16], [s * 0.145, 0.075, 0.2]], 0.066, 14);
      m.add('pile', ball([s * 0.146, 0.085, 0.215], [0.068, 0.082, 0.042], 14, 9), fur);
      m.add('pile', ball([s * 0.147, 0.087, 0.236], [0.045, 0.055, 0.026], 12, 7), light);
      m.add('pile', ball([s * 0.05, 0.325, 0.125], [0.046, 0.032, 0.018], 12, 7), T.red);
    }
    m.add('pile', ball([0, 0.325, 0.13], [0.018, 0.018, 0.016], 10, 6), T.red);
  },
  skateboard: (m: Make) => {
    const deck = (y: number, look: Look, tint: V3) => {
      const g = rounded([-0.4, y, -0.1], [0.4, y + 0.012, 0.1], 0.005, 1);
      // Ends turned up and rounded off.
      for (let i = 0; i < g.pos.length; i += 3) { const x = g.pos[i]!, e = Math.max(0, Math.abs(x) - 0.27); g.pos[i + 1]! += e * e * 3.2; }
      m.add(look, g, tint);
    };
    deck(0.088, 'gloss', T.rose);
    deck(0.1, 'paint', T.ink);
    for (const s of [-1, 1]) {
      m.box('chrome', T.white, s * 0.26 - 0.03, s * 0.26 + 0.03, 0.045, 0.09, -0.035, 0.035, 0.01);
      m.bar('chrome', T.white, [[s * 0.26, 0.032, -0.085], [s * 0.26, 0.032, 0.085]], 0.007);
      for (const z of [-0.085, 0.085]) m.add('gloss', pipe([[s * 0.26, 0.032, z - 0.018], [s * 0.26, 0.032, z + 0.018]], 0.032, 16), T.sun);
    }
  },
  deskSign: (m: Make) => {
    m.box('gloss', T.ink, -0.2, 0.2, 0, 0.05, -0.05, 0.05, 0.012);
    m.add('glass', panel(0.4, 0.34), undefined, [0, 0.21, 0]);
    m.neon('teal', drawing('palm' as Drawing, 0.28) as P[][], [-0.06, 0.07, 0.012], 0.007);
    m.neon('pink', drawing('moon', 0.13) as P[][], [0.12, 0.2, 0.012], 0.007);
    m.bar('paint', T.ink, [[0.18, 0.02, -0.04], [0.2, 0.012, -0.08], [0.16, 0.008, -0.11]], 0.004, 5);
  },
  stool: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.19, 0], [0.195, 0.012], [0.16, 0.03], [0.04, 0.05], [0.03, 0.08], [0.03, 0.6], [0.1, 0.62], [0.17, 0.63]]);
    m.add('chrome', ringOf(0.15, 0.22, 0.01), T.white);
    for (const a of [0, 1.57, 3.14, 4.71]) m.bar('chrome', T.white, [[0, 0.22, 0], [Math.cos(a) * 0.15, 0.22, Math.sin(a) * 0.15]], 0.007, 5);
    m.turn('chrome', T.white, [[0.18, 0.625], [0.195, 0.63], [0.195, 0.665], [0.18, 0.67]], [0, 0, 0], 28);
    m.turn('gloss', T.red, [[0.185, 0.665], [0.19, 0.69], [0.17, 0.72], [0.1, 0.732], [0.001, 0.735]], [0, 0, 0], 28);
  },
  foodTable: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.25, 0], [0.255, 0.012], [0.2, 0.03], [0.05, 0.055], [0.036, 0.08], [0.036, 0.68], [0.12, 0.705]]);
    m.turn('chrome', T.white, [[0.12, 0.7], [0.4, 0.705], [0.405, 0.712], [0.405, 0.735], [0.4, 0.742]], [0, 0, 0], 36);
    m.turn('gloss', T.mint, [[0.4, 0.74], [0.39, 0.745], [0.001, 0.745]], [0, 0, 0], 36);
  },
  foodChair: (m: Make) => {
    // One bent shell on four steel legs.
    const line: P[] = [[0.22, 0.44], [0.18, 0.455], [0, 0.44], [-0.13, 0.445], [-0.19, 0.49], [-0.22, 0.6], [-0.25, 0.83]], g: Geometry = { pos: [], nor: [], uv: [], idx: [] }, n = 8;
    const wide = [0.19, 0.205, 0.215, 0.215, 0.21, 0.205, 0.17];
    for (const s of [1, -1]) {
      const at = g.pos.length / 3;
      line.forEach(([z, y], j) => {
        const a = line[Math.max(0, j - 1)]!, b = line[Math.min(line.length - 1, j + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ny = -(b[0] - a[0]) / l, nz = (b[1] - a[1]) / l;
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * 2 - 1, curl = u * u * 0.035;
          const N: V3 = [-u * 0.3, ny, nz], q = Math.hypot(...N);
          g.pos.push(u * wide[j]!, y + ny * (curl + s * 0.005), z + nz * (curl + s * 0.005));
          g.nor.push((s * N[0]) / q, (s * N[1]) / q, (s * N[2]) / q);
          g.uv.push(u * 0.2, j * 0.12);
        }
      });
      for (let j = 0; j + 1 < line.length; j++) for (let i = 0; i < n; i++) {
        const a = at + j * (n + 1) + i, b = a + n + 1;
        g.idx.push(...(s > 0 ? [a, a + 1, b + 1, a, b + 1, b] : [a, b + 1, a + 1, a, b, b + 1]));
      }
    }
    m.add('gloss', g, T.sun);
    for (const s of [-1, 1]) m.bar('chrome', T.white, [[s * 0.21, 0, 0.21], [s * 0.15, 0.42, 0.15], [s * 0.15, 0.42, -0.13], [s * 0.21, 0, -0.22]], 0.011);
    m.bar('chrome', T.white, [[-0.15, 0.42, 0], [0.15, 0.42, 0]], 0.011);
  },
  hairDryer: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.26, 0], [0.265, 0.02], [0.05, 0.06], [0.04, 0.1], [0.04, 0.34]], [0, 0, 0.05]);
    m.box('gloss', T.teal, -0.29, 0.29, 0.34, 0.5, -0.2, 0.33, 0.06);
    m.add('gloss', tilt(rounded([-0.27, 0, -0.07], [0.27, 0.58, 0.05], 0.05), -0.16), T.teal, [0, 0.42, -0.19]);
    for (const s of [-1, 1]) {
      m.bar('chrome', T.white, [[s * 0.31, 0.38, 0.25], [s * 0.31, 0.64, 0.25], [s * 0.31, 0.66, -0.2]], 0.014);
      m.box('gloss', T.ink, s * 0.31 - 0.03, s * 0.31 + 0.03, 0.65, 0.69, -0.16, 0.24, 0.015);
    }
    m.bar('chrome', T.white, [[0, 0.5, -0.33], [0, 1.44, -0.36], [0, 1.52, -0.28], [0, 1.52, -0.1]], 0.02);
    m.turn('chrome', T.white, [[0.21, 1.2], [0.225, 1.22], [0.22, 1.34], [0.18, 1.45], [0.1, 1.52], [0.001, 1.54]], [0, 0, 0.02], 28);
    const inside = lathe([[0.001, 1.5], [0.1, 1.49], [0.17, 1.43], [0.205, 1.33], [0.21, 1.2]], 28);
    m.add('paint', inside, T.dark, [0, 0, 0.02]);
    m.add('neon_pink', ringOf(0.212, 1.21, 0.006), undefined, [0, 0, 0.02]);
  },
  scent: (m: Make) => {
    m.box('glass', T.white, -0.13, 0.13, 0.0, 0.26, -0.055, 0.055, 0.03);
    m.box('gloss', T.rose, -0.112, 0.112, 0.02, 0.2, -0.04, 0.04, 0.02);
    m.turn('brass', T.sun, [[0.04, 0.255], [0.045, 0.265], [0.045, 0.285], [0.03, 0.29]], [0, 0, 0], 18);
    m.add('gloss', ball([0, 0.34, 0], [0.06, 0.056, 0.06], 18, 12), T.plum);
    m.show('print', PRINT.cover6, 0.1, 0.1, [0, 0.12, 0.0565]);
  },
  bigCone: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.24, 0], [0.245, 0.02], [0.05, 0.05], [0.04, 0.1]]);
    m.turn('paint', c('#d09a50'), [[0.05, 0.08], [0.07, 0.12], [0.225, 0.86], [0.245, 0.87], [0.25, 0.93], [0.22, 0.94], [0.001, 0.94]]);
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) m.bar('paint', c('#a8702c'), Array.from({ length: 7 }, (_, j): V3 => { const t = j / 6, a = (i / 10) * 6.283 + s * t * 1.5, r = 0.068 + t * 0.156; return [Math.cos(a) * r, 0.12 + t * 0.73, Math.sin(a) * r]; }), 0.005, 4);
    for (const [y, r, t] of [[0.99, 0.25, T.pink], [1.16, 0.21, T.white], [1.3, 0.15, T.pink]] as const) {
      m.add('gloss', ball([0, y, 0], [r, r * 0.52, r], 24, 12), t);
      m.add('gloss', ringOf(r * 0.9, y - r * 0.24, r * 0.17, 8), t);
    }
    m.add('gloss', ball([0, 1.42, 0], [0.055, 0.055, 0.055], 14, 9), T.red);
    m.bar('paint', T.green, [[0, 1.46, 0], [0.03, 1.53, 0.01]], 0.005, 5);
    const r = random(6);
    for (let i = 0; i < 40; i++) { const a = r() * 6.28, y = 0.98 + r() * 0.1, q = 0.25 * Math.sqrt(Math.max(0, 1 - ((y - 0.99) / 0.13) ** 2)); m.add('gloss', ball([Math.cos(a) * q, y, Math.sin(a) * q], [0.012, 0.006, 0.006], 5, 4), [T.teal, T.sun, T.red, T.plum][i % 4]!); }
  },
  filing: (m: Make) => {
    m.box('paint', c('#7d8a83'), -0.23, 0.23, 0.02, 1.32, -0.3, 0.28, 0.01);
    m.box('paint', T.dark, -0.21, 0.21, 0, 0.03, -0.28, 0.26);
    for (let i = 0; i < 4; i++) {
      const y = 0.05 + i * 0.316;
      m.box('paint', c('#8d9a93'), -0.215, 0.215, y, y + 0.3, 0.27, 0.296, 0.007);
      m.box('chrome', T.white, -0.06, 0.06, y + 0.15, y + 0.17, 0.29, 0.318, 0.005);
      m.box('paint', T.white, -0.045, 0.045, y + 0.2, y + 0.235, 0.294, 0.299, 0.002);
    }
    m.box('brass', T.sun, 0.17, 0.19, 1.25, 1.27, 0.28, 0.3, 0.004);
  },
  bench: (m: Make) => {
    for (const s of [-1, 1]) m.box('marble', T.pink, s * 0.6 - 0.09, s * 0.6 + 0.09, 0, 0.36, -0.2, 0.2, 0.025);
    for (let i = 0; i < 5; i++) m.box('walnut', [1, 1, 1], -0.85, 0.85, 0.36, 0.405, -0.23 + i * 0.094, -0.15 + i * 0.094, 0.01);
    for (const s of [-1, 1]) m.bar('brass', T.sun, [[s * 0.6, 0.41, -0.22], [s * 0.6, 0.41, 0.22]], 0.006, 6);
  },
  cassettes: (m: Make) => {
    m.bar('chrome', T.white, [[0, 0, 0], [0, 1.52, 0]], 0.02);
    m.turn('gloss', T.ink, [[0.001, 0], [0.24, 0], [0.245, 0.02], [0.05, 0.05], [0.001, 0.05]]);
    const t = [T.white, T.sun, T.pink, T.teal, T.lilac, T.white];
    for (let y = 0; y < 5; y++) for (let f = 0; f < 4; f++) for (let i = 0; i < 2; i++) {
      const yaw = (f * Math.PI) / 2, k = 0.165, x = (i - 0.5) * 0.15, h = 0.3 + y * 0.24;
      const at: V3 = [Math.cos(yaw) * x + Math.sin(yaw) * k, h, -Math.sin(yaw) * x + Math.cos(yaw) * k];
      m.add('paint', rounded([-0.068, 0, -0.016], [0.068, 0.21, 0], 0.004), t[(y * 3 + f + i) % 6]!, at, yaw);
      m.add('print', panel(0.13, 0.13, PRINT[`cover${1 + ((y * 3 + f * 2 + i) % 8)}` as 'cover1']), [1, 1, 1], [at[0] + Math.sin(yaw) * 0.002, h + 0.13, at[2] + Math.cos(yaw) * 0.002], yaw);
    }
    m.box('gloss', T.red, -0.17, 0.17, 1.52, 1.7, -0.02, 0.02, 0.01);
    const s = word('TAPES', 0.09) as P[][];
    for (const yaw of [0, Math.PI]) m.add('neon_sun', tube(s, 0.006, 0.024), undefined, [0, 1.565, 0], yaw);
  },
} satisfies Record<string, (m: Make) => void>;
export type MadeKey = keyof typeof MADE;
/** Changes whenever a thing is drawn differently, so that stale copies are made again. */
export const madeText = (key: MadeKey): string => MADE[key].toString() + (key.startsWith('arcade') ? cabinet.toString() : '');

export async function build(io: NodeIO, key: MadeKey): Promise<Document> {
  const b = new Builder(io, key), used = new Set<Look>();
  const dry = new Make({ shape: () => {} } as unknown as Builder, (id) => { used.add(id); return null as never; });
  MADE[key](dry);
  const material = await materials(b, ALL_LOOKS.filter((l) => used.has(l)));
  MADE[key](new Make(b, material));
  await b.finish();
  return b.doc;
}
