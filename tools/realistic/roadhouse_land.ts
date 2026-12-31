/**
 * Everything of the Roadhouse that is neither a box nor a scan: the red ground
 * out to the horizon, the sunset, flat-topped hills, dry grass, fences, the
 * power line, the wind pump, the water tank and the painted signs.
 */
import { readFileSync } from 'node:fs';
import type { Material } from '@gltf-transform/core';
import { KHRMaterialsUnlit } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { hdri, texture } from './fetch.ts';
import type { Builder, V3 } from './kit.ts';
import { EDGE, FLOOR, type Good, ground, groundAt, gridX, gridZ, type P2, ROAD, type Roadhouse, SUN, TANK, WINDMILL } from './roadhouse_plan.ts';
import { clamp, fbm, lerp, lettering, noise, pick, random, scan, smooth } from './sculpt.ts';

/** Triangles being gathered, with a shade or a colour at every corner. */
export class Shape {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  point(p: V3, n: V3, uv: P2, c: V3 = [1, 1, 1]): number {
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(...uv);
    this.col.push(...c);
    return this.pos.length / 3 - 1;
  }

  /** Four corners, anticlockwise from outside. */
  quad(q: [V3, V3, V3, V3], uv: [P2, P2, P2, P2], c?: V3): void {
    const u = sub(q[1], q[0]), v = sub(q[3], q[0]), n = unit(cross(u, v));
    const at = q.map((p, i) => this.point(p, n, uv[i]!, c));
    this.idx.push(at[0]!, at[1]!, at[2]!, at[0]!, at[2]!, at[3]!);
  }

  /** A straight stick from `a` to `b`, `w` by `h` across, its grain along it. */
  beam(a: V3, b: V3, w: number, h: number, tile = 1): void {
    const d = unit(sub(b, a)), long = Math.hypot(...sub(b, a));
    const s = unit(Math.abs(d[1]) > 0.98 ? [1, 0, 0] : cross([0, 1, 0], d)), t = cross(d, s);
    const at = (e: V3, i: number, j: number): V3 => [0, 1, 2].map((k) => e[k]! + (s[k]! * i * w) / 2 + (t[k]! * j * h) / 2) as V3;
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [ring[i]!, ring[(i + 1) % 4]!], across = i % 2 ? h : w;
      this.quad([at(a, ...p), at(a, ...q), at(b, ...q), at(b, ...p)], [[0, 0], [across / tile, 0], [across / tile, long / tile], [0, long / tile]]);
    }
    this.quad([at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), at(b, -1, 1)], [[0, 0], [w / tile, 0], [w / tile, h / tile], [0, h / tile]]);
    this.quad([at(a, 1, -1), at(a, -1, -1), at(a, -1, 1), at(a, 1, 1)], [[0, 0], [w / tile, 0], [w / tile, h / tile], [0, h / tile]]);
  }

  /** An upright round wall from one height to another; radii may differ. */
  tube(x: number, z: number, y0: number, y1: number, r0: number, r1: number, sides: number, tile: number): void {
    const slope = (r0 - r1) / Math.max(0.01, y1 - y0), long = Math.hypot(r0 - r1, y1 - y0), around = Math.round((2 * Math.PI * Math.max(r0, r1)) / tile) || 1;
    const first = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = unit([s, slope, c]);
      this.point([x + s * r0, y0, z + c * r0], n, [(i / sides) * around, 0]);
      this.point([x + s * r1, y1, z + c * r1], n, [(i / sides) * around, -long / tile]);
    }
    for (let i = 0; i < sides; i++) {
      const p = first + i * 2;
      this.idx.push(p, p + 2, p + 3, p, p + 3, p + 1);
    }
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  add(b: Builder, name: string, material: Material, coloured = false): void {
    const { doc } = b, buffer = doc.getRoot().listBuffers()[0]!;
    const acc = (type: 'VEC2' | 'VEC3', array: number[]) => doc.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', acc('VEC3', this.pos)).setAttribute('NORMAL', acc('VEC3', this.nor)).setAttribute('TEXCOORD_0', acc('VEC2', this.uv))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(this.idx)).setBuffer(buffer));
    if (coloured) prim.setAttribute('COLOR_0', acc('VEC3', this.col));
    b.scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The solid ground: the same triangles as the drawn one, where people can go. */
export function solidGround(b: Builder): void {
  const xs = gridX(), zs = gridZ(), pos: number[] = [], idx: number[] = [];
  for (const z of zs) for (const x of xs) pos.push(x, ground(x, z), z);
  const w = xs.length;
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) {
    const a = j * w + i, c = a + w + 1;
    idx.push(a, c, a + 1, a, a + w, c);
  }
  const { doc } = b, buffer = doc.getRoot().listBuffers()[0]!;
  const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer));
  b.scene.addChild(doc.createNode('COL_Ground').setMesh(doc.createMesh('COL_Ground').addPrimitive(prim)));
}

function drawnGround(b: Builder, dirt: Material): void {
  // Fine where people walk, then ever wider to the horizon.
  const widen = (inner: number[]): number[] => {
    const out: number[] = [], lo = inner[0]!, hi = inner[inner.length - 1]!;
    for (let d = 1.6, at = 0; at < 330; d *= 1.24) out.push((at += d));
    return [...out.map((d) => lo - d).reverse(), ...inner, ...out.map((d) => hi + d)];
  };
  const xs = widen(gridX()), zs = widen(gridZ()), s = new Shape(), w = xs.length;
  for (const z of zs) {
    for (const x of xs) {
      const e = 0.6, n = unit([ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)]);
      // Paler where wheels and feet have packed it, darker and redder in patches elsewhere.
      const patch = fbm(x / 9 + 4, z / 9 + 60, 0, 4), fine = noise(x / 1.7, z / 1.7), busy = smooth(9, 0, Math.hypot(Math.max(Math.abs(x + 1) - 16, 0), Math.max(5 - z, 0, z - 16)));
      // Far off the corners are too wide apart to show patches, so they fade to an even red.
      const near = smooth(70, 34, Math.max(Math.abs(x), Math.abs(z))), t = lerp(0.62, smooth(0.3, 0.7, patch), near);
      const k = lerp(0.62, 1.08, t) * lerp(1, lerp(0.93, 1.05, fine), near) + 0.08 * busy;
      s.point([x, ground(x, z), z], n, [x / 3.2, z / 3.2], [clamp(k), clamp(k * lerp(0.86, 0.97, t)), clamp(k * lerp(0.76, 0.95, t))]);
    }
  }
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) {
    const a = j * w + i, c = a + w + 1;
    s.idx.push(a, c, a + 1, a, a + w, c);
  }
  s.add(b, 'NOCOL_Ground', dirt, true);
}

/** Flat-topped hills on the horizon, their feet lost in haze. */
function hills(b: Builder, rock: Material): void {
  const s = new Shape();
  const list: [number, number, number, number, number][] = [[-250, -150, 62, 34, 1], [-205, -262, 40, 26, 2], [-60, -300, 85, 30, 3], [95, -270, 42, 40, 4], [240, -190, 74, 30, 5], [290, 40, 50, 24, 6], [-300, 60, 46, 22, 7], [170, 260, 80, 26, 8], [-120, 285, 60, 30, 9]];
  for (const [cx, cz, r, h, seed] of list) {
    const sides = 44, rows: [number, number][] = [[1.75, -0.06], [1.4, 0.14], [1.16, 0.36], [1.04, 0.5], [1.0, 0.72], [0.96, 0.97], [0.9, 1], [0.01, 1.02]];
    const first = s.pos.length / 3;
    const at = (i: number, j: number): V3 => {
      const a = ((i % sides) / sides) * Math.PI * 2, [k, y] = rows[j]!;
      const lobe = 0.72 + 0.62 * fbm(Math.cos(a) * 1.6 + seed * 9, Math.sin(a) * 1.6, 0, 4) + (j > 1 ? 0.13 * (noise(a * 7 + seed, j * 0.35) - 0.5) : 0);
      return [cx + Math.sin(a) * r * k * lobe * 1.25, h * (y + (j > 4 ? 0.04 * (noise(a * 3, seed) - 0.5) : 0)), cz + Math.cos(a) * r * k * lobe];
    };
    for (let j = 0; j < rows.length; j++) {
      for (let i = 0; i <= sides; i++) {
        const p = at(i, j), u = sub(at(i + 1, j), at(i + sides - 1, j)), v = sub(at(i, Math.min(j + 1, rows.length - 1)), at(i, Math.max(j - 1, 0)));
        const n = unit(cross(u, v)), talus = j < 3 ? 1.1 : 0.9;
        s.point(p, n[1] < -0.2 ? [0, 1, 0] : n, [(i / sides) * Math.round((r * 7) / 26), -p[1] / 26], [talus, talus * 0.8, talus * 0.7].map((q) => clamp(q)) as V3);
      }
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < sides; i++) {
      const p = first + j * (sides + 1) + i, q = p + sides + 1;
      s.idx.push(p, p + 1, q + 1, p, q + 1, q);
    }
  }
  s.add(b, 'NOCOL_Hills', rock, true);
}

// --------------------------------------------------------------------- sky

/** Reads a Radiance picture: colours as numbers without an upper limit. */
export function radiance(path: string): { width: number; height: number; data: Float32Array } {
  const file = readFileSync(path);
  const text = file.toString('latin1', 0, 2048), size = /-Y (\d+) \+X (\d+)\n/.exec(text)!;
  const height = Number(size[1]), width = Number(size[2]), data = new Float32Array(width * height * 3);
  let at = size.index + size[0].length;
  const row = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (file[at] !== 2 || file[at + 1] !== 2) throw new Error(`${path} is not packed the way Poly Haven packs its skies`);
    at += 4;
    for (let c = 0; c < 4; c++) {
      for (let x = 0; x < width;) {
        const n = file[at++]!;
        if (n > 128) row.fill(file[at++]!, c * width + x, c * width + (x += n - 128));
        else for (let i = 0; i < n; i++) row[c * width + x++] = file[at++]!;
      }
    }
    for (let x = 0; x < width; x++) {
      const f = 2 ** (row[3 * width + x]! - 136);
      for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = row[c * width + x]! * f;
    }
  }
  return { width, height, data };
}

/** The sunset, turned so that its sun stands where the light comes from. */
async function sky(b: Builder): Promise<void> {
  const { width, height, data } = radiance(await hdri('qwantani_sunset_puresky', '2k'));
  let best = 0, sunX = 0;
  // The brightest column near the horizon, over a few degrees so that one cloud edge cannot win.
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let d = -6; d <= 6; d++) for (let y = Math.floor(height * 0.36); y < height / 2; y += 2) sum += data[(y * width + ((x + d + width) % width)) * 3]!;
    if (sum > best) { best = sum; sunX = x; }
  }
  const rows = Math.round(height * 0.52), out = Buffer.alloc(width * rows * 3);
  let mean = 0;
  for (let i = 0; i < width * (height / 2); i++) mean += (data[i * 3]! + data[i * 3 + 1]! + data[i * 3 + 2]!) / 3;
  mean /= width * (height / 2);
  let median = 0;
  { const s: number[] = []; for (let i = 0; i < width * (height / 2); i += 37) s.push(data[i * 3 + 1]!); s.sort((p, q) => p - q); median = s[s.length >> 1]!; }
  console.log(`  sky: sun at ${((sunX / width) * 360).toFixed(0)} degrees, mean ${mean.toFixed(3)}, median ${median.toFixed(3)}`);
  // Warmer and a little darker than it was: the last half hour before the sun goes.
  const k = 0.25 / median, warm = [1.1, 0.95, 0.86];
  for (let y = 0; y < rows; y++) {
    const from = Math.min(y, height / 2 - 2);
    for (let x = 0; x < width; x++) {
      const at = (from * width + x) * 3, c = warm.map((w, q) => data[at + q]! * k * w);
      // Bright parts are rolled off together, so the glow round the sun keeps its orange.
      const top = Math.max(...c), roll = top > 1e-6 ? (1 - Math.exp(-1.25 * top)) / top : 1;
      // The sun itself goes to a pale gold instead of a flat yellow.
      const pale = 1 - Math.exp(-0.45 * Math.max(0, top - 0.9));
      for (let q = 0; q < 3; q++) out[(y * width + x) * 3 + q] = Math.round(clamp(lerp(c[q]!, top * [1, 0.9, 0.7][q]!, pale) * roll) ** (1 / 2.2) * 255);
    }
  }
  const image = new Uint8Array(await sharp(out, { raw: { width, height: rows, channels: 3 } }).png().toBuffer());
  const { doc } = b;
  // The renderer lets anything called glass cast no shadow, which the sky must not.
  const material = doc.createMaterial('sky_glass').setBaseColorTexture(doc.createTexture('sky').setImage(image).setMimeType('image/png').setExtras({ photo: true })).setRoughnessFactor(1).setMetallicFactor(0);
  material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
  material.getBaseColorTextureInfo()!.setWrapT(33071);
  const s = new Shape(), R = 470, across = 64, up = 18, low = -7;
  const bearing = Math.atan2(SUN[0], -SUN[2]);
  for (let j = 0; j <= up; j++) {
    const deg = lerp(low, 90, (j / up) ** 1.2), el = (deg * Math.PI) / 180;
    for (let i = 0; i <= across; i++) {
      const a = (i / across) * Math.PI * 2, dir: V3 = [Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)];
      s.point([dir[0] * R, dir[1] * R, dir[2] * R], [-dir[0], -dir[1], -dir[2]], [(a - bearing) / (Math.PI * 2) + sunX / width, clamp((90 - deg) / 180 / 0.52, 0.002, 0.985)]);
    }
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
    const p = j * (across + 1) + i, q = p + across + 1;
    s.idx.push(p, p + 1, q + 1, p, q + 1, q);
  }
  s.add(b, 'NOCOL_Sky', material);
}

// ----------------------------------------------------------- things outside

/** Places tussocks and stones keep off: the buildings, the road and the ways between. */
export const clear = (x: number, z: number, margin = 0): boolean => {
  const off = (x0: number, x1: number, z0: number, z1: number) => x < x0 - margin || x > x1 + margin || z < z0 - margin || z > z1 + margin;
  return off(-12.3, 8.3, -8.4, 6) && off(-10.2, 6.2, 6, 15.6) && off(14.8, 27.4, -10.2, 4.6) && off(-28.3, -17.4, -9.2, 5.3) && off(-400, 400, ROAD[0] - 0.3, ROAD[1] + 0.3) && off(2.3, 9, -19.6, -16.4);
};

/** Where spinifex grows, and how far across half a hummock is. */
const HUMMOCKS: [number, number, number][] = [[-29.2, -21.4, 0.6], [19.6, -22, 0.55], [29, 0.5, 0.6], [-13.6, 14.6, 0.5], [34, 20.6, 0.7], [-35, 4, 0.7], [-6.4, -21.9, 0.45], [14.2, 7, 0.4], [-29.3, 8, 0.5], [28.9, -8.2, 0.5], [10.8, -10.4, 0.42], [-16.6, 6.6, 0.4], [-33, -20, 0.8], [36, -18, 0.8], [8, 25.6, 0.6], [-9, 28, 0.7], [22, 27.5, 0.6], [-27, 26, 0.6], [-20, -27, 0.7], [3, -26, 0.65], [27, -26.5, 0.7]];

/** Dry grass: clumps of blades, thick along fences and walls, thin where people walk. */
function grass(b: Builder): void {
  const rnd = random(77), straw = b.doc.createMaterial('dry_grass').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.95).setMetallicFactor(0).setDoubleSided(true);
  const s = new Shape();
  const tussock = (x: number, z: number, size: number, blades: number) => {
    const y = groundAt(x, z) - 0.02, tone = 0.75 + rnd() * 0.45;
    for (let i = 0; i < blades; i++) {
      const a = rnd() * Math.PI * 2, out = Math.sqrt(rnd()) * 0.09 * size, lean = 0.16 + rnd() * 0.5, h = size * (0.24 + rnd() * 0.3), w = 0.006 + rnd() * 0.007;
      const root: V3 = [x + Math.cos(a) * out, y, z + Math.sin(a) * out], side: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w];
      const along = (t: number): V3 => [root[0] + Math.cos(a) * lean * h * t * t, y + h * t * (1 - 0.18 * lean * t), root[2] + Math.sin(a) * lean * h * t * t];
      // Lit mostly from above, as a clump is, instead of blade by blade.
      const n = unit([Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5]), k = tone * (0.8 + rnd() * 0.4);
      const shade = (t: number): V3 => [0.52 * k * lerp(0.35, 1, t), 0.38 * k * lerp(0.32, 1, t), 0.19 * k * lerp(0.3, 1, t)];
      const p: number[] = [];
      for (const [t, f] of [[0, 1], [0.55, 0.8]] as const) {
        const c = along(t);
        p.push(s.point([c[0] - side[0] * f, c[1], c[2] - side[2] * f], n, [0, 0], shade(t)), s.point([c[0] + side[0] * f, c[1], c[2] + side[2] * f], n, [0, 0], shade(t)));
      }
      p.push(s.point(along(1), n, [0, 0], shade(1)));
      s.idx.push(p[0]!, p[1]!, p[3]!, p[0]!, p[3]!, p[2]!, p[2]!, p[3]!, p[4]!);
    }
  };
  for (let i = 0, done = 0; i < 4000 && done < 330; i++) {
    const x = lerp(-38, 38, rnd()), z = lerp(-31, 33, rnd());
    if (!clear(x, z, 0.1)) continue;
    const edge = smooth(5, 0, Math.min(Math.abs(Math.abs(x) - 30), Math.abs(z + 23), Math.abs(z - 23.6)));
    if (rnd() > 0.12 + 0.55 * edge + 0.9 * smooth(0.5, 0.66, fbm(x / 5 + 8, z / 5, 3, 3))) continue;
    tussock(x, z, 0.7 + rnd() * 0.75, 15 + Math.floor(rnd() * 13));
    done++;
  }
  // Along the feet of the walls, where water runs off.
  for (const [x0, z0, x1, z1] of [[-12.3, -8.3, 8, -8.3], [14.7, -10, 14.7, -4.4], [27.3, -10, 27.3, 3], [-28.3, -9, -28.3, 5], [-28, -9.3, -20, -9.3], [15, -10.3, 27, -10.3]] as const) {
    for (let t = 0.02; t < 1; t += 0.05 + rnd() * 0.09) if (rnd() < 0.62) tussock(lerp(x0, x1, t), lerp(z0, z1, t), 0.5 + rnd() * 0.5, 13);
  }
  // Spinifex: round, spiky hummocks, grey-green at the heart and straw at the tips.
  for (const [x, z, size] of HUMMOCKS) {
    const y = groundAt(x, z) - 0.04;
    for (let i = 0; i < 230; i++) {
      const a = rnd() * Math.PI * 2, el = Math.acos(1 - rnd() * 0.97), long = size * (0.75 + rnd() * 0.35), w = 0.005 + rnd() * 0.005;
      const d: V3 = [Math.cos(a) * Math.sin(el), Math.cos(el) * 0.82 + 0.06, Math.sin(a) * Math.sin(el)], root = 0.22, side: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w], k = 0.75 + rnd() * 0.5;
      const at = (t: number, f: number): V3 => [x + d[0] * long * t + side[0] * f, y + d[1] * long * t, z + d[2] * long * t + side[2] * f];
      const n = unit([d[0], d[1] + 0.35, d[2]]), dark: V3 = [0.12 * k, 0.12 * k, 0.05 * k], tip: V3 = [0.5 * k, 0.42 * k, 0.2 * k];
      const p = [s.point(at(root, -1.6), n, [0, 0], dark), s.point(at(root, 1.6), n, [0, 0], dark), s.point(at(1, 0), n, [0, 0], tip)];
      s.idx.push(p[0]!, p[1]!, p[2]!);
    }
  }
  console.log(`  grass: ${s.triangles} triangles`);
  s.add(b, 'NOCOL_Grass', straw, true);
}

function fences(b: Builder, timber: Material, steel: Material): void {
  const posts = new Shape(), wires = new Shape(), rnd = random(5);
  const run = (a: P2, c: P2) => {
    const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 3.1));
    let last: V3[] | null = null;
    for (let i = 0; i <= n; i++) {
      const x = lerp(a[0], c[0], i / n), z = lerp(a[1], c[1], i / n), y = ground(x, z), lx = (rnd() - 0.5) * 0.1, lz = (rnd() - 0.5) * 0.1;
      posts.beam([x, y - 0.2, z], [x + lx, y + 1.22 + rnd() * 0.12, z + lz], 0.1, 0.09, 0.8);
      const now = [0.42, 0.78, 1.12].map((h) => [x + (lx * h) / 1.2, y + h, z + (lz * h) / 1.2] as V3);
      if (last) now.forEach((p, k) => wires.beam(last![k]!, p, 0.012, 0.012));
      last = now;
    }
  };
  const E = EDGE.x + 0.25, N = EDGE.north - 0.25, S = EDGE.south + 0.25;
  run([-E, N], [E, N]);
  run([-E, N], [-E, ROAD[0] - 0.9]);
  run([E, N], [E, ROAD[0] - 0.9]);
  run([-70, S], [70, S]);
  // The power line follows the highway.
  const poles = [-88, -56, -24, 9, 41, 73, 105], z = 26.6;
  const tops = poles.map((x) => {
    const y = ground(x, z);
    posts.beam([x, y - 0.4, z], [x, y + 7.6, z], 0.22, 0.22, 1.2);
    posts.beam([x, y + 7.05, z - 1.05], [x, y + 7.05, z + 1.05], 0.1, 0.12, 1.2);
    return [-0.95, 0.35, 0.95].map((d) => [x, y + 7.2, z + d] as V3);
  });
  for (let i = 0; i + 1 < tops.length; i++) {
    tops[i]!.forEach((a, k) => {
      const c = tops[i + 1]![k]!;
      for (let t = 0; t < 8; t++) {
        const at = (u: number): V3 => [lerp(a[0], c[0], u), lerp(a[1], c[1], u) - 4 * 0.75 * u * (1 - u), lerp(a[2], c[2], u)];
        wires.beam(at(t / 8), at((t + 1) / 8), 0.022, 0.022);
      }
    });
  }
  posts.add(b, 'NOCOL_Posts', timber);
  wires.add(b, 'NOCOL_Wires', steel);
}

/** A wind pump on a lattice tower. */
function windPump(b: Builder, steel: Material): void {
  const s = new Shape(), [x, z] = WINDMILL, top = 8.4;
  const leg = (i: number, y: number): V3 => {
    const r = lerp(1.0, 0.16, y / top), [sx, sz] = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)[i % 4]!;
    return [x + sx * r, y, z + sz * r];
  };
  const y0 = groundAt(x, z) - 0.3;
  for (let i = 0; i < 4; i++) {
    s.beam([leg(i, 0)[0], y0, leg(i, 0)[2]], leg(i, top), 0.07, 0.07, 0.8);
    const levels = [2.5, 4.4, 6, 7.4];
    levels.forEach((y, j) => {
      s.beam(leg(i, y), leg(i + 1, y), 0.045, 0.045, 0.8);
      const under = j ? levels[j - 1]! : 0.3;
      if (j) s.beam(leg(i, under), leg(i + 1, y), 0.025, 0.025, 0.8);
    });
  }
  // The wheel faces the evening wind from the south-west.
  const hub: V3 = [x, top + 0.35, z], f = unit([-0.6, 0, 0.8]), side = cross([0, 1, 0], f);
  const at = (r: number, a: number, out: number): V3 => [0, 1, 2].map((k) => hub[k]! + f[k]! * (0.45 + out) + side[k]! * Math.cos(a) * r + (k === 1 ? Math.sin(a) * r : 0)) as V3;
  s.beam([hub[0] + f[0] * 0.5, hub[1], hub[2] + f[2] * 0.5], [hub[0] - f[0] * 2.1, hub[1], hub[2] - f[2] * 2.1], 0.07, 0.07, 0.8);
  s.beam([x, top - 0.1, z], hub, 0.14, 0.14, 0.8);
  const blades = 18;
  for (let i = 0; i < blades; i++) {
    // Two blades are gone, and one hangs bent.
    if (i === 4 || i === 11) continue;
    const a = (i / blades) * Math.PI * 2 + 0.1, half = 0.11, bent = i === 7 ? 0.3 : 0;
    const q: [V3, V3, V3, V3] = [at(0.42, a - half * 0.8, -0.03), at(0.42, a + half * 0.8, 0.03), at(1.55, a + half, 0.11 + bent), at(1.55, a - half, -0.09 + bent)];
    const uv: [P2, P2, P2, P2] = [[0, 0], [0.2, 0], [0.4, 1.1], [0, 1.1]];
    s.quad(q, uv);
    s.quad([q[1], q[0], q[3], q[2]], uv);
  }
  for (const r of [0.75, 1.42]) for (let i = 0; i < 24; i++) s.beam(at(r, (i / 24) * Math.PI * 2, -0.04), at(r, ((i + 1) / 24) * Math.PI * 2, -0.04), 0.03, 0.03, 0.8);
  const vane = (d: number, h: number): V3 => [hub[0] - f[0] * d, hub[1] + h, hub[2] - f[2] * d];
  const tail: [V3, V3, V3, V3] = [vane(1.3, -0.25), vane(2.5, -0.5), vane(2.5, 0.5), vane(1.3, 0.25)], uv: [P2, P2, P2, P2] = [[0, 0], [1, 0], [1, 0.8], [0, 0.8]];
  s.quad(tail, uv);
  s.quad([tail[1], tail[0], tail[3], tail[2]], [uv[1], uv[0], uv[3], uv[2]]);
  s.add(b, 'NOCOL_Wind_Pump', steel);
}

function waterTank(b: Builder, iron: Material, timber: Material, steel: Material): void {
  const [x, z] = TANK, stand = new Shape(), tank = new Shape(), pipe = new Shape(), y0 = groundAt(x, z) - 0.3;
  const c = ([[-1.15, -1.15], [1.15, -1.15], [1.15, 1.15], [-1.15, 1.15]] as P2[]);
  c.forEach(([a, d], i) => {
    const [e, f] = c[(i + 1) % 4]!;
    stand.beam([x + a, y0, z + d], [x + a, 2.55, z + d], 0.18, 0.18, 1);
    stand.beam([x + a, 2.45, z + d], [x + e, 2.45, z + f], 0.12, 0.2, 1);
    stand.beam([x + a, 1.95, z + d], [x + lerp(a, e, 0.28), 2.4, z + lerp(d, f, 0.28)], 0.08, 0.1, 1);
    stand.beam([x + e, 1.95, z + f], [x + lerp(e, a, 0.28), 2.4, z + lerp(f, d, 0.28)], 0.08, 0.1, 1);
  });
  for (let i = -5; i <= 5; i++) stand.beam([x - 1.5, 2.6, z + i * 0.28], [x + 1.5, 2.6, z + i * 0.28], 0.25, 0.07, 1);
  // The iron's ribs run round a tank.
  tank.tube(x, z, 2.64, 4.75, 1.36, 1.36, 28, 2);
  for (let i = 0; i < tank.uv.length; i += 2) [tank.uv[i], tank.uv[i + 1]] = [tank.uv[i + 1]! * 2.2, tank.uv[i]! * 1.5];
  tank.tube(x, z, 4.75, 5.15, 1.44, 0.02, 28, 2);
  pipe.beam([x + 0.9, 2.7, z + 0.9], [x + 0.9, y0, z + 0.9], 0.06, 0.06);
  stand.add(b, 'NOCOL_Tank_Stand', timber);
  tank.add(b, 'NOCOL_Water_Tank', iron);
  pipe.add(b, 'NOCOL_Tank_Pipe', steel);
}

// ------------------------------------------------------------------- signs

interface Sign { x: number; y: number; w: number; h: number }
const SIDE = 1024;
const SIGNS = {
  house: { x: 0, y: 0, w: 1024, h: 176 }, canopy: { x: 0, y: 180, w: 1024, h: 84 }, pylon: { x: 0, y: 270, w: 330, h: 500 }, next: { x: 336, y: 270, w: 440, h: 250 },
  roos: { x: 782, y: 270, w: 242, h: 242 }, motel: { x: 336, y: 526, w: 440, h: 130 }, beer: { x: 782, y: 518, w: 242, h: 176 }, pies: { x: 336, y: 662, w: 440, h: 108 },
  tyres: { x: 0, y: 776, w: 700, h: 120 }, bar: { x: 706, y: 776, w: 318, h: 120 }, room1: { x: 782, y: 700, w: 72, h: 70 }, room2: { x: 860, y: 700, w: 72, h: 70 }, room3: { x: 938, y: 700, w: 72, h: 70 },
  menu: { x: 0, y: 902, w: 480, h: 122 }, tow: { x: 486, y: 902, w: 538, h: 122 },
} satisfies Record<string, Sign>;

function signArt(): string {
  const plate = (s: Sign, fill: string, edge: string | null) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${fill}"/>${edge ? `<rect x="${s.x + 9}" y="${s.y + 9}" width="${s.w - 18}" height="${s.h - 18}" rx="8" fill="none" stroke="${edge}" stroke-width="5"/>` : ''}`;
  const text = (s: Sign, t: string, fx: number, fy: number, size: number, color: string, weight = 1.1, squash = 0.85) => lettering({ text: t, x: s.x + s.w * fx, y: s.y + s.h * fy, size, color, weight, squash });
  const cream = '#efe0bd', red = '#8f1f13', ink = '#2a1c14', S = SIGNS;
  // A kangaroo in a few curves.
  const roo = `<g transform="translate(${S.roos.x + 121} ${S.roos.y + 104}) scale(0.92)" fill="#17120d"><path d="M34,-62 l6,-20 l5,18 l9,-14 l-2,20 q14,6 16,14 q-8,8 -20,6 q-4,16 -8,24 l12,14 l-5,5 l-16,-14 q-4,18 -14,26 q14,8 8,22 l26,16 l-2,6 l-36,-8 q-4,-18 -20,-24 q-22,6 -44,26 q-20,18 -34,18 q22,-12 30,-32 q10,-32 36,-54 q24,-20 40,-22 z"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}">
    <rect width="${SIDE}" height="${SIDE}" fill="#4a3a30"/>
    ${plate(S.house, red, cream)}${text(S.house, 'RED DIRT ROADHOUSE', 0.5, 0.5, 86, cream, 1.3, 0.62)}
    ${plate(S.canopy, '#7c1a10', null)}${text(S.canopy, 'RED DIRT FUEL CO.', 0.5, 0.5, 52, cream, 1.2, 0.95)}
    ${plate(S.pylon, cream, red)}${text(S.pylon, 'FUEL', 0.5, 0.17, 100, red, 1.4, 0.72)}${text(S.pylon, 'SUPER', 0.27, 0.4, 32, ink)}${text(S.pylon, '39.9', 0.71, 0.4, 56, ink, 1.1, 0.8)}
    ${text(S.pylon, 'DIESEL', 0.28, 0.55, 32, ink)}${text(S.pylon, '36.4', 0.71, 0.55, 56, ink, 1.1, 0.8)}<rect x="24" y="592" width="282" height="4" fill="${red}"/>
    ${text(S.pylon, 'ICE  BAIT', 0.5, 0.74, 44, red)}${text(S.pylon, 'OPEN 7 DAYS', 0.5, 0.88, 34, ink)}
    ${plate(S.next, '#1d5a3a', '#e8e4d4')}${text(S.next, 'NEXT FUEL', 0.5, 0.3, 54, '#e8e4d4')}${text(S.next, '412 KM', 0.5, 0.68, 74, '#e8e4d4', 1.1)}
    ${plate(S.roos, '#d69a1c', '#17120d')}${roo}${text(S.roos, 'NEXT 96 KM', 0.5, 0.86, 26, '#17120d', 1.1, 0.8)}
    ${plate(S.motel, '#215a5c', cream)}${text(S.motel, 'MOTEL', 0.5, 0.5, 72, cream, 1.25)}
    ${plate(S.beer, cream, '#215a5c')}${text(S.beer, 'COLD', 0.5, 0.31, 54, '#215a5c', 1.3)}${text(S.beer, 'BEER', 0.5, 0.69, 54, red, 1.3)}
    ${plate(S.pies, '#d9a83a', null)}${text(S.pies, 'PIES & ICE', 0.5, 0.5, 58, red, 1.25)}
    ${plate(S.tyres, cream, ink)}${text(S.tyres, 'TYRES & REPAIRS', 0.5, 0.5, 60, ink, 1.25)}
    ${plate(S.bar, '#2b1a12', '#d9a83a')}${text(S.bar, 'BAR', 0.5, 0.5, 64, '#e0a83c', 1.3, 1.1)}
    ${(['room1', 'room2', 'room3'] as const).map((k, i) => plate(S[k], cream, null) + text(S[k], String(i + 1), 0.5, 0.5, 44, ink, 1.2)).join('')}
    ${plate(S.menu, '#1c1a18', '#6a5236')}${text(S.menu, 'PIE $2  BURGER $4', 0.5, 0.33, 28, '#e4ddcb', 0.8)}${text(S.menu, 'EMU EGG - ASK FIRST', 0.5, 0.68, 26, '#e0b45c', 0.8)}
    ${plate(S.tow, '#c9b48c', null)}${text(S.tow, "IF IT WON'T GO", 0.5, 0.3, 34, ink)}${text(S.tow, 'IT STAYS OUT BACK', 0.5, 0.7, 34, red)}
  </svg>`;
}

/** Paints the signs, then lets forty years of sun and dust at them. */
async function signs(b: Builder, steel: Material, timber: Material): Promise<void> {
  const art = await sharp(Buffer.from(signArt())).removeAlpha().raw().toBuffer(), rust = await scan(await texture('rusty_metal_04'));
  const color = Buffer.alloc(SIDE * SIDE * 3), arm = Buffer.alloc(SIDE * SIDE * 3, 255);
  const boards = Object.values(SIGNS) as Sign[];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const at = (y * SIDE + x) * 3, r = pick(rust, x / 700, y / 700), grain = (r.color[0] + r.color[1] + r.color[2]) / 3;
      const s = boards.find((q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h);
      const rim = s ? Math.min(x - s.x, s.x + s.w - x, y - s.y, s.y + s.h - y) : 0;
      const eaten = smooth(0.55, 0.62, fbm(x / 95, y / 95, 4, 5) * 0.7 + (grain - 0.35) * 0.4 + 0.2 * smooth(26, 0, rim) + 0.09), fade = 0.86 + 0.24 * (fbm(x / 40, y / 160, 8, 4) - 0.5);
      for (let k = 0; k < 3; k++) color[at + k] = Math.round(clamp(lerp(((art[at + k]! / 255) * 0.92 + 0.03) * fade, r.color[k]!, eaten * 0.95)) * 255);
      arm[at + 1] = Math.round(lerp(0.5, 0.92, eaten) * 255);
      arm[at + 2] = 0;
    }
  }
  const png = async (data: Buffer, size: number) => new Uint8Array(await sharp(data, { raw: { width: SIDE, height: SIDE, channels: 3 } }).resize(size, size).png().toBuffer());
  const { doc } = b;
  const paint = doc.createMaterial('signs').setBaseColorTexture(doc.createTexture('signs_color').setImage(await png(color, SIDE)).setMimeType('image/png'))
    .setMetallicRoughnessTexture(doc.createTexture('signs_arm').setImage(await png(arm, SIDE / 4)).setMimeType('image/png')).setRoughnessFactor(1).setMetallicFactor(0);
  const faces = new Shape(), back = new Shape(), posts = new Shape();
  /** A board with its middle at `at`, `w` metres wide, facing `yaw` (0 is south). `both` paints its back as well. */
  const hang = (key: keyof typeof SIGNS, at: V3, w: number, yaw: number, both = false, boxed = 0.03) => {
    const s = SIGNS[key], h = (w * s.h) / s.w, r: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], f: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
    const p = (i: number, j: number, d: number): V3 => [at[0] + (r[0] * i * w) / 2 + f[0] * d, at[1] + (j * h) / 2, at[2] + (r[2] * i * w) / 2 + f[2] * d];
    const u = (i: number) => (s.x + 1 + (s.w - 2) * i) / SIDE, v = (j: number) => (s.y + 1 + (s.h - 2) * j) / SIDE;
    const uv: [P2, P2, P2, P2] = [[u(0), v(1)], [u(1), v(1)], [u(1), v(0)], [u(0), v(0)]];
    faces.quad([p(-1, -1, boxed), p(1, -1, boxed), p(1, 1, boxed), p(-1, 1, boxed)], uv);
    if (both) faces.quad([p(1, -1, -boxed), p(-1, -1, -boxed), p(-1, 1, -boxed), p(1, 1, -boxed)], uv);
    else back.quad([p(1, -1, 0), p(-1, -1, 0), p(-1, 1, 0), p(1, 1, 0)], [[0, 0], [w, 0], [w, h], [0, h]]);
    for (const [a, c] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) {
      const o = both ? -boxed : 0;
      back.quad([p(a[0], a[1], o), p(c[0], c[1], o), p(c[0], c[1], boxed), p(a[0], a[1], boxed)], [[0, 0], [w, 0], [w, 0.1], [0, 0.1]]);
    }
  };
  // On the verandah's roof, held up from behind.
  hang('house', [-2, 3.92, 4.6], 9.2, 0, false, 0.06);
  for (const x of [-6, -2, 2]) posts.beam([x, 4.5, 4.55], [x, 3.0, 3.6], 0.07, 0.07);
  for (const x of [-6, -2, 2]) posts.beam([x, 2.9, 4.55], [x, 4.6, 4.55], 0.07, 0.07);
  hang('canopy', [-2, 4.525, 13.93], 5.2, 0);
  hang('canopy', [-9.63, 4.525, 10.8], 5.2, -Math.PI / 2);
  // The tall sign by the highway.
  hang('pylon', [9.6, 4.3, 14.4], 2, Math.PI / 2, true, 0.09);
  for (const z of [13.7, 15.1]) back.beam([9.6, -0.2, z], [9.6, 5.85, z], 0.12, 0.12);
  hang('next', [25.8, 1.95, 14.9], 2.3, -Math.PI / 2 + 0.12);
  for (const z of [14.2, 15.6]) back.beam([25.83 + (z - 14.9) * 0.12, -0.2, z], [25.83 + (z - 14.9) * 0.12, 2.6, z], 0.07, 0.07);
  hang('roos', [-26.5, 1.9, 23.15], 1.05, Math.PI / 2 + 0.2);
  back.beam([-26.54, -0.2, 23.15], [-26.54, 2.4, 23.15], 0.07, 0.07);
  hang('motel', [-17.36, 3.05, -2], 2.9, Math.PI / 2, true);
  for (const z of [-3.1, -0.9]) posts.beam([-17.4, 2.66, z], [-17.4, 3.4, z], 0.05, 0.05);
  hang('beer', [-3.1, 1.75, 3.0], 0.66, 0);
  hang('bar', [5, 2.42 + FLOOR + 0.24, 3.0], 1.1, 0);
  hang('pies', [-9, 2.72, 3.0], 1.7, 0);
  hang('tyres', [21, 4.36, 3.0], 5.4, 0);
  hang('tow', [14.97, 2.95, -4.9], 2.3, -Math.PI / 2);
  hang('menu', [-6.2, 2.45, -2.2], 2.1, 0);
  [-6.6, -1.975, 2.625].forEach((z, i) => hang((['room1', 'room2', 'room3'] as const)[i]!, [-20, 2.0, z - 0.1], 0.26, Math.PI / 2, false, 0.02));
  faces.add(b, 'NOCOL_Signs', paint);
  back.add(b, 'NOCOL_Sign_Backs', steel);
  posts.add(b, 'NOCOL_Sign_Posts', timber);
}

// ------------------------------------------------------- what the shop sells

/** Ten made-up labels, five for tins and five for packets, side by side. */
function labelArt(): string {
  const W = 200, H = 256;
  const all: [string, string, string, string, string][] = [
    ['#8f1f13', '#efe0bd', 'BEANS', 'IN SAUCE', '#efe0bd'], ['#24506b', '#e9dfc6', 'PEACHES', 'IN SYRUP', '#d9862c'], ['#c9992c', '#7c1a10', 'STEW', 'BEEF', '#efe0bd'], ['#2c5a38', '#efe0bd', 'PEAS', 'GARDEN', '#9cb85a'], ['#d8ccb0', '#8f1f13', 'MILK', 'POWDER', '#24506b'],
    ['#d9b45a', '#5a2a14', 'TEA', 'BUSH BLEND', '#8f1f13'], ['#dcd2bc', '#24506b', 'FLOUR', 'PLAIN', '#24506b'], ['#a3381c', '#f0dca8', 'BISCUITS', 'GINGER', '#d9b45a'], ['#35606b', '#f0e6cc', 'SOAP', 'FLAKES', '#d9d0bc'], ['#6b3a20', '#f0dca8', 'COCOA', 'RICH', '#c9992c'],
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 5}" height="${H * 2}">${all.map(([ground, ink, name, kind, dot], i) => {
    const x = (i % 5) * W, y = Math.floor(i / 5) * H;
    return `<rect x="${x}" y="${y}" width="${W}" height="${H}" fill="${ground}"/><rect x="${x}" y="${y + 24}" width="${W}" height="8" fill="${ink}"/><rect x="${x}" y="${y + H - 32}" width="${W}" height="8" fill="${ink}"/>
      <circle cx="${x + W / 2}" cy="${y + 168}" r="38" fill="${dot}"/><circle cx="${x + W / 2}" cy="${y + 168}" r="30" fill="none" stroke="${ground}" stroke-width="3"/>
      ${lettering({ text: name, x: x + W / 2, y: y + 74, size: name.length > 6 ? 30 : 42, color: ink, weight: 1.3, squash: 0.72 })}${lettering({ text: kind, x: x + W / 2, y: y + 114, size: 17, color: ink, weight: 1, squash: 0.8 })}`;
  }).join('')}</svg>`;
}

/** Tins and packets on the shop's shelves, all in one piece. */
async function goods(b: Builder, list: Good[]): Promise<void> {
  const size = 1024, raw = await sharp(Buffer.from(labelArt())).resize(size, 512, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  // Years on a shelf in the sun: faded, scuffed, and dusty at the top.
  for (let y = 0; y < 512; y++) for (let x = 0; x < size; x++) for (let k = 0; k < 3; k++) {
    const at = (y * size + x) * 3 + k, scuff = smooth(0.66, 0.74, fbm(x / 16, y / 22, 3, 4)) * 0.35;
    raw[at] = Math.round(clamp(lerp((raw[at]! / 255) * 0.84 + 0.05, [0.62, 0.55, 0.45][k]!, scuff) * (0.92 + 0.16 * fbm(x / 50, y / 90, 7, 3))) * 255);
  }
  const { doc } = b, image = new Uint8Array(await sharp(raw, { raw: { width: size, height: 512, channels: 3 } }).png().toBuffer());
  const paper = doc.createMaterial('labels').setBaseColorTexture(doc.createTexture('labels_color').setImage(image).setMimeType('image/png')).setRoughnessFactor(0.62).setMetallicFactor(0);
  const s = new Shape(), lids = new Shape();
  for (const g of list) {
    const u0 = (g.label % 5) / 5 + 0.003, u1 = u0 + 0.194, v0 = Math.floor(g.label / 5) / 2 + 0.004, v1 = v0 + 0.492, y1 = g.y + g.h, f = g.front;
    if (g.round) {
      const sides = 12, r = g.w / 2, first = s.pos.length / 3, turn = ((g.x * 97) % 1) * 1.4 - 0.7;
      for (let i = 0; i <= sides; i++) {
        // The label goes round twice, so one print faces the customer.
        const a = (i / sides) * Math.PI * 2 + turn, n: V3 = [Math.sin(a) * f, 0, Math.cos(a) * f], half = ((i / sides) * 2 + 0.5) % 2, u = lerp(u0, u1, half > 1 ? 2 - half : half);
        s.point([g.x + n[0] * r, g.y, g.z + n[2] * r], n, [u, v1]);
        s.point([g.x + n[0] * r, y1, g.z + n[2] * r], n, [u, v0]);
      }
      for (let i = 0; i < sides; i++) { const p = first + i * 2; s.idx.push(p, p + 2, p + 3, p, p + 3, p + 1); }
      const c = lids.point([g.x, y1 - 0.003, g.z], [0, 1, 0], [0, 0]);
      const ring = Array.from({ length: sides }, (_, i) => lids.point([g.x + Math.sin((i / sides) * Math.PI * 2) * r, y1, g.z + Math.cos((i / sides) * Math.PI * 2) * r], [0, 1, 0], [Math.sin(i) * 0.05, Math.cos(i) * 0.05]));
      ring.forEach((p, i) => lids.idx.push(c, p, ring[(i + 1) % sides]!));
      continue;
    }
    const x = g.w / 2, z = g.d / 2, at = (i: number, y: number, k: number): V3 => [g.x + i * x * f, y, g.z + k * z * f], edge = u0 + 0.004;
    s.quad([at(-1, g.y, 1), at(1, g.y, 1), at(1, y1, 1), at(-1, y1, 1)], [[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
    s.quad([at(1, g.y, 1), at(1, g.y, -1), at(1, y1, -1), at(1, y1, 1)], [[u0, v1], [edge, v1], [edge, v0], [u0, v0]]);
    s.quad([at(-1, g.y, -1), at(-1, g.y, 1), at(-1, y1, 1), at(-1, y1, -1)], [[u0, v1], [edge, v1], [edge, v0], [u0, v0]]);
    s.quad([at(-1, y1, 1), at(1, y1, 1), at(1, y1, -1), at(-1, y1, -1)], [[u0, v0 + 0.02], [u1, v0 + 0.02], [u1, v0], [u0, v0]]);
  }
  s.add(b, 'NOCOL_Goods', paper);
  lids.add(b, 'NOCOL_Goods_Lids', doc.createMaterial('tinplate').setBaseColorFactor([0.42, 0.4, 0.36, 1]).setRoughnessFactor(0.42).setMetallicFactor(0.8));
}

/** Draws all of it. `material` gives the building's surfaces, some of which are used here again. */
export async function drawLand(b: Builder, map: Roadhouse, material: (id: 'timber' | 'rust' | 'iron') => Material): Promise<void> {
  const dirt = b.surface('dirt', await texture('red_sand'), {}), rock = b.surface('mesa', await texture('cliff_side'), { tint: [0.95, 0.62, 0.46] });
  // Far things are lit through a lot of dusty air.
  rock.setEmissiveFactor([0.17, 0.085, 0.06]);
  drawnGround(b, dirt);
  hills(b, rock);
  await sky(b);
  grass(b);
  fences(b, material('timber'), material('rust'));
  windPump(b, material('rust'));
  waterTank(b, material('iron'), material('timber'), material('rust'));
  await signs(b, material('rust'), material('timber'));
  await goods(b, map.goods);
}
