/**
 * Bakes the Grand Hotel: the building from `hotel_shell.ts`, the furniture
 * from `hotel_props.ts` when that part is present, and the scans (all CC0,
 * from Poly Haven) on every surface. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake hotel
 *
 * where <out> is packs/hotel. The folder's name is the map's id.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { PACKS, texture } from './fetch.ts';
import { liteTriangles } from './hotel_props.ts';
import { buildHotel, type Hotel, planHotel, type Room, standIns, type SurfaceId, SURFACES, type V3 } from './hotel_shell.ts';
import { Builder, createIo, writeVariant } from './kit.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

/** What the furnishing part exports from `hotel_props.ts`. */
type Furnish = (b: Builder, rooms: Room[]) => Promise<{ lights: { pos: V3; room: string }[] }>;

/** Surfaces from the scans; the same scan in another tint shares its pictures. */
async function scanned(b: Builder): Promise<(id: SurfaceId) => Material> {
  const made = new Map<SurfaceId, Material>();
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id];
    made.set(id, s.scan
      ? b.surface(id, await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8, ...(id === 'glass' && { alpha: 0.16 }) }));
  }
  return (id) => made.get(id)!;
}

export async function bakeHotel(out: string): Promise<{ desktop: number; lite: number; hotel: Hotel }> {
  const io = await createIo();
  const b = new Builder(io, 'Grand Hotel');
  const hotel = planHotel();
  console.log('Fetching surfaces');
  const material = await scanned(b);

  const props = join(HERE, 'hotel_props.ts');
  if (existsSync(props)) {
    console.log('Furnishing');
    const { furnish } = (await import(pathToFileURL(props).href)) as { furnish: Furnish };
    const { lights } = await furnish(b, hotel.rooms);
    // A room's lamps move to its chandeliers, so the light comes from something.
    for (const room of new Set(lights.map((l) => l.room))) {
      const at = lights.filter((l) => l.room === room);
      hotel.lamps.filter((l) => l.room === room).forEach((lamp, i) => {
        if (at[i]) lamp.pos = [at[i].pos[0], at[i].pos[1] - 0.25, at[i].pos[2]];
      });
    }
  } else {
    console.log('No hotel_props.ts yet: one plain box stands in each room');
    standIns(b, hotel, material('wood'));
  }
  buildHotel(b, hotel, material);

  await b.finish();
  console.log('Compressing');
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false, budget: liteTriangles });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
  return { desktop: desktop.bytes, lite: lite.bytes, hotel };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeHotel(process.argv[2] ?? join(PACKS, 'hotel'));
}
