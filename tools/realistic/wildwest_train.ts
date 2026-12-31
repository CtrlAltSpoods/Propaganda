/**
 * The evening train at Mercy Junction: a small wood-burning engine with its
 * tender, a passenger coach and a boxcar that can both be walked through, and
 * the line they stand on. Everything is built here, to no particular maker's
 * drawing. The engine heads west, into the sun.
 */
import { Matrix4 } from 'three';
import type { V3 } from './kit.ts';
import { type Mesher } from './park_mesh.ts';
import type { Town } from './wildwest_build.ts';
import type { Carpenter, Skin } from './wildwest_kit.ts';

/** The middle of the line, and how high the cars' floors are. */
export const TRACK_Z = 19.9, CAR_FLOOR = 0.95;
const TAU = Math.PI * 2, RAIL = 0.16;
const BLACK: V3 = [0.75, 0.75, 0.75], RED: V3 = [0.42, 0.17, 0.13], GREEN: V3 = [0.2, 0.33, 0.25], GOLD: V3 = [0.78, 0.58, 0.24], OXIDE: V3 = [0.6, 0.27, 0.19];

export function train(p: Mesher, k: Carpenter, town: Town, light: { lantern: (x: number, y: number, z: number, i: number, r: number) => void }): void {
  const Z = TRACK_Z;

  /** A wheel in the plane of the train's side: tread, flange, spokes and a boss. */
  const driver = (x: number, side: number, r: number, spokes: number, colour: V3, weight = 0): void => k.facing(x, RAIL + r, Z + side * 0.72, () => {
    p.lathe('rust', [[r - 0.09, -0.06], [r, -0.06], [r, 0.06], [r - 0.09, 0.06], [r - 0.09, -0.06]], 30, { hard: true, c: [0.6, 0.55, 0.52] });
    p.lathe('rust', [[r, -side * 0.06 - 0.012], [r + 0.03, -side * 0.06 - 0.012], [r + 0.03, -side * 0.06 + 0.012], [r, -side * 0.06 + 0.012]], 30, { hard: true, c: [0.7, 0.65, 0.6] });
    p.lathe('iron', [[0, -0.1], [r * 0.2, -0.1], [r * 0.2, 0.1], [0, 0.1]], 14, { hard: true, c: colour });
    for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU; p.beam('iron', [Math.sin(a) * r * 0.16, 0, Math.cos(a) * r * 0.16], [Math.sin(a) * (r - 0.08), 0, Math.cos(a) * (r - 0.08)], 0.05, 0.07, { c: colour, up: [0, 1, 0], ends: false }); }
    if (weight) p.lathe('iron', [[r * 0.62, -0.05], [r - 0.08, -0.05], [r - 0.08, 0.05], [r * 0.62, 0.05]], 8, { from: weight - 0.7, to: weight + 0.7, c: colour, hard: true, both: true });
  });
  const disc = (x: number, side: number, r: number): void => k.facing(x, RAIL + r, Z + side * 0.72, () => {
    p.lathe('rust', [[0, -0.07], [r * 0.35, -0.07], [r * 0.4, -0.03], [r * 0.82, -0.03], [r * 0.86, -0.06], [r, -0.06], [r, 0.06], [r * 0.86, 0.06], [r * 0.82, 0.03], [r * 0.4, 0.03], [r * 0.35, 0.09], [0, 0.09]], 20, { c: [0.62, 0.56, 0.52] });
  });

  p.inZone('line', () => {
    // Ballast, sleepers and rails, running on past the edge both ways.
    for (let x = -96; x < 96; x += 6) p.sheet('ballast', 6, 8, (u, v) => { const s = (v - 0.5) * 2, n = 0.03 * Math.sin((x + u * 6) * 5.3 + s * 9); return [x + u * 6, Math.max(-0.05, 0.075 * (1 - Math.max(0, Math.abs(s) - 0.72) * 4.4)) + n * (1 - Math.abs(s)), Z - s * 1.75]; }, { c: [0.82, 0.72, 0.6] });
    for (let x = -60; x < 60; x += 0.62) p.at(x, 0, Z + p.random(-0.05, 0.05), p.random(-0.03, 0.03), () => p.box('timber', [-0.12, -0.02, -1.2], [0.12, 0.1 + p.rng() * 0.015, 1.2], { c: [0.5, 0.42, 0.35], cut: 3, skip: '-y' }));
    for (const s of [-1, 1]) { const z = Z + s * 0.72; for (let x = -96; x < 96; x += 8) { p.box('rust', [x, 0.09, z - 0.035], [x + 7.99, 0.125, z + 0.035], { c: [0.6, 0.5, 0.45], grain: 0, cut: 9, skip: '-y-x+x' }); p.box('rust', [x, 0.12, z - 0.022], [x + 7.99, RAIL, z + 0.022], { c: [0.95, 0.9, 0.86], grain: 0, cut: 9, skip: '-y-x+x' }); } }
  });

  // ---------------------------------------------------------------- the engine
  p.inZone('engine', () => {
    const front = -21.2, y = 1.95, R = 0.62;
    // Boiler, bands, smokebox and firebox.
    k.lying(-19.9, y, Z, () => {
      p.lathe('iron', [[R + 0.03, 0], [R + 0.03, 1.05]], 28, { c: [0.55, 0.55, 0.55] });
      p.lathe('iron', [[R, 1.05], [R, 5.4]], 28, { c: GREEN });
      p.lathe('iron', [[0, -0.02], [R * 0.75, -0.02], [R + 0.04, 0.02], [R + 0.04, 0.1]], 28, { c: [0.55, 0.55, 0.55] });
      p.lathe('iron', [[0, -0.09], [0.28, -0.075], [R * 0.72, -0.02]], 24, { c: [0.62, 0.62, 0.62] });
      p.lathe('brass', [[0, -0.14], [0.05, -0.14], [0.06, -0.08]], 10);
      for (const d of [1.05, 2.1, 3.2, 4.3]) p.lathe('brass', [[R + 0.004, d - 0.03], [R + 0.014, d - 0.03], [R + 0.014, d + 0.03], [R + 0.004, d + 0.03]], 28, { hard: true });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; p.at(Math.sin(a) * R * 0.86, -0.03, Math.cos(a) * R * 0.86, 0, () => p.lathe('iron', [[0, -0.03], [0.025, -0.03], [0.025, 0.02]], 6, { c: BLACK })); }
    });
    p.box('iron', [-15.6, 0.95, Z - 0.6], [-14.1, 2.2, Z + 0.6], { c: [0.5, 0.5, 0.5] });
    // The stack: a straight pipe that opens into a wide funnel, to catch sparks.
    p.at(-19.35, 0, Z, 0, () => p.lathe('iron', [[0.34, 2.45], [0.24, 2.62], [0.2, 2.75], [0.21, 3.2], [0.52, 3.85], [0.55, 3.95], [0.5, 4.05], [0.36, 4.18], [0.34, 4.18], [0.3, 4]], 26, { c: [0.6, 0.6, 0.6] }));
    // Sand dome, steam dome and bell.
    p.at(-17.9, 0, Z, 0, () => { p.lathe('iron', [[0.36, 2.42], [0.26, 2.6], [0.25, 2.92], [0.2, 3.05], [0, 3.1]], 20, { c: GREEN }); p.lathe('brass', [[0.27, 2.62], [0.285, 2.65], [0.27, 2.68]], 20); });
    p.at(-15.9, 0, Z, 0, () => p.lathe('brass', [[0.42, 2.4], [0.3, 2.6], [0.29, 3], [0.24, 3.16], [0.12, 3.26], [0, 3.28]], 22));
    p.at(-16.9, 0, Z, 0, () => {
      for (const s of [-1, 1]) p.tube('iron', [[0, 2.5, s * 0.2], [0, 2.95, s * 0.22], [0, 3.06, s * 0.14]], 0.022, 6, { c: BLACK });
      p.lathe('brass', [[0.17, 2.72], [0.15, 2.76], [0.11, 2.86], [0.1, 2.98], [0.05, 3.05], [0, 3.06]], 16, { both: true });
    });
    // The lamp: a big box with a lens, already lit.
    p.box('iron', [-20.35, 2.72, Z - 0.3], [-19.85, 3.28, Z + 0.3], { c: RED });
    p.box('brass', [-20.4, 3.28, Z - 0.34], [-19.8, 3.33, Z + 0.34]);
    p.beam('iron', [-20.1, 2.5, Z], [-20.1, 2.72, Z], 0.4, 0.1, { c: BLACK, up: [1, 0, 0] });
    k.lying(-20.36, 3, Z, () => { p.lathe('brass', [[0.2, 0], [0.25, -0.05], [0.25, -0.1], [0.21, -0.1]], 20, { hard: true }); p.lathe('glow', [[0, -0.045], [0.2, -0.04]], 18, { c: [1, 0.8, 0.5] }); });
    town.lamps.push({ pos: [-21.6, 2.8, Z], color: [1, 0.8, 0.55], intensity: 8, range: 10, flicker: 0.05 });
    // Frame, running boards, cylinders and rods.
    for (const s of [-1, 1]) {
      const z = Z + s * 0.5, o = Z + s * 0.98;
      p.box('iron', [front + 0.3, 0.88, Math.min(z, z + s * 0.12)], [-11.4, 1.12, Math.max(z, z + s * 0.12)], { c: RED, grain: 0 });
      p.box('timber', [-19.2, 1.62, Math.min(Z + s * 0.62, Z + s * 1.12)], [-13.4, 1.68, Math.max(Z + s * 0.62, Z + s * 1.12)], { c: [0.6, 0.45, 0.35], grain: 0 });
      p.beam('brass', [-19.2, 1.65, Z + s * 1.13], [-13.4, 1.65, Z + s * 1.13], 0.02, 0.07, { up: [0, 1, 0] });
      k.lying(-20, 0.98, o, () => { p.lathe('iron', [[0, 0], [0.27, 0], [0.29, 0.06], [0.24, 0.1], [0.24, 0.92], [0.29, 0.96], [0.27, 1.02], [0, 1.02]], 20, { c: GREEN }); for (const d of [0.08, 0.94]) p.lathe('brass', [[0.292, d - 0.02], [0.3, d - 0.02], [0.3, d + 0.02], [0.292, d + 0.02]], 20, { hard: true }); });
      p.box('iron', [-19.95, 1.22, Math.min(Z + s * 0.72, Z + s * 1.14)], [-19.05, 1.55, Math.max(Z + s * 0.72, Z + s * 1.14)], { c: GREEN });
      driver(-16.1, s, 0.78, 14, RED, 0.5);
      driver(-14.1, s, 0.78, 14, RED, 0.5);
      for (const x of [-20.2, -18.6]) driver(x, s, 0.42, 9, RED);
      const pin = (x: number): V3 => [x + 0.26, 0.76, Z + s * 0.9];
      p.beam('iron', pin(-16.1), pin(-14.1), 0.035, 0.1, { c: [1, 1, 1], up: [0, 1, 0] });
      p.beam('iron', [-17.9, 0.98, Z + s * 0.98], [-15.84, 0.76, Z + s * 0.98], 0.035, 0.1, { c: [1, 1, 1], up: [0, 1, 0] });
      p.beam('iron', [-19, 0.98, o], [-17.8, 0.98, o], 0.05, 0.05, { c: [1, 1, 1] });
      for (const h of [0.86, 1.1]) p.beam('iron', [-19, h, o], [-17.3, h, o], 0.05, 0.05, { c: [1, 1, 1] });
      for (const x of [-16.1, -14.1]) k.facing(x + 0.26, 0.76, Z + s * 0.95, () => p.lathe('iron', [[0, -0.06], [0.065, -0.06], [0.065, 0.06], [0, 0.06]], 10, { hard: true, c: [1, 1, 1] }));
      // Splashers over the wheels, and the handrail along the boiler.
      for (const x of [-16.1, -14.1]) p.sheet('iron', 10, 1, (u, v) => { const a = (u - 0.5) * 2.3 * -s; return [x + Math.sin(a) * 0.86, 0.94 + Math.cos(a) * 0.86, Z + s * (0.62 + v * 0.26)]; }, { both: true, c: RED });
      p.tube('brass', [[-19.6, 2.3, Z + s * 0.68], [-17, 2.3, Z + s * 0.68], [-14.1, 2.3, Z + s * 0.68]], 0.016, 6);
    }
    // Pilot beam and cowcatcher.
    p.box('iron', [front + 0.1, 0.78, Z - 1.1], [front + 0.36, 1.1, Z + 1.1], { c: RED, grain: 2 });
    for (let i = -7; i <= 7; i++) { const s = i / 7, reach = 1 - Math.abs(s) * 0.86; p.beam('iron', [front + 0.12, 0.86, Z + s * 1.05], [front + 0.05 - reach * 0.95, 0.2, Z + s * 0.92], 0.05, 0.07, { c: RED }); }
    for (const s of [-1, 1]) p.beam('iron', [front + 0.05 - 0.95, 0.2, Z], [front - 0.08, 0.2, Z + s * 0.98], 0.08, 0.08, { c: RED });
    // Cab.
    const x0 = -13.9, x1 = -11.9, W = 1.22, floor = 1.12, top = 3.25, wood = GREEN;
    p.box('timber', [x0, floor - 0.08, Z - W], [x1 + 0.3, floor, Z + W], { c: [0.5, 0.4, 0.32], grain: 0 });
    for (const s of [-1, 1]) {
      const z0 = Math.min(Z + s * W, Z + s * (W - 0.06)), z1 = z0 + 0.06;
      p.box('paint', [x0, floor, z0], [x1, 2.05, z1], { c: wood });
      p.box('paint', [x0, 2.75, z0], [x1, top, z1], { c: wood });
      for (const x of [x0, -12.95, x1 - 0.12]) p.box('paint', [x, 2.05, z0], [x + 0.12, 2.75, z1], { c: wood });
      p.box('paint', [x0 - 0.02, 2.0, Math.min(z0, z0 + s * 0.05)], [x1 + 0.02, 2.06, Math.max(z1, z1 + s * 0.05)], { c: GOLD });
    }
    p.box('paint', [x0, floor, Z - W], [x0 + 0.06, 2.2, Z + W], { c: wood });
    p.box('paint', [x0, 2.8, Z - W], [x0 + 0.06, top, Z + W], { c: wood });
    p.sheet('iron', 12, 3, (u, v) => { const a = (0.5 - u) * 1.9; return [x0 - 0.25 + v * (x1 - x0 + 0.75), top - 0.72 + Math.cos(a) * 1.06, Z + Math.sin(a) * 1.72]; }, { both: true, c: [0.6, 0.55, 0.52] });
    k.lying(-13.8, y, Z, () => p.lathe('iron', [[0.66, 0], [0, 0.03]], 24, { both: true, c: BLACK }));
    for (const [dy, dz] of [[0.2, -0.2], [0.2, 0.2], [-0.05, 0]] as const) k.lying(-13.74, y + dy, Z + dz, () => p.lathe('brass', [[0.08, 0], [0.08, 0.04], [0, 0.05]], 12));
    p.box('glow', [-13.76, 1.3, Z - 0.16], [-13.74, 1.5, Z + 0.16], { c: [1, 0.42, 0.14] });
    town.lamps.push({ pos: [-13.1, 1.75, Z], color: [1, 0.5, 0.2], intensity: 8, range: 6, flicker: 0.35 });
    // The engine is one solid thing; its cab, open at the back, can be climbed into from the tender's side.
    p.solid([front - 0.1, 0, Z - 1.05], [-13.9, 1.68, Z + 1.05]);
    p.solid([-19.95, 1.6, Z - 0.66], [-13.85, 2.6, Z + 0.66]);
    p.at(-19.35, 0, Z, 0, () => p.solidRound(0.5, 2.5, 4.15, 10));
    p.solid([-20.4, 2.5, Z - 0.35], [-19.8, 3.33, Z + 0.35]);
    p.solid([-18.3, 2.5, Z - 0.4], [-15.5, 3.2, Z + 0.4]);
    p.solid([-13.95, 0, Z - 1.25], [-11.3, 3.35, Z + 1.25]);
    p.solid([front - 0.95, 0, Z - 0.6], [front, 0.8, Z + 0.6]);
  });

  // ---------------------------------------------------------------- the tender
  p.inZone('tender', () => {
    const x0 = -11.2, x1 = -6.7, W = 1.2;
    p.box('iron', [x0, 0.82, Z - W], [x1, 1.02, Z + W], { c: RED, grain: 0 });
    for (const s of [-1, 1]) {
      const z0 = s > 0 ? Z + W - 0.05 : Z - W;
      p.box('iron', [x0 + 0.1, 1.02, z0], [x1, 2.05, z0 + 0.05], { c: GREEN });
      p.sheet('iron', 8, 3, (u, v) => { const a = v * 1.2; return [s > 0 ? x0 + 0.1 + u * (x1 - x0 - 0.1) : x1 - u * (x1 - x0 - 0.1), 2.05 + Math.sin(a) * 0.2, Z + s * (W + (1 - Math.cos(a)) * 0.2)]; }, { both: true, c: GREEN });
      for (const y of [1.12, 1.95]) p.beam('brass', [x0 + 0.2, y, Z + s * (W + 0.005)], [x1 - 0.1, y, Z + s * (W + 0.005)], 0.012, 0.03, { up: [0, 1, 0] });
      for (const x of [x0 + 0.75, x0 + 1.75, x1 - 1.6, x1 - 0.6]) disc(x, s, 0.4);
      for (const x of [x0 + 1.25, x1 - 1.1]) { p.beam('iron', [x - 0.75, 0.62, Z + s * 0.86], [x + 0.75, 0.62, Z + s * 0.86], 0.06, 0.12, { c: BLACK }); p.box('iron', [x - 0.16, 0.44, Z + s * 0.86 - 0.05], [x + 0.16, 0.82, Z + s * 0.86 + 0.05], { c: BLACK }); }
    }
    p.box('iron', [x1 - 0.05, 1.02, Z - W], [x1, 2.05, Z + W], { c: GREEN });
    p.box('iron', [x0 + 1.4, 1.02, Z - W + 0.05], [x1 - 0.05, 1.5, Z + W - 0.05], { c: BLACK });
    // Split logs for the fire.
    for (let row = 0; row < 5; row++) for (let i = 0; i < 12 - (row > 2 ? row : 0); i++) {
      const x = x0 + 0.45 + (i + (row % 2) / 2) * 0.33, y = 1.32 + row * 0.19, r = p.random(0.085, 0.11);
      for (const [z, l] of [[Z - 0.56, 0.52], [Z + 0.56, 0.52]] as const) p.at(x, y + p.random(-0.02, 0.02), z, p.random(-0.09, 0.09), () => k.facing(0, 0, 0, () => { p.lathe('bark', [[r, -l], [r, l]], 6); for (const e of [-1, 1]) p.lathe('timber', e > 0 ? [[r, l], [0, l + 0.002]] : [[0, -l - 0.002], [r, -l]], 6, { c: [1, 0.8, 0.58] }); }));
    }
    p.solid([x0, 0, Z - W - 0.05], [x1 + 0.02, 2.3, Z + W + 0.05]);
  });

  /** The underside both cars share: sills, trucks, couplers. */
  const under = (x0: number, x1: number, W: number, colour: V3): void => {
    p.box('timber', [x0, 0.72, Z - W], [x1, CAR_FLOOR - 0.05, Z + W], { c: [colour[0] * 0.8, colour[1] * 0.8, colour[2] * 0.8], grain: 0 });
    for (const x of [x0 + 1.5, x1 - 1.5]) for (const s of [-1, 1]) {
      for (const d of [-0.62, 0.62]) { disc(x + d, s, 0.36); p.box('iron', [x + d - 0.1, 0.4, Z + s * 0.86 - 0.06], [x + d + 0.1, 0.68, Z + s * 0.86 + 0.06], { c: BLACK }); }
      p.beam('iron', [x - 0.95, 0.6, Z + s * 0.86], [x + 0.95, 0.6, Z + s * 0.86], 0.06, 0.12, { c: BLACK });
    }
    for (const s of [-1, 1]) { p.tube('iron', [[x0 + 2.6, 0.72, Z + s * 0.6], [x0 + 3.6, 0.42, Z + s * 0.6], [x1 - 3.6, 0.42, Z + s * 0.6], [x1 - 2.6, 0.72, Z + s * 0.6]], 0.02, 5, { c: BLACK }); }
    for (const [x, d] of [[x0, -1], [x1, 1]] as const) p.box('iron', [Math.min(x, x + d * 0.5), 0.72, Z - 0.09], [Math.max(x, x + d * 0.5), 0.88, Z + 0.09], { c: BLACK });
    p.solid([x0, -0.12, Z - W], [x1, CAR_FLOOR, Z + W]);
    p.solid([x0 - 0.45, 0.7, Z - 0.1], [x1 + 0.45, 0.88, Z + 0.1]);
  };

  // ----------------------------------------------------------------- the coach
  p.inZone('cars', () => {
    // An open porch at each end, the saloon between them.
    const e0 = -6, e1 = 7.3, x0 = -4.95, x1 = 6.25, W = 1.38, F = CAR_FLOOR, top = 3.25, out: Skin = { mat: 'clap', c: RED }, inside: Skin = { mat: 'panel', c: [0.95, 0.72, 0.52] };
    under(e0, e1, W, RED);
    p.box('floor', [e0, F - 0.05, Z - W], [e1, F, Z + W], { c: [0.62, 0.5, 0.4], grain: 0 });
    const windows = Array.from({ length: 9 }, (_, i) => { const m = x0 + 0.95 + i * 1.165; return { a: m - 0.33, b: m + 0.33, y0: 1.85, y1: 2.72, kind: 'window' as const, panes: 1 }; });
    for (const s of [-1, 1] as const) k.wall({ ax: 0, at: Z + s * (W - 0.05), a: x0, b: x1, y0: F, y1: top, t: 0.1, face: s, out, in: inside, trim: [0.62, 0.46, 0.32], holes: windows });
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) {
      k.wall({ ax: 2, at: x, a: Z - W + 0.1, b: Z + W - 0.1, y0: F, y1: top, t: 0.1, face: f, out, in: inside, trim: [0.62, 0.46, 0.32], holes: [{ a: Z - 0.72, b: Z + 0.72, y0: F, y1: F + 2.12 }] });
      town.doorways.push({ name: 'coach end', pos: [x, F, Z], width: 1.44, height: 2.12 });
    }
    // The name along the side, drawn as gold lines, and the raised roof.
    for (const s of [-1, 1]) { for (const y of [1.2, 1.62]) p.beam('brass', [x0 + 0.2, y, Z + s * (W + 0.004)], [x1 - 0.2, y, Z + s * (W + 0.004)], 0.008, 0.02, { up: [0, 1, 0] }); }
    const roof = (w: number, low: number, high: number, c: V3, a0 = e0 - 0.1, a1 = e1 + 0.1) => p.sheet('iron', 14, 6, (u, v) => { const s = (0.5 - u) * 2; return [a0 + v * (a1 - a0), low + (high - low) * Math.sqrt(Math.max(0, 1 - s * s * 0.94)), Z + s * w]; }, { both: true, c });
    roof(W + 0.14, top - 0.12, top + 0.3, [0.7, 0.62, 0.56]);
    for (const s of [-1, 1]) p.box('paint', [x0 + 0.4, top + 0.2, Z + s * 0.62 - 0.03], [x1 - 0.4, top + 0.52, Z + s * 0.62 + 0.03], { c: RED });
    roof(0.76, top + 0.48, top + 0.66, [0.7, 0.62, 0.56], x0 + 0.2, x1 - 0.2);
    p.box('paint', [x0, top - 0.03, Z - W + 0.1], [x1, top, Z + W - 0.1], { c: [0.82, 0.74, 0.56], grain: 0 });
    p.solid([e0, top, Z - W - 0.1], [e1, top + 0.4, Z + W + 0.1]);
    // Porches: rails, brake wheel, and iron steps down each side.
    for (const [x, f] of [[e0, -1], [e1, 1]] as const) {
      k.rail([x - f * 0.05, F, Z - 0.72], [x - f * 0.05, F, Z + 0.72], { mat: 'iron', c: BLACK }, { gap: 0.13, h: 0.95 });
      for (const s of [-1, 1]) p.beam('iron', [x - f * 0.06, F, Z + s * (W - 0.05)], [x - f * 0.06, top, Z + s * (W - 0.05)], 0.05, 0.05, { c: BLACK });
      p.at(x - f * 0.12, F + 1.1, Z + 0.6, 0, () => { p.tube('iron', Array.from({ length: 14 }, (_, i): V3 => [Math.sin((i / 14) * TAU) * 0.17, 0, Math.cos((i / 14) * TAU) * 0.17]), 0.014, 5, { closed: true, c: BLACK }); p.tube('iron', [[0, 0, 0], [0, -1.1, 0]], 0.014, 5, { c: BLACK }); p.beam('iron', [-0.17, 0, 0], [0.17, 0, 0], 0.02, 0.02, { c: BLACK }); });
      const mid = x - f * 0.55, lone = f < 0;
      for (const s of [-1, 1]) {
        // The platform is level with the porch on its side of the east end, so steps are only wanted elsewhere.
        if (!lone && s < 0) continue;
        [0.32, 0.64].forEach((h, i) => { const z0 = Z + s * (W + 0.62 - i * 0.31), z1 = z0 - s * 0.34; p.box('iron', [mid - 0.42, h - 0.04, Math.min(z0, z1)], [mid + 0.42, h, Math.max(z0, z1)], { c: BLACK }); p.solid([mid - 0.45, -0.1, Math.min(z0, z1)], [mid + 0.45, h, Math.max(z0, z1)]); });
        for (const d of [-0.45, 0.45]) p.beam('iron', [mid + d, 0.28, Z + s * (W + 0.62)], [mid + d, F, Z + s * W], 0.03, 0.14, { c: BLACK });
      }
    }
    // Seats of red plush on both sides of the aisle, and a stove at the end.
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
      if (i === 7 && s > 0) continue;
      const x = x0 + 0.85 + i * 1.22, z0 = s > 0 ? Z + 0.56 : Z - W + 0.12, z1 = s > 0 ? Z + W - 0.12 : Z - 0.56;
      p.box('velvet', [x, F + 0.3, z0], [x + 0.46, F + 0.46, z1], { c: [0.85, 0.62, 0.6], grain: 2 });
      p.box('panel', [x + 0.02, F, z0 + 0.03], [x + 0.44, F + 0.3, z1 - 0.03], { c: [0.8, 0.6, 0.45] });
      p.within(new Matrix4().makeRotationZ(-0.1).setPosition(x + 0.46, F + 0.4, 0), () => { p.box('velvet', [-0.03, 0, z0], [0.07, 0.62, z1], { c: [0.85, 0.62, 0.6], grain: 1 }); p.box('panel', [-0.04, 0.62, z0 - 0.02], [0.09, 0.7, z1 + 0.02], { c: [0.8, 0.6, 0.45], grain: 2 }); });
      p.solid([x, F, z0], [x + 0.46, F + 0.46, z1]);
      p.solid([x + 0.42, F, z0], [x + 0.58, F + 1.1, z1]);
    }
    p.at(x1 - 0.55, F, Z + 0.98, 0, () => { p.lathe('iron', [[0.2, 0], [0.2, 0.06], [0.16, 0.1], [0.2, 0.3], [0.2, 0.62], [0.13, 0.74], [0.05, 0.78], [0.05, 2.3]], 14, { c: BLACK }); p.solidRound(0.24, 0, 2.3, 8); });
    for (const x of [-2.4, 3.6]) light.lantern(x, 2.86, Z, 9, 7);
  });

  // ---------------------------------------------------------------- the boxcar
  p.inZone('cars', () => {
    const x0 = 8.1, x1 = 16.5, W = 1.38, F = CAR_FLOOR, top = 3.35, out: Skin = { mat: 'barn', c: OXIDE }, inside: Skin = { mat: 'barn', c: [0.95, 0.82, 0.66] };
    under(x0, x1, W, OXIDE);
    p.box('deck', [x0, F - 0.05, Z - W], [x1, F, Z + W], { c: [0.8, 0.7, 0.58], grain: 2 });
    for (const s of [-1, 1] as const) {
      k.wall({ ax: 0, at: Z + s * (W - 0.05), a: x0, b: x1, y0: F, y1: top, t: 0.1, face: s, out, in: inside, trim: OXIDE, holes: [{ a: 11.2, b: 13.2, y0: F, y1: F + 2.25 }] });
      town.doorways.push({ name: 'boxcar door', pos: [12.2, F, Z + s * W], width: 2, height: 2.25 });
      // The sliding door, pushed right back on its rail.
      const z = Z + s * (W + 0.07);
      p.box('barn', [13.3, F + 0.04, z - 0.03], [15.4, F + 2.3, z + 0.03], { c: OXIDE, grain: 1 });
      p.beam('iron', [10.9, F + 2.33, z], [15.5, F + 2.33, z], 0.05, 0.06, { c: BLACK });
      for (const [a, b] of [[[13.34, F + 0.1], [15.36, F + 2.24]], [[15.36, F + 0.1], [13.34, F + 2.24]]] as const) p.beam('paint', [a[0], a[1], z + s * 0.045], [b[0], b[1], z + s * 0.045], 0.03, 0.12, { c: OXIDE, up: [0, 0, 1] });
      p.solid([13.3, F, z - 0.04], [15.4, F + 2.3, z + 0.04]);
      for (const x of [x0 + 0.05, x1 - 0.05]) p.beam('iron', [x, F - 0.1, Z + s * (W + 0.01)], [x, top, Z + s * (W + 0.01)], 0.1, 0.03, { c: BLACK, up: [0, 0, 1] });
    }
    for (const [x, f] of [[x0 + 0.05, -1], [x1 - 0.05, 1]] as const) {
      k.wall({ ax: 2, at: x, a: Z - W + 0.1, b: Z + W - 0.1, y0: F, y1: top, t: 0.1, face: f, out, in: inside });
      for (let i = 0; i < 6; i++) p.tube('iron', [[x + f * 0.05, F + 0.25 + i * 0.42, Z + 0.6], [x + f * 0.13, F + 0.25 + i * 0.42, Z + 0.64], [x + f * 0.13, F + 0.25 + i * 0.42, Z + 1.06], [x + f * 0.05, F + 0.25 + i * 0.42, Z + 1.1]], 0.012, 4, { c: BLACK });
    }
    p.sheet('iron', 10, 6, (u, v) => { const s = (0.5 - u) * 2; return [x0 - 0.12 + v * (x1 - x0 + 0.24), top - 0.04 + 0.36 * (1 - Math.abs(s)), Z + s * (W + 0.12)]; }, { both: true, c: [0.72, 0.56, 0.48] });
    p.box('barn', [x0, top - 0.03, Z - W], [x1, top, Z + W], { c: [0.95, 0.82, 0.66], grain: 0 });
    for (const [x, f] of [[x0, -1], [x1, 1]] as const) p.quad('barn', [x, top, Z + f * W], [x, top, Z - f * W], [x, top + 0.33, Z], [x, top + 0.33, Z], { both: true, c: OXIDE });
    p.box('deck', [x0 - 0.1, top + 0.36, Z - 0.22], [x1 + 0.1, top + 0.4, Z + 0.22], { c: [0.8, 0.72, 0.62], grain: 0 });
    p.solid([x0 - 0.1, top - 0.02, Z - W - 0.1], [x1 + 0.1, top + 0.38, Z + W + 0.1]);
    // A loading ramp on the far side.
    k.roof('deck', [[11.35, 0.02, Z + W + 2.05], [13.05, 0.02, Z + W + 2.05], [13.05, F, Z + W], [11.35, F, Z + W]], { t: 0.1, c: [0.85, 0.76, 0.64], solid: false });
    p.prism([[11.35, -0.1, Z + W + 2.05], [13.05, -0.1, Z + W + 2.05], [13.05, -0.1, Z + W], [11.35, -0.1, Z + W]], [[11.35, 0.02, Z + W + 2.05], [13.05, 0.02, Z + W + 2.05], [13.05, F, Z + W], [11.35, F, Z + W]]);
    // And a plank from the platform.
    k.roof('deck', [[11.3, F, Z - W], [11.3, 0.6, 17.6], [13.1, 0.6, 17.6], [13.1, F, Z - W]], { t: 0.05, c: [0.85, 0.76, 0.64] });
    k.roof('deck', [[5.95, F, Z - W], [5.95, 0.6, 17.6], [7.2, 0.6, 17.6], [7.2, F, Z - W]], { t: 0.05, c: [0.85, 0.76, 0.64] });
    light.lantern(12.2, 2.95, Z, 10, 7);
  });
}
