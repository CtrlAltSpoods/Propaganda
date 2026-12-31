/**
 * Moonglow Mall as plain data. `planMall()` lays it out, `buildMall()` puts the
 * plan into a Builder. North is -Z.
 *
 *   ground   service corridor, with stairs up to the staff rooms
 *            arcade | records | toys | passage | electronics | fashion | loading bay
 *                   | the hall: escalators, fountain, big stair          | department
 *            video  | salon   | entrance      | books                    | store
 *   above    cinema | photo studio | passage | security | staff rooms
 *                   | gallery round the open middle      | food court
 *                                            | food court |
 *
 * A glass roof lies over the middle, and the low sun comes in through it.
 */
import type { Material } from '@gltf-transform/core';
import { type Drawing, drawing, pipe, plate, PRINT, type Rect, rounded, SCREENS, SIGNS, widthOf, word } from './mall_art.ts';
import { dice, lathe, panel, put, tube } from './market_art.ts';
import { type Builder, type Geometry, newGeometry, type V3 } from './kit.ts';

export interface Area { min: V3; max: V3 }

/** A colour as people write it, turned into amounts of light. */
export const c = (hex: string): V3 => [1, 3, 5].map((i) => {
  const v = parseInt(hex.slice(i, i + 2), 16) / 255;
  return Math.round((v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * 1000) / 1000;
}) as V3;

export const T = {
  white: c('#f4f0ea'), cream: c('#f2e4cc'), peach: c('#f3c3a4'), pink: c('#eea0b8'), rose: c('#d9607f'), teal: c('#4fb0ab'), mint: c('#a9dccb'), sky: c('#93bfe0'), lilac: c('#b9a2d8'),
  plum: c('#4b2f74'), night: c('#1f1838'), ink: c('#17131f'), sun: c('#f0b64c'), red: c('#c8322f'), blue: c('#2f5cb8'), navy: c('#22305e'), green: c('#2f8a5a'), grey: c('#9a979c'), dark: c('#3a373d'), sand: c('#d9bf98'), brown: c('#7a5236'), orange: c('#e07a34'),
} satisfies Record<string, V3>;

/** Colours of light, linear. */
export const NEON = {
  pink: [1, 0.07, 0.3], teal: [0.05, 0.85, 0.8], blue: [0.08, 0.3, 1], violet: [0.42, 0.14, 1], sun: [1, 0.5, 0.08], red: [1, 0.05, 0.04], green: [0.14, 1, 0.34], warm: [1, 0.8, 0.58], cool: [0.8, 0.92, 1],
} as const satisfies Record<string, V3>;
export type NeonColour = keyof typeof NEON;

interface Surface { scan?: string; tile: number; roughness: number; metal?: true; /** Without its own colour, for painting over. */ pale?: true }
/** What things are made of. Their colour is given piece by piece. */
export const SURFACES = {
  terrazzo: { scan: 'terrazzo_tiles', tile: 2.4, roughness: 0.75 },
  checker: { scan: 'terrazzo_tiles', tile: 1.2, roughness: 0.8 },
  carpet: { scan: 'velour_velvet', tile: 2.4, roughness: 1 },
  plaster: { scan: 'white_stucco', tile: 2.4, roughness: 1, pale: true },
  marble: { scan: 'marble_01', tile: 2.2, roughness: 0.8, pale: true },
  tiles: { scan: 'long_white_tiles', tile: 1.6, roughness: 0.8, pale: true },
  pile: { scan: 'velour_velvet', tile: 0.9, roughness: 1, pale: true },
  laminate: { scan: 'laminate_floor_02', tile: 2.2, roughness: 1 },
  walnut: { scan: 'walnut_veneer', tile: 1.6, roughness: 0.9 },
  shutter: { scan: 'painted_metal_shutter', tile: 1.8, roughness: 1, pale: true },
  concrete: { scan: 'concrete_wall_008', tile: 3, roughness: 1, pale: true },
  rubber: { scan: 'rubber_tiles', tile: 1.4, roughness: 1 },
  asphalt: { scan: 'asphalt_02', tile: 3, roughness: 1 },
  steel: { scan: 'metal_plate', tile: 1.5, roughness: 1 },
  paint: { tile: 1, roughness: 0.62 },
  gloss: { tile: 1, roughness: 0.24 },
  chrome: { tile: 1, roughness: 0.22, metal: true },
  brass: { tile: 1, roughness: 0.34, metal: true },
  glass: { tile: 1, roughness: 0.05 },
  water: { tile: 1.6, roughness: 0.08 },
} satisfies Record<string, Surface>;
export type SurfaceId = keyof typeof SURFACES;
/** Things with a picture, and things that shine by themselves. */
export type GlowId = `neon_${NeonColour}` | `halo_${NeonColour}` | 'signs' | 'screens' | 'print' | 'lightbox' | 'bulb' | 'dusk' | 'leaf' | 'bark';
export type Look = SurfaceId | GlowId;
const GLASS: V3 = [1, 1, 1];

export type RoomKind = 'hall' | 'gallery' | 'shop' | 'arcade' | 'passage' | 'service' | 'store' | 'entrance' | 'cinema' | 'office' | 'staff' | 'food';
export interface Room extends Area { id: string; kind: RoomKind; name: string }
export interface PlanLamp { pos: V3; color: V3; candela: number; range: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }
export interface PlanFitting { item: 'camera' | 'alarm' | 'duct' | 'plantA' | 'plantB' | 'plantC'; group: string; pos: V3; yaw: number; scale: number }

export interface Mall {
  rooms: Room[];
  boxes: { group: string; surface: SurfaceId; tint: V3; min: V3; max: V3; turn: boolean }[];
  wedges: { group: string; surface: SurfaceId; tint: V3; bottom: V3[]; top: V3[] }[];
  shapes: { group: string; look: Look; tint: V3 | null; g: Geometry }[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  /** Solid tops things may stand on, with the floor they rise from. */
  tops: Area[];
  flights: { name: string; rise: number; run: number }[];
  doorways: { name: string; width: number; height: number }[];
  fittings: PlanFitting[];
  palms: { pos: V3; height: number; yaw: number }[];
  lamps: PlanLamp[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Walls are 0.3 m thick, drawn as two halves so each side has its own face. */
const H = 0.15;
export const CEIL = 3.9, UP = 4.5, CEIL1 = 8.2;
const EAVES = 8.9, RIDGE = 11;
const HEAD = 2.45;
/** Half the length and width of the opening in the upper floor. */
const VX = 12.5, VZ = 3.6;

export interface Hole { a: number; b: number; y0: number; y1: number; /** Glazed: solid, though open to see through. */ glass?: true }
export type Paint = [surface: SurfaceId, tint: V3];
export type Face = [group: string, ...Paint] | null;

export class Plan {
  /** The colour of skirting boards and mouldings on plastered walls, or null for none. */
  skirt: V3 | null = T.white;
  readonly m: Mall = {
    rooms: [], boxes: [], wedges: [], shapes: [], solids: [], solidWedges: [], tops: [], flights: [], doorways: [], fittings: [], palms: [], lamps: [], spawns: { props: [], hunters: [] }, extras: {},
  };

  box(group: string, surface: SurfaceId, tint: V3, min: V3, max: V3, turn = false): void {
    if (min.some((v, i) => max[i]! - v < 1e-6)) return;
    this.m.boxes.push({ group, surface, tint, min, max, turn });
  }

  solid(min: V3, max: V3): void {
    if (min.some((v, i) => max[i]! - v < 1e-6)) return;
    this.m.solids.push({ min, max });
  }

  both(group: string, surface: SurfaceId, tint: V3, min: V3, max: V3, turn = false): void {
    this.box(group, surface, tint, min, max, turn);
    this.solid(min, max);
  }

  /** A solid top things are put on. */
  top(min: V3, max: V3): void {
    this.solid(min, max);
    this.m.tops.push({ min, max });
  }

  shape(group: string, look: Look, g: Geometry, tint: V3 | null = null): void {
    this.m.shapes.push({ group, look, tint: tint ?? (look in SURFACES || look === 'print' || look === 'leaf' || look === 'bark' ? [1, 1, 1] : null), g });
  }

  /** A box with soft edges, solid. */
  block(group: string, surface: SurfaceId, tint: V3, min: V3, max: V3, r = 0.03): void {
    this.shape(group, surface, rounded(min, max, r), tint);
    this.solid(min, max);
  }

  /** Corners in any order round the shape; they are turned anticlockwise here. */
  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    const area = top.reduce((n, p, i) => n + p[0] * top[(i + 1) % 4]![2] - top[(i + 1) % 4]![0] * p[2], 0);
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, tint: V3, bottom: V3[], top: V3[]): void {
    this.m.wedges.push({ group, surface, tint, ...this.turned(bottom, top) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.m.solidWedges.push(this.turned(bottom, top));
  }

  /**
   * A wall along X (`at` is its z) or along Z (`at` is its x), exactly from
   * `from` to `to`; walls along Z stop short by half a wall for the others.
   * `neg` is the face towards smaller numbers.
   */
  wall(axis: 'x' | 'z', at: number, from: number, to: number, y0: number, y1: number, neg: Face, pos: Face, holes: Hole[] = []): void {
    const a0 = axis === 'x' ? from : from + H, a1 = axis === 'x' ? to : to - H;
    const mine = holes.filter((h) => h.a < a1 && h.b > a0);
    const cuts = [...new Set([a0, a1, ...mine.flatMap((h) => [h.a, h.b])])].filter((v) => v >= a0 && v <= a1).sort((p, q) => p - q);
    const area = (p: number, q: number, ya: number, yb: number, d0: number, d1: number): [V3, V3] =>
      axis === 'x' ? [[p, ya, at + d0], [q, yb, at + d1]] : [[at + d0, ya, p], [at + d1, yb, q]];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const p = cuts[i]!, q = cuts[i + 1]!, here = mine.filter((h) => h.a < q - 1e-6 && h.b > p + 1e-6).sort((g, h) => g.y0 - h.y0);
      const runs = (list: Hole[], each: (ya: number, yb: number) => void) => {
        let y = y0;
        for (const h of list) {
          if (h.y0 > y) each(y, h.y0);
          y = Math.max(y, h.y1);
        }
        if (y1 > y) each(y, y1);
      };
      runs(here, (ya, yb) => {
        if (neg) this.box(neg[0], neg[1], neg[2], ...area(p, q, ya, yb, -H, 0));
        if (pos) this.box(pos[0], pos[1], pos[2], ...area(p, q, ya, yb, 0, H));
        // A skirting board along the foot of painted walls, and a moulding under their ceiling.
        for (const [face, out] of [[neg, -1], [pos, 1]] as const) if (face?.[1] === 'plaster' && this.skirt) {
          const skirt = this.skirt, strip = (lo: number, hi: number, deep: number) => this.box(face[0], 'paint', skirt, ...area(p, q, lo, hi, out < 0 ? -H - deep : H, out < 0 ? -H : H + deep));
          if (ya === y0) strip(ya, ya + 0.13, 0.016);
          if (yb === y1) strip(yb - 0.07, yb, 0.03);
        }
      });
      if (neg && pos) runs(here.filter((h) => !h.glass), (ya, yb) => this.solid(...area(p, q, ya, yb, -H, H)));
      else if (neg || pos) runs(here.filter((h) => !h.glass), (ya, yb) => this.solid(...area(p, q, ya, yb, neg ? -H : 0, neg ? 0 : H)));
    }
  }

  /** The brass frame and, if glazed, the pane of an opening in a whole wall. */
  frame(axis: 'x' | 'z', at: number, h: Hole, group: string, metal: Paint = ['brass', T.sand], floor = 0): void {
    const area = (p: number, q: number, ya: number, yb: number, d: number): [V3, V3] => (axis === 'x' ? [[p, ya, at - d], [q, yb, at + d]] : [[at - d, ya, p], [at + d, yb, q]]);
    const t = 0.05, d = H + 0.025;
    this.box(group, ...metal, ...area(h.a, h.a + t, h.y0, h.y1, d));
    this.box(group, ...metal, ...area(h.b - t, h.b, h.y0, h.y1, d));
    this.box(group, ...metal, ...area(h.a + t, h.b - t, h.y1 - t, h.y1, d));
    if (h.glass) {
      this.box(group, ...metal, ...area(h.a + t, h.b - t, h.y0, h.y0 + t, d));
      this.box(group, 'glass', GLASS, ...area(h.a + t, h.b - t, h.y0 + t, h.y1 - t, 0.01));
      const n = Math.floor((h.b - h.a) / 1.7);
      for (let i = 1; i <= n; i++) {
        const v = h.a + ((h.b - h.a) * i) / (n + 1);
        this.box(group, ...metal, ...area(v - 0.02, v + 0.02, h.y0 + t, h.y1 - t, 0.03));
      }
    } else if (h.y0 <= floor + 0.01) this.m.doorways.push({ name: `${axis}=${at} at ${(h.a + h.b) / 2}`, width: h.b - h.a - 2 * t, height: h.y1 - h.y0 - t });
  }

  room(id: string, kind: RoomKind, name: string, x: [number, number], z: [number, number], y: [number, number]): void {
    this.m.rooms.push({ id, kind, name, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] });
  }

  lamp(pos: V3, colour: NeonColour | V3, candela: number, range = 9): void {
    this.m.lamps.push({ pos, color: typeof colour === 'string' ? [...NEON[colour]] : colour, candela, range });
  }

  fit(item: PlanFitting['item'], group: string, pos: V3, yaw = 0, scale = 1): void {
    this.m.fittings.push({ item, group, pos, yaw, scale });
  }

  /** A glass railing with a brass rail on top, between two points. */
  rail(group: string, a: [number, number], b: [number, number], y: number, yb = y): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.5)), along = a[1] === b[1];
    const strip = (lo: number, hi: number, t: number, f0 = 0, f1 = 1): [V3[], V3[]] => {
      const at = (f: number, h: number, k: number): V3 => {
        const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
        return [x + (along ? 0 : k * t), y + (yb - y) * f + h, z + (along ? k * t : 0)];
      };
      const ring = (h: number): V3[] => [at(f0, h, -1), at(f1, h, -1), at(f1, h, 1), at(f0, h, 1)];
      return [ring(lo), ring(hi)];
    };
    for (let i = 0; i < n; i++) this.wedge(group, 'glass', GLASS, ...strip(0.08, 0.98, 0.006, (i + 0.02) / n, (i + 0.98) / n));
    for (let i = 0; i <= n; i++) {
      const f = i / n, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, yy = y + (yb - y) * f;
      this.box(group, 'chrome', T.white, [x - 0.02, yy, z - 0.02], [x + 0.02, yy + 1.02, z + 0.02]);
    }
    this.wedge(group, 'chrome', T.grey, ...strip(0, 0.09, 0.022));
    this.shape(group, 'brass', pipe([[a[0], y + 1.05, a[1]], [b[0], yb + 1.05, b[1]]], 0.034, 10), T.sun);
    this.solidWedge(...strip(0, 1.1, 0.04));
  }

  // ------------------------------------------------------------------ light

  /** A word or drawing in neon, its foot at `pos`, facing `yaw`. */
  neon(group: string, what: string | { icon: Drawing }, pos: V3, yaw: number, size: number, colour: NeonColour, o: { lamp?: number; halo?: false; fat?: number; most?: number } = {}): void {
    const s = typeof what === 'string' && o.most ? Math.min(size, (size * o.most) / widthOf(what, size)) : size;
    const lines = typeof what === 'string' ? word(what, s) : drawing(what.icon, s), wide = typeof what === 'string' ? widthOf(what, s) : s;
    const out: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], off = (d: number, y = 0): V3 => [pos[0] + out[0] * d, pos[1] + y, pos[2] + out[2] * d];
    this.shape(group, `neon_${colour}`, put(tube(lines, (o.fat ?? 1) * Math.max(0.013, Math.min(0.026, s * 0.04)), 0.05), pos, yaw));
    if (o.halo !== false) this.shape(group, `halo_${colour}`, put(panel(wide + s * 1.4, s * 2.4), off(0.012, s / 2), yaw));
    if (o.lamp) this.lamp(off(0.8, s / 2), colour, o.lamp);
  }

  /** A straight neon tube between two points. */
  strip(group: string, colour: NeonColour | 'bulb', a: V3, b: V3, r = 0.02): void {
    this.shape(group, colour === 'bulb' ? 'bulb' : `neon_${colour}`, pipe([a, b], r, 6, false));
  }

  /** A picture on a wall, its middle at `pos`. */
  picture(group: string, sheet: 'signs' | 'screens' | 'print', r: Rect, pos: V3, yaw: number, w: number, h: number, frame: Paint | null = ['paint', T.ink], thick = 0.04): void {
    const s = Math.sin(yaw), k = Math.cos(yaw), t = thick / 2;
    if (frame) {
      const g = rounded([-w / 2 - 0.03, -h / 2 - 0.03, -t], [w / 2 + 0.03, h / 2 + 0.03, t], 0.012);
      this.shape(group, frame[0], put(g, [pos[0] + s * t, pos[1], pos[2] + k * t], yaw), frame[1]);
    }
    const d = frame ? thick + 0.004 : 0.006;
    this.shape(group, sheet, put(panel(w, h, r), [pos[0] + s * d, pos[1], pos[2] + k * d], yaw));
  }

  /** Flat lights let into a ceiling, with a lamp under some. */
  lights(group: string, xs: readonly number[], zs: readonly number[], ceiling: number, colour: NeonColour, candela: number, along: 'x' | 'z' = 'x', every = 1): void {
    let i = 0;
    for (const x of xs) for (const z of zs) {
      const [w, d] = along === 'x' ? [0.6, 0.3] : [0.3, 0.6];
      this.box(group, 'paint', T.white, [x - w - 0.03, ceiling - 0.03, z - d - 0.03], [x + w + 0.03, ceiling, z + d + 0.03]);
      this.shape(group, 'lightbox', this.floorpiece([x - w, z - d], [x + w, z + d], ceiling - 0.032, true));
      if (i++ % every === 0) this.lamp([x, ceiling - 0.45, z], colour, candela);
    }
  }

  /** A level face, seen from above or, for ceilings, from below. */
  floorpiece(a: [number, number], b: [number, number], y: number, under = false): Geometry {
    const n = under ? -1 : 1;
    return { pos: [a[0], y, a[1], b[0], y, a[1], b[0], y, b[1], a[0], y, b[1]], nor: [0, n, 0, 0, n, 0, 0, n, 0, 0, n, 0], uv: [0, 0, 1, 0, 1, 1, 0, 1], idx: under ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2] };
  }

  /** A round lamp let into a ceiling. */
  spot(group: string, x: number, z: number, ceiling: number, colour: NeonColour = 'warm', candela = 0): void {
    this.shape(group, 'brass', put(lathe([[0.075, -0.02], [0.1, -0.02], [0.1, 0]], 14), [x, ceiling, z], 0), T.sand);
    this.shape(group, 'bulb', put(lathe([[0.001, -0.012], [0.075, -0.012]], 14), [x, ceiling, z], 0));
    if (candela) this.lamp([x, ceiling - 0.4, z], colour, candela);
  }

  // ------------------------------------------------------------------ fittings of a shop

  /** Boards on a frame, with a back if it stands against a wall: `back` says which side. */
  shelf(group: string, x: [number, number], z: [number, number], tops: number[], paint: Paint, o: { y?: number; back?: 'n' | 's' | 'e' | 'w'; high?: number } = {}): void {
    const y = o.y ?? 0, high = o.high ?? Math.max(...tops) + 0.5, t = 0.035, along = x[1] - x[0] > z[1] - z[0];
    const ends: [V3, V3][] = along ? [[[x[0], y, z[0]], [x[0] + t, y + high, z[1]]], [[x[1] - t, y, z[0]], [x[1], y + high, z[1]]]] : [[[x[0], y, z[0]], [x[1], y + high, z[0] + t]], [[x[0], y, z[1] - t], [x[1], y + high, z[1]]]];
    for (const [a, b] of ends) this.both(group, ...paint, a, b);
    for (const v of tops) {
      this.box(group, ...paint, [x[0], y + v - 0.03, z[0]], [x[1], y + v, z[1]]);
      this.top([x[0], y + v - 0.03, z[0]], [x[1], y + v, z[1]]);
    }
    if (o.back) {
      const [a, b]: [V3, V3] = o.back === 'n' ? [[x[0], y, z[0]], [x[1], y + high, z[0] + 0.02]] : o.back === 's' ? [[x[0], y, z[1] - 0.02], [x[1], y + high, z[1]]] : o.back === 'w' ? [[x[0], y, z[0]], [x[0] + 0.02, y + high, z[1]]] : [[x[1] - 0.02, y, z[0]], [x[1], y + high, z[1]]];
      this.both(group, ...paint, a, b);
    }
  }

  /** A counter with a closed front and an open back. `open` is the side you stand at to serve. */
  counter(group: string, x: [number, number], z: [number, number], open: 'n' | 's' | 'e' | 'w', front: Paint, top: Paint, h = 0.95, y = 0): void {
    const a: V3 = [x[0] - 0.04, y + h - 0.05, z[0] - 0.04], b: V3 = [x[1] + 0.04, y + h, z[1] + 0.04], t = 0.06;
    this.shape(group, top[0], rounded(a, b, 0.02), top[1]);
    this.top(a, b);
    const side = (p: V3, q: V3) => {
      this.both(group, ...front, p, q);
      this.box(group, 'paint', T.dark, [p[0] - 0.004, y, p[2] - 0.004], [q[0] + 0.004, y + 0.09, q[2] + 0.004]);
    };
    if (open !== 'n') side([x[0], y, z[0]], [x[1], y + h - 0.05, z[0] + t]);
    if (open !== 's') side([x[0], y, z[1] - t], [x[1], y + h - 0.05, z[1]]);
    if (open !== 'w') side([x[0], y, z[0]], [x[0] + t, y + h - 0.05, z[1]]);
    if (open !== 'e') side([x[1] - t, y, z[0]], [x[1], y + h - 0.05, z[1]]);
  }

  /** Goods packed tight on a board, too tight to hide among. `out` is the side they show. */
  goods(group: string, x: [number, number], z: [number, number], y: number, kind: 'books' | 'tapes' | 'toys' | 'covers' | 'folded' | 'cartons', out: 'n' | 's' | 'e' | 'w', seed: number, high = 0.3): void {
    const roll = dice(seed * 977 + 13), along = out === 'n' || out === 's', [a0, a1] = along ? x : z, [d0, d1] = along ? z : x;
    const colours = [T.red, T.blue, T.sun, T.green, T.plum, T.teal, T.rose, T.cream, T.orange, T.navy, T.pink, T.white];
    const yaw = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 }[out];
    const step = { books: 0.42, tapes: 0.42, toys: 0.3, covers: 0.32, folded: 0.36, cartons: 0.44 }[kind];
    const n = Math.max(1, Math.round((a1 - a0) / step)), w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const p = a0 + i * w, tall = kind === 'covers' ? 0.3 : kind === 'folded' ? high * (0.4 + roll() * 0.6) : high * (0.78 + roll() * 0.22), deep = 0.02 + roll() * 0.03;
      const front = out === 's' || out === 'e' ? d1 - deep : d0 + deep;
      const [e0, e1] = out === 's' || out === 'e' ? [d0, front] : [front, d1];
      const [u0, u1]: [V3, V3] = along ? [[p + 0.006, y, e0], [p + w - 0.006, y + tall, e1]] : [[e0, y, p + 0.006], [e1, y + tall, p + w - 0.006]];
      const tint = colours[Math.floor(roll() * colours.length)]!;
      if (kind === 'folded') {
        for (let k = 0; k * 0.05 < tall; k++) this.shape(group, 'pile', rounded([u0[0], y + k * 0.05, u0[2]], [u1[0], y + k * 0.05 + 0.047, u1[2]], 0.02), colours[Math.floor(roll() * colours.length)]!);
        continue;
      }
      this.box(group, 'paint', kind === 'covers' ? T.dark : kind === 'cartons' ? T.sand : tint, u0, u1);
      const face: Rect = kind === 'books' ? PRINT.spines : kind === 'tapes' ? PRINT.tapes : kind === 'cartons' ? PRINT.carton : kind === 'covers' ? PRINT[`cover${1 + Math.floor(roll() * 8)}` as 'cover1'] : [PRINT.toyRobot, PRINT.toyRocket, PRINT.toyGame, PRINT.toyBear][Math.floor(roll() * 4)]!;
      const flip = kind === 'books' || kind === 'tapes' ? roll() < 0.5 : false;
      const mid = (p + p + w) / 2, s = out === 's' || out === 'e' ? 0.002 : -0.002;
      this.shape(group, 'print', put(panel(w - 0.014, tall, flip ? [face[2], face[1], face[0], face[3]] : face), along ? [mid, y + tall / 2, front + s] : [front + s, y + tall / 2, mid], yaw), kind === 'books' || kind === 'tapes' ? tint.map((v) => Math.min(1, v * 1.15 + 0.03)) as V3 : [1, 1, 1]);
    }
    this.solid(along ? [a0, y, d0] : [d0, y, a0], along ? [a1, y + high * 0.95, d1] : [d1, y + high * 0.95, a1]);
  }

  /** Clothes on hangers along a rail, from `a` to `b` at height `y`. Drawn only. */
  clothes(group: string, a: [number, number], b: [number, number], y: number, seed: number, step = 0.085): void {
    const roll = dice(seed * 131 + 7), len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(len / step), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    this.shape(group, 'chrome', pipe([[a[0], y, a[1]], [b[0], y, b[1]]], 0.014, 8), T.white);
    const tints = [T.pink, T.teal, T.sun, T.lilac, T.rose, T.sky, T.white, T.plum, T.mint, T.orange, T.red];
    for (let i = 1; i < n; i++) {
      const f = i / n, w = 0.2 + roll() * 0.05, l = 0.62 + roll() * 0.42, flare = roll() * 0.07, tint = tints[Math.floor(i / 3 + roll() * 2) % tints.length]!;
      const g = plate([[-w - flare, -l], [w + flare, -l], [w * 0.8, -0.42], [w * 1.05, -0.12], [w * 1.0, -0.06], [0.06, -0.015], [-0.06, -0.015], [-w * 1.0, -0.06], [-w * 1.05, -0.12], [-w * 0.8, -0.42]], -0.012, 0.012);
      this.shape(group, 'pile', put(g, [a[0] + (b[0] - a[0]) * f, y - 0.03, a[1] + (b[1] - a[1]) * f], yaw + (roll() - 0.5) * 0.24), tint);
    }
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number, y = 0): void {
    this.m.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, room });
  }
}

export const door = (at: number, w = 1.6, y = 0, h = HEAD): Hole => ({ a: at - w / 2, b: at + w / 2, y0: y, y1: y + h });
export const pane = (a: number, b: number, y = 0, lo = 0.45): Hole => ({ a, b, y0: y + lo, y1: y + 2.8, glass: true });
export const open = (a: number, b: number, y = 0): Hole => ({ a, b, y0: y, y1: y + 2.8 });

export function planMall(): Mall {
  const p = new Plan();

  // ================================================================= rooms
  const G: [number, number] = [0, CEIL], U: [number, number] = [UP, CEIL1];
  p.room('atrium', 'hall', 'Fountain court', [-12, 12], [-3.1, 3.1], [0, 10.4]);
  p.room('hall_n', 'hall', 'North side', [-17.85, 17.85], [-6.85, -4.1], G);
  p.room('hall_s', 'hall', 'South side', [-17.85, 17.85], [4.1, 6.85], G);
  p.room('hall_w', 'hall', 'West end', [-17.85, -13], [-3.1, 3.1], G);
  p.room('hall_e', 'hall', 'East end', [13, 17.85], [-3.1, 3.1], G);
  p.room('arcade', 'arcade', 'Cosmic Coin', [-25.85, -18.15], [-16.05, -0.15], G);
  p.room('records', 'shop', 'Spin Cycle Records', [-17.85, -9.15], [-16.05, -7.15], G);
  p.room('toys', 'shop', 'Toy Rocket', [-8.85, -0.15], [-16.05, -7.15], G);
  p.room('passage', 'passage', 'Passage', [0.15, 2.85], [-16.05, -7.15], G);
  p.room('volt', 'shop', 'Volt Electronics', [3.15, 10.85], [-16.05, -7.15], G);
  p.room('fashion', 'shop', 'Big Shoulders', [11.15, 17.85], [-16.05, -7.15], G);
  p.room('loading', 'service', 'Loading bay', [18.15, 25.85], [-16.05, -7.15], G);
  p.room('corridor_w', 'service', 'Service corridor, west', [-25.85, -0.6], [-19.35, -16.35], G);
  p.room('corridor_e', 'service', 'Service corridor, east', [0.6, 25.85], [-19.35, -16.35], G);
  p.room('video', 'shop', 'Late Fee Video', [-25.85, -18.15], [0.15, 15.85], G);
  p.room('salon', 'shop', 'Hair Raisers', [-17.85, -7.15], [7.15, 15.85], G);
  p.room('entrance', 'entrance', 'Main entrance', [-6.85, 6.85], [8, 15.85], G);
  p.room('books', 'shop', 'Dog Ears Books', [7.15, 17.85], [7.15, 15.85], G);
  p.room('store', 'store', 'Fenworth department store', [18.15, 25.85], [-6.85, 15.85], G);
  p.room('gallery_n', 'gallery', 'Upper gallery, north', [-17.85, 17.85], [-6.85, -4.1], U);
  p.room('gallery_s', 'gallery', 'Upper gallery, south', [-17.85, 17.3], [4.1, 6.85], U);
  p.room('gallery_w', 'gallery', 'Upper gallery, west', [-17.85, -13], [-3.1, 3.1], U);
  p.room('gallery_e', 'gallery', 'Upper gallery, east', [13, 17.3], [-3.1, 3.1], U);
  p.room('cinema', 'cinema', 'Starlight Cinema', [-25.85, -9.15], [-16.05, -7.15], U);
  p.room('studio', 'shop', 'Say Cheese photo studio', [-8.85, -0.15], [-16.05, -7.15], U);
  p.room('passage_up', 'passage', 'Upper passage', [0.15, 2.85], [-16.05, -7.15], U);
  p.room('security', 'office', 'Security office', [3.15, 9.85], [-16.05, -7.15], U);
  p.room('staff', 'staff', 'Staff rooms', [10.15, 25.85], [-19.35, -7.15], U);
  p.room('food_s', 'food', 'Food court', [2.15, 25.85], [8, 15.85], U);
  p.room('food_e', 'food', 'Food court, east', [18.4, 25.85], [-6.85, 6.85], U);

  // ================================================================= floors, ceilings
  const floor = (group: string, paint: Paint, x: [number, number], z: [number, number], y = 0) => p.both(group, ...paint, [x[0], y - 0.1, z[0]], [x[1], y, z[1]]);
  const ceil = (group: string, tint: V3, x: [number, number], z: [number, number], y = CEIL) => p.both(group, 'plaster', tint, [x[0], y, z[0]], [x[1], y + (y === CEIL ? 0.5 : 0.3), z[1]]);
  const TERRAZZO: Paint = ['terrazzo', [1, 1, 1]];
  floor('hall', TERRAZZO, [-18, 18], [-7, 7]);
  floor('entrance', TERRAZZO, [-7, 7], [7, 16]);
  floor('arcade', ['carpet', [1, 1, 1]], [-26, -18], [-16.2, 0]);
  floor('records', ['laminate', [0.9, 0.85, 0.8]], [-18, -9], [-16.2, -7]);
  floor('toys', ['rubber', [6, 1.7, 2.2]], [-9, 0], [-16.2, -7]);
  floor('passage', TERRAZZO, [0, 3], [-16.2, -7]);
  floor('volt', ['pile', c('#5a6478')], [3, 11], [-16.2, -7]);
  floor('fashion', ['marble', T.white], [11, 18], [-16.2, -7]);
  floor('loading', ['concrete', c('#8d8b88')], [18, 26], [-16.2, -7]);
  floor('corridor', ['concrete', c('#a19c94')], [-26, 26], [-19.5, -16.2]);
  floor('video', ['pile', c('#2f4a8c')], [-26, -18], [0, 16]);
  floor('salon', ['checker', [1, 1, 1]], [-18, -7], [7, 16]);
  floor('books', ['pile', c('#3d6b4e')], [7, 18], [7, 16]);
  floor('store', ['marble', c('#f0dfd0')], [18, 26], [-7, 16]);
  for (const [g, t, x, z] of [
    ['arcade', c('#40366c'), [-26, -18], [-16.2, 0]], ['records', c('#4a4452'), [-18, -9], [-16.2, -7]], ['toys', T.white, [-9, 0], [-16.2, -7]], ['passage', T.cream, [0, 3], [-16.2, -7]], ['volt', T.white, [3, 11], [-16.2, -7]],
    ['fashion', T.white, [11, 18], [-16.2, -7]], ['loading', T.grey, [18, 26], [-16.2, -7]], ['video', T.white, [-26, -18], [0, 16]], ['salon', T.white, [-18, -7], [7, 16]], ['entrance', T.cream, [-7, 7], [7, 16]], ['books', T.cream, [7, 18], [7, 16]], ['store', T.white, [18, 26], [-7, 16]],
  ] as [string, V3, [number, number], [number, number]][]) ceil(g, t, x, z);
  // Hung ceilings: tiles in a thin white grid.
  for (const [g, x, z, y] of [['toys', [-9, 0], [-16.2, -7], CEIL], ['volt', [3, 11], [-16.2, -7], CEIL], ['fashion', [11, 18], [-16.2, -7], CEIL], ['video', [-26, -18], [0, 16], CEIL], ['salon', [-18, -7], [7, 16], CEIL], ['books', [7, 18], [7, 16], CEIL], ['store', [18, 26], [-7, 16], CEIL], ['studio', [-9, 0], [-16.2, -7], CEIL1], ['security', [3, 10], [-16.2, -7], CEIL1], ['staff', [10, 26], [-19.5, -7], CEIL1]] as [string, [number, number], [number, number], number][]) {
    for (let v = x[0] + 0.7; v < x[1] - 0.2; v += 1.2) p.box(g, 'paint', T.grey, [v - 0.013, y - 0.007, z[0] + H], [v + 0.013, y, z[1] - H]);
    for (let v = z[0] + 0.7; v < z[1] - 0.2; v += 1.2) p.box(g, 'paint', T.grey, [x[0] + H, y - 0.007, v - 0.013], [x[1] - H, y, v + 0.013]);
  }
  // The back stairs come up through the corridor's ceiling.
  const WX0 = 14.6, WX1 = 21.2, WZ = -17.85;
  for (const [x, z] of [[[-26, WX0], [-19.5, -16.2]], [[WX0, WX1], [WZ, -16.2]], [[WX1, 26], [-19.5, -16.2]]] as [[number, number], [number, number]][]) ceil('corridor', T.grey, x, z);
  // Undersides and floors of the gallery round the opening.
  for (const [x, z] of [[[-18, 18], [-7, -VZ]], [[-18, 18], [VZ, 7]], [[-18, -VX], [-VZ, VZ]], [[VX, 18], [-VZ, VZ]]] as [[number, number], [number, number]][]) {
    ceil('hall', T.cream, x, z);
    floor('gallery', TERRAZZO, x, z, UP);
    ceil('gallery', T.cream, x, z, CEIL1);
  }
  const upper: [string, Paint, V3, [number, number], [number, number]][] = [
    ['cinema', ['pile', c('#c23a52')], c('#8a4f7c'), [-26, -9], [-16.2, -7]], ['studio', ['laminate', [1, 0.95, 0.9]], T.white, [-9, 0], [-16.2, -7]], ['passage_up', TERRAZZO, T.cream, [0, 3], [-16.2, -7]],
    ['security', ['pile', c('#55606a')], T.white, [3, 10], [-16.2, -7]], ['food', ['checker', [1, 1, 1]], T.cream, [2, 26], [7, 16]], ['food', ['checker', [1, 1, 1]], T.cream, [18, 26], [-7, 7]],
  ];
  for (const [g, f, t, x, z] of upper) {
    floor(g, f, x, z, UP);
    ceil(g, t, x, z, CEIL1);
  }
  const lino: Paint = ['terrazzo', c('#c9d6cf')];
  for (const [x, z] of [[[10, 26], [WZ, -7]], [[10, WX0], [-19.5, WZ]], [[WX1, 26], [-19.5, WZ]]] as [[number, number], [number, number]][]) floor('staff', lino, x, z, UP);
  ceil('staff', T.white, [10, 26], [-19.5, -7], CEIL1);

  // ================================================================= walls, ground floor
  const inner = {
    arcade: ['arcade', 'plaster', c('#5c48ae')], records: ['records', 'plaster', c('#c9553f')], toys: ['toys', 'plaster', c('#f5cf5a')], passage: ['passage', 'tiles', T.mint], volt: ['volt', 'plaster', c('#dfe6ee')], fashion: ['fashion', 'plaster', c('#f2b9cc')],
    loading: ['loading', 'concrete', c('#a9a59e')], corridor: ['corridor', 'concrete', c('#b9b6ac')], video: ['video', 'plaster', c('#f0d9a8')], salon: ['salon', 'plaster', c('#8fd0cb')], entrance: ['entrance', 'plaster', T.peach], books: ['books', 'plaster', c('#e9d6b4')], store: ['store', 'plaster', c('#efdcd6')],
  } satisfies Record<string, NonNullable<Face>>;
  const F: Face = ['hall', 'plaster', c('#f3dfd0')];
  const x16 = [door(-22), door(-4.5), { ...door(1.5, 2) }, door(7), door(13, 1.6), door(23, 2.4, 0, 2.7)];
  for (const [r, a, b] of [['arcade', -26, -18], ['records', -18, -9], ['toys', -9, 0], ['passage', 0, 3], ['volt', 3, 11], ['fashion', 11, 18], ['loading', 18, 26]] as const) p.wall('x', -16.2, a, b, 0, CEIL, inner.corridor, inner[r], x16);
  const north = [pane(-17.3, -15.3), open(-14.9, -12.1), pane(-11.7, -9.6), pane(-8.4, -6.4), open(-6, -3), pane(-2.6, -0.6), open(0.4, 2.6), pane(3.6, 5.1), open(5.5, 8.5), pane(8.9, 10.4), pane(11.6, 12.6), open(13, 16), pane(16.4, 17.4)];
  for (const [r, a, b] of [['records', -18, -9], ['toys', -9, 0], ['passage', 0, 3], ['volt', 3, 11], ['fashion', 11, 18]] as const) p.wall('x', -7, a, b, 0, CEIL, inner[r], F, north);
  const back = [door(22, 1.8)];
  p.wall('x', -7, 18, 26, 0, CEIL, inner.loading, inner.store, back);
  p.wall('x', 0, -26, -18, 0, CEIL, inner.arcade, inner.video, []);
  const south = [pane(-17.4, -14.5), open(-14, -11), pane(-10.5, -7.6), pane(7.6, 10.5), open(11, 14), pane(14.5, 17.4)];
  p.wall('x', 7, -18, -7, 0, CEIL, F, inner.salon, south);
  p.wall('x', 7, 7, 18, 0, CEIL, F, inner.books, south);
  // The way in is open, under a beam on two pillars.
  p.box('hall', 'marble', T.pink, [-7, 3.2, 6.8], [7, CEIL, 7.2]);
  p.solid([-7, 3.2, 6.8], [7, CEIL, 7.2]);
  const doors: Hole[] = [{ a: -5.4, b: -0.2, y0: 0, y1: 2.9, glass: true }, { a: 0.2, b: 5.4, y0: 0, y1: 2.9, glass: true }];
  for (const [r, a, b] of [['video', -26, -18], ['salon', -18, -7], ['entrance', -7, 7], ['books', 7, 18], ['store', 18, 26]] as const) p.wall('x', 16, a, b, 0, CEIL, inner[r], null, doors);
  p.wall('x', -19.5, -26, 26, 0, CEIL, null, inner.corridor);
  const west = [open(-5, -2), pane(0.5, 1.6), open(2, 5), pane(5.4, 6.5), door(-12), door(12)];
  p.wall('z', -18, -16.2, -7, 0, CEIL, inner.arcade, inner.records, west);
  p.wall('z', -18, -7, 0, 0, CEIL, inner.arcade, F, west);
  p.wall('z', -18, 0, 7, 0, CEIL, inner.video, F, west);
  p.wall('z', -18, 7, 16, 0, CEIL, inner.video, inner.salon, west);
  p.wall('z', -9, -16.2, -7, 0, CEIL, inner.records, inner.toys, [door(-13)]);
  p.wall('z', 0, -16.2, -7, 0, CEIL, inner.toys, inner.passage);
  p.wall('z', 3, -16.2, -7, 0, CEIL, inner.passage, inner.volt);
  p.wall('z', 11, -16.2, -7, 0, CEIL, inner.volt, inner.fashion, [door(-13)]);
  const east = [pane(-6.4, -3.1), open(-2.5, 2.5), pane(3.1, 6.4), door(11.5, 1.8)];
  p.wall('z', 18, -16.2, -7, 0, CEIL, inner.fashion, inner.loading);
  p.wall('z', 18, -7, 7, 0, CEIL, F, inner.store, east);
  p.wall('z', 18, 7, 16, 0, CEIL, inner.books, inner.store, east);
  p.wall('z', -7, 7, 16, 0, CEIL, inner.salon, inner.entrance, [door(12)]);
  p.wall('z', 7, 7, 16, 0, CEIL, inner.entrance, inner.books, [door(12)]);
  for (const [r, a, b] of [['corridor', -19.5, -16.2], ['arcade', -16.2, 0], ['video', 0, 16]] as const) p.wall('z', -26, a, b, 0, CEIL, null, inner[r]);
  for (const [r, a, b] of [['corridor', -19.5, -16.2], ['loading', -16.2, -7], ['store', -7, 16]] as const) p.wall('z', 26, a, b, 0, CEIL, inner[r], null);
  // Joints where three walls meet, seen from the hall and inside long rooms.
  p.box('arcade', inner.arcade[1], inner.arcade[2], [-18.15, 0, -7.15], [-18, CEIL, -6.85]);
  for (const [g, x, z] of [['store', 18, 7]] as const) p.box(g, inner.store[1], inner.store[2], [x, 0, z - H], [x + H, CEIL, z + H]);

  const steel: Paint = ['paint', c('#5d6168')];
  for (const h of x16) p.frame('x', -16.2, h, 'corridor', steel);
  for (const h of north) p.frame('x', -7, h, 'hall');
  for (const h of back) p.frame('x', -7, h, 'loading', steel);
  for (const h of south) p.frame('x', 7, h, 'hall');
  for (const h of doors) p.frame('x', 16, h, 'entrance');
  for (const h of west.slice(0, 4)) p.frame('z', -18, h, 'hall');
  for (const h of west.slice(4)) p.frame('z', -18, h, 'records', steel);
  for (const h of east.slice(0, 3)) p.frame('z', 18, h, 'hall');
  p.frame('z', 18, east[3]!, 'store', steel);
  for (const [x, z, g] of [[-9, -13, 'toys'], [11, -13, 'volt'], [-7, 12, 'entrance'], [7, 12, 'entrance']] as const) p.frame('z', x, door(z), g, steel);

  // ================================================================= walls, upper floor
  const above = {
    cinema: ['cinema', 'pile', c('#b04a78')], studio: ['studio', 'plaster', c('#f1ece2')], passage: ['passage_up', 'tiles', T.peach], security: ['security', 'plaster', c('#c5ccd0')], staff: ['staff', 'plaster', c('#d5e2d8')], food: ['food', 'tiles', c('#f4d9dc')],
  } satisfies Record<string, NonNullable<Face>>;
  const FU: Face = ['gallery', 'plaster', c('#f3dfd0')];
  const northUp = [open(-15.2, -11.8, UP), pane(-8.4, -6.5, UP), open(-6, -3.4, UP), pane(-2.9, -0.6, UP), open(0.4, 2.6, UP), door(6.5, 1.6, UP), door(14, 1.6, UP), door(22, 1.8, UP)];
  p.wall('x', -7, -26, -18, UP, CEIL1, above.cinema, null);
  for (const [r, a, b] of [['cinema', -18, -9], ['studio', -9, 0], ['passage', 0, 3], ['security', 3, 10], ['staff', 10, 18]] as const) p.wall('x', -7, a, b, UP, CEIL1, above[r], FU, northUp);
  p.wall('x', -7, 18, 26, UP, CEIL1, above.staff, above.food, northUp);
  for (const [r, a, b] of [['cinema', -26, -9], ['studio', -9, 0], ['passage', 0, 3], ['security', 3, 10]] as const) p.wall('x', -16.2, a, b, UP, CEIL1, null, above[r]);
  p.wall('x', -19.5, 10, 26, UP, CEIL1, null, above.staff);
  p.wall('z', -26, -16.2, -7, UP, CEIL1, null, above.cinema);
  p.wall('z', -9, -16.2, -7, UP, CEIL1, above.cinema, above.studio, [door(-13, 1.6, UP)]);
  p.wall('z', 0, -16.2, -7, UP, CEIL1, above.studio, above.passage, [door(-11, 1.6, UP)]);
  p.wall('z', 3, -16.2, -7, UP, CEIL1, above.passage, above.security, [door(-13, 1.6, UP)]);
  p.wall('z', 10, -16.2, -7, UP, CEIL1, above.security, above.staff, [door(-9.4, 1.6, UP)]);
  p.wall('z', 10, -19.5, -16.2 + 2 * H, UP, CEIL1, null, above.staff);
  p.wall('z', 26, -19.5, -7, UP, CEIL1, above.staff, null);
  p.wall('z', 26, -7, 16, UP, CEIL1, above.food, null);
  p.wall('x', 16, 2, 26, UP, CEIL1, above.food, null);
  p.wall('z', 2, 7 - 2 * H, 16, UP, CEIL1, null, above.food);
  p.wall('z', -18, -7, 7, UP, CEIL1, null, FU);
  p.wall('x', 7, -18, 2, UP, CEIL1, FU, null);
  for (const [i, h] of northUp.entries()) p.frame('x', -7, h, i < 7 ? 'gallery' : 'food', i < 5 ? undefined : steel, UP);
  for (const [x, z, g] of [[-9, -13, 'cinema'], [0, -11, 'passage_up'], [3, -13, 'passage_up'], [10, -9.4, 'security']] as const) p.frame('z', x, door(z, 1.6, UP), g, steel, UP);

  // ================================================================= the open middle
  // Edge of the upper floor: a band of pink marble with a neon tube along its foot.
  const edge = (a: V3, b: V3) => p.box('hall', 'marble', T.pink, a, b);
  edge([-VX, CEIL - 0.12, -VZ], [VX, UP + 0.03, -VZ + 0.05]);
  edge([-VX, CEIL - 0.12, VZ - 0.05], [VX, UP + 0.03, VZ]);
  for (const s of [-1, 1]) for (const [z0, z1] of [[-VZ, -1.75], [1.75, VZ]] as const) edge([s * VX - (s > 0 ? 0.05 : 0), CEIL - 0.12, z0], [s * VX + (s > 0 ? 0 : 0.05), UP + 0.03, z1]);
  for (const [y, k] of [[CEIL + 0.02, 'pink'], [CEIL + 0.12, 'teal']] as const) {
    for (const s of [-1, 1]) p.strip('hall_neon', k, [-VX, y, s * (VZ - 0.09)], [VX, y, s * (VZ - 0.09)], 0.022);
  }
  p.rail('gallery', [-VX - 0.06, -VZ - 0.08], [VX + 0.06, -VZ - 0.08], UP);
  p.rail('gallery', [-VX - 0.06, VZ + 0.08], [VX + 0.06, VZ + 0.08], UP);
  for (const s of [-1, 1]) for (const t of [-1, 1]) p.rail('gallery', [s * (VX + 0.08), t * VZ], [s * (VX + 0.08), t * 1.74], UP);

  // Round pillars with brass rings, from floor to roof.
  const pillar = lathe([[0.36, 0], [0.36, 0.1], [0.3, 0.13], [0.28, 0.16], [0.28, 3.55], [0.3, 3.6], [0.4, 3.78], [0.42, CEIL]], 24), up = lathe([[0.34, 0], [0.34, 0.08], [0.27, 0.12], [0.26, 0.16], [0.26, 3.3], [0.28, 3.36], [0.38, 3.55], [0.4, CEIL1 - UP]], 24);
  const ring = (r: number) => lathe([[r, -0.035], [r + 0.02, -0.03], [r + 0.024, 0], [r + 0.02, 0.03], [r, 0.035]], 24);
  for (const x of [-12.1, -4.4, 4.4, 12.1]) for (const s of [-1, 1]) {
    const z = s * (VZ + 0.62);
    p.shape('pillars', 'marble', put(pillar, [x, 0, z], 0), T.white);
    p.shape('pillars', 'marble', put(up, [x, UP, z], 0), T.white);
    for (const y of [0.3, 3.4]) p.shape('pillars', 'brass', put(ring(0.28), [x, y, z], 0), T.sun);
    for (const y of [UP + 0.3, UP + 3.2]) p.shape('pillars', 'brass', put(ring(0.26), [x, y, z], 0), T.sun);
    p.solid([x - 0.27, 0, z - 0.27], [x + 0.27, CEIL, z + 0.27]);
    p.solid([x - 0.25, UP, z - 0.25], [x + 0.25, CEIL1, z + 0.25]);
  }

  // Glass roof: a white frame, panes, and an invisible lid, as nobody gets out.
  const W: Paint = ['paint', T.white];
  for (const s of [-1, 1]) {
    p.box('roof', ...W, [-VX - 0.2, CEIL1, s * VZ - (s < 0 ? 0.2 : 0)], [VX + 0.2, EAVES, s * VZ + (s > 0 ? 0.2 : 0)]);
    p.box('roof', ...W, [s * VX - (s < 0 ? 0.2 : 0), CEIL1, -VZ], [s * VX + (s > 0 ? 0.2 : 0), EAVES, VZ]);
    p.shape('roof', 'glass', { pos: [-VX, EAVES, s * VZ, VX, EAVES, s * VZ, VX, RIDGE, 0, -VX, RIDGE, 0], nor: Array.from({ length: 4 }, () => [0, -0.86, -s * 0.5]).flat(), uv: [0, 0, 1, 0, 1, 1, 0, 1], idx: s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3] });
    p.box('roof', ...W, [s * VX - 0.06, EAVES, -VZ], [s * VX + 0.06, EAVES + 0.1, VZ]);
    p.box('roof', ...W, [s * VX - 0.05, EAVES, -0.05], [s * VX + 0.05, RIDGE, 0.05]);
  }
  for (let i = 0; i <= 10; i++) {
    const x = -VX + i * 2.5;
    for (const s of [-1, 1]) p.shape('roof', 'paint', pipe([[x, EAVES, s * VZ], [x, RIDGE, 0]], 0.06, 8), T.white);
    if (i % 2 === 0) p.shape('roof', 'paint', pipe([[x, EAVES + 0.05, -VZ], [x, EAVES + 0.05, VZ]], 0.035, 8), T.white);
  }
  for (const f of [0, 0.5]) for (const s of [-1, 1]) p.shape('roof', 'paint', pipe([[-VX, EAVES + (RIDGE - EAVES) * (1 - f), s * VZ * f], [VX, EAVES + (RIDGE - EAVES) * (1 - f), s * VZ * f]], f ? 0.04 : 0.07, 8), T.white);
  p.solid([-VX - 0.2, RIDGE, -VZ - 0.2], [VX + 0.2, RIDGE + 0.3, VZ + 0.2]);
  for (const s of [-1, 1]) {
    p.solid([-VX, CEIL1, s * (VZ + 0.1) - 0.1], [VX, RIDGE, s * (VZ + 0.1) + 0.1]);
    p.solid([s * (VX + 0.1) - 0.1, CEIL1, -VZ], [s * (VX + 0.1) + 0.1, RIDGE, VZ]);
  }

  // ================================================================= ways up
  escalators(p);
  // The big stair at the east end.
  {
    const x0 = 5.3, n = 27, run = (VX - x0) / n, rise = UP / n, w = 1.6;
    for (let i = 0; i < n; i++) {
      const a = x0 + run * i, y = rise * (i + 1);
      p.box('stair', 'terrazzo', [1, 1, 1], [a, y - rise - 0.05, -w], [a + run + 0.02, y, w]);
      p.box('stair', 'brass', T.sun, [a - 0.004, y - 0.03, -w], [a + 0.02, y + 0.003, w]);
    }
    const slant = (lo: number, hi: number, wa: number, wb: number): [V3[], V3[]] => [[[x0, lo, wa], [VX, UP + lo, wa], [VX, UP + lo, wb], [x0, lo, wb]], [[x0, hi, wa], [VX, UP + hi, wa], [VX, UP + hi, wb], [x0, hi, wb]]];
    for (const s of [-1, 1]) p.wedge('stair', 'marble', T.pink, ...slant(-0.42, 0.2, s < 0 ? -w - 0.08 : w, s < 0 ? -w : w + 0.08));
    p.wedge('stair', 'plaster', T.cream, ...slant(-0.4, -0.2, -w, w));
    p.solidWedge(...slant(-0.4, 0, -w - 0.08, w + 0.08));
    for (const s of [-1, 1]) {
      p.rail('stair', [x0, s * (w + 0.04)], [VX, s * (w + 0.04)], 0.05, UP + 0.05);
      p.strip('hall_neon', 'teal', [x0, -0.1, s * (w + 0.1)], [VX, UP - 0.1, s * (w + 0.1)], 0.016);
    }
    p.m.flights.push({ name: 'big stair', rise: UP, run: VX - x0 });
  }
  // Back stairs in the corridor.
  {
    const x0 = 14, x1 = WX1, n = 27, run = (x1 - x0) / n, z0 = -19.35, z1 = WZ;
    for (let i = 0; i < n; i++) p.box('corridor', 'concrete', c('#8f8b84'), [x0 + run * i, 0, z0], [x0 + run * (i + 1), (UP * (i + 1)) / n, z1]);
    p.solidWedge([[x0, -0.05, z0], [x1, -0.05, z0], [x1, -0.05, z1], [x0, -0.05, z1]], [[x0, 0, z0], [x1, UP, z0], [x1, UP, z1], [x0, 0, z1]]);
    p.shape('corridor', 'paint', pipe([[x0, 0.95, z1 - 0.03], [x1, UP + 0.95, z1 - 0.03]], 0.025, 8), T.sun);
    p.shape('corridor', 'paint', pipe([[x0, 0, z1 - 0.03], [x0, 0.95, z1 - 0.03]], 0.025, 8), T.sun);
    p.solidWedge([[x0, 0, z1 - 0.05], [x1 - 4, UP - 2.5, z1 - 0.05], [x1 - 4, UP - 2.5, z1], [x0, 0, z1]], [[x0, 1, z1 - 0.05], [x1 - 4, UP - 1.5, z1 - 0.05], [x1 - 4, UP - 1.5, z1], [x0, 1, z1]]);
    p.m.flights.push({ name: 'back stairs', rise: UP, run: x1 - x0 });
    p.rail('staff', [WX0 - 0.06, WZ + 0.06], [WX1, WZ + 0.06], UP);
    p.rail('staff', [WX0 - 0.06, -19.35], [WX0 - 0.06, WZ + 0.06], UP);
    p.box('staff', 'concrete', T.grey, [WX0, CEIL, WZ], [WX1, UP, WZ + 0.02]);
  }

  fountain(p);
  dressHall(p);
  dressShops(p);
  dressUpstairs(p);

  // ================================================================= starting places
  for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [10.2, 12.4]) p.spawn('hunters', 'entrance', x, z, 0);
  p.spawn('props', 'arcade', -22, -8.2, Math.PI);
  p.spawn('props', 'records', -12.4, -11.4, 0);
  p.spawn('props', 'toys', -4.4, -11.6, 0);
  p.spawn('props', 'volt', 7, -10.8, 0);
  p.spawn('props', 'fashion', 14.4, -11.4, 0);
  p.spawn('props', 'loading', 21.6, -11, Math.PI);
  p.spawn('props', 'corridor_w', -14, -17.6, -Math.PI / 2);
  p.spawn('props', 'video', -21.8, 9.6, 0);
  p.spawn('props', 'salon', -12.4, 11.4, Math.PI);
  p.spawn('props', 'books', 12.4, 10.2, Math.PI);
  p.spawn('props', 'store', 22, 5.2, Math.PI);
  p.spawn('props', 'cinema', -14, -10.6, 0, UP);
  p.spawn('props', 'studio', -4.6, -10.4, 0, UP);
  p.spawn('props', 'security', 7.4, -12.6, 0, UP);
  p.spawn('props', 'staff', 16.4, -12.4, 0, UP);
  p.spawn('props', 'food_e', 21.4, 0.4, Math.PI / 2, UP);

  const m = p.m;
  // The game's own reader keeps the sixteen brightest.
  m.lamps.sort((a, b) => b.candela - a.candela);
  m.extras = {
    tagline: 'Everything must go. Somebody has to find it first.',
    description: 'A shopping mall on a golden evening in the eighties: two floors round a fountain under a glass roof, with an arcade, a video shop, a cinema, a food court, and corridors only the staff should know.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 230,
    look: {
      style: 'realistic', exposure: 1,
      skyTop: '#5f86c8', skyHorizon: '#ffc59a', fog: '#f0c8b0', fogNear: 60, fogFar: 260,
      sunColor: '#ffd9a0', sunIntensity: 5, sunDir: [0.35, 0.85, 0.3],
      ambientSky: '#c8c4e0', ambientGround: '#c8a890', ambientIntensity: 1,
    },
    rooms: m.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return m;
}

/** Two moving stairs side by side, standing still for the evening. */
function escalators(p: Plan): void {
  const x0 = -5.3, x1 = -VX, g = 'escalators', rubber = c('#26252a');
  const slant = (lo: number, hi: number, wa: number, wb: number): [V3[], V3[]] => [[[x0, lo, wa], [x1, UP + lo, wa], [x1, UP + lo, wb], [x0, lo, wb]], [[x0, hi, wa], [x1, UP + hi, wa], [x1, UP + hi, wb], [x0, hi, wb]]];
  const n = 22, run = (x1 - x0) / n, rise = UP / n;
  for (const [z0, z1] of [[-1.36, -0.2], [0.2, 1.36]] as const) {
    for (let i = 0; i < n; i++) {
      const a = x0 + run * i, y = rise * (i + 1);
      p.box(g, 'chrome', c('#8a8a90'), [a + run, y - rise - 0.06, z0], [a, y, z1]);
      p.box(g, 'paint', T.sun, [a - 0.03, y - 0.004, z0], [a + 0.002, y + 0.002, z1]);
      for (const z of [z0, z1 - 0.04]) p.box(g, 'paint', T.sun, [a + run, y - 0.004, z], [a, y + 0.002, z + 0.04]);
      // Grooves in the treads.
      for (let k = 1; k < 9; k++) p.box(g, 'paint', T.ink, [a + run, y - 0.002, z0 + (k * (z1 - z0)) / 9 - 0.012], [a - 0.04, y + 0.001, z0 + (k * (z1 - z0)) / 9 + 0.012]);
    }
    for (const [a, b, y] of [[x0, x0 + 1.1, 0], [x1 - 1, x1, UP]] as const) p.box(g, 'steel', [0.8, 0.8, 0.85], [a, y - 0.02, z0], [b, y + 0.006, z1]);
  }
  p.wedge(g, 'chrome', c('#b9b4b8'), ...slant(-0.95, -0.12, -1.6, 1.6));
  p.solidWedge(...slant(-0.95, 0, -1.6, 1.6));
  for (const z of [-1.48, 0, 1.48]) {
    const w = z ? 0.12 : 0.2;
    const parts: [number, number, number, number][] = [[x0 + 0.9, 0, x0, 0], [x0, 0, x1, UP], [x1, UP, x1 - 0.8, UP]];
    const prism = (lo: number, hi: number, t: number, [xa, ya, xb, yb]: [number, number, number, number]): [V3[], V3[]] => [[[xa, ya + lo, z - t], [xb, yb + lo, z - t], [xb, yb + lo, z + t], [xa, ya + lo, z + t]], [[xa, ya + hi, z - t], [xb, yb + hi, z - t], [xb, yb + hi, z + t], [xa, ya + hi, z + t]]];
    for (const q of parts) {
      p.wedge(g, 'chrome', T.white, ...prism(-0.12, 0.2, w, q));
      p.wedge(g, 'glass', GLASS, ...prism(0.2, 0.9, 0.01, q));
      p.solidWedge(...prism(-0.1, 1, w, q));
    }
    const curl = (x: number, y: number, s: number): V3[] => Array.from({ length: 7 }, (_, i): V3 => [x + s * Math.sin((i / 6) * Math.PI) * 0.34, y + 0.6 - Math.cos((i / 6) * Math.PI) * 0.34, z]);
    p.shape(g, 'gloss', pipe([...curl(x0 + 0.9, 0, 1), [x0, 0.94, z], [x1, UP + 0.94, z], ...curl(x1 - 0.8, UP, -1).reverse()], 0.045, 10), rubber);
    if (z) p.strip('hall_neon', 'pink', [x0, 0.24, z - Math.sign(z) * 0.1], [x1, UP + 0.24, z - Math.sign(z) * 0.1], 0.012);
  }
  p.m.flights.push({ name: 'escalators', rise: UP, run: x0 - x1 });
}

/** The heart of the place: a round basin with a seat for its rim, three bowls, and water in the air. */
function fountain(p: Plan): void {
  const g = 'fountain', R = 2.4, n = 16;
  p.shape(g, 'terrazzo', lathe([[R + 0.02, 0], [R + 0.02, 0.4], [R + 0.06, 0.42]], 48));
  p.shape(g, 'marble', lathe([[R + 0.06, 0.42], [R + 0.08, 0.46], [R + 0.06, 0.5], [R - 0.44, 0.5], [R - 0.46, 0.48], [R - 0.46, 0.1]], 48), T.pink);
  p.shape(g, 'tiles', flipped(lathe([[0.001, 0.1], [R - 0.4, 0.1]], 48)), T.teal);
  p.shape(g, 'water', flipped(lathe([[0.3, 0.36], [R - 0.45, 0.36]], 48)));
  p.shape('hall_neon', 'neon_teal', torus(R - 0.5, 0.42, 0.016));
  p.shape('hall_neon', 'neon_pink', torus(R + 0.05, 0.36, 0.016));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, at = (t: number, r: number, y: number): V3 => [Math.cos(t) * r, y, Math.sin(t) * r];
    p.solidWedge([at(a, R - 0.46, 0), at(a, R + 0.06, 0), at(b, R + 0.06, 0), at(b, R - 0.46, 0)], [at(a, R - 0.46, 0.5), at(a, R + 0.06, 0.5), at(b, R + 0.06, 0.5), at(b, R - 0.46, 0.5)]);
  }
  p.solid([-1.95, 0, -1.95], [1.95, 0.1, 1.95]);
  // Bowls on a stem.
  p.shape(g, 'marble', lathe([[0.42, 0.1], [0.42, 0.5], [0.3, 0.56], [0.16, 0.64], [0.14, 1], [0.2, 1.06], [0.3, 1.1], [0.95, 1.24], [1.02, 1.34], [0.97, 1.36], [0.85, 1.3], [0.16, 1.24], [0.11, 1.34], [0.1, 1.75], [0.16, 1.82], [0.5, 1.9], [0.56, 1.98], [0.52, 2], [0.42, 1.95], [0.08, 1.92], [0.05, 2.05], [0.001, 2.06]], 36), T.white);
  for (const [r, y] of [[1.02, 1.33], [0.56, 1.97], [0.42, 0.5]] as const) p.shape(g, 'brass', torus(r, y, 0.02), T.sun);
  p.solid([-0.38, 0, -0.38], [0.38, 1.1, 0.38]);
  p.solid([-0.75, 1.1, -0.75], [0.75, 1.36, 0.75]);
  p.solid([-0.4, 1.36, -0.4], [0.4, 2, 0.4]);
  for (const [r, y] of [[0.93, 1.33], [0.5, 1.975]] as const) p.shape(g, 'water', flipped(lathe([[0.1, y], [r, y]], 32)));
  // Falling water: thin clear threads from every rim, and arcs in from the edge.
  for (const [k, r, y0, y1] of [[26, 1.03, 1.33, 0.36], [16, 0.57, 1.97, 1.34]] as const) for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2 + (i % 3) * 0.04, d = y0 - y1;
    p.shape(g, 'water', pipe(Array.from({ length: 6 }, (_, j): V3 => { const t = j / 5, q = r + 0.16 * Math.sqrt(t) * Math.sqrt(d); return [Math.cos(a) * q, y0 - d * t, Math.sin(a) * q]; }), (t) => 0.012 + t * 0.006, 5, false));
  }
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    p.shape(g, 'water', pipe(Array.from({ length: 11 }, (_, j): V3 => { const t = j / 10, q = 1.86 - t * 0.7; return [Math.cos(a) * q, 0.38 + 4 * 1.05 * t * (1 - t) * (1 - t * 0.12), Math.sin(a) * q]; }), (t) => 0.011 + t * 0.009, 5, false));
  }
  p.lamp([0, 0.7, 0], 'teal', 7, 6);
  for (const s of [-1, 1]) p.lamp([s * 1.2, 2.6, 0], 'warm', 6, 9);
}

export const flipped = (g: Geometry): Geometry => {
  const up = g.nor[1]! > 0;
  if (up) return g;
  const out: Geometry = { ...g, nor: g.nor.map((v) => -v), idx: [] };
  for (let i = 0; i < g.idx.length; i += 3) out.idx.push(g.idx[i]!, g.idx[i + 2]!, g.idx[i + 1]!);
  for (let i = 0; i < out.uv.length / 2; i++) {
    out.uv[i * 2] = g.pos[i * 3]! / 1.6;
    out.uv[i * 2 + 1] = g.pos[i * 3 + 2]! / 1.6;
  }
  return out;
};
export function torus(r: number, y: number, t: number, at: [number, number] = [0, 0]): Geometry {
  return pipe(Array.from({ length: 41 }, (_, i): V3 => [at[0] + Math.cos((i / 40) * Math.PI * 2) * r, y, at[1] + Math.sin((i / 40) * Math.PI * 2) * r]), t, 6, false);
}

/** Beds, benches, shop names, hangings: everything in the hall and its galleries that nobody can pick up. */
function dressHall(p: Plan): void {
  // Beds with palms round the fountain, and low ones by the pillars.
  const bed = (x: number, z: number, w: number, d: number, y = 0, palm = 0) => {
    const h = 0.5, g = y ? 'gallery' : 'hall';
    p.shape(g, 'terrazzo', rounded([x - w / 2, y, z - d / 2], [x + w / 2, y + h - 0.05, z + d / 2], 0.03));
    p.shape(g, 'marble', rounded([x - w / 2 - 0.05, y + h - 0.07, z - d / 2 - 0.05], [x + w / 2 + 0.05, y + h, z + d / 2 + 0.05], 0.025), T.pink);
    p.box(g, 'concrete', c('#3a2a20'), [x - w / 2 + 0.08, y + h - 0.02, z - d / 2 + 0.08], [x + w / 2 - 0.08, y + h + 0.012, z + d / 2 - 0.08]);
    p.solid([x - w / 2 - 0.05, y, z - d / 2 - 0.05], [x + w / 2 + 0.05, y + h, z + d / 2 + 0.05]);
    // Too thick with leaves to stand in.
    p.solid([x - w / 2 + 0.1, y + h, z - d / 2 + 0.1], [x + w / 2 - 0.1, y + h + 0.45, z + d / 2 - 0.1]);
    const n = Math.max(1, Math.round((w * d) / 0.22)), roll = dice(Math.round(Math.abs(x * 71 + z * 37)) + 3), kinds = ['plantA', 'plantB', 'plantC'] as const;
    for (let i = 0; i < n; i++) {
      const cols = Math.max(1, Math.round(Math.sqrt((n * w) / d))), rows = Math.ceil(n / cols), a = (i % cols) + 0.5, b = Math.floor(i / cols) + 0.5;
      p.fit(kinds[Math.floor(roll() * 3)]!, `NOCOL_plants_${y ? 'up' : 'low'}`, [x - w / 2 + 0.1 + ((w - 0.2) * a) / cols, y + h, z - d / 2 + 0.1 + ((d - 0.2) * b) / rows], roll() * 6.28, 0.8 + roll() * 0.4);
    }
    if (palm) {
      p.m.palms.push({ pos: [x, y + h, z], height: palm, yaw: roll() * 6 });
      p.solid([x - 0.12, y + h, z - 0.12], [x + 0.12, y + h + palm, z + 0.12]);
    }
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bed(sx * 2.35, sz * 2.8, 1.15, 1.15, 0, sx * sz > 0 ? 5.1 : 4.4);
  for (const s of [-1, 1]) {
    bed(s * 8.2, -s * 2.8, 2.6, 0.8);
    bed(15.6 * s, -s * 0.0 + 2.3, 1.2, 1.2, 0, 2.3);
    bed(s * 17.3, s * 5.2, 0.8, 1.6, UP);
  }
  bed(-17.3, 0, 0.8, 3, UP);

  // Shop fronts: dark or bright name boards with the name in neon.
  const board = (axis: 'x' | 'z', at: number, side: 1 | -1, a: number, b: number, y: number, tint: V3, paint: SurfaceId = 'gloss') => {
    const d0 = at + side * H, d1 = at + side * (H + 0.09), lo = Math.min(d0, d1), hi = Math.max(d0, d1), g = y > UP ? 'gallery' : 'hall';
    p.shape(g, paint, axis === 'x' ? rounded([a, y, lo], [b, y + 0.82, hi], 0.03) : rounded([lo, y, a], [hi, y + 0.82, b], 0.03), tint);
    const q = at + side * (H + 0.1);
    for (const v of [y + 0.012, y + 0.808]) p.shape(g, 'brass', pipe(axis === 'x' ? [[a, v, q], [b, v, q]] : [[q, v, a], [q, v, b]], 0.014, 6), T.sun);
  };
  const name = (axis: 'x' | 'z', at: number, side: 1 | -1, a: number, b: number, y: number, tint: V3, text: string, pic: Drawing, k1: NeonColour, k2: NeonColour, lamp = 7) => {
    board(axis, at, side, a, b, y, tint);
    const mid = (a + b) / 2, yaw = axis === 'x' ? (side > 0 ? 0 : Math.PI) : side > 0 ? Math.PI / 2 : -Math.PI / 2, q = at + side * (H + 0.09), g = y > UP ? 'gallery_neon' : 'hall_neon';
    const right: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], base: V3 = axis === 'x' ? [mid, 0, q] : [q, 0, mid], put3 = (d: number, h: number): V3 => [base[0] + right[0] * d, h, base[2] + right[2] * d];
    const most = b - a - 1.9, s = Math.min(0.46, (0.46 * most) / widthOf(text, 0.46)), w = widthOf(text, s);
    p.neon(g, text, put3(0.36, y + 0.41 - s / 2), yaw, s, k1, { lamp });
    p.neon(g, { icon: pic }, put3(0.36 - w / 2 - 0.55, y + 0.1), yaw, 0.62, k2);
  };
  const Y = 2.94, YU = UP + 2.94;
  name('x', -7, 1, -17.6, -9.3, Y, T.ink, 'SPIN CYCLE', 'record', 'red', 'sun');
  name('x', -7, 1, -8.7, -0.3, Y, T.blue, 'TOY ROCKET', 'rocket', 'sun', 'red');
  name('x', -7, 1, 3.3, 10.7, Y, T.ink, 'VOLT', 'bolt', 'teal', 'sun');
  name('x', -7, 1, 11.3, 17.7, Y, T.pink, 'BIG SHOULDERS', 'triangle', 'violet', 'teal');
  name('z', -18, 1, -6.7, -0.3, Y, T.night, 'COSMIC COIN', 'coin', 'pink', 'sun', 9);
  name('z', -18, 1, 0.3, 6.7, Y, T.navy, 'LATE FEE VIDEO', 'moon', 'sun', 'teal');
  name('x', 7, -1, -17.7, -7.3, Y, T.teal, 'HAIR RAISERS', 'scissors', 'pink', 'violet');
  name('x', 7, -1, 7.3, 17.7, Y, T.green, 'DOG EARS BOOKS', 'book', 'warm', 'sun');
  name('z', 18, -1, -6.6, 6.6, Y, T.plum, "FENWORTH'S", 'ring', 'warm', 'pink', 8);
  name('x', -7, 1, -17.7, -9.3, YU, T.night, 'STARLIGHT CINEMA', 'moon', 'pink', 'sun', 9);
  name('x', -7, 1, -8.7, -0.3, YU, T.sun, 'SAY CHEESE', 'camera', 'red', 'violet');
  p.neon('hall_neon', 'MOONGLOW MALL', [0, 3.32, 6.8], Math.PI, 0.44, 'pink', { lamp: 7 });
  p.neon('hall_neon', { icon: 'moon' }, [3.6, 3.28, 6.8], Math.PI, 0.5, 'sun', { halo: false });
  p.neon('hall_neon', { icon: 'moon' }, [-3.6, 3.28, 6.8], Math.PI, 0.5, 'sun', { halo: false });
  // Narrow boards over the passages.
  for (const [y, g] of [[Y, 'hall'], [YU, 'gallery']] as const) {
    p.shape(g, 'gloss', rounded([0.3, y, -6.85], [2.7, y + 0.6, -6.77], 0.02), T.white);
    p.picture(g, 'signs', y > UP ? SIGNS.exit : SIGNS.phone, [1.5, y + 0.3, -6.77], 0, 1, 0.5, null);
  }
  // Pilasters of pink marble between the shops hide where walls meet.
  const pil = (x0: number, z0: number, x1: number, z1: number, y: number) => {
    const h = y ? CEIL1 : CEIL, g = y ? 'gallery' : 'hall';
    p.shape(g, 'marble', rounded([x0, y, z0], [x1, h, z1], 0.02), T.pink);
    p.solid([x0, y, z0], [x1, h, z1]);
  };
  const N = -7 + H, S = 7 - H, d = 0.14;
  for (const x of [-9, 0, 3, 11]) pil(x - 0.24, N, x + 0.24, N + d, 0);
  for (const x of [-9, 0, 3, 10]) pil(x - 0.24, N, x + 0.24, N + d, UP);
  for (const [x, w] of [[-18, 1], [18, -1]] as const) for (const [z, s] of [[-7, 1], [7, -1]] as const) for (const y of [0, UP]) {
    if (y && x > 0) continue;
    const xa = x + w * (H - 0.01), xb = x + w * 0.42, za = z + s * (H - 0.01), zb = z + s * 0.42;
    pil(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), y);
  }
  pil(-18 + H, -0.24, -18 + H + d, 0.24, 0);
  for (const s of [-1, 1]) pil(s * 7 - 0.3, S - 0.2, s * 7 + 0.3, 7.35, 0);
  // Skirtings.
  for (const [a, b] of [[-17.4, -14.95], [-12.05, -6.05], [-2.95, 0.35], [2.65, 5.45], [8.55, 12.95], [16.05, 17.4]] as const) p.box('hall', 'marble', T.rose, [a, 0, N], [b, 0.14, N + 0.02]);
  for (const [a, b] of [[-17.4, -14.05], [-10.95, -7.4], [7.4, 10.95], [14.05, 17.4]] as const) p.box('hall', 'marble', T.rose, [a, 0, S - 0.02], [b, 0.14, S]);

  // Upstairs, shops that have closed for good: shutters with posters.
  for (const [i, x] of [-14.9, -9.9, -4.9, 0].entries()) {
    const w = i === 3 ? 1.2 : 2;
    p.box('gallery', 'shutter', [T.sky, T.pink, T.mint, T.lilac][i]!, [x - w, UP, S - 0.05], [x + w, UP + 2.75, S]);
    p.shape('gallery', 'gloss', rounded([x - w - 0.1, UP + 2.75, S - 0.22], [x + w + 0.1, UP + 3.2, S], 0.03), [T.plum, T.teal, T.navy, T.rose][i]!);
    p.picture('gallery', 'print', [PRINT.poster2, PRINT.poster4, PRINT.poster1, PRINT.poster3][i]!, [x, UP + 1.45, S - 0.05], Math.PI, 0.92, 1.38, ['brass', T.sun]);
  }
  for (const z of [-4.4, 4.4]) {
    p.box('gallery', 'shutter', z < 0 ? T.peach : T.sky, [-18 + H, UP, z - 1.7], [-18 + H + 0.05, UP + 2.75, z + 1.7]);
    p.shape('gallery', 'gloss', rounded([-18 + H, UP + 2.75, z - 1.8], [-18 + H + 0.22, UP + 3.2, z + 1.8], 0.03), T.plum);
    p.picture('gallery', 'print', z < 0 ? PRINT.poster3 : PRINT.poster2, [-18 + H + 0.05, UP + 1.45, z], Math.PI / 2, 0.92, 1.38, ['brass', T.sun]);
  }
  p.neon('gallery_neon', { icon: 'moon' }, [-18 + H, UP + 1.05, 0], Math.PI / 2, 1.9, 'sun', { lamp: 6, fat: 1.3 });
  p.neon('gallery_neon', { icon: 'palm' }, [-18 + H, UP + 0.9, -1.9], Math.PI / 2, 1.5, 'teal', { fat: 1.2 });
  p.neon('gallery_neon', { icon: 'palm' }, [-18 + H, UP + 0.9, 1.9], Math.PI / 2, 1.5, 'pink', { fat: 1.2 });

  // Big bright shapes hung from the glass roof.
  const hang = (x: number, y: number, z: number, g: Geometry, look: SurfaceId, tint: V3, top: number) => {
    p.shape('NOCOL_hangings', look, put(g, [x, y, z], 0), tint);
    p.shape('NOCOL_hangings', 'chrome', pipe([[x, y + top, z], [x, RIDGE - 0.05 - Math.abs(z) * ((RIDGE - EAVES) / VZ), z]], 0.006, 4, false), T.white);
  };
  const orb = (r: number) => lathe(Array.from({ length: 13 }, (_, i): [number, number] => [Math.max(0.001, Math.sin((i / 12) * Math.PI) * r), -Math.cos((i / 12) * Math.PI) * r]), 24);
  const cone = lathe([[0.001, 0], [0.42, 0], [0.44, 0.02], [0.02, 0.95], [0.001, 0.96]], 24);
  const hoop = (r: number, t: number) => pipe(Array.from({ length: 33 }, (_, i): V3 => [Math.cos((i / 32) * 6.2832) * r, Math.sin((i / 32) * 6.2832) * r, 0]), t, 10, false);
  const wave = pipe(Array.from({ length: 33 }, (_, i): V3 => [(i / 32 - 0.5) * 1.9, Math.sin((i / 32) * Math.PI * 5) * 0.26, 0]), 0.055, 10);
  hang(-9.4, 8.1, 1.2, orb(0.42), 'gloss', T.rose, 0.42);
  hang(-7.4, 7.2, -1.1, cone, 'gloss', T.sun, 0.95);
  hang(-5.2, 8.4, 0.7, wave, 'gloss', T.teal, 0.2);
  hang(-2.4, 7.7, -1.2, hoop(0.5, 0.07), 'gloss', T.lilac, 0.55);
  hang(0, 8.3, 0.2, orb(0.6), 'chrome', T.white, 0.6);
  hang(2.5, 7.5, 1.1, cone, 'gloss', T.teal, 0.95);
  hang(4.9, 8.2, -0.8, wave, 'gloss', T.rose, 0.2);
  hang(7.2, 7.6, 1.2, hoop(0.55, 0.07), 'gloss', T.sun, 0.6);
  hang(9.6, 8.3, -0.9, orb(0.4), 'gloss', T.sky, 0.4);

  // Round lamps under the gallery and above it.
  for (const x of [-15.4, -10.6, -7.5, -1.5, 1.5, 7.5, 10.6, 15.4]) for (const s of [-1, 1]) {
    p.spot('hall', x, s * 5.4, CEIL, 'warm', Math.abs(x) > 14 || Math.abs(x) === 7.5 || (Math.abs(x) < 2 && x * s > 0) ? 11 : 0);
    p.spot('gallery', x, s * 5.4, CEIL1, 'warm', Math.abs(x) > 14 || Math.abs(x) === 7.5 || (Math.abs(x) < 2 && x * s > 0) ? 10 : 0);
  }
  for (const s of [-1, 1]) for (const y of [CEIL, CEIL1]) p.spot(y === CEIL ? 'hall' : 'gallery', s * 15.4, 0, y, 'warm', 11);

  // The way in: mats, posters, a clock-high sign over the doors, the car park outside.
  p.box('entrance', 'rubber', [1.2, 1.1, 1.2], [-5, 0, 13.6], [5, 0.012, 15.7]);
  p.picture('entrance', 'print', PRINT.poster4, [-6.85, 1.75, 9.4], Math.PI / 2, 1, 1.5, ['brass', T.sun]);
  p.picture('entrance', 'print', PRINT.poster2, [6.85, 1.75, 9.4], -Math.PI / 2, 1, 1.5, ['brass', T.sun]);
  p.picture('entrance', 'print', PRINT.poster1, [-6.85, 1.75, 14.4], Math.PI / 2, 1, 1.5, ['brass', T.sun]);
  p.picture('entrance', 'print', PRINT.poster3, [6.85, 1.75, 14.4], -Math.PI / 2, 1, 1.5, ['brass', T.sun]);
  p.neon('entrance', 'COME BACK SOON!', [0, 3.2, 15.84], Math.PI, 0.4, 'teal', { lamp: 6 });
  p.lights('entrance', [-4, 0, 4], [9.6, 12.6], CEIL, 'warm', 9);
  p.solid([-7, 0, 15.98], [7, CEIL, 16.1]);
  p.box('outside', 'asphalt', [1, 1, 1], [-14, -0.1, 16], [14, 0, 27]);
  p.box('outside', 'concrete', T.white, [-14, 0, 17.6], [14, 0.1, 17.9]);
  for (let x = -12; x <= 12; x += 3) p.box('outside', 'paint', T.white, [x - 0.06, 0, 19], [x + 0.06, 0.004, 24]);
  p.shape('NOCOL_dusk', 'dusk', put(panel(30, 7.5), [0, 3.7, 27], Math.PI));
}

/** What the shops on the ground floor are furnished with. */
function dressShops(p: Plan): void {
  const cream: Paint = ['paint', T.cream], white: Paint = ['paint', T.white], walnut: Paint = ['walnut', [1, 1, 1]], ink: Paint = ['paint', T.ink];

  // ---- Arcade: dark, machines along the walls, a bar for coins.
  for (const [z, k] of [[-13.6, 'pink'], [-10.4, 'violet'], [-7.2, 'teal'], [-4, 'pink'], [-1.2, 'blue']] as const) {
    p.strip('arcade_neon', k, [-25.8, CEIL - 0.08, z], [-18.2, CEIL - 0.08, z]);
    p.lamp([-22, CEIL - 0.6, z], k, 22, 11);
  }
  for (const [z0, z1] of [[-15.9, -0.3]] as const) for (const [y, k] of [[2.55, 'pink'], [2.68, 'teal']] as const) p.strip('arcade_neon', k, [-25.8, y, z0], [-25.8, y, z1], 0.016);
  p.neon('arcade_neon', { icon: 'rocket' }, [-20.2, 1.4, -0.15], Math.PI, 1.5, 'pink', { fat: 1.2 });
  p.neon('arcade_neon', { icon: 'zigzag' }, [-23.6, 2.7, -0.15], Math.PI, 0.8, 'sun');
  for (const [icon, z, k] of [['moon', -14.2, 'violet'], ['bolt', -11.6, 'sun'], ['coin', -9, 'pink'], ['zigzag', -6, 'teal']] as const) p.neon('arcade_neon', { icon }, [-25.85, 2.82, z], Math.PI / 2, 0.72, k);
  p.counter('arcade', [-25.2, -22.6], [-2.2, -1.6], 's', ['gloss', T.plum], ['gloss', T.ink]);
  p.picture('arcade', 'signs', SIGNS.tickets, [-23.9, 3.2, -0.2], Math.PI, 1.6, 0.8);
  p.lamp([-23.9, 2.6, -1], 'warm', 7, 6);
  // A table for sliding pucks.
  p.block('arcade', 'gloss', T.plum, [-23, 0, -11.3], [-21, 0.62, -10.3], 0.04);
  p.block('arcade', 'gloss', T.white, [-23.15, 0.62, -11.45], [-20.85, 0.82, -10.15], 0.04);
  p.shape('arcade_neon', 'neon_teal', pipe([[-23, 0.835, -11.3], [-21, 0.835, -11.3], [-21, 0.835, -10.3], [-23, 0.835, -10.3], [-23, 0.835, -11.3]], 0.012, 6, false));
  p.shape('arcade_neon', 'neon_pink', pipe([[-22, 0.83, -11.3], [-22, 0.83, -10.3]], 0.01, 6, false));

  // ---- Records: walls of covers, a listening bar.
  for (const [i, x] of [-17.1, -16.65, -16.2, -15.75, -15.3, -14.85, -14.4, -13.95, -13.5, -13.05, -12.6, -12.15, -11.7, -11.25, -10.8, -10.35, -9.9].entries()) for (const [j, y] of [1.55, 2.05, 2.55].entries()) p.picture('records', 'print', PRINT[`cover${1 + ((i * 3 + j * 5) % 8)}` as 'cover1'], [x, y, -16.05], 0, 0.36, 0.36, ink, 0.03);
  p.shelf('records', [-17.8, -17.3], [-11, -7.6], [0.1, 0.62, 1.14, 1.66], walnut, { back: 'w' });
  for (const [i, y] of [0.1, 0.62, 1.66].entries()) p.goods('records', [-17.76, -17.42], [-10.9, -7.7], y, 'covers', 'e', 4 + i, 0.3);
  p.counter('records', [-10.4, -9.9], [-11.4, -8.4], 'e', walnut, ['gloss', T.ink]);
  p.neon('records', 'PLAY IT LOUD', [-13.5, 3.05, -16.05], 0, 0.42, 'red', { lamp: 7 });
  p.neon('records', { icon: 'record' }, [-9.15, 1.6, -9.9], -Math.PI / 2, 1.1, 'sun', { lamp: 5 });
  p.lights('records', [-15.4, -11.6], [-14, -10], CEIL, 'warm', 9);

  // ---- Toys: bright boards of boxes, a round table.
  p.shelf('toys', [-8.8, -8.3], [-12, -7.6], [0.1, 0.62, 1.14, 1.66], ['gloss', T.red], { back: 'w' });
  for (const [i, y] of [0.1, 0.62, 1.66].entries()) p.goods('toys', [-8.76, -8.4], [-11.9, -7.7], y, 'toys', 'e', 14 + i, 0.4);
  p.shelf('toys', [-0.7, -0.2], [-15.6, -7.6], [0.1, 0.62, 1.14, 1.66], ['gloss', T.blue], { back: 'e' });
  for (const [i, y] of [0.1, 0.62, 1.66].entries()) p.goods('toys', [-0.6, -0.24], [-15.5, -7.7], y, 'toys', 'w', 24 + i, 0.4);
  p.counter('toys', [-8.4, -6.4], [-15.4, -14.8], 'n', ['gloss', T.sun], ['gloss', T.white]);
  p.block('toys', 'gloss', T.teal, [-5.2, 0, -10.6], [-3.6, 0.6, -9.8], 0.05);
  p.m.tops.push({ min: [-5.2, 0, -10.6], max: [-3.6, 0.6, -9.8] });
  p.neon('toys', { icon: 'rocket' }, [-2.2, 1.4, -16.05], 0, 1.7, 'red', { lamp: 7, fat: 1.2 });
  p.neon('toys', 'PLAY!', [-7.2, 2.6, -16.05], 0, 0.6, 'teal', { lamp: 5 });
  p.lights('toys', [-6.6, -2.4], [-14, -10], CEIL, 'cool', 10);

  // ---- Passage: posters, payphones on the wall.
  p.lights('passage', [1.5], [-14, -9.4], CEIL, 'cool', 9);
  p.picture('passage', 'print', PRINT.poster2, [2.85, 1.7, -10], -Math.PI / 2, 0.9, 1.35, ['brass', T.sun]);
  p.picture('passage', 'print', PRINT.poster3, [2.85, 1.7, -14], -Math.PI / 2, 0.9, 1.35, ['brass', T.sun]);
  p.shelf('passage', [0.16, 0.6], [-11.4, -9.2], [0.85], ['gloss', T.blue], { back: 'w', high: 2.1 });
  p.picture('passage', 'signs', SIGNS.phone, [0.18, 1.9, -10.3], Math.PI / 2, 0.7, 0.34, null);

  // ---- Electronics: a wall of televisions all showing something else.
  p.shelf('volt', [3.2, 3.75], [-15.6, -7.7], [0.45, 1.05, 1.65], ink, { back: 'w' });
  p.shelf('volt', [4.6, 10.4], [-16, -15.45], [0.45, 1.05], ink, { back: 'n', high: 1.5 });
  p.goods('volt', [3.24, 3.7], [-15.5, -10], 0.45, 'cartons', 'e', 31, 0.46);
  p.goods('volt', [3.24, 3.7], [-15.5, -7.8], 1.65, 'cartons', 'e', 32, 0.4);
  p.goods('volt', [4.65, 10.35], [-15.96, -15.5], 0.45, 'cartons', 's', 33, 0.46);
  const shows = ['bars', 'news', 'palm', 'dance', 'sport', 'snow', 'race', 'news', 'palm', 'bars', 'dance', 'blue'] as const;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
    const x = 5 + i * 0.98 - (i > 2 ? 0 : 0), y = 1.92 + j * 0.78;
    if (Math.abs(x - 7) < 0.1 && j < 0) continue;
    p.shape('volt', 'paint', rounded([x - 0.44, y - 0.35, -16.05], [x + 0.44, y + 0.35, -15.7], 0.04), T.dark);
    p.shape('volt', 'screens', put(bulge(0.68, 0.52, SCREENS[shows[(i * 2 + j) % 12]!]), [x - 0.05, y, -15.7], 0));
  }
  p.lamp([7.4, 2.1, -14.6], [0.6, 0.75, 1], 9, 7);
  p.counter('volt', [9.9, 10.5], [-10.6, -8], 'e', white, ['gloss', T.ink]);
  p.box('volt', 'gloss', T.sun, [3.15, 2.5, -15.9], [3.17, 2.75, -7.3]);
  p.box('volt', 'gloss', T.teal, [3.15, 2.8, -15.9], [3.17, 2.9, -7.3]);
  p.lights('volt', [5.4, 8.8], [-13.4, -9.6], CEIL, 'cool', 11);

  // ---- Fashion: rails round the walls, mirrors.
  p.clothes('fashion', [17.5, -15.4], [17.5, -11.8], 1.85, 3);
  p.clothes('fashion', [17.5, -10.8], [17.5, -7.8], 1.85, 5);
  p.solid([17.2, 0.7, -15.5], [17.85, 1.95, -7.7]);
  p.clothes('fashion', [15.2, -15.7], [17, -15.7], 1.85, 9);
  p.solid([15.1, 0.7, -16.05], [17.2, 1.95, -15.4]);
  for (const z of [-15.45, -11.3, -7.75]) p.shape('fashion', 'chrome', pipe([[17.85, 1.85, z], [17.5, 1.85, z]], 0.014, 6), T.white);
  p.shelf('fashion', [11.2, 11.65], [-11.8, -7.7], [0.5, 0.95, 1.4, 1.85], white, { back: 'w' });
  for (const [i, y] of [0.5, 0.95, 1.85].entries()) p.goods('fashion', [11.24, 11.6], [-11.7, -7.8], y, 'folded', 'e', 40 + i, 0.28);
  p.counter('fashion', [12.6, 14.6], [-14.9, -14.4], 'n', ['gloss', T.rose], ['marble', T.white]);
  p.neon('fashion', { icon: 'triangle' }, [16.2, 2.3, -16.05], 0, 1.1, 'teal', { lamp: 5 });
  p.neon('fashion', 'WOW', [14.4, 2.6, -16.05], 0, 0.6, 'pink', { lamp: 6 });
  p.picture('fashion', 'print', PRINT.sale, [11.15, 2.75, -9.8], Math.PI / 2, 1.5, 0.72, ['gloss', T.white]);
  p.lights('fashion', [13, 15.8], [-13, -9.4], CEIL, 'warm', 10);

  // ---- Loading bay and corridor: racks, cartons, a shut roller door.
  p.box('loading', 'shutter', T.grey, [25.8, 0, -13.6], [25.85, 3.2, -9.8]);
  for (const z of [-13.75, -9.8]) p.box('loading', 'paint', T.sun, [25.7, 0, z], [25.85, 3.3, z + 0.15]);
  p.shelf('loading', [18.2, 18.9], [-15.6, -9.6], [0.15, 1.05, 1.95], ['paint', c('#3d5a8a')]);
  p.goods('loading', [18.24, 18.84], [-15.5, -12.6], 0.15, 'cartons', 'e', 51, 0.5);
  p.goods('loading', [18.24, 18.84], [-13.5, -9.7], 1.95, 'cartons', 'e', 52, 0.5);
  for (const [x, y, z, s] of [[25.1, 0, -15.3, 1.1], [23.9, 0, -15.4, 0.9], [25.1, 1.1, -15.3, 0.8]] as const) {
    p.both('loading', 'paint', T.sand, [x - s / 2, y, z - s / 2], [x + s / 2, y + s, z + s / 2]);
    for (const [yaw, dx, dz] of [[0, 0, 1], [-Math.PI / 2, -1, 0]] as const) p.shape('loading', 'print', put(panel(s, s, PRINT.carton), [x + dx * (s / 2 + 0.003), y + s / 2, z + dz * (s / 2 + 0.003)], yaw));
  }
  // Yellow lines where lorries unload.
  for (const z of [-13.7, -9.7]) p.box('loading', 'paint', T.sun, [21.4, 0, z - 0.05], [25.7, 0.003, z + 0.05]);
  for (let z = -13.4; z < -9.9; z += 0.7) p.wedge('loading', 'paint', T.sun, [[21.4, 0, z], [22, 0, z + 0.3], [22, 0, z + 0.42], [21.4, 0, z + 0.12]], [[21.4, 0.003, z], [22, 0.003, z + 0.3], [22, 0.003, z + 0.42], [21.4, 0.003, z + 0.12]]);
  p.lights('loading', [22], [-14, -9.4], CEIL, 'cool', 11);
  p.lights('corridor', [-23, -17, -11, -5, 1.5, 7.5, 12.5, 24], [-17.8], CEIL, 'cool', 8);
  for (const x of [-22, 10]) p.fit('duct', 'corridor', [x, 3.05, -19], Math.PI / 2);
  for (const z of [-19.34]) for (const [y, t] of [[2.9, T.red], [2.72, T.grey], [2.58, T.sky]] as const) p.shape('corridor', 'paint', pipe([[-25.8, y, z + 0.1], [13.8, y, z + 0.1]], 0.05, 8), t);
  p.box('corridor', 'paint', c('#5f8f86'), [-25.85, 0, -19.35], [13.9, 1.2, -19.335]);
  for (const [a, b] of [[-25.85, -22.85], [-21.15, -5.35], [-3.65, 0.45], [2.55, 6.15], [7.85, 12.15], [13.85, 21.75], [24.25, 25.85]] as const) p.box('corridor', 'paint', c('#5f8f86'), [a, 0, -16.365], [b, 1.2, -16.35]);
  p.shelf('corridor', [-12.6, -9.4], [-19.32, -18.85], [0.2, 0.95, 1.6], ['paint', T.grey]);
  p.goods('corridor', [-12.5, -9.5], [-19.3, -18.9], 0.2, 'cartons', 's', 61, 0.42);

  // ---- Video rental: long boards of tapes.
  for (const [i, [z0, z1]] of ([[1, 4.4], [6, 9.4]] as const).entries()) {
    p.shelf('video', [-23.9, -23.1], [z0, z1], [0.1, 0.5, 0.9, 1.3], cream, { high: 1.36 });
    for (const [j, y] of [0.1, 0.5, 0.9].entries()) for (const [x0, x1, o] of [[-23.88, -23.51, 'w'], [-23.49, -23.12, 'e']] as const) p.goods('video', [x0, x1], [z0 + 0.05, z1 - 0.05], y, 'tapes', o, 70 + i * 9 + j * 2 + (o === 'e' ? 1 : 0), 0.3);
  }
  p.shelf('video', [-25.8, -25.45], [0.6, 14.6], [0.1, 0.5, 0.9, 1.3, 1.7], cream, { back: 'w', high: 2.1 });
  for (const [j, y] of [0.1, 0.5, 0.9, 1.7].entries()) p.goods('video', [-25.77, -25.52], [0.7, 14.5], y, 'tapes', 'e', 90 + j, 0.3);
  p.counter('video', [-21.6, -19.4], [13.4, 14], 's', ['gloss', T.navy], ['gloss', T.sun]);
  for (const [i, x] of [-24.9, -23.6, -22.3].entries()) p.picture('video', 'signs', [SIGNS.filmA, SIGNS.filmB, SIGNS.filmC][i]!, [x, 2, 15.85], Math.PI, 0.85, 1.5, ['brass', T.sun]);
  p.neon('video', 'BE KIND. REWIND.', [-20.2, 2.6, 15.85], Math.PI, 0.36, 'sun', { lamp: 6, most: 3.4 });
  p.picture('video', 'screens', SCREENS.palm, [-18.6, 2.75, 0.62], 0, 0.7, 0.55, ink, 0.4);
  p.lights('video', [-21.6], [2.4, 6.4, 10.4, 14.2], CEIL, 'cool', 9, 'z');

  // ---- Salon: mirrors with bulbs round them, a wash bar.
  for (const x of [-16.4, -14.4, -12.4, -10.4]) {
    p.shape('salon', 'gloss', rounded([x - 0.55, 1, 15.72], [x + 0.55, 2.35, 15.85], 0.05), T.rose);
    p.shape('salon', 'chrome', put(panel(0.86, 1.1), [x, 1.68, 15.715], Math.PI), [0.95, 0.95, 0.97]);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) p.shape('salon', 'bulb', put(lathe([[0.001, -0.03], [0.022, -0.02], [0.03, 0], [0.022, 0.02], [0.001, 0.03]], 8), [x + s * 0.49, 1.2 + i * 0.24, 15.7], 0));
    p.box('salon', 'marble', T.white, [x - 0.6, 0.82, 15.5], [x + 0.6, 0.87, 15.85]);
    p.top([x - 0.6, 0.82, 15.5], [x + 0.6, 0.87, 15.85]);
  }
  p.lamp([-15.4, 2, 14.6], 'warm', 8, 7);
  p.lamp([-11.4, 2, 14.6], 'warm', 8, 7);
  p.counter('salon', [-9.2, -8.7], [8, 10], 'e', ['gloss', T.rose], ['marble', T.white]);
  p.picture('salon', 'print', PRINT.cuts, [-17.85, 2.1, 9.4], Math.PI / 2, 2, 1, ['gloss', T.white]);
  p.neon('salon', { icon: 'scissors' }, [-7.15, 1.7, 9], -Math.PI / 2, 1.1, 'pink', { lamp: 6 });
  p.lights('salon', [-15.4, -10], [9.8, 13], CEIL, 'warm', 8);

  // ---- Books: tall walnut cases, a reading corner.
  for (const [i, [a, b]] of ([[8, 10.6], [14, 17.2]] as const).entries()) {
    p.shelf('books', [a, b], [15.45, 15.82], [0.1, 0.5, 0.9, 1.3, 1.7, 2.1], walnut, { back: 's', high: 2.5 });
    for (const [j, y] of [0.1, 0.5, 0.9, 1.7, 2.1].entries()) p.goods('books', [a + 0.05, b - 0.05], [15.5, 15.8], y, 'books', 'n', 110 + i * 7 + j, 0.32);
  }
  for (const [i, x] of [9.6, 15.2].entries()) {
    p.shelf('books', [x, x + 0.7], [9.2, 12.6], [0.1, 0.5, 0.9, 1.3], walnut, { high: 1.36 });
    for (const [j, y] of [0.1, 0.5, 0.9].entries()) for (const [d0, d1, o] of [[x + 0.02, x + 0.34, 'w'], [x + 0.36, x + 0.68, 'e']] as const) p.goods('books', [d0, d1], [9.25, 12.55], y, 'books', o, 130 + i * 11 + j * 2 + (o === 'e' ? 1 : 0), 0.32);
  }
  p.counter('books', [11.4, 13.4], [14.6, 15.1], 's', walnut, walnut);
  p.neon('books', { icon: 'book' }, [12.4, 2.4, 15.85], Math.PI, 1, 'sun', { lamp: 6 });
  p.lights('books', [8.8, 12.4, 16.6], [9.4, 13], CEIL, 'warm', 8);

  // ---- Department store: perfume bars, a bed, kitchens.
  for (const [z, t] of [[-3.6, T.rose], [2.6, T.teal]] as const) {
    p.block('store', 'gloss', t, [21, 0, z - 0.45], [23, 0.86, z + 0.45], 0.06);
    p.shape('store', 'marble', rounded([20.94, 0.86, z - 0.51], [23.06, 0.92, z + 0.51], 0.02), T.white);
    p.top([20.94, 0.86, z - 0.51], [23.06, 0.92, z + 0.51]);
  }
  p.shelf('store', [25.3, 25.8], [-6.4, 5.6], [0.4, 0.95, 1.5], ['gloss', T.white], { back: 'e', high: 2.1 });
  p.goods('store', [25.4, 25.76], [-6.3, -0.4], 0.4, 'folded', 'w', 150, 0.3);
  p.goods('store', [25.4, 25.76], [-6.3, -2.4], 1.5, 'folded', 'w', 151, 0.3);
  p.goods('store', [25.4, 25.76], [0.4, 5.5], 0.4, 'folded', 'w', 152, 0.3);
  p.goods('store', [25.4, 25.76], [-1.6, 5.5], 1.5, 'folded', 'w', 153, 0.3);
  p.goods('store', [25.4, 25.76], [-6.3, -0.6], 0.95, 'covers', 'w', 154, 0.3);
  p.clothes('store', [25.5, 6.4], [25.5, 9.6], 1.85, 11);
  p.solid([25.2, 0.7, 6.3], [25.85, 1.95, 9.7]);
  // A bed nobody has slept in.
  p.block('store', 'walnut', [1, 1, 1], [23.6, 0, 11.2], [25.8, 0.3, 12.9], 0.03);
  p.shape('store', 'pile', rounded([23.62, 0.28, 11.22], [25.76, 0.56, 12.88], 0.08, 2), T.lilac);
  p.shape('store', 'pile', rounded([23.6, 0.36, 11.18], [25.1, 0.6, 12.92], 0.07, 2), T.rose);
  for (const z of [11.62, 12.46]) p.shape('store', 'pile', rounded([25.25, 0.54, z - 0.34], [25.7, 0.72, z + 0.34], 0.08, 2), T.white);
  p.block('store', 'walnut', [1, 1, 1], [25.76, 0, 11.1], [25.84, 1.15, 13], 0.02);
  p.solid([23.6, 0.3, 11.2], [25.8, 0.58, 12.9]);
  p.counter('store', [20.2, 22.4], [14.6, 15.1], 's', ['gloss', T.plum], ['marble', T.white]);
  p.neon('store', 'HOME', [21.4, 2.7, 15.85], Math.PI, 0.5, 'warm', { lamp: 6 });
  p.neon('store', 'SCENT', [25.84, 2.75, -3], -Math.PI / 2, 0.5, 'pink', { lamp: 6 });
  p.picture('store', 'print', PRINT.sale, [18.15, 2.6, 9.2], Math.PI / 2, 1.5, 0.72, ['gloss', T.white]);
  p.lights('store', [20.4, 23.8], [-5, -1, 3, 7, 11, 14], CEIL, 'warm', 9, 'x', 2);
}

/** A picture tube's face: a little rounder than flat. */
export function bulge(w: number, h: number, r: Rect, deep = 0.03): Geometry {
  const g = newGeometry(), n = 5;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 - 1, b = (j / n) * 2 - 1, nx = a * 0.18, ny = b * 0.18, l = Math.hypot(nx, ny, 1);
    g.pos.push((a * w) / 2, (b * h) / 2, deep * (1 - (a * a + b * b) / 2) + 0.002);
    g.nor.push(nx / l, ny / l, 1 / l);
    g.uv.push(r[0] + ((a + 1) / 2) * (r[2] - r[0]), r[3] + ((b + 1) / 2) * (r[1] - r[3]));
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + n + 1;
    g.idx.push(a, a + 1, b + 1, a, b + 1, b);
  }
  return g;
}

/** What the rooms on the upper floor are furnished with. */
function dressUpstairs(p: Plan): void {
  const Y = UP, ink: Paint = ['paint', T.ink];

  // ---- Cinema foyer: curtains, films, sweets, two doors that stay shut.
  const curtain = (x: number, z0: number, z1: number) => {
    const n = Math.round((z1 - z0) / 0.16);
    p.shape('cinema', 'pile', put(hung(z0, z1, n), [x, Y + 0.05, 0], 0), c('#a3203c'));
  };
  curtain(-25.85, -15.9, -14.2);
  curtain(-25.85, -9, -7.3);
  for (const [z, k] of [[-13, 'filmA'], [-10.2, 'filmC']] as const) {
    p.shape('cinema', 'gloss', rounded([-25.85, Y, z - 0.85], [-25.78, Y + 2.3, z + 0.85], 0.02), T.red);
    for (const s of [-1, 1]) {
      p.shape('cinema', 'brass', pipe([[-25.72, Y + 0.85, z + s * 0.1], [-25.72, Y + 1.35, z + s * 0.1]], 0.018, 8), T.sun);
      p.shape('cinema', 'glass', put(lathe([[0.2, -0.004], [0.2, 0.004], [0.001, 0.004]], 20), [-25.7, Y + 1.6, z + s * 0.42], 0));
    }
    p.box('cinema', 'brass', T.sun, [-25.85, Y, z - 0.006], [-25.77, Y + 2.3, z + 0.006]);
    p.neon('cinema', k === 'filmA' ? 'SCREEN 1' : 'SCREEN 2', [-25.85, Y + 2.5, z], Math.PI / 2, 0.3, 'sun', { lamp: 5 });
  }
  for (const [i, x] of [-22.4, -20.9, -19.4].entries()) p.picture('cinema', 'signs', [SIGNS.filmA, SIGNS.filmB, SIGNS.filmC][i]!, [x, Y + 1.65, -7.15], Math.PI, 1, 1.8, ['brass', T.sun]);
  p.picture('cinema', 'signs', SIGNS.now, [-13.5, UP + 2.45 + 0.02, -6.85 + 0.55], 0, 3.2, 0.8, ['brass', T.sun], 0.5);
  for (let i = 0; i < 17; i++) p.shape('gallery_neon', 'bulb', put(lathe([[0.001, -0.04], [0.03, -0.028], [0.04, 0], [0.03, 0.028], [0.001, 0.04]], 8), [-15.1 + i * 0.2, UP + 2.02, -5.86], 0));
  p.counter('cinema', [-22, -17], [-14, -13.4], 'n', ['gloss', T.red], ['marble', T.white], 1, Y);
  p.box('cinema', 'gloss', T.night, [-22, Y + 2.7, -16.05], [-17, Y + 3.4, -15.98]);
  p.neon('cinema', 'POPCORN', [-19.5, Y + 2.8, -15.98], 0, 0.46, 'red', { lamp: 7 });
  p.shelf('cinema', [-22, -17], [-16.02, -15.65], [0.9, 1.4, 1.9], ['walnut', [1, 1, 1]], { y: Y, back: 'n', high: 2.4 });
  p.goods('cinema', [-21.9, -17.1], [-16, -15.7], Y + 1.4, 'toys', 's', 161, 0.32);
  p.goods('cinema', [-21.9, -17.1], [-16, -15.7], Y + 1.9, 'covers', 's', 162, 0.3);
  for (const x of [-23, -17.5, -12]) p.shape('cinema', 'brass', put(lathe([[0.001, -0.75], [0.1, -0.72], [0.2, -0.5], [0.24, -0.3], [0.2, -0.16], [0.02, -0.12], [0.02, 0]], 18), [x, CEIL1, -10.8], 0), T.sun);
  for (const x of [-23, -17.5, -12]) {
    p.shape('cinema', 'bulb', put(lathe([[0.001, -0.68], [0.16, -0.62], [0.215, -0.52]], 18), [x, CEIL1 - 0.1, -10.8], 0));
    p.lamp([x, CEIL1 - 1.1, -10.8], 'warm', 30, 12);
  }

  // Fan-shaped wall lamps between the films.
  for (const [x, z, yaw] of [[-23.2, -7.15, Math.PI], [-18.5, -7.15, Math.PI], [-16.2, -7.15, Math.PI], [-24.2, -16.05, 0], [-15.2, -16.05, 0], [-10.2, -16.05, 0]] as const) {
    p.shape('cinema', 'brass', put(plate([[0, -0.2], [0.17, 0.12], [0.1, 0.2], [0, 0.24], [-0.1, 0.2], [-0.17, 0.12]], 0, 0.07), [x, Y + 2.1, z], yaw), T.sun);
    p.shape('cinema', 'lightbox', put(plate([[0, -0.1], [0.11, 0.11], [0, 0.17], [-0.11, 0.11]], 0.07, 0.085), [x, Y + 2.1, z], yaw));
    p.lamp([x, Y + 2.3, z + (yaw ? -0.5 : 0.5)], 'warm', 7, 6);
  }

  // ---- Photo studio: a painted sunset to stand in front of, lamps on stands.
  p.shape('studio', 'print', put(panel(2.9, 2.9, [PRINT.poster1[0] + 0.012, PRINT.poster1[1] + 0.012, PRINT.poster1[2] - 0.012, PRINT.poster1[1] + 0.23]), [-6.9, Y + 1.7, -16.03], 0));
  p.box('studio', 'paint', T.dark, [-8.4, Y + 3.15, -16.05], [-5.4, Y + 3.24, -15.95]);
  p.box('studio', 'pile', c('#6a4a92'), [-8.3, Y, -16.05], [-5.5, Y + 0.012, -13.2]);
  for (const [x, y, h, r] of [[-3.4, 1.7, 0.6, PRINT.cuts], [-2.2, 1.9, 0.5, PRINT.toyBear], [-3.2, 2.55, 0.5, PRINT.cover6], [-2.1, 2.6, 0.6, PRINT.cover4], [-1.1, 2.1, 0.7, PRINT.cover8]] as [number, number, number, Rect][]) p.picture('studio', 'print', r, [x, Y + y, -16.05], 0, (h * (r[2] - r[0])) / (r[3] - r[1]), h, ['brass', T.sun]);
  p.counter('studio', [-2.6, -0.9], [-9.6, -9.1], 'n', ['gloss', T.sun], ['gloss', T.white], 0.95, Y);
  p.neon('studio', 'SMILE!', [-0.15, Y + 2.5, -13.8], -Math.PI / 2, 0.46, 'red', { lamp: 6 });
  p.lights('studio', [-6.8, -2.4], [-13.6, -9.6], CEIL1, 'cool', 10);

  // ---- Upper passage.
  p.lights('passage_up', [1.5], [-14, -9.4], CEIL1, 'warm', 9);
  p.picture('passage_up', 'print', PRINT.poster1, [1.5, Y + 1.7, -16.05], 0, 1.1, 1.65, ['brass', T.sun]);

  // ---- Security: a wall of grey screens.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = 4.6 + i * 0.78, y = Y + 1.5 + j * 0.62;
    p.shape('security', 'paint', rounded([x - 0.36, y - 0.29, -16.05], [x + 0.36, y + 0.29, -15.72], 0.03), T.dark);
    p.shape('security', 'screens', put(bulge(0.56, 0.44, (i + j) % 3 === 2 ? SCREENS.snow : SCREENS.cctv), [x - 0.02, y, -15.72], 0));
  }
  p.lamp([5.8, Y + 1.6, -14.8], [0.6, 1, 0.8], 7, 6);
  p.counter('security', [4.2, 7.6], [-15.6, -15], 's', ['walnut', [1, 1, 1]], ['paint', T.dark], 0.76, Y);
  p.shelf('security', [9.35, 9.82], [-15.4, -11.4], [0.15, 0.7, 1.25, 1.8], ['paint', T.grey], { y: Y, back: 'e' });
  p.goods('security', [9.4, 9.8], [-15.3, -11.5], Y + 0.15, 'books', 'w', 171, 0.4);
  p.goods('security', [9.4, 9.8], [-15.3, -13.4], Y + 1.8, 'cartons', 'w', 172, 0.4);
  p.picture('security', 'print', PRINT.board, [3.15, Y + 1.6, -9.6], Math.PI / 2, 1.9, 0.95, ['walnut', [1, 1, 1]]);
  p.lights('security', [6.5], [-13.4, -9.4], CEIL1, 'cool', 9);

  // ---- Staff rooms: lockers, a small kitchen, the head of the back stairs.
  for (let i = 0; i < 12; i++) {
    const x = 18.6 + i * 0.42, t = [T.sky, T.mint, T.peach][Math.floor(i / 4)]!;
    p.shape('staff', 'paint', rounded([x, Y, -7.62], [x + 0.41, Y + 1.85, -7.15], 0.012), t);
    for (let k = 0; k < 3; k++) p.box('staff', 'paint', T.dark, [x + 0.1, Y + 1.6 + k * 0.045, -7.625], [x + 0.31, Y + 1.615 + k * 0.045, -7.619]);
    p.shape('staff', 'chrome', rounded([x + 0.33, Y + 0.95, -7.65], [x + 0.36, Y + 1.08, -7.61], 0.008), T.white);
  }
  p.solid([18.6, Y, -7.65], [20.95, Y + 1.85, -7.15]);
  p.solid([23.05, Y, -7.65], [23.64, Y + 1.85, -7.15]);
  p.counter('staff', [23, 25.8], [-13, -12.4], 's', ['paint', T.sun], ['laminate', [1, 1, 1]], 0.92, Y);
  p.shelf('staff', [10.2, 10.65], [-15.6, -11], [0.2, 0.85, 1.5], ['paint', T.grey], { y: Y });
  p.goods('staff', [10.22, 10.6], [-15.5, -11.1], Y + 0.2, 'cartons', 'e', 181, 0.42);
  p.picture('staff', 'print', PRINT.board, [16, Y + 1.6, -7.15], Math.PI, 1.9, 0.95, ['walnut', [1, 1, 1]]);
  p.picture('staff', 'print', PRINT.poster4, [25.85, Y + 1.7, -10], -Math.PI / 2, 0.9, 1.35, ink);
  // Screens of cloth round the office corner.
  for (const [a, b] of [[[14.8, -13.5], [18.4, -13.42]], [[18.32, -16.2], [18.4, -13.5]]] as const) {
    p.block('staff', 'pile', c('#6f8fa8'), [a[0], Y + 0.06, a[1]], [b[0], Y + 1.45, b[1]], 0.02);
    p.box('staff', 'chrome', T.white, [a[0], Y + 1.45, a[1]], [b[0], Y + 1.47, b[1]]);
  }
  p.picture('staff', 'print', PRINT.toyBear, [16.6, Y + 1.0, -13.5], Math.PI, 0.3, 0.3, null);
  p.lights('staff', [12.8, 18, 23.2], [-15, -10], CEIL1, 'cool', 10);

  // ---- Food court: three bars along the south wall, booths, tables.
  const bars = [[3.4, 9.4, 'burger', 'menuA', T.red, 'sun'], [10.6, 16.6, 'slice', 'menuB', T.green, 'red'], [17.8, 24.4, 'frosty', 'menuA', T.pink, 'violet']] as const;
  for (const [x0, x1, sign, menu, t, k] of bars) {
    const mid = (x0 + x1) / 2;
    p.counter('food', [x0, x1], [13, 13.6], 's', ['gloss', t], ['marble', T.white], 1.02, Y);
    p.shape('food', 'gloss', rounded([x0, Y + 2.45, 13], [x1, Y + 3.35, 13.3], 0.05), T.white);
    p.solid([x0, Y + 2.45, 13], [x1, Y + 3.35, 13.3]);
    p.shape('food', 'signs', put(panel(3.2, 0.8, SIGNS[sign]), [mid, Y + 2.9, 12.995], Math.PI));
    for (const y of [2.47, 3.33]) p.strip('food_neon', k, [x0 + 0.05, Y + y, 12.96], [x1 - 0.05, Y + y, 12.96], 0.018);
    for (const s of [-1, 1]) p.both('food', 'chrome', T.white, [mid + s * ((x1 - x0) / 2 - 0.06) - 0.05, Y + 1.02, 13.1], [mid + s * ((x1 - x0) / 2 - 0.06) + 0.05, Y + 2.46, 13.2]);
    for (const s of [-1, 1]) p.picture('food', 'signs', SIGNS[menu], [mid + s * 1.2, Y + 2.2, 15.85], Math.PI, 1.5, 1.1, ['paint', T.dark]);
    p.box('food', 'chrome', c('#c8c4c0'), [x0 + 0.2, Y, 15.3], [x1 - 0.2, Y + 0.9, 15.85]);
    p.top([x0 + 0.2, Y + 0.8, 15.3], [x1 - 0.2, Y + 0.9, 15.85]);
    p.solid([x0 + 0.2, Y, 15.3], [x1 - 0.2, Y + 0.8, 15.85]);
    p.lamp([mid, Y + 2.3, 14.4], 'warm', 9, 7);
    p.lamp([mid, Y + 2.6, 12], k, 5, 7);
  }
  // Booths along the east windowless wall, back to back.
  for (const z of [-5.6, -2.4, 0.8, 4]) {
    for (const s of [-1, 1]) {
      const a = z + s * 0.95;
      p.block('food', 'gloss', T.teal, [24.1, Y, a - 0.25], [25.8, Y + 0.45, a + 0.25], 0.06);
      p.block('food', 'gloss', T.rose, [24.1, Y + 0.4, a + s * 0.16 - 0.1], [25.8, Y + 1.15, a + s * 0.16 + 0.1], 0.06);
    }
    p.shape('food', 'chrome', put(lathe([[0.24, 0], [0.24, 0.02], [0.04, 0.05], [0.04, 0.7]], 16), [25, Y, z], 0), T.white);
    p.shape('food', 'gloss', rounded([24.3, Y + 0.7, z - 0.35], [25.8, Y + 0.75, z + 0.35], 0.02), T.white);
    p.top([24.3, Y + 0.7, z - 0.35], [25.8, Y + 0.75, z + 0.35]);
    p.solid([24.95, Y, z - 0.05], [25.05, Y + 0.7, z + 0.05]);
  }
  p.neon('food_neon', 'EAT', [25.85, Y + 1.9, -2.4], -Math.PI / 2, 0.9, 'pink', { lamp: 7, fat: 1.2 });
  p.neon('food_neon', { icon: 'burger' }, [25.85, Y + 1.8, 1], -Math.PI / 2, 1.2, 'sun', { lamp: 6, fat: 1.2 });
  p.neon('food_neon', { icon: 'cone' }, [25.85, Y + 1.8, 4.4], -Math.PI / 2, 1.2, 'teal', { lamp: 6, fat: 1.2 });
  // Pillars along the open edge, square, with a tube down each.
  for (const [x, z] of [[2.3, 7.1], [7.6, 7.1], [12.8, 7.1], [18, 7.1], [18.1, -2.6], [18.1, 2.6], [18.1, -6.65]] as const) {
    p.shape('food', 'marble', rounded([x - 0.24, Y, z - 0.24], [x + 0.24, CEIL1, z + 0.24], 0.04), T.pink);
    p.solid([x - 0.24, Y, z - 0.24], [x + 0.24, CEIL1, z + 0.24]);
    p.strip('food_neon', 'teal', [x + (x > 17.9 && z < 7 ? -0.26 : 0), Y + 0.3, z - (x > 17.9 && z < 7 ? 0 : 0.26)], [x + (x > 17.9 && z < 7 ? -0.26 : 0), CEIL1 - 0.2, z - (x > 17.9 && z < 7 ? 0 : 0.26)], 0.014);
  }
  for (const x of [5, 9.8, 14.6, 20.6]) {
    p.shape('food', 'gloss', put(lathe([[0.36, -1.05], [0.34, -0.98], [0.2, -0.78], [0.05, -0.7], [0.02, -0.66], [0.012, 0]], 20), [x, CEIL1, 10], 0), T.rose);
    p.shape('food', 'bulb', put(lathe([[0.001, -1.04], [0.1, -1.03], [0.1, -0.9]], 12), [x, CEIL1, 10], 0));
    p.lamp([x, CEIL1 - 1.35, 10], 'warm', 11, 9);
  }
  p.lights('food', [22], [-4.6, 0, 4.6], CEIL1, 'warm', 10);
}

/** Cloth in folds hanging from a rail along Z, facing +X. */
function hung(z0: number, z1: number, folds: number, height = 3.3): Geometry {
  const g = newGeometry(), n = folds * 6;
  for (let i = 0; i <= n; i++) {
    const a = (i / 6) * Math.PI * 2, z = z0 + ((z1 - z0) * i) / n, x = 0.09 + Math.sin(a) * 0.045, slope = Math.cos(a) * 0.045 * Math.PI * 2 * (folds / (z1 - z0)), l = Math.hypot(1, slope);
    for (const y of [0, height]) {
      g.pos.push(x, y, z);
      g.nor.push(1 / l, 0, -slope / l);
      g.uv.push((z - z0) * 1.5, -y / 0.9);
    }
  }
  for (let i = 0; i < n; i++) g.idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  return g;
}

/** Puts the building into a Builder. `material` gives the material for each surface and light. */
export function buildMall(b: Builder, m: Mall, material: (id: Look) => Material): void {
  for (const x of m.boxes) b.slab(x.group, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn, x.tint);
  for (const w of m.wedges) b.wedge(w.group, w.bottom, w.top, material(w.surface), SURFACES[w.surface].tile, false, w.tint);
  for (const s of m.shapes) {
    // Shapes carry their picture's place in metres; the scans repeat at their own size.
    const tile = s.look in SURFACES ? SURFACES[s.look as SurfaceId].tile : 1;
    b.shape(s.group, material(s.look), tile === 1 ? s.g : { ...s.g, uv: s.g.uv.map((v) => v / tile) }, s.tint ?? undefined);
  }
  for (const s of m.solids) b.col('Mall', s.min, s.max);
  for (const s of m.solidWedges) b.colWedge('Mall', s.bottom, s.top);
  m.lamps.forEach((l, i) => { if (i < 16) b.lamp(`Lamp_${i + 1}`, l.pos, l.color, l.candela, l.range); });
  for (const s of m.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of m.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({ ...m.extras, lamps: m.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })) });
}

/** Flat colours, for building the mall without its scans. */
export function flatMaterials(b: Builder): (id: Look) => Material {
  return (id) => b.plain(id, [1, 1, 1], id === 'glass' || id === 'water' ? { alpha: 0.18 } : {});
}
