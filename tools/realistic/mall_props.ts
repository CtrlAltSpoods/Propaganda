/**
 * The mall's things: which Poly Haven scan each one is (all CC0; docs/ASSETS.md
 * lists the authors) or which model from `mall_made.ts`, and where each stands.
 *
 * `SIZES` is measured, not wished for: `prepare` stops the bake if a model no
 * longer matches, and the tests lay everything out from it without a model.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Document, getBounds, type Material, type NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, prune, simplify, unpartition, unweld, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, texture } from './fetch.ts';
import { type Builder, createIo, type Geometry, newGeometry, type V3 } from './kit.ts';
import { pipe } from './mall_art.ts';
import { build, type MadeKey, madeText } from './mall_made.ts';
import { type Area, type Mall, type PlanFitting } from './mall_shell.ts';
import { cut, type Part, shrink, trianglesOf } from './market_props.ts';
import { random } from './sculpt.ts';

export interface Item {
  name: string;
  scan?: Part;
  made?: MadeKey;
  /** Longest side of the colour pictures; the others get half. */
  texture?: 256 | 512 | 1024;
  noGlass?: true;
  /** Most triangles in the file for phones. */
  lite?: number;
  /** Thin it out to this many triangles even where its surfaces do not join, and shade it afresh. */
  crush?: number;
  /** Real makers' names on its picture, painted over: corners in 1024ths, then the colour. */
  cover?: [x0: number, y0: number, x1: number, y1: number, colour: string][];
}
const one = (name: string, asset: string, triangles: number, more: Partial<Part> & Pick<Item, 'texture' | 'noGlass' | 'lite' | 'crush' | 'cover'> = {}): Item => {
  const { texture: t, noGlass, lite, crush, cover, ...part } = more;
  return { name, scan: { asset, triangles, ...part }, ...(t && { texture: t }), ...(noGlass && { noGlass }), ...(lite && { lite }), ...(crush && { crush }), ...(cover && { cover }) };
};
const own = (name: string, made: MadeKey, lite?: number): Item => ({ name, made, ...(lite && { lite }) });

const items = {
  // ---- made for the mall
  arcadeDuck: own('Astro_Duck_Machine', 'arcadeDuck'), arcadeSock: own('Sock_Attack_Machine', 'arcadeSock'), arcadeRace: own('Racing_Machine', 'arcadeRace'), pongTable: own('Game_Table', 'pongTable'),
  claw: own('Claw_Machine', 'claw', 3600), gumball: own('Gumball_Machine', 'gumball', 2400), photoBooth: own('Photo_Booth', 'photoBooth'), directory: own('Mall_Map', 'directory'), drinks: own('Drinks_Machine', 'drinks'),
  rocketRide: own('Rocket_Ride', 'rocketRide', 3000), bin: own('Litter_Bin', 'bin'), bench: own('Mall_Bench', 'bench'), recordBin: own('Record_Rack', 'recordBin', 3400), cassettes: own('Tape_Stand', 'cassettes', 3000), clothesRack: own('Clothes_Rail', 'clothesRack'),
  dressForm: own('Shop_Dummy', 'dressForm'), popcorn: own('Popcorn_Cart', 'popcorn', 3600), jukebox: own('Jukebox', 'jukebox'), tray: own('Burger_Tray', 'tray', 1600), basket: own('Shopping_Basket', 'basket', 1800), queuePost: own('Rope_Post', 'queuePost'),
  gameBoxes: own('Board_Games', 'gameBoxes'), tapes: own('Video_Tapes', 'tapes'), teddy: own('Teddy_Bear', 'teddy', 2400), skateboard: own('Skateboard', 'skateboard'), deskSign: own('Neon_Lamp', 'deskSign'), stool: own('Diner_Stool', 'stool'),
  foodTable: own('Diner_Table', 'foodTable'), foodChair: own('Yellow_Chair', 'foodChair'), hairDryer: own('Hair_Dryer_Chair', 'hairDryer', 3000), scent: own('Giant_Perfume', 'scent'), bigCone: own('Giant_Ice_Cream', 'bigCone', 3000), filing: own('Filing_Cabinet', 'filing'),
  // ---- scanned
  television: one('Television', 'Television_01', 3000, { cover: [[380, 711, 476, 732, '#343434'], [513, 750, 534, 850, '#343434']] }), portable: one('Portable_Television', 'television_02', 2500), boombox: one('Boombox', 'boombox', 3500), register: one('Cash_Register', 'CashRegister_01', 4000, { noGlass: true }),
  laptop: one('Old_Computer', 'classic_laptop', 3500, { cover: [[459, 489, 505, 512, '#c4c4b8'], [571, 772, 597, 826, '#c9c9be']] }), payphone: one('Payphone', 'korean_public_payphone_01', 60000, { crush: 4000, cover: [[142, 318, 191, 438, '#1d1d1c'], [330, 30, 380, 76, '#b9b9b8'], [324, 172, 368, 190, '#b4b4b3'], [436, 338, 480, 360, '#b9b9b8']] }), barberChair: one('Barber_Chair', 'BarberShopChair_01', 6000, { lite: 3500, cover: [[528, 64, 692, 176, '#c89a54']] }), loungeChair: one('Lounge_Chair', 'mid_century_lounge_chair', 4500),
  armchair: one('Armchair', 'modern_arm_chair_01', 3500), sofa: one('Sofa', 'sofa_02', 4500, { lite: 3000 }), ottoman: one('Footstool', 'Ottoman_01', 2200), schoolChair: one('Office_Chair', 'SchoolChair_01', 2600), roundTable: one('Coffee_Table', 'coffee_table_round_01', 2200),
  potted: one('Potted_Plant', 'potted_plant_02', 6000, { error: 0.05, lite: 3000 }), chess: one('Chess_Set', 'chess_set', 5000, { error: 0.02, lite: 2600 }), ukulele: one('Ukulele', 'Ukulele_01', 2500), duck: one('Rubber_Duck', 'rubber_duck_toy', 1600),
  coffeeCart: one('Coffee_Cart', 'CoffeeCart_01', 11000, { texture: 1024, lite: 6000, noGlass: true }), chalkboard: one('Chalkboard', 'standing_chalkboard_01', 1500), floorSign: one('Wet_Floor_Sign', 'WetFloorSign_01', 800),
  sideTable: one('Side_Table', 'side_table_01', 1800), desk: one('Metal_Desk', 'metal_office_desk', 3000), handTruck: one('Hand_Truck', 'hand_truck', 4500, { lite: 3000 }), cardboard: one('Cardboard_Box', 'cardboard_box_01', 1200), crate: one('Plastic_Crate', 'plastic_crate_02', 2600),
  toolCart: one('Tool_Cart', 'tool_cart', 5000, { lite: 3000 }), tub: one('Storage_Tub', 'industrial_pastic_container', 2600), bag: one('Rubbish_Bag', 'trashbag', 2800), vase: one('Vase', 'ceramic_vase_02', 1500), whale: one('Bronze_Whale', 'bronze_whale_statue', 4500, { lite: 3000 }),
  microwave: one('Microwave', 'vintage_microwave', 3000, { noGlass: true }), stove: one('Cooker', 'electric_stove', 3500), gnome: one('Garden_Gnome', 'garden_gnome', 2500), bust: one('Marble_Bust', 'marble_bust_01', 3000), diningChair: one('Dining_Chair', 'dining_chair_02', 2600),
  extinguisher: one('Fire_Extinguisher', 'korean_fire_extinguisher_01', 3500, { noGlass: true }), football: one('Football', 'dirty_football', 60000, { crush: 1200 }), toolChest: one('Tool_Chest', 'metal_tool_chest', 3000),
} satisfies Record<string, Item>;

export type ItemKey = keyof typeof items;
export const MALL_ITEMS: Record<ItemKey, Item> = items;

/** Width, height and depth of each in metres, front along +Z. */
export const SIZES: Record<ItemKey, V3> = {
  arcadeDuck: [0.738, 1.82, 0.83],
  arcadeSock: [0.738, 1.82, 0.83],
  arcadeRace: [0.738, 1.82, 0.83],
  pongTable: [1.028, 0.723, 0.64],
  claw: [0.909, 1.98, 0.99],
  gumball: [0.43, 1.365, 0.43],
  photoBooth: [1.73, 2.06, 0.813],
  directory: [1.104, 1.86, 0.36],
  drinks: [0.94, 1.86, 0.75],
  rocketRide: [1.57, 1.34, 1.009],
  bin: [0.5, 0.96, 0.5],
  bench: [1.7, 0.416, 0.456],
  recordBin: [1.1, 0.876, 0.64],
  cassettes: [0.49, 1.7, 0.49],
  clothesRack: [1.26, 1.436, 0.54],
  dressForm: [0.68, 1.62, 0.449],
  popcorn: [0.748, 1.74, 0.582],
  jukebox: [0.94, 1.503, 0.63],
  tray: [0.42, 0.235, 0.3],
  basket: [0.459, 0.372, 0.342],
  queuePost: [0.35, 1.02, 0.35],
  gameBoxes: [0.406, 0.236, 0.323],
  tapes: [0.219, 0.215, 0.158],
  teddy: [0.506, 0.589, 0.395],
  skateboard: [0.8, 0.163, 0.206],
  deskSign: [0.404, 0.38, 0.163],
  stool: [0.39, 0.735, 0.39],
  foodTable: [0.81, 0.745, 0.81],
  foodChair: [0.442, 0.838, 0.489],
  hairDryer: [0.68, 1.54, 0.71],
  scent: [0.26, 0.396, 0.118],
  bigCone: [0.535, 1.532, 0.535],
  filing: [0.46, 1.32, 0.618],
  television: [0.6, 0.457, 0.471],
  portable: [0.4, 0.411, 0.35],
  boombox: [0.724, 0.47, 0.186],
  register: [0.598, 0.621, 0.624],
  laptop: [0.652, 0.543, 0.486],
  payphone: [0.401, 0.74, 0.296],
  barberChair: [0.757, 1.489, 1.328],
  loungeChair: [1.009, 1.169, 1.19],
  armchair: [0.82, 1.023, 0.987],
  sofa: [1.807, 0.709, 0.818],
  ottoman: [0.884, 0.624, 0.621],
  schoolChair: [0.566, 1.004, 0.673],
  roundTable: [1.301, 0.491, 1.301],
  potted: [0.701, 0.84, 0.655],
  chess: [0.551, 0.11, 0.548],
  ukulele: [0.178, 0.527, 0.05],
  duck: [0.214, 0.285, 0.3],
  coffeeCart: [2.167, 1.718, 1.073],
  chalkboard: [0.92, 1.509, 0.759],
  floorSign: [0.3, 0.63, 0.359],
  sideTable: [0.55, 0.551, 0.45],
  desk: [2, 0.788, 0.947],
  handTruck: [0.593, 1.402, 0.692],
  cardboard: [0.387, 0.341, 0.516],
  crate: [0.506, 0.254, 0.406],
  toolCart: [1.27, 0.962, 0.752],
  tub: [0.457, 0.419, 0.631],
  bag: [0.528, 0.575, 0.463],
  vase: [0.217, 0.308, 0.217],
  whale: [0.932, 1.073, 1.366],
  microwave: [1.074, 0.526, 0.746],
  stove: [0.503, 0.859, 0.647],
  gnome: [0.257, 0.598, 0.21],
  bust: [0.272, 0.515, 0.299],
  diningChair: [0.434, 0.973, 0.576],
  extinguisher: [0.279, 0.659, 0.367],
  football: [0.221, 0.22, 0.22],
  toolChest: [0.685, 0.652, 0.406],
};

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const found = (Object.entries(MALL_ITEMS) as [ItemKey, Item][]).find(([, i]) => i.name === name);
  if (!found) return /^plants|^palms/.test(name) ? 12000 : Infinity;
  const longest = Math.max(...SIZES[found[0]]);
  return found[1].lite ?? (longest > 1.4 ? 2800 : longest > 0.7 ? 2000 : longest > 0.35 ? 1500 : 1000);
}

// ------------------------------------------------------------------ making them

/** Bump when `prepare` itself changes, so cached models are made again. */
const RECIPE = 1;
const DIR = join(CACHE, 'mall');
export interface Prepared { path: string; size: V3; triangles: number }

/**
 * Some scans are cut into thousands of loose facets by their shading, which the
 * usual thinning leaves alone. This forgets the shading, thins the shape as one
 * skin, and shades it again with an edge wherever it bends by more than 40 degrees.
 */
async function crush(doc: Document, most: number): Promise<void> {
  const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
  for (const p of prims) for (const s of ['NORMAL', 'TANGENT', 'TEXCOORD_1', 'COLOR_0']) p.setAttribute(s, null);
  await MeshoptSimplifier.ready;
  await doc.transform(prune({ keepAttributes: true }), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: most / trianglesOf(doc), error: 0.03 }), unweld());
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const pos = p.getAttribute('POSITION')!.getArray()!, n = pos.length / 9, face: V3[] = [], at = new Map<string, number[]>(), key = (i: number) => [0, 1, 2].map((k) => Math.round(pos[i * 3 + k]! * 1e4)).join();
    for (let f = 0; f < n; f++) {
      const v = (i: number, k: number) => pos[(f * 3 + i) * 3 + k]!, a = [0, 1, 2].map((k) => v(1, k) - v(0, k)), b = [0, 1, 2].map((k) => v(2, k) - v(0, k));
      face.push([a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]);
      for (let i = 0; i < 3; i++) at.set(key(f * 3 + i), [...(at.get(key(f * 3 + i)) ?? []), f]);
    }
    const nor = new Float32Array(pos.length), dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let i = 0; i < n * 3; i++) {
      const own = face[Math.floor(i / 3)]!, sum: V3 = [0, 0, 0];
      for (const f of at.get(key(i))!) if (dot(own, face[f]!) >= 0.766 * Math.sqrt(dot(own, own) * dot(face[f]!, face[f]!))) for (let k = 0; k < 3; k++) sum[k]! += face[f]![k]!;
      const l = Math.sqrt(dot(sum, sum)) || 1;
      for (let k = 0; k < 3; k++) nor[i * 3 + k] = sum[k]! / l;
    }
    p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(doc.getRoot().listBuffers()[0]!));
  }
  await doc.transform(weld());
}

async function paintOver(doc: Document, rects: NonNullable<Item['cover']>): Promise<void> {
  for (const m of doc.getRoot().listMaterials()) for (const [t, flat] of [[m.getBaseColorTexture(), null], [m.getNormalTexture(), '#8080ff']] as const) {
    if (!t) continue;
    const { width: w, height: h } = await sharp(t.getImage()!).metadata();
    const marks = rects.map(([x0, y0, x1, y1, c]) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${flat ?? c}"/>`).join('');
    const over = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1024 1024" preserveAspectRatio="none">${marks}</svg>`);
    t.setImage(new Uint8Array(await sharp(t.getImage()!).composite([{ input: over }]).png().toBuffer())).setMimeType('image/png').setURI('');
  }
}

/** Makes one thing, or finds it in the asset cache. */
export async function prepare(io: NodeIO, key: ItemKey, check = true): Promise<Prepared> {
  const item = MALL_ITEMS[key], { lite: _, name: __, ...recipe } = item;
  const text = JSON.stringify([RECIPE, recipe], (_k, v: unknown) => (v instanceof RegExp ? String(v) : v)) + (item.made ? madeText(item.made) : '');
  const path = join(DIR, `${key}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.glb`);
  if (!existsSync(path)) {
    let doc: Document;
    if (item.made) doc = await build(io, item.made);
    else doc = await cut(io, item.scan!, item.texture ?? 512, !!item.noGlass);
    await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld());
    if (item.crush) await crush(doc, item.crush);
    if (item.cover) await paintOver(doc, item.cover);
    await doc.transform(prune(), unpartition());
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, await io.writeBinary(doc));
  }
  const made = await io.read(path), { min, max } = getBounds(made.getRoot().listScenes()[0]!);
  const size = max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
  if (check && size.some((v, i) => !SIZES[key] || Math.abs(v - SIZES[key][i]!) > 0.02)) throw new Error(`${key} is ${size.join(' x ')} m, but mall_props.ts says ${SIZES[key]?.join(' x ')}`);
  return { path, size, triangles: trianglesOf(made) };
}

// ------------------------------------------------------------------ where they stand

export interface Placement { item: ItemKey; room: string; pos: V3; yaw: number; optional: boolean; /** What it stands on, if that is another prop. */ on?: Placement }

/** What, where, turned how many degrees (0 faces south). `up` stands it on the highest board there, `up1.14` on the one at that height; `opt` may be missing. */
type Spot = [item: ItemKey, x: number, z: number, yaw?: number, how?: string];

const SPOTS: Record<string, Spot[]> = {
  atrium: [['directory', 6.3, 2.55, 180], ['whale', -10.6, -2.4, 0], ['rocketRide', -6.9, -2.45, 180], ['floorSign', -11.2, 0.5, 70, 'opt']],
  hall_n: [['bench', -8.2, -4.5, 180], ['bin', -6.8, -4.45], ['potted', 8.6, -4.5], ['chalkboard', 4.9, -6.2, 20, 'opt']],
  hall_s: [['coffeeCart', -8.4, 4.75, 0], ['bench', 8.2, 4.5], ['bin', -13.4, 4.5]],
  hall_w: [['photoBooth', -17.3, 0, 90]],
  hall_e: [['claw', 13.6, 2.45], ['gumball', 13.7, -2.6, 0]],
  arcade: [
    ['arcadeDuck', -25.35, -15.2, 90], ['arcadeSock', -25.35, -14.25, 90], ['arcadeRace', -25.35, -13.3, 90], ['arcadeDuck', -25.35, -8.65, 90, 'opt'], ['arcadeRace', -25.35, -7.7, 90],
    ['arcadeSock', -18.65, -8.95, -90], ['claw', -18.7, -6.6, -90], ['pongTable', -21.8, -14, 90], ['stool', -19.7, -9.3], ['drinks', -25.42, -5.2, 90], ['register', -23.1, -1.9, 180, 'up'],
  ],
  records: [['recordBin', -14.9, -13.6], ['recordBin', -13.2, -13.6, 0], ['recordBin', -14.9, -9.9, 180], ['cassettes', -11, -14.9], ['boombox', -17.5, -8.6, 90, 'up1.14'], ['ukulele', -10.15, -10.6, -90, 'up'], ['stool', -11.2, -8.9]],
  toys: [
    ['teddy', -7.2, -8.3, 60], ['duck', -8.5, -9.6, 90, 'up1.14 opt'], ['gameBoxes', -0.45, -9, -90, 'up1.14'], ['football', -0.45, -11.6, 0, 'up1.14'], ['gameBoxes', -0.45, -13, -90, 'up1.14'],
    ['skateboard', -4.4, -10.2, 0, 'up'], ['register', -7.9, -15.1, 0, 'up'], ['rocketRide', -4.4, -14.8, 0], ['gnome', -1.3, -8.2, -60],
  ],
  passage: [['payphone', 0.4, -10.8, 90, 'up'], ['payphone', 0.4, -9.8, 90, 'up opt'], ['drinks', 0.6, -14.2, 90]],
  volt: [['television', 3.48, -14.7, 90, 'up1.05'], ['portable', 3.46, -13.4, 90, 'up1.05'], ['boombox', 3.44, -12, 90, 'up1.05'], ['laptop', 3.5, -8.8, 90, 'up0.45'], ['television', 5.4, -15.7, 0, 'up1.05'], ['boombox', 8, -15.7, 0, 'up1.05 opt'], ['register', 10.2, -8.6, -90, 'up'], ['sideTable', 6.8, -12.6], ['portable', 6.8, -12.6, 0, 'up']],
  fashion: [['clothesRack', 13, -12.7, 0], ['clothesRack', 15.8, -12.7, 0, 'opt'], ['clothesRack', 14.5, -9.6, 20], ['dressForm', 12.1, -7.65, 0], ['dressForm', 16.7, -7.65, 0], ['basket', 14.2, -14.65, 0, 'up']],
  loading: [['cardboard', 18.55, -14.8, 90, 'up1.05'], ['tub', 18.55, -12.4, 0, 'up1.05'], ['handTruck', 25.2, -8.4, -90], ['toolCart', 20.9, -15.4], ['crate', 24, -8, 10], ['cardboard', 19.6, -8.2, 15, 'opt']],
  corridor_w: [['filing', -18.6, -16.7, 180], ['bag', -9, -16.7, 20], ['cardboard', -11.8, -19.08, 0, 'up0.95'], ['toolChest', -2.4, -19.1], ['extinguisher', -6.4, -16.62, 180], ['stove', -24.6, -19, 0]],
  corridor_e: [['crate', 12, -19.1, 0, 'opt']],
  video: [['tapes', -23.5, 1.5, 90, 'up1.3'], ['tapes', -23.5, 6.6, 90, 'up1.3 opt'], ['portable', -23.5, 3, 90, 'up1.3'], ['register', -20.9, 13.7, 180, 'up'], ['queuePost', -21.8, 12.3], ['queuePost', -19.4, 12.3], ['popcorn', -18.75, 8.8, -90], ['cassettes', -20.4, 1, 0]],
  salon: [['barberChair', -16.4, 14.5, 0], ['barberChair', -12.4, 14.5, 0, 'opt'], ['barberChair', -10.4, 14.5, 0], ['hairDryer', -17.3, 8.7, 90], ['hairDryer', -17.3, 9.8, 90], ['scent', -8.95, 9.5, -90, 'up'], ['vase', -12, 15.66, 0, 'up'], ['sofa', -15.4, 7.85, 0]],
  entrance: [['potted', -6.3, 8.6], ['bench', 6.55, 14.4, -90], ['bin', -6.45, 10.4], ['gumball', 6.5, 10.4, -90]],
  books: [['bust', 9.95, 11.6, 90, 'up1.3'], ['gnome', 15.55, 11.8, -90, 'up1.3 opt'], ['chess', 13, 14.85, 180, 'up'], ['loungeChair', 12.7, 12.6, 160], ['armchair', 17.2, 14.3, -120], ['sideTable', 8.1, 14.2], ['laptop', 8.1, 14.2, 90, 'up'], ['potted', 7.65, 9.4]],
  store: [
    ['scent', 21.4, -3.6, 0, 'up'], ['register', 22.6, -3.6, 0, 'up'], ['scent', 21.5, 2.6, 0, 'up opt'], ['bust', 22.6, 2.6, 0, 'up'], ['dressForm', 18.8, 4.8, -90], ['basket', 25.55, 1, -90, 'up0.95'],
    ['sofa', 22, 7.6, 0], ['roundTable', 22, 9.1], ['vase', 22, 9.1, 0, 'up'], ['loungeChair', 19.7, 8.6, 60], ['stove', 18.6, 14, 90], ['diningChair', 20, 12.6, 40],
  ],
  gallery_n: [['bench', -8.2, -4.7, 180], ['potted', 8.2, -4.6], ['queuePost', -15.6, -6.2], ['queuePost', -11.4, -6.2]],
  gallery_s: [['drinks', -12.4, 6.4, 180], ['sofa', -7.4, 6.35, 180, 'opt'], ['bin', 1.2, 4.5]],
  gallery_w: [['ottoman', -14.2, -2.5]],
  gallery_e: [['chalkboard', 15.8, -2.3, -60]],
  cinema: [['popcorn', -15.9, -13.8], ['register', -17.6, -13.7, 180, 'up'], ['tray', -19.4, -13.7, 0, 'up'], ['queuePost', -20.4, -11.6, 0, 'opt'], ['sofa', -20.9, -7.75, 180], ['jukebox', -11.2, -15.65], ['arcadeDuck', -13, -15.55]],
  studio: [['stool', -6.9, -14.4], ['teddy', -6, -14.6, 20], ['deskSign', -1.3, -9.35, 0, 'up'], ['loungeChair', -4, -14.6, -30, 'opt'], ['potted', -0.65, -15.5]],
  passage_up: [['drinks', 2.42, -9, -90]],
  security: [['portable', 4.7, -15.3, 180, 'up'], ['laptop', 6, -15.3, 180, 'up'], ['schoolChair', 6, -14.2, 180], ['filing', 3.5, -11.4, 90], ['football', 9.58, -13.6, 0, 'up1.25 opt']],
  staff: [['desk', 16.6, -14.6], ['schoolChair', 16.6, -15.6, 0], ['roundTable', 21.4, -10.6], ['schoolChair', 20.2, -10.6, 90], ['tray', 21.4, -10.6, 0, 'up'], ['microwave', 24.6, -12.72, 0, 'up']],
  food_s: [
    ['foodTable', 5, 10], ['foodChair', 4.1, 10, 90], ['tray', 5, 10, 0, 'up'], ['foodTable', 14.6, 10], ['foodChair', 13.7, 10, 90, 'opt'], ['foodChair', 15.5, 10, -90], ['foodTable', 20.6, 10], ['foodChair', 21.5, 10, -90],
    ['register', 11.2, 13.3, 180, 'up'], ['tray', 13.2, 13.3, 180, 'up opt'], ['bigCone', 25.2, 12.6, -90], ['stool', 7.6, 12.4],
  ],
  food_e: [['foodTable', 21, -4], ['foodChair', 21.9, -4, -90], ['tray', 25, 0.8, -90, 'up']],
};

export function planProps(m: Mall): Placement[] {
  const out: Placement[] = [], lost: string[] = [];
  for (const [id, spots] of Object.entries(SPOTS)) {
    const room = m.rooms.find((r) => r.id === id);
    if (!room) throw new Error(`No room called ${id}`);
    for (const [item, x, z, yaw = 0, how = ''] of spots) {
      const p: Placement = { item, room: id, pos: [x, room.min[1], z], yaw: (yaw * Math.PI) / 180, optional: how.includes('opt') };
      const up = /up([\d.]*)/.exec(how);
      if (up) {
        const over = (a: Area) => x > a.min[0] && x < a.max[0] && z > a.min[2] && z < a.max[2] && a.max[1] >= room.min[1] && a.max[1] < room.min[1] + 2.2;
        const boards = m.tops.filter(over).map((t) => t.max[1]).sort((a, b) => b - a);
        const under = up[1] ? undefined : out.filter((q) => !q.optional && Math.abs(q.pos[0] - x) < SIZES[q.item][0] / 2 && Math.abs(q.pos[2] - z) < SIZES[q.item][2] / 2 && q.room === id).at(-1);
        const y = up[1] ? boards.find((b) => Math.abs(b - room.min[1] - Number(up[1])) < 0.01) : boards[0];
        if (under && (y === undefined || under.pos[1] + SIZES[under.item][1] > y)) {
          p.on = under;
          p.pos[1] = under.pos[1] + SIZES[under.item][1];
        } else if (y !== undefined) p.pos[1] = y;
        else lost.push(`${item} at ${x}, ${z} in ${id}: boards ${boards.map((b) => (b - room.min[1]).toFixed(2))}`);
      }
      out.push(p);
    }
  }
  if (lost.length) throw new Error(`Nothing to stand on: ${lost.join('\n')}`);
  return out;
}

// ------------------------------------------------------------------ scenery from scans

const FITTINGS: Record<PlanFitting['item'], { asset: string; pick?: RegExp; triangles: number; error?: number }> = {
  camera: { asset: 'security_camera_01', triangles: 900 },
  alarm: { asset: 'fire_alarm', triangles: 500 },
  duct: { asset: 'modular_airduct_rectangular_01', pick: /tripple_01$/, triangles: 700 },
  plantA: { asset: 'calathea_orbifolia_01', triangles: 700, error: 0.2 },
  plantB: { asset: 'anthurium_botany_01', triangles: 700, error: 0.2 },
  plantC: { asset: 'fern_02', triangles: 700, error: 0.2 },
};

async function fitting(io: NodeIO, name: string, f: { asset: string; pick?: RegExp; triangles: number; error?: number }): Promise<string> {
  const path = join(DIR, `fit-${name}-${createHash('sha256').update(JSON.stringify([RECIPE, { ...f, pick: String(f.pick) }])).digest('hex').slice(0, 10)}.glb`);
  if (existsSync(path)) return path;
  const doc = await cut(io, { error: 0.03, ...f }, 512, true);
  await shrink(doc, 512);
  await doc.transform(prune(), unpartition());
  mkdirSync(DIR, { recursive: true });
  writeFileSync(path, await io.writeBinary(doc));
  return path;
}

/** One palm: a ringed trunk that leans a little, and arching fronds of narrow leaves. */
function palm(at: V3, height: number, seed: number): { trunk: Geometry; fronds: { g: Geometry; tint: V3 }[] } {
  const r = random(seed), fronds: { g: Geometry; tint: V3 }[] = [], lean = [(r() - 0.5) * 0.35, (r() - 0.5) * 0.35];
  const stem = Array.from({ length: 15 }, (_, i): V3 => { const t = i / 14; return [at[0] + lean[0]! * t * t, at[1] + height * t, at[2] + lean[1]! * t * t]; });
  const trunk = pipe(stem, (t) => 0.1 - t * 0.035 + (t < 0.06 ? 0.03 : 0), 12, false);
  const top = stem.at(-1)!, n = height > 3 ? 15 : 11, long = height > 3 ? 1.7 : 1.15;
  for (let f = 0; f < n; f++) {
    const a = (f / n) * 6.283 * 2.618 + r() * 0.3, rise = 1.05 - (f / n) * 1.0 + r() * 0.15, l = long * (0.8 + r() * 0.3), k0 = 0.75 + r() * 0.45, leaves = newGeometry();
    // The oldest, lowest fronds go yellow.
    fronds.push({ g: leaves, tint: [(0.13 + (f / n) * 0.1) * k0, 0.36 * k0, 0.07 * k0] });
    const out: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-out[2], 0, out[0]];
    // Along the rib: out and up, then over and down.
    const rib = (t: number): V3 => { const h = l * (t - t * t * 0.18), y = l * (rise * t - 1.15 * t * t); return [top[0] + out[0] * h, top[1] + y, top[2] + out[2] * h]; };
    const parts = 30;
    for (let i = 1; i <= parts; i++) for (const s of [-1, 1]) {
      const t = 0.12 + (i / parts) * 0.88, p = rib(t), q = rib(Math.min(1, t + 0.03)), w = 0.36 * long * Math.sin(Math.min(1, t * 1.12 + 0.12) * Math.PI * 0.86) * 0.55 + 0.05, slant = 0.35 + t * 0.5, drop = 0.35 + r() * 0.2;
      const tip: V3 = [p[0] + (side[0] * s + out[0] * slant) * w, p[1] - w * drop, p[2] + (side[2] * s + out[2] * slant) * w];
      const b = 0.013 + 0.007 * long, base: V3 = [q[0] + out[0] * b, q[1] - 0.004, q[2] + out[2] * b], mid: V3 = [(p[0] + tip[0]) / 2 + out[0] * b * 1.3, (p[1] + tip[1]) / 2 + w * 0.07, (p[2] + tip[2]) / 2 + out[2] * b * 1.3];
      const k = leaves.pos.length / 3;
      leaves.pos.push(...p, ...base, ...mid, ...tip);
      const N: V3 = [side[0] * s * 0.35, 0.9, side[2] * s * 0.35];
      for (let j = 0; j < 4; j++) { leaves.nor.push(...N); leaves.uv.push(0, 0); }
      leaves.idx.push(k, k + 1, k + 2, k, k + 2, k + 1, k, k + 2, k + 3, k, k + 3, k + 2);
    }
  }
  return { trunk, fronds };
}

/** Plants the beds, raises the palms and hangs the scanned fittings. */
export async function dress(b: Builder, m: Mall): Promise<void> {
  const io = await createIo(), shared = new Map<string, Material>();
  const swap = (mat: Material): Material => {
    const had = shared.get(mat.getName());
    if (had) return had;
    shared.set(mat.getName(), mat);
    return mat;
  };
  for (const f of m.fittings) await b.stamp(f.group, await fitting(io, f.item, FITTINGS[f.item]), f.pos, f.yaw, { scale: [f.scale, f.scale, f.scale], swap });
  const bark = b.surface('bark', await texture('palm_tree_bark')), leaf = b.plain('leaf', [1, 1, 1], { roughness: 0.42 });
  m.palms.forEach((p, i) => {
    const { trunk, fronds } = palm(p.pos, p.height, i * 7 + 3), up = p.pos[0] < 0 ? 'west' : 'east';
    b.shape(`NOCOL_palms_${up}`, bark, { ...trunk, uv: trunk.uv.map((v, k) => (k % 2 ? v / 0.6 : v)) });
    for (const f of fronds) b.shape(`NOCOL_palms_${up}`, leaf, f.g, f.tint);
  });
}

/** Puts every prop in the map. */
export async function furnish(b: Builder, m: Mall): Promise<Placement[]> {
  const io = await createIo(), placements = planProps(m), paths = new Map<ItemKey, string>();
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placements.map((p) => p.item))) paths.set(item, (await prepare(io, item)).path);
  for (const p of placements) await b.place(paths.get(p.item)!, `PROP_${MALL_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  return placements;
}
