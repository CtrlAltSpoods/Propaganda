/**
 * What has grown over the park. Scanned plants run to millions of triangles,
 * far too many for a phone, so these are built from flat leaves cut out of the
 * scans' own pictures: ivy and nettles, sprigs on branches, ferns, grass. Each
 * kind is one small model drawn many times over.
 */
import type { Document, Material, Scene } from '@gltf-transform/core';
import { EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { createRng } from '../../shared/rng.ts';
import type { V3 } from './kit.ts';

export type LeafPicture = 'bough' | 'cover' | 'nettle' | 'grassy' | 'fern' | 'dock' | 'bark';
type Rect = [number, number, number, number];

interface Shape { mat: LeafPicture; pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }

/** Leaves in the pictures: left, top, right, bottom, 0 to 1, stalk at the bottom unless noted. */
export const NETTLES: { r: Rect; turn: number }[] = [
  // `turn` is the way the leaf's tip points in the picture, in quarter turns from up.
  { r: [0.02, 0.05, 0.19, 0.23], turn: 1 }, { r: [0.33, 0.14, 0.56, 0.35], turn: 1 }, { r: [0.02, 0.31, 0.22, 0.47], turn: 1 },
  { r: [0.01, 0.56, 0.2, 0.72], turn: 1 }, { r: [0.37, 0.62, 0.59, 0.86], turn: 0 }, { r: [0.02, 0.74, 0.19, 0.88], turn: 1 }, { r: [0.5, 0.37, 0.66, 0.56], turn: 3 },
];
export const SPRIG: Rect = [0.545, 0.03, 0.845, 0.665];
const TUFTS: Rect[] = [[0.195, 0.745, 0.48, 0.885], [0.59, 0.755, 0.82, 0.87], [0.23, 0.88, 0.5, 0.995], [0.57, 0.88, 0.79, 0.995], [0.02, 0.88, 0.2, 0.99]];
const FRONDS: Rect[] = [[0.08, 0.1, 0.25, 0.95], [0.31, 0.01, 0.46, 0.77], [0.71, 0.1, 0.87, 0.93]];
const DOCKS: { r: Rect; turn: number }[] = [{ r: [0.22, 0.01, 0.7, 0.3], turn: 3 }, { r: [0.14, 0.48, 0.69, 0.79], turn: 3 }, { r: [0.34, 0.75, 0.92, 1], turn: 3 }, { r: [0.02, 0.1, 0.25, 0.58], turn: 0 }];
/** In the two pictures put together for the park: boughs in leaf, patches of ivy, dry grass. */
const BOUGHS: Rect[] = [[0, 0, 0.5, 1], [0.5, 0, 1, 1]], IVIES: Rect[] = [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5]], HAY: Rect = [0, 0.5, 1, 0.995];

class Plant {
  readonly shapes = new Map<LeafPicture, Shape>();
  readonly rng: () => number;
  constructor(seed: number) { this.rng = createRng(seed); }
  rand(a: number, b: number): number { return a + this.rng() * (b - a); }
  shape(mat: LeafPicture): Shape {
    let s = this.shapes.get(mat);
    if (!s) this.shapes.set(mat, (s = { mat, pos: [], nor: [], uv: [], col: [], idx: [] }));
    return s;
  }

  /**
   * One leaf from its stalk at `at`, growing along `grow`, `across` its width.
   * `droop` bends it down along its length; `soft` is the way its light comes from.
   * Both faces are drawn with the same light: a leaf seen from behind is lit through.
   */
  leaf(mat: LeafPicture, at: Vector3, grow: Vector3, across: Vector3, len: number, wide: number, r: Rect, o: { turn?: number; droop?: number; parts?: number; soft?: Vector3; tint?: V3 } = {}): void {
    const s = this.shape(mat), parts = o.parts ?? 1, base = s.pos.length / 3, tint = o.tint ?? [1, 1, 1];
    const g = grow.clone().normalize(), a = across.clone().addScaledVector(g, -across.dot(g)).normalize();
    const face = a.clone().cross(g);
    if (face.y < 0) face.negate();
    const n = (o.soft ? o.soft.clone().multiplyScalar(1.4).add(face) : face).normalize();
    for (let i = 0; i <= parts; i++) {
      const t = i / parts, mid = at.clone().addScaledVector(g, len * t);
      mid.y -= (o.droop ?? 0) * len * t * t;
      for (const e of [0, 1]) {
        const p = mid.clone().addScaledVector(a, (e - 0.5) * wide);
        s.pos.push(p.x, p.y, p.z);
        s.nor.push(n.x, n.y, n.z);
        // Up the leaf in the picture: from its bottom edge, turned if it was photographed lying down.
        const [u, v] = [[e, 1 - t], [t, e], [1 - e, t], [1 - t, 1 - e]][o.turn ?? 0] as [number, number];
        s.uv.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v);
        s.col.push(tint[0], tint[1], tint[2], 1);
      }
    }
    for (let i = 0; i < parts; i++) { const k = base + i * 2; s.idx.push(k, k + 1, k + 3, k, k + 3, k + 2, k, k + 3, k + 1, k, k + 2, k + 3); }
  }

  /** A stem or branch, thick end first. */
  stem(points: Vector3[], r0: number, r1: number, sides: number, tint: V3, mat: LeafPicture = 'bark'): void {
    const s = this.shape(mat), base = s.pos.length / 3, last = points.length - 1;
    let run = 0;
    points.forEach((p, i) => {
      const d = points[Math.min(last, i + 1)]!.clone().sub(points[Math.max(0, i - 1)]!).normalize();
      const a = new Vector3(Math.abs(d.x) > 0.8 ? 0 : 1, 0, Math.abs(d.x) > 0.8 ? 1 : 0), x = a.addScaledVector(d, -a.dot(d)).normalize(), z = d.clone().cross(x);
      const r = r0 + ((r1 - r0) * i) / last;
      if (i) run += p.distanceTo(points[i - 1]!);
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t));
        s.pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        s.nor.push(n.x, n.y, n.z);
        // The bark's picture does not repeat, so it runs up and then down again.
        s.uv.push(0.68 + (0.28 * k) / sides, 0.04 + 0.92 * Math.abs((((run * 0.55) % 2) + 2) % 2 - 1));
        s.col.push(...tint, 1);
      }
    });
    for (let i = 0; i < last; i++) for (let k = 0; k < sides; k++) {
      const q = base + i * (sides + 1) + k, w = q + sides + 1;
      s.idx.push(q, q + 1, w + 1, q, w + 1, w);
    }
  }
}

const UP = new Vector3(0, 1, 0);
const around = (a: number, tilt = 0) => new Vector3(Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt));
const TAU = Math.PI * 2;

/** `lite` is the phones' version of a plant: the same shape in far fewer, larger leaves. */
function tuft(seed: number, tall: boolean, lite: boolean): Plant {
  const p = new Plant(seed), n = lite ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI + p.rand(-0.3, 0.3), across = around(a), off = new Vector3(p.rand(-0.08, 0.08), -0.03, p.rand(-0.08, 0.08)), lean = UP.clone().add(around(a + 1.5).multiplyScalar(p.rand(-0.22, 0.22)));
    const k = p.rand(0.75, 1), tint: V3 = tall ? [k, k * 0.95, k * 0.82] : [k * 0.8, k * 0.92, k * 0.55];
    if (tall) p.leaf('cover', off, lean, across, p.rand(0.62, 0.9), p.rand(0.95, 1.25), HAY, { soft: UP, tint });
    else p.leaf('grassy', off, lean, across, p.rand(0.26, 0.42), p.rand(0.6, 0.85), TUFTS[Math.floor(p.rng() * TUFTS.length)]!, { soft: UP, tint });
  }
  return p;
}

function nettle(seed: number, lite: boolean): Plant {
  const p = new Plant(seed), tiers = lite ? 4 : 6;
  for (let q = 0; q < (lite ? 2 : 3); q++) {
    const root = new Vector3(p.rand(-0.16, 0.16), -0.02, p.rand(-0.16, 0.16)), h = p.rand(0.55, 1), lean = around(p.rand(0, TAU)).multiplyScalar(p.rand(0.02, 0.14));
    const at = (t: number) => root.clone().add(new Vector3(lean.x * t * t, h * t, lean.z * t * t));
    p.stem([at(0), at(1)], 0.008, 0.003, 3, [0.5, 0.6, 0.3]);
    for (let i = 0; i < tiers; i++) for (const s of [0, Math.PI]) {
      const t = 0.18 + (i / (tiers - 1)) * 0.8, a = i * 1.57 + s + q, l = 0.24 * (1.15 - t * 0.7), r = NETTLES[Math.floor(p.rng() * NETTLES.length)]!;
      p.leaf('nettle', at(t), around(a, 0.25), around(a + Math.PI / 2), l, l * 0.85, r.r, { turn: r.turn, droop: 0.5, parts: lite ? 1 : 2, soft: UP, tint: [0.85, 0.95, 0.8] });
    }
  }
  return p;
}

function fern(seed: number, lite: boolean): Plant {
  const p = new Plant(seed), n = lite ? 6 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + p.rand(-0.25, 0.25), l = p.rand(0.5, 0.85), brown = p.rng() < 0.25;
    p.leaf('fern', new Vector3(0, 0, 0), around(a, p.rand(0.7, 1.1)), around(a + Math.PI / 2), l, l * 0.24, FRONDS[i % 3]!, { droop: p.rand(0.5, 0.85), parts: lite ? 2 : 3, soft: UP, tint: brown ? [1, 0.62, 0.32] : [0.8, 0.9, 0.7] });
  }
  return p;
}

function dock(seed: number, lite: boolean): Plant {
  const p = new Plant(seed);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + p.rand(-0.3, 0.3), r = DOCKS[Math.floor(p.rng() * DOCKS.length)]!, l = p.rand(0.24, 0.42);
    p.leaf('dock', new Vector3(0, 0, 0), around(a, p.rand(0.35, 1)), around(a + Math.PI / 2), l, l * 0.52, r.r, { turn: r.turn, droop: 0.55, parts: lite ? 1 : 2, soft: UP, tint: [0.8, 0.85, 0.7] });
  }
  return p;
}

/** Leaves lying against something: a picture of many facing +Z, about a metre across, with some that stand off it. */
function ivy(seed: number, round: boolean, lite: boolean, thin = false): Plant {
  const p = new Plant(seed), n = round ? (lite ? 9 : 26) : lite ? 3 : 16, out0 = new Vector3(0, 0, 1);
  if (!round) for (let i = 0; i < (lite ? 1 : 2); i++) {
    const a = p.rand(-0.4, 0.4) + i * 1.9, grow = new Vector3(Math.sin(a), Math.cos(a), i * 0.06), k = i ? 0.8 : 0.62;
    p.leaf('cover', grow.clone().multiplyScalar(-0.55).add(new Vector3(0, 0, 0.015 + i * 0.03)), grow, new Vector3(Math.cos(a), -Math.sin(a), 0.05), 1.1, 1.1, IVIES[thin ? 1 : i]!, { soft: out0.clone().add(UP), tint: [k * 0.8, k, k * 0.74] });
  }
  for (let i = 0; i < n; i++) {
    const a = p.rand(0, TAU), d = Math.sqrt(p.rng()) * 0.46, s = (round ? p.rand(0.07, 0.12) : p.rand(0.09, 0.15)) * (lite ? 1.5 : 1), r = NETTLES[Math.floor(p.rng() * NETTLES.length)]!;
    let at = new Vector3(Math.cos(a) * d, Math.sin(a) * d, p.rand(0.04, 0.1)), out = new Vector3(0, 0, 1);
    if (round) {
      // Wrapped about a post along Y.
      const t = p.rand(0, TAU);
      out = new Vector3(Math.sin(t), 0, Math.cos(t));
      at = new Vector3(out.x * p.rand(0.08, 0.15), p.rand(-0.4, 0.4), out.z * p.rand(0.08, 0.15));
    }
    const side = new Vector3().crossVectors(UP, out), hang = p.rand(-1.1, 1.1);
    const grow = UP.clone().multiplyScalar(-Math.cos(hang)).addScaledVector(side, Math.sin(hang)).addScaledVector(out, p.rand(0.15, 0.7));
    const k = p.rand(0.5, 0.9), old = p.rng() < 0.1;
    p.leaf('nettle', at, grow, side.clone().multiplyScalar(Math.cos(hang)).addScaledVector(UP, Math.sin(hang)), s, s * 0.95, r.r, { turn: r.turn, soft: out.clone().add(UP), tint: old ? [k * 1.2, k * 0.7, k * 0.4] : [k * 0.75, k, k * 0.72] });
  }
  return p;
}

function shrub(seed: number, bare: number, lite: boolean): Plant {
  const p = new Plant(seed), n = lite ? 6 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + p.rand(-0.3, 0.3), tilt = p.rand(0.45, 1.35), l = p.rand(0.7, 1.35), d = around(a, tilt);
    const at = (t: number) => { const q = d.clone().multiplyScalar(l * t); q.y -= 0.22 * t * t * l; return q; };
    if (!lite || i % 2) p.stem(lite ? [at(0), at(1)] : [at(0), at(0.5), at(1)], 0.018, 0.006, 3, [0.5, 0.42, 0.34]);
    for (let k = 0; k < 3; k++) {
      const skip = p.rng() < bare, b = a + p.rand(-1.1, 1.1), q = at(0.12 + k * 0.28), s = p.rand(0.6, 0.95), v = p.rand(0.6, 1), up = p.rand(0.1, 1.1), roll = p.rand(-0.6, 0.6), old = p.rng() < 0.12;
      if (skip || (lite && k === 1)) continue;
      p.leaf('bough', q, around(b, up), around(b + Math.PI / 2, roll), s, s * 0.55, BOUGHS[k % 2]!, { droop: 0.25, parts: lite ? 1 : 2, soft: q.clone().normalize().add(UP), tint: old ? [v * 1.2, v * 0.75, v * 0.35] : [v * 0.72, v * 0.88, v * 0.6] });
    }
  }
  return p;
}

/** A tree with its foot at the origin, about `h` tall. `leaves` is how many boughs hang on each limb. */
function tree(seed: number, h: number, leaves: number, sides: number, lite: boolean): Plant {
  const p = new Plant(seed), bark: V3 = [0.62, 0.58, 0.52], crown = new Vector3(0, h * 0.62, 0);
  const grow = (from: Vector3, dir: Vector3, len: number, r: number, depth: number): void => {
    const bend = new Vector3(p.rand(-0.3, 0.3), 0.18, p.rand(-0.3, 0.3)), pts: Vector3[] = [], n = depth === 0 ? 5 : 2;
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(from.clone().addScaledVector(dir, len * t).addScaledVector(bend, len * 0.35 * t * t)); }
    if (!lite || depth < 2) p.stem(pts, r, r * (depth === 0 ? 0.42 : 0.3), Math.max(3, sides - depth * 2 - (lite ? 2 : 0)), bark);
    const at = (t: number) => { const f = t * n, i = Math.min(n - 1, Math.floor(f)); return pts[i]!.clone().lerp(pts[i + 1]!, f - i); };
    if (depth < 2) {
      const many = depth === 0 ? 10 : 3;
      for (let i = 0; i < many; i++) {
        const t = depth === 0 ? 0.26 + (0.74 * (i + 0.6)) / many : 0.3 + (0.7 * (i + 0.5)) / many, a = i * 2.4 + p.rand(-0.4, 0.4);
        const d = depth === 0 ? around(a, p.rand(0.2, 0.7)) : dir.clone().add(around(a, p.rand(-0.2, 0.7)).multiplyScalar(1.1)).normalize();
        grow(at(t), d, len * (depth === 0 ? 0.42 * (1.25 - t * 0.6) : 0.55), r * (depth === 0 ? 0.36 : 0.45), depth + 1);
      }
    }
    if (depth === 0) return;
    const many = Math.round((depth === 1 ? 4 : 5) * leaves);
    for (let i = 0; i < many; i++) {
      // The last one carries on where the branch ends, so that no branch ends bare.
      const end = i === many - 1, q = at(end ? 0.92 : p.rand(0.2, 0.9)), a = p.rand(0, TAU), s = h * p.rand(0.12, 0.185) * (lite ? 1.25 : 1), v = p.rand(0.55, 1), light = q.clone().sub(crown).normalize().add(UP.clone().multiplyScalar(0.6));
      const way = dir.clone().multiplyScalar(end ? 1.3 : 0.35).add(around(a, p.rand(-0.7, 1.3))), roll = around(a + 1.57, p.rand(-1.3, 1.3)), old = p.rng() < 0.12;
      if (lite && !end && i % 2) continue;
      p.leaf('bough', q, way, roll, s, s * 0.6, BOUGHS[i % 2]!, { droop: 0.22, parts: lite ? 1 : 2, soft: light, tint: old ? [v * 1.1, v * 0.8, v * 0.42] : [v * 0.72, v * 0.84, v * 0.58] });
    }
  };
  grow(new Vector3(0, -0.1, 0), new Vector3(p.rand(-0.06, 0.06), 1, p.rand(-0.06, 0.06)), h * 0.86, h * 0.022 + 0.03, 0);
  return p;
}

export const PLANTS = {
  Grass: (l: boolean) => tuft(1, false, l), Grass_Low: (l: boolean) => tuft(5, false, l), Long_Grass: (l: boolean) => tuft(2, true, l), Nettles: (l: boolean) => nettle(3, l), Fern: (l: boolean) => fern(4, l), Dock: (l: boolean) => dock(6, l),
  Ivy: (l: boolean) => ivy(7, false, l), Ivy_Sparse: (l: boolean) => ivy(17, false, l, true), Ivy_Post: (l: boolean) => ivy(8, true, l), Shrub: (l: boolean) => shrub(9, 0.05, l), Thicket: (l: boolean) => shrub(10, 0.4, l),
  Tree: (l: boolean) => tree(11, 9.5, 1, 7, l), Tree_Thin: (l: boolean) => tree(12, 11.5, 0.55, 7, l), Tree_Far: () => tree(13, 10.5, 1.2, 5, true), Sapling: (l: boolean) => tree(14, 4.6, 0.7, 5, l),
};
export type PlantKind = keyof typeof PLANTS;
export interface Growing { kind: PlantKind; matrix: Matrix4 }

export const standing = (x: number, y: number, z: number, yaw: number, scale: number, tilt = 0): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt)), new Vector3(scale, scale * 1, scale));

/** Puts every plant in the file: one mesh a kind, and in each stretch of the park a list of where its copies stand. */
export function plantAll(doc: Document, scene: Scene, list: readonly Growing[], material: (m: LeafPicture) => Material, cell = 16): { triangles: number; copies: number } {
  const ext = doc.createExtension(EXTMeshGPUInstancing).setRequired(true), buffer = doc.getRoot().listBuffers()[0]!;
  const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  let triangles = 0;
  for (const kind of new Set(list.map((g) => g.kind))) {
    const mesh = doc.createMesh(`NOCOL_${kind}`), plant = PLANTS[kind](false);
    let each = 0;
    for (const s of plant.shapes.values()) {
      each += s.idx.length / 3;
      mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(s.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(s.nor)))
        .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(s.uv))).setAttribute('COLOR_0', acc('VEC4', new Float32Array(s.col))).setIndices(acc('SCALAR', new Uint16Array(s.idx))).setMaterial(material(s.mat)));
    }
    const cells = new Map<string, Growing[]>();
    for (const g of list) {
      if (g.kind !== kind) continue;
      const e = g.matrix.elements, size = /Tree/.test(kind) ? cell * 2 : cell, key = `${Math.floor(e[12]! / size)}_${Math.floor(e[14]! / size)}`;
      cells.set(key, [...(cells.get(key) ?? []), g]);
    }
    for (const [, group] of cells) {
      const t: number[] = [], r: number[] = [], sc: number[] = [], P = new Vector3(), Q = new Quaternion(), S = new Vector3();
      for (const g of group) { g.matrix.decompose(P, Q, S); t.push(...P.toArray()); r.push(Q.x, Q.y, Q.z, Q.w); sc.push(...S.toArray()); }
      const batch = ext.createInstancedMesh().setAttribute('TRANSLATION', acc('VEC3', new Float32Array(t))).setAttribute('ROTATION', acc('VEC4', new Float32Array(r))).setAttribute('SCALE', acc('VEC3', new Float32Array(sc)));
      scene.addChild(doc.createNode(`NOCOL_${kind}`).setMesh(mesh).setExtension('EXT_mesh_gpu_instancing', batch));
      triangles += each * group.length;
    }
    console.log(`  ${kind}: ${list.filter((g) => g.kind === kind).length} x ${each} triangles`);
  }
  return { triangles, copies: list.length };
}

/** Redraws the plants already in a file with far fewer leaves, for phones. Where they stand, and what of, stays as it is. */
export function thinPlants(doc: Document): void {
  const buffer = doc.getRoot().listBuffers()[0]!;
  const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  for (const mesh of doc.getRoot().listMeshes()) {
    const kind = mesh.getName().replace('NOCOL_', '') as PlantKind;
    if (!(kind in PLANTS)) continue;
    const { shapes } = PLANTS[kind](true), prims = mesh.listPrimitives();
    if (shapes.size !== prims.length) throw new Error(`${kind} is made of other pictures on phones.`);
    // Coordinates are rounded over a model's own box, so the light one is fitted to exactly the box of the full one.
    const box = (axis: number, lists: ArrayLike<number>[]) => { let lo = Infinity, hi = -Infinity; for (const l of lists) for (let i = axis; i < l.length; i += 3) { lo = Math.min(lo, l[i]!); hi = Math.max(hi, l[i]!); } return [lo, hi] as const; };
    const full = prims.map((p) => p.getAttribute('POSITION')!.getArray()!), light = [...shapes.values()].map((s) => (s.pos = [...new Float32Array(s.pos)]));
    for (let axis = 0; axis < 3; axis++) {
      const [lo, hi] = box(axis, full), [from, to] = box(axis, light);
      for (const l of light) for (let i = axis; i < l.length; i += 3) l[i] = l[i] === from ? lo : l[i] === to ? hi : lo + ((l[i]! - from) / (to - from)) * (hi - lo);
    }    for (const p of prims) {
      const s = shapes.get(p.getMaterial()!.getName().replace('leaf_', '') as LeafPicture);
      if (!s) throw new Error(`${kind} is made of other pictures on phones.`);
      p.setAttribute('POSITION', acc('VEC3', new Float32Array(s.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(s.nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(s.uv)))
        .setAttribute('COLOR_0', acc('VEC4', new Float32Array(s.col))).setIndices(acc('SCALAR', new Uint16Array(s.idx)));
    }
  }
}
