/**
 * Bakes the Antarctic station: huts and snow from `antarctic_shell.ts`, the
 * things in it from `antarctic_props.ts`, and the scans (all CC0, from Poly
 * Haven) on every surface. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake antarctic
 *
 * where <out> is packs/antarctic. The folder's name is the map's id.
 * `npx tsx tools/realistic/antarctic.ts <out> draft` writes only a large
 * map.glb with the pictures as they are, in seconds, for looking at.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { cleanSnow, furnish, liteTriangles } from './antarctic_props.ts';
import { buildStation, finishMaterial, planStation, type Station, type SurfaceId, SURFACES } from './antarctic_shell.ts';
import { PACKS, texture } from './fetch.ts';
import { Builder, compress, createIo, writeVariant } from './kit.ts';

/** Surfaces from the scans; the same scan in another tint shares its pictures. */
async function scanned(b: Builder): Promise<(id: SurfaceId) => Material> {
  const made = new Map<SurfaceId, Material>();
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id];
    made.set(id, finishMaterial(s.scan
      ? b.surface(id, id === 'snow' ? await cleanSnow() : await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8, ...(id === 'glass' && { alpha: 0.16 }) }), id));
  }
  return (id) => made.get(id)!;
}

export async function bakeStation(out: string, draft = false): Promise<Station> {
  const io = await createIo();
  const b = new Builder(io, 'Antarctic Station');
  const station = planStation();
  const material = await scanned(b);
  const { props, kinds } = await furnish(b, io);
  console.log(`${props} props of ${kinds} kinds`);
  buildStation(b, station, material);
  await b.finish();
  if (draft) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'map.glb'), (await compress(io, b.doc, null)).glb);
    return station;
  }
  console.log('Compressing');
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false, budget: liteTriangles });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
  return station;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeStation(process.argv[2] ?? join(PACKS, 'antarctic'), process.argv[3] === 'draft');
}
