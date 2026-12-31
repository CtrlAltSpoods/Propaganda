/**
 * Mercy Junction, a frontier town at sundown. One unit is a metre, north is -Z,
 * and the sun goes down at the west end of the main street, which runs along X.
 *
 *   north side, west to east   the saloon (two floors and a balcony), the
 *                              general store, the sheriff's jail, the bank;
 *                              plank bridges join their upper floor and roofs
 *   south side, west to east   the livery stable with its hay loft, the smithy,
 *                              the water tower, and the railway station
 *   south of that              the evening train, standing at the platform
 */
import { Euler, Matrix4 } from 'three';
import type { V3 } from './kit.ts';
import { type Mesher, noise, smooth, type Tint } from './park_mesh.ts';
import { Carpenter, type Hole, type Skin } from './wildwest_kit.ts';
import { type SignId, SIGNS } from './wildwest_textures.ts';
import { TRACK_Z, train } from './wildwest_train.ts';

/** Where people can go: west, east, north, south. */
export const EDGE = { west: -31, east: 31, north: -23, south: 24 };
const TAU = Math.PI * 2;
/** The boardwalk, the upper floors and flat roofs, and the station. */
export const WALK = 0.2, UPPER = 3.9, PLATFORM = 0.6, LOFT = 3.4;

/** A turn any way at all, for rubble and coals. */
const tilt = (p: Mesher): Matrix4 => new Matrix4().makeRotationFromEuler(new Euler(p.random(-0.6, 0.6), p.random(0, TAU), p.random(-0.6, 0.6)));
const roll = (a: number): Matrix4 => new Matrix4().makeRotationZ(a);

export interface Zone { id: string; kind: string; min: V3; max: V3 }
export interface Lamp { pos: V3; color: V3; intensity: number; range: number; flicker?: number }
export interface Flame { pos: V3; size: number }
export interface Town { lamps: Lamp[]; flames: Flame[]; doorways: { name: string; pos: V3; width: number; height: number }[] }

const room = (id: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): Zone => ({ id, kind: 'room', min: [x0, y0, z0], max: [x1, y1, z1] });
const open = (id: string, x0: number, x1: number, z0: number, z1: number, y0 = -1, y1 = 14): Zone => ({ id, kind: 'open', min: [x0, y0, z0], max: [x1, y1, z1] });

/** Each room and stretch of the town has its own light. */
export const ZONES: Zone[] = [
  open('street_west', -31, -11.5, -4.8, 6.9), open('street_mid', -11.4, 4, -4.8, 6.9), open('street_east', 4.1, 31, -4.8, 6.9),
  open('yard_west', -31, -11, -23, -19.2), open('yard_east', -10.9, 31, -23, -18.3),
  room('saloon_hall', -26.9, -13.1, -18.9, -7.1, 0.1, 3.62), room('saloon_gallery', -26.9, -13.1, -18.9, -11.35, 3.64, 7.2),
  room('saloon_room_west', -26.9, -20.1, -11.2, -7.1, 3.64, 7.2), room('saloon_room_east', -19.9, -13.1, -11.2, -7.1, 3.64, 7.2),
  room('store', -10.4, -1.6, -14.1, -7.1, 0.1, 3.7), room('store_back', -10.4, -1.6, -17.9, -14.2, 0.1, 3.7),
  room('sheriff', 1.6, 8.9, -11.3, -7.1, 0.1, 3.7), room('cells', 1.6, 8.9, -15.9, -11.4, 0.1, 3.7),
  room('bank_hall', 11.1, 20.9, -14.25, -7.1, 0.1, 3.7), room('bank_office', 16.2, 20.9, -17.9, -14.35, 0.1, 3.7), room('bank_vault', 11.1, 16, -17.9, -14.35, 0.1, 3.7),
  open('roofs', -10.5, 21, -18, -7, 3.75, 14),
  room('stable', -27.9, -14.1, 7.1, 17.7, -0.1, 3.18), room('loft', -27.9, -14.1, 7.1, 17.7, 3.2, 8.2),
  open('smithy', -11.2, -2.8, 7, 14.1, -0.1, 4),
  room('waiting', 9.1, 15.9, 8.3, 14.9, 0.5, 4.2), room('tickets', 4.1, 8.9, 8.3, 14.9, 0.5, 4.2), room('freight', 16.1, 19.9, 8.3, 14.9, 0.5, 4.2),
  open('platform', 1, 24, 15.05, 18.4, 0.2, 3.5), room('coach', -5, 6.5, 18.6, 21.2, 0.9, 3.4), room('boxcar', 8.2, 16.4, 18.6, 21.2, 0.9, 3.5),
  open('smithy_back', -11.2, -2.8, 14.2, 17.9), open('tower', -2.7, 3.9, 7, 14.95), open('yard_south_east', 20.2, 31, 7, 14.95), open('boot_hill', 22.9, 31, -18.2, -4.9),
  open('track_west', -31, -5.1, 17.95, 24), open('track_east', -5, 31, 21.35, 24),
];

const FIRE: V3 = [1, 0.58, 0.26], OIL: V3 = [1, 0.76, 0.5];

/** Paint and wood. */
const RED: V3 = [0.46, 0.22, 0.17], CREAM: V3 = [0.88, 0.8, 0.64], OCHRE: V3 = [0.76, 0.62, 0.4], SAGE: V3 = [0.46, 0.54, 0.42], BARN: V3 = [0.8, 0.5, 0.42], WHITE: V3 = [0.92, 0.88, 0.8],
  BROWN: V3 = [0.42, 0.3, 0.2], GREY: V3 = [0.9, 0.84, 0.76], TEAL: V3 = [0.22, 0.36, 0.36], DARK: V3 = [0.34, 0.24, 0.17], IRON: V3 = [0.8, 0.8, 0.8];

export function buildTown(p: Mesher, spots: Record<SignId, [number, number, number, number]>): Town {
  const k = new Carpenter(p), town: Town = { lamps: [], flames: [], doorways: [] };
  const paint = (c: Tint): Skin => ({ mat: 'paint', c }), timber: Skin = { mat: 'timber' }, dark: Skin = { mat: 'timber', c: [0.55, 0.45, 0.36] };
  const door = (name: string, ax: 0 | 2, at: number, a: number, b: number, floor: number, high = 2.4): Hole => {
    town.doorways.push({ name, pos: ax === 0 ? [(a + b) / 2, floor, at] : [at, floor, (a + b) / 2], width: b - a, height: high });
    return { a, b, y0: floor, y1: floor + high, kind: 'door' };
  };
  const window = (mid: number, w: number, y0: number, y1: number, panes = 2): Hole => ({ a: mid - w / 2, b: mid + w / 2, y0, y1, kind: 'window', panes });

  /** A painted board `w` wide with its middle at x, y, z, turned to `yaw`. */
  const sign = (id: SignId, x: number, y: number, z: number, yaw: number, w: number, both = false): void => p.at(x, y, z, yaw, () => {
    const [l, t, r, b] = spots[id], s = SIGNS[id], h = (w * s.h) / s.w, e = 0.0015;
    const print = () => p.sheet('sign', Math.max(1, Math.round(w)), 1, (u, v) => [(u - 0.5) * w, (v - 0.5) * h, 0.025], { uv: (u, v) => [l + e + (r - l - 2 * e) * u, b - e - (b - t - 2 * e) * v] });
    print();
    if (both) p.at(0, 0, 0, Math.PI, print);
    if (w > 0.7) for (const [a, c] of [[[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0]], [[-w / 2, h / 2, 0], [w / 2, h / 2, 0]], [[-w / 2, -h / 2, 0], [-w / 2, h / 2, 0]], [[w / 2, -h / 2, 0], [w / 2, h / 2, 0]]] as [V3, V3][]) p.beam('timber', a, c, 0.07, 0.07, { c: [0.6, 0.5, 0.4], up: [0, 0, 1] });
  });

  /** A lit oil lantern hanging at x, y, z: its flame is there, its light spreads from just below. */
  const lantern = (x: number, y: number, z: number, intensity: number, range: number, o: { hook?: V3; flicker?: number } = {}): void => {
    p.at(x, y, z, 0, () => {
      p.lathe('iron', [[0, -0.15], [0.075, -0.15], [0.08, -0.12], [0.05, -0.09], [0.05, -0.075]], 10, { hard: true, c: IRON });
      p.lathe('glass', [[0.045, -0.075], [0.068, -0.02], [0.062, 0.05], [0.036, 0.1]], 10, { c: [1, 0.9, 0.7] });
      p.lathe('iron', [[0.045, 0.095], [0.07, 0.11], [0.035, 0.15], [0.02, 0.19], [0, 0.19]], 10, { c: IRON });
      p.lathe('glow', [[0, -0.06], [0.013, -0.04], [0.009, 0], [0, 0.03]], 6);
      for (const s of [-1, 1]) p.tube('iron', [[s * 0.07, -0.13, 0], [s * 0.085, 0, 0], [s * 0.05, 0.14, 0]], 0.006, 4, { c: IRON });
      p.tube('iron', [[-0.06, 0.12, 0], [-0.04, 0.24, 0], [0, 0.28, 0], [0.04, 0.24, 0], [0.06, 0.12, 0]], 0.005, 4, { c: IRON });
    });
    if (o.hook) p.tube('iron', [o.hook, [x, y + 0.28, z]], 0.008, 4, { c: IRON });
    town.flames.push({ pos: [x, y - 0.05, z], size: 0.075 });
    town.lamps.push({ pos: [x, y - 0.22, z], color: OIL, intensity, range, flicker: o.flicker ?? 0.12 });
  };

  /** A wagon wheel for a chandelier, or leaning against something. */
  const wheel = (r: number, c: V3 = [0.7, 0.55, 0.4]): void => {
    const n = Math.round(r * 18);
    p.lathe('timber', [[r - 0.07, -0.03], [r, -0.03], [r, 0.03], [r - 0.07, 0.03], [r - 0.07, -0.03]], 28, { hard: true, c });
    p.lathe('rust', [[r + 0.001, -0.032], [r + 0.009, -0.032], [r + 0.009, 0.032], [r + 0.001, 0.032]], 28, { hard: true });
    p.lathe('timber', [[0, -0.09], [0.07, -0.09], [0.1, 0], [0.07, 0.09], [0, 0.09]], 12, { c });
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; p.beam('timber', [Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07], [Math.sin(a) * (r - 0.05), 0, Math.cos(a) * (r - 0.05)], 0.035, 0.035, { c, ends: false }); }
  };
  const chandelier = (x: number, y: number, z: number, r: number, from: number, intensity: number, range: number): void => {
    p.at(x, y, z, 0, () => {
      wheel(r, [0.5, 0.38, 0.28]);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; p.tube('iron', [[Math.sin(a) * r * 0.95, 0.02, Math.cos(a) * r * 0.95], [0, Math.min(0.9, from - y), 0]], 0.009, 4, { c: IRON }); }
      if (from - y > 0.9) p.tube('iron', [[0, 0.9, 0], [0, from - y, 0]], 0.012, 5, { c: IRON });
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU, cx = x + Math.sin(a) * (r - 0.04), cz = z + Math.cos(a) * (r - 0.04);
      p.at(cx, y + 0.03, cz, 0, () => { p.lathe('brass', [[0, 0], [0.045, 0], [0.05, 0.02], [0.016, 0.025]], 8); p.lathe('plain', [[0.016, 0.02], [0.016, 0.12 + 0.03 * (i % 3)], [0, 0.125 + 0.03 * (i % 3)]], 7, { c: [0.8, 0.74, 0.58] }); });
      town.flames.push({ pos: [cx, y + 0.15 + 0.03 * (i % 3), cz], size: 0.08 });
    }
    town.lamps.push({ pos: [x, y - 0.55, z], color: OIL, intensity, range, flicker: 0.14 });
  };

  /** Boards along the foot of a room's walls. */
  const wainscot = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, skin: Skin, holes: { n?: Hole[]; s?: Hole[]; w?: Hole[]; e?: Hole[] } = {}): void => {
    const D = 0.03;
    const run = (list: Hole[] | undefined, a: number, b: number, make: (s0: number, s1: number) => void) => {
      let s = a;
      for (const q of [...(list ?? [])].filter((v) => v.kind !== 'window').sort((m, n) => m.a - n.a)) { if (q.a - 0.12 > s) make(s, q.a - 0.12); s = q.b + 0.12; }
      if (b > s) make(s, b);
    };
    const cap = (a: V3, b: V3) => p.beam('paint', a, b, 0.06, 0.05, { c: skin.c ?? [1, 1, 1], ends: false });
    run(holes.n, x0, x1, (a, b) => { k.face(skin.mat, [a, y, z0 + D], [1, 0, 0], [0, 1, 0], b - a, h, skin.c); cap([a, y + h, z0 + D], [b, y + h, z0 + D]); });
    run(holes.s, x0, x1, (a, b) => { k.face(skin.mat, [b, y, z1 - D], [-1, 0, 0], [0, 1, 0], b - a, h, skin.c); cap([a, y + h, z1 - D], [b, y + h, z1 - D]); });
    run(holes.w, z0, z1, (a, b) => { k.face(skin.mat, [x0 + D, y, b], [0, 0, -1], [0, 1, 0], b - a, h, skin.c); cap([x0 + D, y + h, a], [x0 + D, y + h, b]); });
    run(holes.e, z0, z1, (a, b) => { k.face(skin.mat, [x1 - D, y, a], [0, 0, 1], [0, 1, 0], b - a, h, skin.c); cap([x1 - D, y + h, a], [x1 - D, y + h, b]); });
  };

  /** A cornice: a deep moulding on brackets along the top of a false front. */
  const cornice = (x0: number, x1: number, y: number, z: number, face: 1 | -1, c: V3): void => {
    p.box('paint', [x0 - 0.15, y, Math.min(z, z + face * 0.32)], [x1 + 0.15, y + 0.1, Math.max(z, z + face * 0.32)], { c });
    p.box('paint', [x0 - 0.08, y - 0.12, Math.min(z, z + face * 0.2)], [x1 + 0.08, y, Math.max(z, z + face * 0.2)], { c });
    const n = Math.round((x1 - x0) / 0.8);
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; p.box('paint', [x - 0.05, y - 0.42, Math.min(z, z + face * 0.15)], [x + 0.05, y - 0.12, Math.max(z, z + face * 0.15)], { c }); }
  };

  /** A shelf of bottles, jars and tins along x (ax 0) or z (ax 2), from a to b. */
  const goods = (ax: 0 | 2, at: number, a: number, b: number, y: number, kind: 'bottles' | 'tins'): void => {
    for (let s = a + 0.08; s < b - 0.05;) {
      const q = p.rng(), r = kind === 'bottles' ? p.random(0.034, 0.045) : p.random(0.045, 0.07), h = kind === 'bottles' ? p.random(0.22, 0.32) : p.random(0.1, 0.22), d = p.random(-0.05, 0.05);
      const [x, z] = ax === 0 ? [s, at + d] : [at + d, s];
      const tint = ([[0.2, 0.1, 0.03], [0.05, 0.12, 0.05], [0.32, 0.2, 0.08], [0.22, 0.26, 0.24], [0.1, 0.05, 0.03]] as V3[])[Math.floor(q * 5)]!;
      const tin = ([[0.5, 0.12, 0.08], [0.62, 0.5, 0.28], [0.16, 0.26, 0.3], [0.68, 0.62, 0.5], [0.24, 0.32, 0.16], [0.5, 0.32, 0.12]] as V3[])[Math.floor(q * 6)]!;
      if (q > 0.12) p.at(x, y, z, 0, () => {
        if (kind === 'bottles') p.lathe('bottle', [[0, 0], [r, 0.005], [r, h * 0.58], [r * 0.36, h * 0.74], [r * 0.34, h], [0, h]], 8, { c: tint });
        else p.lathe('plain', [[r, 0], [r, h], [r * 0.9, h + 0.004], [0, h + 0.004]], 9, { c: tin });
      });
      s += r * 2 + p.random(0.015, 0.06);
    }
  };

  // ---------------------------------------------------------------- the ground
  p.inZone('ground', () => {
    p.solid([EDGE.west - 1, -1, EDGE.north - 1], [EDGE.east + 1, 0, EDGE.south + 1]);
  });
  p.inZone('edge', () => {
    const { west, east, north, south } = EDGE;
    for (const [a, b] of [[[west - 1, 0, north - 1], [west, 14, south + 1]], [[east, 0, north - 1], [east + 1, 14, south + 1]], [[west, 0, north - 1], [east, 14, north]], [[west, 0, south], [east, 14, south + 1]]] as [V3, V3][]) p.solid(a, b);
  });

  /** Boards up the corners of a building, over the joints of its walls. */
  const corners = (at: [number, number][], y0: number, y1: number, c: V3): void => { for (const [x, z] of at) p.box('paint', [x - 0.13, y0, z - 0.13], [x + 0.13, y1, z + 0.13], { c, grain: 1 }); };

  /** A boardwalk of planks laid across, on a frame. */
  const boardwalk = (x0: number, x1: number, z0: number, z1: number, y = WALK): void => {
    k.face('deck', [x0, y, z1], [1, 0, 0], [0, 0, -1], x1 - x0, z1 - z0, GREY);
    p.solid([x0, -0.2, z0], [x1, y, z1]);
    for (const z of [z0, z1]) p.beam('timber', [x0, y - 0.09, z], [x1, y - 0.09, z], 0.06, 0.18, { c: [0.72, 0.62, 0.52] });
    for (const x of [x0, x1]) p.beam('timber', [x, y - 0.09, z0], [x, y - 0.09, z1], 0.06, 0.18, { c: [0.72, 0.62, 0.52] });
  };

  /** A porch roof on posts over the boardwalk, sloping towards the street. */
  const porch = (x0: number, x1: number, wall: number, street: number, high: number, low: number, o: { mat?: string; c?: V3; post?: V3; posts?: number } = {}): void => {
    const south = street > wall, mat = o.mat ?? 'corrugated', c = o.c;
    const lowEdge: [V3, V3] = south ? [[x0, low, street + 0.3], [x1, low, street + 0.3]] : [[x1, low, street - 0.3], [x0, low, street - 0.3]];
    k.roof(mat, [lowEdge[0], lowEdge[1], [lowEdge[1][0], high, wall], [lowEdge[0][0], high, wall]], { ...(c && { c }), t: 0.08 });
    const n = o.posts ?? Math.max(2, Math.round((x1 - x0) / 2.9));
    const y = low - 0.08 - (high - low) * 0.02;
    p.beam('timber', [x0, y - 0.05, street], [x1, y - 0.05, street], 0.12, 0.16, { ...(o.post && { c: o.post }) });
    for (let i = 0; i <= n; i++) {
      const x = x0 + 0.12 + ((x1 - x0 - 0.24) * i) / n;
      k.post(x, street, WALK, y - 0.12, 0.13, { mat: 'timber', ...(o.post && { c: o.post }) });
      for (const s of [-1, 1]) if (x + s * 0.5 > x0 && x + s * 0.5 < x1) p.beam('timber', [x, y - 0.6, street], [x + s * 0.48, y - 0.12, street], 0.06, 0.08, { ...(o.post && { c: o.post }) });
    }
  };

  // ---------------------------------------------------------------- the saloon
  p.inZone('saloon', () => {
    const x0 = -27, x1 = -13, z0 = -19, z1 = -7, top = 7.2, out: Skin = { mat: 'clap', c: RED }, trim = CREAM;
    const paper: Skin = { mat: 'wallpaper', c: [0.62, 0.3, 0.24] }, plain: Skin = { mat: 'wallpaper', c: [0.62, 0.62, 0.5] };
    // The front: batwing doors between tall windows, and above them doors out to the balcony.
    const front = door('saloon doors', 0, z1, -21, -19, WALK, 2.6), backDoor = door('saloon back door', 0, z0, -23.6, -22, WALK);
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: UPPER - 0.11, face: 1, out, in: paper, trim, holes: [front, window(-24.6, 2, 0.95, 2.75, 3), window(-22.3, 1, 0.95, 2.75), window(-17.7, 1, 0.95, 2.75), window(-15.4, 2, 0.95, 2.75, 3)] });
    const balconyW = door('west room to balcony', 0, z1, -24.4, -22.9, UPPER, 2.4), balconyE = door('east room to balcony', 0, z1, -17.1, -15.6, UPPER, 2.4);
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: UPPER - 0.11, y1: top, face: 1, out, in: plain, trim, holes: [balconyW, balconyE, window(-25.8, 0.95, 4.75, 6.3), window(-21.4, 0.95, 4.75, 6.3), window(-18.6, 0.95, 4.75, 6.3), window(-14.2, 0.95, 4.75, 6.3)] });
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: top, y1: 8.7, face: 1, out, in: { mat: 'barn' }, trim, ends: true });
    cornice(x0, x1, 8.7, z1 + 0.1, 1, trim);
    for (const x of [x0, x1]) p.box('paint', [x - 0.1, 0, z1 - 0.12], [x + 0.1, 8.7, z1 + 0.14], { c: trim, grain: 1 });
    corners([[x0, z0], [x1, z0]], 0, top, trim);
    sign('saloon', -20, 7.92, z1 + 0.16, 0, 9.4);
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: top, face: -1, out, in: paper, trim, holes: [backDoor, window(-17.4, 0.95, 5.3, 6.6), window(-13.95, 0.8, 4.75, 6.3), window(-25, 0.95, 4.75, 6.3)] });
    const bridge = door('saloon to the store roof', 2, x1, -15.2, -13.7, UPPER, 2.4);
    k.wall({ ax: 2, at: x1, a: z0, b: z1, y0: 0, y1: top, face: 1, out, in: paper, trim, holes: [bridge, window(-9.2, 0.95, 4.75, 6.3)] });
    k.wall({ ax: 2, at: x0, a: z0, b: z1, y0: 0, y1: top, face: -1, out, in: paper, trim, holes: [window(-9.2, 0.95, 4.75, 6.3), window(-15.8, 0.95, 4.75, 6.3)] });
    // Floors. The gallery runs round a hall open to the roof; the stairs come up at its back.
    k.floor({ x: [x0, x1], z: [z0, z1], y: WALK, top: { mat: 'floor', c: [0.72, 0.66, 0.6] }, solid: false });
    p.solid([x0, -0.2, z0], [x1, WALK, z1]);
    const hall = { x: [-21.6, -14.8] as [number, number], z: [-17.2, -12.9] as [number, number] }, well = { x: [-20.6, -14.8] as [number, number], z: [z0 + 0.1, -17.2] as [number, number] };
    k.floor({ x: [x0, x1], z: [z0, z1], y: UPPER, top: { mat: 'floor', c: [0.8, 0.7, 0.6] }, under: { mat: 'barn', c: [0.95, 0.78, 0.6] }, holes: [hall, well], edge: { mat: 'paint', c: trim } });
    p.box('barn', [x0, top - 0.06, z0], [x1, top, z1], { c: [0.95, 0.85, 0.7], grain: 0 });
    k.stairs({ x: -15, z: -18.02, go: '-x', y0: WALK, y1: UPPER, run: 5.6, w: 1.5, skin: { mat: 'floor', c: [0.75, 0.6, 0.5] }, rails: [-1], rail: paint(BROWN) });
    const rail = paint(BROWN);
    k.rail([-21.6, UPPER, -12.9], [-14.8, UPPER, -12.9], rail);
    k.rail([-14.8, UPPER, -17.2], [-14.8, UPPER, -12.9], rail);
    k.rail([-21.6, UPPER, -17.2], [-21.6, UPPER, -12.9], rail);
    k.rail([-20.6, UPPER, -17.2], [-14.8, UPPER, -17.2], rail);
    k.rail([-14.8, UPPER, -18.85], [-14.8, UPPER, -17.2], rail);
    for (const [x, z] of [[-21.6, -12.9], [-14.8, -12.9], [-21.6, -17.2], [-18.2, -12.9]] as const) k.post(x, z, WALK, UPPER - 0.2, 0.2, paint(BROWN));
    // Upstairs rooms.
    const west = door('west room', 0, -11.28, -24.2, -22.7, UPPER), east = door('east room', 0, -11.28, -17.2, -15.7, UPPER), bath = door('back room', 2, -23, -15.4, -13.9, UPPER);
    k.wall({ ax: 0, at: -11.28, a: x0 + 0.09, b: x1 - 0.09, y0: UPPER, y1: top - 0.06, t: 0.12, face: -1, out: paper, in: plain, trim: BROWN, holes: [west, east] });
    k.wall({ ax: 2, at: -20, a: -11.22, b: z1 - 0.09, y0: UPPER, y1: top - 0.06, t: 0.12, face: 1, out: plain, trim: BROWN });
    k.wall({ ax: 2, at: -23, a: z0 + 0.09, b: -12.9, y0: UPPER, y1: top - 0.06, t: 0.12, face: 1, out: paper, in: plain, trim: BROWN, holes: [bath] });
    k.wall({ ax: 0, at: -12.9, a: x0 + 0.09, b: -22.94, y0: UPPER, y1: top - 0.06, t: 0.12, face: 1, out: paper, in: plain, trim: BROWN });
    wainscot(x0 + 0.09, x1 - 0.09, z0 + 0.09, z1 - 0.09, WALK, 0.85, { mat: 'panel', c: [0.7, 0.6, 0.52] }, { s: [front], n: [backDoor, { a: -21, b: -14.9, y1: 0 }] });
    // Batwing doors, standing a little open.
    for (const s of [-1, 1]) p.at(-20 + s * 0.98, WALK, z1, s > 0 ? Math.PI + 0.5 : -0.35, () => {
      for (const y of [0.55, 1.25, 1.62]) p.box('paint', [0, y, -0.02], [0.86, y + 0.09, 0.02], { c: BROWN });
      for (const x of [0, 0.78]) p.box('paint', [x, 0.5, -0.022], [x + 0.08, 1.72, 0.022], { c: BROWN });
      for (let i = 0; i < 14; i++) p.beam('paint', [0.08, 0.67 + i * 0.07, 0], [0.78, 0.67 + i * 0.07, 0], 0.035, 0.012, { c: BROWN, up: [0, 0.8, 0.6], ends: false });
    });
    // The bar: a long counter with a brass foot rail, and the back bar with its bottles and mirror.
    p.box('panel', [-24.9, WALK, -16.4], [-24.25, 1.22, -9.6], { c: [0.85, 0.68, 0.55], grain: 1 });
    p.box('floor', [-24.98, 1.22, -16.5], [-24.12, 1.3, -9.5], { c: [0.62, 0.42, 0.3], grain: 2 });
    p.solid([-24.95, WALK, -16.45], [-24.15, 1.3, -9.55]);
    p.tube('brass', [[-24.08, 0.38, -16.3], [-24.08, 0.38, -13], [-24.08, 0.38, -9.7]], 0.025, 8);
    for (const z of [-16, -13.9, -11.8, -9.9]) p.beam('brass', [-24.24, 0.38, z], [-24.08, 0.38, z], 0.03);
    p.box('panel', [-26.9, WALK, -16.2], [-26.4, 1.1, -9.8], { c: [0.8, 0.64, 0.52], grain: 1, solid: true });
    p.box('floor', [-26.9, 1.1, -16.3], [-26.35, 1.16, -9.7], { c: [0.6, 0.4, 0.3], grain: 2 });
    for (const y of [1.58, 2, 2.42]) for (const [a, b] of [[-16.2, -14.2], [-11.8, -9.8]] as const) { p.box('floor', [-26.9, y - 0.03, a], [-26.62, y, b], { c: [0.6, 0.42, 0.32], grain: 2 }); goods(2, -26.76, a, b, y, 'bottles'); }
    for (const [a, b] of [[-16.2, -14.2], [-11.8, -9.8]] as const) goods(2, -26.7, a, b, 1.16, 'bottles');
    for (const z of [-16.25, -14.15, -11.85, -9.75]) p.box('paint', [-26.9, 1.16, z - 0.05], [-26.56, 2.85, z + 0.05], { c: BROWN, grain: 1 });
    p.box('paint', [-26.9, 2.85, -16.4], [-26.5, 3.02, -9.6], { c: BROWN, grain: 2 });
    p.quad('mirror', [-26.86, 1.25, -11.95], [-26.86, 1.25, -14.05], [-26.86, 2.75, -14.05], [-26.86, 2.75, -11.95]);
    p.solid([-26.9, 1.1, -16.3], [-26.55, 3, -9.7]);
    // The stage, with a painted front and velvet curtains.
    p.box('floor', [-15.4, WALK + 0.32, -15.4], [-13.1, WALK + 0.38, -11.2], { c: [0.8, 0.62, 0.48], grain: 2 });
    p.box('paint', [-15.44, WALK, -15.4], [-15.38, WALK + 0.32, -11.2], { c: RED });
    for (const z of [-15.4, -11.2]) p.box('paint', [-15.4, WALK, z - 0.03], [-13.1, WALK + 0.32, z + 0.03], { c: RED });
    p.solid([-15.4, WALK, -15.4], [-13.1, WALK + 0.38, -11.2]);
    const curtain = (z: number, dir: number) => p.sheet('velvet', 26, 6, (u, v) => { const pull = 1 - 0.45 * Math.sin(Math.min(1, (1 - v) * 1.4) * 1.57) * (1 - v * 0.6); return [-13.25 - 0.09 * Math.sin(u * 34) * (0.5 + 0.5 * v), 0.62 + v * 2.85, z + dir * u * 1.5 * pull]; }, { both: true, c: [0.75, 0.6, 0.6] });
    curtain(-15.3, 1);
    curtain(-11.3, -1);
    p.sheet('velvet', 40, 3, (u, v) => [-13.35 - 0.05 * Math.sin(u * 60), 3.5 - v * (0.35 + 0.12 * Math.abs(Math.sin(u * 12.6))), -15.4 + u * 4.2], { both: true, c: [0.8, 0.62, 0.6] });
    sign('dancer', -13.13, 2.3, -13.3, -Math.PI / 2, 1.5);
    // The balcony.
    k.floor({ x: [x0, x1], z: [z1 + 0.09, -4.9], y: UPPER, t: 0.16, top: { mat: 'deck', c: GREY }, under: { mat: 'barn', c: [0.9, 0.8, 0.7] }, edge: { mat: 'paint', c: trim } });
    for (let i = 0; i <= 5; i++) {
      const x = x0 + 0.1 + (i * 13.8) / 5;
      k.post(x, -5, WALK, UPPER - 0.16, 0.14, paint(trim));
      k.post(x, -5, UPPER, 6.55, 0.12, paint(trim), false);
      for (const s of [-1, 1]) if (x + s * 0.5 > x0 && x + s * 0.5 < x1) { p.beam('paint', [x, 3.1, -5], [x + s * 0.55, UPPER - 0.2, -5], 0.05, 0.08, { c: trim }); p.beam('paint', [x, 6, -5], [x + s * 0.5, 6.5, -5], 0.05, 0.07, { c: trim }); }
    }
    k.rail([x0 + 0.1, UPPER, -5], [x1 - 0.1, UPPER, -5], paint(trim), { gap: 0.17 });
    for (const x of [x0 + 0.1, x1 - 0.1]) k.rail([x, UPPER, -5], [x, UPPER, z1 + 0.1], paint(trim), { gap: 0.17 });
    k.roof('shingle', [[x0 - 0.2, 6.6, -4.7], [x1 + 0.2, 6.6, -4.7], [x1 + 0.2, 7.05, z1 + 0.09], [x0 - 0.2, 7.05, z1 + 0.09]], { t: 0.08, c: [0.95, 0.8, 0.66] });
    // Its own roof, behind the false front.
    k.roof('shingle', [[x0 - 0.3, 7.15, z0 - 0.3], [x0 - 0.3, 7.15, z1 - 0.1], [-20, 8.5, z1 - 0.1], [-20, 8.5, z0 - 0.3]].reverse() as [V3, V3, V3, V3], { c: [0.95, 0.8, 0.66] });
    k.roof('shingle', [[x1 + 0.3, 7.15, z1 - 0.1], [x1 + 0.3, 7.15, z0 - 0.3], [-20, 8.5, z0 - 0.3], [-20, 8.5, z1 - 0.1]], { c: [0.95, 0.8, 0.66] });
    p.quad('clap', [x1, 7.15, z0], [x0, 7.15, z0], [-20, 8.45, z0], [-20, 8.45, z0], { c: RED });
    boardwalk(x0, x1, z1 + 0.09, -4.85);
    chandelier(-18.2, 4.6, -15, 0.8, 7.1, 34, 15);
    lantern(-24.6, 2.9, -12.9, 15, 9, { hook: [-24.6, 3.68, -12.9] });
    lantern(-20, 2.9, -9.2, 14, 9, { hook: [-20, 3.68, -9.2] });
    lantern(-23.4, 6, -9.2, 12, 8, { hook: [-23.4, 7.1, -9.2] });
    lantern(-16.4, 6, -9.2, 12, 8, { hook: [-16.4, 7.1, -9.2] });
    lantern(-24.9, 6, -15.9, 12, 8, { hook: [-24.9, 7.1, -15.9] });
    lantern(-22.6, 2.95, -5.6, 10, 9, { hook: [-22.6, 3.72, -5.6] });
    lantern(-17.4, 2.95, -5.6, 10, 9, { hook: [-17.4, 3.72, -5.6] });
  });

  // ------------------------------------------------------------ the general store
  p.inZone('store', () => {
    const x0 = -10.5, x1 = -1.5, z0 = -18, z1 = -7, out: Skin = { mat: 'clap', c: OCHRE }, inside: Skin = { mat: 'barn', c: [1, 0.88, 0.72] }, trim: V3 = [0.36, 0.4, 0.32];
    const front = door('store door', 0, z1, -6.9, -5.1, WALK, 2.5), back = door('store back door', 0, z0, -9.4, -7.9, WALK), stock = door('stock room', 0, -14.15, -4.4, -2.8, WALK);
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: 5.7, face: 1, out, in: inside, trim, holes: [front, window(-8.7, 2.2, 0.8, 2.7, 3), window(-3.3, 2.2, 0.8, 2.7, 3)] });
    cornice(x0, x1, 5.7, z1 + 0.1, 1, trim);
    k.face('barn', [x1, UPPER, z1 - 0.1], [-1, 0, 0], [0, 1, 0], 9, 1.8, [0.9, 0.82, 0.72]);
    corners([[x0, z0], [x1, z0]], 0, UPPER, trim);
    corners([[x0, z1], [x1, z1]], 0, 5.7, trim);
    sign('store', -6, 4.95, z1 + 0.15, 0, 7);
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: UPPER, face: -1, out, in: inside, trim, holes: [back, window(-4.4, 0.9, 1.3, 2.5)] });
    k.wall({ ax: 2, at: x0, a: z0, b: z1, y0: 0, y1: UPPER, face: -1, out, in: inside, trim, holes: [window(-10, 0.9, 1.3, 2.5)] });
    k.wall({ ax: 2, at: x1, a: z0, b: z1, y0: 0, y1: UPPER, face: 1, out, in: inside, trim, holes: [window(-16.2, 0.9, 1.3, 2.5)] });
    k.wall({ ax: 0, at: -14.15, a: x0 + 0.09, b: x1 - 0.09, y0: WALK, y1: UPPER - 0.2, t: 0.1, face: 1, out: inside, trim, holes: [stock] });
    k.floor({ x: [x0, x1], z: [z0, z1], y: WALK, top: { mat: 'floor', c: [0.8, 0.74, 0.66] }, solid: false });
    p.solid([x0, -0.2, z0], [x1, WALK, z1]);
    k.floor({ x: [x0 - 0.05, x1 + 0.05], z: [z0 - 0.05, z1 - 0.09], y: UPPER, top: { mat: 'deck', c: [0.8, 0.74, 0.68] }, under: { mat: 'barn', c: [1, 0.86, 0.68] }, edge: { mat: 'timber' } });
    for (let x = x0 + 1.1; x < x1; x += 1.35) p.beam('timber', [x, 3.6, z0 + 0.1], [x, 3.6, z1 - 0.1], 0.1, 0.18, { c: [0.75, 0.6, 0.46], ends: false });
    // Counter along the west wall, shelves behind it and along the east.
    p.box('panel', [-9.1, WALK, -13], [-8.45, 1.12, -9], { c: [0.95, 0.75, 0.55], grain: 1 });
    p.box('floor', [-9.18, 1.12, -13.1], [-8.35, 1.18, -8.9], { c: [0.75, 0.58, 0.42], grain: 2 });
    p.solid([-9.15, WALK, -13.05], [-8.4, 1.18, -8.95]);
    const shelves = (ax: 0 | 2, at: number, dir: 1 | -1, a: number, b: number, kinds: ('bottles' | 'tins')[]) => {
      const D = 0.32, box = (s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) => { const lo = Math.min(at + dir * d0, at + dir * d1), hi = Math.max(at + dir * d0, at + dir * d1); p.box('barn', ax === 0 ? [s0, y0, lo] : [lo, y0, s0], ax === 0 ? [s1, y1, hi] : [hi, y1, s1], { c: [0.9, 0.7, 0.52], grain: ax }); };
      kinds.forEach((kind, i) => { const y = 0.5 + i * 0.46; box(a, b, y - 0.03, y, 0, D); goods(ax, at + dir * D * 0.5, a, b, y, kind); });
      const top = 0.5 + kinds.length * 0.46;
      for (const s of [a, (a + b) / 2, b]) box(s - 0.02, s + 0.02, WALK, top, 0, D);
      box(a, b, top, top + 0.03, 0, D);
      if (ax === 0) k.block([a, WALK, at], [b, top, at + dir * D]); else k.block([at, WALK, a], [at + dir * D, top, b]);
    };
    shelves(2, x0 + 0.1, 1, -13.8, -10.8, ['tins', 'tins', 'tins', 'bottles', 'tins']);
    shelves(2, x1 - 0.1, -1, -13, -8.6, ['tins', 'bottles', 'tins', 'tins']);
    shelves(0, -14.08, 1, -7.4, -5, ['tins', 'tins', 'bottles', 'tins']);
    shelves(0, z0 + 0.1, 1, -7.4, -5.2, ['tins', 'tins']);
    // Bolts of cloth on a table by the window are props; tools and hams hang from the beams.
    for (let i = 0; i < 6; i++) p.at(-7.3 + i * 0.75, 3.1, -11.5 + 0.3 * (i % 2), i, () => { p.tube('iron', [[0, 0.42, 0], [0, 0.28, 0]], 0.006, 4, { c: IRON }); if (i % 2) p.lathe('leather', [[0, -0.18], [0.09, -0.12], [0.11, 0], [0.06, 0.16], [0.02, 0.28]], 9, { c: [0.7, 0.34, 0.24] }); else p.lathe('iron', [[0, 0], [0.13, 0.01], [0.17, 0.1], [0.17, 0.22], [0.16, 0.23]], 12, { both: true, c: IRON }); });
    boardwalk(x0, x1, z1 + 0.09, -4.85);
    porch(x0, x1, z1 + 0.09, -5, 3.45, 2.95, { c: [0.9, 0.74, 0.62], post: trim });
    lantern(-6, 2.75, -10.4, 16, 9, { hook: [-6, 3.55, -10.4] });
    lantern(-6.2, 2.75, -16.2, 12, 8, { hook: [-6.2, 3.55, -16.2] });
    lantern(-4.3, 2.5, -5.7, 9, 8, { hook: [-4.3, 3.0, -5.7] });
    // Up on the roof: a water barrel stand and a chimney pipe.
    p.at(-2.6, UPPER, -16.8, 0, () => { p.lathe('rust', [[0.1, 0], [0.1, 1.1]], 10); p.lathe('rust', [[0.2, 1.15], [0, 1.32]], 10, { both: true }); p.solidRound(0.12, 0, 1.2, 6); });
  });

  // ---------------------------------------------------------- the sheriff's jail
  p.inZone('sheriff', () => {
    const x0 = 1.5, x1 = 9, z0 = -16, z1 = -7, mud: Skin = { mat: 'adobe', c: [0.95, 0.78, 0.58] }, inside: Skin = { mat: 'adobe', c: [0.92, 0.86, 0.74] }, trim: V3 = [0.5, 0.36, 0.25];
    const front = door('jail door', 0, z1, 4.4, 6.1, WALK, 2.4), back = door('jail back door', 0, z0, 4.5, 6, WALK);
    // Someone has left through the wall.
    const breach = door('hole in the jail wall', 0, z0, 6.7, 8.3, WALK, 2.35);
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: 4.55, t: 0.36, face: 1, out: mud, in: inside, trim, holes: [front, window(2.9, 1.1, 1.1, 2.4), window(7.6, 1.1, 1.1, 2.4)], cap: true });
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: 4.4, t: 0.36, face: -1, out: mud, in: inside, trim, holes: [back, { ...breach, kind: 'gap' }], cap: true });
    // Broken adobe round the hole, and what fell out of it.
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU, sx = Math.cos(a), sy = Math.sin(a), m = Math.max(Math.abs(sx) / 0.82, Math.abs(sy) / 1.2), x = 7.5 + sx / m, y = WALK + 1.18 + sy / m, s = p.random(0.09, 0.2);
      if (y < WALK + 0.12) continue;
      p.at(x, y, z0, 0, () => p.within(tilt(p), () => p.box('adobe', [-s, -s * 0.7, -0.2], [s, s * 0.7, 0.2], { c: [0.8, 0.62, 0.45] })));
    }
    for (let i = 0; i < 22; i++) { const s = p.random(0.05, 0.17); p.at(7.5 + p.random(-1.1, 1.1), s * 0.4, z0 - 0.4 - p.rng() * 1.3, p.random(0, 6), () => p.within(tilt(p), () => p.box('adobe', [-s, -s * 0.6, -s * 0.8], [s, s * 0.6, s * 0.8], { c: [0.85, 0.66, 0.48] }))); }
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) k.wall({ ax: 2, at: x, a: z0 - 0.18, b: z1 + 0.18, y0: 0, y1: UPPER, t: 0.36, face: f, out: mud, in: inside, trim, holes: x === x0 ? [window(-9.4, 0.9, 1.3, 2.4)] : [window(-9.4, 0.9, 1.3, 2.4)] });
    for (const [x, f, a, b] of [[x0, -1, z0 - 0.18, -12.75], [x0, -1, -11.25, z1 + 0.18], [x1, 1, z0 - 0.18, -12.75], [x1, 1, -11.25, z1 + 0.18]] as const) k.wall({ ax: 2, at: x, a, b, y0: UPPER, y1: 4.4, t: 0.36, face: f, out: mud, in: mud, cap: true, ends: true });
    // Roof beams poke out through the mud.
    for (let x = x0 + 0.8; x < x1; x += 1.15) p.at(x, 3.5, z1 + 0.1, 0, () => k.facing(0, 0, 0, () => p.lathe('bark', [[0.085, 0], [0.085, 0.42], [0, 0.42]], 8, { hard: true })));
    k.floor({ x: [x0, x1], z: [z0, z1], y: WALK, top: { mat: 'floor', c: [0.72, 0.66, 0.58] }, solid: false });
    p.solid([x0, -0.2, z0], [x1, WALK, z1]);
    k.floor({ x: [x0, x1], z: [z0, z1], y: UPPER, top: { mat: 'adobe', c: [0.8, 0.68, 0.52] }, under: { mat: 'barn', c: [0.95, 0.8, 0.62] } });
    for (let z = z0 + 0.9; z < z1; z += 1.2) k.lying(x0 + 0.1, 3.58, z, () => p.lathe('bark', [[0.09, 0], [0.09, 7.3]], 7));
    // The cells: two cages of iron bars either side of a passage.
    const bars = (ax: 0 | 2, at: number, a: number, b: number, y0: number, y1: number) => {
      const n = Math.round((b - a) / 0.14), pt = (s: number, y: number): V3 => (ax === 0 ? [s, y, at] : [at, y, s]);
      for (let i = 0; i <= n; i++) p.tube('iron', [pt(a + ((b - a) * i) / n, y0), pt(a + ((b - a) * i) / n, y1)], 0.014, 5, { c: IRON });
      for (const y of [y0 + 0.05, (y0 + y1) / 2, y1 - 0.05]) p.beam('iron', pt(a, y), pt(b, y), 0.05, 0.02, { c: IRON });
    };
    const cage = (ax: 0 | 2, at: number, a: number, b: number, y0 = WALK) => { bars(ax, at, a, b, y0, 3.68); k.block(ax === 0 ? [a, y0, at - 0.04] : [at - 0.04, y0, a], ax === 0 ? [b, 3.68, at + 0.04] : [at + 0.04, 3.68, b]); };
    cage(0, -11.4, x0 + 0.18, 4.45);
    cage(0, -11.4, 6.05, x1 - 0.18);
    for (const x of [4.45, 6.05]) {
      const gate = door(x < 5 ? 'west cell' : 'east cell', 2, x, -14.4, -12.9, WALK, 2.4);
      cage(2, x, z0 + 0.18, gate.a);
      cage(2, x, gate.b, -11.4);
      cage(2, x, gate.a, gate.b, WALK + 2.4);
      // Each gate stands open into its cell.
      p.at(x, 0, gate.b, 0, () => { const s = x < 5 ? -1 : 1; for (let i = 0; i <= 9; i++) p.tube('iron', [[s * i * 0.145, WALK + 0.06, 0.02], [s * i * 0.145, WALK + 2.34, 0.02]], 0.014, 5, { c: IRON }); for (const y of [0.32, 1.35, 2.5]) p.beam('iron', [0, y, 0.02], [s * 1.31, y, 0.02], 0.05, 0.02, { c: IRON }); });
    }
    sign('sheriff', 5.25, 3.98, z1 + 0.2, 0, 2.6);
    sign('jail', 8.35, 2.1, z1 + 0.2, 0, 0.8);
    (['wanted1', 'wanted2', 'wanted3', 'wanted4'] as const).forEach((id, i) => sign(id, 6.45 + (i % 2) * 0.02 + i * 0.48, 1.9 + 0.06 * (i % 2), z1 - 0.2, Math.PI, 0.42));
    sign('wanted2', 3.95, 1.75, z1 + 0.19, 0.0, 0.4);
    sign('wanted4', 6.6, 1.75, z1 + 0.19, 0.0, 0.4);
    boardwalk(x0, x1, z1 + 0.18, -4.85);
    porch(x0, x1, z1 + 0.18, -5, 3.2, 2.85, { mat: 'barn', c: [0.9, 0.78, 0.64], post: [0.7, 0.55, 0.42] });
    lantern(5.25, 2.7, -9.2, 14, 8, { hook: [5.25, 3.5, -9.2] });
    lantern(5.25, 2.7, -13.6, 9, 7, { hook: [5.25, 3.5, -13.6], flicker: 0.3 });
    lantern(3.6, 2.45, -5.7, 8, 8, { hook: [3.6, 2.9, -5.7] });
  });

  // ------------------------------------------------------------------- the bank
  p.inZone('bank', () => {
    const x0 = 11, x1 = 21, z0 = -18, z1 = -7, brick: Skin = { mat: 'brick', c: [0.95, 0.84, 0.76] }, inside: Skin = { mat: 'wallpaper', c: [0.5, 0.58, 0.46] }, stone: V3 = [0.98, 0.88, 0.72], T = 0.32;
    const front = door('bank door', 0, z1, 15.05, 16.95, WALK, 2.7), back = door('bank back door', 0, z0, 18, 19.5, WALK), office = door('manager\'s office', 0, -14.3, 18.9, 20.4, WALK), vault = door('vault', 0, -14.3, 12.6, 14.1, WALK, 2.35);
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: 5.3, t: T, face: 1, out: brick, in: inside, trim: CREAM, holes: [front, window(12.9, 1.3, 1.05, 2.9), window(19.1, 1.3, 1.05, 2.9)] });
    // Sandstone: corners, sills, keystones over the arches, and a cornice.
    for (const x of [x0, 14.6, 17.4, x1]) for (let i = 0; i < 13; i++) { const w = i % 2 ? 0.2 : 0.27; p.box('stone', [x - w, i * 0.4 + 0.01, z1 + 0.1], [x + w, i * 0.4 + 0.39, z1 + T / 2 + 0.07], { c: stone, cut: 3 }); }
    for (const x of [12.9, 19.1, 16]) { const w = x === 16 ? 1.12 : 0.85, y = x === 16 ? 3 : 3.02; for (let i = 0; i < 7; i++) { const a = -0.9 + i * 0.3; p.at(x + Math.sin(a) * w * 1.05, y - 0.35 + Math.cos(a) * 0.62, z1 + T / 2 + 0.03, 0, () => p.within(roll(-a * 0.8), () => p.box('stone', [-0.14, -0.17, -0.06], [0.14, 0.17, i === 3 ? 0.09 : 0.05], { c: stone }))); } }
    for (const [y, d] of [[3.65, 0.1], [5.3, 0.22], [5.46, 0.32]] as const) p.box('stone', [x0 - d, y, z1 - 0.1], [x1 + d, y + 0.17, z1 + T / 2 + d], { c: stone });
    sign('bank', 16, 4.5, z1 + T / 2 + 0.05, 0, 5.6);
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: UPPER + 0.9, t: T, face: -1, out: brick, in: inside, trim: CREAM, holes: [back, window(17, 0.8, 1.5, 2.6)], cap: true });
    k.wall({ ax: 2, at: x0, a: z0 - 0.16, b: z1 + 0.16, y0: 0, y1: UPPER, t: T, face: -1, out: brick, in: inside, trim: CREAM, holes: [window(-9.6, 1, 1.2, 2.7)] });
    k.wall({ ax: 2, at: x1, a: z0 - 0.16, b: z1 + 0.16, y0: 0, y1: UPPER, t: T, face: 1, out: brick, in: inside, trim: CREAM, holes: [window(-9.6, 1, 1.2, 2.7)] });
    for (const [x, f, a, b] of [[x0, -1, z0 - 0.16, -12.75], [x0, -1, -11.25, z1 + 0.16], [x1, 1, z0 - 0.16, -17.7], [x1, 1, -16.1, z1 + 0.16]] as const) k.wall({ ax: 2, at: x, a, b, y0: UPPER, y1: UPPER + 0.9, t: T, face: f, out: brick, cap: true, ends: true });
    k.wall({ ax: 0, at: -14.3, a: x0 + 0.16, b: x1 - 0.16, y0: WALK, y1: 3.68, t: 0.16, face: 1, out: inside, trim: BROWN, holes: [vault, office] });
    k.wall({ ax: 2, at: 16.1, a: z0 + 0.16, b: -14.38, y0: WALK, y1: 3.68, t: 0.2, face: 1, out: inside, in: { mat: 'iron', c: [1.3, 1.3, 1.3] } });
    k.floor({ x: [x0, x1], z: [z0, z1], y: WALK, top: { mat: 'floor', c: [0.72, 0.55, 0.42] }, solid: false });
    p.solid([x0, -0.2, z0], [x1, WALK, z1]);
    k.floor({ x: [x0, x1], z: [z0, z1], y: UPPER, top: { mat: 'deck', c: [0.72, 0.68, 0.62] }, under: { mat: 'paint', c: [0.8, 0.74, 0.62] } });
    wainscot(x0 + 0.16, x1 - 0.16, -14.22, z1 - 0.16, WALK, 1, { mat: 'panel', c: [0.8, 0.66, 0.54] }, { s: [front], n: [vault, office] });
    // The tellers' counter with its brass grille.
    p.box('panel', [11.2, WALK, -11.7], [17.6, 1.2, -11.2], { c: [0.9, 0.72, 0.56], grain: 1 });
    p.box('stone', [11.2, 1.2, -11.8], [17.7, 1.27, -11.1], { c: [0.9, 0.86, 0.8], grain: 0 });
    p.solid([11.2, WALK, -11.75], [17.65, 1.27, -11.15]);
    for (let i = 0; i <= 3; i++) p.box('panel', [11.25 + i * 2.08, 1.27, -11.52], [11.37 + i * 2.08, 2.5, -11.38], { c: [0.9, 0.72, 0.56], grain: 1 });
    p.box('panel', [11.2, 2.5, -11.55], [17.65, 2.66, -11.35], { c: [0.9, 0.72, 0.56], grain: 0 });
    for (let i = 0; i < 46; i++) { const x = 11.45 + i * 0.135, gate = Math.abs(((x - 11.31) % 2.08) - 1.04) < 0.3; p.tube('brass', [[x, gate ? 1.62 : 1.27, -11.45], [x, 2.5, -11.45]], 0.008, 4); }
    p.solid([11.2, 1.27, -11.5], [17.65, 2.66, -11.4]);
    // The vault: iron walls, its door swung right back, shelves for the money.
    for (const [o, u, l] of [[[11.18, WALK, -14.4], [0, 0, -1], 3.4], [[11.17, WALK, -17.82], [1, 0, 0], 4.83]] as [V3, V3, number][]) k.face('iron', o, u, [0, 1, 0], l, 3.48, [1.25, 1.25, 1.25]);
    p.at(12.55, 0, -14.2, 0.32, () => {
      p.box('iron', [-1.5, WALK + 0.04, 0], [0, WALK + 2.36, 0.24], { c: [1.1, 1.1, 1.1] });
      p.box('iron', [-1.42, WALK + 0.12, 0.24], [-0.08, WALK + 2.28, 0.3], { c: [1.4, 1.4, 1.4] });
      p.solid([-1.5, WALK, 0], [0, WALK + 2.36, 0.3]);
      k.facing(-0.75, 1.45, 0.3, () => { p.lathe('brass', [[0, 0], [0.09, 0], [0.09, 0.07], [0.05, 0.09], [0, 0.09]], 14, { hard: true }); });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; p.tube('brass', [[-0.75, 1.45, 0.36], [-0.75 + Math.sin(a) * 0.26, 1.45 + Math.cos(a) * 0.26, 0.38]], 0.014, 5); }
      p.tube('brass', Array.from({ length: 20 }, (_, i): V3 => [-0.75 + Math.sin((i / 20) * TAU) * 0.24, 1.45 + Math.cos((i / 20) * TAU) * 0.24, 0.38]), 0.014, 5, { closed: true });
    });
    for (const y of [0.75, 1.3, 1.85]) p.box('iron', [11.2, y - 0.03, -17.8], [11.62, y, -15.6], { c: IRON, grain: 2 });
    for (const z of [-17.78, -16.7, -15.62]) p.box('iron', [11.2, WALK, z - 0.02], [11.62, 1.9, z + 0.02], { c: IRON });
    p.solid([11.2, WALK, -17.8], [11.62, 1.9, -15.6]);
    for (let i = 0; i < 15; i++) { const y = [0.75, 1.3, 1.85][i % 3]!, z = -17.55 + Math.floor(i / 3) * 0.42; p.at(11.42, y, z, p.random(-0.3, 0.3), () => { if (i % 4 === 1) for (let q = 0; q < 4; q++) p.lathe('brass', [[0, 0], [0.035, 0], [0.035, 0.1 - 0.018 * q], [0, 0.1 - 0.018 * q]], 9); else moneybag(p, 0.13); }); }
    boardwalk(x0, x1, z1 + 0.16, -4.85);
    chandelier(16, 2.95, -9.3, 0.55, 3.68, 20, 10);
    lantern(14.6, 2.9, -13, 12, 8, { hook: [14.6, 3.68, -13] });
    lantern(18.6, 2.85, -16, 14, 8, { hook: [18.6, 3.68, -16] });
    lantern(13.7, 2.9, -16.2, 12, 8, { hook: [13.7, 3.68, -16.2] });
    for (const x of [14.1, 17.9]) { p.tube('iron', [[x, 2.5, z1 + 0.2], [x, 2.62, z1 + 0.45], [x, 2.5, z1 + 0.62]], 0.012, 5, { c: IRON }); lantern(x, 2.2, z1 + 0.62, 8, 8); }
    // Iron-railed stairs down the side, from the roof to the ground.
    k.floor({ x: [x1 + 0.16, 22.75], z: [-17.95, -16.35], y: UPPER, t: 0.14, top: { mat: 'deck', c: GREY }, under: { mat: 'barn' }, edge: { mat: 'timber' } });
    k.stairs({ x: 21.98, z: -10.35, go: '-z', y0: 0, y1: UPPER, run: 6, w: 1.5, skin: { mat: 'deck', c: GREY }, rails: [1], closed: false });
    k.rail([22.7, UPPER, -17.9], [22.7, UPPER, -16.35], timber);
    k.rail([21.2, UPPER, -17.9], [22.7, UPPER, -17.9], timber);
    for (const [x, z] of [[22.6, -17.85], [22.6, -16.4], [21.3, -17.85]] as const) k.post(x, z, 0, UPPER - 0.14, 0.14, timber);
  });

  // ------------------------------------------------- planks from roof to roof
  p.inZone('bridges', () => {
    const plank = (xa: number, xb: number, z: number, w = 1.45): void => {
      const n = Math.round(w / 0.24);
      for (let i = 0; i < n; i++) { const c = z - w / 2 + ((i + 0.5) * w) / n; p.box('timber', [xa - 0.12 - p.rng() * 0.2, UPPER - 0.07 + p.rng() * 0.012, c - w / n / 2 + 0.01], [xb + 0.12 + p.rng() * 0.2, UPPER + 0.005 + p.rng() * 0.012, c + w / n / 2 - 0.01], { grain: 0, c: GREY }); }
      p.solid([xa - 0.05, UPPER - 0.12, z - w / 2], [xb + 0.05, UPPER, z + w / 2]);
      for (const s of [-1, 1]) {
        p.beam('timber', [xa, UPPER - 0.15, z + s * (w / 2 - 0.15)], [xb, UPPER - 0.15, z + s * (w / 2 - 0.15)], 0.1, 0.16);
        // A rope to hold on to.
        for (const x of [xa + 0.05, xb - 0.05]) p.beam('timber', [x, UPPER, z + s * (w / 2 - 0.03)], [x, UPPER + 1, z + s * (w / 2 - 0.03)], 0.07);
        p.tube('sack', Array.from({ length: 7 }, (_, i): V3 => [xa + 0.05 + ((xb - xa - 0.1) * i) / 6, UPPER + 0.95 - 0.16 * Math.sin((i / 6) * Math.PI), z + s * (w / 2 - 0.03)]), 0.018, 5);
      }
    };
    plank(-12.91, -10.55, -14.45);
    plank(-1.45, 1.32, -12);
    plank(9.18, 10.84, -12);
  });

  // ---------------------------------------------------------- the livery stable
  p.inZone('stable', () => {
    const x0 = -28, x1 = -14, z0 = 7, z1 = 17.8, eave = 5.7, ridge = 8.5, mid = -21, out: Skin = { mat: 'barn', c: BARN }, inside: Skin = { mat: 'barn', c: [0.95, 0.85, 0.72] }, trim = WHITE;
    const front = door('stable front', 0, z0, -22.6, -19.4, 0, 2.9), back = door('stable back', 0, z1, -22.3, -19.7, 0, 2.7), hatch = door('hay door', 0, z0, -21.9, -20.1, LOFT, 2.3);
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: 3.2, face: -1, out, in: inside, trim, holes: [front, window(-25.4, 0.9, 1.4, 2.3), window(-16.6, 0.9, 1.4, 2.3)] });
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 3.2, y1: eave, face: -1, out, in: inside, trim, holes: [hatch] });
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: eave, face: 1, out, in: inside, trim, holes: [back, window(-25.4, 0.9, 4.2, 5.1), window(-16.6, 0.9, 4.2, 5.1)] });
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) k.wall({ ax: 2, at: x, a: z0, b: z1, y0: 0, y1: eave, face: f, out, in: inside, trim, holes: [window(10.2, 0.9, 1.4, 2.3), window(16.4, 0.9, 1.4, 2.3)] });
    // Gables and the roof.
    for (const [z, f] of [[z0, -1], [z1, 1]] as const) for (const s of [f, -f]) {
      const skin = s === f ? out : inside, d = z + s * 0.09, [a, b] = s > 0 ? [x0, x1] : [x1, x0];
      p.quad(skin.mat, [a, eave, d], [b, eave, d], [mid, ridge, d], [mid, ridge, d], { c: skin.c! });
    }
    p.prism([[x0, eave, z0 + 0.09], [x1, eave, z0 + 0.09], [x1, eave, z0 - 0.09], [x0, eave, z0 - 0.09]], [[mid - 0.1, ridge, z0 + 0.09], [mid + 0.1, ridge, z0 + 0.09], [mid + 0.1, ridge, z0 - 0.09], [mid - 0.1, ridge, z0 - 0.09]]);
    p.prism([[x0, eave, z1 + 0.09], [x1, eave, z1 + 0.09], [x1, eave, z1 - 0.09], [x0, eave, z1 - 0.09]], [[mid - 0.1, ridge, z1 + 0.09], [mid + 0.1, ridge, z1 + 0.09], [mid + 0.1, ridge, z1 - 0.09], [mid - 0.1, ridge, z1 - 0.09]]);
    k.roof('corrugated', [[x0 - 0.4, eave - 0.14, z0 - 0.5], [x0 - 0.4, eave - 0.14, z1 + 0.4], [mid, ridge + 0.03, z1 + 0.4], [mid, ridge + 0.03, z0 - 0.5]], { c: [0.95, 0.78, 0.66], under: { mat: 'barn', c: [0.85, 0.72, 0.6] } });
    k.roof('corrugated', [[x1 + 0.4, eave - 0.14, z1 + 0.4], [x1 + 0.4, eave - 0.14, z0 - 0.5], [mid, ridge + 0.03, z0 - 0.5], [mid, ridge + 0.03, z1 + 0.4]], { c: [0.95, 0.78, 0.66], under: { mat: 'barn', c: [0.85, 0.72, 0.6] } });
    // White boards on the edges, and crosses on the doors, folded back.
    for (const x of [x0, x1]) p.box('paint', [x - 0.11, 0, z0 - 0.12], [x + 0.11, eave, z0 + 0.02], { c: trim, grain: 1 });
    for (const [a, b] of [[x0 - 0.35, mid], [x1 + 0.35, mid]] as const) p.beam('paint', [a, eave - 0.1, z0 - 0.46], [b, ridge + 0.04, z0 - 0.46], 0.05, 0.2, { c: trim });
    for (const [x, z, f] of [[-24.25, z0, -1], [-17.75, z0, -1], [-23.75, z1, 1], [-18.25, z1, 1]] as const) {
      const w = f < 0 ? 0.8 : 0.65, h = 2.6, d = z + f * 0.13, B = (a: V3, b: V3) => p.beam('paint', a, b, 0.04, 0.13, { c: trim, up: [0, 0, 1] });
      p.box('barn', [x - w, 0.1, Math.min(d, d + f * 0.05)], [x + w, 0.1 + h, Math.max(d, d + f * 0.05)], { c: BARN, grain: 1 });
      const e = d + f * 0.07;
      B([x - w, 0.17, e], [x + w, 0.17, e]); B([x - w, h, e], [x + w, h, e]); B([x - w + 0.06, 0.1, e], [x - w + 0.06, h, e]); B([x + w - 0.06, 0.1, e], [x + w - 0.06, h, e]); B([x - w, 0.2, e], [x + w, h, e]); B([x + w, 0.2, e], [x - w, h, e]);
    }
    p.beam('timber', [mid, 7.35, z0 + 0.4], [mid, 7.35, z0 - 1.5], 0.16, 0.2);
    p.tube('sack', [[mid, 7.25, z0 - 1.35], [mid + 0.03, 6.4, z0 - 1.35], [mid, 5.6, z0 - 1.35]], 0.02, 5);
    p.tube('iron', [[mid, 5.6, z0 - 1.35], [mid, 5.45, z0 - 1.35], [mid + 0.09, 5.36, z0 - 1.35], [mid + 0.14, 5.48, z0 - 1.35]], 0.016, 5, { c: IRON });
    corners([[x0, z1], [x1, z1]], 0, eave, trim);
    sign('livery', -21, 3.08, z0 - 0.17, Math.PI, 3.2);
    // The ground inside, trodden earth with straw over it.
    k.face('hay', [x0, 0.012, z1], [1, 0, 0], [0, 0, -1], 14, z1 - z0, [0.62, 0.52, 0.4]);
    // Loft: along the front, down the west side, across the back and into the south-east corner.
    k.floor({ x: [x0 + 0.09, x1 - 0.09], z: [z0 + 0.09, z1 - 0.09], y: LOFT, t: 0.2, top: { mat: 'deck', c: [0.9, 0.78, 0.62] }, under: { mat: 'barn', c: [0.9, 0.76, 0.6] }, edge: { mat: 'timber' },
      holes: [{ x: [-23, -19], z: [9.4, 15.4] }, { x: [-19, x1 - 0.09], z: [9.4, 13.9] }] });
    k.stairs({ x: -15, z: 8.9 + 0.1, go: '+z', y0: 0, y1: LOFT, run: 4.9, w: 1.5, skin: { mat: 'deck', c: [0.9, 0.78, 0.62] }, rails: [-1], closed: false });
    const rail = { mat: 'timber', c: [0.9, 0.76, 0.6] as V3 };
    k.rail([-23, LOFT, 9.4], [-23, LOFT, 15.4], rail, { style: 'planks' });
    k.rail([-23, LOFT, 15.4], [-19, LOFT, 15.4], rail, { style: 'planks' });
    k.rail([-19, LOFT, 13.9], [-19, LOFT, 15.4], rail, { style: 'planks' });
    k.rail([-19, LOFT, 13.9], [-15.85, LOFT, 13.9], rail, { style: 'planks' });
    k.rail([-23, LOFT, 9.4], [-14.1, LOFT, 9.4], rail, { style: 'planks' });
    for (const x of [-23, -19]) for (const z of [9.4, 12.4, 15.4]) k.post(x, z, 0, z === 12.4 && x === -19 ? 5.9 : LOFT - 0.2, 0.2, rail);
    for (const z of [z0 + 0.3, 11, 15, z1 - 0.3]) { p.beam('timber', [x0 + 0.1, eave - 0.1, z], [x1 - 0.1, eave - 0.1, z], 0.16, 0.2, { c: rail.c }); p.beam('timber', [mid, eave, z], [mid, ridge - 0.1, z], 0.14, 0.14, { c: rail.c }); for (const s of [-1, 1]) p.beam('timber', [mid + s * 3.2, eave, z], [mid + s * 0.1, ridge - 0.9, z], 0.1, 0.12, { c: rail.c }); }
    // Stalls.
    const partition = (a: V3, b: V3) => { for (const y of [0.18, 0.5, 0.82, 1.14]) p.beam('timber', [a[0], y, a[2]], [b[0], y, b[2]], 0.05, 0.27, { c: rail.c }); k.upright(a, b, 1.28, 0.1); };
    for (const z of [12.4, 15.4]) partition([x0 + 0.1, 0, z], [-23.1, 0, z]);
    partition([-18.9, 0, 13.9], [x1 - 0.1, 0, 13.9]);
    for (const [z, x, d] of [[9.4, -23, 1], [12.4, -23, 1.1], [15.4, -23, 1.1]] as const) partition([x, 0, z], [x, 0, z + d]);
    partition([-19, 0, 13.9], [-19, 0, 15.1]);
    for (const z of [10.9, 13.8, 16.7]) { p.box('timber', [x0 + 0.1, 0.75, z - 0.6], [x0 + 0.5, 0.8, z + 0.6], { c: rail.c }); p.box('timber', [x0 + 0.46, 0.8, z - 0.6], [x0 + 0.5, 1.05, z + 0.6], { c: rail.c }); for (const e of [-0.6, 0.57]) p.box('timber', [x0 + 0.1, 0.8, z + e], [x0 + 0.5, 1.05, z + e + 0.03], { c: rail.c }); p.box('hay', [x0 + 0.1, 0.8, z - 0.57], [x0 + 0.46, 0.98, z + 0.57]); p.solid([x0 + 0.1, 0.7, z - 0.6], [x0 + 0.5, 1.05, z + 0.6]); }
    // Tack on the wall.
    for (let i = 0; i < 4; i++) { const z = 14.5 + i * 0.85, x = x1 - 0.12; p.beam('timber', [x, 1.75, z], [x - 0.2, 1.8, z], 0.05); p.tube(i % 2 ? 'sack' : 'leather', Array.from({ length: 15 }, (_, q): V3 => { const a = (q / 15) * TAU; return [x - 0.1 - 0.03 * Math.sin(q * 2), 1.5 - Math.cos(a) * 0.3, z + Math.sin(a) * 0.16]; }), i % 2 ? 0.026 : 0.016, 5, { closed: true, c: [0.7, 0.5, 0.36] }); }
    lantern(-21, 2.75, 11.5, 16, 11, { hook: [-21, 5.5, 11.5] });
    lantern(-25.4, 2.5, 13.9, 10, 8, { hook: [-25.4, 3.2, 13.9] });
    lantern(-16.6, 2.5, 16.4, 10, 8, { hook: [-16.6, 3.2, 16.4] });
    lantern(-21, 5.1, 16.6, 13, 10, { hook: [-21, 6.4, 16.6] });
    for (const x of [-23.2, -18.8]) { p.beam('timber', [x, 2.85, z0 - 0.1], [x, 2.95, z0 - 0.5], 0.05); lantern(x, 2.6, z0 - 0.5, 8, 8); }
  });

  // ----------------------------------------------------------------- the smithy
  p.inZone('smithy', () => {
    const x0 = -11, x1 = -3, z0 = 7, z1 = 14, wood: Skin = { mat: 'barn', c: [0.8, 0.72, 0.62] };
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: 0, y1: 2.85, face: 1, out: wood, ends: true, holes: [door('smithy back', 0, z1, -5, -3.4, 0, 2.4)], trim: [0.6, 0.5, 0.4] });
    k.wall({ ax: 2, at: x0, a: z0 + 1.4, b: z1, y0: 0, y1: 2.95, face: -1, out: wood, ends: true });
    k.roof('corrugated', [[x0 - 0.3, 2.85, z1 + 0.35], [x1 + 0.3, 2.85, z1 + 0.35], [x1 + 0.3, 3.75, z0 - 0.5], [x0 - 0.3, 3.75, z0 - 0.5]], { c: [0.9, 0.72, 0.6] });
    for (const x of [x0 + 0.1, -7, x1 - 0.1]) { k.post(x, z0, 0, 3.55, 0.18, dark); k.post(x, z1 - 0.3, 0, 2.8, 0.16, dark, x !== x1 - 0.1); p.beam('timber', [x, 3.52, z0 - 0.2], [x, 2.78, z1], 0.12, 0.16, { c: dark.c! }); }
    p.beam('timber', [x0, 3.5, z0], [x1, 3.5, z0], 0.16, 0.2, { c: dark.c! });
    k.face('ballast', [x0, 0.012, z1], [1, 0, 0], [0, 0, -1], 8, 7, [0.42, 0.38, 0.35]);
    // The forge: a brick hearth under a hood, coals and a fire.
    p.box('brick', [-10.8, 0, 11.2], [-8.6, 0.85, 13.7], { c: [0.7, 0.58, 0.5], solid: true });
    p.box('brick', [-10.8, 0.85, 13.1], [-8.6, 2, 13.7], { c: [0.55, 0.45, 0.4], solid: true });
    p.box('brick', [-10.8, 0.85, 11.2], [-10.4, 1.2, 13.1], { c: [0.6, 0.5, 0.44] });
    p.sheet('iron', 4, 3, (u, v) => { const w = 1.15 * (1 - v) + 0.32 * v, d = 1.1 * (1 - v) + 0.3 * v; return [-9.7 + (u - 0.5) * 2 * w, 1.75 + v * 0.95, 13.1 - d + 0.35]; }, { both: true, c: IRON });
    for (const s of [-1, 1]) p.sheet('iron', 3, 3, (u, v) => { const w = 1.15 * (1 - v) + 0.32 * v, d = 1.1 * (1 - v) + 0.3 * v; return [-9.7 + s * w, 1.75 + v * 0.95, 13.45 - u * d]; }, { both: true, c: IRON });
    p.box('brick', [-10.02, 2.6, 12.9], [-9.38, 4.9, 13.5], { c: [0.7, 0.58, 0.5] });
    p.box('brick', [-10.1, 4.9, 12.82], [-9.3, 5.08, 13.58], { c: [0.7, 0.58, 0.5] });
    for (let i = 0; i < 60; i++) { const a = p.random(0, TAU), d = Math.sqrt(p.rng()), s = p.random(0.03, 0.065); p.at(-9.6 + Math.cos(a) * d * 0.6, 0.86 + (1 - d) * 0.09, 12.2 + Math.sin(a) * d * 0.5, a, () => p.within(tilt(p), () => p.box(d < 0.62 && i % 3 ? 'glow' : 'plain', [-s, -s, -s], [s, s, s], { c: d < 0.62 && i % 3 ? [0.9, 0.35, 0.12] : [0.05, 0.045, 0.045] }))); }
    for (const [x, z, s] of [[-9.6, 12.2, 0.5], [-9.35, 12.05, 0.34], [-9.85, 12.35, 0.38]] as const) town.flames.push({ pos: [x, 0.93, z], size: s });
    town.lamps.push({ pos: [-9.5, 1.5, 11.7], color: FIRE, intensity: 26, range: 12, flicker: 0.4 });
    // Bellows, and horseshoes along the beam.
    p.at(-8.1, 0.55, 12.9, 0.1, () => { for (const y of [0, 0.34]) p.sheet('timber', 8, 1, (u, v) => { const a = u * Math.PI, w = 0.36 * Math.sin(a) ** 0.6; return [0.55 - u * 1.1, y + (y ? 0.12 * (1 - u) : 0), (v - 0.5) * 2 * -w]; }, { both: true, c: dark.c! }); p.sheet('leather', 18, 5, (u, v) => { const a = u * TAU, pinch = 1 - 0.18 * Math.abs(Math.sin(v * 9.4)); return [Math.cos(a) * 0.52 * pinch, 0.01 + v * (0.34 + 0.08 * (1 - Math.cos(a))), -Math.sin(a) * 0.34 * pinch]; }, { both: true, c: [0.55, 0.42, 0.33] }); p.solid([-0.55, -0.5, -0.36], [0.55, 0.45, 0.36]); });
    for (let i = 0; i < 9; i++) p.at(-10.4 + i * 0.82, 3.36, z0 - 0.09, 0, () => p.tube('rust', Array.from({ length: 9 }, (_, q): V3 => { const a = -2.3 + (q / 8) * 4.6; return [Math.sin(a) * 0.075, -Math.cos(a) * 0.085 - 0.02, 0]; }), 0.012, 4));
    sign('smith', -7, 3.98, z0 - 0.42, Math.PI, 3.8);
    for (const x of [-8.6, -5.4]) p.beam('timber', [x, 3.5, z0 - 0.34], [x, 4.3, z0 - 0.36], 0.07, 0.07, { c: dark.c! });
    lantern(-4.4, 2.5, 9.6, 9, 8, { hook: [-4.4, 3.3, 9.6] });
  });

  // ------------------------------------------------------------- the water tower
  p.inZone('tower', () => p.at(-1.6, 0, 16.2, 0, () => {
    const legs: [number, number][] = [[-1.15, -1.15], [1.15, -1.15], [1.15, 1.15], [-1.15, 1.15]];
    legs.forEach(([x, z], i) => {
      const [x2, z2] = legs[(i + 1) % 4]!;
      p.beam('timber', [x, 0, z], [x * 0.92, 4.1, z * 0.92], 0.24, 0.24, { c: dark.c! });
      p.solid([x - 0.12, 0, z - 0.12], [x + 0.12, 4.1, z + 0.12]);
      p.beam('timber', [x, 2.5, z], [x2 * 0.94, 3.9, z2 * 0.94], 0.06, 0.14, { c: dark.c! });
      p.beam('timber', [x2, 2.5, z2], [x * 0.94, 3.9, z * 0.94], 0.06, 0.14, { c: dark.c! });
      p.beam('timber', [x * 0.95, 2.45, z * 0.95], [x2 * 0.95, 2.45, z2 * 0.95], 0.1, 0.18, { c: dark.c! });
      p.beam('timber', [x, 4.1, z], [x2, 4.1, z2], 0.2, 0.26, { c: dark.c! });
    });
    p.solid([-1.6, 4, -1.6], [1.6, 7.4, 1.6]);
    for (let i = -6; i <= 6; i++) p.box('timber', [-1.65, 4.24, i * 0.26 - 0.12], [1.65, 4.32, i * 0.26 + 0.12], { grain: 0 });
    p.lathe('barn', [[1.5, 4.32], [1.42, 6.9]], 30, { c: [0.95, 0.72, 0.56] });
    for (const y of [4.6, 5.15, 5.7, 6.3, 6.75]) { const r = 1.5 - ((y - 4.32) / 2.58) * 0.08 + 0.012; p.lathe('rust', [[r, y - 0.035], [r + 0.012, y - 0.035], [r + 0.012, y + 0.035], [r, y + 0.035]], 30, { hard: true }); }
    p.lathe('shingle', [[1.72, 6.82], [0.9, 7.5], [0.06, 8.05], [0, 8.1]], 20, { c: [0.95, 0.8, 0.66] });
    p.lathe('timber', [[0, 6.82], [1.72, 6.82]].reverse() as [number, number][], 20, { c: dark.c! });
    // The spout over the track, tied up.
    p.tube('rust', [[0, 4.6, 1.42], [0, 4.55, 1.9], [0, 5, 2.5], [0, 5.5, 2.95]], 0.13, 10);
    p.tube('sack', [[0, 5.5, 2.95], [0, 6.3, 1.6]], 0.012, 4);
    sign('water', 0, 5.6, 1.53, 0, 1.5);
  }));

  // ---------------------------------------------------------------- the station
  p.inZone('station', () => {
    const x0 = 4, x1 = 20, z0 = 8.2, z1 = 15, F = PLATFORM, top = 4.2, out: Skin = { mat: 'clap', c: SAGE }, trim = CREAM, inside: Skin = { mat: 'barn', c: [1.1, 1.02, 0.86] };
    const front = door('station front', 0, z0, 11.6, 13.4, F, 2.5), toPlatform = door('waiting room to platform', 0, z1, 11.6, 13.4, F, 2.5), freightIn = door('freight from street', 0, z0, 17, 19, F, 2.6), freightOut = door('freight to platform', 0, z1, 17, 19, F, 2.6);
    const office = door('ticket office', 2, 9, 12.9, 14.5, F), officeOut = door('ticket office to platform', 0, z1, 5.6, 7.2, F);
    k.wall({ ax: 0, at: z0, a: x0, b: x1, y0: 0, y1: top, face: -1, out, in: inside, trim, holes: [front, freightIn, window(6.4, 1.6, 1.5, 3.1), window(10.2, 0.9, 1.5, 3.1), window(14.8, 0.9, 1.5, 3.1)] });
    k.wall({ ax: 0, at: z1, a: x0, b: x1, y0: F, y1: top, face: 1, out, in: inside, trim, holes: [toPlatform, freightOut, officeOut, window(8.2, 0.8, 1.5, 3.1), window(10.2, 0.9, 1.5, 3.1), window(14.8, 0.9, 1.5, 3.1)] });
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) k.wall({ ax: 2, at: x, a: z0, b: z1, y0: 0, y1: top, face: f, out, in: inside, trim, holes: [window(10, 0.9, 1.5, 3.1), window(13.2, 0.9, 1.5, 3.1)] });
    corners([[x0, z0], [x1, z0], [x0, z1], [x1, z1]], 0, top, trim);
    // The ticket window looks into the waiting room.
    k.wall({ ax: 2, at: 9, a: z0 + 0.09, b: z1 - 0.09, y0: F, y1: top - 0.05, t: 0.12, face: 1, out: inside, trim: BROWN, holes: [office, { a: 10.1, b: 11.5, y0: 1.65, y1: 2.65, kind: 'window', panes: 4 }] });
    k.wall({ ax: 2, at: 16, a: z0 + 0.09, b: z1 - 0.09, y0: F, y1: top - 0.05, t: 0.12, face: 1, out: inside, trim: BROWN, holes: [door('waiting room to freight', 2, 16, 10.8, 12.4, F)] });
    k.floor({ x: [x0, x1], z: [z0, z1], y: F, top: { mat: 'floor', c: [0.85, 0.72, 0.58] }, solid: false });
    p.solid([x0, -0.2, z0 - 0.09], [x1, F, z1]);
    p.box('barn', [x0, top - 0.05, z0], [x1, top, z1], { c: [1, 0.92, 0.76], grain: 0 });
    p.box('floor', [9.08, 1.6, 10], [9.45, 1.65, 11.6], { c: [0.7, 0.55, 0.42], grain: 2, solid: true });
    sign('tickets', 9.09, 2.95, 10.8, Math.PI / 2, 1.3);
    sign('times', 15.92, 2.35, 9.6, -Math.PI / 2, 1.1);
    // A hipped roof whose eaves reach over the platform.
    const e = 0.7, y0 = top - 0.05, y1 = 6.6, za = z0 - e, zb = z1 + e, zm = (za + zb) / 2;
    k.roof('shingle', [[x0 - e, y0, zb], [x1 + e, y0, zb], [x1 - 2.6, y1, zm], [x0 + 2.6, y1, zm]], { c: [0.9, 0.7, 0.58] });
    k.roof('shingle', [[x1 + e, y0, za], [x0 - e, y0, za], [x0 + 2.6, y1, zm], [x1 - 2.6, y1, zm]], { c: [0.9, 0.7, 0.58] });
    for (const [x, d] of [[x0 - e, 1], [x1 + e, -1]] as const) {
      const a: V3 = [x, y0, d > 0 ? za : zb], b: V3 = [x, y0, d > 0 ? zb : za], c: V3 = [x + d * (2.6 + e), y1, zm];
      p.quad('shingle', a, b, c, c, { c: [0.9, 0.7, 0.58] });
      p.quad('barn', [b[0], y0 - 0.08, b[2]], [a[0], y0 - 0.08, a[2]], [c[0], y1 - 0.08, zm], [c[0], y1 - 0.08, zm], { c: [0.7, 0.6, 0.5] });
    }
    for (const x of [8.2, 15.4]) { p.box('brick', [x - 0.3, 5.5, zm - 0.3], [x + 0.3, 7.7, zm + 0.3], { c: [0.8, 0.66, 0.58] }); p.box('brick', [x - 0.38, 7.7, zm - 0.38], [x + 0.38, 7.9, zm + 0.38], { c: [0.8, 0.66, 0.58] }); }
    // The platform, its awning on carved brackets, and ways up at both ends.
    const px0 = 1, px1 = 24, edge = 18.3;
    k.floor({ x: [px0, px1], z: [z1 + 0.09, edge], y: F, t: 0.16, top: { mat: 'deck', c: GREY }, edge: { mat: 'timber' }, solid: false });
    k.floor({ x: [px0, x0 - 0.09], z: [z0 + 3, z1 + 0.09], y: F, t: 0.16, top: { mat: 'deck', c: GREY }, edge: { mat: 'timber' }, solid: false });
    p.solid([px0, -0.2, z1], [px1, F, edge]);
    p.solid([px0, -0.2, z0 + 3], [x0, F, z1]);
    for (let x = px0 + 0.1; x <= px1; x += 1.9) p.beam('timber', [x, 0, edge - 0.08], [x, F - 0.16, edge - 0.08], 0.2, 0.2, { c: dark.c! });
    k.face('timber', [px0, 0, edge - 0.25], [1, 0, 0], [0, 1, 0], px1 - px0, F - 0.1, [0.2, 0.16, 0.13]);
    const ramp = (q: [V3, V3, V3, V3]) => { k.roof('deck', q, { t: 0.12, c: GREY, solid: false }); p.prism(q.map(([x, , z]): V3 => [x, -0.1, z]), q); };
    ramp([[px0 - 2, 0.01, edge], [px0, F, edge], [px0, F, 15.6], [px0 - 2, 0.01, 15.6]].map((v) => v as V3) as [V3, V3, V3, V3]);
    ramp([[px1, F, edge], [px1 + 2, 0.01, edge], [px1 + 2, 0.01, 15.6], [px1, F, 15.6]] as [V3, V3, V3, V3]);
    k.roof('corrugated', [[px0 + 1.6, 3.55, edge - 0.15], [px1 - 1.6, 3.55, edge - 0.15], [px1 - 1.6, 3.95, z1 + 0.1], [px0 + 1.6, 3.95, z1 + 0.1]], { c: [0.86, 0.7, 0.6], t: 0.08 });
    for (const x of [3, 6.6, 10.2, 14.8, 18.4, 22]) {
      k.post(x, 17.6, F, 3.5, 0.15, paint(trim));
      for (const s of [-1, 1]) p.beam('paint', [x, 2.75, 17.6], [x + s * 0.6, 3.45, 17.6], 0.05, 0.1, { c: trim });
      p.beam('paint', [x, 2.75, 17.6], [x, 3.6, 16.6], 0.05, 0.1, { c: trim });
    }
    p.beam('paint', [2.7, 3.5, 17.6], [22.3, 3.5, 17.6], 0.12, 0.16, { c: trim });
    for (let i = 0; i < 58; i++) p.quad('paint', [2.65 + i * 0.34, 3.28 - 0.06 * (i % 2), edge - 0.14], [2.99 + i * 0.34, 3.28 - 0.06 * (i % 2), edge - 0.14], [2.99 + i * 0.34, 3.5, edge - 0.14], [2.65 + i * 0.34, 3.5, edge - 0.14], { both: true, c: trim });
    sign('station', 8.6, 2.95, 17.6, 0, 2.7, true);
    for (const x of [7.4, 9.8]) p.tube('iron', [[x, 3.15, 17.6], [x, 3.45, 17.6]], 0.01, 4, { c: IRON });
    sign('station', 12, 5.15, z0 - 0.55, Math.PI, 4.2);
    for (const x of [10.4, 13.6]) p.beam('timber', [x, 4.4, z0 - 0.45], [x, 5.7, z0 - 0.42], 0.07, 0.07, { c: dark.c! });
    // Steps up from the street.
    for (const [a, b] of [[10.8, 14.2], [16.6, 19.4]] as const) {
      p.box('deck', [a, 0, 7.55], [b, F, z0 - 0.09], { c: GREY, grain: 0, solid: true });
      p.box('deck', [a, 0, 7], [b, 0.4, 7.55], { c: GREY, grain: 0, solid: true });
    }
    boardwalk(3, 21, 5, 7);
    chandelier(12.5, 3.25, 11.6, 0.6, 4.15, 20, 11);
    lantern(6.4, 3, 11.4, 14, 8, { hook: [6.4, 4.15, 11.4] });
    lantern(18, 3, 11.6, 13, 8, { hook: [18, 4.15, 11.6] });
    for (const x of [4.8, 12.5, 20.2]) lantern(x, 2.95, 16.5, 10, 9, { hook: [x, 3.7, 16.5] });
    // The clock on its bracket.
    p.at(15.9, 2.9, 15.75, 0, () => { p.beam('iron', [0, 0.35, -0.6], [0, 0.35, 0.05], 0.05, 0.05, { c: IRON }); for (const s of [0, Math.PI]) p.at(0, 0, 0, s + Math.PI / 2, () => k.facing(0, 0, 0, () => { p.lathe('iron', [[0.3, 0], [0.3, 0.1], [0.26, 0.12], [0.26, 0.09]], 24, { hard: true, c: IRON }); p.disc('plain', 0.265, 0.09, 24, { c: [0.8, 0.76, 0.66] }); p.beam('plain', [0, 0.1, 0], [0.02, 0.1, -0.2], 0.016, 0.008, { c: [0.04, 0.04, 0.04] }); p.beam('plain', [0, 0.1, 0], [-0.1, 0.1, 0.09], 0.022, 0.008, { c: [0.04, 0.04, 0.04] }); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; p.beam('plain', [Math.sin(a) * 0.2, 0.094, Math.cos(a) * 0.2], [Math.sin(a) * 0.245, 0.094, Math.cos(a) * 0.245], 0.016, 0.006, { c: [0.04, 0.04, 0.04], ends: false }); } })); });
  });

  // ------------------------------------------------------------------ the train
  train(p, k, town, { lantern: (x, y, z, i, r) => lantern(x, y, z, i, r) });

  // -------------------------------------------------- things out of doors
  p.inZone('outdoors', () => {
    // A fence of weathered boards round the backs, and split rails at the ends of the street.
    const fence = (a: V3, b: V3) => {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(len / 0.19), at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t];
      for (let i = 0; i < n; i++) { if (p.rng() < 0.05) continue; const h = 1.75 + p.random(-0.12, 0.12), lean = p.random(-0.015, 0.015), t = (i + 0.5) / n; p.beam('timber', at(t, 0), at(t + lean / len, h), 0.17, 0.022, { up: [-(b[2] - a[2]) / len, 0, (b[0] - a[0]) / len], ends: false, c: [0.95, 0.85, 0.74] }); }
      for (const y of [0.45, 1.35]) p.beam('timber', at(0, y), at(1, y), 0.06, 0.1, { ends: false });
      for (let i = 0; i <= Math.round(len / 2.4); i++) p.beam('timber', at(i / Math.round(len / 2.4), 0), at(i / Math.round(len / 2.4), 1.9), 0.12, 0.12);
      k.upright(a, b, 1.9, 0.12);
    };
    fence([EDGE.west + 0.2, 0, EDGE.north + 0.15], [EDGE.east - 0.2, 0, EDGE.north + 0.15]);
    fence([EDGE.west + 0.15, 0, EDGE.north + 0.2], [EDGE.west + 0.15, 0, -5.6]);
    fence([EDGE.east - 0.15, 0, EDGE.north + 0.2], [EDGE.east - 0.15, 0, -6]);
    fence([EDGE.west + 0.15, 0, 7], [EDGE.west + 0.15, 0, 18]);
    const splitRails = (a: V3, b: V3) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2.6)), at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]; for (let i = 0; i <= n; i++) p.beam('bark', at(i / n, 0), at(i / n, 1.25), 0.15); for (let i = 0; i < n; i++) for (const y of [0.45, 0.82, 1.15]) p.beam('timber', at(i / n, y + p.random(-0.04, 0.04)), at((i + 1) / n, y + p.random(-0.04, 0.04)), 0.08, 0.11, { c: [0.9, 0.8, 0.7] }); k.upright(a, b, 1.25, 0.12); };
    splitRails([EDGE.west + 0.2, 0, -5.4], [EDGE.west + 0.2, 0, -2.6]);
    splitRails([EDGE.west + 0.2, 0, 3.2], [EDGE.west + 0.2, 0, 6.8]);
    splitRails([EDGE.east - 0.2, 0, -5.8], [EDGE.east - 0.2, 0, -3.4]);
    splitRails([EDGE.east - 0.2, 0, 3.4], [EDGE.east - 0.2, 0, 17.6]);
    splitRails([EDGE.west + 0.2, 0, EDGE.south - 0.2], [EDGE.east - 0.2, 0, EDGE.south - 0.2]);
    // Hitching rails, with the troughs that are props beside them.
    for (const [x, z] of [[-24.4, -4.1], [-15.8, -4.1], [-8.4, -4.1], [13.4, -4.1], [6.4, 4.2], [-25.6, 5.4]] as const) {
      for (const s of [-1, 1]) p.beam('bark', [x + s * 0.95, 0, z], [x + s * 0.95, 1.08, z], 0.13);
      p.beam('bark', [x - 1.15, 1.02, z], [x + 1.15, 1.02, z], 0.1);
      k.upright([x - 1.1, 0, z], [x + 1.1, 0, z], 1.08, 0.13);
    }
    wagon(p, k, -29.6, 0.4, 1.42);
    wagon(p, k, 29.5, 0.1, 1.72, false);
    outhouse(p, k, -29, -20.8, 0.1);
    outhouse(p, k, 27.8, -20.9, -0.08);
    // A wash line behind the saloon.
    for (const x of [-20, -14.2]) p.beam('timber', [x, 0, -21.6], [x, 2.35, -21.6], 0.12), p.solid([x - 0.07, 0, -21.67], [x + 0.07, 2.35, -21.53]);
    p.tube('sack', Array.from({ length: 9 }, (_, i): V3 => [-20 + (5.8 * i) / 8, 2.28 - 0.16 * Math.sin((i / 8) * Math.PI), -21.6]), 0.01, 4);
    for (const [x, w, h, c] of [[-18.9, 1.3, 1.5, [0.95, 0.92, 0.84]], [-17.2, 0.75, 0.9, [0.62, 0.3, 0.26]], [-16, 1.1, 1.35, [0.82, 0.8, 0.72]]] as const) p.sheet('canvas', 14, 8, (u, v) => [x + (u - 0.5) * w * (1 - 0.06 * v), 2.14 - (1 - v) * h, -21.6 + (0.05 + 0.1 * (1 - v)) * Math.sin(u * 9 + x)], { both: true, c: c as V3 });
    // Woodpiles against the backs of the store and the stable.
    for (const [x, z, n] of [[-3.4, -18.9, 13], [-29.4, 12, 9]] as const) {
      const along = x < -20 ? 2 : 0;
      for (let row = 0; row < 6; row++) for (let i = 0; i < n - (row % 2); i++) {
        const s = (i - n / 2 + (row % 2) / 2) * 0.17, y = 0.085 + row * 0.15, r = p.random(0.07, 0.09), l = p.random(0.36, 0.44);
        const [cx, cz] = along ? [x, z + s] : [x + s, z];
        const make = () => { p.lathe('bark', [[r, -l], [r, l]], 7); for (const e of [-1, 1]) p.at(0, 0, 0, 0, () => { p.lathe('timber', e > 0 ? [[r, l], [0, l + 0.002]] : [[0, -l - 0.002], [r, -l]], 7, { c: [1, 0.82, 0.6] }); }); };
        if (along) k.lying(cx, y, cz, make); else k.facing(cx, y, cz, make);
      }
      if (along) p.solid([x - 0.42, 0, z - n * 0.085], [x + 0.42, 0.95, z + n * 0.085]); else p.solid([x - n * 0.085, 0, z - 0.42], [x + n * 0.085, 0.95, z + 0.42]);
    }
    graveyard(p, k, sign);
    // A pump by the stable.
    p.at(-12.6, 0, 9.4, 0.4, () => { p.box('timber', [-0.5, 0, -0.5], [0.5, 0.14, 0.5], { c: GREY, solid: true }); p.lathe('iron', [[0.13, 0.14], [0.09, 0.2], [0.075, 0.95], [0.11, 1], [0.11, 1.2], [0, 1.28]], 12, { c: [1.1, 1.05, 1] }); p.tube('iron', [[0, 0.98, 0.06], [0, 0.98, 0.32], [0, 0.88, 0.38]], 0.035, 8, { c: [1.1, 1.05, 1] }); p.tube('iron', [[0, 1.2, -0.05], [0, 1.32, -0.2], [0, 1.1, -0.55], [0, 0.82, -0.7]], 0.02, 6, { c: [1.1, 1.05, 1] }); p.solidRound(0.14, 0.14, 1.28, 8); });
    // Barrels cut down for flowers would never live here: cactus does.
    for (const [x, z, h, arms] of [[24.6, 21.7, 3.4, 2], [-27, 21.6, 0, 0], [-29.4, -7.6, 3.1, 2], [25.4, 10.8, 3.8, 3], [28.4, 14.6, 2.6, 1], [10, -21, 2.9, 2]] as const) if (h) saguaro(p, x, z, h, arms);
  });
  return town;
}

/** A tied bag of coins, `r` across, standing at the origin. */
export function moneybag(p: Mesher, r: number): void {
  p.lathe('sack', [[0, 0], [r * 0.8, 0.004], [r, r * 0.5], [r * 0.86, r * 1.05], [r * 0.32, r * 1.5], [r * 0.24, r * 1.62], [r * 0.42, r * 1.95], [r * 0.1, r * 1.85]], 12);
  p.lathe('leather', [[r * 0.3, r * 1.52], [r * 0.34, r * 1.6], [r * 0.3, r * 1.68]], 10, { c: [0.4, 0.3, 0.2] });
}

/** A ribbed cactus with its arms up. */
export function saguaro(p: Mesher, x: number, z: number, h: number, arms: number, solid = true): void {
  const limb = (path: V3[], r: number) => {
    const n = 22;
    // The ribs are in its outline: every other corner stands out.
    const last = path.length - 1, up = (i: number): V3 => { const a = path[Math.max(0, i - 1)]!, b = path[Math.min(last, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };
    p.sheet('cactus', n, last, (u, v) => {
      const i = Math.round(v * last), c = path[i]!, d = up(i), a = u * TAU, rib = Math.round(u * n) % 2 ? 1 : 0.8, end = i === last ? 0.05 : i === last - 1 ? 0.62 : i === last - 2 ? 0.9 : i === 0 ? 0.85 : 1;
      // Two directions square to the limb.
      const s: V3 = Math.abs(d[1]) > 0.7 ? [d[1], -d[0], 0] : [0, 1, 0], sl = Math.hypot(...s), q: V3 = [s[0] / sl, s[1] / sl, s[2] / sl], t: V3 = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]];
      const rr = r * rib * end, C = Math.cos(a) * rr, S = Math.sin(a) * rr;
      return [c[0] + q[0] * C + t[0] * S, c[1] + q[1] * C + t[1] * S, c[2] + q[2] * C + t[2] * S];
    }, { tint: (u, v) => { const rib = Math.round(u * n) % 2, k = (rib ? 1 : 0.42) * (0.8 + 0.25 * noise(u * 9, v * 7, h)); return [0.27 * k, 0.33 * k, 0.17 * k]; } });
  };
  p.at(x, 0, z, h * 7, () => {
    const col = (y0: number, y1: number, n: number): V3[] => Array.from({ length: n }, (_, i) => [0.02 * Math.sin(i), y0 + ((y1 - y0) * i) / (n - 1), 0]);
    limb([...col(-0.05, h - 0.16, 8), [0, h - 0.06, 0], [0, h, 0]], 0.2);
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU + 0.5, y = h * (0.36 + 0.13 * i), out = 0.55, tall = h * (0.34 - 0.05 * i), c = Math.cos(a), s = Math.sin(a), at = (d: number, e: number): V3 => [c * d, y + e, s * d];
      limb([at(0.1, 0), at(0.3, 0.02), at(0.45, 0.08), at(out, 0.24), at(out + 0.02, 0.45), at(out + 0.02, tall * 0.7), at(out + 0.02, tall), at(out + 0.02, tall + 0.1), at(out + 0.02, tall + 0.15)], 0.125);
    }
    if (solid) p.solidRound(0.24, 0, h, 8);
  });
}

/** A freight wagon across the end of the street, with or without its canvas. */
function wagon(p: Mesher, k: Carpenter, x: number, z: number, yaw: number, covered = true): void {
  p.at(x, 0, z, yaw, () => {
    const wood: V3 = [0.8, 0.62, 0.46], L = 1.9, W = 0.62;
    p.box('timber', [-L, 0.88, -W], [L, 0.95, W], { c: wood, grain: 0 });
    for (const s of [-1, 1]) {
      p.box('paint', [-L, 0.95, s * W - 0.02], [L, 1.45, s * W + 0.02], { c: [0.3, 0.38, 0.38], grain: 0 });
      for (const e of [-1.5, -0.5, 0.5, 1.5]) p.beam('timber', [e, 0.9, s * (W + 0.04)], [e, 1.5, s * (W + 0.05)], 0.06, 0.04, { c: wood });
      p.box('paint', [s * L - 0.02, 0.95, -W], [s * L + 0.02, 1.4, W], { c: [0.3, 0.38, 0.38] });
    }
    for (const [e, r] of [[-1.25, 0.55], [1.25, 0.68]] as const) {
      p.beam('timber', [e, r, -W - 0.16], [e, r, W + 0.16], 0.1, 0.1, { c: wood });
      p.beam('timber', [e, r, 0], [e, 0.9, 0], 0.5, 0.12, { c: wood });
      for (const s of [-1, 1]) k.facing(e, r, s * (W + 0.18), () => spoked(p, r));
    }
    p.beam('timber', [-L, 0.6, 0], [-L - 2.1, 0.12, 0.1], 0.08, 0.08, { c: wood });
    if (covered) p.sheet('canvas', 16, 14, (u, v) => { const e = -L - 0.12 + v * (2 * L + 0.24), a = (u - 0.5) * 3.5, hoop = 0.03 * Math.cos(v * Math.PI * 8), r = 0.72 + hoop; return [e, 1.45 + Math.max(-0.12, Math.cos(a) * (0.95 + hoop) - 0.02), Math.sin(a) * r * (Math.abs(a) > 1.4 ? 0.95 : 1)]; }, { both: true, c: [0.95, 0.9, 0.78] });
    p.solid([-L, 0, -W - 0.25], [L, covered ? 2.4 : 1.45, W + 0.25]);
  });
}

/** An iron-tyred wheel standing in the plane of the frame's x and z. */
export function spoked(p: Mesher, r: number, c: V3 = [0.72, 0.52, 0.36]): void {
  p.lathe('timber', [[r - 0.08, -0.03], [r - 0.012, -0.03], [r - 0.012, 0.03], [r - 0.08, 0.03], [r - 0.08, -0.03]], 26, { hard: true, c });
  p.lathe('rust', [[r - 0.012, -0.034], [r, -0.034], [r, 0.034], [r - 0.012, 0.034]], 26, { hard: true });
  p.lathe('timber', [[0, -0.11], [0.075, -0.1], [0.1, 0], [0.075, 0.1], [0, 0.11]], 12, { c });
  const n = Math.round(9 + r * 6);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; p.beam('timber', [Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08], [Math.sin(a) * (r - 0.06), 0, Math.cos(a) * (r - 0.06)], 0.042, 0.036, { c, ends: false }); }
}

/** A privy: one room, one seat, a moon in the door that hangs open. */
function outhouse(p: Mesher, k: Carpenter, x: number, z: number, yaw: number): void {
  p.at(x, 0, z, yaw, () => {
    const W = 0.85, D = 0.8, wood: Skin = { mat: 'barn', c: [0.85, 0.76, 0.66] }, H = 2.45;
    k.wall({ ax: 0, at: -D, a: -W, b: W, y0: 0, y1: H, t: 0.06, face: -1, out: wood, ends: true });
    for (const s of [-1, 1]) k.wall({ ax: 2, at: s * W, a: -D, b: D, y0: 0, y1: H + 0.12, t: 0.06, face: s as 1 | -1, out: wood, ends: true });
    p.box('barn', [-W, 2.32, D - 0.03], [W, H + 0.3, D + 0.03], { c: wood.c! });
    p.solid([-W, 2.32, D - 0.03], [W, H + 0.1, D + 0.03]);
    k.roof('barn', [[-W - 0.15, H + 0.36, D + 0.25], [W + 0.15, H + 0.36, D + 0.25], [W + 0.15, H, -D - 0.2], [-W - 0.15, H, -D - 0.2]], { c: [0.7, 0.62, 0.54], t: 0.05 });
    p.box('timber', [-W, 0, -D], [W, 0.45, -D + 0.42], { c: GREY, solid: true });
    p.at(0, 0.452, -D + 0.22, 0, () => p.disc('plain', 0.12, 0, 14, { c: [0.02, 0.018, 0.015] }));
    p.at(W, 0, D + 0.03, -1.9 - yaw, () => { p.box('barn', [-1.5, 0.08, 0], [0, 2.25, 0.04], { c: wood.c!, grain: 1 }); for (const f of [-0.004, 0.044]) p.sheet('plain', 8, 1, (u, v) => { const a = (u - 0.5) * 2.6; return [-0.75 + (v ? Math.cos(a) * 0.13 : Math.cos(a) * 0.09 - 0.02) - 0.03, 1.72 + Math.sin(a) * 0.13, f]; }, { both: true, c: [0.02, 0.018, 0.015] }); });
  });
}

/** Boot Hill: a few boards and crosses at the edge of town. */
function graveyard(p: Mesher, k: Carpenter, sign: (id: SignId, x: number, y: number, z: number, yaw: number, w: number, both?: boolean) => void): void {
  const wood: V3 = [0.85, 0.76, 0.66];
  const plots: [number, number, number][] = [[25.2, -17.8, 0], [27.2, -17.6, 1], [29.1, -17.9, 0], [25.4, -13.6, 1], [27.4, -13.8, 0], [29.2, -13.4, 1]];
  for (const [x, z, cross] of plots) p.at(x, 0, z, p.random(-0.12, 0.12), () => {
    p.sheet('ballast', 10, 6, (u, v) => { const a = u * TAU, r = 1 - v; return [Math.cos(a) * 0.46 * r, 0.19 * (1 - r * r) - 0.01, 1.15 + Math.sin(a) * 0.95 * r]; }, { both: true, c: [0.95, 0.8, 0.66] });
    if (cross) { p.beam('timber', [0, 0, 0], [0.04, 1.15, 0], 0.11, 0.05, { c: wood, up: [0, 0, 1] }); p.beam('timber', [-0.33, 0.8, 0.03], [0.36, 0.83, 0.03], 0.11, 0.04, { c: wood }); } else {
      p.sheet('timber', 10, 5, (u, v) => { const s = (u - 0.5) * 0.52, top = 0.85 + 0.15 * Math.cos((u - 0.5) * Math.PI); return [s, v * top, 0.03]; }, { both: true, c: wood });
      p.sheet('timber', 10, 5, (u, v) => { const s = (u - 0.5) * 0.52, top = 0.85 + 0.15 * Math.cos((u - 0.5) * Math.PI); return [s, v * top, -0.02]; }, { both: true, c: wood });
    }
    p.solid([-0.27, 0, -0.06], [0.27, 0.95, 0.06]);
  });
  sign('boothill', 24.2, 2.75, -11.6, 0, 1.7, true);
  for (const x of [23.2, 25.2]) p.beam('bark', [x, 0, -11.6], [x, 3, -11.6], 0.16), p.solid([x - 0.08, 0, -11.68], [x + 0.08, 3, -11.52]);
  p.beam('bark', [22.95, 3.02, -11.6], [25.45, 3.02, -11.6], 0.15);
  for (const [a, b] of [[25.3, 30.7]] as const) { const n = 3; for (let i = 0; i <= n; i++) p.beam('bark', [a + ((b - a) * i) / n, 0, -11.6], [a + ((b - a) * i) / n, 1.1, -11.6], 0.13); for (const y of [0.5, 0.95]) p.beam('timber', [a, y, -11.6], [b, y, -11.6], 0.07, 0.1, { c: wood }); k.upright([a, 0, -11.6], [b, 0, -11.6], 1.1, 0.12); }
  // A dead tree over it all.
  p.at(28.2, 0, -15.7, 0.6, () => {
    const branch = (from: V3, dir: V3, len: number, r: number, depth: number): void => {
      const pts: V3[] = [from]; let d = dir;
      for (let i = 1; i <= 4; i++) { d = [d[0] + p.random(-0.25, 0.25), d[1] + p.random(-0.12, 0.2), d[2] + p.random(-0.25, 0.25)]; const l = Math.hypot(...d); d = [d[0] / l, d[1] / l, d[2] / l]; const q = pts[i - 1]!; pts.push([q[0] + (d[0] * len) / 4, q[1] + (d[1] * len) / 4, q[2] + (d[2] * len) / 4]); }
      p.tube('bark', pts, (t) => r * (1 - 0.55 * t), depth > 1 ? 4 : 7, { c: [1, 0.92, 0.84] });
      if (depth < 3) for (let i = 0; i < (depth ? 3 : 5); i++) { const q = pts[2 + (i % 3)]!, a = p.random(0, TAU), up = p.random(0.25, 0.8), h = Math.sqrt(1 - up * up); branch(q, [Math.cos(a) * h, up, Math.sin(a) * h], len * p.random(0.45, 0.7), r * 0.5, depth + 1); }
    };
    branch([0, -0.1, 0], [0.1, 1, 0.05], 2.6, 0.2, 0);
    p.solidRound(0.22, 0, 2.4, 7);
  });
}

/** How worn the ground is: 1 where wheels and feet go, 0 out on the plain. */
export function worn(x: number, z: number): number {
  const street = smooth(6.5, 3.5, Math.abs(z)) * smooth(44, 24, Math.abs(x) - 0), yards = smooth(3, 0, Math.max(Math.abs(x) - 30, Math.abs(z) - 22)) * 0.45;
  return Math.max(street, yards);
}

export { TRACK_Z };
