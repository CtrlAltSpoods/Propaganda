/**
 * The things to hide as in the theme park: scans cut down to size, and the
 * ride cars, which are built here because nobody has scanned one that is free
 * to use. Every scan is CC0 from Poly Haven; docs/ASSETS.md lists the authors.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getBounds, Logger, type NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, prune, simplify, unpartition, weld } from '@gltf-transform/functions';
import { Matrix4, Vector3 } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, model } from './fetch.ts';
import type { V3 } from './kit.ts';
import { clearance, Mesher } from './park_mesh.ts';
import { CAROUSEL, CREAM, HORSES, MUSTARD, RED, SURFACE } from './themepark_build.ts';

export interface ParkItem {
  /** Poly Haven asset, or the function that builds it. */
  asset?: string;
  build?: (p: Mesher) => void;
  /** Name players see. */
  name: string;
  pick?: RegExp;
  without?: RegExp;
  /** Quarter turns anticlockwise from above, to bring its front to +Z. */
  turn?: 1 | 2 | 3;
  scale?: number;
  triangles?: number;
  lite?: number;
  texture?: 256 | 512 | 1024;
  error?: number;
  noGlass?: true;
  /** Repaints it: this colour, 0 to 255, over the scan's own light and dark. */
  paint?: V3;
}

/** A dodgem: a rounded rubber skirt, a painted shell, a bench and its pole. */
const bumper = (paint: string, stripe: V3) => (p: Mesher): void => {
  const shape = (k: number, rx: number, rz: number) => { const a = k * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 0.62; return [Math.sign(c) * Math.abs(c) ** q * rx, Math.sign(s) * Math.abs(s) ** q * rz] as [number, number]; };
  const ring = (rows: [number, number, number, number][], mat: string, c: V3) => p.sheet(mat, 28, rows.length - 1, (u, v) => {
    const [rx, rz, y, dz] = rows[Math.round(v * (rows.length - 1))]!, [x, z] = shape(1 - u, rx, rz);
    return [x, y, z + dz];
  }, { c });
  ring([[0.5, 0.82, 0.06, 0], [0.62, 0.95, 0.1, 0], [0.66, 1, 0.2, 0], [0.62, 0.95, 0.31, 0], [0.5, 0.82, 0.33, 0]], 'black', [0.045, 0.043, 0.04]);
  ring([[0.56, 0.88, 0.3, 0], [0.58, 0.9, 0.42, 0], [0.55, 0.86, 0.56, 0], [0.5, 0.8, 0.62, 0]], paint, [1, 1, 1]);
  // Bonnet, sloping back to the wheel, with a stripe.
  p.sheet(paint, 10, 8, (u, v) => { const x = (u - 0.5) * 2, w = 0.5 * (1 - 0.1 * v), t = v; return [x * w, 0.6 + 0.24 * Math.sin((0.25 + 0.75 * t) * 1.57) * (1 - 0.55 * x * x), 0.8 - t * 0.78 - 0.1 * x * x]; }, {});
  p.sheet('paintCream', 2, 8, (u, v) => { const x = (u - 0.5) * 0.24, t = v; return [x, 0.607 + 0.24 * Math.sin((0.25 + 0.75 * t) * 1.57), 0.8 - t * 0.78]; }, { c: stripe });
  p.quad(paint, [0.46, 0.3, 0.03], [-0.46, 0.3, 0.03], [-0.42, 0.72, 0.02], [0.42, 0.72, 0.02], {});
  // Seat and back.
  p.box('black', [-0.42, 0.28, -0.62], [0.42, 0.46, -0.14], { c: [0.13, 0.035, 0.03] });
  p.sheet('black', 6, 5, (u, v) => { const x = (0.5 - u) * 0.88, y = 0.44 + v * 0.52; return [-x, y, -0.55 - v * 0.14 + 0.05 * Math.cos(x * 3)]; }, { both: true, c: [0.15, 0.04, 0.033] });
  p.sheet(paint, 10, 5, (u, v) => { const a = (u - 0.5) * 2.5, y = 0.58 + v * (0.42 - 0.1 * Math.abs(u - 0.5)); return [-Math.sin(a) * 0.5, y, -0.36 - Math.cos(a) * 0.42]; }, { both: true });
  p.within(new Matrix4().makeRotationX(-0.9).setPosition(0, 0.86, 0.02), () => p.tube('black', Array.from({ length: 14 }, (_, i) => [Math.cos((i / 14) * 6.283) * 0.16, 0, Math.sin((i / 14) * 6.283) * 0.16] as V3), 0.014, 6, { closed: true, c: [0.06, 0.06, 0.06] }));
  p.tube('rust', [[0, 0.6, 0.18], [0, 0.74, 0.1], [0, 0.86, 0.02]], 0.02, 6);
  p.tube('rust', [[0, 0.6, -0.78], [0, 1.4, -0.8], [0, 2.3, -0.82]], 0.018, 6);
  for (const s of [-1, 1]) p.within(new Matrix4().makeRotationX(Math.PI / 2 - 0.3).setPosition(s * 0.3, 0.58, 0.86), () => p.lathe('mirror', [[0.085, -0.04], [0.09, 0.02], [0.06, 0.045], [0, 0.055]], 10));
};

/** A coaster car: a wooden tub with a carved prow, two benches and its wheels. */
const coasterCar = (tint: V3) => (p: Mesher): void => {
  const w = 0.56, L = 1.05;
  for (const s of [-1, 1]) {
    p.sheet('timber', 10, 3, (u, v) => { const z = -L + u * 2 * L, y = 0.3 + v * (0.5 + 0.13 * Math.cos(u * 9.4) + 0.16 * u * u); return [s * (w + 0.03 * Math.sin(v * 3)), y, s > 0 ? -z * 1 : z] as V3; }, { both: true, c: tint });
    p.beam('paintYellow', [s * (w + 0.04), 0.42, -L], [s * (w + 0.04), 0.42, L], 0.03, 0.05);
  }
  p.box('timber', [-w, 0.3, -L - 0.04], [w, 1.12, -L], { c: tint, grain: 1 });
  p.sheet('timber', 8, 6, (u, v) => { const x = (u - 0.5) * 2; return [x * w, 0.3 + v * 0.78, L + 0.34 * Math.sin(v * 2.2) * (1 - x * x) ** 0.6]; }, { both: true, c: tint });
  p.box('boards', [-w, 0.28, -L], [w, 0.33, L + 0.1], { grain: 2 });
  for (const z of [-0.85, 0.1]) {
    p.box('black', [-w + 0.04, 0.33, z], [w - 0.04, 0.58, z + 0.42], { c: [0.14, 0.04, 0.03] });
    p.box('black', [-w + 0.04, 0.55, z - 0.08], [w - 0.04, 1, z + 0.02], { c: [0.16, 0.045, 0.035] });
    p.tube('rust', [[-w, 0.88, z + 0.5], [0, 0.9, z + 0.56], [w, 0.88, z + 0.5]], 0.022, 6);
  }
  for (const x of [-0.42, 0.42]) for (const z of [-0.7, 0.7]) p.within(new Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, 0.14, z), () => p.lathe('rust', [[0, -0.05], [0.14, -0.05], [0.14, 0.03], [0.17, 0.03], [0.17, 0.05], [0, 0.05]], 12, { hard: true }));
  for (const z of [-0.7, 0.7]) p.beam('rust', [-0.42, 0.14, z], [0.42, 0.14, z], 0.05);
  for (const x of [-0.36, 0.36]) p.beam('rust', [x, 0.24, -L], [x, 0.24, L], 0.06, 0.09);
};

/** A stripy box of popcorn, as big as a person: it stood outside the sweet stall. */
const popcorn = (p: Mesher): void => {
  for (let k = 0; k < 4; k++) p.at(0, 0, 0, (k * Math.PI) / 2, () => {
    for (let i = 0; i < 6; i++) { const a = -1 + i / 3, b = a + 1 / 3; p.sheet('timber', 1, 3, (u, v) => { const r = 0.27 + 0.1 * v, x = a + (b - a) * u; return [x * r, v * (0.95 + 0.05 * (i % 2)), r]; }, { both: true, c: i % 2 ? RED : CREAM }); }
  });
  for (let i = 0; i < 34; i++) { const a = p.random(0, 6.3), d = Math.sqrt(p.rng()) * 0.33, r = p.random(0.08, 0.13); p.at(Math.cos(a) * d, 0.95 + (0.34 - d) * 0.5, Math.sin(a) * d, a, () => p.lathe('bulb', [[0, -r], [r * 0.9, -r * 0.4], [r, r * 0.4], [0, r]], 6, { c: [0.8, 0.68, 0.42] })); }
};

/** A drum for performing animals, long since retired to hold up a tarpaulin. */
const drum = (p: Mesher): void => {
  for (let i = 0; i < 16; i++) p.lathe('timber', [[0.52, 0], [0.42, 0.55]], 1, { from: (i / 16) * 6.2832, to: ((i + 1) / 16) * 6.2832, c: i % 2 ? RED : MUSTARD });
  p.lathe('paintYellow', [[0.53, 0], [0.55, 0.03], [0.53, 0.07], [0.51, 0.07]], 20);
  p.lathe('paintYellow', [[0.43, 0.5], [0.46, 0.53], [0.45, 0.58], [0.4, 0.58]], 20);
  p.disc('boards', 0.42, 0.57, 16);
};

const items = {
  whiteHorse: { asset: 'horse_statue_01', name: 'White_Horse', scale: 6.6, triangles: 7000, texture: 512, paint: [205, 196, 176], without: /_base/ },
  redHorse: { asset: 'horse_statue_01', name: 'Red_Horse', scale: 6.6, triangles: 7000, texture: 512, paint: [140, 52, 38], without: /_base/ },
  blackHorse: { asset: 'horse_statue_01', name: 'Black_Horse', scale: 6.6, triangles: 7000, texture: 512, paint: [58, 54, 56], without: /_base/ },
  redDodgem: { build: bumper('paintRed', CREAM), name: 'Red_Dodgem' },
  blueDodgem: { build: bumper('paintBlue', MUSTARD), name: 'Blue_Dodgem' },
  yellowDodgem: { build: bumper('paintYellow', RED), name: 'Yellow_Dodgem' },
  coasterCar: { build: coasterCar([0.5, 0.09, 0.07]), name: 'Coaster_Car' },
  ghostCar: { build: coasterCar([0.16, 0.1, 0.2]), name: 'Ghost_Train_Car' },
  popcorn: { build: popcorn, name: 'Giant_Popcorn' },
  drum: { build: drum, name: 'Circus_Drum' },
  picnicTable: { asset: 'wooden_picnic_table', name: 'Picnic_Table', triangles: 3500, texture: 512 },
  bench: { asset: 'painted_wooden_bench', name: 'Park_Bench', triangles: 4000, texture: 512 },
  coffeeCart: { asset: 'CoffeeCart_01', name: 'Snack_Cart', triangles: 9000, lite: 4500, texture: 1024, noGlass: true },
  monobloc: { asset: 'plastic_monobloc_chair_01', name: 'Plastic_Chair', triangles: 2500, texture: 256 },
  cafeChair: { asset: 'outdoor_table_chair_set_01', name: 'Cafe_Chair', pick: /chair_01$/, triangles: 3500, texture: 512 },
  cafeTable: { asset: 'outdoor_table_chair_set_01', name: 'Cafe_Table', pick: /_table$/, triangles: 3000, texture: 512 },
  stool: { asset: 'folding_wooden_stool', name: 'Folding_Stool', triangles: 2500, texture: 512 },
  bin: { asset: 'metal_trash_can', name: 'Rusty_Bin', pick: /rust/, triangles: 4500, texture: 512 },
  rubbish: { asset: 'trashbag', name: 'Rubbish_Bag', triangles: 3000, texture: 512 },
  box: { asset: 'cardboard_box_01', name: 'Cardboard_Box', triangles: 1500, texture: 512 },
  tyre: { asset: 'old_tyre', name: 'Old_Tyre', triangles: 2500, texture: 512 },
  barrier: { asset: 'concrete_road_barrier', name: 'Concrete_Barrier', triangles: 2000, texture: 512 },
  generator: { asset: 'portable_generator', name: 'Generator', triangles: 7000, texture: 512 },
  utility: { asset: 'utility_box_01', name: 'Fuse_Cabinet', triangles: 3000, texture: 512 },
  hydrant: { asset: 'fire_hydrant', name: 'Fire_Hydrant', pick: /aged/, triangles: 4000, texture: 512 },
  register: { asset: 'CashRegister_01', name: 'Cash_Register', triangles: 4500, texture: 512 },
  boombox: { asset: 'boombox', name: 'Boombox', triangles: 4500, texture: 512 },
  megaphone: { asset: 'Megaphone_01', name: 'Megaphone', triangles: 2500, texture: 256 },
  duck: { asset: 'rubber_duck_toy', name: 'Prize_Duck', scale: 1.6, triangles: 2500, texture: 256 },
  elephant: { asset: 'carved_wooden_elephant', name: 'Prize_Elephant', scale: 3.6, triangles: 4000, texture: 512 },
  propane: { asset: 'propane_tank', name: 'Gas_Bottle', triangles: 3000, texture: 512 },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', triangles: 5000, texture: 512 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', triangles: 4500, texture: 512 },
  oilDrum: { asset: 'Barrel_01', name: 'Oil_Drum', triangles: 2500, texture: 512 },
  woodBarrel: { asset: 'wine_barrel_01', name: 'Wooden_Barrel', triangles: 4000, texture: 512 },
  crate: { asset: 'wooden_crate_02', name: 'Wooden_Crate', triangles: 3000, texture: 512 },
  planter: { asset: 'planter_box_01', name: 'Planter_Box', triangles: 5000, texture: 512 },
  pot: { asset: 'planter_pot_clay', name: 'Clay_Pot', triangles: 2500, texture: 256 },
  chest: { asset: 'treasure_chest', name: 'Treasure_Chest', triangles: 5000, texture: 512 },
  cannon: { asset: 'cannon_01', name: 'Cannon', triangles: 6000, texture: 512 },
  wheelchair: { asset: 'wheelchair_01', name: 'Wheelchair', triangles: 7000, texture: 512 },
  barberChair: { asset: 'BarberShopChair_01', name: 'Barber_Chair', triangles: 6000, texture: 512 },
  floorSign: { asset: 'WetFloorSign_01', name: 'Wet_Floor_Sign', texture: 256 },
  chalkboard: { asset: 'standing_chalkboard_01', name: 'Chalkboard', triangles: 2500, texture: 512 },
  gnome: { asset: 'garden_gnome', name: 'Garden_Gnome', triangles: 4500, texture: 512 },
  cat: { asset: 'concrete_cat_statue', name: 'Stone_Cat', scale: 1.8, triangles: 4000, texture: 512 },
  statue: { asset: 'gothic_statue', name: 'Stone_Queen', triangles: 7000, texture: 512 },
  bucket: { asset: 'wooden_bucket_01', name: 'Wooden_Bucket', triangles: 3000, texture: 512 },
  television: { asset: 'Television_01', name: 'Television', triangles: 3000, texture: 512 },
  jerrycan: { asset: 'metal_jerrycan', name: 'Jerrycan', triangles: 3000, texture: 256 },
} satisfies Record<string, ParkItem>;

export type ParkKey = keyof typeof items;
export const PARK_ITEMS: Record<ParkKey, ParkItem> = items;

/** How big each cut scan is, in metres: enough to build the park for its tests without the scans. The bake says so when one has changed. */
export const SCAN_SIZES: Partial<Record<ParkKey, V3>> = {
  whiteHorse: [1.076, 1.379, 0.698], redHorse: [1.076, 1.379, 0.698], blackHorse: [1.076, 1.379, 0.698], picnicTable: [2.236, 0.746, 3.022], bench: [1.165, 0.889, 0.497], coffeeCart: [2.167, 1.718, 1.073],
  monobloc: [0.642, 0.88, 0.628], cafeChair: [0.574, 0.859, 0.661], cafeTable: [0.692, 0.726, 0.692], stool: [0.527, 0.442, 0.547], bin: [0.773, 0.906, 0.548], rubbish: [0.528, 0.575, 0.463], box: [0.387, 0.341, 0.516],
  tyre: [0.6, 0.6, 0.165], barrier: [1.544, 0.83, 0.639], generator: [0.817, 0.575, 0.564], utility: [0.52, 1.12, 0.432], hydrant: [0.274, 0.799, 0.317], register: [0.6, 0.621, 0.624], boombox: [0.724, 0.47, 0.186],
  megaphone: [0.371, 0.284, 0.227], duck: [0.342, 0.457, 0.48], elephant: [0.392, 0.347, 0.207], propane: [0.337, 0.554, 0.337], toolChest: [0.685, 0.652, 0.407], handTruck: [0.593, 1.402, 0.692], oilDrum: [0.563, 0.88, 0.563],
  woodBarrel: [0.742, 0.87, 0.755], crate: [0.529, 0.464, 1.166], planter: [0.913, 0.425, 0.414], pot: [0.266, 0.222, 0.263], chest: [0.955, 0.616, 0.522], cannon: [1.233, 0.773, 2.299], wheelchair: [0.824, 1.103, 1.09],
  barberChair: [0.757, 1.489, 1.328], floorSign: [0.3, 0.63, 0.359], chalkboard: [0.92, 1.509, 0.759], gnome: [0.257, 0.598, 0.209], cat: [0.275, 0.509, 0.45], statue: [1.473, 1.74, 1.564], bucket: [0.366, 0.55, 0.342],
  television: [0.6, 0.457, 0.471], jerrycan: [0.35, 0.455, 0.172],
};

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const item = Object.values(PARK_ITEMS).find((i) => i.name === name);
  if (item) return item.lite ?? Math.round(Math.min(item.triangles ?? 3000, 7000) * 0.45);
  return Infinity;
}

const RECIPE = 3;

export async function cutProp(io: NodeIO, key: ParkKey): Promise<string> {
  const item = PARK_ITEMS[key], source = await model(item.asset!);
  const { name: _, lite: __, ...recipe } = item;
  const hash = createHash('sha256').update(JSON.stringify([RECIPE, { ...recipe, pick: String(item.pick), without: String(item.without) }])).digest('hex').slice(0, 10);
  const dir = join(CACHE, 'themepark'), path = join(dir, `${key}-${hash}.glb`);
  if (existsSync(path)) return path;
  const doc = await io.read(source);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0]!;
  for (const node of scene.listChildren()) if (item.pick && !item.pick.test(node.getName())) node.dispose();
  if (scene.listChildren().length === 0) throw new Error(`${key}: no part of ${item.asset} matches ${item.pick}`);
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const m = prim.getMaterial();
    // A few scans carry unused poses, which copies of a model cannot be drawn with.
    for (const t of prim.listTargets()) prim.removeTarget(t);
    if ((item.without && item.without.test(m?.getName() ?? '')) || (item.noGlass && m?.getAlphaMode() === 'BLEND')) prim.dispose();
  }
  for (const mat of root.listMaterials()) {
    const orm = mat.getMetallicRoughnessTexture();
    const red = orm?.getImage() && (await sharp(orm.getImage()!).stats()).channels[0]!.mean;
    if (orm && red && red > 30 && !mat.getOcclusionTexture() && /_arm_/i.test(orm.getURI() || orm.getName())) mat.setOcclusionTexture(orm);
    // Nothing in a prop is drawn as a pane, whatever the scan called it.
    if (/glass/i.test(mat.getName())) mat.setName(mat.getName().replace(/glass/gi, 'gloss')).setAlphaMode('OPAQUE');
    const map = mat.getBaseColorTexture();
    if (item.paint && map?.getImage()) {
      const { data, info } = await sharp(map.getImage()!).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
      let mean = 0;
      for (let i = 0; i < data.length; i += info.channels) mean += (data[i]! * info.channels) / data.length;
      const out = Buffer.alloc(info.width * info.height * 3);
      for (let i = 0; i < info.width * info.height; i++) {
        const light = (data[i * info.channels]! / mean) ** 0.8;
        for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.min(255, item.paint[k]! * light);
      }
      map.setImage(await sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer()).setMimeType('image/png').setURI('');
      mat.setMetallicFactor(0).setRoughnessFactor(0.8);
    }
  }
  const s = item.scale ?? 1, a = ((item.turn ?? 0) * Math.PI) / 4;
  const frame = doc.createNode(key).setScale([s, s, s]).setRotation([0, Math.sin(a), 0, Math.cos(a)]);
  for (const node of scene.listChildren()) frame.addChild(node);
  scene.addChild(frame);
  await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld());
  const drawn = count(root.listMeshes().flatMap((m) => m.listPrimitives()));
  if (item.triangles && drawn > item.triangles) {
    await MeshoptSimplifier.ready;
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: item.triangles / drawn, error: item.error ?? 0.006 }));
  }
  const side = item.texture ?? 512, detail = side === 1024 ? 512 : side / 2;
  for (const mat of root.listMaterials()) {
    for (const [texture, max] of [[mat.getBaseColorTexture(), side], [mat.getEmissiveTexture(), side], [mat.getNormalTexture(), detail], [mat.getMetallicRoughnessTexture(), detail], [mat.getOcclusionTexture(), detail]] as const) {
      const image = texture?.getImage();
      if (!texture || !image) continue;
      const meta = await sharp(image).metadata();
      if (Math.max(meta.width, meta.height) <= max) continue;
      texture.setImage(await sharp(image).resize(max, max, { fit: 'inside', kernel: 'lanczos3' }).png().toBuffer()).setMimeType('image/png').setURI('');
    }
  }
  await doc.transform(prune(), unpartition());
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, await io.writeBinary(doc));
  const { min, max } = getBounds(root.listScenes()[0]!);
  console.log(`  cut ${key}: ${max.map((v, i) => (v - min[i]!).toFixed(2)).join(' x ')} m, ${count(root.listMeshes().flatMap((m) => m.listPrimitives()))} triangles`);
  return path;
}

const count = (prims: { getIndices(): { getCount(): number } | null }[]) => prims.reduce((n, q) => n + (q.getIndices()?.getCount() ?? 0) / 3, 0);

export const builtMesher = (): Mesher => new Mesher(SURFACE);

// ------------------------------------------------------------ where they are

/** What, x, z, yaw, and if not the ground or the floor beneath, how high. An `o` at the end: only in some rounds. */
type Row = [ParkKey, number, number, number, (number | 'o')?, 'o'?];
export interface Placement { item: ParkKey; x: number; z: number; yaw: number; y?: number; optional: boolean }

const PI = Math.PI;
const rows: Row[] = [
  // ---- the square
  ['bench', -5.6, 15.4, 2.6], ['bench', 5.4, 15.6, -2.7], 
  ['planter', -3.4, 14.6, 0], ['planter', 3.6, 21.6, 0.1], ['planter', -3.6, 22.4, 0], ['bin', 6.4, 18.6, -1.2], ['bin', -6.6, 24.2, 0.4],
  ['pot', 2.3, 27.1, 0], ['pot', -2.3, 27.2, 1], ['register', -4.6, 25.3, PI, 0], ['barrier', 1.4, 23.6, 0.15], ['rubbish', -8, 27.6, 0.4], 
  ['statue', -9.6, 26.8, 2.3], ['statue', 9.2, 26.6, -2.4, 'o'], ['megaphone', 4.6, 25.2, 2, 0],
  // ---- carousel: its horses are added below
  ['drum', -9.6, 8.9, 0], ['popcorn', 5.6, 9.6, -0.5], ['bin', 5.9, 1.2, -1], ['bench', -9.6, 1.6, 1.3], ['bench', 2.6, 12.4, 2.8], ['stool', 0.6, 3.8, 0.5, 'o'], ['coffeeCart', -9.4, 12.4, 2.3],
  // ---- stalls
  ['duck', -30.35, 7.7, PI / 2, 1.3], ['duck', -30.35, 8.7, PI / 2, 1.3], ['duck', -30.35, 9.7, PI / 2, 1.3, 'o'], ['bucket', -29, 9.3, 0], ['bucket', -28.5, 7.2, 2],
  ['woodBarrel', -30, 13.6, 0], ['elephant', -30.4, 15, PI / 2, 1.3], ['crate', -29.3, 15.4, 0.3],
  ['register', -28, 20.7, PI / 2, 0.93], ['boombox', -30.4, 19.6, PI / 2, 1.3], ['box', -29.6, 21.4, 0.4], ['elephant', -30.4, 21, PI / 2, 1.3],
  ['drum', -23.6, 26.9, 0], ['duck', -24.6, 27.6, PI, 1.3], ['elephant', -23.4, 27.6, PI, 1.3], ['television', -25.6, 27.55, PI, 1.3],
  ['popcorn', -18.8, 19.7, -1.4], ['register', -17.9, 10.3, -PI / 2, 0.93], ['duck', -15.6, 10.4, -PI / 2, 1.3], ['monobloc', -16.2, 17.6, -1.2], ['jerrycan', -16.5, 18.3, 1],
  ['bin', -20.4, 7, 0.4], ['bin', -26, 23.4, 1.2], ['bench', -23.8, 11, PI / 2], ['chalkboard', -20.2, 21.8, -2.2], ['chalkboard', -26.4, 11.4, 1.2], ['rubbish', -27.4, 17.4, 0], ['rubbish', -21, 25.6, 1], ['monobloc', -25.4, 18.8, 0.9], ['tyre', -30.9, 17.4, 0], ['cannon', -13.2, 25.6, 2.4],
  // ---- ghost train
  ['ghostCar', -16, -3.5, -PI / 2], ['ghostCar', -20.8, -11, PI / 2], ['chest', -21.7, -0.55, PI], ['statue', -18.4, -5.7, -0.9], ['statue', -27.2, -8.2, 0.6], ['wheelchair', -21.6, 3, 2.2], ['barberChair', -18.1, 3, -2.2], ['chest', -26.2, -13, 0.2],
  ['woodBarrel', -18, -13, 0], ['crate', -21.8, -7.8, 0.2], ['television', -23.3, -6.1, -0.6], ['statue', -27.8, -2.1, 0.3], ['cat', -30, -2, PI / 2, 0.74], ['cat', -30.1, -5.7, PI / 2, 0.74], ['barberChair', -30, 3, 2.1, 'o'], ['whiteHorse', -27.6, -12.6, 0.8],
  // ---- yard
  ['generator', -24.6, -26.2, 0], ['toolChest', -28.8, -22.2, PI / 2], ['toolChest', -23.7, -22.2, -PI / 2, 'o'], ['tyre', -29.2, -24.4, 0], ['propane', -29.5, -25.4, 0], ['jerrycan', -26, -26.5, 0.4, 0.94], ['boombox', -28.4, -26.5, 0.1, 0.94], ['handTruck', -23.6, -25.4, -PI / 2],
  ['oilDrum', -22, -21.4, 0], ['oilDrum', -21.3, -20.9, 1], ['oilDrum', -21.9, -20.4, 2, 'o'], ['redDodgem', -19.6, -26.9, 0.1], ['crate', -19.8, -24.6, 0.4], ['redHorse', -22.2, -17.6, 2.1], ['utility', -17.2, -22.6, -PI / 2], ['barrier', -18.4, -16.4, 0.3], ['tyre', -24.8, -16.2, 0],
  // ---- wheel
  ['bin', -9.6, -9, 0.5], ['bench', -11.2, -12.6, PI / 2], ['chalkboard', 5, -4.4, 0.3], ['monobloc', 0.6, -7.2, 0.6], ['utility', -9.8, -15.6, 0.1], ['hydrant', 5.4, -14.6, 0], ['barrier', -12.4, -8.4, 1.2, 'o'], ['rubbish', -10, -18.8, 0],
  // ---- station
  ['coasterCar', -3.6, -26, -PI / 2], ['coasterCar', -1, -26, -PI / 2], ['coasterCar', 1.6, -26, -PI / 2, 'o'], ['coasterCar', 13.8, -4.6, 0.9], ['bench', -4.4, -22.9, PI], ['bin', 3.6, -22.9, 0], ['handTruck', -7, -24.2, 0.9], ['crate', 4.6, -23.1, 0.2], ['stool', 4.9, -24.1, 1.4],
  // ---- inside the coaster's loop
  ['oilDrum', 16.4, -18.2, 0], ['tyre', 24.4, -16.4, 0], ['tyre', 17.8, -21.6, 0], ['cat', 21, -19.4, 0.4], ['blackHorse', 22.4, -14.2, 0.8], ['gnome', 14, -15.4, 2], ['gnome', 26, -21, 4], ['cannon', 18.8, -14.4, 2.6], ['hydrant', 30.6, -8.4, 0],
  // ---- dodgems
  ['redDodgem', 16, 3.4, 0.6], ['redDodgem', 24.4, 8.8, -2.2], ['blueDodgem', 18.8, 7.6, 2.4], ['blueDodgem', 26.4, 3.2, -0.6], ['yellowDodgem', 21.6, 4.4, 1.4], ['yellowDodgem', 27, 10.2, -1.9], ['yellowDodgem', 15.2, 9.8, 1.1, 'o'], ['redDodgem', 22.6, 10.2, 1.8, 'o'], ['blueDodgem', 19.8, 1.6, -1.2],
  ['megaphone', 27.2, 1.3, 0.2, 1.42], ['bin', 11.4, -1, 0.7], ['propane', 30.6, -1.8, 0], ['oilDrum', 30.6, 13.6, 0],
  // ---- teacups, tea room and helter-skelter
  ['cafeTable', 10.8, 24.8, 0.4], ['cafeChair', 9.9, 24.9, 1.7], ['cafeTable', 20.9, 26, 0], ['cafeChair', 21.8, 26.2, -1.5], ['cafeChair', 20.6, 25.1, 0.2], ['cafeChair', 11.7, 24.3, -1.2, 'o'],
  ['picnicTable', 27.6, 26.2, 0.2], ['picnicTable', 18.4, 17.6, 1.2], ['register', 14.2, 25.85, PI, 0.93], ['box', 17.6, 27.4, 0.2], ['television', 16.4, 28.15, PI, 1.3, 'o'],
  ['floorSign', 9.8, 18, 0.6], ['floorSign', 19.6, 23, -0.6, 'o'], ['monobloc', 29.6, 23.4, -1.9], ['planter', 21.2, 15.6, 0], ['pot', 23.4, 28, 0.3], ['rubbish', 30.6, 19.4, 0], ['coffeeCart', 11, 15.6, 2.9], ['drum', 28.6, 20.4, 0],
];

/** Every prop's place. The carousel keeps its horses in the colours they always had. */
export function placements(): Placement[] {
  const out = rows.map(([item, x, z, yaw, a, b]): Placement => ({ item, x, z, yaw, ...(typeof a === 'number' && { y: a }), optional: a === 'o' || b === 'o' }));
  const turn = new Matrix4().makeRotationY(CAROUSEL.yaw).setPosition(CAROUSEL.x, 0, CAROUSEL.z);
  HORSES.forEach((h, i) => {
    const at = new Vector3(h.x, 0, h.z).applyMatrix4(turn);
    out.push({ item: (['whiteHorse', 'redHorse', 'blackHorse'] as const)[i % 3]!, x: at.x, z: at.z, yaw: h.yaw + CAROUSEL.yaw, y: CAROUSEL.deck, optional: i % 5 === 4 });
  });
  return out;
}

/** The floor under a spot, looking down from `from`. */
export function floorAt(p: Mesher, x: number, z: number, from = 1.25): number {
  let best = 0;
  for (const s of p.solids) if (s.max[1] <= from && s.max[1] > best && clearance(s, x, z) === 0) best = s.max[1];
  return best;
}
