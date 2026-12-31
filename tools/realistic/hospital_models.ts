/**
 * The hospital's furniture that nobody scans for free, modelled here part by
 * part in metres: beds, trolleys, the operating table and its lamp, cabinets,
 * boilers. The shapes come from the space station's workshop
 * (spacestation_shapes.ts), the worn paint, steel and cloth from
 * hospital_textures.ts. Fronts look along +Z.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type Material, type NodeIO } from '@gltf-transform/core';
import { KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { texture, type TextureSet } from './fetch.ts';
import type { Fitting } from './hospital_shell.ts';
import { DRAWN, type Drawn, HOSPITAL_CACHE, type Label, LABELS, labels } from './hospital_textures.ts';
import { type Geometry, paint, type V3 } from './kit.ts';
import { type At, hole, roundRect, Shape, skin, type Stuff, stuffed } from './spacestation_shapes.ts';
import { random } from './spacestation_textures.ts';

interface Look { drawn?: Drawn; scan?: string; tint: V3; rough?: number; metal?: number; glow?: V3; strength?: number }
const looks = {
  h_white: { drawn: 'enamel', tint: [0.8, 0.8, 0.77] },
  h_cream: { drawn: 'enamel', tint: [0.74, 0.68, 0.53] },
  h_mint: { drawn: 'enamel', tint: [0.4, 0.55, 0.46] },
  h_blue: { drawn: 'enamel', tint: [0.24, 0.35, 0.42] },
  h_grey: { drawn: 'enamel', tint: [0.3, 0.32, 0.31] },
  h_dark: { drawn: 'enamel', tint: [0.09, 0.1, 0.1] },
  h_red: { drawn: 'enamel', tint: [0.42, 0.07, 0.05] },
  h_steel: { drawn: 'steel', tint: [0.78, 0.79, 0.79] },
  h_iron: { drawn: 'steel', tint: [0.32, 0.31, 0.3] },
  h_brass: { drawn: 'steel', tint: [0.72, 0.52, 0.26] },
  h_sheet: { drawn: 'cloth', tint: [0.8, 0.79, 0.74] },
  h_blanket: { drawn: 'cloth', tint: [0.2, 0.27, 0.31] },
  h_green: { drawn: 'cloth', tint: [0.22, 0.36, 0.3] },
  h_canvas: { drawn: 'cloth', tint: [0.52, 0.47, 0.36] },
  h_bear: { drawn: 'cloth', tint: [0.4, 0.25, 0.13] },
  h_muzzle: { drawn: 'cloth', tint: [0.62, 0.48, 0.3] },
  h_rubber: { drawn: 'vinyl', tint: [0.035, 0.036, 0.037] },
  h_black: { drawn: 'vinyl', tint: [0.016, 0.017, 0.018] },
  h_vinyl: { drawn: 'vinyl', tint: [0.12, 0.21, 0.19] },
  h_ochre: { drawn: 'vinyl', tint: [0.5, 0.27, 0.07] },
  h_plastic: { drawn: 'vinyl', tint: [0.6, 0.6, 0.55] },
  h_yellow: { drawn: 'vinyl', tint: [0.6, 0.42, 0.05] },
  h_china: { tint: [0.68, 0.68, 0.63], rough: 0.2, metal: 0 },
  h_pane: { tint: [0.05, 0.065, 0.065], rough: 0.1, metal: 0 },
  h_amberBottle: { tint: [0.17, 0.065, 0.015], rough: 0.14, metal: 0 },
  h_blueBottle: { tint: [0.02, 0.05, 0.15], rough: 0.14, metal: 0 },
  h_clear: { tint: [0.34, 0.4, 0.38], rough: 0.12, metal: 0 },
  h_wood: { scan: 'dark_wooden_planks', tint: [0.95, 0.78, 0.6], rough: 1, metal: 1 },
  h_tube: { tint: [0.9, 0.95, 0.92], rough: 0.5, metal: 0, glow: [0.82, 1, 0.92], strength: 5 },
  h_deadTube: { tint: [0.42, 0.42, 0.38], rough: 0.35, metal: 0 },
  h_amber: { tint: [0.8, 0.5, 0.2], rough: 0.5, metal: 0, glow: [1, 0.55, 0.2], strength: 5 },
  h_redGlow: { tint: [0.6, 0.1, 0.05], rough: 0.5, metal: 0, glow: [1, 0.13, 0.05], strength: 4 },
  h_bulb: { tint: [0.9, 0.85, 0.7], rough: 0.5, metal: 0, glow: [1, 0.86, 0.62], strength: 6 },
  h_label: { tint: [1, 1, 1], rough: 0.6, metal: 0 },
  h_film: { tint: [0.02, 0.02, 0.02], rough: 0.25, metal: 0, glow: [1, 1, 1], strength: 1.6 },
} satisfies Record<string, Look>;
type Mat = keyof typeof looks;
const LOOKS: Record<string, Look> = looks;
/** The workshop knows only its own materials, so these go in under their own names. */
const M = Object.fromEntries(Object.keys(looks).map((k) => [k.slice(2), k])) as unknown as { [K in Mat as K extends `h_${infer R}` ? R : never]: Stuff };

const HALF = Math.PI / 2, PI = Math.PI;

/** A picture from the sheet of labels, facing +Z. `lit` ones shine: films on a light box, a screen. */
function label(s: Shape, k: Label, w: number, h: number, at: At, lit = false): void {
  const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute, [x, y, pw, ph] = LABELS[k];
  for (let i = 0; i < 4; i++) uv.setXY(i, (x + 2 + uv.getX(i) * (pw - 4)) / 1024, (y + 2 + (1 - uv.getY(i)) * (ph - 4)) / 1024);
  s.add(lit ? M.film : M.label, g, at, true);
}

/** A castor: a small rubber wheel in a fork, its top at `top`. */
function castor(s: Shape, x: number, z: number, top = 0.14, r = 0.05, turn = 0): void {
  s.add(M.rubber, new THREE.CylinderGeometry(r, r, 0.028, 18).rotateZ(HALF).rotateY(turn), [x, r, z]);
  s.add(M.steel, new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.034, 12).rotateZ(HALF).rotateY(turn), [x, r, z]);
  for (const d of [-1, 1]) s.box(M.iron, 0.005, top - r, 0.03, [x + Math.cos(turn) * d * 0.02, (top + r) / 2, z - Math.sin(turn) * d * 0.02, 0, turn, 0], 0);
  s.drum(M.iron, 0.022, 0.014, [x, top - 0.014, z], 0.003, 12);
}

/** A frame of round tube through corners, bent a little at each. */
const tube = (s: Shape, stuff: Stuff, r: number, points: V3[], steps = points.length * 7) => s.pipe(stuff, r, points, [0, 0, 0], 10, steps, 0.12);

/** Rumpled cloth hanging over a flat top: a box whose sides and top are pushed about. */
function drape(w: number, h: number, d: number, seed: number, wave = 0.012): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 22, 5, 22), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), side = 0.5 - y / h;
    const n = Math.sin(x * 11 + seed) * Math.cos(z * 9 + seed * 2) + 0.6 * Math.sin(x * 23 + z * 17 + seed * 3), hang = side * Math.sin((x + z) * 26 + seed) * 0.011;
    p.setXYZ(i, x + Math.sign(x) * hang * (Math.abs(x) > w * 0.49 ? 1 : 0), y + (y > h * 0.4 ? n * wave * 0.5 : -Math.abs(Math.sin((x - z) * 6 + seed)) * wave * 2 * side), z + Math.sign(z) * hang * (Math.abs(z) > d * 0.49 ? 1 : 0));
  }
  g.computeVertexNormals();
  return g;
}
const pillow = (s: Shape, stuff: Stuff, at: At, w = 0.58, h = 0.14, d = 0.38, seed = 2) => s.add(stuff, stuffed(w, h, d, { seed, square: 3, long: 18 }), at);

function bed(blanket: Stuff): Shape {
  const s = new Shape(), w = 0.92, l = 2.06, y = 0.5;
  // Ends of bent tube with upright bars, the head higher than the foot.
  for (const [z, h] of [[-l / 2, 1.08], [l / 2, 0.86]] as const) {
    tube(s, M.white, 0.018, [[-w / 2, 0.13, z], [-w / 2, h - 0.1, z], [-w / 2 + 0.1, h, z], [w / 2 - 0.1, h, z], [w / 2, h - 0.1, z], [w / 2, 0.13, z]], 48);
    s.bar(M.white, 0.012, [-w / 2, 0.42, z], [w / 2, 0.42, z], 8);
    s.bar(M.white, 0.012, [-w / 2, h - 0.16, z], [w / 2, h - 0.16, z], 8);
    for (let i = 1; i < 8; i++) s.bar(M.white, 0.007, [-w / 2 + (i * w) / 8, 0.42, z], [-w / 2 + (i * w) / 8, h - 0.16, z], 6);
    for (const x of [-1, 1]) castor(s, (x * w) / 2, z, 0.14, 0.048, x * z);
  }
  for (const x of [-1, 1]) s.box(M.white, 0.035, 0.05, l, [x * (w / 2 - 0.03), 0.42, 0], 0.006);
  for (let i = 0; i < 9; i++) s.box(M.iron, w - 0.08, 0.006, 0.035, [0, 0.44, -0.9 + i * 0.225], 0);
  s.add(M.sheet, stuffed(l - 0.1, 0.15, w - 0.06, { square: 7, seed: 4, long: 20 }).rotateY(HALF), [0, 0.445, 0]);
  s.add(blanket, drape(w + 0.02, 0.19, 1.24, 3), [0, y + 0.02, 0.36]);
  s.add(M.sheet, drape(w + 0.03, 0.17, 0.2, 7), [0, y + 0.038, -0.3]);
  pillow(s, M.sheet, [0, 0.565, -0.78, -0.12], 0.62, 0.14, 0.36);
  // The card at the foot.
  s.box(M.steel, 0.24, 0.32, 0.008, [0, 0.62, l / 2 + 0.026], 0.002);
  label(s, 'chart', 0.21, 0.24, [0, 0.61, l / 2 + 0.0305]);
  return s;
}

function mattress(): Shape {
  const s = new Shape();
  s.add(M.sheet, stuffed(1.86, 0.15, 0.82, { square: 8, seed: 9, long: 22 }));
  for (let i = -3; i <= 3; i++) s.add(M.blanket, stuffed(1.86, 0.15, 0.82, { square: 8, seed: 9, from: i * 0.24 - 0.012, to: i * 0.24 + 0.012, fat: 0.0015 }));
  return s;
}

function gurney(): Shape {
  const s = new Shape(), w = 0.66, l = 1.96, y = 0.8;
  for (const z of [-0.68, 0.68]) {
    for (const x of [-1, 1]) { s.bar(M.steel, 0.016, [x * 0.27, 0.15, z], [x * 0.27, y - 0.06, z], 10); castor(s, x * 0.27, z, 0.16, 0.07, x * 0.3); }
    s.bar(M.steel, 0.012, [-0.27, 0.3, z], [0.27, 0.3, z], 8);
  }
  for (const x of [-1, 1]) {
    s.bar(M.steel, 0.012, [x * 0.27, 0.3, -0.68], [x * 0.27, 0.3, 0.68], 8);
    s.bar(M.steel, 0.018, [x * 0.31, y - 0.04, -l / 2], [x * 0.31, y - 0.04, l / 2], 10);
    // The side rails: one up, one hanging down.
    const up = x === 1 ? 1 : -1, y0 = y - 0.02, y1 = y0 + up * 0.27;
    tube(s, M.steel, 0.011, [[x * 0.35, y0, -0.5], [x * 0.35, y1, -0.44], [x * 0.35, y1, 0.44], [x * 0.35, y0, 0.5]], 26);
    for (let i = -2; i <= 2; i++) s.bar(M.steel, 0.006, [x * 0.35, y0, i * 0.17], [x * 0.35, y1, i * 0.17], 6);
  }
  s.box(M.steel, w - 0.04, 0.016, 1.3, [0, 0.31, 0], 0.004);
  s.box(M.iron, w, 0.024, l, [0, y - 0.03, 0], 0.006);
  s.add(M.vinyl, stuffed(1.24, 0.09, w - 0.04, { square: 8, seed: 2, long: 14 }).rotateY(HALF), [0, y - 0.02, 0.34]);
  // The back rest stands raised.
  s.add(M.vinyl, stuffed(0.68, 0.09, w - 0.04, { square: 8, seed: 5, long: 14 }).rotateY(HALF), [0, y + 0.1, -0.56, 0.42]);
  s.box(M.iron, w - 0.06, 0.012, 0.64, [0, y + 0.092, -0.56, 0.42], 0.003);
  s.bar(M.steel, 0.01, [0, y - 0.03, -0.62], [0, y + 0.16, -0.76], 8);
  for (const z of [0.05, 0.62]) s.box(M.canvas, w + 0.005, 0.1, 0.05, [0, y + 0.028, z], 0.03, 3);
  s.add(M.sheet, drape(w - 0.02, 0.05, 0.42, 5, 0.03), [0, y + 0.085, 0.62]);
  for (const z of [-1, 1]) tube(s, M.steel, 0.012, [[-0.27, y - 0.04, z * (l / 2 - 0.02)], [-0.24, y + 0.03, z * (l / 2 + 0.05)], [0.24, y + 0.03, z * (l / 2 + 0.05)], [0.27, y - 0.04, z * (l / 2 - 0.02)]], 26);
  return s;
}

function ivStand(): Shape {
  const s = new Shape();
  for (let i = 0; i < 5; i++) { const a = (i * PI * 2) / 5; s.bar(M.steel, 0.012, [0, 0.13, 0], [Math.sin(a) * 0.27, 0.095, Math.cos(a) * 0.27], 8); castor(s, Math.sin(a) * 0.27, Math.cos(a) * 0.27, 0.1, 0.034, a); }
  s.drum(M.steel, 0.035, 0.05, [0, 0.11, 0], 0.006, 16);
  s.bar(M.steel, 0.014, [0, 0.13, 0], [0, 1.2, 0], 12);
  s.bar(M.steel, 0.009, [0, 1.1, 0], [0, 1.92, 0], 10);
  s.drum(M.black, 0.026, 0.05, [0, 1.17, 0], 0.006, 14);
  for (const x of [-1, 1]) tube(s, M.steel, 0.006, [[0, 1.91, 0], [x * 0.09, 1.93, 0], [x * 0.13, 1.88, 0], [x * 0.15, 1.92, 0]], 20);
  // A bottle on one side, an empty bag on the other, and the line down.
  s.turned(M.clear, [[0, 0], [0.012, 0.0], [0.014, 0.03], [0.045, 0.055], [0.047, 0.2], [0.04, 0.215], [0, 0.22]], [0.13, 1.64, 0], 18);
  s.ring(M.steel, 0.026, 0.003, [0.13, 1.875, 0], 16, 6);
  s.add(M.plastic, stuffed(0.24, 0.018, 0.13, { square: 5, seed: 6, long: 12 }).rotateX(HALF).rotateZ(HALF), [-0.13, 1.76, 0]);
  s.pipe(M.plastic, 0.0035, [[0.13, 1.64, 0], [0.14, 1.4, 0.03], [0.05, 1.1, 0.06], [0.1, 0.8, 0.05], [0.02, 0.7, 0.04], [-0.04, 0.95, 0.03], [-0.02, 1.17, 0.025]], [0, 0, 0], 6, 44);
  return s;
}

function operatingTable(): Shape {
  const s = new Shape(), y = 0.84;
  s.box(M.steel, 0.52, 0.09, 1.0, [0, 0.055, 0], 0.03, 3);
  s.box(M.white, 0.3, 0.12, 0.44, [0, 0.15, 0], 0.03, 3);
  s.box(M.steel, 0.2, 0.42, 0.28, [0, 0.4, 0], 0.012, 2);
  s.box(M.iron, 0.25, 0.22, 0.33, [0, 0.67, 0], 0.012, 2);
  s.pipe(M.steel, 0.013, [[0.1, 0.18, 0.2], [0.2, 0.2, 0.34], [0.24, 0.22, 0.44]], [0, 0, 0], 8, 10);
  s.box(M.rubber, 0.09, 0.02, 0.13, [0.24, 0.22, 0.46, 0.2], 0.006);
  s.turned(M.steel, [[0, 0], [0.07, 0], [0.075, 0.012], [0.07, 0.024], [0, 0.024]], [-0.13, 0.67, 0.1, 0, 0, HALF], 20);
  // Three padded parts: head, body, legs.
  for (const [z, l, t] of [[-0.86, 0.3, -0.16], [-0.16, 1.04, 0], [0.74, 0.72, 0.1]] as const) {
    const up = t ? (t < 0 ? 0.025 : -0.036) : 0;
    s.box(M.steel, 0.52, 0.02, l, [0, y - 0.045 + up, z, -t], 0.004);
    s.box(M.rubber, 0.5, 0.07, l - 0.02, [0, y + up, z, -t], 0.028, 3);
  }
  for (const x of [-1, 1]) { s.box(M.steel, 0.01, 0.03, 1.0, [x * 0.29, y - 0.045, -0.16], 0.002); for (const z of [-0.5, 0.18]) s.box(M.steel, 0.04, 0.02, 0.03, [x * 0.27, y - 0.045, z], 0.002); }
  // An arm board swung out.
  s.box(M.steel, 0.44, 0.014, 0.13, [0.48, y - 0.02, -0.38, 0, 0.16, 0], 0.003);
  s.box(M.rubber, 0.42, 0.045, 0.12, [0.49, y + 0.012, -0.38, 0, 0.16, 0], 0.018, 3);
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.drum(M.rubber, 0.035, 0.014, [x * 0.22, 0, z * 0.45], 0.003, 14);
  return s;
}

/** Instruments for a tray: thin, bright, and all in a row. */
function instruments(s: Shape, x: number, y: number, z: number, n: number, seed: number): void {
  const r = random(seed);
  for (let i = 0; i < n; i++) {
    const px = x + (i - (n - 1) / 2) * 0.042, a = (r() - 0.5) * 0.3, l = 0.12 + r() * 0.06, c = Math.cos(a), q = Math.sin(a);
    if (i % 3 === 0) s.box(M.steel, 0.009, 0.004, l, [px, y + 0.003, z, 0, a, 0], 0.001);
    else for (const d of [-1, 1]) {
      s.bar(M.steel, 0.0028, [px + q * l * 0.5 + d * 0.003, y + 0.004, z + c * l * 0.5], [px - q * l * 0.32 + d * 0.012, y + 0.004, z - c * l * 0.32], 5);
      s.add(M.steel, new THREE.TorusGeometry(0.011, 0.0024, 5, 12).rotateX(HALF), [px - q * l * 0.4 + d * 0.013, y + 0.004, z - c * l * 0.4]);
    }
  }
}

function trolley(): Shape {
  const s = new Shape(), w = 0.76, d = 0.48;
  for (const x of [-1, 1]) for (const z of [-1, 1]) { s.bar(M.steel, 0.011, [x * (w / 2 - 0.02), 0.11, z * (d / 2 - 0.02)], [x * (w / 2 - 0.02), 0.94, z * (d / 2 - 0.02)], 10); castor(s, x * (w / 2 - 0.02), z * (d / 2 - 0.02), 0.115, 0.04, x * 0.5); s.ball(M.steel, 0.014, [x * (w / 2 - 0.02), 0.945, z * (d / 2 - 0.02)], [1, 1, 1], 10); }
  for (const y of [0.24, 0.8]) {
    s.box(M.steel, w - 0.05, 0.012, d - 0.05, [0, y, 0], 0.003);
    for (const z of [-1, 1]) s.bar(M.steel, 0.006, [-w / 2 + 0.02, y + 0.055, z * (d / 2 - 0.02)], [w / 2 - 0.02, y + 0.055, z * (d / 2 - 0.02)], 8);
    for (const x of [-1, 1]) s.bar(M.steel, 0.006, [x * (w / 2 - 0.02), y + 0.055, -d / 2 + 0.02], [x * (w / 2 - 0.02), y + 0.055, d / 2 - 0.02], 8);
  }
  s.add(M.green, drape(0.44, 0.012, 0.34, 2, 0.006), [-0.1, 0.815, 0]);
  instruments(s, -0.1, 0.826, 0, 8, 3);
  // A kidney dish, a bowl and two jars.
  s.turned(M.steel, [[0, 0], [0.05, 0], [0.075, 0.045], [0.08, 0.046], [0.052, -0.003]], [0.24, 0.81, 0.1], 22);
  s.turned(M.amberBottle, [[0, 0], [0.03, 0], [0.033, 0.005], [0.033, 0.075], [0.014, 0.1], [0.014, 0.12], [0, 0.12]], [0.25, 0.806, -0.11], 16);
  s.turned(M.china, [[0, 0], [0.05, 0], [0.12, 0.07], [0.125, 0.07], [0.055, -0.004]], [-0.16, 0.25, 0.02], 26);
  s.add(M.sheet, stuffed(0.26, 0.08, 0.2, { square: 6, seed: 3, long: 10 }), [0.17, 0.246, 0]);
  return s;
}

/** Bottles and jars standing on a shelf from `x0` to `x1`. */
function bottles(s: Shape, x0: number, x1: number, y: number, z: number, high: number, seed: number, sides = 12): void {
  const r = random(seed), kinds = [M.amberBottle, M.blueBottle, M.clear, M.amberBottle, M.china] as const;
  for (let x = x0 + 0.04; x < x1 - 0.03;) {
    const a = 0.022 + r() * 0.024, h = Math.min(high, 0.09 + r() * 0.15), k = kinds[Math.floor(r() * 5)]!, px = x + a, pz = z + (r() - 0.5) * 0.05;
    x += a * 2 + 0.008 + (r() < 0.2 ? 0.12 : 0);
    if (r() < 0.12) continue;
    s.turned(k, [[a, 0], [a, h * 0.66], [a * 0.42, h * 0.82], [a * 0.42, h * 0.9]], [px, y, pz], sides);
    s.drum(k === M.china ? M.china : M.black, a * 0.5, h * 0.12, [px, y + h * 0.88, pz], 0.002, sides);
    if (k !== M.china) s.add(M.sheet, new THREE.CylinderGeometry(a + 0.0006, a + 0.0006, h * 0.3, sides, 1, true, -1, 2), [px, y + h * 0.35, pz]);
  }
}

function medicineCabinet(): Shape {
  const s = new Shape(), w = 0.86, h = 1.78, d = 0.4, f = d / 2;
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(M.white, 0.035, 0.14, 0.035, [x * (w / 2 - 0.03), 0.07, z * (f - 0.03)], 0.004);
  s.box(M.white, w, 0.03, d, [0, 0.15, 0], 0.006);
  s.box(M.white, w, 0.035, d, [0, h - 0.018, 0], 0.008);
  for (const x of [-1, 1]) s.box(M.white, 0.022, h - 0.19, d - 0.01, [x * (w / 2 - 0.012), h / 2 + 0.06, 0], 0.004);
  s.box(M.white, w - 0.03, h - 0.19, 0.012, [0, h / 2 + 0.06, -f + 0.012], 0);
  s.box(M.white, w - 0.03, 0.025, d - 0.03, [0, 0.66, 0], 0.003);
  // Solid doors below, open glazed ones above: one of them has lost its glass and stands ajar.
  for (const x of [-1, 1]) {
    s.box(M.white, w / 2 - 0.028, 0.46, 0.02, [x * (w / 4 - 0.005), 0.41, f - 0.012], 0.006);
    s.drum(M.steel, 0.012, 0.024, [x * 0.045, 0.43, f - 0.002, HALF], 0.003, 12);
  }
  const rim = (at: At) => { const p = new Shape(), dw = w / 2 - 0.028, dh = 1.02; p.slab(M.white, hole(roundRect(dw, dh, 0.006, -dh / 2), roundRect(dw - 0.08, dh - 0.08, 0.006, -dh / 2 + 0.04)), 0.02, [0, 0, 0], 0.002, 2); p.drum(M.steel, 0.01, 0.03, [-dw / 2 + 0.02, 0, 0.02, HALF], 0.002, 10); s.put(p, at); };
  rim([w / 4 - 0.005, 1.21, f - 0.024]);
  rim([-w / 2 + 0.016 + Math.cos(0.55) * (w / 4 - 0.014), 1.21, f - 0.014 + Math.sin(0.55) * (w / 4 - 0.014), 0, -0.55, PI]);
  for (const y of [0.98, 1.29]) s.box(M.clear, w - 0.05, 0.008, d - 0.06, [0, y, -0.01], 0);
  bottles(s, -w / 2 + 0.03, w / 2 - 0.03, 0.673, -0.03, 0.27, 4);
  bottles(s, -w / 2 + 0.03, w / 2 - 0.03, 0.984, -0.03, 0.26, 9);
  bottles(s, -w / 2 + 0.03, w / 2 - 0.1, 1.294, -0.03, 0.26, 15);
  return s;
}

function foldingScreen(): Shape {
  const s = new Shape(), h = 1.68, w = 0.62;
  const wing = (seed: number) => {
    const p = new Shape();
    tube(p, M.white, 0.012, [[-w / 2, 0.07, 0], [-w / 2, h, 0], [w / 2, h, 0], [w / 2, 0.07, 0]], 34);
    p.bar(M.white, 0.01, [-w / 2, 0.24, 0], [w / 2, 0.24, 0], 8);
    // Cloth gathered on two wires.
    const g = new THREE.PlaneGeometry(w - 0.04, h - 0.32, 40, 4), v = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < v.count; i++) v.setZ(i, Math.sin(v.getX(i) * 74 + seed) * 0.011 * (0.7 + 0.3 * Math.cos(v.getY(i) * 3)));
    g.computeVertexNormals();
    const back = g.clone().rotateY(PI);
    p.add(M.green, g, [0, h / 2 + 0.11, 0.002]).add(M.green, back, [0, h / 2 + 0.11, -0.002]);
    for (const x of [-1, 1]) p.add(M.rubber, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 14).rotateZ(HALF), [(x * w) / 2, 0.03, 0]);
    return p;
  };
  s.put(wing(1), [0, 0, 0]);
  s.put(wing(2), [-w / 2 - Math.cos(0.8) * (w / 2) - 0.02, 0, Math.sin(0.8) * (w / 2) + 0.01, 0, 0.8, 0]);
  s.put(wing(3), [w / 2 + Math.cos(0.7) * (w / 2) + 0.02, 0, Math.sin(0.7) * (w / 2) + 0.01, 0, -0.7, 0]);
  return s;
}

function bedsideLocker(): Shape {
  const s = new Shape(), w = 0.46, h = 0.84, d = 0.44, f = d / 2;
  s.box(M.cream, w, h - 0.14, d - 0.02, [0, h / 2 + 0.05, -0.01], 0.012);
  s.box(M.cream, w + 0.03, 0.022, d + 0.01, [0, h - 0.01, 0], 0.008, 2);
  for (const x of [-1, 1]) for (const z of [-1, 1]) castor(s, x * (w / 2 - 0.05), z * (f - 0.06), 0.13, 0.036, x);
  s.box(M.black, w - 0.06, 0.012, 0.01, [0, 0.655, f - 0.02], 0);
  s.box(M.cream, w - 0.06, 0.13, 0.018, [0, 0.735, f - 0.014], 0.005);
  s.box(M.cream, w - 0.06, 0.46, 0.018, [0, 0.41, f - 0.014], 0.005);
  for (const [x, y] of [[0, 0.735], [0.15, 0.5]] as const) { s.drum(M.steel, 0.016, 0.022, [x, y, f - 0.006, HALF], 0.004, 14); }
  for (const x of [-1, 1]) s.bar(M.steel, 0.008, [x * (w / 2 + 0.018), 0.62, -0.15], [x * (w / 2 + 0.018), 0.62, 0.15], 8);
  s.turned(M.clear, [[0, 0], [0.03, 0], [0.036, 0.1], [0.033, 0.1], [0.028, 0.006]], [-0.1, h + 0.001, 0.02], 18);
  return s;
}

function overbedTable(): Shape {
  const s = new Shape(), y = 0.88;
  for (const z of [-0.18, 0.18]) { s.box(M.white, 0.68, 0.035, 0.04, [-0.02, 0.1, z], 0.008); for (const x of [-0.34, 0.3]) castor(s, x, z, 0.1, 0.034, z * 4); }
  s.box(M.white, 0.05, 0.03, 0.4, [-0.33, 0.13, 0], 0.006);
  s.box(M.white, 0.055, 0.72, 0.075, [-0.33, 0.48, 0], 0.01, 2);
  s.box(M.white, 0.5, 0.03, 0.06, [-0.1, y - 0.035, 0], 0.006);
  s.box(M.wood, 0.84, 0.022, 0.42, [0, y, 0], 0.006);
  s.box(M.steel, 0.85, 0.012, 0.43, [0, y - 0.006, 0], 0.004);
  s.box(M.plastic, 0.32, 0.016, 0.24, [0.1, y + 0.019, 0.02, 0, 0.12, 0], 0.006);
  s.turned(M.china, [[0, 0], [0.03, 0], [0.04, 0.07], [0.037, 0.07], [0.028, 0.006]], [0.2, y + 0.027, 0], 18);
  s.turned(M.china, [[0, 0.004], [0.05, 0.0], [0.095, 0.018], [0.05, 0.01], [0, 0.01]], [0.04, y + 0.027, 0.04], 24);
  return s;
}

function oxygenTrolley(): Shape {
  const s = new Shape();
  s.turned(M.dark, [[0, 0.0], [0.1, 0.0], [0.112, 0.02], [0.112, 1.08]], [0, 0.07, 0], 28);
  s.turned(M.white, [[0.112, 1.08], [0.11, 1.12], [0.085, 1.19], [0.045, 1.235], [0.03, 1.25], [0.03, 1.28], [0, 1.28]], [0, 0.07, 0], 28);
  s.box(M.brass, 0.05, 0.08, 0.05, [0, 1.38, 0], 0.01);
  s.drum(M.black, 0.035, 0.02, [0, 1.43, 0], 0.005, 16);
  s.bar(M.brass, 0.012, [0, 1.385, 0.02], [0, 1.385, 0.1], 10);
  for (const [x, a] of [[-0.05, 0.3], [0.05, -0.3]] as const) { s.drum(M.steel, 0.036, 0.026, [x, 1.4, 0.075, HALF, 0, 0], 0.004, 20); label(s, 'dial', 0.058, 0.058, [x, 1.4, 0.1018, 0, 0, a]); }
  label(s, 'gas', 0.14, 0.073, [0, 0.86, 0.1135]);
  // The frame, two wheels, and a mask on its hose.
  for (const x of [-1, 1]) { tube(s, M.grey, 0.012, [[x * 0.13, 0.09, -0.1], [x * 0.13, 0.9, -0.15], [x * 0.13, 1.18, -0.2], [x * 0.1, 1.24, -0.27]], 22); s.add(M.rubber, new THREE.TorusGeometry(0.078, 0.02, 8, 24).rotateY(HALF), [x * 0.17, 0.098, -0.1]); s.drum(M.steel, 0.05, 0.02, [x * 0.17 + 0.01, 0.098, -0.1, 0, 0, HALF], 0.004, 16); }
  s.bar(M.grey, 0.011, [-0.17, 0.098, -0.1], [0.17, 0.098, -0.1], 8);
  s.bar(M.grey, 0.011, [-0.1, 1.24, -0.27], [0.1, 1.24, -0.27], 8);
  s.box(M.grey, 0.27, 0.012, 0.25, [0, 0.062, 0.01], 0.003);
  for (const y of [0.35, 0.98]) { s.add(M.iron, new THREE.TorusGeometry(0.115, 0.006, 6, 30).rotateX(HALF), [0, y, 0]); s.bar(M.grey, 0.008, [-0.13, y, -0.12], [0.13, y, -0.12], 8); }
  s.pipe(M.black, 0.008, [[0.05, 1.36, 0.08], [0.1, 1.2, 0.17], [0.13, 0.8, 0.15], [0.16, 0.6, 0.06], [0.17, 0.85, -0.06], [0.14, 1.06, -0.14]], [0, 0, 0], 8, 40);
  s.turned(M.rubber, [[0.012, 0], [0.02, 0.012], [0.048, 0.05], [0.054, 0.075], [0.048, 0.074]], [0.14, 1.06, -0.12, 1.1, 0, 0], 18);
  return s;
}

function heartMonitor(): Shape {
  const s = new Shape(), y = 1.06;
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * HALF; s.box(M.grey, 0.045, 0.035, 0.32, [Math.sin(a) * 0.15, 0.1, Math.cos(a) * 0.15, 0, a, 0], 0.01); castor(s, Math.sin(a) * 0.28, Math.cos(a) * 0.28, 0.1, 0.036, a); }
  s.bar(M.steel, 0.022, [0, 0.1, 0], [0, y - 0.12, 0], 14);
  s.box(M.steel, 0.42, 0.02, 0.34, [0, 0.52, 0], 0.005);
  s.box(M.grey, 0.34, 0.14, 0.27, [0, 0.6, 0], 0.012);
  label(s, 'dials', 0.28, 0.11, [0, 0.6, 0.1356]);
  s.box(M.cream, 0.46, 0.36, 0.36, [0, y + 0.08, 0], 0.03, 3);
  s.box(M.black, 0.29, 0.25, 0.012, [-0.06, y + 0.1, 0.179], 0.006);
  s.add(M.pane, new THREE.SphereGeometry(0.6, 16, 10, HALF - 0.2, 0.4, HALF - 0.17, 0.34), [-0.06, y + 0.1, -0.41]);
  for (let i = 0; i < 3; i++) s.drum(M.black, 0.018, 0.022, [0.165, y + 0.18 - i * 0.08, 0.178, HALF], 0.004, 14);
  for (let i = 0; i < 5; i++) s.box(M.dark, 0.03, 0.014, 0.012, [-0.17 + i * 0.055, y - 0.055, 0.18], 0.003);
  s.pipe(M.rubber, 0.006, [[0.16, y - 0.06, 0.18], [0.2, y - 0.2, 0.22], [0.14, 0.7, 0.2], [0.24, 0.45, 0.14], [0.2, 0.7, 0.0], [0.235, y - 0.05, -0.02]], [0, 0, 0], 6, 36);
  tube(s, M.steel, 0.009, [[-0.16, y + 0.26, 0], [-0.14, y + 0.31, 0], [0.14, y + 0.31, 0], [0.16, y + 0.26, 0]], 24);
  return s;
}

function filingCabinet(paintwork: Stuff): Shape {
  const s = new Shape(), w = 0.47, h = 1.32, d = 0.6, f = d / 2;
  s.box(paintwork, w, h, d, [0, h / 2, 0], 0.008);
  for (let i = 0; i < 4; i++) {
    const y = 0.2 + i * 0.31, out = i === 2 ? 0.16 : 0;
    s.box(M.black, w - 0.03, 0.3, 0.004, [0, y, f + 0.0005], 0);
    s.box(paintwork, w - 0.045, 0.29, 0.02, [0, y, f + 0.008 + out], 0.006);
    if (out) { for (const x of [-1, 1]) s.box(M.iron, 0.004, 0.2, out, [x * (w / 2 - 0.045), y - 0.03, f + out / 2], 0); for (let k = 0; k < 7; k++) s.box(M.canvas, w - 0.11, 0.21 + (k % 3) * 0.012, 0.004, [0, y - 0.01, f + 0.02 + k * 0.019, (k % 2) * 0.05], 0); }
    s.box(M.steel, 0.13, 0.026, 0.024, [0, y - 0.05, f + 0.028 + out], 0.008);
    s.box(M.steel, 0.1, 0.055, 0.004, [0, y + 0.06, f + 0.019 + out], 0.001);
    label(s, i === 1 ? 'drawer' : 'form', 0.085, 0.042, [0, y + 0.06, f + 0.0215 + out]);
  }
  return s;
}

function laundryCart(): Shape {
  const s = new Shape(), w = 0.92, d = 0.6, h = 0.86;
  for (const x of [-1, 1]) for (const z of [-1, 1]) { s.bar(M.steel, 0.013, [x * (w / 2), 0.13, z * (d / 2)], [x * (w / 2), h, z * (d / 2)], 10); castor(s, x * (w / 2), z * (d / 2), 0.14, 0.05, x * z); }
  for (const y of [0.17, h]) { for (const z of [-1, 1]) s.bar(M.steel, 0.012, [-w / 2, y, z * (d / 2)], [w / 2, y, z * (d / 2)], 8); for (const x of [-1, 1]) s.bar(M.steel, 0.012, [x * (w / 2), y, -d / 2], [x * (w / 2), y, d / 2], 8); }
  // The bag sags between the bars.
  const g = new THREE.BoxGeometry(w - 0.03, h - 0.24, d - 0.03, 18, 8, 14), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], t = y / (h - 0.24) + 0.5, belly = Math.sin(t * PI) * 0.035;
    p.setXYZ(i, x * (1 + belly * 0.9 + Math.sin(z * 19 + y * 7) * 0.006), y - (t > 0.99 ? 0.03 + 0.02 * Math.sin(x * 8) : 0), z * (1 + belly * 1.2 + Math.sin(x * 17 + y * 5) * 0.008));
  }
  g.computeVertexNormals();
  s.add(M.canvas, g, [0, h / 2 + 0.07, 0]);
  s.add(M.canvas, new THREE.TorusGeometry(0.02, 0.012, 6, 8), [0, h, d / 2]);
  for (const [x, z, a, k] of [[-0.2, 0.05, 0.4, M.sheet], [0.18, -0.06, -0.5, M.green], [0.02, 0.08, 1.2, M.sheet], [0.24, 0.1, 0.2, M.blanket]] as const) s.add(k, stuffed(0.42, 0.18, 0.3, { seed: x * 40 + 3, square: 2.6, long: 14 }), [x, h - 0.11, z, 0.1, a, 0.1]);
  return s;
}

function mopBucket(): Shape {
  const s = new Shape();
  s.turned(M.steel, [[0, 0], [0.13, 0], [0.135, 0.01], [0.175, 0.3], [0.182, 0.305], [0.17, 0.3], [0.128, 0.014]], [0, 0.09, 0], 28);
  s.box(M.iron, 0.3, 0.02, 0.3, [0, 0.085, 0], 0.004);
  for (const x of [-1, 1]) for (const z of [-1, 1]) castor(s, x * 0.13, z * 0.13, 0.08, 0.028, x * z);
  s.turned(M.iron, [[0.09, 0], [0.12, 0.11], [0.125, 0.11], [0.095, -0.004]], [0, 0.32, 0.03], 20);
  const a: V3 = [0.02, 0.26, 0.02], b: V3 = [-0.12, 1.36, -0.2];
  s.bar(M.wood, 0.012, a, b, 10);
  for (let i = 0; i < 26; i++) { const t = i * 2.4, r = 0.02 + (i % 5) * 0.012; s.pipe(M.canvas, 0.007, [[a[0], a[1] + 0.12, a[2]], [a[0] + Math.cos(t) * r * 1.6, a[1] + 0.05, a[2] + Math.sin(t) * r * 1.6], [a[0] + Math.cos(t) * r * 1.4, a[1] - 0.1, a[2] + Math.sin(t) * r * 1.4]], [0, 0, 0], 5, 6); }
  return s;
}

function pedalBin(): Shape {
  const s = new Shape();
  s.turned(M.white, [[0, 0], [0.15, 0], [0.155, 0.01], [0.155, 0.42], [0.15, 0.43]], [0, 0.012, 0], 30);
  s.turned(M.white, [[0.16, 0], [0.162, 0.03], [0.13, 0.065], [0.05, 0.085], [0, 0.088]], [0, 0.435, 0.004, -0.09], 30);
  s.drum(M.rubber, 0.158, 0.014, [0, 0, 0], 0.003, 30);
  s.box(M.steel, 0.075, 0.01, 0.075, [0, 0.03, 0.18], 0.003);
  s.box(M.iron, 0.05, 0.05, 0.02, [0, 0.44, -0.158], 0.004);
  return s;
}

function waitingSeats(): Shape {
  const s = new Shape();
  s.box(M.iron, 1.62, 0.05, 0.05, [0, 0.36, 0], 0.006);
  for (const x of [-0.56, 0.56]) { s.box(M.iron, 0.05, 0.34, 0.05, [x, 0.19, 0], 0.005); s.box(M.iron, 0.05, 0.03, 0.48, [x, 0.018, 0], 0.006); }
  // One shell, bent from seat to back, three times.
  const line: [number, number][] = [[0.25, 0.405], [0.23, 0.43], [0.12, 0.425], [-0.04, 0.41], [-0.15, 0.425], [-0.205, 0.49], [-0.235, 0.62], [-0.27, 0.8], [-0.285, 0.86]];
  const curve = new THREE.CatmullRomCurve3(line.map(([z, y]) => new THREE.Vector3(0, y, z)));
  const shell = (side: 1 | -1) => {
    const g = new THREE.PlaneGeometry(1, 1, 12, 26), p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) + 0.5, u = p.getX(i) * 2, c = curve.getPoint(t), n = curve.getTangent(t), wide = 0.25 * (1 - Math.max(0, t - 0.82) ** 2 * 7) * (1 - Math.max(0, 0.1 - t) ** 2 * 14), lip = Math.abs(u) ** 3 * 0.035;
      p.setXYZ(i, u * wide, c.y + n.z * -(lip + side * 0.004) * -1 * -1, c.z + n.y * (lip + side * 0.004));
    }
    if (side === -1) g.setIndex(Array.from(g.index!.array).reverse());
    g.computeVertexNormals();
    return g;
  };
  for (const [i, x] of [-0.54, 0, 0.54].entries()) { const k = i === 1 ? M.vinyl : M.ochre; s.add(k, shell(1), [x, 0, 0]).add(k, shell(-1), [x, 0, 0]); s.box(M.iron, 0.2, 0.03, 0.2, [x, 0.392, 0.02], 0.004); }
  return s;
}

function scales(): Shape {
  const s = new Shape();
  s.box(M.white, 0.38, 0.08, 0.52, [0, 0.045, 0.05], 0.02, 3);
  s.box(M.rubber, 0.32, 0.01, 0.34, [0, 0.09, 0.1], 0.004);
  s.turned(M.white, [[0.045, 0], [0.03, 0.05], [0.026, 0.1], [0.026, 1.22], [0.04, 1.27], [0, 1.28]], [0, 0.08, -0.15], 18);
  s.box(M.white, 0.5, 0.03, 0.03, [0, 1.4, -0.15], 0.006);
  s.box(M.steel, 0.42, 0.022, 0.012, [0, 1.37, -0.125], 0.002);
  for (let i = 0; i < 21; i++) s.box(M.black, 0.002, i % 5 ? 0.008 : 0.016, 0.002, [-0.2 + i * 0.02, 1.37, -0.1185], 0);
  s.box(M.iron, 0.035, 0.07, 0.035, [0.07, 1.37, -0.125], 0.006);
  s.box(M.iron, 0.02, 0.05, 0.03, [-0.09, 1.395, -0.125], 0.004);
  s.box(M.steel, 0.02, 0.62, 0.012, [0, 1.62, -0.17], 0.002);
  s.box(M.steel, 0.02, 0.012, 0.26, [0, 1.84, -0.05], 0.003);
  return s;
}

function pew(): Shape {
  const s = new Shape(), w = 1.7;
  const end = new THREE.Shape();
  end.moveTo(-0.26, 0).lineTo(0.24, 0).lineTo(0.24, 0.1).quadraticCurveTo(0.17, 0.2, 0.19, 0.34).quadraticCurveTo(0.27, 0.42, 0.24, 0.6).quadraticCurveTo(0.17, 0.68, 0.08, 0.6).quadraticCurveTo(-0.06, 0.6, -0.12, 0.92).quadraticCurveTo(-0.2, 0.98, -0.28, 0.92).lineTo(-0.26, 0);
  for (const x of [-1, 1]) s.slab(M.wood, end, 0.05, [x * (w / 2) + 0.025, 0, 0, 0, -HALF, 0], 0.006, 6);
  s.box(M.wood, w - 0.03, 0.035, 0.42, [0, 0.43, 0.02, -0.04], 0.008);
  s.box(M.wood, w - 0.03, 0.4, 0.028, [0, 0.72, -0.21, -0.13], 0.006);
  s.box(M.wood, w - 0.03, 0.05, 0.05, [0, 0.935, -0.24], 0.012, 2);
  s.box(M.wood, w - 0.03, 0.12, 0.025, [0, 0.35, 0.14], 0.004);
  s.box(M.wood, w - 0.03, 0.024, 0.13, [0, 0.62, -0.3, 0.1], 0.004);
  return s;
}

function lectern(): Shape {
  const s = new Shape();
  s.box(M.wood, 0.5, 0.06, 0.42, [0, 0.03, 0], 0.012, 2);
  s.box(M.wood, 0.38, 0.05, 0.32, [0, 0.085, 0], 0.012, 2);
  s.turned(M.wood, [[0.09, 0], [0.09, 0.04], [0.055, 0.09], [0.05, 0.4], [0.065, 0.45], [0.05, 0.5], [0.05, 0.86], [0.09, 0.93]], [0, 0.11, 0], 20);
  s.box(M.wood, 0.56, 0.03, 0.44, [0, 1.1, 0, -0.42], 0.008);
  s.box(M.wood, 0.56, 0.05, 0.03, [0, 1.03, -0.21, -0.42], 0.006);
  // An open book.
  for (const x of [-1, 1]) s.box(M.sheet, 0.17, 0.022, 0.25, [x * 0.087, 1.128, 0.0, -0.42, 0, x * 0.1], 0.006);
  s.box(M.black, 0.37, 0.008, 0.27, [0, 1.119, 0.0, -0.42], 0.002);
  return s;
}

function bathtub(): Shape {
  const s = new Shape(), N = 40, inside: V3[][] = [], rings = [[0.3, 0.17, 0.55], [0.5, 0.24, 0.62], [0.72, 0.32, 0.72], [0.82, 0.365, 0.6], [0.86, 0.385, 0.57]] as const;
  // An oval tub on feet, as rings from the bottom to the rolled rim, and back down inside.
  const ring = (l: number, w: number, y: number): V3[] => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * PI * 2, c = Math.cos(a), q = Math.sin(a), k = (Math.abs(c) ** 3 + Math.abs(q) ** 3) ** (-1 / 3); return [q * k * w, y, c * k * l]; });
  void rings;
  for (const [l, w, y] of [[0.02, 0.01, 0.13], [0.5, 0.18, 0.13], [0.64, 0.26, 0.19], [0.74, 0.33, 0.36], [0.79, 0.355, 0.55], [0.85, 0.395, 0.575], [0.86, 0.405, 0.595], [0.85, 0.395, 0.612], [0.8, 0.35, 0.612], [0.77, 0.325, 0.585], [0.71, 0.3, 0.38], [0.6, 0.24, 0.22], [0.48, 0.17, 0.175], [0.02, 0.01, 0.17]] as const) inside.push(ring(l, w, y));
  const skinOf = (from: number, to: number, stuff: Stuff) => {
    const pos: number[] = [], idx: number[] = [];
    for (let k = from; k <= to; k++) for (const p of inside[k]!) pos.push(...p);
    for (let k = 0; k < to - from; k++) for (let i = 0; i < N; i++) { const a = k * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
    g.computeVertexNormals();
    s.add(stuff, g);
  };
  skinOf(0, 5, M.white);
  skinOf(5, 13, M.cream);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { s.turned(M.iron, [[0, 0], [0.035, 0.0], [0.04, 0.02], [0.022, 0.06], [0.04, 0.13], [0.03, 0.17], [0, 0.17]], [x * 0.2, 0, z * 0.5], 14); }
  for (const x of [-0.07, 0.07]) { s.bar(M.brass, 0.012, [x, 0.6, -0.83], [x, 0.7, -0.83], 10); s.bar(M.brass, 0.012, [x, 0.7, -0.83], [x, 0.69, -0.72], 10); for (const a of [0, HALF]) s.box(M.brass, 0.06, 0.01, 0.012, [x, 0.725, -0.83, 0, a, 0], 0.003); s.drum(M.brass, 0.012, 0.03, [x, 0.7, -0.83], 0.002, 10); }
  s.drum(M.iron, 0.028, 0.006, [0, 0.172, -0.42], 0.002, 16);
  return s;
}

function washer(): Shape {
  const s = new Shape(), w = 0.86, h = 1.24, d = 0.82, f = d / 2;
  s.box(M.dark, w - 0.06, 0.08, d - 0.06, [0, 0.04, 0], 0.006);
  s.box(M.mint, w, h - 0.08, d, [0, h / 2 + 0.04, 0], 0.025, 3);
  s.box(M.steel, w - 0.06, 0.2, 0.012, [0, h - 0.14, f + 0.002], 0.004);
  label(s, 'dials', 0.26, 0.17, [-0.22, h - 0.14, f + 0.009]);
  for (let i = 0; i < 3; i++) s.drum(i ? M.black : M.red, 0.022, 0.02, [0.06 + i * 0.1, h - 0.14, f + 0.006, HALF], 0.004, 16);
  // The round door, with dark glass bulging in it.
  s.turned(M.steel, [[0.2, 0], [0.31, 0], [0.32, 0.012], [0.31, 0.04], [0.25, 0.055], [0.215, 0.04], [0.2, 0.015]], [0, 0.62, f, HALF], 40);
  s.add(M.pane, new THREE.SphereGeometry(0.33, 30, 8, 0, PI * 2, 0, 0.7), [0, 0.62, f - 0.225, HALF]);
  s.box(M.steel, 0.05, 0.14, 0.045, [0.31, 0.62, f + 0.045], 0.012, 2);
  for (const y of [0.52, 0.72]) s.box(M.steel, 0.06, 0.05, 0.04, [-0.33, y, f + 0.02], 0.006);
  s.box(M.mint, 0.3, 0.12, 0.01, [0.2, 0.17, f + 0.002], 0.004);
  for (const x of [-0.25, 0.25]) s.pipe(M.iron, 0.02, [[x, h - 0.02, -0.3], [x, h + 0.06, -0.3], [x, h + 0.09, -f + 0.03]], [0, 0, 0], 8, 10);
  return s;
}

function pillows(): Shape {
  const s = new Shape();
  pillow(s, M.sheet, [0, 0, 0], 0.62, 0.15, 0.42, 1);
  pillow(s, M.sheet, [0.03, 0.12, -0.01, 0.04, 0.2, 0.02], 0.6, 0.15, 0.4, 5);
  pillow(s, M.blanket, [-0.02, 0.24, 0.02, -0.03, -0.25, -0.03], 0.56, 0.13, 0.38, 8);
  return s;
}

function teddy(): Shape {
  const s = new Shape();
  const ball = (x: number, y: number, z: number, cx: number, cy: number, cz: number, r: number, sx = 1, sy = 1, sz = 1) => (Math.hypot((x - cx) / sx, (y - cy) / sy, (z - cz) / sz) - r) * Math.min(sx, sy, sz);
  const near = (a: number, b: number, k: number) => { const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b * (1 - h) + a * h - k * h * (1 - h); };
  const fur = (x: number, y: number, z: number) => {
    // He has slumped to one side.
    const m = Math.abs(x), hx = x - 0.018, tilt = (y - 0.33) * 0.12;
    let d = ball(x, y, z, 0, 0.14, 0, 0.115, 1, 1.12, 0.9);
    d = near(d, ball(hx - tilt, y, z, 0, 0.335, 0.012, 0.092, 1.06, 0.98, 0.98), 0.03);
    d = near(d, ball(Math.abs(hx - tilt), y, z, 0.075, 0.405, 0.0, 0.033, 1, 1, 0.55), 0.012);
    d = near(d, ball(m, y, z, 0.075, 0.05, 0.12, 0.05, 0.95, 0.95, 1.9), 0.025);
    return near(d, ball(m + (y - 0.17) * 0.55, y, z, 0.125, 0.17, 0.045, 0.036, 1, 2.2, 1.1), 0.02) + Math.sin(x * 210) * Math.sin(y * 190) * Math.sin(z * 200) * 0.0011;
  };
  s.add(M.bear, skin(fur, [-0.2, -0.01, -0.15], [0.22, 0.47, 0.26], 0.0105));
  s.ball(M.muzzle, 0.043, [0.02, 0.31, 0.085], [1, 0.8, 0.85], 18);
  s.ball(M.black, 0.013, [0.02, 0.328, 0.122], [1.3, 0.9, 0.8], 12);
  // One eye is a button hanging by its thread.
  s.ball(M.black, 0.0115, [-0.018, 0.362, 0.087], [1, 1, 0.7], 12);
  s.drum(M.black, 0.012, 0.004, [0.064, 0.342, 0.09, HALF - 0.4], 0.001, 14);
  s.bar(M.muzzle, 0.0012, [0.06, 0.366, 0.084], [0.064, 0.35, 0.092], 4);
  for (const x of [-1, 1]) s.ball(M.muzzle, 0.03, [x * 0.075, 0.05, 0.2], [1, 1, 0.45], 16);
  return s;
}

function teaUrn(): Shape {
  const s = new Shape();
  s.turned(M.steel, [[0, 0.0], [0.15, 0.0], [0.155, 0.02], [0.13, 0.045], [0.145, 0.06], [0.15, 0.075], [0.15, 0.42], [0.157, 0.43], [0.157, 0.445], [0.12, 0.48], [0.03, 0.5], [0, 0.5]], [0, 0, 0], 32);
  s.ball(M.black, 0.02, [0, 0.515, 0], [1, 1, 1], 14);
  s.bar(M.brass, 0.011, [0, 0.12, 0.14], [0, 0.12, 0.2], 10);
  s.drum(M.brass, 0.013, 0.05, [0, 0.09, 0.2], 0.003, 12);
  s.box(M.black, 0.045, 0.01, 0.014, [0, 0.148, 0.2], 0.003);
  for (const x of [-1, 1]) tube(s, M.black, 0.009, [[x * 0.148, 0.36, 0], [x * 0.19, 0.36, 0], [x * 0.19, 0.28, 0], [x * 0.148, 0.28, 0]], 20);
  return s;
}

function eyeChart(): Shape {
  const s = new Shape();
  s.box(M.white, 0.46, 0.62, 0.05, [0, 1.36, 0], 0.01);
  label(s, 'eye', 0.4, 0.55, [0, 1.36, 0.0258]);
  s.bar(M.steel, 0.013, [0, 0.05, 0], [0, 1.06, 0], 12);
  s.turned(M.iron, [[0, 0], [0.19, 0], [0.195, 0.012], [0.17, 0.03], [0.04, 0.045], [0.025, 0.07], [0, 0.07]], [0, 0, 0], 28);
  s.drum(M.black, 0.022, 0.05, [0, 0.9, 0], 0.005, 14);
  return s;
}

// ---- fittings of the building

function strip(alight: boolean): Shape {
  const s = new Shape(), l = 1.3;
  s.box(M.white, l, 0.05, 0.1, [0, 0.085, 0], 0.008);
  s.box(M.white, l, 0.012, 0.17, [0, 0.06, 0], 0.003);
  for (const z of [-0.042, 0.042]) {
    if (!alight && z > 0) continue;
    s.add(alight ? M.tube : M.deadTube, new THREE.CylinderGeometry(0.013, 0.013, l - 0.1, 12).rotateZ(HALF), [0, 0.03, z]);
  }
  for (const x of [-1, 1]) s.box(M.plastic, 0.03, 0.055, 0.14, [x * (l / 2 - 0.03), 0.032, 0], 0.005);
  return s;
}

function radiator(): Shape {
  const s = new Shape(), n = 13;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.08;
    s.box(M.cream, 0.066, 0.56, 0.05, [x, 0.4, 0.035], 0.02, 2);
    s.box(M.cream, 0.066, 0.56, 0.05, [x, 0.4, -0.035], 0.02, 1);
    for (const y of [0.15, 0.65]) s.box(M.cream, 0.082, 0.07, 0.13, [x, y, 0], 0.028, 2);
  }
  for (const x of [-0.48, 0.48]) s.box(M.cream, 0.04, 0.14, 0.12, [x, 0.07, 0], 0.01);
  s.bar(M.iron, 0.013, [0.53, 0.0, 0], [0.53, 0.15, 0], 8);
  s.drum(M.brass, 0.02, 0.05, [0.53, 0.13, 0], 0.004, 12);
  s.box(M.cream, 0.02, 0.72, 0.02, [-0.4, 0.36, -0.07], 0);
  return s;
}

function sink(): Shape {
  const s = new Shape(), f = 0.25;
  s.box(M.china, 0.62, 0.18, 0.018, [0, 0.96, -f + 0.01], 0.006);
  const rim = hole(roundRect(0.62, 0.44, 0.06, -0.22), roundRect(0.5, 0.31, 0.07, -0.135));
  s.slab(M.china, rim, 0.05, [0, 0.83, -0.02, -HALF], 0.012, 8);
  s.slab(M.china, hole(roundRect(0.54, 0.36, 0.07, -0.16), roundRect(0.5, 0.31, 0.07, -0.135)), 0.14, [0, 0.7, -0.02, -HALF], 0.004, 8);
  s.box(M.china, 0.53, 0.02, 0.34, [0, 0.695, -0.04], 0.008);
  s.drum(M.iron, 0.025, 0.004, [0, 0.705, -0.02], 0.001, 14);
  s.turned(M.china, [[0.12, 0], [0.1, 0.04], [0.075, 0.2], [0.08, 0.55], [0.13, 0.69]], [0, 0, -0.08], 22);
  for (const x of [-0.16, 0.16]) { s.bar(M.steel, 0.011, [x, 0.88, -0.2], [x, 1.0, -0.2], 10); tube(s, M.steel, 0.009, [[x, 0.98, -0.2], [x, 1.0, -0.15], [x, 0.98, -0.08], [x, 0.94, -0.07]], 16); s.box(M.steel, 0.02, 0.01, 0.15, [x, 1.03, -0.15, -0.15], 0.004); }
  s.box(M.china, 0.03, 0.012, 0.03, [0, 0.886, -0.2], 0.004);
  return s;
}

function lightBox(): Shape {
  const s = new Shape();
  s.box(M.grey, 1.3, 0.6, 0.075, [0, 0.3, 0], 0.01);
  for (const [i, k] of (['chest', 'hand', 'knee'] as const).entries()) label(s, k, 0.36, 0.5, [-0.41 + i * 0.41, 0.31, 0.0383], true);
  for (let i = 0; i < 3; i++) s.box(M.steel, 0.38, 0.018, 0.012, [-0.41 + i * 0.41, 0.565, 0.04], 0.003);
  return s;
}

/** The great lamp over the table, on its jointed arm from the ceiling 7 m up. The base of the model is the lamp's lower rim. */
function theatreLamp(): Shape {
  const s = new Shape(), top = 4.55, R = 0.62;
  s.drum(M.white, 0.22, 0.07, [0, top - 0.07, 0], 0.01, 28);
  s.bar(M.white, 0.05, [0, 1.25, 0], [0, top - 0.05, 0], 16);
  s.drum(M.white, 0.085, 0.16, [0, 1.15, 0], 0.012, 22);
  s.bar(M.white, 0.034, [0, 1.22, 0], [0.62, 1.22, 0], 14);
  s.drum(M.white, 0.055, 0.12, [0.62, 1.16, 0], 0.01, 18);
  tube(s, M.white, 0.024, [[0.62, 1.2, 0], [0.7, 0.8, 0], [0.74, 0.36, 0], [0.66, 0.2, 0]], 26);
  tube(s, M.white, 0.022, [[0.66, 0.2, 0], [0.4, 0.42, 0], [0, 0.46, 0]], 18);
  s.turned(M.white, [[R - 0.02, 0.0], [R, 0.0], [R + 0.01, 0.03], [R - 0.03, 0.14], [0.42, 0.27], [0.16, 0.34], [0.12, 0.42], [0, 0.44]], [0, 0, 0], 48);
  s.turned(M.steel, [[0, 0.3], [0.2, 0.28], [0.45, 0.2], [R - 0.03, 0.06], [R - 0.02, 0.0]], [0, 0, 0], 48);
  for (let i = 0; i < 7; i++) {
    const a = (i * PI * 2) / 6, r = i === 6 ? 0 : 0.39, x = Math.cos(a) * r, z = Math.sin(a) * r, y = i === 6 ? 0.1 : 0.05, dead = i === 2 || i === 4;
    s.add(M.steel, new THREE.CylinderGeometry(0.115, 0.075, 0.1, 24, 1, true), [x, y + 0.06, z, PI]);
    s.add(M.steel, new THREE.TorusGeometry(0.115, 0.008, 8, 28).rotateX(HALF), [x, y + 0.01, z]);
    s.add(dead ? M.pane : M.bulb, new THREE.CylinderGeometry(0.108, 0.108, 0.006, 24), [x, y + 0.02, z]);
  }
  s.bar(M.steel, 0.014, [0, -0.0, 0], [0, 0.12, 0], 12);
  return s;
}

function xrayMachine(): Shape {
  const s = new Shape(), y = 0.85;
  s.box(M.dark, 0.9, 0.06, 0.6, [0, 0.03, 0.06], 0.01);
  s.box(M.mint, 0.7, 0.68, 0.46, [0, 0.4, 0.08], 0.03, 3);
  s.box(M.mint, 2.1, 0.09, 0.62, [0, y - 0.06, 0.09], 0.015, 2);
  s.box(M.black, 2.04, 0.02, 0.56, [0, y - 0.01, 0.09], 0.006);
  for (const z of [-0.23, 0.41]) s.box(M.steel, 2.1, 0.03, 0.02, [0, y - 0.02, z], 0.004);
  // The column behind it, and the arm that holds the tube over the table.
  s.box(M.steel, 2.0, 0.05, 0.1, [0, 0.03, -0.33], 0.006);
  s.box(M.mint, 0.17, 2.2, 0.14, [0.3, 1.12, -0.32], 0.02, 2);
  s.box(M.steel, 0.1, 2.05, 0.01, [0.3, 1.15, -0.247], 0.002);
  s.box(M.mint, 0.28, 0.32, 0.2, [0.3, 1.66, -0.3], 0.03, 3);
  s.bar(M.steel, 0.042, [0.3, 1.66, -0.24], [0.3, 1.66, 0.12], 16);
  s.add(M.mint, new THREE.CylinderGeometry(0.12, 0.12, 0.5, 28).rotateZ(HALF), [0.3, 1.66, 0.13]);
  for (const x of [-1, 1]) { s.add(M.dark, new THREE.SphereGeometry(0.12, 24, 10, 0, PI * 2, 0, HALF).rotateZ(-x * HALF), [0.3 + x * 0.25, 1.66, 0.13]); s.pipe(M.black, 0.021, [[0.3 + x * 0.3, 1.72, 0.12], [0.3 + x * 0.42, 1.98, 0.0], [0.3 + x * 0.3, 2.12, -0.2], [0.3 + x * 0.06, 2.2, -0.32]], [0, 0, 0], 8, 24); }
  s.turned(M.dark, [[0.11, 0], [0.11, 0.02], [0.06, 0.16], [0.06, 0.2]], [0.3, 1.36, 0.13], 26);
  s.box(M.steel, 0.24, 0.1, 0.22, [0.3, 1.34, 0.13], 0.012, 2);
  label(s, 'dials', 0.24, 0.17, [0.0, 0.52, 0.3112]);
  return s;
}

function range(): Shape {
  const s = new Shape(), w = 1.8, d = 0.85, f = d / 2, h = 0.9;
  s.box(M.dark, w - 0.06, 0.1, d - 0.08, [0, 0.05, -0.02], 0.004);
  s.box(M.steel, w, h - 0.1, d - 0.05, [0, h / 2 + 0.05, -0.02], 0.01);
  s.box(M.dark, w, 0.03, d - 0.02, [0, h, 0], 0.006);
  for (const x of [-0.6, 0, 0.6]) for (const z of [-0.2, 0.19]) { s.drum(M.iron, 0.09, 0.016, [x, h + 0.014, z], 0.004, 22); for (const a of [0, HALF]) s.box(M.iron, 0.34, 0.018, 0.018, [x, h + 0.036, z, 0, a + PI / 4, 0], 0.004); }
  for (const x of [-0.44, 0.44]) { s.box(M.dark, 0.78, 0.5, 0.025, [x, 0.4, f - 0.034], 0.01); s.box(M.pane, 0.5, 0.24, 0.004, [x, 0.42, f - 0.02], 0); s.bar(M.steel, 0.012, [x - 0.3, 0.6, f - 0.0], [x + 0.3, 0.6, f - 0.0], 10); for (const k of [-0.28, 0.28]) s.bar(M.steel, 0.008, [x + k, 0.6, f - 0.03], [x + k, 0.6, f], 6); }
  for (let i = 0; i < 8; i++) s.drum(M.black, 0.024, 0.026, [-0.77 + i * 0.22, 0.77, f - 0.05, HALF], 0.005, 16);
  return s;
}

/** Steel lockers with six heavy square doors. */
function cooler(): Shape {
  const s = new Shape(), w = 1.4, h = 2, d = 0.75, f = d / 2;
  s.box(M.dark, w - 0.05, 0.1, d - 0.08, [0, 0.05, -0.02], 0);
  s.box(M.white, w, h - 0.1, d - 0.06, [0, h / 2 + 0.05, -0.03], 0.012);
  for (let r = 0; r < 3; r++) for (const c of [-1, 1]) {
    const y = 0.4 + r * 0.61, x = c * 0.345;
    s.box(M.black, 0.66, 0.59, 0.01, [x, y, f - 0.058], 0);
    s.box(M.steel, 0.64, 0.57, 0.05, [x, y, f - 0.036], 0.014, 2);
    for (const k of [-0.19, 0.19]) s.box(M.steel, 0.09, 0.05, 0.022, [x - c * 0.27, y + k, f - 0.008], 0.005);
    s.box(M.steel, 0.05, 0.17, 0.02, [x + c * 0.25, y, f - 0.008], 0.005);
    s.bar(M.iron, 0.011, [x + c * 0.25, y - 0.06, f + 0.0], [x + c * 0.25, y + 0.09, f - 0.012], 10);
    s.box(M.steel, 0.13, 0.07, 0.004, [x, y + 0.14, f - 0.0095], 0.001);
    label(s, 'form', 0.11, 0.05, [x, y + 0.14, f - 0.0068]);
  }
  return s;
}

function boiler(): Shape {
  const s = new Shape(), r = 0.82, y = 1.12, l = 2.7;
  s.add(M.iron, new THREE.CylinderGeometry(r, r, l, 44, 1, false).rotateZ(HALF), [0, y, 0]);
  for (const x of [-1.33, -0.66, 0, 0.66, 1.33]) s.add(M.dark, new THREE.CylinderGeometry(r + 0.014, r + 0.014, 0.07, 44).rotateZ(HALF), [x, y, 0]);
  for (let k = 0; k < 5; k++) for (let i = 0; i < 30; i++) { const a = (i * PI * 2) / 30; s.ball(M.iron, 0.014, [-1.33 + k * 0.665, y + Math.cos(a) * (r + 0.015), Math.sin(a) * (r + 0.015)], [1, 1, 1], 6); }
  for (const x of [-0.95, 0.95]) s.box(M.dark, 0.26, 0.42, 1.3, [x, 0.21, 0], 0.02);
  // Two fire doors and the gauges on the long side.
  for (const x of [-0.5, 0.5]) {
    s.box(M.dark, 0.52, 0.46, 0.2, [x, 0.95, r - 0.05], 0.02, 2);
    s.box(M.iron, 0.42, 0.36, 0.04, [x, 0.95, r + 0.06], 0.02, 3);
    for (const k of [-0.11, 0.11]) s.box(M.iron, 0.46, 0.05, 0.02, [x, 0.95 + k, r + 0.075 - 0.01], 0.006);
    s.bar(M.steel, 0.012, [x + 0.14, 0.9, r + 0.08], [x + 0.14, 1.02, r + 0.08], 8);
  }
  s.pipe(M.brass, 0.022, [[0, y + 0.3, r - 0.08], [0, y + 0.34, r + 0.0], [0, y + 0.5, r - 0.01]], [0, 0, 0], 10, 12);
  s.drum(M.brass, 0.13, 0.05, [0, y + 0.6, r - 0.04, HALF], 0.01, 30);
  label(s, 'dial', 0.22, 0.22, [0, y + 0.6, r + 0.011]);
  s.add(M.iron, new THREE.CylinderGeometry(0.2, 0.24, 0.42, 22), [0.9, y + 0.94, 0]);
  s.add(M.iron, new THREE.CylinderGeometry(0.1, 0.1, 0.36, 18), [-0.7, y + 0.95, 0]);
  s.add(M.red, new THREE.TorusGeometry(0.15, 0.016, 8, 30).rotateX(HALF), [-0.7, y + 1.16, 0]);
  for (const a of [0, HALF]) s.box(M.red, 0.29, 0.014, 0.02, [-0.7, y + 1.16, 0, 0, a, 0], 0.003);
  s.box(M.dark, 0.3, 0.02, 1.66, [1.35, 0.01, 0], 0).box(M.dark, 0.3, 0.02, 1.66, [-1.35, 0.01, 0], 0);
  return s;
}

function counter(): Shape {
  const s = new Shape(), w = 3, h = 1.12, d = 0.75, f = d / 2;
  s.box(M.wood, w - 0.08, h - 0.08, d - 0.14, [0, h / 2 - 0.01, 0], 0.006);
  s.box(M.black, w - 0.1, 0.09, d - 0.18, [0, 0.045, 0], 0);
  for (let i = 0; i < 5; i++) { const x = -1.16 + i * 0.58; for (const [px, py, pw, ph] of [[0, 0.44, 0.52, 0.04], [0, -0.36, 0.52, 0.04], [-0.24, 0.04, 0.04, 0.8], [0.24, 0.04, 0.04, 0.8]] as const) s.box(M.wood, pw, ph, 0.022, [x + px, 0.54 + py, f - 0.062], 0.005); }
  s.box(M.wood, w, 0.045, d, [0, h - 0.022, 0], 0.012, 2);
  s.box(M.steel, w - 0.1, 0.05, 0.012, [0, 0.13, f - 0.055], 0.002);
  return s;
}

function caged(glow: Stuff): Shape {
  const s = new Shape();
  s.box(M.iron, 0.3, 0.2, 0.03, [0, 0.1, -0.045], 0.01);
  s.add(glow, new THREE.CapsuleGeometry(0.036, 0.14, 6, 14).rotateZ(HALF), [0, 0.1, 0]);
  for (const x of [-0.09, 0, 0.09]) s.pipe(M.iron, 0.004, [[x, 0.025, -0.035], [x, 0.035, 0.035], [x, 0.1, 0.056], [x, 0.165, 0.035], [x, 0.175, -0.035]], [0, 0, 0], 5, 16);
  for (const y of [0.06, 0.14]) s.pipe(M.iron, 0.004, [[-0.135, y, -0.035], [-0.125, y, 0.035], [0.125, y, 0.035], [0.135, y, -0.035]], [0, 0, 0], 5, 16);
  return s;
}

function pendant(): Shape {
  const s = new Shape(), l = 1.7;
  s.bar(M.iron, 0.009, [0, 0.24, 0], [0, l, 0], 8);
  s.drum(M.iron, 0.06, 0.03, [0, l - 0.03, 0], 0.006, 18);
  s.turned(M.mint, [[0.235, 0], [0.24, 0.004], [0.2, 0.06], [0.1, 0.13], [0.05, 0.2], [0.03, 0.26], [0, 0.265]], [0, 0, 0], 34);
  s.turned(M.white, [[0, 0.2], [0.045, 0.195], [0.095, 0.125], [0.195, 0.055], [0.235, 0.0]], [0, 0, 0], 34);
  s.ball(M.bulb, 0.05, [0, 0.07, 0], [1, 1.2, 1], 16);
  return s;
}

function shelving(): Shape {
  const s = new Shape(), w = 1.9, h = 2.1, d = 0.42, r = random(12);
  for (const x of [-w / 2 + 0.02, 0, w / 2 - 0.02]) for (const z of [-1, 1]) s.box(M.grey, 0.035, h, 0.035, [x, h / 2, z * (d / 2 - 0.02)], 0.003);
  for (let i = 0; i < 5; i++) {
    const y = 0.12 + i * 0.47;
    s.box(M.grey, w, 0.028, d, [0, y, 0], 0.003);
    if (i === 4) break;
    for (const [a, b] of [[-w / 2 + 0.05, -0.04], [0.04, w / 2 - 0.05]] as const) {
      if ((i + (a < 0 ? 1 : 0)) % 2) { bottles(s, a, b, y + 0.015, 0.06, 0.3, i * 7 + (a < 0 ? 1 : 2), 9); bottles(s, a, b, y + 0.015, -0.08, 0.34, i * 9 + (a < 0 ? 4 : 3), 8); } else {
        // Box files, leaning where some are gone.
        for (let x = a; x < b - 0.08;) { const t = 0.05 + r() * 0.03, tall = 0.29 + r() * 0.04, gone = r() < 0.18; if (!gone) s.box([M.canvas, M.green, M.blanket, M.canvas][Math.floor(r() * 4)]!, t - 0.004, tall, 0.26, [x + t / 2, y + 0.014 + tall / 2, 0.02, 0, 0, r() < 0.15 ? -0.09 : 0], 0.003); x += t + (gone ? 0.09 : 0); }
      }
    }
  }
  return s;
}

export interface Model { name: string; make: () => Shape; /** Most triangles in the file for phones. */ lite: number }

/** Everything modelled for the hospital that players can be. */
export const MODELS = {
  blueBed: { name: 'Hospital_Bed', make: () => bed(M.blanket), lite: 3200 },
  greenBed: { name: 'Ward_Bed', make: () => bed(M.green), lite: 3200 },
  mattress: { name: 'Mattress', make: mattress, lite: 900 },
  gurney: { name: 'Patient_Trolley', make: gurney, lite: 3200 },
  ivStand: { name: 'Drip_Stand', make: ivStand, lite: 1800 },
  opTable: { name: 'Operating_Table', make: operatingTable, lite: 1800 },
  trolley: { name: 'Instrument_Trolley', make: trolley, lite: 2600 },
  medCabinet: { name: 'Medicine_Cabinet', make: medicineCabinet, lite: 3400 },
  screen: { name: 'Folding_Screen', make: foldingScreen, lite: 2200 },
  locker: { name: 'Bedside_Locker', make: bedsideLocker, lite: 1200 },
  overbed: { name: 'Bed_Table', make: overbedTable, lite: 1300 },
  oxygen: { name: 'Oxygen_Trolley', make: oxygenTrolley, lite: 2400 },
  monitor: { name: 'Heart_Monitor', make: heartMonitor, lite: 2000 },
  greyFiling: { name: 'Filing_Cabinet', make: () => filingCabinet(M.grey), lite: 1200 },
  mintFiling: { name: 'Green_Filing_Cabinet', make: () => filingCabinet(M.mint), lite: 1200 },
  laundryCart: { name: 'Laundry_Cart', make: laundryCart, lite: 2200 },
  mopBucket: { name: 'Mop_and_Bucket', make: mopBucket, lite: 1800 },
  pedalBin: { name: 'Pedal_Bin', make: pedalBin, lite: 800 },
  seats: { name: 'Waiting_Seats', make: waitingSeats, lite: 1500 },
  scales: { name: 'Weighing_Scales', make: scales, lite: 1000 },
  pew: { name: 'Pew', make: pew, lite: 900 },
  lectern: { name: 'Lectern', make: lectern, lite: 900 },
  bath: { name: 'Bathtub', make: bathtub, lite: 1900 },
  washer: { name: 'Washing_Machine', make: washer, lite: 1600 },
  pillows: { name: 'Pile_of_Pillows', make: pillows, lite: 1500 },
  teddy: { name: 'Teddy_Bear', make: teddy, lite: 1800 },
  urn: { name: 'Tea_Urn', make: teaUrn, lite: 1000 },
  eyeChart: { name: 'Eye_Chart', make: eyeChart, lite: 600 },
} satisfies Record<string, Model>;
export type ModelKey = keyof typeof MODELS;

/** What belongs to the building. `hangs`: its place is given by its top. */
export const FITTINGS: Record<Fitting, Model & { hangs?: true }> = {
  strip: { name: 'Tube_Light', make: () => strip(true), lite: 260, hangs: true },
  stripDead: { name: 'Dead_Tube_Light', make: () => strip(false), lite: 220, hangs: true },
  radiator: { name: 'Radiator', make: radiator, lite: 1500 },
  sink: { name: 'Sink', make: sink, lite: 1100 },
  lightBox: { name: 'Light_Box', make: lightBox, lite: 300 },
  theatreLamp: { name: 'Theatre_Lamp', make: theatreLamp, lite: 3400, hangs: true },
  xrayMachine: { name: 'X_Ray_Machine', make: xrayMachine, lite: 2600 },
  range: { name: 'Kitchen_Range', make: range, lite: 1600 },
  boiler: { name: 'Boiler', make: boiler, lite: 3600 },
  counter: { name: 'Counter', make: counter, lite: 900 },
  cooler: { name: 'Cold_Lockers', make: cooler, lite: 1700 },
  emergency: { name: 'Caged_Lamp', make: () => caged(M.amber), lite: 500 },
  emergencyRed: { name: 'Red_Caged_Lamp', make: () => caged(M.redGlow), lite: 500 },
  pendant: { name: 'Hanging_Lamp', make: pendant, lite: 700, hangs: true },
  shelving: { name: 'Shelves', make: shelving, lite: 5000 },
};

export type AnyModel = ModelKey | Fitting;
const modelOf = (key: AnyModel): Model => (MODELS as Record<string, Model>)[key] ?? FITTINGS[key as Fitting];
const made = new Map<AnyModel, Shape>();
/** Builds a model, once. */
export function build(key: AnyModel): Shape {
  let s = made.get(key);
  if (!s) made.set(key, (s = modelOf(key).make()));
  return s;
}
/** Width, height and depth. */
export function sizeOf(key: AnyModel): V3 {
  const { min, max } = build(key).bounds;
  return max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
}

/** The parts by the picture that draws them: paint of every colour is one material, with the colour on its corners. */
function joined(parts: ReadonlyMap<Stuff, Geometry>): Map<string, Geometry> {
  const out = new Map<string, Geometry>();
  for (const [id, g] of parts) {
    const l = LOOKS[id]!, as = l.drawn ?? id;
    let to = out.get(as);
    if (!to) out.set(as, (to = { pos: [], nor: [], uv: [], idx: [] }));
    const at = to.pos.length / 3;
    for (const v of g.pos) to.pos.push(v);
    for (const v of g.nor) to.nor.push(v);
    for (const v of g.uv) to.uv.push(v);
    for (const i of g.idx) to.idx.push(at + i);
    if (l.drawn) paint(to, l.tint);
  }
  return out;
}

async function material(doc: Document, id: string): Promise<Material> {
  const l: Look = LOOKS[id] ?? { drawn: id as Drawn, tint: [1, 1, 1] };
  const m = doc.createMaterial(`hospital_${id}`).setBaseColorFactor([...l.tint, 1]).setRoughnessFactor(l.rough ?? 1).setMetallicFactor(l.metal ?? 1);
  const set: TextureSet | null = l.drawn ? await DRAWN[l.drawn]() : l.scan ? await texture(l.scan) : null;
  if (set) {
    const picture = (slot: keyof TextureSet) => doc.createTexture(`${l.drawn ?? l.scan}_${slot}`).setImage(readFileSync(set[slot])).setMimeType('image/jpeg');
    const arm = picture('arm');
    m.setBaseColorTexture(picture('color')).setNormalTexture(picture('normal')).setMetallicRoughnessTexture(arm).setOcclusionTexture(arm);
  }
  if (l.glow) m.setEmissiveFactor(l.glow).setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(l.strength ?? 1));
  if (id === 'h_label' || id === 'h_film') {
    const t = doc.createTexture('hospital_labels').setImage(readFileSync(await labels())).setMimeType('image/png');
    if (id === 'h_film') m.setEmissiveTexture(t);
    else m.setBaseColorTexture(t);
  }
  return m;
}

const HERE = dirname(fileURLToPath(import.meta.url));
let recipe: string | null = null;

/** Writes one model to the asset cache as a GLB, for the kit to place like any scan. */
export async function writeModel(io: NodeIO, key: AnyModel): Promise<string> {
  recipe ??= createHash('sha256').update(['hospital_models', 'hospital_textures', 'spacestation_shapes'].map((n) => readFileSync(join(HERE, `${n}.ts`), 'utf8')).join()).digest('hex').slice(0, 10);
  const path = join(HOSPITAL_CACHE, `model-${key}-${recipe}.glb`);
  if (existsSync(path)) return path;
  const doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(key);
  for (const [stuff, g] of joined(build(key).parts)) {
    const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(await material(doc, stuff)).setIndices(acc('SCALAR', new Uint32Array(g.idx)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv)));
    if (g.col) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(g.col)));
    mesh.addPrimitive(prim);
  }
  doc.createScene(key).addChild(doc.createNode(key).setMesh(mesh));
  await MeshoptSimplifier.ready;
  // Drops only triangles nobody could miss: the error allowed is a fraction of a millimetre.
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0004 }), unpartition());
  mkdirSync(HOSPITAL_CACHE, { recursive: true });
  writeFileSync(path, await io.writeBinary(doc));
  return path;
}
