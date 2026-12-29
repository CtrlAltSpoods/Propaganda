/**
 * Bakes the castle: the building from `castle_shell.ts`, its furniture from
 * `castle_props.ts`, and scans from Poly Haven (all CC0) on every surface.
 *
 *   npm run packs:bake castle
 *
 * writes packs/castle/map.glb for desktops and map.lite.glb for phones. The
 * folder's name is the map's id.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material, NodeIO } from '@gltf-transform/core';
import { castleLite, furnishCastle } from './castle_props.ts';
import { buildCastle, type Castle, planCastle, type SurfaceId, SURFACES } from './castle_shell.ts';
import { PACKS, texture } from './fetch.ts';
import { Builder, createIo, writeVariant } from './kit.ts';

export const CASTLE_NAME = 'Torchlit Castle';

/** Surfaces from the scans; the same scan in another tint shares its pictures. */
async function scanned(b: Builder): Promise<(id: SurfaceId) => Material> {
  const made = new Map<SurfaceId, Material>();
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id];
    const m = s.scan
      ? b.surface(id, await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8, ...(id === 'glass' && { alpha: 0.3 }) });
    if (id === 'ember') m.setEmissiveFactor([1, 0.22, 0.03]);
    if (id === 'iron') m.setMetallicFactor(0.6);
    made.set(id, m);
  }
  return (id) => made.get(id)!;
}

/** The whole castle as one scene, before any compression. */
export async function assembleCastle(io: NodeIO): Promise<{ b: Builder; castle: Castle }> {
  const b = new Builder(io, CASTLE_NAME);
  const castle = planCastle();
  console.log('Fetching surfaces');
  const material = await scanned(b);
  console.log('Furnishing');
  const { props, kinds } = await furnishCastle(b, castle);
  console.log(`${props} props of ${kinds} kinds`);
  buildCastle(b, castle, material);
  await b.finish();
  return { b, castle };
}

export async function bakeCastle(out: string): Promise<{ desktop: number; lite: number }> {
  const io = await createIo();
  const { b } = await assembleCastle(io);
  console.log('Compressing');
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false, budget: castleLite });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
  return { desktop: desktop.bytes, lite: lite.bytes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeCastle(process.argv[2] ?? join(PACKS, 'castle'));
}
