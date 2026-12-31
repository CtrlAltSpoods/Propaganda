/**
 * The things to hide as in Mercy Junction, and where they stand. Scans are
 * Poly Haven's (CC0), cut down by `prepareItem`; what nobody has scanned, such
 * as a trough, a hay bale or a piano, is built here.
 */
import { Matrix4 } from 'three';
import type { HotelItem } from './hotel_props.ts';
import type { V3 } from './kit.ts';
import { clearance, type Mesher, noise } from './park_mesh.ts';
import { moneybag, spoked } from './wildwest_build.ts';
import { Carpenter } from './wildwest_kit.ts';

export type WestItem = { name: string; size: V3; lite?: number } & ({ build: (p: Mesher) => void } | Omit<HotelItem, 'name' | 'size' | 'lite'>);

const TAU = Math.PI * 2;

/** A pillow of a sack, w by h by d, slumped a little. */
const sack = (w: number, h: number, d: number, c: V3, tied: boolean) => (p: Mesher): void => {
  p.sheet('sack', 22, 16, (u, v) => {
    const a = u * TAU, t = v, cs = Math.cos(a), sn = Math.sin(a), e = 0.62, belly = Math.sin(Math.min(1, t * 1.25 + 0.1) * Math.PI * 0.9) ** 0.45 * (t > 0.78 ? 1 - (t - 0.78) * 3.4 : 1), fold = 1 + 0.035 * Math.sin(a * 5 + t * 7) + 0.03 * noise(cs * 3 + w * 9, t * 6, sn * 3);
    return [Math.sign(cs) * Math.abs(cs) ** e * (w / 2) * Math.max(0.22, belly) * fold, t * h, -Math.sign(sn) * Math.abs(sn) ** e * (d / 2) * Math.max(0.16, belly) * fold];
  }, { c, both: true });
  p.sheet('sack', 12, 1, (u, v) => { const a = u * TAU; return [Math.cos(a) * w * 0.4 * (1 - v), 0.004, Math.sin(a) * d * 0.4 * (1 - v)]; }, { c, both: true });
  if (tied) p.lathe('leather', [[w * 0.11, h * 0.93], [w * 0.13, h * 0.96], [w * 0.11, h * 0.99]], 10, { c: [0.5, 0.36, 0.24] });
};

const hayBale = (p: Mesher): void => {
  const [w, h, d] = [0.98, 0.46, 0.5], at = (x: number, y: number, z: number): V3 => [x * w / 2, h / 2 + y * h / 2, z * d / 2];
  // Six bulging faces, roughened, and a coat of straws standing off them.
  for (const [o, u, v] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]] as [V3, V3, V3][]) {
    const point = (s: number, t: number): V3 => {
      const a = (s - 0.5) * 2, b = (t - 0.5) * 2, q = [0, 1, 2].map((i) => o[i]! + u[i]! * a + v[i]! * b), n = 0.97 + 0.05 * noise(q[0]! * 5, q[1]! * 5 + 7, q[2]! * 5), string = Math.abs(Math.abs(q[0]!) - 0.42) < 0.05 && !o[0] ? 0.955 : 1;
      return at(q[0]! * n, q[1]! * n * string, q[2]! * n * string);
    };
    p.sheet('hay', 12, 7, point, { c: [1, 0.92, 0.7] });
    for (let i = 0; i < (o[1] < 0 ? 0 : 46); i++) {
      const s = p.random(0.02, 0.98), t = p.random(0.04, 0.96), q = point(s, t), a = p.random(0, TAU), l = p.random(0.03, 0.09), k = p.random(0.65, 1.05), out = p.random(0.008, 0.03);
      const e = [0, 1, 2].map((j) => q[j]! + (u[j]! * Math.cos(a) + v[j]! * Math.sin(a)) * l + o[j]! * out) as V3;
      p.quad('plain', q, [q[0] + u[0] * 0.004, q[1] + 0.003, q[2] + u[2] * 0.004], [e[0] + u[0] * 0.003, e[1] + 0.002, e[2] + u[2] * 0.003], e, { both: true, c: [0.62 * k, 0.5 * k, 0.25 * k] });
    }
  }
  for (const s of [-1, 1]) p.tube('sack', [[s * 0.21, 0.012, 0.24], [s * 0.21, 0.45, 0.24], [s * 0.21, 0.452, -0.24], [s * 0.21, 0.012, -0.24]], 0.007, 4, { closed: true, c: [0.6, 0.48, 0.32] });
};

const trough = (p: Mesher): void => {
  const L = 0.85, W = 0.29, c: V3 = [0.85, 0.72, 0.58];
  for (const s of [-1, 1]) for (const [y0, y1] of [[0.1, 0.3], [0.31, 0.5]] as const) p.quad('timber', [s > 0 ? -L : L, y0, s * (W - 0.09 + y0 * 0.18)], [s > 0 ? L : -L, y0, s * (W - 0.09 + y0 * 0.18)], [s > 0 ? L : -L, y1, s * (W - 0.09 + y1 * 0.18)], [s > 0 ? -L : L, y1, s * (W - 0.09 + y1 * 0.18)], { c }), p.quad('timber', [s > 0 ? L : -L, y0, s * (W - 0.13 + y0 * 0.18)], [s > 0 ? -L : L, y0, s * (W - 0.13 + y0 * 0.18)], [s > 0 ? -L : L, y1, s * (W - 0.13 + y1 * 0.18)], [s > 0 ? L : -L, y1, s * (W - 0.13 + y1 * 0.18)], { c: [0.5, 0.45, 0.36] }), p.beam('timber', [-L, 0.5, s * W * 0.96], [L, 0.5, s * W * 0.96], 0.05, 0.035, { c });
  for (const s of [-1, 1]) { p.box('timber', [s * L - 0.025, 0.06, -W + 0.02], [s * L + 0.025, 0.5, W - 0.02], { c, grain: 2 }); p.box('timber', [s * 0.6 - 0.05, 0, -W], [s * 0.6 + 0.05, 0.1, W], { c }); }
  p.box('timber', [-L, 0.08, -W + 0.06], [L, 0.11, W - 0.06], { c });
  p.quad('water', [-L + 0.02, 0.4, W - 0.06], [L - 0.02, 0.4, W - 0.06], [L - 0.02, 0.4, -W + 0.06], [-L + 0.02, 0.4, -W + 0.06], { c: [0.1, 0.1, 0.075] });
  for (const x of [-0.5, 0.5]) for (const s of [-1, 1]) p.beam('rust', [x, 0.1, s * (W - 0.07)], [x, 0.5, s * (W + 0.005)], 0.05, 0.012, { up: [0, 0, 1] });
};

const piano = (p: Mesher): void => {
  const w = 0.75, c: V3 = [0.62, 0.42, 0.3], wood = 'panel';
  p.box('floor', [-w, 0.08, -0.32], [w, 1.22, 0.02], { c: [0.5, 0.32, 0.23], grain: 0 });
  p.box('floor', [-w - 0.03, 1.22, -0.33], [w + 0.03, 1.27, 0.06], { c: [0.55, 0.35, 0.25], grain: 0 });
  for (const s of [-1, 1]) { p.box('floor', [Math.min(s * w, s * (w - 0.06)), 0, -0.32], [Math.max(s * w, s * (w - 0.06)), 1.22, 0.05], { c: [0.5, 0.32, 0.23], grain: 1 }); p.box('floor', [Math.min(s * w, s * (w - 0.06)), 0.58, 0], [Math.max(s * w, s * (w - 0.06)), 0.76, 0.33], { c: [0.5, 0.32, 0.23], grain: 2 }); p.at(s * (w - 0.05), 0, 0.26, 0, () => p.lathe('floor', [[0.045, 0], [0.05, 0.03], [0.028, 0.08], [0.045, 0.25], [0.03, 0.45], [0.05, 0.53], [0.05, 0.58]], 10, { c: [0.5, 0.32, 0.23] })); }
  p.box('floor', [-w + 0.06, 0.58, 0], [w - 0.06, 0.64, 0.33], { c: [0.5, 0.32, 0.23], grain: 0 });
  p.box('plain', [-w + 0.08, 0.64, 0.05], [w - 0.08, 0.695, 0.3], { c: [0.72, 0.68, 0.56] });
  for (let i = 0; i < 42; i++) { const x = -w + 0.08 + (i * (2 * w - 0.16)) / 42; p.box('plain', [x - 0.0012, 0.69, 0.05], [x + 0.0012, 0.6965, 0.301], { c: [0.1, 0.09, 0.08], skip: '-y-z' }); if (![2, 6].includes(i % 7)) p.box('plain', [x + 0.024, 0.695, 0.05], [x + 0.043, 0.71, 0.2], { c: [0.035, 0.03, 0.03] }); }
  p.box('floor', [-w + 0.06, 0.7, 0.01], [w - 0.06, 0.8, 0.05], { c: [0.5, 0.32, 0.23], grain: 0 });
  for (const s of [-1, 0, 1]) p.quad(wood, [s * 0.46 - 0.2, 0.84, 0.024], [s * 0.46 + 0.2, 0.84, 0.024], [s * 0.46 + 0.2, 1.18, 0.024], [s * 0.46 - 0.2, 1.18, 0.024], { c });
  p.quad(wood, [-w + 0.12, 0.14, 0.024], [w - 0.12, 0.14, 0.024], [w - 0.12, 0.55, 0.024], [-w + 0.12, 0.55, 0.024], { c });
  for (const s of [-1, 1]) { p.tube('brass', [[s * 0.48, 1.0, 0.025], [s * 0.48, 0.99, 0.12], [s * 0.48, 1.03, 0.13]], 0.01, 6); p.at(s * 0.48, 1.03, 0.13, 0, () => { p.lathe('brass', [[0.035, 0], [0.038, 0.01], [0.014, 0.012]], 8); p.lathe('plain', [[0.013, 0.01], [0.013, 0.1], [0, 0.104]], 7, { c: [0.8, 0.74, 0.58] }); }); }
  for (const s of [-0.09, 0.09]) p.box('brass', [s - 0.03, 0.05, 0.02], [s + 0.03, 0.07, 0.14]);
};

const safe = (p: Mesher): void => {
  const w = 0.38, d = 0.35, h = 0.92, c: V3 = [0.5, 0.52, 0.5];
  p.box('iron', [-w, 0.1, -d], [w, h, d], { c, cut: 0.4 });
  p.box('iron', [-w - 0.02, h, -d - 0.02], [w + 0.02, h + 0.05, d + 0.02], { c });
  p.box('iron', [-w - 0.02, 0.08, -d - 0.02], [w + 0.02, 0.14, d + 0.02], { c });
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.at(x * (w - 0.08), 0, z * (d - 0.08), 0, () => p.lathe('rust', [[0.05, 0], [0.06, 0.04], [0.04, 0.09]], 10));
  p.box('iron', [-w + 0.06, 0.2, d], [w - 0.06, h - 0.06, d + 0.03], { c: [0.62, 0.64, 0.62] });
  for (const [a, b] of [[[-w + 0.1, 0.24], [w - 0.1, 0.24]], [[w - 0.1, 0.24], [w - 0.1, h - 0.1]], [[w - 0.1, h - 0.1], [-w + 0.1, h - 0.1]], [[-w + 0.1, h - 0.1], [-w + 0.1, 0.24]]] as const) p.beam('brass', [a[0], a[1], d + 0.032], [b[0], b[1], d + 0.032], 0.006, 0.01);
  const k = new Carpenter(p);
  k.facing(0.05, 0.6, d + 0.03, () => p.lathe('brass', [[0.07, 0], [0.07, 0.012], [0.045, 0.02], [0.04, 0.05], [0, 0.055]], 18));
  k.facing(-0.14, 0.6, d + 0.03, () => { p.lathe('brass', [[0.03, 0], [0.03, 0.03], [0, 0.035]], 10); });
  p.beam('brass', [-0.14, 0.68, d + 0.07], [-0.14, 0.52, d + 0.07], 0.022);
  for (const y of [0.32, 0.8]) p.tube('iron', [[w - 0.03, y - 0.05, d + 0.02], [w - 0.03, y + 0.05, d + 0.02]], 0.02, 8, { c });
};

const anvil = (p: Mesher): void => {
  p.lathe('bark', [[0.24, 0], [0.22, 0.2], [0.215, 0.46]], 14);
  p.lathe('timber', [[0.215, 0.46], [0, 0.462]], 14, { c: [0.85, 0.7, 0.52] });
  p.lathe('rust', [[0.226, 0.34], [0.232, 0.34], [0.23, 0.39], [0.224, 0.39]], 14, { hard: true });
  const c: V3 = [0.95, 0.95, 0.95], layer = (rows: [number, number, number][]) => p.sheet('iron', 4, rows.length - 1, (u, v) => { const [x, z, y] = rows[Math.round(v * (rows.length - 1))]!, q = Math.round(u * 4) % 4; return [(q === 0 || q === 3 ? -1 : 1) * x, y, (q < 2 ? 1 : -1) * z]; }, { c });
  layer([[0.15, 0.11, 0.462], [0.15, 0.11, 0.5], [0.08, 0.06, 0.55], [0.07, 0.05, 0.6], [0.14, 0.07, 0.65], [0.17, 0.075, 0.67], [0.17, 0.075, 0.76]]);
  p.quad('iron', [-0.17, 0.76, 0.075], [0.17, 0.76, 0.075], [0.17, 0.76, -0.075], [-0.17, 0.76, -0.075], { c: [1, 1, 1] });
  new Carpenter(p).lying(0.16, 0.7, 0, () => p.lathe('iron', [[0.07, 0], [0.066, 0.06], [0.05, 0.14], [0.02, 0.21], [0, 0.23]], 12, { c }));
  p.box('iron', [-0.26, 0.7, -0.06], [-0.17, 0.76, 0.06], { c });
  p.tube('timber', [[-0.1, 0.785, 0.02], [0.06, 0.785, -0.02], [0.2, 0.79, -0.05]], 0.012, 6);
  p.box('iron', [-0.15, 0.762, -0.02], [-0.09, 0.808, 0.09], { c: [0.7, 0.7, 0.7] });
};

const trolley = (p: Mesher): void => {
  const k = new Carpenter(p), c: V3 = [0.42, 0.5, 0.4];
  for (let i = 0; i < 6; i++) p.box('timber', [-0.8, 0.5, -0.42 + i * 0.142], [0.8, 0.54, -0.29 + i * 0.142], { c: [0.9, 0.76, 0.6] });
  for (const z of [-0.36, 0.36]) p.beam('paint', [-0.82, 0.45, z], [0.82, 0.45, z], 0.07, 0.09, { c });
  for (const x of [-0.78, 0.78]) p.beam('paint', [x, 0.45, -0.42], [x, 0.45, 0.42], 0.07, 0.09, { c });
  for (const z of [-0.36, 0.36]) { p.beam('paint', [-0.78, 0.5, z], [-0.92, 1.12, z], 0.05, 0.05, { c }); for (const x of [-0.5, 0.5]) k.facing(x, 0.21, z * 1.12, () => spoked(p, 0.21, [0.5, 0.2, 0.14])); }
  for (const y of [0.78, 1.1]) p.beam('paint', [-0.86 - (y - 0.8) * 0.17, y, -0.38], [-0.86 - (y - 0.8) * 0.17, y, 0.38], 0.045, 0.045, { c });
  for (const x of [-0.5, 0.5]) { p.beam('rust', [x, 0.21, -0.42], [x, 0.21, 0.42], 0.035); for (const z of [-0.3, 0.3]) p.beam('rust', [x, 0.21, z], [x, 0.42, z], 0.05, 0.03); }
};

const cart = (p: Mesher): void => {
  const k = new Carpenter(p), c: V3 = [0.86, 0.68, 0.5];
  p.box('timber', [-0.5, 0.5, -0.75], [0.5, 0.54, 0.62], { c, grain: 2 });
  for (const s of [-1, 1]) { for (const y of [0.62, 0.8]) p.beam('timber', [s * 0.5, y, -0.75], [s * (0.5 + (y - 0.6) * 0.15), y, 0.62], 0.03, 0.15, { c }); for (const z of [-0.7, 0, 0.57]) p.beam('timber', [s * 0.53, 0.5, z], [s * 0.57, 0.92, z], 0.04, 0.05, { c }); p.beam('timber', [s * 0.4, 0.47, -0.5], [s * 0.3, 0.6, 1.28], 0.05, 0.06, { c }); k.lying(s * 0.64, 0.46, -0.1, () => spoked(p, 0.46, [0.75, 0.55, 0.38])); }
  for (const z of [-0.76, 0.63]) for (const y of [0.62, 0.8]) p.beam('timber', [-0.5, y, z], [0.5, y, z], 0.03, 0.15, { c });
  p.beam('rust', [-0.62, 0.46, -0.1], [0.62, 0.46, -0.1], 0.05);
  p.beam('timber', [-0.32, 0.6, 1.25], [0.32, 0.6, 1.25], 0.045);
  for (const s of [-1, 1]) p.beam('timber', [s * 0.36, 0.5, 0.5], [s * 0.36, 0, 0.56], 0.05, 0.05, { c });
};

const saddle = (p: Mesher): void => {
  // A stand of two crossed trestles with a saddle thrown over it.
  const wood: V3 = [0.85, 0.7, 0.54];
  for (const z of [-0.34, 0.34]) for (const s of [-1, 1]) p.beam('timber', [s * 0.27, 0, z * 1.1], [s * 0.04, 0.74, z], 0.05, 0.05, { c: wood });
  p.beam('timber', [0, 0.74, -0.44], [0, 0.74, 0.44], 0.12, 0.08, { c: wood });
  for (const z of [-0.36, 0.36]) p.beam('timber', [-0.19, 0.3, z], [0.19, 0.3, z], 0.03, 0.07, { c: wood });
  const hide: V3 = [0.95, 0.72, 0.5], dark: V3 = [0.6, 0.42, 0.3];
  p.sheet('leather', 16, 12, (u, v) => { const z = (v - 0.5) * 0.6, a = (u - 0.5) * 2, y = 0.84 + 0.2 * (Math.abs(v - 0.5) * 2) ** 2.4 * (v < 0.5 ? 1 : 0.8) - 0.33 * Math.abs(a) ** 2.1; return [a * 0.27, y, z]; }, { both: true, c: hide });
  // Skirts, stirrup straps and the horn.
  for (const s of [-1, 1]) {
    p.sheet('leather', 8, 6, (u, v) => { const z = (u - 0.5) * (0.62 - 0.12 * v), y = 0.66 - v * 0.24; return [s * (0.21 + 0.06 * v), y, z]; }, { both: true, c: hide });
    p.beam('leather', [s * 0.27, 0.62, 0.03], [s * 0.31, 0.26, 0.05], 0.014, 0.07, { c: dark });
    p.tube('timber', [[s * 0.31, 0.27, -0.02], [s * 0.315, 0.2, -0.045], [s * 0.315, 0.13, -0.03], [s * 0.315, 0.12, 0.05], [s * 0.315, 0.13, 0.13], [s * 0.315, 0.2, 0.145], [s * 0.31, 0.27, 0.12]], 0.013, 6, { closed: true, c: wood });
  }
  p.at(0, 0.98, 0.3, 0, () => p.lathe('leather', [[0.045, -0.06], [0.026, 0], [0.024, 0.05], [0.05, 0.075], [0.045, 0.09], [0, 0.095]], 12, { c: dark }));
  p.tube('sack', Array.from({ length: 34 }, (_, i): V3 => { const a = (i / 11) * TAU; return [0.29 + 0.006 * (i % 3), 0.52 - Math.cos(a) * 0.12, 0.2 + Math.sin(a) * 0.1]; }), 0.01, 5);
};

const hat = (p: Mesher): void => {
  const c: V3 = [0.62, 0.46, 0.33];
  p.sheet('leather', 30, 9, (u, v) => {
    const a = u * TAU, s = Math.sin(a), q = Math.cos(a), r = v < 0.45 ? 0.2 - (v / 0.45) * 0.105 : 0.095 - 0.03 * ((v - 0.45) / 0.55) ** 2 * (v > 0.98 ? 3.1 : 1);
    // The brim curls up at the sides, and the crown is pinched in at the top.
    const curl = v < 0.45 ? (1 - v / 0.45) ** 2 * 0.07 * s * s : 0, y = v < 0.45 ? 0.028 + curl : 0.028 + ((v - 0.45) / 0.55) * 0.12, dent = v > 0.8 ? 0.022 * Math.exp(-((s * 3) ** 2)) * ((v - 0.8) / 0.2) : 0;
    return [s * r * 0.95, y - dent, q * r * 1.14];
  }, { c, both: true });
  p.lathe('leather', [[0.097, 0.03], [0.097, 0.052]], 26, { c: [0.22, 0.15, 0.11] });
};

const tumbleweed = (p: Mesher): void => {
  for (let i = 0; i < 74; i++) {
    const r = p.random(0.2, 0.36), a = p.random(0, TAU), b = Math.acos(p.random(-1, 1)), from = p.random(0, TAU), span = p.random(1.2, 3.4), k = p.random(0.6, 1.1);
    p.within(new Matrix4().makeRotationY(a).multiply(new Matrix4().makeRotationX(b)).setPosition(0, 0.36, 0), () => p.tube('plain', Array.from({ length: 8 }, (_, q): V3 => { const t = from + (span * q) / 7, rr = r * (1 - 0.35 * (q / 7) * p.rng()); return [Math.cos(t) * rr, p.random(-0.03, 0.03), Math.sin(t) * rr]; }), (t) => 0.007 * (1 - 0.6 * t), 3, { c: [0.52 * k, 0.4 * k, 0.24 * k] }));
  }
};

const barrelCactus = (p: Mesher): void => {
  const n = 40, at = (u: number, v: number): V3 => { const a = u * TAU, rib = Math.round(u * n) % 2 ? 1 : 0.84, r = 0.25 * Math.sin(Math.min(1, v * 0.94 + 0.12) * Math.PI) ** 0.55 * rib; return [Math.sin(a) * r, v * 0.56, Math.cos(a) * r]; };
  p.sheet('cactus', n, 12, at, { tint: (u, v) => { const k = (Math.round(u * n) % 2 ? 1 : 0.4) * (0.8 + 0.3 * v); return [0.27 * k, 0.36 * k, 0.16 * k]; } });
  for (let i = 1; i < n; i += 2) for (let j = 1; j < 11; j++) { const q = at(i / n, (j + 0.3) / 12), l = Math.hypot(q[0], q[2]); for (const s of [-1, 1]) { const o = 0.035, e: V3 = [q[0] * (1 + o / l) + (s * q[2] * 0.02) / l, q[1] + p.random(-0.01, 0.02), q[2] * (1 + o / l) - (s * q[0] * 0.02) / l]; p.quad('plain', q, [q[0], q[1] + 0.004, q[2]], [e[0], e[1] + 0.001, e[2]], e, { both: true, c: [0.7, 0.55, 0.32] }); } }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; p.at(Math.sin(a) * 0.07, 0.55, Math.cos(a) * 0.07, a, () => p.lathe('plain', [[0.012, 0], [0.024, 0.03], [0.032, 0.055], [0.01, 0.045]], 7, { c: [0.72, 0.36, 0.1], both: true })); }
};

const pricklyPear = (p: Mesher): void => {
  const pad = (at: V3, yaw: number, lean: number, h: number, depth: number): void => p.within(new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationZ(lean)).setPosition(...at), () => {
    const w = h * 0.4, k = p.random(0.8, 1.1);
    p.sheet('cactus', 14, 8, (u, v) => { const a = u * TAU, r = Math.sin(Math.min(1, v * 0.97 + 0.03) * Math.PI) ** 0.6 * (0.75 + 0.35 * v); return [Math.sin(a) * r * w, v * h, Math.cos(a) * r * 0.035]; }, { c: [0.31 * k, 0.4 * k, 0.21 * k] });
    for (let i = 0; i < 16; i++) { const x = p.random(-0.6, 0.6) * w, y = p.random(0.2, 0.9) * h, s = i % 2 ? 1 : -1; p.quad('plain', [x, y, s * 0.03], [x + 0.004, y, s * 0.03], [x + 0.006, y + 0.02, s * 0.062], [x + 0.004, y + 0.02, s * 0.062], { both: true, c: [0.75, 0.66, 0.46] }); }
    if (!depth) for (let i = 0; i < 3; i++) p.at((i - 1) * w * 0.55, h * (i === 1 ? 0.98 : 0.86), 0, 0, () => p.lathe('cactus', [[0.008, -0.01], [0.022, 0.02], [0.02, 0.05], [0, 0.055]], 7, { c: [0.5, 0.12, 0.16] }));
  });
  pad([0, 0, 0], 0.3, 0, 0.36, 1);
  pad([0.03, 0.3, 0], 0.9, -0.45, 0.3, 0);
  pad([-0.04, 0.31, 0.01], 0.1, 0.5, 0.3, 0);
  pad([0.15, 0, 0.08], 1.7, -0.3, 0.32, 1);
  pad([-0.17, 0, -0.04], 2.4, 0.25, 0.3, 1);
  pad([-0.2, 0.26, -0.03], 2.9, -0.2, 0.26, 0);
  pad([0.17, 0.28, 0.1], 2.1, 0.3, 0.27, 0);
};

const wagonWheel = (p: Mesher): void => new Carpenter(p).facing(0, 0.56, 0, () => spoked(p, 0.56));

const cashBag = (p: Mesher): void => {
  moneybag(p, 0.2);
  // A coin's shape stamped on the front.
  new Carpenter(p).facing(0, 0.13, 0.196, () => p.lathe('plain', [[0.06, 0], [0.07, 0.002]], 18, { both: true, c: [0.13, 0.09, 0.05] }));
};

const items = {
  // ---- built here
  hayBale: { build: hayBale, name: 'Hay_Bale', size: [1, 0.48, 0.55] },
  trough: { build: trough, name: 'Water_Trough', size: [1.75, 0.52, 0.6] },
  wheel: { build: wagonWheel, name: 'Wagon_Wheel', size: [1.12, 1.12, 0.22] },
  sack: { build: sack(0.52, 0.74, 0.36, [0.95, 0.85, 0.68], true), name: 'Grain_Sack', size: [0.53, 0.74, 0.37] },
  mailbag: { build: sack(0.6, 0.6, 0.42, [0.5, 0.55, 0.48], true), name: 'Mail_Bag', size: [0.61, 0.6, 0.43] },
  moneybag: { build: cashBag, name: 'Money_Bag', size: [0.4, 0.39, 0.4] },
  piano: { build: piano, name: 'Piano', size: [1.56, 1.27, 0.66] },
  safe: { build: safe, name: 'Bank_Safe', size: [0.8, 0.97, 0.8] },
  anvil: { build: anvil, name: 'Anvil', size: [0.68, 0.81, 0.48] },
  trolley: { build: trolley, name: 'Luggage_Trolley', size: [1.75, 1.15, 1] },
  cart: { build: cart, name: 'Hand_Cart', size: [1.48, 0.92, 2.04] },
  saddle: { build: saddle, name: 'Saddle', size: [0.66, 1.08, 0.88] },
  hat: { build: hat, name: 'Cowboy_Hat', size: [0.38, 0.15, 0.46] },
  tumbleweed: { build: tumbleweed, name: 'Tumbleweed', size: [0.72, 0.72, 0.72] },
  barrelCactus: { build: barrelCactus, name: 'Barrel_Cactus', size: [0.54, 0.6, 0.54] },
  pricklyPear: { build: pricklyPear, name: 'Prickly_Pear', size: [0.61, 0.63, 0.41] },
  // ---- scans
  barrel: { asset: 'wine_barrel_01', name: 'Wooden_Barrel', size: [0.74, 0.87, 0.76], triangles: 4000, texture: 512, lite: 2000 },
  crate: { asset: 'wooden_crate_01', name: 'Wooden_Crate', size: [0.82, 0.35, 0.41], triangles: 3000, texture: 512, lite: 1400 },
  longCrate: { asset: 'wooden_crate_02', name: 'Long_Crate', size: [0.53, 0.46, 1.17], triangles: 2600, texture: 512, lite: 1200 },
  bucket: { asset: 'wooden_bucket_01', name: 'Wooden_Bucket', size: [0.37, 0.55, 0.34], triangles: 3000, texture: 512, lite: 1400 },
  tub: { asset: 'wooden_bucket_02', name: 'Wash_Tub', size: [0.62, 0.35, 0.62], triangles: 3000, texture: 512, lite: 1400 },
  churn: { asset: 'metal_jug', name: 'Milk_Churn', scale: 1.9, size: [0.38, 0.55, 0.38], triangles: 3000, texture: 512, lite: 1400 },
  lantern: { asset: 'Lantern_01', name: 'Oil_Lantern', scale: 1.3, size: [0.16, 0.38, 0.13], triangles: 4000, error: 0.02, texture: 512, lite: 1800, noGlass: true },
  boxLantern: { asset: 'wooden_lantern_01', name: 'Wooden_Lantern', size: [0.22, 0.53, 0.23], triangles: 3500, texture: 512, lite: 1500, noGlass: true },
  oilLamp: { asset: 'vintage_oil_lamp', name: 'Table_Lamp', size: [0.22, 0.47, 0.22], triangles: 3500, texture: 512, lite: 1600, noGlass: true },
  chair: { asset: 'gallinera_chair', name: 'Saloon_Chair', size: [0.58, 1.03, 0.6], triangles: 4500, texture: 512, lite: 2000 },
  blueChair: { asset: 'painted_wooden_chair_01', name: 'Painted_Chair', size: [0.43, 0.96, 0.54], texture: 512 },
  rocker: { asset: 'Rockingchair_01', name: 'Rocking_Chair', size: [0.71, 1, 0.83], triangles: 4500, texture: 512, lite: 2000 },
  cardTable: { asset: 'round_wooden_table_01', name: 'Card_Table', scale: 0.78, size: [1.09, 0.78, 1.09], triangles: 3000, texture: 512, lite: 1500 },
  cafeTable: { asset: 'round_wooden_table_02', name: 'Small_Table', size: [0.8, 0.75, 0.8], triangles: 3000, texture: 512, lite: 1500 },
  table: { asset: 'wooden_table_02', name: 'Kitchen_Table', size: [1.13, 0.8, 0.71], texture: 512 },
  stool: { asset: 'wooden_stool_01', name: 'Milking_Stool', size: [0.42, 0.44, 0.44], triangles: 2600, texture: 512, lite: 1200 },
  barStool: { asset: 'bar_chair_round_01', name: 'Bar_Stool', size: [0.48, 0.75, 0.49], triangles: 4000, texture: 512, lite: 2000 },
  bench: { asset: 'painted_wooden_bench', name: 'Painted_Bench', size: [1.16, 0.89, 0.5], texture: 512 },
  bed: { asset: 'old_bed_frame', name: 'Iron_Bed', size: [0.9, 1.2, 2], triangles: 8000, texture: 512, lite: 3400 },
  nightstand: { asset: 'ClassicNightstand_01', name: 'Nightstand', size: [0.57, 0.7, 0.42], texture: 512 },
  drawers: { asset: 'GothicCommode_01', name: 'Chest_Of_Drawers', size: [1.2, 1.21, 0.58], texture: 512, lite: 2000 },
  armchair: { asset: 'ArmChair_01', name: 'Armchair', size: [0.85, 1.06, 0.77], texture: 512, lite: 2600 },
  clock: { asset: 'vintage_grandfather_clock_01', name: 'Grandfather_Clock', size: [0.63, 2.19, 0.43], triangles: 6000, texture: 512, lite: 2600, noGlass: true },
  mantelClock: { asset: 'mantel_clock_01', name: 'Mantel_Clock', size: [0.34, 0.16, 0.13], triangles: 3500, texture: 512, lite: 1600, noGlass: true },
  register: { asset: 'CashRegister_01', name: 'Cash_Register', size: [0.6, 0.62, 0.62], triangles: 4500, texture: 512, lite: 1800 },
  strongbox: { asset: 'treasure_chest', name: 'Strongbox', size: [0.96, 0.62, 0.52], triangles: 4500, texture: 512, lite: 2000 },
  suitcase: { asset: 'vintage_suitcase', name: 'Suitcase', pick: /_01_/, size: [0.69, 0.57, 0.24], triangles: 3000, texture: 512, lite: 1500 },
  oldCase: { asset: 'vintage_suitcase', name: 'Travelled_Suitcase', pick: /_02_/, size: [0.69, 0.57, 0.24], triangles: 3000, texture: 512, lite: 1500 },
  whiskey: { asset: 'wine_bottles_01', name: 'Whiskey_Bottle', pick: /burgundy/, without: /_wine_/, bottle: [0.16, 0.06, 0.012], size: [0.08, 0.31, 0.08], triangles: 2000, texture: 512, lite: 1200 },
  goblet: { asset: 'brass_goblets', name: 'Goblet', pick: /_01$/, size: [0.15, 0.27, 0.15], triangles: 1500, texture: 256 },
  vase: { asset: 'ceramic_vase_02', name: 'Clay_Jar', scale: 1.4, size: [0.31, 0.44, 0.31], texture: 512, lite: 1200 },
  copperPot: { asset: 'brass_pot_01', name: 'Copper_Pot', size: [0.3, 0.29, 0.3], triangles: 2500, texture: 512, lite: 1200 },
  enamelPot: { asset: 'pot_enamel_01', name: 'Coffee_Pot', size: [0.26, 0.18, 0.18], triangles: 2200, texture: 512, lite: 1000 },
  basket: { asset: 'wicker_basket_02', name: 'Wicker_Basket', size: [0.35, 0.2, 0.25], triangles: 4500, error: 0.02, texture: 512, lite: 2400 },
  spinningWheel: { asset: 'spinning_wheel_01', name: 'Spinning_Wheel', size: [0.49, 0.97, 1.02], triangles: 7000, error: 0.01, texture: 512, lite: 3200 },
  cannon: { asset: 'cannon_01', name: 'Cannon', size: [1.23, 0.79, 2.3], triangles: 5500, texture: 512, lite: 2600 },
  ladder: { asset: 'wooden_ladder', name: 'Step_Ladder', size: [0.96, 1.33, 0.5], triangles: 3000, texture: 512, lite: 1400 },
  chalkboard: { asset: 'standing_chalkboard_01', name: 'Chalkboard', size: [0.92, 1.51, 0.76], triangles: 1800, texture: 512, lite: 1000 },
  desk: { asset: 'vintage_wooden_drawer_01', name: 'Filing_Drawers', scale: 0.8, size: [1.37, 0.87, 0.81], triangles: 3500, texture: 512, lite: 1600 },
  bookshelf: { asset: 'wooden_bookshelf_worn', name: 'Bookshelf', size: [1.37, 2.06, 0.58], triangles: 4000, texture: 512, lite: 1800 },
} satisfies Record<string, WestItem>;

export type WestKey = keyof typeof items;
export const ITEMS: Record<WestKey, WestItem> = items;

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const item = Object.values(ITEMS).find((i) => i.name === name);
  return item && 'asset' in item ? item.lite ?? 1500 : Infinity;
}

/** The floor under a spot, looking down from `from`. */
export function floorAt(p: Mesher, x: number, z: number, from = 1.05): number {
  let best = 0;
  for (const s of p.solids) if (s.max[1] <= from && s.max[1] > best && clearance(s, x, z) === 0) best = s.max[1];
  return best;
}

/** What, x, z, which way its front points (0 is south, a quarter turn is east), how high if not on the lowest floor; `o`: only in some rounds. */
type Row = [WestKey, number, number, number, (number | 'o')?, 'o'?];
export interface Placement { item: WestKey; x: number; z: number; yaw: number; y?: number; optional: boolean }

const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2, UP = 3.9, LOFT = 3.4;
const rows: Row[] = [
  // ---- the street
  ['trough', -21.9, -4.05, 0], ['trough', 16.4, -4.2, 0], ['trough', 3.9, 4.2, 0], ['barrel', -27.6, -4.2, 0], ['barrel', 9.9, -4.2, 1], ['barrel', 21.4, 4.1, 0.4], 
  ['cart', -6.2, 3.4, 1.9], ['cart', 19.4, -2.9, -1.25], ['hayBale', -18.4, 5.1, 0.2], ['hayBale', -26.6, 6, 0.1], ['wheel', -12.6, 6.6, 0.1], ['crate', 22.8, -5.2, 0.4, 'o'], ['tumbleweed', -2.2, 1.6, 0], ['tumbleweed', 12.3, 2.4, 1, 'o'], ['tumbleweed', 26.6, 5.8, 2], ['cannon', 26, 7.7, -1.9],
  ['pricklyPear', -30, -4.4, 0.4], ['barrelCactus', -29.8, 5.2, 0], ['barrelCactus', 23.2, 7.6, 0, 'o'], 
  // ---- the boardwalks
  ['rocker', -25.6, -6.2, 0.2], ['cafeTable', -23.8, -6.1, 0], ['bench', -16, -6.55, 0], ['chalkboard', -18, -6.1, -0.4],
  ['crate', -8.9, -6.4, 0.06], ['sack', -2.1, -6.45, -0.4], ['churn', -7.5, -6.55, 0], ['bench', 7.7, -6.3, 0], ['bucket', 4.05, -6.4, 0.2], 
  ['trolley', 6.8, 6, 0.1], ['suitcase', 15.4, 6.5, 0.2, 'o'], ['oldCase', 20.3, 6.3, 1.1],
  // ---- the saloon
  ['cardTable', -18.2, -15.1, 0], ['chair', -19.2, -15.2, E], ['chair', -17.2, -15, W], ['cardTable', -21.4, -10.6, 0.4], ['chair', -21.5, -9.6, N], ['cardTable', -17.4, -10.1, 0.2], ['chair', -17.4, -11.1, 0, 'o'], ['chair', -16.4, -10, W, 'o'], 
  ['barStool', -23.6, -10.5, W], ['barStool', -23.6, -12, W], ['barStool', -23.6, -15.2, W, 'o'], ['piano', -13.75, -13.3, W, 0.58], ['barStool', -14.75, -13.3, E, 0.58], ['clock', -25.6, -18.6, 0], ['hat', -18.35, -15.1, 0.5, 0.98], ['whiskey', -17.4, -10.1, 0, 0.98], ['whiskey', -24.6, -12.6, 0, 1.3], ['goblet', -24.55, -10.2, 0, 1.3], ['register', -24.55, -14.6, E, 1.3], 
  // upstairs
  ['bed', -25.7, -8.4, 0, UP], ['drawers', -21, -10.85, 0, UP], ['bed', -14.1, -8.5, 0, UP], ['nightstand', -15.1, -7.42, N, UP], ['armchair', -18.9, -8, 0.8, UP], ['oilLamp', -15.1, -7.42, 0, 4.6], 
  ['tub', -25.2, -17, 0, UP], ['spinningWheel', -26.1, -14.1, 0.5, UP], ['rocker', -26.2, -5.9, 0.3, UP], ['chair', -20.9, -5.9, E, UP], 
  // ---- the general store, below and on top
  ['register', -8.75, -9.6, E, 1.18], ['copperPot', -8.75, -11.8, 0, 1.18], ['sack', -2.1, -13.5, -0.9], ['table', -5.6, -11.6, 0], ['basket', -5.8, -11.6, 0.2, 1], ['churn', -7.7, -13.4, 0, 'o'], ['ladder', -9.9, -8.2, 0.9], ['hat', -5.2, -11.65, 1.2, 1],
  ['crate', -2.3, -17.2, 0.1], ['barrel', -9.9, -14.9, 0], ['blueChair', -6.6, -15.2, 2.4],
  ['barrel', -9.7, -8, 0, UP], ['crate', -4.1, -8.2, 0.2, UP], ['boxLantern', -4.3, -8.15, 0, 4.25], ['stool', -5.8, -9, 0, UP], 
  // ---- the jail
  ['desk', 7.6, -9.4, W], ['oilLamp', 7.5, -9.7, W, 1.07], ['enamelPot', 7.6, -9, 1, 1.07], ['bookshelf', 2.6, -10.95, 0], ['strongbox', 2.2, -8.2, E], ['bed', 2.35, -14.6, 0], ['bed', 8.25, -13, 0], ['stool', 7, -8.1, 0.4, 'o'],
  ['barrel', 2.4, -8, 0, UP], ['blueChair', 6, -8.2, N, UP],
  // ---- the bank
  ['bench', 12, -9.4, E], ['cafeTable', 19.8, -10, 0], ['mantelClock', 19.8, -10, W, 0.95], ['clock', 20.5, -12.4, W], ['register', 18.7, -16.2, N, 1.07], ['stool', 14.4, -12.6, 0, 'o'], 
  ['desk', 18.9, -16.2, 0], ['chair', 18.8, -17.2, 0], ['bookshelf', 16.62, -16.4, E], ['drawers', 20.45, -15.8, W, 'o'],
  ['safe', 15.3, -17.2, 0], ['moneybag', 15.3, -15.2, 0], ['strongbox', 12.6, -17.35, 0], ['moneybag', 12.6, -17.35, 0.3, 0.82, 'o'],
  ['crate', 12.2, -8.2, 0.2, UP], ['armchair', 15, -15.4, 0.6, UP], 
  // ---- back yards
  ['tub', -17.2, -20.4, 0], ['crate', -11.7, -17.8, 1.5], ['cart', -8, -20.6, 1.4], ['barrel', 0, -16.6, 0, 'o'], ['wheel', 13.4, -18.6, 0], ['barrelCactus', 17.4, -21.4, 0], ['pricklyPear', 4.6, -21.6, 0.2], ['tumbleweed', 21.8, -20.6, 0, 'o'], 
  // ---- the stable
  ['hayBale', -24.2, 8, 0.2], ['saddle', -18.4, 16.4, 0.3], ['saddle', -26.2, 11, 1.2], ['hayBale', -25.4, 17.2, 0.1, 'o'], ['sack', -14.7, 14.6, W], ['trough', -17, 14.8, 1.57], ['stool', -26, 14.2, 0], ['churn', -16.4, 17.1, 0], ['lantern', -24, 16.1, 0],
  ['hayBale', -26.8, 9, 0, LOFT], ['hayBale', -26.6, 15.2, 1.5, LOFT], ['hayBale', -16.8, 8.1, 0.2, LOFT], ['lantern', -23.9, 8, 0, LOFT],
  // ---- the smithy
  ['anvil', -7.4, 10.6, 0.3], ['barrel', -6.3, 13.1, 0], ['bucket', -7, 12, 0.5], ['longCrate', -10.3, 9.4, 0], ['stool', -5.6, 9, 0], 
  // ---- the station and its platform
  ['bench', 10.4, 14.5, N], ['bench', 14.4, 14.5, N], ['suitcase', 14.8, 12, 0.4], ['clock', 9.5, 9, E], ['armchair', 10.6, 9.2, 0.2],
  ['desk', 5.2, 9.2, 0], ['bookshelf', 4.55, 12.6, E], ['blueChair', 8, 10.9, E], ['mantelClock', 5.2, 9.1, 0, 1.47], ['mailbag', 8.2, 14.2, 0.6], 
  ['crate', 16.8, 14.3, E], ['barrel', 19.3, 9, 0], ['longCrate', 16.6, 9.1, 0, 'o'], 
  ['trolley', 4.4, 16.4, 0.05], ['oldCase', 4.7, 16.4, 0.3, 1.14], ['suitcase', 20.6, 16, 0.5], ['bench', 15.4, 15.5, 0], ['churn', 9.2, 15.5, 0], 
  // ---- the train
  ['suitcase', -4.45, 19.0, 1.57], ['hat', -0.7, 20.8, 0.4, 1.41], ['crate', 9.1, 19, 0.1], ['longCrate', 9, 20.6, 0], ['mailbag', 15.6, 19.2, 0.4], ['mailbag', 15.7, 20.6, 1.1, 'o'], ['strongbox', 14.6, 20.7, N],
  // ---- south of the line
  ['tumbleweed', -8, 22.7, 0], ['barrel', 18.6, 21.9, 0], ['barrelCactus', 2, 23.1, 0], ['pricklyPear', -24, 22.8, 0], ['crate', 24.8, 19.4, 0.8], ['cart', 22.4, 22.4, 1.3, 'o'],
];

export const placements = (): Placement[] => rows.map(([item, x, z, yaw, a, b]) => ({ item, x, z, yaw, ...(typeof a === 'number' && { y: a }), optional: a === 'o' || b === 'o' }));
