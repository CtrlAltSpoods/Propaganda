/**
 * Bakes the abandoned hospital: the building from `hospital_shell.ts`, its
 * furniture from `hospital_props.ts`, scans from Poly Haven (all CC0) on the
 * surfaces, and the marks and signs drawn in `hospital_textures.ts`.
 *
 *   npm run packs:bake hospital
 *
 * writes packs/hospital/map.glb for desktops and map.lite.glb for phones. The
 * folder's name is the map's id. With DRAFT=1 only the first, uncompressed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import { PACKS, texture } from './fetch.ts';
import { furnishHospital, hospitalLite } from './hospital_props.ts';
import { buildHospital, planHospital, type PlanDecal, SEE_THROUGH, type SurfaceId, SURFACES } from './hospital_shell.ts';
import { leaks, ripples, signs, stains } from './hospital_textures.ts';
import { Builder, compress, createIo, writeVariant } from './kit.ts';
import { repaint } from './themepark_textures.ts';

export const HOSPITAL_NAME = 'Abandoned Hospital';

/** Surfaces from the scans; the same scan in another tint shares its pictures. */
async function surfaces(b: Builder): Promise<{ material: (id: SurfaceId) => Material; decal: (kind: PlanDecal['kind']) => Material }> {
  const made = new Map<SurfaceId, Material>(), picture = (name: string, image: Uint8Array<ArrayBuffer>) => b.doc.createTexture(name).setImage(image).setMimeType('image/png');
  const peeling = await texture('peeling_painted_wall');
  // The scan's paint is coloured; white paint can take any tint. Where the plaster shows, it stays as it was.
  const bare = (r: number, g: number, bl: number) => { const hi = Math.max(r, g, bl), lo = Math.min(r, g, bl); return hi ? ((hi - lo) / hi - 0.25) / 0.08 : 0; };
  const white = picture('peel_white', new Uint8Array(await repaint(peeling.color, [205, 205, 200], bare, 'hospital 2', 1.35, [0.92, 0.84, 0.74])));
  for (const id of Object.keys(SURFACES) as SurfaceId[]) {
    const s = SURFACES[id], alpha = SEE_THROUGH[id];
    const m = s.scan
      ? b.surface(id, s.scan === 'peel' ? peeling : await texture(s.scan), { tint: s.tint, ...(s.roughness !== undefined && { roughness: s.roughness }) })
      : b.plain(id, s.tint, { roughness: s.roughness ?? 0.8, ...(alpha && { alpha }) });
    if (s.scan === 'peel') m.setBaseColorTexture(white);
    if (id === 'steel') m.setMetallicFactor(0.8);
    if (id === 'water_glass') m.setNormalTexture(picture('ripples', new Uint8Array(await ripples())).setExtras({ smooth: true }));
    made.set(id, m);
  }
  const marks = {} as Record<PlanDecal['kind'], Material>;
  for (const [kind, make] of [['leak', leaks], ['stain', stains], ['sign', signs]] as const) {
    marks[kind] = b.doc.createMaterial(`hospital_${kind}`).setBaseColorTexture(picture(`hospital_${kind}`, new Uint8Array(readFileSync(await make())))).setRoughnessFactor(kind === 'sign' ? 0.6 : 0.75).setMetallicFactor(0);
    if (kind !== 'sign') marks[kind].setAlphaMode('BLEND');
  }
  return { material: (id) => made.get(id)!, decal: (kind) => marks[kind] };
}

export async function bakeHospital(out: string): Promise<void> {
  const io = await createIo();
  const b = new Builder(io, HOSPITAL_NAME);
  const hospital = planHospital();
  console.log('Fetching surfaces');
  const { material, decal } = await surfaces(b);
  console.log('Furnishing');
  const { props, kinds } = await furnishHospital(io, b, hospital);
  buildHospital(b, hospital, material, decal);
  await b.finish();
  // Where a picture lies on a surface, to the nearest pixel of it: finer than that only makes the file bigger.
  for (const prim of b.doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
    if (uv instanceof Float32Array) for (let i = 0; i < uv.length; i++) uv[i] = Math.round(uv[i]! * 1024) / 1024;
  }
  console.log(`${props} props of ${kinds} kinds. Compressing`);
  if (process.env.DRAFT) {
    // For looking at while working on it: pictures as they are, and no file for phones.
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'map.glb'), (await compress(io, b.doc, null)).glb);
    return;
  }
  const desktop = await writeVariant(io, b.doc, join(out, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false, budget: hospitalLite });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeHospital(process.argv[2] ?? join(PACKS, 'hospital'));
}
