/**
 * The castle's furniture: which scan each thing is, how far it is cut down for
 * the download, and where it stands. Every model is CC0, from Poly Haven;
 * docs/ASSETS.md lists the authors. Things the hotel also has share its copies.
 *
 * `size` is measured, and the layout is worked out from it without opening a
 * model, so the tests can check that nothing stands in a doorway or in the wall.
 */
import type { Castle, Room, Side, V3 } from './castle_shell.ts';
import { HOTEL_ITEMS, type HotelItem, prepare } from './hotel_props.ts';
import type { Material } from '@gltf-transform/core';
import { type Builder, createIo } from './kit.ts';

const H = HOTEL_ITEMS;

const items = {
  // ---- shared with the hotel, some under a name that suits the place better
  redBed: { ...H.redBed, name: 'Carved_Bed' },
  commode: H.commode,
  wardrobe: { ...H.wardrobe, name: 'Carved_Cupboard', texture: 512 },
  carvedChair: H.carvedChair,
  oakChest: H.oakChest,
  trunk: { ...H.trunk, name: 'Treasure_Chest' },
  barrel: { ...H.barrel, name: 'Barrel' },
  crate: H.crate,
  bucket: H.bucket,
  brassVase: H.brassVase,
  ewer: H.ewer,
  lion: { ...H.lion, texture: 256 },
  candelabra: H.candelabra,
  books: { ...H.books, name: 'Old_Books' },
  goblet: H.goblet,
  copperPot: { ...H.copperPot, texture: 256 },
  basket: H.basket,
  kitchenStool: { ...H.kitchenStool, name: 'Wooden_Stool' },
  kitchenTable: { ...H.kitchenTable, name: 'Small_Table' },
  // ---- the castle's own
  throne: { asset: 'WoodenChair_01', name: 'Throne', size: [0.69, 2.27, 0.66], triangles: 9000, texture: 512, lite: 4000 },
  longTable: { asset: 'WoodenTable_01', name: 'Long_Table', scale: 1.4, size: [2.52, 0.77, 0.92], texture: 512 },
  longBench: { asset: 'WoodenTable_01', name: 'Long_Bench', scale: 0.8, size: [1.44, 0.44, 0.53], texture: 512 },
  settle: { asset: 'painted_wooden_bench', name: 'Settle', size: [1.16, 0.89, 0.5], texture: 512 },
  roughStool: { asset: 'wooden_stool_02', name: 'Rough_Bench', scale: 2.3, size: [0.61, 0.42, 0.42], triangles: 4000, texture: 256 },
  roundStool: { asset: 'WoodenTable_02', name: 'Round_Stool', scale: 1.1, size: [0.33, 0.47, 0.33], texture: 256 },
  lowTable: { asset: 'gothic_coffee_table', name: 'Carved_Table', scale: 0.85, size: [1.22, 0.47, 1.22], triangles: 6000, texture: 512 },
  shield: { asset: 'kite_shield', name: 'Shield', scale: 0.9, size: [0.48, 1.25, 0.12], triangles: 4000, texture: 512 },
  sword: { asset: 'antique_estoc', name: 'Sword', size: [0.37, 1.49, 0.15], triangles: 3500, texture: 512 },
  hammer: { asset: 'ornate_war_hammer', name: 'War_Hammer', scale: 1.6, size: [0.23, 1.13, 0.05], triangles: 3500, texture: 256 },
  mace: { asset: 'ornate_medieval_mace', name: 'Mace', scale: 1.4, size: [0.13, 0.88, 0.14], triangles: 5000, texture: 256 },
  axe: { asset: 'wooden_axe', name: 'Axe', scale: 1.35, size: [0.07, 0.85, 0.29], texture: 256 },
  cannon: { asset: 'cannon_01', name: 'Cannon', pick: /barrel|frame|wheel|pusher/, scale: 0.85, size: [0.8, 0.66, 1.95], triangles: 9000, texture: 512, lite: 4500 },
  spinningWheel: { asset: 'spinning_wheel_01', name: 'Spinning_Wheel', size: [0.49, 0.97, 1.02], triangles: 11000, texture: 512, lite: 6000, error: 0.01 },
  tub: { asset: 'wooden_bucket_02', name: 'Wash_Tub', size: [0.62, 0.35, 0.62], triangles: 4500, texture: 256 },
  copperPan: { asset: 'brass_pot_02', name: 'Copper_Pan', size: [0.37, 0.11, 0.3], texture: 256 },
  stewPot: { asset: 'ceramic_pot', name: 'Stew_Pot', scale: 0.8, size: [0.53, 0.3, 0.4], texture: 256 },
  lantern: { asset: 'wooden_lantern_01', name: 'Lantern', size: [0.22, 0.53, 0.23], triangles: 5000, texture: 512, noGlass: true },
  lidBasket: { asset: 'wicker_basket_02', name: 'Lidded_Basket', pick: /./, scale: 1.5, size: [0.53, 0.3, 0.38], triangles: 7000, texture: 256, error: 0.02 },
  bowl: { asset: 'wooden_bowl_01', name: 'Wooden_Bowl', size: [0.31, 0.09, 0.31], triangles: 2500, texture: 256 },
  jug: { asset: 'ceramic_vase_04', name: 'Clay_Jug', scale: 1.15, size: [0.21, 0.39, 0.21], triangles: 3000, texture: 256 },
  crock: { asset: 'ceramic_vase_02', name: 'Storage_Jar', scale: 1.9, size: [0.42, 0.59, 0.42], triangles: 3500, texture: 256 },
  statue: { asset: 'gothic_statue', name: 'Royal_Statue', size: [1.48, 1.74, 1.56], triangles: 12000, texture: 512, lite: 6000 },
  horseHead: { asset: 'horse_head', name: 'Bronze_Horse', size: [0.21, 0.42, 0.33], triangles: 5000, texture: 256 },
  rat: { asset: 'street_rat', name: 'Rat', scale: 2.6, size: [0.08, 0.08, 0.4], triangles: 5000, texture: 256, error: 0.02, lite: 2500 },
  chess: { asset: 'chess_set', name: 'Chess_Set', size: [0.55, 0.11, 0.55], triangles: 14000, texture: 512, error: 0.02, lite: 9000 },
  planter: { asset: 'planter_pot_clay', name: 'Clay_Pot', scale: 1.7, size: [0.46, 0.37, 0.45], texture: 256 },
  spade: { asset: 'rusted_spade_01', name: 'Spade', size: [0.17, 1.1, 0.05], triangles: 3000, texture: 256 },
  rock: { asset: 'rock_moss_set_01', name: 'Mossy_Rock', pick: /rock04/, scale: 0.32, size: [0.68, 0.57, 0.63], triangles: 3500, texture: 512 },
  ship: { asset: 'dutch_ship_medium', name: 'Model_Ship', scale: 0.042, size: [0.97, 1.04, 0.27], triangles: 14000, texture: 512, error: 0.02, lite: 7000 },
} satisfies Record<string, HotelItem>;

export type CastleItem = keyof typeof items;
export const CASTLE_ITEMS: Record<CastleItem, HotelItem> = items;

/** The budget for one model in the file for phones, by the name it has in the map. */
export function castleLite(name: string): number {
  const item = Object.values(CASTLE_ITEMS).find((i) => i.name === name);
  if (!item) return Infinity;
  const longest = Math.max(...item.size);
  return item.lite ?? (longest > 1.4 ? 2800 : longest > 0.7 ? 2200 : longest > 0.35 ? 1600 : 1000);
}

export interface Placed {
  item: CastleItem;
  room: string;
  /** Middle of the underside. */
  pos: V3;
  yaw: number;
  /** Left out of some rounds. */
  optional: boolean;
  /** What it stands on, if not the floor. */
  on: Placed | 'fixture' | null;
}

const PI = Math.PI;
/** Turned so that its front looks away from a wall. */
const FACING: Record<Side, number> = { n: 0, s: PI, w: PI / 2, e: -PI / 2 };
const round = (v: number) => Math.round(v * 1000) / 1000;

interface Options { opt?: boolean; yaw?: number; floor?: number; gap?: number }

class Layout {
  readonly placed: Placed[] = [];
  constructor(private readonly castle: Castle) {}

  private room(id: string): Room {
    const r = this.castle.rooms.find((c) => c.id === id);
    if (!r) throw new Error(`No room called ${id}`);
    return r;
  }

  private add(item: CastleItem, room: string, pos: V3, yaw: number, on: Placed['on'], opt?: boolean): Placed {
    const p: Placed = { item, room, pos: pos.map(round) as V3, yaw, optional: !!opt, on };
    this.placed.push(p);
    return p;
  }

  /** Free on the floor. */
  at(item: CastleItem, room: string, x: number, z: number, yaw = 0, o: Options = {}): Placed {
    return this.add(item, room, [x, o.floor ?? this.room(room).min[1], z], yaw, null, o.opt);
  }

  /** With its back to a wall; `along` is where on the wall, in world x or z. */
  wall(item: CastleItem, room: string, side: Side, along: number, o: Options = {}): Placed {
    const r = this.room(room), [w, , d] = CASTLE_ITEMS[item].size, yaw = o.yaw ?? 0;
    const deep = Math.abs(Math.cos(yaw)) * d / 2 + Math.abs(Math.sin(yaw)) * w / 2 + (o.gap ?? 0.04), y = o.floor ?? r.min[1];
    const pos: V3 = side === 'n' ? [along, y, r.min[2] + deep] : side === 's' ? [along, y, r.max[2] - deep] : side === 'w' ? [r.min[0] + deep, y, along] : [r.max[0] - deep, y, along];
    return this.add(item, room, pos, FACING[side] + yaw, null, o.opt);
  }

  /** On top of another thing; dx and dz are in that thing's own directions. */
  on(under: Placed, item: CastleItem, dx = 0, dz = 0, turn = 0, o: Options = {}): Placed {
    const c = Math.cos(under.yaw), s = Math.sin(under.yaw);
    const pos: V3 = [under.pos[0] + dx * c + dz * s, under.pos[1] + CASTLE_ITEMS[under.item].size[1], under.pos[2] - dx * s + dz * c];
    return this.add(item, under.room, pos, under.yaw + turn, under, o.opt || under.optional);
  }

  /** On a shelf, rack or ledge that is part of the building. */
  shelf(item: CastleItem, room: string, x: number, y: number, z: number, yaw = 0, o: Options = {}): Placed {
    return this.add(item, room, [x, this.room(room).min[1] + y, z], yaw, 'fixture', o.opt);
  }
}

/** Where everything stands. The same on every bake. */
export function planCastleProps(castle: Castle): Placed[] {
  const l = new Layout(castle);
  const opt = { opt: true };
  const F = 4.2;

  // ---- great hall: the high table on the dais, and two rows of tables below it
  {
    const h = 'hall', dais = { floor: 0.18 };
    l.at('throne', h, 11.35, -13, -PI / 2, dais);
    const high = l.at('longTable', h, 10, -13, PI / 2, dais);
    l.on(high, 'candelabra', -0.85, 0, 0.4);
    l.on(high, 'goblet', 0.15, 0.2);
    const row = (x: number, z: number, o: Options = {}) => {
      l.at('longBench', h, x, z - 0.86, 0, o);
      l.at('longBench', h, x + 0.2, z + 0.86, PI, { opt: true });
      return l.at('longTable', h, x, z, 0, o);
    };
    row(0.2, -14.95, opt);
    const a = row(-5.8, -14.95), c = row(-5.2, -10.75), d = row(4, -10.75);
    l.on(a, 'jug', 0.1, -0.1);
    l.on(c, 'candelabra', 0.6, 0, 1);
    l.on(d, 'ewer', -0.6, 0.1, 2);
    l.wall('barrel', h, 'w', -16.9, { yaw: 0.4, gap: 0.12 });
    // The galleries.
    l.wall('settle', h, 'w', -14.8, { floor: F });
    l.wall('crate', h, 's', 9.9, { floor: F, yaw: 0.12, gap: 0.1 });
    l.wall('shield', h, 'e', -15.6, { floor: F });
  }

  // ---- kitchen, with the buttery and the passages beside it
  {
    const k = 'kitchen';
    const big = l.at('longTable', k, -14, -3.2, PI / 2);
    l.on(big, 'copperPot', -0.7, 0, 0.5);
    l.on(big, 'bowl', 0.1, 0.15);
    l.at('kitchenStool', k, -13, -2.6, 0.7);
    const side = l.wall('kitchenTable', k, 's', -15.4);
    l.on(side, 'stewPot', 0.2, 0, 0);
    l.wall('barrel', k, 'n', -18.6, { yaw: 0.3, gap: 0.1 });
    l.wall('wardrobe', k, 'n', -11.6);
    l.wall('basket', k, 'e', -0.9, { yaw: 0.2 });
    l.wall('tub', k, 's', -10.7, { gap: 0.1 });
    l.shelf('copperPot', k, -13.4, 1.45, 1.98, 0.4);
    l.shelf('copperPan', k, -11.4, 1.45, 1.98, 0.1, opt);

    const b = 'buttery';
    l.wall('barrel', b, 's', -18.5, { gap: 0.08 });
    l.wall('crock', b, 's', -16.4, { gap: 0.1 });
    l.wall('crate', b, 'e', 4.4, { yaw: 0.15 });
    const t = l.at('kitchenTable', b, -15.6, 6.4, 0.1);
    l.on(t, 'jug', -0.3, 0.1);
    l.wall('lidBasket', b, 's', -12.6, opt);

    l.wall('oakChest', 'w_pass', 'w', -8.4);
    l.wall('settle', 'e_pass', 's', 17.4);
  }

  // ---- armoury and treasury
  {
    const a = 'armoury';
    for (const [x, item] of [[10.6, 'sword'], [11.4, 'hammer'], [12.2, 'sword']] as const) l.shelf(item, a, x, 0.1, -6.8, 0);
    for (const [z, item] of [[-0.4, 'axe'], [0.8, 'mace']] as const) l.shelf(item, a, 10, 0.1, z, PI / 2);
    for (const [z, item] of [[1.8, 'hammer'], [2.8, 'axe']] as const) l.shelf(item, a, 19, 0.1, z, -PI / 2, { opt: item === 'axe' });
    l.wall('shield', a, 'n', 17);
    l.wall('shield', a, 'n', 18);
    l.wall('shield', a, 'w', -5.4);
    const bench = l.at('longTable', a, 14.6, 0.6, 0.05);
    l.on(bench, 'lantern', -0.8, 0, 0.3);
    l.at('roughStool', a, 14.2, 1.7, 0.2);
    l.at('cannon', a, 17, -5.2, -2.2);
    l.wall('crate', a, 's', 17.4);
    l.wall('bucket', a, 'e', -4.6, { gap: 0.1 });
    l.wall('oakChest', a, 'e', 4.2, { opt: true });

    const t = 'treasury';
    l.wall('trunk', t, 's', 10.8);
    l.wall('trunk', t, 'n', 17.6, { yaw: 0.08 });
    const chest = l.wall('oakChest', t, 's', 17);
    l.on(chest, 'goblet', 0.2, 0);
    l.wall('brassVase', t, 'n', 14.6, { gap: 0.1 });
    l.wall('horseHead', t, 'w', 7.6, { gap: 0.1 });
  }

  // ---- gatehouse
  {
    l.wall('barrel', 'gate', 'w', 10.4, { gap: 0.08 });
    const g = 'guard_w';
    const t = l.at('kitchenTable', g, -6.4, 13.9, 0.3);
    l.on(t, 'lantern', 0.25, -0.05);
    l.at('roundStool', g, -7.4, 14.2, 0);
    l.at('roughStool', g, -6.2, 12.6, 0.4);
    l.wall('shield', g, 's', -5);
    l.wall('sword', g, 's', -9.4, { gap: 0.06 });
    l.wall('barrel', g, 's', -11.5, { gap: 0.08, opt: true });
    const e = 'guard_e';
    l.wall('wardrobe', e, 'n', 5.6);
    l.wall('commode', e, 'e', 14.8);
    l.at('carvedChair', e, 8.2, 12.9, 2.4);
    const low = l.at('lowTable', e, 7, 14, 0.2);
    l.on(low, 'chess', 0, 0, 0.15);
    l.wall('settle', e, 's', 6.8, opt);
  }

  // ---- courtyard
  {
    const c = 'court';
    l.at('cannon', c, 4, 2.6, 2.6);
    l.at('statue', c, 5.6, -1.4, -0.9);
    l.wall('barrel', c, 'w', 3.6, { gap: 0.1 });
    l.wall('barrel', c, 'w', 4.5, { gap: 0.12, yaw: 0.6 });
    const box = l.wall('crate', c, 'n', -0.6);
    l.on(box, 'bucket', -0.1, 0, 0.3);
    l.wall('planter', c, 'n', -3.6, { gap: 0.1 });
    l.wall('planter', c, 'n', 3.6, { gap: 0.1 });
    l.at('rock', c, -7.9, 8, 0.5);
    l.at('rock', c, 7.8, 5.6, 2);
    l.wall('spade', c, 'w', 2.7, { gap: 0.06 });
    l.wall('longBench', c, 'e', 0.4);
    l.wall('tub', c, 's', -6.2, { gap: 0.1, opt: true });
  }

  // ---- the lord's rooms
  {
    const b = 'bedchamber';
    l.wall('redBed', b, 'n', -17.4, { gap: 0.1 });
    l.wall('trunk', b, 'n', -11.8);
    l.wall('wardrobe', b, 's', -14.4);
    const drawers = l.wall('commode', b, 'e', -4.6);
    l.on(drawers, 'horseHead', 0.32, 0, 0.2);
    l.at('carvedChair', b, -16.4, -0.6, 2.2);
    const low = l.at('lowTable', b, -14.6, -2.4, 0.1);
    l.on(low, 'books', 0.2, -0.2, 0.7);
    l.wall('lidBasket', b, 'w', 0.4, opt);
    const s = 'solar';
    l.at('spinningWheel', s, -13.8, 6.2, 0.7);
    l.wall('settle', s, 's', -17.8);
    const chest = l.wall('oakChest', s, 'n', -14.8);
    l.on(chest, 'candelabra', 0, 0);
    l.wall('brassVase', 'w_landing', 'n', -16.4, { gap: 0.1 });
    l.wall('lion', 'e_landing', 's', 17.6, { gap: 0.1 });
  }

  // ---- library and chart room
  {
    const b = 'library';
    const desk = l.at('longTable', b, 14.6, -2.5, 0);
    l.on(desk, 'books', -0.8, 0.05, 0.2);
    l.on(desk, 'candelabra', 0, 0);
    l.on(desk, 'books', 0.75, -0.1, 1.2, opt);
    l.at('carvedChair', b, 14.2, -1.6, PI);
    l.wall('lion', b, 'w', -5.6, { gap: 0.1 });
    l.wall('roundStool', b, 'e', -2.4, { gap: 0.2 });
    const c = 'chart_room';
    const map = l.at('longTable', c, 14.6, 5.9, 0);
    l.on(map, 'ship', -0.4, 0, 0.1);
    l.on(map, 'lantern', 0.85, 0.1);
    l.at('carvedChair', c, 14.3, 7, PI);
    l.wall('commode', c, 'n', 15.2);
    l.wall('trunk', c, 's', 17.2);
  }

  // ---- wall-walk
  {
    const w = 'wall_walk';
    l.at('cannon', w, -5, 14.4, 0);
    l.at('cannon', w, 5, 14.4, 0);
    l.wall('barrel', w, 's', -7.4, { gap: 0.1 });
    const box = l.wall('crate', w, 's', 1);
    l.on(box, 'lantern', 0.1, 0);
    l.wall('barrel', w, 's', 8.4, { gap: 0.1, opt: true });
  }

  // ---- below ground
  {
    const c = 'cellar';
    for (const [x, o] of [[-18.4, false], [-17.4, false], [-11.8, true]] as const) l.wall('barrel', c, 'n', x, { gap: 0.1, yaw: (x * 0.7) % 0.5, opt: o });
    for (const x of [-14.6, -13.5]) l.wall('barrel', c, 's', x, { gap: 0.1, yaw: x % 0.4 });
    l.wall('crate', c, 'e', 1.4, { yaw: 0.1 });
    l.at('barrel', c, -13.6, -2.6, 0.3);
    l.wall('crock', c, 'w', 1.2, { gap: 0.1 });
    const u = 'undercroft';
    l.wall('crate', u, 's', -18.2);
    l.wall('crock', u, 's', -13.4, { gap: 0.1 });
    l.wall('spade', u, 'e', 8.4, { gap: 0.06 });
    l.wall('rat', u, 'w', 5.4, { gap: 0.2, yaw: 0.9 });

    const d = 'dungeon';
    const t = l.at('kitchenTable', d, -2.2, 5.4, 0.2);
    l.on(t, 'lantern', 0.3, 0);
    l.at('roughStool', d, -2.4, 6.5, 0.2);
    l.wall('barrel', d, 's', -8.3, { gap: 0.1 });
    l.wall('bucket', d, 's', -7.3, { gap: 0.1 });
    l.wall('trunk', d, 'n', 4.6);
    l.at('rock', d, 7.9, 7.8, 1);
    l.wall('longBench', d, 's', 7, opt);
    l.wall('settle', 'd_pass', 'n', -18);
    // Each cell: something to sleep on, something to sit on.
    l.wall('longBench', 'cell_1', 'w', -6, { gap: 0.02 });
    l.wall('bucket', 'cell_1', 'n', -4, { gap: 0.1 });
    l.wall('longBench', 'cell_2', 'w', -5.8, { gap: 0.02 });
    l.wall('rat', 'cell_2', 'n', 1.6, { gap: 0.25, yaw: 1 });
    l.wall('roughStool', 'cell_3', 'n', 4.4);
    l.wall('tub', 'cell_3', 'e', -5.8, { gap: 0.1 });

    const y = 'crypt';
    l.at('statue', y, 14.4, 0.3, 0);
    l.wall('candelabra', y, 'n', 13, { gap: 0.2 });
    l.wall('trunk', y, 'e', 0.6);
    l.wall('crock', y, 'w', -4.6, { gap: 0.1 });
    l.wall('brassVase', y, 's', 18.4, { gap: 0.15 });
    l.wall('rock', y, 's', 10.6, { gap: 0.1 });
  }
  return l.placed;
}

/** The names a placement gets in the file. */
export const placedName = (p: Placed): string => `PROP_${CASTLE_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`;

/** Plain boxes of the right size in place of the models, for the tests. */
export function boxCastle(b: Builder, castle: Castle, material: Material): void {
  planCastleProps(castle).forEach((p, i) => {
    const [w, h, d] = CASTLE_ITEMS[p.item].size;
    b.box(`${placedName(p)}.${String(i).padStart(3, '0')}`, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], material, 1)
      .setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
  });
}

export async function furnishCastle(b: Builder, castle: Castle): Promise<{ props: number; kinds: number }> {
  const placed = planCastleProps(castle);
  const io = await createIo();
  const paths = new Map<CastleItem, string>();
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placed.map((p) => p.item))) paths.set(item, (await prepare(io, item in HOTEL_ITEMS ? item : `castle_${item}`, true, CASTLE_ITEMS[item])).path);
  for (const p of placed) await b.place(paths.get(p.item)!, placedName(p), p.pos, p.yaw);
  return { props: placed.length, kinds: new Set(placed.map((p) => p.item)).size };
}
