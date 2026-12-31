/**
 * The Sunken Tomb as plain numbers: the camp in the sun, the burial chambers
 * under it, the five ways between them, what is solid, lamps, starting places
 * and the light. Nothing here reads a file, so the tests can build the map
 * without any downloaded scan.
 *
 * East is +X and north is -Z. A cliff closes the north side, with a temple cut
 * into it. The camp stands on level sand in front, and the tomb lies five
 * metres below the camp:
 *
 *   - a stair cut into the sand, on the west side, to the antechamber;
 *   - a hole where a roof fell in, with a slope of sand, to the pillared hall;
 *   - the robbers' tunnel, from inside the store tent to the treasury;
 *   - a stair behind the temple's west door, to the room of the scribes;
 *   - a shaft in the temple's side chapel. That one only goes down.
 */
import { type Area, carve, type Hollow, type V3 } from './carve.ts';
import { fbm, lerp, noise, smooth } from './sculpt.ts';

export type { Area, V3 };
export type P2 = [number, number];
type Side = 'n' | 's' | 'e' | 'w';

export type SurfaceId = 'ashlar' | 'paving' | 'rock' | 'painted' | 'texts' | 'stars' | 'canvas' | 'timber' | 'rope' | 'bronze' | 'iron' | 'gold' | 'coals' | 'bulb' | 'shade' | 'carpet' | 'core';

/** Which Poly Haven scan each surface is, its tint, how many metres it covers, and a flat colour to stand in for it. */
export const SURFACES: Record<SurfaceId, { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }> = {
  ashlar: { scan: 'sandstone_blocks_04', tint: [0.86, 0.84, 0.78], tile: 3, flat: [0.62, 0.46, 0.3] },
  paving: { scan: 'sandstone_blocks_08', tint: [1, 0.94, 0.84], tile: 2.8, flat: [0.5, 0.41, 0.29] },
  rock: { scan: 'sandstone_cracks', tint: [0.74, 0.76, 0.74], tile: 3, flat: [0.55, 0.38, 0.24] },
  // These three are painted by tomb_art.ts.
  painted: { scan: '', tint: [0.7, 0.55, 0.36], tile: 8, flat: [0.7, 0.55, 0.36] },
  texts: { scan: '', tint: [0.7, 0.55, 0.36], tile: 6, flat: [0.7, 0.55, 0.36] },
  stars: { scan: '', tint: [0.06, 0.1, 0.2], tile: 2.4, flat: [0.06, 0.1, 0.2] },
  canvas: { scan: 'hessian_380', tint: [1, 0.96, 0.88], tile: 1.6, flat: [0.72, 0.64, 0.5] },
  timber: { scan: 'weathered_planks', tint: [1, 0.86, 0.7], tile: 1.6, flat: [0.3, 0.23, 0.17] },
  rope: { scan: '', tint: [0.42, 0.33, 0.2], tile: 1, flat: [0.42, 0.33, 0.2], roughness: 1 },
  bronze: { scan: '', tint: [0.3, 0.19, 0.09], tile: 1, flat: [0.3, 0.19, 0.09], roughness: 0.5 },
  iron: { scan: '', tint: [0.05, 0.048, 0.045], tile: 1, flat: [0.05, 0.048, 0.045], roughness: 0.7 },
  gold: { scan: '', tint: [0.78, 0.5, 0.16], tile: 1, flat: [0.78, 0.5, 0.16], roughness: 0.35 },
  coals: { scan: '', tint: [0.5, 0.1, 0.02], tile: 1, flat: [0.5, 0.1, 0.02], roughness: 1 },
  bulb: { scan: '', tint: [1, 0.86, 0.6], tile: 1, flat: [1, 0.86, 0.6], roughness: 0.4 },
  shade: { scan: '', tint: [0.09, 0.14, 0.1], tile: 1, flat: [0.09, 0.14, 0.1], roughness: 0.45 },
  carpet: { scan: 'quatrefoil_jacquard_fabric', tint: [0.75, 0.6, 0.5], tile: 1.1, flat: [0.4, 0.09, 0.06] },
  core: { scan: '', tint: [0.03, 0.024, 0.018], tile: 1, flat: [0.03, 0.024, 0.018], roughness: 1 },
};

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
export interface PlanWedge { group: string; surface: SurfaceId; bottom: V3[]; top: V3[] }
/** `room` gives the height that a painted wall is stretched over. */
export interface PlanFace { group: string; surface: SurfaceId; corners: V3[]; y0: number; y1: number }
export interface PlanLamp { room: string; pos: V3; color: V3; candela: number; range: number; flicker: number }
export interface PlanSpawn { pos: V3; yaw: number; at: string }
export interface Doorway { name: string; pos: V3; width: number; height: number; alongX: boolean }
export interface Zone extends Area { id: string; kind: string }
export interface Column { x: number; z: number; y0: number; y1: number; broken: boolean }
/** A straight pole, rope or wire. */
export interface Stick { surface: SurfaceId; from: V3; to: V3; thick: number }
export interface Bowl { x: number; z: number; y: number; tall: number }

export interface Tomb {
  boxes: PlanBox[];
  wedges: PlanWedge[];
  faces: PlanFace[];
  sticks: Stick[];
  columns: Column[];
  bowls: Bowl[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  /** Solid sheets, such as the skin of a tent. */
  sheets: V3[][];
  zones: Zone[];
  doorways: Doorway[];
  flights: { name: string; rise: number; run: number }[];
  lamps: PlanLamp[];
  flames: { pos: V3; size: number }[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Floor of the tomb. The camp is at 0. */
export const DEEP = -5;
/** Undersides of the ceilings: small rooms, the hall, the burial chamber. */
const LOW = -1.9, HALL_TOP = -0.8, BURIAL_TOP = -0.7;
/** Where people can go in the open. The walls that keep them in are invisible. */
export const EDGE = { x: 28.5, south: 23.5 };
/** The dressed front of the temple, set back into the cliff. */
export const FRONT = { z: -15, half: 8, top: 8 };
export const PIT = -1.2;

/** Holes in the sand: x from, x to, z from, z to. */
export const STAIR: Rect = [-26.5, -17, 0.2, 3.2];
export const BREACH: Rect = [2.6, 8, 4.6, 18.2];
export const TUNNEL: Rect = [20.5, 22.2, 4.1, 9.4];
export const TRENCH: Rect = [-24, -14, -11, -4.4];
export const HOLES: Rect[] = [STAIR, BREACH, TUNNEL, TRENCH];
type Rect = [number, number, number, number];

/** Tents: where the canvas meets the sand, how high the wall and the ridge are, and which way the ridge runs. */
export interface Tent { id: string; x: P2; z: P2; wall: number; ridge: number; along: 'x' | 'z'; doors: [boolean, boolean] }
export const TENTS: Tent[] = [
  { id: 'director', x: [-25, -18.6], z: [8, 12.6], wall: 1.9, ridge: 3.3, along: 'x', doors: [true, true] },
  { id: 'finds', x: [10, 17.4], z: [-10.6, -5.6], wall: 1.9, ridge: 3.4, along: 'x', doors: [true, true] },
  { id: 'store', x: [18.4, 24.4], z: [2.2, 12.6], wall: 1.9, ridge: 3.5, along: 'z', doors: [true, true] },
  { id: 'sleeping_1', x: [10.6, 13.8], z: [15.5, 19.6], wall: 1.35, ridge: 2.75, along: 'z', doors: [true, false] },
  { id: 'sleeping_2', x: [15.2, 18.4], z: [15.5, 19.6], wall: 1.35, ridge: 2.75, along: 'z', doors: [true, false] },
];
/** The mess: a flat awning on poles, open all round. */
export const MESS: Rect = [-13.4, -5.6, 12.2, 17.2];

// ---------------------------------------------------------------- the ground

/** Dead level places. */
const LEVEL: Rect[] = [
  ...HOLES, ...TENTS.map((t): Rect => [t.x[0], t.x[1], t.z[0], t.z[1]]), MESS, [-9, 9, -17, -3], [-22, -8, 18.8, 23.5],
];
/** Heaps of what was dug out: x, z, radius, height. Gentle enough to walk over. */
const HEAPS: [number, number, number, number][] = [[-26, -8, 4.2, 1.25], [23.6, -7.6, 5.4, 2.0], [-15.6, 6.6, 2.6, 0.7], [13.4, 8.6, 3.6, 1.1], [26, 18.6, 4.6, 1.4], [0.2, 21.4, 3.2, 0.7], [-26.5, 19, 4, 1.1]];

/** Height of the open sand, never below 0. The solid ground and the drawn one are both made from it. */
export function ground(x: number, z: number): number {
  let level = 0;
  for (const [x0, x1, z0, z1] of LEVEL) level = Math.max(level, smooth(3, 0.5, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))));
  let up = 0.3 * smooth(0.35, 0.75, fbm(x / 6 + 11, z / 6 + 3, 0, 3));
  for (const [hx, hz, r, h] of HEAPS) up += h * smooth(1, 0, Math.hypot(x - hx, z - hz) / r) * lerp(0.86, 1.1, noise(x * 0.9, z * 0.9));
  // Dunes beyond the camp, ever higher.
  const out = Math.hypot(Math.max(Math.abs(x) - 30, 0), Math.max(z - 25, 0));
  const dunes = smooth(2, 60, out) * (3 + 9 * fbm(x / 60 + 3, z / 38 + 9, 0, 3)) * (0.72 + 0.28 * Math.sin((x * 0.5 + z) / 17 + 2 * noise(x / 40, z / 40)));
  return up * (1 - level) + dunes;
}

const GRID = 1.25;
/** Grid lines of the ground, with one along every edge of a hole. */
const lines = (from: number, to: number, edges: number[]): number[] => {
  const cuts = [...new Set(edges)].filter((e) => e > from && e < to);
  const plain = Array.from({ length: Math.round((to - from) / GRID) + 1 }, (_, i) => from + i * GRID).filter((v) => cuts.every((c) => Math.abs(c - v) > 0.4));
  return [...plain, ...cuts].sort((a, b) => a - b);
};
const XS = lines(-30, 30, HOLES.flatMap((h) => [h[0], h[1]])), ZS = lines(-16.25, 25, HOLES.flatMap((h) => [h[2], h[3]]));
export const gridX = (): number[] => XS;
export const gridZ = (): number[] => ZS;
export const inHole = (x: number, z: number): boolean => HOLES.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);

/** The sand's height as drawn: flat triangles between the grid lines. */
export function groundAt(x: number, z: number): number {
  if (x < XS[0]! || x > XS.at(-1)! || z < ZS[0]! || z > ZS.at(-1)!) return ground(x, z);
  const find = (l: number[], v: number) => Math.min(l.length - 2, Math.max(0, l.findIndex((e) => e > v) - 1));
  const i = find(XS, x), j = find(ZS, z), x0 = XS[i]!, x1 = XS[i + 1]!, z0 = ZS[j]!, z1 = ZS[j + 1]!;
  const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0), a = ground(x0, z0), b = ground(x1, z0), c = ground(x1, z1), d = ground(x0, z1);
  return u > v ? a + (b - a) * u + (c - b) * v : a + (c - d) * u + (d - a) * v;
}

/** Height of whatever one stands on in the open. */
export function floorAt(x: number, z: number): number {
  const [x0, x1, z0, z1] = TRENCH;
  if (x > x0 && x < x1 && z > z0 && z < z1) return PIT;
  return z < FRONT.z ? 0 : groundAt(x, z);
}

/** How far the cliff has weathered back at a height: always further up than below, so nobody can stand on it. */
export function cliffZ(x: number, y: number): number {
  const turn = 26 * smooth(29, 62, Math.abs(x));
  const lump = 1.5 * (fbm(x / 5 + 20, 4, 0, 3) - 0.5) * smooth(7, 11, Math.abs(x));
  const layers = 0.13 * y + 0.34 * Math.floor(y / 1.7) * 0.4 + 0.3 * noise(x / 2.3, y / 1.7, 5) * smooth(0, 1, y);
  return -13.3 + turn + lump - layers;
}

// ----------------------------------------------------------------- building

const EPS = 1e-6;
const round = (v: number) => Math.round(v * 1000) / 1000;
const FIRE: V3 = [1, 0.6, 0.29], ELECTRIC: V3 = [1, 0.8, 0.52];

interface Look { wall: SurfaceId; floor: SurfaceId; ceiling: SurfaceId }

class Plan {
  readonly map: Tomb = {
    boxes: [], wedges: [], faces: [], sticks: [], columns: [], bowls: [], solids: [], solidWedges: [], sheets: [], zones: [], doorways: [], flights: [], lamps: [], flames: [], spawns: { props: [], hunters: [] }, extras: {},
  };
  readonly masses: Area[] = [];
  readonly hollows: Hollow<SurfaceId>[] = [];
  private readonly heights = new Map<string, P2>();

  mass(x: P2, y: P2, z: P2): void {
    this.masses.push({ min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  hollow(room: string, x: P2, y: P2, z: P2, s: Look): void {
    this.hollows.push({ room, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], ...s });
  }

  room(id: string, kind: string, x: P2, y: P2, z: P2, s: Look): void {
    this.heights.set(id, y);
    this.hollow(id, x, y, z, s);
    this.zone(id, kind, x, y, z);
  }

  zone(id: string, kind: string, x: P2, y: P2, z: P2): void {
    this.map.zones.push({ id, kind, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if ([0, 1, 2].some((i) => max[i]! - min[i]! < EPS)) return;
    this.map.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if ([0, 1, 2].some((i) => max[i]! - min[i]! < EPS)) return;
    this.map.solids.push({ min, max });
  }

  block(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    this.box(group, surface, min, max, turn);
    this.solid(min, max);
  }

  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (const ring of [bottom, top]) for (let i = 0; i < 4; i++) {
      const p = ring[i]!, q = ring[(i + 1) % 4]!;
      area += p[0] * q[2] - q[0] * p[2];
    }
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, bottom: V3[], top: V3[]): void {
    this.map.wedges.push({ group, surface, ...this.turned(bottom, top) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.map.solidWedges.push(this.turned(bottom, top));
  }

  stick(surface: SurfaceId, from: V3, to: V3, thick: number): void {
    this.map.sticks.push({ surface, from, to, thick });
  }

  /**
   * A doorway through the stone between two rooms, `d0` to `d1` thick. `run`
   * is the wall's direction. Its jambs lean in and a flared cornice sits on
   * top, on each side that `faces` names.
   */
  door(name: string, run: 'x' | 'z', at: number, d0: number, d1: number, floor: number, width = 1.9, height = 2.5, faces: (1 | -1)[] = [-1, 1], s: Look = { wall: 'ashlar', floor: 'paving', ceiling: 'ashlar' }): void {
    const across: P2 = [round(at - width / 2), round(at + width / 2)], deep: P2 = [d0, d1], y: P2 = [floor, floor + height];
    if (run === 'x') this.hollow(name, across, y, deep, s);
    else this.hollow(name, deep, y, across, s);
    this.map.doorways.push({ name, pos: run === 'x' ? [at, floor, (d0 + d1) / 2] : [(d0 + d1) / 2, floor, at], width, height, alongX: run === 'x' });
    for (const f of faces) {
      const face = f < 0 ? d0 : d1, p = (a: number, h: number, d: number): V3 => (run === 'x' ? [a, h, face + f * d] : [face + f * d, h, a]);
      const slant = (a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, low: number, high: number) =>
        this.wedge('Doors', 'ashlar', [p(a0, y0, -0.02), p(a1, y0, -0.02), p(a1, y0, low), p(a0, y0, low)], [p(b0, y1, -0.02), p(b1, y1, -0.02), p(b1, y1, high), p(b0, y1, high)]);
      const [e0, e1] = across, w = 0.34, top = floor + height;
      slant(e0 - w, e0, e0 - w + 0.1, e0, floor, top, 0.1, 0.07);
      slant(e1, e1 + w, e1, e1 + w - 0.1, floor, top, 0.1, 0.07);
      slant(e0 - w + 0.1, e1 + w - 0.1, e0 - w + 0.11, e1 + w - 0.11, top, top + 0.24, 0.07, 0.07);
      slant(e0 - w + 0.04, e1 + w - 0.04, e0 - w + 0.04, e1 + w - 0.04, top + 0.24, top + 0.29, 0.11, 0.11);
      slant(e0 - w + 0.1, e1 + w - 0.1, e0 - w - 0.02, e1 + w + 0.02, top + 0.29, top + 0.48, 0.05, 0.2);
      slant(e0 - w - 0.04, e1 + w + 0.04, e0 - w - 0.04, e1 + w + 0.04, top + 0.48, top + 0.55, 0.22, 0.22);
    }
  }

  /** Steps drawn over a smooth slope: along `run` from `foot` to `head`, `side` wide. */
  flight(group: string, name: string, run: 'x' | 'z', foot: number, head: number, side: P2, y0: number, y1: number, surface: SurfaceId): void {
    const n = Math.round((y1 - y0) / 0.2), dir = Math.sign(head - foot), long = Math.abs(head - foot);
    for (let i = 1; i <= n; i++) {
      const a = foot + (dir * long * (i - 1)) / n, b = head, y = y0 + ((y1 - y0) * i) / n, lo = Math.min(a, b), hi = Math.max(a, b);
      const min: V3 = run === 'x' ? [lo, y - (y1 - y0) / n - 0.02, side[0]] : [side[0], y - (y1 - y0) / n - 0.02, lo];
      const max: V3 = run === 'x' ? [Math.min(hi, lo + (dir > 0 ? long : long)), y, side[1]] : [side[1], y, hi];
      this.box(group, surface, min, max);
    }
    this.slope(run, foot - dir * 0.12, head - dir * 0.12, side, y0, y1);
    // The slope is up a little early, so the last strip is level.
    const strip: P2 = [Math.min(head, head - dir * 0.13), Math.max(head, head - dir * 0.13)];
    if (run === 'x') this.solid([strip[0], y1 - 0.4, side[0]], [strip[1], y1, side[1]]);
    else this.solid([side[0], y1 - 0.4, strip[0]], [side[1], y1, strip[1]]);
    this.map.flights.push({ name, rise: y1 - y0, run: long });
  }

  /** A solid ramp. */
  slope(run: 'x' | 'z', foot: number, head: number, side: P2, y0: number, y1: number): void {
    const p = (a: number, y: number, s: number): V3 => (run === 'x' ? [a, y, s] : [s, y, a]);
    this.solidWedge([p(foot, y0 - 0.4, side[0]), p(head, y0 - 0.4, side[0]), p(head, y0 - 0.4, side[1]), p(foot, y0 - 0.4, side[1])], [p(foot, y0, side[0]), p(head, y1, side[0]), p(head, y1, side[1]), p(foot, y0, side[1])]);
  }

  /** A fire in a bronze bowl on a tall stand. */
  bowl(room: string, x: number, z: number, y: number, candela: number, range: number, tall = 1.25): void {
    this.map.bowls.push({ x, z, y, tall });
    this.solid([x - 0.17, y, z - 0.17], [x + 0.17, y + tall + 1.6, z + 0.17]);
    this.map.flames.push({ pos: [x, y + tall + 0.03, z], size: 0.42 });
    this.map.lamps.push({ room, pos: [x, y + tall + 0.38, z], color: FIRE, candela: candela * 0.8, range, flicker: 0.2 });
  }

  /** An electric bulb under a tin shade, on a cord from the ceiling. */
  bulb(room: string, x: number, z: number, ceiling: number, candela: number, range: number, drop = 0.4): void {
    const y = ceiling - drop;
    this.stick('iron', [x, ceiling + 0.02, z], [x, y, z], 0.014);
    this.wedge('Bulbs', 'shade', [[x - 0.17, y - 0.08, z - 0.17], [x + 0.17, y - 0.08, z - 0.17], [x + 0.17, y - 0.08, z + 0.17], [x - 0.17, y - 0.08, z + 0.17]], [[x - 0.04, y + 0.02, z - 0.04], [x + 0.04, y + 0.02, z - 0.04], [x + 0.04, y + 0.02, z + 0.04], [x - 0.04, y + 0.02, z + 0.04]]);
    this.box('Bulbs', 'bulb', [x - 0.032, y - 0.15, z - 0.032], [x + 0.032, y - 0.081, z + 0.032]);
    this.map.lamps.push({ room, pos: [x, y - 0.24, z], color: ELECTRIC, candela, range, flicker: 0 });
  }

  /** The cord that joins the bulbs: along the ceiling, sagging between nails. */
  cord(points: V3[]): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!, b = points[i + 1]!, n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.8));
      const at = (t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - 0.5 * t * (1 - t), lerp(a[2], b[2], t)];
      for (let k = 0; k < n; k++) this.stick('iron', at(k / n), at((k + 1) / n), 0.016);
    }
  }

  column(x: number, z: number, y0: number, y1: number, broken = false): void {
    this.map.columns.push({ x, z, y0, y1, broken });
    const ring = (y: number, r: number): V3[][] => [0, 1, 2, 3].map((k) => [[x, y, z], ...[0, 1, 2].map((j) => [x + Math.cos(((k * 2 + j) * Math.PI) / 4) * r, y, z + Math.sin(((k * 2 + j) * Math.PI) / 4) * r] as V3)]);
    const low = ring(y0, 0.52), high = ring(y1, broken ? 0.5 : 0.46);
    low.forEach((q, i) => this.solidWedge(q, high[i]!));
  }

  spawn(kind: 'props' | 'hunters', at: string, x: number, z: number, yaw: number, y = floorAt(x, z)): void {
    this.map.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, at });
  }

  finish(): void {
    // The painted walls run over the height of their room, so every face remembers it.
    const { faces, solids } = carve<SurfaceId>(this.masses, this.hollows, { room: 'open', wall: 'rock', floor: 'rock', ceiling: 'rock' }, 0);
    for (const f of faces) {
      // Of the outside only the temple's front is drawn from here; sand and cliff cover the rest.
      if (f.room === 'open') {
        if (f.corners.every((c) => Math.abs(c[2] - FRONT.z) < EPS)) this.map.faces.push({ group: 'Front', surface: 'ashlar', corners: f.corners, y0: 0, y1: 1 });
        continue;
      }
      const [y0, y1] = this.heights.get(f.room) ?? [DEEP, LOW];
      this.map.faces.push({ group: f.room, surface: f.surface, corners: f.corners, y0, y1 });
    }
    for (const s of solids) {
      this.solid(s.min, s.max);
      // Coordinates are rounded for the download, so two rooms may miss each other by a hair. This lies behind the seams.
      const gap = 0.05;
      this.box('core', 'core', s.min.map((v) => v + gap) as V3, s.max.map((v) => v - gap) as V3);
    }
  }
}

function tomb(p: Plan): void {
  const D = DEEP;
  p.mass([-30, 30], [-7, 0], [-25.2, 25]);
  p.mass([-20, 14.5], [0, 5.4], [-25.2, -16.2]);
  p.mass([-FRONT.half, FRONT.half], [0, FRONT.top], [-25.2, FRONT.z]);
  const painted: Look = { wall: 'painted', floor: 'paving', ceiling: 'stars' }, texts: Look = { wall: 'texts', floor: 'paving', ceiling: 'ashlar' }, raw: Look = { wall: 'rock', floor: 'rock', ceiling: 'rock' };
  const steps: Look = { wall: 'ashlar', floor: 'paving', ceiling: 'ashlar' };

  p.room('antechamber', 'hall', [-16, -9.3], [D, LOW], [-2.5, 5.5], { ...texts, ceiling: 'stars' });
  p.room('hall', 'hall', [-8.3, 8.3], [D, HALL_TOP], [-4.2, 8], painted);
  p.room('burial', 'crypt', [-7, 7], [D, BURIAL_TOP], [-16.5, -5.4], painted);
  p.room('scribes', 'store', [-17.6, -8.2], [D, LOW], [-16.5, -6], texts);
  p.room('canopic', 'crypt', [8.2, 16.5], [D, LOW], [-20.2, -8], { ...painted, ceiling: 'ashlar' });
  p.room('treasury', 'store', [9.5, 18], [D, LOW], [-4.8, 5], { ...painted, ceiling: 'ashlar' });
  p.room('unfinished', 'store', [-16, -9.3], [D, -2.1], [7.2, 15.5], raw);
  p.room('sap', 'passage', [-9.3, 2.6], [D, D + 2.5], [9.4, 11.2], raw);

  p.door('antechamber to hall', 'z', 1.5, -9.3, -8.3, D, 2);
  p.door('hall to burial chamber', 'x', 0, -5.4, -4.2, D, 2.4, 2.9);
  p.door('burial chamber to scribes', 'z', -9, -8.2, -7, D);
  p.door('burial chamber to canopic room', 'z', -12, 7, 8.2, D);
  p.door('hall to treasury', 'z', -1, 8.3, 9.5, D);
  p.door('antechamber to scribes', 'x', -12.6, -6, -2.5, D);
  p.door('canopic room to treasury', 'x', 13, -8, -4.8, D);
  p.door('antechamber to unfinished room', 'x', -12.4, 5.5, 7.2, D, 1.7, 2.4, [-1], raw);

  // The stair from the camp, open to the sky, with a gate at its foot.
  p.room('stair', 'outside', [STAIR[0], STAIR[1]], [D, -0.5], [STAIR[2], STAIR[3]], { wall: 'ashlar', floor: 'paving', ceiling: 'ashlar' });
  p.hollow('stair', [STAIR[0], STAIR[1]], [D, 0], [STAIR[2], STAIR[3]], steps);
  p.door('gate of the stair', 'z', 1.7, -17, -16, D, 2, 2.6);
  p.flight('stair', 'stair from the camp', 'x', -17.9, STAIR[0], [STAIR[2], STAIR[3]], D, 0, 'paving');
  for (const z of [STAIR[2] - 0.35, STAIR[3]]) p.box('Doors', 'ashlar', [STAIR[0], -0.1, z], [STAIR[1] + 0.35, 0.07, z + 0.35]);
  p.box('Doors', 'ashlar', [STAIR[1], -0.1, STAIR[2]], [STAIR[1] + 0.35, 0.07, STAIR[3]]);

  // Where the roof came down: a hole over the hall's south-east corner, and a slope of sand.
  p.room('breach', 'outside', [BREACH[0], BREACH[1]], [D, -0.5], [8, BREACH[3]], raw);
  p.hollow('breach', [BREACH[0], BREACH[1]], [D, 0], [8, BREACH[3]], raw);
  p.hollow('breach', [BREACH[0], BREACH[1]], [HALL_TOP, 0], [BREACH[2], 8], raw);
  p.slope('z', 11.4, BREACH[3] - 0.02, [BREACH[0], BREACH[1]], D, 0);
  p.map.flights.push({ name: 'slope of sand', rise: 5, run: BREACH[3] - 11.4 });

  // The robbers' tunnel: a level start, a corner, and a climb under a roof hacked out in steps.
  p.room('tunnel', 'passage', [18, 22.2], [D, D + 2.45], [-1.6, 0.2], raw);
  p.zone('tunnel_climb', 'passage', [TUNNEL[0], TUNNEL[1]], [D, -0.5], [0.21, TUNNEL[3]]);
  {
    const foot = 0.2, head = TUNNEL[3], up = (z: number) => D + ((z - foot) / (head - foot)) * 5;
    for (let z = foot; z < TUNNEL[2] - 0.01; z += 0.65) p.hollow('tunnel', [TUNNEL[0], TUNNEL[1]], [D, up(z) + 2.62], [round(z), round(Math.min(z + 0.65, TUNNEL[2]))], raw);
    p.hollow('tunnel', [TUNNEL[0], TUNNEL[1]], [D, 0], [TUNNEL[2], TUNNEL[3]], raw);
    p.slope('z', foot, head - 0.02, [TUNNEL[0], TUNNEL[1]], D, 0);
    p.map.flights.push({ name: "robbers' tunnel", rise: 5, run: head - foot });
  }

  // The temple in the cliff.
  p.room('chapel', 'hall', [-5, 5], [0, 4.6], [-24, -16.2], painted);
  p.door('temple gate', 'x', 0, -16.2, FRONT.z, 0, 2.4, 3.2, [1]);
  p.room('side_chapel', 'crypt', [6, 12.2], [0, 3.4], [-23, -17.4], { ...texts, ceiling: 'stars' });
  p.door('temple to side chapel', 'z', -20, 5, 6, 0);
  p.hollow('shaft', [9.8, 11.6], [LOW, 0], [-19.9, -18.1], raw);
  p.room('back_stair', 'passage', [-17.6, -6], [D, 2.7], [-22, -20.1], texts);
  p.door('temple to back stair', 'z', -21.05, -6, -5, 0, 1.7);
  // Its roof comes down with the steps.
  p.hollows.pop();
  const roof = p.hollows.findIndex((h) => h.room === 'back_stair');
  p.hollows.splice(roof, 1);
  p.hollow('temple to back stair', [-6, -5], [0, 2.5], [-21.9, -20.2], steps);
  {
    const head = -7.4, foot = -16, up = (x: number) => ((x - foot) / (head - foot)) * 5 + D;
    p.hollow('back_stair', [head, -6], [0, 2.7], [-22, -20.1], texts);
    for (let i = 0; i < 6; i++) {
      const x1 = head + ((foot - head) * i) / 6, x0 = head + ((foot - head) * (i + 1)) / 6;
      p.hollow('back_stair', [round(x0), round(x1)], [round(up(x0) - 0.6), round(up(x1) + 2.7)], [-22, -20.1], texts);
    }
    p.hollow('back_stair', [-17.6, foot], [D, D + 2.7], [-22, -20.1], texts);
    p.flight('back_stair', 'back stair', 'x', foot, head, [-22, -20.1], D, 0, 'paving');
  }
  p.door('back stair to scribes', 'x', -16.7, -20.1, -16.5, D, 1.7, 2.5, [1]);

  // Pillars. The one under the breach is snapped off.
  for (const [x, z] of [[-3.6, -1], [3.6, -1], [-3.6, 3.4], [-3.6, 7]] as P2[]) p.column(x, z, D, HALL_TOP);
  p.column(3.6, 3.4, D, D + 1.7, true);
  // A step round the sarcophagus.
  p.block('burial', 'paving', [-2.3, D, -13.6], [2.3, D + 0.16, -8.6]);
  // Benches along the walls, to put things on.
  p.block('canopic', 'ashlar', [8.2, D, -20.2], [9.2, D + 0.7, -13.6]);
  p.block('canopic', 'ashlar', [12.6, D, -20.2], [16.5, D + 0.7, -19.4]);
  p.block('chapel', 'ashlar', [-1.5, 0, -24], [1.5, 0.95, -22.8]);
  p.box('chapel', 'ashlar', [-1.6, 0.95, -24], [1.6, 1.05, -22.7]);
  p.solid([-1.5, 0.95, -24], [1.5, 1.05, -22.8]);
  p.block('scribes', 'ashlar', [-17.6, D, -14.8], [-16.9, D + 0.8, -8]);
  // Fallen slabs of the roof, under the breach.
  p.block('hall', 'ashlar', [6, D, 5.2], [7.9, D + 0.42, 7]);

  // ---- light
  p.bowl('hall', -7.3, -3.3, D, 38, 14);
  p.bowl('hall', 7.3, -3.3, D, 38, 14);
  p.bowl('hall', -7.95, 7.65, D, 34, 13);
  for (const [x, z] of [[-5.6, -15.2], [5.6, -15.2], [-5.6, -6.8], [5.6, -6.8]] as P2[]) p.bowl('burial', x, z, D, 27, 13);
  // The dig's own bulbs in the middle of the two great rooms. On Low only the two nearest lamps are lit, and the bowls stand in the corners.
  p.bulb('hall', 0, 1.8, HALL_TOP, 7, 15, 0.7);
  p.bulb('burial', 0, -10.2, BURIAL_TOP, 6, 14, 0.7);
  p.bowl('antechamber', -10, -1.8, D, 18, 10);
  p.bowl('antechamber', -15.3, 4.8, D, 18, 10);
  p.bowl('scribes', -9, -15.7, D, 18, 11);
  p.bulb('scribes', -13.4, -9.4, LOW, 14, 10);
  p.bowl('canopic', 15.8, -18.7, D, 18, 11);
  p.bowl('canopic', 8.55, -8.35, D, 18, 11);
  p.bowl('treasury', 17.3, -4.1, D, 20, 11);
  p.bowl('treasury', 10.2, 4.3, D, 20, 11);
  p.bulb('unfinished', -12.8, 10.8, -2.1, 15, 11);
  p.bulb('sap', -3.4, 10.3, D + 2.5, 8, 9, 0.2);
  p.bulb('tunnel', 21.3, -0.7, D + 2.45, 9, 9, 0.2);
  p.bowl('chapel', -4.3, -23.3, 0, 22, 12);
  p.bowl('chapel', 4.3, -23.3, 0, 22, 12);
  p.bowl('side_chapel', 6.8, -22.3, 0, 15, 10);
  p.bulb('back_stair', -11.7, -21, 0, 11, 10, 0.05);
  p.cord([[-12.8, -2.12, 10.8], [-10.4, -2.14, 10.4], [-9.35, -2.3, 10.4]]);
  p.cord([[-9.3, D + 2.47, 10.4], [-6, D + 2.47, 10.4], [-3.4, D + 2.47, 10.3], [0, D + 2.47, 10.3], [2.6, D + 2.47, 10.3]]);
}

/** Four canvas walls and a roof on a frame of poles, held by ropes. */
function tent(p: Plan, t: Tent): void {
  const longX = t.along === 'x', [a0, a1] = longX ? t.x : t.z, [s0, s1] = longX ? t.z : t.x, mid = (s0 + s1) / 2, g = `Tent_${t.id}`;
  const at = (a: number, y: number, s: number): V3 => (longX ? [a, y, s] : [s, y, a]);
  const sheet = (q: V3[]) => {
    const u = q[0]!, v = q[1]!, w = q[3]!;
    // A few millimetres thick, so that both sides are drawn and either stops a person.
    const e1 = v.map((c, i) => c - u[i]!), e2 = w.map((c, i) => c - u[i]!), n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!], l = Math.hypot(...n) || 1;
    const back = q.map((c) => c.map((k, i) => k - (n[i]! / l) * 0.012) as V3);
    p.map.faces.push({ group: g, surface: 'canvas', corners: q, y0: 0, y1: 1 }, { group: g, surface: 'canvas', corners: [...back].reverse(), y0: 0, y1: 1 });
    p.map.sheets.push(q);
  };
  const eave = 0.35, fall = (t.ridge - t.wall) / (mid - s0), n = Math.max(2, Math.round((a1 - a0) / 2.2));
  // The roof sags a little between the poles.
  const sag = (i: number) => (i % 2 ? 0.07 : 0);
  const cuts = Array.from({ length: n * 2 + 1 }, (_, i) => lerp(a0 - 0.12, a1 + 0.12, i / (n * 2)));
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [b, c] = [cuts[i]!, cuts[i + 1]!];
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
      const low = s + dir * eave, ye = t.wall - eave * fall, half = (s + mid) / 2, yh = (t.wall + t.ridge) / 2 - 0.05;
      sheet([at(b, ye, low), at(c, ye, low), at(c, yh - sag(i + 1), half), at(b, yh - sag(i), half)]);
      sheet([at(b, yh - sag(i), half), at(c, yh - sag(i + 1), half), at(c, t.ridge - sag(i + 1) * 0.6, mid), at(b, t.ridge - sag(i) * 0.6, mid)]);
      // Valance.
      p.map.faces.push({ group: g, surface: 'canvas', corners: [at(b, ye - 0.16, low), at(c, ye - 0.16, low), at(c, ye, low), at(b, ye, low)], y0: 0, y1: 1 }, { group: g, surface: 'canvas', corners: [at(b, ye, low), at(c, ye, low), at(c, ye - 0.16, low), at(b, ye - 0.16, low)], y0: 0, y1: 1 });
    }
  }
  for (const s of [s0, s1]) sheet([at(a0, 0, s), at(a1, 0, s), at(a1, t.wall, s), at(a0, t.wall, s)]);
  const wide = 0.95, high = Math.min(t.ridge - 0.3, 2.42);
  [a0, a1].forEach((a, i) => {
    const slope = (s: number) => t.wall + (t.ridge - t.wall) * (1 - Math.abs(s - mid) / (mid - s0)) - 0.02;
    if (!t.doors[i]) {
      sheet([at(a, 0, s0), at(a, 0, mid), at(a, t.ridge - 0.02, mid), at(a, t.wall - 0.02, s0)]);
      sheet([at(a, 0, mid), at(a, 0, s1), at(a, t.wall - 0.02, s1), at(a, t.ridge - 0.02, mid)]);
      return;
    }
    const w = Math.min(wide, (mid - s0) * 0.62);
    sheet([at(a, 0, s0), at(a, 0, mid - w), at(a, slope(mid - w), mid - w), at(a, t.wall - 0.02, s0)]);
    sheet([at(a, 0, mid + w), at(a, 0, s1), at(a, t.wall - 0.02, s1), at(a, slope(mid + w), mid + w)]);
    sheet([at(a, high, mid - w), at(a, high, mid), at(a, t.ridge - 0.02, mid), at(a, slope(mid - w), mid - w)]);
    sheet([at(a, high, mid), at(a, high, mid + w), at(a, slope(mid + w), mid + w), at(a, t.ridge - 0.02, mid)]);
    // The flaps, rolled and tied back.
    const out = i ? 1 : -1;
    for (const e of [-1, 1]) p.stick('canvas', at(a + out * 0.07, 0.04, mid + e * (w + 0.04)), at(a + out * 0.07, high + 0.02, mid + e * (w + 0.02)), 0.13);
    p.map.doorways.push({ name: `${t.id} tent, ${longX ? (i ? 'east' : 'west') : i ? 'south' : 'north'}`, pos: at(a, 0, mid), width: 2 * w, height: high, alongX: !longX });
  });
  // Poles stand at the two ends, beside the way in, and carry the ridge.
  for (const [a, d] of [[a0, 0.06], [a1, -0.06]] as const) p.stick('timber', at(a + d, t.wall * 0.98, s0 + 0.05), at(a + d, t.ridge - 0.08, mid), 0.06);
  for (const [a, d] of [[a0, 0.06], [a1, -0.06]] as const) p.stick('timber', at(a + d, t.wall * 0.98, s1 - 0.05), at(a + d, t.ridge - 0.08, mid), 0.06);
  p.stick('timber', at(a0 - 0.1, t.ridge - 0.07, mid), at(a1 + 0.1, t.ridge - 0.07, mid), 0.07);
  for (const s of [s0 + 0.06, s1 - 0.06]) {
    p.stick('timber', at(a0, t.wall - 0.05, s), at(a1, t.wall - 0.05, s), 0.05);
    for (let i = 0; i <= n; i++) p.stick('timber', at(lerp(a0 + 0.05, a1 - 0.05, i / n), 0, s), at(lerp(a0 + 0.05, a1 - 0.05, i / n), t.wall, s), 0.055);
  }
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
    for (let i = 0; i <= n; i++) {
      const a = lerp(a0, a1, i / n), foot = at(a, 0, s + dir * 1.35);
      if (Math.abs(foot[0]) > EDGE.x + 1 || inHole(foot[0], foot[2])) continue;
      const y = groundAt(foot[0], foot[2]);
      p.stick('rope', at(a, t.wall - eave * fall, s + dir * eave), [foot[0], y + 0.05, foot[2]], 0.014);
      p.stick('timber', [foot[0], y - 0.1, foot[2]], at(a, y + 0.17, s + dir * 1.44), 0.035);
    }
  }
  p.zone(`tent_${t.id}`, 'tent', t.x, [0, t.ridge], t.z);
  // A lantern from the ridge.
  if (t.id !== 'sleeping_2') p.bulb(`tent_${t.id}`, longX ? (a0 + a1) / 2 : mid, longX ? mid : t.id === 'store' ? a0 + 1.6 : (a0 + a1) / 2, t.ridge - 0.1, 9, 9, 0.3);
}

function camp(p: Plan): void {
  for (const t of TENTS) tent(p, t);
  // Rugs on the sand.
  p.box('Rugs', 'carpet', [-23.6, 0, 9.4], [-20.2, 0.014, 11.4]);
  p.box('Rugs', 'carpet', [11.4, 0, 16.4], [13, 0.014, 18.6]);

  // The mess awning.
  {
    const [x0, x1, z0, z1] = MESS, mid = (z0 + z1) / 2, n = 6, y = (t: number) => 2.62 - 0.14 * Math.sin(Math.PI * ((t * 3) % 1));
    for (let i = 0; i < n; i++) {
      const [a, c] = [lerp(x0, x1, i / n), lerp(x0, x1, (i + 1) / n)], [ya, yc] = [y(i / n), y((i + 1) / n)];
      for (const [zz, w] of [[z0, 0], [mid, 1]] as const) {
        const q: V3[] = w ? [[a, ya + 0.35, zz], [a, ya, z1], [c, yc, z1], [c, yc + 0.35, zz]] : [[a, ya, zz], [a, ya + 0.35, mid], [c, yc + 0.35, mid], [c, yc, zz]];
        p.map.faces.push({ group: 'Mess', surface: 'canvas', corners: q, y0: 0, y1: 1 }, { group: 'Mess', surface: 'canvas', corners: [...q].reverse().map(([u, v, k]) => [u, v - 0.012, k] as V3), y0: 0, y1: 1 });
        p.map.sheets.push(q);
      }
    }
    for (const x of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1]) for (const z of [z0 + 0.08, mid, z1 - 0.08]) {
      if (z === mid && x !== (x0 + x1) / 2) continue;
      p.stick('timber', [x, 0, z], [x, z === mid ? 2.95 : 2.6, z], 0.08);
      p.solid([x - 0.05, 0, z - 0.05], [x + 0.05, 2.6, z + 0.05]);
    }
    for (const x of [x0 + 0.1, x1 - 0.1]) for (const [z, d] of [[z0, -1], [z1, 1]] as const) {
      const far: V3 = [x + Math.sign(x - (x0 + x1) / 2) * 0.8, 0.05, z + d * 1.4];
      p.stick('rope', [x, 2.6, z], far, 0.014);
      p.stick('timber', [far[0], -0.1, far[2]], [far[0], 0.2, far[2] + d * 0.08], 0.035);
    }
  }

  // The trench: ramps of trodden earth at two ends, footings of old walls, strings on pegs.
  {
    const [x0, x1, z0, z1] = TRENCH;
    p.hollow('trench', [x0, x1], [PIT, 0], [z0, z1], { wall: 'rock', floor: 'rock', ceiling: 'rock' });
    const ramp = (run: 'x' | 'z', foot: number, head: number, side: P2, name: string) => {
      const c = (a: number, y: number, s: number): V3 => (run === 'x' ? [a, y, s] : [s, y, a]);
      const bottom = [c(foot, PIT - 0.1, side[0]), c(head, PIT - 0.1, side[0]), c(head, PIT - 0.1, side[1]), c(foot, PIT - 0.1, side[1])], top = [c(foot, PIT, side[0]), c(head, -0.005, side[0]), c(head, -0.005, side[1]), c(foot, PIT, side[1])];
      p.wedge('Trench', 'rock', bottom, top);
      p.solidWedge(bottom, top);
      p.map.flights.push({ name, rise: -PIT, run: Math.abs(head - foot) });
    };
    ramp('x', x1 - 2.4, x1, [z1 - 2, z1], 'ramp east of the trench');
    ramp('z', z0 + 2.4, z0, [x0, x0 + 2.2], 'ramp north of the trench');
    for (const [a, b, c, d, h] of [[-21, -16.4, -8.9, -8.4, 0.55], [-21, -20.5, -8.4, -5.6, 0.42], [-17, -16.5, -10.6, -8.9, 0.62], [-20.5, -18.4, -6.1, -5.6, 0.3]] as const) p.block('Trench', 'ashlar', [a, PIT, c], [b, PIT + h, d]);
    for (const x of [-21.5, -19, -16.5]) p.stick('rope', [x, 0.16, z0 - 0.4], [x, 0.16, z1 + 0.4], 0.008);
    for (const z of [-9, -6.6]) p.stick('rope', [x0 - 0.4, 0.17, z], [x1 + 0.4, 0.17, z], 0.008);
    for (const x of [-21.5, -19, -16.5]) for (const z of [z0 - 0.4, z1 + 0.4]) p.stick('timber', [x, -0.1, z], [x, 0.24, z], 0.03);
    for (const z of [-9, -6.6]) for (const x of [x0 - 0.4, x1 + 0.4]) p.stick('timber', [x, -0.1, z], [x, 0.24, z], 0.03);
  }

  // A tripod with a pulley over the breach, for lifting stones.
  {
    const top: V3 = [5.3, 4.3, 7.4];
    for (const [x, z] of [[2.0, 5.6], [8.6, 5.6], [5.3, 3.9]] as P2[]) {
      p.stick('timber', [x, 0, z], top, 0.13);
      p.solid([x - 0.09, 0, z - 0.09], [x + 0.09, 1.9, z + 0.09]);
    }
    p.stick('rope', [top[0], top[1] - 0.1, top[2]], [top[0], -1.6, top[2]], 0.026);
    p.box('Doors', 'iron', [5.2, 3.95, 7.34], [5.4, 4.2, 7.46]);
    p.box('Doors', 'iron', [5.24, -1.85, 7.36], [5.36, -1.6, 7.44]);
  }

  // Plinths for the statues along the way to the temple.
  for (const z of [-12, -7.6]) for (const x of [-3.6, 3.6]) p.block('Plinths', 'ashlar', [x - 0.62, 0, z - 1.15], [x + 0.62, 0.55, z + 1.15]);
  // And the two that sit before its wall.
  for (const x of [-4.7, 4.7]) p.block('Plinths', 'ashlar', [x - 1.35, 0, FRONT.z], [x + 1.35, 0.5, FRONT.z + 3]);
  for (const x of [-4.7, 4.7]) p.solid([x - 1.15, 0.5, FRONT.z], [x + 1.15, 3.2, FRONT.z + 2.4]);
  // The front itself, leaning back a little, under a flared cornice.
  {
    const { z, half, top } = FRONT;
    const ring = (y: number, d: number, w = half): V3[] => [[-w, y, z - 0.3], [w, y, z - 0.3], [w, y, z + d], [-w, y, z + d]];
    // Writing cut beside the gate and in one long line above it.
    const carved = (x0: number, x1: number, y0: number, y1: number) => p.map.faces.push({ group: 'Front', surface: 'texts', corners: [[x0, y0, z + 0.012], [x1, y0, z + 0.012], [x1, y1, z + 0.012], [x0, y1, z + 0.012]], y0, y1 });
    carved(-3.4, -1.75, 0.35, 5);
    carved(1.75, 3.4, 0.35, 5);
    carved(-half + 0.5, half - 0.5, 5.35, 6.75);
    p.wedge('Front', 'ashlar', ring(top - 1.05, 0.1), ring(top - 0.95, 0.1));
    p.wedge('Front', 'ashlar', ring(top - 0.95, 0.04), ring(top - 0.3, 0.45));
    p.wedge('Front', 'ashlar', ring(top - 0.3, 0.5), ring(top - 0.05, 0.5));
  }
}

/** Invisible walls round the open side. */
function edges(p: Plan): void {
  const { x, south } = EDGE, H = 9;
  p.solid([-x - 1, -1, south], [x + 1, H, south + 1]);
  p.solid([-x - 1, -1, -16], [-x, H, south]);
  p.solid([x, -1, -16], [x + 1, H, south]);
}

/** The open air in boxes round the tents. Each takes its light far above the ground, so neighbours agree and no seam shows. */
function openAir(p: Plan): void {
  const e = 0.004, out = (id: string, x: P2, z: P2) => p.zone(id, 'outside', [x[0] + e, x[1] - e], [-0.45, 20], [z[0] + e, z[1] - e]);
  const W = -30, E = 30;
  out('before_temple', [W, E], [FRONT.z, -10.6]);
  out('trench_side', [W, 10], [-10.6, -5.6]);
  out('heap_side', [17.4, E], [-10.6, -5.6]);
  out('middle', [W, E], [-5.6, 2.2]);
  out('west_camp', [W, -18.6], [2.2, 8]);
  out('camp', [-18.6, 18.4], [2.2, 12.6]);
  out('mess', [W, E], [12.6, 15.5]);
  out('south_west', [W, 10.6], [15.5, 19.6]);
  out('south_east', [18.4, E], [15.5, 19.6]);
  out('track', [W, E], [19.6, 25]);
}

function starts(p: Plan): void {
  const N = 0, S = Math.PI, E = -Math.PI / 2, W = Math.PI / 2;
  // Hunters come in along the track; everybody else is already about the place.
  for (const z of [19.9, 22]) for (const x of [-19.4, -16.8, -14.2, -11.6]) p.spawn('hunters', 'track', x, z, N);
  p.spawn('props', 'hall', -5.8, 5.2, N, DEEP);
  p.spawn('props', 'burial', 4.4, -9.4, W, DEEP);
  p.spawn('props', 'scribes', -12, -13, E, DEEP);
  p.spawn('props', 'canopic', 12.6, -15.6, S, DEEP);
  p.spawn('props', 'treasury', 14, 1.4, W, DEEP);
  p.spawn('props', 'unfinished', -14.4, 13.6, N, DEEP);
  p.spawn('props', 'antechamber', -13.4, -0.6, E, DEEP);
  p.spawn('props', 'chapel', 2.6, -19.4, W, 0);
  p.spawn('props', 'side_chapel', 7.6, -18.6, S, 0);
  p.spawn('props', 'director tent', -21.8, 10.4, E);
  p.spawn('props', 'finds tent', 13.8, -8.1, E);
  p.spawn('props', 'store tent', 19.5, 10.8, N);
  p.spawn('props', 'trench', -18.4, -7.3, N);
  p.spawn('props', 'east camp', 14.6, 13.6, N);
  p.spawn('props', 'mess', -9.6, 10.8, S);
  p.spawn('props', 'before the temple', 0, -9.6, N);
}

export function planTomb(): Tomb {
  const p = new Plan();
  tomb(p);
  camp(p);
  edges(p);
  openAir(p);
  starts(p);
  p.finish();
  p.map.lamps.sort((a, b) => b.candela - a.candela);
  p.map.extras = {
    tagline: 'Some things should stay buried. You, for instance.',
    description: 'A dig in the desert: tents, crates and trenches in the noon sun, and a painted tomb by firelight five metres below. Stairs, a collapsed roof and a robbers\' tunnel join the two.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 195,
    look: LOOK,
    rooms: p.map.zones.map((z) => ({ id: z.id, kind: z.kind, min: z.min, max: z.max })),
    lamps: p.map.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range, ...(l.flicker && { flicker: l.flicker }) })),
    flames: p.map.flames,
  };
  return p.map;
}

/** Towards the sun: high in the south-west, so it lights the temple's front and reaches into the hall through the breach. */
export const SUN: V3 = [-0.46, 0.76, 0.5];

export const LOOK = {
  style: 'realistic', exposure: 1.15,
  skyTop: '#4f7fb8', skyHorizon: '#d9dcd6', fog: '#dccdb0', fogNear: 160, fogFar: 700,
  sunColor: '#fff0d6', sunIntensity: 7.5, sunDir: SUN,
  ambientSky: '#cfe0f2', ambientGround: '#b08a5c', ambientIntensity: 1.2,
};
