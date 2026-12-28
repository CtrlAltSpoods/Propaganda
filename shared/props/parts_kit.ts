/**
 * Building blocks for the catalogue props.
 *
 * Props are written once, in named materials. Each material has an ink colour
 * for poster maps and a believable colour, roughness and metalness for natural
 * maps, so the same silhouette suits both.
 */
import * as THREE from 'three';
import { INK } from '../palette.ts';
import type { Part, SurfaceKind, Vec3 } from '../types.ts';

export type MaterialKind =
  | 'wood' | 'metal' | 'paint' | 'cloth' | 'leather' | 'paper' | 'stone' | 'ceramic'
  | 'rubber' | 'plant' | 'soil' | 'straw' | 'skin' | 'glass' | 'glow';

interface Material {
  ink: string;
  real: string;
  rough: number;
  metal: number;
  kind: MaterialKind;
}

const m = (kind: MaterialKind, ink: string, real: string, rough: number, metal = 0): Material =>
  ({ kind, ink, real, rough, metal });

const MATERIALS = {
  wood: m('wood', INK.brown, '#76502f', 0.72),
  woodLight: m('wood', INK.tan, '#a57c4f', 0.75),
  woodDark: m('wood', INK.darkBrown, '#432b1c', 0.6),

  steel: m('metal', INK.steel, '#8d9395', 0.42, 1),
  iron: m('metal', INK.charcoal, '#3b3b3d', 0.55, 0.9),
  brass: m('metal', INK.mustard, '#b08d4a', 0.35, 1),

  redPaint: m('paint', INK.red, '#a02c25', 0.45),
  darkRedPaint: m('paint', INK.darkRed, '#6b211d', 0.5),
  orangePaint: m('paint', INK.orange, '#cc6226', 0.6),
  yellowPaint: m('paint', INK.mustard, '#c89a34', 0.5),
  creamPaint: m('paint', INK.cream, '#ded4bc', 0.55),
  greenPaint: m('paint', INK.green, '#3b5a45', 0.5),
  olivePaint: m('paint', INK.olive, '#646a45', 0.5),
  tealPaint: m('paint', INK.teal, '#3a6a68', 0.5),
  navyPaint: m('paint', INK.navy, '#263a4c', 0.5),
  blackPaint: m('paint', INK.black, '#1b1a1b', 0.35),

  clothRed: m('cloth', INK.red, '#8d302b', 0.95),
  clothDarkRed: m('cloth', INK.darkRed, '#66231f', 0.95),
  clothTeal: m('cloth', INK.teal, '#40625f', 0.95),
  clothSky: m('cloth', INK.sky, '#7f9f98', 0.95),
  clothNavy: m('cloth', INK.navy, '#2c3d4f', 0.95),
  clothCream: m('cloth', INK.cream, '#d9ceb4', 0.95),
  clothMustard: m('cloth', INK.mustard, '#b8924a', 0.95),
  burlap: m('cloth', INK.tan, '#a48a60', 1),
  string: m('cloth', INK.darkRed, '#7b4a36', 1),
  leather: m('leather', INK.brown, '#5f3c26', 0.55),
  leatherDark: m('leather', INK.darkBrown, '#38241a', 0.55),

  paper: m('paper', INK.cream, '#e9e2d0', 0.95),
  paperOld: m('paper', INK.paper, '#d2c39e', 0.95),
  inkRed: m('paper', INK.red, '#a8352c', 0.9),
  inkNavy: m('paper', INK.navy, '#2b3f52', 0.9),
  inkBlack: m('paper', INK.charcoal, '#2b2a2a', 0.9),
  inkMustard: m('paper', INK.mustard, '#c79c45', 0.9),

  stone: m('stone', INK.grey, '#99958a', 0.92),
  marble: m('stone', INK.cream, '#dbd7cb', 0.4),
  terracotta: m('ceramic', INK.orange, '#a55c3a', 0.9),
  porcelain: m('ceramic', INK.cream, '#ebe7dd', 0.2),
  glazeTeal: m('ceramic', INK.teal, '#2e6968', 0.22),
  glazeMustard: m('ceramic', INK.mustard, '#bd8f3b', 0.25),
  glazeRed: m('ceramic', INK.red, '#a3342b', 0.3),
  glazeNavy: m('ceramic', INK.navy, '#2a4258', 0.3),
  rubber: m('rubber', INK.charcoal, '#242425', 0.92),
  /** Dark openings and slots. */
  gap: m('rubber', INK.black, '#0e0d0d', 1),

  leaf: m('plant', INK.green, '#3e5e33', 0.8),
  leafLight: m('plant', INK.olive, '#6c7f3d', 0.8),
  soil: m('soil', INK.darkBrown, '#36281e', 1),
  straw: m('straw', INK.mustard, '#c2a358', 1),
  strawDark: m('straw', INK.tan, '#9b7f45', 1),
  turnipTop: m('plant', INK.darkRed, '#7b3d5c', 0.6),
  turnipRoot: m('plant', INK.cream, '#e5ddc9', 0.65),
  petal: m('plant', INK.red, '#b23a36', 0.8),
  pumpkin: m('plant', INK.orange, '#c26a21', 0.6),
  skin: m('skin', INK.tan, '#c4957a', 0.7),

  glass: m('glass', INK.sky, '#a5bab7', 0.08),
  screen: m('paint', INK.navy, '#26302f', 0.12),
  bulb: m('glow', INK.cream, '#ffe3ad', 0.4),
  dial: m('glow', INK.mustard, '#f2bf62', 0.4),
} satisfies Record<string, Material>;

export type Mat = keyof typeof MATERIALS;

/** A part whose look is still a named material. */
export interface Piece extends Omit<Part, 'color' | 'surface'> {
  mat: Mat;
}

/** A part with the extra values a physically based renderer wants. */
export interface NaturalPart extends Part {
  roughness: number;
  metalness: number;
  /** What it is made of, for renderers that add grain, weave and so on. */
  material: MaterialKind;
}

export type Blueprint = () => Piece[];

// ------------------------------------------------------------------ output

/** Multiplies the segments of every round shape while a blueprint runs. */
let detail = 1;

const surfaceOf = (mat: Material): SurfaceKind =>
  mat.kind === 'metal' || mat.kind === 'glass' || mat.kind === 'glow' ? mat.kind : 'matte';

function build(blueprint: Blueprint, level: number): Piece[] {
  detail = level;
  try {
    return blueprint();
  } finally {
    detail = 1;
  }
}

export function posterParts(blueprint: Blueprint): Part[] {
  return build(blueprint, 1).map(({ mat, ...shape }) => {
    const material = MATERIALS[mat];
    return { ...shape, color: material.ink, surface: surfaceOf(material) };
  });
}

export function naturalParts(blueprint: Blueprint): NaturalPart[] {
  return build(blueprint, 2).map(({ mat, ...shape }) => {
    const material = MATERIALS[mat];
    return {
      ...shape, color: material.real, surface: surfaceOf(material),
      roughness: material.rough, metalness: material.metal, material: material.kind,
    };
  });
}

// ------------------------------------------------------------------ shapes
// `base` is the centre of the underside; `centre` is the middle.

/** Rounded so that server and browser hold identical numbers. */
const tidy = (v: number) => Math.round(v * 1e5) / 1e5 + 0;
const tidy3 = (x: number, y: number, z: number): Vec3 => [tidy(x), tidy(y), tidy(z)];

function eulerOf(q: THREE.Quaternion): Vec3 {
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return tidy3(e.x, e.y, e.z);
}

function piece(shape: Part['shape'], mat: Mat, size: Vec3, centre: Vec3, rot?: Vec3, seg?: number): Piece {
  const p: Piece = { shape, mat, size: tidy3(...size), pos: tidy3(...centre) };
  if (rot) p.rot = tidy3(...rot);
  if (seg) p.seg = seg * detail;
  return p;
}

export function box(mat: Mat, size: Vec3, base: Vec3, rot?: Vec3): Piece {
  return piece('box', mat, size, [base[0], base[1] + size[1] / 2, base[2]], rot);
}

/** Upright cylinder; `dz` makes it oval. */
export function cyl(mat: Mat, d: number, h: number, base: Vec3, seg = 12, dz = d): Piece {
  return piece('cylinder', mat, [d, h, dz], [base[0], base[1] + h / 2, base[2]], undefined, seg);
}

/** Cylinder whose flat face looks along +Z. */
export function disc(mat: Mat, dx: number, dy: number, depth: number, centre: Vec3, seg = 12): Piece {
  return piece('cylinder', mat, [dx, depth, dy], centre, [Math.PI / 2, 0, 0], seg);
}

export function cone(mat: Mat, d: number, h: number, base: Vec3, seg = 12, dz = d): Piece {
  return piece('cone', mat, [d, h, dz], [base[0], base[1] + h / 2, base[2]], undefined, seg);
}

/** Cone standing on its point. */
export function coneDown(mat: Mat, d: number, h: number, base: Vec3, seg = 12, dz = d): Piece {
  return piece('cone', mat, [d, h, dz], [base[0], base[1] + h / 2, base[2]], [Math.PI, 0, 0], seg);
}

export function ball(mat: Mat, size: Vec3, centre: Vec3, seg = 10, rot?: Vec3): Piece {
  return piece('sphere', mat, size, centre, rot, seg);
}

/** Ring lying flat, or facing +Z or +X. A flat ring's corners line up with those of `cyl` and `taper`. */
export function ring(mat: Mat, d: number, tube: number, centre: Vec3, facing: 'y' | 'z' | 'x' = 'y', seg = 12): Piece {
  const rot: Vec3 = facing === 'y' ? [0, Math.PI / 2, 0] : facing === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
  return piece('torus', mat, [d, tube, d], centre, rot, seg);
}

/** Straight round bar between two points. */
export function rod(mat: Mat, a: Vec3, b: Vec3, d: number, seg = 6): Piece {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const along = to.clone().sub(from);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  const mid = from.add(to).multiplyScalar(0.5);
  return piece('cylinder', mat, [d, along.length(), d], [mid.x, mid.y, mid.z], eulerOf(q), seg);
}

/** Bent bar through several points. */
export function pipe(mat: Mat, points: Vec3[], d: number, seg = 6): Piece[] {
  return points.slice(1).map((p, i) => rod(mat, points[i]!, p, d, seg));
}

/** Points along a half ellipse from -x to +x, bulging upwards. */
export function arch(width: number, height: number, centre: Vec3, steps = 6): Vec3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / steps);
    return [centre[0] + (Math.cos(a) * width) / 2, centre[1] + Math.sin(a) * height, centre[2]] as Vec3;
  });
}

/**
 * Open-ended tapered tube made of staves: pots, buckets, lampshades, horns.
 * With n = 4 it is square, facing +Z, and the diameters are its diagonals.
 */
export function taper(mat: Mat, dBottom: number, dTop: number, h: number, base: Vec3, n = 12, thick = 0.012): Piece[] {
  // Four or five sides are a deliberate shape, not a coarse circle.
  const count = n > 5 ? n * detail : n;
  const half = Math.PI / count;
  const r0 = (dBottom / 2) * Math.cos(half), r1 = (dTop / 2) * Math.cos(half);
  const tilt = Math.atan2(r1 - r0, h);
  const width = Math.max(dBottom, dTop) * Math.sin(half);
  const r = (r0 + r1) / 2 - (thick / 2) * Math.cos(tilt);
  const y = base[1] + h / 2 + (thick / 2) * Math.sin(tilt);
  return Array.from({ length: count }, (_, i) => {
    const a = (i * 2 + (n > 5 ? 1 : 0)) * half;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, a, 0, 'YXZ'));
    return piece('box', mat, [width, h / Math.cos(tilt), thick],
      [base[0] + Math.sin(a) * r, y, base[2] + Math.cos(a) * r], eulerOf(q));
  });
}

// ------------------------------------------------------------- arrangement

/** Turns a group about its own origin (Euler XYZ), then moves it. */
export function place(pieces: Piece[], offset: Vec3, rot: Vec3 = [0, 0, 0]): Piece[] {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'XYZ'));
  return pieces.map((p) => {
    const pos = new THREE.Vector3(...p.pos).applyQuaternion(turn);
    const own = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]), 'XYZ'));
    return {
      ...p,
      pos: tidy3(pos.x + offset[0], pos.y + offset[1], pos.z + offset[2]),
      rot: eulerOf(turn.clone().multiply(own)),
    };
  });
}

/** Runs `make` for the left (-1) and right (+1) side. */
export function sides(make: (s: 1 | -1) => Piece | Piece[]): Piece[] {
  return [make(-1), make(1)].flat();
}

/** Runs `make` for each corner. */
export function corners(make: (sx: 1 | -1, sz: 1 | -1) => Piece | Piece[]): Piece[] {
  return sides((sx) => sides((sz) => make(sx, sz)));
}

/** Runs `make` for i = 0 .. n-1. */
export function times(n: number, make: (i: number) => Piece | Piece[]): Piece[] {
  return Array.from({ length: n }, (_, i) => make(i)).flat();
}

/** Runs `make` for n headings evenly spaced around the Y axis. */
export function around(n: number, make: (sin: number, cos: number, angle: number, i: number) => Piece | Piece[], start = 0): Piece[] {
  return times(n, (i) => {
    const a = start + (i / n) * Math.PI * 2;
    return make(Math.sin(a), Math.cos(a), a, i);
  });
}

/** A leaf growing from `root` towards `heading`, leaning out by `lean` from upright. */
export function blade(mat: Mat, root: Vec3, heading: number, lean: number, length: number, width: number): Piece {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, heading, 0, 'YXZ'));
  const mid = new THREE.Vector3(0, length / 2, 0).applyQuaternion(q);
  return piece('sphere', mat, [width, length, width * 0.28],
    [root[0] + mid.x, root[1] + mid.y, root[2] + mid.z], eulerOf(q), 6);
}
