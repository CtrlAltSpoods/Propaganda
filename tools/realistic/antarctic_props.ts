/**
 * Everything that stands about in the Antarctic station: which Poly Haven
 * scan each thing is (all CC0; docs/ASSETS.md lists the authors), the few that
 * are built here because no scan of them exists, and where each one goes.
 *
 * `size` is measured, not wished for, as in `hotel_props.ts`: the layout is
 * worked out from it without opening a model, and the bake stops if a model
 * no longer matches.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material, NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, prune, unpartition } from '@gltf-transform/functions';
import sharp from 'sharp';
import { dice, planStation, type Room, type Side, snowAt, type V3 } from './antarctic_shell.ts';
import { CACHE, texture, type TextureSet } from './fetch.ts';
import { HOTEL_ITEMS, type HotelItem, type ItemKey, prepare } from './hotel_props.ts';
import { Builder } from './kit.ts';

type Scan = (name: string, scan: string, tint: V3) => Promise<Material>;
/** Fetches one of the scans, cut down to so many triangles, to stand inside something built here. */
type Part = (item: Omit<HotelItem, 'name' | 'size'>) => Promise<string>;
type Made = (b: Builder, scan: Scan, part: Part) => Promise<void>;
export interface Item extends Omit<HotelItem, 'asset'> {
  asset?: string;
  /** Built here instead of scanned. */
  made?: Made;
  /** Scenery that people cannot walk through. */
  solid?: true;
}

/** Something the hotel already has, under a name that suits the station. */
const fromHotel = (key: ItemKey, name?: string): Item => ({ ...HOTEL_ITEMS[key], ...(name && { name }) });

const items = {
  // ---- built here
  redBunk: { made: bunk([0.55, 0.1, 0.07]), name: 'Red_Bunk_Bed', size: [2.08, 1.8, 0.98], texture: 512 },
  blueBunk: { made: bunk([0.1, 0.2, 0.42]), name: 'Blue_Bunk_Bed', size: [2.08, 1.8, 0.98], texture: 512 },
  greenBunk: { made: bunk([0.16, 0.3, 0.16]), name: 'Green_Bunk_Bed', size: [2.08, 1.8, 0.98], texture: 512 },
  sickBed: { made: sickBed, name: 'Sick_Bay_Bed', size: [2.11, 0.92, 0.92], texture: 512 },
  locker: { made: locker, name: 'Locker', size: [0.42, 1.86, 0.5], texture: 512 },
  labBench: { made: labBench, name: 'Lab_Bench', size: [2, 0.92, 0.75], texture: 512 },
  iceCore: { made: iceCore, name: 'Ice_Core', size: [0.95, 0.17, 0.22], texture: 512 },
  tent: { made: tent, name: 'Pyramid_Tent', size: [2.3, 2.37, 2.3], texture: 512 },
  sledge: { made: sledge(false), name: 'Sledge', size: [2.3, 0.34, 0.62], texture: 512 },
  loadedSledge: { made: sledge(true), name: 'Loaded_Sledge', size: [2.3, 0.84, 0.72], texture: 512 },
  flag: { made: flag, name: 'Route_Flag', size: [0.52, 1.72, 0.05], texture: 512 },
  // ---- living
  armchair: { asset: 'modern_arm_chair_01', name: 'Black_Armchair', size: [0.82, 1.02, 0.99], triangles: 4000, texture: 512 },
  loungeChair: { asset: 'mid_century_lounge_chair', name: 'Leather_Chair', size: [1.01, 1.17, 1.19], triangles: 5000, texture: 512 },
  messTable: { asset: 'painted_wooden_table', name: 'Mess_Table', size: [2.41, 0.96, 1.14], triangles: 3000, texture: 512 },
  bench: { asset: 'painted_wooden_bench', name: 'Boot_Bench', size: [1.17, 0.89, 0.5], triangles: 2500, texture: 512 },
  chair: { asset: 'plastic_monobloc_chair_01', name: 'Plastic_Chair', size: [0.64, 0.88, 0.63], triangles: 3500, texture: 512 },
  stool: { asset: 'metal_stool_02', name: 'Lab_Stool', size: [0.45, 0.46, 0.47], triangles: 2500, texture: 512 },
  television: { asset: 'television_02', name: 'Television', size: [0.4, 0.41, 0.35], triangles: 2500, texture: 512 },
  microwave: { asset: 'vintage_microwave', name: 'Microwave', size: [0.6, 0.3, 0.42], scale: 0.56, triangles: 2500, texture: 512 },
  boombox: { asset: 'boombox', name: 'Tape_Player', size: [0.72, 0.47, 0.19], triangles: 4000, texture: 512 },
  chess: { asset: 'chess_set', name: 'Chess_Set', size: [0.55, 0.11, 0.55], triangles: 7000, error: 0.02, texture: 512, lite: 3500 },
  football: { asset: 'football', name: 'Football', pick: /inflated/, size: [0.22, 0.22, 0.22], triangles: 1500, texture: 256 },
  pot: { asset: 'pot_enamel_01', name: 'Stew_Pot', size: [0.26, 0.18, 0.18], triangles: 2500, texture: 512 },
  tins: { asset: 'russian_food_cans_01', name: 'Food_Tins', scale: 2, size: [0.28, 0.18, 0.1], triangles: 4000, texture: 512 },
  boots: { asset: 'rubber_boots', name: 'Rubber_Boots', size: [0.89, 0.37, 0.27], triangles: 3000, texture: 512 },
  bag: { asset: 'trashbag', name: 'Rubbish_Bag', size: [0.53, 0.57, 0.46], triangles: 3000, texture: 512 },
  coffeeCart: { asset: 'CoffeeCart_01', name: 'Coffee_Cart', size: [2.17, 1.72, 1.07], triangles: 9000, texture: 1024 },
  smallTable: fromHotel('kitchenTable', 'Wooden_Table'),
  cabinet: fromHotel('kitchenCabinet', 'Kitchen_Cabinet'),
  stove: fromHotel('stove'),
  books: fromHotel('books', 'Row_Of_Books'),
  sofa: fromHotel('leatherSofa'),
  coffeeTable: fromHotel('coffeeTable'),
  // ---- shelves and cupboards
  bookcase: { made: bookcase, name: 'Bookcase', size: [1, 2.08, 0.26], texture: 512 },
  longShelf: { made: longShelf, name: 'Store_Shelves', size: [2.35, 2.31, 0.72], texture: 512, lite: 4200 },
  rack: { made: rack, name: 'Metal_Rack', size: [0.92, 1.9, 0.6], texture: 512, lite: 3000 },
  drawers: { made: drawers, name: 'Tall_Drawers', size: [1.14, 1.88, 0.49], texture: 512, lite: 2600 },
  // ---- laboratories
  desk: { asset: 'metal_office_desk', name: 'Metal_Desk', size: [2, 0.79, 0.95], triangles: 3000, texture: 512 },
  microscope: { asset: 'industrial_microscope', name: 'Microscope', size: [0.21, 0.46, 0.5], triangles: 5000, texture: 512 },
  laptop: { asset: 'classic_laptop', name: 'Old_Laptop', size: [0.38, 0.32, 0.29], scale: 0.59, triangles: 3000, texture: 512 },
  radio: { asset: 'vintage_radio_transceiver', name: 'Radio_Set', size: [0.56, 0.43, 0.41], triangles: 6000, texture: 512 },
  instrument: { asset: 'vintage_spacecraft_instrument', name: 'Instrument', size: [0.41, 0.27, 0.2], triangles: 4000, texture: 512 },
  board: { asset: 'standing_chalkboard_01', name: 'Chalkboard', size: [0.92, 1.51, 0.76], triangles: 1500, texture: 512 },
  rock: { asset: 'moon_rock_01', name: 'Rock_Sample', scale: 2, size: [0.42, 0.14, 0.22], triangles: 2000, texture: 512 },
  wheelchair: { asset: 'wheelchair_01', name: 'Wheelchair', size: [0.82, 1.1, 1.09], triangles: 9000, error: 0.01, texture: 512, lite: 5000 },
  // ---- workshop and stores
  lidBox: { asset: 'plastic_container', name: 'Storage_Box', size: [0.9, 0.43, 0.63], triangles: 3000, texture: 512 },
  blueBin: { asset: 'industrial_pastic_container', name: 'Blue_Bin', size: [0.46, 0.42, 0.63], triangles: 3500, texture: 512 },
  toolChest: { asset: 'metal_tool_chest', name: 'Tool_Chest', size: [0.69, 0.65, 0.41], triangles: 4000, texture: 512 },
  toolCart: { asset: 'tool_cart', name: 'Tool_Trolley', size: [1.27, 0.96, 0.75], triangles: 4500, texture: 512 },
  drill: { asset: 'drill_press_01', name: 'Drill_Press', size: [0.35, 0.9, 0.6], triangles: 5000, texture: 512 },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.57, 0.56], triangles: 6000, texture: 512 },
  compressor: { asset: 'old_military_compressor', name: 'Compressor', size: [0.6, 1.18, 1.67], triangles: 8000, texture: 512 },
  welder: { asset: 'portable_welding_cart', name: 'Welding_Cart', size: [0.84, 1.56, 0.66], triangles: 6000, texture: 512 },
  propane: { asset: 'propane_tank', name: 'Gas_Bottle', size: [0.34, 0.55, 0.34], triangles: 2500, texture: 512 },
  jerry: { asset: 'metal_jerrycan', name: 'Red_Jerrycan', size: [0.35, 0.46, 0.17], triangles: 2500, texture: 512 },
  tyre: { asset: 'old_tyre', name: 'Tyre', size: [0.6, 0.6, 0.17], triangles: 3000, texture: 512 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 4000, texture: 512 },
  cardboard: { asset: 'cardboard_box_01', name: 'Cardboard_Box', size: [0.39, 0.34, 0.52], triangles: 1500, texture: 512 },
  extinguisher: { asset: 'korean_fire_extinguisher_01', name: 'Fire_Extinguisher', size: [0.28, 0.66, 0.37], triangles: 3500, texture: 512 },
  // ---- outside
  redDrum: { asset: 'Barrel_01', name: 'Red_Fuel_Drum', size: [0.56, 0.88, 0.56], triangles: 2500, texture: 512 },
  blueDrum: { asset: 'barrel_03', name: 'Blue_Steel_Drum', size: [0.63, 0.93, 0.64], triangles: 2500, texture: 512 },
  longCrate: { asset: 'wooden_military_crate', name: 'Long_Crate', size: [1.24, 0.47, 0.52], triangles: 3000, texture: 512 },
  wideUtilityBox: { asset: 'utility_box_02', name: 'Control_Cabinet', size: [0.92, 1.12, 0.43], triangles: 2000, texture: 512 },
  // ---- scenery
  car: { asset: 'covered_car', name: 'Covered_Truck', scenery: true, solid: true, size: [1.79, 1.41, 4.38], triangles: 6000, texture: 1024, lite: 3000 },
  parka: { made: parka([1, 0.2, 0.03]), name: 'Parka', scenery: true, size: [0.66, 1.02, 0.25], texture: 512 },
  redParka: { made: parka([0.5, 0.04, 0.04]), name: 'Red_Parka', scenery: true, size: [0.66, 1.02, 0.25], texture: 512 },
  wallClock: fromHotel('wallClock'),
  dartboard: fromHotel('dartboard'),
  fuseBox: { asset: 'power_box_01', name: 'Fuse_Box', scenery: true, size: [0.46, 0.5, 0.4], triangles: 1500, texture: 256 },
  fireAlarm: { asset: 'fire_alarm', name: 'Fire_Alarm', scenery: true, size: [0.1, 0.14, 0.03], triangles: 600, texture: 256 },
} satisfies Record<string, Item>;

export type StationItem = keyof typeof items;
export const STATION_ITEMS: Record<StationItem, Item> = items;

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const item = Object.values(STATION_ITEMS).find((i) => i.name === name);
  if (!item || (item.made && !item.lite)) return Infinity;
  const longest = Math.max(...item.size);
  return item.lite ?? (item.scenery ? 700 : longest > 1.4 ? 2600 : longest > 0.7 ? 2000 : longest > 0.35 ? 1400 : 900);
}

// ------------------------------------------------------------ things built here

/** A soft shape: a box with every edge rounded over. */
function cushion(b: Builder, name: string, m: Material, min: V3, max: V3, round = 0.28, tile = 0.6, nu = 20, nv = 10): void {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const c = min.map((v, i) => (v + max[i]!) / 2), h = min.map((v, i) => (max[i]! - v) / 2);
  const p = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * Math.PI * 2, t = (j / nv - 0.5) * Math.PI;
      const d = [p(Math.cos(t), round) * p(Math.cos(a), round), p(Math.sin(t), round), p(Math.cos(t), round) * p(Math.sin(a), round)];
      const n = [p(Math.cos(t), 2 - round) * p(Math.cos(a), 2 - round) / h[0]!, p(Math.sin(t), 2 - round) / h[1]!, p(Math.cos(t), 2 - round) * p(Math.sin(a), 2 - round) / h[2]!];
      const l = Math.hypot(...n) || 1, q = d.map((v, k) => c[k]! + v * h[k]!);
      pos.push(...q);
      nor.push(...n.map((v) => v / l));
      uv.push(q[0]! / tile, (q[2]! + (Math.abs(n[1]! / l) > 0.5 ? 0 : q[1]!)) / tile);
      if (i < nu && j < nv) { const s = j * (nu + 1) + i; idx.push(s, s + nu + 1, s + 1, s + 1, s + nu + 1, s + nu + 2); }
    }
  }
  raw(b, name, m, pos, nor, uv, idx);
}

function raw(b: Builder, name: string, m: Material, pos: number[], nor: number[], uv: number[], idx: number[]): void {
  const buffer = b.doc.getRoot().listBuffers()[0]!;
  const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', a: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => b.doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  const prim = b.doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv))).setIndices(acc('SCALAR', new Uint16Array(idx))).setMaterial(m);
  b.scene.addChild(b.doc.createNode(name).setMesh(b.doc.createMesh(name).addPrimitive(prim)));
}

/** A round bar between two points. */
function bar(b: Builder, name: string, m: Material, p: V3, q: V3, r: number, sides = 10): void {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const d = q.map((v, k) => v - p[k]!), l = Math.hypot(...d), w = d.map((v) => v / l) as V3, pick: V3 = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (a: V3, c: V3): V3 => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  const u0 = cross(pick, w), ul = Math.hypot(...u0), u = u0.map((v) => v / ul) as V3, v = cross(w, u);
  for (const [k, e] of [p, q].entries()) {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2, n = [0, 1, 2].map((x) => Math.cos(a) * u[x]! + Math.sin(a) * v[x]!);
      pos.push(...n.map((x, y) => e[y]! + x * r));
      nor.push(...n);
      uv.push((i / sides) * 0.2, k * l);
      if (!k && i < sides) idx.push(i, i + 1, i + sides + 1, i + 1, i + sides + 2, i + sides + 1);
    }
  }
  for (const [e, s] of [[p, -1], [q, 1]] as const) {
    const at = pos.length / 3;
    pos.push(...e); nor.push(...w.map((x) => x * s)); uv.push(0, 0);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      pos.push(...[0, 1, 2].map((x) => e[x]! + r * (Math.cos(a) * u[x]! + Math.sin(a) * v[x]!)));
      nor.push(...w.map((x) => x * s)); uv.push(0.05 * Math.cos(a), 0.05 * Math.sin(a));
      if (i < sides) idx.push(...(s > 0 ? [at, at + 1 + i, at + 2 + i] : [at, at + 2 + i, at + 1 + i]));
    }
  }
  raw(b, name, m, pos, nor, uv, idx);
}

/** Two berths of plywood and pine, with a blanket of one colour. Long side along x. */
function bunk(blanket: V3): Made {
  return async (b, scan) => {
    const wood = await scan('timber', 'plywood', [0.95, 0.86, 0.74]), wool = await scan(`wool_${blanket.join('_')}`, 'polar_fleece', blanket), linen = await scan('linen', 'polar_fleece', [0.62, 0.78, 1]);
    const X = 1.04, Z = 0.49, H = 1.8;
    for (const x of [-X, X - 0.07]) for (const z of [-Z, Z - 0.07]) b.slab('bunk', [x, 0, z], [x + 0.07, H, z + 0.07], wood, 0.9, true);
    for (const y of [0.3, 1.18]) {
      for (const z of [-Z + 0.015, Z - 0.045]) b.slab('bunk', [-X + 0.07, y, z], [X - 0.07, y + 0.15, z + 0.03], wood, 0.9);
      for (const x of [-X + 0.015, X - 0.045]) b.slab('bunk', [x, y, -Z + 0.07], [x + 0.03, y + 0.15, Z - 0.07], wood, 0.9);
      b.slab('bunk', [-X + 0.045, y + 0.06, -Z + 0.045], [X - 0.045, y + 0.085, Z - 0.045], wood, 0.9);
      cushion(b, `mattress_${y}`, linen, [-X + 0.05, y + 0.08, -Z + 0.05], [X - 0.05, y + 0.24, Z - 0.05], 0.18);
      cushion(b, `blanket_${y}`, wool, [-X + 0.55, y + 0.12, -Z + 0.035], [X - 0.045, y + 0.275, Z - 0.035], 0.2, 0.5);
      cushion(b, `fold_${y}`, linen, [-X + 0.5, y + 0.2, -Z + 0.045], [-X + 0.72, y + 0.285, Z - 0.045], 0.35);
      cushion(b, `pillow_${y}`, linen, [-X + 0.09, y + 0.21, -Z + 0.13], [-X + 0.47, y + 0.34, Z - 0.13], 0.5);
    }
    // Head and foot boards, a rail along the upper berth, and a ladder at the foot.
    for (const x of [-X + 0.02, X - 0.045]) for (const y of [0.52, 1.44]) b.slab('bunk', [x, y, -Z + 0.07], [x + 0.025, y + 0.2, Z - 0.07], wood, 0.9);
    b.slab('bunk', [-X + 0.07, 1.55, Z - 0.05], [0.35, 1.65, Z - 0.025], wood, 0.9);
    b.slab('bunk', [0.28, 1.3, Z - 0.05], [0.35, 1.55, Z - 0.025], wood, 0.9, true);
    b.slab('bunk', [0.52, 0, Z - 0.028], [0.57, 1.7, Z], wood, 0.9, true);
    b.slab('bunk', [0.9, 0, Z - 0.028], [0.95, 1.7, Z], wood, 0.9, true);
    for (const y of [0.24, 0.56, 0.88, 1.12]) b.slab('bunk', [0.57, y, Z - 0.026], [0.9, y + 0.045, Z - 0.002], wood, 0.9);
  };
}

async function sickBed(b: Builder, scan: Scan): Promise<void> {
  const linen = await scan('linen', 'polar_fleece', [0.62, 0.78, 1]), wool = await scan('wool_sick', 'polar_fleece', [0.5, 0.68, 0.66]);
  const frame = b.plain('bed_frame', [0.62, 0.64, 0.64], { roughness: 0.35 }), wheel = b.plain('wheel', [0.03, 0.03, 0.03]);
  const X = 1, Z = 0.44;
  for (const x of [-X, X]) {
    const top = x < 0 ? 0.92 - 0.02 : 0.76;
    for (const z of [-Z, Z]) {
      bar(b, 'post', frame, [x, 0.12, z], [x, top, z], 0.02);
      bar(b, 'wheel', wheel, [x - 0.012, 0.055, z - 0.015], [x - 0.012, 0.055, z + 0.015], 0.055, 14);
      b.slab('bed', [x - 0.012, 0.05, z - 0.02], [x + 0.012, 0.13, z + 0.02], frame);
    }
    for (const y of [0.42, top]) bar(b, 'rail', frame, [x, y, -Z], [x, y, Z], 0.018);
    for (const z of [-0.22, 0, 0.22]) bar(b, 'rail', frame, [x, 0.42, z], [x, top, z], 0.009, 6);
  }
  for (const z of [-Z, Z]) b.slab('bed', [-X, 0.4, z - 0.015], [X, 0.45, z + 0.015], frame);
  b.slab('bed', [-X + 0.02, 0.43, -Z + 0.02], [X - 0.02, 0.45, Z - 0.02], frame);
  cushion(b, 'mattress', linen, [-X + 0.03, 0.45, -Z + 0.01], [X - 0.03, 0.6, Z - 0.01], 0.18);
  cushion(b, 'blanket', wool, [-X + 0.6, 0.48, -Z - 0.005], [X - 0.03, 0.635, Z + 0.005], 0.2, 0.5);
  cushion(b, 'pillow', linen, [-X + 0.08, 0.57, -0.3], [-X + 0.48, 0.71, 0.3], 0.5);
}

async function locker(b: Builder): Promise<void> {
  const body = b.plain('locker_grey', [0.24, 0.3, 0.29], { roughness: 0.45 }), dark = b.plain('locker_gap', [0.02, 0.02, 0.02]), metal = b.plain('locker_metal', [0.6, 0.6, 0.58], { roughness: 0.3 });
  const X = 0.21, Z = 0.25, H = 1.86;
  b.slab('locker', [-X, 0.06, -Z], [X, H, Z - 0.03], body);
  b.slab('locker', [-X + 0.03, 0, -Z + 0.03], [X - 0.03, 0.06, Z - 0.05], dark);
  b.slab('locker', [-X + 0.012, 0.075, Z - 0.032], [X - 0.012, H - 0.015, Z - 0.026], dark);
  b.slab('locker', [-X + 0.018, 0.081, Z - 0.03], [X - 0.018, H - 0.021, Z - 0.01], body);
  for (const y of [0.2, 1.55]) for (let i = 0; i < 6; i++) b.slab('locker', [-0.09, y + i * 0.03, Z - 0.0105], [0.09, y + i * 0.03 + 0.009, Z - 0.0085], dark);
  b.slab('locker', [0.11, 0.98, Z - 0.01], [0.145, 1.13, Z], metal);
  b.slab('locker', [-0.06, 1.42, Z - 0.01], [0.06, 1.47, Z - 0.006], metal);
  for (const y of [0.3, 1.6]) b.slab('locker', [-X + 0.004, y, Z - 0.03], [-X + 0.018, y + 0.09, Z - 0.012], metal);
}

async function labBench(b: Builder): Promise<void> {
  const body = b.plain('bench_white', [0.66, 0.67, 0.64], { roughness: 0.4 }), top = b.plain('bench_top', [0.05, 0.055, 0.06], { roughness: 0.25 });
  const gap = b.plain('bench_gap', [0.05, 0.05, 0.05]), metal = b.plain('bench_metal', [0.6, 0.6, 0.6], { roughness: 0.3 });
  const X = 1, Z = 0.375;
  b.slab('bench', [-X, 0.885, -Z], [X, 0.92, Z], top);
  for (const [x0, x1] of [[-0.97, -0.33], [0.33, 0.97]] as const) {
    b.slab('bench', [x0, 0.09, -Z + 0.03], [x1, 0.885, Z - 0.06], body);
    b.slab('bench', [x0 + 0.03, 0, -Z + 0.06], [x1 - 0.03, 0.09, Z - 0.1], gap);
    b.slab('bench', [x0 + 0.004, 0.1, Z - 0.062], [x1 - 0.004, 0.875, Z - 0.056], gap);
    for (const [y0, y1] of [[0.105, 0.36], [0.37, 0.62], [0.63, 0.87]] as const) {
      b.slab('bench', [x0 + 0.01, y0, Z - 0.058], [x1 - 0.01, y1, Z - 0.036], body);
      const m = (x0 + x1) / 2, y = y1 - 0.06;
      b.slab('bench', [m - 0.08, y, Z - 0.02], [m + 0.08, y + 0.012, Z - 0.01], metal);
      for (const x of [m - 0.075, m + 0.065]) b.slab('bench', [x, y, Z - 0.038], [x + 0.01, y + 0.012, Z - 0.012], metal);
    }
  }
  b.slab('bench', [-0.33, 0.75, -Z + 0.04], [0.33, 0.885, -Z + 0.07], body);
}

const JERRY = { asset: 'metal_jerrycan_green', triangles: 700, texture: 256 } as const, CARTON = { asset: 'cardboard_box_01', triangles: 500, texture: 512 } as const;
const TOOLBOX = { asset: 'metal_toolbox', triangles: 800, texture: 256 } as const, FIRST_AID = { asset: 'medical_box', triangles: 900, texture: 512 } as const;
const TINS = { asset: 'russian_food_cans_01', triangles: 900, texture: 512 } as const;

/** Long steel shelves with stores on them. */
async function longShelf(b: Builder, _: Scan, part: Part): Promise<void> {
  await b.place(await part({ asset: 'steel_frame_shelves_03', triangles: 3000, texture: 512 }), 'shelf', [0, 0, 0]);
  const box = await part({ asset: 'plastic_container', triangles: 900, texture: 512 }), carton = await part(CARTON), tools = await part(TOOLBOX), aid = await part(FIRST_AID), can = await part(JERRY), tins = await part(TINS);
  const bin = await part({ asset: 'industrial_pastic_container', triangles: 1000, texture: 512 });
  for (const [path, x, y, z, yaw, s] of [
    [box, -0.62, 0.67, 0, 0, 0.75], [carton, 0.2, 0.67, 0, 0.1, 1], [carton, 0.66, 0.67, -0.02, -0.06, 0.95], [tins, 0.99, 0.67, 0.12, 0.4, 1.8],
    [bin, 0.16, 1.095, 0, 0, 0.75], [tools, 0.62, 1.095, 0.05, 0.1, 1], [tins, 0.98, 1.095, 0.05, 1.2, 2],
    [carton, -0.92, 1.335, 0, 0.05, 0.95], [carton, -0.46, 1.335, 0.02, -0.12, 0.85], [aid, 0.25, 1.775, 0.05, 0.08, 1], [can, 0.75, 1.775, 0, 0.5, 0.95],
  ] as const) await b.place(path, 'stores', [x, y, z], yaw, s);
}

async function rack(b: Builder, _: Scan, part: Part): Promise<void> {
  await b.place(await part({ asset: 'worn_metal_rack', triangles: 1500, texture: 512 }), 'rack', [0, 0, 0]);
  const carton = await part(CARTON), tools = await part(TOOLBOX), aid = await part(FIRST_AID), can = await part(JERRY), tins = await part(TINS);
  for (const [path, x, y, z, yaw, s] of [
    [can, -0.27, 0.44, 0.02, 1.4, 0.85], [can, -0.03, 0.44, 0, 1.5, 0.85], [tins, 0.26, 0.44, 0.08, 0.3, 2], [carton, -0.2, 0.925, 0, 0.05, 1], [tins, 0.22, 0.925, 0.05, 0.8, 1.8], [tools, -0.18, 1.425, 0.02, 0.12, 0.95], [aid, 0.18, 1.425, 0.02, 1.5, 0.7],
  ] as const) await b.place(path, 'stores', [x, y, z], yaw, s);
}

/** A row of books standing on a shelf, some of it missing. */
function rowOfBooks(b: Builder, rnd: () => number, x0: number, x1: number, y: number, front: number, tallest: number, deep: number): void {
  const colours: V3[] = [[0.28, 0.06, 0.05], [0.07, 0.15, 0.1], [0.06, 0.09, 0.19], [0.3, 0.22, 0.12], [0.5, 0.48, 0.42], [0.05, 0.05, 0.055], [0.42, 0.2, 0.05]];
  for (let x = x0 + rnd() * 0.05; x < x1 - 0.05;) {
    const i = Math.floor(rnd() * colours.length), w = 0.018 + rnd() * 0.034, h = tallest * (0.68 + rnd() * 0.32), d = deep * (0.8 + rnd() * 0.2);
    if (rnd() < 0.07) { x += 0.08 + rnd() * 0.12; continue; }
    if (x + w > x1) break;
    b.slab('books', [x, y, front - d], [x + w, y + h, front], b.plain(`book_${i}`, colours[i]!, { roughness: 0.75 }));
    if (rnd() < 0.6) b.slab('books', [x + 0.003, y + h * 0.68, front], [x + w - 0.003, y + h * 0.8, front + 0.001], b.plain('book_label', [0.62, 0.56, 0.4], { roughness: 0.7 }));
    x += w + 0.0015;
  }
}

async function bookcase(b: Builder, _: Scan, part: Part): Promise<void> {
  await b.place(await part({ asset: 'Shelf_01', triangles: 1500, texture: 512 }), 'case', [0, 0, 0]);
  const rnd = dice(41);
  for (const y of [0.145, 0.385, 0.665, 0.945, 1.225, 1.505, 1.785]) rowOfBooks(b, rnd, -0.42, y === 0.945 ? 0.1 : 0.42, y, 0.085, y < 0.2 ? 0.2 : 0.235, 0.15);
}

async function drawers(b: Builder, _: Scan, part: Part): Promise<void> {
  await b.place(await part({ asset: 'drawer_cabinet', triangles: 2000, texture: 512 }), 'case', [0, 0, 0]);
  const rnd = dice(17);
  rowOfBooks(b, rnd, -0.5, 0.05, 1.15, 0.12, 0.27, 0.22);
  rowOfBooks(b, rnd, -0.1, 0.52, 1.465, 0.12, 0.26, 0.22);
  await b.place(await part(FIRST_AID), 'stores', [0.3, 1.15, 0], 0.06, 0.75);
  await b.place(await part(TOOLBOX), 'stores', [-0.34, 1.465, 0], 0.1, 0.85);
}

async function iceCore(b: Builder): Promise<void> {
  const tray = b.plain('core_tray', [0.55, 0.57, 0.58], { roughness: 0.35 }), ice = b.plain('core_ice', [0.62, 0.8, 0.9], { roughness: 0.1 }), snow = b.plain('core_firn', [0.86, 0.9, 0.93], { roughness: 0.6 });
  const tag = b.plain('core_tag', [0.8, 0.32, 0.04]);
  b.slab('core', [-0.475, 0, -0.11], [0.475, 0.012, 0.11], tray);
  for (const z of [-0.11, 0.1]) b.slab('core', [-0.475, 0.012, z], [0.475, 0.08, z + 0.01], tray);
  for (const x of [-0.475, 0.465]) b.slab('core', [x, 0.012, -0.1], [x + 0.01, 0.08, 0.1], tray);
  const y = 0.097, r = 0.073;
  bar(b, 'ice', ice, [-0.45, y, 0], [-0.1, y, 0], r, 20);
  bar(b, 'ice', snow, [-0.097, y, 0.002], [0.17, y, 0.002], r, 20);
  bar(b, 'ice', ice, [0.175, y, -0.002], [0.44, y, -0.002], r, 20);
  b.slab('core', [0.3, 0.03, 0.11], [0.4, 0.07, 0.111], tag);
}

/** The four-sided tent polar parties have always used, with snow on its skirt. */
async function tent(b: Builder, scan: Scan): Promise<void> {
  const cloth = await scan('tent_cloth', 'polar_fleece', [1, 0.24, 0.03]), snow = await scan('snow', 'snow_02', [1, 1, 1]), dark = b.plain('tent_dark', [0.06, 0.03, 0.015]), pole = b.plain('tent_pole', [0.5, 0.42, 0.3]);
  const R = 1.02, r = 0.1, H = 2.16;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const N = 10, M = 10;
  // Each side sags a little between its poles.
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a), at = pos.length / 3;
    const p = (i: number, j: number): V3 => {
      const u = (i / N) * 2 - 1, t = j / M, half = R + (r - R) * t, sag = 0.07 * (1 - u * u) * Math.sin(Math.PI * Math.min(1, t * 1.05)), x = u * half, z = half - sag;
      return [x * c + z * n, 0.02 + H * t, -x * n + z * c];
    };
    for (let j = 0; j <= M; j++) {
      for (let i = 0; i <= N; i++) {
        const q = p(i, j), e = 0.02, dx = p(i + e, j).map((v, k) => v - p(i - e, j)[k]!) as V3, dy = p(i, j + e).map((v, k) => v - p(i, j - e)[k]!) as V3;
        const m = [dx[1] * dy[2] - dx[2] * dy[1], dx[2] * dy[0] - dx[0] * dy[2], dx[0] * dy[1] - dx[1] * dy[0]], l = Math.hypot(...m);
        pos.push(...q); nor.push(...m.map((v) => v / l)); uv.push(((i / N) * 2 * (R + (r - R) * (j / M))) / 0.7, (-j / M) * H / 0.7);
        if (i < N && j < M) { const k = at + j * (N + 1) + i; idx.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
      }
    }
  }
  raw(b, 'cloth', cloth, pos, nor, uv, idx);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) bar(b, 'pole', pole, [x * (R + 0.005), 0, z * (R + 0.005)], [x * (r - 0.03), 2.3, z * (r - 0.03)], 0.02, 8);
  b.slab('tent', [-r, H + 0.01, -r], [r, H + 0.03, r], cloth);
  // The way in: a round sleeve, tied shut.
  const zAt = (y: number) => R + (r - R) * (y / H);
  bar(b, 'sleeve', cloth, [0, 0.62, zAt(0.62) - 0.12], [0, 0.6, zAt(0.62) + 0.06], 0.36, 22);
  bar(b, 'sleeve', dark, [0, 0.6, zAt(0.62) + 0.05], [0, 0.6, zAt(0.62) + 0.07], 0.05, 12);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; bar(b, 'pleat', dark, [0.06 * Math.cos(a), 0.6 + 0.06 * Math.sin(a), zAt(0.62) + 0.062], [0.33 * Math.cos(a), 0.6 + 0.33 * Math.sin(a), zAt(0.62) + 0.062], 0.006, 5); }
  // The skirt is held down with shovelled snow.
  for (const [x0, x1, z0, z1] of [[-1.15, 1.15, 0.86, 1.15], [-1.15, 1.15, -1.15, -0.86], [0.86, 1.15, -1.1, 1.1], [-1.15, -0.86, -1.1, 1.1]] as const) cushion(b, 'skirt', snow, [x0, -0.06, z0], [x1, 0.17, z1], 0.55, 2, 24, 8);
}

/** A timber sledge with bent runners; long side along x. */
function sledge(loaded: boolean): Made {
  return async (b, scan) => {
    const wood = await scan('timber', 'plywood', [0.95, 0.86, 0.74]), steel = b.plain('runner', [0.4, 0.41, 0.42], { roughness: 0.35 }), cord = b.plain('cord', [0.42, 0.34, 0.2]);
    const L = 1.15, Z = 0.28;
    for (const z of [-Z, Z]) {
      b.slab('sledge', [-L + 0.02, 0, z - 0.025], [L - 0.32, 0.012, z + 0.025], steel);
      b.slab('sledge', [-L + 0.02, 0.012, z - 0.022], [L - 0.32, 0.04, z + 0.022], wood, 0.9);
      // The front of the runner bends up to meet the top rail.
      let x = L - 0.32, y = 0;
      for (const [dx, dy] of [[0.12, 0.02], [0.1, 0.06], [0.07, 0.1], [0.03, 0.14]] as const) { bar(b, 'bend', wood, [x, y + 0.02, z], [x + dx, Math.min(0.32, y + dy + 0.02), z], 0.02, 8); x += dx; y += dy; }
      b.slab('sledge', [-L, 0.26, z - 0.02], [L - 0.06, 0.295, z + 0.02], wood, 0.9);
      for (const px of [-0.95, -0.45, 0.05, 0.55]) {
        b.slab('sledge', [px - 0.02, 0.04, z - 0.018], [px + 0.02, 0.26, z + 0.018], wood, 0.9, true);
        cushion(b, 'lashing', cord, [px - 0.03, 0.225, z - 0.03], [px + 0.03, 0.305, z + 0.03], 0.5, 1, 8, 5);
      }
    }
    for (const px of [-0.95, -0.45, 0.05, 0.55]) b.slab('sledge', [px - 0.018, 0.17, -Z], [px + 0.018, 0.2, Z], wood, 0.9);
    for (let i = 0; i < 7; i++) b.slab('sledge', [-L, 0.297, -0.29 + i * 0.087], [L - 0.1, 0.312, -0.29 + i * 0.087 + 0.055], wood, 0.9);
    if (!loaded) return;
    const tarp = await scan('sledge_tarp', 'polar_fleece', [0.13, 0.24, 0.12]);
    cushion(b, 'load', tarp, [-1.06, 0.31, -0.35], [0.2, 0.84, 0.35], 0.34, 0.5, 26, 14);
    cushion(b, 'load', tarp, [0.12, 0.31, -0.33], [0.92, 0.68, 0.33], 0.4, 0.5, 26, 14);
    for (const x of [-0.8, -0.35, 0.02]) for (const [p, q] of [[[x, 0.3, 0.36], [x, 0.76, 0.34]], [[x, 0.76, 0.34], [x + 0.06, 0.842, 0.2]], [[x + 0.06, 0.842, 0.2], [x + 0.1, 0.842, -0.2]], [[x + 0.1, 0.842, -0.2], [x + 0.12, 0.76, -0.34]], [[x + 0.12, 0.76, -0.34], [x + 0.12, 0.3, -0.36]]] as [V3, V3][]) bar(b, 'cord', cord, p.map((v, k) => (k === 1 ? Math.min(v, 0.832) : v)) as V3, q.map((v, k) => (k === 1 ? Math.min(v, 0.832) : v)) as V3, 0.008, 6);
  };
}

/** A heavy coat on a peg, hood up. */
function parka(colour: V3): Made {
  return async (b, scan) => {
    const cloth = await scan(`parka_${colour.join('_')}`, 'polar_fleece', colour), fur = await scan('parka_fur', 'polar_fleece', [0.5, 0.42, 0.34]), dark = b.plain('parka_dark', [0.03, 0.03, 0.035], { roughness: 0.6 }), tape = b.plain('parka_tape', [0.62, 0.62, 0.58], { roughness: 0.35 });
    cushion(b, 'body', cloth, [-0.24, 0, -0.1], [0.24, 0.78, 0.1], 0.42, 0.4, 24, 14);
    for (const s of [-1, 1]) {
      bar(b, 'sleeve', cloth, [s * 0.2, 0.71, 0], [s * 0.255, 0.16, 0.03], 0.072, 12);
      bar(b, 'cuff', dark, [s * 0.255, 0.17, 0.03], [s * 0.26, 0.13, 0.032], 0.066, 12);
      cushion(b, 'pocket', cloth, [s * 0.125 - 0.075, 0.18, 0.06], [s * 0.125 + 0.075, 0.36, 0.115], 0.35, 0.4, 12, 6);
    }
    cushion(b, 'hood', cloth, [-0.15, 0.7, -0.11], [0.15, 1.02, 0.08], 0.7, 0.4, 20, 10);
    cushion(b, 'trim', fur, [-0.135, 0.73, 0.0], [0.135, 0.98, 0.12], 0.75, 0.2, 18, 8);
    cushion(b, 'inside', dark, [-0.09, 0.765, 0.06], [0.09, 0.94, 0.14], 0.85, 1, 14, 6);
    b.slab('coat', [-0.012, 0.03, 0.098], [0.012, 0.72, 0.106], dark);
    b.slab('coat', [-0.2, 0.44, 0.0985], [0.2, 0.475, 0.1015], tape);
  };
}

async function flag(b: Builder, scan: Scan): Promise<void> {
  const cane = b.plain('cane', [0.42, 0.3, 0.14]), cloth = await scan('tent_cloth', 'polar_fleece', [1, 0.24, 0.03]);
  bar(b, 'cane', cane, [-0.25, 0, 0], [-0.25, 1.72, 0], 0.011, 7);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], N = 12;
  for (const side of [1, -1]) {
    const at = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = -0.25 + 0.51 * t, z = 0.022 * Math.sin(t * 9) * Math.sqrt(t), dz = 0.022 * 9 * Math.cos(t * 9) / 0.51 * Math.sqrt(t), h = 0.17 * (1 - 0.35 * t), l = Math.hypot(1, dz);
      for (const y of [1.53 - h - 0.03 * t, 1.53 + h - 0.03 * t]) { pos.push(x, y, z + side * 0.001); nor.push((-dz / l) * side, 0, side / l); uv.push(x / 0.5, y / 0.5); }
      if (i < N) { const k = at + i * 2; idx.push(...(side > 0 ? [k, k + 2, k + 3, k, k + 3, k + 1] : [k, k + 3, k + 2, k, k + 1, k + 3])); }
    }
  }
  raw(b, 'cloth', cloth, pos, nor, uv, idx);
}

/** The snow scan with its dark cracks and twigs painted out: the shape of the snow is kept, the dirt is not. */
export async function cleanSnow(): Promise<TextureSet> {
  const set = await texture('snow_02'), dir = join(CACHE, 'antarctic'), color = join(dir, 'snow_02_clean2.jpg');
  if (!existsSync(color)) {
    const { data, info } = await sharp(set.color).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const mean = [0, 1, 2].map((k) => { let n = 0; for (let i = k; i < data.length; i += info.channels) n += data[i]!; return n / (data.length / info.channels); });
    for (let i = 0; i < data.length; i += info.channels) {
      for (let k = 0; k < 3; k++) {
        const off = data[i + k]! - mean[k]!, white = [222, 227, 234][k]!;
        data[i + k] = Math.max(0, Math.min(255, white + (off < 0 ? Math.max(-9, off * 0.14) : off * 0.6)));
      }
    }
    mkdirSync(dir, { recursive: true });
    await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).jpeg({ quality: 93 }).toFile(color);
  }
  return { ...set, color };
}

const HERE = fileURLToPath(import.meta.url);

/** Builds one of the things above and keeps it beside the prepared scans. */
async function make(io: NodeIO, key: string, item: Item): Promise<string> {
  // Anything changed in this file may have changed them all; they take a moment each.
  const hash = createHash('sha256').update(readFileSync(HERE)).digest('hex').slice(0, 10), dir = join(CACHE, 'antarctic'), path = join(dir, `${key}-${hash}.glb`);
  if (existsSync(path)) return path;
  const b = new Builder(io, key);
  await item.made!(b, async (name, scan, tint) => b.surface(name, scan === 'snow_02' ? await cleanSnow() : await texture(scan), { tint }),
    async (thing) => (await prepare(io, `part_${thing.asset}`, false, { ...thing, name: key, size: [0, 0, 0] })).path);
  await b.finish();
  // One mesh for each material, or every cushion and bar would be drawn by itself.
  await b.doc.transform(flatten(), dedup(), joinPrimitives(), prune(), unpartition());
  mkdirSync(dir, { recursive: true });
  writeFileSync(path, await io.writeBinary(b.doc));
  return path;
}

// ------------------------------------------------------------ where everything goes

export interface Placement {
  item: StationItem;
  room: string;
  /** The middle of its foot. */
  pos: V3;
  yaw: number;
  optional?: boolean;
  /** What it stands on, if not the floor. */
  on?: Placement;
}

/** The floor it covers: middle, half sizes, turn, and how high it reaches. */
export function foot(p: Placement): { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number } {
  const [w, h, d] = STATION_ITEMS[p.item].size;
  return { x: p.pos[0], z: p.pos[2], hx: w / 2, hz: d / 2, yaw: p.yaw, y0: p.pos[1], y1: p.pos[1] + h };
}

const FACING: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };
const { PI } = Math;

export function planThings(rooms: readonly Room[]): Placement[] {
  const out: Placement[] = [];
  const room = (id: string) => { const r = rooms.find((v) => v.id === id); if (!r) throw new Error(`No room called ${id}`); return r; };
  const add = (p: Placement): Placement => { out.push(p); return p; };
  interface More { gap?: number; turn?: number; opt?: boolean; up?: number }
  /** Backed against a wall, `at` along it. */
  const wall = (id: string, side: Side, at: number, item: StationItem, o: More = {}): Placement => {
    const r = room(id), [, , d] = STATION_ITEMS[item].size, off = d / 2 + (o.gap ?? 0.03);
    const x = side === 'w' ? r.min[0] + off : side === 'e' ? r.max[0] - off : at, z = side === 'n' ? r.min[2] + off : side === 's' ? r.max[2] - off : at;
    return add({ item, room: id, pos: [x, r.min[1] + (o.up ?? 0), z], yaw: FACING[side] + (o.turn ?? 0), ...(o.opt && { optional: true }) });
  };
  const free = (id: string, x: number, z: number, item: StationItem, yaw = 0, o: More = {}): Placement =>
    add({ item, room: id, pos: [x, room(id).kind === 'yard' ? snowAt(x, z) - 0.02 : room(id).min[1] + (o.up ?? 0), z], yaw, ...(o.opt && { optional: true }) });
  /** Standing on something: `dx` along its width and `dz` towards its front. */
  const on = (p: Placement, item: StationItem, dx = 0, dz = 0, turn = 0, o: More = {}): Placement => {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    return add({ item, room: p.room, pos: [p.pos[0] + dx * c + dz * s, p.pos[1] + STATION_ITEMS[p.item].size[1], p.pos[2] - dx * s + dz * c], yaw: p.yaw + turn, on: p, ...(o.opt && { optional: true }) });
  };
  const opt = { opt: true };

  // ---- bunk rooms
  wall('bunk_a', 'w', -3.66, 'blueBunk');
  wall('bunk_a', 'n', -16.24, 'redBunk');
  for (const x of [-20.5, -20.06]) wall('bunk_a', 's', x, 'locker', { opt: x > -20.1 });
  wall('bunk_b', 'n', -13.96, 'greenBunk');
  wall('bunk_b', 'e', -3.66, 'blueBunk');
  wall('bunk_b', 's', -9.76, 'locker');
  wall('bunk_b', 's', -13.5, 'football', { gap: 0.1, turn: 0.7, opt: true });
  wall('bunk_c', 'w', -3.66, 'redBunk');
  wall('bunk_c', 'e', -3.66, 'greenBunk');
  wall('bunk_c', 's', -9.1, 'locker');
  const night = wall('bunk_c', 'n', -6.6, 'smallTable', { gap: 0.12 });
  on(night, 'boombox', -0.05, -0.1);

  // ---- corridor, walkway and boot room
  wall('corridor', 'n', -14.9, 'extinguisher');
  wall('corridor', 's', -12.4, 'cardboard', { turn: 0.06 });
  wall('corridor', 'n', -3.6, 'bag', { opt: true, gap: 0.08, turn: 0.2 });
  wall('walkway', 'n', 4.65, 'cardboard', { turn: -0.08 });
  wall('boots', 'n', -2.4, 'bench');
  wall('boots', 'w', -1.95, 'rack');
  wall('boots', 'w', -3.6, 'boots', { gap: 0.05 });
  wall('boots', 'e', -2.4, 'boots', { gap: 0.05 });
  free('boots', -0.9, -3.75, 'boots', 0.3, opt);

  // ---- galley
  on(wall('galley', 's', -20.1, 'cabinet'), 'tins', 0.1, 0);
  on(wall('galley', 's', -19.2, 'stove'), 'pot', 0, -0.05);
  on(wall('galley', 's', -18.3, 'smallTable'), 'microwave', -0.15, 0);
  wall('galley', 's', -17.05, 'cabinet');
  wall('galley', 'n', -19.35, 'coffeeCart');
  wall('galley', 'w', 3.2, 'rack');
  wall('galley', 'e', 1.5, 'cardboard');
  wall('galley', 'e', 2.2, 'bag', opt);

  // ---- mess
  const long = free('mess', -12.6, 2.2, 'messTable');
  on(long, 'tins', 0.4, -0.05, 0.2, opt);
  for (const x of [-13.1, -12.2]) free('mess', x, 1.24, 'chair', 0.05);
  free('mess', -12.1, 3.16, 'chair', PI - 0.05);
  const near = free('mess', -7.8, 4, 'messTable');
  on(near, 'pot', 0.1, 0, 0.6);
  free('mess', -8.3, 3.04, 'chair', -0.08);
  free('mess', -7.3, 3.04, 'chair', 0.05, opt);
  wall('mess', 'n', -10.6, 'longShelf');
  on(wall('mess', 's', -12.2, 'cabinet'), 'radio', 0, 0);
  wall('mess', 'e', 1.35, 'extinguisher');

  // ---- lounge
  wall('lounge', 's', -3.5, 'sofa', { gap: 0.12 });
  on(free('lounge', -3.5, 3.45, 'coffeeTable'), 'chess', 0.15, 0, 0.2);
  free('lounge', -1.75, 3.6, 'loungeChair', -PI / 2 + 0.2);
  free('lounge', -3.3, 2.2, 'armchair', 0.15);
  on(wall('lounge', 'e', 2.6, 'longCrate'), 'television', 0, 0, 0.1);
  free('lounge', 0.8, 3.7, 'armchair', PI / 2 + 0.25);
  wall('lounge', 'n', -4.6, 'bookcase');
  wall('lounge', 'n', -2.4, 'drawers');

  // ---- wet laboratory
  const isle = free('lab', 13.6, 0.7, 'labBench', -PI / 2), back = free('lab', 14.37, 0.7, 'labBench', PI / 2);
  on(isle, 'microscope', -0.5, 0);
  on(back, 'laptop', 0.35, 0.05, -0.2);
  free('lab', 12.85, 0.4, 'stool', 0.4);
  free('lab', 15.1, 1.1, 'stool', 1.1, opt);
  const south = wall('lab', 's', 14.6, 'labBench');
  const west = wall('lab', 's', 10.35, 'labBench');
  on(west, 'rock', 0.45, 0, 0.2, opt);
  on(west, 'iceCore', -0.35, 0);
  wall('lab', 'w', 2.1, 'drawers');
  wall('lab', 'n', 13.7, 'longShelf');
  wall('lab', 'n', 15.45, 'board', { gap: 0.02 });
  wall('lab', 'w', -2.2, 'blueBin', opt);

  // ---- instrument room
  const eastDesk = wall('office', 'e', -1.24, 'desk');
  on(eastDesk, 'laptop', 0.3, 0.05, 0.1);
  on(eastDesk, 'instrument', -0.5, -0.1);
  wall('office', 's', 18.6, 'longShelf');
  wall('office', 's', 20.6, 'drawers');

  // ---- radio room
  const set = wall('radio', 's', 19.2, 'desk');
  on(set, 'radio', -0.3, -0.05);
  free('radio', 19.3, 3.38, 'chair', 0.1);
  wall('radio', 'n', 19.2, 'bookcase');
  free('radio', 21.6, 3.9, 'stool', 0.3, opt);

  // ---- ice core store
  wall('cores', 'n', 10.5, 'longShelf');
  const cold = wall('cores', 'w', -4.6, 'labBench');
  on(cold, 'iceCore', -0.45, 0);
  on(cold, 'iceCore', 0.55, 0, 0.05);
  wall('cores', 'n', 14.2, 'lidBox');
  wall('cores', 'e', -6.5, 'rack');

  // ---- library
  for (const x of [17.2, 21.4]) wall('library', 's', x, 'bookcase');
  const reading = free('library', 21.5, -5.7, 'smallTable');
  on(reading, 'books', -0.3, 0);
  free('library', 21.7, -4.92, 'chair', PI - 0.1);
  wall('library', 'e', -6.95, 'loungeChair', { gap: 0.2, turn: 0.35 });
  const study = wall('library', 'n', 17.4, 'desk');
  on(study, 'books', -0.6, 0);

  // ---- tool store and garage
  wall('tools', 'w', 12.4, 'toolCart');
  wall('tools', 'w', 14.7, 'longShelf');
  wall('tools', 's', -21.9, 'handTruck');
  wall('tools', 's', -20.6, 'welder');
  wall('tools', 'e', 12, 'toolChest');
  free('tools', -18.99, 14.2, 'compressor', 0);
  wall('tools', 'e', 15.6, 'propane');
  wall('garage', 'w', 13.2, 'desk');
  wall('garage', 'w', 14.7, 'drill');
  free('garage', -13.6, 15.4, 'car', 0);
  for (const z of [12.1, 12.8]) wall('garage', 'e', z, 'tyre', { gap: 0.02, opt: z > 12.5 });
  wall('garage', 'e', 13.8, 'generator');
  wall('garage', 's', -16.4, 'longShelf');
  wall('garage', 's', -14.6, 'redDrum');
  wall('garage', 's', -13.2, 'jerry');
  wall('garage', 's', -11.2, 'lidBox');
  wall('garage', 'n', -17.8, 'propane');

  // ---- sick bay
  wall('medical', 'w', 16.6, 'sickBed', { gap: 0.12 });
  wall('medical', 'w', 14.42, 'sickBed', { gap: 0.12 });
  wall('medical', 's', 1.6, 'wheelchair');
  const doctor = wall('medical', 'n', 1.7, 'desk');
  free('medical', 1.6, 13.62, 'chair', PI);
  wall('medical', 'e', 14.2, 'drawers');

  // ---- generator shed
  free('plant', 14.3, 14.6, 'generator', 0);
  free('plant', 14.3, 15.7, 'generator', 0);
  wall('plant', 's', 12.3, 'wideUtilityBox');
  for (const z of [13.4, 14.1]) wall('plant', 'e', z, 'redDrum');
  free('plant', 10.6, 13, 'compressor', 0);
  wall('plant', 'n', 12.3, 'jerry');

  // ---- weather hut
  const watch = wall('weather', 'n', 17.3, 'desk', { gap: 0.12 });
  on(watch, 'instrument', 0.45, 0);
  free('weather', 17.2, -17.8, 'chair', PI + 0.1);
  on(wall('weather', 'n', 14.9, 'smallTable'), 'radio', 0, 0, 0.1);
  wall('weather', 'w', -15.5, 'drawers');

  // ---- containers
  wall('box_food', 'n', -15.9, 'longShelf');
  wall('box_food', 'n', -13.6, 'longCrate');
  wall('box_food', 's', -16.4, 'cardboard', { turn: 0.1 });
  wall('box_field', 'n', -5.2, 'longShelf');
  wall('box_field', 's', -4.6, 'jerry', opt);
  wall('box_field', 's', -2.9, 'lidBox');
  wall('box_field', 'n', -1.6, 'blueBin', opt);

  // ---- the snow
  free('yard_nw', 5.8, -18.2, 'tent', 0.35);
  free('yard_nw', -3.4, -18.4, 'tent', -0.2);
  free('yard_nw', 1.4, -17.2, 'loadedSledge', 0.5);
  free('yard_nw', -13.2, -16.6, 'loadedSledge', 1.2);
  free('yard_nw', -19.8, -16.2, 'flag', 0.4);
  free('yard_n', -5.4, -7.9, 'sledge', 0.3, opt);
  free('yard_ne', 21.2, -10.4, 'loadedSledge', -0.4);
  free('yard_ne', 15.4, -11.8, 'flag', 0.1);
  free('yard_e', 26, 0.2, 'flag', 0.4);
  free('yard_w', -25.2, -2.4, 'redDrum', 0.4);
  free('yard_s', -16.6, 7.2, 'bag', 0.4);
  free('yard_s', -18.6, 9.7, 'tyre', 0.5);
  free('yard_s', -3, 7.3, 'lidBox', 0.2, opt);
  free('yard_s', 7.6, 5.4 + 0.9, 'flag', 0.5);
  free('yard_se', 21, 7.4, 'longCrate', 0.2);
  free('yard_se', 25.4, 8.9, 'flag', 0.7);
  // The fuel dump: drums in two rows, roped off.
  for (const [i, x] of [20, 20.75, 21.5, 22.25].entries()) free('yard_fuel', x, 15.9 + 0.05 * i, i % 3 ? 'redDrum' : 'blueDrum', i * 1.3);
  for (const [i, x] of [20.35, 21.05, 21.75].entries()) free('yard_fuel', x, 16.75, i === 1 ? 'blueDrum' : 'redDrum', 0, { opt: i === 2 });

  for (const [i, z] of [-4.25, -3.55, -2.85, -2.15].entries()) wall('boots', 'e', z, i % 3 === 1 ? 'redParka' : 'parka', { gap: 0.02, up: 0.95 });
  for (const [i, x] of [1.4, 2.1].entries()) wall('boots', 's', x, i === 0 ? 'redParka' : 'parka', { gap: 0.02, up: 0.95 });
  // ---- on the walls: clocks, fuses, alarms and a dartboard
  for (const [id, s, at, up] of [['corridor', 's', -5.6, 1.9], ['lab', 'e', 1.2, 1.9], ['radio', 'w', 1.9, 1.8], ['mess', 'w', 1.8, 1.9]] as const) wall(id, s, at, 'wallClock', { gap: 0, up });
  wall('lounge', 'e', 1.3, 'dartboard', { gap: 0, up: 1.45 });
  for (const [id, s, at] of [['corridor', 'n', -20.2], ['plant', 'n', 13.6], ['tools', 'n', -22.2], ['lab', 'n', 9.75]] as const) wall(id, s, at, 'fuseBox', { gap: 0, up: 1.25 });
  for (const [id, s, at] of [['corridor', 'n', -10.9], ['boots', 's', 0.9], ['lab', 'w', 0.9], ['garage', 'e', 16.4], ['medical', 'n', -0.6]] as const) wall(id, s, at, 'fireAlarm', { gap: 0, up: 1.4 });
  return out;
}

export const isProp = (p: Placement) => !STATION_ITEMS[p.item].scenery;

/** Things that overlap, block a doorway or a starting place, or leave their room: nothing, if the plan is sound. */
export function faults(rooms: readonly Room[], things: readonly Placement[], doors: readonly { pos: V3; width: number; wall: Side }[] = []): string[] {
  const out: string[] = [], name = (p: Placement) => `${p.item} in ${p.room} at ${p.pos.map((v) => v.toFixed(2)).join(', ')}`;
  type Foot = ReturnType<typeof foot>;
  const corners = (f: Foot) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [f.x + a! * f.hx * Math.cos(f.yaw) + b! * f.hz * Math.sin(f.yaw), f.z - a! * f.hx * Math.sin(f.yaw) + b! * f.hz * Math.cos(f.yaw)] as const);
  const touch = (f: Foot, g: Foot) => {
    if (f.y1 <= g.y0 + 0.01 || g.y1 <= f.y0 + 0.01) return false;
    const a = corners(f), c = corners(g);
    // Two upright boxes are apart if some side of one has the other wholly beyond it.
    for (const t of [f.yaw, f.yaw + PI / 2, g.yaw, g.yaw + PI / 2]) {
      const on1 = a.map(([x, z]) => x * Math.cos(t) - z * Math.sin(t)), on2 = c.map(([x, z]) => x * Math.cos(t) - z * Math.sin(t));
      if (Math.max(...on1) <= Math.min(...on2) + 0.005 || Math.max(...on2) <= Math.min(...on1) + 0.005) return false;
    }
    return true;
  };
  const box = (min: V3, max: V3): Foot => ({ x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2, hx: (max[0] - min[0]) / 2, hz: (max[2] - min[2]) / 2, yaw: 0, y0: min[1], y1: max[1] });
  for (const [i, p] of things.entries()) {
    const r = rooms.find((v) => v.id === p.room)!, f = foot(p);
    if (corners(f).some(([x, z]) => x < r.min[0] - 0.02 || x > r.max[0] + 0.02 || z < r.min[2] - 0.02 || z > r.max[2] + 0.02) || f.y1 > r.max[1] + 0.001) out.push(`${name(p)} leaves the room`);
    for (const q of things.slice(0, i)) if (touch(f, foot(q))) out.push(`${name(p)} touches ${name(q)}`);
    for (const v of rooms) for (const b of v.blocked) if (touch(f, box([b.min[0], r.min[1], b.min[2]], b.max))) out.push(`${name(p)} stands on a starting place`);
    if (STATION_ITEMS[p.item].scenery && !STATION_ITEMS[p.item].solid) continue;
    for (const d of doors) {
      const w = d.width / 2, along = d.wall === 'n' || d.wall === 's', reach = 1.05;
      if (touch(f, box([d.pos[0] - (along ? w : reach), d.pos[1] - 0.4, d.pos[2] - (along ? reach : w)], [d.pos[0] + (along ? w : reach), d.pos[1] + 2, d.pos[2] + (along ? reach : w)]))) out.push(`${name(p)} stands in a doorway`);
    }
    if (p.on) {
      const h = foot(p.on);
      if (corners(f).some(([x, z]) => { const dx = x - h.x, dz = z - h.z; return Math.abs(dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw)) > h.hx + 0.03 || Math.abs(dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw)) > h.hz + 0.03; })) out.push(`${name(p)} hangs over the edge`);
      if (p.on.optional) out.push(`${name(p)} may lose what it stands on`);
    }
  }
  return out;
}

/** Puts everything into the Builder. */
export async function furnish(b: Builder, io: NodeIO, check = true): Promise<{ props: number; kinds: number }> {
  const station = planStation(), things = planThings(station.rooms), paths = new Map<StationItem, string>(), wrong: string[] = [];
  // One after another: every fetch updates the same record of sources.
  for (const key of new Set(things.map((p) => p.item))) {
    const item = STATION_ITEMS[key];
    const path = item.made ? await make(io, key, item) : (await prepare(io, key, false, item as HotelItem)).path;
    const size = await b.size(path);
    if (size.some((v, i) => Math.abs(v - item.size[i]!) > 0.02)) wrong.push(`${key}: [${size.map((v) => v.toFixed(2)).join(', ')}]`);
    paths.set(key, path);
  }
  if (wrong.length) {
    const text = `These are not the size antarctic_props.ts says:\n  ${wrong.join('\n  ')}`;
    if (check) throw new Error(text);
    console.log(text);
  }
  for (const p of things) {
    const item = STATION_ITEMS[p.item];
    await b.place(paths.get(p.item)!, item.scenery ? `NOCOL_${item.name}` : `PROP_${item.name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
    if (item.solid) {
      const f = foot(p), turned = Math.abs(Math.sin(p.yaw)) > 0.5, hx = turned ? f.hz : f.hx, hz = turned ? f.hx : f.hz;
      b.col('Station', [f.x - hx + 0.12, f.y0, f.z - hz + 0.08], [f.x + hx - 0.12, f.y0 + 0.85, f.z + hz - 0.08]);
      b.col('Station', [f.x - hx + 0.25, f.y0 + 0.85, f.z - hz * 0.55], [f.x + hx - 0.25, f.y1 - 0.02, f.z + hz * 0.6]);
    }
  }
  const props = things.filter(isProp);
  return { props: props.length, kinds: new Set(props.map((p) => p.item)).size };
}
