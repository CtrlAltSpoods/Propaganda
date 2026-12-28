/**
 * The Grand Hotel's building, as plain numbers: rooms, walls, floors, stairs,
 * solid shapes, lamps and starting places. Nothing here reads a file, so the
 * tests can build the hotel without any downloaded scan.
 *
 * `planHotel()` lays it out, `buildHotel()` puts the plan into a Builder, and
 * the furnishing part works from `Hotel.rooms`.
 *
 * Directions: north is -Z, east is +X. Every room is a box with 0.3 m between
 * it and its neighbours; each room draws its own half of that wall.
 */
import type { Material } from '@gltf-transform/core';
import type { Builder } from './kit.ts';

export type V3 = [number, number, number];
export type Side = 'n' | 's' | 'e' | 'w';
export type RoomKind = 'lobby' | 'lounge' | 'dining' | 'bar' | 'kitchen' | 'corridor' | 'bedroom' | 'landing' | 'store';
export interface Area { min: V3; max: V3 }

export interface Opening {
  /** n is -Z, s is +Z, e is +X, w is -X. */
  wall: Side;
  /** World x (for n and s) or z (for e and w) of the two edges of the hole in the wall. */
  from: number;
  to: number;
  kind: 'door' | 'window';
  /** Height of the bottom of a window above the room's floor. */
  sill?: number;
  /** Height of the top of the hole above the room's floor. */
  head: number;
  /** For a door: the room on the other side. The front door leads nowhere. */
  leadsTo?: string;
}

/** One room, as the furnishing part needs it. */
export interface Room extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  /** 0 is the ground floor, 1 the upper floor. The lobby and the stairwells stand on 0 and reach the roof. */
  floor: 0 | 1;
  /** `min` and `max` are the clear inside: wall faces, floor top, ceiling underside. */
  openings: Opening[];
  /** Built-in counters, 1.1 m high: keep clear of them, or set things on top. */
  counters: Area[];
  /** Stairs, pillars and starting places: put nothing here. */
  blocked: Area[];
}

export interface Doorway {
  a: string;
  b: string;
  /** Middle of the doorway at floor height. */
  pos: V3;
  /** Clear width and height inside the frame. */
  width: number;
  height: number;
}

export type SurfaceId =
  | 'parquet' | 'tiles' | 'carpet' | 'wood' | 'plaster' | 'ceiling' | 'stone' | 'paving'
  | 'paper_cream' | 'paper_green' | 'paper_red' | 'paper_blue' | 'paper_gold' | 'glass'
  | 'book_red' | 'book_green' | 'book_blue' | 'book_tan';

/** Which scan each surface is, how it is tinted, and a flat colour to stand in for it. */
export const SURFACES: Record<SurfaceId, { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }> = {
  parquet: { scan: 'herringbone_parquet', tint: [0.78, 0.68, 0.6], tile: 1.6, flat: [0.36, 0.22, 0.12] },
  tiles: { scan: 'marble_tiles', tint: [1, 0.97, 0.92], tile: 6, flat: [0.7, 0.67, 0.6] },
  carpet: { scan: 'floral_jacquard', tint: [1, 0.5, 0.45], tile: 1.5, flat: [0.45, 0.16, 0.14] },
  wood: { scan: 'dark_wood', tint: [0.52, 0.42, 0.36], tile: 1.2, flat: [0.2, 0.11, 0.06] },
  plaster: { scan: 'painted_plaster_wall', tint: [0.93, 0.89, 0.8], tile: 2.4, flat: [0.8, 0.76, 0.66] },
  ceiling: { scan: 'painted_plaster_wall', tint: [1, 0.99, 0.96], tile: 2.4, flat: [0.9, 0.89, 0.85] },
  stone: { scan: 'large_sandstone_blocks', tint: [1, 0.97, 0.9], tile: 2.5, flat: [0.62, 0.55, 0.42] },
  paving: { scan: 'large_sandstone_blocks', tint: [0.55, 0.53, 0.5], tile: 3, flat: [0.33, 0.31, 0.28] },
  paper_cream: { scan: 'beige_wall_001', tint: [1, 0.97, 0.9], tile: 2, flat: [0.8, 0.74, 0.62] },
  paper_green: { scan: 'beige_wall_001', tint: [0.62, 0.78, 0.66], tile: 2, flat: [0.45, 0.56, 0.45] },
  paper_red: { scan: 'beige_wall_001', tint: [0.86, 0.5, 0.46], tile: 2, flat: [0.62, 0.3, 0.26] },
  paper_blue: { scan: 'beige_wall_001', tint: [0.66, 0.76, 0.88], tile: 2, flat: [0.47, 0.55, 0.66] },
  paper_gold: { scan: 'beige_wall_001', tint: [1, 0.84, 0.56], tile: 2, flat: [0.76, 0.6, 0.34] },
  glass: { scan: '', tint: [0.82, 0.9, 0.95], tile: 1, flat: [0.82, 0.9, 0.95], roughness: 0.05 },
  // Rows of books are too small to need a picture.
  book_red: { scan: '', tint: [0.3, 0.07, 0.06], tile: 1, flat: [0.3, 0.07, 0.06], roughness: 0.7 },
  book_green: { scan: '', tint: [0.08, 0.17, 0.11], tile: 1, flat: [0.08, 0.17, 0.11], roughness: 0.7 },
  book_blue: { scan: '', tint: [0.07, 0.1, 0.2], tile: 1, flat: [0.07, 0.1, 0.2], roughness: 0.7 },
  book_tan: { scan: '', tint: [0.3, 0.22, 0.13], tile: 1, flat: [0.3, 0.22, 0.13], roughness: 0.8 },
};

export interface PlanBox extends Area { group: string; surface: SurfaceId; turn?: boolean }
export interface PlanWedge { group: string; surface: SurfaceId; bottom: V3[]; top: V3[] }
export interface PlanLamp { name: string; room: string; pos: V3; color: V3; candela: number; range: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }

export interface Hotel {
  rooms: Room[];
  doorways: Doorway[];
  /** Every flight of stairs: how far it climbs and over what distance. */
  flights: { name: string; rise: number; run: number }[];
  boxes: PlanBox[];
  wedges: PlanWedge[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  /** Brightest first: the game draws only the brightest sixteen. */
  lamps: PlanLamp[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  /** The scene's custom properties: text for the map list, and the look. */
  extras: Record<string, unknown>;
}

// ---- measures
/** Space between two rooms; each draws half of it. */
const T = 0.3, HALF = T / 2;
/** Outside layer of an outside wall. */
const SKIN = 0.25;
const BASE = -0.3, CEIL0 = 3.5, UP = 4, CEIL1 = 7.2, ROOF = 7.5;
const DOOR_W = 1.6, DOOR_H = 2.46, CASING = 0.06;
const DADO = 1;
const RAIL = 1.1;
const RISE = 2 / 12;

interface Hole { from: number; to: number; y0: number; y1: number; kind: 'door' | 'window' | 'entrance'; leadsTo?: string }

interface Cell extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  wall: SurfaceId;
  floorSurface: SurfaceId;
  dado: boolean;
  /** False where the room builds its own floor and ceiling. */
  slabs: boolean;
  holes: Record<Side, Hole[]>;
  counters: Area[];
  blocked: Area[];
}

const SIDES: readonly Side[] = ['n', 's', 'e', 'w'];
const EPS = 1e-6;

class Plan {
  readonly cells: Cell[] = [];
  readonly hotel: Hotel = {
    rooms: [], doorways: [], flights: [], boxes: [], wedges: [], solids: [], solidWedges: [], lamps: [],
    spawns: { props: [], hunters: [] }, extras: {},
  };

  cell(id: string, kind: RoomKind, name: string, x: [number, number], z: [number, number], y: [number, number],
    wall: SurfaceId, floorSurface: SurfaceId, opts: { dado?: boolean; slabs?: boolean } = {}): Cell {
    const c: Cell = {
      id, kind, name, min: [Math.min(...x), y[0], Math.min(...z)], max: [Math.max(...x), y[1], Math.max(...z)],
      wall, floorSurface, dado: opts.dado ?? false, slabs: opts.slabs ?? true,
      holes: { n: [], s: [], e: [], w: [] }, counters: [], blocked: [],
    };
    this.cells.push(c);
    return c;
  }

  get(id: string): Cell {
    const c = this.cells.find((r) => r.id === id);
    if (!c) throw new Error(`No room called ${id}`);
    return c;
  }

  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if (max[0] - min[0] < EPS || max[1] - min[1] < EPS || max[2] - min[2] < EPS) return;
    this.hotel.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if (max[0] - min[0] < EPS || max[1] - min[1] < EPS || max[2] - min[2] < EPS) return;
    this.hotel.solids.push({ min, max });
  }

  /** Corners in any order round the shape; they are turned anticlockwise here. */
  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const p = top[i]!, q = top[(i + 1) % 4]!;
      area += p[0] * q[2] - q[0] * p[2];
    }
    // Seen from above with +Z towards the viewer, anticlockwise has a negative area in x, z.
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, bottom: V3[], top: V3[]): void {
    this.hotel.wedges.push({ group, surface, ...this.turned(bottom, top) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.hotel.solidWedges.push(this.turned(bottom, top));
  }

  /** A box given along a wall: `a` runs along it, `d` is depth outwards from the room's face. */
  onSide(c: Area, side: Side, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number): Area {
    switch (side) {
      case 'n': return { min: [a0, y0, c.min[2] - d1], max: [a1, y1, c.min[2] - d0] };
      case 's': return { min: [a0, y0, c.max[2] + d0], max: [a1, y1, c.max[2] + d1] };
      case 'w': return { min: [c.min[0] - d1, y0, a0], max: [c.min[0] - d0, y1, a1] };
      default: return { min: [c.max[0] + d0, y0, a0], max: [c.max[0] + d1, y1, a1] };
    }
  }

  range(c: Area, side: Side): [number, number] {
    return side === 'n' || side === 's' ? [c.min[0], c.max[0]] : [c.min[2], c.max[2]];
  }

  /** A doorway between two neighbouring rooms, `at` along their shared wall. */
  door(aId: string, bId: string, at: number, width = DOOR_W, height = DOOR_H): void {
    const a = this.get(aId), b = this.get(bId);
    const near = (p: number, q: number) => Math.abs(p - q - T) < 1e-4;
    const side: Side | null = near(b.min[0], a.max[0]) ? 'e' : near(a.min[0], b.max[0]) ? 'w' : near(b.min[2], a.max[2]) ? 's' : near(a.min[2], b.max[2]) ? 'n' : null;
    if (!side) throw new Error(`${aId} and ${bId} do not share a wall`);
    const other: Side = side === 'e' ? 'w' : side === 'w' ? 'e' : side === 's' ? 'n' : 's';
    const y0 = Math.max(a.min[1], b.min[1]);
    const from = round(at - width / 2), to = round(at + width / 2);
    for (const [c, s] of [[a, side], [b, other]] as const) {
      const [r0, r1] = this.range(c, s);
      if (from < r0 + 0.15 || to > r1 - 0.15) throw new Error(`The door between ${aId} and ${bId} does not fit ${c.id}'s wall`);
      if (y0 + height > c.max[1] - 0.2) throw new Error(`The door between ${aId} and ${bId} is too tall for ${c.id}`);
    }
    a.holes[side].push({ from, to, y0, y1: y0 + height, kind: 'door', leadsTo: bId });
    b.holes[other].push({ from, to, y0, y1: y0 + height, kind: 'door', leadsTo: aId });

    // The frame lines the whole thickness of the wall and stands a little proud of both faces.
    const frame = (a0: number, a1: number, ya: number, yb: number) => {
      const f = this.onSide(a, side, a0, a1, -0.03, T + 0.03, ya, yb);
      // The grain runs up the posts and along the head.
      this.box(a.id, 'wood', f.min, f.max, yb - ya > a1 - a0);
    };
    frame(from, from + CASING, y0, y0 + height);
    frame(to - CASING, to, y0, y0 + height);
    frame(from + CASING, to - CASING, y0 + height - CASING, y0 + height);
    // Two leaves stand open into the room, in line with the posts, so the way through stays whole.
    const rank = (c: Cell) => (c.kind === 'lobby' || c.kind === 'corridor' ? 0 : c.kind === 'landing' ? 1 : 2);
    const into = rank(b) >= rank(a) ? b : a;
    if (width === DOOR_W && rank(into) > 0) {
      for (const [a0, a1] of [[from + 0.01, from + 0.05], [to - 0.05, to - 0.01]] as const) {
        const leaf = this.onSide(into, into === a ? side : other, a0, a1, -0.76, -0.03, y0 + 0.01, y0 + height - CASING);
        this.box(into.id, 'wood', leaf.min, leaf.max, true);
        this.solid(leaf.min, leaf.max);
      }
    }
    const mid = this.onSide(a, side, at, at, HALF, HALF, y0, y0);
    this.hotel.doorways.push({ a: aId, b: bId, pos: mid.min, width: width - 2 * CASING, height: height - CASING });
  }

  /** Windows in an outside wall, `sill` and `head` above the room's floor. */
  windows(id: string, side: Side, centres: number[], width: number, sill: number, head: number, y = this.get(id).min[1]): void {
    const c = this.get(id);
    for (const at of centres) c.holes[side].push({ from: round(at - width / 2), to: round(at + width / 2), y0: y + sill, y1: y + head, kind: 'window' });
  }

  /** The stretches of a wall with nothing but the open air behind them. */
  outside(c: Cell, side: Side): [number, number][] {
    const [r0, r1] = this.range(c, side);
    const covered: [number, number][] = [];
    for (const o of this.cells) {
      if (o === c || o.min[1] >= c.max[1] - EPS || o.max[1] <= c.min[1] + EPS) continue;
      const gap = side === 'n' ? c.min[2] - o.max[2] : side === 's' ? o.min[2] - c.max[2] : side === 'w' ? c.min[0] - o.max[0] : o.min[0] - c.max[0];
      if (Math.abs(gap - T) > 1e-4) continue;
      const [o0, o1] = this.range(o, side);
      if (o1 > r0 && o0 < r1) covered.push([Math.max(r0, o0), Math.min(r1, o1)]);
    }
    covered.sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    let at = r0;
    for (const [p, q] of covered) {
      // A gap no wider than a wall is the end of a wall between two neighbours.
      if (p - at > T + 1e-4) out.push([at, p]);
      at = Math.max(at, q);
    }
    if (r1 - at > T + 1e-4) out.push([at, r1]);
    return out;
  }

  /** Cuts a wall into upright strips, and each strip into the pieces between its holes. */
  private pieces(r0: number, r1: number, y0: number, y1: number, holes: Hole[], each: (a0: number, a1: number, ya: number, yb: number) => void): void {
    const cuts = [...new Set([r0, r1, ...holes.flatMap((h) => [h.from, h.to])])].filter((v) => v >= r0 - EPS && v <= r1 + EPS).sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a0 = cuts[i]!, a1 = cuts[i + 1]!;
      if (a1 - a0 < EPS) continue;
      const here = holes.filter((h) => h.from < a1 - EPS && h.to > a0 + EPS).sort((p, q) => p.y0 - q.y0);
      let y = y0;
      for (const h of here) {
        if (h.y0 - y > EPS) each(a0, a1, y, h.y0);
        y = Math.max(y, h.y1);
      }
      if (y1 - y > EPS) each(a0, a1, y, y1);
    }
  }

  /** Walls, floor and ceiling of every room. */
  shell(): void {
    for (const c of this.cells) {
      const [x0, y0, z0] = c.min, [x1, y1, z1] = c.max;
      const top = y1 === CEIL1 ? ROOF : y1 + 0.25, bottom = y0 === 0 ? BASE : y0 - 0.25;
      if (c.slabs) {
        this.box(c.id, c.floorSurface, [x0 - HALF, bottom, z0 - HALF], [x1 + HALF, y0, z1 + HALF]);
        this.solid([x0 - HALF, bottom, z0 - HALF], [x1 + HALF, y0, z1 + HALF]);
        this.box(c.id, 'ceiling', [x0 - HALF, y1, z0 - HALF], [x1 + HALF, top, z1 + HALF]);
        this.solid([x0 - HALF, y1, z0 - HALF], [x1 + HALF, top, z1 + HALF]);
      }
      for (const side of SIDES) {
        const [r0, r1] = this.range(c, side);
        const ns = side === 'n' || side === 's';
        // North and south walls take the corners.
        const w0 = ns ? r0 - HALF : r0, w1 = ns ? r1 + HALF : r1;
        const holes = c.holes[side];
        for (let i = 0; i < holes.length; i++) {
          const h = holes[i]!;
          if (h.from < r0 + 0.1 || h.to > r1 - 0.1) throw new Error(`An opening in ${c.id} runs past the end of its ${side} wall`);
          for (const o of holes.slice(i + 1)) {
            if (o.from < h.to + 0.1 && o.to > h.from - 0.1 && o.y0 < h.y1 + 0.1 && o.y1 > h.y0 - 0.1) throw new Error(`Two openings in ${c.id}'s ${side} wall overlap`);
          }
        }

        // The room's own half of the wall.
        this.pieces(w0, w1, y0, y1, holes, (a0, a1, ya, yb) => {
          const put = (surface: SurfaceId, p: number, q: number) => {
            const b = this.onSide(c, side, a0, a1, 0, HALF, p, q);
            this.box(c.id, surface, b.min, b.max, surface === 'wood');
          };
          const dadoTop = y0 + DADO;
          if (c.dado && ya < dadoTop - EPS) {
            put('wood', ya, Math.min(yb, dadoTop));
            if (yb > dadoTop) put(c.wall, dadoTop, yb);
          } else put(c.wall, ya, yb);
          // Skirting at the floor and a small cornice at the ceiling, inside the room only.
          const t0 = Math.max(a0, r0), t1 = Math.min(a1, r1);
          if (ya === y0 && !c.dado) {
            const s = this.onSide(c, side, t0, t1, -0.025, 0, y0, y0 + 0.14);
            this.box(c.id, 'wood', s.min, s.max);
          }
          if (c.dado && ya === y0) {
            const s = this.onSide(c, side, t0, t1, -0.035, 0, y0 + DADO - 0.07, y0 + DADO);
            this.box(c.id, 'wood', s.min, s.max);
          }
          if (yb === y1) {
            const s = this.onSide(c, side, t0, t1, -0.07, 0, y1 - 0.09, y1);
            this.box(c.id, 'ceiling', s.min, s.max);
          }
        });
        // Solid: windows count as wall, and a doorway is as narrow as its frame.
        const doors = holes.filter((h) => h.kind === 'door').map((h) => ({ ...h, from: h.from + CASING, to: h.to - CASING, y1: h.y1 - CASING }));
        this.pieces(w0, w1, y0, y1, doors, (a0, a1, ya, yb) => {
          const b = this.onSide(c, side, a0, a1, 0, HALF, ya, yb);
          this.solid(b.min, b.max);
        });

        // The outside layer, where there is no neighbour.
        const open = this.outside(c, side);
        const glazed = holes.filter((h) => h.kind !== 'door');
        for (const h of glazed) {
          if (!open.some(([p, q]) => h.from > p + 0.05 && h.to < q - 0.05)) throw new Error(`A window in ${c.id}'s ${side} wall has a room behind it`);
        }
        for (const [p, q] of open) {
          const corner = (end: number, first: boolean): number => {
            if (Math.abs(end - (first ? r0 : r1)) > EPS) {
              // An inside corner: the neighbour's own wall stands here, so stop short of its room.
              // Ending level with the room's face would show as a strip of stone in its corner.
              const back: Side = ns ? (first ? 'e' : 'w') : (first ? 's' : 'n');
              let skin = false;
              for (const o of this.cells) {
                if (o === c || o.min[1] >= c.max[1] - EPS || o.max[1] <= c.min[1] + EPS) continue;
                const [o0, o1] = this.range(o, side);
                if (Math.abs((first ? o1 : o0) - end) > EPS) continue;
                const gap = side === 'n' ? c.min[2] - o.max[2] : side === 's' ? o.min[2] - c.max[2] : side === 'w' ? c.min[0] - o.max[0] : o.min[0] - c.max[0];
                if (Math.abs(gap - T) > 1e-4) continue;
                const [b0, b1] = this.range(o, back);
                const near = side === 'n' || side === 'w' ? b1 : b0;
                skin ||= this.outside(o, back).some(([u, v]) => Math.abs((side === 'n' || side === 'w' ? v : u) - near) < EPS);
              }
              const inset = HALF + (skin ? SKIN : 0);
              return first ? end + inset : end - inset;
            }
            // At a corner of the building the north and south layers reach round it.
            const turn: Side = ns ? (first ? 'w' : 'e') : (first ? 'n' : 's');
            const [t0, t1] = this.range(c, turn);
            const far = side === 'n' || side === 'w' ? t0 : t1;
            const convex = this.outside(c, turn).some(([u, v]) => Math.abs((side === 'n' || side === 'w' ? u : v) - far) < EPS);
            const reach = HALF + (ns && convex ? SKIN : 0);
            return first ? end - reach : end + reach;
          };
          const s0 = corner(p, true), s1 = corner(q, false);
          this.pieces(s0, s1, bottom, top, glazed, (a0, a1, ya, yb) => {
            const b = this.onSide(c, side, a0, a1, HALF, HALF + SKIN, ya, yb);
            this.box('outside', 'stone', b.min, b.max);
          });
          const b = this.onSide(c, side, s0, s1, HALF, HALF + SKIN, bottom, top);
          this.solid(b.min, b.max);
        }
        for (const h of glazed) this.glazing(c, side, h);
      }
    }
  }

  /** Frame, bars, glass and sill of one window, or the closed front doors. */
  private glazing(c: Cell, side: Side, h: Hole): void {
    const put = (surface: SurfaceId, a0: number, a1: number, d0: number, d1: number, ya: number, yb: number) => {
      const b = this.onSide(c, side, a0, a1, d0, d1, ya, yb);
      this.box(surface === 'glass' ? 'glass' : c.id, surface, b.min, b.max, yb - ya > a1 - a0);
    };
    // The frame sits against the room's half of the wall, so none of the stone shows indoors.
    const F = 0.07, d0 = HALF, d1 = HALF + 0.08;
    let y0 = h.y0;
    if (h.kind === 'entrance') {
      // Two leaves with a solid panel below and glass above, a rail between them.
      put('wood', h.from, h.to, d0 - 0.02, d1 + 0.02, y0, y0 + 0.95);
      put('wood', h.from + 0.25, (h.from + h.to) / 2 - 0.2, d0 - 0.035, d0 - 0.02, y0 + 0.15, y0 + 0.8);
      put('wood', (h.from + h.to) / 2 + 0.2, h.to - 0.25, d0 - 0.035, d0 - 0.02, y0 + 0.15, y0 + 0.8);
      y0 += 0.95;
    } else {
      put('wood', h.from - 0.05, h.to + 0.05, -0.06, d0, y0 - 0.04, y0);
    }
    put('wood', h.from, h.from + F, d0, d1, y0, h.y1);
    put('wood', h.to - F, h.to, d0, d1, y0, h.y1);
    put('wood', h.from + F, h.to - F, d0, d1, h.y1 - F, h.y1);
    put('wood', h.from + F, h.to - F, d0, d1, y0, y0 + F);
    const mid = (h.from + h.to) / 2;
    if (h.to - h.from > 1.1) put('wood', mid - 0.025, mid + 0.025, d0 + 0.01, d1 - 0.01, y0 + F, h.y1 - F);
    if (h.y1 - y0 > 1.5) {
      const bar = y0 + (h.y1 - y0) * 0.64;
      put('wood', h.from + F, h.to - F, d0 + 0.01, d1 - 0.01, bar - 0.025, bar + 0.025);
    }
    put('glass', h.from + F, h.to - F, d0 + 0.035, d0 + 0.045, y0 + F, h.y1 - F);
  }

  /**
   * A flight of stairs climbing from `from` to `to` along `axis`, between
   * `s0` and `s1` across it. People walk a smooth ramp through the middle of
   * the steps. A solid flight is filled down to `lo`; an open one can be
   * walked under.
   */
  flight(group: string, name: string, axis: 'x' | 'z', from: number, to: number, s0: number, s1: number, lo: number, hi: number, solid: boolean): void {
    const n = Math.round((hi - lo) / RISE), rise = (hi - lo) / n, run = Math.abs(to - from), going = run / n, dir = Math.sign(to - from);
    const at = (along: number, across: number, y: number): V3 => (axis === 'x' ? [along, y, across] : [across, y, along]);
    const boxOf = (a0: number, a1: number, c0: number, c1: number, y0: number, y1: number): Area => {
      const p = at(a0, c0, y0), q = at(a1, c1, y1);
      return { min: [Math.min(p[0], q[0]), y0, Math.min(p[2], q[2])], max: [Math.max(p[0], q[0]), y1, Math.max(p[2], q[2])] };
    };
    const quad = (a0: number, a1: number, y0: number, y1: number): V3[] => [at(a0, s0, y0), at(a0, s1, y0), at(a1, s1, y1), at(a1, s0, y1)];
    this.hotel.flights.push({ name, rise: hi - lo, run });
    for (let i = 1; i <= n; i++) {
      const a0 = from + dir * (i - 1) * going, a1 = from + dir * i * going, y = lo + i * rise;
      const step = boxOf(a0, a1, s0, s1, solid ? lo : y - rise - 0.03, y);
      this.box(group, 'wood', step.min, step.max);
      // A runner up the middle, turned down over the front of each step.
      const inset = Math.min(0.4, (s1 - s0) * 0.2);
      const tread = boxOf(a0 - dir * 0.012, a1, s0 + inset, s1 - inset, y, y + 0.012);
      this.box(group, 'carpet', tread.min, tread.max);
      const riser = boxOf(a0 - dir * 0.012, a0, s0 + inset, s1 - inset, y - rise, y);
      this.box(group, 'carpet', riser.min, riser.max);
    }
    if (!solid) this.wedge(group, 'ceiling', quad(from, to, lo - rise - 0.18, hi - rise - 0.18), quad(from, to, lo - rise, hi - rise));
    // The ramp starts half a step early and ends half a step early, level with the top.
    const r0 = from - (dir * going) / 2, r1 = to - (dir * going) / 2;
    this.solidWedge(solid ? quad(r0, r1, lo, lo) : quad(r0, r1, lo - 0.45, hi - 0.45), quad(r0, r1, lo, hi));
    const level = boxOf(r1, to, s0, s1, solid ? lo : hi - 0.45, hi);
    this.solid(level.min, level.max);
  }

  /** A balustrade along x or z, from one point to another, sloping if their heights differ. */
  rail(group: string, p: V3, q: V3): void {
    const alongX = Math.abs(q[0] - p[0]) > Math.abs(q[2] - p[2]);
    const length = alongX ? Math.abs(q[0] - p[0]) : Math.abs(q[2] - p[2]);
    const W = 0.05;
    const point = (t: number, across: number, up: number): V3 => {
      const x = p[0] + (q[0] - p[0]) * t, z = p[2] + (q[2] - p[2]) * t, y = p[1] + (q[1] - p[1]) * t + up;
      return alongX ? [x, y, z + across] : [x + across, y, z];
    };
    const strip = (across: number, y0: number, y1: number): [V3[], V3[]] => [
      [point(0, -across, y0), point(0, across, y0), point(1, across, y0), point(1, -across, y0)],
      [point(0, -across, y1), point(0, across, y1), point(1, across, y1), point(1, -across, y1)],
    ];
    this.wedge(group, 'wood', ...strip(W, RAIL - 0.07, RAIL));
    this.wedge(group, 'wood', ...strip(W * 0.7, 0.02, 0.07));
    this.solidWedge(...strip(W, -0.05, RAIL));
    const count = Math.max(1, Math.round(length / 0.16));
    for (let i = 0; i <= count; i++) {
      const t = i / count, post = i === 0 || i === count;
      const half = post ? 0.06 : 0.018;
      const c = point(t, 0, 0);
      this.box(group, 'wood', [c[0] - half, c[1] - (post ? 0.05 : 0), c[2] - half], [c[0] + half, c[1] + (post ? RAIL + 0.08 : RAIL - 0.06), c[2] + half], true);
    }
  }

  /** A counter to stand behind: wooden front, stone top. */
  counter(c: Cell, x: [number, number], z: [number, number], height = 1.1, body: SurfaceId = 'wood'): void {
    const y = c.min[1], top = y + height;
    this.box(c.id, body, [x[0], y + (body === 'wood' ? 0 : 0.1), z[0]], [x[1], top - 0.05, z[1]], body === 'wood');
    if (body !== 'wood') this.box(c.id, 'wood', [x[0] + 0.04, y, z[0] + 0.04], [x[1] - 0.04, y + 0.1, z[1] - 0.04]);
    this.box(c.id, 'tiles', [x[0] - 0.03, top - 0.05, z[0] - 0.03], [x[1] + 0.03, top, z[1] + 0.03]);
    this.solid([x[0], y, z[0]], [x[1], top, z[1]]);
    c.counters.push({ min: [x[0], y, z[0]], max: [x[1], top, z[1]] });
  }

  block(c: Cell, x: [number, number], z: [number, number]): void {
    c.blocked.push({ min: [Math.min(...x), c.min[1], Math.min(...z)], max: [Math.max(...x), c.max[1], Math.max(...z)] });
  }

  lamp(room: string, pos: V3, candela: number, range: number, color: V3 = [1, 0.84, 0.62]): void {
    const n = this.hotel.lamps.filter((l) => l.room === room).length;
    this.hotel.lamps.push({ name: `Lamp_${room}${n ? `_${n + 1}` : ''}`, room, pos, color, candela, range });
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number): void {
    const c = this.get(room);
    this.hotel.spawns[kind].push({ pos: [x, c.min[1] + 0.05, z], yaw, room });
    this.block(c, [x - 0.6, x + 0.6], [z - 0.6, z + 0.6]);
  }
}

/** One wing: `m` is 1 for the east wing and -1 for the west, which is its mirror image. */
function wing(p: Plan, m: 1 | -1): void {
  const w = m === 1 ? 'e' : 'w';
  const X = (a: number, b: number): [number, number] => [Math.min(m * a, m * b), Math.max(m * a, m * b)];
  const outer: Side = m === 1 ? 'e' : 'w';
  const north = m === 1 ? 'bar' : 'kitchen', south = m === 1 ? 'lounge' : 'dining';

  // ---- ground floor
  p.cell(`${w}_corridor0`, 'corridor', `${m === 1 ? 'East' : 'West'} corridor`, X(7.3, 23.3), [-1.2, 1.2], [0, CEIL0], 'paper_cream', 'carpet', { dado: true });
  if (m === 1) {
    p.cell('bar', 'bar', 'Bar', X(7.3, 19.3), [-8.5, -1.5], [0, CEIL0], 'paper_red', 'parquet', { dado: true });
    p.cell('lounge', 'lounge', 'Lounge', X(7.3, 23.3), [1.5, 8.5], [0, CEIL0], 'paper_green', 'parquet');
  } else {
    p.cell('kitchen', 'kitchen', 'Kitchen', X(7.3, 19.3), [-8.5, -1.5], [0, CEIL0], 'plaster', 'tiles');
    p.cell('dining', 'dining', 'Dining room', X(7.3, 23.3), [1.5, 8.5], [0, CEIL0], 'paper_gold', 'parquet', { dado: true });
  }
  const stairs = p.cell(`${w}_stairs`, 'landing', `${m === 1 ? 'East' : 'West'} stairs`, X(19.6, 23.3), [-8.5, -1.5], [0, CEIL1], 'plaster', 'tiles');

  p.door(`${w}_corridor0`, 'lobby', 0, 2, 2.8);
  p.door(`${w}_corridor0`, north, m * 10);
  p.door(`${w}_corridor0`, north, m * 17);
  p.door(`${w}_corridor0`, south, m * 11);
  p.door(`${w}_corridor0`, south, m * 20);
  p.door(`${w}_corridor0`, `${w}_stairs`, m * 21.45);
  p.door(south, 'lobby', 6.5, m === 1 ? 2.6 : 2.2, 2.8);
  p.door(north, m === 1 ? 'luggage' : 'office', -7.4);

  p.windows(north, 'n', [9.5, 13.3, 17.1].map((x) => m * x), 1.4, m === 1 ? 0.9 : 1.15, 2.9);
  p.windows(south, 's', [9.3, 12.3, 15.3, 18.3, 21.3].map((x) => m * x), 1.5, 0.8, 3);
  p.windows(south, outer, [3.4, 6.6], 1.5, 0.8, 3);
  p.windows(`${w}_corridor0`, outer, [0], 1.2, 0.9, 2.9);
  p.windows(`${w}_stairs`, 'n', [m * 21.45], 1.4, 2.9, 4.9);

  // ---- upper floor
  p.cell(`${w}_corridor1`, 'corridor', `${m === 1 ? 'East' : 'West'} upper corridor`, X(7.3, 23.3), [-1.2, 1.2], [UP, CEIL1], 'paper_cream', 'carpet', { dado: true });
  const beds: [number, number, number, boolean, SurfaceId][] = [
    // inner edge, outer edge, door, north side?, wallpaper
    [7.3, 13.15, 8.5, true, 'paper_blue'], [13.45, 19.3, 18.1, true, 'paper_green'],
    [7.3, 12.43, 11.2, false, 'paper_cream'], [12.73, 17.87, 14, false, 'paper_red'], [18.17, 23.3, 22.1, false, 'paper_gold'],
  ];
  beds.forEach(([x0, x1, door, isNorth, paper], i) => {
    const number = (m === 1 ? 206 : 201) + i;
    const id = `bed${number}`;
    p.cell(id, 'bedroom', `Room ${number}`, X(x0, x1), isNorth ? [-8.5, -1.5] : [1.5, 8.5], [UP, CEIL1], paper, 'parquet');
    p.door(`${w}_corridor1`, id, m * door);
    const mid = (x0 + x1) / 2;
    p.windows(id, isNorth ? 'n' : 's', [m * (mid - 1.15), m * (mid + 1.15)], 1.2, 0.9, 2.7);
    if (x1 === 23.3) p.windows(id, outer, [5], 1.2, 0.9, 2.7);
    if (x0 === 7.3 && !isNorth) p.door(id, 'lobby', 5);
  });
  p.door(`${w}_corridor1`, 'lobby', 0, 2, 2.8);
  p.door(`${w}_corridor1`, `${w}_stairs`, m * 21.45);
  p.windows(`${w}_corridor1`, outer, [0], 1.2, 0.9, 2.7);

  // ---- the stairs: up the inner side to a half landing at the north end, back along the outer side
  const g = `${w}_stairs`;
  const zLand = -3.4, zHalf = -6.76;
  const inner = X(19.6, 21.35), spine = X(21.35, 21.55), outerHalf = X(21.55, 23.3), all = X(19.6, 23.3);
  p.flight(g, `${g} lower`, 'z', zLand, zHalf, inner[0], inner[1], 0, 2, true);
  p.box(g, 'plaster', [all[0], 0, -8.5], [all[1], 1.95, zHalf]);
  p.box(g, 'tiles', [all[0], 1.95, -8.5], [all[1], 2, zHalf]);
  p.solid([all[0], 0, -8.5], [all[1], 2, zHalf]);
  p.flight(g, `${g} upper`, 'z', zHalf, zLand, outerHalf[0], outerHalf[1], 2, UP, false);
  p.box(g, 'tiles', [all[0], UP - 0.1, zLand], [all[1], UP, -1.5]);
  p.box(g, 'ceiling', [all[0], UP - 0.25, zLand], [all[1], UP - 0.1, -1.5]);
  p.solid([all[0], UP - 0.25, zLand], [all[1], UP, -1.5]);
  p.box(g, 'plaster', [spine[0], 0, zHalf], [spine[1], 5, zLand]);
  p.box(g, 'wood', [spine[0] - 0.02, 5, zHalf - 0.02], [spine[1] + 0.02, 5.05, zLand + 0.02]);
  p.solid([spine[0], 0, zHalf], [spine[1], 5.05, zLand]);
  p.rail(g, [inner[0] + 0.05, UP, zLand + 0.05], [inner[1] - 0.05, UP, zLand + 0.05]);
  // The stairwell has no floor of its own above the ground, only a roof.
  p.block(stairs, all, [-8.5, zLand]);
  p.lamp(g, [m * 21.45, 6.6, -5], 12, 10);

  // ---- counters
  if (m === -1) {
    // Worktops under the windows and down the west wall, and a table-high block in the middle.
    const kitchen = p.get('kitchen');
    p.counter(kitchen, [-19.3, -9.3], [-8.5, -7.85], 0.92, 'ceiling');
    p.counter(kitchen, [-19.3, -18.65], [-7.85, -3.2], 0.92, 'ceiling');
    p.counter(kitchen, [-15.3, -12.3], [-5.5, -4.6], 0.92, 'ceiling');
  }
  if (m === 1) {
    const bar = p.get('bar');
    p.counter(bar, [10.7, 16.5], [-6.6, -5.9]);
    p.counter(bar, [10, 10.7], [-8.5, -5.9]);
  }

  // ---- lamps and starting places
  p.lamp(south, [m * 11.3, 3.05, 5], 14, 11);
  p.lamp(south, [m * 19.3, 3.05, 5], 14, 11);
  p.lamp(north, [m * 13.3, 3.05, -4.2], 13, 11);
  p.lamp(`${w}_corridor0`, [m * 15.3, 3.1, 0], 10, 10);
  p.lamp(`${w}_corridor1`, [m * 15.3, 6.8, 0], 10, 10);
  beds.forEach(([x0, x1, , isNorth], i) => {
    p.lamp(`bed${(m === 1 ? 206 : 201) + i}`, [m * (x0 + x1) / 2, 6.75, isNorth ? -5 : 5], 5, 8);
  });
  p.spawn('props', south, m * 20.5, 3.2, m * 1.2);
  p.spawn('props', south, m * 10.4, 4.6, -m * 1.2);
  p.spawn('props', north, m * 13.4, -2.9, 0);
  p.spawn('props', `${w}_corridor1`, m * 15.6, 0, m * Math.PI / 2);
  p.spawn('props', `bed${m === 1 ? 207 : 202}`, m * 16.4, -3.6, 0);
  p.spawn('props', `bed${m === 1 ? 209 : 204}`, m * 15.3, 3.6, Math.PI);
}

export function planHotel(): Hotel {
  const p = new Plan();

  // ---- the middle: a lobby two floors high, with rooms behind it on both floors
  const lobby = p.cell('lobby', 'lobby', 'Lobby', [-7, 7], [-6, 11], [0, CEIL1], 'paper_cream', 'tiles', { dado: true });
  p.cell('office', 'store', 'Office', [-7, -0.15], [-11, -6.3], [0, CEIL0], 'paper_green', 'parquet');
  p.cell('luggage', 'store', 'Luggage room', [0.15, 7], [-11, -6.3], [0, CEIL0], 'plaster', 'parquet');
  p.cell('linen', 'store', 'Linen room', [-7, -0.15], [-11, -6.3], [UP, CEIL1], 'plaster', 'parquet');
  p.cell('bed211', 'bedroom', 'Room 211', [0.15, 7], [-11, -6.3], [UP, CEIL1], 'paper_blue', 'parquet');

  wing(p, -1);
  wing(p, 1);

  p.door('lobby', 'office', -3.9);
  p.door('lobby', 'luggage', 3.9);
  p.door('lobby', 'linen', -5.9);
  p.door('lobby', 'bed211', 5.9);
  p.door('linen', 'bed211', -8.6);

  for (const [id, x] of [['office', -3.5], ['luggage', 3.5], ['linen', -3.5], ['bed211', 3.5]] as const) p.windows(id, 'n', [x], 1.4, 0.9, 2.7);
  // The front: closed doors in the middle, tall windows either side and above.
  lobby.holes.s.push({ from: -1.2, to: 1.2, y0: 0, y1: 2.7, kind: 'entrance' });
  p.windows('lobby', 's', [-4.4, 4.4], 1.8, 0.9, 3);
  p.windows('lobby', 's', [-4.4, 0, 4.4], 1.8, 0.9, 2.7, UP);
  for (const side of ['e', 'w'] as const) {
    p.windows('lobby', side, [9.95], 1, 0.9, 2.9);
    p.windows('lobby', side, [9.95], 1, 0.9, 2.7, UP);
  }

  p.shell();

  // ---- the gallery round three sides of the lobby
  const EDGE = 4.8, SOUTH = 8.8, zStair = -3.66;
  const slab = (x: [number, number], z: [number, number]) => {
    p.box('gallery', 'parquet', [x[0], UP - 0.1, z[0]], [x[1], UP, z[1]]);
    p.box('gallery', 'ceiling', [x[0], UP - 0.25, z[0]], [x[1], UP - 0.1, z[1]]);
    p.solid([x[0], UP - 0.25, z[0]], [x[1], UP, z[1]]);
  };
  slab([-7, -EDGE], [-6, 11]);
  slab([EDGE, 7], [-6, 11]);
  slab([-EDGE, EDGE], [SOUTH, 11]);
  for (const m of [-1, 1]) {
    const x = m * EDGE;
    p.box('gallery', 'wood', [Math.min(x, x - m * 0.04), UP - 0.3, zStair], [Math.max(x, x - m * 0.04), UP + 0.02, SOUTH]);
    p.rail('gallery', [x + m * 0.06, UP, zStair], [x + m * 0.06, UP, SOUTH + 0.06]);
  }
  p.box('gallery', 'wood', [-EDGE, UP - 0.3, SOUTH - 0.04], [EDGE, UP + 0.02, SOUTH]);
  p.rail('gallery', [-EDGE - 0.06, UP, SOUTH + 0.06], [EDGE + 0.06, UP, SOUTH + 0.06]);
  // Pillars under the gallery's edge.
  for (const [x, z] of [[5, 1.2], [5, 5], [5, 9], [2, 9]] as const) {
    for (const m of [-1, 1]) {
      const c: Area = { min: [m * x - 0.2, 0, z - 0.2], max: [m * x + 0.2, UP - 0.25, z + 0.2] };
      p.box('lobby', 'ceiling', c.min, c.max);
      p.box('lobby', 'wood', [c.min[0] - 0.03, 0, c.min[2] - 0.03], [c.max[0] + 0.03, 0.3, c.max[2] + 0.03]);
      p.box('lobby', 'wood', [c.min[0] - 0.03, UP - 0.45, c.min[2] - 0.03], [c.max[0] + 0.03, UP - 0.25, c.max[2] + 0.03]);
      p.solid(c.min, c.max);
      p.block(lobby, [c.min[0], c.max[0]], [c.min[2], c.max[2]]);
    }
  }

  // Beams across the lobby's ceiling.
  for (const z of [-2, 2.4, 6.8]) p.box('lobby', 'wood', [-7, CEIL1 - 0.28, z - 0.16], [7, CEIL1, z + 0.16]);
  for (const x of [-2.6, 2.6]) p.box('lobby', 'wood', [x - 0.13, CEIL1 - 0.22, -6], [x + 0.13, CEIL1, 11], true);

  // ---- the main stairs: up the middle to a landing on the north wall, then out to both sides
  const HALFW = 1.44, zFoot = -0.3;
  p.flight('stairs', 'main stairs', 'z', zFoot, zStair, -HALFW, HALFW, 0, 2, true);
  p.box('stairs', 'wood', [-HALFW, 0, -6], [HALFW, 1.95, zStair]);
  p.box('stairs', 'carpet', [-HALFW, 1.95, -6], [HALFW, 2, zStair]);
  p.solid([-HALFW, 0, -6], [HALFW, 2, zStair]);
  for (const m of [-1, 1]) {
    p.flight('stairs', m === 1 ? 'east branch' : 'west branch', 'x', m * HALFW, m * EDGE, -6, zStair, 2, UP, false);
    p.rail('stairs', [m * (HALFW - 0.06), 0, zFoot], [m * (HALFW - 0.06), 2, zStair]);
    p.rail('stairs', [m * HALFW, 2, zStair - 0.06], [m * EDGE, UP, zStair - 0.06]);
  }
  p.block(lobby, [-EDGE, EDGE], [-6, zStair]);
  p.block(lobby, [-HALFW - 0.2, HALFW + 0.2], [zStair, zFoot + 0.6]);

  // ---- the front desk, east of the way in, between two pillars
  p.counter(lobby, [4.5, 5.2], [1.4, 4.8]);
  p.counter(lobby, [5.2, 7], [1.4, 2.1]);
  p.block(lobby, [-1.8, 1.8], [9.2, 11]);

  // ---- the office: bookshelves all along the east wall
  {
    const office = p.get('office'), x0 = -0.5, x1 = -0.15, z0 = -10.9, z1 = -6.4, top = 2.62;
    p.box('office', 'wood', [x1 - 0.02, 0, z0], [x1, top, z1], true);
    const bays = 5, bay = (z1 - z0) / bays;
    for (let i = 0; i <= bays; i++) p.box('office', 'wood', [x0, 0, z0 + i * bay - 0.02], [x1 - 0.02, top, z0 + i * bay + 0.02], true);
    let seed = 7;
    const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    const colours: SurfaceId[] = ['book_red', 'book_green', 'book_tan', 'book_blue', 'book_tan', 'book_red'];
    for (let level = 0; level < 7; level++) {
      const y = 0.08 + level * 0.42;
      p.box('office', 'wood', [x0, y - 0.03, z0], [x1 - 0.02, y, z1]);
      if (level === 0 || level === 6) continue;
      for (let i = 0; i < bays; i++) {
        // Books from the left of each bay, not always to the end of it.
        const end = z0 + (i + 1) * bay - 0.03 - rnd() * 0.45;
        for (let z = z0 + i * bay + 0.03; z < end - 0.05;) {
          const thick = 0.03 + rnd() * 0.035, tall = 0.22 + rnd() * 0.1, deep = 0.17 + rnd() * 0.06;
          p.box('office', colours[Math.floor(rnd() * colours.length)]!, [x1 - 0.03 - deep, y, z], [x1 - 0.03, y + tall, z + thick]);
          z += thick + 0.002;
        }
      }
    }
    p.solid([x0, 0, z0], [x1, top, z1]);
    office.blocked.push({ min: [x0, 0, z0], max: [x1, top, z1] });
  }

  // ---- the linen room: a cupboard along the west wall with shelves of folded sheets above it
  {
    const linen = p.get('linen'), x0 = -7, z0 = -10.9, z1 = -7.6, y = UP;
    p.counter(linen, [x0, x0 + 0.5], [z0, z1], 0.92, 'ceiling');
    const bays = 3, bay = (z1 - z0) / bays;
    for (let i = 0; i <= bays; i++) p.box('linen', 'wood', [x0, y + 0.92, z0 + i * bay - 0.02], [x0 + 0.4, y + 2.5, z0 + i * bay + 0.02], true);
    let seed = 11;
    const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    for (const level of [1.42, 1.86, 2.3]) {
      p.box('linen', 'wood', [x0, y + level - 0.03, z0], [x0 + 0.4, y + level, z1]);
      for (let i = 0; i < bays; i++) {
        // Two piles to a bay, some of them blankets.
        for (const t of [0.27, 0.73]) {
          if (rnd() < 0.2) continue;
          const mid = z0 + (i + t) * bay, tall = 0.1 + rnd() * 0.2, half = 0.16 + rnd() * 0.04;
          p.box('linen', rnd() < 0.3 ? 'carpet' : 'ceiling', [x0 + 0.03, y + level, mid - half], [x0 + 0.36, y + level + tall, mid + half]);
        }
      }
    }
    p.solid([x0, y + 1.38, z0], [x0 + 0.4, y + 2.5, z1]);
  }

  // ---- lamps, brightest first
  p.lamp('lobby', [0, 6.1, 3.4], 60, 24);
  p.lamp('lobby', [-5.9, 3.3, 3.4], 9, 9);
  p.lamp('lobby', [5.9, 3.3, 3.4], 9, 9);
  p.lamp('office', [-3.5, 3.05, -8.6], 7, 8);
  p.lamp('luggage', [3.5, 3.05, -8.6], 7, 8);
  p.lamp('linen', [-3.5, 6.75, -8.6], 5, 8);
  p.lamp('bed211', [3.5, 6.75, -8.6], 5, 8);
  p.hotel.lamps.sort((a, b) => b.candela - a.candela);

  // ---- starting places: hunters wait inside the front door, props begin all over the house
  for (const z of [6.3, 7.7]) for (const x of [-2.25, -0.75, 0.75, 2.25]) p.spawn('hunters', 'lobby', x, z, 0);
  p.spawn('props', 'office', -2.4, -9.4, -Math.PI / 2);
  p.spawn('props', 'luggage', 2.4, -9.4, Math.PI / 2);
  p.spawn('props', 'linen', -2.4, -9.4, -Math.PI / 2);
  p.spawn('props', 'bed211', 2.4, -9.4, Math.PI / 2);

  // ---- the ground outside, seen from the windows
  p.box('outside', 'paving', [-70, BASE - 0.2, -55], [70, BASE, 55]);
  // A garden wall round the grounds, with a gateway in front of the door.
  const GX = 38, GN = -26, GS = 27, wallTop = BASE + 2.3;
  const garden = (min: V3, max: V3) => p.box('outside', 'stone', min, max);
  garden([-GX - 0.2, BASE, GN - 0.2], [GX + 0.2, wallTop, GN + 0.2]);
  for (const m of [-1, 1]) {
    garden([Math.min(m * GX - 0.2, m * GX + 0.2), BASE, GN], [Math.max(m * GX - 0.2, m * GX + 0.2), wallTop, GS]);
    garden([Math.min(m * 2.6, m * GX), BASE, GS - 0.2], [Math.max(m * 2.6, m * GX), wallTop, GS + 0.2]);
  }
  const pier = (x: number, z: number) => {
    garden([x - 0.35, BASE, z - 0.35], [x + 0.35, wallTop + 0.45, z + 0.35]);
    garden([x - 0.43, wallTop + 0.45, z - 0.43], [x + 0.43, wallTop + 0.6, z + 0.43]);
  };
  for (let x = -GX; x <= GX; x += 7.6) {
    pier(x, GN);
    if (Math.abs(x) > 3) pier(x, GS);
  }
  for (const m of [-1, 1]) {
    pier(m * 2.6, GS);
    for (let z = GN + 7.57; z < GS - 1; z += 7.57) pier(m * GX, z);
  }

  // ---- the list of rooms
  const h = p.hotel;
  const opening = (c: Area, side: Side, o: Hole): Opening => ({
    wall: side, from: o.from, to: o.to, kind: o.kind === 'window' ? 'window' : 'door',
    ...(o.kind === 'window' && { sill: round(o.y0 - c.min[1]) }), head: round(o.y1 - c.min[1]),
    ...(o.leadsTo && { leadsTo: o.leadsTo }),
  });
  for (const c of p.cells) {
    // The lobby's own list holds the ground floor; the gallery's rooms hold what opens off it.
    const mine = (o: Hole) => c !== lobby || o.y0 < UP - EPS;
    h.rooms.push({
      id: c.id, kind: c.kind, name: c.name, floor: c.min[1] === 0 ? 0 : 1, min: c.min, max: c.max,
      openings: SIDES.flatMap((s) => c.holes[s].filter(mine).map((o) => opening(c, s, o))),
      counters: c.counters, blocked: c.blocked,
    });
  }
  const gallery = (id: string, name: string, x: [number, number], z: [number, number], sides: Side[], blocked: Area[]) => {
    const area: Area = { min: [x[0], UP, z[0]], max: [x[1], CEIL1, z[1]] };
    h.rooms.push({
      id, kind: 'landing', name, floor: 1, ...area,
      openings: sides.flatMap((s) => {
        const [r0, r1] = p.range(area, s);
        return lobby.holes[s].filter((o) => o.y0 >= UP - EPS && o.from >= r0 - EPS && o.to <= r1 + EPS).map((o) => opening(area, s, o));
      }),
      counters: [], blocked,
    });
  };
  gallery('gallery_w', 'West gallery', [-7, -EDGE], [-6, SOUTH], ['w', 'n'], [{ min: [-7, UP, -6], max: [-EDGE, CEIL1, zStair + 0.4] }]);
  gallery('gallery_e', 'East gallery', [EDGE, 7], [-6, SOUTH], ['e', 'n'], [{ min: [EDGE, UP, -6], max: [7, CEIL1, zStair + 0.4] }]);
  gallery('gallery_s', 'South gallery', [-7, 7], [SOUTH, 11], ['s', 'e', 'w'], []);
  // A door off the gallery leads to that part of the gallery, not to the lobby floor below.
  for (const d of h.doorways) {
    if (d.pos[1] < UP || (d.a !== 'lobby' && d.b !== 'lobby')) continue;
    const arm = d.pos[2] < -5 || Math.abs(d.pos[0]) > 6 ? (d.pos[0] < 0 ? 'gallery_w' : 'gallery_e') : 'gallery_s';
    const other = d.a === 'lobby' ? d.b : d.a;
    if (d.a === 'lobby') d.a = arm;
    else d.b = arm;
    for (const o of h.rooms.find((r) => r.id === other)!.openings) if (o.leadsTo === 'lobby') o.leadsTo = arm;
  }
  h.extras = {
    tagline: 'Every chair has checked in.',
    description: 'The Grand Hotel: a lobby with a gallery, dining room, lounge, bar and kitchen below, bedrooms above, and three staircases between them.',
    suggestedPlayers: [6, 16],
    // The rooms are many and the props well spread: at the usual length, bots hunting here win one round in five.
    suggestedHunt: 300,
    look: {
      style: 'realistic',
      exposure: 1.25,
      skyTop: '#7ea4cf', skyHorizon: '#e9e3d6', fog: '#d9d2c4', fogNear: 80, fogFar: 400,
      sunColor: '#ffe9c4', sunIntensity: 11, sunDir: [-0.42, 0.5, 0.76],
      ambientSky: '#cfdcec', ambientGround: '#6b5a48', ambientIntensity: 1.5,
    },
    // For the renderer: one box per room, to light each by its own reflections.
    rooms: h.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return h;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** Puts the building into a Builder. `material` gives the material for each surface. */
export function buildHotel(b: Builder, hotel: Hotel, material: (id: SurfaceId) => Material): void {
  for (const x of hotel.boxes) b.slab(x.group, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn);
  for (const w of hotel.wedges) b.wedge(w.group, w.bottom, w.top, material(w.surface), SURFACES[w.surface].tile);
  for (const s of hotel.solids) b.col('Hotel', s.min, s.max);
  for (const s of hotel.solidWedges) b.colWedge('Hotel', s.bottom, s.top);
  for (const l of hotel.lamps) b.lamp(l.name, l.pos, l.color, l.candela, l.range);
  for (const s of hotel.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of hotel.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  // Every lamp, for the renderer: the map loader keeps only the brightest sixteen of the file's own.
  b.scene.setExtras({ ...hotel.extras, lamps: hotel.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })) });
}

/**
 * One plain box as a prop in every room, for when the furniture is not there:
 * a map must bring props of its own, and the tests want something to hide as.
 */
export function standIns(b: Builder, hotel: Hotel, material: Material): void {
  let n = 0;
  // Copies of one box, so they are one kind of prop.
  const first = b.box('PROP_Stand_In', [-0.3, 0, -0.3], [0.3, 0.6, 0.3], material, 1);
  for (const r of hotel.rooms) {
    if (r.id.endsWith('_stairs')) continue;
    // Off the middle, so it stands clear of the doors, the lamps and the starting places.
    const x = r.min[0] + (r.max[0] - r.min[0]) * 0.3, z = r.min[2] + (r.max[2] - r.min[2]) * 0.7;
    const hit = (a: Area) => x + 0.5 > a.min[0] && x - 0.5 < a.max[0] && z + 0.5 > a.min[2] && z - 0.5 < a.max[2];
    if ([...r.blocked, ...r.counters].some(hit)) continue;
    const node = n ? b.doc.createNode(`PROP_Stand_In.${String(n).padStart(3, '0')}`).setMesh(first.getMesh()) : first;
    if (n) b.scene.addChild(node);
    n++;
    node.setTranslation([x, r.min[1], z]);
  }
}

/** Flat-coloured materials, for building the hotel without its scans. */
export function flatMaterials(b: Builder): (id: SurfaceId) => Material {
  return (id) => b.plain(id, SURFACES[id].flat, id === 'glass' ? { alpha: 0.18, roughness: 0.05 } : {});
}
