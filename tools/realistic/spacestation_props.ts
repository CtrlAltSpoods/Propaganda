/**
 * What stands about on the space station: things modelled for it in
 * `spacestation_models.ts`, and scans from Poly Haven for everything that a
 * real crew would bring from home. `spacestation_layout.ts` says where each
 * one stands.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type NodeIO } from '@gltf-transform/core';
import { simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { type HotelItem, prepareItem } from './hotel_props.ts';
import type { V3 } from './kit.ts';
import { build, type ModelKey, MODELS, sizeOf } from './spacestation_models.ts';
import { joined, material, pictures } from './spacestation_shapes.ts';
import { STATION_CACHE } from './spacestation_textures.ts';

const scans = {
  // ---- boxes and tools
  crate: { asset: 'plastic_crate_02', name: 'Stacking_Crate', size: [0.51, 0.25, 0.41], texture: 512 },
  tub: { asset: 'industrial_pastic_container', name: 'Storage_Tub', size: [0.46, 0.42, 0.63], texture: 512 },
  binBox: { asset: 'plastic_container', name: 'Lidded_Container', size: [0.9, 0.43, 0.63], texture: 512 },
  toolbox: { asset: 'metal_toolbox', name: 'Toolbox', size: [0.4, 0.31, 0.27], triangles: 7000, texture: 512 },
  toolCart: { asset: 'tool_cart', name: 'Tool_Trolley', size: [1.27, 0.97, 0.75], triangles: 12000, texture: 512 },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', size: [0.69, 0.65, 0.41], triangles: 7000, texture: 512 },
  weldingCart: { asset: 'portable_welding_cart', name: 'Welding_Cart', size: [0.84, 1.56, 0.66], triangles: 14000, texture: 1024 },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.58, 0.56], triangles: 12000, texture: 512 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 7000, texture: 512 },
  barrel: { asset: 'Barrel_02', name: 'Barrel', size: [0.49, 0.88, 0.49], texture: 512 },
  extinguisher: { asset: 'korean_fire_extinguisher_01', name: 'Fire_Extinguisher', size: [0.28, 0.66, 0.37], triangles: 6000, texture: 512 },
  // ---- desks and laboratory
  microscope: { asset: 'industrial_microscope', name: 'Microscope', size: [0.22, 0.46, 0.5], triangles: 8000, texture: 512 },
  instrument: { asset: 'vintage_spacecraft_instrument', name: 'Flight_Instrument', size: [0.41, 0.27, 0.2], triangles: 7000, texture: 512 },
  laptop: { asset: 'classic_laptop', name: 'Laptop', size: [0.65, 0.54, 0.49], triangles: 7000, texture: 512 },
  multimeter: { asset: 'retro_multimeter', name: 'Test_Meter', size: [0.22, 0.28, 0.2], triangles: 5000, texture: 512 },
  stool: { asset: 'metal_stool_01', name: 'Metal_Stool', size: [0.35, 0.88, 0.36], triangles: 5000, texture: 512 },
  medKit: { asset: 'medical_box', name: 'Medical_Case', size: [0.53, 0.1, 0.35], texture: 512 },
  moonRock: { asset: 'moon_rock_01', name: 'Moon_Rock', size: [0.42, 0.15, 0.22], scale: 2, triangles: 3000, texture: 512 },
  // ---- from home
  microwave: { asset: 'vintage_microwave', name: 'Microwave', size: [0.67, 0.33, 0.46], scale: 0.62, texture: 512 },
  ration: { asset: 'long_life_food', name: 'Food_Ration', size: [0.52, 0.24, 0.11], texture: 512 },
  flask: { asset: 'modified_thermos', name: 'Flask', size: [0.14, 0.31, 0.1], triangles: 4500, texture: 512 },
  cleaner: { asset: 'multi_cleaner_5_litre', name: 'Cleaner_Can', size: [0.22, 0.3, 0.11], texture: 512 },
  boombox: { asset: 'boombox', name: 'Boombox', size: [0.72, 0.47, 0.19], triangles: 7000, texture: 512 },
  duck: { asset: 'rubber_duck_toy', name: 'Rubber_Duck', size: [0.21, 0.29, 0.3], texture: 512 },
  // ---- greenhouse
  plant: { asset: 'potted_plant_01', name: 'Potted_Plant', size: [0.59, 1.34, 0.63], triangles: 16000, error: 0.01, texture: 512 },
  broadPlant: { asset: 'potted_plant_02', name: 'Broad_Leaf_Plant', size: [0.7, 0.84, 0.66], triangles: 14000, error: 0.01, texture: 512 },
  smallPlant: { asset: 'potted_plant_04', name: 'Small_Plant', size: [0.17, 0.27, 0.18], triangles: 4000, texture: 512, lite: 1500 },
  wateringCan: { asset: 'watering_can_metal_01', name: 'Watering_Can', size: [0.19, 0.2, 0.45], triangles: 5000, texture: 512 },
  seedTray: { asset: 'seeding_tray_01', name: 'Seed_Tray', size: [0.44, 0.12, 0.44], scale: 2, triangles: 4000, texture: 512 },
  // ---- planted in the beds, joined into one object for each bed
  fernA: { asset: 'fern_02', name: 'Fern', scenery: true, size: [0.55, 0.29, 0.61], pick: /fern_02_a/, texture: 512, triangles: 700, error: 0.02 },
  fernB: { asset: 'fern_02', name: 'Fern', scenery: true, size: [0.99, 0.43, 0.89], pick: /fern_02_b/, texture: 512, triangles: 700, error: 0.02 },
  calatheaA: { asset: 'calathea_orbifolia_01', name: 'Calathea', scenery: true, size: [0.6, 0.42, 0.53], pick: /_01_a/, texture: 512, triangles: 900, error: 0.02 },
  calatheaB: { asset: 'calathea_orbifolia_01', name: 'Calathea', scenery: true, size: [0.38, 0.28, 0.38], pick: /_01_c/, texture: 512, triangles: 900, error: 0.02 },
} satisfies Record<string, HotelItem>;

export type ScanKey = keyof typeof scans;
export const SCANS: Record<ScanKey, HotelItem> = scans;
export type ItemKey = ScanKey | ModelKey;

export const isModel = (key: ItemKey): key is ModelKey => key in MODELS;
export const nameOf = (key: ItemKey): string => (isModel(key) ? MODELS[key].name : SCANS[key].name);
export const isScenery = (key: ItemKey): boolean => !isModel(key) && SCANS[key].scenery === true;
export const itemSize = (key: ItemKey): V3 => (isModel(key) ? sizeOf(key) : SCANS[key].size);

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const model = Object.values(MODELS).find((m) => m.name === name);
  if (model) return model.lite;
  const item = Object.values<HotelItem>(SCANS).find((i) => i.name === name);
  if (!item) return Infinity;
  const longest = Math.max(...item.size);
  return item.lite ?? (item.scenery ? 700 : longest > 1.4 ? 2800 : longest > 0.7 ? 2200 : longest > 0.35 ? 1600 : 1000);
}

const HERE = dirname(fileURLToPath(import.meta.url));
let recipe: string | null = null;

/** Writes one modelled thing to the asset cache as a GLB, for the kit to place like any scan. */
async function writeModel(io: NodeIO, key: ModelKey): Promise<string> {
  recipe ??= createHash('sha256').update(['models', 'shapes', 'textures', 'props'].map((n) => readFileSync(join(HERE, `spacestation_${n}.ts`), 'utf8')).join()).digest('hex').slice(0, 10);
  const path = join(STATION_CACHE, `model-${key}-${recipe}.glb`);
  if (existsSync(path)) return path;
  const shape = build(key), doc = new Document(), buffer = doc.createBuffer(), mesh = doc.createMesh(key);
  const parts = joined(shape.parts), from = await pictures(parts.keys());
  for (const [stuff, g] of parts) {
    const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc.createPrimitive().setMaterial(material(doc, stuff, from)).setIndices(acc('SCALAR', new Uint32Array(g.idx)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv)));
    if (g.col) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(g.col)));
    mesh.addPrimitive(prim);
  }
  doc.createScene(key).addChild(doc.createNode(key).setMesh(mesh));
  // Things are smaller than walls, so half the detail does.
  for (const t of doc.getRoot().listTextures()) {
    if (/decal|screen/.test(t.getName())) continue;
    t.setImage(await sharp(t.getImage()!).resize(512, 512).png().toBuffer()).setMimeType('image/png');
  }
  await MeshoptSimplifier.ready;
  // Drops only triangles nobody could miss: the error allowed is a fraction of a millimetre.
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0004 }), unpartition());
  mkdirSync(STATION_CACHE, { recursive: true });
  writeFileSync(path, await io.writeBinary(doc));
  return path;
}

export async function prepare(io: NodeIO, key: ItemKey, check = true): Promise<string> {
  return isModel(key) ? writeModel(io, key) : (await prepareItem(io, key, SCANS[key], 'spacestation', check)).path;
}
