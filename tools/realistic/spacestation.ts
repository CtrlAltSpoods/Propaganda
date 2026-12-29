/**
 * Bakes Halcyon Station: the structure from `spacestation_shell.ts`, what
 * stands in it from `spacestation_layout.ts`, and the planet outside. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake spacestation
 *
 * where <out> is packs/spacestation. The folder's name is the map's id.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import * as THREE from 'three';
import { PACKS } from './fetch.ts';
import { Builder, compress, createIo, writeVariant } from './kit.ts';
import { furnish } from './spacestation_layout.ts';
import { liteTriangles } from './spacestation_props.ts';
import { material, pictures, Shape, type Stuff, welded } from './spacestation_shapes.ts';
import { buildStation, planStation, type Station, stuffOf } from './spacestation_shell.ts';
import { planetMap } from './spacestation_textures.ts';

/** The planet is a ball that shines by itself, because its day and night are already painted on. */
async function addPlanet(b: Builder, s: Station): Promise<void> {
  const map = b.doc.createTexture('planet').setImage(readFileSync(await planetMap(s.sun))).setMimeType('image/png');
  const m = b.doc.createMaterial('planet').setBaseColorFactor([0, 0, 0, 1]).setRoughnessFactor(1).setMetallicFactor(0).setEmissiveTexture(map).setEmissiveFactor([1, 1, 1]);
  const ball = new Shape().add('glowWhite', new THREE.SphereGeometry(s.planet.radius, 96, 64), s.planet.pos, true);
  for (const g of ball.parts.values()) b.shape('NOCOL_Planet', m, welded(g));
}

export async function bakeStation(out: string): Promise<void> {
  const io = await createIo();
  const b = new Builder(io, 'Halcyon Station');
  const station = planStation();
  console.log('Drawing and fetching surfaces');
  const from = await pictures(stuffOf(station)), made = new Map<Stuff, Material>();
  const get = (id: Stuff) => {
    if (!made.has(id)) made.set(id, material(b.doc, id, from));
    return made.get(id)!;
  };
  console.log('Furnishing');
  const { props, kinds } = await furnish(io, b, station);
  buildStation(b, station, get);
  await addPlanet(b, station);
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
  const lite = await writeVariant(io, b.doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false, budget: liteTriangles });
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeStation(process.argv[2] ?? join(PACKS, 'spacestation'));
}
