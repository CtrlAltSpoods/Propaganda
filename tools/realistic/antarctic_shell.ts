/**
 * The Antarctic station's huts and the snow round them, as plain numbers:
 * rooms, walls, doors, ground, solid shapes, lamps and starting places.
 * Nothing here reads a file, so the tests can build the station without any
 * downloaded scan.
 *
 * `planStation()` lays it out, `buildStation()` puts the plan into a Builder,
 * and `antarctic_props.ts` furnishes `Station.rooms` and the yards.
 *
 * Directions: north is -Z, east is +X. The snow lies at about y = 0 and the
 * huts' floors a step or two above it.
 */
import type { Material } from '@gltf-transform/core';
import type { Builder } from './kit.ts';

export type V3 = [number, number, number];
export type Side = 'n' | 's' | 'e' | 'w';
export interface Area { min: V3; max: V3 }
export type RoomKind = 'corridor' | 'bunks' | 'porch' | 'galley' | 'mess' | 'lounge' | 'lab' | 'office' | 'store' | 'garage' | 'plant' | 'medical' | 'container' | 'yard';

export interface Opening {
  wall: Side;
  /** World x (for n and s) or z (for e and w) of the two edges of the hole. */
  from: number;
  to: number;
  kind: 'door' | 'window';
  /** World height of the bottom and the top of the hole. */
  y0: number;
  y1: number;
  /** For a door: the room on the other side, or 'outside'. */
  leadsTo?: string;
}

export interface Room extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  openings: Opening[];
  /** Starting places and built-in things: put nothing here. */
  blocked: Area[];
}

export interface Doorway { a: string; b: string; pos: V3; width: number; height: number; wall: Side }

export type SurfaceId =
  | 'snow' | 'clad_red' | 'clad_green' | 'clad_cream' | 'clad_blue' | 'clad_orange' | 'container_green' | 'container_blue'
  | 'planks' | 'planks_green' | 'ply' | 'ply_pale' | 'timber' | 'ceiling' | 'lino' | 'lino_lab' | 'rubber' | 'concrete' | 'grate'
  | 'trim' | 'dark' | 'steel' | 'galvanised' | 'glass' | 'ice' | 'tube' | 'tube_warm' | 'red_light' | 'orange' | 'radome' | 'enamel' | 'copper' | 'rubber_black' | 'rug';

interface SurfaceSpec { scan: string; tint: V3; tile: number; flat: V3; roughness?: number; metal?: number; glow?: V3 }

const plain = (c: V3, roughness = 0.6, more: Partial<SurfaceSpec> = {}): SurfaceSpec => ({ scan: '', tint: c, tile: 1, flat: c, roughness, ...more });

/** Which scan each surface is, how it is tinted, and a flat colour to stand in for it. */
export const SURFACES: Record<SurfaceId, SurfaceSpec> = {
  snow: { scan: 'snow_02', tint: [1, 1, 1], tile: 3.2, flat: [0.8, 0.83, 0.88] },
  clad_red: { scan: 'box_profile_metal_sheet', tint: [1, 0.9, 0.85], tile: 2.2, flat: [0.35, 0.05, 0.03] },
  clad_green: { scan: 'corrugated_iron', tint: [0.12, 0.3, 0.22], tile: 1.8, flat: [0.08, 0.2, 0.15] },
  clad_cream: { scan: 'corrugated_iron', tint: [0.95, 0.86, 0.62], tile: 1.8, flat: [0.7, 0.64, 0.46] },
  clad_blue: { scan: 'corrugated_iron', tint: [0.13, 0.27, 0.5], tile: 1.8, flat: [0.09, 0.2, 0.36] },
  clad_orange: { scan: 'corrugated_iron', tint: [1, 0.33, 0.06], tile: 1.8, flat: [0.75, 0.24, 0.04] },
  container_green: { scan: 'container_side', tint: [0.75, 0.8, 0.8], tile: 2, flat: [0.2, 0.42, 0.2] },
  container_blue: { scan: 'corrugated_iron', tint: [0.1, 0.24, 0.42], tile: 1.1, flat: [0.08, 0.18, 0.32] },
  planks: { scan: 'white_planks_clean', tint: [1, 1, 0.96], tile: 2, flat: [0.62, 0.58, 0.52] },
  planks_green: { scan: 'white_planks_clean', tint: [0.6, 0.86, 0.74], tile: 2, flat: [0.36, 0.5, 0.42] },
  ply: { scan: 'plywood', tint: [1, 0.96, 0.9], tile: 2.4, flat: [0.36, 0.22, 0.1] },
  ply_pale: { scan: 'plywood', tint: [1, 1, 1], tile: 2.4, flat: [0.42, 0.28, 0.14] },
  timber: { scan: 'plywood', tint: [0.62, 0.55, 0.48], tile: 1.1, flat: [0.22, 0.12, 0.06] },
  ceiling: { scan: 'white_planks_clean', tint: [0.86, 0.9, 0.9], tile: 2.6, flat: [0.56, 0.54, 0.5] },
  lino: { scan: 'linoleum_brown', tint: [0.42, 0.52, 0.66], tile: 2, flat: [0.2, 0.15, 0.1] },
  lino_lab: { scan: 'linoleum_brown', tint: [0.42, 0.58, 0.84], tile: 2, flat: [0.17, 0.19, 0.2] },
  rubber: { scan: 'rubber_tiles', tint: [1, 1, 1], tile: 2, flat: [0.02, 0.02, 0.025] },
  concrete: { scan: 'concrete_floor', tint: [0.5, 0.66, 0.9], tile: 3, flat: [0.22, 0.22, 0.22] },
  grate: { scan: 'metal_grate_rusty', tint: [0.28, 0.5, 0.8], tile: 0.9, flat: [0.18, 0.12, 0.1] },
  trim: plain([0.74, 0.74, 0.7], 0.55),
  dark: plain([0.035, 0.038, 0.042], 0.6),
  steel: plain([0.3, 0.31, 0.32], 0.42, { metal: 0.85 }),
  galvanised: plain([0.52, 0.54, 0.55], 0.5, { metal: 0.7 }),
  glass: plain([0.82, 0.9, 0.95], 0.05),
  ice: plain([0.72, 0.85, 0.93], 0.12),
  tube: plain([0.95, 0.97, 1], 0.4, { glow: [0.9, 0.96, 1] }),
  tube_warm: plain([1, 0.94, 0.82], 0.4, { glow: [1, 0.8, 0.52] }),
  red_light: plain([0.6, 0.02, 0.01], 0.4, { glow: [1, 0.04, 0.02] }),
  orange: plain([0.8, 0.18, 0.02], 0.75),
  radome: plain([0.78, 0.8, 0.82], 0.45),
  enamel: plain([0.7, 0.7, 0.66], 0.3),
  copper: plain([0.55, 0.25, 0.14], 0.4, { metal: 0.8 }),
  rug: { scan: 'polar_fleece', tint: [0.13, 0.035, 0.03], tile: 0.7, flat: [0.25, 0.04, 0.03] },
  rubber_black: plain([0.02, 0.02, 0.02], 0.8),
};

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
/** Any shape at all. `colour` darkens the snow where it is trodden. */
export interface PlanMesh { group: string; surface: SurfaceId; pos: number[]; nor: number[]; uv: number[]; idx: number[]; colour?: number[] }
export interface PlanLamp { name: string; room: string; pos: V3; color: V3; candela: number; range: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }

export interface Station {
  /** Indoors first, then the yards. */
  rooms: Room[];
  doorways: Doorway[];
  boxes: PlanBox[];
  meshes: PlanMesh[];
  solids: Area[];
  /** Solid ground and drifts: nine numbers a triangle. */
  solidTriangles: number[];
  lamps: PlanLamp[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Between two rooms, each of which draws half. */
export const T = 0.14;
const HALF = T / 2;
/** A hut's whole outside wall, and its metal skin. */
export const W = 0.25;
const SKIN = W - HALF;
const DOOR_W = 1.5, DOOR_H = 2.36, FRAME = 0.05;
/** How far the snow can be walked: an invisible wall stands here, up the bank. */
export const EDGE_X = 27.4, EDGE_Z = 21.4;
const EPS = 1e-6;
const SIDES: readonly Side[] = ['n', 's', 'e', 'w'];
const round = (v: number) => Math.round(v * 1000) / 1000;
const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/** Repeatable chance. */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise between -1 and 1. */
function noise(x: number, z: number): number {
  const at = (i: number, j: number) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

// ------------------------------------------------------------ the huts' footprints

interface HutSpec {
  id: string;
  x: [number, number];
  z: [number, number];
  floor: number;
  ceil: number;
  clad: SurfaceId;
  /** Sides that lean on another hut: no wall there. */
  open?: Side[];
}

const FLOOR = 0.3, CEIL = 3;

const HUTS: HutSpec[] = [
  { id: 'living', x: [-21, 3], z: [-5, 5.5], floor: FLOOR, ceil: CEIL, clad: 'clad_red' },
  { id: 'porch_w', x: [-23.3, -21], z: [-1.5, 0.8], floor: FLOOR, ceil: 2.8, clad: 'clad_cream', open: ['e'] },
  { id: 'porch_n', x: [-0.7, 1.7], z: [-7.3, -5], floor: FLOOR, ceil: 2.8, clad: 'clad_cream', open: ['s'] },
  { id: 'porch_s', x: [-11.2, -8.8], z: [5.5, 7.8], floor: FLOOR, ceil: 2.8, clad: 'clad_cream', open: ['n'] },
  { id: 'walkway', x: [3, 9], z: [-1.6, 0.9], floor: FLOOR, ceil: 2.8, clad: 'clad_cream', open: ['e', 'w'] },
  { id: 'science', x: [9, 24], z: [-8, 5], floor: FLOOR, ceil: CEIL, clad: 'clad_green' },
  { id: 'porch_l', x: [11.3, 13.7], z: [5, 7.3], floor: FLOOR, ceil: 2.8, clad: 'clad_cream', open: ['n'] },
  { id: 'workshop', x: [-23, -9], z: [11, 19.5], floor: 0.12, ceil: 3.8, clad: 'clad_blue' },
  { id: 'sickbay', x: [-3.5, 3.5], z: [12, 18], floor: FLOOR, ceil: CEIL, clad: 'clad_orange' },
  { id: 'power', x: [10, 17], z: [11.5, 17.5], floor: FLOOR, ceil: 3.1, clad: 'clad_cream' },
  { id: 'weather', x: [13, 19], z: [-19.5, -14.2], floor: FLOOR, ceil: CEIL, clad: 'clad_red' },
];

/** The two shipping containers: x, z, and which ends stand open. */
const CONTAINERS: { id: string; name: string; x: [number, number]; z: [number, number]; ends: Side[]; surface: SurfaceId }[] = [
  { id: 'box_food', name: 'Food container', x: [-18, -11.9], z: [-13, -10.5], ends: ['e', 'w'], surface: 'container_green' },
  { id: 'box_field', name: 'Field stores container', x: [-7, -0.9], z: [-13, -10.5], ends: ['e', 'w'], surface: 'container_blue' },
];

// ------------------------------------------------------------ the snow

/** Heaps the plough left: middle, height and spread. */
const HEAPS: [number, number, number, number][] = [
  [-25, -18.6, 1.1, 2.4], [-9.4, -18.2, 0.8, 2.2], [5.4, -13.2, 0.9, 1.9], [10.2, -11.2, 0.55, 1.5], [24.6, -12.4, 1, 2.2],
  [-15.2, -7.7, 0.4, 1.4], [-6, 14.6, 0.85, 1.7], [-6.4, 20, 0.9, 2], [6.8, 18.8, 0.95, 2], [22.8, 9.4, 0.8, 1.8], [21.5, 18.4, 1, 2.2],
  [-25.6, 7.6, 0.8, 1.8], [6.4, 12.4, 0.55, 1.5], [-4.8, 8.6, 0.35, 1.5],
];

/** Where people go to and fro: the snow is flatter and darker along these lines. */
const PATHS: [number, number][][] = [
  [[-22, 2], [-22.4, 8.6], [-13.5, 9.6]], [[-8, 6.7], [-5.6, 8.9], [1, 9.4], [9, 9], [11, 8.7]], [[-13.5, 9.4], [-8, 8.4], [-5.6, 8.9]],
  [[-1.8, 11], [-1, 9.4]], [[10.6, 6.2], [9.6, 8.8]], [[15.2, 10.4], [13, 8.9], [9, 9]], [[9, 15.8], [7.6, 13], [5, 9.6]], [[4.6, 16.3], [6, 13.6], [5, 9.6]],
  [[6, 2], [5.6, 8]], [[6, -2.4], [4.4, -6.4], [-1.6, -6.4], [-9.4, -8.6], [-10, -11.8]], [[-10, -11.8], [-8, -11.8]], [[-12.4, -11.8], [-10, -11.8]],
  [[-18.6, -11.8], [-22.4, -9], [-24.4, -2], [-24, 3.4], [-22, 2.6]], [[-0.4, -11.8], [4, -9.4], [5, -6.6]], [[4, -9.4], [12.5, -9.6]], [[12.5, -9.4], [17, -11.4], [17.2, -13.4]],
  [[25, 2.5], [25.6, -4], [24.6, -9.6], [17.4, -11]], [[25, 2.5], [25, 7], [18, 8.6], [13, 8.9]], [[-20.7, 10], [-22.4, 8.6]], [[-8.2, 17.5], [-5.2, 17.2], [-3.8, 10]], [[11.8, -18], [9, -15], [4.6, -9.8]],
];

const footprints: Area[] = [...HUTS.map((h) => ({ min: [h.x[0], 0, h.z[0]] as V3, max: [h.x[1], h.ceil, h.z[1]] as V3 })), ...CONTAINERS.map((c) => ({ min: [c.x[0], 0, c.z[0]] as V3, max: [c.x[1], 2.6, c.z[1]] as V3 }))];

const offHut = (x: number, z: number) => Math.min(...footprints.map((f) => Math.hypot(Math.max(f.min[0] - x, 0, x - f.max[0]), Math.max(f.min[2] - z, 0, z - f.max[2]))));

function offPath(x: number, z: number): number {
  let best = Infinity;
  for (const p of PATHS) {
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!, dx = bx - ax, dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
  }
  return best;
}

/** The lie of the snow, before it is cut into triangles. */
function lie(x: number, z: number): number {
  const clear = smooth((offHut(x, z) - 0.4) / 1.4);
  let y = clear * (0.05 * noise(x * 0.45, z * 0.45) + 0.03 * noise(x * 1.3 + 9, z * 1.1)) - (1 - clear) * 0.015;
  for (const [hx, hz, h, r] of HEAPS) {
    const d = Math.hypot(x - hx, z - hz) / r;
    if (d < 1) y += clear * h * (1 + 0.18 * noise(x * 1.7, z * 1.7)) * smooth(1 - d);
  }
  const path = smooth(1 - offPath(x, z) / 1.1);
  y -= path * 0.05 * clear;
  // A bank all the way round, and rolling snow beyond it.
  const inside = Math.min(28.6 - Math.abs(x), 22.6 - Math.abs(z)) + 0.5 * noise(x * 0.35, z * 0.35);
  const bank = smooth(1 - inside / 3.6) * (2.5 + 0.7 * noise(x * 0.22 + 4, z * 0.22));
  return y + bank;
}

const CELL = 0.8, GX = 36, GZ = 28.8;
const NX = Math.round((2 * GX) / CELL), NZ = Math.round((2 * GZ) / CELL);
const heights = new Float64Array((NX + 1) * (NZ + 1));
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) heights[j * (NX + 1) + i] = Math.round(lie(-GX + i * CELL, -GZ + j * CELL) * 1000) / 1000;

/** Height of the snow, exactly as its triangles run. */
export function snowAt(x: number, z: number): number {
  const u = Math.min(NX - 1e-6, Math.max(0, (x + GX) / CELL)), v = Math.min(NZ - 1e-6, Math.max(0, (z + GZ) / CELL));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = (p: number, q: number) => heights[(j + q) * (NX + 1) + i + p]!;
  // Each square is cut from its north-west to its south-east corner.
  return a > b ? at(0, 0) + (at(1, 0) - at(0, 0)) * a + (at(1, 1) - at(1, 0)) * b : at(0, 0) + (at(0, 1) - at(0, 0)) * b + (at(1, 1) - at(0, 1)) * a;
}

// ------------------------------------------------------------ building

interface Cell extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  hut: HutSpec;
  wall: SurfaceId;
  floor: SurfaceId;
  dado?: SurfaceId;
  holes: Record<Side, Opening[]>;
  blocked: Area[];
}

class Plan {
  readonly cells: Cell[] = [];
  /** Holes through each hut's metal skin. */
  readonly skin = new Map<string, Record<Side, Opening[]>>();
  readonly s: Station = { rooms: [], doorways: [], boxes: [], meshes: [], solids: [], solidTriangles: [], lamps: [], spawns: { props: [], hunters: [] }, extras: {} };
  private readonly joined = new Map<string, PlanMesh>();

  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if (max[0] - min[0] < EPS || max[1] - min[1] < EPS || max[2] - min[2] < EPS) return;
    this.s.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if (max[0] - min[0] < EPS || max[1] - min[1] < EPS || max[2] - min[2] < EPS) return;
    this.s.solids.push({ min, max });
  }

  both(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    this.box(group, surface, min, max, turn);
    this.solid(min, max);
  }

  mesh(group: string, surface: SurfaceId): PlanMesh {
    const key = `${group}/${surface}`;
    let m = this.joined.get(key);
    if (!m) {
      this.joined.set(key, (m = { group, surface, pos: [], nor: [], uv: [], idx: [] }));
      this.s.meshes.push(m);
    }
    return m;
  }

  /** A sheet of points `at(i, j)` with smooth normals; `solid` makes it something to stand on. */
  sheet(m: PlanMesh, ni: number, nj: number, at: (i: number, j: number) => V3, opts: { solid?: boolean; flip?: boolean; tile?: number; wrap?: boolean } = {}): void {
    const first = m.pos.length / 3, tile = opts.tile ?? SURFACES[m.surface].tile;
    const p: V3[] = [];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) p.push(at(i, j));
    const id = (i: number, j: number) => j * (ni + 1) + i;
    const n: V3[] = p.map(() => [0, 0, 0]);
    const tri: [number, number, number][] = [];
    for (let j = 0; j < nj; j++) {
      for (let i = 0; i < ni; i++) {
        const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
        tri.push(...(opts.flip ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]]) as [number, number, number][]);
      }
    }
    for (const [a, b, c] of tri) {
      const u = p[b]!.map((v, k) => v - p[a]![k]!), v = p[c]!.map((w, k) => w - p[a]![k]!);
      const f = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q]![k]! += f[k]!;
    }
    // A shape closed round i shares its first and last row of normals.
    if (opts.wrap) for (let j = 0; j <= nj; j++) { const a = n[id(0, j)]!, b = n[id(ni, j)]!; for (let k = 0; k < 3; k++) a[k] = b[k] = a[k]! + b[k]!; }
    p.forEach((v, q) => {
      const l = Math.hypot(...n[q]!) || 1, m3 = n[q]!.map((c) => c / l) as V3;
      m.pos.push(...v);
      m.nor.push(...m3);
      m.uv.push(...(Math.abs(m3[1]) > 0.5 ? [v[0] / tile, v[2] / tile] : Math.abs(m3[2]) > Math.abs(m3[0]) ? [v[0] / tile, -v[1] / tile] : [v[2] / tile, -v[1] / tile]));
    });
    for (const t of tri) {
      m.idx.push(...t.map((q) => q + first));
      if (opts.solid) this.s.solidTriangles.push(...t.flatMap((q) => p[q]!));
    }
  }

  /** A round bar from p to q. `r1` differs from `r` for a cone. */
  tube(group: string, surface: SurfaceId, p: V3, q: V3, r: number, r1 = r, sides = 10): void {
    const d = q.map((v, k) => v - p[k]!) as V3, l = Math.hypot(...d), w = d.map((v) => v / l) as V3;
    const pick: V3 = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u0 = cross(pick, w), ul = Math.hypot(...u0), u = u0.map((v) => v / ul) as V3, v = cross(w, u);
    const ring = (c: V3, rad: number, i: number): V3 => {
      const a = (i / sides) * Math.PI * 2;
      return [0, 1, 2].map((k) => c[k]! + rad * (Math.cos(a) * u[k]! + Math.sin(a) * v[k]!)) as V3;
    };
    const m = this.mesh(group, surface);
    this.sheet(m, sides, 1, (i, j) => (j ? ring(q, r1, i % sides) : ring(p, r, i % sides)), { flip: true, wrap: true });
    for (const [c, rad, flip] of [[p, r, false], [q, r1, true]] as const) if (rad > 0.012) this.sheet(m, sides, 1, (i, j) => (j ? c : ring(c, rad, i % sides)), { flip });
  }

  /** A shape turned round an upright line: pairs of radius and height, from the bottom up. */
  turned(group: string, surface: SurfaceId, x: number, z: number, profile: [number, number][], sides = 32): void {
    this.sheet(this.mesh(group, surface), sides, profile.length - 1, (i, j) => {
      const a = ((i % sides) / sides) * Math.PI * 2, [r, y] = profile[j]!;
      return [x + r * Math.cos(a), y, z - r * Math.sin(a)];
    }, { flip: true, wrap: true });
  }

  // ---- rooms

  hut(id: string): HutSpec {
    const h = HUTS.find((v) => v.id === id);
    if (!h) throw new Error(`No hut called ${id}`);
    if (!this.skin.has(id)) this.skin.set(id, { n: [], s: [], e: [], w: [] });
    return h;
  }

  /** A room of a hut, by the walls inside. Left out, it fills the hut. */
  cell(hutId: string, id: string, kind: RoomKind, name: string, wall: SurfaceId, floor: SurfaceId, x?: [number, number], z?: [number, number], dado?: SurfaceId): Cell {
    const hut = this.hut(hutId);
    const inner = (side: Side, v: number, by: number) => (hut.open?.includes(side) ? v : v + by);
    const X = x ?? [inner('w', hut.x[0], W), inner('e', hut.x[1], -W)], Z = z ?? [inner('n', hut.z[0], W), inner('s', hut.z[1], -W)];
    const c: Cell = { id, kind, name, hut, wall, floor, ...(dado && { dado }), min: [X[0], hut.floor, Z[0]], max: [X[1], hut.ceil, Z[1]], holes: { n: [], s: [], e: [], w: [] }, blocked: [] };
    this.cells.push(c);
    return c;
  }

  get(id: string): Cell {
    const c = this.cells.find((r) => r.id === id);
    if (!c) throw new Error(`No room called ${id}`);
    return c;
  }

  range(c: Area, side: Side): [number, number] {
    return side === 'n' || side === 's' ? [c.min[0], c.max[0]] : [c.min[2], c.max[2]];
  }

  /** A box along a wall: `a` runs along it, `d` is depth outwards from the face. */
  onSide(c: Area, side: Side, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number): Area {
    switch (side) {
      case 'n': return { min: [a0, y0, c.min[2] - d1], max: [a1, y1, c.min[2] - d0] };
      case 's': return { min: [a0, y0, c.max[2] + d0], max: [a1, y1, c.max[2] + d1] };
      case 'w': return { min: [c.min[0] - d1, y0, a0], max: [c.min[0] - d0, y1, a1] };
      default: return { min: [c.max[0] + d0, y0, a0], max: [c.max[0] + d1, y1, a1] };
    }
  }

  private frame(group: string, surface: SurfaceId, c: Area, side: Side, from: number, to: number, y0: number, y1: number, d0: number, d1: number): void {
    for (const [a0, a1, ya, yb] of [[from, from + FRAME, y0, y1], [to - FRAME, to, y0, y1], [from + FRAME, to - FRAME, y1 - FRAME, y1]] as const) {
      const f = this.onSide(c, side, a0, a1, d0, d1, ya, yb);
      this.box(group, surface, f.min, f.max);
    }
  }

  /** A doorway between two rooms that share a wall. */
  door(aId: string, bId: string, at: number, width = DOOR_W, height = DOOR_H): void {
    const a = this.get(aId), b = this.get(bId);
    const near = (p: number, q: number) => Math.abs(p - q - T) < 1e-4;
    const side: Side | null = near(b.min[0], a.max[0]) ? 'e' : near(a.min[0], b.max[0]) ? 'w' : near(b.min[2], a.max[2]) ? 's' : near(a.min[2], b.max[2]) ? 'n' : null;
    if (!side) throw new Error(`${aId} and ${bId} do not share a wall`);
    const other = ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[side];
    const from = round(at - width / 2), to = round(at + width / 2), y0 = a.min[1], y1 = y0 + height;
    a.holes[side].push({ wall: side, from, to, y0, y1, kind: 'door', leadsTo: bId });
    b.holes[other].push({ wall: other, from, to, y0, y1, kind: 'door', leadsTo: aId });
    this.frame(a.hut.id, 'timber', a, side, from, to, y0, y1, -0.025, T + 0.025);
    this.s.doorways.push({ a: aId, b: bId, pos: this.onSide(a, side, at, at, HALF, HALF, y0, y0).min, width: width - 2 * FRAME, height: height - FRAME, wall: side });
  }

  /** A hole in the outside wall of a room, to the open air or a porch. */
  way(id: string, side: Side, at: number, opts: { width?: number; height?: number; to?: string; leaf?: SurfaceId | null; hinge?: 1 | -1 } = {}): void {
    const c = this.get(id), width = opts.width ?? DOOR_W, height = opts.height ?? DOOR_H;
    const from = round(at - width / 2), to = round(at + width / 2), y0 = c.min[1], y1 = y0 + height, leadsTo = opts.to ?? 'outside';
    const hole: Opening = { wall: side, from, to, y0, y1, kind: 'door', leadsTo };
    c.holes[side].push(hole);
    this.skin.get(c.hut.id)![side].push(hole);
    if (opts.to) this.get(opts.to).holes[({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[side]].push({ ...hole, wall: ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[side], leadsTo: id });
    this.frame(c.hut.id, 'trim', c, side, from, to, y0, y1, -0.03, W + 0.04);
    this.s.doorways.push({ a: id, b: leadsTo, pos: this.onSide(c, side, at, at, W / 2, W / 2, y0, y0).min, width: width - 2 * FRAME, height: height - FRAME, wall: side });
    // The threshold.
    const sill = this.onSide(c, side, from, to, HALF, W + 0.03, y0 - 0.06, y0 + 0.004);
    this.box(c.hut.id, 'steel', sill.min, sill.max);
    if (!opts.to) {
      // A grating to step up on, over the snow.
      const step = this.onSide(c, side, at - 0.95, at + 0.95, W, W + 1, -0.12, y0 / 2);
      this.both(c.hut.id, 'grate', step.min, step.max);
    }
    if (opts.leaf === null) return;
    // The door stands wide open, flat against the wall outside.
    const h = opts.hinge ?? 1, l0 = h > 0 ? to + 0.02 : from - 0.02 - (width - 0.1), l1 = l0 + width - 0.1;
    const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, ya: number, yb: number) => {
      const b = this.onSide(c, side, a0, a1, d0, d1, y0 + ya, y0 + yb);
      this.box(c.hut.id, surface, b.min, b.max);
    };
    if (opts.to) return;
    put(opts.leaf ?? 'enamel', l0, l1, W + 0.03, W + 0.1, 0.02, height - 0.06);
    // A raised rim, a small pane and a lever, so it reads as an insulated door.
    put('trim', l0 + 0.08, l1 - 0.08, W + 0.1, W + 0.115, 0.1, 0.95);
    put('dark', (l0 + l1) / 2 - 0.2, (l0 + l1) / 2 + 0.2, W + 0.1, W + 0.112, 1.35, 1.85);
    const free = h > 0 ? l1 - 0.1 : l0 + 0.1;
    put('steel', free - 0.09, free + 0.09, W + 0.13, W + 0.155, 1.1, 1.135);
    put('steel', free - 0.02, free + 0.02, W + 0.1, W + 0.14, 1.09, 1.145);
  }

  windows(id: string, side: Side, centres: number[], width = 1.1, sill = 1.05, head = 1.95): void {
    const c = this.get(id);
    for (const at of centres) {
      const hole: Opening = { wall: side, from: round(at - width / 2), to: round(at + width / 2), y0: c.min[1] + sill, y1: c.min[1] + head, kind: 'window' };
      c.holes[side].push(hole);
      this.skin.get(c.hut.id)![side].push(hole);
      const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, ya: number, yb: number, group = c.hut.id) => {
        const b = this.onSide(c, side, a0, a1, d0, d1, ya, yb);
        this.box(group, surface, b.min, b.max);
      };
      const { from, to, y0, y1 } = hole, F = 0.06;
      put('trim', from - 0.05, to + 0.05, -0.05, 0.1, y0 - 0.03, y0);
      put('trim', from - 0.07, to + 0.07, W - 0.02, W + 0.06, y0 - 0.05, y0);
      put('trim', from - 0.07, to + 0.07, W, W + 0.045, y1, y1 + 0.07);
      put('trim', from - 0.07, from, W, W + 0.04, y0, y1);
      put('trim', to, to + 0.07, W, W + 0.04, y0, y1);
      put('trim', from, from + F, 0, W, y0, y1);
      put('trim', to - F, to, 0, W, y0, y1);
      put('trim', from + F, to - F, 0, W, y1 - F, y1);
      put('trim', from + F, to - F, 0, W, y0, y0 + F);
      put('trim', at - 0.02, at + 0.02, 0.1, 0.16, y0 + F, y1 - F);
      put('glass', from + F, to - F, 0.125, 0.135, y0 + F, y1 - F, 'glass');
      // Snow banked in the corners of the sill, on the outside.
      const m = this.mesh('snowcaps', 'snow');
      this.sheet(m, 8, 3, (i, j) => {
        const t = i / 8, a = from - 0.06 + (to - from + 0.12) * t, h = 0.04 + 0.13 * Math.abs(2 * t - 1) ** 2.4 * (0.6 + 0.4 * noise(at * 3, t * 2));
        const depth = [0.17, 0.2, W + 0.02, W + 0.065][j]!, y = y0 + [h, h * 0.9, h * 0.55, -0.005][j]!;
        const b = this.onSide(c, side, a, a, depth, depth, y, y);
        return b.min;
      }, { flip: side === 'n' || side === 'e' });
    }
  }

  private pieces(r0: number, r1: number, y0: number, y1: number, holes: Opening[], each: (a0: number, a1: number, ya: number, yb: number) => void): void {
    const cuts = [...new Set([r0, r1, ...holes.flatMap((h) => [h.from, h.to])])].filter((v) => v >= r0 - EPS && v <= r1 + EPS).sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a0 = cuts[i]!, a1 = cuts[i + 1]!;
      if (a1 - a0 < EPS) continue;
      let y = y0;
      for (const h of holes.filter((o) => o.from < a1 - EPS && o.to > a0 + EPS).sort((p, q) => p.y0 - q.y0)) {
        if (h.y0 - y > EPS) each(a0, a1, y, Math.min(h.y0, y1));
        y = Math.max(y, h.y1);
      }
      if (y1 - y > EPS) each(a0, a1, y, y1);
    }
  }

  /** What can be walked through: a doorway, as narrow as its frame. */
  private clear(holes: Opening[]): Opening[] {
    return holes.filter((h) => h.kind === 'door').map((h) => ({ ...h, from: h.from + FRAME, to: h.to - FRAME, y1: h.y1 - FRAME }));
  }

  /** Linings, floors and ceilings of every room, then every hut's skin and roof. */
  shell(): void {
    for (const c of this.cells) {
      const g = c.hut.id, [x0, y0, z0] = c.min, [x1, y1, z1] = c.max;
      this.both(g, c.floor, [x0 - HALF, y0 - 0.12, z0 - HALF], [x1 + HALF, y0, z1 + HALF]);
      this.both(g, 'ceiling', [x0 - HALF, y1, z0 - HALF], [x1 + HALF, y1 + 0.08, z1 + HALF]);
      for (const side of SIDES) {
        const [r0, r1] = this.range(c, side), ns = side === 'n' || side === 's';
        if (c.hut.open?.includes(side)) continue;
        const w0 = ns ? r0 - HALF : r0, w1 = ns ? r1 + HALF : r1, holes = c.holes[side];
        for (const h of holes) if (h.from < r0 + 0.04 || h.to > r1 - 0.04 || h.y1 > y1 - 0.05) throw new Error(`An opening in ${c.id} does not fit its ${side} wall`);
        this.pieces(w0, w1, y0, y1, holes, (a0, a1, ya, yb) => {
          const put = (surface: SurfaceId, p: number, q: number, d0 = 0, d1 = HALF, t0 = a0, t1 = a1) => {
            const b = this.onSide(c, side, t0, t1, d0, d1, p, q);
            this.box(g, surface, b.min, b.max);
          };
          const split = y0 + 1.15;
          if (c.dado && ya < split) {
            put(c.dado, ya, Math.min(yb, split));
            if (yb > split) put(c.wall, split, yb);
            const t0 = Math.max(a0, r0), t1 = Math.min(a1, r1);
            if (ya === y0 && yb > split) put('timber', split - 0.03, split + 0.03, -0.018, 0, t0, t1);
          } else put(c.wall, ya, yb);
          const t0 = Math.max(a0, r0), t1 = Math.min(a1, r1);
          if (ya === y0) put('timber', y0, y0 + 0.1, -0.018, 0, t0, t1);
          if (yb === y1) put('trim', y1 - 0.06, y1, -0.025, 0, t0, t1);
        });
        this.pieces(w0, w1, y0, y1, this.clear(holes), (a0, a1, ya, yb) => {
          const b = this.onSide(c, side, a0, a1, 0, HALF, ya, yb);
          this.solid(b.min, b.max);
        });
      }
    }
    for (const h of HUTS) if (this.skin.has(h.id)) this.outside(h);
  }

  private outside(h: HutSpec): void {
    const g = h.id, holes = this.skin.get(h.id)!, open = h.open ?? [];
    const a: Area = { min: [h.x[0], 0, h.z[0]], max: [h.x[1], 0, h.z[1]] };
    const top = h.ceil + 0.1, bottom = -0.25;
    for (const side of SIDES) {
      if (open.includes(side)) continue;
      const [r0, r1] = this.range(a, side), ns = side === 'n' || side === 's';
      const w0 = ns ? r0 : r0 + (open.includes('n') ? 0 : SKIN), w1 = ns ? r1 : r1 - (open.includes('s') ? 0 : SKIN);
      this.pieces(w0, w1, bottom, top, holes[side], (a0, a1, ya, yb) => {
        const b = this.onSide(a, side, a0, a1, -SKIN, 0, ya, yb);
        this.box(g, h.clad, b.min, b.max);
      });
      this.pieces(w0, w1, bottom, top, this.clear(holes[side]), (a0, a1, ya, yb) => {
        const b = this.onSide(a, side, a0, a1, -SKIN, 0, ya, yb);
        this.solid(b.min, b.max);
      });
      // A dark board along the foot, broken at the doors.
      this.pieces(r0, r1, bottom, h.floor - 0.02, holes[side].filter((o) => o.kind === 'door').map((o) => ({ ...o, y0: bottom })), (a0, a1, ya, yb) => {
        const b = this.onSide(a, side, a0, a1, 0, 0.03, ya, yb);
        this.box(g, 'dark', b.min, b.max);
      });
    }
    // Corner posts.
    for (const [sx, x] of [['w', h.x[0]], ['e', h.x[1]]] as const) {
      for (const [sz, z] of [['n', h.z[0]], ['s', h.z[1]]] as const) {
        if (open.includes(sx) || open.includes(sz)) continue;
        this.box(g, 'trim', [x - (sx === 'w' ? 0.03 : 0.12), bottom, z - (sz === 'n' ? 0.03 : 0.12)], [x + (sx === 'e' ? 0.03 : 0.12), top, z + (sz === 's' ? 0.03 : 0.12)]);
      }
    }
    // Roof: a slab with an overhang, a pale edge, and a thick cap of snow.
    const over = (side: Side) => (open.includes(side) ? 0 : 0.22);
    const r: Area = { min: [h.x[0] - over('w'), top, h.z[0] - over('n')], max: [h.x[1] + over('e'), top + 0.16, h.z[1] + over('s')] };
    this.both(g, 'trim', r.min, r.max);
    this.cap(r.min[0], r.max[0], r.min[2], r.max[2], r.max[1], open, g.startsWith('porch') || g === 'walkway' ? 0.2 : 0.34);
    this.icicles(r, open, h);
  }

  /** Snow lying on something flat: thick in the middle, rounded over at the edges. */
  cap(x0: number, x1: number, z0: number, z1: number, y: number, open: Side[] = [], thick = 0.3): void {
    // Rows close together at the edges, where it curves.
    const cuts = (a: number, b: number, lo: boolean, hi: boolean) => {
      const out = [a], edge = [0.06, 0.18, 0.4, 0.8].filter((v) => v < (b - a) / 2 - 0.05);
      if (lo) out.push(...edge.map((e) => a + e));
      const m0 = out[out.length - 1]!, m1 = hi ? b - (edge[edge.length - 1] ?? 0) : b, n = Math.max(1, Math.round((m1 - m0) / 1.3));
      for (let i = 1; i <= n; i++) out.push(m0 + ((m1 - m0) * i) / n);
      if (hi) out.push(...edge.slice(0, -1).reverse().map((e) => b - e), b);
      return out;
    };
    const xs = cuts(x0, x1, !open.includes('w'), !open.includes('e')), zs = cuts(z0, z1, !open.includes('n'), !open.includes('s'));
    const round = (d: number) => { const t = Math.min(1, d / 0.8); return Math.sqrt(1 - (1 - t) ** 2.6); };
    this.sheet(this.mesh('snowcaps', 'snow'), xs.length - 1, zs.length - 1, (i, j) => {
      const x = xs[i]!, z = zs[j]!;
      const dx = Math.min(open.includes('w') ? 9 : x - x0, open.includes('e') ? 9 : x1 - x), dz = Math.min(open.includes('n') ? 9 : z - z0, open.includes('s') ? 9 : z1 - z);
      return [x, y - 0.01 + thick * round(dx) * round(dz) * (1 + 0.28 * noise(x * 0.6, z * 0.6)), z];
    });
  }

  private icicles(r: Area, open: Side[], h: HutSpec): void {
    const rnd = dice(Math.round(h.x[0] * 31 + h.z[0] * 17) + 5000);
    for (const side of SIDES) {
      if (open.includes(side)) continue;
      const [a0, a1] = this.range(r, side), holes = this.skin.get(h.id)![side].filter((o) => o.kind === 'door');
      // They hang in bunches.
      for (let a = a0 + rnd() * 1.2; a < a1 - 0.1;) {
        const n = 2 + Math.floor(rnd() * 6);
        for (let i = 0; i < n && a < a1 - 0.05; i++) {
          const long = 0.08 + rnd() ** 2 * 0.36, rad = 0.012 + long * 0.045;
          if (!holes.some((o) => a > o.from - 0.1 && a < o.to + 0.1)) {
            const p = this.onSide(r, side, a, a, -0.03, -0.03, r.min[1], r.min[1]).min;
            this.tube('icicles', 'ice', [p[0], p[1], p[2]], [p[0], p[1] - long, p[2]], rad, 0.002, 5);
          }
          a += 0.05 + rnd() * 0.12;
        }
        a += 0.4 + rnd() * 2.2;
      }
    }
  }

  /** Snow blown up against a wall, thinning towards both ends. */
  drift(hutOrBox: { x: [number, number]; z: [number, number] }, side: Side, a0: number, a1: number, height: number, depth: number): void {
    const a: Area = { min: [hutOrBox.x[0], 0, hutOrBox.z[0]], max: [hutOrBox.x[1], 0, hutOrBox.z[1]] };
    const n = Math.max(4, Math.round((a1 - a0) / 0.45)), rows = [0, 0.12, 0.28, 0.48, 0.72, 1];
    this.sheet(this.mesh('drifts', 'snow'), n, rows.length - 1, (i, j) => {
      const t = i / n, at = a0 + (a1 - a0) * t, ends = smooth(Math.min(t, 1 - t) * (a1 - a0) / 0.9);
      const wob = 1 + 0.35 * noise(at * 0.9 + height * 7, depth * 5), r = rows[j]!;
      const d = 0.0 + r * depth * (0.45 + 0.55 * ends) * (1 + 0.2 * noise(at * 0.7, 3));
      const b = this.onSide(a, side, at, at, d, d, 0, 0).min;
      const foot = snowAt(b[0], b[2]) - 0.04;
      b[1] = foot + 0.04 * (1 - r) + height * ends * wob * (1 - r) ** 1.7;
      return b;
    }, { solid: true, flip: side === 'n' || side === 'e' });
  }

  lamp(room: string, pos: V3, candela: number, range: number, color: V3 = [1, 0.86, 0.68]): void {
    const n = this.s.lamps.filter((l) => l.room === room).length;
    this.s.lamps.push({ name: `Lamp_${room}${n ? `_${n + 1}` : ''}`, room, pos, color, candela, range });
  }

  /** A long fitting under the ceiling, with its light. */
  strip(id: string, x: number, z: number, alongX: boolean, candela: number, range = 9, cold = false): void {
    const c = this.get(id), y = c.max[1], l = 0.62, w = 0.09, g = c.hut.id;
    const at = (hl: number, hw: number, y0: number, y1: number): [V3, V3] => (alongX ? [[x - hl, y0, z - hw], [x + hl, y1, z + hw]] : [[x - hw, y0, z - hl], [x + hw, y1, z + hl]]);
    this.box(g, 'enamel', ...at(l + 0.05, w, y - 0.05, y));
    this.box(g, cold ? 'tube' : 'tube_warm', ...at(l, 0.045, y - 0.1, y - 0.05));
    this.lamp(id, [x, y - 0.28, z], candela, range, cold ? [0.92, 0.97, 1] : [1, 0.86, 0.68]);
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number): void {
    const c = this.cells.find((r) => r.id === room), y = c ? c.min[1] : snowAt(x, z);
    this.s.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, room });
    c?.blocked.push({ min: [x - 0.55, c.min[1], z - 0.55], max: [x + 0.55, c.max[1], z + 0.55] });
  }

  /** A ribbed heater on a wall. */
  heater(id: string, side: Side, at: number, width = 1): void {
    const c = this.get(id), y = c.min[1], g = c.hut.id;
    const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, ya: number, yb: number) => {
      const b = this.onSide(c, side, a0, a1, -d1, -d0, y + ya, y + yb);
      this.box(g, surface, b.min, b.max);
    };
    put('enamel', at - width / 2, at + width / 2, 0.02, 0.05, 0.16, 0.74);
    for (let a = at - width / 2 + 0.03; a < at + width / 2 - 0.02; a += 0.07) put('enamel', a, a + 0.04, 0.05, 0.085, 0.17, 0.73);
    const p = this.onSide(c, side, at + width / 2 + 0.05, at + width / 2 + 0.05, -0.05, -0.05, y, y).min;
    this.tube(g, 'copper', p, [p[0], y + 0.25, p[2]], 0.011, 0.011, 6);
  }

  /** A pipe or cable tray under the ceiling, along x or z. */
  tray(id: string, alongX: boolean, across: number, from: number, to: number): void {
    const c = this.get(id), y = c.max[1] - 0.22, g = c.hut.id;
    const at = (a: number, d: number, h: number): V3 => (alongX ? [a, y + h, across + d] : [across + d, y + h, a]);
    this.box(g, 'galvanised', at(from, alongX ? -0.11 : -0.11, 0), at(to, 0.11, 0.012));
    for (const d of [-0.11, 0.1]) this.box(g, 'galvanised', at(from, d, 0), at(to, d + 0.01, 0.05));
    for (const [d, r, s] of [[-0.06, 0.016, 'rubber_black'], [-0.02, 0.012, 'dark'], [0.03, 0.018, 'rubber_black'], [0.07, 0.011, 'orange']] as const) this.tube(g, s, at(from, d, 0.012 + r), at(to, d, 0.012 + r), r, r, 6);
    for (let a = from + 0.5; a < to; a += 1.8) for (const d of [-0.1, 0.1]) this.box(g, 'galvanised', at(a - 0.006, d - 0.006, 0), at(a + 0.006, d + 0.006, 0.22));
  }

  pipe(group: string, surface: SurfaceId, points: V3[], r: number, sides = 10): void {
    for (let i = 0; i + 1 < points.length; i++) this.tube(group, surface, points[i]!, points[i + 1]!, r, r, sides);
    for (const p of points.slice(1, -1)) this.box(group, surface, [p[0] - r * 1.25, p[1] - r * 1.25, p[2] - r * 1.25], [p[0] + r * 1.25, p[1] + r * 1.25, p[2] + r * 1.25]);
  }
}

// ------------------------------------------------------------ the station

function huts(p: Plan): void {
  // ---- living block: bunk rooms on the north side, galley, mess and lounge on the south
  const N: [number, number] = [-4.75, -1.34], S: [number, number] = [0.64, 5.25];
  p.cell('living', 'corridor', 'corridor', 'Corridor', 'planks_green', 'lino', [-20.75, 2.75], [-1.2, 0.5]);
  p.cell('living', 'bunk_a', 'bunks', 'Bunk room A', 'planks', 'lino', [-20.75, -15.2], N, 'ply');
  p.cell('living', 'bunk_b', 'bunks', 'Bunk room B', 'planks', 'lino', [-15.06, -9.5], N, 'ply');
  p.cell('living', 'bunk_c', 'bunks', 'Bunk room C', 'planks', 'lino', [-9.36, -3.8], N, 'ply');
  p.cell('living', 'boots', 'porch', 'Boot room', 'ply_pale', 'rubber', [-3.66, 2.75], N);
  p.cell('living', 'galley', 'galley', 'Galley', 'planks', 'lino_lab', [-20.75, -14.5], S);
  p.cell('living', 'mess', 'mess', 'Mess', 'planks', 'lino', [-14.36, -5.6], S, 'ply');
  p.cell('living', 'lounge', 'lounge', 'Lounge', 'ply_pale', 'lino', [-5.46, 2.75], S);
  p.cell('porch_w', 'porch_w', 'porch', 'West porch', 'ply_pale', 'rubber');
  p.cell('porch_n', 'porch_n', 'porch', 'North porch', 'ply_pale', 'rubber');
  p.cell('porch_s', 'porch_s', 'porch', 'South porch', 'ply_pale', 'rubber');
  p.cell('walkway', 'walkway', 'corridor', 'Walkway', 'ply_pale', 'rubber');
  // ---- science block
  p.cell('science', 'lab', 'lab', 'Wet laboratory', 'planks', 'lino_lab', [9.25, 17], [-2.9, 4.75]);
  p.cell('science', 'radio', 'office', 'Radio room', 'ply_pale', 'lino', [17.14, 23.75], [1, 4.75]);
  p.cell('science', 'office', 'office', 'Instrument room', 'planks_green', 'lino', [17.14, 23.75], [-2.9, 0.86]);
  p.cell('science', 'cores', 'store', 'Ice core store', 'planks', 'concrete', [9.25, 15.4], [-7.75, -3.04]);
  p.cell('science', 'library', 'office', 'Library', 'ply_pale', 'lino', [15.54, 23.75], [-7.75, -3.04]);
  p.cell('porch_l', 'porch_l', 'porch', 'Laboratory porch', 'ply_pale', 'rubber');
  // ---- the huts on their own
  p.cell('workshop', 'tools', 'store', 'Tool store', 'ply', 'concrete', [-22.75, -18.64], [11.25, 19.25]);
  p.cell('workshop', 'garage', 'garage', 'Garage', 'ply', 'concrete', [-18.5, -9.25], [11.25, 19.25]);
  p.cell('sickbay', 'medical', 'medical', 'Sick bay', 'planks', 'lino_lab');
  p.cell('power', 'plant', 'plant', 'Generator shed', 'ply', 'concrete');
  p.cell('weather', 'weather', 'office', 'Weather hut', 'planks', 'lino', undefined, undefined, 'ply');

  p.door('corridor', 'bunk_a', -18);
  p.door('corridor', 'bunk_b', -12.3);
  p.door('corridor', 'bunk_c', -6.6);
  p.door('corridor', 'boots', -0.5);
  p.door('bunk_a', 'bunk_b', -2.3);
  p.door('corridor', 'galley', -16.6);
  p.door('corridor', 'mess', -8);
  p.door('corridor', 'lounge', 0);
  p.door('galley', 'mess', 3.9);
  p.door('mess', 'lounge', 3.3, 2.2);
  p.door('lab', 'office', -1.6);
  p.door('lab', 'radio', 3.5);
  p.door('office', 'radio', 22);
  p.door('lab', 'cores', 11.4);
  p.door('cores', 'library', -4.3);
  p.door('library', 'office', 19.2);
  p.door('tools', 'garage', 17.4);

  p.way('corridor', 'w', -0.35, { to: 'porch_w' });
  p.way('corridor', 'e', -0.35, { to: 'walkway' });
  p.way('boots', 'n', 0.5, { to: 'porch_n' });
  p.way('mess', 's', -10, { to: 'porch_s' });
  p.way('lab', 'w', -0.35, { to: 'walkway' });
  p.way('lab', 's', 12.5, { to: 'porch_l' });
  p.way('porch_w', 's', -22.02, { hinge: -1 });
  p.way('porch_n', 'w', -6.02, { hinge: -1 });
  p.way('porch_s', 'e', 6.52, { hinge: 1 });
  p.way('porch_l', 'w', 6.02, { hinge: 1 });
  p.way('walkway', 'n', 6);
  p.way('walkway', 's', 6, { hinge: -1 });
  p.way('cores', 'n', 12.5);
  p.way('radio', 'e', 2.5);
  p.way('garage', 'n', -13.4, { width: 3.4, height: 2.75, leaf: null });
  p.way('garage', 'e', 17.5, { hinge: -1 });
  p.way('tools', 'n', -20.7);
  p.way('medical', 'n', -1.8);
  p.way('medical', 'e', 16.2, { hinge: -1 });
  p.way('plant', 'n', 15.2, { hinge: -1 });
  p.way('plant', 'w', 15.8, { hinge: -1 });
  p.way('weather', 's', 17.2, { hinge: -1 });
  p.way('weather', 'w', -18, { hinge: 1 });

  p.windows('bunk_a', 'n', [-19, -16.6]);
  p.windows('bunk_b', 'n', [-13.5, -11.1]);
  p.windows('bunk_c', 'n', [-7.8, -5.4]);
  p.windows('boots', 'n', [-2.4]);
  p.windows('galley', 's', [-19, -16.4], 1.3, 1.15, 1.95);
  p.windows('mess', 's', [-13, -7], 1.5);
  p.windows('lounge', 's', [-3.6, 0.8], 1.6);
  p.windows('lounge', 'e', [3.2], 1.2);
  p.windows('walkway', 'n', [4.1, 7.9], 0.8);
  p.windows('walkway', 's', [4.1, 7.9], 0.8);
  p.windows('lab', 's', [10.35, 15.4], 1.3);
  p.windows('radio', 's', [18.9, 21.8], 1.3);
  p.windows('office', 'e', [-1.1], 1.4);
  p.windows('library', 'n', [17.4, 21.4], 1.4);
  p.windows('library', 'e', [-5.4], 1.4);
  p.windows('garage', 's', [-15.6, -12], 1.5, 1.5, 2.4);
  p.windows('tools', 'w', [14.6], 1.2, 1.4, 2.2);
  p.windows('medical', 'w', [13.8, 16.4], 1.2);
  p.windows('medical', 's', [0], 1.4);
  p.windows('plant', 's', [13.5], 1.2, 1.3, 2.1);
  p.windows('weather', 'n', [14.8, 17.2], 1.4);
  p.windows('weather', 'e', [-16.8], 1.4);
  p.shell();
}

/** The garage's shutter: rolled most of the way up, with guides down both sides. */
function shutter(p: Plan): void {
  const x0 = -15.1, x1 = -11.7, z = 11, y = 0.12, head = y + 2.75;
  p.box('workshop', 'galvanised', [x0 - 0.1, head - 0.02, z - 0.42], [x1 + 0.1, head + 0.5, z - 0.02]);
  for (const x of [x0 - 0.09, x1 - 0.01]) p.box('workshop', 'steel', [x, y - 0.1, z - 0.12], [x + 0.1, head, z]);
  // The last slats hang below the head of the opening, above everybody.
  for (let i = 0; i < 3; i++) p.box('workshop', 'galvanised', [x0 + 0.02, head - 0.09 * (i + 1), z - 0.085 + (i % 2) * 0.012], [x1 - 0.02, head - 0.09 * i - 0.012, z - 0.04 + (i % 2) * 0.012]);
}

function containers(p: Plan): void {
  for (const k of CONTAINERS) {
    const [x0, x1] = k.x, [z0, z1] = k.z, y0 = 0.14, H = 2.62, t = 0.06, g = k.id;
    p.both(g, 'timber', [x0 + 0.05, -0.1, z0 + 0.05], [x1 - 0.05, y0, z1 - 0.05], true);
    for (const [a, b] of [[z0, z0 + t], [z1 - t, z1]] as const) p.both(g, k.surface, [x0 + 0.1, y0, a], [x1 - 0.1, H - 0.1, b]);
    p.both(g, k.surface, [x0, H - 0.1, z0], [x1, H, z1]);
    // The frame.
    for (const z of [z0, z1 - 0.14]) {
      p.box(g, k.surface, [x0 - 0.02, -0.12, z - 0.012], [x1 + 0.02, 0.18, z + 0.152]);
      p.box(g, k.surface, [x0 - 0.02, H - 0.16, z - 0.012], [x1 + 0.02, H + 0.01, z + 0.152]);
      for (const x of [x0 - 0.02, x1 - 0.13]) p.both(g, k.surface, [x, 0, z - 0.012], [x + 0.15, H, z + 0.152]);
    }
    for (const side of ['e', 'w'] as const) {
      const out = side === 'e' ? 1 : -1, x = side === 'e' ? x1 : x0;
      p.box(g, k.surface, [x - 0.02, H - 0.2, z0], [x + 0.02, H, z1]);
      if (!k.ends.includes(side)) { p.both(g, k.surface, [x - 0.05, y0, z0 + 0.1], [x + 0.03, H - 0.1, z1 - 0.1]); continue; }
      // Both leaves are folded right round, along the outside of the box.
      for (const [z, s] of [[z0, -1], [z1, 1]] as const) {
        const a0 = z + s * 0.05, a1 = z + s * 0.1, l0 = x - out * 0.05, l1 = x - out * 1.2;
        p.both(g, k.surface, [Math.min(l0, l1), 0.18, Math.min(a0, a1)], [Math.max(l0, l1), H - 0.14, Math.max(a0, a1)]);
        for (const f of [0.35, 0.8]) {
          const bx = l0 + (l1 - l0) * f;
          p.tube(g, 'galvanised', [bx, 0.2, z + s * 0.135], [bx, H - 0.16, z + s * 0.135], 0.017, 0.017, 6);
        }
      }
      // Trodden snow ramps up to the sill.
      const m = p.mesh('drifts', 'snow');
      p.sheet(m, 6, 3, (i, j) => {
        const zz = z0 - 0.1 + ((z1 - z0 + 0.2) * i) / 6, xx = x + out * (-0.02 + [0, 0.25, 0.6, 1.05][j]!);
        return [xx, [y0 - 0.01, 0.1, 0.045, 0][j]! + Math.min(0, snowAt(xx, zz)) + (j === 3 ? snowAt(xx, zz) - 0.03 - Math.min(0, snowAt(xx, zz)) : 0), zz];
      }, { solid: true, flip: side === 'e' });
    }
    p.box(g, 'enamel', [(x0 + x1) / 2 - 0.4, H - 0.15, (z0 + z1) / 2 - 0.06], [(x0 + x1) / 2 + 0.4, H - 0.1, (z0 + z1) / 2 + 0.06]);
    p.box(g, 'tube', [(x0 + x1) / 2 - 0.36, H - 0.18, (z0 + z1) / 2 - 0.035], [(x0 + x1) / 2 + 0.36, H - 0.15, (z0 + z1) / 2 + 0.035]);
    p.lamp(k.id, [(x0 + x1) / 2, H - 0.32, (z0 + z1) / 2], 4, 7, [0.92, 0.96, 1]);
    p.cap(x0, x1, z0, z1, H, [], 0.3);
  }
}

/** The snow itself, the banks and what cannot be crossed. */
function ground(p: Plan): void {
  const m: PlanMesh = { group: 'ground', surface: 'snow', pos: [], nor: [], uv: [], idx: [], colour: [] };
  p.s.meshes.push(m);
  const h = (i: number, j: number) => heights[Math.min(NZ, Math.max(0, j)) * (NX + 1) + Math.min(NX, Math.max(0, i))]!;
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = -GX + i * CELL, z = -GZ + j * CELL;
      const n: V3 = [h(i - 1, j) - h(i + 1, j), 2 * CELL, h(i, j - 1) - h(i, j + 1)], l = Math.hypot(...n);
      m.pos.push(x, h(i, j), z);
      m.nor.push(n[0] / l, n[1] / l, n[2] / l);
      m.uv.push(x / SURFACES.snow.tile, z / SURFACES.snow.tile);
      const off = offHut(x, z), path = smooth(1 - offPath(x, z) / 1.2) * (0.75 + 0.25 * noise(x * 1.9, z * 1.9)), near = off > 0 ? 0.12 * smooth(1 - off / 1.2) : 0.2;
      const dark = 1 - 0.3 * path - near;
      m.colour!.push(dark * (1 - 0.03 * path), dark, Math.min(1, dark * (1 + 0.05 * path)));
    }
  }
  const under = (i: number, j: number) => {
    // Squares wholly beneath a hut's floor are never seen.
    const x0 = -GX + i * CELL, z0 = -GZ + j * CELL;
    return footprints.some((f) => x0 > f.min[0] + 0.3 && x0 + CELL < f.max[0] - 0.3 && z0 > f.min[2] + 0.3 && z0 + CELL < f.max[2] - 0.3);
  };
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, c = d + 1;
      const x = -GX + (i + 0.5) * CELL, z = -GZ + (j + 0.5) * CELL;
      const tris = [[a, c, b], [a, d, c]];
      if (!under(i, j)) for (const t of tris) m.idx.push(...t);
      if (Math.abs(x) < EDGE_X + 1.6 && Math.abs(z) < EDGE_Z + 1.6) for (const t of tris) p.s.solidTriangles.push(...t.flatMap((q) => m.pos.slice(q * 3, q * 3 + 3)));
    }
  }
  // Far snow: a coarse ring out to where the blizzard hides everything.
  const far = p.mesh('NOCOL_far', 'snow');
  const FAR = 96, n = 12;
  const roll = (x: number, z: number) => 2.3 + 1.6 * noise(x * 0.06, z * 0.06) + 0.6 * noise(x * 0.17, z * 0.17);
  for (const [sx, sz, wide] of [[0, -1, true], [0, 1, true], [-1, 0, false], [1, 0, false]] as const) {
    const NA = wide ? 40 : 24;
    p.sheet(far, NA, n, (i, j) => {
      const t = (i / NA) * 2 - 1, k = (j / n) ** 1.5;
      const x = wide ? t * (GX + (FAR - GX) * k) : sx * (GX - 0.05 + (FAR - GX) * k), z = wide ? sz * (GZ - 0.05 + (FAR - GZ) * k) : t * (GZ + (FAR - GZ) * k);
      const edge = snowAt(Math.max(-GX, Math.min(GX, x)), Math.max(-GZ, Math.min(GZ, z)));
      return [x, edge + (roll(x, z) - edge) * smooth(j / 4) - (j === 0 ? 0.03 : 0), z];
    }, { flip: wide ? sz < 0 : sx > 0, tile: 5 });
  }
  // Nobody walks off into the white.
  const X = EDGE_X, Z = EDGE_Z;
  p.solid([-X - 0.5, -1, -Z - 0.5], [X + 0.5, 7, -Z]);
  p.solid([-X - 0.5, -1, Z], [X + 0.5, 7, Z + 0.5]);
  p.solid([-X - 0.5, -1, -Z], [-X, 7, Z]);
  p.solid([X, -1, -Z], [X + 0.5, 7, Z]);

  const at = (id: string) => HUTS.find((v) => v.id === id)!;
  // The wind is from the south-west, so the north and east walls catch the most.
  const D: [string, Side, number, number, number, number][] = [
    ['living', 'n', -20.6, -14.6, 0.62, 1.5], ['living', 'n', -13.4, -3.2, 0.5, 1.2], ['living', 's', -20.6, -11.6, 0.4, 0.9], ['living', 's', -8.4, 2.4, 0.5, 1.1], ['living', 'e', 1.2, 5.2, 0.6, 1.3], ['living', 'e', -4.9, -1.9, 0.6, 1.2],
    ['science', 'n', 14.2, 23.8, 0.65, 1.5], ['science', 's', 14.2, 23.8, 0.45, 1], ['science', 'e', -7.8, 1.2, 0.6, 1.3], ['science', 'w', 1.3, 4.9, 0.5, 1], ['science', 'w', -7.8, -2, 0.6, 1.2],
    ['workshop', 'w', 11.2, 19.4, 0.7, 1.4], ['workshop', 's', -22.8, -9.2, 0.7, 1.2], ['workshop', 'e', 11.1, 16.2, 0.55, 1.1], ['workshop', 'n', -18.6, -15.6, 0.4, 0.9],
    ['sickbay', 'w', 12.2, 17.8, 0.65, 1.3], ['sickbay', 's', -3.3, 3.3, 0.6, 1.2], ['sickbay', 'e', 12.1, 15, 0.5, 1], ['power', 'e', 11.6, 17.4, 0.7, 1.4], ['power', 's', 10.2, 16.8, 0.6, 1.2],
    ['weather', 'n', 13.2, 18.8, 0.6, 1], ['weather', 'e', -19.3, -14.4, 0.65, 1.3], ['weather', 'w', -16.6, -14.3, 0.4, 0.9],
    ['porch_w', 'w', -1.4, 0.7, 0.5, 1], ['porch_n', 'e', -7.2, -5.2, 0.45, 0.9], ['porch_l', 'e', 5.2, 7.2, 0.4, 0.8], ['porch_s', 'w', 5.7, 7.7, 0.4, 0.8],
    ['walkway', 'n', 7.2, 9, 0.35, 0.8], ['walkway', 's', 3, 4.8, 0.35, 0.8],
  ];
  for (const [id, side, a0, a1, hgt, dep] of D) p.drift(at(id), side, a0, a1, hgt, dep);
  p.drift(CONTAINERS[0]!, 'n', -16.6, -13.2, 0.7, 1.3);
  p.drift(CONTAINERS[1]!, 'n', -5.6, -2.2, 0.6, 1.2);
}

/** Things that stand about outside and are part of the place. */
function outdoors(p: Plan): void {
  // ---- the radome on its drum
  const rx = -23, rz = -14.6;
  p.turned('radome', 'clad_cream', rx, rz, [[1.75, -0.3], [1.75, 1.5], [1.85, 1.5], [1.85, 1.6], [1.7, 1.6]], 28);
  const ball: [number, number][] = [];
  for (let i = 0; i <= 14; i++) { const a = -0.62 + (i / 14) * (Math.PI / 2 + 0.62); ball.push([Math.max(0.001, 2.3 * Math.cos(a)), 3.0 + 2.3 * Math.sin(a)]); }
  p.turned('radome', 'radome', rx, rz, ball, 28);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, pt = (b: number): V3 => [rx + 2.31 * Math.cos(b) * Math.cos(a), 3 + 2.31 * Math.sin(b), rz + 2.31 * Math.cos(b) * Math.sin(a)];
    for (let k = 0; k < 14; k++) p.tube('radome', 'trim', pt(-0.62 + (k / 14) * (Math.PI / 2 + 0.62)), pt(-0.62 + ((k + 1) / 14) * (Math.PI / 2 + 0.62)), 0.02, 0.02, 4);
  }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * (Math.PI / 2), c = Math.cos(a) * 1.75, s = Math.sin(a) * 1.75; p.solid([rx - Math.max(c, 0.5), -0.3, rz - Math.max(s, 0.5)], [rx + Math.max(c, 0.5), 5.3, rz + Math.max(s, 0.5)]); }

  // ---- the aerial mast, with its wires
  const mx = 21.6, mz = 13.4, top = 15;
  const leg = (i: number, y: number): V3 => { const a = (i / 3) * Math.PI * 2, r = 0.42 - 0.26 * (y / top); return [mx + r * Math.cos(a), y, mz + r * Math.sin(a)]; };
  for (let i = 0; i < 3; i++) {
    p.tube('mast', 'galvanised', leg(i, -0.2), leg(i, top), 0.035, 0.025, 6);
    for (let k = 0; k < 18; k++) p.tube('mast', 'galvanised', leg(i, (k * top) / 18), leg((i + (k % 2 ? 1 : 2)) % 3, ((k + 1) * top) / 18), 0.012, 0.012, 4);
    const a = (i / 3) * Math.PI * 2 + 0.4, foot: V3 = [mx + 4.6 * Math.cos(a), 0, mz + 4.6 * Math.sin(a)];
    foot[1] = snowAt(foot[0], foot[2]);
    p.tube('mast', 'dark', [mx, 9.6, mz], foot, 0.01, 0.01, 4);
    p.tube('mast', 'dark', [mx, 14.4, mz], foot, 0.01, 0.01, 4);
  }
  for (const y of [7.2, 14.9]) p.turned('mast', 'red_light', mx, mz, [[0.001, y], [0.09, y], [0.09, y + 0.16], [0.001, y + 0.2]], 10);
  for (const [y, l] of [[10.5, 1.5], [12, 1.1], [13.3, 0.8]] as const) p.tube('mast', 'galvanised', [mx - l, y, mz], [mx + l, y, mz], 0.018, 0.018, 5);
  p.solid([mx - 0.45, -0.2, mz - 0.45], [mx + 0.45, 7, mz + 0.45]);

  // ---- floodlights on poles
  for (const [x, z, dx, dz] of [[-6.8, 9.9, 1, -0.4], [8.6, -8.7, -1, -0.5], [-20.4, -8.4, 1, -0.6], [24.6, -6.6, -0.5, -1], [7.8, 11, -0.5, 1]] as const) {
    const y = snowAt(x, z), l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    p.tube('poles', 'galvanised', [x, y - 0.2, z], [x, y + 4.3, z], 0.055, 0.045, 8);
    p.tube('poles', 'galvanised', [x, y + 4.2, z], [x + ux * 0.5, y + 4.35, z + uz * 0.5], 0.03, 0.03, 6);
    const hx = x + ux * 0.6, hz = z + uz * 0.6;
    p.box('poles', 'dark', [hx - 0.2, y + 4.24, hz - 0.2], [hx + 0.2, y + 4.42, hz + 0.2]);
    p.box('poles', 'tube_warm', [hx - 0.16, y + 4.215, hz - 0.16], [hx + 0.16, y + 4.24, hz + 0.16]);
    p.cap(hx - 0.2, hx + 0.2, hz - 0.2, hz + 0.2, y + 4.42, [], 0.09);
    p.solid([x - 0.06, y - 0.2, z - 0.06], [x + 0.06, y + 4.3, z + 0.06]);
    p.lamp('outside', [hx, y + 4.02, hz], 20, 14, [1, 0.74, 0.42]);
  }
  // A bulkhead light over each way out.
  for (const d of p.s.doorways.filter((v) => v.b === 'outside')) {
    const [x, , z] = d.pos, y = d.pos[1] + d.height + (d.width > 3 ? 0.75 : 0.22), o = ({ n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] } as const)[d.wall], w = d.width > 3 ? 0.36 : W / 2 + 0.02;
    const bx = x + o[0] * (w + 0.05), bz = z + o[1] * (w + 0.05), rx2 = o[0] ? 0.06 : 0.13, rz2 = o[0] ? 0.13 : 0.06;
    if (d.a.startsWith('porch')) continue;
    p.box('poles', 'dark', [bx - rx2, y - 0.09, bz - rz2], [bx + rx2, y + 0.09, bz + rz2]);
    p.box('poles', 'tube_warm', [bx - rx2 * 0.8 + o[0] * 0.03, y - 0.065, bz - rz2 * 0.8 + o[1] * 0.03], [bx + rx2 * 0.8 + o[0] * 0.03, y + 0.065, bz + rz2 * 0.8 + o[1] * 0.03]);
    p.lamp('outside', [x + o[0] * (w + 0.4), y - 0.1, z + o[1] * (w + 0.4)], 5, 7, [1, 0.72, 0.4]);
  }

  // ---- fuel and heating pipes on trestles, from the generator shed to the huts
  const run = (points: V3[]) => {
    for (const [dy, dz, r, s] of [[0, 0, 0.055, 'galvanised'], [0.02, 0.15, 0.035, 'orange']] as const) p.pipe('pipes', s, points.map(([x, y, z]) => [x + (dz ? 0.1 : 0), y + dy, z + dz] as V3), r, 8);
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i]!, points[i + 1]!], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (Math.abs(b[1] - a[1]) > 0.5) continue;
      for (let t = 0.8; t < l; t += 2.1) {
        const x = a[0] + ((b[0] - a[0]) * t) / l, z = a[2] + ((b[2] - a[2]) * t) / l, wide = Math.abs(b[0] - a[0]) > 0.1 ? [0.04, 0.2] : [0.2, 0.04];
        p.box('pipes', 'timber', [x - wide[0]!, -0.1, z - wide[1]! + 0.06], [x + wide[0]!, a[1] - 0.05, z + wide[1]! + 0.06]);
      }
    }
  };
  run([[17.6, 0.34, 11.9], [17.6, 0.34, 6.4], [17.6, 0.34, 5.2]]);
  p.solid([17.42, -0.1, 5], [17.88, 0.42, 11.9]);

  // ---- flues, vents and aerials on the roofs
  const flue = (x: number, z: number, y: number, h: number, r = 0.09) => {
    p.tube('roofs', 'galvanised', [x, y, z], [x, y + h, z], r, r, 10);
    p.turned('roofs', 'galvanised', x, z, [[r * 2.1, y + h + 0.04], [r * 2.1, y + h + 0.07], [0.01, y + h + 0.2]], 10);
    p.tube('roofs', 'dark', [x, y + h - 0.02, z], [x, y + h + 0.06, z], r * 0.7, r * 0.7, 8);
  };
  flue(-18.2, 3.6, 3.2, 1.3); flue(-16.4, 4.3, 3.2, 0.9, 0.07); flue(-3.9, 1.6, 3.2, 1.2); flue(11, -5.8, 3.2, 0.9); flue(15.8, 2.6, 3.2, 1.1);
  flue(13, 14, 3.3, 1.5, 0.12); flue(12.2, 14, 3.3, 1.2, 0.08); flue(-21.5, 17.6, 4, 1.1); flue(-2.4, 16.8, 3.2, 1);
  for (const [x, z, y, h] of [[21, 3, 3.2, 3.6], [22.4, 2.2, 3.2, 2.4], [15.2, -18.3, 3.2, 3.2], [-9.4, -3, 3.2, 2.6]] as const) {
    p.tube('roofs', 'galvanised', [x, y, z], [x, y + h, z], 0.02, 0.012, 6);
    p.tube('roofs', 'galvanised', [x - 0.4, y + h * 0.7, z], [x + 0.4, y + h * 0.7, z], 0.01, 0.01, 4);
  }
  // Wind cups and a vane over the weather hut.
  p.tube('roofs', 'galvanised', [17.6, 3.2, -16.6], [17.6, 5.6, -16.6], 0.03, 0.02, 6);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094, x = 17.6 + 0.3 * Math.cos(a), z = -16.6 + 0.3 * Math.sin(a);
    p.tube('roofs', 'dark', [17.6, 5.62, -16.6], [x, 5.62, z], 0.008, 0.008, 4);
    p.turned('roofs', 'dark', x, z, [[0.01, 5.54], [0.06, 5.58], [0.075, 5.65]], 8);
  }
  // A dish on the science block.
  p.tube('roofs', 'galvanised', [19.4, 3.2, -1], [19.4, 4.3, -1], 0.06, 0.06, 8);
  p.sheet(p.mesh('roofs', 'radome'), 20, 6, (i, j) => {
    const a = ((i % 20) / 20) * Math.PI * 2, r = (j / 6) * 0.95, d = 0.32 * (r / 0.95) ** 2, cx = Math.cos(a) * r, cy = Math.sin(a) * r, tilt = 0.55;
    return [19.4 + cx, 4.65 + cy * Math.cos(tilt) + d * Math.sin(tilt), -1.1 + cy * Math.sin(tilt) - d * Math.cos(tilt) - 0.05];
  }, { wrap: true, flip: true });
  p.sheet(p.mesh('roofs', 'radome'), 20, 6, (i, j) => {
    const a = ((i % 20) / 20) * Math.PI * 2, r = (j / 6) * 0.95, d = 0.32 * (r / 0.95) ** 2, cx = Math.cos(a) * r, cy = Math.sin(a) * r, tilt = 0.55;
    return [19.4 + cx, 4.65 + cy * Math.cos(tilt) + d * Math.sin(tilt), -1.07 + cy * Math.sin(tilt) - d * Math.cos(tilt) - 0.05];
  }, { wrap: true });

  // ---- a signpost to everywhere, in the south yard
  const sx = 7.4, sz = 8.2, sy = snowAt(sx, sz);
  p.box('poles', 'timber', [sx - 0.06, sy - 0.2, sz - 0.06], [sx + 0.06, sy + 3, sz + 0.06], true);
  p.solid([sx - 0.07, sy - 0.2, sz - 0.07], [sx + 0.07, sy + 3, sz + 0.07]);
  ([['orange', 2.75, 1, 0.9], ['trim', 2.5, -1, 1], ['clad_blue', 2.25, 1, 0.75], ['timber', 2.0, -1, 0.8], ['trim', 1.75, 1, 1.05]] as [SurfaceId, number, number, number][]).forEach(([s, y, d, l], i) => {
    const z = sz + (i % 2 ? 0.075 : -0.095);
    p.box('poles', s, [d > 0 ? sx - 0.15 : sx - l, sy + y, z], [d > 0 ? sx + l : sx + 0.15, sy + y + 0.17, z + 0.025]);
    // The board ends in a point.
    const e = d > 0 ? sx + l : sx - l;
    p.box('poles', s, [Math.min(e, e + d * 0.06), sy + y + 0.04, z], [Math.max(e, e + d * 0.06), sy + y + 0.13, z + 0.025]);
  });

  // ---- a rope from hut to hut, to hold on to in a white-out
  const rope = (pts: [number, number][]) => {
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]!, y = snowAt(x, z);
      p.tube('poles', 'orange', [x, y - 0.2, z], [x, y + 1.25, z], 0.022, 0.018, 6);
      if (!i) continue;
      const [ax, az] = pts[i - 1]!, ay = snowAt(ax, az), seg = 5;
      const at = (t: number): V3 => [ax + (x - ax) * t, ay + (y - ay) * t + 1.15 - 0.22 * 4 * t * (1 - t), az + (z - az) * t];
      for (let k = 0; k < seg; k++) p.tube('poles', 'rubber_black', at(k / seg), at((k + 1) / seg), 0.011, 0.011, 4);
    }
  };
  rope([[-4.6, 11.4], [-7, 11.6], [-8.4, 13.4]]);
  rope([[2.6, -9], [6.4, -10.2], [9.6, -12.4], [12, -14.6]]);
  rope([[19.4, 10.4], [21.6, 7.8], [24.8, 6.4]]);
}

/** Lights, heaters, trays and the like inside. */
function indoors(p: Plan): void {
  p.strip('corridor', -15.4, -0.35, true, 6);
  p.strip('corridor', -9.8, -0.35, true, 6);
  p.strip('corridor', -3.4, -0.35, true, 6);
  p.strip('bunk_a', -18, -3.1, true, 5);
  p.strip('bunk_b', -12.3, -3.1, true, 5);
  p.strip('bunk_c', -6.6, -3.1, true, 5);
  p.strip('boots', -0.9, -3.1, true, 6);
  p.strip('galley', -17.6, 2.9, true, 9, 10, true);
  p.strip('mess', -12, 2.9, true, 8);
  p.strip('mess', -8, 2.9, true, 8);
  p.strip('lounge', -3.2, 2.9, true, 7);
  p.strip('lounge', 0.8, 2.9, true, 7);
  p.strip('walkway', 6, -0.35, true, 4, 8);
  p.strip('lab', 11.4, 1, false, 10, 10, true);
  p.strip('lab', 14.9, 1, false, 10, 10, true);
  p.strip('radio', 20.4, 2.9, true, 6);
  p.strip('office', 20.4, -1, true, 7, 9, true);
  p.strip('cores', 12.3, -5.4, true, 7, 9, true);
  p.strip('library', 19.6, -5.4, true, 8);
  p.strip('tools', -20.7, 15.2, false, 7);
  p.strip('garage', -16, 15.2, false, 12, 12, true);
  p.strip('garage', -11.8, 15.2, false, 12, 12, true);
  p.strip('medical', 0, 15, true, 10, 9, true);
  p.strip('plant', 13.5, 14.5, true, 8);
  p.strip('weather', 16, -16.9, true, 8);
  // Boards with charts and notes, and rails to hang the coats on.
  const notes = (id: string, side: Side, at: number, width: number, seed: number) => {
    const c = p.get(id), y = c.min[1], rnd = dice(seed);
    const put = (s: SurfaceId, a0: number, a1: number, d: number, ya: number, yb: number) => { const b = p.onSide(c, side, a0, a1, -d, 0, y + ya, y + yb); p.box(c.hut.id, s, b.min, b.max); };
    put('timber', at - width / 2 - 0.03, at + width / 2 + 0.03, 0.018, 1.17, 2.03);
    put('ply_pale', at - width / 2, at + width / 2, 0.022, 1.2, 2);
    for (let a = at - width / 2 + 0.06; a < at + width / 2 - 0.2;) {
      const w = 0.15 + rnd() * 0.2;
      for (let h = 1.92; h > 1.45;) { const t = 0.18 + rnd() * 0.18; if (a + w < at + width / 2 - 0.03 && h - t > 1.22 && rnd() < 0.85) put((['trim', 'enamel', 'clad_cream', 'trim'] as SurfaceId[])[Math.floor(rnd() * 4)]!, a, a + w, 0.024 + rnd() * 0.001, h - t, h); h -= t + 0.05; }
      a += w + 0.05;
    }
  };
  notes('corridor', 's', -11, 1.6, 3); notes('radio', 'n', 20.4, 1.1, 8); notes('weather', 's', 14.6, 1.6, 12); notes('office', 'n', 21.6, 1.8, 21); notes('mess', 'n', -13.2, 1.2, 33); notes('medical', 's', -1.9, 1.2, 5);
  for (const [s, a0, a1] of [['e', -4.6, -1.5], ['s', 0.5, 2.6]] as const) {
    const c = p.get('boots'), b = p.onSide(c, s, a0, a1, -0.03, 0, 2.02, 2.14);
    p.box('living', 'timber', b.min, b.max);
    for (let a = a0 + 0.15; a < a1; a += 0.25) { const q = p.onSide(c, s, a, a, -0.03, -0.03, 2.08, 2.08).min, e = p.onSide(c, s, a, a, -0.12, -0.12, 2.1, 2.1).min; p.tube('living', 'steel', q, e, 0.008, 0.008, 5); }
  }
  // Rugs, too thin to trip over.
  p.box('living', 'rug', [-4.7, 0.3, 2.45], [-1.6, 0.31, 4.5]);
  p.box('science', 'rug', [20, 0.3, -6.9], [23, 0.31, -4.5]);
  // The day tank that feeds the generators, on its cradles.
  p.tube('power', 'enamel', [14.2, 1.35, 16.55], [16.2, 1.35, 16.55], 0.52, 0.52, 24);
  for (const x of [14.55, 15.85]) p.box('power', 'dark', [x - 0.05, 0.3, 16.1], [x + 0.05, 1.1, 17]);
  p.tube('power', 'galvanised', [15.2, 1.85, 16.55], [15.2, 2.7, 17.1], 0.03, 0.03, 8);
  p.solid([14.2, 0.3, 16.05], [16.2, 1.85, 17.05]);
  p.get('plant').blocked.push({ min: [14.2, 0.3, 16.05], max: [16.2, 1.9, 17.1] });
  for (const [id, s, at, w] of [
    ['bunk_a', 'n', -17.8, 1], ['bunk_b', 'n', -12.3, 1], ['bunk_c', 'n', -6.6, 1], ['mess', 's', -7, 1.4], ['lounge', 's', -3.6, 1.4], ['lounge', 's', 0.8, 1.4],
    ['radio', 's', 21.8, 1.2], ['library', 'n', 21.4, 1.4], ['medical', 'w', 13.8, 1], ['weather', 'n', 17.2, 1.2], ['corridor', 'n', -9.4, 1.2], ['corridor', 's', -3.6, 1.2],
  ] as const) p.heater(id, s, at, w);
  p.tray('corridor', true, 0.3, -20.6, 2.6);
  p.tray('walkway', true, 0.4, 3.1, 8.9);
  p.tray('lab', false, 16.7, -2.8, 4.6);
  p.tray('radio', true, 1.3, 17.3, 23.6);
  p.tray('garage', true, 19, -18.3, -9.4);
  p.pipe('living', 'copper', [[-20.6, 2.72, 5.12], [-14.6, 2.72, 5.12]], 0.02, 6);
  p.pipe('power', 'galvanised', [[10.4, 2.7, 17.1], [16.6, 2.7, 17.1], [16.6, 0.35, 17.1]], 0.05, 8);
  p.pipe('workshop', 'galvanised', [[-22.6, 3.3, 11.45], [-9.4, 3.3, 11.45]], 0.05, 8);
}

/** Boxes that stand for the open yards, so the snow is lit by the sky and not by a room. */
const YARDS: [string, string, [number, number], [number, number]][] = [
  ['yard_n', 'North yard', [-28, 8.5], [-10.4, -5.1]], ['yard_nw', 'Far north yard', [-28, 12.9], [-22, -13.1]], ['yard_ne', 'North-east yard', [10.5, 28], [-12, -8.1]],
  ['yard_e', 'East yard', [24.1, 28], [-8, 5]], ['yard_w', 'West yard', [-28, -23.4], [-5, 5.4]], ['yard_s', 'South yard', [-28, 8], [5.6, 10.9]], ['yard_se', 'South-east yard', [10, 28], [5.1, 11.4]],
  ['yard_sw', 'Workshop yard', [-8.9, -3.6], [12.4, 22]], ['yard_m', 'Middle yard', [3.6, 9.9], [12.4, 22]], ['yard_fuel', 'Mast yard', [17.1, 28], [13, 22]],
];

export function planStation(): Station {
  const p = new Plan();
  huts(p);
  shutter(p);
  containers(p);
  ground(p);
  outdoors(p);
  indoors(p);

  // Hunters land in the south yard; props begin all over the station.
  for (const z of [8, 9.6]) for (const x of [0, 1.6, 3.2, 4.8]) p.spawn('hunters', 'yard_s', x, z, 0);
  for (const [room, x, z, yaw] of [
    ['bunk_a', -18, -2.7, 0], ['bunk_c', -6.6, -2.7, 0], ['boots', -2.2, -2.5, -1.57], ['galley', -17.6, 2.2, 3.14], ['mess', -10, 2.2, 3.14], ['lounge', 0, 2, 3.14],
    ['walkway', 6, -0.35, 1.57], ['lab', 11.4, 3.2, 0], ['office', 20, -0.6, 1.57], ['library', 19.2, -5, 0], ['cores', 11.6, -5.2, 0], ['tools', -20.7, 13.4, 3.14],
    ['garage', -11, 15.4, 1.57], ['medical', 0.4, 14.8, 3.14], ['plant', 12.4, 13.4, 3.14], ['weather', 16.4, -16.6, 3.14],
  ] as const) p.spawn('props', room, x, z, yaw);

  const s = p.s;
  for (const c of p.cells) s.rooms.push({ id: c.id, kind: c.kind, name: c.name, min: c.min, max: c.max, openings: SIDES.flatMap((d) => c.holes[d]), blocked: c.blocked });
  for (const k of CONTAINERS) s.rooms.push({ id: k.id, kind: 'container', name: k.name, min: [k.x[0], 0.14, k.z[0] + 0.06], max: [k.x[1], 2.52, k.z[1] - 0.06], openings: [], blocked: [] });
  for (const [id, name, x, z] of YARDS) s.rooms.push({ id, kind: 'yard', name, min: [x[0], -0.5, z[0]], max: [x[1], 5.5, z[1]], openings: [], blocked: [] });
  s.lamps.sort((a, b) => b.candela - a.candela);
  s.extras = {
    tagline: 'Nobody goes outside alone.',
    description: 'An Antarctic research station in a blizzard: bunk rooms, a mess and laboratories, with a garage, a sick bay and stores that can only be reached through the snow.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 300,
    look: {
      style: 'realistic',
      exposure: 1.05,
      skyTop: '#5f6f83', skyHorizon: '#74859a', fog: '#718297', fogNear: 2, fogFar: 44,
      sunColor: '#bcd2f0', sunIntensity: 0.6, sunDir: [-0.5, 0.7, 0.35],
      ambientSky: '#a9bdd6', ambientGround: '#8796a8', ambientIntensity: 1.3,
    },
    weather: { kind: 'snow', amount: 0.85, wind: [12, -7] },
    // For the renderer: one box per room or yard, to light each by its own reflections. The porches share their neighbours'.
    rooms: s.rooms.filter((r) => !r.id.startsWith('porch')).map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return s;
}

/** Puts the station into a Builder. `material` gives the material for each surface. */
export function buildStation(b: Builder, s: Station, material: (id: SurfaceId) => Material): void {
  const doc = b.doc, buffer = doc.getRoot().listBuffers()[0]!;
  for (const x of s.boxes) b.slab(x.group, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn);
  const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', a: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  for (const m of s.meshes) {
    const name = `${m.group}_${m.surface}_shapes`;
    const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(m.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(m.nor)))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(m.uv))).setIndices(acc('SCALAR', new Uint32Array(m.idx))).setMaterial(material(m.surface));
    if (m.colour) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(m.colour)));
    b.scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  for (const a of s.solids) b.col('Station', a.min, a.max);
  const tri = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array(s.solidTriangles))).setIndices(acc('SCALAR', new Uint32Array(s.solidTriangles.length / 3).map((_, i) => i)));
  b.scene.addChild(doc.createNode('COL_Snow').setMesh(doc.createMesh('COL_Snow').addPrimitive(tri)));
  for (const l of s.lamps) b.lamp(l.name, l.pos, l.color, l.candela, l.range);
  for (const a of s.spawns.props) b.spawn('PROP', a.pos, a.yaw);
  for (const a of s.spawns.hunters) b.spawn('HUNTER', a.pos, a.yaw);
  b.scene.setExtras({ ...s.extras, lamps: s.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })) });
}

/** Flat-coloured materials, for building the station without its scans. */
export function flatMaterials(b: Builder): (id: SurfaceId) => Material {
  return (id) => finishMaterial(b.plain(id, SURFACES[id].flat, id === 'glass' ? { alpha: 0.18, roughness: 0.05 } : { roughness: SURFACES[id].roughness ?? 0.9 }), id);
}

export function finishMaterial(m: Material, id: SurfaceId): Material {
  const s = SURFACES[id];
  if (s.glow) m.setEmissiveFactor(s.glow);
  if (s.metal !== undefined) m.setMetallicFactor(s.metal);
  return m;
}
