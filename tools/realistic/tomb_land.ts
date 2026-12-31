/**
 * Everything of the Sunken Tomb that is neither a box nor a scan: sand out to
 * the dunes on the horizon, the cliff with the temple's front, the noon sky,
 * drifts, pillars, fire bowls, tent poles and ropes.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Material } from '@gltf-transform/core';
import { KHRMaterialsUnlit } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { CACHE, hdri, texture, type TextureSet } from './fetch.ts';
import type { Builder, V3 } from './kit.ts';
import { Shape } from './roadhouse_land.ts';
import { clamp, fbm, lerp, noise, random, smooth } from './sculpt.ts';
import { BREACH, cliffZ, DEEP, FRONT, ground, gridX, gridZ, inHole, type P2, SUN, type SurfaceId, type Tomb, TRENCH, PIT, TUNNEL } from './tomb_plan.ts';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The same scan with other colours: less orange, or paler. */
export async function recoloured(set: TextureSet, name: string, saturation: number, brightness: number): Promise<TextureSet> {
  const dir = join(CACHE, 'tomb'), file = join(dir, `${name}-${createHash('sha256').update(`${set.color}${saturation}${brightness}`).digest('hex').slice(0, 8)}.jpg`);
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, await sharp(set.color).modulate({ saturation, brightness }).jpeg({ quality: 93 }).toBuffer());
  }
  return { ...set, color: file };
}

/** Triangles that are solid from both sides and never drawn. */
function solidMesh(b: Builder, name: string, pos: number[], idx: number[]): void {
  const { doc } = b, buffer = doc.getRoot().listBuffers()[0]!;
  const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array([...idx, ...[...idx].reverse()])).setBuffer(buffer));
  b.scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}

// ------------------------------------------------------------------- cliff

/** Rows of the cliff, from below the sand to its brow, and how far back each lies behind the last one. */
const ROWS = [-0.6, 0.3, 1.2, 2.2, 3.3, 4.5, 5.7, 6.9, FRONT.top, 9.2, 10.5, 11.9, 13.4, 15];
const cliffXs = (): number[] => {
  const near = Array.from({ length: 53 }, (_, i) => -32.5 + i * 1.25).filter((x) => Math.abs(Math.abs(x) - FRONT.half) > 0.7);
  const far = [35, 38, 42, 47, 53, 60, 68, 78, 90];
  return [...near, ...far, ...far.map((x) => -x), -FRONT.half, FRONT.half].sort((a, b) => a - b);
};
const cliffAt = (x: number, y: number): V3 => {
  // The brow is ragged, but only above where anybody could be.
  const top = y > 9 ? (y - 9) * (0.55 + 0.9 * fbm(x / 13 + 7, 2, 0, 3)) + 9 : y;
  // Far out to the sides it sinks away under the dunes.
  return [x, top * lerp(0.05, 1, smooth(92, 52, Math.abs(x))), cliffZ(x, y)];
};

/** The solid cliff: the very triangles that are drawn. */
export function solidCliff(b: Builder): void {
  const xs = cliffXs().filter((x) => Math.abs(x) <= 32), pos: number[] = [], idx: number[] = [];
  for (const y of ROWS) for (const x of xs) pos.push(...cliffAt(x, y));
  const w = xs.length;
  for (let j = 0; j + 1 < ROWS.length; j++) for (let i = 0; i + 1 < w; i++) {
    if (ROWS[j + 1]! <= FRONT.top && Math.abs((xs[i]! + xs[i + 1]!) / 2) < FRONT.half) continue;
    const a = j * w + i, c = a + w + 1;
    idx.push(a, a + 1, c, a, c, a + w);
  }
  // The two cheeks beside the temple's front.
  for (const s of [-1, 1]) for (let j = 0; j < ROWS.indexOf(FRONT.top); j++) {
    const at = pos.length / 3, [y0, y1] = [ROWS[j]!, ROWS[j + 1]!];
    pos.push(...cliffAt(s * FRONT.half, y0), ...cliffAt(s * FRONT.half, y1), s * FRONT.half, y1, FRONT.z - 0.4, s * FRONT.half, y0, FRONT.z - 0.4);
    idx.push(...(s < 0 ? [at, at + 3, at + 2, at, at + 2, at + 1] : [at, at + 1, at + 2, at, at + 2, at + 3]));
  }
  solidMesh(b, 'COL_Cliff', pos, idx);
}

function drawnCliff(b: Builder, rock: Material): void {
  const s = new Shape(), xs = cliffXs(), w = xs.length, T = 5.5;
  const plateau: [number, number][] = [[1.5, 0.5], [6, 1.3], [16, 2.4], [40, 5], [90, 6]];
  const rows = ROWS.length + plateau.length, along: number[] = [0];
  for (let i = 1; i < w; i++) along.push(along[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, cliffZ(xs[i]!, 0) - cliffZ(xs[i - 1]!, 0)));
  const at = (i: number, j: number): V3 => {
    const x = xs[clamp(i, 0, w - 1)]!;
    if (j < ROWS.length) return cliffAt(x, ROWS[j]!);
    const brow = cliffAt(x, 15), [back, up] = plateau[j - ROWS.length]!;
    return [x * (1 + back / 90), brow[1] + up * (0.4 + fbm(x / 20, back / 9, 4, 3)), brow[2] - back];
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) {
    const p = at(i, j), n = unit(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, Math.min(rows - 1, j + 1)), at(i, Math.max(0, j - 1)))));
    const k = lerp(0.7, 1.12, fbm(p[0] / 9, p[1] / 1.6 + 30, 0, 4)) * lerp(0.82, 1.06, noise(p[0] / 40, p[1] / 2.1, 8)) * lerp(0.8, 1, smooth(-0.3, 1.2, p[1]));
    s.point(p, n, [along[i]! / T, j < ROWS.length ? -p[1] / T : (p[2] + 4) / T], [clamp(k), clamp(k * 0.99), clamp(k * 0.97)]);
  }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < w; i++) {
    if (j + 1 < ROWS.length && ROWS[j + 1]! <= FRONT.top && Math.abs((xs[i]! + xs[i + 1]!) / 2) < FRONT.half) continue;
    const a = j * w + i, c = a + w + 1;
    s.idx.push(a, a + 1, c, a, c, a + w);
  }
  for (const e of [-1, 1]) for (let j = 0; j < ROWS.indexOf(FRONT.top); j++) {
    const [y0, y1] = [ROWS[j]!, ROWS[j + 1]!], x = e * FRONT.half, z = FRONT.z - 0.4;
    const q: [V3, V3, V3, V3] = e < 0 ? [[x, y0, z], cliffAt(x, y0), cliffAt(x, y1), [x, y1, z]].map((p) => p as V3).reverse() as [V3, V3, V3, V3] : [[x, y0, z], [x, y1, z], cliffAt(x, y1), cliffAt(x, y0)].reverse() as [V3, V3, V3, V3];
    s.quad(q, q.map((p) => [p[2] / T, -p[1] / T]) as [P2, P2, P2, P2], [0.9, 0.89, 0.87]);
  }
  // Under the overhang.
  for (let i = 0; i + 1 < w; i++) {
    if (Math.abs((xs[i]! + xs[i + 1]!) / 2) > FRONT.half) continue;
    const [p, q] = [cliffAt(xs[i]!, FRONT.top), cliffAt(xs[i + 1]!, FRONT.top)], z = FRONT.z - 0.4;
    s.quad([p, [p[0], p[1], z], [q[0], q[1], z], q], [[p[0] / T, p[2] / T], [p[0] / T, z / T], [q[0] / T, z / T], [q[0] / T, q[2] / T]], [0.8, 0.79, 0.77]);
  }
  s.add(b, 'NOCOL_Cliff', rock, true);
}

// -------------------------------------------------------------------- sand

export function solidGround(b: Builder): void {
  const xs = gridX(), zs = gridZ(), pos: number[] = [], idx: number[] = [], w = xs.length;
  for (const z of zs) for (const x of xs) pos.push(x, ground(x, z), z);
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) {
    if (inHole((xs[i]! + xs[i + 1]!) / 2, (zs[j]! + zs[j + 1]!) / 2)) continue;
    const a = j * w + i, c = a + w + 1;
    idx.push(a, c, a + 1, a, a + w, c);
  }
  solidMesh(b, 'COL_Ground', pos, idx);
}

function drawnGround(b: Builder, sand: Material): void {
  const widen = (inner: number[]): number[] => {
    const out: number[] = [], lo = inner[0]!, hi = inner[inner.length - 1]!;
    for (let d = 1.6, at = 0; at < 340; d *= 1.2) out.push((at += d));
    return [...out.map((d) => lo - d).reverse(), ...inner, ...out.map((d) => hi + d)];
  };
  const xs = widen(gridX()), zs = [...gridZ(), ...widen(gridZ()).filter((z) => z > 25)], s = new Shape(), w = xs.length;
  for (const z of zs) for (const x of xs) {
    const e = 0.6, n = unit([ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)]);
    const near = smooth(70, 34, Math.max(Math.abs(x), Math.abs(z))), patch = fbm(x / 8 + 4, z / 8 + 60, 0, 4);
    // Darker, freshly dug earth on the heaps and round the holes.
    const dug = near * smooth(0.7, 1.6, ground(x, z)) * (Math.abs(x) < 31 && z < 26 ? 1 : 0), k = lerp(1, lerp(0.84, 1.04, smooth(0.3, 0.7, patch)), near) * lerp(1, 0.8, dug);
    s.point([x, ground(x, z), z], n, [x / 3.4, z / 3.4], [clamp(k), clamp(k * lerp(1, 0.95, dug)), clamp(k * lerp(1, 0.86, dug))]);
  }
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) {
    const x = (xs[i]! + xs[i + 1]!) / 2, z = (zs[j]! + zs[j + 1]!) / 2;
    if (inHole(x, z) || (z < FRONT.z && Math.abs(x) < FRONT.half + 0.8)) continue;
    const a = j * w + i, c = a + w + 1;
    s.idx.push(a, c, a + 1, a, a + w, c);
  }
  s.add(b, 'NOCOL_Ground', sand, true);
}

/** A sheet of sand over a height function, fading to nothing at its rim. */
function sheet(s: Shape, x: P2, z: P2, step: number, h: (x: number, z: number) => number, shade: (x: number, z: number) => number, drop = false): void {
  const nx = Math.max(2, Math.round((x[1] - x[0]) / step)), nz = Math.max(2, Math.round((z[1] - z[0]) / step)), first = s.pos.length / 3;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const px = lerp(x[0], x[1], i / nx), pz = lerp(z[0], z[1], j / nz), e = step / 2, k = shade(px, pz);
    s.point([px, h(px, pz), pz], unit([h(px - e, pz) - h(px + e, pz), 2 * e, h(px, pz - e) - h(px, pz + e)]), [px / 3.4, pz / 3.4], [k, k, k]);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = first + j * (nx + 1) + i, c = a + nx + 2, y = [a, a + 1, c, c - 1].map((q) => s.pos[q * 3 + 1]!);
    if (drop && Math.max(...y) < DEEP + 0.001) continue;
    s.idx.push(a, c, a + 1, a, c - 1, c);
  }
}

function drifts(b: Builder, sand: Material): void {
  const s = new Shape(), rough = (x: number, z: number, k: number) => k * (fbm(x * 1.3, z * 1.3, 2, 3) - 0.5);
  const [x0, x1, , z1] = BREACH, foot = 11.4;
  // The slope down from the breach, spilling out over the hall's floor in a fan.
  const slope = (x: number, z: number): number => {
    const t = clamp((z - foot) / (z1 - foot)), plane = DEEP + 5 * t, edge = Math.min(1, (x - x0) / 0.6, (x1 - x) / 0.6);
    return plane + (rough(x, z, 0.09) + 0.05 * (1 - Math.max(0, edge))) * smooth(1, 0.93, t);
  };
  sheet(s, [x0, x1], [foot, z1], 0.4, slope, (x, z) => 0.9 + rough(x + 9, z, 0.25));
  const fan = (x: number, z: number): number => {
    const d = Math.hypot((x - 5.3) / 4.6, (z - foot) / 6.4);
    return DEEP + 0.13 * smooth(1, 0.2, d + rough(x, z, 0.5)) - 0.012;
  };
  sheet(s, [x0 + 0.01, x1 - 0.01], [8, foot], 0.45, fan, () => 0.92, true);
  sheet(s, [0.6, 8.28], [4.4, 8], 0.45, fan, () => 0.92, true);
  // The climb out of the robbers' tunnel.
  sheet(s, [TUNNEL[0], TUNNEL[1]], [0.2, TUNNEL[3]], 0.42, (x, z) => DEEP + (5 * (z - 0.2)) / (TUNNEL[3] - 0.2) + rough(x, z, 0.07) * smooth(TUNNEL[3], TUNNEL[3] - 0.8, z), () => 0.88);
  // Sand blown into corners and through doors.
  const heap = (cx: number, cz: number, r: number, high: number, y: number, box: [number, number, number, number]) => sheet(s, [Math.max(box[0], cx - r), Math.min(box[1], cx + r)], [Math.max(box[2], cz - r), Math.min(box[3], cz + r)], 0.3, (x, z) => {
    const h = high * smooth(1, 0, Math.hypot(x - cx, z - cz) / r + rough(x, z, 0.5));
    return y + (h > 0.004 ? h : -0.02);
  }, () => 0.92);
  heap(-16, 1.7, 2.6, 0.1, DEEP, [-16, -9.3, -2.5, 5.5]);
  heap(0, -15.2, 2.4, 0.07, 0, [-1.2, 1.2, -16.2, -15]);
  heap(0, -16.2, 2.6, 0.08, 0, [-5, 5, -24, -16.2]);
  heap(-24, -11, 3, 0.2, PIT, [TRENCH[0], TRENCH[1], TRENCH[2], TRENCH[3]]);
  heap(-14, -6.8, 2.2, 0.18, PIT, [TRENCH[0], TRENCH[1], TRENCH[2], TRENCH[3]]);
  s.add(b, 'NOCOL_Drifts', sand, true);
}

// --------------------------------------------------------------------- sky

/** Reads a Radiance picture: colours as numbers without an upper limit. */
function radiance(path: string): { width: number; height: number; data: Float32Array } {
  const file = readFileSync(path), text = file.toString('latin1', 0, 2048), size = /-Y (\d+) \+X (\d+)\n/.exec(text)!;
  const height = Number(size[1]), width = Number(size[2]), data = new Float32Array(width * height * 3), row = new Uint8Array(width * 4);
  let at = size.index + size[0].length;
  for (let y = 0; y < height; y++) {
    if (file[at] !== 2 || file[at + 1] !== 2) throw new Error(`${path} is not packed the way Poly Haven packs its skies`);
    at += 4;
    for (let c = 0; c < 4; c++) for (let x = 0; x < width;) {
      const n = file[at++]!;
      if (n > 128) row.fill(file[at++]!, c * width + x, c * width + (x += n - 128));
      else for (let i = 0; i < n; i++) row[c * width + x++] = file[at++]!;
    }
    for (let x = 0; x < width; x++) {
      const f = 2 ** (row[3 * width + x]! - 136);
      for (let c = 0; c < 3; c++) data[(y * width + x) * 3 + c] = row[c * width + x]! * f;
    }
  }
  return { width, height, data };
}

/** A clear noon, turned so that its sun stands where the light comes from, hazy with dust low down. */
async function sky(b: Builder): Promise<void> {
  const { width, height, data } = radiance(await hdri('kloofendal_43d_clear_puresky', '2k'));
  let best = 0, sunX = 0;
  for (let y = 0; y < height / 2; y++) for (let x = 0; x < width; x++) {
    const v = data[(y * width + x) * 3 + 1]!;
    if (v > best) { best = v; sunX = x; }
  }
  const half: number[] = [];
  for (let i = 0; i < width * (height / 2); i += 37) half.push(data[i * 3 + 1]!);
  half.sort((p, q) => p - q);
  const rows = Math.round(height * 0.52), out = Buffer.alloc(width * rows * 3), k = 0.42 / half[half.length >> 1]!, dust = [0.8, 0.72, 0.58];
  for (let y = 0; y < rows; y++) {
    const from = Math.min(y, height / 2 - 2), haze = 0.75 * smooth(0.6, 1, y / (height / 2)) ** 2;
    for (let x = 0; x < width; x++) for (let q = 0; q < 3; q++) {
      const v = 1 - Math.exp(-1.15 * data[(from * width + x) * 3 + q]! * k);
      out[(y * width + x) * 3 + q] = Math.round(clamp(lerp(v, dust[q]!, haze)) ** (1 / 2.2) * 255);
    }
  }
  const image = new Uint8Array(await sharp(out, { raw: { width, height: rows, channels: 3 } }).png().toBuffer()), { doc } = b;
  // The renderer lets anything called glass cast no shadow, which the sky must not.
  const material = doc.createMaterial('sky_glass').setBaseColorTexture(doc.createTexture('sky').setImage(image).setMimeType('image/png').setExtras({ photo: true })).setRoughnessFactor(1).setMetallicFactor(0);
  material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
  material.getBaseColorTextureInfo()!.setWrapT(33071);
  const s = new Shape(), R = 470, across = 64, up = 18, low = -7, bearing = Math.atan2(SUN[0], -SUN[2]);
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

// ----------------------------------------------------------- turned things

/** Turns an outline of [radius, height] round an upright axis; `v` is measured along `uv` heights. */
function turned(s: Shape, x: number, z: number, line: P2[], sides: number, uv: (t: number, y: number) => P2, wobble: (a: number, y: number) => number = () => 0): void {
  line.forEach(([r, y], j) => {
    const [r0, y0] = line[Math.max(0, j - 1)]!, [r1, y1] = line[Math.min(line.length - 1, j + 1)]!, first = s.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), rr = r + wobble(i === sides ? 0 : a, y);
      s.point([x + q * rr, y, z + c * rr], unit([q * (y1 - y0), r0 - r1, c * (y1 - y0)]), uv(i / sides, y));
    }
    if (j) for (let i = 0; i < sides; i++) {
      const p = first - sides - 1 + i, n = first + i;
      s.idx.push(p, p + 1, n + 1, p, n + 1, n);
    }
  });
}

function columns(b: Builder, map: Tomb, skin: Material, stone: Material): void {
  const s = new Shape(), base = new Shape();
  for (const c of map.columns) {
    const H = c.y1 - c.y0, full = 4.2, uv = (t: number, y: number): P2 => [t, 1 - clamp((y - c.y0 - 0.22) / (full - 0.5), 0.002, 0.998)], at = (r: number, h: number): P2 => [r, c.y0 + h];
    turned(base, c.x, c.z, [at(0.62, 0), at(0.64, 0.06), at(0.62, 0.19), at(0.56, 0.23), at(0.3, 0.24)], 20, (t, y) => [t * 1.3, -y / 3]);
    const shaft: P2[] = [at(0.33, 0.22), at(0.41, 0.5), at(0.435, 0.95), at(0.42, 1.8), at(0.385, 2.7), at(0.35, 3.05)];
    if (c.broken) {
      const cut = shaft.filter(([, y]) => y < c.y1 - 0.2);
      turned(s, c.x, c.z, [...cut, [0.42, c.y1 - 0.18]], 22, uv);
      // The break: a rough cone of bare stone.
      turned(base, c.x, c.z, [[0.42, c.y1 - 0.18], [0.36, c.y1 - 0.04], [0.2, c.y1 + 0.03], [0.01, c.y1 + 0.05]], 14, (t, y) => [t, -y], (a, y) => 0.05 * (noise(a * 3, y * 9) - 0.5));
      continue;
    }
    turned(s, c.x, c.z, [...shaft, at(0.36, 3.1), at(0.42, 3.3), at(0.52, 3.55), at(0.64, 3.72), at(0.62, 3.78), at(0.4, 3.8)], 22, uv);
    base.beam([c.x, c.y0 + 3.78, c.z], [c.x, c.y0 + H + 0.02, c.z], 0.86, 0.86, 3);
  }
  s.add(b, 'NOCOL_Pillars', skin);
  base.add(b, 'NOCOL_Pillar_Feet', stone);
}

function bowls(b: Builder, map: Tomb, bronze: Material, coals: Material): void {
  const s = new Shape(), hot = new Shape();
  for (const f of map.bowls) {
    const y = f.y + f.tall;
    turned(s, f.x, f.z, [[0.02, y - 0.2], [0.12, y - 0.17], [0.22, y - 0.07], [0.27, y + 0.05], [0.285, y + 0.06], [0.265, y + 0.065], [0.21, y - 0.01], [0.02, y - 0.05]], 18, (t, h) => [t, h]);
    turned(s, f.x, f.z, [[0.035, y - 0.52], [0.06, y - 0.4], [0.03, y - 0.3], [0.05, y - 0.18]], 8, (t, h) => [t, h]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + f.x, foot: V3 = [f.x + Math.sin(a) * 0.27, f.y, f.z + Math.cos(a) * 0.27], knee: V3 = [f.x + Math.sin(a) * 0.12, y - 0.66, f.z + Math.cos(a) * 0.12];
      s.beam(foot, knee, 0.035, 0.035);
      s.beam(knee, [f.x, y - 0.44, f.z], 0.03, 0.03);
    }
    for (let i = 0; i < 3; i++) {
      const at = (j: number): V3 => { const a = (j / 3) * Math.PI * 2 + f.x; return [f.x + Math.sin(a) * 0.2, f.y + 0.38, f.z + Math.cos(a) * 0.2]; };
      s.beam(at(i), at(i + 1), 0.02, 0.02);
    }
    turned(hot, f.x, f.z, [[0.235, y + 0.02], [0.15, y + 0.055], [0.01, y + 0.07]], 12, (t, h) => [t, h], (a, h) => 0.03 * (noise(a * 4, h * 40, f.x) - 0.5));
  }
  s.add(b, 'NOCOL_Bowls', bronze);
  hot.add(b, 'NOCOL_Coals', coals);
}

function sticks(b: Builder, map: Tomb, material: (id: SurfaceId) => Material): void {
  const by = new Map<SurfaceId, Shape>();
  for (const t of map.sticks) {
    const s = by.get(t.surface) ?? new Shape();
    by.set(t.surface, s);
    if (t.surface !== 'canvas') { s.beam(t.from, t.to, t.thick, t.thick, 1.2); continue; }
    // A rolled flap: round, with a tie in the middle.
    const [x, y0, z] = t.from, y1 = t.to[1], mid = (y0 + y1) / 2, r = t.thick / 2;
    turned(s, x, z, [[0.01, y0], [r * 1.1, y0 + 0.02], [r, y0 + 0.4], [r * 0.95, mid - 0.12], [r * 0.6, mid], [r * 0.95, mid + 0.12], [r * 0.9, y1 - 0.05], [0.01, y1]], 9, (u, y) => [u * 0.3, y / 1.6]);
  }
  for (const [id, s] of by) s.add(b, `NOCOL_Poles_${id}`, material(id));
}

/** Loose stones: on the sand, on the slope and under the hole in the roof. */
function rubble(b: Builder, stone: Material): void {
  const s = new Shape(), rnd = random(23);
  const rock = (x: number, y: number, z: number, r: number) => {
    const a = rnd() * 6, tilt = rnd() * 0.6, w = r * (0.7 + rnd() * 0.7), h = r * (0.4 + rnd() * 0.5), d = r * (0.7 + rnd() * 0.6);
    const p = (i: number, j: number, k: number): V3 => {
      const u = i * w * (0.75 + rnd() * 0.3), v = j * h, q = k * d * (0.75 + rnd() * 0.3), v2 = v + u * tilt * 0.4;
      return [x + u * Math.cos(a) + q * Math.sin(a), y + h * 0.5 + v2, z + q * Math.cos(a) - u * Math.sin(a)];
    };
    const c = [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), p(-0.7, 1, -0.7), p(0.7, 1, -0.7), p(0.7, 1, 0.7), p(-0.7, 1, 0.7)], uv = (q: V3[]) => q.map((v) => [(v[0] + v[1]) / 2, (v[2] + v[1]) / 2]) as [P2, P2, P2, P2];
    for (const f of [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) {
      const q = f.map((i) => c[i]!) as [V3, V3, V3, V3], k = 0.8 + rnd() * 0.25;
      s.quad(q, uv(q), [k, k, k]);
    }
  };
  for (let i = 0; i < 46; i++) rock(lerp(3, 8, rnd()), DEEP + 0.02, lerp(4.8, 9.6, rnd()), 0.05 + rnd() ** 3 * 0.2);
  for (let i = 0; i < 26; i++) {
    const z = lerp(11.8, 17.6, rnd());
    rock(rnd() < 0.5 ? lerp(2.7, 3.4, rnd()) : lerp(7.2, 7.9, rnd()), DEEP + (5 * (z - 11.4)) / 6.8, z, 0.05 + rnd() ** 2 * 0.14);
  }
  // At the cliff's foot, beyond the temple.
  for (let i = 0; i < 150; i++) {
    const x = lerp(-29, 29, rnd());
    if (Math.abs(x) < 9) continue;
    const z = cliffZ(x, 0) + 0.1 + rnd() ** 2 * 2.2;
    if (inHole(x, z)) continue;
    rock(x, ground(x, z) - 0.03, z, 0.05 + rnd() ** 4 * 0.3);
  }
  for (let i = 0; i < 170; i++) {
    const x = lerp(-29, 29, rnd()), z = lerp(-11, 24, rnd());
    if (!inHole(x, z) && ground(x, z) > 0.12) rock(x, ground(x, z) - 0.02, z, 0.025 + rnd() ** 3 * 0.09);
  }
  s.add(b, 'NOCOL_Rubble', stone, true);
}

/** Draws all of it. */
export async function drawLand(b: Builder, map: Tomb, material: (id: SurfaceId) => Material, pillar: Material): Promise<void> {
  const sand = b.surface('sand', await recoloured(await texture('dense_sand'), 'sand', 1.05, 1.12), { tint: [0.92, 0.76, 0.57] });
  const rock = b.surface('cliff', await recoloured(await texture('cliff_side'), 'cliff', 0.6, 1.3), { tint: [0.95, 0.84, 0.68] });
  drawnGround(b, sand);
  drifts(b, sand);
  drawnCliff(b, rock);
  await sky(b);
  columns(b, map, pillar, material('ashlar'));
  bowls(b, map, material('bronze'), material('coals'));
  sticks(b, map, material);
  rubble(b, material('rock'));
}
