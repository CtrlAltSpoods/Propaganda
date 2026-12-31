/**
 * The hospital's furniture: what each thing is, how far it is cut down for the
 * download, and where it stands. Some are scans from Poly Haven (all CC0,
 * docs/ASSETS.md lists the authors); the medical ones are modelled in
 * hospital_models.ts.
 *
 * Sizes are measured, and the layout is worked out from them without opening a
 * scan, so the tests can check that nothing stands in a doorway or in a wall.
 */
import type { Material, NodeIO } from '@gltf-transform/core';
import { type AnyModel, FITTINGS, MODELS, type ModelKey, sizeOf, writeModel } from './hospital_models.ts';
import { FACING, type Hospital, type Room, type Side, type V3 } from './hospital_shell.ts';
import { type HotelItem, prepareItem } from './hotel_props.ts';
import type { Builder } from './kit.ts';

const scans = {
  wheelchair: { asset: 'wheelchair_01', name: 'Wheelchair', size: [0.82, 1.1, 1.09], triangles: 14000, texture: 512, lite: 6000, error: 0.01 },
  crutches: { asset: 'vintage_crutches_01', name: 'Crutches', size: [0.38, 1.6, 0.2], triangles: 4000, texture: 256 },
  oldBed: { asset: 'old_bed_frame', name: 'Rusty_Bed_Frame', size: [0.91, 1.2, 2], triangles: 13000, texture: 512, lite: 6000, error: 0.01 },
  microscope: { asset: 'vintage_microscope', name: 'Microscope', size: [0.11, 0.4, 0.18], triangles: 6000, texture: 256, noGlass: true, error: 0.01 },
  bottle: { asset: 'plastic_bottle_gallon', name: 'Plastic_Bottle', size: [0.17, 0.27, 0.13], triangles: 2500, texture: 256 },
  desk: { asset: 'metal_office_desk', name: 'Steel_Desk', scale: 0.85, size: [1.7, 0.67, 0.8], triangles: 6000, texture: 512 },
  highStool: { asset: 'metal_stool_01', name: 'High_Stool', size: [0.35, 0.88, 0.36], triangles: 5000, texture: 256 },
  lowStool: { asset: 'metal_stool_02', name: 'Steel_Stool', size: [0.45, 0.46, 0.47], triangles: 5000, texture: 256 },
  schoolChair: { asset: 'SchoolChair_01', name: 'Ward_Chair', size: [0.57, 1.01, 0.68], texture: 512 },
  plasticChair: { asset: 'plastic_monobloc_chair_01', name: 'Plastic_Chair', size: [0.64, 0.88, 0.63], texture: 256 },
  rack: { asset: 'worn_metal_rack', name: 'Metal_Rack', size: [0.92, 1.9, 0.6], texture: 512 },
  trashbag: { asset: 'trashbag', name: 'Rubbish_Bag', size: [0.53, 0.58, 0.46], texture: 256 },
  floorSign: { asset: 'WetFloorSign_01', name: 'Wet_Floor_Sign', size: [0.3, 0.63, 0.36], texture: 256 },
  deskLamp: { asset: 'desk_lamp_arm_01', name: 'Desk_Lamp', scale: 0.75, size: [0.15, 0.67, 0.46], triangles: 6000, texture: 256, error: 0.01 },
  television: { asset: 'Television_01', name: 'Television', size: [0.6, 0.46, 0.47], texture: 512 },
  woodChair: { asset: 'painted_wooden_chair_01', name: 'Painted_Chair', size: [0.43, 0.96, 0.54], texture: 256 },
  woodTable: { asset: 'painted_wooden_table', name: 'Long_Table', scale: 0.8, size: [1.92, 0.77, 0.91], texture: 512 },
  bench: { asset: 'painted_wooden_bench', name: 'Painted_Bench', size: [1.16, 0.89, 0.5], texture: 512 },
  box: { asset: 'cardboard_box_01', name: 'Cardboard_Box', size: [0.39, 0.34, 0.52], triangles: 3000, texture: 256 },
  duck: { asset: 'rubber_duck_toy', name: 'Rubber_Duck', size: [0.21, 0.29, 0.3], texture: 256 },
  trashCan: { asset: 'metal_trash_can', name: 'Rusty_Bin', pick: /rust/, scale: 0.85, size: [0.66, 0.77, 0.47], triangles: 5000, texture: 256 },
  handTruck: { asset: 'hand_truck', name: 'Hand_Truck', size: [0.59, 1.4, 0.69], triangles: 7000, texture: 256 },
  toolbox: { asset: 'metal_toolbox', name: 'Toolbox', size: [0.4, 0.31, 0.27], triangles: 7000, texture: 256 },
  generator: { asset: 'portable_generator', name: 'Generator', size: [0.82, 0.58, 0.56], triangles: 12000, texture: 512, noGlass: true, lite: 5000 },
  extinguisher: { asset: 'korean_fire_extinguisher_01', name: 'Fire_Extinguisher', size: [0.28, 0.66, 0.37], triangles: 6000, texture: 256, noGlass: true },
  plant: { asset: 'potted_plant_04', name: 'Pot_Plant', scale: 1.7, size: [0.29, 0.45, 0.31], triangles: 6000, texture: 256, error: 0.01 },
  rat: { asset: 'street_rat', name: 'Rat', scale: 2.6, size: [0.08, 0.08, 0.4], triangles: 5000, texture: 256, error: 0.02, lite: 2500 },
  clock: { asset: 'alarm_clock_01', name: 'Alarm_Clock', scale: 1.5, size: [0.2, 0.26, 0.1], triangles: 4000, texture: 256, noGlass: true },
  projector: { asset: 'filmstrip_projector_8mm', name: 'Film_Projector', size: [0.25, 0.35, 0.6], triangles: 9000, texture: 256, noGlass: true, error: 0.01 },
  dayBed: { asset: 'vintage_day_bed', name: 'Day_Bed', size: [1.97, 1.13, 0.86], texture: 512 },
  examChair: { asset: 'BarberShopChair_01', name: 'Examination_Chair', size: [0.76, 1.49, 1.33], texture: 512 },
  jug: { asset: 'metal_jug', name: 'Metal_Jug', size: [0.2, 0.29, 0.2], triangles: 3000, texture: 256 },
  suitcase: { asset: 'vintage_suitcase', name: 'Suitcase', pick: /_01_/, size: [0.69, 0.57, 0.24], triangles: 5000, texture: 256 },
} satisfies Record<string, HotelItem>;
type ScanKey = keyof typeof scans;
export type HospitalItem = ScanKey | ModelKey;

const isModel = (item: HospitalItem): item is ModelKey => item in MODELS;
export const HOSPITAL_KINDS = [...Object.keys(scans), ...Object.keys(MODELS)] as HospitalItem[];
export const itemName = (item: HospitalItem): string => (isModel(item) ? MODELS[item].name : scans[item].name);
export const itemSize = (item: HospitalItem): V3 => (isModel(item) ? sizeOf(item) : (scans[item] as HotelItem).size);

/** The budget for one model in the file for phones, by the name it has in the map. */
export function hospitalLite(name: string): number {
  const made = [...Object.values(MODELS), ...Object.values(FITTINGS)].find((m) => m.name === name);
  if (made) return made.lite;
  const item = (Object.values(scans) as HotelItem[]).find((i) => i.name === name);
  if (!item) return Infinity;
  const longest = Math.max(...item.size);
  return item.lite ?? (longest > 1.4 ? 2800 : longest > 0.7 ? 2200 : longest > 0.35 ? 1600 : 1000);
}

export interface Placed {
  item: HospitalItem;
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
const round = (v: number) => Math.round(v * 1000) / 1000;
interface Options { opt?: boolean; yaw?: number; floor?: number; gap?: number }

class Layout {
  readonly placed: Placed[] = [];
  constructor(private readonly hospital: Hospital) {}

  private room(id: string): Room {
    const r = this.hospital.rooms.find((c) => c.id === id);
    if (!r) throw new Error(`No room called ${id}`);
    return r;
  }

  private add(item: HospitalItem, room: string, pos: V3, yaw: number, on: Placed['on'], opt?: boolean): Placed {
    const p: Placed = { item, room, pos: pos.map(round) as V3, yaw, optional: !!opt, on };
    this.placed.push(p);
    return p;
  }

  /** Free on the floor. */
  at(item: HospitalItem, room: string, x: number, z: number, yaw = 0, o: Options = {}): Placed {
    return this.add(item, room, [x, this.room(room).min[1] + (o.floor ?? 0), z], yaw, null, o.opt);
  }

  /** With its back to a wall; `along` is where on the wall, in world x or z. */
  wall(item: HospitalItem, room: string, side: Side, along: number, o: Options = {}): Placed {
    const r = this.room(room), [w, , d] = itemSize(item), yaw = o.yaw ?? 0;
    const deep = (Math.abs(Math.cos(yaw)) * d) / 2 + (Math.abs(Math.sin(yaw)) * w) / 2 + (o.gap ?? 0.05), y = r.min[1] + (o.floor ?? 0);
    const pos: V3 = side === 'n' ? [along, y, r.min[2] + deep] : side === 's' ? [along, y, r.max[2] - deep] : side === 'w' ? [r.min[0] + deep, y, along] : [r.max[0] - deep, y, along];
    return this.add(item, room, pos, FACING[side] + yaw, null, o.opt);
  }

  /** On top of another thing; dx and dz are in that thing's own directions. */
  on(under: Placed, item: HospitalItem, dx = 0, dz = 0, turn = 0, o: Options = {}): Placed {
    const c = Math.cos(under.yaw), s = Math.sin(under.yaw);
    const pos: V3 = [under.pos[0] + dx * c + dz * s, under.pos[1] + itemSize(under.item)[1], under.pos[2] - dx * s + dz * c];
    return this.add(item, under.room, pos, under.yaw + turn, under, o.opt || under.optional);
  }

  /** On a counter or a ledge that is part of the building. */
  shelf(item: HospitalItem, room: string, x: number, y: number, z: number, yaw = 0, o: Options = {}): Placed {
    return this.add(item, room, [x, this.room(room).min[1] + y, z], yaw, 'fixture', o.opt);
  }
}

/** Where everything stands. The same on every bake. */
export function planHospitalProps(hospital: Hospital): Placed[] {
  const l = new Layout(hospital), opt = { opt: true };

  // ---- entrance hall
  {
    const h = 'hall';
    l.wall('seats', h, 'e', 7.3);
    l.wall('wheelchair', h, 'e', 1.9, { yaw: 0.4 });
    l.wall('plant', h, 's', -5.5, { gap: 0.1 });
    l.shelf('deskLamp', h, -4.35, 1.12, 8.3, 1.9);
    l.shelf('clock', h, -4.2, 1.12, 6.9, 1.4, opt);
    l.wall('greyFiling', h, 'w', 6.3);
    l.wall('suitcase', h, 's', 5.3, { yaw: 0.1 });
  }

  // ---- corridors
  l.wall('gurney', 'w_corridor', 'n', -16.2, { yaw: PI / 2 });
  l.wall('extinguisher', 'w_corridor', 's', -12.6);
  l.wall('laundryCart', 'w_corridor', 's', -21, opt);
  l.wall('gurney', 'e_corridor', 'n', 15.6, { yaw: PI / 2 });
  l.wall('wheelchair', 'w_landing', 's', -13.4, { yaw: -0.3 });
  l.wall('mopBucket', 'w_landing', 'n', -16.4);
  l.wall('gurney', 'e_landing', 'n', 15.7, { yaw: PI / 2, opt: true });

  // ---- theatre and the rooms round it
  {
    const t = 'theatre';
    l.at('opTable', t, 0, -8.7, PI / 2);
    l.at('trolley', t, 0.7, -7.3, 0.15);
    l.at('monitor', t, -1.7, -9.7, 0.8);
    l.at('ivStand', t, 1.5, -9.7, 0.3);
    l.at('lowStool', t, -0.9, -7.4, 0.4);
    l.wall('medCabinet', t, 'n', -3.4);
    l.wall('oxygen', t, 'n', 0.3);
    l.wall('pedalBin', t, 'w', -7.2, { gap: 0.1 });
    const s = 'scrub';
    l.wall('laundryCart', s, 'e', -3.4, { yaw: PI / 2 });
    l.wall('pedalBin', s, 's', -1.2, { gap: 0.1 });
    const a = 'prep';
    l.wall('gurney', a, 's', -8.6, { yaw: PI / 2 });
    const r = 'recovery';
    l.wall('greenBed', r, 'n', 7.95);
    l.wall('ivStand', r, 's', 8.2, { gap: 0.1, opt: true });
    l.wall('schoolChair', r, 's', 7);
  }

  // ---- ward 1
  {
    const w = 'ward_1';
    l.wall('blueBed', w, 'n', -18.7, { gap: 0.1 });
    l.wall('locker', w, 'n', -17.8);
    l.wall('blueBed', w, 'n', -14.6, { gap: 0.1 });
    const night = l.wall('locker', w, 'n', -13.6);
    l.on(night, 'clock', 0.05, 0, 0.3);
    l.wall('blueBed', w, 'w', -8.2, { gap: 0.1 });
    l.wall('ivStand', w, 'w', -7.1, { gap: 0.1 });
    l.wall('oldBed', w, 'w', -5.6, { gap: 0.1 });
    l.at('screen', w, -15.6, -6.9, 0.3, opt);
    l.at('overbed', w, -13.2, -8.2, 0.4);
    l.wall('crutches', w, 'e', -6.7, { gap: 0.06 });
  }

  // ---- X-ray, records and the waiting room
  {
    const x = 'xray';
    l.wall('scales', x, 'n', -16.2);
    l.wall('screen', x, 'w', 5.4, { gap: 0.1 });
    const r = 'records';
    l.wall('mintFiling', r, 'e', 7.9);
    l.wall('mintFiling', r, 's', -16.4, opt);
    const d = l.at('desk', r, -19.2, 10.1, PI);
    l.on(d, 'deskLamp', -0.55, -0.1, 0.4);
    l.at('schoolChair', r, -19, 11.1, PI + 0.3);
    l.wall('box', r, 'w', 11.3, { yaw: 0.3 });
    l.wall('box', r, 's', -20.9, { yaw: 0.1 });
    const w = 'waiting';
    l.at('seats', w, -11.6, 4.4, 0);
    l.at('seats', w, -11.6, 8.8, PI);
    l.wall('seats', w, 'w', 5.2, opt);
    l.wall('eyeChart', w, 'n', -13.4);
    l.wall('plant', w, 's', -14.5, { gap: 0.1 });
    const t = l.at('woodTable', w, -8.3, 7.2, PI / 2 + 0.1);
    l.on(t, 'teddy', 0.5, 0, -1.2);
    l.wall('floorSign', w, 'n', -11.6, { opt: true, gap: 0.12 });
  }

  // ---- laboratory and pharmacy
  {
    const b = 'lab';
    const bench = l.at('woodTable', b, 13.3, -5.6, PI / 2);
    l.on(bench, 'microscope', -0.6, 0.1, 0.5);
    l.on(bench, 'bottle', 0.1, -0.15, 0.3);
    l.on(bench, 'jug', 0.65, 0.05, 1);
    l.at('highStool', b, 14.4, -5.2, 0.4);
    l.wall('medCabinet', b, 'e', -5.6, opt);
    l.wall('pedalBin', b, 'n', 14.6, { gap: 0.1 });
    const p = 'pharmacy';
    l.wall('medCabinet', p, 'e', -9);
    l.shelf('bottle', p, 19.2, 1.12, -4.6, 0.4);
    l.wall('rack', p, 'n', 20.4);
    l.at('handTruck', p, 18.7, -7.4, 0.8);
    l.at('highStool', p, 20, -5.8, 0.2);
  }

  // ---- canteen and kitchen
  {
    const c = 'canteen';
    for (const [x, z, o] of [[9.2, 5.6, false], [12.6, 5.2, false], [8.9, 9.4, true]] as const) {
      const t = l.at('woodTable', c, x, z, x === 12.6 ? 0.12 : -0.05, { opt: o });
      l.at('plasticChair', c, x - 0.5, z + 0.95, PI + 0.2, { opt: o });
      if (!o) l.at('plasticChair', c, x + 0.45, z - 0.95, 0.15);
      if (x === 9.2) l.on(t, 'jug', 0.3, 0, 0.4);
    }
    const d = l.wall('desk', c, 's', 10.5, { gap: 0.08 });
    l.on(d, 'urn', -0.4, 0);
    const k = 'kitchen';
    const t = l.at('woodTable', k, 18.2, 8.4, PI / 2);
    l.on(t, 'urn', -0.5, 0);
    l.wall('rack', k, 'w', 10.4, { gap: 0.06 });
    l.wall('trashbag', k, 's', 18.2, { gap: 0.1 });
    l.wall('trashbag', k, 'w', 4.4, { gap: 0.1, yaw: 1, opt: true });
  }

  // ---- the children's ward
  {
    const w = 'ward_2';
    l.wall('blueBed', w, 'n', -18.7, { gap: 0.1 });
    const n = l.wall('locker', w, 'n', -17.7);
    l.on(n, 'duck', 0, 0, 0.3);
    l.wall('greenBed', w, 'n', -14.6, { gap: 0.1 });
    const m = l.wall('locker', w, 'n', -13.5);
    l.on(m, 'teddy', 0, 0, 0.2);
    l.wall('oldBed', w, 'w', -8.6, { gap: 0.1 });
    l.wall('blueBed', w, 'w', -4.7, { gap: 0.1, opt: true });
    l.at('duck', w, -16.6, -5.6, 2);
    const p = l.at('desk', w, -15.2, -6.8, 0.1);
    l.on(p, 'projector', -0.3, 0, 1.2);
    l.wall('woodChair', w, 's', -16.4);
  }

  // ---- ward 3 and the side ward, where the rain comes in
  {
    const w = 'ward_3';
    l.wall('greenBed', w, 'w', -9.2, { gap: 0.1 });
    l.wall('blueBed', w, 'w', -5.6, { gap: 0.1 });
    l.wall('monitor', w, 'w', -8.1);
    l.wall('greenBed', w, 'e', -6.2, { gap: 0.1 });
    l.wall('overbed', w, 'n', 13.2, opt);
    l.wall('scales', w, 'n', 14.9);
    const s = 'side_ward';
    l.wall('oldBed', s, 'e', -9, { gap: 0.1 });
    l.wall('oldBed', s, 'e', -3.4, { gap: 0.1 });
    l.at('mattress', s, 19.6, -5.4, 0.7);
    l.wall('ivStand', s, 'n', 20.8, opt);
    l.at('wheelchair', s, 18.9, -10.8, 2.4, opt);
  }

  // ---- upstairs on the south side
  {
    const o = 'office';
    const d = l.at('desk', o, -18.6, 7, 0);
    l.on(d, 'deskLamp', 0.55, 0.1, 2.6);
    l.at('schoolChair', o, -18.4, 8.1, PI + 0.4);
    l.wall('dayBed', o, 'e', 5.6);
    l.wall('mintFiling', o, 'n', -21.4);
    l.wall('plant', o, 's', -21.4, { gap: 0.1 });
    const y = 'day_room';
    l.wall('television', y, 'e', 4.4);
    l.wall('dayBed', y, 'e', 7.4);
    l.at('woodChair', y, -8.8, 4.4, PI / 2 + 0.2);
    const t = l.at('woodTable', y, -12.6, 7.2, 0.3);
    l.on(t, 'projector', 0.4, 0, 0.5, opt);
    l.wall('bench', y, 'w', 5.6);
    const c = 'chapel';
    for (const z of [5.7, 7.1, 8.5]) for (const x of [8.2, 12.9]) l.at('pew', c, x, z, 0, { opt: z === 5.7 });
    l.at('lectern', c, 10.6, 11.3, PI, { floor: 0.16 });
    l.wall('plant', c, 's', 14.3, { floor: 0.16, gap: 0.1 });
    const b = 'baths';
    l.wall('bath', b, 's', 20.8, { gap: 0.1 });
    l.wall('bath', b, 's', 17.4, { gap: 0.1 });
    l.wall('bath', b, 'e', 7.6, { yaw: PI / 2, gap: 0.1 });
    l.at('duck', b, 19.4, 9, 1);
    l.wall('laundryCart', b, 'e', 3.4, { yaw: PI / 2 });
    const g = 'gallery';
    for (const x of [-2.2, 2.2]) l.at('bench', g, x, -4.4, PI);
  }

  // ---- the cellar, under water
  {
    const b = 'boiler';
    l.at('generator', b, -13.4, 0.8, 0.5);
    l.wall('handTruck', b, 's', -20.6, { gap: 0.1 });
    l.wall('toolbox', b, 's', -16.4, { yaw: 0.2 });
    l.wall('mopBucket', b, 'w', 1.4);
    const c = 'cold_store';
    l.at('gurney', c, 0.2, -5.8, PI / 2 + 0.15);
    l.wall('gurney', c, 'e', -5, { yaw: PI });
    l.wall('oxygen', c, 'n', 3.4);
    l.wall('rack', c, 'w', -4, opt);
    const s = 'store';
    l.wall('oldBed', s, 's', -7.6, { gap: 0.15 });
    l.wall('mattress', s, 's', -5, { yaw: 0.1 });
    l.wall('examChair', s, 's', 3, { yaw: 0.2 });
    l.wall('rack', s, 'n', -1.4);
    l.at('trashbag', s, 6.6, 7.6, 1);
    const y = 'laundry';
    for (const x of [13.2, 14.4]) l.wall('washer', y, 'n', x);
    l.wall('laundryCart', y, 's', 12, opt);
    l.at('laundryCart', y, 17.8, 4.2, 0.5);
    l.wall('pillows', y, 's', 14.4, { gap: 0.15 });
    l.wall('rat', 'tunnel', 'n', 0.3, { gap: 0.25, yaw: 0.9 });
  }
  return l.placed;
}

/** The names a placement gets in the file. */
export const placedName = (p: Placed): string => `PROP_${itemName(p.item)}${p.optional ? '_OPT' : ''}`;

/** Plain boxes of the right size in place of the models, for the tests. */
export function boxHospital(b: Builder, hospital: Hospital, material: Material): void {
  planHospitalProps(hospital).forEach((p, i) => {
    const [w, h, d] = itemSize(p.item);
    b.box(`${placedName(p)}.${String(i).padStart(3, '0')}`, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], material, 1)
      .setTranslation(p.pos).setRotation([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
  });
}

export async function furnishHospital(io: NodeIO, b: Builder, hospital: Hospital): Promise<{ props: number; kinds: number }> {
  const placed = planHospitalProps(hospital), paths = new Map<HospitalItem, string>(), wrong: string[] = [];
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placed.map((p) => p.item))) {
    if (isModel(item)) paths.set(item, await writeModel(io, item));
    else await prepareItem(io, item, scans[item], 'hospital').then((r) => paths.set(item, r.path), (e: Error) => wrong.push(e.message));
  }
  // All of the wrong sizes at once, instead of one at a time.
  if (wrong.length) throw new Error(wrong.join('\n'));
  for (const p of placed) await b.place(paths.get(p.item)!, placedName(p), p.pos, p.yaw);
  for (const f of hospital.fittings) {
    const m = FITTINGS[f.fitting], y = f.pos[1] - (m.hangs ? sizeOf(f.fitting as AnyModel)[1] : 0);
    await b.place(await writeModel(io, f.fitting), `NOCOL_${m.name}`, [f.pos[0], y, f.pos[2]], f.yaw);
  }
  return { props: placed.length, kinds: paths.size };
}
