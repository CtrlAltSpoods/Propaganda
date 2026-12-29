/**
 * Bakes the Night Market: streets and buildings from `market_shell.ts`, things
 * from `market_props.ts`, neon and pictures from `market_art.ts`, and scans
 * (all CC0, from Poly Haven) on every surface. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake nightmarket
 *
 * where <out> is packs/nightmarket. The folder's name is the map's id.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { PACKS, texture } from './fetch.ts';
import { Builder, createIo, writeVariant } from './kit.ts';
import { citySheet, haloSpot, signSheet, windowSheet } from './market_art.ts';
import { dress, furnish, liteTriangles } from './market_props.ts';
import { buildMarket, type GlowId, type Look, NEON, type NeonColour, planMarket, type SurfaceId, SURFACES } from './market_shell.ts';

/** How brightly each kind of light shines, against a lamp-lit wall at about 1. */
const SHINE = { neon: 7, halo: 0.55, signs: 1.05, windows: 0.9, city: 0.5, bulb: 9, lantern: 2.2 };

async function materials(b: Builder): Promise<(id: Look) => Material> {
  const made = new Map<Look, Material>();
  for (const [id, s] of Object.entries(SURFACES) as [SurfaceId, (typeof SURFACES)[SurfaceId]][]) {
    made.set(id, s.scan
      ? b.surface(id, await texture(s.scan), { tint: s.tint, roughness: s.roughness })
      : b.plain(id, s.tint, { roughness: s.roughness, ...(id === 'glass' && { alpha: 0.1 }) }));
  }
  for (const id of ['puddle', 'puddle_paving'] as const) made.get(id)!.setAlphaMode('BLEND').setAlpha(0.55);
  // Walls seen in a puddle: as bright as lit brick, though no lamp hangs down there.
  made.get('below')!.setEmissiveFactor([0.05, 0.03, 0.036]);
  const spot = await haloSpot();
  const picture = async (id: GlowId): Promise<Material> => {
    if (id === 'signs') return b.glow(id, [1, 1, 1], SHINE.signs, await signSheet());
    if (id === 'windows') return b.glow(id, [1, 1, 1], SHINE.windows, await windowSheet());
    if (id === 'city') return b.glow(id, [1, 1, 1], SHINE.city, await citySheet());
    if (id === 'bulb') return b.glow(id, [...NEON.warm], SHINE.bulb);
    if (id === 'lantern') return b.glow(id, [1, 0.1, 0.03], SHINE.lantern, undefined, [0.4, 0.03, 0.02]);
    if (id === 'lantern_gold') return b.glow(id, [1, 0.42, 0.06], SHINE.lantern, undefined, [0.5, 0.3, 0.06]);
    const [kind, colour] = id.split('_') as ['neon' | 'halo', NeonColour];
    if (kind === 'neon') return b.glow(id, NEON[colour].map((v) => 0.12 + v * 0.88) as [number, number, number], SHINE.neon);
    const m = b.glow(id, [...NEON[colour]], SHINE.halo, undefined, [0, 0, 0]);
    return m.setBaseColorTexture(b.doc.createTexture('halo').setImage(spot).setMimeType('image/png')).setAlphaMode('BLEND').setRoughnessFactor(1);
  };
  const glows: GlowId[] = ['signs', 'windows', 'city', 'bulb', 'lantern', 'lantern_gold', ...(Object.keys(NEON) as NeonColour[]).flatMap((c): GlowId[] => [`neon_${c}`, `halo_${c}`])];
  for (const id of glows) made.set(id, await picture(id));
  return (id) => made.get(id)!;
}

export async function bakeMarket(out: string, quick = false): Promise<void> {
  const io = await createIo(), b = new Builder(io, 'Night Market'), market = planMarket();
  console.log('Fetching surfaces');
  const material = await materials(b);
  console.log('Furnishing');
  const placed = await furnish(b, market);
  await dress(b, market);
  buildMarket(b, market, material);
  await b.finish();
  console.log(`${placed.length} props of ${new Set(placed.map((p) => p.item)).size} kinds, ${market.lamps.length} lamps. Compressing`);
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: quick ? 256 : 1024, quality: quick ? 60 : 170, sharpNormals: false });
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)})`);
  if (quick) return;
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 384, quality: 128, sharpNormals: false, budget: liteTriangles });
  console.log(`lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const quick = process.argv.includes('--quick');
  await bakeMarket(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? join(PACKS, 'nightmarket'), quick);
}
