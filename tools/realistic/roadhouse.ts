/**
 * Bakes the Red Dirt Roadhouse: the plan from `roadhouse_plan.ts`, the land
 * and the signs from `roadhouse_land.ts`, the wrecks and pumps from
 * `roadhouse_wrecks.ts`, and the things to hide as from `roadhouse_props.ts`.
 *
 *   npm run packs:bake roadhouse
 *
 * writes packs/roadhouse/map.glb and map.lite.glb. The folder's name is the
 * map's id.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { PACKS, texture } from './fetch.ts';
import { Builder, compress, createIo, writeVariant } from './kit.ts';
import { drawLand, solidGround } from './roadhouse_land.ts';
import { planRoadhouse, type Roadhouse, type SurfaceId, SURFACES } from './roadhouse_plan.ts';
import { deskTriangles, furnish, liteTriangles, scenerySolids } from './roadhouse_props.ts';

export const TITLE = 'Red Dirt Roadhouse';

/** Puts the plan into a Builder: the buildings, everything solid, lamps, starting places and the look. */
export function buildRoadhouse(b: Builder, map: Roadhouse, material: (id: SurfaceId) => Material): void {
  for (const x of map.boxes) b.slab(x.group, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn);
  for (const w of map.wedges) b.wedge(w.group, w.bottom, w.top, material(w.surface), SURFACES[w.surface].tile);
  for (const s of map.solids) b.col('Roadhouse', s.min, s.max);
  for (const s of map.solidWedges) b.colWedge('Roadhouse', s.bottom, s.top);
  solidGround(b);
  // The file format's own lights stop at sixteen; the renderer reads all of them from the scene's extras.
  for (const l of map.lamps.slice(0, 16)) b.lamp(l.name, l.pos, l.color, l.candela, l.range);
  for (const s of map.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of map.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras(map.extras);
}

/** Flat colours, for building the map without its scans. */
export const flatMaterials = (b: Builder) => (id: SurfaceId): Material => b.plain(id, SURFACES[id].flat, id === 'glass' ? { alpha: 0.16, roughness: 0.06 } : {});

async function scanned(b: Builder): Promise<(id: SurfaceId) => Material> {
  const made = new Map<SurfaceId, Material>();
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id];
    made.set(id, s.scan ? b.surface(id, await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8, ...(id === 'glass' && { alpha: 0.16 }) }));
  }
  made.get('tube')!.setEmissiveFactor([1, 0.86, 0.62]);
  return (id) => made.get(id)!;
}

/** `only` makes one of the two files, or a quick `draft` of the first. */
export async function bakeRoadhouse(out: string, only?: string): Promise<void> {
  const io = await createIo(), b = new Builder(io, TITLE), map = planRoadhouse();
  console.log('Fetching surfaces');
  const material = await scanned(b);
  console.log('Drawing the land');
  await drawLand(b, map, material);
  console.log('Furnishing');
  scenerySolids(map);
  await furnish(b, map);
  buildRoadhouse(b, map, material);
  await b.finish();
  console.log('Compressing');
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  if (only === 'draft') {
    // As the scans are, without the slow part: for looking at a change.
    writeFileSync(join(out, 'map.glb'), (await compress(io, b.doc, null)).glb);
    return;
  }
  for (const [name, file, variant] of [
    ['desktop', 'map.glb', { textureSize: 1024, roughSize: 512, quality: 160, sharpNormals: false, budget: deskTriangles }],
    ['lite', 'map.lite.glb', { textureSize: 512, roughSize: 256, quality: 78, sharpNormals: false, budget: liteTriangles }],
  ] as const) {
    if (only && only !== name) continue;
    const made = await writeVariant(io, b.doc, join(out, file), variant);
    console.log(`${name} ${mb(made.bytes)} (textures ${mb(made.textures)})`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) await bakeRoadhouse(process.argv[2] ?? join(PACKS, 'roadhouse'), process.argv[3]);
