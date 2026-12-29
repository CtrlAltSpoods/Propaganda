/**
 * Models made by formula, for things no free scan exists of: a solid is
 * described by its distance function, turned into triangles, thinned, and
 * painted from scanned surfaces into a texture of its own.
 *
 * The texture holds four flat pictures of the thing, as a camera would take
 * them from the side, from above, from the front and from behind. Every
 * triangle takes the picture it faces most.
 */
import { Document, type Material } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import type { TextureSet } from './fetch.ts';
import type { V3 } from './kit.ts';

// ------------------------------------------------------------------ numbers

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Repeatable random numbers from 0 to 1. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lattice = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise from 0 to 1, one bump to the metre. */
export function noise(x: number, y: number, z = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const row = (dy: number, dz: number) => lerp(lattice(xi, yi + dy, zi + dz), lattice(xi + 1, yi + dy, zi + dz), u);
  return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w);
}

export function fbm(x: number, y: number, z = 0, octaves = 4): number {
  let sum = 0, size = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, z) * size;
    total += size;
    size /= 2;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 11.7;
  }
  return sum / total;
}

// --------------------------------------------------------- distance functions

export type Sdf = (x: number, y: number, z: number) => number;
export type P2 = readonly [number, number];

/** Distance to a flat outline, negative inside. */
export function polygon(points: readonly P2[]): (x: number, y: number) => number {
  return (x, y) => {
    let d = Infinity, sign = 1;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[j]!;
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
      const dx = wx - ex * t, dy = wy - ey * t;
      d = Math.min(d, dx * dx + dy * dy);
      const c1 = y >= ay, c2 = y < by, c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) sign = -sign;
    }
    return sign * Math.sqrt(d);
  };
}

export function roundBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number): number {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

/** Joins or cuts with a rounded seam `k` wide. */
export const join = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
export const meet = (a: number, b: number, k: number): number => -join(-a, -b, k);

// ------------------------------------------------------------- to triangles

export interface Hull { pos: Float32Array; nor: Float32Array; shade: Float32Array; idx: Uint32Array }

/** The surface of a solid as about `triangles` triangles, with smooth normals and how open each corner is to the light. */
export async function hull(sdf: Sdf, min: V3, max: V3, cell: number, triangles: number, error = 0.01): Promise<Hull> {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a]! - min[a]!) / cell) + 1) as V3;
  const [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz);
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++) field[i++] = sdf(min[0] + x * cell, min[1] + j * cell, min[2] + k * cell);
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [], idx: number[] = [];
  const step = [1, nx, nx * ny];
  const corners = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges: [number, number][] = [];
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if ([1, 2, 4].includes(a ^ b)) edges.push([a, b]);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const at = i + j * nx + k * nx * ny;
        let mask = 0;
        for (let c = 0; c < 8; c++) if (field[at + corners[c]!]! < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let x = 0, y = 0, z = 0, count = 0;
        for (const [a, b] of edges) {
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const fa = field[at + corners[a]!]!, fb = field[at + corners[b]!]!, t = fa / (fa - fb);
          x += lerp(a & 1, b & 1, t);
          y += lerp((a >> 1) & 1, (b >> 1) & 1, t);
          z += lerp(a >> 2, b >> 2, t);
          count++;
        }
        id[at] = pos.length / 3;
        pos.push(min[0] + (i + x / count) * cell, min[1] + (j + y / count) * cell, min[2] + (k + z / count) * cell);
      }
    }
  }
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const at = i + j * nx + k * nx * ny, inside = field[at]! < 0;
        for (let a = 0; a < 3; a++) {
          if (inside === field[at + step[a]!]! < 0) continue;
          const u = step[(a + 1) % 3]!, v = step[(a + 2) % 3]!;
          const q = [id[at]!, id[at - u]!, id[at - u - v]!, id[at - v]!];
          if (q.some((p) => p < 0)) continue;
          if (inside) idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
          else idx.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!);
        }
      }
    }
  }
  const e = cell * 0.35;
  const slope = (x: number, y: number, z: number): V3 => {
    const g: V3 = [sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)];
    const l = Math.hypot(...g) || 1;
    return [g[0] / l, g[1] / l, g[2] / l];
  };
  // Pull every corner onto the surface itself, which brings back edges the grid rounded off.
  for (let i = 0; i < pos.length; i += 3) {
    for (let r = 0; r < 2; r++) {
      const d = clamp(sdf(pos[i]!, pos[i + 1]!, pos[i + 2]!), -cell * 0.5, cell * 0.5), g = slope(pos[i]!, pos[i + 1]!, pos[i + 2]!);
      for (let a = 0; a < 3; a++) pos[i + a] = pos[i + a]! - g[a]! * d * 0.8;
    }
  }
  await MeshoptSimplifier.ready;
  const all = new Float32Array(pos);
  const [thin] = MeshoptSimplifier.simplify(new Uint32Array(idx), all, 3, triangles * 3, error, ['Prune']);
  const [remap, unique] = MeshoptSimplifier.compactMesh(thin);
  const p = new Float32Array(unique * 3), nor = new Float32Array(unique * 3), shade = new Float32Array(unique);
  for (let i = 0; i < remap.length; i++) {
    const to = remap[i]!;
    if (to === 0xffffffff) continue;
    const [x, y, z] = [all[i * 3]!, all[i * 3 + 1]!, all[i * 3 + 2]!];
    const g = slope(x, y, z);
    p.set([x, y, z], to * 3);
    nor.set(g, to * 3);
    let shut = 0;
    for (const [h, w] of [[0.05, 0.3], [0.12, 0.3], [0.28, 0.25], [0.55, 0.15]] as const) shut += w * clamp((h - sdf(x + g[0] * h, y + g[1] * h, z + g[2] * h)) / h);
    shade[to] = 1 - 0.85 * shut;
  }
  return { pos: p, nor, shade, idx: thin };
}

// ------------------------------------------------------------------ painting

/** Colour from 0 to 1 as it is stored in a picture. */
export type Rgb = [number, number, number];

interface Scan { size: number; color: Uint8Array; normal: Uint8Array; arm: Uint8Array }

/** A scanned surface to paint with, repeating every `size` metres. */
export async function scan(set: TextureSet, side = 1024): Promise<Scan> {
  const read = async (path: string) => new Uint8Array(await sharp(path).resize(side, side).removeAlpha().raw().toBuffer());
  return { size: side, color: await read(set.color), normal: await read(set.normal), arm: await read(set.arm) };
}

export function pick(s: Scan, u: number, v: number): { color: Rgb; normal: [number, number]; rough: number; metal: number } {
  const at = (((Math.floor(v * s.size) % s.size) + s.size) % s.size) * s.size + (((Math.floor(u * s.size) % s.size) + s.size) % s.size);
  const c = (k: number) => s.color[at * 3 + k]! / 255;
  return {
    color: [c(0), c(1), c(2)], normal: [s.normal[at * 3]! / 127.5 - 1, s.normal[at * 3 + 1]! / 127.5 - 1],
    rough: s.arm[at * 3 + 1]! / 255, metal: s.arm[at * 3 + 2]! / 255,
  };
}

export type View = 'side' | 'top' | 'front' | 'back';
export interface Dab {
  color: Rgb;
  rough: number;
  metal: number;
  /** Millimetres above the surface: seams are below it. */
  height: number;
  normal: [number, number];
}
/** What is on the surface at a spot: `a` runs along the picture and `b` up it, in metres. */
export type Paint = (view: View, a: number, b: number) => Dab;

interface Frame { view: View; x: number; y: number; w: number; h: number; a0: number; b0: number }

/** Lays the four pictures out on one square and says how many texels go to the metre. */
function layout(min: V3, max: V3, side: number): { frames: Frame[]; scale: number } {
  const L = max[0] - min[0], H = max[1] - min[1], W = max[2] - min[2], pad = 8;
  const wide = Math.max(L, 2 * W), tall = H + W + H;
  const scale = Math.min((side - 3 * pad) / wide, (side - 4 * pad) / tall);
  const row = (n: number) => Math.round(n * scale);
  return {
    scale,
    frames: [
      { view: 'side', x: pad, y: pad, w: row(L), h: row(H), a0: min[0], b0: min[1] },
      { view: 'top', x: pad, y: 2 * pad + row(H), w: row(L), h: row(W), a0: min[0], b0: min[2] },
      { view: 'front', x: pad, y: 3 * pad + row(H) + row(W), w: row(W), h: row(H), a0: min[2], b0: min[1] },
      { view: 'back', x: 2 * pad + row(W), y: 3 * pad + row(H) + row(W), w: row(W), h: row(H), a0: min[2], b0: min[1] },
    ],
  };
}

const byte = (v: number) => Math.round(clamp(v) * 255);

/** Builds the model as a document of its own: the painted outside, and `inner` triangles in a second material. */
export async function painted(doc: Document, name: string, h: Hull, min: V3, max: V3, side: number, paint: Paint, inner?: { test: (x: number, y: number, z: number, n: V3) => boolean; material: Material; tile: number }, mirror = 0): Promise<void> {
  const { frames, scale } = layout(min, max, side);
  const color = Buffer.alloc(side * side * 3, 60), arm = Buffer.alloc(side * side * 3, 200), normal = Buffer.alloc(side * side * 3, 128);
  for (let i = 2; i < normal.length; i += 3) normal[i] = 255;
  const pad = 7;
  for (const f of frames) {
    const w = f.w + 2 * pad, tall = f.h + 2 * pad;
    const height = new Float32Array(w * tall), dabs: Dab[] = new Array(w * tall);
    for (let y = 0; y < tall; y++) {
      for (let x = 0; x < w; x++) {
        const d = paint(f.view, f.a0 + (x - pad + 0.5) / scale, f.b0 + (f.h - (y - pad) - 0.5) / scale);
        dabs[y * w + x] = d;
        height[y * w + x] = d.height / 1000;
      }
    }
    for (let y = 0; y < tall; y++) {
      for (let x = 0; x < w; x++) {
        const px = f.x + x - pad, py = f.y + y - pad;
        if (px < 0 || py < 0 || px >= side || py >= side) continue;
        const d = dabs[y * w + x]!, at = (py * side + px) * 3;
        const hx = (height[y * w + Math.min(x + 1, w - 1)]! - height[y * w + Math.max(x - 1, 0)]!) * scale * 0.5;
        const hy = (height[Math.max(y - 1, 0) * w + x]! - height[Math.min(y + 1, tall - 1) * w + x]!) * scale * 0.5;
        const nx = d.normal[0] - hx, ny = d.normal[1] - hy, l = Math.hypot(nx, ny, 1);
        for (let k = 0; k < 3; k++) color[at + k] = byte(d.color[k]!);
        arm.set([255, byte(d.rough), byte(d.metal)], at);
        normal.set([byte(nx / l / 2 + 0.5), byte(ny / l / 2 + 0.5), byte(1 / l / 2 + 0.5)], at);
      }
    }
  }
  const png = async (data: Buffer, size = side) => new Uint8Array(await sharp(data, { raw: { width: side, height: side, channels: 3 } }).resize(size, size).png().toBuffer());
  const tex = (slot: string, image: Uint8Array) => doc.createTexture(`${name}_${slot}`).setImage(image).setMimeType('image/png');
  const rough = tex('arm', await png(arm, side / 2));
  const skin = doc.createMaterial(name).setBaseColorTexture(tex('color', await png(color))).setNormalTexture(tex('normal', await png(normal)))
    .setMetallicRoughnessTexture(rough).setRoughnessFactor(1).setMetallicFactor(1);

  const out = { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] };
  const inside = { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] };
  const seen = new Map<string, number>();
  for (let t = 0; t < h.idx.length; t += 3) {
    const tri = [h.idx[t]!, h.idx[t + 1]!, h.idx[t + 2]!];
    const at = (i: number): V3 => [h.pos[i * 3]!, h.pos[i * 3 + 1]!, h.pos[i * 3 + 2]!];
    const [a, b, c] = tri.map(at) as [V3, V3, V3];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const len = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] = n[k]! / len;
    const mid: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const [ax, ay, az] = n.map(Math.abs) as V3;
    const isInner = inner?.test(mid[0], mid[1], mid[2], n) ?? false;
    const view: View = ay >= ax && ay >= az ? 'top' : az >= ax ? 'side' : n[0] > 0 ? 'front' : 'back';
    // Print on the far side would read backwards, so within `mirror` metres of the middle it is turned round.
    const turned = view === 'side' && n[2] < 0 && tri.every((i) => Math.abs(h.pos[i * 3]!) < mirror);
    const to = isInner ? inside : out;
    for (const i of tri) {
      const key = `${isInner ? 'i' : ''}${view}${n[2] < 0 ? '-' : ''}${turned ? 'm' : ''}${i}`;
      let j = seen.get(key);
      if (j === undefined) {
        const p = at(i), nn: V3 = [h.nor[i * 3]!, h.nor[i * 3 + 1]!, h.nor[i * 3 + 2]!];
        // At a hard edge the smooth normal belongs to neither side, so lean towards the triangle's own.
        if (nn[0] * n[0] + nn[1] * n[1] + nn[2] * n[2] < 0.5) for (let k = 0; k < 3; k++) nn[k] = n[k]!;
        j = to.pos.length / 3;
        seen.set(key, j);
        to.pos.push(...p);
        to.nor.push(...nn);
        const s = h.shade[i]!;
        to.col.push(s, s, s);
        const f = frames.find((q) => q.view === view)!;
        const along = view === 'front' || view === 'back' ? p[2] : turned ? -p[0] : p[0], up = view === 'top' ? p[2] : p[1];
        if (isInner) to.uv.push(along / inner!.tile, -up / inner!.tile);
        else to.uv.push((f.x + (along - f.a0) * scale) / side, (f.y + f.h - (up - f.b0) * scale) / side);
      }
      to.idx.push(j);
    }
  }
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const mesh = doc.createMesh(name);
  for (const [g, material] of [[out, skin], [inside, inner?.material]] as const) {
    if (!g.idx.length || !material) continue;
    const acc = (type: 'VEC2' | 'VEC3', array: number[]) => doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', acc('VEC3', g.pos)).setAttribute('NORMAL', acc('VEC3', g.nor)).setAttribute('TEXCOORD_0', acc('VEC2', g.uv)).setAttribute('COLOR_0', acc('VEC3', g.col))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.idx)).setBuffer(buffer)));
  }
  doc.getRoot().getDefaultScene()!.addChild(doc.createNode(name).setMesh(mesh));
}

// ----------------------------------------------------------------- lettering

/** Letters as strokes on a grid 4 wide and 6 high, y down, so signs need no font. A bar parts the strokes. */
const LETTERS: Record<string, string> = {
  A: '0,6 2,0 4,6|0.7,4 3.3,4', B: '0,0 0,6 2.8,6 4,5 4,4 2.8,3 0,3|2.8,3 3.7,2.2 3.7,0.9 2.8,0 0,0', C: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5',
  D: '0,0 0,6 2.6,6 4,4.6 4,1.4 2.6,0 0,0', E: '4,0 0,0 0,6 4,6|0,3 3,3', F: '4,0 0,0 0,6|0,3 3,3', G: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.2 2.4,3.2',
  H: '0,0 0,6|4,0 4,6|0,3 4,3', I: '2,0 2,6', J: '4,0 4,5 3,6 1,6 0,5', K: '0,0 0,6|4,0 0,3.4 4,6', L: '0,0 0,6 4,6', M: '0,6 0,0 2,3.4 4,0 4,6', N: '0,6 0,0 4,6 4,0',
  O: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', P: '0,6 0,0 3,0 4,0.9 4,2.4 3,3.3 0,3.3', Q: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|2.6,4.4 4.2,6.3', R: '0,6 0,0 3,0 4,0.9 4,2.4 3,3.3 0,3.3|2,3.3 4,6',
  S: '4,1 3,0 1,0 0,1 0,2.2 1,3 3,3 4,3.9 4,5 3,6 1,6 0,5', T: '0,0 4,0|2,0 2,6', U: '0,0 0,5 1,6 3,6 4,5 4,0', V: '0,0 2,6 4,0', W: '0,0 0.9,6 2,2.4 3.1,6 4,0', X: '0,0 4,6|4,0 0,6', Y: '0,0 2,3 4,0|2,3 2,6', Z: '0,0 4,0 0,6 4,6',
  0: '1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0', 1: '0.8,1.2 2,0 2,6', 2: '0,1 1,0 3,0 4,1 4,2.2 0,6 4,6', 3: '0,0.6 1,0 3,0 4,1 4,2.2 3,3 1.6,3|3,3 4,3.9 4,5 3,6 1,6 0,5.4', 4: '3,6 3,0 0,4.2 4,4.2',
  5: '4,0 0,0 0,2.6 3,2.6 4,3.5 4,5 3,6 1,6 0,5.2', 6: '3.6,0 1.4,0 0,1.8 0,5 1,6 3,6 4,5 4,3.6 3,2.8 1,2.8 0,3.6', 7: '0,0 4,0 1.4,6', 8: '1,0 3,0 4,0.9 4,2.1 3,3 1,3 0,2.1 0,0.9 1,0|1,3 0,3.9 0,5 1,6 3,6 4,5 4,3.9 3,3', 9: '4,2.4 3,3.2 1,3.2 0,2.4 0,1 1,0 3,0 4,1 4,4.2 2.6,6 0.6,6',
  '-': '0.6,3 3.4,3', '.': '1.9,5.8 2.1,6', '!': '2,0 2,4|1.95,5.7 2.05,5.9', "'": '2,0 1.8,1.4', '&': '4,6 0.8,1.6 0.8,0.8 1.6,0 2.4,0.8 2.4,1.6 0,4 0,5 1,6 2,6 4,3.6', '>': '0,1 4,3 0,5', $: '4,1.4 3,0.7 1,0.7 0,1.4 0,2.3 1,3 3,3 4,3.7 4,4.6 3,5.3 1,5.3 0,4.6|2,-0.3 2,6.3', '/': '0,6 4,0', '%': '0,6 4,0|0.7,0.4 0.8,0.5|3.2,5.5 3.3,5.6',
};

export interface Text { text: string; x: number; y: number; size: number; color: string; weight?: number; squash?: number; align?: 'middle' | 'start' }

/** A line of capitals as SVG: `size` is the height of the letters, `y` their middle. */
export function lettering({ text, x, y, size, color, weight = 1, squash = 1, align = 'middle' }: Text): string {
  const u = size / 6, w = u * squash, advance = 5.7 * w;
  const width = [...text].reduce((n, c) => n + (c === ' ' ? 0.6 : /[I.!']/.test(c) ? 0.62 : 1) * advance, 0) - 1.7 * w;
  let at = align === 'middle' ? x - width / 2 : x, out = '';
  for (const c of text) {
    const narrow = /[I.!']/.test(c);
    const strokes = LETTERS[c];
    if (strokes === undefined && c !== ' ') throw new Error(`The sign writer has no letter ${c}`);
    for (const s of strokes?.split('|') ?? []) {
      const points = s.split(' ').map((p) => p.split(',').map(Number)).map(([px, py]) => `${(at + (px! - (narrow ? 1.1 : 0)) * w).toFixed(1)},${(y - size / 2 + py! * u).toFixed(1)}`).join(' ');
      out += `<polyline points="${points}"/>`;
    }
    at += (c === ' ' ? 0.6 : narrow ? 0.62 : 1) * advance;
  }
  return `<g fill="none" stroke="${color}" stroke-width="${(u * 1.05 * weight).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round">${out}</g>`;
}
