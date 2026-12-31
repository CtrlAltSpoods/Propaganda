/**
 * Bakes the Sunken Tomb: the plan from `tomb_plan.ts`, sand, cliff and sky from
 * `tomb_land.ts`, wall paintings from `tomb_art.ts`, statues and grave goods
 * from `tomb_models.ts`, and the things to hide as from `tomb_props.ts`.
 *
 *   npm run packs:bake tomb
 *
 * writes packs/tomb/map.glb and map.lite.glb. The folder's name is the map's id.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { PACKS, texture } from './fetch.ts';
import { Builder, compress, createIo, newGeometry, writeVariant } from './kit.ts';
import { type ArtId, paintings } from './tomb_art.ts';
import { drawLand, solidCliff, solidGround } from './tomb_land.ts';
import { planTomb, type PlanFace, type SurfaceId, SURFACES, type Tomb } from './tomb_plan.ts';
import { deskTriangles, furnish, liteTriangles, scenerySolids } from './tomb_props.ts';

export const TITLE = 'The Sunken Tomb';

/** A wall whose picture runs once from the floor to the ceiling. */
function mural(b: Builder, f: PlanFace, m: Material): void {
  const g = newGeometry(), [a, c, , d] = f.corners as [PlanFace['corners'][0], PlanFace['corners'][0], PlanFace['corners'][0], PlanFace['corners'][0]];
  const u = c.map((v, i) => v - a[i]!), v = d.map((k, i) => k - a[i]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
  const alongX = Math.abs(n[2]!) > Math.abs(n[0]!), tall = f.y1 - f.y0 > 5 ? 3.1 : f.y1 - f.y0, wide = f.surface === 'texts' ? tall * 2 : 8;
  // Turned with the wall, so nobody on it walks backwards.
  const way = alongX ? Math.sign(n[2]!) : -Math.sign(n[0]!);
  for (const p of f.corners) {
    g.pos.push(...p);
    g.nor.push(n[0]! / l, n[1]! / l, n[2]! / l);
    g.uv.push((way * (alongX ? p[0] : p[2])) / wide, 1 - (p[1] - f.y0) / tall);
  }
  g.idx.push(0, 1, 2, 0, 2, 3);
  b.shape(`NOCOL_${f.group}`, m, g);
}

/** Puts the plan into a Builder: rooms, tents, everything solid, lamps, starting places and the look. */
export function buildTomb(b: Builder, map: Tomb, material: (id: SurfaceId) => Material): void {
  for (const x of map.boxes) b.slab(`NOCOL_${x.group}`, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn);
  for (const w of map.wedges) b.wedge(`NOCOL_${w.group}`, w.bottom, w.top, material(w.surface), SURFACES[w.surface].tile);
  for (const f of map.faces) {
    if (f.surface === 'painted' || f.surface === 'texts') mural(b, f, material(f.surface));
    else b.quad(`NOCOL_${f.group}`, f.corners, material(f.surface), SURFACES[f.surface].tile);
  }
  for (const s of map.solids) b.col('Tomb', s.min, s.max);
  for (const s of map.solidWedges) b.colWedge('Tomb', s.bottom, s.top);
  for (const s of map.sheets) {
    b.quad('Canvas', s, null);
    b.quad('Canvas', [...s].reverse(), null);
  }
  solidGround(b);
  solidCliff(b);
  // The file format's own lights stop at sixteen; the renderer reads all of them from the scene's extras.
  map.lamps.slice(0, 16).forEach((l, i) => b.lamp(`Lamp_${l.room}_${i}`, l.pos, l.color, l.candela, l.range));
  for (const s of map.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of map.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras(map.extras);
}

/** Flat colours, for building the map without its scans. */
export const flatMaterials = (b: Builder) => (id: SurfaceId): Material => b.plain(id, SURFACES[id].flat, {});

async function scanned(b: Builder, art: Record<ArtId, Material>): Promise<(id: SurfaceId) => Material> {
  const made = new Map<SurfaceId, Material>();
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id];
    made.set(id, id in art ? art[id as ArtId] : s.scan ? b.surface(id, await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) }) : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8 }));
  }
  made.get('coals')!.setEmissiveFactor([1, 0.3, 0.06]);
  made.get('bulb')!.setEmissiveFactor([1, 0.85, 0.6]);
  made.get('gold')!.setMetallicFactor(0.9);
  made.get('bronze')!.setMetallicFactor(0.6);
  // Sun shines through canvas a little, so its shaded side is never black.
  made.get('canvas')!.setEmissiveFactor([0.035, 0.028, 0.018]);
  return (id) => made.get(id)!;
}

/** `only` makes one of the two files, or a quick `draft` of the first. */
export async function bakeTomb(out: string, only?: string): Promise<void> {
  const io = await createIo(), b = new Builder(io, TITLE), map = planTomb();
  console.log('Fetching surfaces');
  const art = await paintings(b), material = await scanned(b, art);
  console.log('Drawing the land');
  await drawLand(b, map, material, art.pillar);
  console.log('Furnishing');
  scenerySolids(map);
  await furnish(b, map);
  buildTomb(b, map, material);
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

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) await bakeTomb(process.argv[2] ?? join(PACKS, 'tomb'), process.argv[3]);
