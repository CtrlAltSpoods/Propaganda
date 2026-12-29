/**
 * What stands about at the Roadhouse: which scan each thing is, how far it is
 * cut down, and where every copy goes. The scans are Poly Haven's (CC0); the
 * fuel pumps come from roadhouse_wrecks.ts.
 */
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flatten, join as joinPrimitives, prune, unpartition } from '@gltf-transform/functions';
import type { NodeIO } from '@gltf-transform/core';
import { CACHE } from './fetch.ts';
import { type HotelItem, prepare } from './hotel_props.ts';
import { type Builder, createIo, type V3 } from './kit.ts';
import { FLOOR, floorAt, LOFT, type Roadhouse } from './roadhouse_plan.ts';
import { sculpted } from './roadhouse_wrecks.ts';

type Item = Omit<HotelItem, 'asset'> & {
  /** A Poly Haven asset; the pumps have none. */
  asset?: string;
  /** This many copies laid flat on top of each other. */
  stack?: number;
};

const items = {
  // ---- by the pumps and in the workshop
  pump: { name: 'Fuel_Pump', size: [0.78, 1.62, 0.48], texture: 1024, lite: 2400 },
  oldPump: { name: 'Diesel_Pump', size: [0.78, 1.62, 0.48], texture: 1024, lite: 2400 },
  redDrum: { asset: 'Barrel_01', name: 'Red_Drum', size: [0.56, 0.88, 0.56], triangles: 1500, texture: 512, lite: 800 },
  blueDrum: { asset: 'Barrel_02', name: 'Blue_Drum', size: [0.49, 0.88, 0.48], triangles: 1500, texture: 512, lite: 800 },
  rustyDrum: { asset: 'barrel_03', name: 'Rusty_Drum', size: [0.63, 0.93, 0.64], texture: 512, lite: 800 },
  tyre: { asset: 'old_tyre', name: 'Old_Tyre', size: [0.6, 0.6, 0.16], triangles: 1400, texture: 512, lite: 700 },
  tyreStack: { asset: 'old_tyre', name: 'Tyre_Stack', stack: 4, size: [0.62, 0.65, 0.62], triangles: 800, texture: 512, lite: 1600 },
  jerryCan: { asset: 'metal_jerrycan', name: 'Jerry_Can', size: [0.35, 0.46, 0.17], triangles: 2400, texture: 512, lite: 1000 },
  greenCan: { asset: 'metal_jerrycan_green', name: 'Army_Jerry_Can', size: [0.36, 0.5, 0.17], triangles: 2400, texture: 512, lite: 1000 },
  waterCan: { asset: 'plastic_jerrycan', name: 'Water_Can', size: [0.27, 0.32, 0.34], triangles: 2000, texture: 512, lite: 900 },
  gasBottle: { asset: 'propane_tank', name: 'Gas_Bottle', size: [0.34, 0.55, 0.34], triangles: 2200, texture: 512, lite: 1000 },
  lpgTank: { asset: 'small_lpg_tank', name: 'LPG_Tank', size: [0.41, 0.64, 0.41], triangles: 2500, texture: 512, lite: 1100 },
  welder: { asset: 'portable_welding_cart', name: 'Welding_Cart', size: [0.84, 1.56, 0.65], triangles: 7000, texture: 1024, lite: 2800, noGlass: true },
  compressor: { asset: 'old_military_compressor', name: 'Air_Compressor', size: [0.6, 1.18, 1.68], triangles: 8000, texture: 512, lite: 3200, noGlass: true },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.58, 0.56], triangles: 5500, error: 0.015, texture: 512, lite: 2200, noGlass: true },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', size: [0.69, 0.65, 0.41], triangles: 3500, texture: 512, lite: 1400 },
  toolCart: { asset: 'tool_cart', name: 'Tool_Trolley', size: [1.27, 0.96, 0.75], triangles: 7000, texture: 512, lite: 2800 },
  partsCart: { asset: 'industrial_storage_cart', name: 'Parts_Trolley', size: [1.6, 1.38, 1.1], triangles: 6500, texture: 512, lite: 2800 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 4500, texture: 512, lite: 2000 },
  drillPress: { asset: 'old_drill_press', name: 'Drill_Press', pick: /^old_drill_press$/, size: [0.27, 1.05, 0.51], triangles: 5000, texture: 512, lite: 2000 },
  rack: { asset: 'worn_metal_rack', name: 'Metal_Rack', size: [0.92, 1.9, 0.6], triangles: 4500, texture: 512, lite: 1800 },
  desk: { asset: 'metal_office_desk', name: 'Office_Desk', size: [2, 0.79, 0.95], triangles: 3500, texture: 512, lite: 1800 },
  // ---- yard and roadside
  barrier: { asset: 'concrete_road_barrier', name: 'Road_Barrier', size: [1.55, 0.83, 0.64], triangles: 3000, error: 0.02, texture: 512, lite: 1200 },
  stove: { asset: 'barrel_stove', name: 'Drum_Barbecue', size: [0.59, 0.86, 0.59], triangles: 3500, texture: 512, lite: 1600 },
  bin: { asset: 'metal_trash_can', name: 'Rubbish_Bin', pick: /^metal_trash_can_rust(?!_lid)/, size: [0.65, 0.91, 0.55], triangles: 3500, texture: 512, lite: 1600 },
  bag: { asset: 'trashbag', name: 'Rubbish_Bag', size: [0.53, 0.57, 0.46], triangles: 2200, texture: 512, lite: 1000 },
  aircon: { asset: 'exterior_aircon_unit', name: 'Air_Conditioner', pick: /rusted/, size: [0.8, 0.93, 0.37], triangles: 3500, texture: 512, lite: 1500, noGlass: true },
  powerBox: { asset: 'utility_box_01', name: 'Power_Box', size: [0.52, 1.12, 0.43], triangles: 2200, texture: 512, lite: 1100 },
  cement: { asset: 'cement_bag', name: 'Cement_Bag', size: [0.46, 0.18, 0.7], texture: 512, lite: 600 },
  longCrate: { asset: 'wooden_crate_02', name: 'Long_Crate', size: [0.53, 0.46, 1.17], triangles: 2600, texture: 512, lite: 1200 },
  milkCrate: { asset: 'plastic_crate_01', name: 'Milk_Crate', size: [0.3, 0.26, 0.41], triangles: 5000, error: 0.02, texture: 512, lite: 2600 },
  beerCrate: { asset: 'plastic_crate_03', name: 'Beer_Crate', size: [0.48, 0.27, 0.27], triangles: 5000, error: 0.02, texture: 512, lite: 2600 },
  coolBox: { asset: 'plastic_container', name: 'Storage_Tub', size: [0.9, 0.43, 0.63], triangles: 2600, texture: 512, lite: 1200 },
  picnicTable: { asset: 'wooden_picnic_table', name: 'Picnic_Table', size: [2.24, 0.75, 3.02], triangles: 4000, texture: 512, lite: 2000 },
  plasticChair: { asset: 'plastic_monobloc_chair_01', name: 'Plastic_Chair', size: [0.64, 0.88, 0.63], triangles: 2400, texture: 512, lite: 1100 },
  bench: { asset: 'painted_wooden_bench', name: 'Painted_Bench', size: [1.16, 0.89, 0.5], texture: 512 },
  chalkboard: { asset: 'standing_chalkboard_01', name: 'Chalkboard', size: [0.92, 1.51, 0.76], triangles: 1800, texture: 512, lite: 1000 },
  gnome: { asset: 'garden_gnome', name: 'Garden_Gnome', size: [0.26, 0.6, 0.21], triangles: 4000, texture: 512, lite: 1800 },
  wateringCan: { asset: 'watering_can_metal_01', name: 'Watering_Can', size: [0.19, 0.2, 0.45], triangles: 2200, texture: 512, lite: 1000 },
  // ---- indoors
  box: { asset: 'cardboard_box_01', name: 'Cardboard_Box', size: [0.39, 0.34, 0.52], triangles: 1800, texture: 512, lite: 700 },
  register: { asset: 'CashRegister_01', name: 'Cash_Register', size: [0.6, 0.62, 0.62], triangles: 4500, texture: 512, lite: 1800 },
  boombox: { asset: 'boombox', name: 'Boombox', size: [0.72, 0.47, 0.19], triangles: 3000, texture: 512, lite: 1300 },
  television: { asset: 'television_02', name: 'Television', size: [0.4, 0.41, 0.35], texture: 512, lite: 1000 },
  microwave: { asset: 'vintage_microwave', name: 'Microwave', size: [0.75, 0.37, 0.52], scale: 0.7, triangles: 3000, texture: 512, lite: 1300, noGlass: true },
  kettle: { asset: 'vintage_electric_kettle', name: 'Kettle', size: [0.32, 0.3, 0.25], triangles: 3000, texture: 512, lite: 1200 },
  pot: { asset: 'pot_enamel_01', name: 'Enamel_Pot', size: [0.26, 0.18, 0.18], triangles: 2500, texture: 512, lite: 1000 },
  cooker: { asset: 'electric_stove', name: 'Stove', size: [0.5, 0.86, 0.65], triangles: 5000, texture: 512, lite: 2400 },
  wine: { asset: 'wine_bottles_01', name: 'Wine_Bottle', pick: /burgundy/, without: /_wine_/, bottle: [0.05, 0.02, 0.006], size: [0.08, 0.31, 0.08], triangles: 2000, texture: 512, lite: 1200 },
  barStool: { asset: 'metal_stool_03', name: 'Bar_Stool', size: [0.46, 1.02, 0.47], triangles: 2600, texture: 512, lite: 1300 },
  metalStool: { asset: 'metal_stool_02', name: 'Metal_Stool', size: [0.45, 0.46, 0.47], triangles: 2400, texture: 512, lite: 1200 },
  roundTable: { asset: 'round_wooden_table_01', name: 'Round_Table', scale: 0.78, size: [1.09, 0.78, 1.09], triangles: 3000, texture: 512, lite: 1500 },
  kitchenTable: { asset: 'wooden_table_02', name: 'Kitchen_Table', size: [1.13, 0.8, 0.71], texture: 512, lite: 1200 },
  chair: { asset: 'painted_wooden_chair_01', name: 'Painted_Chair', size: [0.43, 0.96, 0.54], texture: 512 },
  cabinet: { asset: 'painted_wooden_cabinet', name: 'Painted_Cabinet', size: [1.2, 1.18, 0.62], texture: 512 },
  shelf: { asset: 'painted_wooden_shelves', name: 'Small_Shelf', size: [0.51, 1.13, 0.37], texture: 512 },
  nightstand: { asset: 'painted_wooden_nightstand', name: 'Nightstand', size: [0.51, 0.62, 0.51], texture: 512 },
  sofa: { asset: 'sofa_03', name: 'Old_Sofa', size: [2.73, 1.12, 0.93], triangles: 6000, texture: 512, lite: 2600 },
  ironBed: { asset: 'old_bed_frame', name: 'Iron_Bed', size: [0.9, 1.2, 2], triangles: 9000, texture: 512, lite: 3600 },
  dayBed: { asset: 'vintage_day_bed', name: 'Day_Bed', size: [1.97, 1.13, 0.85], texture: 512, lite: 1800 },
  suitcase: { asset: 'vintage_suitcase', name: 'Suitcase', pick: /_01_/, size: [0.69, 0.57, 0.24], triangles: 3500, texture: 512, lite: 1600 },
  // ---- scenery
  coveredCar: { asset: 'covered_car', name: 'Covered_Car', scenery: true, turn: 1, size: [4.38, 1.41, 1.79], triangles: 6500, texture: 512, lite: 4000 },
  boulder: { asset: 'namaqualand_boulder_02', name: 'Boulder', scenery: true, size: [2.51, 0.88, 1.23], triangles: 2600, error: 0.02, texture: 512, lite: 1100 },
  flatBoulder: { asset: 'namaqualand_boulder_05', name: 'Flat_Boulder', scenery: true, size: [1.36, 0.54, 0.75], triangles: 1600, error: 0.02, texture: 512, lite: 700 },
  trunk: { asset: 'dead_quiver_trunk', name: 'Dead_Trunk', scenery: true, scale: 1.6, size: [0.5, 3.18, 0.43], triangles: 1800, texture: 512, lite: 900 },
  branch: { asset: 'dry_branches_medium_01', name: 'Dead_Branch', pick: /_a$/, scenery: true, scale: 1.5, size: [0.48, 0.51, 1.95], triangles: 900, texture: 512, lite: 500 },
  firePit: { asset: 'stone_fire_pit', name: 'Fire_Pit', scenery: true, size: [1.45, 0.39, 1.43], triangles: 2500, texture: 512, lite: 1200 },
  fan: { asset: 'ceiling_fan', name: 'Ceiling_Fan', scenery: true, size: [1.46, 0.52, 1.46], triangles: 3000, texture: 512, lite: 1200 },
  dartboard: { asset: 'dartboard', name: 'Dartboard', scenery: true, size: [0.45, 0.45, 0.04], triangles: 1200, texture: 512, lite: 700 },
  bullHead: { asset: 'bull_head', name: 'Bull_Head', scenery: true, scale: 1.4, size: [0.44, 0.6, 0.39], triangles: 2600, texture: 512, lite: 1200 },
  payphone: { asset: 'korean_public_payphone_01', name: 'Payphone', scenery: true, size: [0.4, 0.74, 0.3], triangles: 3500, error: 0.05, texture: 512, lite: 1300 },
} satisfies Record<string, Item>;

export type RoadhouseKey = keyof typeof items;
export const ITEMS: Record<RoadhouseKey, Item> = items;

export interface Placement { item: RoadhouseKey; pos: V3; yaw: number; optional: boolean }

/** The same for computers: only a few scans resist being cut down when they are prepared. */
export const deskTriangles = (name: string): number => ({ Payphone: 3000, Milk_Crate: 4500, Beer_Crate: 4500 })[name] ?? Infinity;

/** The most triangles for a model in the file for phones, by its name in the map. */
export function liteTriangles(name: string): number {
  const item = Object.values(ITEMS).find((i) => i.name === name);
  // The wrecks are the only large models that are not in the list.
  if (!item) return /^Wreck_/.test(name) ? 5200 : Infinity;
  return item.lite ?? 1500;
}

type Extra = { y?: number; opt?: true };
type Row = [RoadhouseKey, number, number, number, Extra?];
const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
const COUNTER = 1.1, BAR = 1.2, BENCH = 1.07, WORK = 0.92;
const opt = { opt: true } as const;

/** Thing, x, z, which way its front points (0 is south, E is east), and what it stands on. */
const LAYOUT: Row[] = [
  // ---- the shop
  ['roundTable', -8.7, 1.65, 0], ['chair', -9.7, 1.7, E], ['roundTable', -1.6, 1.8, 0.4], ['chair', -0.65, 1.7, W, opt],
  ['register', -4, -0.4, N, { y: COUNTER }], ['boombox', -5.5, -0.37, 0, { y: COUNTER }], 
  ['rack', 0.85, -1.85, 0], ['shelf', -11.35, -1.0, E], ['box', -8.15, -1.85, 0.2], ['milkCrate', -3.5, -1.9, 1.5], ['bin', 1.55, 2.4, 0.4, opt],
  // ---- the kitchen
  ['cooker', -9.95, -7.42, 0], ['cabinet', -6.15, -7.42, 0], ['kitchenTable', -8.75, -4.75, 0.05], ['metalStool', -8.8, -4.1, 0], 
  ['kettle', -11.5, -6.6, E, { y: BENCH }], ['pot', -11.5, -5.5, 0.8, { y: BENCH }], ['microwave', -11.48, -4.4, E, { y: BENCH }], ['bag', -5.55, -2.85, 0.5], ['gasBottle', -10.75, -7.5, 0, opt],
  // ---- the store
  ['rack', -3.75, -7.4, 0], ['rack', 0.55, -7.4, 0], ['box', -4.5, -2.85, 0.1], ['box', -4.45, -2.9, 0.25, { y: FLOOR + 0.34, opt: true }], ['box', -3.95, -2.8, 1.5], ['longCrate', -2.6, -2.8, E],
  ['coolBox', 1.4, -2.85, 0.05], ['beerCrate', 1.65, -4.4, E], ['beerCrate', 1.65, -4.4, E + 0.1, { y: FLOOR + 0.27 }], ['blueDrum', 1.6, -7.45, 0.4, opt], 
  // ---- the bar
  ['barStool', 4.85, -4.1, W], ['barStool', 4.85, -3.25, W], ['barStool', 4.85, -1.45, W], ['sofa', 7.28, -6.1, W], ['roundTable', 6.55, 0.5, 0.2],
  ['metalStool', 6.6, 1.45, 0], ['chair', 7.35, 0.4, W], ['boombox', 4.05, -1.35, E, { y: BAR }],
  ['wine', 2.34, -3.9, 0, { y: 1.49 }], ['wine', 2.34, -2.2, 0, { y: 1.94 }], ['wine', 4.0, -3.6, 0, { y: BAR }], ['beerCrate', 2.75, 2.45, 0], ['beerCrate', 2.75, 2.45, 0.08, { y: FLOOR + 0.27 }], ['redDrum', 2.6, -7.4, 0],
  // ---- verandah and round the house
  ['bench', -10.2, 3.4, 0], ['bench', -1.2, 3.4, 0], ['chalkboard', -3.3, 4.75, 0.25], ['gnome', -11.5, 4.7, 0.5], ['lpgTank', 3.3, 3.35, 0], ['plasticChair', 7.2, 3.6, -0.35], ['wateringCan', -7.2, 5.1, 1.1],
  ['aircon', -4.2, -8.32, N], ['lpgTank', -6.15, -8.45, 0], ['lpgTank', -5.6, -8.45, 0.8], ['bin', -10.5, -8.55, 0.3], ['bag', -9.7, -8.6, 0.8, opt], ['powerBox', 7.2, -8.35, N], 
  ['rustyDrum', -12.55, -1.6, 0], ['jerryCan', -12.35, 2.3, E], ['blueDrum', 8.5, -7.2, 1], ['tyre', 8.2, 1.7, E, opt],
  // ---- the pumps
  ['pump', -7.4, 10.8, 0, { y: 0.22 }], ['oldPump', -5.6, 10.8, 0, { y: 0.22 }], ['pump', 1.6, 10.8, N, { y: 0.22 }], ['oldPump', 3.4, 10.8, N, { y: 0.22, opt: true }],
  ['tyreStack', -9.4, 8.2, 0.3], ['redDrum', 5.4, 8.3, 0], ['bin', -2, 8, 0.2, opt], ['barrier', 5.2, 13.6, 0.12],
  // ---- the workshop
  ['toolCart', 21, 2.2, N], ['drillPress', 15.55, 1.75, E, { y: WORK }], ['toolChest', 15.55, 0.7, E, { y: WORK }], ['compressor', 23.7, -4.2, 0.25], ['welder', 15.8, -4.6, E],
  ['generator', 18.5, 0.9, 0.5], ['partsCart', 18.9, -4.5, 0.08], ['handTruck', 21.4, -5.0, 0], ['tyreStack', 26.35, 2.35, 0], ['tyre', 26.65, 0.2, W], ['rustyDrum', 24.7, -1.6, 0],
  ['rack', 19.5, -9.45, 0], ['rack', 20.55, -9.45, 0], ['desk', 24.6, -9.25, 0], ['television', 25.1, -9.3, 0.2, { y: SHED(0.79) }], ['metalStool', 24.5, -8.3, 0], ['redDrum', 26.4, -7.3, 0, opt], ['cement', 15.6, -9.1, 0.1], ['greenCan', 15.5, -7.6, E],
  // ---- the loft
  ['dayBed', 22.4, -9.3, 0, { y: LOFT }], ['longCrate', 19.9, -9.35, E, { y: LOFT }], ['television', 19.9, -9.35, 0.1, { y: LOFT + 0.46 }], ['box', 17.2, -9.45, 0.2, { y: LOFT }], ['suitcase', 24.2, -9.5, 0.2, { y: LOFT }], ['shelf', 26.5, -9.2, W, { y: LOFT }], ['tyre', 16.6, -5.85, 0, { y: LOFT }], ['plasticChair', 23.9, -6.6, 2.8, { y: LOFT }],
  // ---- the motel
  ['ironBed', -27.2, -7.7, 0], ['nightstand', -26.4, -8.5, 0], ['cabinet', -23.9, -8.42, 0], ['television', -23.8, -8.45, 0.1, { y: FLOOR + 1.18 }], ['chair', -20.8, -4.85, -2.4], ['suitcase', -24.6, -4.7, N],
  ['ironBed', -27.2, -0.85, N], ['nightstand', -26.4, -0.05, N], ['desk', -23.4, -3.65, 0], ['chair', -23.5, -2.85, N],
  ['dayBed', -25.3, 4.3, N], ['cabinet', -27.4, 1.35, E], ['nightstand', -26.6, 4.5, N], ['suitcase', -20.55, 4.1, W],
  ['plasticChair', -19.45, -6.0, E], ['plasticChair', -19.45, -0.2, E + 0.2, opt], ['milkCrate', -19.6, 3.0, 0.2], ['gnome', -19.7, -8.6, E], ['bin', -18.35, 4.4, 0], ['aircon', -28.3, -4.2, W], ['rustyDrum', -28.45, 4.3, 0.4],
  // ---- the yard
  ['longCrate', 3.7, -18.8, E], ['box', 7.4, -17.15, 0.2], ['blueDrum', 1.9, -19, 0], ['rustyDrum', 1.7, -18.3, 0.7], ['tyreStack', -5.1, -12.4, 0], ['tyreStack', -11.9, -13.2, 0.5, opt], ['tyre', -9.2, -12.95, 0.3], ['rustyDrum', -19.3, -18.6, 0], ['redDrum', -18.6, -18.9, 1],
  ['blueDrum', -15.7, -15.5, 0.3], ['stove', -12.6, -20.6, 0], ['aircon', 0.4, -14.4, 0.7, opt], ['barrier', 16.8, -20.4, 0.2], ['tyreStack', 25.7, -14.3, 0], ['gasBottle', 13.6, -16.0, 0.4], ['cooker', -26.3, -19.6, 0.8], ['tyre', 28.0, -11.8, 0.9],
  // ---- picnic ground and roadside
  ['picnicTable', -26, 8.7, 0.2], ['picnicTable', -18.6, 10.6, 1.35], ['plasticChair', -25.7, 12.9, 2.0], ['plasticChair', -23.2, 13.9, -2.6], ['coolBox', -22.0, 13.0, 0.6], ['stove', -28.0, 11.6, 0], ['bin', -15.6, 8.4, 0], ['waterCan', -20.6, 13.6, 0.4, opt],
  ['redDrum', 12.9, 9.2, 0], ['rustyDrum', 13.4, 8.6, 0.5, opt], ['tyreStack', 22, 9.3, 0], ['barrier', 12.6, 14.6, 0.05], ['barrier', 20.3, 14.8, -0.08], ['jerryCan', 19.6, 10.9, 0.7], ['greenCan', 23.5, 12.4, 2.1], ['gasBottle', 14.6, 5.4, 0.2], ['bag', 28.4, 6.2, 1.2, opt],
  ['barrier', 28.9, 17.2, E], ['barrier', 28.9, 21.1, E], ['barrier', -28.9, 17.3, E], ['barrier', -28.9, 21.2, E],
];

/** A height above the workshop's floor. */
function SHED(up: number): number {
  return 0.05 + up;
}

/** Scenery scans, and the solid box each one needs: half its length, height and half its depth. */
const SCENERY: [RoadhouseKey, number, number, number, Extra?, V3?][] = [
  ['boulder', -14.2, -21.6, 0.4, , [1.05, 0.75, 0.5]], ['boulder', 27.9, 14.2, 1.2, , [1.05, 0.75, 0.5]], ['boulder', -29.0, 14.4, 1.9, , [1.05, 0.75, 0.5]], ['flatBoulder', 13.6, 12.2, 0.5, , [0.55, 0.42, 0.3]], ['flatBoulder', -19.4, -21.4, 2, , [0.55, 0.42, 0.3]], ['flatBoulder', -29.2, -12.6, 0.9, , [0.55, 0.42, 0.3]],
  ['boulder', 28.6, -21.3, 2.4, , [1.05, 0.75, 0.5]], ['boulder', 41, 32, 1], ['boulder', -41, -14, 2.2], ['boulder', 6, -33, 0.3], ['flatBoulder', -36, 12, 1], ['flatBoulder', 37, -8, 2],
  ['trunk', -28.2, 13.2, 0.7, , [0.16, 2.6, 0.16]], ['trunk', 0.4, -21.9, 2.1, , [0.16, 2.6, 0.16]], ['trunk', -36, -27, 1], ['trunk', 38, 12, 3], ['branch', -21.4, 15, 0.4], ['branch', 9.2, -21.8, 1.6], ['branch', 26.6, -19.6, 2.3], ['branch', -28.9, -17.2, 0.2],
  ['firePit', -24.2, 12.0, 0, , [0.55, 0.32, 0.55]], ['fan', 5.8, -2.4, 0, { y: 2.63 }], ['fan', -5.2, 1.0, 0.3, { y: 2.63 }], ['dartboard', 6.6, -7.77, 0, { y: 1.65 }], ['bullHead', 7.6, -2.7, W, { y: 1.85 }], ['payphone', -11.1, 3.16, 0, { y: 1.15 }],
];

/** Every prop, where it stands. */
export function planProps(): Placement[] {
  return LAYOUT.map(([item, x, z, yaw, o]) => ({ item, pos: [x, o?.y ?? floorAt(x, z), z], yaw, optional: !!o?.opt }));
}

/** Solid boxes for the scenery scans, added to the plan's own. */
export function scenerySolids(map: Roadhouse): void {
  for (const [, x, z, yaw, o, half] of SCENERY) {
    if (!half) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), y = o?.y ?? floorAt(x, z);
    const ring = (h: number, k: number): V3[] => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([i, j]) => [x + i * half[0] * k * c + j * half[2] * k * s, h, z - i * half[0] * k * s + j * half[2] * k * c]);
    map.solidWedges.push({ bottom: ring(y - 0.2, 1), top: ring(y + half[1], 0.8) });
  }
}

/** Where a prop's model file is, making it if need be. */
export async function modelOf(io: NodeIO, key: RoadhouseKey, check = true): Promise<{ path: string; size: V3; triangles: number }> {
  const item = ITEMS[key];
  if (key === 'pump' || key === 'oldPump') return { path: await sculpted(io, key), size: item.size, triangles: 4500 };
  const { stack, ...rest } = item;
  const made = await prepare(io, key, check && !stack, rest as HotelItem);
  if (!stack) return made;
  // Tyres thrown on a pile: each a little off, and turned.
  const path = join(CACHE, 'roadhouse', `${key}-${createHash('sha256').update(made.path + String(stack) + 'v2').digest('hex').slice(0, 10)}.glb`);
  if (!existsSync(path)) {
    const doc = await io.read(made.path), scene = doc.getRoot().listScenes()[0]!, mesh = doc.getRoot().listMeshes()[0]!, source = scene.listChildren();
    for (let i = 0; i < stack; i++) {
      const a = i * 1.9, flat = doc.createNode(`tyre_${i}`).setMesh(mesh).setRotation([Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
      scene.addChild(doc.createNode(`turn_${i}`).addChild(flat).setRotation([0, Math.sin(a / 2), 0, Math.cos(a / 2)]).setTranslation([Math.sin(i * 2.3) * 0.02, i * 0.163, Math.cos(i * 2.3) * 0.02]));
    }
    source.forEach((n) => n.dispose());
    await doc.transform(flatten(), joinPrimitives(), prune(), unpartition());
    writeFileSync(path, await io.writeBinary(doc));
  }
  return { path, size: item.size, triangles: made.triangles * stack };
}

/** Puts the wrecks, the scenery scans and the props into the map. */
export async function furnish(b: Builder, map: Roadhouse): Promise<void> {
  const io = await createIo(), props = planProps(), paths = new Map<RoadhouseKey, string>();
  for (const key of new Set<RoadhouseKey>([...props.map((p) => p.item), ...SCENERY.map((s) => s[0]), 'coveredCar'])) paths.set(key, (await modelOf(io, key)).path);
  for (const w of map.wrecks) {
    const lean = w.lean ?? 0, half = w.yaw / 2;
    if (w.kind === 'covered') {
      await b.place(paths.get('coveredCar')!, 'NOCOL_Covered_Car', w.pos, w.yaw);
      continue;
    }
    // The kit stands models on their lowest corner; a car's is its wheels, or its sill where they are gone.
    const node = await b.place(await sculpted(io, w.kind), `NOCOL_Wreck_${w.kind}`, w.pos, w.yaw);
    node.setRotation([Math.sin(lean) * Math.cos(half), Math.sin(half) * Math.cos(lean), -Math.sin(lean) * Math.sin(half), Math.cos(half) * Math.cos(lean)]);
  }
  for (const [item, x, z, yaw, o] of SCENERY) await b.place(paths.get(item)!, `NOCOL_${ITEMS[item].name}`, [x, (o?.y ?? floorAt(x, z)) - (o ? 0 : 0.05), z], yaw);
  for (const p of props) await b.place(paths.get(p.item)!, `PROP_${ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  console.log(`  ${props.length} props of ${new Set(props.map((p) => p.item)).size} kinds`);
}
