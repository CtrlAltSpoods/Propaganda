/**
 * What there is to hide as in the Breaker's Yard: which Poly Haven scan each
 * thing is, how far it is cut down for the download, and where every one of
 * them stands. All CC0; docs/ASSETS.md lists the authors.
 */
import { type HotelItem, HOTEL_ITEMS, prepareItem } from './hotel_props.ts';
import { type Builder, createIo, type V3 } from './kit.ts';

const items = {
  // ---- drums, bottles and cans
  oilDrum: { asset: 'Barrel_01', name: 'Oil_Drum', size: [0.56, 0.88, 0.56], texture: 512 },
  blueDrum: { asset: 'barrel_03', name: 'Dented_Drum', size: [0.63, 0.93, 0.64], triangles: 4000, texture: 512 },
  slimDrum: { asset: 'Barrel_02', name: 'Steel_Drum', size: [0.49, 0.88, 0.48], triangles: 4000, texture: 512 },
  brazier: { asset: 'barrel_stove', name: 'Barrel_Stove', size: [0.59, 0.86, 0.59], triangles: 5000, texture: 512 },
  jerrycan: { asset: 'metal_jerrycan', name: 'Jerrycan', size: [0.35, 0.46, 0.17], triangles: 3500, texture: 512 },
  greenCan: { asset: 'metal_jerrycan_green', name: 'Green_Jerrycan', size: [0.36, 0.5, 0.17], triangles: 3500, texture: 512 },
  propane: { asset: 'propane_tank', name: 'Propane_Tank', size: [0.34, 0.55, 0.34], triangles: 3500, texture: 512 },
  gasBottle: { asset: 'small_lpg_tank', name: 'Gas_Bottle', size: [0.41, 0.64, 0.41], triangles: 4000, texture: 512 },
  extinguisher: { asset: 'korean_fire_extinguisher_01', name: 'Fire_Extinguisher', size: [0.28, 0.66, 0.37], triangles: 4000, texture: 512 },
  // ---- things of the sea
  buoy: { asset: 'ocean_buoy', name: 'Buoy', size: [1.07, 2.66, 0.95], triangles: 6000, texture: 1024 },
  lifeJacket: { asset: 'life_jacket', name: 'Life_Jacket', size: [0.7, 0.99, 0.18], triangles: 4500, texture: 512 },
  lifebuoy: { asset: 'lifebuoy', name: 'Lifebuoy', size: [0.78, 0.84, 0.16], triangles: 4000, texture: 512 },
  // ---- the workshop
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 5000, texture: 512 },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.58, 0.56], triangles: 7000, texture: 512, noGlass: true },
  welder: { asset: 'portable_welding_cart', name: 'Welding_Cart', size: [0.84, 1.56, 0.65], triangles: 8000, texture: 1024 },
  compressor: { asset: 'old_military_compressor', name: 'Compressor', size: [0.6, 1.18, 1.68], triangles: 11000, texture: 1024 },
  tyre: { asset: 'old_tyre', name: 'Old_Tyre', size: [0.6, 0.6, 0.16], triangles: 3500, texture: 512 },
  rim: { asset: 'rusted_wheel_rim_01', name: 'Wheel_Rim', size: [0.4, 0.4, 0.15], triangles: 3000, texture: 512 },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', size: [0.69, 0.65, 0.41], triangles: 5000, texture: 512 },
  toolbox: { asset: 'metal_toolbox', name: 'Toolbox', size: [0.4, 0.3, 0.27], triangles: 3500, texture: 512 },
  toolCart: { asset: 'tool_cart', name: 'Tool_Cart', size: [1.27, 0.96, 0.75], triangles: 8000, texture: 512 },
  storageCart: { asset: 'industrial_storage_cart', name: 'Storage_Cart', size: [1.6, 1.38, 1.1], triangles: 7000, texture: 512 },
  drillPress: { asset: 'old_drill_press', name: 'Drill_Press', size: [0.53, 1.05, 0.61], triangles: 6000, texture: 512 },
  vice: { asset: 'bench_vice_01', name: 'Bench_Vice', size: [0.2, 0.29, 0.4], triangles: 3500, texture: 512 },
  oilTin: { asset: 'oil_tin', name: 'Oil_Tin', size: [0.11, 0.21, 0.15], triangles: 1500, texture: 256 },
  utilityBox: { asset: 'utility_box_01', name: 'Fuse_Box', size: [0.52, 1.12, 0.43], triangles: 4000, texture: 512 },
  bigUtilityBox: { asset: 'utility_box_02', name: 'Switch_Cabinet', size: [0.92, 1.12, 0.43], triangles: 4000, texture: 512 },
  rack: { asset: 'worn_metal_rack', name: 'Metal_Rack', size: [0.92, 1.9, 0.6], triangles: 5000, texture: 512 },
  // ---- crates, sacks and boxes
  armyCrate: { asset: 'wooden_military_crate', name: 'Army_Crate', size: [1.24, 0.46, 0.52], triangles: 5000, texture: 512 },
  slatCrate: { asset: 'wooden_crate_02', name: 'Long_Crate', size: [0.53, 0.46, 1.17], triangles: 4000, texture: 512 },
  cement: { asset: 'cement_bag', name: 'Cement_Bag', size: [0.46, 0.18, 0.7], triangles: 3000, texture: 512 },
  cardboard: { asset: 'cardboard_box_01', name: 'Cardboard_Box', size: [0.39, 0.34, 0.52], triangles: 3000, texture: 512 },
  tub: { asset: 'plastic_container', name: 'Fish_Box', size: [0.9, 0.43, 0.63], triangles: 4000, texture: 512 },
  bin: { asset: 'industrial_pastic_container', name: 'Plastic_Drum', size: [0.46, 0.42, 0.63], triangles: 4000, texture: 512 },
  trashbag: { asset: 'trashbag', name: 'Rubbish_Bag', size: [0.53, 0.57, 0.46], triangles: 3500, texture: 512 },
  barrier: { asset: 'concrete_road_barrier', name: 'Concrete_Barrier', size: [1.55, 0.83, 0.64], triangles: 5000, texture: 512 },
  barrierTwo: { asset: 'concrete_road_barrier_02', name: 'Road_Barrier', size: [1.57, 1.11, 0.44], triangles: 5000, texture: 512 },
  // ---- cabins and offices
  desk: { asset: 'metal_office_desk', name: 'Office_Desk', size: [2, 0.79, 0.95], triangles: 5000, texture: 512 },
  stool: { asset: 'metal_stool_01', name: 'Metal_Stool', size: [0.35, 0.88, 0.35], triangles: 3000, texture: 512 },
  lowStool: { asset: 'metal_stool_02', name: 'Low_Stool', size: [0.45, 0.46, 0.47], triangles: 3000, texture: 512 },
  plasticChair: { asset: 'plastic_monobloc_chair_01', name: 'Plastic_Chair', size: [0.64, 0.88, 0.63], triangles: 3500, texture: 512 },
  bunk: { asset: 'old_bed_frame', name: 'Bed_Frame', size: [0.9, 1.2, 2], triangles: 8000, texture: 512 },
  television: { asset: 'television_02', name: 'Old_Television', size: [0.4, 0.41, 0.35], triangles: 3500, texture: 512 },
  boombox: { asset: 'boombox', name: 'Boombox', size: [0.72, 0.47, 0.19], triangles: 5000, texture: 512 },
  // ---- brought up from the holds
  cannon: { asset: 'cannon_01', name: 'Cannon', size: [0.94, 0.77, 2.3], pick: /^(?!.*(ball|rig)).*$/i, triangles: 8000, texture: 1024 },
  whale: { asset: 'bronze_whale_statue', name: 'Bronze_Whale', size: [0.93, 1.07, 1.37], triangles: 6000, texture: 512 },
  shark: { asset: 'bronze_shark_statue', name: 'Bronze_Shark', size: [0.35, 0.43, 0.76], triangles: 5000, texture: 512 },
  ray: { asset: 'bronze_ray_statue', name: 'Bronze_Ray', size: [0.71, 0.59, 0.54], triangles: 5000, texture: 512 },
  // The hotel's, which cost nothing new to gather.
  trunk: HOTEL_ITEMS.trunk, suitcase: HOTEL_ITEMS.suitcase, bust: HOTEL_ITEMS.bust, ewer: HOTEL_ITEMS.ewer,
  mantelClock: HOTEL_ITEMS.mantelClock, wineBarrel: HOTEL_ITEMS.barrel, crate: HOTEL_ITEMS.crate, bucket: HOTEL_ITEMS.bucket,
} satisfies Record<string, HotelItem>;

export type YardItem = keyof typeof items;
export const YARD_ITEMS: Record<YardItem, HotelItem> = items;

/** The most triangles of a model in the file for phones, by its name in the map. The yard's own shapes stay whole. */
export function yardTriangles(name: string): number {
  const item = Object.values(YARD_ITEMS).find((i) => i.name === name);
  if (!item) return Infinity;
  const longest = Math.max(...item.size);
  return Math.min(item.lite ?? Infinity, longest > 1.4 ? 2200 : longest > 0.7 ? 1500 : longest > 0.35 ? 1100 : 700);
}

export interface Placed { item: YardItem; pos: V3; yaw: number; optional: boolean }

/** Item, x, z, turn in degrees; '?' after the item's name marks one that some rounds leave out. */
type Row = [YardItem | `${YardItem}?`, number, number, number?, number?];
/** Every thing by the height it stands at. A fifth number raises one above that, onto a bench or a table. */
const LAYOUT: [name: string, floor: number, things: Row[]][] = [
  ['north-west', 0, [
    ['buoy', -21.6, -23.4, 20], ['buoy', -21.9, -17.6, 260], ['oilDrum', -22.2, -10.4, 10], ['blueDrum?', -21.4, -11, 80], 
    ['armyCrate', -15, -22, 92], ['tyre', -16.2, -17.9, 30], ['gasBottle', -22.2, -20.4, 0], ['barrier', -17.2, -8, 8], 
  ]],
  ['north', 0, [
    ['tub?', -12.9, -18.9, 4], ['plasticChair', -7.6, -18.8, 170], ['trashbag', -6.5, -18.9, 40], ['barrierTwo', -11.9, -12.6, 85],
    ['handTruck', -11.7, -6.7, 200], ['cement', -6.6, -6.7, 80], ['blueDrum', 0.9, -9.7, 20], ['brazier?', -8.2, -13.6, 0], 
  ]],
  ['buoy store', 0.016, [
    ['rack', -13.1, -24.8, 0], ['lifeJacket', -11.8, -25.1, 0], ['lifebuoy', -10.8, -25.1, 0], ['slatCrate', -13.2, -20.6, 4], ['bin', -8.4, -24.8, 15],
    ['greenCan', -7.2, -25, 10], ['bucket', -6.7, -20.2, 0], 
  ]],
  ['beside the bow', 0, [
    ['toolCart', 13.2, -8.9, 8], ['oilDrum', 7.4, -9.4, 0], ['generator?', 16.4, -8.7, 190], ['jerrycan', 12, -9.3, 30],
    ['blueDrum', 9.4, 11.8, 40], ['oilDrum', 10.3, 11.9, 100], ['generator', 3.8, 11.4, 180], ['greenCan', 10.4, 6.5, 80], 
  ]],
  ['containers', 0.14, [
    ['armyCrate', 6.8, -10.6, 0], ['slimDrum', 2.3, -11.9, 20], ['whale', 9.1, -11.2, 90], ['suitcase?', 10.6, -12, 0], ['toolChest', 27.2, -13.6, 0],
    ['cardboard', 27.9, -9.6, 10], ['bunk', 6.2, -22.05, 90], ['wineBarrel', 17.4, -24, 0], ['crate', 12.6, -23.9, 90], 
  ]],
  ['maze', 0, [
    ['oilDrum', 16.6, -20.4, 0], ['barrier', 21, -19.4, 4], ['buoy', 24.3, -25.2, 80], ['welder', 23.3, -15.4, 200], ['compressor?', 24.7, -10, 175],
    ['tub', 8.6, -14.7, 95], ['storageCart', 7.6, -25.3, 2], ['rim?', 16.8, -13.2, 40],
  ]],
  ['box lids', 2.59, [['crate?', 7.1, -10.5, 5], ['bucket', 2.7, -10.4, 0]]],
  ['upper box lid', 5.18, [['oilDrum', 13.4, -11.8, 0], ['armyCrate', 12.2, -10.5, 4], ['plasticChair?', 8.8, -12, 160]]],
  ['gate', 0, [
    ['barrier', 28.4, -6.3, 92], ['barrierTwo?', 28.6, 5.5, 85], ['plasticChair', 24.4, 5.8, 180], ['trashbag', 22.9, 5.9, 0], 
  ]],
  ['site office', 0.16, [
    ['desk', 26.7, 10.7, 180], ['television', 27.3, 10.7, 185, 0.79], ['jerrycan', 28.1, 7, 90], ['stool', 26.4, 9.6, 0], ['bigUtilityBox', 23.4, 11, 180], ['boombox', 24.6, 11.1, 180],
  ]],
  ['workshop', 0.018, [
    ['vice', 17.5, 24.8, 180, 0.882], ['toolbox', 18.5, 24.95, 170, 0.882], ['oilTin', 19.4, 24.9, 30, 0.882], ['boombox', 22.5, 25.05, 180, 0.882], 
    ['drillPress', 24.4, 22.8, 270], ['welder', 24.2, 18.4, 270], ['toolChest', 24.5, 20.4, 270], ['toolCart', 18.8, 17, 25], ['compressor', 14, 13.8, 90], ['storageCart', 15.6, 21.7, 90],
    ['stool?', 18.8, 23.9, 0], ['lowStool', 22.5, 23.8, 0], ['gasBottle', 24.5, 13.2, 0], ['propane', 24, 13.1, 0], ['tyre', 12.4, 18, 90], ['handTruck', 22.4, 13.3, 0], ['slatCrate', 13.1, 24.7, 90],
  ]],
  ['recovered goods', 0.018, [
    ['cannon', 9, 14, 90], ['whale?', 4, 13.7, 60], ['wineBarrel', 3.8, 24.6, 0], ['wineBarrel', 4.7, 24.8, 70], ['trunk', 6.4, 24.9, 180], ['crate', 7.9, 24.9, 180], ['bust', 7.7, 24.9, 180, 0.35],
    ['suitcase?', 9.3, 25.1, 180], ['bunk', 11.2, 18.7, 0], ['ray', 5.6, 13.2, 0], ['shark', 3.6, 20.2, 90], ['ewer', 11.4, 24.8, 0], ['mantelClock', 8.15, 24.9, 180, 0.35],
  ]],
  ['loft', 3, [
    ['rack?', 3.5, 14.2, 90], ['lifeJacket', 10.6, 12.95, 0], ['plasticChair', 11.1, 17.8, 250], ['utilityBox', 8.9, 20.3, 90], ['tub', 9.2, 18.5, 0],
    ['desk', 5.4, 24.7, 180], ['lowStool', 5.4, 23.6, 0], ['suitcase', 3.5, 22.4, 90], ['toolbox', 7.8, 24.9, 0],
  ]],
  ['scrapyard', 0, [
    ['tyre', -9.6, 22.4, 20], ['tyre?', -9.2, 21.8, 100], ['bunk', -10.3, 19.2, 6], ['oilDrum', 2.2, 22.2, 0], ['blueDrum', 1.9, 21.4, 60], ['rim', 0.6, 18.2, 130], 
    ['buoy', -14.6, 10.4, 40], ['oilDrum?', -21.6, 7.9, 0], ['trashbag', 28.9, 12.4, 0], ['barrierTwo', 28.9, 17.6, 90], ['brazier', 25.8, 19, 0],
  ]],
  ['slice', 0.2, [['slatCrate', -13.7, 15.4, 5], ['blueDrum', -20.3, 19.4, 0], ['toolChest', -13.5, 18.6, 270]]],
  ['aft hold', 0.2, [['oilDrum', -4.5, 3.4, 0], ['slimDrum', -5.2, 3.7, 40], ['armyCrate?', -11, 3.7, 0], ['gasBottle', -4.2, -3.7, 0], ]],
  ['engine room', 0.2, [['toolChest', -16.8, 3.7, 180], ['compressor?', -16.6, -2.9, 90], ['toolbox', -14.6, -3.1, 0], ]],
  ['aft second deck', 2.8, [['lifeJacket', -11.6, -4.6, 90], ['crate', -11.4, -2.2, 90], ['blueDrum', -9.5, -4.8, 0]]],
  ['fore hold', 0.2, [['wineBarrel', 2.6, -3.7, 0], ['crate', 6.4, -3.9, 0], ['cannon', 7, 3.2, 90], ['trunk', 12.3, -2.9, 270], ['lifebuoy', 15.7, 0, 270]]],
  ['fore second deck', 2.8, [['oilDrum?', 2.2, -4.7, 0], ['armyCrate', 6.4, 4.8, 180], ['utilityBox', 12.6, 2.2, 270], ['bucket', 15.2, 0.8, 0], ['cement', 9.8, 4.7, 90], ['propane?', 12.5, -4, 0]]],
  ['fore deck', 5.4, [['slimDrum', 2.4, -4.6, 0], ['slatCrate?', 8.9, 4.8, 90], ['lifebuoy', 12.7, 0.9, 270], ['greenCan', 8.3, -0.4, 90]]],
  ['forecastle', 6.6, [['toolbox', 14.3, 1.2, 60]]],
  ['aft deck', 5.4, [['oilDrum', -12.2, -4.8, 0], ['lifebuoy', -12.75, 2.3, 90], ['armyCrate?', -9.4, -4.9, 0], ['buoy?', -4.8, 4.3, 30], ['trashbag', -21, -3.3, 0], ]],
  ['cabins', 5.4, [['bunk', -14.4, -2.8, 90], ['desk', -15.2, 2.8, 180], ['television', -15.6, 2.8, 170, 0.79], ['suitcase', -16.2, -2.9, 90], ['lowStool', -15.2, 1.8, 0], ['trunk', -19.2, -2.9, 0], ['brazier?', -17.2, 2.8, 0]]],
  ['bridge', 8, [['mantelClock', -16.6, -2.95, 0, 0.92], ['boombox', -15.8, -3, 0, 0.92], ['stool', -15, 1.4, 0], ['lifeJacket', -18.3, -2.5, 90], ['extinguisher', -13.4, 2.7, 270]]],
];

export function planProps(): Placed[] {
  return LAYOUT.flatMap(([, floor, things]) => things.map(([item, x, z, turn = 0, up = 0]): Placed => ({
    item: item.replace('?', '') as YardItem, optional: item.endsWith('?'), pos: [x, floor + up, z], yaw: (turn * Math.PI) / 180,
  })));
}

/** The upright box round a placed thing. */
export function boxOf(p: Placed): { min: V3; max: V3 } {
  const [w, h, d] = YARD_ITEMS[p.item].size, c = Math.abs(Math.cos(p.yaw)), s = Math.abs(Math.sin(p.yaw)), x = (w * c + d * s) / 2, z = (w * s + d * c) / 2;
  return { min: [p.pos[0] - x, p.pos[1], p.pos[2] - z], max: [p.pos[0] + x, p.pos[1] + h, p.pos[2] + z] };
}

export async function furnishYard(b: Builder): Promise<{ props: number; kinds: number }> {
  const placed = planProps(), io = await createIo(), paths = new Map<YardItem, string>();
  // One after another: every fetch updates the same record of sources.
  for (const key of new Set(placed.map((p) => p.item))) paths.set(key, (await prepareItem(io, key, YARD_ITEMS[key], 'salvage')).path);
  for (const p of placed) await b.place(paths.get(p.item)!, `PROP_${YARD_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  // A few scans come with bones or shapes to bend into. Nothing here moves, and the renderer cannot draw many copies of such a thing.
  for (const mesh of b.doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      for (const s of prim.listSemantics()) if (/^(JOINTS|WEIGHTS)_/.test(s)) prim.setAttribute(s, null);
      for (const target of prim.listTargets()) prim.removeTarget(target);
    }
    mesh.setWeights([]);
  }
  return { props: placed.length, kinds: paths.size };
}