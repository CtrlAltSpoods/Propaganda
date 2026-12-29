/**
 * The Roadhouse's wrecked cars and fuel pumps. No free scan of either exists,
 * so they are sculpted here by formula (see sculpt.ts) and painted from Poly
 * Haven's scans of rusty metal; tyres and rims are scans themselves.
 *
 * Each is written to the asset cache as a GLB, which the kit then places like
 * any other model.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, Logger, type NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, mergeDocuments, prune, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, model, texture } from './fetch.ts';
import type { V3 } from './kit.ts';
import { clamp, type Dab, fbm, hull, join, lerp, lettering, meet, noise, type P2, type Paint, painted, pick, polygon, type Rgb, roundBox, scan, type Sdf, smooth, type View } from './sculpt.ts';

export type SculptKey = 'sedan' | 'ute' | 'wagon' | 'pump' | 'oldPump';

// --------------------------------------------------------------------- cars

interface Car {
  /** Outline of the body and of the cabin above it, seen from the side; the front is +x. */
  body: P2[];
  cabin: P2[];
  windows: P2[][];
  wheels: [number, number];
  /** Open load bed: from, to. */
  tray?: [number, number];
  /** Where people sat: from, to. */
  inside: [number, number];
  seats: number[];
  seams: number[];
  missing: { hood?: boolean; door?: [number, number]; trunk?: boolean };
  paint: Rgb;
  /** Share of the paint lost to rust. */
  rust: number;
  seed: number;
  /** Which wheels are left, front right first: tyre, bare rim or none. */
  left: ('tyre' | 'rim' | null)[];
}

const NOSE: P2[] = [[2.12, 0.86], [2.24, 0.76], [2.27, 0.6], [2.22, 0.4], [1.95, 0.3]];

const CARS: Record<'sedan' | 'ute' | 'wagon', Car> = {
  sedan: {
    body: [[-2.0, 0.3], [-2.22, 0.44], [-2.28, 0.62], [-2.24, 0.86], [-1.9, 0.94], [-1.2, 0.97], [0.8, 0.97], ...NOSE],
    cabin: [[-1.36, 0.92], [-0.98, 1.36], [-0.6, 1.42], [0.1, 1.42], [0.34, 1.37], [0.95, 0.92]],
    windows: [[[-1.02, 1.0], [-0.8, 1.31], [-0.33, 1.34], [-0.33, 1.0]], [[-0.22, 1.0], [-0.22, 1.34], [0.22, 1.33], [0.66, 1.0]]],
    wheels: [1.42, -1.38], inside: [-1.15, 0.85], seats: [-0.15, -0.95], seams: [0.72, -0.27, -1.02],
    missing: { door: [-0.26, 0.7] }, paint: [0.42, 0.55, 0.56], rust: 0.46, seed: 3, left: ['tyre', 'tyre', null, 'rim'],
  },
  ute: {
    body: [[-2.1, 0.32], [-2.27, 0.4], [-2.28, 0.95], [-0.5, 0.97], [0.8, 0.97], ...NOSE],
    cabin: [[-0.52, 0.92], [-0.42, 1.38], [-0.3, 1.44], [0.12, 1.44], [0.36, 1.39], [0.95, 0.92]],
    windows: [[[-0.28, 1.0], [-0.24, 1.35], [0.24, 1.34], [0.66, 1.0]]],
    wheels: [1.42, -1.38], tray: [-2.19, -0.6], inside: [-0.42, 0.85], seats: [-0.2], seams: [0.72, -0.33],
    missing: { hood: true }, paint: [0.78, 0.72, 0.58], rust: 0.4, seed: 11, left: ['tyre', null, 'tyre', 'tyre'],
  },
  wagon: {
    body: [[-2.0, 0.3], [-2.22, 0.44], [-2.27, 0.62], [-2.25, 0.95], [-1.2, 0.97], [0.8, 0.97], ...NOSE],
    cabin: [[-2.2, 0.92], [-2.0, 1.36], [-1.8, 1.42], [0.1, 1.42], [0.34, 1.37], [0.95, 0.92]],
    windows: [[[-1.98, 1.0], [-1.86, 1.31], [-1.12, 1.34], [-1.12, 1.0]], [[-1.0, 1.0], [-1.0, 1.34], [-0.33, 1.34], [-0.33, 1.0]], [[-0.22, 1.0], [-0.22, 1.34], [0.22, 1.33], [0.66, 1.0]]],
    wheels: [1.42, -1.38], inside: [-2.08, 0.85], seats: [-0.15], seams: [0.72, -0.27, -1.06],
    missing: { hood: true, door: [-1.05, -0.28], trunk: true }, paint: [0.62, 0.2, 0.13], rust: 0.78, seed: 29, left: ['rim', 'rim', null, 'rim'],
  },
};

const ARCH = 0.37, AXLE = 0.31;

function carSdf(c: Car): { sdf: Sdf; inner: (x: number, y: number, z: number) => boolean } {
  const body = polygon(c.body), cabin = polygon(c.cabin), windows = c.windows.map(polygon);
  // The windscreen and the rear window, seen from the front.
  const screen = polygon([[-0.62, 1.02], [-0.51, 1.34], [0.51, 1.34], [0.62, 1.02]]);
  const [in0, in1] = c.inside;
  const door = c.missing.door;
  const doorway = door && polygon([[door[0], 0.4], [door[0], 1.34], [Math.min(door[1], 0.22), 1.33], [door[1], 0.98], [door[1], 0.4]]);
  const bodyWidth = (x: number, y: number) => 0.87 - 0.1 * smooth(1.2, 2.3, Math.abs(x)) - 0.1 * ((y - 0.68) / 0.4) ** 2 * (y < 0.68 ? 0.7 : 0.35)
    // A pressed line along the shoulder.
    + 0.012 * Math.exp(-(((y - 0.8) / 0.035) ** 2));
  const cabinWidth = (y: number) => 0.79 - 0.36 * Math.max(0, y - 0.94);
  const sdf: Sdf = (x, y, sz) => {
    const z = Math.abs(sz);
    // Dents and a sagging roof.
    const dent = 0.028 * (noise(x * 1.7 + c.seed, y * 1.9, sz * 1.7 + 9) - 0.5) + 0.012 * (noise(x * 5 + c.seed, y * 5, sz * 5) - 0.5);
    const lower = meet(body(x, y), z - bodyWidth(x, y), 0.09);
    const upper = meet(cabin(x, y), z - cabinWidth(y), 0.09);
    let d = join(lower, upper, 0.03) + dent;
    // Flared lips round the wheel arches.
    for (const wx of c.wheels) {
      const r = Math.hypot(x - wx, y - AXLE);
      d = join(d, Math.max(Math.hypot(r - ARCH - 0.015, z - bodyWidth(x, y) + 0.012) - 0.022, 0.32 - y), 0.03);
    }
    // The room inside, down to the floor and behind the dash.
    const hollow = Math.max(cabin(x, y) + 0.055, z - cabinWidth(y) + 0.06);
    const pit = Math.max(Math.abs(x - (in0 + in1) / 2) - (in1 - in0) / 2 + 0.05, 0.42 - y, y - 1.02, z - 0.75);
    d = Math.max(d, -Math.min(hollow, pit));
    if (c.tray) d = Math.max(d, -roundBox(x - (c.tray[0] + c.tray[1]) / 2, y - 1.06, z, (c.tray[1] - c.tray[0]) / 2, 0.44, 0.73, 0.04));
    for (const w of windows) d = Math.max(d, -Math.max(w(x, y) - 0.015, 0.45 - z));
    const glass = screen(sz, y) - 0.02;
    d = Math.max(d, -Math.max(glass, 0.12 - x), -Math.max(glass, x - in0 - 0.1 * (y - 0.4), in0 - 0.75 - x));
    if (doorway) d = Math.max(d, -Math.max(doorway(x, y), 0.55 - sz));
    if (c.missing.hood) {
      const bay = Math.max(Math.abs(x - 1.45) - 0.56, 0.36 - y, z - 0.62);
      d = Math.max(d, -bay);
      // What is left of the engine.
      let e = roundBox(x - 1.4, y - 0.55, sz, 0.36, 0.17, 0.17, 0.03);
      e = Math.min(e, roundBox(x - 1.4, y - 0.77, sz, 0.3, 0.06, 0.1, 0.03), Math.max(Math.hypot(y - 0.78, sz + 0.02) - 0.13, Math.abs(x - 1.3) - 0.0 - 0.12));
      e = Math.min(e, roundBox(x - 1.95, y - 0.6, sz, 0.035, 0.2, 0.34, 0.01), Math.max(Math.hypot(x - 1.82, 0) - 0.02, Math.hypot(y - 0.6, sz) - 0.16));
      e = Math.min(e, roundBox(x - 1.6, y - 0.62, sz - 0.42, 0.14, 0.11, 0.09, 0.02));
      d = Math.min(d, e);
    }
    if (c.missing.trunk) d = Math.max(d, -Math.max(Math.abs(y - 1.0) - 0.3, z - 0.6, x + 2.08));
    for (const wx of c.wheels) d = Math.max(d, -Math.max(Math.hypot(x - wx, y - AXLE) - ARCH, 0.52 - z));
    // Axles and brake drums, for where a wheel is gone.
    for (const wx of c.wheels) d = Math.min(d, Math.max(Math.hypot(x - wx, y - AXLE) - 0.125, z - 0.7), Math.max(Math.hypot(x - wx, y - AXLE) - 0.05, z - 0.76));
    // Bumpers, on brackets.
    for (const [bx, s] of [[2.3, 1], [-2.31, -1]] as const) {
      const bend = 0.09 * (z / 0.85) ** 2;
      d = join(d, roundBox(x - bx + s * bend, y - 0.47, z, 0.035, 0.07, 0.86, 0.03), 0.02);
    }
    // Lamps: a rimmed bowl each side of the nose, some without glass.
    const lx = x - 2.23, r = Math.hypot(y - 0.66, z - 0.6);
    d = Math.max(d, -Math.max(r - 0.095, 0.03 - (lx + 0.09)));
    d = Math.min(d, Math.hypot(r - 0.1, lx - 0.0) - 0.02);
    if (sz > 0) d = Math.min(d, Math.max(r - 0.085, Math.hypot(lx + 0.17, r) - 0.19, -0.08 - lx));
    // Seats, dash and floor hump.
    for (const s of c.seats) {
      const lean = (x - s + 0.0) + 0.25 * (y - 0.6);
      d = Math.min(d, roundBox(x - s - 0.24, y - 0.52, z, 0.26, 0.1, 0.64, 0.06), roundBox(lean + 0.06, y - 0.78, z, 0.07, 0.3, 0.64, 0.06));
    }
    if (in1 > 0) d = Math.min(d, Math.max(roundBox(x - 0.76, y - 0.88, z, 0.16, 0.11, 0.7, 0.05), hollowed(y)));
    return d;
  };
  const hollowed = (y: number) => y - 1;
  const inner = (x: number, y: number, z: number): boolean => {
    const w = Math.abs(z);
    if (y < 0.29) return true;
    if (c.wheels.some((wx) => Math.hypot(x - wx, y - AXLE) < ARCH - 0.02)) return true;
    if (cabin(x, y) < -0.035 && w < cabinWidth(y) - 0.035) return true;
    if (x > in0 && x < in1 && w < 0.765 && y > 0.38 && y < 1.02) return true;
    if (c.tray && x > c.tray[0] - 0.02 && x < c.tray[1] + 0.02 && w < 0.735 && y < 0.94) return true;
    return !!c.missing.hood && x > 0.85 && x < 2.02 && w < 0.635 && y < 0.9;
  };
  return { sdf, inner };
}

type Scans = Record<'rust' | 'deep' | 'worn', Awaited<ReturnType<typeof scan>>>;

/** Where paint gave way: rust from below, along the top faces and out of every seam. */
function carPaint(c: Car, scans: Scans): Paint {
  const line = (v: number, at: number, half: number) => Math.exp(-(((v - at) / half) ** 2));
  return (view: View, a: number, b: number): Dab => {
    const off = view === 'side' ? 0 : view === 'top' ? 31 : view === 'front' ? 57 : 83;
    const rust = pick(scans.rust, a / 1.1 + off * 0.13, b / 1.1), deep = pick(scans.deep, a / 1.6 + 0.3, b / 1.6 + off * 0.17);
    const worn = pick(scans.worn, a / 1.3 + off * 0.07, b / 1.3 + 0.41);
    const grain = (rust.color[0] + rust.color[1] + rust.color[2]) / 3;
    // Seams between the panels, the same from either side.
    let seam = 0;
    if (view === 'side') {
      for (const s of c.seams) seam = Math.max(seam, line(a, s + (b > 0.98 ? 0 : 0.03 * Math.sin(b * 3)), 0.006) * (b > 0.36 && b < 1.36 ? 1 : 0));
      seam = Math.max(seam, line(b, 0.37, 0.006) * (a > c.seams[c.seams.length - 1]! && a < c.seams[0]! ? 1 : 0));
      if (a > 0.8 && a < 2.15) seam = Math.max(seam, line(b, 0.9, 0.005));
    } else if (view === 'top') {
      if (a > 0.95 && a < 2.14) seam = Math.max(line(Math.abs(b), 0.68, 0.007), a < 1.02 ? line(a, 0.98, 0.008) : 0);
      if (!c.tray && a < -1.3) seam = Math.max(seam, line(Math.abs(b), 0.66, 0.007));
    }
    const blotch = fbm(a * 1.7 + c.seed + off, b * 1.7 + 7, c.seed, 5);
    const low = view === 'top' ? 0.1 : 0.28 * smooth(0.62, 0.3, b), sky = view === 'top' ? 0.12 : view === 'side' && b > 1.36 ? 0.1 : 0;
    const eaten = smooth(0.5, 0.56, blotch * 0.72 + (grain - 0.35) * 0.35 + low + sky + seam * 0.12 + (c.rust - 0.5) * 0.75 + 0.1);
    const bleach = view === 'top' ? 0.25 : 0.12 * smooth(0.7, 1, b);
    const wear = 0.72 + 0.5 * ((worn.color[0] + worn.color[1] + worn.color[2]) / 3 - 0.35);
    const coat = c.paint.map((v) => clamp(lerp(v, 0.78, bleach) * wear)) as Rgb;
    const base = rust.color.map((v, k) => lerp(v, deep.color[k]!, smooth(0.45, 0.7, fbm(a * 2.3 + 40, b * 2.3, off)))) as Rgb;
    let color = coat.map((v, k) => lerp(v, base[k]!, eaten)) as Rgb;
    let rough = lerp(0.42 + 0.25 * worn.rough, 0.92, eaten), metal = 0, height = -4 * seam + (1 - eaten) * 0.35;
    // A darker edge where the paint curls away.
    const edge = eaten * (1 - eaten) * 4;
    color = color.map((v) => v * (1 - 0.35 * edge) * (1 - 0.8 * seam)) as Rgb;
    const put = (k: number, col: Rgb, r: number, m = 0) => {
      color = color.map((v, i) => lerp(v, col[i]!, k)) as Rgb;
      rough = lerp(rough, r, k);
      metal = lerp(metal, m, k);
    };
    const tired = 1 - 0.55 * smooth(0.35, 0.6, grain + blotch * 0.3);
    if (view === 'side') {
      // A strip of chrome, and the handles.
      const strip = line(b, 0.7, 0.012) * (a > -1.9 && a < 1.9 ? 1 : 0) * (blotch < 0.58 ? 1 : 0);
      put(strip * tired * 0.9, [0.6, 0.58, 0.54], 0.35, 0.7);
      height += strip * 5;
      for (const s of c.seams.slice(1)) {
        const h = Math.max(Math.abs(a - s - 0.13) - 0.065, Math.abs(b - 0.87) - 0.011) < 0 ? 1 : 0;
        put(h * tired, [0.62, 0.6, 0.56], 0.35, 0.8);
        height += h * 8;
      }
    } else if (view === 'front' && !Number.isNaN(b)) {
      const w = Math.abs(a);
      // The grille: bars between the lamps.
      if (w < 0.44 && b > 0.57 && b < 0.77) {
        const bar = Math.abs(((b * 28) % 1) - 0.5) * 2;
        if (bar < 0.55) put(0.9, [0.035, 0.03, 0.028], 0.95);
        else put(0.75 * tired, [0.5, 0.47, 0.42], 0.4, 0.7);
        height += bar < 0.55 ? -9 : 3;
      }
      const lamp = Math.hypot(w - 0.6, b - 0.66);
      if (lamp < 0.085) put(1, a > 0 ? [0.72, 0.72, 0.66] : [0.05, 0.045, 0.04], a > 0 ? 0.12 : 0.9, a > 0 ? 0.3 : 0);
      else if (lamp < 0.125) put(tired, [0.6, 0.58, 0.54], 0.35, 0.8);
      if (w < 0.19 && Math.abs(b - 0.47) < 0.055) put(0.9, [0.62, 0.58, 0.44], 0.7);
    } else if (view === 'back') {
      const w = Math.abs(a);
      if (Math.max(Math.abs(w - 0.68) - 0.075, Math.abs(b - 0.72) - 0.08) < 0) put(0.92, [0.36, 0.035, 0.025], 0.25);
      if (w < 0.19 && Math.abs(b - 0.6) < 0.055) put(0.85, [0.62, 0.58, 0.44], 0.7);
      if (c.tray && Math.abs(b - 0.9) < 0.006 && w < 0.72) { height -= 5; put(0.8, [0.05, 0.03, 0.02], 0.9); }
    }
    if (view !== 'top' && view !== 'side' && Math.abs(b - 0.47) < 0.075 && Math.abs(a) > 0.2) put(tired * 0.85, [0.55, 0.53, 0.5], 0.4, 0.8);
    // Red dust: thick low down, thin on top.
    const dust = clamp((view === 'top' ? 0.34 : 0.62 * smooth(0.75, 0.25, b) + 0.1) * (0.5 + fbm(a * 3, b * 3 + 50, off)));
    put(dust, [0.55, 0.29, 0.17], 0.95);
    metal *= 1 - dust;
    const n = eaten > 0.5 ? rust : worn, strength = lerp(0.35, 0.9, eaten);
    return { color, rough, metal, height, normal: [n.normal[0] * strength, n.normal[1] * strength] };
  };
}

// -------------------------------------------------------------------- pumps

interface Pump { livery: Rgb; band: Rgb; rust: number; seed: number; height: number; faces: string }

const PUMPS: Record<'pump' | 'oldPump', Pump> = {
  pump: { livery: [0.8, 0.77, 0.68], band: [0.66, 0.1, 0.07], rust: 0.3, seed: 5, height: 1.62, faces: 'SUPER' },
  oldPump: { livery: [0.17, 0.42, 0.4], band: [0.85, 0.68, 0.28], rust: 0.42, seed: 17, height: 1.62, faces: 'DIESEL' },
};

const pumpSdf = (p: Pump): Sdf => (x, y, sz) => {
  const z = Math.abs(sz);
  let d = roundBox(x, y - 0.05, z, 0.33, 0.05, 0.24, 0.015);
  d = Math.min(d, roundBox(x, y - 0.58, z, 0.28, 0.5, 0.2, 0.035));
  d = join(d, roundBox(x, y - 1.33, z, 0.33, 0.29, 0.23, 0.07), 0.03);
  // The window with the numbers, and the panel below it.
  d = Math.max(d, -roundBox(x, y - 1.36, z - 0.25, 0.265, 0.17, 0.05, 0.02));
  d = Math.max(d, -roundBox(x, y - 0.56, z - 0.215, 0.225, 0.36, 0.022, 0.01));
  // Holster on the side.
  d = Math.min(d, Math.max(roundBox(x - 0.33, y - 1.0, sz, 0.055, 0.13, 0.07, 0.02), -roundBox(x - 0.35, y - 1.06, sz, 0.03, 0.14, 0.045, 0.01)));
  // The nozzle hangs in it, spout down.
  d = Math.min(d, roundBox(x - 0.4, y - 1.08, sz, 0.028, 0.09, 0.03, 0.02), Math.max(Math.hypot(x - 0.375, sz) - 0.016, Math.abs(y - 0.95) - 0.1));
  return d + 0.004 * (noise(x * 6 + p.seed, y * 6, sz * 6) - 0.5);
};

async function pumpPaint(p: Pump, scans: Scans): Promise<Paint> {
  // What is printed on the front: 660 by 1700, a pixel to the millimetre.
  const digits = (text: string, y: number, size: number) => `<rect x="140" y="${y - size * 0.85}" width="380" height="${size * 1.7}" fill="#14110d"/>` + lettering({ text, x: 330, y, size, color: '#efe4c4', weight: 0.75, squash: 0.85 });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="1700"><rect width="660" height="1700" fill="#000" fill-opacity="0"/>
    <rect x="68" y="172" width="524" height="336" fill="#e3d9bd"/>${digits('07.42', 262, 60)}${digits('18.6', 392, 52)}
    ${lettering({ text: 'DOLLARS', x: 330, y: 200, size: 17, color: '#3a2a1c', weight: 0.9 })}${lettering({ text: 'LITRES', x: 330, y: 330, size: 17, color: '#3a2a1c', weight: 0.9 })}
    ${lettering({ text: 'CENTS PER LITRE 39.9', x: 330, y: 478, size: 19, color: '#3a2a1c', weight: 0.9 })}
    ${lettering({ text: p.faces, x: 330, y: 930, size: 84, color: '#f1e7cf', weight: 1.25, squash: 0.72 })}
    ${lettering({ text: 'RED DIRT', x: 330, y: 1120, size: 46, color: '#2a1a12', weight: 1.1, squash: 0.9 })}${lettering({ text: 'FUEL CO.', x: 330, y: 1190, size: 46, color: '#2a1a12', weight: 1.1, squash: 0.9 })}
    ${lettering({ text: 'NO SMOKING', x: 330, y: 1390, size: 26, color: '#8c1f14', weight: 1.1 })}</svg>`;
  const print = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  return (view, a, b) => {
    const off = view === 'side' ? 0 : view === 'top' ? 31 : 57;
    const rust = pick(scans.rust, a / 0.9 + off * 0.13, b / 0.9), worn = pick(scans.worn, a / 0.8 + 0.2, b / 0.8 + off * 0.1);
    const grain = (rust.color[0] + rust.color[1] + rust.color[2]) / 3;
    const blotch = fbm(a * 4 + p.seed + off, b * 4, p.seed, 5);
    const face = view === 'side';
    const dial = face && Math.abs(a) < 0.262 && Math.abs(b - 1.36) < 0.168;
    const eaten = dial ? 0 : smooth(0.52, 0.57, blotch * 0.72 + (grain - 0.35) * 0.35 + 0.28 * smooth(0.45, 0.08, b) + (view === 'top' ? 0.12 : 0) + (p.rust - 0.5) * 0.7 + 0.1);
    let coat: Rgb = b > 0.68 && b < 0.9 && view !== 'top' ? p.band : b < 0.1 ? [0.12, 0.11, 0.1] : p.livery;
    if (face) {
      const px = Math.floor((a + 0.33) * 1000), py = Math.floor((1.7 - b) * 1000);
      if (px >= 0 && px < 660 && py >= 0 && py < 1700) {
        const at = (py * 660 + px) * 4, k = print[at + 3]! / 255;
        coat = coat.map((v, i) => lerp(v, print[at + i]! / 255, k)) as Rgb;
      }
    }
    // The steel nozzle and its holster stand off the side.
    if (face && a > 0.335) coat = [0.3, 0.29, 0.27];
    const wear = 0.8 + 0.45 * ((worn.color[0] + worn.color[1] + worn.color[2]) / 3 - 0.35);
    const dust = clamp((view === 'top' ? 0.35 : 0.5 * smooth(0.6, 0, b) + 0.08) * (0.5 + fbm(a * 5, b * 5 + 50, off)));
    const edge = eaten * (1 - eaten) * 4;
    const color = coat.map((v, k) => lerp(lerp(clamp(v * wear), rust.color[k]!, eaten) * (1 - 0.3 * edge), [0.55, 0.29, 0.17][k]!, dust)) as Rgb;
    const n = eaten > 0.5 ? rust : worn, s = eaten > 0.5 ? 0.8 : 0.25;
    return { color, rough: dial ? 0.25 : lerp(0.45, 0.92, Math.max(eaten, dust)), metal: 0, height: (1 - eaten) * 0.3, normal: [n.normal[0] * s, n.normal[1] * s] };
  };
}

// ------------------------------------------------------------------- output

/** Bakes one of them and says where it is. */
export async function sculpted(io: NodeIO, key: SculptKey): Promise<string> {
  const here = fileURLToPath(new URL('.', import.meta.url));
  const recipe = createHash('sha256').update(readFileSync(path(here, 'roadhouse_wrecks.ts'))).update(readFileSync(path(here, 'sculpt.ts'))).digest('hex').slice(0, 10);
  const dir = path(CACHE, 'roadhouse'), file = path(dir, `${key}-${recipe}.glb`);
  const scans: () => Promise<Scans> = async () => ({ rust: await scan(await texture('rusty_metal_04')), deep: await scan(await texture('rusty_metal_02')), worn: await scan(await texture('concrete_floor_worn_001')) });
  // Asked for even when the cache has the model, so the record of sources is complete.
  const [tyre, rim, dark] = [await model('old_tyre'), await model('rusted_wheel_rim_01'), await texture('rusty_metal_02')];
  if (existsSync(file)) return file;
  console.log(`  sculpting ${key}`);
  const doc = new Document();
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  doc.createBuffer();
  const scene = doc.createScene(key);
  doc.getRoot().setDefaultScene(scene);
  if (key === 'pump' || key === 'oldPump') {
    const p = PUMPS[key], min: V3 = [-0.36, -0.03, -0.27], max: V3 = [0.46, 1.68, 0.27];
    const h = await hull(pumpSdf(p), min, max, 0.011, 4200, 0.004);
    await painted(doc, `fuel_${key}`, h, min, max, 1024, await pumpPaint(p, await scans()), undefined, 0.345);
    hose(doc);
  } else {
    const c = CARS[key], { sdf, inner } = carSdf(c), min: V3 = [-2.42, 0.12, -0.98], max: V3 = [2.42, 1.52, 0.98];
    const h = await hull(sdf, min, max, 0.024, 11000, 0.0035);
    const small = async (file: string, side: number) => new Uint8Array(await sharp(file).resize(side, side).jpeg({ quality: 92 }).toBuffer());
    const tex = (slot: string, image: Uint8Array) => doc.createTexture(`car_inside_${slot}`).setImage(image).setMimeType('image/jpeg');
    const material = doc.createMaterial('car_inside').setBaseColorTexture(tex('color', await small(dark.color, 512))).setNormalTexture(tex('normal', await small(dark.normal, 256)))
      .setMetallicRoughnessTexture(tex('arm', await small(dark.arm, 256))).setBaseColorFactor([0.62, 0.58, 0.55, 1]).setRoughnessFactor(1).setMetallicFactor(0);
    await painted(doc, `wreck_${key}`, h, min, max, 1024, carPaint(c, await scans()), { test: inner, material, tile: 1.2 });
    await wheels(io, doc, c, tyre, rim);
  }
  await doc.transform(flatten(), dedup(), joinPrimitives(), prune(), unpartition());
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, await io.writeBinary(doc));
  return file;
}

/** A black hose from the top of the pump, down and back up to the nozzle. */
function hose(doc: Document): void {
  const points: V3[] = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, sag = Math.sin(Math.PI * t);
    points.push([lerp(0.31, 0.4, Math.min(1, t * 3)) + 0.035 * sag, lerp(1.42, 1.15, t) - 1.02 * sag ** 0.8, lerp(-0.1, 0, t) - 0.09 * sag]);
  }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], sides = 7, r = 0.015;
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...t as V3);
    const [tx, ty, tz] = t.map((v) => v / l) as V3;
    // Any direction across the hose will do, as long as it turns slowly.
    const s: V3 = [-tz * 0 + ty * 1, -tx, 0], sl = Math.hypot(...s) || 1, u: V3 = [s[0] / sl, s[1] / sl, 0];
    const v: V3 = [ty * u[2] - tz * u[1], tz * u[0] - tx * u[2], tx * u[1] - ty * u[0]];
    for (let k = 0; k < sides; k++) {
      const an = (k / sides) * Math.PI * 2, n = [0, 1, 2].map((q) => u[q]! * Math.cos(an) + v[q]! * Math.sin(an)) as V3;
      nor.push(...n);
      pos.push(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r);
      if (i) {
        const q = (i - 1) * sides + k, w = (i - 1) * sides + ((k + 1) % sides);
        idx.push(q, w, w + sides, q, w + sides, q + sides);
      }
    }
  });
  // The winding depends on which way the ring runs: check one triangle and turn them all if need be.
  const at = (i: number) => pos.slice(idx[i]! * 3, idx[i]! * 3 + 3) as V3, [a, b, c] = [at(0), at(1), at(2)];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const out = (u[1]! * v[2]! - u[2]! * v[1]!) * nor[idx[0]! * 3]! + (u[2]! * v[0]! - u[0]! * v[2]!) * nor[idx[0]! * 3 + 1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * nor[idx[0]! * 3 + 2]!;
  if (out < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  const buffer = doc.getRoot().listBuffers()[0]!;
  const acc = (type: 'VEC3' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const rubber = doc.createMaterial('pump_hose').setBaseColorFactor([0.02, 0.018, 0.016, 1]).setRoughnessFactor(0.7).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(rubber).setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setIndices(acc('SCALAR', new Uint16Array(idx)));
  doc.getRoot().getDefaultScene()!.addChild(doc.createNode('hose').setMesh(doc.createMesh('hose').addPrimitive(prim)));
}

/** Scanned tyres and rims, thinned, on the axles that still have them. */
async function wheels(io: NodeIO, doc: Document, c: Car, tyre: string, rim: string): Promise<void> {
  const scene = doc.getRoot().getDefaultScene()!;
  await MeshoptSimplifier.ready;
  const load = async (file: string, triangles: number, side: number) => {
    const src = await io.read(file);
    src.setLogger(new Logger(Logger.Verbosity.ERROR));
    const count = src.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
    await src.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: triangles / count, error: 0.02 }));
    for (const t of src.getRoot().listTextures()) t.setImage(new Uint8Array(await sharp(t.getImage()!).resize(side, side, { fit: 'inside' }).png().toBuffer())).setMimeType('image/png').setURI('');
    const before = new Set(doc.getRoot().listScenes());
    mergeDocuments(doc, src);
    const added = doc.getRoot().listScenes().find((s) => !before.has(s))!;
    const mesh = added.listChildren()[0]!.getMesh()!;
    added.listChildren().forEach((n) => n.dispose());
    added.dispose();
    return mesh;
  };
  const [tyreMesh, rimMesh] = [await load(tyre, 520, 512), await load(rim, 700, 256)];
  c.left.forEach((kind, i) => {
    if (!kind) return;
    const x = c.wheels[i < 2 ? 0 : 1]!, z = i % 2 ? -0.74 : 0.74, y = AXLE - 0.0;
    // Front wheels left turned.
    const yaw = (i < 2 ? 0.28 : 0) + (z < 0 ? Math.PI : 0), q: [number, number, number, number] = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    const put = (mesh: typeof tyreMesh, s: V3, lift: number) => scene.addChild(doc.createNode(`wheel_${i}`).setMesh(mesh).setTranslation([x, y + lift, z]).setRotation(q).setScale(s));
    // Both scans have their middle at the origin, which belongs on the axle.
    if (kind === 'tyre') put(tyreMesh, [1.06, 1.06, 1.15], 0);
    put(rimMesh, [0.92, 0.92, 1], 0);
  });
}
