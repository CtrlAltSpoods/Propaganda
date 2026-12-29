/**
 * Halcyon Station's structure: a loop of tight modules, a command hub in the
 * middle of it, a greenhouse at the west end and a cargo bay at the east end.
 * Rooms, walls, doorways, windows, stairs, solid shapes, lamps and starting
 * places are plain numbers; pipes, frames and everything outside the hull are
 * shapes from `spacestation_shapes.ts`. Nothing here reads a file, so the tests
 * can build the station without any picture.
 *
 * Directions: north is -Z, east is +X. Every module is a box with 0.3 m between
 * it and the next; each draws its own half of that wall.
 */
import type { Material } from '@gltf-transform/core';
import * as THREE from 'three';
import type { Builder, V3 } from './kit.ts';
import { type At, hole, roundRect, Shape, painted, type Stuff, tileOf, welded } from './spacestation_shapes.ts';
import { type Decal, random, type Screen } from './spacestation_textures.ts';

export type Side = 'n' | 's' | 'e' | 'w';
export type RoomKind = 'garden' | 'cargo' | 'hub' | 'node' | 'tunnel' | 'lab' | 'airlock' | 'medbay' | 'comms' | 'quarters' | 'hygiene' | 'galley' | 'gym';
export interface Area { min: V3; max: V3 }
export interface Opening { wall: Side; from: number; to: number; kind: 'door' | 'window'; leadsTo?: string }

export interface Room extends Area {
  id: string;
  kind: RoomKind;
  name: string;
  openings: Opening[];
  /** Benches, planters and shelves: keep clear of them, or set things on top. */
  counters: Area[];
  /** Stairs and starting places: put nothing here. */
  blocked: Area[];
}
export interface Doorway { a: string; b: string; pos: V3; width: number; height: number }
export interface Spawn { pos: V3; yaw: number; room: string }
export interface Lamp { room: string; pos: V3; color: V3; intensity: number; range: number }

export interface Station {
  rooms: Room[];
  doorways: Doorway[];
  flights: { rise: number; run: number }[];
  boxes: (Area & { group: string; stuff: Stuff; turn?: boolean })[];
  wedges: { group: string; stuff: Stuff; bottom: V3[]; top: V3[] }[];
  shapes: { group: string; shape: Shape; at?: At }[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  lamps: Lamp[];
  spawns: { props: Spawn[]; hunters: Spawn[] };
  /** Points towards the sun. */
  sun: V3;
  /** The planet outside: middle and radius. */
  planet: { pos: V3; radius: number };
  extras: Record<string, unknown>;
}

const T = 0.3, HALF = T / 2, SKIN = 0.2;
/** Ceiling of the small modules, and where the slanting tops of their walls begin. */
const LOW = 2.8, SLANT = 2.48, SLANT_IN = 0.46;
const DOOR_W = 1.5, DOOR_H = 2.35, LIP = 0.08;
export const DECK = 3;
/** Height of the soil in the greenhouse's beds. */
export const SOIL = 0.52;
const EPS = 1e-6;
const SIDES: readonly Side[] = ['n', 's', 'e', 'w'];

interface Hole { from: number; to: number; y0: number; y1: number; kind: 'door' | 'window'; leadsTo?: string }
interface Cell extends Area {
  id: string; kind: RoomKind; name: string;
  /** What the walls are covered with, from the bottom up: height where each ends. */
  bands: [number, Stuff][];
  floor: Stuff;
  top: Stuff | null;
  slant: boolean;
  holes: Record<Side, Hole[]>;
  counters: Area[];
  blocked: Area[];
}

const WHITE: V3 = [1, 0.95, 0.87], WARM: V3 = [1, 0.8, 0.58], COOL: V3 = [0.72, 0.86, 1], GROW: V3 = [1, 0.62, 0.86];

class Plan {
  readonly cells: Cell[] = [];
  readonly out: Station = {
    rooms: [], doorways: [], flights: [], boxes: [], wedges: [], shapes: [], solids: [], solidWedges: [], lamps: [], spawns: { props: [], hunters: [] },
    sun: [-0.5, 0.62, 0.6], planet: { pos: [-150, 26, -190], radius: 100 }, extras: {},
  };
  private readonly dress = new Map<string, Shape>();

  cell(id: string, kind: RoomKind, name: string, x: [number, number], z: [number, number], o: { h?: number; low?: Stuff; high?: Stuff; floor?: Stuff; top?: Stuff | null; bands?: [number, Stuff][]; slant?: boolean } = {}): Cell {
    const c: Cell = {
      id, kind, name, min: [x[0], 0, z[0]], max: [x[1], o.h ?? LOW, z[1]],
      bands: o.bands ?? [[1.24, o.low ?? 'lockers'], [99, o.high ?? 'covers']],
      floor: o.floor ?? 'deck', top: o.top === undefined ? 'ceiling' : o.top, slant: o.slant ?? (o.h ?? LOW) === LOW,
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

  box(group: string, stuff: Stuff, min: V3, max: V3, turn = false): void {
    if (max.some((v, i) => v - min[i]! < EPS)) return;
    this.out.boxes.push({ group, stuff, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if (max.some((v, i) => v - min[i]! < EPS)) return;
    this.out.solids.push({ min, max });
  }

  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    let area = 0;
    for (const face of [bottom, top]) for (let i = 0; i < 4; i++) area += face[i]![0] * face[(i + 1) % 4]![2] - face[(i + 1) % 4]![0] * face[i]![2];
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, stuff: Stuff, bottom: V3[], top: V3[]): void {
    this.out.wedges.push({ group, stuff, ...this.turned(bottom, top) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.out.solidWedges.push(this.turned(bottom, top));
  }

  /** The shape that gathers a room's pipes, rails, frames and fittings. */
  fit(group: string): Shape {
    let s = this.dress.get(group);
    if (!s) {
      this.dress.set(group, (s = new Shape()));
      this.out.shapes.push({ group, shape: s });
    }
    return s;
  }

  onSide(c: Area, side: Side, a0: number, a1: number, d0: number, d1: number, y0: number, y1: number): Area {
    switch (side) {
      case 'n': return { min: [a0, y0, c.min[2] - d1], max: [a1, y1, c.min[2] - d0] };
      case 's': return { min: [a0, y0, c.max[2] + d0], max: [a1, y1, c.max[2] + d1] };
      case 'w': return { min: [c.min[0] - d1, y0, a0], max: [c.min[0] - d0, y1, a1] };
      default: return { min: [c.max[0] + d0, y0, a0], max: [c.max[0] + d1, y1, a1] };
    }
  }

  /** Where a fitting goes on a wall so that its front looks into the room: `out` metres off the wall. */
  atWall(c: Area, side: Side, along: number, y: number, out = 0): At {
    switch (side) {
      case 'n': return [along, y, c.min[2] + out, 0, 0, 0];
      case 's': return [along, y, c.max[2] - out, 0, Math.PI, 0];
      case 'w': return [c.min[0] + out, y, along, 0, Math.PI / 2, 0];
      default: return [c.max[0] - out, y, along, 0, -Math.PI / 2, 0];
    }
  }

  range(c: Area, side: Side): [number, number] {
    return side === 'n' || side === 's' ? [c.min[0], c.max[0]] : [c.min[2], c.max[2]];
  }

  door(aId: string, bId: string, at: number, sign?: Decal): void {
    const a = this.get(aId), b = this.get(bId), near = (p: number, q: number) => Math.abs(p - q - T) < 1e-4;
    const side: Side | null = near(b.min[0], a.max[0]) ? 'e' : near(a.min[0], b.max[0]) ? 'w' : near(b.min[2], a.max[2]) ? 's' : near(a.min[2], b.max[2]) ? 'n' : null;
    if (!side) throw new Error(`${aId} and ${bId} do not share a wall`);
    const other: Side = side === 'e' ? 'w' : side === 'w' ? 'e' : side === 's' ? 'n' : 's';
    const from = round(at - DOOR_W / 2 - LIP), to = round(at + DOOR_W / 2 + LIP);
    for (const [c, s] of [[a, side], [b, other]] as const) {
      const [r0, r1] = this.range(c, s);
      if (from < r0 + 0.1 || to > r1 - 0.1) throw new Error(`The door between ${aId} and ${bId} does not fit ${c.id}'s wall`);
    }
    a.holes[side].push({ from, to, y0: 0, y1: DOOR_H + LIP, kind: 'door', leadsTo: bId });
    b.holes[other].push({ from, to, y0: 0, y1: DOOR_H + LIP, kind: 'door', leadsTo: aId });
    this.out.doorways.push({ a: aId, b: bId, pos: this.onSide(a, side, at, at, HALF, HALF, 0, 0).min, width: DOOR_W, height: DOOR_H });
    // The frame stands a little proud of both walls. Half of it belongs to each room.
    for (const [c, s] of [[a, side], [b, other]] as const) {
      const f = this.fit(c.id), where = this.atWall(c, s, at, 0);
      f.put(doorFrame(), where);
      if (sign && c === a) f.put(new Shape().box('dark', 0.98, 0.27, 0.02, [0, 0, 0.012], 0.008).label(sign, 0.94, 0.24, [0, 0, 0.0231]), this.atWall(c, s, at + (DOOR_W / 2 + 0.95) * (this.range(c, s)[1] - at > 2.2 ? 1 : -1), 1.95, 0.004));
    }
  }

  windows(id: string, side: Side, centres: number[], width: number, sill: number, head: number): void {
    const c = this.get(id);
    for (const at of centres) c.holes[side].push({ from: round(at - width / 2), to: round(at + width / 2), y0: sill, y1: head, kind: 'window' });
  }

  /** The stretches of a wall between two heights with only space behind them. */
  outside(c: Cell, side: Side, y0: number, y1: number): [number, number][] {
    const [r0, r1] = this.range(c, side), covered: [number, number][] = [];
    for (const o of this.cells) {
      if (o === c || o.min[1] >= y1 - EPS || o.max[1] + 0.25 <= y0 + EPS) continue;
      const gap = side === 'n' ? c.min[2] - o.max[2] : side === 's' ? o.min[2] - c.max[2] : side === 'w' ? c.min[0] - o.max[0] : o.min[0] - c.max[0];
      if (Math.abs(gap - T) > 1e-4) continue;
      const [o0, o1] = this.range(o, side);
      if (o1 > r0 && o0 < r1) covered.push([Math.max(r0, o0), Math.min(r1, o1)]);
    }
    covered.sort((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    let at = r0;
    for (const [p, q] of covered) {
      if (p - at > T + 1e-4) out.push([at, p]);
      at = Math.max(at, q);
    }
    if (r1 - at > T + 1e-4) out.push([at, r1]);
    return out;
  }

  private pieces(r0: number, r1: number, y0: number, y1: number, holes: readonly Hole[], each: (a0: number, a1: number, ya: number, yb: number) => void): void {
    const cuts = [...new Set([r0, r1, ...holes.flatMap((h) => [h.from, h.to])])].filter((v) => v >= r0 - EPS && v <= r1 + EPS).sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a0 = cuts[i]!, a1 = cuts[i + 1]!;
      if (a1 - a0 < EPS) continue;
      let y = y0;
      for (const h of holes.filter((o) => o.from < a1 - EPS && o.to > a0 + EPS).sort((p, q) => p.y0 - q.y0)) {
        if (Math.min(h.y0, y1) - y > EPS) each(a0, a1, y, Math.min(h.y0, y1));
        y = Math.max(y, h.y1);
      }
      if (y1 - y > EPS) each(a0, a1, y, y1);
    }
  }

  /** Walls, floors, ceilings and hull of every module. */
  shell(): void {
    for (const c of this.cells) {
      const [x0, , z0] = c.min, [x1, top, z1] = c.max, garden = c.kind === 'garden', wallTop = garden ? 2.9 : top;
      this.box(c.id, c.floor, [x0 - HALF, -0.1, z0 - HALF], [x1 + HALF, 0, z1 + HALF]);
      this.box('hull', 'blanket', [x0 - HALF - SKIN, -0.4, z0 - HALF - SKIN], [x1 + HALF + SKIN, -0.1, z1 + HALF + SKIN]);
      this.solid([x0 - HALF, -0.4, z0 - HALF], [x1 + HALF, 0, z1 + HALF]);
      this.solid([x0 - HALF, garden ? 5 : top, z0 - HALF], [x1 + HALF, (garden ? 5 : top) + 0.25, z1 + HALF]);
      if (c.top) {
        this.box(c.id, c.top, [x0 - HALF, top, z0 - HALF], [x1 + HALF, top + 0.1, z1 + HALF]);
        this.box('hull', 'blanket', [x0 - HALF, top + 0.1, z0 - HALF], [x1 + HALF, top + 0.28, z1 + HALF]);
      }
      for (const side of SIDES) {
        const [r0, r1] = this.range(c, side), ns = side === 'n' || side === 's', holes = c.holes[side];
        const w0 = ns ? r0 - HALF : r0, w1 = ns ? r1 + HALF : r1;
        for (const [i, h] of holes.entries()) {
          if (h.from < r0 + 0.1 || h.to > r1 - 0.1) throw new Error(`An opening in ${c.id} runs past the end of its ${side} wall`);
          for (const o of holes.slice(i + 1)) if (o.from < h.to + 0.1 && o.to > h.from - 0.1 && o.y0 < h.y1 && o.y1 > h.y0) throw new Error(`Two openings in ${c.id}'s ${side} wall overlap`);
        }
        let from = 0;
        for (const [to, stuff] of c.bands) {
          this.pieces(w0, w1, from, Math.min(to, wallTop), holes, (a0, a1, ya, yb) => {
            const b = this.onSide(c, side, a0, a1, 0, HALF, ya, yb);
            this.box(c.id, stuff, b.min, b.max);
            const t0 = Math.max(a0, r0), t1 = Math.min(a1, r1);
            // A dark kick strip at the floor and a rail between the two rows of panels.
            const strip = (what: Stuff, y: number, h: number, d: number) => {
              const s = this.onSide(c, side, t0, t1, -d, 0, y, y + h);
              this.box(c.id, what, s.min, s.max);
            };
            if (ya === 0) strip('dark', 0, 0.11, 0.03);
            if (yb === to && to < wallTop - 0.4) strip(c.kind === 'cargo' ? 'yellow' : 'grey', yb - 0.025, 0.05, 0.022);
          });
          from = to;
        }
        const doors = holes.filter((h) => h.kind === 'door').map((h) => ({ ...h, from: h.from + LIP, to: h.to - LIP, y1: h.y1 - LIP }));
        this.pieces(w0, w1, 0, garden ? 5 : top, doors, (a0, a1, ya, yb) => {
          const b = this.onSide(c, side, a0, a1, 0, HALF, ya, yb);
          this.solid(b.min, b.max);
        });

        const full = garden ? 2.9 : top + 0.28;
        for (const [ya, yb] of full > 3.2 ? [[-0.1, 3.08], [3.08, full]] as const : [[-0.1, full]] as const) {
          for (const [p, q] of this.outside(c, side, ya, yb)) {
            const end = (v: number, first: boolean): number => {
              const s = first ? -1 : 1;
              if (Math.abs(v - (first ? r0 : r1)) > EPS) return v - s * HALF;
              // At a corner of the hull the north and south skins reach round it, unless a neighbour stands there.
              const beside = this.onSide(c, side, v + s * 0.4, v + s * 0.4, -0.3, -0.3, ya + 0.2, ya + 0.2).min;
              const met = this.cells.some((o) => o !== c && beside[0] > o.min[0] && beside[0] < o.max[0] && beside[2] > o.min[2] && beside[2] < o.max[2] && o.max[1] > ya);
              return v + s * (HALF + (ns && !met ? SKIN : 0));
            };
            const s0 = end(p, true), s1 = end(q, false);
            this.pieces(s0, s1, ya, yb, holes.filter((h) => h.kind === 'window'), (a0, a1, yc, yd) => {
              const b = this.onSide(c, side, a0, a1, HALF, HALF + SKIN, yc, yd);
              this.box('hull', 'blanket', b.min, b.max);
            });
            const b = this.onSide(c, side, s0, s1, HALF, HALF + SKIN, Math.max(0, ya), yb);
            this.solid(b.min, b.max);
          }
        }
        for (const h of holes) {
          if (h.kind !== 'window') continue;
          const w = h.to - h.from, t = h.y1 - h.y0, mid = (h.from + h.to) / 2;
          this.fit(c.id).put(windowFrame(w, t), this.atWall(c, side, mid, h.y0));
          const g = this.onSide(c, side, h.from + 0.03, h.to - 0.03, HALF + 0.1, HALF + 0.115, h.y0 + 0.03, h.y1 - 0.03);
          this.box('glass', 'glass', g.min, g.max);
        }
      }
      if (c.slant) this.slants(c);
    }
  }

  /** Small modules narrow towards the ceiling along their two longer walls, with light strips on the slope. */
  private slants(c: Cell): void {
    const [x0, , z0] = c.min, [x1, y, z1] = c.max, alongX = x1 - x0 >= z1 - z0, a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1;
    const at = (a: number, h: number, d: number, far: boolean): V3 => {
      const e = alongX ? (far ? z1 - d : z0 + d) : far ? x1 - d : x0 + d;
      return alongX ? [a, h, e] : [e, h, a];
    };
    const s = this.fit(c.id), slope = Math.atan2(y - SLANT, SLANT_IN), mid = (y + SLANT) / 2;
    for (const far of [false, true]) {
      const bottom = [at(a0, SLANT, -0.01, far), at(a1, SLANT, -0.01, far), at(a1, SLANT, 0.001, far), at(a0, SLANT, 0.001, far)];
      const top = [at(a0, y, -0.01, far), at(a1, y, -0.01, far), at(a1, y, SLANT_IN, far), at(a0, y, SLANT_IN, far)];
      this.wedge(c.id, c.top ?? 'ceiling', bottom, top);
      this.solidWedge(bottom, top);
      const n = Math.max(1, Math.round((a1 - a0) / 2)), step = (a1 - a0) / n;
      for (let i = 0; i < n; i++) {
        const p = at(a0 + (i + 0.5) * step, mid, SLANT_IN / 2, far), len = Math.min(1.5, step - 0.35);
        const turn: At = [p[0], p[1], p[2], 0, alongX ? (far ? Math.PI : 0) : far ? -Math.PI / 2 : Math.PI / 2, 0];
        const strip = new Shape().box('grey', len + 0.05, 0.12, 0.03, [0, 0, 0, Math.PI / 2 - slope], 0.01)
          .box(c.kind === 'quarters' ? 'glowWarm' : c.kind === 'tunnel' || c.kind === 'comms' ? 'glowBlue' : 'glowWhite', len, 0.06, 0.036, [0, 0, 0, Math.PI / 2 - slope], 0.008);
        s.put(strip, turn);
      }
    }
    // Ribs down the walls and over the ceiling, one every two metres or so.
    const n = Math.max(1, Math.round((a1 - a0) / 2));
    for (let i = 1; i < n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      for (const far of [false, true]) {
        const side: Side = alongX ? (far ? 's' : 'n') : far ? 'e' : 'w';
        if (c.holes[side].some((h) => h.from < a + 0.2 && h.to > a - 0.2)) continue;
        const b = this.onSide(c, side, a - 0.04, a + 0.04, -0.045, 0, 0.11, SLANT);
        this.box(c.id, 'grey', b.min, b.max, true);
        bolted(s, this.atWall(c, side, a, 0, 0.045), [0.3, 0.9, 1.6, 2.2]);
      }
      const p = at(a - 0.04, y - 0.05, SLANT_IN, false), q = at(a + 0.04, y, SLANT_IN, true);
      this.box(c.id, 'grey', [Math.min(p[0], q[0]), y - 0.05, Math.min(p[2], q[2])], [Math.max(p[0], q[0]), y, Math.max(p[2], q[2])]);
    }
  }

  /** A bench with lockers below and a metal top. */
  bench(c: Cell, x: [number, number], z: [number, number], height = 0.92, front: Stuff = 'lockers'): void {
    this.box(c.id, 'dark', [x[0] + 0.03, 0, z[0] + 0.03], [x[1] - 0.03, 0.1, z[1] - 0.03]);
    this.box(c.id, front, [x[0], 0.1, z[0]], [x[1], height - 0.04, z[1]]);
    this.box(c.id, 'metal', [x[0] - 0.02, height - 0.04, z[0] - 0.02], [x[1] + 0.02, height, z[1] + 0.02]);
    this.solid([x[0], 0, z[0]], [x[1], height, z[1]]);
    c.counters.push({ min: [x[0], 0, z[0]], max: [x[1], height, z[1]] });
  }

  block(c: Cell, x: [number, number], z: [number, number]): void {
    c.blocked.push({ min: [Math.min(...x), 0, Math.min(...z)], max: [Math.max(...x), c.max[1], Math.max(...z)] });
  }

  lamp(room: string, x: number, y: number, z: number, intensity: number, range: number, color: V3 = WHITE): void {
    this.out.lamps.push({ room, pos: [x, y, z], color, intensity, range });
  }

  /** A light panel under the ceiling, and its lamp. */
  panel(room: string, x: number, z: number, intensity: number, color: V3 = WHITE, glow: Stuff = 'glowWhite', alongX = true): void {
    const c = this.get(room), y = c.max[1], [w, d] = alongX ? [1.3, 0.34] : [0.34, 1.3];
    this.fit(room).box('grey', w, 0.07, d, [x, y - 0.035, z], 0.015).box(glow, w - 0.1, 0.012, d - 0.1, [x, y - 0.072, z], 0.004);
    this.lamp(room, x, y - 0.3, z, intensity, 9, color);
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number, y = 0): void {
    const c = this.get(room);
    this.out.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, room });
    c.blocked.push({ min: [x - 0.55, y, z - 0.55], max: [x + 0.55, y + 2, z + 0.55] });
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const bolted = (s: Shape, at: At, heights: number[]) => {
  const b = new Shape();
  for (const h of heights) b.add('metal', new THREE.ConeGeometry(0.015, 0.01, 6, 1, true).rotateX(Math.PI / 2), [0, h, 0]);
  s.put(b, at);
};

/** Half of a doorway's frame, for one of its two rooms: from the middle of the wall to just inside the room. */
let frame: Shape | null = null;
function doorFrame(): Shape {
  if (frame) return frame;
  const arch = (w: number, h: number, r: number, w2: number, h2: number, r2: number): THREE.Shape => {
    const s = new THREE.Shape(), a = w / 2, b = w2 / 2;
    s.moveTo(-a, 0).lineTo(-a, h - r).quadraticCurveTo(-a, h, -a + r, h).lineTo(a - r, h).quadraticCurveTo(a, h, a, h - r).lineTo(a, 0)
      .lineTo(b, 0).lineTo(b, h2 - r2).quadraticCurveTo(b, h2, b - r2, h2).lineTo(-b + r2, h2).quadraticCurveTo(-b, h2, -b, h2 - r2).lineTo(-b, 0).lineTo(-a, 0);
    return s;
  };
  const s = frame = new Shape(), W = DOOR_W, H = DOOR_H;
  s.slab('grey', arch(W + 0.42, H + 0.115, 0.2, W, H, 0.17), HALF + 0.05, [0, 0, -HALF], 0.012, 5);
  s.slab('white', arch(W + 0.3, H + 0.085, 0.18, W + 0.06, H + 0.03, 0.19), 0.03, [0, 0, 0.045], 0.008, 5);
  s.slab('rubber', arch(W + 0.03, H + 0.015, 0.18, W - 0.012, H - 0.006, 0.17), 0.035, [0, 0, -HALF], 0, 5);
  // Bolts round it, a light over it, a warning strip and handholds beside it, and a plate underfoot.
  const spots: [number, number][] = [];
  for (const m of [-1, 1]) for (const y of [0.2, 0.7, 1.2, 1.7, 2.1]) spots.push([m * (W / 2 + 0.175), y]);
  for (const [x, y] of spots) s.add('metal', new THREE.ConeGeometry(0.016, 0.01, 6, 1, true).rotateX(Math.PI / 2), [x, y, 0.053]);
  s.box('glowGreen', 0.2, 0.02, 0.012, [0, H + 0.055, 0.076], 0.004);
  for (const m of [-1, 1]) {
    s.label('hazard', 0.9, 0.05, [m * (W / 2 + 0.085), 1.05, 0.0761, 0, 0, Math.PI / 2], [0, 0, 0.9, 1]);
    s.pipe('blue', 0.014, [[m * (W / 2 + 0.3), 1.0, 0], [m * (W / 2 + 0.3), 1.0, 0.055], [m * (W / 2 + 0.3), 1.05, 0.07], [m * (W / 2 + 0.3), 1.45, 0.07], [m * (W / 2 + 0.3), 1.5, 0.055], [m * (W / 2 + 0.3), 1.5, 0]], [0, 0, 0], 6, 11, 0.2);
  }
  s.box('metal', W - 0.02, 0.012, HALF + 0.16, [0, 0.006, -HALF / 2 + 0.08], 0.004);
  return s;
}

/** A window's frame, standing on its sill, wide side to the room, with a cover's worth of bolts. */
function windowFrame(w: number, h: number): Shape {
  const s = new Shape(), r = Math.min(0.24, h * 0.28);
  s.slab('grey', hole(roundRect(w + 0.18, h + 0.18, r + 0.06, -0.09), roundRect(w - 0.08, h - 0.08, r, 0.04)), 0.05, [0, 0, -0.012], 0.012, 6);
  s.slab('white', hole(roundRect(w + 0.002, h + 0.002, 0.03), roundRect(w - 0.08, h - 0.08, r, 0.04)), HALF + SKIN + 0.03, [0, 0, -HALF - SKIN - 0.03], 0, 6);
  s.slab('rubber', hole(roundRect(w - 0.05, h - 0.05, r, 0.025), roundRect(w - 0.12, h - 0.12, r, 0.06)), 0.04, [0, 0, -HALF - 0.12], 0, 6);
  const nx = Math.max(2, Math.round(w / 0.3)), ny = Math.max(2, Math.round(h / 0.3));
  const bolt = (x: number, y: number) => s.add('metal', new THREE.ConeGeometry(0.014, 0.01, 6, 1, true).rotateX(Math.PI / 2), [x, y, 0.041]);
  for (let i = 1; i < nx; i++) for (const y of [-0.045, h + 0.045]) bolt(-w / 2 + (w * i) / nx, y);
  for (let i = 1; i < ny; i++) for (const x of [-w / 2 - 0.045, w / 2 + 0.045]) bolt(x, (h * i) / ny);
  return s;
}

/** Fittings on the bare stretches of a room's walls: handrails, boxes, screens, vents and signs. */
function fittings(p: Plan, c: Cell, seed: number): void {
  const r = random(seed), s = p.fit(c.id);
  for (const side of SIDES) {
    const [r0, r1] = p.range(c, side);
    for (let a = r0 + 0.55; a < r1 - 0.5; a += 1.0) {
      if (c.holes[side].some((h) => h.from < a + 0.62 && h.to > a - 0.62)) continue;
      // Benches have their own shelves, cupboards and mirrors above them.
      const spot = p.onSide(c, side, a, a, -0.3, -0.3, 0, 0).min;
      if (c.counters.some((k) => spot[0] > k.min[0] - 0.5 && spot[0] < k.max[0] + 0.5 && spot[2] > k.min[2] - 0.5 && spot[2] < k.max[2] + 0.5)) continue;
      const pick = r(), at = p.atWall(c, side, a, 0);
      const one = new Shape();
      if (pick < 0.34) one.pipe('blue', 0.013, [[-0.38, 1.36, 0], [-0.38, 1.36, 0.05], [-0.33, 1.36, 0.065], [0.33, 1.36, 0.065], [0.38, 1.36, 0.05], [0.38, 1.36, 0]], [0, 0, 0], 6, 11, 0.2);
      else if (pick < 0.5) {
        const k = (['power', 'air', 'text', 'orbit', 'camera'] as Screen[])[Math.floor(r() * 5)]!;
        one.box('dark', 0.5, 0.34, 0.035, [0, 1.72, 0.03], 0.012).screen(k, 0.46, 0.29, [0, 1.72, 0.0482]).box('metal', 0.1, 0.1, 0.02, [0, 1.72, 0.008], 0.004);
      } else if (pick < 0.66) {
        one.box('grey', 0.3, 0.4, 0.09, [0, 1.75, 0.045], 0.012).label('caution', 0.16, 0.08, [0, 1.83, 0.0908]).box('dark', 0.05, 0.03, 0.02, [0.09, 1.65, 0.092], 0.004).box('glowGreen', 0.014, 0.014, 0.006, [-0.09, 1.65, 0.0915], 0.002);
        one.pipe('rubber', 0.011, [[-0.06, 1.95, 0.04], [-0.06, 2.15, 0.035], [-0.06, 2.45, 0.03]], [0, 0, 0], 6, 5);
        one.pipe('rubber', 0.011, [[0.06, 1.95, 0.04], [0.07, 2.2, 0.035], [0.06, 2.45, 0.03]], [0, 0, 0], 6, 5);
      } else if (pick < 0.76) one.label((['noStep', 'arrow', 'rescue', 'tag'] as Decal[])[Math.floor(r() * 4)]!, 0.26, 0.12, [0, 1.62, 0.0012]);
      else if (pick < 0.86) {
        one.box('white', 0.62, 0.16, 0.05, [0, 2.2, 0.025], 0.01);
        for (let i = 0; i < 4; i++) one.box('black', 0.54, 0.012, 0.01, [0, 2.15 + i * 0.032, 0.048], 0);
      } else {
        one.box('plastic', 0.44, 0.3, 0.012, [0, 1.62, 0.006], 0.004);
        for (let i = 0; i < 3; i++) one.box(i === 1 ? 'clothBlue' : 'cloth', 0.13, 0.22, 0.05, [-0.145 + i * 0.145, 1.61, 0.03], 0.02);
      }
      s.put(one, at);
    }
  }
}

/** Pipes and cables under the ceiling, the length of a module. */
function services(p: Plan, c: Cell, seed: number): void {
  const r = random(seed), s = p.fit(c.id), y = c.max[1];
  const alongX = c.max[0] - c.min[0] >= c.max[2] - c.min[2], a0 = alongX ? c.min[0] : c.min[2], a1 = alongX ? c.max[0] : c.max[2], mid = alongX ? (c.min[2] + c.max[2]) / 2 : (c.min[0] + c.max[0]) / 2;
  const at = (a: number, h: number, d: number): V3 => (alongX ? [a, h, mid + d] : [mid + d, h, a]);
  const side = r() < 0.5 ? -1 : 1, half = (alongX ? c.max[2] - c.min[2] : c.max[0] - c.min[0]) / 2, d0 = side * (half - SLANT_IN - 0.14);
  s.bar('metal', 0.036, at(a0, y - 0.075, d0), at(a1, y - 0.075, d0), 12);
  s.bar(r() < 0.5 ? 'copper' : 'white', 0.02, at(a0, y - 0.06, d0 - side * 0.09), at(a1, y - 0.06, d0 - side * 0.09), 10);
  for (let k = 0; k < 3; k++) {
    const pts: V3[] = [];
    for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / Math.max(2, Math.round((a1 - a0) / 1))) pts.push(at(a, y - 0.05 - (pts.length % 2) * (0.018 + r() * 0.03), -d0 + k * 0.03 + r() * 0.012));
    s.pipe((['rubber', 'orange', 'rubber'] as Stuff[])[k]!, 0.011, pts, [0, 0, 0], 5, pts.length * 2);
  }
  for (let a = a0 + 0.5; a < a1; a += 1.0) {
    const q = at(a, y - 0.06, d0 - side * 0.035);
    s.box('grey', alongX ? 0.03 : 0.24, 0.012, alongX ? 0.24 : 0.03, [q[0], y - 0.112, q[2]], 0.003);
  }
}

/** A guard rail between two points at floor height: a post every metre and a half, two bars, and a kick strip. */
function rail(p: Plan, group: string, a: V3, b: V3): void {
  const s = p.fit(group), len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / 1.4));
  const up = (q: V3, y: number): V3 => [q[0], q[1] + y, q[2]];
  for (let i = 0; i <= n; i++) {
    const t = i / n, q: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    s.bar('yellow', 0.022, q, up(q, 1.1), 10);
  }
  s.bar('yellow', 0.024, up(a, 1.1), up(b, 1.1), 10);
  s.bar('yellow', 0.015, up(a, 0.6), up(b, 0.6), 8);
  const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]), w = 0.04;
  const corner = (q: V3, m: number, y: number): V3 => (alongX ? [q[0], q[1] + y, q[2] + m * w] : [q[0] + m * w, q[1] + y, q[2]]);
  p.solidWedge([corner(a, -1, -0.05), corner(a, 1, -0.05), corner(b, 1, -0.05), corner(b, -1, -0.05)], [corner(a, -1, 1.12), corner(a, 1, 1.12), corner(b, 1, 1.12), corner(b, -1, 1.12)]);
  p.wedge(group, 'yellow', [corner(a, -0.4, 0), corner(a, 0.4, 0), corner(b, 0.4, 0), corner(b, -0.4, 0)], [corner(a, -0.4, 0.1), corner(a, 0.4, 0.1), corner(b, 0.4, 0.1), corner(b, -0.4, 0.1)]);
}

/** The greenhouse roof: two glass slopes and a glass ridge on aluminium arches. */
function gardenRoof(p: Plan, c: Cell): void {
  const [x0, , z0] = c.min, [x1, , z1] = c.max, low = 2.9, high = 4.9, inX = 3, s = p.fit(c.id);
  const n = 8, step = (z1 - z0) / n, path: [number, number][] = [[x0, low], [x0 + inX, high], [x1 - inX, high], [x1, low]];
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = path[i]!, [bx, by] = path[i + 1]!, len = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / len) * 0.02, ny = ((bx - ax) / len) * 0.02;
    p.wedge('glass', 'glass', [[ax, ay, z0], [ax, ay, z1], [bx, by, z1], [bx, by, z0]], [[ax + nx, ay + ny, z0], [ax + nx, ay + ny, z1], [bx + nx, by + ny, z1], [bx + nx, by + ny, z0]]);
    const k = 12;
    p.solidWedge([[ax, ay, z0], [ax, ay, z1], [bx, by, z1], [bx, by, z0]], [[ax + nx * k, ay + ny * k, z0], [ax + nx * k, ay + ny * k, z1], [bx + nx * k, by + ny * k, z1], [bx + nx * k, by + ny * k, z0]]);
    const turn = Math.atan2(by - ay, bx - ax);
    for (let j = 0; j <= n; j++) s.box('white', len + 0.08, 0.16, 0.09, [(ax + bx) / 2, (ay + by) / 2 - 0.03, z0 + j * step, 0, 0, turn], 0.012);
    // Bars along the length, two to a slope and three on the ridge.
    for (const t of i === 1 ? [0, 0.25, 0.5, 0.75, 1] : [0.5]) s.box('white', 0.07, 0.1, z1 - z0, [ax + (bx - ax) * t, ay + (by - ay) * t - 0.01, (z0 + z1) / 2], 0.012);
  }
  for (const [z, d] of [[z0, -1], [z1, 1]] as const) {
    const gable = new THREE.Shape();
    gable.moveTo(x0 - HALF, low).lineTo(x1 + HALF, low).lineTo(x1 + HALF, low + 0.1).lineTo(x1 - inX, high + 0.15).lineTo(x0 + inX, high + 0.15).lineTo(x0 - HALF, low + 0.1);
    s.slab('covers', gable, 0.3, [0, 0, d < 0 ? z - 0.3 : z], 0);
  }
  for (const x of [x0 - 0.12, x1 + 0.12]) p.box('hull', 'white', [x - 0.13, low, z0 - HALF], [x + 0.13, low + 0.12, z1 + HALF]);
  // Water pipes with sprayers, and grow lights hung on wires.
  for (const x of [-22, -18]) {
    s.bar('blue', 0.022, [x + 1.0, 4.4, z0], [x + 1.0, 4.4, z1], 10);
    for (let z = z0 + 1; z < z1; z += 2) s.turned('dark', [[0.012, 0], [0.03, 0.01], [0.012, 0.05]], [x + 1.0, 4.335, z], 10);
  }
}

/** Raised beds of soil with a light bar over each. */
function bed(p: Plan, c: Cell, x: [number, number], z: [number, number]): void {
  const h = 0.58, w = 0.07;
  p.box(c.id, 'dark', [x[0] + 0.05, 0, z[0] + 0.05], [x[1] - 0.05, 0.08, z[1] - 0.05]);
  for (const [a, b] of [[[x[0], z[0]], [x[0] + w, z[1]]], [[x[1] - w, z[0]], [x[1], z[1]]], [[x[0] + w, z[0]], [x[1] - w, z[0] + w]], [[x[0] + w, z[1] - w], [x[1] - w, z[1]]]] as [number, number][][]) p.box(c.id, 'white', [a![0], 0.08, a![1]], [b![0], h, b![1]]);
  p.box(c.id, 'soil', [x[0] + w, 0.4, z[0] + w], [x[1] - w, SOIL, z[1] - w]);
  p.solid([x[0], 0, z[0]], [x[1], SOIL, z[1]]);
  c.counters.push({ min: [x[0], 0, z[0]], max: [x[1], SOIL, z[1]] });
  const s = p.fit(c.id), mid = (x[0] + x[1]) / 2;
  for (let a = z[0] + 0.9; a < z[1] - 0.4; a += 1.9) s.label('garden', 0.42, 0.107, [x[1] + 0.0012, 0.34, a, 0, Math.PI / 2, 0]).label('water', 0.16, 0.08, [x[0] - 0.0012, 0.34, a, 0, -Math.PI / 2, 0]);
  // The lights.
  s.box('metal', 0.26, 0.05, z[1] - z[0] - 0.3, [mid, 2.42, (z[0] + z[1]) / 2], 0.015);
  s.box('glowPink', 0.16, 0.014, z[1] - z[0] - 0.4, [mid, 2.392, (z[0] + z[1]) / 2], 0.004);
  for (const a of [z[0] + 0.5, z[1] - 0.5]) for (const m of [-1, 1]) s.bar('metal', 0.005, [mid + m * 0.1, 2.44, a], [mid + m * 0.1, 4.0, a], 5);
}

/** Everything beyond the hull: arrays, radiators, a docked ship, the planet and the stars. */
function space(p: Plan): void {
  const s = new Shape(), group = 'NOCOL_Space';
  p.out.shapes.push({ group, shape: s });
  const truss = (a: V3, b: V3) => {
    const along = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 0 : 2, len = Math.abs(b[along]! - a[along]!), n = Math.round(len / 1.4), dir = Math.sign(b[along]! - a[along]!);
    const at = (t: number, u: number, v: number): V3 => (along ? [a[0] + u, a[1] + v, a[2] + dir * t] : [a[0] + dir * t, a[1] + v, a[2] + u]);
    for (const u of [-0.5, 0.5]) for (const v of [-0.5, 0.5]) s.bar('metal', 0.045, at(0, u, v), at(len, u, v), 6);
    for (let i = 0; i < n; i++) {
      const t0 = (i * len) / n, t1 = ((i + 1) * len) / n;
      for (const q of [-0.5, 0.5]) {
        s.bar('metal', 0.025, at(t0, q, -0.5), at(t1, q, 0.5), 5);
        s.bar('metal', 0.025, at(t0, -0.5, q), at(t1, 0.5, q), 5);
        s.bar('metal', 0.025, at(t0, q, -0.5), at(t0, q, 0.5), 5);
      }
      if (i % 3 === 1) s.box('gold', 0.7, 0.6, 0.7, at((t0 + t1) / 2, 0, 0), 0.05);
    }
  };
  for (const m of [-1, 1]) {
    const x = m < 0 ? -6 : 7;
    truss([x, 5.2, m * 9], [x, 5.2, m * 36]);
    s.box('white', 1.4, 2.0, 1.4, [x, 4.1, m * 10], 0.1, 2);
    for (const [k, z] of [20, 27, 34].entries()) {
      for (const e of [-1, 1]) {
        // A wing on a mast, turned towards the sun.
        s.bar('metal', 0.07, [x, 5.2, m * z], [x + e * 1.6, 5.2, m * z], 8);
        const tilt = 0.75;
        if (k === 1) {
          for (let i = 0; i < 5; i++) s.box('white', 1.8, 0.05, 3.2, [x + e * (2.6 + i * 1.9), 5.2, m * z, 0.12 * m], 0.01);
          continue;
        }
        for (let i = 0; i < 6; i++) s.box('solar', 2.0, 0.04, 4, [x + e * (2.8 + i * 2.06), 5.2, m * z, tilt], 0);
        for (const v of [-1, 1]) s.bar('gold', 0.05, [x + e * 1.7, 5.2 - v * 2.0 * Math.sin(tilt), m * z + v * 2.0 * Math.cos(tilt)], [x + e * 14.4, 5.2 - v * 2.0 * Math.sin(tilt), m * z + v * 2.0 * Math.cos(tilt)], 6);
      }
    }
  }
  // Handrails, hatches and boxes on the hull that the windows look out on.
  for (const m of [-1, 1]) {
    for (let x = -21; x < 21; x += 3.1) {
      const z = m * 12.68;
      s.pipe('yellow', 0.02, [[x, 3.1, z - m * 0.6], [x, 3.25, z - m * 0.6], [x + 1.6, 3.25, z - m * 0.6], [x + 1.6, 3.1, z - m * 0.6]], [0, 0, 0], 5, 9, 0.1);
      s.box(Math.floor(x) % 2 ? 'gold' : 'white', 0.9, 0.4, 0.7, [x + 2.3, 3.25, m * 10.4], 0.06);
    }
    // Between the hub and the ring.
    for (const e of [-1, 1]) {
      s.box('gold', 3.4, 1.5, 0.35, [e * 9, 1.4, m * 7.75], 0.12);
      s.pipe('metal', 0.06, [[e * 5.4, 0.7, m * 6.9], [e * 7, 0.7, m * 6.9], [e * 8.4, 0.5, m * 7.2], [e * 12.4, 0.5, m * 7.2]], [0, 0, 0], 10, 30);
      s.pipe('white', 0.09, [[e * 5.4, 2.3, m * 6.4], [e * 9, 2.35, m * 6.4], [e * 12.4, 2.3, m * 6.4]], [0, 0, 0], 12, 16);
      s.turned('white', [[0, 0], [0.42, 0], [0.5, 0.1], [0.5, 0.9], [0.42, 1.0], [0, 1.0]], [e * 10.8, 0.4, m * 5.9], 24);
    }
  }
  // A visiting ship on the airlock's outer door.
  const ship = new Shape();
  ship.turned('grey', [[0, 0], [0.75, 0], [0.8, 0.05], [0.8, 0.45], [1.0, 0.55], [1.0, 0.6]], [0, 0, 0], 32);
  ship.turned('blanket', [[1.0, 0.6], [1.9, 2.6], [2.0, 2.9], [2.0, 2.9]], [0, 0, 0], 40);
  ship.turned('dark', [[2.0, 2.9], [2.05, 2.95], [2.05, 3.1], [1.95, 3.15]], [0, 0, 0], 40);
  ship.turned('white', [[1.95, 3.15], [1.95, 6.4], [1.6, 6.7], [0, 6.7]], [0, 0, 0], 40);
  ship.turned('dark', [[0.3, 6.7], [0.45, 6.9], [0.8, 7.6], [0.78, 7.6], [0.4, 6.9]], [0, 0, 0], 28);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    ship.box('black', 0.5, 0.4, 0.06, [Math.sin(a) * 1.5, 1.7, Math.cos(a) * 1.5, -0.42, a, 0], 0.03, 2);
    ship.box('grey', 0.4, 0.5, 0.3, [Math.sin(a + 0.8) * 2.0, 5.4, Math.cos(a + 0.8) * 2.0, 0, a + 0.8, 0], 0.05, 2);
  }
  s.put(ship, [-4.8, 1.4, -12.65, -Math.PI / 2, 0, 0]);
  for (const e of [-1, 1]) {
    s.bar('metal', 0.06, [-4.8 + e * 1.9, 1.4, -17.6], [-4.8 + e * 3, 1.4, -17.6], 8);
    for (let i = 0; i < 2; i++) s.box('solar', 2.2, 0.04, 2.6, [-4.8 + e * (4.2 + i * 2.3), 1.4, -17.6, 0.8], 0);
  }
  // Dishes on the roof of the hub.
  const dish = new Shape().turned('white', [[0, 0], [0.5, 0.06], [1.0, 0.26], [1.3, 0.5], [1.33, 0.5], [1.0, 0.22], [0.5, 0.02], [0, -0.04]], [0, 0, 0], 36).bar('metal', 0.03, [0, 0, 0], [0, 0.95, 0], 8).box('gold', 0.2, 0.2, 0.2, [0, 0.95, 0], 0.03, 2);
  s.put(dish, [11, 5.4, -10, 0.7, -0.6, 0]).bar('metal', 0.07, [11, 3, -10], [11, 5.3, -10], 8);

  const sky = new Shape(), r = random(99);
  p.out.shapes.push({ group: 'NOCOL_Stars', shape: sky });
  const sun = new THREE.Vector3(...p.out.sun).normalize(), planet = new THREE.Vector3(...p.out.planet.pos), away = planet.clone().normalize(), cover = Math.asin(p.out.planet.radius / planet.length()) + 0.05;
  for (let i = 0; i < 1500; i++) {
    const y = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - y * y), v = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
    // Nothing in front of the planet, or in the sun's way where it would cast a shadow.
    if (v.angleTo(sun) < 0.75 || v.angleTo(away) < cover || y < -0.75) continue;
    const size = 0.16 + r() ** 5 * 0.62, look = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().negate()), 'YXZ');
    sky.add(r() < 0.12 ? 'glowWarm' : r() < 0.2 ? 'glowBlue' : 'glowWhite', new THREE.CircleGeometry(size, 4), [v.x * 278, v.y * 278, v.z * 278, look.x, look.y, look.z]);
  }
}

export function planStation(): Station {
  const p = new Plan();
  // ---- the two large spaces
  const garden = p.cell('greenhouse', 'garden', 'Greenhouse', [-26, -14], [-8, 8], { h: 4.9, low: 'lockersGreen', top: null, floor: 'deck' });
  const cargo = p.cell('cargo', 'cargo', 'Cargo bay', [13, 27], [-8, 8], { h: 6.4, bands: [[1.24, 'lockersDark'], [2.48, 'coversDark'], [99, 'isogrid']], top: 'ceilingDark', floor: 'plate' });
  // ---- the north side of the ring, then the south
  const N: [number, number] = [-12.3, -8.3], S: [number, number] = [8.3, 12.3];
  p.cell('node_nw', 'node', 'North-west node', [-22, -18], N, { low: 'lockersBlue' });
  const lab = p.cell('lab', 'lab', 'Laboratory', [-17.7, -7.7], N);
  const airlock = p.cell('airlock', 'airlock', 'Airlock', [-7.4, -2.2], N, { low: 'lockersDark', high: 'covers' });
  p.cell('node_n', 'node', 'North node', [-1.9, 1.9], N, { low: 'lockersBlue' });
  const medbay = p.cell('medbay', 'medbay', 'Medbay', [2.2, 9.2], N, { low: 'lockersGreen' });
  const comms = p.cell('comms', 'comms', 'Communications', [9.5, 17.7], N, { low: 'lockersDark', high: 'coversDark', top: 'ceilingDark' });
  p.cell('node_ne', 'node', 'North-east node', [18, 22], N, { low: 'lockersBlue' });
  p.cell('node_sw', 'node', 'South-west node', [-22, -18], S, { low: 'lockersBlue' });
  p.cell('quarters', 'quarters', 'Crew quarters', [-17.7, -7.7], S, { low: 'lockersWarm', high: 'coversWarm' });
  const wash = p.cell('hygiene', 'hygiene', 'Washroom', [-7.4, -2.2], S);
  p.cell('node_s', 'node', 'South node', [-1.9, 1.9], S, { low: 'lockersBlue' });
  const galley = p.cell('galley', 'galley', 'Galley', [2.2, 10.2], S, { low: 'lockersWarm', high: 'covers' });
  p.cell('gym', 'gym', 'Gym', [10.5, 17.7], S, { low: 'lockersBlue' });
  p.cell('node_se', 'node', 'South-east node', [18, 22], S, { low: 'lockersBlue' });
  // ---- the hub and its four tunnels
  const hub = p.cell('hub', 'hub', 'Command', [-5, 5], [-4, 4], { h: 3.6, low: 'lockersDark', high: 'coversDark', top: null });
  p.cell('tunnel_n', 'tunnel', 'North tunnel', [-1.2, 1.2], [-8, -4.3], { low: 'lockersDark' });
  p.cell('tunnel_s', 'tunnel', 'South tunnel', [-1.2, 1.2], [4.3, 8], { low: 'lockersDark' });
  p.cell('tunnel_w', 'tunnel', 'West tunnel', [-13.7, -5.3], [-1.2, 1.2], { low: 'lockersDark' });
  p.cell('tunnel_e', 'tunnel', 'East tunnel', [5.3, 12.7], [-1.2, 1.2], { low: 'lockersDark' });

  for (const z of [-10.3, 10.3]) {
    const row = z < 0 ? ['node_nw', 'lab', 'airlock', 'node_n', 'medbay', 'comms', 'node_ne'] : ['node_sw', 'quarters', 'hygiene', 'node_s', 'galley', 'gym', 'node_se'];
    for (let i = 0; i + 1 < row.length; i++) p.door(row[i]!, row[i + 1]!, z);
  }
  p.door('node_nw', 'greenhouse', -20, 'garden');
  p.door('node_sw', 'greenhouse', -20, 'garden');
  p.door('lab', 'greenhouse', -15.9);
  p.door('quarters', 'greenhouse', -15.9);
  p.door('node_ne', 'cargo', 20, 'bayName');
  p.door('node_se', 'cargo', 20, 'bayName');
  p.door('comms', 'cargo', 16.2);
  p.door('gym', 'cargo', 16.2);
  p.door('hub', 'tunnel_n', 0);
  p.door('hub', 'tunnel_s', 0);
  p.door('hub', 'tunnel_w', 0, 'garden');
  p.door('hub', 'tunnel_e', 0, 'bayName');
  p.door('node_n', 'tunnel_n', 0);
  p.door('node_s', 'tunnel_s', 0);
  p.door('tunnel_w', 'greenhouse', 0);
  p.door('tunnel_e', 'cargo', 0);

  // ---- windows on space
  p.windows('greenhouse', 'w', [-5.8, -1.95, 1.95, 5.8], 3.2, 0.95, 2.6);
  p.windows('lab', 'n', [-15.2, -10.2], 1.5, 1.05, 1.95);
  p.windows('medbay', 'n', [5.7], 1.5, 1.05, 1.95);
  p.windows('node_n', 'n', [0], 1.9, 0.85, 2.05);
  p.windows('node_s', 's', [0], 1.9, 0.85, 2.05);
  p.windows('comms', 'n', [13.6], 1.1, 1.1, 1.9);
  p.windows('quarters', 's', [-15.7, -12.7, -9.7], 0.9, 1.15, 1.95);
  p.windows('galley', 's', [6.2], 2.4, 1.05, 2.05);
  p.windows('gym', 's', [14.1], 2.4, 1.0, 2.05);
  for (const id of ['node_nw', 'node_sw']) p.windows(id, 'w', [id === 'node_nw' ? -10.3 : 10.3], 1.5, 0.95, 2.0);
  for (const id of ['node_ne', 'node_se']) p.windows(id, 'e', [id === 'node_ne' ? -10.3 : 10.3], 1.5, 0.95, 2.0);
  for (const s of ['n', 's'] as const) {
    p.windows('hub', s, [-3.1, 3.1], 1.9, 1.05, 2.2);
    p.windows('cargo', s, [16.4, 20, 23.6], 1.6, 3.95, 5.1);
  }
  p.shell();
  gardenRoof(p, garden);

  // ---- greenhouse beds: one along the windows, four in the middle
  bed(p, garden, [-25.9, -24.5], [-6.4, 6.4]);
  for (const x of [-22.5, -18.6]) for (const m of [-1, 1]) bed(p, garden, [x, x + 1.4], m < 0 ? [-6, -1.3] : [1.3, 6]);

  // ---- the hub: a planning table under a glass cupola
  {
    const s = p.fit('hub'), y = 3.6, h = 1.35;
    for (const [a, b] of [[[-5.15, -4.15], [5.15, -h]], [[-5.15, h], [5.15, 4.15]], [[-5.15, -h], [-h, h]], [[h, -h], [5.15, h]]] as [number, number][][]) {
      p.box('hub', 'ceilingDark', [a![0], y, a![1]], [b![0], y + 0.1, b![1]]);
      p.box('hull', 'blanket', [a![0], y + 0.1, a![1]], [b![0], y + 0.28, b![1]]);
    }
    const c = 0.8, top = 4.75;
    const ringAt = (r: number, v: number): V3[] => [[-r, v, -r], [-r, v, r], [r, v, r], [r, v, -r]];
    const lo = ringAt(h, y), hi = ringAt(c, top);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, a = lo[i]!, b = lo[j]!, d = hi[j]!, e = hi[i]!;
      s.bar('white', 0.06, a, e, 10).bar('white', 0.055, a, b, 10).bar('white', 0.055, e, d, 10);
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...d, ...a, ...d, ...e], 3)).setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
      g.computeVertexNormals();
      p.fit('glass').add('glass', g);
    }
    p.box('glass', 'glass', [-c, top, -c], [c, top + 0.015, c]);
    for (const [a, b] of [[[-h, -h - 0.06], [h, -h + 0.02]], [[-h, h - 0.02], [h, h + 0.06]], [[-h - 0.06, -h], [-h + 0.02, h]], [[h - 0.02, -h], [h + 0.06, h]]] as [number, number][][]) p.box('hub', 'grey', [a![0], y - 0.08, a![1]], [b![0], y + 0.3, b![1]]);
    s.box('glowWhite', 2.4, 0.02, 0.05, [0, y - 0.085, -h - 0.02], 0.004).box('glowWhite', 2.4, 0.02, 0.05, [0, y - 0.085, h + 0.02], 0.004);
    // The table.
    s.turned('dark', [[0, 0], [0.5, 0], [0.5, 0.1], [0.42, 0.14], [0.42, 0.7], [0.8, 0.86], [0.86, 0.9], [0.86, 0.95], [0.82, 0.96]], [0, 0, 0], 36);
    s.turned('grey', [[0.82, 0.96], [0.8, 0.965], [0.0, 0.965]], [0, 0, 0], 36);
    s.screen('orbit', 1.04, 0.65, [0, 0.968, 0, -Math.PI / 2]);
    s.add('glowBlue', new THREE.TorusGeometry(0.862, 0.007, 6, 48).rotateX(Math.PI / 2), [0, 0.925, 0]);
    p.solid([-0.72, 0, -0.72], [0.72, 0.965, 0.72]);
    hub.counters.push({ min: [-0.86, 0, -0.86], max: [0.86, 0.965, 0.86] });
    // Tall displays either side of the way east and west.
    for (const e of [-1, 1]) for (const m of [-1, 1]) {
      const at = p.atWall(hub, e < 0 ? 'w' : 'e', m * 2.6, 0);
      s.put(new Shape().box('black', 1.7, 0.95, 0.06, [0, 2.62, 0.04], 0.02, 2).screen(m < 0 ? 'orbit' : e < 0 ? 'air' : 'power', 1.62, 0.87, [0, 2.62, 0.0712]), at);
    }
    for (let i = -2; i <= 2; i++) if (i) p.box('hub', 'grey', [i * 2 - 0.05, y - 0.12, -4], [i * 2 + 0.05, y, 4]);
  }

  // ---- the cargo bay: decks along the north and south walls, a bridge between them, and two stairs
  const EDGE = 6.2, STAIR = 14.6, FOOT = 2.0, BX: [number, number] = [18.9, 20.5];
  const deck = (x: [number, number], z: [number, number]) => {
    p.box('cargo', 'plate', [x[0], DECK - 0.06, z[0]], [x[1], DECK, z[1]]);
    p.box('cargo', 'ceilingDark', [x[0], DECK - 0.2, z[0]], [x[1], DECK - 0.06, z[1]]);
    p.solid([x[0], DECK - 0.2, z[0]], [x[1], DECK, z[1]]);
  };
  const bay = p.fit('cargo');
  deck(BX, [-EDGE, EDGE]);
  for (const m of [-1, 1]) {
    deck([13, 27], m < 0 ? [-8, -EDGE] : [EDGE, 8]);
    p.box('cargo', 'yellow', [13, DECK - 0.24, m < 0 ? -EDGE : EDGE - 0.05], [27, DECK + 0.01, m < 0 ? -EDGE + 0.05 : EDGE]);
    rail(p, 'cargo', [STAIR, DECK, m * (EDGE + 0.05)], [BX[0], DECK, m * (EDGE + 0.05)]);
    rail(p, 'cargo', [BX[1], DECK, m * (EDGE + 0.05)], [26.96, DECK, m * (EDGE + 0.05)]);
    const e = m < 0 ? BX[0] + 0.05 : BX[1] - 0.05;
    rail(p, 'cargo', [e, DECK, -EDGE], [e, DECK, EDGE]);
    // Lamps under the deck, and struts that hold it.
    for (const x of [17.6, 22.4, 25.6]) bay.box('grey', 0.7, 0.05, 0.16, [x, DECK - 0.22, m * 7.1], 0.01).box('glowWarm', 0.62, 0.01, 0.1, [x, DECK - 0.247, m * 7.1], 0.003);
    for (const x of [15.3, 18.9, 22.5, 26.4]) bay.bar('metal', 0.04, [x, DECK - 0.2, m * (EDGE + 0.1)], [x, 1.9, m * 7.96], 10);
    // The stairs, solid underneath.
    const z0 = m * FOOT, z1 = m * EDGE, n = 17, going = (EDGE - FOOT) / n, rise = DECK / n;
    p.out.flights.push({ rise: DECK, run: EDGE - FOOT });
    for (let i = 1; i <= n; i++) {
      const a = z0 + m * (i - 1) * going, b = z0 + m * i * going, y = i * rise;
      p.box('cargo', 'plate', [13, y - 0.05, Math.min(a, b)], [STAIR, y, Math.max(a, b)]);
      p.box('cargo', 'lockersDark', [13, 0, Math.min(a, b)], [STAIR - 0.03, y - 0.05, Math.max(a, b)]);
      p.box('cargo', 'yellow', [13, y - 0.052, m > 0 ? a - 0.008 : a - 0.03], [STAIR + 0.002, y + 0.002, m > 0 ? a + 0.03 : a + 0.008]);
    }
    const r0 = z0 - (m * going) / 2, r1 = z1 - (m * going) / 2, quad = (za: number, zb: number, ya: number, yb: number): V3[] => [[13, ya, za], [STAIR, ya, za], [STAIR, yb, zb], [13, yb, zb]];
    p.solidWedge(quad(r0, r1, 0, 0), quad(r0, r1, 0, DECK));
    p.solid([13, 0, Math.min(r1, z1)], [STAIR, DECK, Math.max(r1, z1)]);
    rail(p, 'cargo', [STAIR - 0.05, 0.05, z0], [STAIR - 0.05, DECK, z1]);
    p.block(cargo, [13, STAIR + 0.1], [m * (FOOT - 0.9), z1]);
  }
  // The great outer door in the east wall, ribbed and striped.
  {
    const s = new Shape();
    s.slab('yellow', hole(roundRect(6.3, 4.85, 0.35), roundRect(5.7, 4.5, 0.25, 0.05)), 0.16, [0, 0, 0], 0.03);
    for (const e of [-1, 1]) {
      s.box('grey', 2.8, 4.45, 0.08, [e * 1.42, 2.28, 0.04], 0.02, 2);
      for (const y of [0.55, 1.5, 2.45, 3.4, 4.2]) s.box('white', 2.6, 0.16, 0.08, [e * 1.42, y, 0.11], 0.025, 2);
      for (const x of [0.55, 2.3]) s.box('white', 0.16, 4.2, 0.07, [e * x, 2.28, 0.105], 0.025, 2);
      s.label('hazard', 4.2, 0.2, [e * 0.14, 2.28, 0.0815, 0, 0, Math.PI / 2]);
      s.label(e < 0 ? 'bay1' : 'bay2', 0.78, 0.78, [e * 1.42, 2.94, 0.0815]);
      s.bar('metal', 0.05, [e * 2.62, 0.6, 0.2], [e * 2.62, 3.9, 0.2], 14);
      for (const y of [0.6, 2.2, 3.9]) s.box('darkMetal', 0.2, 0.22, 0.24, [e * 2.62, y, 0.12], 0.03, 2);
    }
    s.box('dark', 0.5, 0.3, 0.12, [0, 4.98, 0.06], 0.03, 2).box('glowRed', 0.36, 0.09, 0.02, [0, 4.98, 0.122], 0.006);
    s.label('bayName', 1.9, 0.48, [0, 5.5, 0.012]);
    s.put(new Shape().label('hazard', 6.2, 0.3, [0, 0.006, 0.55, -Math.PI / 2]));
    bay.put(s, p.atWall(cargo, 'e', 0, 0));
  }
  // The crane: two rails under the ceiling, a beam across them and a hook on its chains.
  for (const m of [-1, 1]) {
    bay.box('yellow', 14, 0.24, 0.16, [20, 6.12, m * 5.6], 0.02);
    for (let x = 14; x <= 26; x += 3) bay.box('grey', 0.14, 0.18, 0.14, [x, 6.32, m * 5.6], 0.02);
  }
  bay.box('yellow', 0.36, 0.34, 11.4, [23, 5.86, 0], 0.03, 2).label('hazard', 3.4, 0.2, [22.819, 5.86, 0, 0, -Math.PI / 2, 0]).box('grey', 0.7, 0.4, 0.9, [23, 5.62, 0.9], 0.05, 3).box('orange', 0.5, 0.3, 0.4, [23, 5.36, 0.9], 0.04, 3);
  for (const z of [0.82, 0.98]) bay.bar('darkMetal', 0.012, [23, 5.3, z], [23, 4.45, z], 6);
  bay.box('yellow', 0.16, 0.26, 0.24, [23, 4.35, 0.9], 0.04, 3).pipe('darkMetal', 0.028, [[23, 4.24, 0.9], [23, 4.12, 0.9], [23, 4.02, 0.97], [23, 3.93, 0.92], [23, 3.94, 0.82], [23, 4.0, 0.79]], [0, 0, 0], 10, 24);
  // Painted lanes on the floor.
  for (const z of [-1.5, 1.5]) p.box('cargo', 'yellow', [14.9, 0, z - 0.05], [26.2, 0.004, z + 0.05]);
  for (const x of [15.2, 18.7, 22.2, 25.7]) for (const m of [-1, 1]) p.box('cargo', 'grey', [x - 0.05, 2.48, m * 7.93 - 0.07], [x + 0.05, 6.4, m * 7.93 + 0.07]);

  // ---- built-in furniture
  p.bench(lab, [-14, -10.4], [-9.05, -8.3]);
  p.bench(medbay, [2.6, 5.4], [-8.95, -8.3], 0.92, 'lockersGreen');
  p.bench(comms, [10, 13.4], [-9.05, -8.3], 0.78, 'lockersDark');
  p.bench(galley, [2.6, 6.8], [8.3, 9.0], 0.92, 'lockersWarm');
  p.bench(wash, [-6.9, -4.6], [8.3, 8.9], 0.88);
  {
    // Taps and a mirror over the washbasins, screens over the desks, cupboards over the galley.
    const w = p.fit('hygiene');
    for (const x of [-6.3, -5.2]) w.turned('white', [[0.0, 0.005], [0.12, 0.005], [0.19, 0.02], [0.21, 0.04], [0.215, 0.03], [0.2, 0.0]], [x, 0.88, 8.62], 28).pipe('metal', 0.012, [[x, 0.88, 8.38], [x, 1.08, 8.38], [x, 1.12, 8.44], [x, 1.06, 8.52]], [0, 0, 0], 8, 18);
    w.box('grey', 2.1, 0.78, 0.03, [-5.75, 1.62, 8.316], 0.01).add('mirror', new THREE.PlaneGeometry(2.0, 0.68), [-5.75, 1.62, 8.3325]);
    const c = p.fit('comms');
    for (const [i, k] of (['camera', 'radar', 'power'] as Screen[]).entries()) c.box('dark', 0.78, 0.5, 0.05, [10.75 + i * 0.95, 1.5, -8.34], 0.015, 2).screen(k, 0.72, 0.44, [10.75 + i * 0.95, 1.5, -8.3662, 0, Math.PI, 0]);
    const g = p.fit('galley');
    for (let i = 0; i < 4; i++) g.box('white', 0.98, 0.56, 0.34, [3.1 + i * 1.05, 1.95, 8.47], 0.02, 2).pipe('blue', 0.01, [[2.92 + i * 1.05, 1.74, 8.64], [2.94 + i * 1.05, 1.74, 8.68], [3.26 + i * 1.05, 1.74, 8.68], [3.28 + i * 1.05, 1.74, 8.64]], [0, 0, 0], 6, 12, 0.1).label(i % 2 ? 'barcode' : 'tag', 0.2, 0.12, [3.1 + i * 1.05, 2.05, 8.6412]);
    const m = p.fit('medbay');
    for (let i = 0; i < 2; i++) m.box('white', 1.2, 0.5, 0.32, [3.3 + i * 1.3, 1.9, -8.46], 0.02, 2).label('medical', 0.2, 0.2, [3.3 + i * 1.3, 1.9, -8.6212, 0, Math.PI, 0]);
    const l = p.fit('lab');
    l.box('white', 3.4, 0.05, 0.34, [-12.2, 1.55, -8.47], 0.01).box('glowWhite', 3.0, 0.02, 0.05, [-12.2, 1.518, -8.5], 0.004);
    for (let i = 0; i < 9; i++) l.drum((['green', 'orange', 'white', 'blue'] as Stuff[])[i % 4]!, 0.05, 0.16 + (i % 3) * 0.04, [-13.6 + i * 0.35, 1.576, -8.47], 0.008, 16);
    // The outer door of the airlock.
    const a = p.fit('airlock'), at = p.atWall(airlock, 'n', -4.8, 0);
    const outer = new Shape().slab('orange', hole(roundRect(2.1, 2.3, 0.7, 0.12), roundRect(1.8, 2.0, 0.6, 0.27)), 0.12, [0, 0, 0], 0.025, 10).slab('white', roundRect(1.82, 2.02, 0.6, 0.26), 0.07, [0, 0, 0], 0.03, 10)
      .ring('metal', 0.3, 0.024, [0, 1.1, 0.2], 32, 10).drum('darkMetal', 0.06, 0.18, [0, 1.1, 0.05, Math.PI / 2], 0.01, 18).label('airlock', 0.8, 0.204, [0, 1.72, 0.0712]).label('hazard', 1.2, 0.08, [0, 0.55, 0.0712]);
    for (let i = 0; i < 4; i++) outer.bar('metal', 0.017, [0, 1.1, 0.2], [Math.cos(i * 1.571 + 0.4) * 0.3, 1.1 + Math.sin(i * 1.571 + 0.4) * 0.3, 0.2], 8);
    outer.box('dark', 0.24, 0.1, 0.06, [0, 2.4, 0.04], 0.01).box('glowRed', 0.16, 0.04, 0.02, [0, 2.4, 0.071], 0.004);
    a.put(outer, at);
    // Curtained bunk fronts high on the wall of the quarters.
    const q = p.fit('quarters');
    for (const x of [-13.2, -10.6]) q.box('white', 1.9, 0.62, 0.3, [x, 1.9, 8.45], 0.03, 2).box('clothBlue', 0.86, 0.5, 0.03, [x - 0.45, 1.9, 8.606], 0.012, 2).box('clothGrey', 0.86, 0.5, 0.03, [x + 0.45, 1.9, 8.606], 0.012, 2);
  }

  // ---- fittings, pipes and light
  p.cells.forEach((c, i) => {
    if (c.slant) services(p, c, 40 + i);
    if (c.kind !== 'garden' && c.kind !== 'cargo' && c.kind !== 'hub') fittings(p, c, 10 + i);
  });
  for (const z of [-10.3, 10.3]) {
    for (const x of [-20, 0, 20]) p.panel(z < 0 ? (x < 0 ? 'node_nw' : x ? 'node_ne' : 'node_n') : x < 0 ? 'node_sw' : x ? 'node_se' : 'node_s', x, z, 9, WHITE);
  }
  for (const x of [-15.2, -10.2]) {
    p.panel('lab', x, -10.3, 10, WHITE);
    p.panel('quarters', x, 10.3, 5.5, WARM, 'glowWarm');
  }
  p.panel('airlock', -4.8, -10.3, 10, WHITE);
  p.panel('hygiene', -4.8, 10.3, 9, WHITE);
  p.panel('medbay', 5.7, -10.3, 13, WHITE);
  p.panel('comms', 11.7, -10.3, 4, COOL, 'glowBlue');
  p.panel('comms', 15.6, -10.3, 4, COOL, 'glowBlue');
  p.panel('galley', 4.3, 10.3, 8, WARM, 'glowWarm');
  p.panel('galley', 8.2, 10.3, 7, WARM, 'glowWarm');
  p.panel('gym', 14.1, 10.3, 12, WHITE);
  p.panel('tunnel_w', -9.5, 0, 4.5, COOL, 'glowBlue');
  p.panel('tunnel_e', 9, 0, 4.5, COOL, 'glowBlue');
  p.panel('tunnel_n', 0, -6.15, 4, COOL, 'glowBlue', false);
  p.panel('tunnel_s', 0, 6.15, 4, COOL, 'glowBlue', false);
  p.lamp('hub', 0, 3.2, 0, 16, 9, WHITE);
  for (const x of [-3.6, 3.6]) p.lamp('hub', x, 3.2, 0, 5, 7, COOL);
  for (const [x, z] of [[-21.8, -3.6], [-21.8, 3.6], [-17.9, -3.6], [-17.9, 3.6], [-25.2, 0]] as const) p.lamp('greenhouse', x, 2.25, z, 15, 9, GROW);
  p.lamp('greenhouse', -15.2, 3.4, 0, 18, 13, WHITE);
  for (const x of [16.6, 24.2]) for (const z of [-3.2, 3.2]) {
    bay.box('grey', 0.9, 0.12, 0.5, [x, 6.1, z], 0.03, 2).box('glowWhite', 0.8, 0.02, 0.4, [x, 6.03, z], 0.006);
    p.lamp('cargo', x, 5.8, z, 42, 14, WHITE);
  }
  for (const m of [-1, 1]) for (const x of [17.6, 25.6]) p.lamp('cargo', x, DECK - 0.4, m * 7.1, 5, 6, WARM);
  p.out.lamps.sort((a, b) => b.intensity - a.intensity);

  // ---- starting places: hunters come in by the great door, props begin all round the ring
  for (const x of [23.9, 25.4]) for (const z of [-2.4, -0.8, 0.8, 2.4]) p.spawn('hunters', 'cargo', x, z, Math.PI / 2);
  const start: [string, number, number, number][] = [
    ['greenhouse', -23.5, -4, 0], ['greenhouse', -20, 4.4, 0], ['greenhouse', -15.6, -3.4, 1.57], ['node_nw', -20.6, -10.9, 0], ['lab', -12.4, -10.4, 1.57], ['airlock', -4.8, -10.2, 1.57],
    ['node_n', 0.4, -10.8, 0], ['medbay', 7.6, -10.6, 1.57], ['comms', 14, -10.4, 1.57], ['node_sw', -20.6, 10.9, 0], ['quarters', -13.9, 10.4, 1.57], ['hygiene', -4.6, 10.5, 1.57],
    ['node_s', 0.4, 10.8, 0], ['galley', 6.2, 10.2, -1.57], ['gym', 13.4, 10.2, 1.57], ['hub', -2, 1.2, 1.57],
  ];
  for (const [room, x, z, yaw] of start) p.spawn('props', room, x, z, yaw);
  space(p);

  const out = p.out;
  for (const c of p.cells) {
    out.rooms.push({
      id: c.id, kind: c.kind, name: c.name, min: c.min, max: c.max, counters: c.counters, blocked: c.blocked,
      openings: SIDES.flatMap((s) => c.holes[s].map((h) => ({ wall: s, from: h.from, to: h.to, kind: h.kind, ...(h.leadsTo && { leadsTo: h.leadsTo }) }))),
    });
  }
  out.extras = {
    tagline: 'In space, every locker listens.',
    description: 'Halcyon Station: a ring of tight modules round a command hub, with a glass-roofed greenhouse at one end and a two-level cargo bay at the other.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 270,
    look: {
      style: 'realistic', exposure: 1.2,
      skyTop: '#000103', skyHorizon: '#010204', fog: '#010204', fogNear: 450, fogFar: 460,
      sunColor: '#fff6ea', sunIntensity: 6, sunDir: out.sun,
      ambientSky: '#2b3440', ambientGround: '#15181c', ambientIntensity: 0.8,
    },
    rooms: out.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return out;
}

/** Puts the structure into a Builder. `material` gives the material for each kind of stuff. */
export function buildStation(b: Builder, s: Station, material: (id: Stuff) => Material): void {
  for (const x of s.boxes) {
    const { as, tint } = painted(x.stuff);
    b.slab(x.group, x.min, x.max, material(as), tileOf(x.stuff), x.turn, tint);
  }
  for (const w of s.wedges) {
    const { as, tint } = painted(w.stuff);
    b.wedge(w.group, w.bottom, w.top, material(as), tileOf(w.stuff), false, tint);
  }
  for (const { group, shape, at } of s.shapes) for (const [stuff, g] of (at ? new Shape().put(shape, at) : shape).parts) {
    const { as, tint } = painted(stuff);
    b.shape(group, material(as), welded(g), tint);
  }
  for (const a of s.solids) b.col('Station', a.min, a.max);
  for (const a of s.solidWedges) b.colWedge('Station', a.bottom, a.top);
  s.lamps.forEach((l, i) => b.lamp(`Lamp_${l.room}_${i}`, l.pos, l.color, l.intensity, l.range));
  for (const x of s.spawns.props) b.spawn('PROP', x.pos, x.yaw);
  for (const x of s.spawns.hunters) b.spawn('HUNTER', x.pos, x.yaw);
  b.scene.setExtras({ ...s.extras, lamps: s.lamps.map(({ pos, color, intensity, range }) => ({ pos, color, intensity, range })) });
}

/** Everything the structure is made of, so that the pictures can be fetched first. */
export const stuffOf = (s: Station): Set<Stuff> => new Set([...s.boxes.map((b) => b.stuff), ...s.wedges.map((w) => w.stuff), ...s.shapes.flatMap((x) => [...x.shape.parts.keys()])].map((id) => painted(id).as));
