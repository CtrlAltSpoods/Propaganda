/**
 * Hyperglow Arcade as plain data. `planArcade()` lays it out, `buildArcade()`
 * puts the plan into a Builder. North is -Z.
 *
 *   ground   back stairs | party room                    | store
 *            vault  |  machines under the balcony, all round  | workshop
 *            warp   |  the hall, open to the roof: a machine  |
 *            tunnel |  three storeys tall, a dance floor,     | prize shop,
 *            (ramp) |  twin stairs, a planet hung above       | with a stair
 *                   |            lobby                        |
 *   above    stair head | snack bar                           |
 *            tunnel |  balcony round the open middle          | lounge
 *                   |            office                       |
 *
 * It is always night here: the light is what the signs and screens give.
 */
import type { Material } from '@gltf-transform/core';
import { type Glyph, glyph, PRINT, SIGNS } from './arcade_art.ts';
import { type ArcadeLook, CHASE, type ExtraLook, TILES } from './arcade_paint.ts';
import { type Builder, type Geometry, type V3 } from './kit.ts';
import { ball, pipe, rounded } from './mall_art.ts';
import { c, door, type Face, type Hole, type Look, type Mall, type NeonColour, open, type Paint, pane, Plan, SURFACES, type SurfaceId, T, torus } from './mall_shell.ts';
import { dice, lathe, panel, put, tube } from './market_art.ts';

const H = 0.15;
export const CEIL = 3.9, UP = 4.5, CEIL1 = 8.4, ROOF = 11;
/** Half the length and width of the open middle, and of the balcony's outer wall. */
const VX = 15, VZ = 8, RX = 21, RZ = 14;
const PI = Math.PI;

/** The arcade's own surfaces and lights, under the names the mall's plan can carry. */
const X = (l: ExtraLook) => l as unknown as SurfaceId;
const FLOOR: Paint = [X('floor'), [1, 1, 1]], STARS: Paint = [X('starcarpet'), [1, 1, 1]], CONFETTI: Paint = ['carpet', [1, 1, 1]];
const K = {
  wall: c('#33266e'), bal: c('#45227c'), ceil: c('#15122a'), lobby: c('#4a1a78'), vault: c('#6a7080'), prizes: c('#7a2a96'), work: c('#8a8e98'), party: c('#c83a78'), store: c('#77736c'), back: c('#666a72'),
  snack: c('#127080'), lounge: c('#56288a'), office: c('#8a765c'), dark: c('#0b0916'), trim: c('#1b1638'),
} satisfies Record<string, V3>;
const COLOURS: NeonColour[] = ['pink', 'violet', 'blue', 'teal', 'green', 'sun'];

/** A flat strip from `a` to `b`, `wide` across, facing `out`. Its picture runs along it, once every `per` metres. */
function ribbon(a: V3, b: V3, wide: number, out: V3, per = 3.2): Geometry {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
  const w: V3 = [out[1] * d[2] - out[2] * d[1], out[2] * d[0] - out[0] * d[2], out[0] * d[1] - out[1] * d[0]], l = (Math.hypot(...w) || 1) / (wide / 2);
  const at = (p: V3, s: number): number[] => [p[0] + (s * w[0]) / l, p[1] + (s * w[1]) / l, p[2] + (s * w[2]) / l];
  return { pos: [...at(a, -1), ...at(b, -1), ...at(b, 1), ...at(a, 1)], nor: [...out, ...out, ...out, ...out], uv: [0, 1, len / per, 1, len / per, 0, 0, 0], idx: [0, 1, 2, 0, 2, 3] };
}

/** A level picture seen from above or below, repeating every `tile` metres. */
function level(a: [number, number], b: [number, number], y: number, tile: number, under = false): Geometry {
  const n = under ? -1 : 1;
  return {
    pos: [a[0], y, a[1], b[0], y, a[1], b[0], y, b[1], a[0], y, b[1]], nor: [0, n, 0, 0, n, 0, 0, n, 0, 0, n, 0],
    uv: [a[0] / tile, a[1] / tile, b[0] / tile, a[1] / tile, b[0] / tile, b[1] / tile, a[0] / tile, b[1] / tile], idx: under ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2],
  };
}

class Arcade extends Plan {
  /** Something lit, or with a picture of the arcade's own. */
  lit(group: string, look: ExtraLook | Look, g: Geometry): void {
    this.shape(group, look as Look, g);
  }

  /** A drawing in neon, its foot at `pos`. */
  sign(group: string, name: Glyph, pos: V3, yaw: number, size: number, colour: NeonColour, halo = true): void {
    this.shape(group, `neon_${colour}`, put(tube(glyph(name, size), Math.max(0.016, size * 0.03), 0.05), pos, yaw));
    if (halo) this.shape(group, `halo_${colour}`, put(panel(size * 2.2, size * 2.2), [pos[0] + Math.sin(yaw) * 0.012, pos[1] + size / 2, pos[2] + Math.cos(yaw) * 0.012], yaw));
  }

  /** Lamps chasing each other along a strip. */
  chase(group: string, colour: (typeof CHASE)[number], a: V3, b: V3, out: V3, wide = 0.07): void {
    this.lit(group, `chase_${colour}`, ribbon(a, b, wide, out));
  }

  /** The frames of every opening in a wall. */
  frames(axis: 'x' | 'z', at: number, holes: Hole[], group: string, floor = 0, metal: Paint = ['gloss', K.dark]): void {
    for (const h of holes) this.frame(axis, at, h, group, metal, floor);
  }

  /** Steps from `a` up to `b` along one axis, `lo` to `hi` across, closed underneath. */
  flight(group: string, name: string, axis: 'x' | 'z', a: number, b: number, lo: number, hi: number, paint: Paint, glow: readonly NeonColour[] = []): void {
    const n = 27, run = (b - a) / n, rise = UP / n, at = (t: number, y: number, side: number): V3 => (axis === 'x' ? [t, y, side] : [side, y, t]);
    for (let i = 0; i < n; i++) {
      const q = a + run * i, y = rise * (i + 1), e = q + run * 1.06;
      this.box(group, ...paint, at(Math.min(q, e), y - rise - 0.05, lo), at(Math.max(q, e), y, hi));
      if (glow.length) this.strip(`${group}_neon`, glow[i % glow.length]!, at(q, y + 0.002, lo + 0.06), at(q, y + 0.002, hi - 0.06), 0.011);
    }
    const ring = (y0: number, y1: number): V3[] => [at(a, y0, lo), at(b, y1, lo), at(b, y1, hi), at(a, y0, hi)];
    this.wedge(group, 'gloss', K.dark, ring(-0.2, -0.2), ring(-0.07, UP - 0.07));
    this.solidWedge(ring(-0.05, -0.05), ring(0, UP));
    this.m.flights.push({ name, rise: UP, run: Math.abs(b - a) });
  }
}

export function planArcade(): Mall {
  const p = new Arcade();
  p.skirt = K.dark;

  // ================================================================= rooms
  const G: [number, number] = [0, CEIL], U: [number, number] = [UP, CEIL1], i = H;
  p.room('hall', 'hall', 'The floor', [-VX, VX], [-VZ, VZ], [0, ROOF]);
  p.room('under_n', 'arcade', 'North row', [-RX + i, RX - i], [-RZ + i, -VZ], G);
  p.room('under_s', 'arcade', 'South row', [-RX + i, RX - i], [VZ, RZ - i], G);
  p.room('under_w', 'arcade', 'West row', [-RX + i, -VX], [-VZ, VZ], G);
  p.room('under_e', 'arcade', 'East row', [VX, RX - i], [-VZ, VZ], G);
  p.room('lobby', 'entrance', 'Lobby', [-7 + i, 7 - i], [RZ + i, 21 - i], G);
  p.room('tunnel', 'passage', 'Foot of the tunnel', [-26 + i, -RX - i], [VZ, RZ - i], G);
  p.room('ramp', 'passage', 'Warp tunnel', [-26 + i, -RX - i], [-7, VZ], [0, CEIL1]);
  p.room('tunnel_top', 'passage', 'Top of the tunnel', [-26 + i, -RX - i], [-RZ + i, -7], U);
  p.room('vault', 'store', 'Token vault', [-26 + i, -RX - i], [-RZ + i, -7 - i], G);
  p.room('prizes', 'shop', 'Prize shop', [RX + i, 27 - i], [-4 + i, RZ - i], G);
  p.room('workshop', 'service', 'Workshop', [RX + i, 27 - i], [-RZ + i, -4 - i], G);
  p.room('party', 'food', 'Party room', [-12 + i, 12 - i], [-20 + i, -RZ - i], G);
  p.room('backstairs', 'service', 'Back stairs', [-RX + i, -12 - i], [-20 + i, -RZ - i], G);
  p.room('store', 'store', 'Store room', [12 + i, RX - i], [-20 + i, -RZ - i], G);
  p.room('bal_n', 'gallery', 'Balcony, north', [-RX + i, RX - i], [-RZ + i, -VZ], U);
  p.room('bal_s', 'gallery', 'Balcony, south', [-RX + i, RX - i], [VZ, RZ - i], U);
  p.room('bal_w', 'gallery', 'Balcony, west', [-RX + i, -VX], [-VZ, VZ], U);
  p.room('bal_e', 'gallery', 'Balcony, east', [VX, RX - i], [-VZ, VZ], U);
  p.room('snack', 'food', 'Byte Bar', [-12 + i, RX - i], [-20 + i, -RZ - i], U);
  p.room('stairhead', 'service', 'Stair head', [-RX + i, -12 - i], [-20 + i, -RZ - i], U);
  p.room('lounge', 'shop', 'Chill zone', [RX + i, 27 - i], [-RZ + i, RZ - i], U);
  p.room('office', 'office', 'Office', [-7 + i, 7 - i], [RZ + i, 21 - i], U);

  // ================================================================= floors, ceilings
  type Span = [number, number];
  const floor = (group: string, paint: Paint, x: Span, z: Span, y = 0) => p.both(group, ...paint, [x[0], y - 0.1, z[0]], [x[1], y, z[1]]);
  const ceil = (group: string, tint: V3, x: Span, z: Span, y = CEIL) => p.both(group, 'plaster', tint, [x[0], y, z[0]], [x[1], y + (y === CEIL ? 0.5 : 0.3), z[1]]);
  const grey = (hex: string): Paint => ['concrete', c(hex)];
  floor('hall', FLOOR, [-RX, RX], [-RZ, RZ]);
  floor('lobby', CONFETTI, [-7, 7], [RZ, 21]);
  floor('tunnel', FLOOR, [-26, -RX], [VZ, RZ]);
  floor('vault', grey('#7c7f88'), [-26, -RX], [-RZ, -7]);
  floor('prizes', CONFETTI, [RX, 27], [-4, RZ]);
  floor('workshop', grey('#8d8b88'), [RX, 27], [-RZ, -4]);
  floor('party', ['checker', [1, 1, 1]], [-12, 12], [-20, -RZ]);
  floor('backstairs', grey('#85827c'), [-RX, -12], [-20, -RZ]);
  floor('store', grey('#85827c'), [12, RX], [-20, -RZ]);
  // The balcony: a ring, with what is under and over it.
  const RING: [Span, Span][] = [[[-RX, RX], [-RZ, -VZ]], [[-RX, RX], [VZ, RZ]], [[-RX, -VX], [-VZ, VZ]], [[VX, RX], [-VZ, VZ]]];
  for (const [x, z] of RING) {
    ceil('under', K.ceil, x, z);
    floor('bal', STARS, x, z, UP);
    ceil('bal', K.ceil, x, z, CEIL1);
  }
  ceil('lobby', K.ceil, [-7, 7], [RZ, 21]);
  floor('office', ['pile', c('#5a6478')], [-7, 7], [RZ, 21], UP);
  ceil('office', T.cream, [-7, 7], [RZ, 21], CEIL1);
  ceil('vault', T.grey, [-26, -RX], [-RZ, -7]);
  floor('tunnel', FLOOR, [-26, -RX], [-RZ, -7], UP);
  ceil('tunnel', K.dark, [-26, -RX], [-RZ, -7], CEIL1);
  ceil('tunnel', K.dark, [-26, -RX], [VZ, RZ]);
  ceil('workshop', T.grey, [RX, 27], [-RZ, -4]);
  ceil('lounge', K.ceil, [RX, 27], [-RZ, RZ], CEIL1);
  // The prize shop's stair comes up through the lounge's floor.
  const PX = 25.3, PZ0 = 5.4, PZ1 = 12.4;
  for (const [x, z] of [[[RX, PX], [-4, RZ]], [[PX, 27], [-4, PZ0]], [[PX, 27], [PZ1, RZ]]] as [Span, Span][]) {
    ceil('prizes', K.ceil, x, z);
    floor('lounge', ['pile', c('#7a62c4')], x, z, UP);
  }
  floor('lounge', ['pile', c('#7a62c4')], [RX, 27], [-RZ, -4], UP);
  ceil('party', c('#3a1436'), [-12, 12], [-20, -RZ]);
  ceil('store', T.grey, [12, RX], [-20, -RZ]);
  floor('snack', ['checker', [1, 1, 1]], [-12, RX], [-20, -RZ], UP);
  ceil('snack', K.ceil, [-12, RX], [-20, -RZ], CEIL1);
  // The back stairs come up through the stair head's floor.
  const BX0 = -13.2, BX1 = -20.2, BZ0 = -19.85, BZ1 = -18.05;
  for (const [x, z] of [[[-RX, BX1], [-20, -RZ]], [[BX1, -12], [BZ1, -RZ]], [[BX0, -12], [-20, BZ1]]] as [Span, Span][]) {
    ceil('backstairs', T.grey, x, z);
    floor('stairhead', grey('#85827c'), x, z, UP);
  }
  ceil('stairhead', T.grey, [-RX, -12], [-20, -RZ], CEIL1);

  // ================================================================= walls, ground floor
  const F = (group: string, tint: V3, surface: SurfaceId = 'plaster'): NonNullable<Face> => [group, surface, tint];
  const UNDER = F('under', K.wall), BAL = F('bal', K.bal), LOBBY = F('lobby', K.lobby), TUN = F('tunnel', K.dark, 'gloss'), VAULT = F('vault', K.vault, 'concrete'), PRIZES = F('prizes', K.prizes), WORK = F('workshop', K.work, 'concrete');
  const PARTY = F('party', K.party), STORE = F('store', K.store, 'concrete'), BACK = F('backstairs', K.back, 'concrete'), SNACK = F('snack', K.snack), HEAD = F('stairhead', K.back, 'concrete'), LOUNGE = F('lounge', K.lounge), OFFICE = F('office', K.office);
  const gap = (a: number, b: number, h: number, y = 0): Hole => ({ a, b, y0: y, y1: y + h });

  const south = [gap(-4, 4, 3.3)], glassDoors: Hole[] = [{ ...gap(-5.4, -0.2, 2.9), glass: true }, { ...gap(0.2, 5.4, 2.9), glass: true }];
  p.wall('x', RZ, -RX, -7, 0, CEIL, UNDER, null);
  p.wall('x', RZ, -7, 7, 0, CEIL, UNDER, LOBBY, south);
  p.wall('x', RZ, 7, RX, 0, CEIL, UNDER, null);
  p.wall('x', 21, -7, 7, 0, CEIL, LOBBY, null, glassDoors);
  p.wall('z', -7, RZ, 21, 0, CEIL, null, LOBBY);
  p.wall('z', 7, RZ, 21, 0, CEIL, LOBBY, null);
  const north = [door(-17, 1.8), gap(-8.4, -5.6, 3), gap(5.6, 8.4, 3), door(17, 1.8)];
  for (const [f, a, b] of [[BACK, -RX, -12], [PARTY, -12, 12], [STORE, 12, RX]] as const) {
    p.wall('x', -RZ, a, b, 0, CEIL, f, UNDER, north);
    p.wall('x', -20, a, b, 0, CEIL, null, f);
  }
  p.wall('z', -RX, -20, -RZ, 0, CEIL, null, BACK);
  p.wall('z', RX, -20, -RZ, 0, CEIL, STORE, null);
  const side1 = [door(-16)], side2 = [door(-17)];
  p.wall('z', -12, -20, -RZ, 0, CEIL, BACK, PARTY, side1);
  p.wall('z', 12, -20, -RZ, 0, CEIL, PARTY, STORE, side2);
  // West: the vault, and the tunnel that climbs over it.
  const west = [door(-11), door(11, 2.4, 0, 2.7)], westUp = [door(-10.5, 2.4, UP, 2.7)];
  p.wall('z', -RX, -RZ, RZ, 0, CEIL, null, UNDER, west);
  p.wall('z', -RX, -RZ, RZ, UP, CEIL1, null, BAL, westUp);
  p.wall('z', -RX, -RZ, -7, 0, CEIL, VAULT, null, west);
  p.wall('z', -RX, -RZ, -7, UP, CEIL1, TUN, null, westUp);
  p.wall('z', -RX, -7, RZ, 0, CEIL, TUN, null, west);
  p.wall('z', -RX, -7.3, VZ + 0.3, CEIL, CEIL1, TUN, null);
  p.wall('z', -26, -RZ, -7, 0, CEIL, null, VAULT);
  p.wall('z', -26, -RZ, -7, UP, CEIL1, null, TUN);
  p.wall('z', -26, -7, RZ, 0, CEIL, null, TUN);
  p.wall('z', -26, -7.3, VZ + 0.3, CEIL, CEIL1, null, TUN);
  p.wall('x', -RZ, -26, -RX, 0, CEIL, null, VAULT);
  p.wall('x', -RZ, -26, -RX, UP, CEIL1, null, TUN);
  p.wall('x', -7, -26, -RX, 0, CEIL, VAULT, null);
  p.wall('x', RZ, -26, -RX, 0, CEIL, TUN, null);
  // East: the workshop and the prize shop, behind glass.
  const east = [door(-11), gap(-1.3, 1.3, 2.7), pane(2.4, 5.6), pane(6.4, 9.2), door(11.6)];
  p.wall('z', RX, -RZ, RZ, 0, CEIL, UNDER, null, east);
  p.wall('z', RX, -RZ, -4, 0, CEIL, null, WORK, east);
  p.wall('z', RX, -4, RZ, 0, CEIL, null, PRIZES, east);
  p.wall('z', 27, -RZ, -4, 0, CEIL, WORK, null);
  p.wall('z', 27, -4, RZ, 0, CEIL, PRIZES, null);
  p.wall('x', -RZ, RX, 27, 0, CEIL, null, WORK);
  p.wall('x', RZ, RX, 27, 0, CEIL, PRIZES, null);
  const between = [door(24)];
  p.wall('x', -4, RX, 27, 0, CEIL, WORK, PRIZES, between);

  // ================================================================= walls, upper floor
  const northUp = [door(-17, 2, UP, 2.6), open(-9, -5, UP), pane(-3.6, 3.6, UP, 0.9), open(5, 9, UP), pane(11, 19, UP, 0.9)];
  p.wall('x', -RZ, -RX, -12, UP, CEIL1, HEAD, BAL, northUp);
  p.wall('x', -RZ, -12, RX, UP, CEIL1, SNACK, BAL, northUp);
  p.wall('x', -20, -RX, -12, UP, CEIL1, null, HEAD);
  p.wall('x', -20, -12, RX, UP, CEIL1, null, SNACK);
  p.wall('z', -RX, -20, -RZ, UP, CEIL1, null, HEAD);
  p.wall('z', RX, -20, -RZ, UP, CEIL1, SNACK, null);
  const headDoor = [door(-16, 1.6, UP)];
  p.wall('z', -12, -20, -RZ, UP, CEIL1, HEAD, SNACK, headDoor);
  const eastUp = [open(-11.5, -8.5, UP), pane(-6.5, -2, UP, 0.9), open(-1.5, 1.5, UP), pane(2, 6.5, UP, 0.9), open(8.5, 11.5, UP)];
  p.wall('z', RX, -RZ, RZ, UP, CEIL1, BAL, LOUNGE, eastUp);
  p.wall('z', 27, -RZ, RZ, UP, CEIL1, LOUNGE, null);
  p.wall('x', -RZ, RX, 27, UP, CEIL1, null, LOUNGE);
  p.wall('x', RZ, RX, 27, UP, CEIL1, LOUNGE, null);
  const southUp = [door(-4, 1.6, UP), pane(-2.4, 2.4, UP, 0.9), door(4, 1.6, UP)];
  p.wall('x', RZ, -RX, -7, UP, CEIL1, BAL, null);
  p.wall('x', RZ, -7, 7, UP, CEIL1, BAL, OFFICE, southUp);
  p.wall('x', RZ, 7, RX, UP, CEIL1, BAL, null);
  p.wall('x', 21, -7, 7, UP, CEIL1, OFFICE, null);
  p.wall('z', -7, RZ, 21, UP, CEIL1, null, OFFICE);
  p.wall('z', 7, RZ, 21, UP, CEIL1, OFFICE, null);

  const steel: Paint = ['paint', c('#5d6168')], chrome: Paint = ['chrome', T.white];
  p.frames('x', RZ, south, 'under', 0, chrome);
  p.frames('x', 21, glassDoors, 'lobby', 0, chrome);
  p.frames('x', -RZ, north, 'under');
  p.frames('z', -12, side1, 'party', 0, steel);
  p.frames('z', 12, side2, 'party', 0, steel);
  p.frames('z', -RX, west, 'under');
  p.frames('z', -RX, westUp, 'bal', UP);
  p.frames('z', RX, east, 'under', 0, chrome);
  p.frames('x', -4, between, 'prizes', 0, steel);
  p.frames('x', -RZ, northUp, 'bal', UP, chrome);
  p.frames('z', -12, headDoor, 'snack', UP, steel);
  p.frames('z', RX, eastUp, 'bal', UP, chrome);
  p.frames('x', RZ, southUp, 'bal', UP, chrome);

  // ================================================================= the open middle
  // Above the balcony's ceiling the walls go on up to a roof of stars.
  for (const s of [-1, 1]) {
    p.both('roof', 'plaster', K.trim, [-VX - 0.3, CEIL1, s > 0 ? VZ : -VZ - 0.3], [VX + 0.3, ROOF, s > 0 ? VZ + 0.3 : -VZ]);
    p.both('roof', 'plaster', K.trim, [s > 0 ? VX : -VX - 0.3, CEIL1, -VZ], [s > 0 ? VX + 0.3 : -VX, ROOF, VZ]);
  }
  p.both('roof', 'paint', K.dark, [-VX - 0.3, ROOF, -VZ - 0.3], [VX + 0.3, ROOF + 0.3, VZ + 0.3]);
  p.lit('NOCOL_sky', 'stars', level([-VX, -VZ], [VX, VZ], ROOF - 0.01, 7.5, true));
  // Words in lamps run round under it.
  const TY = 9.15, TH = 0.7, per = TH * 16;
  for (const [yaw, at, len] of [[0, [0, TY, -VZ + 0.01], 2 * VX], [PI, [0, TY, VZ - 0.01], 2 * VX], [PI / 2, [-VX + 0.01, TY, 0], 2 * VZ], [-PI / 2, [VX - 0.01, TY, 0], 2 * VZ]] as [number, V3, number][]) {
    p.lit('NOCOL_ticker', 'ticker', put(panel(len, TH, [0, 0, len / per, 1]), at, yaw));
    for (const dy of [-0.4, 0.4]) p.lit('roof_neon', dy < 0 ? 'neon_pink' : 'neon_teal', put(pipe([[-len / 2, dy, 0.03], [len / 2, dy, 0.03]], 0.02, 6, false), at, yaw));
  }
  const high: Glyph[] = ['ghost', 'star', 'invader', 'heart', 'joystick', 'cherry', 'planet', 'rocket', 'crown', 'pad', 'bolt', 'coin', 'note'];
  let nth = 0;
  for (const x of [-12, -8, -4, 0, 4, 8, 12]) for (const s of [-1, 1]) p.sign('roof_neon', high[nth % 13]!, [x, 9.72, s * (VZ - 0.01)], s > 0 ? PI : 0, 1.05, COLOURS[nth++ % 6]!);
  for (const z of [-4.5, 0, 4.5]) for (const s of [-1, 1]) p.sign('roof_neon', high[nth % 13]!, [s * (VX - 0.01), 9.72, z], (-s * PI) / 2, 1.05, COLOURS[nth++ % 6]!);

  // The balcony's edge: a dark band with tubes along it, and lamps that chase each other underneath.
  const edge = (a: V3, b: V3) => p.box('hall', 'gloss', K.dark, a, b);
  edge([-VX, CEIL - 0.14, -VZ], [VX, UP + 0.03, -VZ + 0.05]);
  edge([-VX, CEIL - 0.14, VZ - 0.05], [VX, UP + 0.03, VZ]);
  edge([-VX, CEIL - 0.14, -VZ], [-VX + 0.05, UP + 0.03, VZ]);
  edge([VX - 0.05, CEIL - 0.14, -VZ], [VX, UP + 0.03, VZ]);
  for (const [yaw, at, len] of [[0, [0, 0, -VZ + 0.06], 2 * VX], [PI, [0, 0, VZ - 0.06], 2 * VX], [PI / 2, [-VX + 0.06, 0, 0], 2 * VZ], [-PI / 2, [VX - 0.06, 0, 0], 2 * VZ]] as [number, V3, number][]) {
    for (const [y, k] of [[UP - 0.1, 'pink'], [CEIL + 0.14, 'teal']] as const) p.lit('hall_neon', `neon_${k}`, put(pipe([[-len / 2, y, 0.02], [len / 2, y, 0.02]], 0.024, 6, false), at, yaw));
    p.lit('hall_glow', 'band_pink', put(panel(len, 0.9), [at[0], UP - 0.1, at[2]], yaw));
    const out: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], along: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], end = (s: number): V3 => [at[0] + along[0] * s * (len / 2) + out[0] * 0.012, CEIL - 0.08, at[2] + along[2] * s * (len / 2) + out[2] * 0.012];
    p.chase('hall_chase', 'sun', end(-1), end(1), out, 0.09);
  }
  p.rail('bal', [-VX - 0.06, -VZ - 0.08], [VX + 0.06, -VZ - 0.08], UP);
  for (const s of [-1, 1]) p.rail('bal', [s * (VX + 0.08), -VZ], [s * (VX + 0.08), VZ], UP);
  // The south side has two gaps, where the stairs arrive.
  const SX0 = 2.2, SX1 = 9.22, LX = 11, SZ0 = 5.9, SZ1 = 7.7;
  p.rail('bal', [-SX1 + 0.02, VZ + 0.08], [SX1 - 0.02, VZ + 0.08], UP);
  for (const s of [-1, 1]) p.rail('bal', [s * LX, VZ + 0.08], [s * (VX + 0.06), VZ + 0.08], UP);

  // Pillars under the balcony's edge, ringed with light, and slimmer ones above.
  const pillar = lathe([[0.36, 0], [0.36, 0.12], [0.3, 0.16], [0.3, CEIL - 0.3], [0.38, CEIL - 0.12], [0.4, CEIL]], 20), slim = lathe([[0.26, 0], [0.26, 0.1], [0.2, 0.14], [0.2, CEIL1 - UP - 0.2], [0.28, CEIL1 - UP]], 16);
  const spots: [number, number][] = [[-15.45, -8.45], [15.45, -8.45], [-15.45, 8.45], [15.45, 8.45], [-7.6, -8.45], [7.6, -8.45], [-7.6, 8.45], [7.6, 8.45], [-15.45, 0], [15.45, 0]];
  spots.forEach(([x, z], n) => {
    p.shape('pillars', 'gloss', put(pillar, [x, 0, z], 0), K.dark);
    p.shape('pillars_up', 'gloss', put(slim, [x, UP, z], 0), K.dark);
    for (const [y, k] of [[0.5, 0], [1.9, 2], [3.3, 4]] as const) p.shape('pillars', `neon_${COLOURS[(n + k) % 6]!}`, torus(0.32, y, 0.022, [x, z]));
    p.shape('pillars_up', `neon_${COLOURS[(n + 3) % 6]!}`, torus(0.22, UP + 2.9, 0.018, [x, z]));
    p.solid([x - 0.29, 0, z - 0.29], [x + 0.29, CEIL, z + 0.29]);
    p.solid([x - 0.2, UP, z - 0.2], [x + 0.2, CEIL1, z + 0.2]);
  });

  // ================================================================= ways up
  // Twin stairs in the hall, every step lit.
  for (const s of [-1, 1]) {
    p.flight('stairs', s > 0 ? 'east stair' : 'west stair', 'x', s * SX0, s * SX1, SZ0, SZ1, FLOOR, ['pink', 'violet', 'teal']);
    const x0 = Math.min(s * SX1, s * LX) - (s < 0 ? 0 : 0.02), x1 = Math.max(s * SX1, s * LX) + (s < 0 ? 0.02 : 0);
    p.both('stairs', ...FLOOR, [x0, UP - 0.22, SZ0], [x1, UP, VZ]);
    p.box('stairs', 'gloss', K.dark, [x0 - 0.01, UP - 0.26, SZ0 - 0.01], [x1 + 0.01, UP - 0.2, VZ]);
    for (const z of [SZ0 + 0.04, SZ1 - 0.04]) {
      p.rail('stairs', [s * SX0, z], [s * SX1, z], 0.02, UP + 0.02);
      p.strip('stairs_neon', 'pink', [s * SX0, -0.02, z], [s * SX1, UP - 0.02, z], 0.014);
    }
    p.rail('stairs', [s * SX1, SZ0 + 0.04], [s * LX, SZ0 + 0.04], UP);
    p.rail('stairs', [s * (LX - 0.04), SZ0], [s * (LX - 0.04), VZ + 0.08], UP);
    p.rail('stairs', [s * (SX1 - 0.02), SZ1 - 0.04], [s * (SX1 - 0.02), VZ + 0.08], UP);
    p.strip('stairs_neon', 'teal', [x0, UP - 0.24, SZ0 - 0.02], [x1, UP - 0.24, SZ0 - 0.02], 0.018);
  }
  // The warp tunnel: a ramp through hoops of light, over the vault.
  {
    const x0 = -26 + H, x1 = -RX - H, z0 = VZ, z1 = -7, rise = (z: number) => (UP * (z0 - z)) / (z0 - z1);
    const ring = (lo: number, hi: number): V3[] => [[x0, lo, z0], [x1, lo, z0], [x1, hi, z1], [x0, hi, z1]];
    p.wedge('tunnel', ...FLOOR, ring(-0.1, -0.1), ring(0, UP));
    p.solidWedge(ring(-0.05, -0.05), ring(0, UP));
    p.wedge('tunnel', 'gloss', K.dark, ring(CEIL, CEIL1), ring(CEIL + 0.3, CEIL1 + 0.3));
    p.solidWedge(ring(CEIL, CEIL1), ring(CEIL + 0.3, CEIL1 + 0.3));
    p.m.flights.push({ name: 'warp tunnel', rise: UP, run: z0 - z1 });
    for (let k = 0; k < 13; k++) {
      const z = 7.4 - k * 1.2, y = rise(z), colour = COLOURS[k % 6]!;
      p.shape('tunnel_neon', `neon_${colour}`, pipe([[x0 + 0.05, y + 0.04, z], [x1 - 0.05, y + 0.04, z], [x1 - 0.05, y + 3.8, z], [x0 + 0.05, y + 3.8, z], [x0 + 0.05, y + 0.04, z]], 0.035, 6, false));
      if (k % 3 === 1) p.lamp([-23.5, y + 2.6, z], colour, 12, 7);
    }
    for (const [x, out] of [[x0 + 0.012, [1, 0, 0]], [x1 - 0.012, [-1, 0, 0]]] as [number, V3][]) {
      p.chase('tunnel_chase', 'teal', [x, 1.1, z0], [x, UP + 1.1, z1], out, 0.1);
      p.chase('tunnel_chase', 'pink', [x, 2.3, z0], [x, UP + 2.3, z1], out, 0.1);
    }
    // The foot and the top: arrows, and a name over each way in.
    for (const [x, out] of [[x0 + 0.012, [1, 0, 0]], [x1 - 0.012, [-1, 0, 0]]] as [number, V3][]) {
      p.chase('tunnel_chase', 'teal', [x, 1.1, RZ - H], [x, 1.1, z0], out, 0.1);
      p.chase('tunnel_chase', 'teal', [x, UP + 1.1, z1], [x, UP + 1.1, -RZ + H], out, 0.1);
    }
    p.sign('tunnel_neon', 'arrow', [-23.5, 1.6, RZ - H], PI, 1.2, 'sun');
    p.sign('tunnel_neon', 'planet', [-23.5, UP + 1.5, -RZ + H], 0, 1.5, 'violet');
    p.lamp([-23.5, 2.8, 11], 'teal', 14, 8);
    p.lamp([-23.5, UP + 2.8, -10.5], 'violet', 14, 8);
  }
  // Back stairs, and the stair in the prize shop.
  p.flight('backstairs', 'back stairs', 'x', BX0, BX1, BZ0, BZ1, grey('#8f8b84'));
  p.rail('stairhead', [BX1, BZ1 + 0.06], [BX0 + 0.06, BZ1 + 0.06], UP);
  p.rail('stairhead', [BX0 + 0.06, BZ0], [BX0 + 0.06, BZ1 + 0.06], UP);
  p.flight('prizes', 'prize shop stair', 'z', PZ1, PZ0, PX, 27 - H, CONFETTI, ['sun']);
  p.rail('lounge', [PX - 0.06, PZ0], [PX - 0.06, PZ1 + 0.06], UP);
  p.rail('lounge', [PX - 0.06, PZ1 + 0.06], [27 - H, PZ1 + 0.06], UP);
  p.rail('prizes', [PX - 0.04, PZ1], [PX - 0.04, PZ0 + 4.2], 0.02, UP * 0.4 + 0.02);

  centrepieces(p);
  dressGround(p);
  dressUpstairs(p);

  // ================================================================= starting places
  for (const x of [-3.6, -1.2, 1.2, 3.6]) for (const z of [17.2, 19.4]) p.spawn('hunters', 'lobby', x, z, 0);
  p.spawn('props', 'under_n', -3, -11, PI);
  p.spawn('props', 'under_n', 14, -10.6, PI / 2);
  p.spawn('props', 'under_w', -18, 2, PI);
  p.spawn('props', 'under_e', 18, -4, 0);
  p.spawn('props', 'party', 2, -17, 0);
  p.spawn('props', 'store', 16.5, -17, PI);
  p.spawn('props', 'vault', -23.5, -10.5, -PI / 2);
  p.spawn('props', 'workshop', 24.6, -11.6, PI);
  p.spawn('props', 'prizes', 24.6, 4.4, 0);
  p.spawn('props', 'bal_n', -6, -11, PI, UP);
  p.spawn('props', 'bal_w', -18, -3, PI, UP);
  p.spawn('props', 'bal_e', 18, -1, 0, UP);
  p.spawn('props', 'snack', 3, -15.8, PI, UP);
  p.spawn('props', 'stairhead', -16.5, -16, PI / 2, UP);
  p.spawn('props', 'lounge', 22.4, -8.6, PI, UP);
  p.spawn('props', 'office', 0, 17.5, 0, UP);

  const m = p.m;
  m.lamps.sort((a, b) => b.candela - a.candela);
  m.extras = {
    tagline: 'Insert coin. Become furniture.',
    description: 'A neon arcade that never closes: a hall three storeys high round a machine as big as a house, a balcony looking down on it from every side, a tunnel of light, and more screens than anyone can watch at once.',
    suggestedPlayers: [6, 16],
    suggestedHunt: 210,
    look: {
      style: 'realistic', exposure: 1.5,
      skyTop: '#04030c', skyHorizon: '#140c2a', fog: '#0c0818', fogNear: 60, fogFar: 260,
      sunColor: '#8fa8d8', sunIntensity: 0.05, sunDir: [0.2, 0.9, 0.3],
      ambientSky: '#4a3a8a', ambientGround: '#2a1a4a', ambientIntensity: 1,
    },
    rooms: m.rooms.map((r) => ({ id: r.id, kind: r.kind, min: r.min, max: r.max })),
  };
  return m;
}

/** What is seen from both floors: the giant machine, the dance floor, the planet. */
function centrepieces(p: Arcade): void {
  // ---- A machine three storeys tall, at the north end. Its screen plays to the whole hall.
  const g = 'giant', body = c('#3a1a9a'), Z0 = -7.7;
  p.block(g, 'gloss', body, [-1.75, 0, Z0], [1.75, 2.1, -5.5], 0.06);
  p.block(g, 'gloss', K.dark, [-1.85, 2.1, Z0], [1.85, 2.34, -5.2], 0.05);
  p.block(g, 'gloss', K.dark, [-1.75, 2.34, Z0], [1.75, 4.5, -6.3], 0.05);
  p.block(g, 'gloss', body, [-1.85, 4.5, Z0], [1.85, 5.6, -5.9], 0.06);
  p.solid([-1.85, 0, Z0], [1.85, 2.34, -5.2]);
  p.lit(g, 'bigscreen', put(panel(3.1, 1.55, [0, 0, 1, 0.25]), [0, 3.45, -6.29], 0));
  p.shape(g, 'chrome', put(pipe([[-1.6, -0.82, 0], [1.6, -0.82, 0], [1.6, 0.82, 0], [-1.6, 0.82, 0], [-1.6, -0.82, 0]], 0.04, 8, false), [0, 3.45, -6.28], 0), T.white);
  p.neon('giant_neon', 'HYPERGLOW', [0, 4.78, -5.89], 0, 0.56, 'pink', { fat: 1.6, most: 3.3 });
  p.picture(g, 'signs', SIGNS.tokens, [0, 1.5, -5.5], 0, 2.4, 0.6, null);
  // A stick and three buttons, each as big as a person's head.
  p.shape(g, 'chrome', pipe([[-0.95, 2.34, -5.62], [-0.9, 2.95, -5.55]], 0.05, 10), T.white);
  p.shape(g, 'gloss', ball([-0.9, 3.05, -5.54], [0.2, 0.2, 0.2], 18, 12), T.red);
  for (const [n, x] of [0.1, 0.7, 1.3].entries()) {
    p.shape(g, 'gloss', put(lathe([[0.22, 0], [0.22, 0.07], [0.17, 0.11], [0.001, 0.12]], 20), [x, 2.34, -5.55], 0), [T.sun, T.teal, T.pink][n]!);
    p.shape('giant_neon', `neon_${(['sun', 'teal', 'pink'] as const)[n]!}`, torus(0.25, 2.35, 0.014, [x, -5.55]));
  }
  for (const x of [-0.55, 0.55]) {
    p.box(g, 'chrome', T.white, [x - 0.2, 0.55, -5.5], [x + 0.2, 1.05, -5.47]);
    p.box('giant_neon', 'paint', T.red, [x - 0.05, 0.72, -5.47], [x + 0.05, 0.92, -5.455]);
    p.shape('giant_neon', 'neon_red', rounded([x - 0.04, 0.74, -5.458], [x + 0.04, 0.9, -5.45], 0.004));
  }
  for (const s of [-1, 1]) {
    p.strip('giant_neon', 'teal', [s * 1.78, 0.1, -5.47], [s * 1.78, 2.05, -5.47], 0.03);
    p.strip('giant_neon', 'teal', [s * 1.78, 2.4, -6.27], [s * 1.78, 4.45, -6.27], 0.03);
    p.strip('giant_neon', 'sun', [s * 1.88, 4.55, -5.87], [s * 1.88, 5.55, -5.87], 0.03);
    p.picture(g, 'print', PRINT.side0, [s * 1.752, 1.1, -6.6], (s * PI) / 2, 1.6, 1.7, null);
    p.chase('giant_chase', 'pink', [s * 1.86, 5.05, Z0 + 0.1], [s * 1.86, 5.05, -5.9], [s, 0, 0], 0.12);
  }
  for (const y of [4.56, 5.54]) p.chase('giant_chase', 'sun', [-1.85, y, -5.888], [1.85, y, -5.888], [0, 0, 1], 0.1);
  p.sign('giant_neon', 'star', [0, 5.75, -6.8], 0, 1.3, 'sun');
  p.shape(g, 'chrome', pipe([[0, 5.6, -6.84], [0, 6.3, -6.84]], 0.03, 8), T.white);
  p.lamp([0, 3.4, -4.6], [0.7, 0.5, 1], 22, 12);
  p.lamp([0, 5.2, -5], 'pink', 26, 13);

  // ---- A floor of coloured light to dance on, ringed with running lamps.
  const DX = 3, DZ = 2.4;
  p.lit('NOCOL_dance', 'dance', level([-DX, -DZ], [DX, DZ], 0.012, 2.4));
  p.box('hall', 'chrome', T.white, [-DX - 0.08, 0, -DZ - 0.08], [DX + 0.08, 0.008, DZ + 0.08]);
  for (const s of [-1, 1]) {
    p.chase('NOCOL_dance', 'teal', [-DX - 0.2, 0.011, s * (DZ + 0.2)], [DX + 0.2, 0.011, s * (DZ + 0.2)], [0, 1, 0], 0.12);
    p.chase('NOCOL_dance', 'teal', [s * (DX + 0.2), 0.011, -DZ - 0.2], [s * (DX + 0.2), 0.011, DZ + 0.2], [0, 1, 0], 0.12);
  }
  // Lines of light let into the black floor, running from the doors to the machine.
  for (const s of [-1, 1]) {
    p.strip('floor_neon', 'pink', [s * 4.4, 0, VZ - 0.2], [s * 4.4, 0, SZ_FOOT], 0.03);
    p.strip('floor_neon', 'pink', [s * 4.4, 0, 5.6], [s * 4.4, 0, -5], 0.03);
    p.strip('floor_neon', 'violet', [s * 4.4, 0, -5], [s * 2.2, 0, -5], 0.03);
    p.strip('floor_neon', 'teal', [s * 14.6, 0, -7.6], [s * 14.6, 0, 7.6], 0.03);
    p.strip('floor_neon', 'teal', [s * 14.6, 0, s * 7.6], [-s * 14.6, 0, s * 7.6], 0.03);
    p.strip('floor_neon', 'violet', [s * 8, 0, -4.2], [s * 8, 0, 4.2], 0.03);
    for (const t of [-1, 1]) p.strip('floor_neon', 'violet', [s * 8, 0, t * 4.2], [s * 11.4, 0, t * 6.6], 0.03);
  }

  // ---- A planet hung under the stars, with rings of light, and two moons.
  const orb = (at: V3, r: number, look: SurfaceId, tint: V3) => {
    p.shape('NOCOL_planet', look, ball(at, [r, r, r], 28, 18), tint);
    p.shape('NOCOL_planet', 'chrome', pipe([[at[0], at[1] + r, at[2]], [at[0], ROOF - 0.02, at[2]]], 0.012, 5, false), T.grey);
  };
  const halo = (at: V3, r: number, lean: number, turn: number, colour: NeonColour, t = 0.04) => p.shape('planet_neon', `neon_${colour}`, pipe(Array.from({ length: 49 }, (_, n): V3 => {
    const a = (n / 48) * PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = z * Math.sin(lean), d = z * Math.cos(lean);
    return [at[0] + x * Math.cos(turn) + d * Math.sin(turn), at[1] + y, at[2] + d * Math.cos(turn) - x * Math.sin(turn)];
  }), t, 6, false));
  orb([0, 7.2, 0.6], 1.3, 'chrome', [0.9, 0.86, 1]);
  halo([0, 7.2, 0.6], 2.0, 0.34, 0.3, 'pink', 0.05);
  halo([0, 7.2, 0.6], 2.45, 0.34, 0.3, 'teal', 0.035);
  halo([0, 7.2, 0.6], 2.75, 0.34, 0.3, 'violet', 0.025);
  orb([-8.5, 8.2, -2.4], 0.55, 'gloss', T.sun);
  halo([-8.5, 8.2, -2.4], 0.95, -0.5, 1, 'sun', 0.025);
  orb([9, 7.8, 2.6], 0.7, 'gloss', T.teal);
  halo([9, 7.8, 2.6], 1.15, 0.6, -0.6, 'green', 0.028);
  p.lamp([0, 5.4, 1], 'violet', 34, 15);
  p.lamp([-9, 5.6, 0], 'blue', 26, 13);
  p.lamp([9, 5.6, 0], 'pink', 26, 13);
  p.lamp([0, 2.4, 4.6], 'teal', 16, 10);
}
/** Where the lines in the floor stop for the stairs. */
const SZ_FOOT = 7.75;

/** Posters, names and tubes on the ground floor, and what its rooms are fitted with. */
function dressGround(p: Arcade): void {
  const brass: Paint = ['gloss', K.dark], Y = 2.95;
  // ---- Under the balcony: tubes along the ceiling, a lamp every few metres, pictures over the machines.
  for (const s of [-1, 1]) {
    for (const [d, k] of [[1.6, 'pink'], [4.4, 'teal']] as const) {
      p.strip('under_neon', k, [-RX + 0.3, CEIL - 0.05, s * (VZ + d)], [RX - 0.3, CEIL - 0.05, s * (VZ + d)], 0.022);
      p.strip('under_neon', k, [s * (VX + d), CEIL - 0.05, -VZ], [s * (VX + d), CEIL - 0.05, VZ], 0.022);
    }
    for (const [n, x] of [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5].entries()) p.lamp([x, 3.2, s * 11], COLOURS[(n * 2 + (s > 0 ? 1 : 0)) % 6]!, 15, 10);
    for (const [n, z] of [-4, 4].entries()) p.lamp([s * 18, 3.2, z], COLOURS[(n * 3 + (s > 0 ? 2 : 4)) % 6]!, 15, 10);
  }
  const posters = [PRINT.poster1, PRINT.poster2, PRINT.poster3, PRINT.poster4], pics: Glyph[] = ['ghost', 'joystick', 'invader', 'cherry', 'heart', 'pad', 'coin', 'rocket', 'bolt', 'note', 'crown', 'star'];
  let n = 0;
  const hang = (pos: V3, yaw: number, group: string) => {
    if (n % 2) p.picture(group, 'print', posters[(n >> 1) % 4]!, [pos[0], Y, pos[2]], yaw, 0.95, 1.38, brass);
    else p.sign(`${group}_neon`, pics[(n >> 1) % 12]!, [pos[0], Y - 0.42, pos[2]], yaw, 0.9, COLOURS[n % 6]!);
    n++;
  };
  for (const x of [-19.5, -14.5, -11.5, -3, 0, 3, 11.5, 14.5, 19.5]) hang([x, 0, -RZ + H], 0, 'under');
  for (const x of [-19, -16, -13, -10, 10, 13, 16, 19]) hang([x, 0, RZ - H], PI, 'under');
  for (const z of [-8, -5, -2, 1, 4, 7]) hang([-RX + H, 0, z], PI / 2, 'under');
  for (const z of [-8.4, -6, -3.4]) hang([RX - H, 0, z], -PI / 2, 'under');
  // Names over the ways out of the floor.
  const name = (group: string, text: string, pos: V3, yaw: number, colour: NeonColour, size = 0.36, most = 2.6) => p.neon(`${group}_neon`, text, pos, yaw, size, colour, { most, fat: 1.2 });
  name('under', 'PLAYER ONE READY', [0, 3.42, RZ - H], PI, 'teal', 0.3, 6);
  name('under', 'PARTY ZONE', [-7, 3.2, -RZ + H], 0, 'pink', 0.4);
  name('under', 'PARTY ZONE', [7, 3.2, -RZ + H], 0, 'sun', 0.4);
  name('under', 'STAIRS', [-17, 2.75, -RZ + H], 0, 'green', 0.3, 1.6);
  name('under', 'STAFF', [17, 2.75, -RZ + H], 0, 'red', 0.3, 1.6);
  name('under', 'VAULT', [-RX + H, 2.75, -11], PI / 2, 'sun', 0.3, 1.4);
  name('under', 'WARP TUNNEL', [-RX + H, 3.05, 11], PI / 2, 'teal', 0.36, 2.3);
  name('under', 'WORKSHOP', [RX - H, 2.75, -11], -PI / 2, 'red', 0.26, 1.5);
  p.picture('under', 'signs', SIGNS.prizes, [RX - H, 3.25, 0], -PI / 2, 2.4, 0.6, null);
  p.sign('under_neon', 'crown', [RX - H, 3.05, 4], -PI / 2, 0.7, 'sun');
  p.sign('under_neon', 'crown', [RX - H, 3.05, 7.8], -PI / 2, 0.7, 'pink');
  p.picture('under', 'signs', SIGNS.exit, [0, 3.62, RZ - H], PI, 0.5, 0.25, null);

  // ---- Lobby: a desk for tokens, the top ten, the night outside the doors.
  p.counter('lobby', [4.4, 5], [15, 18.6], 'e', ['gloss', c('#5a2ad0')], ['gloss', K.dark]);
  p.strip('lobby_neon', 'pink', [4.38, 0.5, 15], [4.38, 0.5, 18.6], 0.02);
  p.picture('lobby', 'signs', SIGNS.tokens, [7 - H, 2.95, 16.8], -PI / 2, 2.4, 0.6, null);
  p.picture('lobby', 'signs', SIGNS.scores, [-7 + H, 2.1, 17.5], PI / 2, 1.7, 1.7);
  p.picture('lobby', 'print', PRINT.poster3, [-7 + H, 2, 15.2], PI / 2, 0.95, 1.38, brass);
  p.picture('lobby', 'print', PRINT.poster1, [-7 + H, 2, 19.8], PI / 2, 0.95, 1.38, brass);
  name('lobby', 'HYPERGLOW', [0, 3.42, RZ + H], 0, 'pink', 0.32, 4);
  p.sign('lobby_neon', 'joystick', [5.6, 3.36, RZ + H], 0, 0.45, 'sun', false);
  p.sign('lobby_neon', 'joystick', [-5.6, 3.36, RZ + H], 0, 0.45, 'sun', false);
  for (const s of [-1, 1]) p.strip('lobby_neon', 'violet', [s * 3.4, CEIL - 0.05, RZ + 0.3], [s * 3.4, CEIL - 0.05, 20.7], 0.022);
  p.lamp([0, 3.1, 17.4], 'pink', 16, 10);
  p.lamp([-4.5, 3, 18.5], 'violet', 12, 9);
  p.lamp([5.4, 2.6, 16.8], 'sun', 10, 7);
  p.box('lobby', 'rubber', [0.5, 0.5, 0.6], [-5, 0, 19.2], [5, 0.012, 20.8]);
  p.box('outside', 'asphalt', [0.6, 0.6, 0.7], [-10, -0.1, 21], [10, 0, 26]);
  p.lit('NOCOL_night', 'night', put(panel(22, 5.5), [0, 2.6, 26], PI));

  // ---- Party room: a long table's worth of bunting, a banner, pink everything.
  p.picture('party', 'print', PRINT.banner, [0, 2.9, -20 + H], 0, 4.2, 1.05, null);
  for (const [k, x] of [-9, -4.5, 4.5, 9].entries()) p.sign('party_neon', (['heart', 'star', 'note', 'cherry'] as const)[k]!, [x, 1.7, -20 + H], 0, 1, (['pink', 'sun', 'teal', 'red'] as const)[k]!);
  for (const z of [-18.5, -15.5]) p.strip('party_neon', 'pink', [-11.7, CEIL - 0.05, z], [11.7, CEIL - 0.05, z], 0.022);
  // Bunting from wall to wall.
  const roll = dice(41), flags = [T.pink, T.teal, T.sun, T.lilac, T.red];
  for (const z of [-17]) for (let k = 0; k < 44; k++) {
    const x = -11.5 + k * 0.53, sag = (t: number) => 3.5 - Math.sin(((t + 11.5) / 23) * PI) * 0.35, y = sag(x + 0.25);
    p.wedge('party', 'paint', flags[Math.floor(roll() * 5)]!, [[x + 0.24, y - 0.34, z - 0.004], [x + 0.26, y - 0.34, z - 0.004], [x + 0.26, y - 0.34, z + 0.004], [x + 0.24, y - 0.34, z + 0.004]], [[x + 0.03, y, z - 0.004], [x + 0.47, y, z - 0.004], [x + 0.47, y, z + 0.004], [x + 0.03, y, z + 0.004]]);
  }
  p.lamp([-6, 3.1, -17], 'pink', 14, 9);
  p.lamp([6, 3.1, -17], 'sun', 14, 9);

  // ---- Store room and back stairs: racks, cartons, a strip light.
  p.shelf('store', [20.2, 20.8], [-19.4, -14.6], [0.15, 1.05, 1.95], ['paint', c('#3d5a8a')]);
  p.shelf('store', [12.7, 16], [-19.8, -19.25], [0.15, 1.05, 1.95], ['paint', c('#3d5a8a')]);
  cartons(p, 'store', [[20.5, 0.15, -18.6], [20.5, 0.15, -17.7], [20.5, 1.05, -15.4], [20.5, 1.95, -18], [13.4, 0.15, -19.52], [14.6, 1.05, -19.52], [15.4, 1.95, -19.52], [13.2, 1.95, -19.52]], 0.5);
  p.lights('store', [16.5], [-17], CEIL, 'cool', 12);
  p.lights('backstairs', [-16.5], [-15.6], CEIL, 'cool', 12);
  p.picture('backstairs', 'signs', SIGNS.staff, [-12 - H, 2.4, -14.9], -PI / 2, 0.5, 0.5, null);
  p.picture('backstairs', 'print', PRINT.board, [-RX + H, 1.7, -16], PI / 2, 1.3, 0.65, ['walnut', [1, 1, 1]]);

  // ---- Vault: tokens by the sackful behind a cage of bars.
  p.shelf('vault', [-25.8, -25.2], [-13.6, -8], [0.2, 0.9, 1.6], ['paint', c('#4a4f5c')]);
  cartons(p, 'vault', [[-25.5, 0.2, -13], [-25.5, 0.9, -12.2], [-25.5, 1.6, -9], [-25.5, 0.2, -8.6]], 0.44);
  for (let k = 0; k < 7; k++) p.shape('vault', 'chrome', pipe([[-23.7 + k * 0.42, 0, -8], [-23.7 + k * 0.42, CEIL, -8]], 0.022, 6, false), T.grey);
  p.solid([-23.8, 0, -8.05], [-21.2, CEIL, -7.95]);
  for (const y of [0.9, 2.1, 3.3]) p.shape('vault', 'chrome', pipe([[-23.8, y, -8], [-21.2, y, -8]], 0.018, 6, false), T.grey);
  p.picture('vault', 'signs', SIGNS.tokens, [-23.5, 2.9, -RZ + H], 0, 2.4, 0.6, null);
  p.lights('vault', [-23.5], [-11], CEIL, 'warm', 13);

  // ---- Workshop: benches, a machine with its back off, pegboard.
  p.counter('workshop', [26, 26.75], [-13, -8.4], 'w', ['paint', c('#4a5568')], ['walnut', [1, 1, 1]], 0.9);
  p.shelf('workshop', [21.3, 21.9], [-9.2, -5], [0.2, 1, 1.8], ['paint', c('#5d6168')]);
  cartons(p, 'workshop', [[21.6, 0.2, -8.6], [21.6, 1, -6], [21.6, 1.8, -7.6]], 0.46);
  p.picture('workshop', 'print', PRINT.board, [27 - H, 1.9, -10.6], -PI / 2, 2, 1, ['walnut', [1, 1, 1]]);
  p.picture('workshop', 'print', PRINT.keys, [27 - H, 1.2, -12], -PI / 2, 0.7, 0.35, null);
  p.picture('workshop', 'print', PRINT.dial, [27 - H, 1.25, -9.2], -PI / 2, 0.3, 0.3, null);
  p.lights('workshop', [24], [-11.5, -7], CEIL, 'cool', 14);

  // ---- Prize shop: a counter of glass, walls of things to win.
  p.counter('prizes', [22.4, 23], [0.4, 4.6], 'e', ['gloss', c('#ffd23a')], ['gloss', T.white], 1);
  p.shelf('prizes', [26.3, 26.8], [-3.6, 4.8], [0.3, 0.95, 1.6, 2.25], ['gloss', T.white], { back: 'e' });
  p.shelf('prizes', [21.4, 25], [13.3, 13.8], [0.3, 0.95, 1.6, 2.25], ['gloss', T.white], { back: 's' });
  plush(p, 'prizes', 26.55, [-3.3, 4.5], 'z', [0.3, 0.95, 2.25], 7);
  plush(p, 'prizes', 13.55, [21.7, 24.7], 'x', [0.3, 1.6, 2.25], 13);
  p.picture('prizes', 'signs', SIGNS.prizes, [24, 3.2, -4 + H], 0, 2.6, 0.65, null);
  for (const [k, z] of [0.2, 1.4, 2.6, 3.8].entries()) p.picture('prizes', 'print', PRINT.tag, [27 - H - 0.02, 3.2, z], -PI / 2, 0.5, 0.5, null, 0.02 + k * 0);
  for (const z of [1, 6, 11]) p.strip('prizes_neon', z === 6 ? 'pink' : 'sun', [RX + 0.3, CEIL - 0.05, z], [25.1, CEIL - 0.05, z], 0.022);
  p.lamp([23.5, 3.1, 1], 'sun', 16, 9);
  p.lamp([23.5, 3.1, 9.5], 'pink', 15, 9);
}

/** Cartons of prizes on boards: too close together to hide among. */
function cartons(p: Arcade, group: string, at: V3[], size: number): void {
  const roll = dice(Math.round(at[0]![0] * 31 + at[0]![2] * 17));
  for (const [x, y, z] of at) {
    const w = size * (0.9 + roll() * 0.3), h = size * (0.7 + roll() * 0.25), d = size * 0.9;
    p.both(group, 'paint', T.sand, [x - w / 2, y, z - d / 2], [x + w / 2, y + h, z + d / 2]);
    for (const yaw of [0, PI / 2, PI, -PI / 2]) p.shape(group, 'print', put(panel(yaw % PI ? d : w, h, PRINT.carton), [x + Math.sin(yaw) * ((yaw % PI ? w : d) / 2 + 0.003), y + h / 2, z + Math.cos(yaw) * ((yaw % PI ? w : d) / 2 + 0.003)], yaw));
  }
}

/** Soft toys in rows on a shop's boards, drawn only: a block stands in for them. */
function plush(p: Arcade, group: string, at: number, span: [number, number], axis: 'x' | 'z', boards: number[], seed: number): void {
  const roll = dice(seed * 53 + 11), tints = [T.pink, T.teal, T.sun, T.lilac, T.orange, T.green, T.sky, T.red];
  for (const y of boards) {
    for (let v = span[0] + 0.16; v < span[1] - 0.1; v += 0.3) {
      const r = 0.1 + roll() * 0.03, tint = tints[Math.floor(roll() * 8)]!, [x, z] = axis === 'x' ? [v, at] : [at, v], f = axis === 'x' ? [0, -1] : [-1, 0];
      p.shape(group, 'pile', ball([x, y + r, z], [r, r, r], 10, 7), tint);
      p.shape(group, 'pile', ball([x, y + r * 2.45, z], [r * 0.72, r * 0.68, r * 0.72], 10, 7), tint);
      for (const s of [-1, 1]) {
        p.shape(group, 'pile', ball([x + s * r * 0.55 * Math.abs(f[1]!), y + r * 3.05, z + s * r * 0.55 * Math.abs(f[0]!)], [r * 0.26, r * 0.26, r * 0.26], 6, 5), tint);
        p.shape(group, 'gloss', ball([x + f[0]! * r * 0.66 + s * r * 0.28 * Math.abs(f[1]!), y + r * 2.55, z + f[1]! * r * 0.66 + s * r * 0.28 * Math.abs(f[0]!)], [r * 0.09, r * 0.09, r * 0.09], 5, 4), T.ink);
      }
    }
    const lo: V3 = axis === 'x' ? [span[0], y, at - 0.2] : [at - 0.2, y, span[0]], hi: V3 = axis === 'x' ? [span[1], y + 0.42, at + 0.2] : [at + 0.2, y + 0.42, span[1]];
    p.solid(lo, hi);
  }
}

/** The balcony and the rooms off it. */
function dressUpstairs(p: Arcade): void {
  const brass: Paint = ['gloss', K.dark], Y = UP + 2.95;
  for (const s of [-1, 1]) {
    p.strip('bal_neon', 'violet', [-RX + 0.3, CEIL1 - 0.05, s * 11], [RX - 0.3, CEIL1 - 0.05, s * 11], 0.024);
    p.strip('bal_neon', 'violet', [s * 18, CEIL1 - 0.05, -VZ], [s * 18, CEIL1 - 0.05, VZ], 0.024);
    for (const [n, x] of [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5].entries()) p.lamp([x, UP + 3.2, s * 11.4], COLOURS[(n * 2 + (s > 0 ? 3 : 0)) % 6]!, 14, 10);
    for (const [n, z] of [-4, 4].entries()) p.lamp([s * 18.4, UP + 3.2, z], COLOURS[(n * 3 + (s > 0 ? 5 : 1)) % 6]!, 14, 10);
  }
  const posters = [PRINT.poster4, PRINT.poster1, PRINT.poster2, PRINT.poster3], pics: Glyph[] = ['planet', 'rocket', 'star', 'ghost', 'note', 'heart', 'bolt', 'invader', 'pad', 'cherry'];
  let n = 0;
  const hang = (pos: V3, yaw: number) => {
    if (n % 2) p.picture('bal', 'print', posters[(n >> 1) % 4]!, [pos[0], Y, pos[2]], yaw, 0.95, 1.38, brass);
    else p.sign('bal_neon', pics[(n >> 1) % 10]!, [pos[0], Y - 0.42, pos[2]], yaw, 0.9, COLOURS[(n + 2) % 6]!);
    n++;
  };
  for (const x of [-20, -14, -11]) hang([x, 0, -RZ + H], 0);
  for (const x of [-19, -16, -13, -10, 10, 13, 16, 19]) hang([x, 0, RZ - H], PI);
  for (const z of [-7, -4, -1, 2, 5, 8, 11]) hang([-RX + H, 0, z], PI / 2);
  const name = (group: string, text: string, pos: V3, yaw: number, colour: NeonColour, size = 0.36, most = 2.6) => p.neon(`${group}_neon`, text, pos, yaw, size, colour, { most, fat: 1.2 });
  name('bal', 'BYTE BAR', [-7, UP + 3.05, -RZ + H], 0, 'teal', 0.44, 3.4);
  name('bal', 'BYTE BAR', [7, UP + 3.05, -RZ + H], 0, 'pink', 0.44, 3.4);
  p.sign('bal_neon', 'cup', [0, UP + 2.95, -RZ + H], 0, 0.7, 'sun');
  name('bal', 'CHILL ZONE', [RX - H, UP + 3.05, 0], -PI / 2, 'violet', 0.4, 2.6);
  name('bal', 'CHILL ZONE', [RX - H, UP + 3.05, -10], -PI / 2, 'teal', 0.4, 2.6);
  name('bal', 'CHILL ZONE', [RX - H, UP + 3.05, 10], -PI / 2, 'pink', 0.4, 2.6);
  name('bal', 'WARP TUNNEL', [-RX + H, UP + 3.05, -10.5], PI / 2, 'teal', 0.36, 2.3);
  name('bal', 'STAFF ONLY', [0, UP + 3.05, RZ - H], PI, 'red', 0.3, 2.2);
  name('bal', 'STAIRS', [-17, UP + 2.9, -RZ + H], 0, 'green', 0.3, 1.6);

  // ---- Byte Bar: a long counter, a menu in lights, stools.
  p.counter('snack', [-2, 10], [-18.7, -18.1], 'n', ['gloss', c('#ff3fa4')], ['gloss', T.white], 1.05, UP);
  p.strip('snack_neon', 'teal', [-2, UP + 0.55, -18.08], [10, UP + 0.55, -18.08], 0.02);
  p.shelf('snack', [-1.6, 9.6], [-19.8, -19.4], [1, 1.6], ['gloss', K.dark], { y: UP, back: 'n', high: 2.2 });
  bottles(p, 'snack', [-1.4, 9.4], -19.6, UP + 1, 3);
  bottles(p, 'snack', [-1.4, 9.4], -19.6, UP + 1.6, 5);
  p.picture('snack', 'signs', SIGNS.menu, [1.4, UP + 3.05, -20 + H], 0, 1.3, 1.3, null);
  p.picture('snack', 'signs', SIGNS.bar, [5, UP + 3.1, -20 + H], 0, 3.2, 0.8, null);
  p.picture('snack', 'signs', SIGNS.menu, [8.6, UP + 3.05, -20 + H], 0, 1.3, 1.3, null);
  p.sign('snack_neon', 'cup', [-7, UP + 1.5, -20 + H], 0, 1.4, 'pink');
  p.sign('snack_neon', 'cherry', [16, UP + 1.5, -20 + H], 0, 1.4, 'red');
  p.sign('snack_neon', 'note', [RX - H, UP + 1.5, -17], -PI / 2, 1.3, 'sun');
  for (const z of [-18.6, -15.4]) p.strip('snack_neon', z < -17 ? 'pink' : 'teal', [-11.7, CEIL1 - 0.05, z], [RX - 0.3, CEIL1 - 0.05, z], 0.022);
  p.lamp([-6, UP + 3.1, -17], 'teal', 14, 9);
  p.lamp([4, UP + 3.1, -16.6], 'pink', 15, 9);
  p.lamp([15, UP + 3.1, -17], 'sun', 14, 9);

  // ---- Stair head: lockers for the staff.
  p.shelf('stairhead', [-20.8, -20.3], [-17.6, -14.4], [0.6, 1.3], ['paint', c('#4a6a8a')], { y: UP, back: 'w', high: 2 });
  p.lights('stairhead', [-16.5], [-16], CEIL1, 'cool', 12);
  p.picture('stairhead', 'signs', SIGNS.exit, [-16.5, UP + 2.8, -20 + H], 0, 0.6, 0.3, null);

  // ---- Chill zone: sofas round low tables, screens on the wall.
  for (const [k, z] of [-11, -6, 0, 9].entries()) {
    p.shape('lounge', 'paint', rounded([27 - H - 0.12, UP + 1.5, z - 0.75], [27 - H, UP + 2.5, z + 0.75], 0.03), T.ink);
    p.lit('lounge', 'screens', put(panel(1.36, 0.86, [k / 4, 0, (k + 1) / 4, 0.25]), [27 - H - 0.125, UP + 2, z], -PI / 2));
  }
  for (const z of [-9, -3, 3]) p.strip('lounge_neon', z ? 'violet' : 'teal', [RX + 0.3, CEIL1 - 0.05, z], [27 - 0.3, CEIL1 - 0.05, z], 0.022);
  p.sign('lounge_neon', 'planet', [24, UP + 1.6, -RZ + H], 0, 1.5, 'violet');
  p.sign('lounge_neon', 'heart', [23, UP + 1.6, RZ - H], PI, 1.3, 'pink');
  p.lamp([24, UP + 3, -9], 'violet', 20, 10);
  p.lamp([24, UP + 3, 0], 'teal', 19, 10);
  p.lamp([23.4, UP + 3, 9], 'pink', 19, 10);

  // ---- Office: the only room with the lights on.
  p.shelf('office', [-6.8, -6.3], [15, 19.6], [0.5, 1.1, 1.7], ['walnut', [1, 1, 1]], { y: UP, back: 'w' });
  cartons(p, 'office', [[-6.55, UP + 0.5, 15.6], [-6.55, UP + 1.1, 18.6], [-6.55, UP + 1.7, 16.8]], 0.36);
  p.picture('office', 'print', PRINT.board, [0, UP + 1.8, 21 - H], PI, 2.2, 1.1, ['walnut', [1, 1, 1]]);
  p.picture('office', 'signs', SIGNS.scores, [7 - H, UP + 1.9, 17.5], -PI / 2, 1.3, 1.3);
  p.lights('office', [-3, 3], [17.5], CEIL1, 'warm', 14);
}

/** Bottles in a row on a bar's shelf, drawn only. */
function bottles(p: Arcade, group: string, x: [number, number], z: number, y: number, seed: number): void {
  const roll = dice(seed * 29 + 3), tints = [T.teal, T.pink, T.sun, T.green, T.red, T.lilac, T.sky, T.orange], body = lathe([[0.001, 0], [0.04, 0], [0.042, 0.02], [0.042, 0.18], [0.016, 0.25], [0.014, 0.33], [0.001, 0.335]], 8);
  for (let v = x[0]; v < x[1]; v += 0.14 + roll() * 0.05) p.shape(group, 'gloss', put(body, [v, y, z + (roll() - 0.5) * 0.06], 0), tints[Math.floor(roll() * 8)]!);
  p.solid([x[0], y, z - 0.15], [x[1], y + 0.36, z + 0.15]);
}

/** Puts the building into a Builder. `material` gives the material for each surface and light. */
export function buildArcade(b: Builder, m: Mall, material: (id: ArcadeLook) => Material): void {
  const tile = (look: string): number => (look in SURFACES ? SURFACES[look as SurfaceId].tile : TILES[look as ExtraLook] ?? 1);
  for (const x of m.boxes) b.slab(x.group, x.min, x.max, material(x.surface), tile(x.surface), x.turn, x.tint);
  for (const w of m.wedges) b.wedge(w.group, w.bottom, w.top, material(w.surface), tile(w.surface), false, w.tint);
  for (const s of m.shapes) {
    const t = s.look in SURFACES ? tile(s.look) : 1;
    b.shape(s.group, material(s.look), t === 1 ? s.g : { ...s.g, uv: s.g.uv.map((v) => v / t) }, s.tint ?? undefined);
  }
  for (const s of m.solids) b.col('Arcade', s.min, s.max);
  for (const s of m.solidWedges) b.colWedge('Arcade', s.bottom, s.top);
  m.lamps.forEach((l, i) => { if (i < 16) b.lamp(`Lamp_${i + 1}`, l.pos, l.color, l.candela, l.range); });
  for (const s of m.spawns.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of m.spawns.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({ ...m.extras, lamps: m.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })) });
}

/** Every look the plan uses, so that only those are made. */
export const looksOf = (m: Mall): ArcadeLook[] => [...new Set([...m.boxes.map((x) => x.surface), ...m.wedges.map((w) => w.surface), ...m.shapes.map((s) => s.look)])];

/** Flat colours, for building the arcade without its scans. */
export function flatMaterials(b: Builder): (id: ArcadeLook) => Material {
  return (id) => b.plain(id, [1, 1, 1], id === 'glass' ? { alpha: 0.18 } : {});
}

export type { Mall, Room } from './mall_shell.ts';
