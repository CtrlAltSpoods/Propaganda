/**
 * What stands about at the Sunken Tomb: which model each thing is, how far it
 * is cut down, and where every copy goes. The scans are Poly Haven's (CC0);
 * statues and grave goods come from tomb_models.ts.
 */
import type { NodeIO } from '@gltf-transform/core';
import { type HotelItem, prepareItem } from './hotel_props.ts';
import { type Builder, createIo, type V3 } from './kit.ts';
import { sculpted, type SculptKey } from './tomb_models.ts';
import { DEEP, floorAt, FRONT, type Tomb } from './tomb_plan.ts';

/** `made` names a sculpture; everything else is a Poly Haven scan. */
type Item = Omit<HotelItem, 'asset'> & { asset?: string; made?: SculptKey };

const items = {
  // ---- grave goods
  coffin: { made: 'coffin', name: 'Mummy_Case', size: [0.7, 1.94, 0.54], texture: 1024, lite: 3000 },
  jackal: { made: 'jackal', name: 'Jackal_Guardian', size: [0.44, 0.89, 0.97], texture: 1024, lite: 2400 },
  jar: { made: 'jar', name: 'Head_Jar', size: [0.26, 0.53, 0.26], texture: 512, lite: 1400 },
  jackalJar: { made: 'jackalJar', name: 'Jackal_Jar', size: [0.26, 0.55, 0.31], texture: 512, lite: 1400 },
  servant: { made: 'servant', name: 'Tomb_Servant', size: [0.18, 0.47, 0.14], texture: 512, lite: 1300 },
  bust: { made: 'bust', name: 'Golden_Bust', size: [0.52, 0.74, 0.34], texture: 1024, lite: 2600 },
  scarab: { made: 'scarab', name: 'Stone_Scarab', size: [0.35, 0.19, 0.45], texture: 512, lite: 1200 },
  offering: { made: 'offering', name: 'Offering_Stand', size: [0.7, 0.82, 0.7], texture: 512, lite: 1300 },
  obelisk: { made: 'obelisk', name: 'Small_Obelisk', size: [0.4, 1.38, 0.4], texture: 512, lite: 900 },
  chest: { asset: 'treasure_chest', name: 'Treasure_Chest', size: [0.96, 0.62, 0.52], triangles: 4500, texture: 512, lite: 1800 },
  cat: { asset: 'concrete_cat_statue', name: 'Cat_Statue', size: [0.31, 0.57, 0.5], scale: 2, triangles: 3000, texture: 512, lite: 1200 },
  // ---- pots
  clayVase: { asset: 'ceramic_vase_01', name: 'Clay_Vase', size: [0.41, 0.8, 0.41], scale: 2, triangles: 2200, texture: 512, lite: 900 },
  roundVase: { asset: 'ceramic_vase_02', name: 'Round_Vase', size: [0.44, 0.62, 0.44], scale: 2, triangles: 2200, texture: 512, lite: 900 },
  ceramicPot: { asset: 'ceramic_pot', name: 'Wide_Pot', size: [0.66, 0.37, 0.5], triangles: 2600, texture: 512, lite: 1000 },
  oldVase: { asset: 'antique_ceramic_vase_01', name: 'Painted_Vase', size: [0.26, 0.44, 0.26], triangles: 2600, texture: 512, lite: 1000 },
  brassVase: { asset: 'brass_vase_01', name: 'Brass_Vase', size: [0.23, 0.69, 0.23], triangles: 2200, texture: 512, lite: 900 },
  brassUrn: { asset: 'brass_vase_02', name: 'Brass_Urn', size: [0.21, 0.53, 0.21], triangles: 2200, texture: 512, lite: 900 },
  brassPot: { asset: 'brass_pot_01', name: 'Brass_Pot', size: [0.3, 0.29, 0.3], triangles: 2200, texture: 512, lite: 900 },
  goblet: { asset: 'brass_goblets', name: 'Goblet', pick: /_01$/, size: [0.15, 0.27, 0.15], triangles: 1600, texture: 512, lite: 700 },
  bowl: { asset: 'wooden_bowl_01', name: 'Wooden_Bowl', size: [0.31, 0.09, 0.31], triangles: 1400, texture: 512, lite: 600 },
  // ---- camp
  crate: { asset: 'wooden_crate_01', name: 'Wooden_Crate', size: [0.83, 0.35, 0.41], triangles: 2600, texture: 512, lite: 1200 },
  longCrate: { asset: 'wooden_crate_02', name: 'Long_Crate', size: [0.53, 0.46, 1.17], triangles: 2600, texture: 512, lite: 1200 },
  kitCrate: { asset: 'wooden_military_crate', name: 'Kit_Crate', size: [1.24, 0.47, 0.52], triangles: 4500, error: 0.02, texture: 512, lite: 1900 },
  barrel: { asset: 'wooden_barrels_01', name: 'Wooden_Barrel', pick: /barrel01/, size: [0.74, 0.92, 0.74], triangles: 3000, texture: 512, lite: 1300 },
  drum: { asset: 'barrel_03', name: 'Fuel_Drum', size: [0.63, 0.93, 0.64], texture: 512, lite: 800 },
  jerryCan: { asset: 'metal_jerrycan_green', name: 'Jerry_Can', size: [0.36, 0.5, 0.17], triangles: 2400, texture: 512, lite: 1000 },
  stool: { asset: 'folding_wooden_stool', name: 'Folding_Stool', size: [0.53, 0.44, 0.55], triangles: 2600, texture: 512, lite: 1200 },
  woodStool: { asset: 'wooden_stool_01', name: 'Wooden_Stool', size: [0.43, 0.44, 0.44], triangles: 2000, texture: 512, lite: 900 },
  chair: { asset: 'painted_wooden_chair_01', name: 'Camp_Chair', size: [0.43, 0.96, 0.54], texture: 512 },
  dayBed: { asset: 'vintage_day_bed', name: 'Day_Bed', size: [1.97, 1.13, 0.85], texture: 512, lite: 1800 },
  ironBed: { asset: 'old_bed_frame', name: 'Iron_Bed', size: [0.9, 1.2, 2], triangles: 9000, texture: 512, lite: 3600 },
  table: { asset: 'wooden_table_02', name: 'Work_Table', size: [1.13, 0.8, 0.71], texture: 512, lite: 1200 },
  lowTable: { asset: 'WoodenTable_01', name: 'Low_Table', size: [1.8, 0.55, 0.66], triangles: 2600, texture: 512, lite: 1200 },
  picnic: { asset: 'wooden_picnic_table', name: 'Mess_Table', size: [2.24, 0.75, 3.02], triangles: 4000, texture: 512, lite: 2000 },
  shelves: { asset: 'wooden_display_shelves_01', name: 'Display_Shelves', size: [0.37, 1.56, 1.08], triangles: 3000, texture: 512, lite: 1400 },
  lantern: { asset: 'Lantern_01', name: 'Lantern', size: [0.24, 0.59, 0.19], scale: 2, triangles: 3500, texture: 512, lite: 1400, noGlass: true },
  basket: { asset: 'wicker_basket_01', name: 'Finds_Basket', size: [0.57, 0.18, 0.44], scale: 1.5, triangles: 3600, texture: 512, lite: 1600 },
  bucket: { asset: 'wooden_bucket_01', name: 'Wooden_Bucket', size: [0.37, 0.55, 0.34], triangles: 2600, texture: 512, lite: 1100 },
  tub: { asset: 'wooden_bucket_02', name: 'Wash_Tub', size: [0.62, 0.35, 0.62], triangles: 2600, texture: 512, lite: 1100 },
  camera: { asset: 'Camera_01', name: 'Old_Camera', size: [0.32, 0.12, 0.4], scale: 1.5, triangles: 3000, texture: 512, lite: 1300, noGlass: true },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.58, 0.56], triangles: 5500, error: 0.015, texture: 512, lite: 2200, noGlass: true },
  radio: { asset: 'vintage_radio_transceiver', name: 'Field_Radio', size: [0.57, 0.43, 0.41], triangles: 4000, texture: 512, lite: 1700, noGlass: true },
  suitcase: { asset: 'vintage_suitcase', name: 'Suitcase', pick: /_01_/, size: [0.69, 0.57, 0.24], triangles: 3500, texture: 512, lite: 1600 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 4500, texture: 512, lite: 2000 },
  cement: { asset: 'cement_bag', name: 'Plaster_Sack', size: [0.46, 0.18, 0.7], texture: 512, lite: 600 },
  board: { asset: 'standing_chalkboard_01', name: 'Chalkboard', size: [0.92, 1.51, 0.76], triangles: 1800, texture: 512, lite: 1000 },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', size: [0.69, 0.65, 0.41], triangles: 3500, texture: 512, lite: 1400 },
  pot: { asset: 'pot_enamel_01', name: 'Enamel_Pot', size: [0.26, 0.18, 0.18], triangles: 2500, texture: 512, lite: 1000 },
  ladder: { asset: 'wooden_ladder_02', name: 'Step_Ladder', size: [0.99, 1.72, 0.62], triangles: 2600, texture: 512, lite: 1200 },
  detector: { asset: 'metal_detector', name: 'Metal_Detector', size: [0.24, 0.96, 0.86], triangles: 3000, texture: 512, lite: 1300 },
  // ---- scenery
  car: { asset: 'covered_car', name: 'Covered_Car', scenery: true, turn: 1, size: [4.38, 1.41, 1.79], triangles: 6500, texture: 512, lite: 4000 },
  boulder: { asset: 'namaqualand_boulder_02', name: 'Boulder', scenery: true, size: [2.51, 0.88, 1.23], triangles: 2600, error: 0.02, texture: 512, lite: 1100 },
  flatBoulder: { asset: 'namaqualand_boulder_05', name: 'Flat_Boulder', scenery: true, size: [1.36, 0.54, 0.75], triangles: 1600, error: 0.02, texture: 512, lite: 700 },
  firePit: { asset: 'stone_fire_pit', name: 'Fire_Pit', scenery: true, size: [1.45, 0.39, 1.43], triangles: 2500, texture: 512, lite: 1200 },
  sarcophagus: { made: 'sarcophagus', name: 'Sarcophagus', scenery: true, size: [1.76, 1.46, 3.03], texture: 1024, lite: 4000 },
  colossus: { made: 'colossus', name: 'Colossus', scenery: true, size: [2.24, 4.76, 2.88], texture: 1024, lite: 4500 },
} satisfies Record<string, Item>;

export type TombKey = keyof typeof items;
export const ITEMS: Record<TombKey, Item> = items;
export interface Placement { item: TombKey; pos: V3; yaw: number; optional: boolean }

export const deskTriangles = (_name: string): number => Infinity;
/** The most triangles for a model in the file for phones, by its name in the map. */
export const liteTriangles = (name: string): number => {
  const item = Object.values(ITEMS).find((i) => i.name === name);
  return item ? item.lite ?? 1500 : Infinity;
};

/** `up` is a height above the floor of the place. */
type Extra = { up?: number; opt?: true };
type Row = [TombKey, number, number, number, Extra?];
const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
const opt = { opt: true } as const;
const TABLE = 0.8, LOW = 0.55;

/** Thing, x, z, which way its front points (0 is south, E is east), and what it stands on. */
const BELOW: Row[] = [
  // ---- antechamber
  ['coffin', -15.4, -2.1, 0.3], ['clayVase', -14.6, -2.1, 0], ['jackal', -9.8, -0.4, W], ['crate', -10.0, 4.95, 0], ['lantern', -10.9, 5.1, 0.5],
  // ---- pillared hall
  ['jackal', -1.75, -3.6, 0], ['jackal', 1.75, -3.6, 0], ['obelisk', -7.9, -0.6, 0], ['coffin', -5.2, -3.8, 0], ['offering', -3.6, 1.2, 0], ['clayVase', -7.9, 4.2, 0],
  ['cat', -4.4, 6.2, 0.6], ['basket', 0.2, 5.9, 0.4], ['handTruck', -0.7, 7.45, N], ['longCrate', -5.4, 7.5, E], ['brassUrn', 3.6, 3.4, 0, { up: 1.7 }], ['bust', 7.0, 5.9, W, { up: 0.42 }], ['stool', 5.6, 0.9, 0.8], ['chest', -7.7, -1.9, E],
  // ---- burial chamber
  ['coffin', -3.4, -16.05, 0], ['coffin', 3.4, -16.05, 0], ['bust', 0, -14.6, 0], ['jackal', -6.45, -12.6, E], ['jackal', 6.5, -9.4, W], ['chest', -4.6, -15.9, 0.1], ['offering', -1.75, -7.4, 0], ['servant', -1.9, -9.0, 0, { up: 0.16 }], ['servant', 1.95, -9.0, 0, { up: 0.16 }],
  ['jar', -1.95, -13.2, 0, { up: 0.16 }], ['jackalJar', 1.95, -13.2, 0, { up: 0.16 }], ['brassVase', -6.6, -14.0, 0], ['brassPot', 6.6, -14.2, 0], ['cat', 3.4, -5.8, N], ['lantern', -3.3, -5.8, 0.4, opt],
  // ---- room of the scribes
  ['servant', -17.25, -14.4, E, { up: 0.8 }], ['servant', -17.25, -13.9, E, { up: 0.8 }], ['jar', -17.25, -12.2, E, { up: 0.8 }], ['oldVase', -17.25, -11.2, 0, { up: 0.8 }], ['scarab', -17.25, -10.2, E, { up: 0.8 }],
  ['lowTable', -13.4, -9.4, 0.1], ['camera', -13.8, -9.4, 0.3, { up: LOW }], ['basket', -12.95, -9.4, 0.1, { up: LOW }], ['stool', -13.5, -10.4, 0.4], ['shelves', -8.42, -13.2, N], ['clayVase', -14.8, -16.1, 0], ['ceramicPot', -11.2, -16.15, 0], ['coffin', -8.55, -11.4, W], ['kitCrate', -16.0, -6.4, 0],
  // ---- canopic room
  ['jar', 8.65, -19.6, E, { up: 0.7 }], ['jackalJar', 8.65, -18.8, E, { up: 0.7 }], ['jar', 8.65, -15.2, E, { up: 0.7, opt: true }], ['jackalJar', 8.65, -14.4, E, { up: 0.7 }], ['bust', 14.6, -19.8, 0, { up: 0.7 }], ['scarab', 15.8, -19.8, 0, { up: 0.7 }],
  ['offering', 16.0, -14.4, 0], ['jackal', 15.95, -12.6, W], ['chest', 16.1, -10.6, W], ['roundVase', 15.4, -8.4, 0], ['cement', 10.4, -8.5, 0.2], ['bucket', 10.5, -9.5, 0],
  // ---- treasury
  ['chest', 11.0, -4.45, 0], ['chest', 17.6, 3.6, W], ['chest', 14.0, 4.65, N], ['bust', 12.6, 4.7, N], ['brassVase', 9.85, -2.7, 0], ['brassVase', 15.4, 4.75, 0], ['kitCrate', 9.9, 2.2, E],
  ['jackal', 17.45, 2.0, W], ['cat', 15.5, -4.4, 0], ['coffin', 14.95, -4.5, 0.1, opt], ['obelisk', 9.85, 1.0, 0],
  // ---- unfinished chamber and the way to the breach
  ['bucket', -15.5, 8.0, 0], ['cement', -10.0, 14.9, 0.1], ['cement', -10.0, 14.9, 0.3, { up: 0.18, opt: true }], ['barrel', -15.4, 15.0, 0], ['toolChest', -13.9, 15.1, N], ['tub', -10.0, 7.9, 0], ['woodStool', -15.5, 11.2, 0], ['bucket', -3.2, 9.75, 0.6],
];

/** In the temple; its floor is level with the camp. */
const TEMPLE: Row[] = [
  ['bust', 0, -23.4, 0, { up: 1.05 }], ['goblet', 0.95, -23.4, 0, { up: 1.05 }], ['obelisk', -2.1, -23.6, 0], ['cat', -4.6, -19.4, E], ['jackal', -4.4, -17.3, E], ['jackal', 4.4, -17.3, W], ['clayVase', -2.6, -16.6, 0, opt],
  ['coffin', 11.7, -22.5, -0.4], ['jackalJar', 10.7, -22.7, 0], ['jar', 10.1, -22.7, 0], ['scarab', 6.5, -17.8, 0.4],
  // Guardians on their plinths, before the gate.
  ['jackal', -3.6, -12, 0, { up: 0.55 }], ['jackal', 3.6, -12, 0, { up: 0.55, opt: true }], ['jackal', -3.6, -7.6, 0, { up: 0.55 }], ['cat', 3.6, -7.6, 0, { up: 0.55 }],
];

const CAMP: Row[] = [
  // ---- director's tent
  ['dayBed', -23.7, 12.1, N], ['table', -21.0, 8.5, 0], ['radio', -21.2, 8.5, 0.1, { up: TABLE }], ['chair', -21.0, 9.35, N], ['suitcase', -20.0, 12.3, N], ['lantern', -24.6, 8.4, 0.6], ['shelves', -22.2, 12.35, W, opt],
  // ---- finds tent
  ['lowTable', 12.0, -10.15, 0], ['clayVase', 11.5, -10.15, 0, { up: LOW }], ['scarab', 12.2, -10.15, 0.3, { up: LOW }], ['table', 15.3, -10.1, 0], ['camera', 15.1, -10.1, 0.4, { up: TABLE }], ['oldVase', 15.6, -10.1, 0, { up: TABLE }], ['stool', 13.7, -9.9, 0.2], ['shelves', 13.8, -5.95, W], ['roundVase', 16.4, -6.1, 0.3], ['board', 15.3, -6.2, N],
  // ---- store tent
  ['crate', 23.8, 3.0, W], ['crate', 23.8, 3.0, W, { up: 0.35 }], ['kitCrate', 24.0, 5.0, W], ['barrel', 23.9, 6.5, 0], ['barrel', 23.9, 7.4, 1, opt], ['cement', 23.8, 9.6, 0], ['cement', 23.8, 9.6, 0.12, { up: 0.18 }], ['toolChest', 19.0, 3.0, E], ['bucket', 18.9, 7.4, 0], ['handTruck', 23.7, 11.8, N],
  // ---- sleeping tents
  ['ironBed', 11.15, 18.45, 0], ['suitcase', 13.4, 18.9, W], ['lantern', 12.0, 19.2, 0], ['ironBed', 17.85, 18.45, 0], ['chair', 15.7, 18.9, 0.4],
  // ---- mess
  ['picnic', -11.2, 14.6, 0], ['pot', -11.1, 14.4, 0.4, { up: 0.75 }], ['table', -6.6, 15.8, E], ['basket', -6.6, 16.0, 0, { up: TABLE }], ['stool', -7.7, 13.6, 0.7], ['stool', -8.8, 15.8, 2.2], ['barrel', -6.2, 12.8, 0], ['tub', -7.2, 16.9, 0], ['pot', -6.6, 15.5, 1, { up: TABLE, opt: true }],
  // ---- trench
  ['bucket', -20.0, -7.0, 0.4], ['basket', -17.0, -5.4, 0.2], ['clayVase', -20.0, -10.3, 0], ['detector', -22.9, -5.2, 0.6], ['woodStool', -15.3, -9.8, 0],
  // ---- out in the sun
  ['generator', -15.0, 4.6, 0.3], ['drum', -16.2, 5.0, 0], ['jerryCan', -14.0, 4.7, 0.4], ['board', -12.2, -4.0, 0.7], ['crate', 9.8, 5.6, 0.4], ['ladder', 9.6, 7.0, E], ['crate', 1.2, 8.6, 1.4], ['handTruck', 1.0, 12.4, 0.5], ['drum', 25.6, 1.0, 0.5], ['barrel', 25.6, 12.9, 0],
  ['longCrate', 20.6, -4.4, 0.5], ['kitCrate', -25.8, -1.8, 1.4], ['suitcase', -21.4, 18.6, 0.5, opt], ['toolChest', -0.6, 2.4, 0.3], ['detector', 20.6, -11.0, 2], ['chair', -8.9, 19.4, 2.6], ['basket', -12.8, -8.2, 0.8, opt], ['jerryCan', 8.8, 21.6, 0.3],
];

/** Scenery, and the solid box each piece needs: half its length, height and half its depth. */
const SCENERY: [TombKey, V3, number, V3?][] = [
  ['sarcophagus', [0, DEEP + 0.16, -11.1], 0, [0.8, 1.2, 1.5]],
  ['colossus', [-4.7, 0.5, FRONT.z + 1.46], 0], ['colossus', [4.7, 0.5, FRONT.z + 1.46], 0],
  ['car', [-24.4, 0, 21.2], 0.12, [2.1, 1.3, 0.85]], ['firePit', [-2.6, 0, 16.2], 0, [0.55, 0.32, 0.55]],
  ['boulder', [-12.5, 0, -11.9], 0.3, [1.05, 0.75, 0.5]], ['boulder', [21.5, 0, -12.4], 2.9, [1.05, 0.75, 0.5]], ['boulder', [27, 0, -3], 1.4, [1.05, 0.75, 0.5]], ['flatBoulder', [10.6, 0, -12.6], 0.4, [0.55, 0.42, 0.3]], ['flatBoulder', [-27, 0, 4.4], 1.2, [0.55, 0.42, 0.3]], ['flatBoulder', [3.6, 0, 21.6], 2.2, [0.55, 0.42, 0.3]],
  ['boulder', [36, 0, 20], 1], ['boulder', [-37, 0, 14], 2.2], ['boulder', [12, 0, 31], 0.3], ['flatBoulder', [-16, 0, 29], 1],
];
const standing = ([x, y, z]: V3): number => y || floorAt(x, z);

/** Every prop, where it stands. */
export function planProps(): Placement[] {
  const put = (rows: Row[], floor: (x: number, z: number) => number): Placement[] => rows.map(([item, x, z, yaw, o]) => ({ item, pos: [x, floor(x, z) + (o?.up ?? 0), z], yaw, optional: !!o?.opt }));
  return [...put(BELOW, () => DEEP), ...put(TEMPLE, () => 0), ...put(CAMP, floorAt)];
}

/** Solid boxes for the scenery, added to the plan's own. */
export function scenerySolids(map: Tomb): void {
  for (const [, pos, yaw, half] of SCENERY) {
    if (!half) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), y = standing(pos);
    const ring = (h: number, k: number): V3[] => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([i, j]) => [pos[0] + i * half[0] * k * c + j * half[2] * k * s, h, pos[2] - i * half[0] * k * s + j * half[2] * k * c]);
    map.solidWedges.push({ bottom: ring(y - 0.1, 1), top: ring(y + half[1], 0.8) });
  }
}

/** Where a model file is, making it if need be. */
export async function modelOf(io: NodeIO, key: TombKey, check = true): Promise<string> {
  const item = ITEMS[key];
  return item.made ? sculpted(io, item.made) : (await prepareItem(io, key, item as HotelItem, 'tomb', check)).path;
}

/** Puts scenery and props into the map. */
export async function furnish(b: Builder, _map: Tomb): Promise<void> {
  const io = await createIo(), props = planProps(), paths = new Map<TombKey, string>();
  for (const key of new Set<TombKey>([...props.map((p) => p.item), ...SCENERY.map((s) => s[0])])) paths.set(key, await modelOf(io, key));
  for (const [item, pos, yaw] of SCENERY) await b.place(paths.get(item)!, `NOCOL_${ITEMS[item].name}`, [pos[0], standing(pos) - (pos[1] ? 0 : 0.04), pos[2]], yaw);
  for (const p of props) await b.place(paths.get(p.item)!, `PROP_${ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  console.log(`  ${props.length} props of ${new Set(props.map((p) => p.item)).size} kinds`);
}
