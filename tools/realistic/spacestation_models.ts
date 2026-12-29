/**
 * The space hardware nobody has scanned for free use: suits, racks, pods,
 * consoles and the like, built from the shapes in `spacestation_shapes.ts`.
 * Each stands on y = 0 with its front along +Z, in metres.
 *
 * They are made from numbers alone, so the tests know their exact size
 * without downloading anything.
 */
import * as THREE from 'three';
import type { V3 } from './kit.ts';
import { type At, hole, roundRect, Shape, skin, stuffed, type Stuff } from './spacestation_shapes.ts';
import { random } from './spacestation_textures.ts';

const PI = Math.PI, HALF = PI / 2;

/** Four small feet under a box. */
const feet = (s: Shape, w: number, d: number, h: number, r = 0.022) => {
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.drum('rubber', r, h, [x * (w / 2 - r * 1.8), 0, z * (d / 2 - r * 1.8)], 0.004, 12);
};
/** A bent bar handle, facing +Z, lying along x. */
const grip = (s: Shape, stuff: Stuff, w: number, out: number, at: At, r = 0.008) =>
  s.pipe(stuff, r, [[-w / 2, 0, 0], [-w / 2, 0, out * 0.8], [-w / 2 + out * 0.4, 0, out], [w / 2 - out * 0.4, 0, out], [w / 2, 0, out * 0.8], [w / 2, 0, 0]], at, 8, 20, 0.1);
const bolts = (s: Shape, points: readonly At[], r = 0.008) => {
  for (const [x, y, z] of points) s.add('darkMetal', new THREE.CylinderGeometry(r, r, 0.006, 6).rotateX(HALF), [x, y, z]);
};

// ---- soft things

function bag(w: number, h: number, d: number, cloth: Stuff, seed: number): Shape {
  const s = new Shape();
  s.add(cloth, stuffed(w, h, d, { seed }));
  for (const t of [-0.52, 0.52]) s.add('webbing', stuffed(w, h, d, { from: t - 0.05, to: t + 0.05, fat: 0.004, seed }));
  s.add('webbing', stuffed(w, h, d, { from: -0.012, to: 0.012, fat: 0.003, seed }));
  // Buckles on the straps, a carrying loop on top and at the end, and a label in its window.
  for (const t of [-0.52, 0.52]) {
    s.box('dark', 0.06, 0.045, 0.014, [(t * w) / 2, h * 0.56, d / 2 + 0.005], 0.005);
    s.box('metal', 0.03, 0.012, 0.018, [(t * w) / 2, h * 0.56, d / 2 + 0.007], 0.003);
  }
  s.pipe('webbing', 0.011, [[-w * 0.22, h * 0.97, 0], [-w * 0.18, h + 0.035, 0], [0, h + 0.05, 0], [w * 0.18, h + 0.035, 0], [w * 0.22, h * 0.97, 0]], [0, 0, 0], 6, 16);
  s.pipe('webbing', 0.01, [[w * 0.47, h * 0.65, -0.09], [w / 2 + 0.025, h * 0.66, -0.06], [w / 2 + 0.025, h * 0.66, 0.06], [w * 0.47, h * 0.65, 0.09]], [0, 0, 0], 6, 12);
  s.box('plastic', 0.15, 0.1, 0.006, [0.02, h * 0.52, d / 2 + 0.002], 0.003);
  s.label('tag', 0.135, 0.081, [0.02, h * 0.52, d / 2 + 0.006]);
  return s;
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(0, Math.min(1, 0.5 + (b - a) / (2 * k)));
  return b + (a - b) * h - k * h * (1 - h);
};
/** Distance to a limb from `a` to `b`, thinner towards the end, with folds where it bends. */
const limb = (p: V3, a: V3, b: V3, ra: number, rb: number, folds: readonly [number, number][]) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const len = Math.hypot(d[0]!, d[1]!, d[2]!), t = Math.max(0, Math.min(1, (q[0]! * d[0]! + q[1]! * d[1]! + q[2]! * d[2]!) / (len * len)));
  let r = ra + (rb - ra) * t;
  for (const [at, wide] of folds) {
    const u = Math.abs(t - at) / wide;
    if (u < 1) r += 0.0075 * (1 - u * u) * Math.sin((t * len * PI * 2) / 0.042);
  }
  return Math.hypot(q[0]! - d[0]! * t, q[1]! - d[1]! * t, q[2]! - d[2]! * t) - r;
};
const block = (p: V3, c: V3, half: V3, r: number) => {
  const q = [0, 1, 2].map((i) => Math.abs(p[i]! - c[i]!) - half[i]! + r) as V3;
  return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(0, Math.max(q[0], q[1], q[2])) - r;
};

function suitHelmet(s: Shape, y: number, z: number): void {
  s.ball('white', 0.168, [0, y, z], [1, 1.04, 1.04], 30);
  // The gold visor, and the white shade above it.
  s.add('visor', new THREE.SphereGeometry(0.168, 30, 18, HALF - 1.12, 2.24, 1.02, 1.12), [0, y, z + 0.018]);
  s.add('white', new THREE.SphereGeometry(0.187, 30, 10, HALF - 1.25, 2.5, 0.52, 0.56), [0, y, z + 0.014]);
  s.add('grey', new THREE.TorusGeometry(0.1865, 0.005, 6, 30, 2.5).rotateX(HALF).rotateY(HALF - 1.25 + 2.5), [0, y + 0.187 * Math.cos(1.08), z + 0.014], false);
  for (const x of [-1, 1]) {
    s.add('grey', new THREE.CylinderGeometry(0.034, 0.038, 0.03, 18).rotateZ(HALF), [x * 0.173, y + 0.03, z]);
    s.box('dark', 0.045, 0.05, 0.1, [x * 0.19, y + 0.12, z + 0.02], 0.012);
    s.add('glowWhite', new THREE.CircleGeometry(0.017, 14), [x * 0.19, y + 0.12, z + 0.0715]);
  }
  s.turned('metal', [[0.128, -0.2], [0.142, -0.2], [0.146, -0.185], [0.146, -0.165], [0.138, -0.15], [0.12, -0.15]], [0, y, z], 30);
}

function suit(): Shape {
  const s = new Shape();
  // The stand: a plate, a post behind, and a yoke that holds the pack.
  s.box('dark', 0.74, 0.03, 0.62, [0, 0.015, -0.04], 0.012);
  s.label('hazard', 0.7, 0.03, [0, 0.0305, 0.24, -HALF], [0, 0, 0.6, 1]);
  s.bar('metal', 0.028, [0, 0.03, -0.29], [0, 1.45, -0.29], 14);
  s.box('metal', 0.34, 0.05, 0.05, [0, 1.42, -0.29]);
  const mirror = [-1, 1] as const;
  const body = (x: number, y: number, z: number): number => {
    const p: V3 = [Math.abs(x), y, z];
    let d = block(p, [0, 1.27, -0.01], [0.2, 0.25, 0.145], 0.11);
    d = smin(d, block(p, [0, 0.99, 0], [0.18, 0.12, 0.135], 0.1), 0.06);
    d = smin(d, limb(p, [0.105, 0.95, 0], [0.135, 0.52, 0.015], 0.107, 0.093, [[0.06, 0.2], [1, 0.3]]), 0.045);
    d = smin(d, limb(p, [0.135, 0.52, 0.015], [0.15, 0.2, 0], 0.094, 0.083, [[0, 0.3], [0.95, 0.25]]), 0.02);
    d = smin(d, limb(p, [0.215, 1.42, -0.01], [0.335, 1.15, 0.015], 0.092, 0.076, [[0.25, 0.3], [1, 0.3]]), 0.04);
    d = smin(d, limb(p, [0.335, 1.15, 0.015], [0.35, 0.92, 0.13], 0.077, 0.066, [[0, 0.3], [0.9, 0.2]]), 0.02);
    // Cloth is never quite smooth.
    return d + 0.003 * Math.sin(x * 31 + y * 17) * Math.sin(y * 23 + z * 37) + 0.0018 * Math.sin(y * 71 + x * 40) * Math.sin(z * 55 + y * 12);
  };
  s.add('cloth', skin(body, [-0.5, 0.1, -0.3], [0.5, 1.64, 0.28], 0.0135));
  for (const m of mirror) {
    // Boots, gloves, and the metal rings that join them on.
    s.add('grey', skin((x, y, z) => Math.max(0.03 - y, smin(block([x, y, z], [m * 0.152, 0.075, 0.045], [0.063, 0.05, 0.15], 0.05), limb([x, y, z], [m * 0.15, 0.1, -0.02], [m * 0.15, 0.2, 0], 0.07, 0.075, []), 0.04)), [m * 0.152 - 0.1, 0.02, -0.14], [m * 0.152 + 0.1, 0.24, 0.23], 0.014));
    s.box('rubber', 0.135, 0.028, 0.31, [m * 0.152, 0.044, 0.045], 0.012);
    s.add('metal', new THREE.TorusGeometry(0.082, 0.009, 8, 24).rotateX(HALF), [m * 0.15, 0.215, 0]);
    s.add('red', new THREE.CylinderGeometry(0.1115, 0.11, 0.035, 24, 1, true), [m * 0.127, 0.66, 0.01, 0, 0, m * 0.07]);
    s.add('metal', new THREE.TorusGeometry(0.068, 0.009, 8, 24), [m * 0.351, 0.905, 0.137, PI - 0.46, 0, 0]);
    const hand = (x: number, y: number, z: number): number => {
      const p: V3 = [x * m, y, z];
      let d = block(p, [0.35, 0.845, 0.165], [0.045, 0.055, 0.032], 0.028);
      for (let f = 0; f < 4; f++) d = smin(d, limb(p, [0.318 + f * 0.022, 0.8, 0.17], [0.32 + f * 0.021, 0.725, 0.195], 0.0145, 0.012, []), 0.008);
      return smin(d, limb(p, [0.31, 0.86, 0.18], [0.285, 0.79, 0.212], 0.017, 0.013, []), 0.012);
    };
    s.add('grey', skin(hand, [m * 0.34 - 0.09, 0.69, 0.1], [m * 0.34 + 0.09, 0.93, 0.25], 0.0085));
    s.label('patch', 0.075, 0.075, [m * 0.372, 1.3, 0.055, -0.1, m * 0.8, 0]);
  }
  suitHelmet(s, 1.735, -0.005);
  // Life support on the back and its controls on the chest, joined by hoses.
  s.box('white', 0.5, 0.68, 0.17, [0, 1.3, -0.215], 0.04, 3);
  s.box('grey', 0.42, 0.1, 0.175, [0, 1.02, -0.218], 0.02);
  s.label('oxygen', 0.16, 0.08, [0.13, 1.45, -0.302, 0, PI, 0]);
  s.label('name', 0.2, 0.04, [-0.12, 1.45, -0.302, 0, PI, 0]);
  s.box('white', 0.27, 0.17, 0.09, [0, 1.3, 0.165], 0.018, 2);
  s.box('dark', 0.23, 0.07, 0.01, [0, 1.335, 0.211], 0.003);
  s.screen('vitals', 0.095, 0.055, [-0.055, 1.335, 0.2165]);
  for (const x of [0.03, 0.065, 0.1]) s.drum('metal', 0.012, 0.014, [x, 1.335, 0.214, HALF], 0.002, 14);
  for (const x of [-0.09, -0.03, 0.03, 0.09]) s.box(x < 0 ? 'blue' : 'red', 0.026, 0.026, 0.02, [x, 1.262, 0.213], 0.005);
  for (const m of mirror) s.pipe('grey', 0.013, [[m * 0.1, 1.24, 0.19], [m * 0.17, 1.17, 0.2], [m * 0.26, 1.2, 0.09], [m * 0.25, 1.16, -0.1], [m * 0.2, 1.12, -0.17]], [0, 0, 0], 8, 26);
  s.label('name', 0.13, 0.026, [0.06, 1.445, 0.139, -0.12]);
  s.add('metal', new THREE.TorusGeometry(0.175, 0.011, 8, 30).rotateX(HALF).scale(1, 1, 0.78), [0, 1.06, -0.005]);
  return s;
}

function helmet(): Shape {
  const s = new Shape();
  suitHelmet(s, 0.21, 0);
  s.turned('clothGrey', [[0, 0], [0.15, 0], [0.165, 0.012], [0.15, 0.03], [0.12, 0.034]], [0, 0, 0], 28);
  return s;
}

function sleepingPod(): Shape {
  const s = new Shape();
  s.box('white', 2.02, 0.4, 0.86, [0, 0.24, 0], 0.05, 2);
  s.box('dark', 1.94, 0.06, 0.78, [0, 0.03, 0], 0.01);
  for (const x of [-0.5, 0.5]) {
    s.box('grey', 0.92, 0.24, 0.02, [x, 0.24, 0.428], 0.008);
    grip(s, 'metal', 0.2, 0.035, [x, 0.3, 0.436]);
    s.label(x < 0 ? 'tag' : 'barcode', 0.12, 0.072, [x + 0.34, 0.17, 0.4395]);
  }
  s.add('clothGrey', stuffed(1.92, 0.16, 0.78, { seed: 4, square: 6 }), [0, 0.42, 0]);
  s.add('clothBlue', stuffed(1.35, 0.17, 0.74, { seed: 9, square: 3.2 }), [0.24, 0.49, 0]);
  s.add('cloth', stuffed(0.36, 0.13, 0.56, { seed: 2, square: 3 }), [-0.72, 0.54, 0]);
  for (const t of [-0.1, 0.55]) s.add('webbing', stuffed(1.35, 0.17, 0.74, { from: t - 0.03, to: t + 0.03, fat: 0.006, seed: 9, square: 3.2 }), [0.24, 0.49, 0]);
  s.box('white', 0.05, 0.62, 0.86, [-0.985, 0.62, 0], 0.02, 2);
  s.box('glowWarm', 0.012, 0.025, 0.4, [-0.955, 0.86, 0], 0.004);
  return s;
}

// ---- cases and containers

function hardCase(w: number, h: number, d: number, paint: Stuff): Shape {
  const s = new Shape(), lid = h * 0.32;
  s.box(paint, w, h - lid - 0.004, d, [0, (h - lid - 0.004) / 2 + 0.012, 0], 0.025, 2);
  s.box(paint, w, lid, d, [0, h - lid / 2, 0], 0.025, 2);
  s.box('rubber', w - 0.012, 0.012, d - 0.012, [0, h - lid - 0.001, 0], 0.003);
  const ribs = Math.max(2, Math.round(w / 0.17));
  for (let i = 0; i < ribs; i++) {
    const x = (i / (ribs - 1) - 0.5) * (w - 0.12);
    s.box(paint, 0.035, h - lid - 0.05, d + 0.02, [x, (h - lid) / 2 + 0.004, 0], 0.008);
    s.box(paint, 0.035, lid - 0.03, d + 0.02, [x, h - lid / 2, 0], 0.008);
  }
  for (const x of [-w * 0.27, w * 0.27]) {
    s.box('metal', 0.055, 0.075, 0.014, [x, h - lid, d / 2 + 0.014], 0.004);
    s.box('darkMetal', 0.035, 0.03, 0.012, [x, h - lid + 0.012, d / 2 + 0.024], 0.003);
  }
  grip(s, 'rubber', Math.min(0.18, w * 0.3), 0.045, [0, h - lid - 0.05, d / 2 + 0.006], 0.011);
  for (const x of [-1, 1]) s.pipe('metal', 0.006, [[0, 0, -0.06], [0.03, 0, -0.05], [0.03, 0, 0.05], [0, 0, 0.06]], [x * (w / 2 - 0.002), h * 0.42, 0, 0, x < 0 ? PI : 0, 0], 6, 12, 0.2);
  s.label('barcode', 0.1, 0.06, [w * 0.38, h * 0.3, d / 2 + 0.0112]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.box('rubber', 0.05, 0.024, 0.05, [x * (w / 2 - 0.05), 0.012, z * (d / 2 - 0.05)], 0.006);
  return s;
}

function cargoPod(paint: Stuff, bay: 'bay1' | 'bay2'): Shape {
  const s = new Shape(), n = 1.16, y = n / 2 + 0.06;
  const side = new THREE.Shape(), c = 0.11, a = n / 2;
  side.moveTo(-a + c, -a).lineTo(a - c, -a).lineTo(a, -a + c).lineTo(a, a - c).lineTo(a - c, a).lineTo(-a + c, a).lineTo(-a, a - c).lineTo(-a, -a + c).lineTo(-a + c, -a);
  s.slab(paint, side, n - 0.04, [0, y, -n / 2 + 0.02], 0.02);
  // Aluminium bands round both ends, corner blocks, and forklift feet.
  for (const z of [-n / 2 + 0.09, n / 2 - 0.09]) {
    const out = new THREE.Shape(), b = a + 0.022, k = c + 0.01;
    out.moveTo(-b + k, -b).lineTo(b - k, -b).lineTo(b, -b + k).lineTo(b, b - k).lineTo(b - k, b).lineTo(-b + k, b).lineTo(-b, b - k).lineTo(-b, -b + k).lineTo(-b + k, -b);
    s.slab('metal', out, 0.07, [0, y, z - 0.035], 0.006);
  }
  for (const z of [-0.3, 0.3]) s.box('darkMetal', 0.9, 0.06, 0.16, [0, 0.03, z]);
  // The door: a sunken panel with a wheel, hinges, a number and a warning strip.
  const z = n / 2;
  s.slab('grey', hole(roundRect(0.9, 0.9, 0.08), roundRect(0.8, 0.8, 0.05, 0.05)), 0.035, [0, y - 0.45, z - 0.012]);
  s.box(paint, 0.78, 0.78, 0.02, [0, y, z], 0.004);
  s.ring('metal', 0.1, 0.011, [-0.2, y - 0.02, z + 0.06], 28, 8);
  for (let i = 0; i < 3; i++) s.bar('metal', 0.007, [-0.2, y - 0.02, z + 0.06], [-0.2 + Math.cos(i * 2.094 + 0.5) * 0.1, y - 0.02 + Math.sin(i * 2.094 + 0.5) * 0.1, z + 0.06], 6);
  s.drum('darkMetal', 0.024, 0.06, [-0.2, y - 0.02, z + 0.008, HALF], 0.004, 14);
  s.label(bay, 0.3, 0.3, [0.17, y + 0.14, z + 0.0112]);
  s.label('cargo', 0.3, 0.12, [0.17, y - 0.12, z + 0.0112]);
  s.label('hazard', 0.72, 0.055, [0, y - 0.32, z + 0.0112], [0, 0, 0.75, 1]);
  s.label('caution', 0.17, 0.085, [-0.24, y + 0.24, z + 0.0112]);
  for (const v of [-0.25, 0.25]) s.box('metal', 0.06, 0.12, 0.05, [0.44, y + v, z + 0.01], 0.008);
  for (const x of [-1, 1]) {
    s.label('name', 0.62, 0.121, [x * (n / 2 + 0.0008), y + 0.22, 0, 0, x * HALF, 0]);
    for (const q of [-0.2, 0, 0.2]) s.box(paint, 0.024, 0.5, 0.045, [x * (n / 2 + 0.004), y - 0.16, q], 0.008);
    grip(s, 'metal', 0.2, 0.04, [x * (n / 2 - 0.002), y + 0.38, 0, 0, x * HALF, 0], 0.009);
  }
  return s;
}

function gasBottle(paint: Stuff): Shape {
  const s = new Shape();
  s.turned(paint, [[0, 0.03], [0.1, 0.03], [0.118, 0.05], [0.118, 1.0], [0.118, 1.0]], [0, 0, 0], 28);
  s.turned('white', [[0.118, 1.0], [0.112, 1.05], [0.09, 1.1], [0.055, 1.135], [0.034, 1.15], [0.034, 1.17]], [0, 0, 0], 28);
  s.turned('rubber', [[0, 0], [0.12, 0], [0.126, 0.008], [0.126, 0.07], [0.119, 0.076]], [0, 0, 0], 28);
  s.drum('copper', 0.026, 0.07, [0, 1.17, 0], 0.003, 16);
  s.add('copper', new THREE.CylinderGeometry(0.014, 0.014, 0.06, 12).rotateX(HALF), [0, 1.2, 0.04]);
  s.drum('dark', 0.036, 0.022, [0, 1.245, 0], 0.005, 12);
  s.drum('metal', 0.03, 0.02, [0, 1.2, 0.07, HALF], 0.003, 16);
  // The guard round the valve.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + PI / 4;
    s.bar('metal', 0.007, [Math.cos(a) * 0.072, 1.11, Math.sin(a) * 0.072], [Math.cos(a) * 0.072, 1.3, Math.sin(a) * 0.072], 6);
  }
  for (const y of [1.25, 1.3]) s.add('metal', new THREE.TorusGeometry(0.072, 0.008, 8, 28).rotateX(HALF), [0, y, 0]);
  for (const y of [0.3, 0.82]) s.turned('grey', [[0.117, y], [0.123, y + 0.004], [0.123, y + 0.03], [0.117, y + 0.034]], [0, 0, 0], 28);
  s.add('decal', curved('oxygen', 0.1195, 1.5, 0.11), [0, 0.62, 0], true);
  return s;
}

/** A label wrapped round a drum of radius `r`, `arc` radians wide, facing +Z. */
function curved(decal: keyof typeof SHEET, r: number, arc: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 12, 1, true, -arc / 2, arc), uv = g.getAttribute('uv') as THREE.BufferAttribute, [x, y, w, t] = SHEET[decal];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2 + uv.getX(i) * (w - 4)) / 1024, (y + 2 + (1 - uv.getY(i)) * (t - 4)) / 1024);
  return g;
}
const SHEET = { oxygen: [512, 244, 248, 124], water: [768, 244, 248, 124], lab: [792, 376, 224, 120], caution: [0, 244, 248, 124], name: [0, 136, 512, 100] } as const;

function sampleCanister(): Shape {
  const s = new Shape();
  s.drum('metal', 0.105, 0.035, [0, 0, 0], 0.006, 28);
  s.turned('white', [[0.09, 0.035], [0.094, 0.04], [0.094, 0.26], [0.09, 0.265]], [0, 0, 0], 28);
  s.drum('metal', 0.105, 0.04, [0, 0.262, 0], 0.006, 28);
  s.turned('green', [[0.0945, 0.215], [0.0962, 0.217], [0.0962, 0.238], [0.0945, 0.24]], [0, 0, 0], 28);
  for (let i = 0; i < 3; i++) s.bar('metal', 0.005, [Math.cos(i * 2.094 + 0.52) * 0.099, 0.02, Math.sin(i * 2.094 + 0.52) * 0.099], [Math.cos(i * 2.094 + 0.52) * 0.099, 0.28, Math.sin(i * 2.094 + 0.52) * 0.099], 6);
  s.add('decal', curved('lab', 0.0955, 1.7, 0.085), [0, 0.13, 0], true);
  s.pipe('rubber', 0.008, [[-0.07, 0.3, 0], [-0.07, 0.345, 0], [-0.04, 0.365, 0], [0.04, 0.365, 0], [0.07, 0.345, 0], [0.07, 0.3, 0]], [0, 0, 0], 8, 22, 0.3);
  return s;
}

function waterTank(): Shape {
  const s = new Shape(), y = 0.72;
  s.turned('white', [[0, 0.22], [0.13, 0.225], [0.24, 0.26], [0.305, 0.33], [0.315, 0.4], [0.315, 1.04], [0.305, 1.11], [0.24, 1.18], [0.13, 1.215], [0, 1.22]], [0, 0, 0], 32);
  for (const v of [0.44, 0.98]) s.turned('blue', [[0.314, v], [0.322, v + 0.006], [0.322, v + 0.05], [0.314, v + 0.056]], [0, 0, 0], 32);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    s.box('metal', 0.04, 1.3, 0.04, [x * 0.33, 0.65, z * 0.33], 0.006);
    s.box('metal', 0.08, 0.014, 0.08, [x * 0.33, 0.007, z * 0.33], 0.003);
    s.bar('metal', 0.009, [x * 0.33, 1.0, z * 0.33], [x * 0.215, 1.0, z * 0.215], 6);
  }
  for (const v of [0.13, 1.28]) {
    for (const k of [-1, 1]) {
      s.box('metal', 0.62, 0.035, 0.035, [0, v, k * 0.33], 0.005);
      s.box('metal', 0.035, 0.035, 0.62, [k * 0.33, v, 0], 0.005);
    }
  }
  s.add('decal', curved('water', 0.3165, 0.85, 0.135), [0, y + 0.06, 0], true);
  // Tap, gauge and pipe on the front.
  s.drum('dark', 0.05, 0.025, [0.12, 0.55, 0.297, HALF], 0.005, 20);
  s.label('dials', 0.062, 0.062, [0.12, 0.55, 0.3235], [0.05, 0.05, 0.3, 0.47]);
  s.pipe('copper', 0.012, [[-0.13, 0.46, 0.28], [-0.13, 0.46, 0.34], [-0.13, 0.4, 0.35], [-0.13, 0.33, 0.35]], [0, 0, 0], 10, 16);
  s.box('red', 0.07, 0.014, 0.016, [-0.13, 0.485, 0.335], 0.004);
  s.pipe('copper', 0.016, [[0, 1.2, 0], [0, 1.3, 0], [0.04, 1.34, 0], [0.2, 1.34, 0], [0.33, 1.34, -0.1], [0.34, 1.2, -0.25], [0.34, 0.9, -0.28]], [0, 0, 0], 10, 34);
  return s;
}

function battery(): Shape {
  const s = new Shape();
  feet(s, 0.62, 0.4, 0.03);
  s.box('yellow', 0.64, 0.42, 0.42, [0, 0.24, 0], 0.02, 2);
  s.box('dark', 0.6, 0.06, 0.38, [0, 0.47, 0], 0.014);
  for (let i = 0; i < 9; i++) s.box('dark', 0.5, 0.012, 0.012, [0, 0.1 + i * 0.018, 0.211], 0.003);
  s.label('hazard', 0.6, 0.045, [0, 0.41, 0.2108], [0, 0, 0.75, 1]);
  s.box('dark', 0.19, 0.09, 0.012, [-0.19, 0.325, 0.212], 0.004);
  s.screen('power', 0.13, 0.07, [-0.2, 0.325, 0.2187]);
  s.label('caution', 0.13, 0.065, [0.2, 0.325, 0.2108]);
  for (const [x, c] of [[-0.12, 'red'], [0.12, 'dark']] as const) {
    s.drum('copper', 0.022, 0.05, [x, 0.5, -0.05], 0.004, 14);
    s.drum(c, 0.03, 0.028, [x, 0.5, -0.05], 0.004, 14);
  }
  for (const x of [-1, 1]) grip(s, 'metal', 0.2, 0.045, [x * 0.318, 0.36, 0, 0, x * HALF, 0], 0.01);
  return s;
}

// ---- cabinets and machines

function cabinet(s: Shape, w: number, h: number, d: number, stuff: Stuff): void {
  s.box('dark', w - 0.04, 0.09, d - 0.05, [0, 0.045, 0], 0.006);
  s.box(stuff, w, h - 0.09, d, [0, 0.09 + (h - 0.09) / 2, 0], 0.016, 2);
}

function experimentRack(): Shape {
  const s = new Shape(), w = 1.02, h = 1.92, z = 0.33;
  cabinet(s, w, h, 0.66, 'white');
  s.box('dark', w - 0.08, h - 0.2, 0.012, [0, h / 2 + 0.05, z], 0.004);
  const cell = (x: number, y: number, cw: number, ch: number, what: (cx: number, cy: number) => void, face: Stuff = 'white') => {
    const cx = x + cw / 2 - (w - 0.1) / 2, cy = y + ch / 2 + 0.15;
    s.box(face, cw - 0.012, ch - 0.012, 0.03, [cx, cy, z + 0.012], 0.006);
    bolts(s, [[cx - cw / 2 + 0.025, cy - ch / 2 + 0.025, z + 0.029], [cx + cw / 2 - 0.025, cy - ch / 2 + 0.025, z + 0.029], [cx - cw / 2 + 0.025, cy + ch / 2 - 0.025, z + 0.029], [cx + cw / 2 - 0.025, cy + ch / 2 - 0.025, z + 0.029]], 0.007);
    what(cx, cy);
  };
  const f = z + 0.0278;
  const drawer = (label: 'tag' | 'lab' | 'barcode') => (cx: number, cy: number) => {
    grip(s, 'blue', 0.16, 0.035, [cx, cy, f]);
    s.label(label, 0.09, 0.054, [cx - 0.15, cy + 0.05, f + 0.0008]);
  };
  cell(0, 1.28, 0.46, 0.4, (x, y) => { s.box('black', 0.38, 0.29, 0.012, [x, y + 0.02, f], 0.006); s.screen('air', 0.35, 0.25, [x, y + 0.02, f + 0.0065]); s.box('glowGreen', 0.02, 0.008, 0.006, [x + 0.15, y - 0.155, f], 0.001); }, 'grey');
  cell(0.46, 1.28, 0.46, 0.4, (x, y) => { s.label('keys', 0.36, 0.17, [x, y + 0.07, f + 0.0008]); s.label('dials', 0.2, 0.13, [x - 0.08, y - 0.1, f + 0.0008]); s.drum('dark', 0.03, 0.025, [x + 0.12, y - 0.1, f, HALF], 0.004, 16); }, 'grey');
  cell(0, 0.88, 0.46, 0.4, (x, y) => {
    // A glove box window with a lit chamber behind.
    s.slab('metal', hole(roundRect(0.36, 0.28, 0.05), roundRect(0.29, 0.21, 0.035, 0.035)), 0.022, [x, y - 0.14, f - 0.002]);
    s.box('glowBlue', 0.29, 0.21, 0.004, [x, y, f + 0.002], 0);
    for (const k of [-0.08, 0.08]) s.drum('metal', 0.02, 0.12, [x + k, y - 0.1, f + 0.012], 0.004, 12);
  });
  cell(0.46, 0.88, 0.46, 0.2, drawer('lab'));
  cell(0.46, 1.08, 0.46, 0.2, drawer('tag'));
  cell(0, 0.62, 0.92, 0.26, (x, y) => {
    for (let i = 0; i < 5; i++) { s.drum('metal', 0.026, 0.02, [x - 0.32 + i * 0.1, y, f, HALF], 0.003, 16); s.drum('dark', 0.015, 0.026, [x - 0.32 + i * 0.1, y, f, HALF], 0.002, 12); }
    s.pipe('rubber', 0.01, [[x - 0.32, y, f + 0.02], [x - 0.3, y - 0.06, f + 0.05], [x - 0.15, y - 0.08, f + 0.05], [x - 0.12, y, f + 0.02]], [0, 0, 0], 8, 18);
    s.pipe('blue', 0.01, [[x - 0.02, y, f + 0.02], [x + 0.02, y - 0.07, f + 0.05], [x + 0.06, y - 0.06, f + 0.05], [x + 0.08, y, f + 0.02]], [0, 0, 0], 8, 18);
    s.screen('lights', 0.24, 0.08, [x + 0.28, y, f + 0.0008]);
  }, 'grey');
  cell(0, 0.31, 0.46, 0.31, drawer('barcode'));
  cell(0.46, 0.31, 0.46, 0.31, drawer('tag'));
  cell(0, 0, 0.92, 0.31, (x, y) => { for (let i = 0; i < 8; i++) s.box('dark', 0.7, 0.012, 0.008, [x, y - 0.09 + i * 0.026, f + 0.002], 0.002); });
  for (const x of [-1, 1]) s.bar('blue', 0.011, [x * (w / 2 - 0.02), 0.5, z + 0.05], [x * (w / 2 - 0.02), 1.5, z + 0.05], 8);
  for (const x of [-1, 1]) for (const y of [0.52, 1.48]) s.bar('metal', 0.008, [x * (w / 2 - 0.02), y, z - 0.01], [x * (w / 2 - 0.02), y, z + 0.05], 6);
  return s;
}

function serverRack(): Shape {
  const s = new Shape(), w = 0.62, h = 1.95, z = 0.4;
  cabinet(s, w, h, 0.8, 'dark');
  s.box('black', w - 0.07, h - 0.2, 0.01, [0, h / 2 + 0.04, z], 0.002);
  const r = random(3);
  let y = 0.17;
  for (let i = 0; y < 1.8; i++) {
    const u = [0.09, 0.09, 0.135, 0.18][Math.floor(r() * 4)]!, cy = y + u / 2, f = z + 0.0215;
    if (y + u > 1.87) break;
    s.box(i % 4 === 3 ? 'grey' : 'darkMetal', w - 0.09, u - 0.008, 0.03, [0, cy, z + 0.006], 0.003);
    const kind = Math.floor(r() * 3);
    if (kind === 0) s.screen('server', 0.36, u - 0.035, [-0.03, cy, f + 0.0006], [0, r() * 0.4, 1, 0.6]);
    else if (kind === 1) { for (let k = 0; k < 14; k++) s.box('black', 0.018, u - 0.03, 0.006, [-0.2 + k * 0.026, cy, f], 0); s.screen('server', 0.05, 0.03, [0.2, cy, f + 0.0006], [0, 0, 0.15, 0.2]); }
    else { s.screen('lights', 0.2, u - 0.04, [-0.12, cy, f + 0.0006], [0, 0, 0.6, 0.5]); s.drum('metal', 0.014, 0.012, [0.12, cy, z + 0.018, HALF], 0.002, 12); }
    for (const x of [-1, 1]) s.bar('metal', 0.005, [x * 0.255, cy - u * 0.28, z + 0.04], [x * 0.255, cy + u * 0.28, z + 0.04], 6);
    y += u;
  }
  s.box('glowBlue', w - 0.12, 0.012, 0.01, [0, h - 0.045, z + 0.003], 0.002);
  s.label('module', 0.16, 0.051, [0, 0.125, z + 0.0008]);
  for (const x of [-1, 1]) for (let k = 0; k < 10; k++) s.box('black', 0.006, 0.02, 0.5, [x * (w / 2), 1.2 + k * 0.045, 0], 0);
  return s;
}

function locker(paint: Stuff): Shape {
  const s = new Shape(), w = 0.52, h = 1.86, z = 0.25;
  cabinet(s, w, h, 0.5, 'white');
  s.box(paint, w - 0.05, h - 0.2, 0.024, [0, h / 2 + 0.045, z + 0.006], 0.012, 2);
  for (const y of [1.62, 0.32]) for (let i = 0; i < 6; i++) s.box('black', 0.26, 0.009, 0.004, [0, y + i * 0.022, z + 0.018], 0);
  s.box('dark', 0.06, 0.17, 0.014, [0.165, 1.02, z + 0.018], 0.006);
  s.box('metal', 0.026, 0.12, 0.022, [0.165, 1.02, z + 0.03], 0.007);
  s.label('tag', 0.13, 0.078, [-0.08, 1.42, z + 0.0188]);
  s.label('patch', 0.09, 0.09, [-0.08, 1.28, z + 0.0188]);
  for (const y of [0.5, 0.98, 1.5]) s.bar('metal', 0.009, [-0.236, y, z + 0.014], [-0.236, y + 0.09, z + 0.014], 8);
  return s;
}

function console_(): Shape {
  const s = new Shape();
  s.box('dark', 1.3, 0.1, 0.5, [0, 0.05, -0.08], 0.01);
  // The desk: a side view drawn once and pulled across.
  const side = new THREE.Shape();
  side.moveTo(-0.34, 0.1).lineTo(0.12, 0.1).lineTo(0.2, 0.62).lineTo(0.4, 0.7).lineTo(0.4, 0.76).lineTo(0.02, 0.9).lineTo(-0.1, 1.0).lineTo(-0.34, 1.0).lineTo(-0.34, 0.1);
  s.add('white', new THREE.ExtrudeGeometry(side, { depth: 1.36, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelOffset: -0.012, bevelSegments: 1 }).translate(0, 0, -0.68).rotateY(-HALF));
  s.box('orange', 0.02, 0.6, 0.06, [-0.6, 0.42, 0.185, 0.15], 0.004);
  // The sloping panel.
  const tilt = -HALF + Math.atan2(0.14, 0.38), on = (x: number, t: number, up: number): At => [x, 0.76 + t * 0.14 + up * 0.94, 0.4 - t * 0.38 + up * 0.35, tilt, 0, 0];
  s.box('dark', 1.24, 0.33, 0.01, on(0, 0.5, 0.004), 0.004);
  s.label('keys', 0.46, 0.225, on(-0.36, 0.52, 0.0106));
  s.label('dials', 0.3, 0.217, on(0.06, 0.52, 0.0106));
  s.screen('text', 0.3, 0.19, on(0.41, 0.52, 0.0106));
  s.drum('red', 0.022, 0.022, [0.6, 0.815, 0.31, Math.atan2(0.14, 0.38)], 0.005, 16);
  // Three displays on an arm.
  for (const [x, a, k] of [[-0.44, 0.42, 'power'], [0, 0, 'orbit'], [0.44, -0.42, 'air']] as const) {
    const z = x ? -0.12 : -0.2;
    s.box('dark', 0.44, 0.31, 0.03, [x, 1.25, z, -0.08, a, 0], 0.012, 2);
    s.screen(k, 0.41, 0.265, [x + Math.sin(a) * 0.0156, 1.25 + 0.0013, z + Math.cos(a) * 0.0156, -0.08, a, 0]);
  }
  s.bar('metal', 0.022, [0, 0.98, -0.25], [0, 1.24, -0.25], 12);
  s.bar('metal', 0.016, [-0.46, 1.2, -0.2], [0.46, 1.2, -0.2], 10);
  for (let i = 0; i < 9; i++) s.box('black', 0.5, 0.01, 0.005, [0.2, 0.22 + i * 0.03, 0.142 + i * 0.0046, 0.15], 0);
  s.label('hub', 0.3, 0.1, [0.42, 0.555, 0.1925, 0.153]);
  return s;
}

function chair(cloth: Stuff): Shape {
  const s = new Shape();
  s.drum('darkMetal', 0.27, 0.035, [0, 0, 0], 0.012, 32);
  s.turned('metal', [[0.06, 0.035], [0.045, 0.06], [0.045, 0.3], [0.075, 0.33], [0.075, 0.35]], [0, 0, 0], 20);
  s.box('dark', 0.46, 0.05, 0.44, [0, 0.37, 0], 0.015);
  s.box(cloth, 0.5, 0.13, 0.5, [0, 0.45, 0.02], 0.055, 4);
  for (const x of [-1, 1]) s.box(cloth, 0.075, 0.09, 0.46, [x * 0.235, 0.53, 0.02], 0.036, 3);
  const lean = -0.14;
  s.box('white', 0.52, 0.78, 0.06, [0, 0.87, -0.285, lean], 0.028, 3);
  s.box(cloth, 0.44, 0.4, 0.11, [0, 0.72, -0.21, lean], 0.05, 4);
  s.box(cloth, 0.44, 0.27, 0.1, [0, 1.06, -0.262, lean], 0.045, 4);
  for (const x of [-1, 1]) s.box(cloth, 0.07, 0.6, 0.12, [x * 0.225, 0.86, -0.215, lean], 0.034, 3);
  s.box('white', 0.3, 0.2, 0.05, [0, 1.32, -0.35, lean], 0.024, 3);
  s.box(cloth, 0.27, 0.17, 0.08, [0, 1.32, -0.315, lean], 0.038, 4);
  // Harness straps meeting at a buckle, and arms with a stick on one of them.
  for (const x of [-1, 1]) {
    s.box('clothOrange', 0.045, 0.52, 0.008, [x * 0.1, 0.94, -0.178, lean - 0.02, 0, x * 0.13], 0.002);
    s.box('dark', 0.05, 0.05, 0.36, [x * 0.31, 0.66, -0.02], 0.02, 3);
    s.box('white', 0.035, 0.26, 0.09, [x * 0.31, 0.52, -0.1], 0.012);
    s.box('dark', 0.06, 0.03, 0.12, [x * 0.29, 0.405, -0.1], 0.008);
  }
  s.drum('red', 0.034, 0.018, [0, 0.69, -0.147, HALF + lean], 0.004, 18);
  s.drum('dark', 0.03, 0.02, [0.31, 0.68, 0.11], 0.004, 16);
  s.bar('dark', 0.011, [0.31, 0.7, 0.11], [0.31, 0.78, 0.125], 8);
  s.box('dark', 0.032, 0.07, 0.036, [0.31, 0.8, 0.128, 0.15], 0.014, 3);
  s.ball('red', 0.008, [0.31, 0.838, 0.13], [1, 1, 1], 8);
  s.box('dark', 0.09, 0.02, 0.14, [-0.31, 0.69, 0.08], 0.006);
  s.label('keys', 0.075, 0.12, [-0.31, 0.7008, 0.08, -HALF], [0, 0, 0.3, 1]);
  return s;
}

function drone(): Shape {
  const s = new Shape(), y = 0.27;
  // It rests in a charging ring.
  s.turned('dark', [[0, 0], [0.17, 0], [0.18, 0.01], [0.17, 0.05], [0.13, 0.075], [0.11, 0.06], [0, 0.04]], [0, 0, 0], 32);
  s.add('glowBlue', new THREE.TorusGeometry(0.171, 0.005, 6, 36).rotateX(HALF), [0, 0.045, 0]);
  s.ball('white', 0.2, [0, y, 0], [1, 1, 1], 32);
  s.add('dark', new THREE.TorusGeometry(0.199, 0.012, 8, 40).rotateX(HALF), [0, y, 0]);
  s.add('dark', new THREE.SphereGeometry(0.203, 26, 14, HALF - 0.72, 1.44, 0.98, 0.78), [0, y + 0.002, 0]);
  for (const x of [-0.062, 0.062]) s.add('glowBlue', new THREE.CircleGeometry(0.024, 20).scale(1, 1.25, 1), [x, y + 0.045, 0.193, -0.24, x * 5, 0]);
  for (const x of [-1, 1]) {
    s.drum('grey', 0.075, 0.03, [x * 0.176, y, 0, 0, 0, -x * HALF], 0.01, 26);
    for (let k = 0; k < 6; k++) s.box('dark', 0.004, 0.012, 0.1 - Math.abs(k - 2.5) * 0.016, [x * 0.2068, y - 0.05 + k * 0.02, 0], 0);
    s.add('orange', new THREE.TorusGeometry(0.076, 0.006, 8, 28).rotateY(HALF), [x * 0.186, y, 0]);
  }
  s.drum('grey', 0.03, 0.02, [0, y + 0.193, 0], 0.005, 16);
  s.bar('metal', 0.004, [0, y + 0.21, 0], [0, y + 0.29, 0], 6);
  s.ball('glowRed', 0.009, [0, y + 0.295, 0], [1, 1, 1], 8);
  s.label('name', 0.09, 0.018, [0, y - 0.075, 0.1865, 0.38]);
  return s;
}

function treadmill(): Shape {
  const s = new Shape();
  s.box('grey', 0.74, 0.16, 1.66, [0, 0.1, 0], 0.03, 2);
  s.box('rubber', 0.5, 0.012, 1.5, [0, 0.182, 0.02], 0.004);
  for (let i = 0; i < 24; i++) s.box('dark', 0.49, 0.004, 0.006, [0, 0.189, -0.69 + i * 0.062], 0);
  for (const x of [-1, 1]) {
    s.box('white', 0.1, 0.03, 1.6, [x * 0.31, 0.19, 0.01], 0.012, 2);
    s.label('hazard', 1.3, 0.03, [x * 0.31, 0.2058, 0.05, -HALF, HALF, 0]);
    s.pipe('white', 0.024, [[x * 0.33, 0.18, -0.6], [x * 0.33, 0.7, -0.66], [x * 0.33, 1.12, -0.7]], [0, 0, 0], 12, 14);
    s.pipe('rubber', 0.02, [[x * 0.33, 0.92, -0.68], [x * 0.33, 0.96, -0.5], [x * 0.33, 0.94, -0.2], [x * 0.33, 0.86, -0.1]], [0, 0, 0], 12, 18);
  }
  s.box('white', 0.76, 0.2, 0.07, [0, 1.22, -0.72, -0.35], 0.025, 3);
  s.box('black', 0.42, 0.15, 0.01, [0, 1.2325, -0.6865, -0.35], 0.004);
  s.screen('vitals', 0.2, 0.125, [-0.09, 1.235, -0.6805, -0.35]);
  s.screen('text', 0.17, 0.125, [0.11, 1.235, -0.6805, -0.35]);
  // The harness that would hold a runner down.
  for (const x of [-1, 1]) s.pipe('clothOrange', 0.012, [[x * 0.33, 1.0, -0.69], [x * 0.27, 0.72, -0.45], [x * 0.2, 0.62, -0.3], [0, 0.6, -0.26]], [0, 0, 0], 6, 20);
  s.box('clothBlue', 0.3, 0.09, 0.03, [0, 0.6, -0.25], 0.012, 2);
  s.box('dark', 0.68, 0.14, 0.16, [0, 0.23, -0.74], 0.03, 2);
  return s;
}

/** A leaf growing along +Z from its position, curling up and then over. */
function leafShape(len: number, wide: number, lift: number, curl: number, ruffle: number, seed: number, fine = true): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, fine ? 6 : 2, fine ? 8 : 4), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, t = p.getY(i) + 0.5;
    const w = (wide / 2) * Math.sin(Math.min(1, 0.12 + t * 0.95) * PI) ** 0.6 * (0.45 + 0.75 * t), a = lift - curl * t;
    const edge = Math.abs(u) ** 2 * ruffle * Math.sin(t * 17 + u * 2 + seed) * len;
    p.setXYZ(i, u * w, Math.sin(a) * t * len + Math.abs(u) ** 1.6 * w * 0.35 + edge, Math.cos(a) * t * len);
  }
  g.computeVertexNormals();
  return g;
}
export function lettuce(s: Shape, at: V3, size: number, seed: number, stuff: Stuff = 'leaf', leaves = 11, fine = true): void {
  const r = random(seed);
  for (let i = 0; i < leaves; i++) {
    const inner = i / leaves;
    s.add(stuff, leafShape(size * (1 - inner * 0.35) * (0.85 + r() * 0.3), size * (0.75 - inner * 0.2), 0.45 + inner * 1.0, 0.75 + r() * 0.4, 0.045, seed + i, fine), [at[0], at[1], at[2], 0, i * 2.4 + r() * 0.5, 0], true);
  }
}

function growTower(): Shape {
  const s = new Shape();
  s.turned('white', [[0, 0], [0.25, 0], [0.265, 0.015], [0.265, 0.22], [0.24, 0.25], [0.11, 0.27], [0.1, 0.3], [0.1, 1.52], [0.13, 1.56], [0.13, 1.6], [0, 1.6]], [0, 0, 0], 32);
  s.add('decal', curved('water', 0.267, 0.7, 0.095), [0, 0.12, 0], true);
  s.drum('dark', 0.022, 0.02, [0.17, 0.2, 0.185, 0.9], 0.004, 14);
  s.add('glowPink', new THREE.TorusGeometry(0.21, 0.011, 8, 36).rotateX(HALF), [0, 1.665, 0]);
  s.add('metal', new THREE.TorusGeometry(0.21, 0.017, 8, 36).rotateX(HALF), [0, 1.683, 0]);
  for (let i = 0; i < 3; i++) s.bar('metal', 0.007, [0, 1.6, 0], [Math.cos(i * 2.094) * 0.21, 1.683, Math.sin(i * 2.094) * 0.21], 6);
  for (let level = 0; level < 5; level++) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * PI * 2 + level * 0.785, y = 0.4 + level * 0.245;
      s.add('white', new THREE.CylinderGeometry(0.036, 0.024, 0.075, 14), [Math.sin(a) * 0.118, y, Math.cos(a) * 0.118, 0.75, a, 0]);
      lettuce(s, [Math.sin(a) * 0.142, y + 0.028, Math.cos(a) * 0.142], 0.125, level * 7 + k, (level + k) % 3 ? 'leaf' : 'leafRed', 7);
    }
  }
  return s;
}

function growTray(): Shape {
  const s = new Shape(), w = 0.96, d = 0.52, y = 0.52;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    s.box('metal', 0.032, 0.56, 0.032, [x * (w / 2 - 0.03), 0.28, z * (d / 2 - 0.03)], 0.004);
    s.drum('rubber', 0.024, 0.016, [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03)], 0.003, 12);
  }
  s.box('metal', w - 0.06, 0.02, d - 0.06, [0, 0.16, 0], 0.004);
  s.box('blue', 0.3, 0.2, 0.3, [-0.22, 0.27, 0], 0.03, 2);
  s.label('water', 0.13, 0.065, [-0.22, 0.27, 0.1508]);
  s.pipe('rubber', 0.012, [[-0.1, 0.33, 0.05], [0.02, 0.36, 0.08], [0.12, 0.42, 0.05], [0.2, 0.5, 0]], [0, 0, 0], 8, 18);
  const rim = hole(roundRect(w, d, 0.04, -d / 2), roundRect(w - 0.05, d - 0.05, 0.03, -(d - 0.05) / 2));
  s.slab('white', rim, 0.15, [0, y, 0, -HALF], 0.008);
  s.box('dark', w - 0.05, 0.02, d - 0.05, [0, y + 0.115, 0], 0);
  for (const x of [-1, 0, 1]) for (const z of [-1, 1]) lettuce(s, [x * 0.29, y + 0.12, z * 0.115], 0.19, x * 5 + z + 9, (x + z) % 2 ? 'leaf' : 'leafRed', 11);
  for (const x of [-1, 1]) s.bar('metal', 0.011, [x * (w / 2 - 0.02), y + 0.1, -d / 2 + 0.02], [x * (w / 2 - 0.02), 1.13, -d / 2 + 0.02], 8);
  for (const x of [-1, 1]) s.bar('metal', 0.009, [x * (w / 2 - 0.02), 1.12, -d / 2 + 0.02], [x * (w / 2 - 0.02), 1.12, 0.08], 8);
  s.box('grey', w, 0.035, 0.2, [0, 1.14, 0.02], 0.01);
  s.box('glowPink', w - 0.08, 0.01, 0.14, [0, 1.121, 0.02], 0.002);
  return s;
}

function scannerBed(): Shape {
  const s = new Shape();
  s.box('dark', 0.5, 0.05, 1.3, [0, 0.025, 0], 0.015);
  s.box('white', 0.42, 0.46, 1.1, [0, 0.27, 0], 0.06, 3);
  s.box('blue', 0.424, 0.05, 1.0, [0, 0.36, 0], 0.01);
  s.box('white', 0.68, 0.08, 2.0, [0, 0.55, 0], 0.035, 3);
  s.box('clothBlue', 0.62, 0.085, 1.9, [0, 0.62, 0], 0.04, 4);
  s.box('cloth', 0.44, 0.09, 0.3, [0, 0.685, -0.76], 0.042, 4);
  for (const z of [0.1, 0.55]) s.box('webbing', 0.632, 0.09, 0.045, [0, 0.622, z], 0.04, 3);
  // The arch that slides along it.
  const arch = new THREE.Shape();
  arch.absarc(0, 0.62, 0.52, -0.42, PI + 0.42, false);
  arch.absarc(0, 0.62, 0.4, PI + 0.42, -0.42, true);
  s.slab('white', arch, 0.26, [0, 0, -0.4], 0.025, 22);
  s.add('glowBlue', new THREE.TorusGeometry(0.402, 0.007, 6, 40, PI + 0.6).rotateZ(-0.3), [0, 0.62, -0.27]);
  for (const x of [-1, 1]) s.box('dark', 0.1, 0.06, 0.34, [x * 0.43, 0.415, -0.27], 0.012);
  s.box('dark', 0.24, 0.16, 0.02, [0, 1.235, -0.13, -0.3], 0.008);
  s.screen('vitals', 0.21, 0.13, [0, 1.2385, -0.1195, -0.3]);
  s.box('white', 0.1, 0.1, 0.05, [0, 1.17, -0.15], 0.01);
  s.label('medical', 0.12, 0.12, [0.2111, 0.2, 0.3, 0, HALF, 0]);
  s.label('medical', 0.12, 0.12, [-0.2111, 0.2, 0.3, 0, -HALF, 0]);
  return s;
}

function satellite(): Shape {
  const s = new Shape(), y = 0.72;
  // A trolley with a cradle.
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    s.add('rubber', new THREE.TorusGeometry(0.035, 0.014, 8, 18).rotateY(HALF), [x * 0.27, 0.049, z * 0.27]);
    s.bar('metal', 0.013, [x * 0.27, 0.1, z * 0.27], [x * 0.2, 0.42, z * 0.2], 8);
  }
  s.box('yellow', 0.62, 0.05, 0.62, [0, 0.115, 0], 0.012);
  s.box('metal', 0.46, 0.035, 0.46, [0, 0.42, 0], 0.006);
  s.box('gold', 0.5, 0.56, 0.5, [0, y, 0], 0.02, 3);
  for (const v of [0.44, 1.0]) s.box('metal', 0.53, 0.03, 0.53, [0, y - 0.72 + v, 0], 0.005);
  for (const x of [-1, 1]) {
    // Folded wings either side.
    for (let k = 0; k < 3; k++) s.box('solar', 0.012, 0.5, 0.44, [x * (0.275 + k * 0.026), y, 0], 0.002);
    s.box('metal', 0.09, 0.03, 0.05, [x * 0.29, y + 0.27, 0.15], 0.004);
    s.box('metal', 0.09, 0.03, 0.05, [x * 0.29, y - 0.27, 0.15], 0.004);
  }
  s.turned('white', [[0.02, 0.0], [0.09, 0.015], [0.16, 0.05], [0.22, 0.11], [0.226, 0.115], [0.215, 0.115], [0.155, 0.062], [0.088, 0.027], [0.0, 0.012]], [0, 1.09, 0], 32);
  s.drum('metal', 0.035, 0.09, [0, 1.01, 0], 0.005, 16);
  s.bar('metal', 0.006, [0, 1.1, 0], [0, 1.27, 0], 6);
  s.drum('white', 0.022, 0.03, [0, 1.25, 0], 0.005, 14);
  s.drum('dark', 0.075, 0.07, [0.08, y + 0.08, 0.245, HALF], 0.012, 24);
  s.drum('black', 0.056, 0.004, [0.08, y + 0.08, 0.315, HALF], 0.001, 24);
  s.box('grey', 0.14, 0.12, 0.05, [-0.12, y + 0.1, 0.262], 0.008);
  s.label('name', 0.28, 0.055, [0, y - 0.12, 0.2515]);
  for (const x of [-0.16, 0.16]) s.turned('darkMetal', [[0.012, 0], [0.016, 0.02], [0.03, 0.05]], [x, y - 0.21, 0.25, HALF], 12);
  return s;
}

function thruster(): Shape {
  const s = new Shape();
  s.box('dark', 0.66, 0.05, 0.66, [0, 0.025, 0], 0.012);
  s.label('hazard', 0.6, 0.05, [0, 0.0508, 0.29, -HALF], [0, 0, 0.6, 1]);
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    s.bar('yellow', 0.016, [Math.cos(a) * 0.38, 0.05, Math.sin(a) * 0.38], [Math.cos(a) * 0.19, 0.66, Math.sin(a) * 0.19], 10);
  }
  s.add('yellow', new THREE.TorusGeometry(0.2, 0.018, 8, 32).rotateX(HALF), [0, 0.66, 0]);
  // The bell points down, with cooling pipes round it.
  s.turned('copper', [[0.262, 0.1], [0.27, 0.1], [0.27, 0.115], [0.248, 0.2], [0.215, 0.32], [0.17, 0.44], [0.115, 0.54], [0.075, 0.59], [0.07, 0.62], [0.09, 0.67], [0.125, 0.71], [0.13, 0.74]], [0, 0, 0], 40);
  s.turned('dark', [[0.262, 0.1], [0.24, 0.2], [0.205, 0.32], [0.16, 0.44], [0.1, 0.545], [0.0, 0.56]], [0, 0, 0], 40);
  for (const [r, y] of [[0.266, 0.14], [0.243, 0.23], [0.21, 0.34], [0.165, 0.455]] as const) s.add('metal', new THREE.TorusGeometry(r, 0.009, 8, 40).rotateX(HALF), [0, y, 0]);
  s.drum('metal', 0.15, 0.16, [0, 0.74, 0], 0.02, 30);
  s.drum('darkMetal', 0.11, 0.09, [0, 0.9, 0], 0.012, 24);
  s.drum('metal', 0.055, 0.06, [0, 0.99, 0], 0.008, 18);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.3, c = Math.cos(a), q = Math.sin(a);
    s.pipe(i ? 'metal' : 'copper', 0.014, [[c * 0.1, 0.95, q * 0.1], [c * 0.2, 0.96, q * 0.2], [c * 0.245, 0.86, q * 0.245], [c * 0.23, 0.6, q * 0.23], [c * 0.2, 0.36, q * 0.2]], [0, 0, 0], 8, 28);
    s.drum('dark', 0.03, 0.07, [c * 0.14, 0.86, q * 0.14], 0.005, 12);
  }
  for (let i = 0; i < 12; i++) s.drum('darkMetal', 0.008, 0.012, [Math.cos(i * 0.5236) * 0.133, 0.9, Math.sin(i * 0.5236) * 0.133], 0.001, 6);
  s.pipe('orange', 0.008, [[0.05, 1.03, 0], [0.12, 1.06, 0.06], [0.17, 0.95, 0.14], [0.16, 0.8, 0.16]], [0, 0, 0], 6, 20);
  return s;
}

function toilet(): Shape {
  const s = new Shape();
  s.box('white', 0.52, 0.42, 0.56, [0, 0.21, 0], 0.05, 3);
  s.box('dark', 0.46, 0.04, 0.5, [0, 0.02, 0.01], 0.01);
  s.turned('plastic', [[0.1, 0], [0.19, 0.0], [0.2, 0.015], [0.19, 0.045], [0.15, 0.055], [0.11, 0.045], [0.09, 0.02]], [0, 0.415, 0.06], 32);
  s.drum('black', 0.1, 0.01, [0, 0.42, 0.06], 0.002, 24);
  s.box('white', 0.54, 0.5, 0.16, [0, 0.62, -0.23], 0.035, 3);
  s.box('grey', 0.3, 0.1, 0.01, [0, 0.77, -0.148], 0.004);
  s.label('keys', 0.13, 0.06, [-0.07, 0.77, -0.1422], [0, 0, 0.45, 0.4]);
  s.screen('text', 0.09, 0.06, [0.085, 0.77, -0.1422]);
  // The hose and funnel, thigh bars, and foot loops.
  s.pipe('plastic', 0.02, [[0.2, 0.55, -0.16], [0.24, 0.52, -0.05], [0.3, 0.6, 0.05], [0.29, 0.72, 0.08], [0.25, 0.8, 0.0]], [0, 0, 0], 10, 30);
  s.turned('yellow', [[0.016, 0], [0.02, 0.05], [0.045, 0.1], [0.042, 0.1], [0.012, 0.05]], [0.25, 0.79, 0.0, -0.3, 0, 0.3], 18);
  for (const x of [-1, 1]) {
    s.pipe('metal', 0.013, [[x * 0.24, 0.38, -0.12], [x * 0.27, 0.56, -0.08], [x * 0.22, 0.6, 0.1], [x * 0.16, 0.58, 0.14]], [0, 0, 0], 10, 20);
    s.pipe('clothBlue', 0.012, [[x * 0.2, 0.02, 0.27], [x * 0.2, 0.09, 0.3], [x * 0.08, 0.09, 0.3], [x * 0.08, 0.02, 0.27]], [0, 0, 0], 6, 16);
  }
  return s;
}

function scrubber(): Shape {
  const s = new Shape();
  s.drum('dark', 0.25, 0.04, [0, 0, 0], 0.008, 32);
  s.turned('white', [[0.2, 0.04], [0.21, 0.05], [0.21, 0.72], [0.2, 0.74]], [0, 0, 0], 32);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    if (Math.abs(a - HALF) < 0.6) continue;
    s.box('grey', 0.014, 0.44, 0.028, [Math.cos(a) * 0.217, 0.37, Math.sin(a) * 0.217, 0, -a + HALF, 0], 0.004);
  }
  s.turned('metal', [[0.225, 0.72], [0.23, 0.73], [0.23, 0.77], [0.19, 0.83], [0.1, 0.86], [0, 0.865]], [0, 0, 0], 32);
  s.turned('orange', [[0.21, 0.63], [0.217, 0.634], [0.217, 0.666], [0.21, 0.67]], [0, 0, 0], 32);
  s.pipe('metal', 0.045, [[0, 0.84, 0], [0, 0.95, 0], [0.05, 1.0, -0.03], [0.14, 1.01, -0.09]], [0, 0, 0], 16, 18);
  s.turned('darkMetal', [[0.045, 0], [0.065, 0], [0.065, 0.02], [0.045, 0.02]], [0, 0.89, 0], 20);
  s.box('grey', 0.2, 0.26, 0.04, [0, 0.4, 0.212], 0.012, 2);
  s.label('dials', 0.15, 0.109, [0, 0.45, 0.2328]);
  s.label('caution', 0.1, 0.05, [0, 0.345, 0.2328]);
  return s;
}

function workLight(): Shape {
  const s = new Shape();
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + HALF;
    s.bar('dark', 0.012, [0, 0.62, 0], [Math.cos(a) * 0.31, 0.015, Math.sin(a) * 0.31], 8);
    s.ball('rubber', 0.02, [Math.cos(a) * 0.31, 0.02, Math.sin(a) * 0.31], [1, 1, 1], 10);
    s.bar('metal', 0.007, [0, 0.3, 0], [Math.cos(a) * 0.155, 0.32, Math.sin(a) * 0.155], 6);
  }
  s.bar('metal', 0.017, [0, 0.28, 0], [0, 1.36, 0], 12);
  s.drum('dark', 0.03, 0.06, [0, 0.6, 0], 0.006, 14);
  s.drum('dark', 0.027, 0.05, [0, 1.02, 0], 0.006, 14);
  s.box('yellow', 0.44, 0.27, 0.06, [0, 1.52, 0.02, 0.16], 0.02, 3);
  s.box('glowWhite', 0.38, 0.21, 0.008, [0, 1.515, 0.0505, 0.16], 0.003);
  for (const x of [-0.095, 0, 0.095]) s.box('dark', 0.008, 0.215, 0.012, [x, 1.515, 0.052, 0.16], 0.002);
  for (let i = 0; i < 9; i++) s.box('dark', 0.012, 0.2, 0.03, [-0.16 + i * 0.04, 1.53, -0.02, 0.16], 0.003);
  s.pipe('metal', 0.01, [[-0.235, 1.52, 0.01], [-0.25, 1.4, 0], [0, 1.36, 0], [0.25, 1.4, 0], [0.235, 1.52, 0.01]], [0, 0, 0], 8, 26, 0.2);
  return s;
}

function mess(): Shape {
  const s = new Shape();
  s.drum('darkMetal', 0.3, 0.03, [0, 0, 0], 0.01, 32);
  s.turned('white', [[0.09, 0.03], [0.06, 0.08], [0.055, 0.3], [0.06, 0.6], [0.16, 0.69], [0.16, 0.7]], [0, 0, 0], 28);
  s.slab('white', roundRect(1.5, 0.85, 0.2, -0.425), 0.045, [0, 0.7, 0, -HALF], 0.012, 8);
  s.slab('blue', hole(roundRect(1.515, 0.865, 0.205, -0.4325), roundRect(1.49, 0.84, 0.195, -0.42)), 0.02, [0, 0.712, 0, -HALF], 0.003, 8);
  for (const x of [-0.45, 0.45]) for (const z of [-0.2, 0.2]) s.box('webbing', 0.24, 0.003, 0.03, [x, 0.7455, z], 0);
  return s;
}

function weights(): Shape {
  // A bench with loaded cylinders: how a crew lifts weights without any.
  const s = new Shape();
  s.box('dark', 0.9, 0.05, 1.3, [0, 0.025, 0], 0.012);
  s.box('clothGrey', 0.36, 0.09, 1.1, [0, 0.5, 0.05], 0.04, 4);
  s.box('metal', 0.1, 0.4, 0.1, [0, 0.25, 0.42], 0.01);
  s.box('metal', 0.1, 0.4, 0.1, [0, 0.25, -0.3], 0.01);
  for (const x of [-1, 1]) {
    s.box('white', 0.09, 1.3, 0.12, [x * 0.38, 0.7, -0.5], 0.02, 2);
    s.drum('orange', 0.06, 0.55, [x * 0.38, 0.1, -0.37], 0.012, 22);
    s.bar('metal', 0.02, [x * 0.38, 0.64, -0.37], [x * 0.38, 1.12, -0.34], 12);
  }
  s.bar('metal', 0.016, [-0.62, 1.14, -0.34], [0.62, 1.14, -0.34], 12);
  for (const x of [-1, 1]) {
    s.bar('rubber', 0.02, [x * 0.12, 1.14, -0.34], [x * 0.3, 1.14, -0.34], 12);
    s.add('dark', new THREE.CylinderGeometry(0.15, 0.15, 0.05, 28).rotateZ(HALF), [x * 0.54, 1.14, -0.34]);
    s.add('grey', new THREE.CylinderGeometry(0.105, 0.105, 0.04, 28).rotateZ(HALF), [x * 0.6, 1.14, -0.34]);
  }
  s.box('white', 0.8, 0.09, 0.1, [0, 1.36, -0.5], 0.02, 2);
  s.label('name', 0.32, 0.0625, [0, 1.36, -0.4492]);
  return s;
}

export interface Model { name: string; make: () => Shape; /** Most triangles in the file for phones. */ lite: number }

/** Everything modelled for the station that players can be. */
export const MODELS = {
  suit: { name: 'Space_Suit', make: suit, lite: 6500 },
  helmet: { name: 'Suit_Helmet', make: helmet, lite: 1500 },
  cargoBag: { name: 'Cargo_Bag', make: () => bag(0.56, 0.4, 0.42, 'cloth', 1), lite: 1700 },
  duffel: { name: 'Crew_Duffel', make: () => bag(0.82, 0.38, 0.4, 'clothOrange', 5), lite: 1700 },
  kitBag: { name: 'Tool_Bag', make: () => bag(0.44, 0.27, 0.3, 'clothBlue', 8), lite: 1400 },
  sleepingPod: { name: 'Sleeping_Pod', make: sleepingPod, lite: 2600 },
  orangeCase: { name: 'Equipment_Case', make: () => hardCase(0.82, 0.46, 0.5, 'orange'), lite: 1700 },
  greyCase: { name: 'Instrument_Case', make: () => hardCase(0.56, 0.36, 0.4, 'grey'), lite: 1500 },
  orangePod: { name: 'Cargo_Pod', make: () => cargoPod('orange', 'bay1'), lite: 2600 },
  whitePod: { name: 'White_Cargo_Pod', make: () => cargoPod('white', 'bay2'), lite: 2600 },
  oxygen: { name: 'Oxygen_Bottle', make: () => gasBottle('green'), lite: 1500 },
  nitrogen: { name: 'Nitrogen_Bottle', make: () => gasBottle('grey'), lite: 1500 },
  canister: { name: 'Sample_Canister', make: sampleCanister, lite: 1000 },
  waterTank: { name: 'Water_Tank', make: waterTank, lite: 2400 },
  battery: { name: 'Battery_Unit', make: battery, lite: 1600 },
  rack: { name: 'Experiment_Rack', make: experimentRack, lite: 3200 },
  server: { name: 'Server_Rack', make: serverRack, lite: 2600 },
  blueLocker: { name: 'Blue_Locker', make: () => locker('blue'), lite: 1200 },
  whiteLocker: { name: 'White_Locker', make: () => locker('cream'), lite: 1200 },
  console: { name: 'Control_Console', make: console_, lite: 2000 },
  chair: { name: 'Flight_Chair', make: () => chair('clothGrey'), lite: 2800 },
  drone: { name: 'Helper_Drone', make: drone, lite: 2000 },
  treadmill: { name: 'Treadmill', make: treadmill, lite: 2600 },
  weights: { name: 'Weight_Machine', make: weights, lite: 2200 },
  growTower: { name: 'Lettuce_Tower', make: growTower, lite: 9000 },
  growTray: { name: 'Seedling_Bench', make: growTray, lite: 6500 },
  scanner: { name: 'Medical_Scanner', make: scannerBed, lite: 2800 },
  satellite: { name: 'Small_Satellite', make: satellite, lite: 2800 },
  thruster: { name: 'Rocket_Engine', make: thruster, lite: 3200 },
  toilet: { name: 'Space_Toilet', make: toilet, lite: 2400 },
  scrubber: { name: 'Air_Scrubber', make: scrubber, lite: 1800 },
  workLight: { name: 'Work_Light', make: workLight, lite: 1600 },
  table: { name: 'Mess_Table', make: mess, lite: 1000 },
} satisfies Record<string, Model>;
export type ModelKey = keyof typeof MODELS;

const made = new Map<ModelKey, Shape>();
/** Builds a model, once. */
export function build(key: ModelKey): Shape {
  let s = made.get(key);
  if (!s) made.set(key, (s = MODELS[key].make()));
  return s;
}
/** Width, height and depth. */
export function sizeOf(key: ModelKey): V3 {
  const { min, max } = build(key).bounds;
  return max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
}
