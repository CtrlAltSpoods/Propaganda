/**
 * The abandoned hospital's building, as plain numbers: rooms, doors, windows,
 * stairs, floodwater, lamps and starting places. Nothing here reads a file, so
 * the tests can build the hospital without any downloaded scan.
 *
 * `planHospital()` lays it out, `buildHospital()` puts the plan into a Builder,
 * and hospital_props.ts furnishes `Hospital.rooms`.
 *
 * Directions: north is -Z, east is +X. A corridor runs from west to east on
 * both floors with the entrance hall across its middle. Below lies a cellar
 * under a quarter of a metre of water.
 */
import type { Material } from '@gltf-transform/core';
import { type Area, carve, type Hollow, type V3 } from './carve.ts';
import { type Builder, newGeometry } from './kit.ts';

export type { Area, V3 };
export type Side = 'n' | 's' | 'e' | 'w';
export type RoomKind = 'hall' | 'corridor' | 'stairs' | 'theatre' | 'ward' | 'clinic' | 'office' | 'service' | 'chapel' | 'cellar';

export interface Opening { wall: Side; from: number; to: number; kind: 'door' | 'window'; y: number; head: number; leadsTo?: string }
export interface Room extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  /** -1 is the cellar, 0 the ground, 1 the floor above. */
  level: -1 | 0 | 1;
  openings: Opening[];
  /** Stairs, fittings and starting places: put nothing here. */
  blocked: Area[];
}
export interface Doorway { a: string; b: string; pos: V3; width: number; height: number }

export type SurfaceId = 'cream' | 'green' | 'blue' | 'rose' | 'plaster' | 'tiles' | 'greenTiles' | 'ceiling' | 'check' | 'lino' | 'wetTiles' | 'concrete' | 'mossy' | 'cellarFloor' | 'outside'
  | 'step' | 'door' | 'frame' | 'planks' | 'boards' | 'rust' | 'duct' | 'steel' | 'dark' | 'line' | 'skirting' | 'glass' | 'water_glass' | 'rubble' | 'earth' | 'core';

/** Which scan each surface is, how it is tinted, and a flat colour to stand in for it. `peel` is the peeling wall, repainted white first. */
export const SURFACES: Record<SurfaceId, { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }> = {
  cream: { scan: 'white_rough_plaster', tint: [0.74, 0.7, 0.58], tile: 2.6, flat: [0.55, 0.52, 0.43] },
  green: { scan: 'peel', tint: [0.33, 0.47, 0.4], tile: 2.4, flat: [0.17, 0.27, 0.22] },
  blue: { scan: 'peel', tint: [0.33, 0.45, 0.53], tile: 2.4, flat: [0.16, 0.24, 0.3] },
  rose: { scan: 'peel', tint: [0.68, 0.47, 0.42], tile: 2.4, flat: [0.42, 0.26, 0.22] },
  plaster: { scan: 'white_rough_plaster', tint: [0.86, 0.85, 0.8], tile: 2.6, flat: [0.55, 0.54, 0.5] },
  tiles: { scan: 'long_white_tiles', tint: [0.86, 0.9, 0.86], tile: 1.6, flat: [0.6, 0.62, 0.58] },
  greenTiles: { scan: 'long_white_tiles', tint: [0.4, 0.58, 0.5], tile: 1.6, flat: [0.2, 0.32, 0.27] },
  ceiling: { scan: 'white_rough_plaster', tint: [0.6, 0.6, 0.55], tile: 3.2, flat: [0.35, 0.35, 0.32] },
  check: { scan: 'floor_tiles_06', tint: [0.8, 0.84, 0.8], tile: 1.8, flat: [0.3, 0.29, 0.27] },
  lino: { scan: 'old_linoleum_flooring_01', tint: [0.42, 0.5, 0.62], tile: 1.8, flat: [0.24, 0.24, 0.2] },
  wetTiles: { scan: 'large_floor_tiles_02', tint: [0.85, 0.92, 0.9], tile: 2, flat: [0.28, 0.3, 0.29] },
  concrete: { scan: 'concrete_wall_006', tint: [0.95, 1, 1], tile: 2.6, flat: [0.27, 0.26, 0.24] },
  mossy: { scan: 'wet_mossy_concrete_wall', tint: [0.95, 1, 0.95], tile: 2.4, flat: [0.16, 0.15, 0.12] },
  cellarFloor: { scan: 'damaged_concrete_floor_02', tint: [0.7, 0.75, 0.72], tile: 2.6, flat: [0.2, 0.19, 0.17] },
  outside: { scan: 'concrete_wall_006', tint: [0.8, 0.8, 0.82], tile: 3, flat: [0.24, 0.23, 0.22] },
  step: { scan: 'large_floor_tiles_02', tint: [1, 1, 0.96], tile: 1.6, flat: [0.35, 0.36, 0.34] },
  door: { scan: 'peel', tint: [0.42, 0.53, 0.5], tile: 1.7, flat: [0.24, 0.32, 0.3], roughness: 0.75 },
  frame: { scan: 'peel', tint: [0.62, 0.64, 0.58], tile: 1.3, flat: [0.4, 0.41, 0.36], roughness: 0.75 },
  planks: { scan: 'dark_wooden_planks', tint: [0.95, 0.82, 0.68], tile: 2, flat: [0.26, 0.2, 0.14] },
  boards: { scan: 'dark_wooden_planks', tint: [1, 0.95, 0.88], tile: 1.1, flat: [0.32, 0.27, 0.2] },
  rust: { scan: 'rust_coarse_01', tint: [0.7, 0.66, 0.62], tile: 1.2, flat: [0.25, 0.13, 0.07] },
  duct: { scan: 'green_metal_rust', tint: [0.9, 0.95, 0.95], tile: 1.4, flat: [0.16, 0.22, 0.16] },
  steel: { scan: '', tint: [0.4, 0.41, 0.41], tile: 1, flat: [0.4, 0.41, 0.41], roughness: 0.45 },
  dark: { scan: '', tint: [0.02, 0.022, 0.024], tile: 1, flat: [0.02, 0.022, 0.024], roughness: 0.6 },
  line: { scan: '', tint: [0.07, 0.09, 0.08], tile: 1, flat: [0.07, 0.09, 0.08], roughness: 0.7 },
  skirting: { scan: '', tint: [0.045, 0.045, 0.042], tile: 1, flat: [0.045, 0.045, 0.042], roughness: 0.8 },
  glass: { scan: '', tint: [0.12, 0.16, 0.15], tile: 1, flat: [0.36, 0.44, 0.42], roughness: 0.18 },
  water_glass: { scan: '', tint: [0.035, 0.05, 0.038], tile: 2.2, flat: [0.035, 0.05, 0.038], roughness: 0.06 },
  rubble: { scan: 'concrete_debris', tint: [0.9, 0.9, 0.86], tile: 1.5, flat: [0.35, 0.33, 0.3] },
  earth: { scan: '', tint: [0.03, 0.038, 0.026], tile: 1, flat: [0.03, 0.038, 0.026], roughness: 1 },
  core: { scan: '', tint: [0.03, 0.028, 0.025], tile: 1, flat: [0.03, 0.028, 0.025], roughness: 1 },
};
export const SEE_THROUGH: Partial<Record<SurfaceId, number>> = { glass: 0.34, water_glass: 0.72 };

/** Fittings modelled in hospital_models.ts that belong to the building: seen, never a disguise. */
export type Fitting = 'strip' | 'stripDead' | 'radiator' | 'sink' | 'lightBox' | 'theatreLamp' | 'xrayMachine' | 'range' | 'boiler' | 'counter' | 'cooler' | 'emergency' | 'emergencyRed' | 'pendant' | 'shelving';

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
export interface PlanWedge { group: string; surface: SurfaceId; bottom: V3[]; top: V3[]; turn?: boolean }
export interface PlanFace { group: string; surface: SurfaceId | null; corners: V3[] }
export interface PlanDecal { group: string; kind: 'leak' | 'stain' | 'sign'; corners: V3[]; part: [number, number, number, number] }
export interface PlanFitting { fitting: Fitting; room: string; pos: V3; yaw: number }
export interface PlanLamp { room: string; pos: V3; color: V3; candela: number; range: number; flicker: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }

export interface Hospital {
  rooms: Room[];
  doorways: Doorway[];
  flights: { name: string; rise: number; run: number }[];
  boxes: PlanBox[];
  wedges: PlanWedge[];
  faces: PlanFace[];
  decals: PlanDecal[];
  fittings: PlanFitting[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  lamps: PlanLamp[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Thickness of a wall between rooms, and of an outside wall. */
const T = 0.3, OUT = 0.5;
export const STOREY = 3.8;
export const CELLAR = -STOREY, UPPER = STOREY;
const G = 0, HIGH = 3.3;
/** The floodwater's surface. */
export const WATER = CELLAR + 0.25;
const RAIL = 1.05, HEAD = 2.35, DADO = 1.3;
const EPS = 1e-6;
const X = 22, Z = 12;
const COLD: V3 = [0.8, 1, 0.9], AMBER: V3 = [1, 0.72, 0.45], RED: V3 = [1, 0.2, 0.1], WARM: V3 = [1, 0.78, 0.52];

const round = (v: number) => Math.round(v * 1000) / 1000;
const flip: Record<Side, Side> = { e: 'w', w: 'e', n: 's', s: 'n' };
export const FACING: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };

/** Signs over doors, as shares of the sheet that hospital_textures.ts draws: eight rows. */
export const SIGNS = ['THEATRE', 'WARD 1', 'WARD 2', 'WARD 3', 'X-RAY', 'PHARMACY', 'LABORATORY', 'RECORDS', 'CANTEEN', 'CHAPEL', 'BATHS', 'DAY ROOM', 'OFFICE', 'WAITING', 'RECEPTION', 'NO ENTRY'] as const;
export type Sign = (typeof SIGNS)[number];

/** Walls painted dark below and light above, by room. */
const TWO_TONE: Record<string, { low: SurfaceId; high?: number; floors?: number[] }> = {
  hall: { low: 'green', floors: [G, UPPER] }, w_corridor: { low: 'green' }, e_corridor: { low: 'green' }, w_landing: { low: 'blue' }, e_landing: { low: 'blue' },
  w_stair: { low: 'green', floors: [CELLAR, G, UPPER] }, e_stair: { low: 'green', floors: [CELLAR, G, UPPER] },
  ward_1: { low: 'blue' }, ward_2: { low: 'rose' }, ward_3: { low: 'green' }, side_ward: { low: 'green' }, waiting: { low: 'blue' }, xray: { low: 'green' }, records: { low: 'green' },
  prep: { low: 'greenTiles', high: 1.8 }, recovery: { low: 'greenTiles', high: 1.8 }, theatre: { low: 'tiles', high: 2.6 }, scrub: { low: 'tiles', high: 2 }, gallery: { low: 'green' },
  lab: { low: 'tiles', high: 1.6 }, pharmacy: { low: 'green' }, canteen: { low: 'rose' }, kitchen: { low: 'tiles', high: 2 }, baths: { low: 'greenTiles', high: 2 }, office: { low: 'green' }, day_room: { low: 'rose' }, chapel: { low: 'blue' },
  tunnel: { low: 'mossy', high: 0.9 }, boiler: { low: 'mossy', high: 0.9 }, cold_store: { low: 'tiles', high: 2 }, store: { low: 'mossy', high: 0.9 }, laundry: { low: 'mossy', high: 0.9 },
};

class Plan {
  readonly masses: Area[] = [];
  readonly hollows: Hollow<SurfaceId>[] = [];
  /** The same, without windows: nobody climbs through those. */
  readonly passable: Hollow<SurfaceId>[] = [];
  readonly h: Hospital = {
    rooms: [], doorways: [], flights: [], boxes: [], wedges: [], faces: [], decals: [], fittings: [], solids: [], solidWedges: [], lamps: [], spawns: { props: [], hunters: [] }, extras: {},
  };
  private seed = 11;
  readonly rnd = () => ((this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0) / 4294967296);

  mass(x: [number, number], y: [number, number], z: [number, number]): void {
    this.masses.push({ min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  hollow(room: string, min: V3, max: V3, s: { wall: SurfaceId; floor: SurfaceId; ceiling: SurfaceId }, window = false): void {
    const h = { room, min, max, ...s };
    this.hollows.push(h);
    if (!window) this.passable.push(h);
  }

  room(id: string, kind: RoomKind, name: string, level: -1 | 0 | 1, x: [number, number], z: [number, number], wall: SurfaceId, floor: SurfaceId, ceiling: SurfaceId = 'ceiling', y?: [number, number]): void {
    const [y0, y1] = y ?? [level * STOREY, round(level * STOREY + HIGH)];
    this.h.rooms.push({ id, kind, name, level, min: [x[0], y0, z[0]], max: [x[1], y1, z[1]], openings: [], blocked: [] });
    this.hollow(id, [x[0], y0, z[0]], [x[1], y1, z[1]], { wall, floor, ceiling });
  }

  get(id: string): Room {
    const r = this.h.rooms.find((c) => c.id === id);
    if (!r) throw new Error(`No room called ${id}`);
    return r;
  }

  // ---- shapes
  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if ([0, 1, 2].some((k) => max[k]! - min[k]! < EPS)) return;
    this.h.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if ([0, 1, 2].some((k) => max[k]! - min[k]! < EPS)) return;
    this.h.solids.push({ min, max });
  }

  both(group: string, surface: SurfaceId, min: V3, max: V3): void {
    this.box(group, surface, min, max);
    this.solid(min, max);
  }

  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (const ring of [bottom, top]) for (let i = 0; i < 4; i++) area += ring[i]![0] * ring[(i + 1) % 4]![2] - ring[(i + 1) % 4]![0] * ring[i]![2];
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, bottom: V3[], top: V3[], turn = false): void {
    this.h.wedges.push({ group, surface, ...this.turned(bottom, top), ...(turn && { turn }) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.h.solidWedges.push(this.turned(bottom, top));
  }

  /** A pipe or bar with `sides` sides between two points. */
  pipe(group: string, surface: SurfaceId, p: V3, q: V3, r: number, sides = 8): void {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], len = Math.hypot(...d) || 1, flat = Math.hypot(d[0]!, d[2]!);
    const a: V3 = flat > 1e-6 ? [-d[2]! / flat, 0, d[0]! / flat] : [1, 0, 0];
    const u: V3 = [(d[1]! * a[2] - d[2]! * a[1]) / len, (d[2]! * a[0] - d[0]! * a[2]) / len, (d[0]! * a[1] - d[1]! * a[0]) / len];
    const at = (c: V3, i: number): V3 => {
      const t = ((i + 0.5) / sides) * Math.PI * 2, s = Math.cos(t) * r, w = Math.sin(t) * r;
      return [c[0] + a[0] * s + u[0] * w, c[1] + a[1] * s + u[1] * w, c[2] + a[2] * s + u[2] * w];
    };
    for (let i = 0; i < sides; i++) this.outward(group, surface, [at(p, i), at(p, i + 1), at(q, i + 1), at(q, i)], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]);
  }

  /** A flat face that looks away from `mid`. */
  private outward(group: string, surface: SurfaceId, c: V3[], mid: V3): void {
    const [o, b, , e] = c as [V3, V3, V3, V3], s = [b[0] - o[0], b[1] - o[1], b[2] - o[2]], t = [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
    const n = [s[1]! * t[2]! - s[2]! * t[1]!, s[2]! * t[0]! - s[0]! * t[2]!, s[0]! * t[1]! - s[1]! * t[0]!];
    const m = [0, 1, 2].reduce((v, k) => v + n[k]! * (c.reduce((w, p) => w + p[k]!, 0) / 4 - mid[k]!), 0);
    this.h.faces.push({ group, surface, corners: m >= 0 ? c : [...c].reverse() });
  }

  /** A box given along a wall: `a` runs along it, `d` is how far it stands out into the room. */
  onWall(c: Area, side: Side, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number): Area {
    switch (side) {
      case 'n': return { min: [a0, y0, c.min[2] + d0], max: [a1, y1, c.min[2] + d1] };
      case 's': return { min: [a0, y0, c.max[2] - d1], max: [a1, y1, c.max[2] - d0] };
      case 'w': return { min: [c.min[0] + d0, y0, a0], max: [c.min[0] + d1, y1, a1] };
      default: return { min: [c.max[0] - d1, y0, a0], max: [c.max[0] - d0, y1, a1] };
    }
  }

  private put(id: string, side: Side, surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number, turn = false): Area {
    const b = this.onWall(this.get(id), side, a0, a1, d0, d1, y0, y1);
    this.box(id, surface, b.min, b.max, turn);
    return b;
  }

  /** A drawn picture on a wall, `d` in front of it. The corners run anticlockwise seen from the room. */
  decal(id: string, side: Side, kind: PlanDecal['kind'], a0: number, a1: number, y0: number, y1: number, part: PlanDecal['part'], d = 0.006): void {
    const b = this.onWall(this.get(id), side, a0, a1, d, d, y0, y1), flat = side === 'n' || side === 's';
    const p = (a: number, y: number): V3 => (flat ? [a, y, b.min[2]] : [b.min[0], y, a]);
    const [l, r] = side === 'n' || side === 'e' ? [a0, a1] : [a1, a0];
    this.h.decals.push({ group: id, kind, corners: [p(l, y0), p(r, y0), p(r, y1), p(l, y1)], part });
  }

  sign(id: string, side: Side, at: number, text: Sign): void {
    const i = SIGNS.indexOf(text), y = this.get(id).min[1] + HEAD + 0.17, u = (i % 2) / 2, v = Math.floor(i / 2) / 8;
    this.put(id, side, 'dark', at - 0.52, at + 0.52, 0, 0.02, y - 0.01, y + 0.27);
    this.decal(id, side, 'sign', at - 0.5, at + 0.5, y, y + 0.25, [u, v, u + 0.5, v + 0.125], 0.024);
  }

  // ---- openings
  /** A doorway between two rooms that share a wall. `leaves` are doors standing open, folded back against the wall of `a` or `b`. */
  door(aId: string, bId: string, at: number, level: number, width = 1.6, leaves: '' | 'a' | 'b' | 'a1' | 'b1' = ''): void {
    const a = this.get(aId), b = this.get(bId), near = (p: number, q: number) => Math.abs(p - q - T) < 1e-4;
    const side: Side | null = near(b.min[0], a.max[0]) ? 'e' : near(a.min[0], b.max[0]) ? 'w' : near(b.min[2], a.max[2]) ? 's' : near(a.min[2], b.max[2]) ? 'n' : null;
    if (!side) throw new Error(`${aId} and ${bId} do not share a wall`);
    const flat = side === 'n' || side === 's', k = flat ? 0 : 2, from = round(at - width / 2), to = round(at + width / 2), head = round(level + HEAD);
    const d0 = side === 'e' ? a.max[0] : side === 'w' ? b.max[0] : side === 's' ? a.max[2] : b.max[2], d1 = round(d0 + T);
    for (const r of [a, b]) if (from < r.min[k]! + 0.09 || to > r.max[k]! - 0.09) throw new Error(`The door between ${aId} and ${bId} does not fit ${r.id}'s wall`);
    this.hollow(aId, flat ? [from, level, d0] : [d0, level, from], flat ? [to, head, d1] : [d1, head, to], { wall: 'frame', floor: level < 0 ? 'cellarFloor' : 'step', ceiling: 'frame' });
    for (const [r, s] of [[a, side], [b, flip[side]]] as const) {
      // The casing round it, on both faces of the wall.
      for (const [p, q] of [[from - 0.09, from], [to, to + 0.09]] as const) this.put(r.id, s, 'frame', p, q, 0, 0.022, level, head, true);
      this.put(r.id, s, 'frame', from - 0.09, to + 0.09, 0, 0.022, head, head + 0.09);
      r.openings.push({ wall: s, from, to, kind: 'door', y: level, head, leadsTo: r === a ? bId : aId });
    }
    const mid = round((d0 + d1) / 2);
    this.h.doorways.push({ a: aId, b: bId, pos: flat ? [at, level, mid] : [mid, level, at], width, height: HEAD });
    if (!leaves) return;
    const [r, s] = leaves[0] === 'a' ? [a, side] : [b, flip[side]], w = width / 2;
    for (const [p, q, hinge] of [[from - w - 0.02, from - 0.02, from], [to + 0.02, to + w + 0.02, to]].slice(0, leaves.length === 1 ? 2 : 1) as [number, number, number][]) this.leaf(r.id, s, p, q, hinge, level);
  }

  /** A door lying open against a wall: painted wood with a small window, a push plate and a kick plate. */
  private leaf(id: string, side: Side, a0: number, a1: number, hinge: number, level: number): void {
    const y0 = level + 0.015, y1 = level + HEAD - 0.02, d0 = 0.035, d1 = 0.08, far = Math.abs(a0 - hinge) < Math.abs(a1 - hinge) ? a1 : a0, s = Math.sign(hinge - far);
    const b = this.put(id, side, 'door', a0, a1, d0, d1, y0, y1, true), mid = (a0 + a1) / 2;
    this.put(id, side, 'dark', mid - 0.14, mid + 0.14, d1, d1 + 0.003, level + 1.35, level + 1.85);
    for (const [p, q, u, v] of [[-0.17, -0.14, 1.32, 1.88], [0.14, 0.17, 1.32, 1.88], [-0.14, 0.14, 1.85, 1.88], [-0.14, 0.14, 1.32, 1.35]] as const) this.put(id, side, 'frame', mid + p, mid + q, d1, d1 + 0.012, level + u, level + v);
    this.put(id, side, 'steel', a0 + 0.03, a1 - 0.03, d1, d1 + 0.004, level + 0.04, level + 0.28);
    this.put(id, side, 'steel', Math.min(far + s * 0.05, far + s * 0.14), Math.max(far + s * 0.05, far + s * 0.14), d1, d1 + 0.005, level + 0.95, level + 1.25);
    const c = this.onWall(this.get(id), side, a0, a1, 0, d1 + 0.01, level, y1);
    this.solid(c.min, c.max);
    this.block(id, [b.min[0] - 0.02, b.max[0] + 0.02], [b.min[2] - 0.02, b.max[2] + 0.02], level, HEAD);
  }

  /** A tall steel-framed window through an outside wall. Some panes are gone, and some windows are boarded up. */
  window(id: string, side: Side, at: number, width: number, sill: number, head: number, boarded = false): void {
    const c = this.get(id), flat = side === 'n' || side === 's', out = side === 'e' || side === 's' ? 1 : -1;
    const inner = side === 'n' ? c.min[2] : side === 's' ? c.max[2] : side === 'w' ? c.min[0] : c.max[0], outer = round(inner + out * OUT);
    const d0 = Math.min(inner, outer), d1 = Math.max(inner, outer), from = round(at - width / 2), to = round(at + width / 2);
    this.hollow(id, flat ? [from, sill, d0] : [d0, sill, from], flat ? [to, head, d1] : [d1, head, to], { wall: 'plaster', floor: 'step', ceiling: 'plaster' }, true);
    c.openings.push({ wall: side, from, to, kind: 'window', y: sill, head });
    const cols = Math.max(2, Math.round(width / 0.42)), rows = Math.max(2, Math.round((head - sill) / 0.5)), D = -0.3;
    const cell = (i: number) => from + ((to - from) * i) / cols, line = (j: number) => sill + ((head - sill) * j) / rows;
    for (let i = 0; i <= cols; i++) this.put(id, side, 'frame', cell(i) - 0.018, cell(i) + 0.018, D - 0.025, D + 0.025, sill, head, true);
    for (let j = 0; j <= rows; j++) this.put(id, side, 'frame', from, to, D - 0.022, D + 0.022, line(j) - 0.018, line(j) + 0.018);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (this.rnd() > 0.16) this.put(id, side, 'glass', cell(i), cell(i + 1), D - 0.003, D + 0.003, line(j), line(j + 1));
    this.put(id, side, 'step', from - 0.08, to + 0.08, -0.26, 0.09, sill - 0.05, sill + 0.005);
    if (!boarded) return;
    const n = Math.round((head - sill) / 0.34);
    for (let i = 0; i < n; i++) {
      if (this.rnd() < 0.2) continue;
      const y = sill + 0.05 + (i * (head - sill - 0.1)) / n, tilt = (this.rnd() - 0.5) * 0.14, z = i % 2 ? 0.026 : 0.004, h = 0.2 + this.rnd() * 0.05;
      const p = (a: number, d: number, v: number): V3 => this.onWall(c, side, a, a, d, d, v, v).min, a0 = from - 0.14, a1 = to + 0.14;
      this.wedge(id, 'boards', [p(a0, z, y - tilt), p(a1, z, y + tilt), p(a1, z + 0.022, y + tilt), p(a0, z + 0.022, y - tilt)], [p(a0, z, y + h - tilt), p(a1, z, y + h + tilt), p(a1, z + 0.022, y + h + tilt), p(a0, z + 0.022, y + h - tilt)], false);
    }
  }

  // ---- stairs
  /** A straight flight along z, from the foot at `from` to the top at `to`. */
  flight(group: string, name: string, x0: number, x1: number, from: number, to: number, lo: number, hi: number, filled: boolean): void {
    const n = Math.round((hi - lo) / 0.165), rise = (hi - lo) / n, going = (to - from) / n, dir = Math.sign(to - from);
    this.h.flights.push({ name, rise: hi - lo, run: Math.abs(to - from) });
    for (let i = 1; i <= n; i++) {
      const a0 = from + (i - 1) * going, a1 = from + i * going, y = lo + i * rise;
      this.box(group, 'concrete', [x0, filled ? lo : y - rise - 0.16, Math.min(a0, a1)], [x1, y - 0.03, Math.max(a0, a1)]);
      this.box(group, 'step', [x0, y - 0.03, Math.min(a0 - dir * 0.02, a1)], [x1, y, Math.max(a0 - dir * 0.02, a1)]);
      this.box(group, 'skirting', [x0 + 0.02, y - 0.01, Math.min(a0 - dir * 0.022, a0 + dir * 0.03)], [x1 - 0.02, y + 0.004, Math.max(a0 - dir * 0.022, a0 + dir * 0.03)]);
    }
    // People walk a smooth ramp through the middle of the treads.
    const r0 = from - going / 2, r1 = to - going / 2, quad = (y0: number, y1: number): V3[] => [[x0, y0, r0], [x1, y0, r0], [x1, y1, r1], [x0, y1, r1]];
    this.solidWedge(filled ? quad(lo - 0.1, lo - 0.1) : quad(lo - 0.4, hi - 0.4), quad(lo, hi));
    this.solid([x0, filled ? lo : hi - 0.4, Math.min(r1, to)], [x1, hi, Math.max(r1, to)]);
  }

  /** A slab of floor between stairs. */
  slab(group: string, x0: number, x1: number, z0: number, z1: number, top: number, thick = 0.3): void {
    this.box(group, 'ceiling', [x0, top - thick, z0], [x1, top - 0.03, z1]);
    this.box(group, 'step', [x0, top - 0.03, z0], [x1, top, z1]);
    this.solid([x0, top - thick, z0], [x1, top, z1]);
  }

  /** Two flights a storey round a wall, from the cellar to the top. The doors are at the south end. */
  stairwell(id: string): void {
    const c = this.get(id), [x0, x1] = [c.min[0], c.max[0]], cx = round((x0 + x1) / 2), n = c.min[2], land = -3.3, turn = -6.8, w = 0.1;
    for (const [k, y] of [CELLAR, G].entries()) {
      const mid = y + STOREY / 2;
      this.flight(id, `${id} ${k * 2 + 1}`, x0, cx - w, land, turn, y, mid, k === 0);
      this.flight(id, `${id} ${k * 2 + 2}`, cx + w, x1, turn, land, mid, y + STOREY, false);
      if (k === 0) {
        this.both(id, 'concrete', [x0, y, n], [x1, mid - 0.03, turn]);
        this.box(id, 'step', [x0, mid - 0.03, n], [x1, mid, turn]);
        this.solid([x0, mid - 0.1, n], [x1, mid, turn]);
      } else this.slab(id, x0, x1, n, turn, mid, 0.25);
      this.slab(id, x0, x1, land, c.max[2], y + STOREY);
    }
    this.both(id, 'cream', [cx - w, CELLAR, turn], [cx + w, c.max[1], land]);
    for (const x of [cx - w - 0.06, cx + w + 0.06]) for (const y of [CELLAR, G]) {
      const up = x < cx ? [y, y + STOREY / 2] : [y + STOREY / 2, y + STOREY], [a, b] = x < cx ? [land, turn] : [turn, land];
      this.pipe(id, 'planks', [x, up[0]! + 0.95, a], [x, up[1]! + 0.95, b], 0.03);
    }
    // Nothing climbs on from the top, so a rail guards that edge.
    this.rail(id, [x0, UPPER, land + 0.05], [cx - w, UPPER, land + 0.05]);
    this.block(id, [x0, x1], [n, c.max[2]], CELLAR, 12);
  }

  /** The solid part of a sloping balustrade along z: a sharp ridge on top, so that nobody stands on it and no bot plans to. */
  ridge(x0: number, x1: number, [z0, a0, b0]: V3, [z1, a1, b1]: V3): void {
    const mid = (x0 + x1) / 2, ring = (p: number, q: number, u: number, v: number): V3[] => [[p, u, z0], [q, u, z0], [q, v, z1], [p, v, z1]];
    this.solidWedge(ring(x0, x1, a0, a1), ring(x0, x1, b0, b1));
    this.solidWedge(ring(x0, x1, b0 - 0.02, b1 - 0.02), ring(mid - 0.005, mid + 0.005, b0 + 0.2, b1 + 0.2));
  }

  /** A railing of iron bars with a wooden handrail. */
  rail(group: string, p: V3, q: V3): void {
    const length = Math.hypot(q[0] - p[0], q[2] - p[2]), alongX = Math.abs(q[0] - p[0]) > Math.abs(q[2] - p[2]), at = (t: number, up: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + up, p[2] + (q[2] - p[2]) * t];
    this.pipe(group, 'planks', at(0, RAIL - 0.03), at(1, RAIL - 0.03), 0.032);
    this.pipe(group, 'rust', at(0, 0.12), at(1, 0.12), 0.014, 6);
    this.pipe(group, 'rust', at(0, RAIL - 0.12), at(1, RAIL - 0.12), 0.014, 6);
    const n = Math.max(2, Math.round(length / 0.13));
    for (let i = 0; i <= n; i++) this.pipe(group, 'rust', at(i / n, i % 9 ? 0.12 : 0), at(i / n, RAIL - (i % 9 ? 0.12 : 0.03)), i % 9 ? 0.008 : 0.02, i % 9 ? 4 : 6);
    const w = 0.04, off = (v: V3, s: number, up: number): V3 => (alongX ? [v[0], v[1] + up, v[2] + s * w] : [v[0] + s * w, v[1] + up, v[2]]);
    const strip = (up: number) => [off(p, -1, up), off(p, 1, up), off(q, 1, up), off(q, -1, up)];
    this.solidWedge(strip(-0.05), strip(RAIL));
  }

  /** A wall that does not reach the ceiling, with a rail along its top. */
  partition(id: string, x: [number, number], z: [number, number], high: number, surface: SurfaceId, glazed = 0): void {
    const y = this.get(id).min[1];
    this.box(id, surface, [x[0], y, z[0]], [x[1], y + high, z[1]]);
    this.box(id, 'frame', [x[0] - 0.02, y + high, z[0] - 0.02], [x[1] + 0.02, y + high + 0.05, z[1] + 0.02]);
    if (glazed) {
      const alongX = x[1] - x[0] > z[1] - z[0], top = y + high + 0.05 + glazed, len = alongX ? x[1] - x[0] : z[1] - z[0], n = Math.max(1, Math.round(len / 0.7));
      const mx = (x[0] + x[1]) / 2, mz = (z[0] + z[1]) / 2, a = alongX ? x[0] : z[0];
      const bar = (p: number, q: number, y0: number, y1: number, s: SurfaceId, t: number) => this.box(id, s, alongX ? [p, y0, mz - t] : [mx - t, y0, p], alongX ? [q, y1, mz + t] : [mx + t, y1, q]);
      for (let i = 0; i <= n; i++) bar(a + (len * i) / n - (i ? 0.02 : 0) - (i === n ? 0.02 : 0), a + (len * i) / n + (i === n ? 0 : 0.02), y + high + 0.05, top, 'frame', 0.025);
      for (let i = 0; i < n; i++) if (this.rnd() > 0.2) bar(a + (len * i) / n, a + (len * (i + 1)) / n, y + high + 0.05, top, 'glass', 0.003);
      bar(a, a + len, top, top + 0.05, 'frame', 0.03);
    }
    this.solid([x[0], y, z[0]], [x[1], y + high + 0.05 + (glazed ? glazed + 0.05 : 0), z[1]]);
    this.block(id, x, z, y, 3);
  }

  // ---- fittings and light
  /** Puts a fitting in a room; `solid` is its width, height and depth if people bump into it. */
  fit(fitting: Fitting, room: string, pos: V3, yaw = 0, solid?: V3): void {
    this.h.fittings.push({ fitting, room, pos: pos.map(round) as V3, yaw });
    if (!solid) return;
    const c = Math.abs(Math.cos(yaw)) > 0.5, hx = (c ? solid[0] : solid[2]) / 2, hz = (c ? solid[2] : solid[0]) / 2;
    this.solid([pos[0] - hx, pos[1], pos[2] - hz], [pos[0] + hx, pos[1] + solid[1], pos[2] + hz]);
    this.block(room, [pos[0] - hx, pos[0] + hx], [pos[2] - hz, pos[2] + hz], pos[1], solid[1]);
  }

  /** A fitting with its back to a wall. */
  fitWall(fitting: Fitting, id: string, side: Side, along: number, size: V3, y = 0, solid = true): void {
    const c = this.get(id), b = this.onWall(c, side, along, along, size[2] / 2, size[2] / 2, c.min[1] + y, c.min[1] + y);
    this.fit(fitting, id, b.min, FACING[side], solid ? size : undefined);
  }

  lamp(room: string, pos: V3, candela: number, range: number, color: V3 = COLD, flicker = 0): void {
    this.h.lamps.push({ room, pos: pos.map(round) as V3, color, candela, range, flicker });
  }

  /** A fluorescent tube under the ceiling. Dead ones only hang there. */
  strip(id: string, x: number, z: number, along: 'x' | 'z', candela: number, range = 9, flicker = 0, floor = this.get(id).min[1]): void {
    const y = floor + HIGH;
    this.fit(candela ? 'strip' : 'stripDead', id, [x, y, z], along === 'x' ? 0 : Math.PI / 2);
    if (candela) this.lamp(id, [x, y - 0.45, z], candela, range, COLD, flicker);
  }

  block(id: string, x: [number, number], z: [number, number], floor = this.get(id).min[1], high = 3): void {
    this.get(id).blocked.push({ min: [Math.min(...x), floor, Math.min(...z)], max: [Math.max(...x), floor + high, Math.max(...z)] });
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number, floor = this.get(room).min[1]): void {
    this.h.spawns[kind].push({ pos: [x, floor + 0.05, z], yaw, room });
    this.block(room, [x - 0.6, x + 0.6], [z - 0.6, z + 0.6], floor, 2);
  }

  // ---- finishing
  /** Splits the walls of a room into skirting, a dark lower part, a painted line and the light part above. */
  finish(f: PlanFace, wall: SurfaceId): PlanFace[] {
    const tone = TWO_TONE[f.group], [a, b, c, d] = f.corners as [V3, V3, V3, V3];
    if (!tone || f.surface !== wall || Math.abs(c[1] - b[1]) < 1e-6) return [f];
    const room = this.get(f.group), cuts: { from: number; to: number; surface: SurfaceId }[] = [], high = tone.high ?? DADO;
    for (const y of tone.floors ?? [room.min[1]]) cuts.push({ from: y, to: y + 0.13, surface: 'skirting' }, { from: y + 0.13, to: y + high, surface: tone.low }, { from: y + high, to: y + high + 0.045, surface: 'line' });
    const out: PlanFace[] = [], add = (y0: number, y1: number, surface: SurfaceId) => {
      if (y1 - y0 > 1e-4) out.push({ group: f.group, surface, corners: [[a[0], y0, a[2]], [b[0], y0, b[2]], [c[0], y1, c[2]], [d[0], y1, d[2]]] });
    };
    let y = a[1];
    for (const cut of cuts) {
      const from = Math.max(y, cut.from), to = Math.min(c[1], cut.to);
      if (to <= from) continue;
      add(y, from, wall);
      add(from, to, cut.surface);
      y = to;
    }
    add(y, c[1], wall);
    return out;
  }

  /** Water marks down the walls, and dirt on floors and ceilings, kept inside each face so that none hangs over an edge. */
  weather(f: PlanFace): void {
    const [a, b, c, d] = f.corners as [V3, V3, V3, V3], level = Math.abs(c[1] - b[1]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    const lift = 0.004, put = (corners: V3[], kind: 'leak' | 'stain', i: number) => this.h.decals.push({ group: f.group, kind, corners, part: [(i % 2) / 2, Math.floor(i / 2) / 2, (i % 2) / 2 + 0.5, Math.floor(i / 2) / 2 + 0.5] });
    if (level) {
      const up = f.surface === 'ceiling' || f.surface === 'concrete' ? -1 : 1, xs = f.corners.map((p) => p[0]), zs = f.corners.map((p) => p[2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), n = Math.round(((x1 - x0) * (z1 - z0)) / 7);
      if (x1 - x0 < 1.6 || z1 - z0 < 1.6) return;
      for (let i = 0; i < n; i++) {
        const w = Math.min(x1 - x0, 1.3 + this.rnd() * 2.2), l = Math.min(z1 - z0, 1.3 + this.rnd() * 2.2), x = x0 + this.rnd() * (x1 - x0 - w), z = z0 + this.rnd() * (z1 - z0 - l), y = a[1] + up * (lift + i * 0.0006);
        const ring: V3[] = [[x, y, z + l], [x + w, y, z + l], [x + w, y, z], [x, y, z]];
        put(up === 1 ? ring : ring.reverse(), 'stain', Math.floor(this.rnd() * 4));
      }
      return;
    }
    const wide = Math.hypot(b[0] - a[0], b[2] - a[2]), tall = d[1] - a[1], ux = (b[0] - a[0]) / wide, uz = (b[2] - a[2]) / wide;
    if (wide < 0.9 || tall < 1.2) return;
    // Dirt has crept up from the floor too.
    if (tall > 2) for (let i = 0; i < Math.round(wide / 2.2); i++) {
      const w = Math.min(wide, 1 + this.rnd() * 1.5), h = 0.7 + this.rnd() * 0.9, s = this.rnd() * (wide - w), off = lift + 0.001 + i * 0.0006, y0 = a[1] + 0.02 + this.rnd() * 0.5;
      const p = (t: number, y: number): V3 => [a[0] + ux * t - uz * off, y, a[2] + uz * t + ux * off];
      put([p(s, y0), p(s + w, y0), p(s + w, y0 + h), p(s, y0 + h)], 'stain', Math.floor(this.rnd() * 4));
    }
    for (let i = 0; i < Math.max(1, Math.round(wide / 3)); i++) {
      if (this.rnd() < 0.25) continue;
      const w = Math.min(wide, 0.8 + this.rnd() * 1.6), h = Math.min(tall, 1.1 + this.rnd() * 1.7), s = this.rnd() * (wide - w), y1 = d[1], off = lift + i * 0.0006;
      const p = (t: number, y: number): V3 => [a[0] + ux * t - uz * off, y, a[2] + uz * t + ux * off];
      put([p(s, y1 - h), p(s + w, y1 - h), p(s + w, y1), p(s, y1)], 'leak', Math.floor(this.rnd() * 4));
    }
  }
}

export function planHospital(): Hospital {
  const p = new Plan(), D = CELLAR, U = UPPER, TOP = round(U + HIGH);

  // ---- the building
  p.mass([-X - OUT, X + OUT], [G, TOP + 0.6], [-Z - OUT, Z + OUT]);
  p.mass([-X - OUT, X + OUT], [D - 0.4, G], [-Z - OUT, Z + OUT]);

  // ---- rooms
  const corridor: [number, number] = [-1.5, 1.5], north: [number, number] = [-Z, -1.8], south: [number, number] = [1.8, Z], well: [number, number] = [-8.3, -1.8];
  const west: [number, number] = [-X, -6.3], east: [number, number] = [6.3, X], full: [number, number] = [D, TOP], tall: [number, number] = [G, TOP];
  p.room('hall', 'hall', 'Entrance hall', 0, [-6, 6], [-1.5, Z], 'cream', 'check', 'ceiling', tall);
  p.room('w_corridor', 'corridor', 'West corridor', 0, west, corridor, 'cream', 'check');
  p.room('e_corridor', 'corridor', 'East corridor', 0, east, corridor, 'cream', 'check');
  p.room('w_stair', 'stairs', 'West stairs', -1, [-9.8, -6.3], well, 'cream', 'cellarFloor', 'ceiling', full);
  p.room('e_stair', 'stairs', 'East stairs', -1, [6.3, 9.8], well, 'cream', 'cellarFloor', 'ceiling', full);
  p.room('theatre', 'theatre', 'Operating theatre', 0, [-6, 6], [-Z, -5.3], 'cream', 'wetTiles', 'ceiling', tall);
  p.room('scrub', 'theatre', 'Scrub room', 0, [-6, 6], [-5, -1.8], 'cream', 'wetTiles');
  p.room('prep', 'theatre', 'Preparation room', 0, [-9.8, -6.3], [-Z, -8.6], 'cream', 'wetTiles');
  p.room('recovery', 'theatre', 'Recovery room', 0, [6.3, 9.8], [-Z, -8.6], 'cream', 'wetTiles');
  p.room('ward_1', 'ward', 'Ward 1', 0, [-X, -10.1], north, 'cream', 'lino');
  p.room('xray', 'clinic', 'X-ray room', 0, [-X, -15.2], [1.8, 6.7], 'cream', 'lino');
  p.room('records', 'office', 'Records office', 0, [-X, -15.2], [7, Z], 'cream', 'lino');
  p.room('waiting', 'clinic', 'Waiting room', 0, [-14.9, -6.3], south, 'cream', 'lino');
  p.room('lab', 'clinic', 'Laboratory', 0, [10.1, 15.7], north, 'cream', 'wetTiles');
  p.room('pharmacy', 'clinic', 'Pharmacy', 0, [16, X], north, 'cream', 'check');
  p.room('canteen', 'service', 'Canteen', 0, [6.3, 14.9], south, 'cream', 'check');
  p.room('kitchen', 'service', 'Kitchen', 0, [15.2, X], south, 'cream', 'wetTiles');
  p.room('w_landing', 'corridor', 'Upper west corridor', 1, west, corridor, 'cream', 'lino');
  p.room('e_landing', 'corridor', 'Upper east corridor', 1, east, corridor, 'cream', 'lino');
  p.room('gallery', 'theatre', 'Viewing gallery', 1, [-6, 6], [-5, -1.8], 'cream', 'planks');
  p.room('ward_2', 'ward', "Children's ward", 1, [-X, -10.1], north, 'cream', 'lino');
  p.room('ward_3', 'ward', 'Ward 3', 1, [10.1, 15.7], north, 'cream', 'lino');
  p.room('side_ward', 'ward', 'Side ward', 1, [16, X], north, 'cream', 'lino');
  p.room('office', 'office', "Director's office", 1, [-X, -15.2], south, 'cream', 'planks');
  p.room('day_room', 'ward', 'Day room', 1, [-14.9, -6.3], south, 'cream', 'planks');
  p.room('chapel', 'chapel', 'Chapel', 1, [6.3, 14.9], south, 'plaster', 'planks');
  p.room('baths', 'service', 'Bathrooms', 1, [15.2, X], south, 'cream', 'wetTiles');
  p.room('tunnel', 'cellar', 'Flooded tunnel', -1, [-9.8, 9.8], corridor, 'concrete', 'cellarFloor', 'concrete');
  p.room('boiler', 'cellar', 'Boiler room', -1, [-X, -10.1], [-6, 6], 'concrete', 'cellarFloor', 'concrete');
  p.room('cold_store', 'cellar', 'Cold store', -1, [-6, 6], [-10, -1.8], 'concrete', 'cellarFloor', 'concrete');
  p.room('store', 'cellar', 'Flooded store', -1, [-9.8, 9.8], [1.8, 9], 'concrete', 'cellarFloor', 'concrete');
  p.room('laundry', 'cellar', 'Laundry', -1, [10.1, X], [-1.5, Z], 'concrete', 'cellarFloor', 'concrete');

  // ---- doorways: ground floor
  p.door('hall', 'w_corridor', 0, G, 2.2);
  p.door('hall', 'e_corridor', 0, G, 2.2);
  p.door('hall', 'waiting', 4.6, G, 1.8, 'b');
  p.door('hall', 'waiting', 10, G, 1.8);
  p.door('hall', 'canteen', 4.6, G, 1.8, 'b');
  p.door('hall', 'canteen', 10, G, 1.8);
  p.door('hall', 'scrub', -3.4, G, 1.6, 'b1');
  p.door('hall', 'scrub', 3.4, G, 1.6, 'b1');
  p.door('scrub', 'theatre', -1.6, G, 1.8, 'b');
  p.door('scrub', 'theatre', 3.6, G, 1.6);
  p.door('theatre', 'prep', -10.2, G, 1.6);
  p.door('theatre', 'recovery', -10.2, G, 1.6);
  p.door('prep', 'ward_1', -10.2, G, 1.6, 'b');
  p.door('recovery', 'lab', -10.2, G, 1.6, 'b1');
  p.door('w_corridor', 'w_stair', -8, G, 1.6);
  p.door('e_corridor', 'e_stair', 8, G, 1.6);
  p.door('w_corridor', 'ward_1', -12.8, G, 1.6, 'b');
  p.door('w_corridor', 'ward_1', -19.4, G, 1.6, 'b');
  p.door('w_corridor', 'waiting', -9.6, G, 1.8);
  p.door('w_corridor', 'xray', -18.6, G, 1.5, 'b1');
  p.door('xray', 'records', -20.6, G, 1.4);
  p.door('records', 'waiting', 10, G, 1.5, 'a1');
  p.door('e_corridor', 'lab', 12.6, G, 1.6, 'b1');
  p.door('e_corridor', 'pharmacy', 18.8, G, 1.6, 'b1');
  p.door('lab', 'pharmacy', -9.4, G, 1.5);
  p.door('e_corridor', 'canteen', 9.6, G, 1.8, 'b');
  p.door('e_corridor', 'kitchen', 17.4, G, 1.6);
  p.door('canteen', 'kitchen', 8.6, G, 1.6, 'b1');
  // ---- the floor above
  p.door('hall', 'w_landing', 0, U, 2.2);
  p.door('hall', 'e_landing', 0, U, 2.2);
  p.door('hall', 'gallery', -3.6, U, 1.5);
  p.door('hall', 'gallery', 3.6, U, 1.5);
  p.door('w_landing', 'w_stair', -8, U, 1.6);
  p.door('e_landing', 'e_stair', 8, U, 1.6);
  p.door('w_landing', 'ward_2', -12.8, U, 1.6, 'b');
  p.door('w_landing', 'ward_2', -19.4, U, 1.6);
  p.door('w_landing', 'day_room', -9.6, U, 1.8, 'b');
  p.door('w_landing', 'office', -18.6, U, 1.5, 'b1');
  p.door('office', 'day_room', 9.6, U, 1.5);
  p.door('e_landing', 'ward_3', 12.6, U, 1.6, 'b1');
  p.door('e_landing', 'side_ward', 18.8, U, 1.6, 'b1');
  p.door('ward_3', 'side_ward', -9.4, U, 1.5);
  p.door('e_landing', 'chapel', 10.6, U, 1.8, 'b');
  p.door('e_landing', 'baths', 18.4, U, 1.6);
  p.door('chapel', 'baths', 9.6, U, 1.4);
  // ---- the cellar
  p.door('w_stair', 'tunnel', -8, D, 1.6);
  p.door('e_stair', 'tunnel', 8, D, 1.6);
  p.door('tunnel', 'boiler', 0, D, 1.8);
  p.door('tunnel', 'laundry', 0, D, 1.8);
  p.door('tunnel', 'cold_store', -3.4, D, 1.6);
  p.door('tunnel', 'cold_store', 3.4, D, 1.6);
  p.door('tunnel', 'store', -4.4, D, 1.6);
  p.door('tunnel', 'store', 4.4, D, 1.6);
  p.door('store', 'boiler', 4, D, 1.6);
  p.door('store', 'laundry', 5.4, D, 1.6);

  // ---- windows. The moon stands in the south, so those are the ones that throw light on the floor.
  const pane = (id: string, side: Side, at: number, w = 1.5, boarded = false, low = 1) => {
    const y = p.get(id).min[1];
    p.window(id, side, at, w, round(y + low), round(y + 2.95), boarded);
  };
  for (const [i, x] of [-20.2, -16.1, -12].entries()) { pane('ward_1', 'n', x, 1.6, i === 1); pane('ward_2', 'n', x, 1.6, i === 2); }
  pane('ward_1', 'w', -9.4, 1.6);
  pane('ward_1', 'w', -4.6, 1.6, true);
  pane('ward_2', 'w', -9.4, 1.6);
  pane('ward_2', 'w', -4.6, 1.6);
  pane('w_corridor', 'w', 0, 1.4);
  pane('w_landing', 'w', 0, 1.4);
  pane('e_corridor', 'e', 0, 1.4, true);
  pane('e_landing', 'e', 0, 1.4);
  pane('xray', 'w', 4.2, 1.2, true);
  pane('records', 'w', 9.4, 1.4);
  pane('records', 's', -18.6, 1.6);
  pane('waiting', 's', -12.8, 1.8);
  pane('waiting', 's', -8.6, 1.8, true);
  pane('canteen', 's', 8.4, 1.8);
  pane('canteen', 's', 12.6, 1.8);
  pane('kitchen', 's', 18.4, 1.6, true, 1.25);
  pane('lab', 'n', 12.9, 1.8);
  pane('pharmacy', 'n', 19, 1.6, true);
  pane('pharmacy', 'e', -6, 1.4);
  pane('ward_3', 'n', 12.9, 1.8);
  pane('side_ward', 'n', 19, 1.6);
  pane('side_ward', 'e', -5.4, 1.6);
  pane('office', 'w', 6.6, 1.6);
  pane('office', 's', -18.6, 1.8);
  pane('day_room', 's', -12.8, 1.9);
  pane('day_room', 's', -8.6, 1.9);
  pane('chapel', 's', 8.2, 1.1, false, 0.9);
  pane('chapel', 's', 10.6, 1.1, false, 0.9);
  pane('chapel', 's', 13, 1.1, false, 0.9);
  pane('baths', 's', 18.6, 1.6, false, 1.3);
  pane('baths', 'e', 5.4, 1.4, false, 1.3);
  for (const x of [-4.2, 0, 4.2]) p.window('hall', 's', x, 1.9, 4, 6.7);
  for (const x of [-4.4, 4.4]) p.window('hall', 's', x, 1.4, 1, 2.95, x < 0);

  // ---- entrance hall: a wide stair up to a bridge between the two corridors
  {
    const h = 'hall', w = 1.6, foot = 8.2, top = 1.5;
    p.box(h, 'ceiling', [-6, U - 0.4, -1.5], [6, U - 0.02, top]);
    p.box(h, 'lino', [-6, U - 0.02, -1.5], [6, U, top]);
    p.box(h, 'frame', [-6, U - 0.44, top], [6, U + 0.02, top + 0.04]);
    p.solid([-6, U - 0.4, -1.5], [6, U, top]);
    p.flight(h, 'grand stair', -w, w, foot, top, G, U, true);
    for (const s of [-1, 1]) {
      const x0 = Math.min(s * w, s * (w + 0.18)), x1 = Math.max(s * w, s * (w + 0.18)), ring = (a: number, b: number): V3[] => [[x0, a, foot], [x1, a, foot], [x1, b, top], [x0, b, top]];
      // A solid balustrade that climbs with the steps.
      p.wedge(h, 'green', ring(G, G), ring(G + 0.95, U + 0.95));
      p.ridge(x0, x1, [foot, G, G + 1.02], [top, G, U + 1.02]);
      p.wedge(h, 'planks', ring(G + 0.95, U + 0.95).map(([x, y, z]) => [x + (x === x0 ? -0.03 : 0.03), y, z] as V3), ring(G + 1.02, U + 1.02).map(([x, y, z]) => [x + (x === x0 ? -0.03 : 0.03), y, z] as V3));
      const nx = s * (w + 0.09), nz = foot + 0.12;
      p.both(h, 'green', [nx - 0.15, G, nz - 0.15], [nx + 0.15, G + 1.2, nz + 0.15]);
      p.box(h, 'planks', [nx - 0.18, G + 1.2, nz - 0.18], [nx + 0.18, G + 1.27, nz + 0.18]);
      p.rail(h, [s * 6, U, top + 0.02], [s * (w + 0.18), U, top + 0.02]);
      p.block(h, [Math.min(s * w, s * 1.95), Math.max(s * w, s * 1.95)], [top, foot + 0.4], G, 6);
    }
    p.block(h, [-w, w], [top, foot + 1.1], G, 6);
    // The way out: doors with a chain through the handles.
    p.box(h, 'frame', [-1.35, 0, 11.93], [1.35, 2.75, 12]);
    for (const s of [-1, 1]) {
      p.box(h, 'door', [Math.min(s * 0.012, s * 1.22), 0.02, 11.88], [Math.max(s * 0.012, s * 1.22), 2.6, 11.94], true);
      p.box(h, 'dark', [Math.min(s * 0.3, s * 0.95), 1.15, 11.875], [Math.max(s * 0.3, s * 0.95), 2.3, 11.885]);
      p.box(h, 'steel', [Math.min(s * 0.06, s * 1.18), 0.05, 11.874], [Math.max(s * 0.06, s * 1.18), 0.3, 11.882]);
      p.pipe(h, 'steel', [s * 0.14, 0.95, 11.8], [s * 0.14, 1.35, 11.8], 0.016);
      for (const y of [0.97, 1.33]) p.pipe(h, 'steel', [s * 0.14, y, 11.8], [s * 0.14, y, 11.88], 0.012, 6);
    }
    for (let i = 0; i < 9; i++) p.pipe(h, 'rust', [-0.18 + i * 0.04, 1.14 - Math.sin((i / 9) * Math.PI) * 0.09, 11.77 + (i % 2) * 0.012], [-0.14 + i * 0.04, 1.14 - Math.sin(((i + 1) / 9) * Math.PI) * 0.09, 11.77 + (i % 2) * 0.012], 0.011, 6);
    p.solid([-1.35, 0, 11.74], [1.35, 2.75, 12]);
    p.block(h, [-1.35, 1.35], [11.4, 12]);
    p.fit('counter', h, [-4.3, G, 7.4], Math.PI / 2, [3, 1.12, 0.75]);
    p.decal(h, 's', 'sign', -0.8, 0.8, 2.84, 3.24, [0, 7 / 8, 0.5, 1], 0.01);
    for (const x of [-3, 3]) p.fit('pendant', h, [x, TOP, 6], 0);
    p.lamp(h, [-3, 5.1, 6], 15, 12, WARM);
    p.lamp(h, [3, 5.1, 6], 11, 12, WARM, 0.25);
    p.strip(h, 0, 0, 'x', 13, 10, 0, U);
    // Under the bridge.
    p.fit('strip', h, [0, U - 0.4, 0], 0);
    p.lamp(h, [0, 2.9, 0], 13, 10, COLD, 0.2);
  }

  // ---- stairs
  p.stairwell('w_stair');
  p.stairwell('e_stair');
  for (const [id, x] of [['w_stair', -8.05], ['e_stair', 8.05]] as const) {
    for (const [y, c] of [[D, 9], [G, 11], [U, 11]] as const) p.strip(id, x, -2.5, 'x', c, 8, y === D ? 0.25 : 0, y);
    p.fit('emergencyRed', id, [x, D + 3, -8.24], 0);
    p.lamp(id, [x, D + 3.2, -7.8], 5, 7, RED);
    p.fit('emergency', id, [x, G + 3, -8.24], 0);
    p.lamp(id, [x, G + 3.2, -7.8], 5, 7, AMBER);
  }
  // From the kitchen down to the laundry, along the outside wall.
  {
    const x0 = 20.6, foot = 9.6, top = 3.2, end = 7.7;
    p.hollow('kitchen', [x0, D + HIGH, top], [X, G, end], { wall: 'concrete', floor: 'step', ceiling: 'concrete' });
    p.flight('laundry', 'laundry stairs', x0, X, foot, top, D, G, true);
    // Its open side: a balustrade at the bottom, and a wall where the stairs pass the ceiling.
    const meet = 5.9, up = (z: number) => D + ((foot - z) / (foot - top)) * STOREY, bx = x0 - 0.18, ring = (h: number): V3[] => [[bx, up(foot) + h, foot], [x0, up(foot) + h, foot], [x0, up(meet) + h, meet], [bx, up(meet) + h, meet]];
    p.wedge('laundry', 'concrete', ring(0).map(([x, , z]) => [x, D, z] as V3), ring(0.95));
    p.wedge('laundry', 'rust', ring(0.95), ring(1.0));
    p.ridge(bx, x0, [foot, D, up(foot) + 1], [meet, D, up(meet) + 1]);
    p.both('laundry', 'concrete', [bx, D, top], [x0, D + HIGH, meet]);
    const e = x0 - 0.04;
    p.rail('kitchen', [e, G, top], [e, G, end + 0.04]);
    p.rail('kitchen', [e, G, end + 0.04], [X, G, end + 0.04]);
    // Smooth from the railing down past the floor's edge, so nothing wide can balance on it.
    p.solid([e - 0.04, D + HIGH, top], [e + 0.045, G + RAIL, end + 0.08]);
    p.solid([e, D + HIGH, end - 0.005], [X, G + RAIL, end + 0.08]);
    p.block('kitchen', [x0 - 0.2, X], [1.8, end + 0.2]);
    p.block('laundry', [x0 - 0.2, X], [top, foot + 1]);
  }

  // ---- theatre: a great lamp over the table, and glass for those who watched
  {
    const t = 'theatre';
    p.hollow('gallery', [-4.6, U + 0.95, -5.3], [4.6, U + 2.7, -5], { wall: 'frame', floor: 'step', ceiling: 'frame' }, true);
    for (let i = 0; i <= 6; i++) p.box('gallery', 'frame', [-4.6 + i * 1.53 - 0.03, U + 0.95, -5.19], [-4.6 + i * 1.53 + 0.03, U + 2.7, -5.11], true);
    for (let i = 0; i < 6; i++) if (i !== 4) p.box('gallery', 'glass', [-4.6 + i * 1.53, U + 0.95, -5.153], [-4.6 + (i + 1) * 1.53, U + 2.7, -5.147]);
    p.fit('theatreLamp', t, [0, TOP, -8.7], 0);
    p.lamp(t, [0, 2.2, -8.7], 24, 9, [1, 0.95, 0.82]);
    p.strip(t, -4, -11, 'z', 0, 0, 0, U);
    p.strip(t, 4, -6.6, 'z', 9, 9, 0.25, U);
    p.fitWall('lightBox', t, 'n', 3.6, [1.3, 0.6, 0.08], 1.35, false);
    p.lamp(t, [3.6, 1.65, -11.3], 5, 5, [0.8, 0.95, 1]);
    p.fitWall('sink', t, 's', 1.15, [0.7, 1.1, 0.5]);
    for (const x of [-4.2, -2.9, 0.1, 1.4]) p.fitWall('sink', 'scrub', 'n', x, [0.7, 1.1, 0.5]);
    p.strip('scrub', 0, -3.4, 'x', 11, 9);
    p.strip('gallery', -2.8, -3.4, 'x', 6, 8, 0.3);
    p.strip('gallery', 2.8, -3.4, 'x', 0);
  }

  // ---- corridors: ducts and pipes under the ceiling, some of the tubes still alight
  for (const [id, s] of [['w_corridor', -1], ['e_corridor', 1], ['w_landing', -1], ['e_landing', 1]] as const) {
    const y = p.get(id).min[1], x0 = Math.min(s * 6.3, s * X), x1 = Math.max(s * 6.3, s * X);
    p.box(id, 'duct', [x0, y + 2.86, -1.5], [x1, y + 3.22, -1.02]);
    for (let x = x0 + 1.2; x < x1; x += 2.4) p.box(id, 'rust', [x, y + 2.84, -1.5], [x + 0.05, y + 3.3, -1]);
    for (const [z, r] of [[1.36, 0.05], [1.22, 0.034]] as const) p.pipe(id, 'rust', [x0, y + 3.06, z], [x1, y + 3.06, z], r);
    const lit = { w_corridor: [12, 0, 12], e_corridor: [0, 11, 8], w_landing: [10, 11, 0], e_landing: [9, 0, 11] }[id], waver = { w_corridor: 2, e_corridor: 1, w_landing: 0, e_landing: 2 }[id];
    [9.2, 14, 19].forEach((x, i) => p.strip(id, s * x, 0.1, 'x', lit[i]!, 9, i === waver ? 0.3 : 0));
  }
  for (const [id, x, s] of [['w_corridor', -15.6, 's'], ['e_corridor', 14.6, 's'], ['w_landing', -15.6, 's'], ['e_landing', 14.6, 's']] as const) p.fitWall('radiator', id, s, x, [1.1, 0.72, 0.16]);

  // ---- wards: bays between half-height walls
  p.partition('ward_1', [-16.2, -16.08], [-Z, -8.9], 1.9, 'blue');
  p.partition('ward_1', [-13.2, -11.2], [-6.1, -5.98], 1.05, 'blue', 1);
  p.partition('ward_2', [-16.2, -16.08], [-Z, -8.9], 1.9, 'rose');
  p.partition('ward_3', [10.1, 12.6], [-7.2, -7.08], 1.9, 'green');
  p.partition('side_ward', [19.4, X], [-7.6, -7.48], 1.9, 'green');
  p.strip('ward_1', -19, -6.6, 'x', 12, 10);
  p.strip('ward_1', -12.8, -8.4, 'x', 8, 9, 0.3);
  p.strip('ward_1', -16, -4, 'x', 0);
  p.strip('ward_2', -13, -6.6, 'x', 10, 10);
  p.strip('ward_2', -19, -8, 'x', 0);
  p.fitWall('emergency', 'ward_2', 'w', -7, [0.3, 0.2, 0.12], 2.6, false);
  p.lamp('ward_2', [-21.4, U + 2.4, -7], 7, 9, AMBER);
  for (const id of ['ward_1', 'ward_2']) for (const x of [-20.2, -12]) p.fitWall('radiator', id, 'n', x, [1.1, 0.72, 0.16]);
  p.strip('ward_3', 13, -5, 'z', 10, 9);
  p.strip('ward_3', 13, -10, 'z', 0);
  p.strip('side_ward', 18, -4.6, 'z', 0);
  p.fitWall('emergency', 'side_ward', 'e', -9.6, [0.3, 0.2, 0.12], 2.6, false);
  p.lamp('side_ward', [21.4, U + 2.4, -9.6], 8, 10, AMBER);
  // Rain has brought down the ceiling here, and the moon looks in.
  {
    const x0 = 17, x1 = 19.2, z0 = -5.6, z1 = -3;
    p.hollow('side_ward', [x0, TOP, z0], [x1, TOP + 0.6, z1], { wall: 'concrete', floor: 'step', ceiling: 'concrete' }, true);
    for (const [i, x] of [17.3, 17.9, 18.5, 19].entries()) p.pipe('side_ward', 'boards', [x, TOP + 0.3, z0 - 0.1], [x + 0.05, TOP + (i === 1 ? -0.75 : 0.3), i === 1 ? z1 - 0.7 : z1 + 0.1], 0.05, 4);
    for (let i = 0; i < 60; i++) {
      const a = p.rnd() * 6.3, r = p.rnd() ** 0.7 * 1.1, w = 0.03 + p.rnd() ** 2 * 0.17, x = 18.1 + Math.cos(a) * r, z = -4.3 + Math.sin(a) * r, h = 0.03 + (1.1 - r) * 0.1 * p.rnd();
      // Broken lumps: four corners at uneven distances, leaning inwards to a tilted top.
      const spin = p.rnd() * 6.3, far = [0, 1, 2, 3].map(() => w * (0.75 + p.rnd() * 0.6)), corner = (k: number, s: number, y: number): V3 => [x + Math.cos(spin + k * 1.571) * far[k]! * s, y, z + Math.sin(spin + k * 1.571) * far[k]! * s];
      const lean = 0.5 + p.rnd() * 0.3, tops = [0, 1, 2, 3].map((k) => U + h + 0.02 + (k < 2 ? 0 : w * 0.35 * lean));
      p.wedge('side_ward', 'rubble', [0, 1, 2, 3].map((k) => corner(k, 1, U)), [0, 1, 2, 3].map((k) => corner(k, lean, tops[k]!)));
    }
  }

  // ---- clinics and offices
  p.fit('xrayMachine', 'xray', [-19.3, G, 4.2], 0, [2.1, 0.85, 0.8]);
  p.partition('xray', [-17.2, -17.08], [4.6, 6.7], 1.05, 'green', 1);
  p.fitWall('lightBox', 'xray', 's', -18.4, [1.3, 0.6, 0.08], 1.35, false);
  p.lamp('xray', [-18.4, 1.65, 6], 9, 8, [0.75, 0.93, 1]);
  p.strip('xray', -20, 3, 'x', 0);
  p.strip('records', -18.6, 9.4, 'x', 10, 9);
  p.fitWall('shelving', 'records', 'n', -17, [1.9, 2.1, 0.42]);
  p.strip('waiting', -12.6, 5, 'x', 11, 10);
  p.strip('waiting', -8.6, 8.6, 'x', 0);
  p.fitWall('radiator', 'waiting', 's', -12.8, [1.1, 0.72, 0.16]);
  p.lamp('waiting', [-7.4, 2.4, 8], 6, 9, AMBER);
  p.fitWall('emergency', 'waiting', 'e', 7.6, [0.3, 0.2, 0.12], 2.6, false);
  p.strip('lab', 12.9, -6, 'z', 12, 10);
  p.fitWall('sink', 'lab', 'w', -5, [0.7, 1.1, 0.5]);
  p.strip('pharmacy', 19, -4.4, 'x', 0);
  p.strip('pharmacy', 19, -9, 'x', 11, 10, 0.2);
  p.fitWall('shelving', 'pharmacy', 'w', -6, [1.9, 2.1, 0.42]);
  p.fitWall('shelving', 'pharmacy', 'n', 17.05, [1.9, 2.1, 0.42]);
  p.fit('counter', 'pharmacy', [19.8, G, -4.6], 0, [3, 1.12, 0.75]);
  p.strip('prep', -8, -10.2, 'x', 9, 7);
  p.strip('recovery', 8, -10.2, 'x', 8, 7, 0.25);
  p.fitWall('sink', 'prep', 'n', -7.2, [0.7, 1.1, 0.5]);

  // ---- canteen and kitchen
  p.strip('canteen', 8.8, 5, 'x', 10, 9);
  p.strip('canteen', 12.4, 9, 'x', 9, 9, 0.25);
  p.strip('kitchen', 17.6, 4.6, 'z', 12, 10);
  p.strip('kitchen', 18.6, 10, 'x', 0);
  p.fitWall('range', 'kitchen', 's', 20.6, [1.8, 0.95, 0.85]);
  p.fitWall('sink', 'kitchen', 'w', 5.4, [0.7, 1.1, 0.5]);
  p.fitWall('sink', 'kitchen', 'w', 6.2, [0.7, 1.1, 0.5]);
  p.fitWall('cooler', 'kitchen', 's', 16, [1.4, 2, 0.75]);

  // ---- upstairs: office, day room, chapel, baths
  p.strip('office', -18.6, 5, 'x', 0);
  p.lamp('office', [-18.4, U + 1.75, 7.2], 9, 9, WARM);
  p.fitWall('shelving', 'office', 'w', 9.8, [1.9, 2.1, 0.42]);
  p.fitWall('radiator', 'office', 's', -18.6, [1.1, 0.72, 0.16]);
  p.strip('day_room', -10.6, 5.6, 'x', 10, 10);
  p.strip('day_room', -13, 9.6, 'x', 0);
  p.fitWall('radiator', 'day_room', 's', -12.8, [1.1, 0.72, 0.16]);
  p.lamp('chapel', [10.6, U + 2.1, 10.2], 9, 9, WARM, 0.12);
  p.fit('pendant', 'chapel', [10.6, TOP, 6], 0);
  p.lamp('chapel', [10.6, U + 2, 6], 6, 9, WARM);
  // A low step for the altar end.
  p.both('chapel', 'planks', [6.3, U, 10.7], [14.9, U + 0.16, Z]);
  p.strip('baths', 18.6, 6, 'z', 11, 10, 0.2);
  for (const z of [3, 3.9, 4.8]) p.fitWall('sink', 'baths', 'w', z, [0.7, 1.1, 0.5]);
  p.partition('baths', [18.6, 18.72], [8, Z], 1.9, 'greenTiles');

  // ---- the cellar: boilers, pipes, and lamps in cages that somebody left on
  {
    p.fit('boiler', 'boiler', [-19.6, D, -3.6], 0, [3, 2.3, 1.7]);
    p.fit('boiler', 'boiler', [-15, D, -3.6], 0, [3, 2.3, 1.7]);
    for (const x of [-19.6, -15]) {
      p.pipe('boiler', 'rust', [x + 0.9, D + 2.2, -3.6], [x + 0.9, D + HIGH, -3.6], 0.16, 10);
      p.pipe('boiler', 'duct', [x - 0.7, D + 2.2, -3.6], [x - 0.7, D + 2.9, -3.6], 0.07);
    }
    p.pipe('boiler', 'duct', [-X, D + 2.9, -3.6], [-10.1, D + 2.9, -3.6], 0.09, 10);
    p.pipe('boiler', 'rust', [-X, D + 3.02, 5.5], [-10.1, D + 3.02, 5.5], 0.1, 10);
    p.pipe('boiler', 'rust', [-21.8, D, 5.7], [-21.8, D + 3, 5.7], 0.07);
    for (const [z, r] of [[-1.3, 0.1], [-1.06, 0.07], [1.3, 0.06], [1.14, 0.045]] as const) p.pipe('tunnel', z < 0 ? 'duct' : 'rust', [-9.8, D + 3.05, z], [9.8, D + 3.05, z], r, 10);
    for (let x = -8.6; x < 9; x += 2.4) p.box('tunnel', 'rust', [x, D + 2.93, -1.5], [x + 0.05, D + HIGH, -0.92]);
    for (const z of [2.2, 8.7]) p.pipe('store', 'rust', [-9.8, D + 3.05, z], [9.8, D + 3.05, z], 0.08, 10);
    for (const x of [11, 13.4]) p.pipe('laundry', 'duct', [x, D + 3.05, -1.5], [x, D + 3.05, Z], 0.09, 10);
    for (const x of [-4.9, 0, 4.9]) {
      p.both('store', 'mossy', [x - 0.22, D, 5.3], [x + 0.22, D + HIGH, 5.74]);
      p.block('store', [x - 0.25, x + 0.25], [5.25, 5.8]);
    }
    p.both('laundry', 'mossy', [15.8, D, 5], [16.24, D + HIGH, 5.44]);
    p.block('laundry', [15.75, 16.3], [4.95, 5.5]);
    const cage = (id: string, side: Side, at: number, candela: number, range: number, color = AMBER, flicker = 0) => {
      p.fitWall(color === RED ? 'emergencyRed' : 'emergency', id, side, at, [0.3, 0.2, 0.12], 2.2, false);
      const c = p.get(id), b = p.onWall(c, side, at, at, 0.45, 0.45, D + 2.15, D + 2.15);
      p.lamp(id, b.min, candela, range, color, flicker);
    };
    p.strip('tunnel', -6, 0, 'x', 8, 9, 0.3);
    p.strip('tunnel', 0, 0, 'x', 0);
    p.strip('tunnel', 6, 0, 'x', 10, 9);
    cage('boiler', 's', -18.6, 16, 13);
    cage('boiler', 's', -12.6, 14, 12, AMBER, 0.2);
    cage('boiler', 'w', -1.4, 9, 9, RED);
    p.strip('boiler', -17.3, -1, 'x', 13, 11, 0.2);
    p.strip('cold_store', -2.4, -5.8, 'x', 9, 9, 0.25);
    p.strip('cold_store', 3, -5.8, 'x', 7, 8);
    // Steel lockers for keeping things cold, all along one wall.
    for (const x of [-4.9, -3.5, -2.1, -0.7]) p.fitWall('cooler', 'cold_store', 'n', x, [1.4, 2, 0.75]);
    cage('store', 'n', -8.4, 14, 12);
    cage('store', 's', 0, 16, 13);
    cage('store', 'n', 7, 12, 11, AMBER, 0.2);
    p.strip('laundry', 12.8, 6, 'z', 10, 10);
    cage('laundry', 's', 17, 14, 12);
    cage('laundry', 'n', 18, 8, 9, RED);
    for (const id of ['tunnel', 'boiler', 'cold_store', 'store', 'laundry', 'w_stair', 'e_stair']) {
      const c = p.get(id), e = T / 2;
      p.h.faces.push({ group: id, surface: 'water_glass', corners: [[c.min[0] - e, WATER, c.max[2] + e], [c.max[0] + e, WATER, c.max[2] + e], [c.max[0] + e, WATER, c.min[2] - e], [c.min[0] - e, WATER, c.min[2] - e]] });
    }
  }

  // ---- signs over the doors
  p.sign('hall', 'n', -3.4, 'THEATRE');
  p.sign('hall', 'w', 4.6, 'WAITING');
  p.sign('hall', 'e', 4.6, 'CANTEEN');
  p.sign('scrub', 'n', -1.6, 'NO ENTRY');
  p.sign('w_corridor', 'n', -19.4, 'WARD 1');
  p.sign('w_corridor', 's', -18.6, 'X-RAY');
  p.sign('waiting', 'w', 10, 'RECORDS');
  p.sign('e_corridor', 'n', 12.6, 'LABORATORY');
  p.sign('e_corridor', 'n', 18.8, 'PHARMACY');
  p.sign('w_landing', 'n', -12.8, 'WARD 2');
  p.sign('w_landing', 's', -9.6, 'DAY ROOM');
  p.sign('w_landing', 's', -18.6, 'OFFICE');
  p.sign('e_landing', 'n', 12.6, 'WARD 3');
  p.sign('e_landing', 's', 10.6, 'CHAPEL');
  p.sign('e_landing', 's', 18.4, 'BATHS');

  // ---- the grounds, seen through the windows
  for (const [x0, x1, z0, z1] of [[-80, 80, -80, -Z - OUT], [-80, 80, Z + OUT, 80], [-80, -X - OUT, -Z - OUT, Z + OUT], [X + OUT, 80, -Z - OUT, Z + OUT]] as const) p.box('grounds', 'earth', [x0, -0.4, z0], [x1, -0.1, z1]);
  for (let i = 0; i < 40; i++) {
    // Bare trees in the fog.
    const a = (i / 40) * Math.PI * 2, r = 34 + p.rnd() * 26, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 7 + p.rnd() * 6;
    p.pipe('grounds', 'earth', [x, -0.2, z], [x + 0.4, h, z + 0.3], 0.2, 5);
    for (let k = 0; k < 7; k++) {
      const y = h * (0.35 + k * 0.09), b = p.rnd() * 6.3, l = 1.2 + p.rnd() * 2.6;
      p.pipe('grounds', 'earth', [x + 0.03 * y, y, z + 0.02 * y], [x + Math.cos(b) * l, y + l * 0.7, z + Math.sin(b) * l], 0.06, 4);
    }
  }

  // ---- starting places: hunters wait inside the chained doors, props begin all over the hospital
  for (const z of [9.9, 11.1]) for (const x of [-3.2, -2, 2, 3.2]) p.spawn('hunters', 'hall', x, z, 0);
  const PI = Math.PI;
  p.spawn('props', 'ward_1', -18.4, -6.2, PI);
  p.spawn('props', 'ward_1', -11.4, -4.2, PI / 2);
  p.spawn('props', 'waiting', -10.8, 6.6, -PI / 2);
  p.spawn('props', 'xray', -16.4, 3, PI / 2);
  p.spawn('props', 'theatre', 3.4, -9.6, PI / 2);
  p.spawn('props', 'lab', 12.8, -8, 0);
  p.spawn('props', 'canteen', 10.8, 7, 0);
  p.spawn('props', 'kitchen', 17.6, 6.6, 0);
  p.spawn('props', 'ward_2', -13.4, -5, PI / 2);
  p.spawn('props', 'day_room', -10.8, 6.8, PI);
  p.spawn('props', 'chapel', 10.6, 4.2, PI);
  p.spawn('props', 'side_ward', 17.8, -9.6, 0);
  p.spawn('props', 'gallery', 0, -3.2, PI);
  p.spawn('props', 'boiler', -17.2, 1.8, 0);
  p.spawn('props', 'store', 2.4, 4, PI);
  p.spawn('props', 'laundry', 15, 2.6, PI);

  // ---- carve it out
  const h = p.h;
  const open = { room: 'exterior', wall: 'outside', floor: 'outside', ceiling: 'outside' } as const;
  const seen = carve<SurfaceId>(p.masses, p.hollows, open, 0), walls: PlanFace[] = [];
  const painted = new Map(h.rooms.map((r) => [r.id, p.hollows.find((q) => q.room === r.id)!.wall]));
  for (const f of seen.faces) {
    const face: PlanFace = { group: f.room, surface: f.surface, corners: f.corners };
    walls.push(...p.finish(face, painted.get(f.room) ?? 'outside'));
    if (painted.has(f.room) && (f.surface === painted.get(f.room) || !['frame', 'step', 'plaster'].includes(f.surface))) p.weather(face);
  }
  h.faces.push(...walls);
  // Coordinates are rounded for the download, one object at a time, so two rooms may miss each other by a hair. This lies behind the seams.
  for (const s of seen.solids) p.box('core', 'core', s.min.map((v) => v + 0.04) as V3, s.max.map((v) => v - 0.04) as V3);
  const felt = carve<SurfaceId>(p.masses, p.passable, open, 0);
  for (const f of felt.faces) h.faces.push({ group: f.room, surface: null, corners: f.corners });

  h.lamps.sort((a, b) => b.candela - a.candela);
  h.extras = {
    tagline: 'Visiting hours are over.',
    description: 'A hospital that closed years ago, though some of the lights never got the message: silent wards, an operating theatre with a viewing gallery, a chapel, and a cellar under dark water.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 300,
    look: {
      style: 'realistic',
      exposure: 1.3,
      skyTop: '#070c12', skyHorizon: '#141d22', fog: '#10181b', fogNear: 30, fogFar: 95,
      sunColor: '#a9c6e0', sunIntensity: 1.9, sunDir: [0.36, 0.62, 0.7],
      ambientSky: '#2e3f44', ambientGround: '#171a17', ambientIntensity: 1.6,
    },
    rooms: h.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return h;
}

/** Puts the building into a Builder. `material` gives the material for each surface, and `decal` those of the drawn marks; the tests leave them out. */
export function buildHospital(b: Builder, h: Hospital, material: (id: SurfaceId) => Material, decal?: (kind: PlanDecal['kind']) => Material): void {
  const tile = (id: SurfaceId) => SURFACES[id].tile, name = (group: string) => `NOCOL_${group}`;
  for (const x of h.boxes) b.slab(name(x.group), x.min, x.max, material(x.surface), tile(x.surface), x.turn);
  for (const w of h.wedges) b.wedge(name(w.group), w.bottom, w.top, material(w.surface), tile(w.surface), w.turn);
  for (const f of h.faces) {
    if (f.surface) b.quad(name(f.group), f.corners, material(f.surface), tile(f.surface));
    else b.quad('Hospital', f.corners, null);
  }
  for (const d of decal ? h.decals : []) {
    const g = newGeometry(), [o, p, , q] = d.corners as [V3, V3, V3, V3], [u0, v0, u1, v1] = d.part;
    const s = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], t = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const n = [s[1]! * t[2]! - s[2]! * t[1]!, s[2]! * t[0]! - s[0]! * t[2]!, s[0]! * t[1]! - s[1]! * t[0]!], len = Math.hypot(...n) || 1;
    for (const c of d.corners) { g.pos.push(...c); g.nor.push(n[0]! / len, n[1]! / len, n[2]! / len); }
    g.uv.push(u0, v1, u1, v1, u1, v0, u0, v0);
    g.idx.push(0, 1, 2, 0, 2, 3);
    b.shape(name(d.group), decal!(d.kind), g);
  }
  for (const s of h.solids) b.col('Hospital', s.min, s.max);
  for (const s of h.solidWedges) b.colWedge('Hospital', s.bottom, s.top);
  // The file's own lights are for other programs; the game takes the list below. Sixteen is all it reads.
  h.lamps.slice(0, 16).forEach((l, i) => b.lamp(`Lamp_${l.room}_${i}`, l.pos, l.color, l.candela, l.range));
  for (const s of h.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of h.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({ ...h.extras, lamps: h.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range, ...(l.flicker && { flicker: l.flicker }) })) });
}

/** Flat-coloured materials, for building the hospital without its scans. */
export function flatMaterials(b: Builder): (id: SurfaceId) => Material {
  return (id) => b.plain(id, SURFACES[id].flat, SEE_THROUGH[id] ? { alpha: SEE_THROUGH[id], roughness: 0.05 } : {});
}
