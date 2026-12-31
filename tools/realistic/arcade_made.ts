/**
 * The arcade's own machines and prizes, which no free scan exists of. Each is
 * built from soft-edged shapes standing on the ground at the origin, its front
 * along +Z. Their screens are cut from the sheet whose pictures the game steps
 * through, so every machine in the place is playing.
 */
import type { Document, NodeIO } from '@gltf-transform/core';
import { frame, type Game, glyph, type Glyph, PRINT, SIGNS } from './arcade_art.ts';
import { type ArcadeLook, materials } from './arcade_paint.ts';
import { Builder, type Geometry, type V3 } from './kit.ts';
import { ball, pipe, plate, type Rect, rounded, tilt } from './mall_art.ts';
import { across, Make, ringOf, roll } from './mall_made.ts';
import { bulge, c, type Look, type NeonColour, T } from './mall_shell.ts';
import { lathe, panel, put } from './market_art.ts';
import { random } from './sculpt.ts';

type P = [number, number];

/** A picture lying on a top, its foot towards the front; the top may slope. */
const lie = (x0: number, x1: number, front: number, back: number, yFront: number, yBack: number, r: Rect): Geometry => ({
  pos: [x0, yFront, front, x1, yFront, front, x1, yBack, back, x0, yBack, back], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [r[0], r[3], r[2], r[3], r[2], r[1], r[0], r[1]], idx: [0, 1, 2, 0, 2, 3],
});
/** A round picture facing +Z. */
const disc = (r: number, uv: Rect, n = 32): Geometry => {
  const mu = (uv[0] + uv[2]) / 2, mv = (uv[1] + uv[3]) / 2, g: Geometry = { pos: [0, 0, 0], nor: [0, 0, 1], uv: [mu, mv], idx: [] };
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    g.nor.push(0, 0, 1);
    g.uv.push(mu + (Math.cos(a) * (uv[2] - uv[0])) / 2, mv - (Math.sin(a) * (uv[3] - uv[1])) / 2);
  }
  for (let i = 0; i < n; i++) g.idx.push(0, i + 1, i + 2);
  return g;
};
const lines = (name: Glyph, size: number): P[][] => glyph(name, size) as P[][];
const box = (m: Make, look: Look, tint: V3, x: P, y: P, z: P, r = 0.012) => m.box(look, tint, x[0], x[1], y[0], y[1], z[0], z[1], r);

/** An upright machine: a screen leaning back over a deck of buttons, a lit name above. */
function upright(m: Make, game: Game, body: V3, trim: NeonColour, side: Rect): void {
  const edge: P[] = [[-0.44, 0.05], [0.3, 0.05], [0.3, 0.84], [0.44, 0.97], [0.42, 1.03], [0.1, 1.13], [-0.02, 1.56], [0.28, 1.68], [0.28, 1.94], [-0.44, 1.94]];
  const sideways = (x0: number, x1: number, inset: number, tint: V3, look: Look) => {
    for (let i = 1; i + 2 < edge.length; i++) {
      const a = edge[i]!, b = edge[i + 1]!;
      m.add(look, across([[-0.44 + inset, a[1]], [a[0] - inset, a[1]], [b[0] - inset, b[1]], [-0.44 + inset, b[1]]], x0, x1), tint);
    }
  };
  for (const s of [-1, 1]) {
    sideways(s < 0 ? -0.38 : 0.35, s < 0 ? -0.35 : 0.38, 0, body, 'gloss');
    m.add(`neon_${trim}`, pipe(edge.slice(1, 9).map(([z, y]): V3 => [s * 0.365, y, z + 0.004]), 0.008, 5));
    m.add('print', put(panel(0.6, 1.2, side), [s * 0.3825, 0.8, -0.07], (s * Math.PI) / 2));
  }
  sideways(-0.35, 0.35, 0.03, T.ink, 'paint');
  m.box('paint', T.dark, -0.34, 0.34, 0, 0.06, -0.4, 0.26);
  m.add('screens', tilt(bulge(0.58, 0.4, frame(game)), -0.27), [1, 1, 1], [0, 1.345, 0.042]);
  for (const s of [-1, 1]) m.bar('paint', T.dark, [[s * 0.315, 1.12, 0.105], [s * 0.315, 1.56, -0.015]], 0.03);
  m.bar('paint', T.dark, [[-0.32, 1.125, 0.1], [0.32, 1.125, 0.1]], 0.024);
  m.show('signs', SIGNS[game], 0.68, 0.19, [0, 1.81, 0.283]);
  m.box('chrome', T.white, -0.35, 0.35, 1.675, 1.695, 0.25, 0.29, 0.004);
  const deck = (x: number, d: number): V3 => [x, 1.035 + (0.42 - d) * 0.31, d];
  const stick = deck(-0.17, 0.28);
  m.bar('chrome', T.white, [stick, [stick[0], stick[1] + 0.1, stick[2] + 0.02]], 0.01);
  m.add('gloss', ball([stick[0], stick[1] + 0.115, stick[2] + 0.022], [0.03, 0.03, 0.03], 12, 8), body);
  for (let i = 0; i < 6; i++) m.add('gloss', tilt(lathe([[0.026, 0], [0.026, 0.014], [0.02, 0.021], [0.001, 0.021]], 14), 0.3), [T.sun, T.teal, T.pink][i % 3]!, deck(0.03 + (i % 3) * 0.075, 0.33 - (i > 2 ? 0.08 : 0)));
  m.box('paint', T.dark, -0.16, 0.16, 0.34, 0.74, 0.27, 0.312, 0.01);
  for (const x of [-0.065, 0.065]) {
    m.box('chrome', T.white, x - 0.038, x + 0.038, 0.58, 0.68, 0.3, 0.32, 0.004);
    m.box('neon_red', T.white, x - 0.015, x + 0.015, 0.6, 0.635, 0.312, 0.324, 0.003);
  }
}

/** A tall box that takes or gives something: a name lit on top, a slot, a tray. */
function kiosk(m: Make, sign: Rect, body: V3, trim: NeonColour): void {
  m.box('gloss', body, -0.3, 0.3, 0.05, 1.6, -0.24, 0.24, 0.03);
  m.box('paint', T.dark, -0.27, 0.27, 0, 0.07, -0.21, 0.21);
  m.show('signs', sign, 0.46, 0.46, [0, 1.3, 0.243]);
  m.box('chrome', T.white, -0.2, 0.2, 0.74, 0.98, 0.23, 0.256, 0.008);
  m.box('paint', T.ink, -0.14, 0.14, 0.84, 0.87, 0.25, 0.262, 0.003);
  m.show('print', PRINT.keys, 0.3, 0.15, [0, 0.62, 0.243]);
  m.box('paint', T.ink, -0.2, 0.2, 0.22, 0.44, 0.2, 0.25, 0.012);
  m.box('chrome', T.grey, -0.18, 0.18, 0.2, 0.25, 0.22, 0.3, 0.008);
  for (const s of [-1, 1]) m.neon(trim, [[[0, 0], [0, 1.45]]], [s * 0.285, 0.1, 0.246], 0.008);
}

const MADE = {
  cabGoose: (m: Make) => upright(m, 'goose', c('#2438d0'), 'sun', PRINT.side0),
  cabLlama: (m: Make) => upright(m, 'llama', c('#12907e'), 'teal', PRINT.side2),
  cabMole: (m: Make) => upright(m, 'mole', c('#a04c10'), 'sun', PRINT.side3),
  racer: (m: Make) => {
    const body = c('#c62aa0');
    box(m, 'gloss', T.ink, [-0.42, 0.42], [0, 0.12], [-0.9, 0.78], 0.03);
    box(m, 'gloss', body, [-0.3, 0.3], [0.12, 0.36], [-0.86, -0.3], 0.04);
    box(m, 'pile', T.red, [-0.25, 0.25], [0.36, 0.46], [-0.82, -0.34], 0.04);
    m.add('gloss', tilt(rounded([-0.29, 0, -0.07], [0.29, 0.86, 0.05], 0.05), -0.2), body, [0, 0.4, -0.78]);
    m.add('pile', tilt(rounded([-0.24, 0.06, 0.05], [0.24, 0.8, 0.1], 0.04), -0.2), T.red, [0, 0.4, -0.78]);
    box(m, 'gloss', body, [-0.42, 0.42], [0.12, 1.02], [0.28, 0.78], 0.04);
    box(m, 'paint', T.ink, [-0.42, 0.42], [1.02, 1.62], [0.42, 0.78], 0.03);
    m.add('screens', put(bulge(0.64, 0.46, frame('toaster')), [0, 1.32, 0.42], Math.PI));
    box(m, 'gloss', body, [-0.44, 0.44], [1.62, 1.88], [0.4, 0.8], 0.03);
    m.show('signs', SIGNS.toaster, 0.8, 0.2, [0, 1.75, 0.397], 0, Math.PI);
    m.show('signs', SIGNS.toaster, 0.8, 0.2, [0, 1.75, 0.803]);
    m.show('print', PRINT.side1, 0.6, 0.86, [0, 0.58, 0.783]);
    // The wheel, towards the seat, and two pedals.
    m.bar('chrome', T.white, [[0, 0.96, 0.3], [0, 1.02, 0.12]], 0.026);
    m.add('gloss', tilt(ringOf(0.17, 0, 0.02, 8), Math.PI / 2 - 0.32), T.ink, [0, 1.03, 0.1]);
    for (const a of [0.5, 2.6, 4.7]) m.add('chrome', tilt(pipe([[0, 0, 0], [Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16]], 0.012, 6), Math.PI / 2 - 0.32), T.white, [0, 1.03, 0.1]);
    for (const x of [-0.12, 0.1]) m.add('chrome', tilt(rounded([-0.05, 0, -0.08], [0.05, 0.02, 0.08], 0.006), 0.5), T.grey, [x, 0.18, 0.2]);
    for (const s of [-1, 1]) {
      m.bar('neon_teal', T.white, [[s * 0.425, 0.06, -0.88], [s * 0.425, 0.06, 0.76]], 0.009, 6);
      m.neon('pink', [[[0, 0.14], [0, 1.6]]], [s * 0.425, 0, 0.785], 0.009);
    }
  },
  pinball: (m: Make) => {
    const body = c('#5a2ad0'), top = (z: number) => 1.0 - ((z + 0.66) / 1.32) * 0.14;
    m.add('gloss', across([[-0.66, 0.7], [0.66, 0.56], [0.66, 0.86], [-0.66, 1.0]], -0.33, 0.33), body);
    m.add('print', lie(-0.29, 0.29, 0.62, -0.62, top(0.62) + 0.004, top(-0.62) + 0.004, PRINT.pinfield));
    for (const s of [-1, 1]) {
      m.bar('chrome', T.white, [[s * 0.315, top(0.66) + 0.012, 0.66], [s * 0.315, top(-0.66) + 0.012, -0.66]], 0.016);
      for (const z of [-0.56, 0.56]) m.bar('chrome', T.white, [[s * 0.3, 0, z], [s * 0.29, 0.62, z]], 0.02);
      m.add('gloss', roll(lathe([[0.022, 0], [0.022, 0.018], [0.001, 0.022]], 12), (-s * Math.PI) / 2), T.red, [s * 0.33, 0.72, 0.56]);
      m.show('print', PRINT.side0, 0.5, 0.2, [s * 0.332, 0.8, 0], 0, (s * Math.PI) / 2);
    }
    m.bar('chrome', T.white, [[-0.31, top(0.66) + 0.012, 0.66], [0.31, top(0.66) + 0.012, 0.66]], 0.016);
    m.bar('chrome', T.white, [[0.24, 0.7, 0.66], [0.24, 0.69, 0.76]], 0.012);
    m.add('gloss', ball([0.24, 0.69, 0.77], [0.022, 0.022, 0.022], 10, 6), T.ink);
    box(m, 'paint', T.ink, [-0.35, 0.35], [0.98, 1.74], [-0.78, -0.58], 0.025);
    m.show('signs', SIGNS.comet, 0.6, 0.6, [0, 1.39, -0.577]);
    m.add('neon_pink', pipe([[-0.33, 1.06, -0.575], [-0.33, 1.72, -0.575], [0.33, 1.72, -0.575], [0.33, 1.06, -0.575]], 0.009, 6));
    box(m, 'chrome', T.white, [-0.1, 0.1], [0.6, 0.68], [0.655, 0.675], 0.004);
  },
  airHockey: (m: Make) => {
    const body = c('#1a4ad0');
    box(m, 'gloss', body, [-1.0, 1.0], [0.16, 0.76], [-0.55, 0.55], 0.04);
    for (const x of [-0.84, 0.84]) for (const z of [-0.42, 0.42]) box(m, 'paint', T.ink, [x - 0.09, x + 0.09], [0, 0.18], [z - 0.09, z + 0.09], 0.02);
    box(m, 'gloss', T.white, [-1.0, 1.0], [0.76, 0.8], [-0.55, 0.55], 0.008);
    m.add('print', lie(-0.96, 0.96, 0.51, -0.51, 0.802, 0.802, PRINT.hockey));
    for (const s of [-1, 1]) {
      box(m, 'gloss', T.white, [-1.04, 1.04], [0.74, 0.89], [s * 0.57 - 0.04, s * 0.57 + 0.04], 0.02);
      box(m, 'gloss', T.white, [s * 1.02 - 0.04, s * 1.02 + 0.04], [0.74, 0.89], [-0.55, 0.55], 0.02);
      box(m, 'paint', T.ink, [s * 1.02 - 0.05, s * 1.02 + 0.05], [0.79, 0.86], [-0.16, 0.16], 0.008);
      m.neon(s > 0 ? 'pink' : 'teal', [[[-1.0, 0], [1.0, 0]]], [0, 0.9, s * 0.57], 0.01);
      m.turn('gloss', s > 0 ? T.red : T.blue, [[0.001, 0], [0.05, 0], [0.052, 0.012], [0.02, 0.02], [0.016, 0.05], [0.022, 0.06], [0.001, 0.064]], [s * 0.62, 0.802, s * 0.1], 16);
      m.bar('chrome', T.white, [[0, 0.88, s * 0.58], [0, 1.44, s * 0.58]], 0.016);
      m.show('print', PRINT.side2, 0.9, 0.36, [0, 0.46, s * 0.553], 0, s > 0 ? 0 : Math.PI);
    }
    m.bar('chrome', T.white, [[0, 1.44, -0.58], [0, 1.44, 0.58]], 0.016);
    box(m, 'paint', T.ink, [-0.06, 0.06], [1.38, 1.5], [-0.26, 0.26], 0.012);
    for (const s of [-1, 1]) m.neon('sun', [[[-0.22, 0], [0.22, 0]]], [s * 0.062, 1.44, 0], 0.012, (s * Math.PI) / 2);
    m.turn('gloss', T.sun, [[0.001, 0], [0.035, 0], [0.035, 0.008], [0.001, 0.008]], [-0.2, 0.802, -0.2], 14);
  },
  dance: (m: Make) => {
    const body = c('#3a1a8a');
    box(m, 'paint', T.ink, [-0.9, 0.9], [0, 0.16], [-0.2, 1.0], 0.02);
    for (const s of [-1, 1]) {
      m.add('print', lie(s * 0.44 - 0.4, s * 0.44 + 0.4, 0.82, 0.02, 0.162, 0.162, PRINT.pad));
      m.bar('chrome', T.white, [[s * 0.86, 0.16, 0.95], [s * 0.86, 1.05, 0.95], [s * 0.86, 1.05, 0.3], [s * 0.86, 0.16, 0.3]], 0.022);
      m.show('print', PRINT.grille, 0.44, 0.44, [s * 0.52, 0.56, -0.197]);
      m.neon('pink', [[[0, 0.2], [0, 1.9]]], [s * 0.89, 0, -0.195], 0.011);
      m.neon('sun', lines('star', 0.3), [s * 0.58, 1.96, -0.243], 0.009);
    }
    m.neon('teal', [[[-0.9, 0], [0.9, 0]]], [0, 0.08, 1.003], 0.01);
    box(m, 'gloss', body, [-0.9, 0.9], [0, 1.9], [-0.7, -0.2], 0.03);
    box(m, 'paint', T.ink, [-0.52, 0.52], [0.9, 1.72], [-0.22, -0.19], 0.012);
    m.add('screens', bulge(0.94, 0.7, frame('mole'), 0.02), [1, 1, 1], [0, 1.31, -0.19]);
    box(m, 'gloss', body, [-0.9, 0.9], [1.9, 2.3], [-0.66, -0.25], 0.03);
    m.show('signs', SIGNS.stomp, 0.4, 0.38, [0, 2.1, -0.247]);
  },
  hoops: (m: Make) => {
    const body = c('#c8201c');
    box(m, 'gloss', body, [-0.5, 0.5], [0, 0.62], [-1.1, 0.3], 0.03);
    box(m, 'gloss', body, [-0.5, 0.5], [0, 0.92], [0.3, 1.1], 0.03);
    m.add('paint', across([[-1.04, 1.0], [0.3, 0.62], [0.3, 0.68], [-1.04, 1.06]], -0.46, 0.46), T.ink);
    for (const s of [-1, 1]) {
      m.bar('chrome', T.white, [[s * 0.48, 0.6, -1.07], [s * 0.48, 2.4, -1.07], [s * 0.48, 2.0, 1.06], [s * 0.48, 0.9, 1.06]], 0.018);
      m.bar('chrome', T.white, [[s * 0.48, 1.5, -1.07], [s * 0.48, 1.42, 1.06]], 0.01);
      m.neon('sun', [[[-1.0, 0.06], [1.0, 0.06]]], [s * 0.505, 0, 0], 0.009, (s * Math.PI) / 2);
    }
    m.bar('chrome', T.white, [[-0.48, 2.4, -1.07], [0.48, 2.4, -1.07]], 0.018);
    m.bar('chrome', T.white, [[-0.48, 2.0, 1.06], [0.48, 2.0, 1.06]], 0.018);
    box(m, 'gloss', T.white, [-0.42, 0.42], [1.48, 2.26], [-1.09, -1.05], 0.01);
    m.show('signs', SIGNS.hoop, 0.76, 0.74, [0, 1.87, -1.047]);
    m.add('gloss', ringOf(0.17, 0, 0.013, 8), T.orange, [0, 1.6, -0.86]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; m.bar('paint', T.white, [[Math.cos(a) * 0.17, 1.6, -0.86 + Math.sin(a) * 0.17], [Math.cos(a + 0.3) * 0.11, 1.38, -0.86 + Math.sin(a + 0.3) * 0.11]], 0.004, 4); }
    for (const [x, z] of [[-0.25, 0.42], [0.02, 0.5], [0.27, 0.4]] as const) m.add('gloss', ball([x, 1.03, z], [0.115, 0.115, 0.115], 14, 9), T.orange);
    box(m, 'paint', T.ink, [-0.44, 0.44], [0.9, 0.94], [0.32, 0.62], 0.008);
    m.show('print', PRINT.side3, 0.7, 0.5, [0, 0.5, 1.103]);
    m.neon('red', lines('ring', 0.26), [0, 2.02, 1.075], 0.01);
  },
  skeeball: (m: Make) => {
    const body = c('#1a5ad0');
    box(m, 'gloss', body, [-0.4, 0.4], [0, 0.72], [-0.4, 1.5], 0.03);
    m.add('print', lie(-0.34, 0.34, 1.46, -0.38, 0.723, 0.723, PRINT.skee));
    m.add('paint', across([[-0.4, 0.72], [-0.08, 0.72], [-0.36, 0.86], [-0.4, 0.86]], -0.34, 0.34), T.ink);
    box(m, 'gloss', body, [-0.44, 0.44], [0, 1.78], [-1.1, -0.4], 0.03);
    box(m, 'paint', T.ink, [-0.38, 0.38], [0.76, 1.7], [-0.44, -0.39], 0.01);
    m.add('print', tilt(panel(0.72, 0.72, PRINT.rings), -0.42), [1, 1, 1], [0, 1.24, -0.52]);
    box(m, 'gloss', body, [-0.44, 0.44], [1.78, 2.16], [-1.1, -0.74], 0.03);
    m.show('signs', SIGNS.skee, 0.8, 0.34, [0, 1.97, -0.737]);
    for (const s of [-1, 1]) {
      m.bar('chrome', T.white, [[s * 0.38, 0.72, 1.46], [s * 0.38, 0.92, 1.4], [s * 0.38, 0.92, -0.36]], 0.014);
      m.neon('pink', [[[0, 0.78], [0, 1.74]]], [s * 0.425, 0, -0.395], 0.01);
      m.show('print', PRINT.side0, 1.2, 0.5, [s * 0.403, 0.38, 0.55], 0, (s * Math.PI) / 2);
    }
    for (const x of [-0.2, 0, 0.2]) m.add('paint', ball([x, 0.77, 1.38], [0.045, 0.045, 0.045], 10, 7), c('#6a3a1c'));
    box(m, 'paint', T.ink, [-0.3, 0.3], [0.2, 0.5], [1.47, 1.51], 0.01);
  },
  moles: (m: Make) => {
    const body = c('#2a9a2a'), fur = c('#7a4a26');
    box(m, 'gloss', body, [-0.55, 0.55], [0.04, 0.85], [-0.45, 0.45], 0.03);
    box(m, 'paint', T.dark, [-0.5, 0.5], [0, 0.06], [-0.4, 0.4]);
    m.add('print', lie(-0.5, 0.5, 0.29, -0.21, 0.853, 0.853, PRINT.moles));
    for (const [x, z] of [[-0.328, -0.07], [0.328, -0.07], [0, 0.15]] as const) {
      m.turn('pile', fur, [[0.085, 0.85], [0.085, 0.93], [0.06, 0.975], [0.001, 0.99]], [x, 0, z], 14);
      m.add('pile', ball([x, 0.93, z + 0.08], [0.03, 0.022, 0.02], 8, 6), T.pink);
      for (const s of [-1, 1]) m.add('gloss', ball([x + s * 0.035, 0.955, z + 0.065], [0.011, 0.011, 0.011], 6, 5), T.ink);
    }
    box(m, 'gloss', body, [-0.55, 0.55], [0.85, 1.6], [-0.45, -0.36], 0.02);
    m.show('signs', SIGNS.patrol, 0.9, 0.42, [0, 1.3, -0.357]);
    m.bar('walnut', [1, 1, 1], [[0.2, 0.89, 0.36], [0.5, 0.89, 0.3]], 0.016);
    m.add('pile', tilt(lathe([[0.001, -0.07], [0.05, -0.07], [0.055, -0.05], [0.055, 0.05], [0.05, 0.07], [0.001, 0.07]], 14), Math.PI / 2), T.red, [0.18, 0.91, 0.365]);
    for (const s of [-1, 1]) m.neon('sun', [[[0, 0.88], [0, 1.58]]], [s * 0.535, 0, -0.355], 0.009);
    m.show('print', PRINT.side3, 0.8, 0.44, [0, 0.46, 0.453]);
    for (const x of [-0.3, 0.3]) m.box('neon_red', T.white, x - 0.02, x + 0.02, 0.72, 0.76, 0.445, 0.458, 0.004);
  },
  wheel: (m: Make) => {
    m.turn('chrome', T.white, [[0.001, 0], [0.3, 0], [0.31, 0.02], [0.06, 0.06], [0.035, 0.1], [0.035, 1.25]]);
    m.add('gloss', tilt(lathe([[0.001, 0], [0.56, 0], [0.57, 0.03], [0.56, 0.06], [0.001, 0.06]], 36), Math.PI / 2), T.ink, [0, 1.27, -0.03]);
    m.add('signs', disc(0.53, SIGNS.wheel), [1, 1, 1], [0, 1.27, 0.032]);
    for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * 6.283; m.add('bulb', ball([Math.cos(a) * 0.548, 1.27 + Math.sin(a) * 0.548, 0.04], [0.014, 0.014, 0.014], 6, 4)); }
    m.add('gloss', plate([[-0.05, 1.9], [0, 1.78], [0.05, 1.9]], 0.03, 0.06), T.red);
    m.bar('chrome', T.white, [[0, 1.88, -0.03], [0, 1.88, 0.05]], 0.012);
    m.add('chrome', ball([0, 1.27, 0.05], [0.05, 0.05, 0.03], 12, 8), T.white);
  },
  ticketMachine: (m: Make) => kiosk(m, SIGNS.ticket, c('#e02a50'), 'sun'),
  changeMachine: (m: Make) => kiosk(m, SIGNS.change, c('#1a8a4a'), 'teal'),
  alien: (m: Make) => {
    const skin = c('#5ad84a'), belly = c('#c8f08a');
    m.add('pile', ball([0, 0.18, 0], [0.15, 0.17, 0.13], 20, 12), skin);
    m.add('pile', ball([0, 0.17, 0.05], [0.1, 0.12, 0.095], 16, 10), belly);
    m.add('pile', ball([0, 0.42, 0.01], [0.19, 0.14, 0.14], 22, 14), skin);
    for (const [x, y, r] of [[-0.09, 0.44, 0.04], [0, 0.47, 0.046], [0.09, 0.44, 0.04]] as const) {
      m.add('gloss', ball([x, y, 0.125], [r, r, r * 0.6], 12, 8), T.white);
      m.add('gloss', ball([x, y, 0.148], [r * 0.45, r * 0.45, r * 0.3], 8, 6), T.ink);
    }
    m.bar('gloss', T.ink, [[-0.06, 0.37, 0.135], [0, 0.355, 0.142], [0.06, 0.37, 0.135]], 0.006, 5);
    for (const s of [-1, 1]) {
      m.bar('pile', skin, [[s * 0.08, 0.53, 0], [s * 0.13, 0.62, 0]], 0.012, 6);
      m.add('pile', ball([s * 0.135, 0.635, 0], [0.03, 0.03, 0.03], 10, 7), T.pink);
      m.bar('pile', skin, [[s * 0.12, 0.27, 0.02], [s * 0.2, 0.2, 0.06]], 0.04, 10);
      m.add('pile', ball([s * 0.08, 0.04, 0.07], [0.06, 0.04, 0.085], 12, 8), skin);
    }
  },
  trophy: (m: Make) => {
    box(m, 'walnut', [1, 1, 1], [-0.09, 0.09], [0, 0.07], [-0.09, 0.09], 0.008);
    box(m, 'brass', T.sun, [-0.06, 0.06], [0.025, 0.05], [0.088, 0.093], 0.002);
    m.turn('brass', T.sun, [[0.06, 0.07], [0.05, 0.085], [0.018, 0.1], [0.014, 0.19], [0.03, 0.21], [0.085, 0.27], [0.105, 0.34], [0.11, 0.42], [0.1, 0.42], [0.09, 0.33], [0.001, 0.26]], [0, 0, 0], 24);
    for (const s of [-1, 1]) m.bar('brass', T.sun, [[s * 0.1, 0.39, 0], [s * 0.17, 0.38, 0], [s * 0.175, 0.31, 0], [s * 0.09, 0.27, 0]], 0.008, 8);
    m.add('brass', plate(lines('star', 0.11)[0]!.slice(0, 10).map(([x, y]): P => [x, y + 0.42]), -0.008, 0.008), T.sun);
  },
  tokenCup: (m: Make) => {
    m.turn('gloss', T.red, [[0.001, 0], [0.04, 0], [0.042, 0.004], [0.056, 0.12], [0.059, 0.125], [0.053, 0.125], [0.039, 0.008], [0.001, 0.008]], [0, 0, 0], 20);
    const r = random(9);
    for (let i = 0; i < 22; i++) { const a = r() * 6.283, d = r() * 0.036, y = 0.1 + r() * 0.03; m.add('brass', tilt(lathe([[0.001, 0], [0.014, 0], [0.014, 0.003], [0.001, 0.003]], 10), (r() - 0.5) * 1.2), T.sun, [Math.cos(a) * d, y, Math.sin(a) * d]); }
    for (const [x, z] of [[0.09, 0.03], [0.1, -0.04], [-0.085, 0.05]] as const) m.turn('brass', T.sun, [[0.001, 0], [0.014, 0], [0.014, 0.003], [0.001, 0.003]], [x, 0, z], 10);
  },
  tickets: (m: Make) => {
    const [l, t, r, b] = PRINT.tickets;
    for (let i = 0; i < 5; i++) {
      const yaw = [0.05, -0.12, 0.2, -0.04, 0.1][i]!, y = i * 0.012;
      m.add('paint', rounded([-0.13, 0, -0.035], [0.13, 0.011, 0.035], 0.002), T.sun, [0, y, 0], yaw);
      if (i === 4) m.add('print', put(lie(-0.128, 0.128, 0.033, -0.033, 0.012, 0.012, [l, t, r, b]), [0, y, 0], yaw));
    }
    // A strip running off the heap.
    const pts: V3[] = Array.from({ length: 9 }, (_, i) => [0.1 + i * 0.03, 0.05 - (i / 8) ** 2 * 0.048 + (i === 0 ? 0.006 : 0), 0.02 + Math.sin(i * 0.7) * 0.03]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, q = pts[i + 1]!, u0 = l + ((r - l) * i) / 8, u1 = l + ((r - l) * (i + 1)) / 8;
      m.add('print', { pos: [a[0], a[1], a[2] + 0.03, q[0], q[1], q[2] + 0.03, q[0], q[1], q[2] - 0.03, a[0], a[1], a[2] - 0.03], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], uv: [u0, b, u1, b, u1, t, u0, t], idx: [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2] });
    }
  },
  balloons: (m: Make) => {
    m.turn('brass', T.sun, [[0.001, 0], [0.07, 0], [0.075, 0.02], [0.03, 0.06], [0.012, 0.09], [0.001, 0.095]]);
    const tints = [T.pink, T.teal, T.sun, T.lilac, T.red, T.sky];
    [[-0.22, 1.5, 0.05], [0.2, 1.56, -0.1], [0.02, 1.68, 0.18], [-0.08, 1.4, -0.2], [0.24, 1.36, 0.14], [0, 1.52, -0.02]].forEach(([x, y, z], i) => {
      m.bar('paint', T.white, [[0, 0.09, 0], [x! * 0.5, y! * 0.55, z! * 0.5], [x!, y! - 0.17, z!]], 0.003, 4);
      m.add('gloss', ball([x!, y!, z!], [0.14, 0.17, 0.14], 16, 11), tints[i]!);
      m.turn('gloss', tints[i]!, [[0.001, -0.19], [0.016, -0.19], [0.006, -0.165]], [x!, y!, z!], 8);
    });
  },
  speaker: (m: Make) => {
    for (const a of [0.5, 2.6, 4.7]) m.bar('paint', T.ink, [[Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [0, 0.62, 0]], 0.014);
    m.bar('chrome', T.white, [[0, 0.5, 0], [0, 1.12, 0]], 0.018);
    box(m, 'paint', T.ink, [-0.2, 0.2], [1.1, 1.72], [-0.17, 0.17], 0.03);
    m.show('print', PRINT.grille, 0.34, 0.34, [0, 1.3, 0.172]);
    m.show('print', PRINT.dial, 0.16, 0.16, [0, 1.6, 0.172]);
    m.box('neon_teal', T.white, -0.17, 0.17, 1.495, 1.51, 0.165, 0.176, 0.004);
  },
} satisfies Record<string, (m: Make) => void>;
export type MadeKey = keyof typeof MADE;
/** Changes whenever a thing is drawn differently, so that stale copies are made again. */
export const madeText = (key: MadeKey): string => MADE[key].toString() + upright.toString() + kiosk.toString() + JSON.stringify([SIGNS, PRINT]);

export async function build(io: NodeIO, key: MadeKey): Promise<Document> {
  const b = new Builder(io, key), used = new Set<ArcadeLook>();
  const dry = new Make({ shape: () => {} } as unknown as Builder, (id) => { used.add(id); return null as never; });
  MADE[key](dry);
  const material = await materials(b, [...used]);
  MADE[key](new Make(b, material));
  await b.finish();
  return b.doc;
}
