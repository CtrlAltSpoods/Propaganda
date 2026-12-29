/**
 * The Red Dirt Roadhouse as plain numbers: the ground, the buildings, what is
 * solid, lamps, starting places and the light. Nothing here reads a file, so
 * the tests can build the map without any downloaded scan.
 *
 * East is +X and north is -Z. The highway runs along the south side; the
 * roadhouse stands behind its fuel canopy, with a motel to the west, a
 * workshop to the east and a yard of wrecked cars to the north.
 */
import { fbm, lerp, noise, random, smooth } from './sculpt.ts';

export type V3 = [number, number, number];
export type P2 = [number, number];
export interface Area { min: V3; max: V3 }

export type SurfaceId =
  | 'asphalt' | 'concrete' | 'boards' | 'siding' | 'iron' | 'roof' | 'rust' | 'plaster' | 'plaster_green' | 'plaster_pink' | 'ceiling' | 'checks' | 'lino' | 'planks' | 'timber' | 'bar'
  | 'container' | 'container_inside' | 'red_paint' | 'white_paint' | 'line' | 'glass' | 'tube' | 'dark';

/** Which Poly Haven scan each surface is, its tint, how many metres it covers, and a flat colour to stand in for it. */
export const SURFACES: Record<SurfaceId, { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }> = {
  asphalt: { scan: 'asphalt_02', tint: [0.95, 0.82, 0.74], tile: 3, flat: [0.2, 0.18, 0.17] },
  concrete: { scan: 'concrete_floor_worn_001', tint: [1, 0.86, 0.76], tile: 3, flat: [0.5, 0.45, 0.4] },
  boards: { scan: 'white_planks_clean', tint: [0.95, 0.86, 0.7], tile: 1.8, flat: [0.75, 0.68, 0.55] },
  siding: { scan: 'weathered_plank_siding', tint: [0.72, 0.86, 0.78], tile: 2.2, flat: [0.45, 0.52, 0.47] },
  iron: { scan: 'corrugated_iron', tint: [0.9, 0.86, 0.8], tile: 2, flat: [0.55, 0.52, 0.48] },
  roof: { scan: 'worn_corrugated_iron', tint: [1, 0.9, 0.84], tile: 2.4, flat: [0.5, 0.36, 0.28] },
  rust: { scan: 'rusty_metal_02', tint: [0.6, 0.55, 0.52], tile: 1.4, flat: [0.3, 0.18, 0.12] },
  plaster: { scan: 'painted_plaster_wall', tint: [0.93, 0.85, 0.7], tile: 2.4, flat: [0.8, 0.72, 0.6] },
  plaster_green: { scan: 'painted_plaster_wall', tint: [0.5, 0.64, 0.52], tile: 2.4, flat: [0.42, 0.54, 0.44] },
  plaster_pink: { scan: 'painted_plaster_wall', tint: [0.86, 0.6, 0.52], tile: 2.4, flat: [0.72, 0.5, 0.44] },
  ceiling: { scan: 'painted_plaster_wall', tint: [0.9, 0.88, 0.82], tile: 2.4, flat: [0.8, 0.78, 0.72] },
  checks: { scan: 'checkered_pavement_tiles', tint: [1, 0.94, 0.86], tile: 2.4, flat: [0.5, 0.46, 0.42] },
  lino: { scan: 'old_linoleum_flooring_01', tint: [0.46, 0.54, 0.62], tile: 2.4, flat: [0.4, 0.36, 0.3] },
  planks: { scan: 'old_wood_floor', tint: [0.95, 0.86, 0.78], tile: 2, flat: [0.42, 0.33, 0.25] },
  timber: { scan: 'weathered_plank_siding', tint: [1, 0.86, 0.74], tile: 1.5, flat: [0.3, 0.23, 0.17] },
  bar: { scan: 'dark_wood', tint: [0.6, 0.46, 0.38], tile: 1.2, flat: [0.22, 0.12, 0.07] },
  container: { scan: 'container_side', tint: [0.95, 0.5, 0.62], tile: 2.6, flat: [0.5, 0.22, 0.15] },
  container_inside: { scan: 'container_side', tint: [0.6, 0.34, 0.4], tile: 2.6, flat: [0.3, 0.16, 0.12] },
  red_paint: { scan: '', tint: [0.27, 0.028, 0.018], tile: 1, flat: [0.27, 0.028, 0.018], roughness: 0.55 },
  white_paint: { scan: '', tint: [0.7, 0.64, 0.54], tile: 1, flat: [0.7, 0.64, 0.54], roughness: 0.6 },
  line: { scan: '', tint: [0.62, 0.54, 0.44], tile: 1, flat: [0.62, 0.54, 0.44], roughness: 0.85 },
  glass: { scan: '', tint: [0.34, 0.33, 0.3], tile: 1, flat: [0.34, 0.33, 0.3], roughness: 0.06 },
  tube: { scan: '', tint: [1, 0.93, 0.78], tile: 1, flat: [1, 0.93, 0.78], roughness: 0.5 },
  dark: { scan: '', tint: [0.03, 0.028, 0.026], tile: 1, flat: [0.03, 0.028, 0.026], roughness: 0.8 },
};

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
/** A tin (round) or a packet on a shelf; `label` picks its print, `front` is the way it faces. */
export interface Good { x: number; y: number; z: number; w: number; h: number; d: number; round: boolean; label: number; front: 1 | -1 }
export interface PlanWedge { group: string; surface: SurfaceId; bottom: V3[]; top: V3[] }
export interface PlanLamp { name: string; pos: V3; color: V3; candela: number; range: number }
export interface PlanSpawn { pos: V3; yaw: number; at: string }
export interface Doorway { name: string; pos: V3; width: number; height: number }
export interface Zone extends Area { id: string; kind: string }
export type WreckKind = 'sedan' | 'ute' | 'wagon' | 'covered';
export interface Wreck { kind: WreckKind; pos: V3; yaw: number; sunk: number; lean?: number }

export interface Roadhouse {
  boxes: PlanBox[];
  wedges: PlanWedge[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  zones: Zone[];
  doorways: Doorway[];
  lamps: PlanLamp[];
  wrecks: Wreck[];
  goods: Good[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Floor of the roadhouse and the motel, one low step above the ground. */
export const FLOOR = 0.15;
const CEIL = 3.15, SHED_FLOOR = 0.05;
export const LOFT = 2.7;
/** Where people can go. The walls that keep them in are invisible. */
export const EDGE = { x: 30, north: -23, south: 23.6 };
export const ROAD: [number, number] = [16, 22.4];
/** Middle of the wind pump, and of the water tank on its stand. */
export const WINDMILL: P2 = [12.2, -19.6];
export const TANK: P2 = [-15.2, -15.2];

// --------------------------------------------------------------- the ground

/** Places where the ground is dead level: x from, x to, z from, z to. */
const LEVEL: [number, number, number, number][] = [
  [-12.6, 8.6, -8.7, 6.3], [-10.6, 6.6, 6.3, 15], [14.2, 27.8, -10.8, 5], [-28.8, -17, -9.8, 5.8], [-400, 400, 15.2, 23.2], [2, 9.1, -19.8, -16.2],
];

/** Height of the open ground. The solid ground and the drawn one are both made from it. */
export function ground(x: number, z: number): number {
  let level = 0;
  for (const [x0, x1, z0, z1] of LEVEL) level = Math.max(level, smooth(4, 0.4, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))));
  const near = (fbm(x / 6 + 31, z / 6 + 7, 0, 3) - 0.5) * 0.42;
  const out = Math.hypot(Math.max(Math.abs(x) - 31, 0), Math.max(-24.5 - z, 0, z - 25));
  const far = (fbm(x / 46 + 3, z / 46 + 90, 0, 3) - 0.44) * 7 * smooth(4, 90, out) + 0.35 * smooth(0.5, 5, out) * (noise(x / 5, z / 5) - 0.3);
  // The highway runs on to the horizon.
  const road = smooth(9, 24, Math.abs(z - 19.2));
  return near * (1 - level) + far * road;
}

/** Grid lines of the ground a player walks on. The drawn ground shares them, so feet and dirt agree. */
export const GRID = 1.25;
export const gridX = (): number[] => Array.from({ length: Math.round(62.5 / GRID) + 1 }, (_, i) => -31.25 + i * GRID);
export const gridZ = (): number[] => Array.from({ length: Math.round(50 / GRID) + 1 }, (_, i) => -25 + i * GRID);

/** The ground's height as drawn: flat triangles between the grid lines. */
export function groundAt(x: number, z: number): number {
  const i = Math.floor((x + 31.25) / GRID), j = Math.floor((z + 25) / GRID);
  const x0 = -31.25 + i * GRID, z0 = -25 + j * GRID, u = (x - x0) / GRID, v = (z - z0) / GRID;
  const a = ground(x0, z0), b = ground(x0 + GRID, z0), c = ground(x0 + GRID, z0 + GRID), d = ground(x0, z0 + GRID);
  // Each square is cut from its north-west to its south-east corner.
  return u > v ? a + (b - a) * u + (c - b) * v : a + (c - d) * u + (d - a) * v;
}

/** Floors that lie above the ground: x from, x to, z from, z to, height. */
const FLOORS: [number, number, number, number, number][] = [
  [-12, 8, -8, 5.6, FLOOR], [-28, -17.8, -9, 5, FLOOR], [15, 27, -10, 3, SHED_FLOOR], [-10, 6, 7.4, 14.2, 0.04], [2.5, 8.6, -19.2, -16.76, 0.12], [-400, 400, ROAD[0], ROAD[1], 0.03],
  [-8.3, -4.7, 10.25, 11.35, 0.22], [0.7, 4.3, 10.25, 11.35, 0.22],
];

/** Height of whatever one stands on there, at ground level. */
export function floorAt(x: number, z: number): number {
  let y = groundAt(x, z);
  for (const [x0, x1, z0, z1, h] of FLOORS) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) y = Math.max(y, h);
  return y;
}

// ------------------------------------------------------------ the buildings

interface Hole { from: number; to: number; y0: number; y1: number; kind: 'door' | 'window' | 'open'; name?: string }
type Side = 'n' | 's' | 'e' | 'w';

const door = (name: string, at: number, width = 1.6, floor = FLOOR, height = 2.45): Hole => ({ name, from: at - width / 2, to: at + width / 2, y0: floor, y1: floor + height, kind: 'door' });
const window = (at: number, width: number, sill: number, head: number): Hole => ({ from: at - width / 2, to: at + width / 2, y0: sill, y1: head, kind: 'window' });
const opening = (name: string, from: number, to: number, y0: number, y1: number): Hole => ({ name, from, to, y0, y1, kind: 'open' });

class Plan {
  readonly map: Roadhouse = { boxes: [], wedges: [], solids: [], solidWedges: [], zones: [], doorways: [], lamps: [], wrecks: [], goods: [], spawns: { props: [], hunters: [] }, extras: {} };

  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if ([0, 1, 2].some((i) => max[i]! - min[i]! < 1e-5)) return;
    this.map.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if ([0, 1, 2].some((i) => max[i]! - min[i]! < 1e-5)) return;
    this.map.solids.push({ min, max });
  }

  /** Drawn and solid at once. */
  block(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    this.box(group, surface, min, max, turn);
    this.solid(min, max);
  }

  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const p = bottom[i]!, q = bottom[(i + 1) % 4]!;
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

  /** A sloping sheet over a rectangle: heights at its two ends along `axis`. */
  slope(group: string, surface: SurfaceId, axis: 'x' | 'z', x: P2, z: P2, y0: number, y1: number, thick: number, under?: SurfaceId): void {
    const h = (px: number, pz: number) => (axis === 'x' ? lerp(y0, y1, (px - x[0]) / (x[1] - x[0])) : lerp(y0, y1, (pz - z[0]) / (z[1] - z[0])));
    const at = (up: number): V3[] => ([[x[0], z[0]], [x[1], z[0]], [x[1], z[1]], [x[0], z[1]]] as P2[]).map(([px, pz]) => [px, h(px, pz) + up, pz]);
    if (under) this.wedge(group, under, at(0), at(0.02));
    this.wedge(group, surface, at(under ? 0.02 : 0), at(thick));
    this.solidWedge(at(0), at(thick));
  }

  /**
   * A wall 0.2 m thick: `side` says which way its outside faces. Outside and
   * inside are drawn in their own surfaces; openings get frames.
   */
  wall(group: string, side: Side, at: number, from: number, to: number, y0: number, y1: number, out: SurfaceId, inside: SurfaceId, holes: Hole[] = [], frame: SurfaceId | null = 'white_paint', skirt: SurfaceId | null = null): void {
    const alongX = side === 'n' || side === 's', sign = side === 's' || side === 'e' ? 1 : -1;
    const area = (a0: number, a1: number, d0: number, d1: number, ya: number, yb: number): [V3, V3] => {
      const p = at + sign * d0, q = at + sign * d1, lo = Math.min(p, q), hi = Math.max(p, q);
      return alongX ? [[a0, ya, lo], [a1, yb, hi]] : [[lo, ya, a0], [hi, yb, a1]];
    };
    const cuts = [...new Set([from, to, ...holes.flatMap((h) => [h.from, h.to])])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a0 = cuts[i]!, a1 = cuts[i + 1]!;
      const here = holes.filter((h) => h.from < a1 - 1e-6 && h.to > a0 + 1e-6).sort((p, q) => p.y0 - q.y0);
      const piece = (ya: number, yb: number) => {
        if (yb - ya < 1e-5) return;
        this.box(group, out, ...area(a0, a1, 0, 0.1, ya, yb));
        this.box(group, inside, ...area(a0, a1, -0.1, 0, ya, yb));
        this.solid(...area(a0, a1, -0.1, 0.1, ya, yb));
        if (skirt && ya === y0) this.box(group, skirt, ...area(a0, a1, -0.12, -0.1, ya, ya + 0.12));
      };
      let y = y0;
      for (const h of here) {
        piece(y, h.y0);
        if (h.kind === 'window') this.solid(...area(a0, a1, -0.1, 0.1, h.y0, h.y1));
        y = h.y1;
      }
      piece(y, y1);
    }
    for (const h of holes) {
      const F = 0.06;
      if (frame) {
        this.box(group, frame, ...area(h.from - 0.05, h.from + F, -0.13, 0.13, h.y0, h.y1 + 0.05), true);
        this.box(group, frame, ...area(h.to - F, h.to + 0.05, -0.13, 0.13, h.y0, h.y1 + 0.05), true);
        this.box(group, frame, ...area(h.from + F, h.to - F, -0.13, 0.13, h.y1 - F, h.y1 + 0.05));
      }
      if (h.kind === 'window') {
        if (frame) this.box(group, frame, ...area(h.from - 0.08, h.to + 0.08, -0.16, 0.18, h.y0 - 0.05, h.y0 + 0.02));
        const bars = Math.max(1, Math.round((h.to - h.from) / 0.8));
        for (let i = 1; i < bars; i++) this.box(group, frame ?? 'rust', ...area(lerp(h.from, h.to, i / bars) - 0.02, lerp(h.from, h.to, i / bars) + 0.02, -0.03, 0.03, h.y0, h.y1), true);
        this.box('glass', 'glass', ...area(h.from, h.to, -0.004, 0.004, h.y0, h.y1));
      } else if (h.name) {
        const mid = (h.from + h.to) / 2, trim = frame ? 2 * F : 0;
        this.map.doorways.push({ name: h.name, pos: alongX ? [mid, h.y0, at] : [at, h.y0, mid], width: h.to - h.from - trim, height: h.y1 - h.y0 - (frame ? F : 0) });
      }
    }
  }

  /** Four walls round a building; `x` and `z` are its outside. North and south walls take the corners. */
  walls(group: string, x: P2, z: P2, y0: number, y1: number, out: SurfaceId, inside: SurfaceId, holes: Partial<Record<Side, Hole[]>>, frame: SurfaceId | null = 'white_paint'): void {
    this.wall(group, 'n', z[0] + 0.1, x[0], x[1], y0, y1, out, inside, holes.n, frame);
    this.wall(group, 's', z[1] - 0.1, x[0], x[1], y0, y1, out, inside, holes.s, frame);
    this.wall(group, 'w', x[0] + 0.1, z[0] + 0.2, z[1] - 0.2, y0, y1, out, inside, holes.w, frame);
    this.wall(group, 'e', x[1] - 0.1, z[0] + 0.2, z[1] - 0.2, y0, y1, out, inside, holes.e, frame);
  }

  post(group: string, surface: SurfaceId, x: number, z: number, half: number, y0: number, y1: number): void {
    this.block(group, surface, [x - half, y0, z - half], [x + half, y1, z + half], true);
  }

  zone(id: string, kind: string, x: P2, y: P2, z: P2): void {
    this.map.zones.push({ id, kind, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  /** A fluorescent tube under a ceiling, and the light it gives. */
  tube(group: string, x: number, y: number, z: number, candela: number, range: number, alongX = true, color: V3 = [1, 0.86, 0.66]): void {
    const hx = alongX ? 0.6 : 0.06, hz = alongX ? 0.06 : 0.6;
    this.box(group, 'white_paint', [x - hx - 0.02, y - 0.05, z - hz - 0.02], [x + hx + 0.02, y, z + hz + 0.02]);
    this.box(group, 'tube', [x - hx, y - 0.09, z - hz], [x + hx, y - 0.05, z + hz]);
    this.map.lamps.push({ name: `Lamp_${group}_${this.map.lamps.length}`, pos: [x, y - 0.22, z], color, candela, range });
  }

  spawn(kind: 'props' | 'hunters', at: string, x: number, z: number, yaw: number, y = floorAt(x, z)): void {
    this.map.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, at });
  }
}

function roadhouse(p: Plan): void {
  const g = 'House';
  p.box(g, 'concrete', [-12, -0.3, -8], [8, FLOOR - 0.01, 5.6]);
  p.solid([-12, -0.3, -8], [8, FLOOR, 5.6]);
  p.box(g, 'checks', [-11.8, FLOOR - 0.01, -2.2], [2.1, FLOOR, 2.8]);
  p.box(g, 'lino', [-11.8, FLOOR - 0.01, -7.8], [2.1, FLOOR, -2.2]);
  p.box(g, 'planks', [2.1, FLOOR - 0.01, -7.8], [7.8, FLOOR, 2.8], true);
  p.box(g, 'planks', [-12, FLOOR - 0.01, 3], [8, FLOOR, 5.6], true);
  p.walls(g, [-12, 8], [-8, 3], FLOOR, CEIL, 'boards', 'plaster', {
    s: [window(-9, 2.6, 0.95, 2.35), door('shop front', -5, 2), window(-1.4, 2.6, 0.95, 2.35), window(3.1, 1, 1.05, 2.35), door('bar front', 5), window(7, 0.9, 1.05, 2.35)],
    n: [window(-10.7, 1, 1.3, 2.3), door('kitchen back', -8.3), door('store back', -1.4), door('bar back', 4.9)],
    w: [window(-5.4, 1.4, 1.2, 2.3), window(0.3, 2.6, 0.95, 2.35)], e: [window(-4.8, 1.8, 1.05, 2.3), window(-0.6, 1.8, 1.05, 2.3)],
  }, 'timber');
  // Inside walls: the kitchen and the store behind the shop, the bar to the east.
  p.wall(g, 's', -2.3, -11.8, 2, FLOOR, CEIL, 'plaster', 'plaster_green', [door('shop to kitchen', -9.6), door('shop to store', -0.9)], 'timber');
  p.wall(g, 'e', -5, -7.8, -2.4, FLOOR, CEIL, 'plaster_green', 'plaster_green', [door('kitchen to store', -4.9)], 'timber');
  p.wall(g, 'e', 2.1, -7.8, 2.8, FLOOR, CEIL, 'plaster_pink', 'plaster', [door('store to bar', -5.9), door('shop to bar', 0.9)], 'timber');
  p.block(g, 'ceiling', [-12, CEIL, -8], [8, CEIL + 0.12, 3]);
  // The roof, its gable ends, and the verandah in front.
  const ridge = 4.75, eave = 3.27, mid = -2.5;
  p.slope('Roof', 'roof', 'z', [-12.4, 8.4], [-8.5, mid], eave, ridge, 0.08);
  p.slope('Roof', 'roof', 'z', [-12.4, 8.4], [mid, 3.45], ridge, eave, 0.08);
  for (const [x0, x1] of [[-12, -11.9], [7.9, 8]] as P2[]) {
    p.wedge(g, 'boards', [[x0, CEIL + 0.12, -8], [x1, CEIL + 0.12, -8], [x1, CEIL + 0.12, 3], [x0, CEIL + 0.12, 3]], [[x0, ridge, mid - 0.05], [x1, ridge, mid - 0.05], [x1, ridge, mid + 0.05], [x0, ridge, mid + 0.05]]);
  }
  p.slope('Roof', 'roof', 'z', [-12.3, 8.3], [3.05, 6], 3.08, 2.72, 0.06, 'timber');
  for (const x of [-11.8, -7.6, -2.6, 1.8, 7.8]) p.post(g, 'timber', x, 5.4, 0.07, FLOOR, 2.79);
  p.box(g, 'timber', [-12, 2.66, 5.33], [8, 2.79, 5.47]);
  // The shop's counter, with a return at one end.
  p.block(g, 'bar', [-7.6, FLOOR, -0.7], [-3.1, 1.05, -0.1], true);
  p.box(g, 'timber', [-7.65, 1.05, -0.75], [-3.05, 1.1, -0.05]);
  p.solid([-7.6, 1.05, -0.7], [-3.1, 1.1, -0.1]);
  // Shelves of tins and packets: behind the counter, in the store, and a low stand in the shop.
  const rnd = random(9);
  const goods = (x0: number, x1: number, z: number, y: number, front: 1 | -1) => {
    for (let at = x0 + 0.05; at < x1 - 0.2;) {
      const label = Math.floor(rnd() * 10), round = label < 5, w = round ? 0.075 + (label % 3) * 0.013 : 0.11 + (label % 3) * 0.025, h = round ? 0.11 + (label % 2) * 0.03 : 0.17 + (label % 4) * 0.025;
      for (let i = 1 + Math.floor(rnd() * 6); i > 0 && at < x1 - 0.17; i--, at += w + 0.008 + rnd() * 0.01) p.map.goods.push({ x: at + w / 2, y, z: z + (rnd() - 0.5) * 0.03, w, h, d: round ? w : 0.06, round, label, front });
      at += rnd() < 0.3 ? 0.1 + rnd() * 0.2 : 0.015;
    }
  };
  for (const y of [1.3, 1.72]) {
    p.block(g, 'timber', [-7.4, y - 0.04, -2.2], [-3.3, y, -1.96]);
    goods(-7.4, -3.3, -2.07, y, 1);
  }
  const [sx0, sx1, sz] = [-0.2, 1.2, 0.15];
  for (const y of [0.3, 0.72, 1.14]) {
    p.box(g, 'timber', [sx0, y - 0.03, sz - 0.3], [sx1, y, sz + 0.3]);
    goods(sx0, sx1, sz + 0.2, y, 1);
    goods(sx0, sx1, sz - 0.2, y, -1);
  }
  for (const x of [sx0, sx1 - 0.04]) p.box(g, 'timber', [x, FLOOR, sz - 0.3], [x + 0.04, 1.5, sz + 0.3], true);
  p.box(g, 'timber', [sx0, FLOOR, sz - 0.015], [sx1, 1.5, sz + 0.015]);
  p.solid([sx0, FLOOR, sz - 0.3], [sx1, 1.5, sz + 0.3]);
  // The bar, its back shelves with bottles, and a rail for feet.
  p.block(g, 'bar', [3.75, FLOOR, -4.6], [4.35, 1.15, -0.9], true);
  p.box(g, 'timber', [3.68, 1.15, -4.66], [4.45, 1.2, -0.84]);
  p.solid([3.75, 1.15, -4.6], [4.35, 1.2, -0.9]);
  p.box(g, 'rust', [4.44, 0.33, -4.5], [4.48, 0.37, -1]);
  p.block(g, 'bar', [2.2, FLOOR, -4.4], [2.6, 1, -0.6], true);
  for (const y of [1.45, 1.9]) p.block(g, 'timber', [2.2, y, -4.4], [2.45, y + 0.04, -0.6]);
  // Kitchen bench under the west window.
  p.block(g, 'white_paint', [-11.8, FLOOR, -7.2], [-11.2, 1.02, -3.4]);
  p.box(g, 'timber', [-11.8, 1.02, -7.25], [-11.15, 1.07, -3.35]);
  p.solid([-11.8, 1.02, -7.2], [-11.2, 1.07, -3.4]);
  p.tube(g, -8.6, CEIL, 0.6, 9, 9);
  p.tube(g, -1.6, CEIL, 0.6, 9, 9);
  p.tube(g, -8.2, CEIL, -5.1, 7, 8);
  p.tube(g, -1.4, CEIL, -5.1, 6, 8);
  p.tube(g, 5.6, CEIL, -5.4, 7, 8, false, [1, 0.62, 0.36]);
  p.tube(g, 5.9, CEIL, 0.4, 7, 8, false, [1, 0.62, 0.36]);
  p.zone('shop', 'shop', [-11.8, 2], [FLOOR, CEIL], [-2.2, 2.8]);
  p.zone('kitchen', 'kitchen', [-11.8, -5.1], [FLOOR, CEIL], [-7.8, -2.4]);
  p.zone('store', 'store', [-4.9, 2], [FLOOR, CEIL], [-7.8, -2.4]);
  p.zone('bar', 'bar', [2.2, 7.8], [FLOOR, CEIL], [-7.8, 2.8]);
}

function canopy(p: Plan): void {
  const g = 'Canopy';
  p.box(g, 'concrete', [-10, -0.2, 7.4], [6, 0.04, 14.2]);
  p.solid([-10, -0.2, 7.4], [6, 0.04, 14.2]);
  for (const x of [-6.5, 2.5]) {
    p.block(g, 'concrete', [x - 1.8, 0, 10.25], [x + 1.8, 0.22, 11.35]);
    p.post(g, 'white_paint', x, 10.8, 0.14, 0.22, 4.2);
    // Bollards at both ends of the island.
    for (const e of [-1.65, 1.65]) {
      p.post(g, 'red_paint', x + e, 10.8, 0.055, 0.22, 0.95);
      p.box(g, 'white_paint', [x + e - 0.058, 0.62, 10.742], [x + e + 0.058, 0.76, 10.858]);
    }
  }
  p.box(g, 'iron', [-9.5, 4.2, 7.8], [5.5, 4.26, 13.8]);
  p.solid([-9.5, 4.2, 7.8], [5.5, 4.75, 13.8]);
  p.box(g, 'roof', [-9.5, 4.6, 7.8], [5.5, 4.66, 13.8]);
  const rim = (min: V3, max: V3) => {
    p.box(g, 'white_paint', [min[0], 4.12, min[2]], [max[0], 4.3, max[2]]);
    p.box(g, 'red_paint', [min[0], 4.3, min[2]], [max[0], 4.75, max[2]]);
  };
  rim([-9.6, 0, 7.7], [5.6, 0, 7.8]);
  rim([-9.6, 0, 13.8], [5.6, 0, 13.9]);
  rim([-9.6, 0, 7.8], [-9.5, 0, 13.8]);
  rim([5.5, 0, 7.8], [5.6, 0, 13.8]);
  for (const x of [-6.5, 2.5]) p.tube(g, x, 4.2, 9.3, 16, 11, true, [1, 0.9, 0.72]);
  p.tube(g, -2, 4.2, 12.6, 14, 11, true, [1, 0.9, 0.72]);
}

function workshop(p: Plan): void {
  const g = 'Shed', x: P2 = [15, 27], z: P2 = [-10, 3], top = 5;
  p.box(g, 'concrete', [x[0], -0.3, z[0]], [x[1], SHED_FLOOR, z[1] + 1.2]);
  p.solid([x[0], -0.3, z[0]], [x[1], SHED_FLOOR, z[1] + 1.2]);
  p.walls(g, x, z, SHED_FLOOR, top, 'iron', 'iron', {
    s: [opening('workshop west bay', 16.1, 20.2, SHED_FLOOR, 3.7), opening('workshop east bay', 21.8, 25.9, SHED_FLOOR, 3.7)],
    w: [door('workshop side', -2.6, 1.6, SHED_FLOOR), opening('loft hatch', -9, -7.3, LOFT, LOFT + 2.1)],
    n: [door('workshop back', 17.4, 1.6, SHED_FLOOR, 2.4), window(22.5, 2, 3.5, 4.5)],
    e: [window(1.2, 1.8, 1.3, 2.5), window(-7.8, 1.8, 3.5, 4.5)],
  }, 'timber');
  // Rolled-up doors above the two bays.
  for (const c of [18.15, 23.85]) p.box(g, 'rust', [c - 2.05, 3.62, 2.5], [c + 2.05, 4.05, 2.82]);
  const ridge = 6.5, eave = 4.98;
  p.slope('Roof', 'roof', 'x', [14.6, 21], [z[0] - 0.4, z[1] + 0.5], eave, ridge, 0.08);
  p.slope('Roof', 'roof', 'x', [21, 27.4], [z[0] - 0.4, z[1] + 0.5], ridge, eave, 0.08);
  for (const [z0, z1] of [[-10, -9.85], [2.85, 3]] as P2[]) {
    const bottom: V3[] = [[15, top, z0], [27, top, z0], [27, top, z1], [15, top, z1]], peak: V3[] = [[20.8, ridge - 0.05, z0], [21.2, ridge - 0.05, z0], [21.2, ridge - 0.05, z1], [20.8, ridge - 0.05, z1]];
    p.wedge(g, 'iron', bottom, peak);
    p.solidWedge(bottom, peak);
  }
  // A plate along the top of the walls, where the light of the room gives way to that under the roof.
  p.box(g, 'timber', [15.2, 4.84, -9.8], [26.8, 5.02, -9.7]);
  p.box(g, 'timber', [15.2, 4.84, 2.7], [26.8, 5.02, 2.8]);
  p.box(g, 'timber', [15.2, 4.84, -9.7], [15.3, 5.02, 2.7], true);
  p.box(g, 'timber', [26.7, 4.84, -9.7], [26.8, 5.02, 2.7], true);
  // Roof beams.
  for (const bz of [-6.6, -3.4, -0.2]) p.box(g, 'timber', [15.2, 4.82, bz - 0.06], [26.8, 5, bz + 0.06]);
  // The loft over the back, on posts, with stairs along the east wall.
  const front = -5.6;
  p.block(g, 'planks', [15.2, LOFT - 0.18, -9.8], [26.8, LOFT, front]);
  for (const px of [18.9, 22.6]) p.post(g, 'timber', px, front - 0.1, 0.09, SHED_FLOOR, LOFT - 0.18);
  const steps = 15, foot = -0.9, run = foot - front, rise = LOFT - SHED_FLOOR;
  for (let i = 1; i <= steps; i++) {
    const z1 = foot - ((i - 1) * run) / steps, y = SHED_FLOOR + (i * rise) / steps;
    p.box(g, 'planks', [25.3, y - 0.05, z1 - run / steps - 0.03], [26.75, y, z1]);
  }
  const ramp = (x0: number, x1: number, up0: number, up1: number): [V3[], V3[]] => {
    const at = (up: number): V3[] => [[x0, SHED_FLOOR + up, foot + 0.15], [x1, SHED_FLOOR + up, foot + 0.15], [x1, LOFT + up, front + 0.15], [x0, LOFT + up, front + 0.15]];
    return [at(up0), at(up1)];
  };
  p.solidWedge(...ramp(25.3, 26.8, -0.3, 0));
  p.wedge(g, 'timber', ...ramp(25.24, 25.32, -0.3, 0.06));
  p.wedge(g, 'timber', ...ramp(26.72, 26.8, -0.3, 0.06));
  p.wedge(g, 'timber', ...ramp(25.24, 25.3, 0.94, 1));
  p.solidWedge(...ramp(25.24, 25.3, 0, 1));
  for (let i = 0; i <= 3; i++) {
    const t = i / 3, pz = lerp(foot + 0.12, front + 0.2, t), py = lerp(SHED_FLOOR, LOFT, t);
    p.box(g, 'timber', [25.24, py, pz - 0.03], [25.3, py + 0.97, pz + 0.03], true);
  }
  // Rail along the front of the loft.
  p.solid([15.2, LOFT, front - 0.08], [25.3, LOFT + 1, front]);
  for (const y of [0.5, 0.94]) p.box(g, 'timber', [15.2, LOFT + y, front - 0.07], [25.3, LOFT + y + 0.06, front - 0.01]);
  for (let px = 15.3; px < 25.4; px += 2.48) p.box(g, 'timber', [px - 0.035, LOFT, front - 0.075], [px + 0.035, LOFT + 1, front - 0.005], true);
  // A workbench along the west side.
  p.block(g, 'timber', [15.2, 0.82, -0.9], [15.95, 0.92, 2.3], true);
  for (const bz of [-0.8, 2.2]) for (const bx of [15.3, 15.85]) p.box(g, 'timber', [bx - 0.04, SHED_FLOOR, bz - 0.04], [bx + 0.04, 0.82, bz + 0.04], true);
  p.solid([15.2, SHED_FLOOR, -0.9], [15.95, 0.82, 2.3]);
  p.tube(g, 18.1, 4.82, -0.9, 13, 10);
  p.tube(g, 23.6, 4.82, -0.9, 13, 10);
  p.tube(g, 21, LOFT - 0.18, -7.8, 7, 8);
  p.tube(g, 19.5, 4.95, -7.7, 7, 8);
  p.zone('workshop', 'workshop', [15.2, 26.8], [SHED_FLOOR, 4.99], [-5.55, 2.8]);
  p.zone('under_loft', 'store', [15.2, 26.8], [SHED_FLOOR, LOFT - 0.2], [-9.8, -5.65]);
  p.zone('loft', 'loft', [15.2, 26.8], [LOFT, 4.99], [-9.8, -5.65]);
}

const MOTEL: { id: string; z: P2; wall: SurfaceId }[] = [{ id: 'motel_1', z: [-8.8, -4.4], wall: 'plaster_green' }, { id: 'motel_2', z: [-4.2, 0.25], wall: 'plaster_pink' }, { id: 'motel_3', z: [0.45, 4.8], wall: 'plaster' }];

function motel(p: Plan): void {
  const g = 'Motel', x: P2 = [-28, -20], z: P2 = [-9, 5], top = 2.95;
  p.box(g, 'concrete', [x[0], -0.3, z[0]], [-17.8, FLOOR - 0.01, z[1]]);
  p.solid([x[0], -0.3, z[0]], [-17.8, FLOOR, z[1]]);
  p.box(g, 'lino', [-27.8, FLOOR - 0.01, -8.8], [-20.2, FLOOR, 4.8]);
  p.box(g, 'planks', [-20, FLOOR - 0.01, z[0]], [-17.8, FLOOR, z[1]]);
  const mids = MOTEL.map((r) => (r.z[0] + r.z[1]) / 2);
  p.wall(g, 'n', -8.9, x[0], x[1], FLOOR, top, 'siding', 'plaster_green', [], 'white_paint');
  p.wall(g, 's', 4.9, x[0], x[1], FLOOR, top, 'siding', 'plaster', [door('motel room 3 side', -22.2)], 'white_paint');
  p.wall(g, 'n', -4.3, -27.8, -20.2, FLOOR, top, 'plaster_green', 'plaster_pink', [door('motel 1 to 2', -26.2)], 'white_paint');
  p.wall(g, 'n', 0.35, -27.8, -20.2, FLOOR, top, 'plaster_pink', 'plaster', [door('motel 2 to 3', -23.6)], 'white_paint');
  MOTEL.forEach((r, i) => {
    const from = i ? r.z[0] - 0.1 : r.z[0], to = i < 2 ? r.z[1] + 0.1 : r.z[1];
    p.wall(g, 'w', -27.9, from, to, FLOOR, top, 'siding', r.wall, [window(mids[i]!, 1.7, 1, 2.2)], 'white_paint');
    p.wall(g, 'e', -20.1, from, to, FLOOR, top, 'siding', r.wall, [door(`motel room ${i + 1}`, mids[i]! - 1.15), window(mids[i]! + 1.05, 1.5, 1, 2.2)], 'white_paint');
    p.tube(g, -23.6, top, mids[i]!, 6, 7, true, [1, 0.76, 0.5]);
    p.zone(r.id, 'bedroom', [-27.8, -20.2], [FLOOR, top], r.z);
  });
  p.block(g, 'ceiling', [x[0], top, z[0]], [x[1], top + 0.1, z[1]]);
  p.slope('Roof', 'roof', 'x', [-28.4, -19.7], [-9.4, 5.4], 3.06, 3.55, 0.08);
  p.box(g, 'siding', [-20.1, top + 0.1, -9], [-20, 3.5, 5]);
  for (const gz of [-9, 4.9]) p.wedge(g, 'siding', [[-28, top + 0.1, gz], [-20, top + 0.1, gz], [-20, top + 0.1, gz + 0.1], [-28, top + 0.1, gz + 0.1]], [[-28, 3.08, gz], [-20, 3.5, gz], [-20, 3.5, gz + 0.1], [-28, 3.08, gz + 0.1]]);
  p.slope('Roof', 'roof', 'x', [-20, -17.4], [-9.3, 5.3], 2.98, 2.66, 0.06, 'timber');
  for (const pz of [-8.8, -4.3, 0.35, 4.8]) p.post(g, 'timber', -18, pz, 0.06, FLOOR, 2.74);
}

function yard(p: Plan): void {
  // A shipping container, open at both ends.
  const g = 'Container', x: P2 = [2.5, 8.6], z: P2 = [-19.2, -16.76], y = 0.12, top = 2.62;
  p.block(g, 'rust', [x[0], -0.1, z[0]], [x[1], y, z[1]]);
  for (const [z0, z1, out] of [[z[0], z[0] + 0.06, -1], [z[1] - 0.06, z[1], 1]] as const) {
    p.box(g, 'container', [x[0], y, out < 0 ? z0 : z0 + 0.03], [x[1], top, out < 0 ? z1 - 0.03 : z1]);
    p.box(g, 'container_inside', [x[0], y, out < 0 ? z1 - 0.03 : z0], [x[1], top, out < 0 ? z1 : z0 + 0.03]);
    p.solid([x[0], y, z0], [x[1], top, z1]);
    for (const cx of [x[0], x[1] - 0.12]) p.box(g, 'rust', [cx, 0, z0 - 0.03], [cx + 0.12, top + 0.04, z1 + 0.03], true);
  }
  p.box(g, 'container_inside', [x[0], top, z[0]], [x[1], top + 0.03, z[1]]);
  p.box(g, 'container', [x[0], top + 0.03, z[0]], [x[1], top + 0.08, z[1]]);
  p.solid([x[0], top, z[0]], [x[1], top + 0.08, z[1]]);
  // Its doors, folded back along the sides.
  for (const [zz, s] of [[z[0] - 0.05, -1], [z[1] + 0.05, 1]] as const) {
    const a: V3 = [x[1] - 1.25, 0.15, Math.min(zz, zz + s * 0.06)], b: V3 = [x[1] - 0.02, top, Math.max(zz, zz + s * 0.06)];
    p.block(g, 'container', a, b);
  }
  p.zone('container', 'container', x, [y, top], [z[0] + 0.06, z[1] - 0.06]);
  // Legs of the water tank's stand, the tank, and the legs of the wind pump. They are drawn with the land.
  const [tx, tz] = TANK, [wx, wz] = WINDMILL;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    p.solid([tx + sx * 1.15 - 0.1, -0.2, tz + sz * 1.15 - 0.1], [tx + sx * 1.15 + 0.1, 2.7, tz + sz * 1.15 + 0.1]);
    p.solid([wx + sx * 0.95 - 0.12, -0.2, wz + sz * 0.95 - 0.12], [wx + sx * 0.95 + 0.12, 2.6, wz + sz * 0.95 + 0.12]);
  }
  p.solid([tx - 1.4, 2.7, tz - 1.4], [tx + 1.4, 5.3, tz + 1.4]);
}

function road(p: Plan): void {
  const g = 'Road', [z0, z1] = ROAD;
  // In lengths, so that its texture stays true to the metre.
  p.box(g, 'asphalt', [-290, -0.2, z0], [290, 0.03, z1]);
  p.solid([-31, -0.2, z0], [31, 0.03, z1]);
  for (const z of [z0 + 0.25, z1 - 0.35]) p.box(g, 'line', [-290, 0, z], [290, 0.034, z + 0.1]);
  for (let x = -120; x < 120; x += 9) p.box(g, 'line', [x, 0, 19.15], [x + 3, 0.034, 19.27]);
}

/** Cars, in the yard and by the road: where, which way the nose points, and how deep they have sunk. */
const WRECKS: { kind: WreckKind; x: number; z: number; yaw: number; sunk: number; lean?: number }[] = [
  { kind: 'sedan', x: -23, z: -15.2, yaw: 0.5, sunk: 0.16, lean: 0.03 },
  { kind: 'ute', x: -8, z: -14.8, yaw: 2.75, sunk: 0.08, lean: -0.025 },
  { kind: 'wagon', x: -3.2, z: -19.2, yaw: 0.35, sunk: 0.17 },
  { kind: 'wagon', x: 22.5, z: -17.4, yaw: 2.3, sunk: 0.15, lean: 0.04 },
  { kind: 'sedan', x: 12, z: -12.6, yaw: 1.75, sunk: 0.14, lean: -0.02 },
  { kind: 'ute', x: 17.5, z: 12.4, yaw: 3.0, sunk: 0.05 },
  { kind: 'sedan', x: 25.4, z: 9.8, yaw: 5.2, sunk: 0.15, lean: 0.03 },
  { kind: 'wagon', x: -17.2, z: 19.6, yaw: 0.22, sunk: 0.1 },
  { kind: 'covered', x: 11.4, z: -3.6, yaw: 1.62, sunk: 0 },
];

function wrecks(p: Plan): void {
  for (const w of WRECKS) {
    const c = Math.cos(w.yaw), s = Math.sin(w.yaw), y = floorAt(w.x, w.z) - w.sunk;
    p.map.wrecks.push({ kind: w.kind, pos: [w.x, y, w.z], yaw: w.yaw, sunk: w.sunk, ...(w.lean && { lean: w.lean }) });
    // Along the car and across it, on the ground.
    const at = (a: number, b: number, h: number): V3 => [w.x + a * c + b * s, y + h, w.z - a * s + b * c];
    const shape = (a0: number, a1: number, half: number, h0: number, h1: number, b0 = a0, b1 = a1, topHalf = half) =>
      p.solidWedge([at(a0, -half, h0), at(a1, -half, h0), at(a1, half, h0), at(a0, half, h0)], [at(b0, -topHalf, h1), at(b1, -topHalf, h1), at(b1, topHalf, h1), at(b0, topHalf, h1)]);
    if (w.kind === 'covered') {
      shape(-2.15, 2.15, 0.86, -0.1, 0.8);
      shape(-1.5, 1.2, 0.8, 0.8, 1.27, -0.9, 0.5, 0.62);
      continue;
    }
    if (w.kind === 'ute') {
      shape(-0.6, 2.25, 0.86, -0.1, 0.95);
      // The tray is a place to stand in.
      shape(-2.28, -0.6, 0.86, -0.1, 0.62);
      for (const e of [-1, 1]) p.solidWedge([at(-2.2, e * 0.86 - 0.06, 0.62), at(-0.6, e * 0.86 - 0.06, 0.62), at(-0.6, e * 0.86, 0.62), at(-2.2, e * 0.86, 0.62)], [at(-2.2, e * 0.86 - 0.06, 0.95), at(-0.6, e * 0.86 - 0.06, 0.95), at(-0.6, e * 0.86, 0.95), at(-2.2, e * 0.86, 0.95)]);
      shape(-2.28, -2.2, 0.86, 0.62, 0.95);
      shape(-0.52, 0.95, 0.78, 0.95, 1.44, -0.4, 0.35, 0.62);
      continue;
    }
    shape(-2.28, 2.25, 0.86, -0.1, 0.95);
    if (w.kind === 'sedan') shape(-1.36, 0.95, 0.78, 0.95, 1.42, -0.95, 0.35, 0.62);
    else shape(-2.2, 0.95, 0.78, 0.95, 1.42, -2, 0.35, 0.62);
  }
}

/** Invisible walls round the edge, and barriers where the highway leaves. */
function edges(p: Plan): void {
  const { x, north, south } = EDGE, H = 9;
  p.solid([-x - 1, -1, north - 1], [x + 1, H, north]);
  p.solid([-x - 1, -1, south], [x + 1, H, south + 1]);
  p.solid([-x - 1, -1, north], [-x, H, south]);
  p.solid([x, -1, north], [x + 1, H, south]);
}

/**
 * The open air, cut into boxes that fill all of it round the buildings. The
 * light of each is taken at its middle, far above the roofs, so neighbours
 * agree and no seam shows on the ground.
 */
function openAir(p: Plan): void {
  const e = 0.004;
  const out = (id: string, x: P2, z: P2, y: P2 = [-0.8, 20]) => p.zone(id, 'outside', [x[0] + e, x[1] - e], y, [z[0] + e, z[1] - e]);
  out('yard_west', [-31, -8], [-24.5, -10]);
  out('yard_middle', [-8, 2.5], [-24.5, -10]);
  out('behind_container', [2.5, 8.6], [-24.5, -19.2]);
  out('before_container', [2.5, 8.6], [-16.76, -10]);
  out('yard_east', [8.6, 31], [-24.5, -10]);
  out('motel_back', [-31, -28], [-10, 5]);
  out('motel_north', [-28, -20], [-10, -9]);
  out('alley_west', [-20, -12], [-10, 5]);
  out('house_north', [-12, 8], [-10, -8]);
  out('alley_east', [8, 15], [-10, 14.5]);
  out('shed_east', [27, 31], [-10, 14.5]);
  out('picnic', [-31, -12], [5, 14.5]);
  out('front', [-12, 8], [3, 14.5]);
  out('shed_front', [15, 27], [3, 14.5]);
  out('highway', [-31, 31], [14.5, 25]);
  out('house_roof', [-12, 8], [-8, 3], [3.27, 16]);
  out('shed_roof', [15, 27], [-10, 3], [5, 16]);
  out('motel_roof', [-28, -20], [-9, 5], [3.05, 16]);
}

function starts(p: Plan): void {
  // Hunters pull up on the highway; everybody else is already somewhere about the place.
  for (const z of [17.5, 20.6]) for (const x of [-5.4, -2.2, 1, 4.2]) p.spawn('hunters', 'highway', x, z, 0);
  p.spawn('props', 'shop', -10.6, 0.8, -Math.PI / 2);
  p.spawn('props', 'kitchen', -7.2, -4.4, 0);
  p.spawn('props', 'store', -1.5, -4.2, 0);
  p.spawn('props', 'bar', 6.4, -3, 0);
  p.spawn('props', 'motel_1', -24, -6.2, 0);
  p.spawn('props', 'motel_2', -23.6, -1.8, Math.PI);
  p.spawn('props', 'motel_3', -24, 3.2, 0);
  p.spawn('props', 'workshop', 20.8, -2.2, 0);
  p.spawn('props', 'under the loft', 20.8, -7.6, 0);
  p.spawn('props', 'loft', 21.2, -7.6, 0, LOFT);
  p.spawn('props', 'container', 5.6, -18, Math.PI / 2);
  p.spawn('props', 'yard', -12, -18.6, 0);
  p.spawn('props', 'yard', 17.2, -14.4, 0);
  p.spawn('props', 'picnic', -22, 8.6, Math.PI);
  p.spawn('props', 'alley', -15.4, -3.4, 0);
  p.spawn('props', 'roadside', 21.2, 7.4, 0);
}

export function planRoadhouse(): Roadhouse {
  const p = new Plan();
  roadhouse(p);
  canopy(p);
  workshop(p);
  motel(p);
  yard(p);
  road(p);
  wrecks(p);
  edges(p);
  openAir(p);
  starts(p);
  p.map.lamps.sort((a, b) => b.candela - a.candela);
  p.map.extras = {
    tagline: 'Last fuel for 412 kilometres.',
    description: 'A roadhouse on a red dirt plain at sunset: fuel pumps and a bar in the middle, a motel, a workshop with a loft, and a yard full of wrecked cars. Mostly open ground, with long shadows to hide in.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 180,
    look: LOOK,
    rooms: p.map.zones.map((z) => ({ id: z.id, kind: z.kind, min: z.min, max: z.max })),
    lamps: p.map.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })),
  };
  return p.map;
}

/** Which way the sun is: low in the west, a little to the south so the front of the roadhouse catches it. */
export const SUN: V3 = [-0.86, 0.26, 0.42];

export const LOOK = {
  style: 'realistic', exposure: 1.15,
  skyTop: '#51699c', skyHorizon: '#f2b27c', fog: '#d99a74', fogNear: 520, fogFar: 1000,
  sunColor: '#ffa463', sunIntensity: 11, sunDir: SUN,
  ambientSky: '#c9cfe6', ambientGround: '#8a5a40', ambientIntensity: 1.5,
};
