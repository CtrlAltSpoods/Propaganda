/**
 * The hotel's furnishing, thing by thing: which Poly Haven scan each one is,
 * how far it is cut down for the download, and how big it ends up. Every model
 * here is CC0; docs/ASSETS.md lists the authors.
 *
 * `size` is measured, not wished for: the sets in hotel_sets.ts are laid out
 * from it without opening a model, and `prepare` stops the bake if a model no
 * longer matches.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getBounds, Logger, type Material, Mesh, type NodeIO, type Primitive } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, prune, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, model, texture } from './fetch.ts';
import type { HotelLight, HotelRoom } from './hotel_sets.ts';
import { type Builder, createIo, type V3 } from './kit.ts';

export interface HotelItem {
  /** Poly Haven asset. */
  asset: string;
  /** Name players see. A scenery item is never a disguise and nobody collides with it. */
  name: string;
  scenery?: true;
  /** Width, height and depth in metres, front along +Z. */
  size: V3;
  /** Keep only the parts of the scan whose names match. */
  pick?: RegExp;
  /** Turn it so its front is +Z, in quarter turns anticlockwise from above. */
  turn?: 1 | 2 | 3;
  scale?: number;
  /** Most triangles to keep. */
  triangles?: number;
  /** Most triangles in the file for phones. Left out, it goes by size: see `liteTriangles`. */
  lite?: number;
  /** Longest side of the colour texture. The normal and roughness maps get half, except at 1024. */
  texture: 256 | 512 | 1024;
  /** How far a surface may move when triangles are dropped, as a share of the model's size. */
  error?: number;
  /** Leave out see-through parts: old glass that would render as a dark sheet. */
  noGlass?: true;
  /** Materials to leave out. */
  without?: RegExp;
  /** Bottles: the glass is painted this colour, because the game draws no clear glass inside props. */
  bottle?: V3;
  /** Dyes the largest piece of pale cloth: the blanket on a bed. */
  dye?: V3;
  /** Shows only part of a painting, so one scan makes several: left, top, right and bottom as shares of the canvas. Left past right mirrors it. */
  crop?: [number, number, number, number];
  /** Multiplies the painting's colour. */
  light?: V3;
}

const items = {
  // ---- beds, seats and tables
  bed: { asset: 'GothicBed_01', name: 'Bed', size: [1.49, 1.53, 2.04], triangles: 7500, texture: 1024 },
  redBed: { asset: 'GothicBed_01', name: 'Red_Bed', size: [1.49, 1.53, 2.04], triangles: 7500, texture: 1024, dye: [0.42, 0.07, 0.07] },
  blueBed: { asset: 'GothicBed_01', name: 'Blue_Bed', size: [1.49, 1.53, 2.04], triangles: 7500, texture: 1024, dye: [0.12, 0.2, 0.42] },
  greenBed: { asset: 'GothicBed_01', name: 'Green_Bed', size: [1.49, 1.53, 2.04], triangles: 7500, texture: 1024, dye: [0.15, 0.2, 0.12] },
  nightstand: { asset: 'ClassicNightstand_01', name: 'Nightstand', size: [0.57, 0.7, 0.42], texture: 512 },
  commode: { asset: 'GothicCommode_01', name: 'Chest_Of_Drawers', size: [1.2, 1.21, 0.58], texture: 512 },
  wardrobe: { asset: 'GothicCabinet_01', name: 'Wardrobe', size: [1.72, 2.36, 1.12], triangles: 7000, texture: 1024 },
  armchair: { asset: 'ArmChair_01', name: 'Armchair', size: [0.85, 1.06, 0.77], texture: 1024 },
  greenChair: { asset: 'GreenChair_01', name: 'Green_Chair', size: [0.67, 1.06, 0.66], texture: 512 },
  rockingChair: { asset: 'Rockingchair_01', name: 'Rocking_Chair', size: [0.71, 1, 0.83], triangles: 5000, texture: 512 },
  whiteSofa: { asset: 'Sofa_01', name: 'White_Sofa', size: [1.57, 0.8, 0.66], texture: 1024 },
  leatherSofa: { asset: 'sofa_02', name: 'Leather_Sofa', size: [1.81, 0.71, 0.82], texture: 1024 },
  ottoman: { asset: 'Ottoman_01', name: 'Footstool', size: [0.88, 0.62, 0.62], texture: 512 },
  diningTable: { asset: 'round_wooden_table_01', name: 'Round_Table', scale: 0.78, size: [1.09, 0.78, 1.09], triangles: 4000, texture: 512 },
  diningChair: { asset: 'dining_chair_02', name: 'Dining_Chair', size: [0.43, 0.97, 0.58], triangles: 5000, texture: 512 },
  carvedChair: { asset: 'gallinera_chair', name: 'Carved_Chair', size: [0.58, 1.03, 0.6], triangles: 6000, texture: 512 },
  oakChest: { asset: 'gallinera_table', name: 'Oak_Chest', size: [0.83, 0.49, 0.52], triangles: 3500, texture: 512 },
  coffeeTable: { asset: 'CoffeeTable_01', name: 'Coffee_Table', size: [1.54, 0.52, 0.97], triangles: 5000, texture: 512 },
  plantStand: { asset: 'side_table_tall_01', name: 'Plant_Stand', size: [0.38, 0.76, 0.38], triangles: 3000, texture: 512 },
  console: { asset: 'ClassicConsole_01', name: 'Hall_Table', size: [1.54, 0.95, 0.59], triangles: 5000, texture: 512 },
  barStool: { asset: 'bar_chair_round_01', name: 'Bar_Stool', size: [0.48, 0.75, 0.49], texture: 512, lite: 3200 },
  kitchenTable: { asset: 'wooden_table_02', name: 'Kitchen_Table', size: [1.13, 0.8, 0.71], texture: 512 },
  kitchenStool: { asset: 'wooden_stool_01', name: 'Kitchen_Stool', size: [0.42, 0.44, 0.44], triangles: 3000, texture: 512 },
  kitchenCabinet: { asset: 'painted_wooden_cabinet', name: 'Kitchen_Cabinet', size: [1.2, 1.18, 0.62], texture: 512 },
  dresser: { asset: 'vintage_cabinet_01', name: 'Dresser', size: [2.02, 2.24, 0.67], triangles: 12000, texture: 1024, noGlass: true },
  screen: { asset: 'chinese_screen_panels', name: 'Folding_Screen', size: [1.29, 1.6, 0.38], texture: 512 },
  // ---- things that stand on the floor
  grandfatherClock: { asset: 'vintage_grandfather_clock_01', name: 'Grandfather_Clock', size: [0.63, 2.19, 0.43], triangles: 7000, texture: 1024, noGlass: true },
  plant: { asset: 'potted_plant_01', name: 'Potted_Plant', size: [0.59, 1.34, 0.63], triangles: 16000, error: 0.01, texture: 512 },
  broadPlant: { asset: 'potted_plant_02', name: 'Broad_Leaf_Plant', size: [0.7, 0.84, 0.66], triangles: 14000, error: 0.01, texture: 512 },
  suitcase: { asset: 'vintage_suitcase', name: 'Suitcase', pick: /_01_/, size: [0.69, 0.57, 0.24], triangles: 3500, texture: 512, lite: 2800 },
  labelledSuitcase: { asset: 'vintage_suitcase', name: 'Travelled_Suitcase', pick: /_02_/, size: [0.69, 0.57, 0.24], triangles: 3500, texture: 512, lite: 2800 },
  trunk: { asset: 'treasure_chest', name: 'Travel_Trunk', size: [0.96, 0.62, 0.52], triangles: 5000, texture: 512 },
  barrel: { asset: 'wine_barrel_01', name: 'Wine_Barrel', size: [0.74, 0.87, 0.76], texture: 512, lite: 5000 },
  crate: { asset: 'wooden_crate_01', name: 'Wooden_Crate', size: [0.82, 0.35, 0.41], triangles: 3000, texture: 512 },
  milkCrate: { asset: 'plastic_crate_01', name: 'Milk_Crate', size: [0.3, 0.26, 0.41], texture: 512, lite: 7000 },
  bin: { asset: 'metal_trash_can', name: 'Dustbin', pick: /^metal_trash_can_(?!rust)|^metal_trash_can$/, size: [0.78, 0.91, 0.56], triangles: 5000, texture: 512 },
  bucket: { asset: 'wooden_bucket_01', name: 'Wooden_Bucket', size: [0.37, 0.55, 0.34], texture: 512 },
  floorSign: { asset: 'WetFloorSign_01', name: 'Wet_Floor_Sign', size: [0.3, 0.63, 0.36], texture: 512 },
  stove: { asset: 'electric_stove', name: 'Stove', size: [0.5, 0.86, 0.65], triangles: 5000, texture: 512, lite: 3000 },
  // ---- things that stand on something
  television: { asset: 'Television_01', name: 'Television', size: [0.6, 0.46, 0.47], texture: 512 },
  bedsideLamp: { asset: 'vintage_oil_lamp', name: 'Bedside_Lamp', size: [0.22, 0.47, 0.22], triangles: 4000, texture: 512, noGlass: true },
  mantelClock: { asset: 'mantel_clock_01', name: 'Mantel_Clock', size: [0.34, 0.16, 0.13], triangles: 4000, texture: 512, lite: 2000, noGlass: true },
  brassVase: { asset: 'brass_vase_01', name: 'Brass_Vase', size: [0.23, 0.69, 0.23], triangles: 3000, texture: 512 },
  ewer: { asset: 'brass_vase_02', name: 'Brass_Ewer', size: [0.21, 0.53, 0.21], triangles: 3000, texture: 512 },
  blueVase: { asset: 'antique_ceramic_vase_01', name: 'Blue_Vase', size: [0.26, 0.44, 0.26], triangles: 3000, texture: 512 },
  bust: { asset: 'marble_bust_01', name: 'Marble_Bust', size: [0.27, 0.52, 0.3], triangles: 5000, texture: 512 },
  lion: { asset: 'lion_head', name: 'Bronze_Lion', size: [0.32, 0.44, 0.21], triangles: 6000, texture: 512 },
  candelabra: { asset: 'brass_candleholders', name: 'Candelabra', pick: /_03$/, size: [0.41, 0.84, 0.36], triangles: 7000, texture: 512 },
  succulent: { asset: 'potted_plant_04', name: 'Small_Plant', size: [0.17, 0.27, 0.18], triangles: 4000, texture: 512, lite: 1500 },
  register: { asset: 'CashRegister_01', name: 'Cash_Register', size: [0.6, 0.62, 0.62], triangles: 4500, texture: 512 },
  books: { asset: 'book_encyclopedia_set_01', name: 'Encyclopedias', pick: /book(0\d|10)$/, size: [0.25, 0.24, 0.16], triangles: 5000, error: 0.1, texture: 512 },
  wine: { asset: 'wine_bottles_01', name: 'Wine_Bottle', pick: /burgundy/, without: /_wine_/, bottle: [0.012, 0.03, 0.012], size: [0.08, 0.31, 0.08], triangles: 2500, texture: 512, lite: 2600 },
  champagne: { asset: 'wine_bottles_01', name: 'Champagne_Bottle', pick: /champagne/, without: /_wine_/, bottle: [0.03, 0.09, 0.03], size: [0.08, 0.32, 0.08], triangles: 2500, texture: 512, lite: 2600 },
  goblet: { asset: 'brass_goblets', name: 'Goblet', pick: /_01$/, size: [0.15, 0.27, 0.15], triangles: 1500, texture: 256 },
  teapot: { asset: 'tea_set_01', name: 'Teapot', pick: /teapot/, size: [0.16, 0.16, 0.27], triangles: 3000, texture: 256 },
  cake: { asset: 'carrot_cake', name: 'Cake', size: [0.22, 0.1, 0.22], triangles: 3000, texture: 512 },
  copperPot: { asset: 'brass_pot_01', name: 'Copper_Pot', size: [0.3, 0.29, 0.3], texture: 512 },
  kettle: { asset: 'vintage_electric_kettle', name: 'Kettle', size: [0.32, 0.3, 0.25], triangles: 4000, texture: 512, lite: 1500 },
  jug: { asset: 'jug_01', name: 'Flowered_Jug', size: [0.28, 0.21, 0.17], triangles: 2500, texture: 512 },
  milkChurn: { asset: 'metal_jug', name: 'Milk_Churn', size: [0.2, 0.29, 0.2], texture: 512, lite: 3000 },
  basket: { asset: 'wicker_basket_01', name: 'Wicker_Basket', size: [0.38, 0.12, 0.29], triangles: 5000, error: 0.02, texture: 512, lite: 5000 },
  ukulele: { asset: 'Ukulele_01', name: 'Ukulele', size: [0.18, 0.53, 0.05], triangles: 4000, texture: 512 },
  // ---- scenery
  grandChandelier: { asset: 'Chandelier_03', name: 'Grand_Chandelier', scenery: true, scale: 2.1, size: [1.64, 2.19, 1.65], triangles: 5000, lite: 2500, texture: 512 },
  chandelier: { asset: 'Chandelier_01', name: 'Chandelier', scenery: true, size: [0.75, 0.8, 0.82], triangles: 5000, lite: 1500, texture: 512 },
  mirror: { asset: 'ornate_mirror_01', name: 'Mirror', scenery: true, scale: 1.3, size: [0.63, 0.97, 0.03], triangles: 5000, texture: 512 },
  landscape: { asset: 'fancy_picture_frame_01', name: 'Landscape', scenery: true, scale: 1.5, size: [0.9, 0.7, 0.03], texture: 512 },
  cityPicture: { asset: 'fancy_picture_frame_02', name: 'Gilt_Picture', scenery: true, scale: 1.2, size: [0.79, 0.92, 0.11], triangles: 6000, texture: 512 },
  ridersPicture: { asset: 'fancy_picture_frame_01', name: 'Riders', scenery: true, scale: 1.15, size: [0.69, 0.54, 0.02], texture: 512, crop: [1, 0.12, 0.4, 0.72], light: [0.85, 0.95, 1] },
  millPicture: { asset: 'fancy_picture_frame_01', name: 'House_By_The_Water', scenery: true, scale: 1.15, size: [0.69, 0.54, 0.02], texture: 512, crop: [0.05, 0.35, 0.65, 0.95], light: [1, 0.88, 0.66] },
  streetPicture: { asset: 'fancy_picture_frame_02', name: 'Street_Picture', scenery: true, scale: 0.9, size: [0.59, 0.69, 0.08], triangles: 6000, texture: 512, crop: [0.98, 0.33, 0.4, 0.91], light: [1, 0.9, 0.74] },
  dartboard: { asset: 'dartboard', name: 'Dartboard', scenery: true, size: [0.45, 0.45, 0.04], triangles: 1500, texture: 512 },
  wallClock: { asset: 'wall_clock', name: 'Wall_Clock', scenery: true, size: [0.32, 0.32, 0.04], texture: 512, lite: 1200, noGlass: true },
} satisfies Record<string, HotelItem>;

export type ItemKey = keyof typeof items;
export const HOTEL_ITEMS: Record<ItemKey, HotelItem> = items;

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const item = Object.values(HOTEL_ITEMS).find((i) => i.name === name);
  if (!item) return Infinity;
  const longest = Math.max(...item.size);
  return item.lite ?? (item.scenery ? 700 : longest > 1.4 ? 2800 : longest > 0.7 ? 2200 : longest > 0.35 ? 1600 : 1000);
}

/** Bump when `prepare` itself changes, so cached models are made again. */
const RECIPE = 3;
const ERROR = 0.004;

export interface Prepared { path: string; size: V3; triangles: number }

/**
 * Cuts one scan down to what the hotel needs and keeps the result in the
 * asset cache: the chosen parts, fewer triangles, one mesh per material and
 * smaller textures. The kit places the file like any other model. Another map
 * gives its own `item`; `key` then only names the file in the cache.
 */
export const prepare = (io: NodeIO, key: string, check = true, item: HotelItem = HOTEL_ITEMS[key as ItemKey]): Promise<Prepared> => prepareItem(io, key, item, 'hotel', check);

/** The same for any map: `map` names its folder in the asset cache. */
export async function prepareItem(io: NodeIO, key: string, item: HotelItem, map: string, check = true): Promise<Prepared> {
  const source = await model(item.asset);
  const { size: _, name: __, scenery: ___, lite: ____, ...recipe } = item;
  const hash = createHash('sha256').update(JSON.stringify([RECIPE, ERROR, { ...recipe, pick: String(item.pick), without: String(item.without) }])).digest('hex').slice(0, 10);
  const dir = join(CACHE, map);
  const path = join(dir, `${key}-${hash}.glb`);
  if (!existsSync(path)) {
    const doc = await io.read(source);
    doc.setLogger(new Logger(Logger.Verbosity.ERROR));
    const root = doc.getRoot();
    const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
    for (const node of scene.listChildren()) if (item.pick && !item.pick.test(node.getName())) node.dispose();
    if (scene.listChildren().length === 0) throw new Error(`${key}: no part of ${item.asset} matches ${item.pick}`);
    for (const mat of root.listMaterials()) {
      const orm = mat.getMetallicRoughnessTexture();
      // The red channel holds occlusion, except in a few scans that left it black.
      const red = orm?.getImage() && (await sharp(orm.getImage()!).stats()).channels[0]!.mean;
      if (orm && red && red > 30 && !mat.getOcclusionTexture() && /_arm_/i.test(orm.getURI() || orm.getName())) mat.setOcclusionTexture(orm);
      if (item.bottle && /_glass_/.test(mat.getName())) {
        // The renderer draws anything called glass as a window pane.
        mat.setName(mat.getName().replace('_glass_', '_bottle_')).setBaseColorTexture(null).setBaseColorFactor([...item.bottle, 1]).setMetallicRoughnessTexture(null).setOcclusionTexture(null)
          .setMetallicFactor(0).setRoughnessFactor(0.08);
      }
    }
    if (item.without) {
      for (const mesh of root.listMeshes()) {
        for (const prim of mesh.listPrimitives()) if (item.without.test(prim.getMaterial()?.getName() ?? '')) prim.dispose();
      }
    }
    if (item.dye) dyeCloth(root.listMeshes().flatMap((m) => m.listPrimitives()), await palest(root.listMaterials()[0]!), item.dye);
    for (const mat of root.listMaterials()) {
      if (!/_canvas/.test(mat.getName())) continue;
      if (item.light) mat.setBaseColorFactor([...item.light, 1]);
      if (item.crop) for (const prim of root.listMeshes().flatMap((m) => m.listPrimitives())) if (prim.getMaterial() === mat) cropCanvas(prim, item.crop);
    }
    if (item.noGlass) {
      for (const mesh of root.listMeshes()) {
        for (const prim of mesh.listPrimitives()) if (prim.getMaterial()?.getAlphaMode() === 'BLEND') prim.dispose();
      }
    }
    const s = item.scale ?? 1, a = ((item.turn ?? 0) * Math.PI) / 4;
    const frame = doc.createNode(key).setScale([s, s, s]).setRotation([0, Math.sin(a), 0, Math.cos(a)]);
    for (const node of scene.listChildren()) frame.addChild(node);
    scene.addChild(frame);
    await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld());
    const drawn = trianglesOf(root.listMeshes().flatMap((m) => m.listPrimitives()));
    if (item.triangles && drawn > item.triangles) {
      await MeshoptSimplifier.ready;
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: item.triangles / drawn, error: item.error ?? ERROR }));
    }
    for (const mat of root.listMaterials()) {
      const detail = item.texture === 1024 ? 1024 : item.texture / 2;
      const jobs = [[mat.getBaseColorTexture(), item.texture], [mat.getEmissiveTexture(), item.texture], [mat.getNormalTexture(), detail],
        [mat.getMetallicRoughnessTexture(), detail], [mat.getOcclusionTexture(), detail]] as const;
      for (const [texture, side] of jobs) {
        const image = texture?.getImage();
        if (!texture || !image) continue;
        const meta = await sharp(image).metadata();
        if (Math.max(meta.width, meta.height) <= side) continue;
        const small = sharp(image).resize(side, side, { fit: 'inside', kernel: 'lanczos3' });
        texture.setImage(await small.png().toBuffer()).setMimeType('image/png').setURI('');
      }
    }
    await doc.transform(prune(), unpartition());
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, await io.writeBinary(doc));
  }
  const made = await io.read(path);
  const { min, max } = getBounds(made.getRoot().listScenes()[0]!);
  const size = max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
  if (check && size.some((v, i) => Math.abs(v - item.size[i]!) > 0.02)) {
    throw new Error(`${key} is ${size.join(' x ')} m, but its list says ${item.size.join(' x ')}`);
  }
  return { path, size, triangles: trianglesOf(made.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) };
}

/** How bright a material's colour texture is at a spot, 0 to 255. */
async function palest(mat: Material): Promise<(u: number, v: number) => number> {
  const { data, info } = await sharp(mat.getBaseColorTexture()!.getImage()!).resize(256, 256).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const at = (t: number) => Math.min(255, Math.floor((t - Math.floor(t)) * 256));
  return (u, v) => data[(at(v) * 256 + at(u)) * info.channels]!;
}

/** Finds the pieces that hang together, and gives the largest pale one its own colour. */
function dyeCloth(prims: Primitive[], pale: (u: number, v: number) => number, dye: V3): void {
  for (const prim of prims) {
    const pos = prim.getAttribute('POSITION')!, uv = prim.getAttribute('TEXCOORD_0')!, index = prim.getIndices()!;
    const parent = Array.from({ length: pos.getCount() }, (_, i) => i), first = new Map<string, number>();
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
      return i;
    };
    for (let i = 0; i < parent.length; i++) {
      const spot = pos.getElement(i, [] as number[]).map((v) => v.toFixed(4)).join();
      if (first.has(spot)) parent[find(i)] = find(first.get(spot)!);
      else first.set(spot, i);
    }
    const corner = Array.from({ length: index.getCount() }, (_, i) => index.getScalar(i));
    for (let i = 0; i < corner.length; i += 3) for (const k of [1, 2]) parent[find(corner[i]!)] = find(corner[i + k]!);
    const pieces = new Map<number, { n: number; light: number }>();
    for (let i = 0; i < parent.length; i++) {
      const [u, v] = uv.getElement(i, [0, 0]), piece = pieces.get(find(i)) ?? { n: 0, light: 0 };
      piece.n++;
      piece.light += pale(u, v);
      pieces.set(find(i), piece);
    }
    const cloth = [...pieces].filter(([, p]) => p.light / p.n > 120).sort((a, b) => b[1].n - a[1].n)[0]?.[0];
    if (cloth === undefined) throw new Error('No pale cloth to dye');
    const part = (wanted: boolean) => {
      const kept = corner.filter((_, i) => (find(corner[i - (i % 3)]!) === cloth) === wanted);
      return index.clone().setArray(new Uint32Array(kept));
    };
    const mat = prim.getMaterial()!, blanket = prim.clone().setIndices(part(true));
    blanket.setMaterial(mat.clone().setName(`${mat.getName()}_blanket`).setBaseColorFactor([...dye, 1]));
    prim.setIndices(part(false));
    for (const mesh of prim.listParents()) if (mesh instanceof Mesh) mesh.addPrimitive(blanket);
  }
}

/** Stretches one part of a painting over the entire canvas. */
function cropCanvas(prim: Primitive, [left, top, right, bottom]: [number, number, number, number]): void {
  const uv = prim.getAttribute('TEXCOORD_0')!.clone(), lo = uv.getMin([]), hi = uv.getMax([]);
  for (let i = 0; i < uv.getCount(); i++) {
    const at = uv.getElement(i, []).map((v, k) => (v - lo[k]!) / (hi[k]! - lo[k]!));
    uv.setElement(i, [[left, right], [top, bottom]].map(([a, b], k) => lo[k]! + (a! + at[k]! * (b! - a!)) * (hi[k]! - lo[k]!)));
  }
  prim.setAttribute('TEXCOORD_0', uv);
}

function trianglesOf(prims: { getIndices(): { getCount(): number } | null; getAttribute(name: string): { getCount(): number } | null }[]): number {
  return prims.reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION')!).getCount() / 3, 0);
}

/** Furnishes the rooms with the kit. Returns where the chandeliers hang, for the building's lamps. */
export async function furnish(b: Builder, rooms: HotelRoom[]): Promise<{ lights: HotelLight[]; props: number; kinds: number }> {
  // Loaded here because the sets read this file's list while they load.
  const { isProp, planFurniture } = await import('./hotel_sets.ts');
  const { placements, lights, rugs } = planFurniture(rooms);
  const io = await createIo();
  const paths = new Map<ItemKey, string>();
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placements.map((p) => p.item))) paths.set(item, (await prepare(io, item)).path);
  if (rugs.length > 0) {
    // The same cloth as the corridors, so it costs no download.
    const weave = await texture('floral_jacquard');
    const cloth = { red: b.surface('carpet', weave, { tint: [0.8, 0.42, 0.38] }), blue: b.surface('rug_blue', weave, { tint: [0.4, 0.55, 0.85] }), green: b.surface('rug_green', weave, { tint: [0.5, 0.68, 0.42] }) };
    for (const r of rugs) b.slab('NOCOL_Rug', r.min, r.max, cloth[r.colour ?? 'red'], 1.5);
  }
  for (const p of placements) {
    const item = HOTEL_ITEMS[p.item];
    await b.place(paths.get(p.item)!, item.scenery ? `NOCOL_${item.name}` : `PROP_${item.name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  }
  const props = placements.filter(isProp);
  return { lights, props: props.length, kinds: new Set(props.map((p) => p.item)).size };
}