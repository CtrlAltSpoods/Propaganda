/**
 * The country round Mercy Junction: the rutted street and the plain it lies
 * on, sandstone buttes and spires on the skyline, sagebrush and dry grass, and
 * the sunset itself.
 */
import type { Document, Material } from '@gltf-transform/core';
import { KHRMaterialsUnlit } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { hdri } from './fetch.ts';
import type { Builder, V3 } from './kit.ts';
import { clearance, type Mesher } from './park_mesh.ts';
import { radiance, Shape } from './roadhouse_land.ts';
import { clamp, fbm, lerp, noise, random, smooth } from './sculpt.ts';
import { EDGE, TRACK_Z, worn, ZONES } from './wildwest_build.ts';

/** Towards the sun: low in the west, looking straight up the street. */
export const SUN: V3 = [-0.93, 0.27, 0.25];

const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Tracks left by wagons, wandering along the street: 0 to 1, deepest in the middle of a rut. */
function rut(x: number, z: number): number {
  let d = 0;
  for (const [mid, seed, turn] of [[-1.5, 3, 0], [1.3, 8, 0], [0.2, 15, 0.035]] as const) {
    const c = mid + 1.5 * (fbm(x / 14, seed, 0, 2) - 0.5) + x * turn;
    for (const s of [-0.72, 0.72]) d = Math.max(d, smooth(0.2, 0.05, Math.abs(z - c - s)) * (0.45 + 0.75 * fbm(x / 6, seed + s, 4, 2)));
  }
  return clamp(d) * smooth(5, 3.8, Math.abs(z));
}

/** How far the ground is drawn from level. Nobody stands higher or lower for it, so it stays slight. */
const lie = (x: number, z: number): number => {
  const far = smooth(3, 40, Math.max(Math.abs(x) - 34, Math.abs(z) - 27));
  return -0.022 * rut(x, z) - 0.006 + far * (1.6 * (fbm(x / 60, z / 60, 2, 3) - 0.5)) - far * 0.4;
};

function ground(b: Builder, dirt: Material): void {
  const steps = (from: number, to: number, step: number): number[] => { const n = Math.round((to - from) / step); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };
  const widen = (inner: number[]): number[] => { const out: number[] = []; for (let d = 1.4, at = 0; at < 380; d *= 1.27) out.push((at += d)); return [...out.map((d) => inner[0]! - d).reverse(), ...inner, ...out.map((d) => inner.at(-1)! + d)]; };
  const xs = widen(steps(-34, 34, 0.9)), zs = widen([...steps(-27, -5, 1), ...steps(-4.8, 4.8, 0.2), ...steps(5, 27, 1)]), s = new Shape(), w = xs.length;
  for (const z of zs) for (const x of xs) {
    const e = 0.35, n = unit([(lie(x - e, z) - lie(x + e, z)) * 1.5, 2 * e, (lie(x, z - e) - lie(x, z + e)) * 1.5]);
    const patch = fbm(x / 7 + 4, z / 7 + 60, 0, 4), fine = noise(x / 1.3, z / 1.3), use = worn(x, z), r = rut(x, z), near = smooth(80, 36, Math.max(Math.abs(x), Math.abs(z)));
    // Pale dust where feet and wheels go, damp and dark in the ruts, browner scrub outside.
    const t = lerp(0.55, smooth(0.28, 0.72, patch), near), k = lerp(0.66, 1, t) * lerp(1, lerp(0.9, 1.05, fine), near) * lerp(0.92, 1.1, use) * (1 - 0.36 * r);
    s.point([x, lie(x, z), z], n, [x / 2.6, z / 2.6], [clamp(k), clamp(k * lerp(0.93, 0.98, t)), clamp(k * lerp(0.86, 0.95, t))]);
  }
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) { const a = j * w + i, c = a + w + 1; s.idx.push(a, c, a + 1, a, a + w, c); }
  s.add(b, 'NOCOL_Ground', dirt, true);
}

/** Buttes with sheer sides over long skirts of scree, and thin spires that once were buttes. */
function buttes(b: Builder, rock: Material): void {
  const s = new Shape();
  // Across, along, half width, height, and how much of it is skirt.
  const list: [number, number, number, number, number][] = [
    [-330, -120, 46, 92, 0.34], [-262, -205, 13, 74, 0.42], [-292, -190, 9, 58, 0.45], [-355, 150, 62, 70, 0.3], [-245, 250, 16, 66, 0.4], [-180, -330, 70, 84, 0.32], [-60, -310, 15, 88, 0.4], [-25, -325, 10, 70, 0.45], [70, -345, 54, 62, 0.35],
    [215, -290, 24, 96, 0.36], [330, -180, 74, 78, 0.3], [350, 40, 30, 88, 0.36], [312, 96, 12, 62, 0.44], [250, 270, 60, 72, 0.32], [60, 340, 18, 82, 0.4], [-60, 330, 56, 60, 0.32],
  ];
  list.forEach(([cx, cz, r, h, skirt], seed) => {
    const sides = 60, rows: [number, number][] = [];
    // The skirt, then ledges stepping in a little at each hard layer of stone.
    for (let i = 0; i <= 5; i++) rows.push([lerp(2.5, 1.12, (i / 5) ** 0.75), lerp(-0.03, skirt, i / 5)]);
    for (let i = 0; i < 9; i++) { const y = lerp(skirt, 1, i / 9), k = 1.02 - 0.13 * (i / 9); rows.push([k, y + 0.004], [k - 0.012, lerp(skirt, 1, (i + 0.8) / 9)]); }
    rows.push([0.86, 1], [0.5, 1.02], [0.01, 1.025]);
    const first = s.pos.length / 3, at = (i: number, j: number): V3 => {
      const a = ((i % sides) / sides) * Math.PI * 2, [k, y] = rows[j]!, c = Math.cos(a), q = Math.sin(a), sheer = smooth(4, 7, j);
      const lobe = 0.62 + 0.76 * fbm(c * 1.4 + seed * 9, q * 1.4, 0, 3), chimney = sheer * 0.2 * (Math.abs(noise(a * 6 + seed * 5, 2 + y * 0.8) - 0.5) - 0.25) + sheer * 0.07 * (noise(a * 21, y * 9 + seed) - 0.5);
      const top = j > 20 ? 0.05 * (noise(c * 2.4 + seed, q * 2.4) - 0.5) : 0;
      return [cx + q * r * k * (lobe + chimney), h * (y + top) - 2, cz + c * r * k * (lobe + chimney)];
    };
    rows.forEach(([, y], j) => {
      for (let i = 0; i <= sides; i++) {
        const p = at(i, j), m = at(i + 1, j), l = at(i + sides - 1, j), u = at(i, Math.min(j + 1, rows.length - 1)), d = at(i, Math.max(j - 1, 0));
        const e: V3 = [m[0] - l[0], m[1] - l[1], m[2] - l[2]], f: V3 = [u[0] - d[0], u[1] - d[1], u[2] - d[2]], n = unit([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]);
        // Where a ledge folds over itself, light it as the cliff round it, or the far side of the sun glints through.
        const a = (i / sides) * Math.PI * 2, out: V3 = [Math.sin(a), 0, Math.cos(a)];
        const band = j > 5 ? 0.78 + 0.3 * noise(y * 26, seed) : 0.92;
        s.point(p, j > 5 && j < 23 && n[0] * out[0] + n[2] * out[2] < 0.3 ? out : n, [(i / sides) * Math.max(2, Math.round((r * 6.3) / 34)), -p[1] / 34], [clamp(band), clamp(band * 0.86), clamp(band * 0.74)]);
      }
    });
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < sides; i++) { const p = first + j * (sides + 1) + i, q = p + sides + 1; s.idx.push(p, p + 1, q + 1, p, q + 1, q); }
  });
  s.add(b, 'NOCOL_Buttes', rock, true);
}

async function sky(b: Builder): Promise<void> {
  const { width, height, data } = radiance(await hdri('evening_road_01_puresky', '2k')), half = height / 2;
  let best = 0, sunX = 0;
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let d = -8; d <= 8; d++) for (let y = Math.floor(height * 0.34); y < half; y += 2) sum += data[(y * width + ((x + d + width) % width)) * 3]!;
    if (sum > best) { best = sum; sunX = x; }
  }
  const some: number[] = [];
  for (let i = 0; i < width * half; i += 37) some.push(data[i * 3 + 1]!);
  some.sort((p, q) => p - q);
  const rows = Math.round(height * 0.52), out = Buffer.alloc(width * rows * 3), k = 0.19 / some[some.length >> 1]!;
  for (let y = 0; y < rows; y++) {
    const from = Math.min(y, half - 2), up = 90 - (from / height) * 180;
    for (let x = 0; x < width; x++) {
      const at = (from * width + x) * 3, round = Math.abs((((x - sunX) / width + 1.5) % 1) - 0.5) * 2;
      // Gold low down and towards the sun, rose opposite it, and blue overhead.
      const low = smooth(38, 0, up), near = 1 - smooth(0, 0.62, round), warm = [0.92 + 1.0 * low * (0.5 + 0.6 * near), 0.95 - 0.12 * low + 0.2 * near * low, 1.12 - low * (0.42 + 0.4 * near)];
      const c = warm.map((w, q) => data[at + q]! * k * w), top = Math.max(...c), roll = top > 1e-6 ? (1 - Math.exp(-1.2 * top)) / top : 1, pale = 1 - Math.exp(-0.4 * Math.max(0, top - 1.1));
      for (let q = 0; q < 3; q++) out[(y * width + x) * 3 + q] = Math.round(clamp(lerp(c[q]!, top * [1, 0.88, 0.66][q]!, pale) * roll) ** (1 / 2.2) * 255);
    }
  }
  const { doc } = b, image = new Uint8Array(await sharp(out, { raw: { width, height: rows, channels: 3 } }).png().toBuffer());
  // The renderer lets anything called glass cast no shadow, which the sky must not.
  const material = doc.createMaterial('sky_glass').setBaseColorTexture(doc.createTexture('sky').setImage(image).setMimeType('image/png').setExtras({ photo: true })).setRoughnessFactor(1).setMetallicFactor(0);
  material.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
  material.getBaseColorTextureInfo()!.setWrapT(33071);
  const s = new Shape(), R = 470, across = 64, up = 18, bearing = Math.atan2(SUN[0], -SUN[2]);
  for (let j = 0; j <= up; j++) {
    const deg = lerp(-7, 90, (j / up) ** 1.2), el = (deg * Math.PI) / 180;
    for (let i = 0; i <= across; i++) {
      const a = (i / across) * Math.PI * 2, d: V3 = [Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)];
      s.point([d[0] * R, d[1] * R, d[2] * R], [-d[0], -d[1], -d[2]], [(a - bearing) / (Math.PI * 2) + sunX / width, clamp((90 - deg) / 180 / 0.52, 0.002, 0.985)]);
    }
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) { const p = j * (across + 1) + i, q = p + across + 1; s.idx.push(p, p + 1, q + 1, p, q + 1, q); }
  s.add(b, 'NOCOL_Sky', material);
}

/** Dry grass in tufts and grey-green sagebrush in clumps, drawn blade by blade and leaf by leaf. */
function scrub(b: Builder, p: Mesher, taken: { x: number; z: number; r: number }[]): void {
  const rnd = random(1881), straw = b.doc.createMaterial('dry_grass').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.95).setMetallicFactor(0).setDoubleSided(true), s = new Shape();
  const low = p.solids.filter((q) => q.max[1] > 0.05 && q.min[1] < 0.6 && q.zone !== 'edge' && q.zone !== 'ground');
  const gap = (x: number, z: number, most = 2): number => {
    let d = most;
    for (const q of low) if (x > q.min[0] - d && x < q.max[0] + d && z > q.min[2] - d && z < q.max[2] + d) d = Math.min(d, clearance(q, x, z));
    for (const q of taken) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - q.r);
    return d;
  };
  const blade = (root: V3, a: number, lean: number, h: number, w: number, tip: V3, foot = 0.34) => {
    const c = Math.cos(a), q = Math.sin(a), at = (t: number, f: number): V3 => [root[0] + c * lean * h * t * t - q * w * f, root[1] + h * t * (1 - 0.18 * lean * t), root[2] + q * lean * h * t * t + c * w * f], n = unit([c * 0.5, 1, q * 0.5]);
    const shade = (t: number): V3 => [tip[0] * lerp(foot, 1, t), tip[1] * lerp(foot, 1, t), tip[2] * lerp(foot, 1, t)];
    const i = [s.point(at(0, -1), n, [0, 0], shade(0)), s.point(at(0, 1), n, [0, 0], shade(0)), s.point(at(0.55, -0.8), n, [0, 0], shade(0.55)), s.point(at(0.55, 0.8), n, [0, 0], shade(0.55)), s.point(at(1, 0), n, [0, 0], shade(1))];
    s.idx.push(i[0]!, i[1]!, i[3]!, i[0]!, i[3]!, i[2]!, i[2]!, i[3]!, i[4]!);
  };
  const tuft = (x: number, z: number, size: number, blades: number) => {
    const y = lie(x, z) - 0.02, tone = 0.8 + rnd() * 0.4;
    for (let i = 0; i < blades; i++) { const a = rnd() * 6.283, out = Math.sqrt(rnd()) * 0.09 * size, k = tone * (0.8 + rnd() * 0.4); blade([x + Math.cos(a) * out, y, z + Math.sin(a) * out], a, 0.16 + rnd() * 0.55, size * (0.22 + rnd() * 0.3), 0.005 + rnd() * 0.007, [0.55 * k, 0.43 * k, 0.24 * k]); }
  };
  const sage = (x: number, z: number, size: number) => {
    const y = lie(x, z) - 0.03, stems = 9;
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * 6.283 + rnd(), el = 0.35 + rnd() * 0.8, long = size * (0.55 + rnd() * 0.3), d: V3 = [Math.cos(a) * Math.sin(el), Math.cos(el), Math.sin(a) * Math.sin(el)];
      s.beam([x, y, z], [x + d[0] * long, y + d[1] * long, z + d[2] * long], 0.016, 0.016);
      for (let c = s.col.length - 24 * 3; c < s.col.length; c += 3) { s.col[c] = 0.2; s.col[c + 1] = 0.15; s.col[c + 2] = 0.11; }
      for (let q = 0; q < 18; q++) {
        const t = 0.35 + rnd() * 0.68, k = (0.55 + 0.55 * t) * (0.75 + rnd() * 0.45), e = 0.09 * size + 0.05;
        const foot: V3 = [x + d[0] * long * t + (rnd() - 0.5) * e * 2, y + d[1] * long * t + (rnd() - 0.5) * e, z + d[2] * long * t + (rnd() - 0.5) * e * 2];
        blade(foot, rnd() * 6.283, 0.4 + rnd() * 0.8, size * (0.12 + rnd() * 0.13), 0.009 + rnd() * 0.006, [0.34 * k, 0.37 * k, 0.27 * k], 0.6);
      }
    }
  };
  for (let i = 0, done = 0; i < 9000 && done < 360; i++) {
    const x = lerp(-37, 37, rnd()), z = lerp(-29, 31, rnd()), d = gap(x, z);
    if (d < 0.05 || ZONES.some((q) => (q.kind === 'room' || q.id === 'smithy') && x > q.min[0] - 0.1 && x < q.max[0] + 0.1 && z > q.min[2] - 0.1 && z < q.max[2] + 0.1) || worn(x, z) > 0.75 || (Math.abs(z - TRACK_Z) < 1.5)) continue;
    const foot = smooth(0.6, 0.08, d), edge = smooth(4, 0, Math.min(Math.abs(Math.abs(x) - EDGE.east), Math.abs(z - EDGE.north), Math.abs(z - EDGE.south)));
    if (rnd() > 0.08 + 0.6 * foot + 0.35 * edge + 0.7 * smooth(0.52, 0.66, fbm(x / 5 + 8, z / 5, 3, 3))) continue;
    tuft(x, z, 0.55 + rnd() * 0.7, 13 + Math.floor(rnd() * 12));
    done++;
  }
  for (let i = 0, done = 0; i < 5000 && done < 85; i++) {
    const x = lerp(-60, 60, rnd()), z = lerp(-52, 54, rnd()), inside = x > EDGE.west && x < EDGE.east && z > EDGE.north && z < EDGE.south;
    if (Math.abs(z - TRACK_Z) < 2.4 || (Math.abs(z) < 5.5 && Math.abs(x) < 46)) continue;
    // Within the town only where nobody needs to walk.
    if (inside && (gap(x, z) > 0.75 || gap(x, z) < 0.3 || rnd() > 0.2)) continue;
    sage(x, z, inside ? 0.45 + rnd() * 0.25 : 0.7 + rnd() * 0.7);
    done++;
  }
  console.log(`  scrub: ${s.triangles} triangles`);
  s.add(b, 'NOCOL_Scrub', straw, true);
}

export async function drawLand(b: Builder, p: Mesher, material: { dirt: Material; rock: Material }, taken: { x: number; z: number; r: number }[]): Promise<void> {
  ground(b, material.dirt);
  buttes(b, material.rock);
  scrub(b, p, taken);
  await sky(b);
}

/** Leaves out half the grass and leaves for phones. What marks the edges of the whole stays, so both files round their coordinates alike. */
export function thinScrub(doc: Document): void {
  for (const mesh of doc.getRoot().listMeshes()) if (mesh.getName() === 'NOCOL_Scrub') for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')!, idx = prim.getIndices()!, from = idx.getArray()!, keep: number[] = [], lo = pos.getMin([]), hi = pos.getMax([]), v = [0, 0, 0];
    const edge = (i: number) => pos.getElement(i, v).some((c, k) => c === lo[k] || c === hi[k]);
    for (let k = 0, blade = 0; k < from.length;) {
      // A blade is three triangles over five points, a stem twelve over twenty-four.
      const a = from[k]!, leaf = from[k + 2] === a + 3 && from[k + 8] === a + 4, n = leaf ? 9 : 36;
      if (!leaf || blade++ % 2 === 0 || [0, 1, 2, 3, 4].some((i) => edge(a + i))) for (let i = 0; i < n; i++) keep.push(from[k + i]!);
      k += n;
    }
    const used = [...new Set(keep)].sort((p, q) => p - q), at = new Map(used.map((u, i) => [u, i])), buffer = doc.getRoot().listBuffers()[0]!;
    for (const name of prim.listSemantics()) {
      const old = prim.getAttribute(name)!, size = old.getElementSize(), list = old.getArray()!, next = new Float32Array(used.length * size);
      if (!(list instanceof Float32Array)) throw new Error(`The scrub's ${name} is already packed.`);
      used.forEach((u, i) => { for (let c = 0; c < size; c++) next[i * size + c] = list[u * size + c]!; });
      prim.setAttribute(name, doc.createAccessor().setType(old.getType()).setArray(next).setBuffer(buffer));
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep.map((u) => at.get(u)!))).setBuffer(buffer));
  }
}
