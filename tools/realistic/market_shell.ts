/**
 * The night market's streets and buildings, as plain data. `planMarket()` lays
 * it out, `buildMarket()` puts the plan into a Builder. North is -Z.
 *
 *            back alley (stairs up to both roof terraces)
 *   grocer | passage | noodle bar, kitchen | stairs | passage | arcade | workshop
 *            market street, six islands of stalls down the middle
 *   covered hall          | food court (open sky) | parcel depot | yard
 *
 * Over the noodle bar and the stairs lies a tea room; two footbridges join it
 * to terraces on the roofs of the grocer and the arcade.
 *
 * The wet street is real: puddles are holes in the asphalt with a thin dark
 * pane over them, and below hangs a mirror image of the signs and lit windows.
 */
import type { Material } from '@gltf-transform/core';
import * as THREE from 'three';
import { type Icon, icon, lathe, lettering, mirrored, panel, put, SHEET, tube, wordWidth, dice } from './market_art.ts';
import { type Builder, type Geometry, newGeometry, type V3 } from './kit.ts';

export interface Area { min: V3; max: V3 }

const FABRICS = { red: [0.72, 0.1, 0.07], cream: [0.9, 0.84, 0.7], blue: [0.1, 0.24, 0.5], green: [0.1, 0.36, 0.2], yellow: [0.9, 0.56, 0.1], plum: [0.32, 0.1, 0.32] } as const satisfies Record<string, V3>;
export type Fabric = keyof typeof FABRICS;

/** Colours of light, linear. */
export const NEON = {
  pink: [1, 0.06, 0.22], cyan: [0.05, 0.72, 1], magenta: [1, 0.06, 0.72], amber: [1, 0.42, 0.06], green: [0.12, 1, 0.34], violet: [0.36, 0.14, 1], warm: [1, 0.76, 0.5], cool: [0.75, 0.9, 1],
} as const satisfies Record<string, V3>;
export type NeonColour = keyof typeof NEON;

interface Scan { scan: string; tint: V3; tile: number; flat: V3; roughness?: number }
const scan = (id: string, tint: V3, tile: number, roughness = 1): Scan => ({ scan: id, tint, tile, flat: tint, roughness });
const paint = (tint: V3, roughness: number): Scan => ({ scan: '', tint, tile: 1, flat: tint, roughness });

/** Which scan each surface is. Wet ones have their roughness turned down. */
export const SURFACES = {
  asphalt: scan('asphalt_02', [0.36, 0.37, 0.41], 3, 0.5),
  paving: scan('concrete_tiles_02', [0.42, 0.43, 0.46], 2.4, 0.48),
  brick: scan('red_brick_03', [0.72, 0.62, 0.6], 2),
  whitebrick: scan('whitewashed_brick', [0.62, 0.64, 0.66], 2.2),
  concrete: scan('concrete_wall_008', [0.62, 0.63, 0.66], 3),
  roofing: scan('concrete_wall_008', [0.3, 0.31, 0.34], 3, 0.5),
  teal: scan('painted_plaster_wall', [0.2, 0.42, 0.42], 2.4),
  ochre: scan('painted_plaster_wall', [0.78, 0.5, 0.24], 2.4),
  crimson: scan('painted_plaster_wall', [0.34, 0.1, 0.09], 2.4),
  navy: scan('painted_plaster_wall', [0.1, 0.11, 0.24], 2.4),
  cream: scan('painted_plaster_wall', [0.8, 0.74, 0.62], 2.4),
  tiles: scan('long_white_tiles', [0.86, 0.9, 0.9], 1.6, 0.8),
  floor: scan('square_tiles_03', [0.6, 0.6, 0.6], 2, 0.8),
  screed: scan('concrete_wall_008', [0.2, 0.22, 0.26], 4, 0.45),
  wood: scan('dark_wood', [0.42, 0.34, 0.29], 1.4),
  iron: scan('corrugated_iron_02', [0.6, 0.62, 0.65], 2.2),
  plate: scan('metal_plate', [0.6, 0.62, 0.64], 1.5),
  shutter: scan('worn_shutter', [0.8, 0.82, 0.85], 2.4),
  cloth_red: scan('rough_linen', FABRICS.red, 0.8), cloth_cream: scan('rough_linen', FABRICS.cream, 0.8), cloth_blue: scan('rough_linen', FABRICS.blue, 0.8),
  cloth_green: scan('rough_linen', FABRICS.green, 0.8), cloth_yellow: scan('rough_linen', FABRICS.yellow, 0.8), cloth_plum: scan('rough_linen', FABRICS.plum, 0.8),
  carton: scan('concrete_wall_008', [0.5, 0.34, 0.2], 2.4),
  steel: paint([0.06, 0.065, 0.07], 0.45),
  board: paint([0.012, 0.012, 0.016], 0.3),
  pane_dark: paint([0.012, 0.016, 0.026], 0.08),
  glass: paint([0.5, 0.6, 0.65], 0.05),
  /** Seen through by half: wet asphalt with the mirror image under it. */
  puddle: scan('asphalt_02', [0.24, 0.25, 0.3], 3, 0.14),
  puddle_paving: scan('concrete_tiles_02', [0.26, 0.27, 0.31], 2.4, 0.14),
  below: paint([0.02, 0.02, 0.024], 0.9),
} satisfies Record<string, Scan>;
export type SurfaceId = keyof typeof SURFACES;

/** Things that shine: `neon_<colour>`, the pictures, and soft light on a wall. */
export type GlowId = `neon_${NeonColour}` | `halo_${NeonColour}` | 'signs' | 'windows' | 'city' | 'bulb' | 'lantern' | 'lantern_gold';
export type Look = SurfaceId | GlowId;

export type RoomKind = 'street' | 'alley' | 'passage' | 'shop' | 'bar' | 'kitchen' | 'stairs' | 'tea' | 'arcade' | 'workshop' | 'terrace' | 'hall' | 'court' | 'depot' | 'yard';
export interface Room extends Area { id: string; kind: RoomKind; name: string; outdoors: boolean }
export interface PlanLamp { pos: V3; color: V3; candela: number; range: number }
export interface PlanSpawn { pos: V3; yaw: number; room: string }
export interface PlanWindow { pos: V3; yaw: number; kind: 'large' | 'small'; }
/** A scan used as scenery: joined into its group's one object. */
export interface PlanFitting { item: 'lampWall' | 'aircon' | 'airconRusty' | 'camera' | 'hangingLamp' | 'cagedLight' | 'meter' | 'meterWide' | 'shutterDoor' | 'shutterDoorPainted' | 'shutterWindow' | 'shutterWindowPainted' | 'manhole' | 'car' | 'duct' | 'crown' | 'cornice' | 'streetLamp' | 'extinguisher'; group: string; pos: V3; yaw: number; scale?: V3 }

export interface Market {
  rooms: Room[];
  boxes: { group: string; surface: SurfaceId; min: V3; max: V3; turn?: boolean }[];
  wedges: { group: string; surface: SurfaceId; bottom: V3[]; top: V3[] }[];
  shapes: { group: string; look: Look; g: Geometry }[];
  solids: Area[];
  solidWedges: { bottom: V3[]; top: V3[] }[];
  /** Solid tops things may stand on, with the floor they rise from. */
  tops: Area[];
  flights: { name: string; rise: number; run: number }[];
  doorways: { name: string; width: number; height: number }[];
  windows: PlanWindow[];
  fittings: PlanFitting[];
  lamps: PlanLamp[];
  spawns: { props: PlanSpawn[]; hunters: PlanSpawn[] };
  extras: Record<string, unknown>;
}

// ---- measures
/** Walls are 0.3 m thick, drawn as two halves so each side has its own face. */
const H = 0.15;
const CEIL = 3.6, UP = 4, CEIL1 = 7.2, ROOF = 7.5, TALL = 10.4;
/** Building lines. */
const W = -26, E = 26, BACK = -18, NB = -14, NF = -5, SF = 5, SB = 19;
const DOOR = 1.6, HEAD = 2.45;

interface Hole { a: number; b: number; y0: number; y1: number; /** Solid though open to see through: a window. */ shut?: true; /** A gap in a low wall, open above: no frame. */ gap?: true }
type Face = [group: string, surface: SurfaceId] | null;

class Plan {
  readonly m: Market = {
    rooms: [], boxes: [], wedges: [], shapes: [], solids: [], solidWedges: [], tops: [], flights: [], doorways: [], windows: [], fittings: [], lamps: [],
    spawns: { props: [], hunters: [] }, extras: {},
  };

  box(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    if (min.some((v, i) => max[i]! - v < 1e-6)) return;
    this.m.boxes.push({ group, surface, min, max, ...(turn && { turn }) });
  }

  solid(min: V3, max: V3): void {
    if (min.some((v, i) => max[i]! - v < 1e-6)) return;
    this.m.solids.push({ min, max });
  }

  both(group: string, surface: SurfaceId, min: V3, max: V3, turn = false): void {
    this.box(group, surface, min, max, turn);
    this.solid(min, max);
  }

  /** A solid top things are put on. */
  top(min: V3, max: V3): void {
    this.solid(min, max);
    this.m.tops.push({ min, max });
  }

  shape(group: string, look: Look, g: Geometry, mirror = false): void {
    this.m.shapes.push({ group, look, g });
    if (mirror) this.m.shapes.push({ group: 'NOCOL_mirror', look, g: mirrored(g) });
  }

  /** Corners in any order round the shape; they are turned anticlockwise here. */
  private turned(bottom: V3[], top: V3[]): { bottom: V3[]; top: V3[] } {
    const area = top.reduce((n, p, i) => n + p[0] * top[(i + 1) % 4]![2] - top[(i + 1) % 4]![0] * p[2], 0);
    return area < 0 ? { bottom, top } : { bottom: [...bottom].reverse(), top: [...top].reverse() };
  }

  wedge(group: string, surface: SurfaceId, bottom: V3[], top: V3[]): void {
    this.m.wedges.push({ group, surface, ...this.turned(bottom, top) });
  }

  solidWedge(bottom: V3[], top: V3[]): void {
    this.m.solidWedges.push(this.turned(bottom, top));
  }

  /** A wall along X (`at` is its z) or along Z (`at` is its x). `neg` is the face towards smaller numbers. */
  wall(axis: 'x' | 'z', at: number, from: number, to: number, y0: number, y1: number, neg: Face, pos: Face, holes: Hole[] = []): void {
    // Walls along X take the corners.
    const a0 = axis === 'x' ? from - H : from + H, a1 = axis === 'x' ? to + H : to - H;
    const cuts = [...new Set([a0, a1, ...holes.flatMap((h) => [h.a, h.b])])].filter((v) => v >= a0 && v <= a1).sort((p, q) => p - q);
    const area = (p: number, q: number, ya: number, yb: number, d0: number, d1: number): [V3, V3] =>
      axis === 'x' ? [[p, ya, at + d0], [q, yb, at + d1]] : [[at + d0, ya, p], [at + d1, yb, q]];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const p = cuts[i]!, q = cuts[i + 1]!, here = holes.filter((h) => h.a < q - 1e-6 && h.b > p + 1e-6).sort((g, h) => g.y0 - h.y0);
      const runs = (list: Hole[], each: (ya: number, yb: number) => void) => {
        let y = y0;
        for (const h of list) {
          if (h.y0 > y) each(y, h.y0);
          y = Math.max(y, h.y1);
        }
        if (y1 > y) each(y, y1);
      };
      runs(here, (ya, yb) => {
        if (neg) this.box(neg[0], neg[1], ...area(p, q, ya, yb, -H, 0));
        if (pos) this.box(pos[0], pos[1], ...area(p, q, ya, yb, 0, H));
      });
      runs(here.filter((h) => !h.shut), (ya, yb) => this.solid(...area(p, q, ya, yb, -H, H)));
    }
    for (const h of holes) {
      if (h.gap) continue;
      const g = (pos ?? neg)![0], t = 0.05, out = H + 0.03;
      // A steel frame lines each opening.
      this.box(g, 'steel', ...area(h.a, h.a + t, h.y0, h.y1, -out, out));
      this.box(g, 'steel', ...area(h.b - t, h.b, h.y0, h.y1, -out, out));
      this.box(g, 'steel', ...area(h.a + t, h.b - t, h.y1 - t, h.y1, -out, out));
      if (h.y0 > y0) this.box(g, 'steel', ...area(h.a - 0.04, h.b + 0.04, h.y0 - 0.04, h.y0 + 0.01, -out - 0.06, out + 0.02));
      else if (!h.shut) this.m.doorways.push({ name: `${axis}=${at} at ${(h.a + h.b) / 2}`, width: h.b - h.a - 2 * t, height: h.y1 - h.y0 - t });
    }
  }

  /** A floor or roof: its top at `y`, `thick` deep. */
  slab(group: string, surface: SurfaceId, x: [number, number], z: [number, number], y: number, thick = 0.2): void {
    this.both(group, surface, [x[0], y - thick, z[0]], [x[1], y, z[1]]);
  }

  room(id: string, kind: RoomKind, name: string, x: [number, number], z: [number, number], y: [number, number], outdoors = false): void {
    this.m.rooms.push({ id, kind, name, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]], outdoors });
  }

  lamp(pos: V3, colour: NeonColour | V3, candela: number, range: number): void {
    this.m.lamps.push({ pos, color: typeof colour === 'string' ? [...NEON[colour]] : colour, candela, range });
  }

  fit(item: PlanFitting['item'], group: string, pos: V3, yaw = 0, scale?: V3): void {
    this.m.fittings.push({ item, group, pos, yaw, ...(scale && { scale }) });
  }

  /** Railing between two points at height `y`. */
  rail(group: string, a: [number, number], b: [number, number], y: number, yb = y): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.1)), along = a[1] === b[1];
    const wide = (p: [number, number], ya: number, q: [number, number], yc: number, lo: number, hi: number, t: number) => {
      const s = along ? [0, t] : [t, 0];
      const c = (k: number, h: number): V3[] => [
        [p[0] - s[0]! * k, ya + h, p[1] - s[1]! * k], [q[0] - s[0]! * k, yc + h, q[1] - s[1]! * k], [q[0] + s[0]! * k, yc + h, q[1] + s[1]! * k], [p[0] + s[0]! * k, ya + h, p[1] + s[1]! * k]];
      return { bottom: c(1, lo), top: c(1, hi) };
    };
    for (let i = 0; i <= n; i++) {
      const f = i / n, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, yy = y + (yb - y) * f;
      this.box(group, 'steel', [x - 0.025, yy, z - 0.025], [x + 0.025, yy + 1.05, z + 0.025]);
    }
    for (const [lo, hi, t] of [[1.03, 1.08, 0.03], [0.68, 0.7, 0.012], [0.36, 0.38, 0.012]] as const) {
      const w = wide(a, y, b, yb, lo, hi, t);
      this.wedge(group, 'steel', w.bottom, w.top);
    }
    const s = wide(a, y, b, yb, 0, 1.1, 0.04);
    this.solidWedge(s.bottom, s.top);
  }

  /**
   * Stairs along X or Z from `s0` at height y0 to `s1` at height y1, between
   * `w0` and `w1` across. Open stairs have treads on two beams; shut ones are solid.
   */
  stairs(name: string, group: string, axis: 'x' | 'z', s0: number, s1: number, w0: number, w1: number, y0: number, y1: number, surface: SurfaceId, open: boolean): void {
    const n = Math.round((y1 - y0) / (1 / 6)), dir = Math.sign(s1 - s0), run = Math.abs(s1 - s0) / n, rise = (y1 - y0) / n;
    const at = (s: number, w: number, y: number): V3 => (axis === 'x' ? [s, y, w] : [w, y, s]);
    const put2 = (sa: number, sb: number, wa: number, wb: number, ya: number, yb: number, surf: SurfaceId) => {
      const p = at(Math.min(sa, sb), wa, ya), q = at(Math.max(sa, sb), wb, yb);
      this.box(group, surf, p, q);
    };
    for (let i = 0; i < n; i++) {
      const a = s0 + dir * run * i, top = y0 + rise * (i + 1);
      put2(a, a + dir * (run + (open ? 0.03 : 0)), w0, w1, open ? top - 0.04 : y0, top, surface);
    }
    // The nosings lie half a step above the ramp people walk up.
    const ramp = (lo: number, hi: number, wa: number, wb: number): [V3[], V3[]] => [
      [at(s0, wa, y0 + lo), at(s1, wa, y1 + lo), at(s1, wb, y1 + lo), at(s0, wb, y0 + lo)],
      [at(s0, wa, y0 + hi), at(s1, wa, y1 + hi), at(s1, wb, y1 + hi), at(s0, wb, y0 + hi)]];
    if (open) for (const [wa, wb] of [[w0 - 0.05, w0], [w1, w1 + 0.05]] as const) this.wedge(group, 'steel', ...ramp(-0.26, 0.04, wa, wb));
    if (open) this.solidWedge(...ramp(-0.22, 0, w0, w1));
    else {
      const [, top] = ramp(0, 0, w0, w1);
      this.solidWedge([at(s0, w0, y0 - 0.05), at(s1, w0, y0 - 0.05), at(s1, w1, y0 - 0.05), at(s0, w1, y0 - 0.05)], top);
    }
    this.m.flights.push({ name, rise: y1 - y0, run: Math.abs(s1 - s0) });
  }

  // ------------------------------------------------------------------ light

  /** A word or picture in neon on the wall at `pos`, foot of the letters at its height, facing `yaw`. */
  neon(group: string, what: string | { icon: Icon }, pos: V3, yaw: number, size: number, colour: NeonColour, opts: { board?: true; lamp?: number; mirror?: false; halo?: false } = {}): void {
    const lines = typeof what === 'string' ? lettering(what, size) : icon(what.icon, size);
    const wide = typeof what === 'string' ? wordWidth(what, size) : size, r = Math.max(0.013, Math.min(0.024, size * 0.028));
    const mirror = opts.mirror ?? true, lift = opts.board ? 0.06 : 0;
    const out: V3 = [Math.sin(yaw), 0, Math.cos(yaw)];
    const off = (d: number, y = 0): V3 => [pos[0] + out[0] * d, pos[1] + y, pos[2] + out[2] * d];
    this.shape(group, `neon_${colour}`, put(tube(lines, r, lift + 0.055), pos, yaw), mirror);
    if (opts.halo !== false) this.shape(group, `halo_${colour}`, put(panel(wide + size * 1.5, size * 2.6), off(lift + 0.012, size / 2), yaw), mirror);
    if (opts.board) {
      const m = size * 0.3, across = Math.abs(out[0]) > 0.5;
      const half: V3 = across ? [0.03, 0, wide / 2 + m] : [wide / 2 + m, 0, 0.03], c = off(0.03);
      this.box(group, 'board', [c[0] - half[0], pos[1] - m, c[2] - half[2]], [c[0] + half[0], pos[1] + size + m, c[2] + half[2]]);
    }
    if (opts.lamp) this.lamp(off(0.7, size / 2), colour, opts.lamp, 9);
  }

  /** Letters one under another on a board that stands out from a wall, read from both sides. `out` is which way it stands. */
  blade(group: string, text: string, x: number, y: number, z: number, size: number, colour: NeonColour, edge: NeonColour): void {
    const step = size * 1.28, h = step * text.length + 0.3, w = size + 0.34, top = y + h;
    this.box(group, 'board', [x - 0.07, y, z - w / 2], [x + 0.07, top, z + w / 2]);
    for (const s of [1, -1]) {
      const yaw = (s * Math.PI) / 2;
      [...text].forEach((ch, i) => this.shape(group, `neon_${colour}`, put(tube(lettering(ch, size), 0.02, 0.05), [x + s * 0.07, top - 0.2 - size - i * step, z], yaw), true));
      const a = w / 2 - 0.07, b = h - 0.14;
      this.shape(group, `neon_${edge}`, put(tube([[[-a, 0], [a, 0], [a, b], [-a, b], [-a, 0]]], 0.014, 0.04), [x + s * 0.07, y + 0.07, z], yaw), true);
      this.shape(group, `halo_${colour}`, put(panel(w * 0.98, h * 0.98), [x + s * 0.076, y + h / 2, z], yaw));
      this.lamp([x + s * 0.8, y + h / 2, z], colour, 9, 10);
    }
    for (const yy of [y + 0.3, top - 0.3]) this.box(group, 'steel', [x - 0.02, yy, z - w / 2 - 0.4], [x + 0.02, yy + 0.04, z - w / 2]);
  }

  /** A lit box sign with one of the pictures from the sign sheet. Its middle at `pos`. */
  sign(group: string, picture: keyof typeof SHEET, pos: V3, yaw: number, w: number, h: number, opts: { mirror?: false; back?: true } = {}): void {
    const s = Math.sin(yaw), c = Math.cos(yaw), t = 0.06, hx = Math.abs(c) * w / 2 + Math.abs(s) * t, hz = Math.abs(s) * w / 2 + Math.abs(c) * t;
    this.box(group, 'steel', [pos[0] - hx, pos[1] - h / 2, pos[2] - hz], [pos[0] + hx, pos[1] + h / 2, pos[2] + hz]);
    const front = (turn: number) => put(panel(w - 0.06, h - 0.06, SHEET[picture]), [pos[0] + Math.sin(turn) * (t + 0.004), pos[1], pos[2] + Math.cos(turn) * (t + 0.004)], turn);
    this.shape(group, 'signs', front(yaw), opts.mirror ?? true);
    if (opts.back) this.shape(group, 'signs', front(yaw + Math.PI), opts.mirror ?? true);
  }

  tubeLight(group: string, x: [number, number], y: number, z: [number, number], look: GlowId = 'bulb', mirror = false): void {
    const r = 0.018, along = x[1] - x[0] > z[1] - z[0];
    const g = tube(along ? [[[x[0], 0], [x[1], 0]]] : [[[-z[1], 0], [-z[0], 0]]], r, 0);
    this.shape(group, look, along ? put(g, [0, y, z[0]], 0) : put(g, [x[0], y, 0], Math.PI / 2), mirror);
  }

  /** A wire from `a` to `b`, sagging, with lanterns or bulbs on it. */
  string(group: string, a: V3, b: V3, sag: number, n: number, what: 'lantern' | 'bulb'): void {
    const at = (f: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f];
    const parts = 14;
    for (let i = 0; i < parts; i++) {
      const p = at(i / parts), q = at((i + 1) / parts), t = 0.008;
      const side: V3 = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? [0, 0, t] : [t, 0, 0];
      const c = (v: V3, s: number, h: number): V3 => [v[0] + side[0] * s, v[1] + h, v[2] + side[2] * s];
      this.wedge(group, 'steel', [c(p, -1, 0), c(q, -1, 0), c(q, 1, 0), c(p, 1, 0)], [c(p, -1, 2 * t), c(q, -1, 2 * t), c(q, 1, 2 * t), c(p, 1, 2 * t)]);
    }
    const bulb = lathe([[0.001, -0.13], [0.03, -0.12], [0.042, -0.09], [0.03, -0.05], [0.016, -0.03]], 8);
    const body = lathe([[0.1, -0.52], [0.17, -0.47], [0.21, -0.36], [0.215, -0.29], [0.2, -0.2], [0.16, -0.12], [0.1, -0.08]], 14);
    const cap = lathe([[0.001, -0.08], [0.1, -0.08], [0.1, -0.05], [0.02, -0.045], [0.012, 0]], 10), foot = lathe([[0.04, -0.7], [0.03, -0.57], [0.1, -0.56], [0.1, -0.52], [0.001, -0.52]], 10);
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.5) / n);
      if (what === 'bulb') this.shape(group, 'bulb', put(bulb, p, 0), true);
      else {
        this.shape(group, i % 3 === 1 ? 'lantern_gold' : 'lantern', put(body, p, 0), true);
        for (const g of [cap, foot]) this.shape(group, 'steel', put(g, p, 0));
      }
    }
  }

  // ------------------------------------------------------------------ stalls

  /** A market stall: poles, a counter with cloth to the ground, a striped awning. Open at the back. */
  stall(group: string, x: number, z: number, facing: 0 | 1 | 2 | 3, w: number, stripe: [Fabric, Fabric], picture: keyof typeof SHEET | null, depth = 1.9): void {
    const cos = [1, 0, -1, 0][facing]!, sin = [0, 1, 0, -1][facing]!;
    const at = (a: number, y: number, d: number): V3 => [x + a * cos + d * sin, y, z + d * cos - a * sin];
    const span = (p: V3, q: V3): [V3, V3] => [p.map((v, i) => Math.min(v, q[i]!)) as V3, p.map((v, i) => Math.max(v, q[i]!)) as V3];
    const box = (s: SurfaceId, a0: number, a1: number, y0: number, y1: number, d0: number, d1: number) => this.box(group, s, ...span(at(a0, y0, d0), at(a1, y1, d1)));
    const f = depth / 2, half = w / 2, cloth = `cloth_${stripe[0]}` as const;
    const high = (d: number) => 2.78 - ((d + f) / (depth + 0.55)) * 0.46;
    // Counter.
    box('wood', -half + 0.05, half - 0.05, 0.85, 0.9, f - 0.8, f + 0.02);
    this.top(...span(at(-half + 0.05, 0.83, f - 0.8), at(half - 0.05, 0.9, f + 0.02)));
    box(cloth, -half + 0.06, half - 0.06, 0.03, 0.85, f - 0.03, f);
    this.solid(...span(at(-half + 0.06, 0, f - 0.08), at(half - 0.06, 0.85, f)));
    for (const s of [-1, 1]) {
      const a = s * (half - 0.03);
      box(cloth, Math.min(a, a - s * 0.02), Math.max(a, a - s * 0.02), 0.03, 0.85, f - 0.78, f - 0.03);
      this.solid(...span(at(a, 0, f - 0.78), at(a - s * 0.05, 0.85, f - 0.03)));
      for (const d of [f - 0.03, -f + 0.03]) {
        box('steel', a - 0.02, a + 0.02, 0, high(d), d - 0.02, d + 0.02);
        this.solid(...span(at(a - 0.03, 0, d - 0.03), at(a + 0.03, high(d), d + 0.03)));
      }
    }
    // Awning, one strip of cloth after another, with a scalloped edge.
    const n = Math.round((w + 0.3) / 0.42), strip = (w + 0.3) / n, front = f + 0.55;
    for (let i = 0; i < n; i++) {
      const a0 = -half - 0.15 + i * strip, a1 = a0 + strip, s = `cloth_${stripe[i % 2]!}` as SurfaceId;
      // Sags a little between the front bar and the back.
      const lines = [-f, -f / 3, f / 2, front], y = (d: number) => high(d) - (d === -f || d === front ? 0 : 0.035);
      for (let k = 0; k < 3; k++) {
        const [p, q] = [lines[k]!, lines[k + 1]!];
        const c = (h: number): V3[] => [at(a0, y(p) + h, p), at(a1, y(p) + h, p), at(a1, y(q) + h, q), at(a0, y(q) + h, q)];
        this.wedge(group, s, c(0), c(0.012));
      }
      const g = newGeometry(), yy = high(front), out: V3 = [sin, 0, cos], rim: [number, number][] = [[a0, 0.012], [a0, -0.15], [a0 + strip * 0.2, -0.2], [a0 + strip * 0.5, -0.225], [a0 + strip * 0.8, -0.2], [a1, -0.15], [a1, 0.012]];
      for (const side of [1, -1]) {
        const from = g.pos.length / 3;
        for (const [a, h] of rim) {
          g.pos.push(...at(a, yy + h, front + side * 0.004));
          g.nor.push(out[0] * side, 0, out[2] * side);
          g.uv.push(a / 0.8, h / 0.8);
        }
        for (let k = 1; k + 1 < rim.length; k++) g.idx.push(...(side === 1 ? [from, from + k, from + k + 1] : [from, from + k + 1, from + k]));
      }
      this.shape(group, s, g);
    }
    const roof = (h: number): V3[] => [at(-half - 0.15, high(-f) + h, -f), at(half + 0.15, high(-f) + h, -f), at(half + 0.15, high(front) + h, front), at(-half - 0.15, high(front) + h, front)];
    this.solidWedge(roof(-0.03), roof(0.03));
    const yaw = (facing * Math.PI) / 2;
    // A warm tube under the cloth.
    const g = tube([[[-half * 0.55, 0], [half * 0.55, 0]]], 0.018, 0);
    this.shape(group, 'bulb', put(g, at(0, 2.32, 0.35), yaw), true);
    box('steel', -half * 0.6, half * 0.6, 2.345, 2.375, 0.32, 0.38);
    this.lamp(at(0, 2.15, 0.5), 'warm', 7, 7);
    if (picture) {
      this.sign(group, picture, at(0, 2.74, f + 0.3), yaw, 1.36, 0.66);
      for (const s of [-0.5, 0.5]) box('steel', s - 0.015, s + 0.015, 2.34, 2.45, f + 0.28, f + 0.31);
    }
  }

  /** Boards on a steel frame against a wall. `tops` are the heights things stand at. */
  shelf(group: string, x: [number, number], z: [number, number], tops: number[], surface: SurfaceId = 'wood', y = 0): void {
    const high = Math.max(...tops) + 0.5;
    for (const px of [x[0], x[1] - 0.04]) for (const pz of [z[0], z[1] - 0.04]) this.both(group, 'steel', [px, y, pz], [px + 0.04, y + high, pz + 0.04]);
    for (const t of tops) {
      this.box(group, surface, [x[0], y + t - 0.035, z[0]], [x[1], y + t, z[1]]);
      this.top([x[0], y + t - 0.035, z[0]], [x[1], y + t, z[1]]);
    }
  }

  /** A counter with a closed front and an open back. `open` is the side you stand at to serve. */
  counter(group: string, x: [number, number], z: [number, number], open: 'n' | 's' | 'e' | 'w', front: SurfaceId, top: SurfaceId, h = 0.92, y = 0): void {
    this.box(group, top, [x[0] - 0.03, y + h - 0.05, z[0] - 0.03], [x[1] + 0.03, y + h, z[1] + 0.03]);
    this.top([x[0] - 0.03, y + h - 0.05, z[0] - 0.03], [x[1] + 0.03, y + h, z[1] + 0.03]);
    const t = 0.06;
    if (open !== 'n') this.both(group, front, [x[0], y, z[0]], [x[1], y + h - 0.05, z[0] + t]);
    if (open !== 's') this.both(group, front, [x[0], y, z[1] - t], [x[1], y + h - 0.05, z[1]]);
    if (open !== 'w') this.both(group, front, [x[0], y, z[0]], [x[0] + t, y + h - 0.05, z[1]]);
    if (open !== 'e') this.both(group, front, [x[1] - t, y, z[0]], [x[1], y + h - 0.05, z[1]]);
  }

  /** Windows that are only a picture: a lit or dark pane on the wall, with a real frame round it. */
  windows(group: string, along: number[], y: number, at: number, yaw: number, roll: () => number, kind: 'large' | 'small' = 'large'): void {
    const [w, h] = kind === 'large' ? [1.62, 1.62] : [0.72, 1.62];
    const side = Math.abs(Math.sin(yaw)) > 0.5;
    for (const v of along) {
      const [x, z] = side ? [at, v] : [v, at];
      const n = Math.floor(roll() * 8), u = (n % 4) / 4, t = Math.floor(n / 4) / 2, on = roll() < 0.52;
      const g = put(panel(w, h, [u, t, u + 0.25, t + 0.5]), [x + Math.sin(yaw) * 0.012, y + 1.18, z + Math.cos(yaw) * 0.012], yaw);
      this.shape(group, on ? 'windows' : 'pane_dark', g, on);
      this.m.windows.push({ pos: [x, y, z], yaw, kind });
    }
  }

  // ------------------------------------------------------------------ ground

  /** Ground in the open, its top at 0, with puddles cut out of it. A puddle is x, z, and its two radii. */
  wet(group: string, surface: SurfaceId, x: [number, number], z: [number, number], puddles: [number, number, number, number][] = []): void {
    this.solid([x[0], -0.3, z[0]], [x[1], 0, z[1]]);
    const outline = [[x[0], z[0]], [x[1], z[0]], [x[1], z[1]], [x[0], z[1]]].map(([a, b]) => new THREE.Vector2(a, b));
    const holes = puddles.map(([px, pz, rx, rz], n) => {
      const roll = dice(Math.round(Math.abs(px * 131 + pz * 977)) + n * 53 + 11), waves = [2, 3, 5, 7].map((k) => [k, roll() * 6.28, (0.28 * (0.5 + roll())) / Math.sqrt(k)]);
      return Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2, r = 1 + waves.reduce((s, [k, p, m]) => s + Math.sin(a * k! + p!) * m!, 0) * 0.62;
        return new THREE.Vector2(px + Math.cos(a) * rx * r, pz + Math.sin(a) * rz * r);
      });
    });
    for (const h of holes) for (const p of h) if (p.x < x[0] + 0.02 || p.x > x[1] - 0.02 || p.y < z[0] + 0.02 || p.y > z[1] - 0.02) throw new Error(`A puddle at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} runs off ${group}`);
    const flat = (points: THREE.Vector2[], faces: number[][], y: number, tile: number): Geometry => {
      const g = newGeometry();
      for (const p of points) {
        g.pos.push(p.x, y, p.y);
        g.nor.push(0, 1, 0);
        g.uv.push(p.x / tile, p.y / tile);
      }
      for (const [a, b, c] of faces) {
        const [p, q, r] = [points[a!]!, points[b!]!, points[c!]!];
        const up = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0;
        g.idx.push(...(up ? [a!, b!, c!] : [a!, c!, b!]));
      }
      return g;
    };
    this.shape(group, surface, flat([...outline, ...holes.flat()], THREE.ShapeUtils.triangulateShape(outline, holes), 0, SURFACES[surface].tile));
    const pane = surface === 'paving' ? 'puddle_paving' : 'puddle';
    for (const h of holes) this.shape(group, pane, flat(h, THREE.ShapeUtils.triangulateShape(h, []), -0.006, SURFACES[pane].tile));
  }

  /** The dark mass of a building as a puddle shows it. */
  shadowed(min: V3, max: V3): void {
    this.box('NOCOL_mirror', 'below', [min[0], -max[1], min[2]], [max[0], -min[1] - 0.02, max[2]]);
  }

  spawn(kind: 'props' | 'hunters', room: string, x: number, z: number, yaw: number, y = 0): void {
    this.m.spawns[kind].push({ pos: [x, y + 0.05, z], yaw, room });
  }
}

/** Everything indoors and on the roofs that only gives a place its look: cloths, beams, rugs, tanks. */
function dressRooms(p: Plan): void {
  // Covered market: striped canopies hung over the counters, banners, tiled walls and drains.
  for (const [x, stripe] of [[-23.2, ['blue', 'cream']], [-18, ['green', 'cream']], [-12.9, ['red', 'cream']]] as [number, [Fabric, Fabric]][]) {
    for (let i = 0; i < 10; i++) {
      const z0 = 9.7 + i * 0.44, z1 = z0 + 0.44, cloth = `cloth_${stripe[i % 2]!}` as SurfaceId;
      for (const s of [-1, 1]) {
        const c = (h: number): V3[] => [[x, 3.2 + h, z0], [x + s * 1.05, 2.75 + h, z0], [x + s * 1.05, 2.75 + h, z1], [x, 3.2 + h, z1]];
        p.wedge('hall', cloth, c(0), c(0.012));
        p.box('hall', cloth, [x + s * 1.05 - 0.005, 2.54, z0], [x + s * 1.05 + 0.005, 2.76, z1]);
      }
    }
    for (const z of [9.8, 14]) p.box('hall', 'steel', [x - 0.012, 3.2, z - 0.012], [x + 0.012, 4.75, z + 0.012]);
    p.box('hall', 'steel', [x + (x < -20 ? 0.7 : -0.74), 0.002, 9.4], [x + (x < -20 ? 0.74 : -0.7), 0.005, 14.6]);
  }
  p.sign('hall', 'fresh', [-23.2, 3.5, 9.62], Math.PI, 1.5, 0.74, { mirror: false });
  p.sign('hall', 'fresh', [-18, 3.5, 9.62], Math.PI, 1.5, 0.74, { mirror: false });
  p.sign('hall', 'dumplings', [-12.9, 3.5, 9.62], Math.PI, 1.5, 0.74, { mirror: false });
  p.box('hall', 'tiles', [W + H, 0, SF + H], [W + H + 0.012, 1.5, SB - H]);
  p.box('hall', 'tiles', [W + H, 0, SB - H - 0.012], [-10 - H, 1.5, SB - H]);
  for (const [i, x] of [-24.4, -21.9, -14.1, -11.6].entries()) p.box('hall', `cloth_${(['red', 'yellow', 'plum', 'green'] as const)[i]!}`, [x - 0.4, 2.1, SB - H - 0.05], [x + 0.4, 4.3, SB - H - 0.035]);

  // Noodle bar: panelling, beams, short curtains over the window and a shelf of bowls.
  p.box('noodles', 'wood', [-14.25, 0, -9.85], [-5.8, 1.05, -9.835]);
  p.box('noodles', 'wood', [-14.25, 0, -9.85], [-14.235, 1.05, NF - H]);
  p.box('noodles', 'wood', [-3.165, 0, -9.85], [-3.15, 1.05, NF - H]);
  for (let x = -13.4; x < -3.4; x += 1.9) p.box('noodles', 'wood', [x - 0.07, CEIL - 0.16, -9.85], [x + 0.07, CEIL, NF - H]);
  for (let i = 0; i < 8; i++) p.box('noodles', 'cloth_blue', [-13.3 + i * 0.58, 2.2, NF - H - 0.06], [-12.76 + i * 0.58, 2.68, NF - H - 0.045]);
  p.box('noodles', 'wood', [-13.9, 2.5, -9.85], [-8.5, 2.53, -9.6]);
  const bowl = lathe([[0.001, 0], [0.045, 0], [0.05, 0.015], [0.1, 0.05], [0.115, 0.085], [0.105, 0.085], [0.001, 0.03]], 14);
  for (let i = 0; i < 16; i++) for (let k = 0; k < 1 + ((i * 7) % 4); k++) p.shape('noodles', i % 3 ? 'cream' : 'crimson', put(bowl, [-13.7 + i * 0.33, 2.53 + k * 0.035, -9.72], 0));

  // Tea room: beams, posts, rugs, lanterns and two folding screens to sit behind.
  for (let x = -13; x < -3.4; x += 2.4) p.box('tea', 'wood', [x - 0.08, CEIL1 - 0.2, NB + H], [x + 0.08, CEIL1, NF - H]);
  p.box('tea', 'wood', [-14.25, UP, NB + H], [-10.9, UP + 0.9, NB + H + 0.015]);
  p.box('tea', 'wood', [-9.1, UP, NB + H], [-3.15, UP + 0.9, NB + H + 0.015]);
  p.box('tea', 'wood', [-3.165, UP, -12.2], [-3.15, UP + 0.9, NF - H]);
  for (const [x, z, c] of [[-11.4, -11.6, 'cloth_plum'], [-7.4, -11.9, 'navy'], [-5.2, -7.5, 'cloth_plum']] as const) {
    p.box('tea', 'cloth_cream', [x - 1.45, UP, z - 1.15], [x + 1.45, UP + 0.006, z + 1.15]);
    p.box('tea', c, [x - 1.35, UP, z - 1.05], [x + 1.35, UP + 0.01, z + 1.05]);
  }
  for (const [x0, z0] of [[-9.45, -12.6], [-3.9, -9.3]] as const) {
    const along = x0 < -5;
    for (let i = 0; i < 3; i++) {
      const at = (a: number, b: number, y0: number, y1: number, t: number): [V3, V3] => (along ? [[x0 - t, UP + y0, z0 + a], [x0 + t, UP + y1, z0 + b]] : [[x0 - b, UP + y0, z0 - t], [x0 - a, UP + y1, z0 + t]]);
      const a = i * 0.62;
      p.box('tea', 'cloth_cream', ...at(a + 0.05, a + 0.57, 0.12, 1.68, 0.008));
      for (const [y0, y1] of [[0.08, 0.14], [0.9, 0.93], [1.66, 1.74]] as const) p.box('tea', 'wood', ...at(a, a + 0.62, y0, y1, 0.018));
      for (const v of [a, a + 0.29, a + 0.58]) p.box('tea', 'wood', ...at(v, v + 0.04, 0, 1.74, 0.02));
    }
    if (along) p.solid([x0 - 0.04, UP, z0], [x0 + 0.04, UP + 1.74, z0 + 1.88]);
    else p.solid([x0 - 1.88, UP, z0 - 0.04], [x0, UP + 1.74, z0 + 0.04]);
  }
  p.string('tea', [-14.2, CEIL1 - 0.1, -6.6], [-3.2, CEIL1 - 0.1, -6.6], 0.12, 7, 'lantern');

  // Arcade: a carpet, an air table lit from inside, big screens and upright lights on the walls.
  p.box('arcade', 'cloth_plum', [7.4, 0, -13.2], [16.2, 0.008, -5.8]);
  p.both('arcade', 'steel', [12.7, 0, -10.1], [12.9, 0.7, -9.1]);
  p.both('arcade', 'steel', [14.5, 0, -10.1], [14.7, 0.7, -9.1]);
  p.both('arcade', 'board', [12.4, 0.66, -10.3], [15, 0.84, -8.9]);
  for (const [z0, z1] of [[-10.3, -10.24], [-8.96, -8.9]] as const) p.box('arcade', 'navy', [12.4, 0.84, z0], [15, 0.9, z1]);
  const flat = (points: [number, number][]): Geometry => {
    const g = tube([points], 0.012, 0);
    for (const v of [g.pos, g.nor]) for (let i = 0; i < v.length; i += 3) [v[i + 1], v[i + 2]] = [v[i + 2]!, -v[i + 1]!];
    return g;
  };
  p.shape('arcade', 'neon_cyan', put(flat([[-1.2, -0.6], [1.2, -0.6], [1.2, 0.6], [-1.2, 0.6], [-1.2, -0.6]]), [13.7, 0.848, -9.6], 0));
  p.shape('arcade', 'neon_pink', put(flat([[0, -0.6], [0, 0.6]]), [13.7, 0.848, -9.6], 0));
  p.shape('arcade', 'neon_pink', put(flat(Array.from({ length: 21 }, (_, i): [number, number] => [Math.cos(i * Math.PI / 10) * 0.24, Math.sin(i * Math.PI / 10) * 0.24])), [13.7, 0.848, -9.6], 0));
  p.lamp([13.7, 2.4, -9.6], 'cyan', 9, 8);
  p.lamp([9, 2.8, -8], 'magenta', 9, 8);
  p.lamp([15, 2.8, -6.6], 'violet', 8, 8);
  p.sign('arcade', 'gameB', [6.81, 2.1, -8.2], Math.PI / 2, 1.9, 1.3, { mirror: false });
  p.sign('arcade', 'gameA', [15, 2.15, -13.79], 0, 1.5, 1.3, { mirror: false });
  for (const [x, z, yaw, c] of [[16.85, -12.8, -Math.PI / 2, 'cyan'], [16.85, -11.8, -Math.PI / 2, 'magenta'], [6.75, -6.4, Math.PI / 2, 'cyan'], [10.2, -13.85, 0, 'cyan'], [13.8, -13.85, 0, 'cyan']] as const) p.shape('arcade', `neon_${c}`, put(tube([[[0, 0.4], [0, 3.1]]], 0.016, 0.04), [x, 0, z], yaw));

  // Parcel depot: big crates nobody can lift, and yellow lines on the floor.
  for (const [x, y, z, w] of [[17.05, 0, 6, 1.3], [17.1, 1.3, 5.95, 1.1], [10.85, 0, 18.1, 1.2], [12.1, 0, 18.2, 1]] as const) {
    p.both('depot', 'wood', [x - w / 2, y + 0.05, z - w / 2], [x + w / 2, y + w, z + w / 2]);
    for (const s of [-1, 1]) for (const [a0, a1] of [[0.05, 0.17], [w - 0.12, w]] as const) {
      p.box('depot', 'ochre', [x - w / 2 - 0.02, y + a0, z + s * (w / 2 + 0.01) - 0.01], [x + w / 2 + 0.02, y + a1, z + s * (w / 2 + 0.01) + 0.01]);
      p.box('depot', 'ochre', [x + s * (w / 2 + 0.01) - 0.01, y + a0, z - w / 2], [x + s * (w / 2 + 0.01) + 0.01, y + a1, z + w / 2]);
    }
  }
  for (const x of [11.7, 15.9]) p.box('depot', 'cloth_yellow', [x - 0.05, 0, 5.6], [x + 0.05, 0.004, 15.6]);

  // Goods on the lower boards, packed too tight to hide among.
  const roll = dice(77), jar = lathe([[0.001, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.11], [0.034, 0.135], [0.036, 0.16], [0.001, 0.162]], 8);
  const goods = (group: string, x: [number, number], z: [number, number], y: number, kind: 'jars' | 'cartons') => {
    const along = z[1] - z[0] > x[1] - x[0], [a0, a1] = along ? z : x, [d0, d1] = along ? x : z;
    const at = (a: number, d: number): V3 => (along ? [d, y, a] : [a, y, d]);
    let high = 0;
    for (let a = a0; a < a1 - 0.1;) {
      if (kind === 'jars') {
        const look = (['crimson', 'teal', 'ochre', 'cream', 'navy', 'crimson'] as const)[Math.floor((a - a0) / 0.62) % 6]!;
        for (let d = d0 + 0.09; d < d1 - 0.05; d += 0.125) p.shape(group, look, put(jar, at(a + 0.06, d), 0));
        a += 0.122;
        high = 0.165;
      } else {
        const w = Math.min(0.26 + roll() * 0.34, a1 - a), h = 0.2 + roll() * 0.36, d = d0 + 0.02 + roll() * 0.08;
        const [p0, p1] = [at(a + 0.01, d), at(a + w - 0.01, d1 - 0.03)];
        p.box(group, 'carton', p0, [p1[0], y + h, p1[2]]);
        const [t0, t1] = [at(a + w / 2 - 0.025, d - 0.002), at(a + w / 2 + 0.025, d1 - 0.028)];
        p.box(group, 'cream', t0, [t1[0], y + h + 0.002, t1[2]]);
        a += w;
        high = Math.max(high, h);
      }
    }
    const [q0, q1] = [at(a0, d0), at(a1, d1)];
    p.solid(q0, [q1[0], y + high, q1[2]]);
  };
  for (const [z0, z1] of [[-13.54, -10.26], [-9.54, -6.06]] as const) for (const y of [0.42, 1]) goods('grocer', [-25.76, -25.29], [z0, z1], y, 'jars');
  goods('grocer', [-22.74, -19.26], [-9.16, -8.54], 0.5, 'jars');
  goods('kitchen', [-6.84, -3.56], [-13.76, -13.24], 0.5, 'cartons');
  goods('depot', [10.34, 10.96], [6.06, 10.54], 0.18, 'cartons');
  goods('depot', [10.34, 10.96], [6.06, 10.54], 1.15, 'cartons');
  goods('depot', [13.46, 14.54], [10.66, 15.34], 0.18, 'cartons');
  goods('hall', [-25.76, -25.34], [6.06, 8.54], 0.4, 'jars');
  goods('hall', [-25.76, -25.34], [6.06, 8.54], 1, 'jars');
  goods('stairs', [2.36, 3.74], [-7.94, -5.66], 0.45, 'cartons');
  goods('yard', [25.14, 25.71], [12.46, 17.54], 0.3, 'cartons');
  goods('workshop', [25.24, 25.76], [-11.54, -6.26], 0.35, 'cartons');
  goods('workshop', [25.24, 25.76], [-11.54, -6.26], 1.1, 'cartons');
  // Grocer: tiled to shoulder height, with a lit sign over the till.
  p.box('grocer', 'tiles', [W + H, 0, NB + H], [W + H + 0.012, 1.7, NF - H]);
  p.box('grocer', 'tiles', [W + H, 0, NB + H], [-19.05, 1.7, NB + H + 0.012]);
  p.sign('grocer', 'fresh', [-21, 2.6, -13.78], 0, 2, 0.95, { mirror: false });
  p.lamp([-20.8, 6.1, -8.4], 'warm', 13, 10);

  // Food court: long tables with benches, each under a big parasol.
  for (const [x, z, a, b] of [[-1.4, 10.4, 'red', 'cream'], [3, 14.2, 'blue', 'cream'], [-6, 13.4, 'yellow', 'red']] as const) {
    p.box('court', 'wood', [x - 1.2, 0.7, z - 0.4], [x + 1.2, 0.76, z + 0.4]);
    p.top([x - 1.2, 0.7, z - 0.4], [x + 1.2, 0.76, z + 0.4]);
    for (const s of [-1, 1]) {
      p.both('court', 'steel', [x + s * 0.95 - 0.04, 0, z - 0.3], [x + s * 0.95 + 0.04, 0.7, z + 0.3]);
      p.both('court', 'wood', [x - 1.2, 0.4, z + s * 0.75 - 0.15], [x + 1.2, 0.45, z + s * 0.75 + 0.15]);
      for (const t of [-1, 1]) p.both('court', 'steel', [x + t * 0.95 - 0.03, 0, z + s * 0.75 - 0.12], [x + t * 0.95 + 0.03, 0.4, z + s * 0.75 + 0.12]);
    }
    p.both('court', 'steel', [x - 0.025, 0.76, z - 0.025], [x + 0.025, 2.98, z + 0.025]);
    for (let i = 0; i < 8; i++) {
      const c = (k: number, r: number, y: number): V3 => [x + Math.cos((k * Math.PI) / 4) * r, y, z + Math.sin((k * Math.PI) / 4) * r];
      const sheet = (h: number): V3[] => [c(i, 0.03, 2.95 + h), c(i, 1.7, 2.42 + h), c(i + 1, 1.7, 2.42 + h), c(i + 1, 0.03, 2.95 + h)];
      p.wedge('court', `cloth_${i % 2 ? b : a}`, sheet(0), sheet(0.012));
    }
    p.solid([x - 1.2, 2.45, z - 1.2], [x + 1.2, 2.6, z + 1.2]);
  }

  // Roofs: water tanks on legs, washing on a line.
  for (const [x, z, g] of [[-24.9, -10.6, 'terrace_w'], [12.2, -12.8, 'terrace_e']] as const) {
    p.shape(g, 'iron', put(lathe([[0.001, 0], [0.68, 0], [0.7, 0.04], [0.7, 0.5], [0.72, 0.52], [0.7, 0.54], [0.7, 1.2], [0.72, 1.22], [0.7, 1.24], [0.7, 1.6], [0.35, 1.78], [0.12, 1.8], [0.001, 1.8]], 24), [x, UP + 0.45, z], 0));
    for (const dx of [-0.42, 0.42]) for (const dz of [-0.42, 0.42]) p.box(g, 'steel', [x + dx - 0.04, UP, z + dz - 0.04], [x + dx + 0.04, UP + 0.46, z + dz + 0.04]);
    p.solid([x - 0.6, UP, z - 0.6], [x + 0.6, UP + 2.2, z + 0.6]);
  }
  for (const [x0, x1, z, g] of [[-22.6, -18.4, -11.9, 'terrace_w'], [8, 11, -10.9, 'terrace_e']] as const) {
    for (const x of [x0, x1]) p.both(g, 'steel', [x - 0.03, UP, z - 0.03], [x + 0.03, UP + 2.4, z + 0.03]);
    p.box(g, 'steel', [x0, UP + 2.3, z - 0.006], [x1, UP + 2.312, z + 0.006]);
    const cloths = ['cloth_cream', 'cloth_blue', 'cloth_red', 'cloth_cream', 'cloth_yellow'] as const, n = Math.floor((x1 - x0) / 0.8);
    for (let i = 0; i < n; i++) p.box(g, cloths[i % 5]!, [x0 + 0.15 + i * 0.8, UP + 1.35 + (i % 3) * 0.15, z - 0.008], [x0 + 0.8 + i * 0.8, UP + 2.33, z + 0.008]);
  }
  for (const x of [-22, -19.6]) for (const z of [NB + H + 0.05, NF - H - 0.05]) p.box('terrace_w', 'steel', [x - 0.025, UP, z - 0.025], [x + 0.025, 6.75, z + 0.025]);
}

export function planMarket(): Market {
  const p = new Plan(), roll = dice(2024);
  const door = (at: number, w = DOOR, y = 0): Hole => ({ a: at - w / 2, b: at + w / 2, y0: y, y1: y + HEAD });

  // ================================================================= rooms
  p.room('street_w', 'street', 'West end', [-25.85, -9], [-4.85, 4.85], [0, 10], true);
  p.room('street_m', 'street', 'Market street', [-7.8, 7.8], [-4.85, 4.85], [0, 10], true);
  p.room('street_e', 'street', 'East end', [9, 25.85], [-4.85, 4.85], [0, 10], true);
  p.room('grocer', 'shop', 'Grocer', [-25.85, -17.15], [-13.85, -5.15], [0, CEIL]);
  p.room('passage_w', 'passage', 'West passage', [-16.85, -14.55], [-13.4, -5.6], [0, 10], true);
  p.room('noodles', 'bar', 'Noodle bar', [-14.25, -3.15], [-9.85, -5.15], [0, CEIL]);
  p.room('kitchen', 'kitchen', 'Kitchen', [-14.25, -3.15], [-13.85, -10.15], [0, CEIL]);
  p.room('stairs', 'stairs', 'Stairwell', [-2.85, 3.85], [-13.85, -5.15], [0, CEIL]);
  p.room('landing', 'stairs', 'Landing', [-2.85, 3.85], [-13.85, -5.15], [UP, CEIL1]);
  p.room('tea', 'tea', 'Tea room', [-14.25, -3.15], [-13.85, -5.15], [UP, CEIL1]);
  p.room('passage_e', 'passage', 'East passage', [4.15, 6.45], [-13.4, -5.6], [0, 10], true);
  p.room('arcade', 'arcade', 'Arcade', [6.75, 16.85], [-13.85, -5.15], [0, CEIL]);
  p.room('workshop', 'workshop', 'Repair shop', [17.15, 25.85], [-13.85, -5.15], [0, CEIL]);
  p.room('alley_w', 'alley', 'Back alley, west', [-25.85, -0.6], [-17.85, -14.15], [0, 10], true);
  p.room('alley_e', 'alley', 'Back alley, east', [0.6, 25.85], [-17.85, -14.15], [0, 10], true);
  p.room('terrace_w', 'terrace', 'West roof', [-25.85, -17.4], [-13.4, -5.6], [UP, 10], true);
  p.room('terrace_e', 'terrace', 'East roof', [7.1, 16.6], [-13.4, -5.6], [UP, 10], true);
  p.room('hall', 'hall', 'Covered market', [-25.85, -10.15], [5.15, 18.85], [0, 4.7]);
  p.room('court', 'court', 'Food court', [-9.85, 9.85], [6, 18.85], [0, 10], true);
  p.room('depot', 'depot', 'Parcel depot', [10.15, 17.85], [5.15, 18.85], [0, CEIL]);
  p.room('yard', 'yard', 'Yard', [18.15, 25.85], [5.6, 18.85], [0, 10], true);

  // ================================================================= ground
  p.wet('ground', 'asphalt', [W, E], [-3.2, 3.2], [
    [-22.6, 2.45, 1.2, 0.5], [-16.5, 0.6, 1.35, 1.1], [-16.2, -2.45, 1, 0.45], [-9.3, -0.4, 1.3, 1.5], [-9.2, 2.5, 0.9, 0.35], [-1.6, 1.9, 1.7, 0.85], [1.9, -1.7, 1.5, 0.95], [2.8, 1.1, 0.6, 0.5],
    [-2.7, -1.2, 0.5, 0.7], [9.2, 0.5, 1.25, 1.5], [9.4, -2.4, 1.1, 0.45], [16.5, -0.6, 1.3, 1.25], [16.4, 2.3, 1.4, 0.5], [22.8, 2.4, 1.4, 0.5], [23.4, -0.3, 1.2, 0.9], [-24, -0.4, 0.9, 1.2],
  ]);
  p.wet('ground', 'paving', [W, E], [NF, -3.2], [[-19, -4.1, 0.9, 0.38], [0.6, -4, 1.3, 0.42], [12.6, -4, 1, 0.4]]);
  p.wet('ground', 'paving', [W, E], [3.2, SF], [[-12.4, 4.1, 1, 0.4], [3.4, 4, 1.4, 0.4], [20.2, 4.1, 1.1, 0.42]]);
  p.wet('ground_back', 'asphalt', [W, E], [BACK, NB], [[-16, -16.8, 1.4, 0.5], [-10.5, -15.6, 1.2, 0.7], [-2, -16.4, 1.5, 0.75], [5.3, -15.7, 1.3, 0.8], [20, -16.5, 1.5, 0.6]]);
  for (const [a, b, x] of [[-17, -14.4, -15.7], [4, 6.6, 5.3]] as const) p.wet('ground_back', 'asphalt', [a, b], [NB, NF], [[x, -7.4, 0.55, 0.9], [x + 0.2, -11.6, 0.5, 0.8]]);
  p.wet('ground_court', 'paving', [-10, 10], [SF, SB], [[-1.4, 7.3, 1.9, 0.8], [6.7, 9.2, 0.9, 1.2], [-7.6, 9.6, 0.9, 1], [1.6, 12.2, 1.4, 0.7]]);
  p.wet('ground_yard', 'asphalt', [18, 26], [SF, SB], [[22, 8.2, 1.7, 0.8], [20, 13.2, 0.9, 1.3]]);
  p.slab('grocer', 'floor', [W, -17], [NB, NF], 0);
  p.slab('noodles', 'floor', [-14.4, -3], [-10, NF], 0);
  p.slab('kitchen', 'floor', [-14.4, -3], [NB, -10], 0);
  p.slab('stairs', 'floor', [-3, 4], [NB, NF], 0);
  p.slab('arcade', 'floor', [6.6, 17], [NB, NF], 0);
  p.slab('workshop', 'screed', [17, E], [NB, NF], 0);
  p.slab('hall', 'floor', [W, -10], [SF, SB], 0);
  p.slab('depot', 'screed', [10, 18], [SF, SB], 0);

  // ================================================================= upper floors and roofs
  p.slab('terrace_w', 'roofing', [W, -17], [NB, NF], UP, 0.12);
  p.slab('grocer', 'cream', [W, -17], [NB, NF], UP - 0.12, 0.28);
  p.slab('tea', 'wood', [-14.4, -3], [NB, NF], UP, 0.12);
  p.slab('noodles', 'cream', [-14.4, -3], [-10, NF], UP - 0.12, 0.28);
  p.slab('kitchen', 'cream', [-14.4, -3], [NB, -10], UP - 0.12, 0.28);
  // The stairs come up along the west wall, so the floor stops short of them.
  const WELL = -1, WELL_N = -12;
  p.slab('landing', 'wood', [WELL, 4], [NB, NF], UP, 0.12);
  p.slab('landing', 'wood', [-3, WELL], [NB, WELL_N], UP, 0.12);
  p.slab('stairs', 'cream', [WELL, 4], [NB, NF], UP - 0.12, 0.28);
  p.slab('stairs', 'cream', [-3, WELL], [NB, WELL_N], UP - 0.12, 0.28);
  p.slab('tea', 'cream', [-14.4, -3], [NB, NF], ROOF, 0.3);
  p.slab('landing', 'cream', [-3, 4], [NB, NF], ROOF, 0.3);
  p.slab('terrace_e', 'roofing', [6.6, 17], [NB, NF], UP, 0.12);
  p.slab('arcade', 'navy', [6.6, 17], [NB, NF], UP - 0.12, 0.28);
  p.slab('workshop', 'concrete', [17, E], [NB, NF], UP, 0.4);
  p.slab('depot', 'concrete', [10, 18], [SF, SB], UP, 0.4);
  // Footbridges over the passages.
  for (const [a, b, g] of [[-17, -14.4, 'passage_w'], [4, 6.6, 'passage_e']] as const) {
    p.slab(g, 'plate', [a - H, b + H], [-10.4, -8.6], UP, 0.12);
    for (const z of [-10.36, -8.64]) p.rail(g, [a + 0.16, z], [b - 0.16, z], UP);
    for (const z of [-10.2, -8.86]) p.box(g, 'steel', [a, UP - 0.32, z], [b, UP - 0.12, z + 0.06]);
  }

  // ================================================================= north block, ground floor
  const front = (x: number, w: number, y0 = 0.95, y1 = 2.6): Hole => ({ a: x - w / 2, b: x + w / 2, y0, y1, shut: true });
  p.wall('x', NF, W, -17, 0, UP + 1.1, ['grocer', 'cream'], ['front_n', 'teal'], [{ a: -23.6, b: -20.8, y0: 0, y1: 2.7 }, front(-18.9, 2)]);
  p.wall('x', NF, -14.4, 4, 0, UP, ['noodles', 'crimson'], ['front_n', 'brick'], [{ a: -13.4, b: -8.6, y0: 1.04, y1: 2.7 }, door(-6.4, 1.8), door(0.6, 2)]);
  p.wall('x', NF, 6.6, 17, 0, UP + 1.1, ['arcade', 'navy'], ['front_n', 'whitebrick'], [{ a: 8.2, b: 11.2, y0: 0, y1: 2.7 }, front(14, 3)]);
  p.wall('x', NF, 17.3, E, 0, UP, ['workshop', 'whitebrick'], ['front_n', 'concrete'], [{ a: 19.4, b: 22.6, y0: 0, y1: 2.9 }]);
  p.wall('x', NB, W, -17, 0, UP, ['back_n', 'brick'], ['grocer', 'cream'], [door(-18.2, 1.5)]);
  p.wall('x', NB, -14.4, 4, 0, UP, ['back_n', 'brick'], ['kitchen', 'tiles'], [door(-8.6), door(1.6)]);
  p.wall('x', NB, 6.6, 17, 0, UP, ['back_n', 'whitebrick'], ['arcade', 'navy'], [door(8.4)]);
  p.wall('x', NB, 17.3, E, 0, UP, ['back_n', 'concrete'], ['workshop', 'whitebrick'], [door(23.6)]);
  p.wall('z', -17, NB, NF, 0, UP, ['grocer', 'cream'], ['passage_w', 'brick'], [door(-9.4)]);
  p.wall('z', -14.4, NB, -10, 0, UP, ['passage_w', 'brick'], ['kitchen', 'tiles'], [door(-12, 1.5)]);
  p.wall('z', -14.4, -10, NF, 0, UP, ['passage_w', 'brick'], ['noodles', 'crimson']);
  p.wall('x', -10, -14.4 + 0.3, -3 - 0.3, 0, CEIL, ['kitchen', 'tiles'], ['noodles', 'crimson'], [door(-5), { a: -12.6, b: -9.4, y0: 1.1, y1: 2.2 }]);
  p.wall('z', -3, NB, NF, 0, UP, ['kitchen', 'crimson'], ['stairs', 'cream']);
  p.wall('z', 4, NB, NF, 0, UP, ['stairs', 'cream'], ['passage_e', 'brick'], [door(-9.4)]);
  p.wall('z', 6.6, NB, NF, 0, UP, ['passage_e', 'whitebrick'], ['arcade', 'navy'], [door(-11)]);
  p.wall('z', 17, NB, NF, 0, UP, ['arcade', 'navy'], ['workshop', 'whitebrick'], [door(-10)]);
  p.wall('z', W, NF, SF, 0, TALL, null, ['west_end', 'concrete']);
  p.wall('z', W, NB, NF, 0, UP + 1.1, null, ['grocer', 'cream']);
  p.wall('z', W, BACK, NB, 0, 6, null, ['back_n', 'brick']);
  p.wall('z', E, NF, SF, 0, TALL, ['east_end', 'brick'], null);
  p.wall('z', E, NB, NF, 0, UP, ['workshop', 'whitebrick'], null);
  p.wall('z', E, BACK, NB, 0, 6, ['back_n', 'brick'], null);
  p.wall('x', BACK, W, E, 0, 8.6, null, ['alley_wall', 'brick']);

  // ================================================================= upstairs
  const view = (x: number): Hole => ({ a: x - 0.9, b: x + 0.9, y0: UP + 0.55, y1: UP + 2.3, shut: true });
  p.wall('x', NF, -14.4, 4, UP, ROOF, ['tea', 'teal'], ['front_n', 'brick'], [view(-12.4), view(-9.6), view(-6.8), view(0.5)]);
  p.wall('x', NB, -14.4, 4, UP, ROOF, ['back_n', 'brick'], ['tea', 'teal'], [view(-10), view(1.5)]);
  p.wall('z', -14.4, NB, NF, UP, ROOF, ['passage_w', 'brick'], ['tea', 'teal'], [door(-9.5, 1.5, UP)]);
  p.wall('z', -3, NB, NF, UP, CEIL1, ['tea', 'teal'], ['landing', 'ochre'], [door(-12.95, 1.5, UP)]);
  p.wall('z', 4, NB, NF, UP, ROOF, ['landing', 'ochre'], ['passage_e', 'brick'], [door(-9.5, 1.5, UP)]);
  // Panes in everything you can look out of.
  const glaze = (group: string, x0: number, x1: number, y0: number, y1: number, z: number) => p.box(group, 'glass', [x0 + 0.05, y0, z - 0.012], [x1 - 0.05, y1 - 0.05, z + 0.012]);
  for (const [x, z] of [[-12.4, NF], [-9.6, NF], [-6.8, NF], [0.5, NF], [-10, NB], [1.5, NB]] as const) glaze(x < -3 ? 'tea' : 'landing', x - 0.9, x + 0.9, UP + 0.55, UP + 2.3, z);
  glaze('grocer', -19.9, -17.9, 0.95, 2.6, NF);
  glaze('arcade', 12.5, 15.5, 0.95, 2.6, NF);
  // Edges of the terraces.
  const parapet = (axis: 'x' | 'z', at: number, from: number, to: number, neg: Face, pos: Face, holes: Hole[] = []) => p.wall(axis, at, from, to, UP, UP + 1.1, neg, pos, holes);
  const gap = (a: number, b: number): Hole => ({ a, b, y0: UP, y1: UP + 1.1, gap: true });
  parapet('z', -17, NB, NF, ['terrace_w', 'concrete'], ['passage_w', 'brick'], [gap(-10.4, -8.6)]);
  parapet('z', 6.6, NB, NF, ['passage_e', 'whitebrick'], ['terrace_e', 'concrete'], [gap(-10.4, -8.6)]);
  parapet('x', NB, W, -17, ['back_n', 'brick'], ['terrace_w', 'concrete'], [gap(-25.7, -24.2)]);
  parapet('x', NB, 6.6, 17, ['back_n', 'whitebrick'], ['terrace_e', 'concrete'], [gap(15.2, 16.7)]);
  for (const [x0, x1] of [[W, -17], [6.6, 17]] as const) p.box('front_n', 'plate', [x0 - 0.15, UP + 1.1, NF - 0.2], [x1 + 0.15, UP + 1.15, NF + 0.2]);

  // Stairs: one indoors, one up to each roof from the alley.
  p.stairs('indoors', 'stairs', 'z', -6.5, WELL_N, -2.85, WELL - 0.05, 0, UP, 'wood', false);
  p.rail('landing', [WELL + 0.05, -5.2], [WELL + 0.05, WELL_N + 0.1], UP);
  p.rail('stairs', [WELL, -6.7], [WELL, -10], 0, 2.55);
  const steel = (name: string, foot: number, head: number, end: number) => {
    const z0 = -15.7, z1 = -14.2;
    p.stairs(name, 'back_stairs', 'x', foot, head, z0, z1, 0, UP, 'plate', true);
    const [a, b] = [Math.min(head, end), Math.max(head, end)];
    p.slab('back_stairs', 'plate', [a, b], [z0, z1 + 0.1], UP, 0.1);
    p.rail('back_stairs', [foot, z0 - 0.03], [head, z0 - 0.03], 0, UP);
    p.rail('back_stairs', [a, z0 + 0.03], [b, z0 + 0.03], UP);
    p.rail('back_stairs', [end - Math.sign(end - head) * 0.05, z0], [end - Math.sign(end - head) * 0.05, z1], UP);
    for (const x of [a + 0.1, b - 0.1]) p.both('back_stairs', 'steel', [x - 0.05, 0, z0], [x + 0.05, UP - 0.1, z0 + 0.1]);
  };
  steel('west roof', -19.1, -24.1, -25.8);
  steel('east roof', 10, 15, 16.8);

  // ================================================================= south block
  p.wall('x', SF, W, -10, 0, 5.4, ['front_s', 'ochre'], ['hall', 'whitebrick'], [{ a: -24.6, b: -21.6, y0: 0, y1: 2.9 }, { a: -14.4, b: -11.4, y0: 0, y1: 2.9 }, front(-18, 3.6)]);
  glaze('hall', -19.8, -16.2, 0.95, 2.6, SF);
  p.wall('x', SF, 10, 18, 0, TALL, ['front_s', 'brick'], ['depot', 'whitebrick'], [{ a: 12.6, b: 15.4, y0: 0, y1: 2.8 }]);
  p.wall('x', SF, 18.3, E, 0, 3.4, ['front_s', 'concrete'], ['yard', 'concrete'], [{ a: 20, b: 23.8, y0: 0, y1: 2.9 }]);
  p.wall('x', SB, W, -10, 0, 5.4, ['hall', 'whitebrick'], null);
  p.wall('x', SB, -10, 18, 0, 7, ['court_back', 'brick'], null);
  p.wall('x', SB, 18.3, E, 0, 5.4, ['yard', 'concrete'], null);
  p.wall('z', W, SF, SB, 0, 5.4, null, ['hall', 'whitebrick']);
  p.wall('z', E, SF, SB, 0, 5.4, ['yard', 'concrete'], null);
  p.wall('z', -10, SF, SB, 0, 5.4, ['hall', 'whitebrick'], ['court', 'ochre'], [{ a: 7.6, b: 10, y0: 0, y1: 2.7 }, { a: 14, b: 16.4, y0: 0, y1: 2.7 }]);
  p.wall('z', 10, SF, SB, 0, TALL, ['court', 'brick'], ['depot', 'whitebrick'], [door(12.4, 2)]);
  p.wall('z', 18, SF, SB, 0, TALL, ['depot', 'whitebrick'], ['yard', 'brick'], [door(8.6, 2)]);
  // The gate to the food court: two pillars and a beam that carries the market's name.
  for (const x of [-7.4, 7.4]) p.both('gate', 'brick', [x - 0.35, 0, SF - 0.35], [x + 0.35, 5.2, SF + 0.35]);
  p.both('gate', 'steel', [-7.05, 3.7, SF - 0.12], [7.05, 3.86, SF + 0.12]);
  p.both('gate', 'board', [-5.2, 3.86, SF - 0.08], [5.2, 5.2, SF + 0.08]);
  p.both('gate', 'steel', [-7.05, 5.04, SF - 0.06], [7.05, 5.16, SF + 0.06]);
  for (const s of [-1, 1]) p.wall('x', SF, s < 0 ? -9.7 : 7.9, s < 0 ? -7.9 : 9.7, 0, 2.6, ['front_s', 'brick'], ['court', 'brick']);
  // Walls that take a corner show their inner face on its end: covered with the outer one.
  for (const [x, z0, z1, y1, g, s] of [
    [-17 + H, NB, NB + H, UP + 1.1, 'passage_w', 'brick'], [-17 + H, NF - H, NF, UP + 1.1, 'passage_w', 'brick'], [-14.4 - H, NB, NB + H, ROOF, 'passage_w', 'brick'], [-14.4 - H, NF - H, NF, ROOF, 'passage_w', 'brick'],
    [4 + H, NB, NB + H, ROOF, 'passage_e', 'brick'], [4 + H, NF - H, NF, ROOF, 'passage_e', 'brick'], [6.6 - H, NB, NB + H, UP + 1.1, 'passage_e', 'whitebrick'], [6.6 - H, NF - H, NF, UP + 1.1, 'passage_e', 'whitebrick'],
    [-10 + H, SF, SF + H, 5.4, 'court', 'ochre'], [10 - H, SF, SF + H, TALL, 'court', 'brick'],
  ] as const) p.box(g, s, [x - 0.004, 0, z0], [x + 0.004, y1, z1]);
  // The hall's roof on steel posts.
  p.slab('hall', 'iron', [W, -10], [SF, SB], 4.9, 0.12);
  for (const x of [-20.8, -15.2]) for (const z of [9.7, 14.3]) p.both('hall', 'steel', [x - 0.09, 0, z - 0.09], [x + 0.09, 4.4, z + 0.09]);
  for (const x of [-20.8, -15.2]) p.box('hall', 'steel', [x - 0.07, 4.38, SF], [x + 0.07, 4.62, SB]);
  for (let z = 6.5; z < SB; z += 2) p.box('hall', 'steel', [W, 4.62, z - 0.05], [-10, 4.78, z + 0.05]);

  // ================================================================= upper fronts with people at home
  p.wall('x', NF, 17.3, E, UP, TALL, null, ['front_n', 'concrete']);
  p.wall('z', 17, NB, NF, UP, TALL, ['terrace_e', 'brick'], null);
  for (const y of [4.3, 7.3]) {
    p.windows('front_n', [18.9, 21.6, 24.3], y, NF + H, 0, roll);
    p.windows('front_s', [11.4, 14, 16.6], y, SF - H, Math.PI, roll);
  }
  p.windows('alley_wall', [-22, -17.5, -13, -8.5, -4, 1, 6, 10.5, 15, 19.5, 24], 5.6, BACK + H, 0, roll, 'small');
  for (const y of [3.7, 6.9]) p.windows('court', [7.6, 10.4, 13.2, 16], y, 10 - H, -Math.PI / 2, roll);
  p.windows('west_end', [-3.6, 3.6], 6.4, W + H, Math.PI / 2, roll);
  p.windows('east_end', [-3.8, 3.8], 6.4, E - H, -Math.PI / 2, roll);
  for (let x = 18.8; x < E; x += 3) p.fit('crown', 'front_n', [x, TALL - 0.5, NF + H], 0);
  for (let x = 11.5; x < 18; x += 3) p.fit('crown', 'front_s', [x, TALL - 0.5, SF - H], Math.PI);
  for (let x = -12.9; x < 3.5; x += 3) p.fit('crown', 'front_n', [x, ROOF - 0.55, NF + H], 0);
  for (const x of [18.8, 21.8, 24.8]) p.fit('cornice', 'front_n', [x, UP - 0.1, NF + H], 0);
  for (const x of [11.5, 14.5, 17.5]) p.fit('cornice', 'front_s', [x, UP - 0.1, SF - H], Math.PI);
  // The city beyond, only ever seen over the roofs.
  for (const [x, z, w, d, h] of [[-34, -34, 12, 9, 26], [-14, -38, 10, 9, 34], [4, -35, 13, 8, 22], [22, -37, 11, 9, 31], [40, -20, 9, 14, 24], [42, 6, 9, 11, 34], [32, 34, 13, 9, 27], [8, 38, 11, 9, 36], [-12, 36, 12, 9, 24], [-32, 32, 10, 9, 32], [-42, 10, 9, 13, 28], [-41, -12, 9, 10, 21]] as const) {
    for (const [dx, dz, yaw, across] of [[0, d / 2, 0, w], [0, -d / 2, Math.PI, w], [w / 2, 0, Math.PI / 2, d], [-w / 2, 0, -Math.PI / 2, d]] as const) {
      // Only the sides that face the market.
      if (dx * x + dz * z > 0) continue;
      p.shape('NOCOL_city', 'city', put(panel(across, h, [0, 0, Math.round(across / 2.5) / 2, h / 14]), [x + dx, h / 2, z + dz], yaw), true);
    }
  }

  // ================================================================= what the puddles show of the houses
  p.shadowed([W, 0, NB], [-17, 5.1, NF]);
  p.shadowed([-14.4, 0, NB], [4, ROOF, NF]);
  p.shadowed([6.6, 0, NB], [17, 5.1, NF]);
  p.shadowed([17, 0, NB], [E, TALL, NF]);
  p.shadowed([W, 0, SF], [-10, 5.4, SB]);
  p.shadowed([10, 0, SF], [18, TALL, SB]);
  p.shadowed([18, 0, SF], [E, 3.4, SF + 0.3]);
  p.shadowed([-10, 0, SB], [18, 7, SB + 1]);
  p.shadowed([W, 0, BACK - 1], [E, 8.6, BACK]);
  p.shadowed([W - 1, 0, BACK], [W, TALL, SB]);
  p.shadowed([E, 0, BACK], [E + 1, TALL, SB]);

  // ================================================================= stalls down the street
  const islands: [number, string, [Fabric, Fabric], [Fabric, Fabric], keyof typeof SHEET, keyof typeof SHEET][] = [
    [-20, 'street_w_a', ['red', 'cream'], ['green', 'cream'], 'dumplings', 'fresh'],
    [-12.8, 'street_w_b', ['yellow', 'cream'], ['plum', 'cream'], 'tea', 'noodles'],
    [-5.7, 'street_m_a', ['blue', 'cream'], ['red', 'cream'], 'fresh', 'dumplings'],
    [5.7, 'street_m_b', ['red', 'yellow'], ['blue', 'cream'], 'noodles', 'tea'],
    [12.8, 'street_e_a', ['green', 'cream'], ['yellow', 'cream'], 'fresh', 'dumplings'],
    [20, 'street_e_b', ['plum', 'cream'], ['red', 'cream'], 'tea', 'noodles'],
  ];
  for (const [x, g, south, north, sa, na] of islands) {
    p.stall(g, x, 0.95, 0, 3.2, south, sa);
    p.stall(g, x, -0.95, 2, 3.2, north, na);
  }
  p.stall('court_a', -6.2, 17.3, 2, 3.4, ['yellow', 'red'], 'noodles');
  p.stall('court_b', 0, 17.3, 2, 3.4, ['red', 'cream'], 'dumplings');
  p.stall('court_c', 6.2, 17.3, 2, 3.4, ['green', 'cream'], 'tea');

  // ================================================================= indoors
  // Grocer.
  p.shelf('grocer', [-25.8, -25.25], [-13.6, -10.2], [0.42, 1.0, 1.58]);
  p.shelf('grocer', [-25.8, -25.25], [-9.6, -6], [0.42, 1.0, 1.58]);
  p.counter('grocer', [-22.4, -19.6], [-12.2, -11.4], 'n', 'wood', 'wood');
  p.shelf('grocer', [-22.8, -19.2], [-9.2, -8.5], [0.5, 1.05]);
  // Noodle bar: the counter at the window, a long bar facing the kitchen.
  p.top([-13.4, 0.98, -5.5], [-8.6, 1.04, -4.6]);
  p.box('noodles', 'wood', [-13.4, 0.98, -5.5], [-8.6, 1.045, -4.6]);
  p.counter('noodles', [-12.8, -7.8], [-8.2, -7.6], 'n', 'wood', 'wood', 1.0);
  // Kitchen.
  p.counter('kitchen', [-13.6, -9.8], [-10.8, -10.2], 'n', 'plate', 'plate');
  p.shelf('kitchen', [-6.9, -3.5], [-13.8, -13.2], [0.5, 0.95, 1.6], 'plate');
  p.box('kitchen', 'plate', [-13.6, 2.35, -11.1], [-9.6, 2.9, -10.2]);
  p.solid([-13.6, 2.35, -11.1], [-9.6, 2.9, -10.2]);
  // Under the landing.
  p.shelf('stairs', [2.3, 3.8], [-8, -5.6], [0.45, 1.05]);
  // Tea room.
  p.counter('tea', [-13.9, -13.2], [-8.1, -5.7], 'w', 'wood', 'wood', 0.95, UP);
  // Repair shop.
  p.counter('workshop', [18.2, 21.8], [-13.6, -12.8], 's', 'plate', 'wood', 0.9);
  p.shelf('workshop', [25.2, 25.8], [-11.6, -6.2], [0.35, 1.1, 1.75], 'plate');
  // Covered market: four tiled counters round the posts.
  for (const [x, z, g] of [[-23.2, 11.9, 'hall'], [-18, 11.9, 'hall'], [-12.9, 12, 'hall']] as const) p.counter(g, [x - 0.5, x + 0.5], [z - 2, z + 2], x < -20 ? 'w' : 'e', 'tiles', 'plate');
  p.counter('hall', [-21.4, -14.6], [17.4, 18.2], 's', 'tiles', 'plate');
  p.shelf('hall', [-25.8, -25.3], [6, 8.6], [0.4, 1.0], 'wood');
  // Parcel depot: racks.
  p.shelf('depot', [10.3, 11], [6, 10.6], [0.18, 1.15, 2.1], 'plate');
  p.shelf('depot', [13.4, 14.6], [10.6, 15.4], [0.18, 1.15, 2.1], 'plate');
  p.counter('depot', [15.4, 17.7], [16.2, 17], 's', 'wood', 'wood');
  p.shelf('yard', [25.1, 25.75], [12.4, 17.6], [0.3, 1.1], 'plate');

  dressRooms(p);

  // ================================================================= signs
  const N = NF + H, S = SF - H;
  p.neon('front_n', 'NOODLES', [-10.9, 2.98, N], 0, 0.62, 'pink', { board: true, lamp: 10 });
  p.neon('front_n', { icon: 'bowl' }, [-4.1, 4.55, N], 0, 1.5, 'amber', { lamp: 7 });
  p.blade('front_n', 'TEA', -14.6, 4.2, N + 0.85, 0.62, 'green', 'cyan');
  p.neon('front_n', 'OPEN', [-18.9, 2.72, N], 0, 0.36, 'cyan', {});
  p.sign('front_n', 'fresh', [-22.2, 3.35, N + 0.07], 0, 2.6, 1.1);
  p.lamp([-22.2, 3, N + 0.9], 'green', 6, 8);
  p.neon('front_n', { icon: 'star' }, [6.95 + 0.6, 3.1, N], 0, 0.8, 'amber');
  p.neon('front_n', 'ARCADE', [11.8, 3.15, N], 0, 1, 'magenta', { lamp: 14 });
  p.shape('front_n', 'neon_cyan', put(tube([[[8, 2.95], [15.6, 2.95]], [[8, 4.4], [15.6, 4.4]]], 0.018, 0.05), [0, 0, N], 0), true);
  p.blade('front_n', 'HOTEL', 17.7, 4.3, N + 0.8, 0.72, 'pink', 'violet');
  p.sign('front_n', 'repairs', [21, 3.38, N + 0.07], 0, 2.2, 0.8);
  p.neon('front_n', { icon: 'umbrella' }, [0.5 - 2.1 + 0.3, 2.6, N], 0, 0.9, 'violet', { lamp: 6 });
  p.neon('gate', 'NIGHT MARKET', [0, 4.13, S + 0.07], Math.PI, 0.8, 'pink', { lamp: 16 });
  p.neon('gate', 'NIGHT MARKET', [0, 4.13, SF + 0.08], 0, 0.8, 'cyan', { lamp: 8 });
  for (const s of [-1, 1]) p.neon('gate', { icon: 'arrow' }, [s * 7.4, 3.9, SF - 0.35], Math.PI, 0.9, 'amber');
  p.neon('front_s', 'FISH', [-18, 3.1, S], Math.PI, 0.95, 'cyan', { lamp: 12 });
  p.neon('front_s', { icon: 'fish' }, [-15.1, 3.1, S], Math.PI, 1.4, 'amber');
  p.sign('front_s', 'parcels', [14, 3.34, S - 0.07], Math.PI, 2.6, 0.86);
  p.lamp([14, 3, S - 0.9], 'amber', 6, 8);
  p.neon('west_end', 'KARAOKE', [W + H, 4.6, 0], Math.PI / 2, 1.1, 'magenta', { lamp: 14 });
  p.neon('west_end', { icon: 'note' }, [W + H, 6.4, 0], Math.PI / 2, 1.7, 'cyan');
  p.neon('east_end', 'BAR 24H', [E - H, 4.4, 0], -Math.PI / 2, 1, 'cyan', { lamp: 12 });
  p.neon('east_end', { icon: 'cup' }, [E - H, 6.1, 0], -Math.PI / 2, 1.8, 'amber');
  // Food court.
  p.neon('court_back', { icon: 'fish' }, [-5.6, 3.7, SB - H], Math.PI, 2.6, 'cyan', { lamp: 14 });
  p.neon('court_back', { icon: 'bowl' }, [5.8, 3.7, SB - H], Math.PI, 2.3, 'pink', { lamp: 14 });
  p.neon('court_back', 'EAT', [0, 4, SB - H], Math.PI, 1.3, 'amber', { lamp: 8 });
  // Alley, passages and roofs.
  p.neon('alley_wall', 'BAR', [-11, 2.7, BACK + H], 0, 0.8, 'pink', { lamp: 8 });
  p.neon('alley_wall', { icon: 'arrow' }, [-9.2, 2.6, BACK + H], 0, 0.9, 'cyan');
  p.neon('alley_wall', 'HOTEL', [14, 3, BACK + H], 0, 0.9, 'violet', { lamp: 10 });
  p.neon('alley_wall', { icon: 'star' }, [3, 3, BACK + H], 0, 1.2, 'amber', { lamp: 7 });
  p.neon('passage_w', 'EAT', [-14.55, 2.5, -8.2], -Math.PI / 2, 0.55, 'pink', { lamp: 5 });
  p.neon('passage_e', { icon: 'ring' }, [4.15, 2.75, -7], Math.PI / 2, 0.7, 'cyan', { lamp: 5 });
  p.neon('terrace_e', { icon: 'star' }, [17 - H, 5.4, -9.5], -Math.PI / 2, 2.2, 'magenta', { lamp: 10, mirror: false });
  p.neon('terrace_w', { icon: 'umbrella' }, [W + H, 4.0, -9.5], Math.PI / 2, 0.9, 'violet', { mirror: false, lamp: 6 });
  p.neon('yard', 'PARCELS', [18 + H, 3.2, 13], Math.PI / 2, 0.8, 'amber', { lamp: 9 });
  // Indoors.
  p.neon('hall', 'FRESH FISH', [-18, 3, SB - H], Math.PI, 0.8, 'cyan', { lamp: 8, mirror: false });
  p.neon('noodles', { icon: 'bowl' }, [-7.4, 1.75, -9.85], 0, 0.9, 'amber', { lamp: 4, mirror: false });
  p.neon('arcade', { icon: 'star' }, [11.8, 1.75, -13.85], 0, 1.1, 'magenta', { lamp: 7, mirror: false });
  p.neon('landing', 'TEA', [1, 5.5 + 0.8, -13.85], 0, 0.55, 'green', { lamp: 5, mirror: false });
  p.sign('tea', 'menu', [-14.18, 5.9, -6.9], Math.PI / 2, 1, 1, { mirror: false });
  p.sign('noodles', 'menu', [-13.7, 2, -9.78], 0, 0.7, 0.9, { mirror: false });
  for (const [z, c] of [[-7.3, 'magenta'], [-9.5, 'cyan'], [-11.7, 'violet']] as const) p.tubeLight('arcade', [7.3, 16.3], 3.5, [z, z], `neon_${c}`);

  // Strings of lanterns over the street and bulbs over the court.
  for (const [x, y] of [[-23.5, 4.9], [-16.2, 4.9], [-9, 5.3], [9, 5.0], [16.3, 5.0], [23, 5.4]] as const) p.string(x < -8 ? 'street_w_s' : 'street_e_s', [x, y, NF + H], [x + 0.6, Math.min(y, 5.2), SF - H], 0.45, 6, 'lantern');
  p.string('street_m_s', [-2.6, 6, NF + H], [-3.6, 5.1, SF], 0.5, 6, 'lantern');
  p.string('street_m_s', [2.8, 6, NF + H], [3.6, 5.1, SF], 0.5, 6, 'lantern');
  for (const z of [7.4, 9.8, 12.2, 14.6]) p.string('court_s', [-10 + H, 5, z], [10 - H, 5.2, z + 0.4], 0.75, 15, 'bulb');
  for (const x of [-22, -19.6]) p.string('terrace_w_s', [x, 6.7, NB + H], [x, 6.7, NF - H], 0.35, 9, 'bulb');

  // ================================================================= lamps with a fitting to see
  const hang = (group: string, x: number, z: number, ceiling: number, c: NeonColour, cd: number, range = 9) => {
    p.fit('hangingLamp', group, [x, ceiling - 1.36, z]);
    p.lamp([x, ceiling - 1.45, z], c, cd, range);
  };
  const strip = (group: string, x: number, z: number, y: number, along: 'x' | 'z', c: NeonColour, cd: number, range = 9) => {
    const s = along === 'x' ? [0.6, 0.05] : [0.05, 0.6];
    p.box(group, 'plate', [x - s[0]!, y - 0.05, z - s[1]!], [x + s[0]!, y, z + s[1]!]);
    p.tubeLight(group, along === 'x' ? [x - 0.55, x + 0.55] : [x, x], y - 0.075, along === 'x' ? [z, z] : [z - 0.55, z + 0.55], 'neon_cool');
    p.lamp([x, y - 0.3, z], c, cd, range);
  };
  strip('grocer', -23, -9.6, CEIL, 'z', 'cool', 11);
  strip('grocer', -19.6, -9.6, CEIL, 'z', 'cool', 11);
  hang('noodles', -11.6, -6.8, CEIL + 0.25, 'warm', 8);
  hang('noodles', -8.6, -6.8, CEIL + 0.25, 'warm', 8);
  hang('noodles', -5.2, -7.6, CEIL + 0.25, 'warm', 8);
  strip('kitchen', -11.6, -12.2, CEIL, 'x', 'cool', 9);
  strip('kitchen', -6.2, -11.8, CEIL, 'x', 'cool', 9);
  hang('stairs', 1.4, -9.2, CEIL + 0.25, 'warm', 9);
  hang('landing', 1.4, -9.2, CEIL1 + 0.1, 'warm', 9);
  for (const x of [-12, -8.6, -5.2]) hang('tea', x, -9.5, CEIL1 + 0.1, 'warm', 8);
  strip('workshop', 20.2, -9.5, CEIL, 'z', 'cool', 12);
  strip('workshop', 23.8, -9.5, CEIL, 'z', 'cool', 12);
  for (const [x, z] of [[-23.2, 11.9], [-18, 11.9], [-12.9, 12], [-18, 16.6], [-20, 7.2], [-14, 7.2]] as const) hang('hall', x, z, 4.45, x === -18 ? 'warm' : 'cool', 6.5, 10);
  strip('depot', 12.4, 9, CEIL, 'z', 'cool', 11);
  strip('depot', 15.8, 9, CEIL, 'z', 'cool', 11);
  strip('depot', 14, 17, CEIL, 'x', 'cool', 11);
  const wallLamp = (group: string, x: number, y: number, z: number, yaw: number, cd = 9, c: NeonColour = 'warm') => {
    p.fit('cagedLight', group, [x + Math.sin(yaw) * 0.16, y, z + Math.cos(yaw) * 0.16], yaw);
    p.lamp([x + Math.sin(yaw) * 0.6, y + 0.1, z + Math.cos(yaw) * 0.6], c, cd, 9);
  };
  wallLamp('back_n', -20.6, 2.6, NB - H, Math.PI);
  wallLamp('back_n', -5.8, 2.7, NB - H, Math.PI);
  wallLamp('back_n', 4.0, 2.9, NB - H, Math.PI, 7);
  wallLamp('back_n', 21, 2.7, NB - H, Math.PI);
  wallLamp('terrace_e', 17 - H, 6, -12.4, -Math.PI / 2, 8);
  wallLamp('passage_w', -14.4 - H, 5.6, -7.2, -Math.PI / 2, 7);
  wallLamp('yard', 26 - H, 3.2, 8, -Math.PI / 2, 11, 'cool');
  wallLamp('yard', 22, 3.2, SB - H, Math.PI, 11, 'cool');
  p.lamp([0, 4.2, 10.5], 'warm', 24, 14);
  p.lamp([-6, 4, 13], 'warm', 14, 11);
  p.lamp([6, 4, 13], 'warm', 14, 11);

  // ================================================================= fittings
  p.fit('manhole', 'ground', [-1, 0, -2.6]);
  p.fit('manhole', 'ground', [17, 0, 1.6], 0.6);
  p.fit('manhole', 'ground_back', [-6, 0, -16.6], 0.3);
  p.fit('shutterDoorPainted', 'west_end', [W + H, 0, 3.2], Math.PI / 2);
  p.fit('shutterDoor', 'east_end', [E - H, 0, 3], -Math.PI / 2);
  for (const [z, k] of [[-0.6, 'shutterWindowPainted'], [-3.2, 'shutterWindow']] as const) p.fit(k, 'west_end', [W + H, 0.4, z], Math.PI / 2, [1.1, 1.25, 1]);
  p.fit('shutterWindow', 'east_end', [E - H, 0.4, 0], -Math.PI / 2, [1.1, 1.25, 1]);
  p.fit('shutterWindowPainted', 'east_end', [E - H, 0.4, -3], -Math.PI / 2, [1.1, 1.25, 1]);
  p.fit('shutterWindowPainted', 'alley_wall', [-20.6, 0.2, BACK + H], 0, [1.2, 1.3, 1]);
  p.fit('shutterDoor', 'alley_wall', [-13.6, 0, BACK + H]);
  p.fit('shutterDoorPainted', 'alley_wall', [8, 0, BACK + H]);
  p.fit('shutterWindow', 'alley_wall', [18.5, 0.2, BACK + H], 0, [1.2, 1.3, 1]);
  for (const [x, y] of [[-16.4, 2.7], [-6, 3.4], [-4.9, 3.4], [6.2, 3.5], [17, 3.4], [22, 2.8], [23, 2.8]] as const) p.fit(x % 2 ? 'aircon' : 'airconRusty', 'alley_wall', [x, y, BACK + H + 0.2]);
  for (const x of [-3.6, 12, 25]) p.fit('meter', 'alley_wall', [x, 0.6, BACK + H + 0.2]);
  p.fit('meterWide', 'back_n', [-11.2, 0.4, NB - H - 0.2], Math.PI);
  p.fit('duct', 'back_n', [-13.2, 2.75, NB - H - 0.35], Math.PI);
  // The boxes on the walls stand out far enough to walk into.
  for (const x of [-3.6, 12, 25]) p.solid([x - 0.26, 0.6, BACK + H], [x + 0.26, 1.72, BACK + H + 0.43]);
  p.solid([-11.66, 0.4, NB - H - 0.43], [-10.74, 1.52, NB - H]);
  for (const [x, z] of [[20.4, -6.5], [23, -6.5]] as const) p.fit('duct', 'workshop', [x, 2.95, z], Math.PI / 2);
  p.fit('camera', 'front_s', [16.8, 3.0, S], Math.PI);
  p.fit('camera', 'back_n', [18.4, 3.1, NB - H], Math.PI);
  p.fit('streetLamp', 'street_lamps', [-9.3, 0, 4.5]);
  p.fit('streetLamp', 'street_lamps', [9.4, 0, 4.5]);
  for (const x of [-9.3, 9.4]) {
    p.solid([x - 0.12, 0, 4.38], [x + 0.12, 3.8, 4.62]);
    p.lamp([x, 3.4, 4.1], 'warm', 12, 11);
  }
  // A car under its cover in the yard. Nobody can be it, so it is a wall like any other.
  p.fit('car', 'yard', [24, 0, 9.4], 0.04);
  p.solid([23.2, 0, 7.3], [24.8, 0.85, 11.5]);
  p.solid([23.35, 0.85, 8.2], [24.65, 1.35, 10.7]);

  // ================================================================= starting places
  for (const z of [-0.7, 0.7]) for (const x of [-2.4, -0.8, 0.8, 2.4]) p.spawn('hunters', 'street_m', x, z, z < 0 ? 0 : Math.PI);
  p.spawn('props', 'grocer', -23.8, -8, 0);
  p.spawn('props', 'noodles', -5.2, -8.9, Math.PI / 2);
  p.spawn('props', 'kitchen', -8.4, -12.2, Math.PI);
  p.spawn('props', 'tea', -9.2, -7.6, 0, UP);
  p.spawn('props', 'landing', 1.6, -7.4, Math.PI / 2, UP);
  p.spawn('props', 'arcade', 10.4, -8.4, 0);
  p.spawn('props', 'workshop', 22, -10.8, 0);
  p.spawn('props', 'alley_w', -14.4, -16, -Math.PI / 2);
  p.spawn('props', 'alley_e', 6.4, -16.4, Math.PI / 2);
  p.spawn('props', 'terrace_w', -20.4, -8, 0, UP);
  p.spawn('props', 'terrace_e', 11.8, -9.6, 0, UP);
  p.spawn('props', 'hall', -20.6, 7.6, Math.PI);
  p.spawn('props', 'hall', -15.4, 16.2, 0);
  p.spawn('props', 'court', -3, 13.6, 0);
  p.spawn('props', 'depot', 12.2, 15.6, 0);
  p.spawn('props', 'yard', 21.4, 15.6, 0);

  const m = p.m;
  // The game's own reader keeps the sixteen brightest.
  m.lamps.sort((a, b) => b.candela - a.candela);
  m.extras = {
    tagline: 'The rain never stops. Neither does the soup.',
    description: 'A night market in the rain: stalls down a neon street, a noodle bar, an arcade, a covered hall and a food court, back alleys behind, and roof terraces joined by a tea room.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 300,
    look: {
      style: 'realistic', exposure: 2,
      skyTop: '#0b0d18', skyHorizon: '#3a2a44', fog: '#241e34', fogNear: 14, fogFar: 95,
      sunColor: '#8fa8d8', sunIntensity: 0.35, sunDir: [-0.35, 0.85, 0.4],
      ambientSky: '#5a6296', ambientGround: '#3a2c34', ambientIntensity: 1.3,
    },
    weather: { kind: 'rain', amount: 0.6, wind: [1, 0.6] },
    rooms: m.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return m;
}

/** Puts the streets and buildings into a Builder. `material` gives the material for each surface and light. */
export function buildMarket(b: Builder, m: Market, material: (id: Look) => Material): void {
  for (const x of m.boxes) b.slab(x.group, x.min, x.max, material(x.surface), SURFACES[x.surface].tile, x.turn);
  for (const w of m.wedges) b.wedge(w.group, w.bottom, w.top, material(w.surface), SURFACES[w.surface].tile);
  for (const s of m.shapes) b.shape(s.group, material(s.look), s.g);
  for (const s of m.solids) b.col('Market', s.min, s.max);
  for (const s of m.solidWedges) b.colWedge('Market', s.bottom, s.top);
  m.lamps.forEach((l, i) => { if (i < 16) b.lamp(`Lamp_${i + 1}`, l.pos, l.color, l.candela, l.range); });
  for (const s of m.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of m.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({ ...m.extras, lamps: m.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })) });
}

/** Flat colours, for building the market without its scans. */
export function flatMaterials(b: Builder): (id: Look) => Material {
  return (id) => b.plain(id, id in SURFACES ? SURFACES[id as SurfaceId].flat : [1, 1, 1], id === 'glass' ? { alpha: 0.18 } : {});
}
