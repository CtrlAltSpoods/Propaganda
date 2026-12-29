/**
 * The castle's building, as plain numbers: stone, rooms, arches, vaults,
 * winding stairs, fires, lamps and starting places. Nothing here reads a file,
 * so the tests can build the castle without any downloaded scan.
 *
 * `planCastle()` lays it out, `buildCastle()` puts the plan into a Builder, and
 * castle_props.ts furnishes `Castle.rooms`.
 *
 * Directions: north is -Z, east is +X. Four ranges stand round a courtyard with
 * a tower at each corner, over a dungeon. Walls between rooms are 0.8 m thick.
 */
import type { Material } from '@gltf-transform/core';
import { type Area, carve, type Hollow, type V3 } from './carve.ts';
import type { Builder } from './kit.ts';

export type { Area, V3 };
export type Side = 'n' | 's' | 'e' | 'w';
export type RoomKind = 'court' | 'hall' | 'tower' | 'passage' | 'kitchen' | 'store' | 'armoury' | 'guard' | 'gate' | 'bedroom' | 'library' | 'wall' | 'cell' | 'dungeon' | 'crypt';

export interface Opening { wall: Side; from: number; to: number; kind: 'door' | 'window'; y: number; head: number; leadsTo?: string }
export interface Room extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  /** -1 is the dungeon, 0 the ground, 1 the floor above. Towers and the hall stand on their lowest floor. */
  level: -1 | 0 | 1;
  openings: Opening[];
  /** Stairs, hearths, pillars and starting places: put nothing here. */
  blocked: Area[];
}
export interface Doorway { a: string; b: string; pos: V3; width: number; height: number }

export type SurfaceId = 'wall' | 'keep' | 'dungeon' | 'ashlar' | 'flags' | 'cobbles' | 'planks' | 'beam' | 'slates' | 'plaster' | 'red' | 'blue' | 'gold' | 'iron' | 'soot' | 'ember' | 'wax' | 'glass' | 'water' | 'earth' | 'core'
  | 'book_red' | 'book_green' | 'book_blue' | 'book_tan' | 'book_brown' | 'book_gilt';

/** Which scan each surface is, how it is tinted, and a flat colour to stand in for it. */
export const SURFACES: Record<SurfaceId, { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }> = {
  wall: { scan: 'medieval_blocks_05', tint: [0.62, 0.71, 0.86], tile: 2.6, flat: [0.5, 0.42, 0.32] },
  keep: { scan: 'castle_wall_slates', tint: [1, 1, 1], tile: 3, flat: [0.42, 0.4, 0.35] },
  dungeon: { scan: 'stone_wall_04', tint: [0.8, 0.78, 0.74], tile: 2.4, flat: [0.34, 0.31, 0.28] },
  ashlar: { scan: 'medieval_blocks_03', tint: [1, 0.97, 0.92], tile: 2.2, flat: [0.4, 0.36, 0.3] },
  flags: { scan: 'monastery_stone_floor', tint: [0.95, 0.93, 0.9], tile: 2.8, flat: [0.33, 0.28, 0.24] },
  cobbles: { scan: 'cobblestone_floor_08', tint: [0.85, 0.85, 0.85], tile: 2.6, flat: [0.38, 0.38, 0.38] },
  planks: { scan: 'dark_wooden_planks', tint: [0.95, 0.8, 0.66], tile: 2, flat: [0.26, 0.2, 0.14] },
  beam: { scan: 'dark_wooden_planks', tint: [0.62, 0.5, 0.4], tile: 2, flat: [0.17, 0.12, 0.08] },
  slates: { scan: 'roof_slates_02', tint: [0.55, 0.57, 0.62], tile: 2.4, flat: [0.26, 0.26, 0.28] },
  plaster: { scan: 'medieval_wall_01', tint: [0.66, 0.74, 0.86], tile: 2.6, flat: [0.72, 0.68, 0.6] },
  red: { scan: 'quatrefoil_jacquard_fabric', tint: [0.36, 0.34, 0.32], tile: 0.9, flat: [0.4, 0.06, 0.06] },
  blue: { scan: 'floral_jacquard', tint: [0.22, 0.32, 0.6], tile: 1.2, flat: [0.08, 0.12, 0.3] },
  gold: { scan: 'floral_jacquard', tint: [0.95, 0.62, 0.2], tile: 1.2, flat: [0.5, 0.33, 0.1] },
  iron: { scan: '', tint: [0.045, 0.043, 0.042], tile: 1, flat: [0.045, 0.043, 0.042], roughness: 0.85 },
  soot: { scan: '', tint: [0.018, 0.015, 0.013], tile: 1, flat: [0.018, 0.015, 0.013], roughness: 1 },
  ember: { scan: '', tint: [0.9, 0.2, 0.03], tile: 1, flat: [0.9, 0.2, 0.03], roughness: 1 },
  wax: { scan: '', tint: [0.75, 0.66, 0.48], tile: 1, flat: [0.75, 0.66, 0.48], roughness: 0.5 },
  glass: { scan: '', tint: [0.5, 0.62, 0.66], tile: 1, flat: [0.5, 0.62, 0.66], roughness: 0.1 },
  water: { scan: '', tint: [0.01, 0.014, 0.016], tile: 1, flat: [0.01, 0.014, 0.016], roughness: 0.05 },
  earth: { scan: '', tint: [0.035, 0.045, 0.025], tile: 1, flat: [0.035, 0.045, 0.025], roughness: 1 },
  book_red: { scan: '', tint: [0.2, 0.04, 0.035], tile: 1, flat: [0.2, 0.04, 0.035], roughness: 0.65 },
  book_green: { scan: '', tint: [0.045, 0.085, 0.05], tile: 1, flat: [0.045, 0.085, 0.05], roughness: 0.65 },
  book_blue: { scan: '', tint: [0.04, 0.055, 0.11], tile: 1, flat: [0.04, 0.055, 0.11], roughness: 0.65 },
  book_tan: { scan: '', tint: [0.26, 0.17, 0.09], tile: 1, flat: [0.26, 0.17, 0.09], roughness: 0.7 },
  book_brown: { scan: '', tint: [0.1, 0.05, 0.028], tile: 1, flat: [0.1, 0.05, 0.028], roughness: 0.65 },
  book_gilt: { scan: '', tint: [0.5, 0.34, 0.12], tile: 1, flat: [0.5, 0.34, 0.12], roughness: 0.45 },
  core: { scan: '', tint: [0.03, 0.027, 0.024], tile: 1, flat: [0.03, 0.027, 0.024], roughness: 1 },
};

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
export interface PlanWedge { group: string; surface: SurfaceId; bottom: V3[]; top: V3[]; turn?: boolean }
export interface PlanFace { group: string; surface: SurfaceId | null; corners: V3[] }
export interface PlanLamp { room: string; pos: V3; color: V3; candela: number; range: number; flicker: number }
export interface PlanFlame { room: string; pos: V3; size: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }

export interface Castle {
  rooms: Room[];
  doorways: Doorway[];
  /** Every flight: how far it climbs, over what distance at its steepest place people can stand. */
  flights: { name: string; rise: number; run: number }[];
  boxes: PlanBox[];
  wedges: PlanWedge[];
  faces: PlanFace[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  lamps: PlanLamp[];
  flames: PlanFlame[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Thickness of a wall. */
const T = 0.8;
export const STOREY = 4.2;
const D = -STOREY, G = 0, F = STOREY;
/** Undersides of the ceilings. */
const D_TOP = -0.4, G_TOP = 3.8, F_TOP = 7.9, HALL_TOP = 8.6, ROOF = 8.5, TOWER_TOP = 10.6;
const SPRING = 2.6;
const RAIL = 1.05;
const FIRE: V3 = [1, 0.64, 0.36], CANDLE: V3 = [1, 0.72, 0.46];
const EPS = 1e-6;

const round = (v: number) => Math.round(v * 1000) / 1000;

/** A pointed arch over an opening `width` wide: points from one side to the other. */
function archLine(at: number, width: number, spring: number, rise: number, n = 10): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.sin(Math.PI * (i / n - 0.5));
    return [at + (t * width) / 2, spring + (rise * (Math.sqrt(2.25 - (Math.abs(t) + 0.5) ** 2))) / Math.SQRT2];
  });
}

/** A round arch, flattened to `rise`. */
function vaultLine(from: number, to: number, spring: number, rise: number, n = 12): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / n);
    return [(from + to) / 2 + (Math.cos(a) * (to - from)) / 2, spring + Math.sin(a) * rise];
  });
}

class Plan {
  readonly masses: Area[] = [];
  readonly hollows: Hollow<SurfaceId>[] = [];
  /** The same, without windows: nobody climbs through those. */
  readonly passable: Hollow<SurfaceId>[] = [];
  readonly castle: Castle = {
    rooms: [], doorways: [], flights: [], boxes: [], wedges: [], faces: [], solids: [], solidWedges: [], lamps: [], flames: [],
    spawns: { props: [], hunters: [] }, extras: {},
  };

  mass(x: [number, number], y: [number, number], z: [number, number]): void {
    this.masses.push({ min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  hollow(room: string, x: [number, number], y: [number, number], z: [number, number], s: { wall: SurfaceId; floor: SurfaceId; ceiling: SurfaceId }, window = false): void {
    const h = { room, min: [x[0], y[0], z[0]] as V3, max: [x[1], y[1], z[1]] as V3, ...s };
    this.hollows.push(h);
    if (!window) this.passable.push(h);
  }

  room(id: string, kind: RoomKind, name: string, level: -1 | 0 | 1, x: [number, number], z: [number, number], y: [number, number], wall: SurfaceId, floor: SurfaceId, ceiling: SurfaceId): Room {
    const r: Room = { id, kind, name, level, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], openings: [], blocked: [] };
    this.castle.rooms.push(r);
    this.hollow(id, x, y, z, { wall, floor, ceiling });
    return r;
  }

  get(id: string): Room {
    const r = this.castle.rooms.find((c) => c.id === id);
    if (!r) throw new Error(`No room called ${id}`);
    return r;
  }

  // ---- shapes
  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if ([0, 1, 2].some((k) => max[k]! - min[k]! < EPS)) return;
    this.castle.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if ([0, 1, 2].some((k) => max[k]! - min[k]! < EPS)) return;
    this.castle.solids.push({ min, max });
  }

  /** Corners in any order round the shape; they are turned anticlockwise here. */
  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (const ring of [bottom, top]) {
      for (let i = 0; i < 4; i++) {
        const p = ring[i]!, q = ring[(i + 1) % 4]!;
        area += p[0] * q[2] - q[0] * p[2];
      }
    }
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, bottom: V3[], top: V3[], turn = false): void {
    this.castle.wedges.push({ group, surface, ...this.turned(bottom, top), ...(turn && { turn }) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.castle.solidWedges.push(this.turned(bottom, top));
  }

  /** A square bar between two points: rafters, braces, handrails, brackets. */
  bar(group: string, surface: SurfaceId, p: V3, q: V3, half: number, deep = half): void {
    const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const len = Math.hypot(...d) || 1;
    const flat = Math.hypot(d[0], d[2]);
    // Across, level with the ground; and square to both.
    const a: V3 = flat > 1e-6 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0];
    const u: V3 = [(d[1] * a[2] - d[2] * a[1]) / len, (d[2] * a[0] - d[0] * a[2]) / len, (d[0] * a[1] - d[1] * a[0]) / len];
    const at = (c: V3, s: number, t: number): V3 => [c[0] + a[0] * s * half + u[0] * t * deep, c[1] + a[1] * s * half + u[1] * t * deep, c[2] + a[2] * s * half + u[2] * t * deep];
    const ring = (c: V3): V3[] => [at(c, -1, -1), at(c, 1, -1), at(c, 1, 1), at(c, -1, 1)];
    const lo = ring(p), hi = ring(q);
    const face = (c: V3[]) => this.castle.faces.push({ group, surface, corners: c });
    // Each side faces away from the bar's middle, whichever way it runs.
    const mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const out = (c: V3[]) => {
      const [o, b, , e] = c as [V3, V3, V3, V3];
      const s = [b[0] - o[0], b[1] - o[1], b[2] - o[2]], t = [e[0] - o[0], e[1] - o[1], e[2] - o[2]];
      const n = [s[1]! * t[2]! - s[2]! * t[1]!, s[2]! * t[0]! - s[0]! * t[2]!, s[0]! * t[1]! - s[1]! * t[0]!];
      const c0 = [0, 1, 2].map((k) => c.reduce((m, v) => m + v[k]!, 0) / 4 - mid[k]!);
      face(n[0]! * c0[0]! + n[1]! * c0[1]! + n[2]! * c0[2]! >= 0 ? c : [...c].reverse());
    };
    out(lo); out(hi);
    for (let i = 0; i < 4; i++) out([lo[i]!, lo[(i + 1) % 4]!, hi[(i + 1) % 4]!, hi[i]!]);
  }

  /** An upright post with many sides, or a drum: rings of [height, radius]. */
  turnedShape(group: string, surface: SurfaceId, x: number, z: number, rings: [number, number][], sides = 12): void {
    const at = (i: number, r: number, y: number): V3 => {
      const a = (i / sides) * Math.PI * 2;
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    };
    for (let k = 0; k + 1 < rings.length; k++) {
      const [y0, r0] = rings[k]!, [y1, r1] = rings[k + 1]!;
      for (let i = 0; i < sides; i++) this.castle.faces.push({ group, surface, corners: [at(i + 1, r0, y0), at(i, r0, y0), at(i, r1, y1), at(i + 1, r1, y1)] });
    }
    const [top, r] = rings[rings.length - 1]!;
    for (let i = 0; i < sides; i += 2) this.castle.faces.push({ group, surface, corners: [[x, top, z], at(i + 2, r, top), at(i + 1, r, top), at(i, r, top)] });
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

  /** A shape drawn on a wall by its outline and pushed through from `d0` to `d1`. `run` is the wall's direction. */
  prism(group: string, surface: SurfaceId, run: 'x' | 'z', low: [[number, number], [number, number]], high: [[number, number], [number, number]], d0: number, d1: number, solid = false): void {
    const p = ([a, y]: [number, number], d: number): V3 => (run === 'x' ? [a, y, d] : [d, y, a]);
    const bottom = [p(low[0], d0), p(low[1], d0), p(low[1], d1), p(low[0], d1)], top = [p(high[0], d0), p(high[1], d0), p(high[1], d1), p(high[0], d1)];
    this.wedge(group, surface, bottom, top);
    if (solid) this.solidWedge(bottom, top);
  }

  /**
   * Dressed stones round an opening on one face of a wall. `face` is where the
   * wall's face is and `out` which way it looks.
   */
  dressing(group: string, run: 'x' | 'z', at: number, width: number, y0: number, spring: number, rise: number, face: number, out: 1 | -1, size = 0.26, surface: SurfaceId = 'ashlar'): void {
    const d0 = Math.min(face - out * 0.02, face + out * 0.05), d1 = Math.max(face - out * 0.02, face + out * 0.05);
    const course = 0.36, n = Math.max(1, Math.round((spring - y0) / course)), h = (spring - y0) / n;
    for (let i = 0; i < n; i++) {
      const w = i % 2 ? size : size * 1.55;
      for (const s of [-1, 1]) {
        const e = at + (s * width) / 2, a0 = Math.min(e, e + s * w), a1 = Math.max(e, e + s * w);
        const lo: V3 = run === 'x' ? [a0, y0 + i * h + 0.008, d0] : [d0, y0 + i * h + 0.008, a0];
        const hi: V3 = run === 'x' ? [a1, y0 + (i + 1) * h - 0.008, d1] : [d1, y0 + (i + 1) * h - 0.008, a1];
        this.box(group, surface, lo, hi);
      }
    }
    const inner = archLine(at, width, spring, rise, 8), outer = archLine(at, width + size * 2, spring, rise + size, 8);
    for (let i = 0; i + 1 < inner.length; i++) this.prism(group, surface, run, [inner[i]!, inner[i + 1]!], [outer[i]!, outer[i + 1]!], d0, d1);
  }

  /** The stone between an arch and the square hole it stands in. */
  spandrel(group: string, run: 'x' | 'z', at: number, width: number, spring: number, rise: number, head: number, d0: number, d1: number, surface: SurfaceId = 'ashlar'): void {
    const line = archLine(at, width, spring, rise);
    for (let i = 0; i + 1 < line.length; i++) {
      const [p, q] = [line[i]!, line[i + 1]!];
      this.prism(group, surface, run, [p, q], [[p[0], head + 0.01], [q[0], head + 0.01]], d0, d1);
    }
  }

  // ---- openings
  /** An arched doorway between two rooms that share a wall. */
  door(aId: string, bId: string, at: number, level: number, width = 1.8): void {
    const a = this.get(aId), b = this.get(bId);
    const near = (p: number, q: number) => Math.abs(p - q - T) < 1e-4;
    const side: Side | null = near(b.min[0], a.max[0]) ? 'e' : near(a.min[0], b.max[0]) ? 'w' : near(b.min[2], a.max[2]) ? 's' : near(a.min[2], b.max[2]) ? 'n' : null;
    if (!side) throw new Error(`${aId} and ${bId} do not share a wall`);
    const run = side === 'e' || side === 'w' ? 'z' : 'x', k = run === 'x' ? 0 : 2;
    const d0 = side === 'e' ? a.max[0] : side === 'w' ? b.max[0] : side === 's' ? a.max[2] : b.max[2], d1 = round(d0 + T);
    const from = round(at - width / 2), to = round(at + width / 2);
    for (const r of [a, b]) if (from < r.min[k]! + 0.05 || to > r.max[k]! - 0.05) throw new Error(`The door between ${aId} and ${bId} does not fit ${r.id}'s wall`);
    const y = level, deep = y < 0;
    const head = round(y + (deep ? 2.5 : 2.95)), rise = deep ? 0.38 : 0.95, spring = head - rise;
    const s = { wall: 'ashlar', floor: 'flags', ceiling: 'ashlar' } as const;
    if (run === 'x') this.hollow(aId, [from, to], [y, head], [d0, d1], s);
    else this.hollow(aId, [d0, d1], [y, head], [from, to], s);
    this.spandrel(aId, run, at, width, spring, rise, head, d0, d1);
    this.dressing(side === 'e' || side === 's' ? aId : bId, run, at, width, y, spring, rise, d0, -1);
    this.dressing(side === 'e' || side === 's' ? bId : aId, run, at, width, y, spring, rise, d1, 1);
    const flip: Record<Side, Side> = { e: 'w', w: 'e', n: 's', s: 'n' };
    a.openings.push({ wall: side, from, to, kind: 'door', y, head, leadsTo: bId });
    b.openings.push({ wall: flip[side], from, to, kind: 'door', y, head, leadsTo: aId });
    const mid = round((d0 + d1) / 2);
    this.castle.doorways.push({ a: aId, b: bId, pos: run === 'x' ? [at, y, mid] : [mid, y, at], width, height: head - y });
  }

  /** A pointed window through an outside wall, leaded and glazed. */
  window(id: string, side: Side, at: number, width: number, sill: number, head: number): void {
    const c = this.get(id), run = side === 'e' || side === 'w' ? 'z' : 'x', out = side === 'e' || side === 's' ? 1 : -1;
    const inner = side === 'n' ? c.min[2] : side === 's' ? c.max[2] : side === 'w' ? c.min[0] : c.max[0], outer = round(inner + out * T);
    const d0 = Math.min(inner, outer), d1 = Math.max(inner, outer), from = round(at - width / 2), to = round(at + width / 2);
    const rise = width * 0.95, spring = head - rise;
    const s = { wall: 'ashlar', floor: 'ashlar', ceiling: 'ashlar' } as const;
    if (run === 'x') this.hollow(id, [from, to], [sill, head], [d0, d1], s, true);
    else this.hollow(id, [d0, d1], [sill, head], [from, to], s, true);
    this.spandrel(id, run, at, width, spring, rise, head, d0, d1);
    this.dressing(id, run, at, width, sill, spring, rise, inner, -out as 1 | -1, 0.17);
    this.dressing('outside', run, at, width, sill, spring, rise, outer, out as 1 | -1, 0.17);
    const put = (surface: SurfaceId, a0: number, a1: number, off: number, thick: number, y0: number, y1: number, group = id) => {
      const m = inner + out * off, lo: V3 = run === 'x' ? [a0, y0, m - thick] : [m - thick, y0, a0], hi: V3 = run === 'x' ? [a1, y1, m + thick] : [m + thick, y1, a1];
      this.box(group, surface, lo, hi);
    };
    put('glass', from, to, 0.5, 0.006, sill, head, 'panes');
    const bars = Math.max(2, Math.round(width / 0.22));
    for (let i = 1; i < bars; i++) put('iron', from + (i * width) / bars - 0.008, from + (i * width) / bars + 0.008, 0.5, 0.012, sill, head);
    for (let y = sill + 0.3; y < head - 0.1; y += 0.3) put('iron', from, to, 0.5, 0.012, y - 0.008, y + 0.008);
    c.openings.push({ wall: side, from, to, kind: 'window', y: sill, head });
  }

  /** A curved stone ceiling along `axis`, resting on the two long walls, with ribs. */
  vault(id: string, axis: 'x' | 'z', ribs: number[], rise?: number): void {
    const c = this.get(id), y = c.min[1], top = c.max[1];
    const across = axis === 'x' ? 2 : 0, along = axis === 'x' ? 0 : 2;
    const from = c.min[across]!, to = c.max[across]!, up = Math.min(rise ?? 9, top - y - SPRING);
    const point = (a: number, h: number, l: number): V3 => (axis === 'x' ? [l, h, a] : [a, h, l]);
    const line = vaultLine(from, to, y + SPRING, up);
    for (let i = 0; i + 1 < line.length; i++) {
      const [a0, h0] = line[i]!, [a1, h1] = line[i + 1]!, l0 = c.min[along]!, l1 = c.max[along]!;
      const face = [point(a0, h0, l0), point(a1, h1, l0), point(a1, h1, l1), point(a0, h0, l1)];
      const corners = axis === 'x' ? face.reverse() : face;
      this.castle.faces.push({ group: id, surface: 'dungeon', corners }, { group: id, surface: null, corners });
    }
    const low = vaultLine(from + 0.12, to - 0.12, y + SPRING - 0.02, up - 0.14);
    for (const r of ribs) {
      for (let i = 0; i + 1 < line.length; i++) this.prism(id, 'ashlar', axis === 'x' ? 'z' : 'x', [low[i]!, low[i + 1]!], [line[i]!, line[i + 1]!], r - 0.19, r + 0.19);
      // Each rib comes down on a corbel.
      for (const [e, s] of [[from, 1], [to, -1]] as const) {
        for (const [drop, deep] of [[0, 0.24], [0.13, 0.16]] as const) {
          const a = point(Math.min(e, e + s * deep), y + SPRING - 0.15 - drop, r - 0.22), b = point(Math.max(e, e + s * deep), y + SPRING - 0.02 - drop, r + 0.22);
          this.box(id, 'ashlar', a, b);
        }
      }
    }
  }

  /** Beams under a plank ceiling, across the shorter way, on stone corbels. */
  beams(id: string, along: 'x' | 'z', places: number[], deep = 0.26): void {
    const c = this.get(id), top = c.max[1], k = along === 'x' ? 2 : 0;
    for (const p of places) {
      const at = (l: number, y: number, w: number): V3 => (along === 'x' ? [p + w, y, l] : [l, y, p + w]);
      this.box(id, 'beam', at(c.min[k]!, top - deep, -0.12), at(c.max[k]!, top, 0.12));
      for (const [e, s] of [[c.min[k]!, 1], [c.max[k]!, -1]] as const) {
        const a = at(e, top - deep - 0.22, -0.15), b = at(e + s * 0.28, top - deep, 0.15);
        this.box(id, 'ashlar', [Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2])], [Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2])]);
      }
    }
  }

  // ---- stairs
  /**
   * A winding stair round a stone newel in a square tower: three quarters of a
   * turn from one floor to the next, and a flat quarter at every floor. `land`
   * is the flat quarter: 0 is south-east, 1 south-west, 2 north-west, 3
   * north-east. `dir` 1 climbs clockwise seen from above.
   */
  spiral(id: string, land: 0 | 1 | 2 | 3, dir: 1 | -1, levels: number[]): void {
    const c = this.get(id), cx = (c.min[0] + c.max[0]) / 2, cz = (c.min[2] + c.max[2]) / 2, half = (c.max[0] - c.min[0]) / 2;
    const CORE = 1.1, IN = 1.04, N = 24, rad = Math.PI / 180;
    const rim = (deg: number): [number, number] => {
      const x = Math.cos(deg * rad), z = Math.sin(deg * rad), r = half / Math.max(Math.abs(x), Math.abs(z));
      return [cx + x * r, cz + z * r];
    };
    const hub = (deg: number): [number, number] => [cx + Math.cos(deg * rad) * IN, cz + Math.sin(deg * rad) * IN];
    const ring = (d0: number, d1: number, y0: number, y1: number): V3[] => {
      const a = hub(d0), b = rim(d0), e = rim(d1), f = hub(d1);
      return [[a[0], y0, a[1]], [b[0], y0, b[1]], [e[0], y1, e[1]], [f[0], y1, f[1]]];
    };
    const first = dir === 1 ? land * 90 + 90 : land * 90;
    const step = (dir * 270) / N;
    for (let k = 0; k + 1 < levels.length; k++) {
      const y0 = levels[k]!, rise = (levels[k + 1]! - y0) / N;
      for (let i = 0; i < N; i++) {
        const d0 = first + i * step, y = y0 + (i + 1) * rise;
        this.wedge(id, 'ashlar', ring(d0, d0 + step, y - rise - 0.16, y - rise - 0.16), ring(d0, d0 + step, y, y));
        // A worn lip on each tread catches the light.
        this.wedge(id, 'flags', ring(d0 - step * 0.09, d0 + step * 0.4, y - 0.02, y - 0.02), ring(d0 - step * 0.09, d0 + step * 0.4, y + 0.012, y + 0.012));
      }
      // People walk a smooth ramp through the middle of the treads. It is cut at the tower's corners too, or they would be open.
      const cuts = Array.from({ length: N + 1 }, (_, i) => (i - 0.5) * Math.abs(step));
      for (let q = 45; q < 270; q += 90) cuts.push(q);
      cuts.sort((p, q) => p - q);
      const height = (deg: number) => y0 + ((deg / Math.abs(step)) + 0.5) * rise;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const a = cuts[i]!, b = cuts[i + 1]!;
        if (b - a < 1e-6) continue;
        this.solidWedge(ring(first + dir * a, first + dir * b, height(a) - 0.42, height(b) - 0.42), ring(first + dir * a, first + dir * b, height(a), height(b)));
      }
      const y1 = levels[k + 1]!;
      this.solidWedge(ring(first + dir * cuts[cuts.length - 1]!, first + dir * 270, y1 - 0.42, y1 - 0.42), ring(first + dir * cuts[cuts.length - 1]!, first + dir * 270, y1, y1));
      for (const d of [land * 90, land * 90 + 45]) {
        this.wedge(id, 'ashlar', ring(d, d + 45, y1 - 0.32, y1 - 0.32), ring(d, d + 45, y1 - 0.02, y1 - 0.02));
        this.wedge(id, 'flags', ring(d, d + 45, y1 - 0.03, y1 - 0.03), ring(d, d + 45, y1, y1));
        this.solidWedge(ring(d, d + 45, y1 - 0.32, y1 - 0.32), ring(d, d + 45, y1, y1));
      }
      this.castle.flights.push({ name: `${id} ${k + 1}`, rise: y1 - y0, run: (270 * rad) * (CORE + 0.35) });
    }
    // The newel, all the way up.
    const y0 = c.min[1], y1 = c.max[1], post = (i: number): [number, number] => [cx + Math.cos((i / 16) * 2 * Math.PI) * CORE, cz + Math.sin((i / 16) * 2 * Math.PI) * CORE];
    for (let i = 0; i < 16; i += 2) {
      const [p, q, r] = [post(i), post(i + 1), post(i + 2)];
      const at = (y: number): V3[] => [[cx, y, cz], [p[0], y, p[1]], [q[0], y, q[1]], [r[0], y, r[1]]];
      this.solidWedge(at(y0), at(y1));
    }
    this.turnedShape(id, 'ashlar', cx, cz, [[y0, CORE], [y1, CORE]], 16);
    // Nothing climbs on from the top floor, so a wall guards that edge.
    const top = levels[levels.length - 1]!, e = rim(first), h = hub(first), w = 0.12;
    const guard: Area = Math.abs(e[0] - h[0]) > Math.abs(e[1] - h[1])
      ? { min: [Math.min(e[0], h[0]), top - 0.3, e[1] - w], max: [Math.max(e[0], h[0]), top + RAIL, e[1] + w] }
      : { min: [e[0] - w, top - 0.3, Math.min(e[1], h[1])], max: [e[0] + w, top + RAIL, Math.max(e[1], h[1])] };
    this.box(id, 'ashlar', guard.min, guard.max);
    this.solid(guard.min, guard.max);
    c.blocked.push({ min: [...c.min], max: [...c.max] });
  }

  /** A straight flight along x, from `from` at height `lo` to `to` at height `hi`. */
  flight(group: string, name: string, from: number, to: number, z0: number, z1: number, lo: number, hi: number, surface: SurfaceId, filled: boolean): void {
    const n = 24, rise = (hi - lo) / n, going = (to - from) / n, dir = Math.sign(to - from);
    this.castle.flights.push({ name, rise: hi - lo, run: Math.abs(to - from) });
    for (let i = 1; i <= n; i++) {
      const a0 = from + (i - 1) * going, a1 = from + i * going, y = lo + i * rise;
      this.box(group, surface, [Math.min(a0, a1), filled ? lo : y - rise - 0.2, z0], [Math.max(a0, a1), y, z1]);
      this.box(group, 'flags', [Math.min(a0 - dir * 0.02, a1), y - 0.03, z0 - 0.005], [Math.max(a0 - dir * 0.02, a1), y + 0.008, z1 + 0.005]);
    }
    const r0 = from - going / 2, r1 = to - going / 2;
    const quad = (y0: number, y1: number): V3[] => [[r0, y0, z0], [r0, y0, z1], [r1, y1, z1], [r1, y1, z0]];
    this.solidWedge(filled ? quad(lo - 0.1, lo - 0.1) : quad(lo - 0.45, hi - 0.45), quad(lo, hi));
    this.solid([Math.min(r1, to), filled ? lo : hi - 0.45, z0], [Math.max(r1, to), hi, z1]);
  }

  /** A stout timber railing. */
  rail(group: string, p: V3, q: V3): void {
    const alongX = Math.abs(q[0] - p[0]) > Math.abs(q[2] - p[2]);
    const length = Math.hypot(q[0] - p[0], q[2] - p[2]), count = Math.max(1, Math.round(length / 1.7));
    const at = (t: number, up: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + up, p[2] + (q[2] - p[2]) * t];
    this.bar(group, 'beam', at(0, RAIL - 0.05), at(1, RAIL - 0.05), 0.06, 0.05);
    this.bar(group, 'beam', at(0, 0.12), at(1, 0.12), 0.04, 0.05);
    for (let i = 0; i <= count; i++) {
      const c = at(i / count, 0);
      this.box(group, 'beam', [c[0] - 0.07, c[1] - 0.05, c[2] - 0.07], [c[0] + 0.07, c[1] + RAIL + 0.08, c[2] + 0.07], true);
    }
    const slats = Math.round(length / 0.19);
    for (let i = 1; i < slats; i++) {
      const c = at(i / slats, 0);
      this.box(group, 'beam', [c[0] - 0.02, c[1] + 0.14, c[2] - 0.02], [c[0] + 0.02, c[1] + RAIL - 0.08, c[2] + 0.02], true);
    }
    const w = 0.06, off = (v: V3, s: number, up: number): V3 => (alongX ? [v[0], v[1] + up, v[2] + s * w] : [v[0] + s * w, v[1] + up, v[2]]);
    const strip = (up: number) => [off(p, -1, up), off(p, 1, up), off(q, 1, up), off(q, -1, up)];
    this.solidWedge(strip(-0.05), strip(RAIL));
  }

  // ---- fire and light
  lamp(room: string, pos: V3, candela: number, range: number, color: V3 = FIRE, flicker = 0.22): void {
    this.castle.lamps.push({ room, pos: pos.map(round) as V3, color, candela, range, flicker });
  }

  flame(room: string, pos: V3, size: number): void {
    this.castle.flames.push({ room, pos: pos.map(round) as V3, size });
  }

  /** A torch in an iron bracket. `y` is the height of its flame above the floor it lights. */
  torch(id: string, side: Side, at: number, floor: number, candela = 9, range = 9, y = 2.05): void {
    const c = this.get(id), h = floor + y;
    const p = (d: number, up: number, a = at): V3 => {
      const b = this.onWall(c, side, a, a, d, d, h + up, h + up);
      return b.min;
    };
    const plate = this.onWall(c, side, at - 0.05, at + 0.05, 0, 0.025, h - 0.5, h - 0.15);
    this.box(id, 'iron', plate.min, plate.max);
    this.bar(id, 'iron', p(0.02, -0.38), p(0.2, -0.3), 0.014);
    this.bar(id, 'iron', p(0.02, -0.2), p(0.24, -0.14), 0.014);
    this.bar(id, 'beam', p(0.12, -0.62), p(0.29, -0.06), 0.026);
    const [x, , z] = p(0.29, 0);
    this.turnedShape(id, 'soot', x, z, [[h - 0.13, 0.03], [h - 0.09, 0.052], [h + 0.02, 0.058], [h + 0.05, 0.03]], 8);
    this.turnedShape(id, 'iron', x, z, [[h - 0.12, 0.062], [h - 0.1, 0.064]], 8);
    this.flame(id, [x, h + 0.02, z], 0.34);
    this.lamp(id, p(0.5, 0.2), candela, range);
  }

  /** An iron wheel of candles on a chain. */
  wheel(id: string, x: number, y: number, z: number, radius: number, top: number, candela: number, range: number): void {
    const n = 16, at = (i: number, r = radius): V3 => [x + Math.cos((i / n) * 2 * Math.PI) * r, y, z + Math.sin((i / n) * 2 * Math.PI) * r];
    const g = `${id}_wheel_${this.castle.lamps.length}`;
    for (let i = 0; i < n; i++) this.bar(g, 'iron', at(i), at(i + 1), 0.02, 0.035);
    for (let i = 0; i < n; i += 4) {
      this.bar(g, 'iron', at(i), [x, y, z], 0.014);
      this.bar(g, 'iron', at(i), [x, y + radius * 0.95, z], 0.009);
    }
    for (let h = y + radius * 0.95; h < top; h += 0.11) this.bar(g, 'iron', [x, h, z], [x, Math.min(top, h + 0.085), z], 0.017, 0.008);
    for (let i = 0; i < n; i += 2) {
      const [cx, , cz] = at(i);
      this.turnedShape(g, 'iron', cx, cz, [[y + 0.03, 0.03], [y + 0.05, 0.05], [y + 0.06, 0.05]], 8);
      this.turnedShape(g, 'wax', cx, cz, [[y + 0.05, 0.022], [y + 0.17, 0.02]], 8);
      this.flame(id, [cx, y + 0.17, cz], 0.085);
    }
    this.lamp(id, [x, y - 0.75, z], candela, range, CANDLE, 0.08);
  }

  /** A great stone fireplace against a wall, with a sloping hood and a log fire. */
  hearth(id: string, side: Side, at: number, width: number, height: number, floor: number, candela: number, range: number, deep = 0.95, hoodTop?: number): void {
    const c = this.get(id), run = side === 'n' || side === 's' ? 'x' : 'z';
    const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number, solid = false) => {
      const b = this.onWall(c, side, a0, a1, d0, d1, floor + y0, floor + y1);
      this.box(id, surface, b.min, b.max);
      if (solid) this.solid(b.min, b.max);
    };
    const w = width / 2, J = 0.34;
    for (const s of [-1, 1]) {
      const [a0, a1] = [at + s * w, at + s * (w + J)].sort((p, q) => p - q) as [number, number];
      put('ashlar', a0, a1, 0, deep, 0, height, true);
      put('ashlar', a0 - 0.05, a1 + 0.05, 0, deep + 0.05, 0, 0.16);
      put('ashlar', a0 - 0.05, a1 + 0.05, 0, deep + 0.08, height - 0.2, height);
    }
    put('ashlar', at - w - J - 0.08, at + w + J + 0.08, 0, deep + 0.12, height, height + 0.34, true);
    put('ashlar', at - w - J - 0.14, at + w + J + 0.14, 0, deep + 0.18, height + 0.34, height + 0.44, true);
    // The hood leans back to the wall as it rises.
    const top = (hoodTop ?? c.max[1]) - floor;
    const ring = (y: number, half: number, d: number): V3[] => {
      const b = this.onWall(c, side, at - half, at + half, 0, d, floor + y, floor + y);
      return [b.min, [b.max[0], b.min[1], b.min[2]], b.max, [b.min[0], b.min[1], b.max[2]]];
    };
    const hood = [ring(height + 0.44, w + J, deep), ring(top, w * 0.62, 0.42)] as const;
    this.wedge(id, 'wall', hood[0], hood[1]);
    this.solidWedge(hood[0], hood[1]);
    // The fire's bed, and soot behind it.
    put('soot', at - w, at + w, 0, 0.02, 0, height);
    put('flags', at - w - J, at + w + J, 0, deep + 0.45, 0, 0.05);
    const p = (a: number, d: number, y: number): V3 => {
      const b = this.onWall(c, side, a, a, d, d, floor + y, floor + y);
      return b.min;
    };
    const mid = deep * 0.5, span = Math.min(w * 0.78, 0.75);
    for (const s of [-1, 1]) {
      this.bar(id, 'iron', p(at + s * span * 0.75, mid - 0.28, 0.2), p(at + s * span * 0.75, mid + 0.34, 0.2), 0.018);
      this.bar(id, 'iron', p(at + s * span * 0.75, mid + 0.34, 0.04), p(at + s * span * 0.75, mid + 0.34, 0.5), 0.022);
    }
    put('soot', at - span, at + span, mid - 0.26, mid + 0.26, 0.05, 0.1);
    put('ember', at - span * 0.7, at + span * 0.7, mid - 0.14, mid + 0.14, 0.1, 0.14);
    for (const [a, d, y, r, tilt] of [[0, -0.13, 0.28, 0.085, 0.02], [0.05, 0.12, 0.27, 0.075, -0.03], [-0.05, 0, 0.42, 0.07, 0.05]] as const) {
      this.bar(id, 'beam', p(at - span + a, mid + d, y - tilt), p(at + span + a, mid + d, y + tilt), r);
    }
    for (const [a, s] of [[-0.42, 0.62], [0, 0.95], [0.4, 0.7], [0.18, 0.5], [-0.2, 0.55]] as const) this.flame(id, p(at + a * span * 1.4, mid + (s > 0.9 ? 0 : 0.08), 0.26), s);
    const b = this.onWall(c, side, at - w, at + w, 0, deep, floor, floor + height);
    this.solid(b.min, b.max);
    this.lamp(id, p(at, deep + 0.55, 1.05), candela, range, FIRE, 0.3);
    this.block(id, run === 'x' ? [at - w - J - 0.2, at + w + J + 0.2] : [b.min[0] - 0.3, b.max[0] + 0.9], run === 'x' ? [b.min[2] - 0.9, b.max[2] + 0.9] : [at - w - J - 0.2, at + w + J + 0.2], floor);
  }

  /** Cloth hanging flat on a wall from a rod, with a border. */
  hanging(id: string, side: Side, at: number, width: number, y0: number, y1: number, cloth: 'red' | 'blue', device: 'tower' | 'bars' | 'none' = 'none'): void {
    const c = this.get(id);
    const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, lo: number, hi: number) => {
      const b = this.onWall(c, side, a0, a1, d0, d1, lo, hi);
      this.box(id, surface, b.min, b.max);
    };
    const w = width / 2;
    put(cloth, at - w, at + w, 0.03, 0.045, y0, y1);
    put('gold', at - w, at + w, 0.028, 0.049, y0, y0 + 0.09);
    for (const s of [-1, 1]) put('gold', Math.min(at + s * w, at + s * (w - 0.07)), Math.max(at + s * w, at + s * (w - 0.07)), 0.028, 0.049, y0, y1);
    put('iron', at - w - 0.12, at + w + 0.12, 0.02, 0.055, y1 - 0.01, y1 + 0.025);
    const mid = (y0 + y1) / 2, u = width * 0.09;
    if (device === 'tower') {
      // The castle's own badge: a tower.
      put('gold', at - 2 * u, at + 2 * u, 0.03, 0.05, mid - 3 * u, mid + 1.6 * u);
      for (const k of [-2.4, -0.5, 1.4]) put('gold', at + k * u, at + (k + 1) * u, 0.03, 0.05, mid + 1.6 * u, mid + 2.9 * u);
      put(cloth, at - 0.6 * u, at + 0.6 * u, 0.03, 0.052, mid - 3 * u, mid - 1.1 * u);
    } else if (device === 'bars') for (const k of [-2, 0, 2]) put('gold', at - w + 0.07, at + w - 0.07, 0.03, 0.049, mid + (k - 0.35) * u * 1.6, mid + (k + 0.35) * u * 1.6);
  }

  /** A pair of shackles hanging from a ring in the wall. */
  shackles(id: string, side: Side, at: number, height = 1.75): void {
    const c = this.get(id), y = c.min[1] + height;
    const p = (a: number, d: number, h: number): V3 => this.onWall(c, side, a, a, d, d, h, h).min;
    this.bar(id, 'iron', p(at, 0, y), p(at, 0.1, y), 0.03);
    for (const s of [-1, 1]) {
      // Links turn a quarter each time, as a chain's do.
      for (let i = 0; i < 9; i++) {
        const a = at + s * (0.04 + i * 0.022), h = y - i * 0.07, w = i % 2 ? 0.014 : 0;
        for (const k of [-1, 1]) this.bar(id, 'iron', p(a + k * w, 0.07 + k * (0.014 - w), h), p(a + k * w, 0.07 + k * (0.014 - w), h - 0.085), 0.006);
      }
      const a = at + s * 0.24, h = y - 0.68, r = 0.05;
      for (let i = 0; i < 8; i++) {
        const u = i * Math.PI / 4, v = u + Math.PI / 4;
        this.bar(id, 'iron', p(a + Math.cos(u) * r, 0.07, h + Math.sin(u) * r), p(a + Math.cos(v) * r, 0.07, h + Math.sin(v) * r), 0.016);
      }
    }
  }

  /** A shelf on brackets, high enough to stand things under. */
  shelf(id: string, side: Side, a0: number, a1: number, height: number, deep = 0.36): void {
    const c = this.get(id), y = c.min[1] + height, b = this.onWall(c, side, a0, a1, 0, deep, y - 0.05, y);
    this.box(id, 'beam', b.min, b.max);
    this.solid(b.min, b.max);
    for (const a of [a0 + 0.15, (a0 + a1) / 2, a1 - 0.15]) {
      const p = (d: number, h: number): V3 => this.onWall(c, side, a, a, d, d, h, h).min;
      this.bar(id, 'beam', p(0.02, y - 0.38), p(deep - 0.05, y - 0.06), 0.03);
    }
  }

  /** Bookshelves from the floor up, filled with old bindings. */
  bookcase(id: string, side: Side, a0: number, a1: number, height: number, seed: number): void {
    const c = this.get(id), y = c.min[1], deep = 0.4;
    const put = (surface: SurfaceId, p0: number, p1: number, d0: number, d1: number, h0: number, h1: number, turn = false) => {
      const b = this.onWall(c, side, p0, p1, d0, d1, y + h0, y + h1);
      this.box(`${id}_books`, surface, b.min, b.max, turn);
    };
    const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    const bays = Math.max(1, Math.round((a1 - a0) / 1.05)), bay = (a1 - a0) / bays, levels = Math.floor((height - 0.25) / 0.42);
    put('beam', a0, a1, 0, 0.02, 0, height, true);
    for (let i = 0; i <= bays; i++) put('beam', a0 + i * bay - 0.03, a0 + i * bay + 0.03, 0, deep, 0, height, true);
    put('beam', a0 - 0.08, a1 + 0.08, 0, deep + 0.06, height, height + 0.1);
    const bindings: SurfaceId[] = ['book_red', 'book_green', 'book_tan', 'book_blue', 'book_tan', 'book_brown'];
    for (let k = 0; k < levels; k++) {
      const h = 0.14 + k * 0.42;
      put('beam', a0, a1, 0.02, deep - 0.02, h - 0.035, h);
      for (let i = 0; i < bays; i++) {
        const end = a0 + (i + 1) * bay - 0.05 - rnd() * (rnd() < 0.3 ? 0.55 : 0.12);
        for (let a = a0 + i * bay + 0.05; a < end - 0.06;) {
          const thick = 0.035 + rnd() * 0.045, tall = 0.22 + rnd() * 0.12, d = 0.2 + rnd() * 0.08, s = bindings[Math.floor(rnd() * bindings.length)]!;
          put(s, a, a + thick, 0.04, 0.04 + d, h, h + tall);
          // A band or two of worn gilding on some of the spines.
          if (rnd() < 0.35) put('book_gilt', a + 0.004, a + thick - 0.004, 0.04 + d, 0.042 + d, h + tall * 0.72, h + tall * 0.78);
          a += thick + 0.003;
        }
      }
    }
    const b = this.onWall(c, side, a0, a1, 0, deep, y, y + height + 0.1);
    this.solid(b.min, b.max);
    this.block(id, [b.min[0], b.max[0]], [b.min[2], b.max[2]]);
  }

  /** A rail that weapons stand in, on a low plinth. */
  rack(id: string, side: Side, a0: number, a1: number): void {
    const c = this.get(id), y = c.min[1];
    const put = (surface: SurfaceId, p0: number, p1: number, d0: number, d1: number, h0: number, h1: number, turn = false) => {
      const b = this.onWall(c, side, p0, p1, d0, d1, y + h0, y + h1);
      this.box(id, surface, b.min, b.max, turn);
    };
    put('beam', a0, a1, 0, 0.42, 0, 0.1);
    for (const a of [a0 + 0.05, a1 - 0.05]) put('beam', a - 0.04, a + 0.04, 0, 0.09, 0.1, 1.35, true);
    put('beam', a0, a1, 0.01, 0.09, 0.62, 0.7);
    put('beam', a0, a1, 0.01, 0.09, 1.22, 1.32);
    const b = this.onWall(c, side, a0, a1, 0, 0.42, y, y + 0.1);
    this.solid(b.min, b.max);
  }

  block(id: string, x: [number, number], z: [number, number], floor = this.get(id).min[1], high = 3): void {
    this.get(id).blocked.push({ min: [Math.min(...x), floor, Math.min(...z)], max: [Math.max(...x), floor + high, Math.max(...z)] });
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number, floor = this.get(room).min[1]): void {
    this.castle.spawns[kind].push({ pos: [x, floor + 0.05, z], yaw, room });
    this.block(room, [x - 0.6, x + 0.6], [z - 0.6, z + 0.6], floor, 2);
  }

  /** Teeth along the top of a wall, from one corner to another. */
  battlement(run: 'x' | 'z', from: number, to: number, d: number, y: number, inward: 1 | -1): void {
    const n = Math.max(1, Math.round((to - from + 0.7) / 1.75)), pitch = (to - from + 0.7) / n;
    const put = (a0: number, a1: number, d0: number, d1: number, y0: number, y1: number, s: SurfaceId) => {
      const lo = Math.min(d + inward * d0, d + inward * d1), hi = Math.max(d + inward * d0, d + inward * d1);
      this.box('battlements', s, run === 'x' ? [a0, y0, lo] : [lo, y0, a0], run === 'x' ? [a1, y1, hi] : [hi, y1, a1]);
    };
    put(from, to, -0.12, 0.5, y, y + 0.16, 'ashlar');
    put(from, to, 0, 0.45, y + 0.16, y + 0.7, 'keep');
    for (let i = 0; i < n; i++) {
      put(from + i * pitch, from + i * pitch + pitch - 0.7, 0, 0.45, y + 0.7, y + 1.5, 'keep');
      put(from + i * pitch - 0.05, from + i * pitch + pitch - 0.65, -0.06, 0.51, y + 1.5, y + 1.6, 'ashlar');
    }
  }
}

export function planCastle(): Castle {
  const p = new Plan();

  // ---- the stone
  p.mass([-20, 20], [D - 0.4, G], [-18.6, 17]);
  p.mass([-12.8, 12.8], [G, HALL_TOP], [-18.6, -7]);
  p.mass([-20, -9], [G, ROOF], [-11.4, 9.8]);
  p.mass([9, 20], [G, ROOF], [-11.4, 9.8]);
  p.mass([-12.8, 12.8], [G, F], [9, 17]);
  // A breast-high wall on both sides of the wall-walk.
  p.mass([-12.8, 12.8], [F, F + RAIL], [16.2, 17]);
  p.mass([-12.8, 7.4], [F, F + RAIL], [9, 9.8]);
  const tower = (x: number, z: number) => p.mass([x - 4, x + 4], [G, TOWER_TOP], [z - 4, z + 4]);
  tower(-16, -14.6);
  tower(16, -14.6);
  tower(-16, 13);
  tower(16, 13);

  // ---- the rooms
  const west: [number, number] = [-19.2, -9.8], east: [number, number] = [9.8, 19.2];
  const nwX: [number, number] = [-19.2, -12.8], neX: [number, number] = [12.8, 19.2];
  const north: [number, number] = [-17.8, -11.4], pass: [number, number] = [-10.6, -7.8], long: [number, number] = [-7, 2.2], short: [number, number] = [3, 9], south: [number, number] = [9.8, 16.2];
  p.room('court', 'court', 'Courtyard', 0, [-9, 9], [-7, 9], [G, 9], 'keep', 'cobbles', 'keep');
  p.room('hall', 'hall', 'Great hall', 0, [-12, 12], [-17.8, -7.8], [G, 11], 'wall', 'flags', 'planks');
  p.room('nw_tower', 'tower', 'North-west tower', -1, nwX, north, [D, 8], 'keep', 'flags', 'ashlar');
  p.room('ne_tower', 'tower', 'North-east tower', 0, neX, north, [G, 8], 'keep', 'flags', 'ashlar');
  p.room('sw_tower', 'tower', 'South-west tower', 0, nwX, south, [G, 8], 'keep', 'flags', 'ashlar');
  p.room('se_tower', 'tower', 'South-east tower', -1, neX, south, [D, 8], 'keep', 'flags', 'ashlar');
  p.room('w_pass', 'passage', 'West passage', 0, nwX, pass, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('e_pass', 'passage', 'East passage', 0, neX, pass, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('kitchen', 'kitchen', 'Kitchen', 0, west, long, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('buttery', 'store', 'Buttery', 0, west, short, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('armoury', 'armoury', 'Armoury', 0, east, [-7, 5], [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('treasury', 'store', 'Treasury', 0, east, [5.8, 9], [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('gate', 'gate', 'Gatehouse', 0, [-2.8, 2.8], south, [G, G_TOP], 'keep', 'cobbles', 'planks');
  p.room('guard_w', 'guard', 'Guard room', 0, [-12, -3.6], south, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('guard_e', 'guard', "Porter's lodge", 0, [3.6, 12], south, [G, G_TOP], 'wall', 'flags', 'planks');
  p.room('w_landing', 'passage', 'West gallery', 1, nwX, pass, [F, F_TOP], 'wall', 'planks', 'planks');
  p.room('e_landing', 'passage', 'East gallery', 1, neX, pass, [F, F_TOP], 'wall', 'planks', 'planks');
  p.room('bedchamber', 'bedroom', "Lord's bedchamber", 1, west, long, [F, F_TOP], 'plaster', 'planks', 'planks');
  p.room('solar', 'bedroom', 'Solar', 1, west, short, [F, F_TOP], 'plaster', 'planks', 'planks');
  p.room('library', 'library', 'Library', 1, east, long, [F, F_TOP], 'wall', 'planks', 'planks');
  p.room('chart_room', 'library', 'Chart room', 1, east, short, [F, F_TOP], 'plaster', 'planks', 'planks');
  p.room('wall_walk', 'wall', 'Wall-walk', 1, [-12, 12], south, [F, F + 4.4], 'keep', 'flags', 'keep');
  p.room('d_pass', 'dungeon', 'Dungeon stair foot', -1, nwX, pass, [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('cellar', 'store', 'Wine cellar', -1, west, long, [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('undercroft', 'store', 'Undercroft', -1, west, short, [D, D_TOP], 'dungeon', 'flags', 'planks');
  p.room('corridor', 'dungeon', 'Cell passage', -1, [-9, 9], [-2, 0.6], [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('cell_1', 'cell', 'First cell', -1, [-9, -3.4], [-7, -2.8], [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('cell_2', 'cell', 'Second cell', -1, [-2.6, 2.6], [-7, -2.8], [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('cell_3', 'cell', 'Third cell', -1, [3.4, 9], [-7, -2.8], [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('dungeon', 'dungeon', 'Dungeon', -1, [-9, 9], [1.4, 9], [D, D_TOP], 'dungeon', 'flags', 'dungeon');
  p.room('crypt', 'crypt', 'Crypt', -1, east, [-7, 9], [D, D_TOP], 'dungeon', 'flags', 'dungeon');

  // ---- doorways: ground floor
  p.door('court', 'hall', -7, G, 2);
  p.door('court', 'hall', 7, G, 2);
  p.door('court', 'kitchen', -3.4, G);
  p.door('court', 'buttery', 6.4, G);
  p.door('court', 'armoury', -2.6, G);
  p.door('court', 'gate', 0, G, 3.2);
  p.door('hall', 'w_pass', -9.2, G);
  p.door('hall', 'e_pass', -9.2, G);
  p.door('hall', 'nw_tower', -13, G);
  p.door('w_pass', 'nw_tower', -14.4, G);
  p.door('w_pass', 'kitchen', -14.4, G);
  p.door('kitchen', 'buttery', -18.2, G, 1.5);
  p.door('buttery', 'sw_tower', -14.4, G);
  p.door('sw_tower', 'guard_w', 11.4, G);
  p.door('guard_w', 'gate', 12, G);
  p.door('gate', 'guard_e', 12, G);
  p.door('guard_e', 'se_tower', 11.4, G);
  p.door('se_tower', 'treasury', 14.4, G);
  p.door('treasury', 'armoury', 11.4, G);
  p.door('armoury', 'e_pass', 14.4, G);
  p.door('e_pass', 'ne_tower', 14.4, G);
  // ---- the floor above
  p.door('nw_tower', 'w_landing', -14.4, F);
  p.door('nw_tower', 'hall', -13, F);
  p.door('w_landing', 'hall', -9.2, F);
  p.door('w_landing', 'bedchamber', -14.4, F);
  p.door('bedchamber', 'solar', -11.6, F);
  p.door('solar', 'sw_tower', -14.4, F);
  p.door('sw_tower', 'wall_walk', 11.4, F);
  p.door('wall_walk', 'se_tower', 11.4, F);
  p.door('se_tower', 'chart_room', 14.4, F);
  p.door('chart_room', 'library', 11.6, F);
  p.door('library', 'e_landing', 14.4, F);
  p.door('e_landing', 'ne_tower', 14.4, F);
  p.door('e_landing', 'hall', -9.2, F);
  p.door('ne_tower', 'hall', -13, F);
  // ---- the dungeon
  p.door('nw_tower', 'd_pass', -14.4, D);
  p.door('d_pass', 'cellar', -14.4, D);
  p.door('cellar', 'corridor', -0.7, D);
  p.door('cellar', 'undercroft', -16.6, D);
  p.door('undercroft', 'dungeon', 6.6, D);
  p.door('corridor', 'dungeon', -5.6, D);
  p.door('corridor', 'crypt', -0.7, D);
  p.door('dungeon', 'crypt', 5, D);
  p.door('crypt', 'se_tower', 14.4, D);

  // ---- windows
  for (const x of [-8.4, -4.2, 0, 4.2, 8.4]) p.window('hall', 'n', x, 1.1, 5.6, 8.2);
  for (const x of [-6.6, -3.3, 3.3, 6.6]) p.window('hall', 's', x, 1.1, 5, 8.2);
  p.window('kitchen', 'w', 0.8, 0.8, 1.4, 3.1);
  p.window('buttery', 'w', 7.4, 0.6, 1.5, 3);
  p.window('armoury', 'e', -5.4, 0.7, 1.4, 3.1);
  p.window('armoury', 'e', 0, 0.7, 1.4, 3.1);
  p.window('guard_w', 's', -8, 0.6, 1.4, 3);
  p.window('guard_e', 's', 8, 0.6, 1.4, 3);
  p.window('w_pass', 'w', -9.2, 0.6, 1.5, 3);
  p.window('e_pass', 'e', -9.2, 0.6, 1.5, 3);
  p.window('w_landing', 'w', -9.2, 0.8, F + 1.1, F + 3);
  p.window('e_landing', 'e', -9.2, 0.8, F + 1.1, F + 3);
  for (const z of [-5.4, 0.8]) {
    p.window('bedchamber', 'w', z, 0.9, F + 1, F + 3.2);
    p.window('library', 'e', z, 0.9, F + 1, F + 3.2);
  }
  p.window('bedchamber', 'e', -2.4, 1.1, F + 1, F + 3.2);
  p.window('library', 'w', -2.4, 1.1, F + 1, F + 3.2);
  p.window('solar', 'w', 6, 0.9, F + 1, F + 3.2);
  p.window('solar', 'e', 6, 1.1, F + 1, F + 3.2);
  p.window('chart_room', 'e', 6, 0.9, F + 1, F + 3.2);
  p.window('chart_room', 'w', 5.6, 1.1, F + 1, F + 3.2);
  // Slits that follow the stairs up.
  for (const [id, a, b] of [['nw_tower', 'n', 'w'], ['ne_tower', 'n', 'e'], ['sw_tower', 's', 'w'], ['se_tower', 's', 'e']] as const) {
    p.window(id, a, id.includes('w_') ? -16 : 16, 0.4, 5, 6.2);
    p.window(id, b, id.startsWith('n') ? -14.6 : 13, 0.4, 2.6, 3.8);
  }

  // ---- the gate: a grating let down behind the arch
  {
    const w = 1.8, head = 3.4;
    p.hollow('gate', [-w, w], [G, head], [16.2, 17], { wall: 'ashlar', floor: 'cobbles', ceiling: 'ashlar' }, true);
    p.spandrel('gate', 'x', 0, w * 2, head - 1.5, 1.5, head, 16.2, 17);
    p.dressing('gate', 'x', 0, w * 2, G, head - 1.5, 1.5, 16.2, -1, 0.32);
    p.dressing('outside', 'x', 0, w * 2, G, head - 1.5, 1.5, 17, 1, 0.32);
    for (let i = 0; i <= 12; i++) {
      const x = -w + 0.06 + (i * (2 * w - 0.12)) / 12;
      p.box('gate', 'iron', [x - 0.028, 0.02, 16.42], [x + 0.028, head, 16.476]);
    }
    for (let y = 0.35; y < head; y += 0.42) p.box('gate', 'iron', [-w, y - 0.03, 16.4], [w, y + 0.03, 16.5]);
    p.block('gate', [-2.8, 2.8], [15.4, 16.2]);
  }

  // ---- the great hall: galleries round three sides, open roof, dais, fire
  {
    const y0 = F - 0.3, h = 'hall';
    // Timber decks on beams and posts.
    const deck = (x0: number, x1: number, z0: number, z1: number) => {
      p.box(h, 'planks', [x0, F - 0.08, z0], [x1, F, z1], x1 - x0 < z1 - z0);
      p.box(h, 'planks', [x0, F - 0.14, z0], [x1, F - 0.08, z1]);
      p.solid([x0, y0, z0], [x1, F, z1]);
    };
    const [wx, ex, nz] = [-8.7, 9, -16.1];
    deck(-12, wx, -17.8, -7.8);
    deck(ex, 12, -17.8, -7.8);
    deck(wx, ex, -17.8, nz);
    for (let z = -17.3; z < -7.9; z += 0.95) {
      p.box(h, 'beam', [-12, y0, z - 0.07], [wx, F - 0.14, z + 0.07]);
      p.box(h, 'beam', [ex, y0, z - 0.07], [12, F - 0.14, z + 0.07]);
    }
    for (let x = wx + 0.8; x < ex; x += 0.95) p.box(h, 'beam', [x - 0.07, y0, -17.8], [x + 0.07, F - 0.14, nz], true);
    p.box(h, 'beam', [wx - 0.14, F - 0.42, nz - 0.1], [wx + 0.1, F + 0.02, -7.8]);
    p.box(h, 'beam', [ex - 0.1, F - 0.42, nz - 0.1], [ex + 0.14, F + 0.02, -7.8]);
    p.box(h, 'beam', [wx - 0.14, F - 0.42, nz - 0.14], [ex + 0.14, F + 0.02, nz + 0.1]);
    p.rail(h, [wx - 0.02, F, nz], [wx - 0.02, F, -7.86]);
    p.rail(h, [ex + 0.02, F, nz], [ex + 0.02, F, -7.86]);
    p.rail(h, [wx - 0.02, F, nz], [ex + 0.02, F, nz]);
    const post = (x: number, z: number, braceX: number, braceZ: number) => {
      p.box(h, 'beam', [x - 0.14, 0, z - 0.14], [x + 0.14, F - 0.42, z + 0.14], true);
      p.box(h, 'ashlar', [x - 0.22, 0, z - 0.22], [x + 0.22, 0.32, z + 0.22]);
      p.solid([x - 0.17, 0, z - 0.17], [x + 0.17, F - 0.42, z + 0.17]);
      for (const s of [-1, 1]) {
        if (braceX) p.bar(h, 'beam', [x, 2.9, z], [x + s * 0.85, F - 0.44, z], 0.06, 0.08);
        if (braceZ) p.bar(h, 'beam', [x, 2.9, z], [x, F - 0.44, z + s * 0.85], 0.06, 0.08);
      }
      p.block(h, [x - 0.25, x + 0.25], [z - 0.25, z + 0.25]);
    };
    for (const z of [-11.1]) {
      post(wx, z, 0, 1);
      post(ex, z, 0, 1);
    }
    for (const x of [wx, -2.8, 3.1, ex]) post(x, nz, 1, 0);

    // The dais, one step up, with a carpet running to it.
    p.box(h, 'planks', [5.6, 0, -16.6], [12, 0.18, -10.3]);
    p.box(h, 'ashlar', [5.5, 0, -16.7], [5.6, 0.17, -10.2]);
    p.box(h, 'ashlar', [5.5, 0, -10.3], [12, 0.17, -10.2]);
    p.box(h, 'ashlar', [5.5, 0, -16.7], [12, 0.17, -16.6]);
    p.solid([5.5, 0, -16.7], [12, 0.18, -10.2]);
    p.box('hall_carpet', 'red', [-11.2, 0.004, -13.85], [5.48, 0.018, -12.15]);
    p.box('hall_carpet', 'gold', [-11.2, 0.003, -13.95], [5.48, 0.015, -12.05]);
    p.box('hall_carpet', 'red', [5.62, 0.182, -13.85], [11.4, 0.196, -12.15]);

    p.hearth(h, 's', 0, 2.6, 1.9, G, 34, 17, 1, 4.9);

    // The roof: trusses, purlins, boards and slates, and the gable ends.
    const eave = HALL_TOP - 0.05, ridge = 12.9, z0 = -18.6, z1 = -7, zm = -12.8;
    const slope = (g: string, s: SurfaceId, x0: number, x1: number, lift: number, thick: number, over: number) => {
      const fall = (ridge - eave) / (zm - z0);
      for (const [e, dir] of [[z0, -1], [z1, 1]] as const) {
        const ze = e + dir * over, ye = eave - over * fall + lift, yr = ridge + lift;
        const a: V3[] = [[x0, ye, ze], [x1, ye, ze], [x1, yr, zm], [x0, yr, zm]];
        const b = a.map(([x, y, z]) => [x, y + thick, z] as V3);
        const up = dir === 1 ? b : [...b].reverse(), down = dir === 1 ? [...a].reverse() : a;
        p.castle.faces.push({ group: g, surface: s, corners: up }, { group: g, surface: s, corners: down });
        p.castle.faces.push({ group: g, surface: s, corners: dir === 1 ? [a[0]!, a[1]!, b[1]!, b[0]!] : [a[1]!, a[0]!, b[0]!, b[1]!] });
      }
    };
    slope('hall_roof', 'planks', -12.8, 12.8, 0, 0.08, 0.3);
    slope('outside', 'slates', -13, 13, 0.09, 0.12, 0.55);
    for (const x of [-10.8, -7.2, -3.6, 0, 3.6, 7.2, 10.8]) {
      const zi0 = -17.8, zi1 = -7.8, g = 'hall_roof';
      p.box(g, 'beam', [x - 0.15, 8.15, zi0 - 0.2], [x + 0.15, 8.5, zi1 + 0.2]);
      for (const [z, s] of [[zi0, 1], [zi1, -1]] as const) {
        p.bar(g, 'beam', [x, 8.4, z - s * 0.1], [x, ridge - 0.32, zm], 0.12, 0.14);
        // Curved braces, in three straight pieces, down to a stone corbel.
        const curve: [number, number][] = [[0.1, 6.7], [0.55, 7.35], [1.2, 7.9], [2, 8.18]];
        for (let i = 0; i < 3; i++) p.bar(g, 'beam', [x, curve[i]![1], z + s * curve[i]![0]], [x, curve[i + 1]![1], z + s * curve[i + 1]![0]], 0.1, 0.11);
        p.box(g, 'ashlar', [x - 0.2, 6.35, Math.min(z, z + s * 0.32)], [x + 0.2, 6.72, Math.max(z, z + s * 0.32)]);
        p.box(g, 'ashlar', [x - 0.14, 6.12, Math.min(z, z + s * 0.2)], [x + 0.14, 6.35, Math.max(z, z + s * 0.2)]);
        p.bar(g, 'beam', [x, 8.5, zm + s * 2.6], [x, 10.75, zm + s * 2.6], 0.09);
      }
      p.box(g, 'beam', [x - 0.11, 8.5, zm - 0.11], [x + 0.11, ridge - 0.2, zm + 0.11], true);
      p.box(g, 'beam', [x - 0.09, 10.6, zm - 2.8], [x + 0.09, 10.82, zm + 2.8]);
    }
    for (const t of [0.3, 0.62, 0.94]) {
      for (const [e, s] of [[z0, 1], [z1, -1]] as const) {
        const z = e + s * 5.8 * t, y = eave + (ridge - eave) * t - 0.12;
        p.bar('hall_roof', 'beam', [-12.8, y, z], [12.8, y, z], 0.07, 0.09);
      }
    }
    for (const x of [-12.8, 12]) {
      // The gables, as two halves.
      for (const [e, s] of [[z0, 1], [z1, -1]] as const) {
        const bottom: V3[] = [[x, HALL_TOP - 0.02, e], [x + 0.8, HALL_TOP - 0.02, e], [x + 0.8, HALL_TOP - 0.02, zm], [x, HALL_TOP - 0.02, zm]];
        const top: V3[] = [[x, HALL_TOP + 0.001, e + s * 0.01], [x + 0.8, HALL_TOP + 0.001, e + s * 0.01], [x + 0.8, ridge, zm], [x, ridge, zm]];
        p.wedge('outside', 'keep', bottom, top);
      }
    }
    p.wheel(h, -5, 5.9, -12, 1.05, 8.2, 30, 15);
    p.wheel(h, 5, 5.9, -12, 1.05, 8.2, 30, 15);
    p.torch(h, 'n', -5.8, G, 9, 9);
    p.torch(h, 'n', 6, G, 9, 9);
    p.torch(h, 'w', -11, F, 8, 8);
    p.torch(h, 'e', -11.1, F, 8, 8);
    p.hanging(h, 'n', 0, 1.7, 0.7, 3.5, 'red', 'tower');
    p.hanging(h, 'n', -7.6, 1.2, 0.8, 3.4, 'blue', 'bars');
    p.hanging(h, 'e', -15.6, 1.4, 0.6, 3.5, 'blue', 'tower');
    p.hanging(h, 'e', -13, 2, 0.6, 3.6, 'red', 'tower');
    p.hanging(h, 'e', -11, 1.1, 0.6, 3.5, 'blue', 'bars');
    p.hanging(h, 's', -4.4, 1.3, 0.8, 4.4, 'blue', 'tower');
    p.hanging(h, 's', 4.4, 1.3, 0.8, 4.4, 'blue', 'tower');
    p.hanging(h, 'w', -16, 1.6, F + 0.9, F + 3.3, 'red', 'bars');
  }

  // ---- stairs
  p.spiral('nw_tower', 0, 1, [D, G, F]);
  p.spiral('ne_tower', 1, -1, [G, F]);
  p.spiral('sw_tower', 3, 1, [G, F]);
  p.spiral('se_tower', 2, -1, [D, G, F]);

  // From the buttery down to the undercroft: a flight along the north wall.
  {
    const top = -17, foot = -11.7, z1 = 4.5;
    p.hollow('buttery', [top, -13], [D_TOP, G], [3, z1], { wall: 'ashlar', floor: 'flags', ceiling: 'planks' });
    p.flight('undercroft', 'cellar stairs', foot, top, 3, z1, D, G, 'ashlar', false);
    // A stepped wall on the open side, so nobody climbs in half way up.
    const parts = 6, w = 0.2;
    for (let i = 0; i < parts; i++) {
      const x0 = foot + ((top - foot) * i) / parts, x1 = foot + ((top - foot) * (i + 1)) / parts;
      const y = Math.min(D_TOP, D + ((G - D) * (i + 1)) / parts + 0.75);
      p.box('undercroft', 'ashlar', [x1, D, z1], [x0, y, z1 + w]);
      p.solid([x1, D, z1], [x0, y, z1 + w]);
    }
    p.rail('buttery', [top + 0.1, G, z1 + 0.07], [-12.93, G, z1 + 0.07]);
    p.rail('buttery', [-12.93, G, z1 + 0.07], [-12.93, G, 3.05]);
    // Smooth from the railing down past the floor's edge, so nothing wide can balance on it.
    p.solid([top + 0.1, D_TOP, z1 - 0.03], [-12.87, G + RAIL, z1 + 0.1]);
    p.block('buttery', [-19.2, -12.8], [3, z1 + 0.2]);
    p.block('undercroft', [-17.2, -9.8], [3, z1 + 0.2]);
  }
  // Up from the courtyard to the wall-walk, on the outside.
  {
    const foot = 2.1, top = 7.5, z0 = 7.45;
    p.flight('court', 'wall stairs', foot, top, z0, 9, G, F, 'keep', true);
    p.box('court', 'keep', [top, 0, z0], [9, F - 0.02, 9]);
    p.box('court', 'flags', [top, F - 0.03, z0], [9, F, 9]);
    p.solid([top, 0, z0], [9, F, 9]);
    // A stepped wall on the open side.
    const w = 0.22, parts = 8;
    for (let i = 0; i < parts; i++) {
      const x0 = foot + ((top - foot) * i) / parts, x1 = foot + ((top - foot) * (i + 1)) / parts, y = (F * (i + 1)) / parts + 0.8;
      p.box('court', 'keep', [x0, 0, z0 - w], [x1, y, z0]);
      p.box('court', 'ashlar', [x0 - 0.02, y, z0 - w - 0.03], [x1 + 0.02, y + 0.08, z0 + 0.03]);
      p.solid([x0, 0, z0 - w], [x1, y + 0.08, z0]);
    }
    p.box('court', 'keep', [top, 0, z0 - w], [9, F + RAIL - 0.08, z0]);
    p.box('court', 'ashlar', [top, F + RAIL - 0.08, z0 - w - 0.03], [9, F + RAIL, z0 + 0.03]);
    p.solid([top, 0, z0 - w], [9, F + RAIL, z0]);
    p.block('court', [foot - 1.2, 9], [z0 - 0.35, 9]);
  }

  // ---- the courtyard: a well under a little roof
  {
    const x = -4.6, z = 3.4, g = 'court';
    p.turnedShape(g, 'ashlar', x, z, [[0, 1.02], [0.12, 1.02], [0.12, 0.95], [0.78, 0.95], [0.78, 1.04], [0.92, 1.04]], 16);
    p.turnedShape(g, 'water', x, z, [[0.92, 0.72], [0.925, 0.72]], 16);
    for (const s of [-1, 1]) {
      p.box(g, 'beam', [x + s * 0.88 - 0.08, 0.9, z - 0.08], [x + s * 0.88 + 0.08, 2.35, z + 0.08], true);
      p.bar(g, 'beam', [x + s * 0.88, 2.3, z], [x + s * 0.88, 2.75, z], 0.07);
      for (const t of [-1, 1]) p.bar(g, 'beam', [x + s * 0.88, 2.25, z + t * 0.62], [x + s * 0.88, 2.82, z], 0.05, 0.05);
      const face = [[x - 1.25, 2.2, z + s * 0.85], [x + 1.25, 2.2, z + s * 0.85], [x + 1.25, 2.95, z], [x - 1.25, 2.95, z]] as V3[];
      p.castle.faces.push({ group: g, surface: 'slates', corners: s === 1 ? face : [...face].reverse() });
      p.castle.faces.push({ group: g, surface: 'planks', corners: (s === 1 ? [...face].reverse() : face).map(([a, b, c]) => [a, b - 0.03, c] as V3) });
    }
    p.bar(g, 'beam', [x - 1.05, 1.75, z], [x + 1.05, 1.75, z], 0.07);
    p.bar(g, 'iron', [x + 1.05, 1.75, z], [x + 1.05, 1.5, z + 0.12], 0.015);
    p.bar(g, 'gold', [x, 1.7, z], [x, 0.95, z], 0.012);
    const ring = (y: number): V3[][] => [0, 1, 2, 3].map((k) => [[x, y, z], ...[0, 1, 2].map((j) => [x + Math.cos(((k * 2 + j) * Math.PI) / 4) * 1.03, y, z + Math.sin(((k * 2 + j) * Math.PI) / 4) * 1.03] as V3)]);
    ring(0).forEach((b, i) => p.solidWedge(b, ring(0.92)[i]!));
    for (const s of [-1, 1]) p.solid([x + s * 0.88 - 0.08, 0.9, z - 0.08], [x + s * 0.88 + 0.08, 2.35, z + 0.08]);
    p.block(g, [x - 1.2, x + 1.2], [z - 1.2, z + 1.2]);
    p.torch(g, 'n', -5, G, 13, 13, 2.3);
    p.torch(g, 'n', 5, G, 13, 13, 2.3);
    p.torch(g, 's', -2.9, G, 12, 12, 2.3);
    p.torch(g, 'e', 2.6, G, 11, 11, 2.3);
    p.torch(g, 'w', 1, G, 11, 11, 2.3);
    p.hanging(g, 'n', -2.6, 1.4, 1.6, 5.2, 'red', 'tower');
    p.hanging(g, 'n', 2.6, 1.4, 1.6, 5.2, 'red', 'tower');
  }

  // ---- fires, torches, beams and vaults of the other rooms
  p.hearth('kitchen', 'w', -3.4, 2.4, 1.75, G, 26, 13, 1.05);
  p.hearth('armoury', 'e', -2.6, 1.7, 1.5, G, 20, 12, 1);
  p.hearth('bedchamber', 'w', -2.3, 1.7, 1.45, F, 18, 12, 0.8);
  p.hearth('chart_room', 's', 11.2, 1.3, 1.3, F, 13, 10, 0.7);
  p.hearth('guard_w', 'n', -8.8, 1.4, 1.35, G, 15, 11, 0.8);
  p.torch('kitchen', 's', -12.6, G, 9, 9);
  p.torch('kitchen', 'e', -5.8, G, 8, 9);
  p.torch('buttery', 's', -17.6, G, 9, 9);
  p.torch('buttery', 'n', -11.6, G, 9, 9);
  p.torch('armoury', 'w', 2.4, G, 10, 10);
  p.torch('armoury', 's', 16.4, G, 10, 10);
  p.torch('treasury', 'e', 7.4, G, 10, 9);
  p.torch('gate', 'w', 14.2, G, 11, 10);
  p.torch('gate', 'e', 14.2, G, 11, 10);
  p.torch('guard_w', 's', -10.6, G, 9, 9);
  p.torch('guard_e', 'n', 8.2, G, 10, 10);
  p.torch('guard_e', 's', 5.4, G, 8, 9);
  p.torch('w_pass', 'w', -10, G, 8, 8);
  p.torch('e_pass', 'e', -10, G, 8, 8);
  p.torch('w_landing', 'n', -17.6, F, 8, 8);
  p.torch('e_landing', 'n', 17.6, F, 8, 8);
  p.torch('wall_walk', 'w', 14.4, F, 11, 11);
  p.torch('wall_walk', 'e', 14.4, F, 11, 11);
  p.wheel('library', 14.5, F + 2.75, -2.4, 0.7, F_TOP, 17, 11);
  p.wheel('solar', -14.5, F + 2.75, 6, 0.6, F_TOP, 13, 10);
  p.torch('bedchamber', 's', -16.5, F, 8, 9);
  p.torch('d_pass', 'w', -9.2, D, 8, 8);
  p.torch('cellar', 'w', -2.4, D, 10, 10);
  p.torch('cellar', 'e', -5, D, 9, 9);
  p.torch('undercroft', 's', -14.6, D, 10, 10);
  p.torch('corridor', 's', -1.4, D, 8, 9);
  p.torch('corridor', 's', 5.4, D, 8, 9);
  p.torch('dungeon', 's', -4.6, D, 11, 11);
  p.torch('dungeon', 's', 4.6, D, 11, 11);
  p.torch('dungeon', 'n', 2, D, 9, 10);
  p.torch('crypt', 'e', -4.6, D, 9, 10);
  p.torch('crypt', 'e', 3.4, D, 9, 10);
  p.torch('crypt', 'w', 2.2, D, 8, 9);
  // The cells have only what falls through the bars, and one dim torch each.
  for (const [id, x] of [['cell_1', -7.6], ['cell_2', 0], ['cell_3', 7.6]] as const) p.torch(id, 'n', x, D, 4.5, 7);
  // Each tower: one torch for every storey, on an outer wall just above the steps.
  p.torch('nw_tower', 'w', -16.4, D + 1.7, 14, 10);
  p.torch('nw_tower', 'w', -16.4, G + 1.7, 14, 10);
  p.torch('nw_tower', 'n', -14, F, 14, 10);
  p.torch('se_tower', 'e', 14.8, D + 1.7, 14, 10);
  p.torch('se_tower', 'e', 14.8, G + 1.7, 14, 10);
  p.torch('se_tower', 's', 14, F, 14, 10);
  p.torch('ne_tower', 'e', -16.4, G + 1.7, 14, 10);
  p.torch('ne_tower', 'n', 14, F, 14, 10);
  p.torch('sw_tower', 'w', 14.8, G + 1.7, 14, 10);
  p.torch('sw_tower', 's', -14, F, 14, 10);

  const every = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step + 1e-6) + 1 }, (_, i) => round(from + i * step));
  for (const id of ['kitchen', 'bedchamber', 'library']) p.beams(id, 'z', every(-6.2, 1.8, 1.52));
  p.beams('armoury', 'z', every(-6.2, 4.6, 1.56));
  for (const id of ['buttery', 'solar', 'chart_room']) p.beams(id, 'x', id === 'chart_room' ? every(10.6, 18.8, 1.6) : every(-18.4, -10.2, 1.6));
  p.beams('undercroft', 'x', [-11, -9.95]);
  for (const x of every(-18.4, -12.4, 1.5)) p.box('undercroft', 'beam', [x - 0.12, D_TOP - 0.26, 4.6], [x + 0.12, D_TOP, 9]);
  p.box('undercroft', 'beam', [-19.2, D_TOP - 0.34, 4.5], [-11, D_TOP - 0.02, 4.74]);
  p.beams('treasury', 'x', every(10.6, 18.8, 1.6));
  p.beams('gate', 'z', [10.6, 13.3, 15.2], 0.3);
  p.beams('guard_w', 'x', every(-11.2, -4.2, 1.7));
  p.beams('guard_e', 'x', every(4.4, 11.4, 1.7));
  for (const id of ['w_pass', 'w_landing']) p.beams(id, 'x', [-18.2, -16.4, -12.98]);
  for (const id of ['e_pass', 'e_landing']) p.beams(id, 'x', [18.2, 16.4, 12.98]);

  p.vault('cellar', 'x', [-17.6, -12.8]);
  p.vault('corridor', 'x', [-7, -3, 3, 7]);
  p.vault('dungeon', 'x', [-7.6, -2.6, 2.6, 7.6]);
  p.vault('crypt', 'z', [-5.4, -2.4, 2.2, 7]);
  p.vault('d_pass', 'x', [-16.8]);
  for (const id of ['cell_1', 'cell_2', 'cell_3']) p.vault(id, 'z', []);

  // ---- the cells: bars from wall to wall, with a gate standing open
  for (const [id, x0, x1, gate] of [['cell_1', -8.4, -4, -5.2], ['cell_2', -2.1, 2.1, 0.9], ['cell_3', 4, 8.4, 5.2]] as const) {
    const top = D + 2.45, z0 = -2.8, z1 = -2, g0 = round(gate - 0.75), g1 = round(gate + 0.75), zb = -2.35;
    p.hollow(id, [x0, x1], [D, top], [z0, z1], { wall: 'ashlar', floor: 'flags', ceiling: 'ashlar' });
    const bar = (x: number) => p.bar(id, 'iron', [x, D, zb], [x, top, zb], 0.018);
    for (let x = x0 + 0.08; x < x1; x += 0.15) if (x < g0 + 0.01 || x > g1 - 0.01) bar(x);
    for (const x of [g0, g1]) p.box(id, 'iron', [x - 0.035, D, zb - 0.035], [x + 0.035, top, zb + 0.035]);
    for (const y of [0.12, 1.2, 2.33]) {
      for (const [a, b] of [[x0, g0], [g1, x1]] as const) p.box(id, 'iron', [a, D + y - 0.03, zb - 0.022], [b, D + y + 0.03, zb + 0.022]);
    }
    for (const [a, b] of [[x0, g0], [g1, x1]] as const) p.solid([a, D, zb - 0.06], [b, top, zb + 0.06]);
    // The gate, swung back into the cell.
    const hinge = g0 + 0.05;
    for (let i = 0; i <= 9; i++) p.bar(id, 'iron', [hinge, D + 0.06, zb - 0.1 - i * 0.145], [hinge, top - 0.1, zb - 0.1 - i * 0.145], 0.016);
    for (const y of [0.1, 0.8, 1.6, 2.3]) p.box(id, 'iron', [hinge - 0.02, D + y - 0.03, zb - 1.43], [hinge + 0.02, D + y + 0.03, zb - 0.06]);
    p.solid([hinge - 0.04, D, zb - 1.45], [hinge + 0.04, top - 0.08, zb - 0.06]);
    const r = p.get(id), c = p.get('corridor');
    r.openings.push({ wall: 's', from: g0, to: g1, kind: 'door', y: D, head: top, leadsTo: 'corridor' });
    c.openings.push({ wall: 'n', from: g0, to: g1, kind: 'door', y: D, head: top, leadsTo: id });
    p.block(id, [g0 - 0.2, g0 + 0.2], [zb - 1.5, zb]);
    p.castle.doorways.push({ a: 'corridor', b: id, pos: [gate, D, -2.4], width: g1 - g0, height: 2.45 });
  }

  for (const x of [-7.2, -2.6, 6]) p.shackles('dungeon', 'n', x);
  for (const x of [-1.2, 6.6]) p.shackles('dungeon', 's', x);
  p.shackles('cell_1', 'n', -6);
  p.shackles('cell_2', 'e', -4.6);
  p.shackles('cell_3', 'w', -5.4);
  p.shelf('kitchen', 's', -14, -10.4, 1.45);
  p.rack('armoury', 'n', 10.1, 12.7);
  p.rack('armoury', 'w', -0.9, 1.4);
  p.rack('armoury', 'e', 1.2, 3.4);
  p.bookcase('library', 'n', 16, 19, 2.8, 3);
  p.bookcase('library', 's', 13.3, 19, 2.8, 8);
  p.bookcase('library', 'n', 10, 12.9, 2.8, 21);
  p.bookcase('chart_room', 's', 14.9, 16.2, 2.4, 5);
  // ---- hangings and carpets elsewhere
  p.hanging('bedchamber', 'n', -17.4, 1.9, F + 0.5, F + 3.1, 'blue', 'tower');
  p.hanging('solar', 's', -17.8, 1.6, F + 0.5, F + 3.1, 'red', 'bars');
  p.hanging('solar', 's', -11.4, 1.6, F + 0.5, F + 3.1, 'red', 'tower');
  p.hanging('chart_room', 'n', 16.4, 2, F + 0.6, F + 3, 'blue', 'bars');
  p.hanging('guard_e', 'w', 14.8, 1.3, 0.7, 3.1, 'red', 'tower');
  const carpet = (id: string, surface: 'red' | 'blue', x0: number, x1: number, z0: number, z1: number) => {
    p.box(`${id}_carpet`, surface, [x0, F + 0.004, z0], [x1, F + 0.016, z1]);
    p.box(`${id}_carpet`, 'gold', [x0 - 0.1, F + 0.003, z0 - 0.1], [x1 + 0.1, F + 0.013, z1 + 0.1]);
  };
  carpet('bedchamber', 'red', -16.6, -12.4, -4.4, -0.6);
  carpet('library', 'blue', 12.4, 16.8, -4, -0.8);
  carpet('solar', 'blue', -16.4, -12.8, 4.9, 7.2);

  // ---- battlements
  const W = -20, E = 20, N = -18.6, S = 17;
  for (const [x, z] of [[-16, -14.6], [16, -14.6], [-16, 13], [16, 13]] as const) {
    p.battlement('x', x - 4, x + 4, z - 4, TOWER_TOP, 1);
    p.battlement('x', x - 4, x + 4, z + 4, TOWER_TOP, -1);
    p.battlement('z', z - 4, z + 4, x - 4, TOWER_TOP, 1);
    p.battlement('z', z - 4, z + 4, x + 4, TOWER_TOP, -1);
  }
  p.battlement('z', -10.6, 9, W, ROOF, 1);
  p.battlement('z', -10.6, 9, E, ROOF, -1);
  p.battlement('z', -7, 9, -9, ROOF, -1);
  p.battlement('z', -7, 9, 9, ROOF, 1);
  // The wall-walk's own teeth stand on its outer wall.
  for (let x = -11.6; x < 11.9; x += 1.66) {
    p.box('battlements', 'keep', [x, F + RAIL, 16.45], [x + 0.95, F + 2, 17]);
    p.box('battlements', 'ashlar', [x - 0.05, F + 2, 16.4], [x + 1, F + 2.1, 17.05]);
  }
  p.box('battlements', 'ashlar', [-12, F + RAIL, 16.16], [12, F + RAIL + 0.04, 17.04]);
  p.box('battlements', 'ashlar', [-12, F + RAIL, 8.96], [7.4, F + RAIL + 0.04, 9.84]);
  // Nobody climbs over the outer wall.
  p.solid([-12, F + RAIL, 16.45], [12, F + 4.4, 17]);
  // A plinth and a string course round the outside.
  for (const [x0, x1, z0, z1] of [[W - 0.15, E + 0.15, N - 0.15, N], [W - 0.15, -1.9, S, S + 0.15], [1.9, E + 0.15, S, S + 0.15], [W - 0.15, W, N, S], [E, E + 0.15, N, S]] as const) p.box('outside', 'ashlar', [x0, -0.1, z0], [x1, 0.55, z1]);

  // ---- the moor outside, seen through windows and over the wall
  for (const [x0, x1, z0, z1] of [[-90, 90, -90, N], [-90, 90, S, 90], [-90, W, N, S], [E, 90, N, S]] as const) p.box('moor', 'earth', [x0, -0.4, z0], [x1, -0.05, z1]);
  p.box('moor', 'cobbles', [-2.2, -0.3, S], [2.2, 0, 40]);
  let seed = 5;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let i = 0; i < 26; i++) {
    // Low hills, far enough off to be shapes in the dark.
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2, r = 72 + rnd() * 12, tall = 4 + rnd() * 9, wide = 11 + rnd() * 9;
    p.turnedShape('moor', 'earth', Math.cos(a) * r, Math.sin(a) * r, [[-0.5, wide], [tall * 0.45, wide * 0.72], [tall * 0.85, wide * 0.36], [tall, wide * 0.1]], 10);
  }

  // ---- starting places: hunters wait inside the gate, props begin all over the castle
  for (const z of [13.6, 14.9]) for (const x of [-1.95, -0.65, 0.65, 1.95]) p.spawn('hunters', 'gate', x, z, 0);
  const PI = Math.PI;
  p.spawn('props', 'hall', -10.4, -10.9, -PI / 2);
  p.spawn('props', 'hall', 2.2, -14.9, PI / 2);
  p.spawn('props', 'hall', -10.4, -16.2, -PI / 2, F);
  p.spawn('props', 'kitchen', -12.4, -0.6, PI / 2);
  p.spawn('props', 'buttery', -11.4, 8, PI / 2);
  p.spawn('props', 'armoury', 12.6, 3.2, 0);
  p.spawn('props', 'guard_e', 9.6, 14.6, PI / 2);
  p.spawn('props', 'court', 5.6, -4.6, 0);
  p.spawn('props', 'bedchamber', -12.2, 0.8, PI / 2);
  p.spawn('props', 'solar', -17.4, 5.2, -PI / 2);
  p.spawn('props', 'library', 11.6, -4.6, -PI / 2);
  p.spawn('props', 'chart_room', 16.2, 4.6, 0);
  p.spawn('props', 'cellar', -16.8, -3.6, 0);
  p.spawn('props', 'undercroft', -17.6, 7.2, -PI / 2);
  p.spawn('props', 'dungeon', 0.2, 6.8, 0);
  p.spawn('props', 'crypt', 14.4, -5.2, PI);

  // ---- carve the stone
  const c = p.castle;
  const open = { room: 'outside', wall: 'keep', floor: 'flags', ceiling: 'keep' } as const;
  const seen = carve<SurfaceId>(p.masses, p.hollows, open, 0);
  for (const f of seen.faces) c.faces.push({ group: f.room, surface: f.surface, corners: f.corners });
  // Coordinates are rounded for the download, one object at a time, so two rooms may miss each other by a hair. This lies behind the seams.
  for (const s of seen.solids) {
    const gap = 0.04;
    p.box('core', 'core', s.min.map((v) => v + gap) as V3, s.max.map((v) => v - gap) as V3);
  }
  const felt = carve<SurfaceId>(p.masses, p.passable, open, 0);
  for (const f of felt.faces) c.faces.push({ group: f.room, surface: null, corners: f.corners });

  c.lamps.sort((a, b) => b.candela - a.candela);
  c.extras = {
    tagline: 'Hold the walls. Trust no barrel.',
    description: 'A castle by torchlight, open to visitors until dusk: a great hall and courtyard, an armoury, chambers and a wall-walk above, a dungeon below, and winding stairs in every tower.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 300,
    look: {
      style: 'realistic',
      exposure: 1.75,
      skyTop: '#0a1220', skyHorizon: '#26334a', fog: '#1a2436', fogNear: 45, fogFar: 170,
      sunColor: '#9db8e8', sunIntensity: 1.5, sunDir: [0.42, 0.72, 0.6],
      ambientSky: '#31425e', ambientGround: '#1d1a18', ambientIntensity: 1.35,
    },
    rooms: c.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
    flames: c.flames.map((f) => ({ pos: f.pos, size: f.size })),
  };
  return c;
}

/** Puts the building into a Builder. `material` gives the material for each surface. */
export function buildCastle(b: Builder, castle: Castle, material: (id: SurfaceId) => Material): void {
  const tile = (id: SurfaceId) => SURFACES[id].tile;
  const name = (group: string) => `NOCOL_${group}`;
  for (const x of castle.boxes) b.slab(name(x.group), x.min, x.max, material(x.surface), tile(x.surface), x.turn);
  for (const w of castle.wedges) b.wedge(name(w.group), w.bottom, w.top, material(w.surface), tile(w.surface), w.turn);
  for (const f of castle.faces) {
    if (f.surface) b.quad(name(f.group), f.corners, material(f.surface), tile(f.surface));
    else b.quad('Castle', f.corners, null);
  }
  for (const s of castle.solids) b.col('Castle', s.min, s.max);
  for (const s of castle.solidWedges) b.colWedge('Castle', s.bottom, s.top);
  // The file's own lights are for other programs; the game takes the list below. Sixteen is all it reads.
  castle.lamps.slice(0, 16).forEach((l, i) => b.lamp(`Lamp_${l.room}_${i}`, l.pos, l.color, l.candela, l.range));
  for (const s of castle.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of castle.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({ ...castle.extras, lamps: castle.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range, flicker: l.flicker })) });
}

/** Flat-coloured materials, for building the castle without its scans. */
export function flatMaterials(b: Builder): (id: SurfaceId) => Material {
  return (id) => b.plain(id, SURFACES[id].flat, id === 'glass' ? { alpha: 0.18, roughness: 0.05 } : {});
}
