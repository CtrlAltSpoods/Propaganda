/**
 * Bakes the Breaker's Yard: the place from `salvage_yard.ts`, the things to
 * hide as from `salvage_props.ts`, and scans (all CC0, from Poly Haven) on
 * every surface. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake salvage
 *
 * where <out> is packs/salvage. The folder's name is the map's id.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material, Texture } from '@gltf-transform/core';
import sharp from 'sharp';
import { CACHE, PACKS, texture, type TextureSet } from './fetch.ts';
import { Builder, compress, createIo, writeVariant } from './kit.ts';
import { noise, type Surf, SURFACES } from './salvage_build.ts';
import { furnishYard, yardTriangles } from './salvage_props.ts';
import { buildYard, LETTERS, TITLE } from './salvage_yard.ts';

/** Capitals as strokes on a grid four wide and six high, so that the bake needs no font. */
const FONT: Record<string, string> = {
  A: 'M0 6V2L2 0L4 2V6M0 4H4', B: 'M0 0V6H3L4 5V4L3 3H0M0 0H3L4 1V2L3 3', D: 'M0 0V6H3L4 5V1L3 0Z', E: 'M4 0H0V6H4M0 3H3', F: 'M4 0H0V6M0 3H3',
  H: 'M0 0V6M4 0V6M0 3H4', K: 'M0 0V6M4 0L0 4M1.5 2.5L4 6', L: 'M0 0V6H4', M: 'M0 6V0L2 3L4 0V6', N: 'M0 6V0L4 6V0', O: 'M1 0H3L4 1V5L3 6H1L0 5V1Z',
  R: 'M0 6V0H3L4 1V2L3 3H0M2 3L4 6', S: 'M4 1L3 0H1L0 1V2L1 3H3L4 4V5L3 6H1L0 5', T: 'M0 0H4M2 0V6', U: 'M0 0V5L1 6H3L4 5V0', W: 'M0 0V6L2 3L4 6V0', Y: 'M0 0L2 3L4 0M2 3V6',
  "'": 'M2 0V1.6', 0: 'M1 0H3L4 1V5L3 6H1L0 5V1Z', 1: 'M1 1L2 0V6', 2: 'M0 1L1 0H3L4 1V2L0 6H4', 3: 'M0 0H4L2 2.4L4 4V5L3 6H1L0 5', 4: 'M3 6V0L0 4H4', 7: 'M0 0H4L1.5 6', ' ': '',
};

/** White worn lettering on nothing, four rows of it. */
async function lettering(): Promise<Buffer> {
  const W = 1024, H = 512, row = H / 4;
  const lines = Object.values(LETTERS).map((text, r) => {
    const wide = text.length * 5.6 - 1.6, s = Math.min((row * 0.72) / 6, (W * 0.96) / (wide + 1)), x = (W - wide * s) / 2, y = r * row + (row - 6 * s) / 2;
    return [...text].map((c, i) => {
      if (FONT[c] === undefined) throw new Error(`The painted letters have no ${c}`);
      return `<path transform="translate(${x + i * 5.6 * s} ${y}) scale(${s})" d="${FONT[c]}"/>`;
    }).join('');
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><g fill="none" stroke="#fff" stroke-width="1.05" stroke-linecap="square">${lines.join('')}</g></svg>`;
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, wear = noise(x / 9, y / 9, 2) * 0.6 + noise(x / 3, y / 3, 3) * 0.4, k = 215 + 40 * noise(x / 30, y / 30, 4);
      out[i] = out[i + 1] = out[i + 2] = k;
      out[i + 3] = wear < 0.27 ? 0 : data[i + 3]!;
    }
  }
  return sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}

/** Ripples as a normal map that repeats: waves that each fit the picture a whole number of times. */
async function ripples(): Promise<Buffer> {
  const N = 256, waves = Array.from({ length: 26 }, (_, i) => {
    const a = noise(i * 1.7, 3, 1) * Math.PI * 1.1 - 0.3, f = 2 + i * 0.75;
    return { u: Math.round(Math.cos(a) * f), v: Math.round(Math.sin(a) * f), p: i * 2.399, h: 0.9 / (f + 2) };
  });
  const out = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0;
      for (const w of waves) { const c = Math.cos(((x * w.u + y * w.v) / N) * Math.PI * 2 + w.p) * w.h; dx += c * w.u * 0.04; dy += c * w.v * 0.04; }
      const l = Math.hypot(dx, dy, 1);
      out.set([-dx / l, -dy / l, 1 / l].map((v) => Math.round((v * 0.5 + 0.5) * 255)), (y * N + x) * 3);
    }
  }
  return sharp(out, { raw: { width: N, height: N, channels: 3 } }).png().toBuffer();
}

/** The same scan smaller, or without its colour, kept in the asset cache. */
async function reworked(id: string, set: TextureSet, grey: boolean): Promise<TextureSet> {
  const dir = join(CACHE, 'salvage');
  mkdirSync(dir, { recursive: true });
  const out = { ...set };
  for (const slot of ['color', 'normal', 'arm'] as const) {
    if (slot === 'color' && !grey) continue;
    const path = (out[slot] = join(dir, `${id}_${slot}_5.jpg`));
    if (existsSync(path)) continue;
    let s = sharp(set[slot]);
    if (slot === 'color') s = s.greyscale().normalise({ lower: 1, upper: 92 }).linear(...(id === 'container_side' ? [1, 0] : id === 'rusty_metal_02' ? [0.3, 172] : [0.6, 95]) as [number, number]).toColourspace('srgb');
    else s = s.resize(512, 512, { kernel: 'lanczos3' });
    writeFileSync(path, await s.jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer());
  }
  return out;
}

async function scanned(b: Builder): Promise<(id: Surf) => Material> {
  const made = new Map<Surf, Material>();
  const picture = (name: string, png: Buffer): Texture => b.doc.createTexture(name).setImage(png).setMimeType('image/png');
  for (const id of Object.keys(SURFACES) as Surf[]) {
    const s = SURFACES[id];
    const m = s.scan
      ? b.surface(id, await reworked(s.scan, await texture(s.scan), !!s.grey), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.flat, { roughness: s.roughness ?? 0.8, ...(s.alpha !== undefined && { alpha: s.alpha }) });
    if (s.metal !== undefined) m.setMetallicFactor(s.metal);
    if (s.glow) m.setEmissiveFactor(s.glow);
    if (id === 'water') m.setNormalTexture(picture('ripples', await ripples()).setExtras({ smooth: true }));
    if (id === 'letters') m.setBaseColorTexture(picture('letters', await lettering())).setAlphaMode('MASK').setAlphaCutoff(0.5);
    made.set(id, m);
  }
  return (id) => made.get(id)!;
}

export async function bakeSalvage(out: string): Promise<void> {
  const io = await createIo();
  const b = new Builder(io, TITLE);
  console.log('Fetching surfaces');
  const material = await scanned(b);
  console.log('Building');
  const yard = buildYard(b, material);
  console.log(`  ${yard.flush()} triangles, ${yard.zones.length} zones, ${yard.lamps.length} lamps, ${yard.solids.length} solid boxes`);
  console.log('Placing props');
  const { props, kinds } = await furnishYard(b);
  console.log(`  ${props} props of ${kinds} kinds`);
  await b.finish();
  if (process.env.QUICK) {
    // For looking at while building: no picture is compressed, so it takes seconds.
    mkdirSync(join(out, 'quick'), { recursive: true });
    writeFileSync(join(out, 'quick', 'map.glb'), (await compress(io, b.doc, null)).glb);
    return;
  }
  console.log('Compressing');
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 90, sharpNormals: false, budget: yardTriangles });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeSalvage(process.argv[2] ?? join(PACKS, 'salvage'));
}
