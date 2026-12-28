/**
 * The Museum of Approved Objects: a small map for quick rounds.
 *
 * North is -Z. A tall hall runs north to south with the Great Teapot in the
 * middle and a staircase up to a balcony at y = 4. Two storeys of galleries
 * flank its north half. The two taller rooms to the south each hold a ramp
 * back up to the galleries, so every room has at least two ways out.
 */
import { INK } from '../palette.ts';
import type { InkName } from '../palette.ts';
import type { Lamp, MapDef, Poster, Spawn } from '../types.ts';
import { GLOW, TRIM, type Hole } from './metro_build.ts';
import { MuseumBuilder } from './museum_build.ts';
import { MUSEUM_PROPS } from './museum_props.ts';

const PI = Math.PI;
/** Upper floor, and the ceilings of the galleries, south rooms and hall. */
const UP = 4;
const GALLERY_TOP = 8;
const SOUTH_TOP = 7;
const HALL_TOP = 9.5;
/** Wall between the garden and the store. */
const STORE = 8.5;

// Openings, shared by the walls and their linings.
const HALL_WEST: Hole[] = [{ a: -11, b: -9 }, { a: -5.5, b: -3.5 }, { a: 3, b: 5 }, { a: 9.5, b: 11.3 }];
const HALL_EAST: Hole[] = HALL_WEST;
const BALCONY_DOOR: Hole = { a: -11, b: -9, lo: UP, hi: UP + 2.5 };
const LOOK_WEST: Hole = { a: -6.5, b: -1.5, lo: UP, hi: UP + 3 };
const LOOK_EAST: Hole = { a: -4.4, b: -1.4, lo: UP, hi: UP + 3 };
const CROSS_WEST: Hole[] = [{ a: -15.6, b: -13.9, lo: UP, hi: UP + 2.5 }, { a: -10, b: -8, lo: 0, hi: 2.5 }];
const CROSS_EAST: Hole[] = [{ a: 8, b: 10, lo: 0, hi: 2.5 }, { a: 13.9, b: 15.6, lo: UP, hi: UP + 2.5 }];
const STORE_DOOR: Hole[] = [{ a: 8, b: 10 }];
const OFFICE_DOOR: Hole[] = [{ a: 11, b: 13, lo: UP, hi: UP + 2.5 }];
const pane = (a: number, b: number, lo: number, hi: number): Hole => ({ a, b, lo, hi, glass: true });
const WEST_PANES = [pane(-9.6, -7.6, 5.5, 7.3), pane(-5.6, -3.6, 5.5, 7.3), pane(8, 10.5, 3.4, 5.8)];
const EAST_PANES = [pane(-10, -8, 5.5, 7.3), pane(-3.9, -1.9, 5.5, 7.3), pane(2.6, 5.6, 5, 6.6)];
const SOUTH_PANES = [pane(-12.2, -9.2, 3.4, 5.8), pane(-2.6, 2.6, 4.2, 7.6)];
const NORTH_PANES = [pane(-13, -9.5, 5.5, 7.3), pane(-2.2, 2.2, 5.4, 8), pane(9.5, 13, 5.5, 7.3)];

function shell(b: MuseumBuilder): void {
  b.box(-16.5, 16.5, -1, 0, -12.5, 12.5, 'paper');
  b.wall('z', -16.25, -12.5, 12.5, 0, GALLERY_TOP, 'cream', WEST_PANES, 0.5);
  b.wall('z', 16.25, -12.5, 12.5, 0, GALLERY_TOP, 'cream', EAST_PANES, 0.5);
  b.wall('x', -12.25, -16, 16, 0, HALL_TOP, 'cream', NORTH_PANES, 0.5);
  b.wall('x', 12.25, -16, 16, 0, HALL_TOP, 'cream', SOUTH_PANES, 0.5);

  // Upper floors and the balcony over the north end of the hall.
  b.box(-16, -5.86, UP - 0.3, UP, -12, 0, 'paper');
  b.box(5.86, 16, UP - 0.3, UP, -12, 0, 'paper');
  b.box(-5.86, 5.86, UP - 0.3, UP, -12, -8, 'paper');

  // Walls either side of the hall, lower and upper halves.
  b.wall('z', -6, -12, 12, 0, UP - 0.3, 'cream', HALL_WEST);
  b.wall('z', 6, -12, 12, 0, UP - 0.3, 'cream', HALL_EAST);
  b.wall('z', -6, 0, 12, UP - 0.3, UP, 'cream');
  b.wall('z', 6, 0, 12, UP - 0.3, UP, 'cream');
  b.wall('z', -6, -12, 12, UP, HALL_TOP, 'cream', [BALCONY_DOOR, LOOK_WEST]);
  b.wall('z', 6, -12, 12, UP, HALL_TOP, 'cream', [BALCONY_DOOR, LOOK_EAST]);
  // Cross walls.
  b.wall('x', 0, -16, -6.15, 0, GALLERY_TOP, 'cream', CROSS_WEST);
  b.wall('x', 0, 6.15, 16, 0, GALLERY_TOP, 'cream', CROSS_EAST);
  b.wall('x', STORE, 6.15, 16, 0, SOUTH_TOP, 'cream', STORE_DOOR);
  b.wall('x', -5.5, 6.15, 16, UP, GALLERY_TOP, 'cream', OFFICE_DOOR);

  for (const h of HALL_WEST) for (const x of [-6, 6]) b.surround('z', x, h, 0, 'darkRed');
  for (const x of [-6, 6]) b.surround('z', x, BALCONY_DOOR, UP, 'darkRed');
  b.surround('z', -6, LOOK_WEST, UP, 'mustard');
  b.surround('z', 6, LOOK_EAST, UP, 'mustard');
  for (const h of [...CROSS_WEST, ...CROSS_EAST]) b.surround('x', 0, h, 0, 'darkBrown');
  for (const h of STORE_DOOR) b.surround('x', STORE, h, 0, 'darkBrown');
  for (const h of OFFICE_DOOR) b.surround('x', -5.5, h, UP, 'darkBrown');
}

/** Paints the four walls of a room. The faces are 0.15 inside the partitions. */
function paint(
  b: MuseumBuilder, [x0, x1, z0, z1]: [number, number, number, number], y0: number, y1: number,
  ink: InkName, dado: InkName, holes: { n?: Hole[]; s?: Hole[]; w?: Hole[]; e?: Hole[] },
): void {
  b.dress('x', z0, 1, x0, x1, y0, y1, ink, dado, holes.n);
  b.dress('x', z1, -1, x0, x1, y0, y1, ink, dado, holes.s);
  b.dress('z', x0, 1, z0, z1, y0, y1, ink, dado, holes.w);
  b.dress('z', x1, -1, z0, z1, y0, y1, ink, dado, holes.e);
}

function decorate(b: MuseumBuilder): void {
  const low = UP - 0.3;
  paint(b, [-16, -6.15, -12, -0.15], 0, low, 'red', 'darkRed', { s: CROSS_WEST, e: HALL_WEST });
  paint(b, [-16, -6.15, 0.15, 12], 0, SOUTH_TOP, 'mustard', 'brown', { n: CROSS_WEST, s: SOUTH_PANES, w: WEST_PANES, e: HALL_WEST });
  paint(b, [6.15, 16, -12, -0.15], 0, low, 'steel', 'navy', { s: CROSS_EAST, w: HALL_EAST });
  paint(b, [6.15, 16, 0.15, STORE - 0.15], 0, SOUTH_TOP, 'sky', 'green', { n: CROSS_EAST, s: STORE_DOOR, w: HALL_EAST, e: EAST_PANES });
  paint(b, [6.15, 16, STORE + 0.15, 12], 0, SOUTH_TOP, 'grey', 'charcoal', { n: STORE_DOOR, w: HALL_EAST });
  paint(b, [-16, -6.15, -12, -0.15], UP, GALLERY_TOP, 'teal', 'navy', { n: NORTH_PANES, s: CROSS_WEST, w: WEST_PANES, e: [BALCONY_DOOR, LOOK_WEST] });
  paint(b, [6.15, 16, -12, -5.65], UP, GALLERY_TOP, 'olive', 'darkBrown', { n: NORTH_PANES, s: OFFICE_DOOR, w: [BALCONY_DOOR], e: EAST_PANES });
  paint(b, [6.15, 16, -5.35, -0.15], UP, GALLERY_TOP, 'orange', 'darkRed', { n: OFFICE_DOOR, s: CROSS_EAST, w: [LOOK_EAST], e: EAST_PANES });

  // The hall keeps its cream walls over a red dado.
  for (const s of [-1, 1] as const) {
    b.dress('z', s * 5.85, s < 0 ? 1 : -1, -12, 12, 0, low, 'cream', 'darkRed', HALL_WEST);
    b.dress('z', s * 5.85, s < 0 ? 1 : -1, -12, -8, UP, HALL_TOP, 'cream', 'darkRed', [BALCONY_DOOR]);
    // Frieze of approval ticks, or possibly upside-down lamps.
    b.box(Math.min(s * 5.85, s * 5.78), Math.max(s * 5.85, s * 5.78), 7.7, 8.2, -12, 12, 'darkRed', TRIM);
    for (let z = -7; z <= 11; z += 2) {
      b.box(Math.min(s * 5.78, s * 5.74), Math.max(s * 5.78, s * 5.74), 7.82, 8.08, z - 0.35, z + 0.35, 'mustard', TRIM);
    }
  }

  // Floors.
  for (let i = 0; i < 6; i++) for (let j = 0; j < 12; j++) {
    if ((i + j) % 2) b.box(Math.max(-5.85, -6 + i * 2), Math.min(5.85, -4 + i * 2), 0, 0.01, -12 + j * 2, -10 + j * 2, 'teal', TRIM);
  }
  const lay = (x0: number, x1: number, y: number, z0: number, z1: number, ink: InkName, lift = 0.01) => b.box(x0, x1, y, y + lift, z0, z1, ink, TRIM);
  lay(-16, -6.15, 0, -12, -0.15, 'tan');
  lay(-13.4, -7.4, 0, -9.4, -3.6, 'darkRed', 0.02);
  lay(-13.1, -7.7, 0, -9.1, -3.9, 'orange', 0.025);
  lay(-16, -6.15, 0, 0.15, 12, 'brown');
  for (let z = 0.9; z < 12; z += 0.9) lay(-16, -6.15, 0, z - 0.02, z + 0.02, 'darkBrown', 0.015);
  lay(-13.2, -7.6, 0, 7.2, 11.2, 'teal', 0.02);
  lay(-12.9, -7.9, 0, 7.5, 10.9, 'cream', 0.025);
  lay(6.15, 16, 0, -12, -0.15, 'grey');
  for (const z of [-11, -0.9]) lay(6.6, 15.6, 0, z - 0.1, z + 0.1, 'mustard', 0.02);
  for (const x of [6.7, 15.5]) lay(x - 0.1, x + 0.1, 0, -11, -0.9, 'mustard', 0.02);
  lay(6.15, 16, 0, 0.15, STORE - 0.15, 'olive');
  lay(8.1, 9.9, 0, 0.15, STORE - 0.15, 'tan', 0.02);
  lay(6.15, 8.1, 0, 3.1, 4.9, 'tan', 0.02);
  lay(6.15, 16, 0, STORE + 0.15, 12, 'steel');
  lay(-16, -6.15, UP, -12, -0.15, 'navy');
  for (const x of [-14.5, -8]) lay(x - 0.15, x + 0.15, UP, -11.5, -0.6, 'mustard', 0.02);
  lay(6.15, 16, UP, -12, -5.65, 'tan');
  lay(8.4, 13.6, UP, -11, -7, 'darkRed', 0.02);
  lay(6.15, 16, UP, -5.35, -0.15, 'paper');
  lay(7, 15.2, UP, -3.4, -2.2, 'red', 0.02);
}

function hall(b: MuseumBuilder): void {
  const gold = { surface: 'metal' } as const;
  // Grand staircase with a carpet, and the balcony edge.
  b.stairsZ(-1.6, 1.6, -2, -8, 0, UP, 'cream', 'red', [{ x: -1.54, ink: 'teal' }, { x: 1.54, ink: 'teal' }]);
  for (const s of [-1, 1]) {
    b.box(s * 1.54 - 0.2, s * 1.54 + 0.2, 0, 1.25, -2.05, -1.65, 'darkRed');
    b.add('sphere', [0.42, 0.42, 0.42], [s * 1.54, 1.46, -1.85], 'cream', { ...GLOW, seg: 12 });
    b.rail('x', -8.06, Math.min(s * 1.6, s * 5.85), Math.max(s * 1.6, s * 5.85), UP);
    b.column(s * 4.6, -8.5, 0, UP - 0.3, 'red');
    b.column(s * 4.3, 0.6, 0, HALL_TOP, 'red');
    b.column(s * 4.3, 6.2, 0, HALL_TOP, 'red');
    b.box(Math.min(s * 1.6, s * 5.85), Math.max(s * 1.6, s * 5.85), UP - 0.32, UP + 0.02, -8, -7.95, 'darkRed', TRIM);
  }
  b.rail('z', -6, LOOK_WEST.a, LOOK_WEST.b, UP);
  b.rail('z', 6, LOOK_EAST.a, LOOK_EAST.b, UP);

  // The Great Teapot. It has never been filled, because nobody can agree on the milk.
  const z = 3.4;
  b.post(0, z, 0, 0.3, 4.2, 'charcoal', { seg: 16 });
  b.post(0, z, 0.3, 1.1, 2.7, 'cream', { seg: 16 });
  b.post(0, z, 1.1, 1.22, 2.85, 'mustard', { seg: 16, ...gold });
  b.post(0, z, 1.22, 1.4, 1.3, 'mustard', { seg: 14, ...gold });
  b.add('sphere', [2.5, 2, 2.3], [0, 2.3, z], 'mustard', { seg: 16, ...gold });
  b.post(0, z, 3.1, 3.3, 1.2, 'mustard', { seg: 14, ...gold });
  b.add('sphere', [1.1, 0.5, 1.1], [0, 3.3, z], 'red', { seg: 14 });
  b.add('sphere', [0.34, 0.34, 0.34], [0, 3.66, z], 'mustard', { seg: 10, ...gold });
  b.add('cylinder', [0.42, 1.3, 0.42], [1.5, 2.55, z], 'mustard', { rot: [0, 0, -0.85], ...gold });
  b.add('cone', [0.5, 0.5, 0.5], [2.02, 3.02, z], 'mustard', { rot: [0, 0, 2.3], ...gold });
  b.add('torus', [1.5, 0.26, 1.2], [-1.3, 2.4, z], 'mustard', { rot: [PI / 2, 0, 0], seg: 14, ...gold });
  b.box(-0.55, 0.55, 0.5, 0.9, z + 1.32, z + 1.38, 'charcoal', TRIM);
  b.box(-0.55, 0.55, 0.5, 0.9, z - 1.38, z - 1.32, 'charcoal', TRIM);

  // Front doors: open to the public whenever the public is approved.
  b.box(-2.2, 2.2, 0, 3.1, 11.9, 12, 'brown', TRIM);
  b.box(-2.4, 2.4, 3.1, 3.35, 11.8, 12, 'mustard', { ...TRIM, surface: 'metal' });
  for (const x of [-1.1, 1.1]) {
    b.box(x - 0.95, x + 0.95, 0.15, 1.2, 11.86, 11.9, 'darkRed', TRIM);
    b.box(x - 0.95, x + 0.95, 1.4, 2.9, 11.86, 11.9, 'darkRed', TRIM);
    b.add('sphere', [0.14, 0.14, 0.14], [x > 0 ? 0.25 : -0.25, 1.3, 11.84], 'mustard', { ...TRIM, surface: 'metal' });
  }
  // Ticket desk (east) and gift shop (west).
  for (const [s, ink] of [[1, 'navy'], [-1, 'orange']] as const) {
    b.box(Math.min(s * 5.1, s * 5.85), Math.max(s * 5.1, s * 5.85), 0, 0.95, 6.9, 9.1, ink);
    b.box(Math.min(s * 5.02, s * 5.85), Math.max(s * 5.02, s * 5.85), 0.95, 1.02, 6.82, 9.18, 'cream');
  }
  b.rope('z', 2.9, 6.9, 8.5);
  b.rope('z', -2.9, 6.9, 8.5);
  b.clock(0, 8.75, -11.98, 0, 1.1);
}

function galleries(b: MuseumBuilder): void {
  // Hall of Seating: the ascent of the chair, from stool to bench.
  b.box(-15.96, -14.4, 0, 0.3, -11.6, -0.9, 'cream');
  b.box(-14.42, -14.38, 0.2, 0.26, -11.6, -0.9, 'mustard', { ...TRIM, surface: 'metal' });
  b.plinth(-10.4, -6.5, 1.8, 1.8, 0, 0.45, '+x', 'mustard');
  for (const [dx, dz] of [[-0.8, -0.8], [-0.8, 0.8], [0.8, -0.8], [0.8, 0.8]] as const) b.post(-10.4 + dx, -6.5 + dz, 0.45, 2.7, 0.08, 'mustard', { surface: 'metal', seg: 6 });
  b.box(-11.35, -9.45, 2.7, 2.85, -7.45, -5.55, 'darkRed');
  b.box(-10.7, -10.1, 2.66, 2.7, -6.8, -6.2, 'cream', GLOW);

  // The Approved Home: ramp up to the galleries, kitchen, sitting room.
  b.box(-16, -13.5, 0, UP, 0.15, 1, 'brown');
  b.stairsZ(-16, -13.5, 6.5, 1, 0, UP, 'brown', 'darkRed', [{ x: -13.56, ink: 'cream' }]);
  b.box(-13.62, -13.5, UP, UP + 0.95, 0.15, 1, 'cream');
  b.box(-13.67, -13.45, UP + 0.95, UP + 1.03, 0.15, 1, 'mustard', { surface: 'metal' });

  // Hall of Useful Things: the First Stamp, still warm.
  b.box(15.96 - 1.56, 15.96, 0, 0.3, -11.6, -0.9, 'mustard');
  b.box(9.7, 12.1, 0, 0.35, -7.3, -5.7, 'charcoal');
  b.box(10.1, 11.7, 0.35, 0.95, -7, -6, 'navy');
  b.box(10.35, 11.45, 0.95, 0.98, -6.85, -6.15, 'cream', TRIM);
  for (const x of [9.95, 11.85]) b.box(x - 0.12, x + 0.12, 0.35, 3, -6.65, -6.35, 'steel', { surface: 'metal' });
  b.box(9.7, 12.1, 3, 3.3, -6.9, -6.1, 'navy');
  b.post(10.9, -6.5, 2, 3, 0.3, 'steel', { surface: 'metal' });
  b.post(10.9, -6.5, 1.75, 2, 1, 'red', { seg: 14 });
  b.add('torus', [0.8, 0.1, 0.8], [12.05, 2.2, -6.5], 'red', { solid: false, rot: [0, 0, PI / 2], seg: 14 });

  // Garden hall: an indoor hill, approved for looking at.
  b.box(13.5, 16, 0, UP, 0.15, 1, 'green');
  b.stairsZ(13.5, 16, 6.5, 1, 0, UP, 'green', 'olive', [{ x: 13.56, ink: 'brown' }]);
  b.box(13.5, 13.62, UP, UP + 0.95, 0.15, 1, 'brown');
  b.box(13.45, 13.67, UP + 0.95, UP + 1.03, 0.15, 1, 'mustard', { surface: 'metal' });
  for (const [z0, z1] of [[1.1, 3.1], [4.9, 7.1]] as const) {
    b.box(10.6, 12.6, 0, 0.35, z0, z1, 'tan');
    b.box(10.72, 12.48, 0.35, 0.37, z0 + 0.12, z1 - 0.12, 'darkBrown', TRIM);
  }
  // A tree, with papers in order.
  b.post(7, 7.4, 0, 3, 0.36, 'brown', { seg: 8 });
  for (const [x, y, z, d] of [[7, 3.6, 7.3, 2], [7.7, 3.2, 6.8, 1.3], [6.9, 4.5, 7.4, 1.3]] as const) b.add('sphere', [d, d * 0.8, d], [Math.max(x, 6.2 + d / 2), y, Math.min(z, 8.3 - d / 2)], 'green', { solid: false, seg: 8 });
  // Painted hills on the far walls.
  for (const [x, w, h] of [[8, 3.4, 1.6], [11.5, 5, 2.4]] as const) b.add('sphere', [w, h, 0.04], [x, 3.4, STORE - 0.19], 'green', { ...TRIM, seg: 16 });

  // Store of Regrets: shelving along the south wall.
  for (const x of [8, 11, 14]) {
    for (const y of [1.15, 2.1]) b.box(x - 1.2, x + 1.2, y, y + 0.08, 11.1, 11.96, 'brown');
    for (const e of [-1.2, 1.12]) b.box(x + e, x + e + 0.08, 0, 2.18, 11.1, 11.96, 'darkBrown');
  }

  // Gallery of Loud Objects.
  b.box(-11.7, -10.5, UP, UP + 0.75, -8.6, -3.4, 'cream');
  b.box(-11.75, -10.45, UP + 0.6, UP + 0.68, -8.65, -3.35, 'mustard', { ...TRIM, surface: 'metal' });
  b.plinth(-13, -11.4, 0.9, 0.9, UP, 0.5, '+z');
  b.plinth(-10.6, -11.4, 0.9, 0.9, UP, 0.5, '+z');
  b.plinth(-15.4, -4.6, 0.9, 0.9, UP, 0.5, '+x');

  // Portrait gallery.
  b.plinth(7.6, -4.8, 0.7, 0.7, UP, 0.8, '+z');
  b.plinth(14.9, -4.8, 0.7, 0.7, UP, 0.8, '+z');
}

function paintings(b: MuseumBuilder): void {
  // Portraits of the founders.
  b.painting(9.6, UP + 2.1, -5.33, 0, 1.3, 1.7, 'chair', 'cream');
  b.painting(14.2, UP + 2.1, -5.33, 0, 1.1, 1.5, 'lamp', 'navy');
  b.painting(8, UP + 2.1, -0.17, PI, 1.3, 1.7, 'turnip', 'mustard');
  b.painting(10.2, UP + 2.1, -0.17, PI, 1.3, 1.7, 'teapot', 'cream');
  b.painting(12.4, UP + 2.1, -0.17, PI, 1.3, 1.7, 'nothing', 'charcoal');
  // Hall, high up beyond the reach of critics.
  b.painting(-5.82, 5.9, 3.4, PI / 2, 2.4, 2.4, 'chair', 'sky');
  b.painting(5.82, 5.9, 3.4, -PI / 2, 2.4, 2.4, 'turnip', 'paper');
  // The Approved Home.
  b.painting(-6.18, 2.3, 7.2, -PI / 2, 1.2, 1, 'lamp', 'teal');
}

function roof(b: MuseumBuilder): void {
  b.box(-16.5, -6.15, GALLERY_TOP, GALLERY_TOP + 0.3, -12.5, 0.15, 'paper');
  b.box(6.15, 16.5, GALLERY_TOP, GALLERY_TOP + 0.3, -12.5, 0.15, 'paper');
  b.box(-16.5, -6.15, SOUTH_TOP, SOUTH_TOP + 0.3, 0.15, 12.5, 'cream');
  b.box(6.15, 16.5, SOUTH_TOP, SOUTH_TOP + 0.3, 0.15, 12.5, 'cream');
  // Skylight over the hall.
  b.box(-6.15, 6.15, HALL_TOP, HALL_TOP + 0.3, -12.5, -9, 'paper');
  b.box(-6.15, 6.15, HALL_TOP, HALL_TOP + 0.3, 9, 12.5, 'paper');
  b.box(-6.15, -4, HALL_TOP, HALL_TOP + 0.3, -9, 9, 'paper');
  b.box(4, 6.15, HALL_TOP, HALL_TOP + 0.3, -9, 9, 'paper');
  b.box(-4, 4, HALL_TOP + 0.1, HALL_TOP + 0.16, -9, 9, 'sky', { solid: false, shadow: false, surface: 'glass' });
  for (const z of [-6, -3, 0, 3, 6]) b.box(-4, 4, HALL_TOP, HALL_TOP + 0.28, z - 0.1, z + 0.1, 'navy', { solid: false });
  b.box(-0.1, 0.1, HALL_TOP + 0.01, HALL_TOP + 0.27, -9, 9, 'navy', { solid: false });

  // What the windows look out on: a street of identical, contented blocks.
  b.box(-70, 70, -1.6, -0.6, -70, 70, 'olive', TRIM);
  for (const [x, z, w, h, ink] of [
    [-38, -20, 9, 16, 'tan'], [-40, 2, 10, 12, 'darkRed'], [-36, 20, 8, 18, 'teal'], [38, -14, 9, 17, 'orange'], [40, 6, 10, 13, 'teal'],
    [-14, -40, 11, 15, 'teal'], [2, -44, 9, 19, 'darkRed'], [16, -40, 10, 14, 'tan'], [-12, 42, 10, 17, 'orange'], [4, 44, 9, 21, 'tan'],
  ] as const) b.box(x - w / 2, x + w / 2, -0.6, h, z - w / 2, z + w / 2, ink, TRIM);
}

function lighting(b: MuseumBuilder): Lamp[] {
  const lamps: Lamp[] = [];
  const WARM = '#ffd9a0', COOL = '#d8efe6', RED = '#ffb08a';
  const hang = (x: number, y: number, z: number, top: number, size: number, shade: InkName, color: string, intensity: number, range: number) => {
    b.pendant(x, y, z, top, size, shade);
    lamps.push({ pos: [x, y - size * 0.7, z], color, intensity, range });
  };
  // Hall and balcony.
  hang(0, 7, 8, HALL_TOP, 0.9, 'red', WARM, 24, 16);
  hang(0, 7, -2.5, HALL_TOP, 0.9, 'red', WARM, 24, 16);
  hang(0, 3.35, -10.2, UP - 0.3, 0.4, 'mustard', WARM, 9, 10);
  // Ground floor.
  hang(-12.6, 3.3, -9, UP - 0.3, 0.45, 'mustard', WARM, 11, 11);
  hang(-9, 3.3, -2.6, UP - 0.3, 0.45, 'mustard', WARM, 11, 11);
  hang(8, 3.3, -9.4, UP - 0.3, 0.45, 'orange', COOL, 11, 11);
  hang(13, 3.3, -3, UP - 0.3, 0.45, 'orange', COOL, 11, 11);
  hang(-10.4, 4, 9.2, SOUTH_TOP, 0.8, 'red', WARM, 18, 13);
  hang(-10.4, 4, 3, SOUTH_TOP, 0.6, 'teal', WARM, 14, 12);
  hang(9, 4.6, 3.8, SOUTH_TOP, 0.8, 'mustard', COOL, 18, 13);
  hang(11, 3.4, 10, SOUTH_TOP, 0.5, 'charcoal', RED, 12, 11);
  // Upper floor.
  hang(-9, 6.8, -9, GALLERY_TOP, 0.6, 'red', WARM, 14, 12);
  hang(-13, 6.8, -3, GALLERY_TOP, 0.6, 'red', WARM, 14, 12);
  hang(11, 6.8, -8.8, GALLERY_TOP, 0.6, 'green', WARM, 15, 12);
  hang(11, 6.8, -2.8, GALLERY_TOP, 0.6, 'red', WARM, 15, 12);
  return lamps;
}

const builder = new MuseumBuilder();
shell(builder);
decorate(builder);
hall(builder);
galleries(builder);
paintings(builder);
roof(builder);
const lamps = lighting(builder);

const poster = (x: number, y: number, z: number, yaw: number, art: number, height = 1.8): Poster => ({
  pos: [x, y, z], yaw, width: height * 0.7, height, art,
});

const posters: Poster[] = [
  // Hall: either side of the doors, under the balcony, on the back of the stairs.
  poster(-4, 2.4, 11.94, PI, 4, 2.2), poster(4, 2.4, 11.94, PI, 1, 2.2),
  poster(-5.78, 2.3, 2, PI / 2, 8), poster(5.78, 2.3, 2, -PI / 2, 5),
  poster(0, 2.1, -8.06, PI, 0), poster(-3.6, 2.35, -11.94, 0, 2), poster(3.6, 2.35, -11.94, 0, 7),
  poster(-4, UP + 2.4, -11.94, 0, 9, 2.2), poster(4, UP + 2.4, -11.94, 0, 4, 2.2),
  // Hall of Seating.
  poster(-15.92, 2.4, -7, PI / 2, 0), poster(-15.92, 2.4, -4, PI / 2, 3), poster(-12.6, 2.35, -0.22, PI, 4),
  // The Approved Home.
  poster(-13.6, 2.6, 11.94, PI, 5), poster(-6.22, 2.4, 1.8, -PI / 2, 9),
  // Hall of Useful Things.
  poster(15.92, 2.4, -8, -PI / 2, 2), poster(15.92, 2.4, -3.4, -PI / 2, 9), poster(12.5, 2.35, -11.94, 0, 8),
  // Garden and store.
  poster(12, 2.4, 0.22, 0, 7), poster(6.22, 2.3, 1.7, PI / 2, 6), poster(15.92, 3.2, 10.3, -PI / 2, 2, 2),
  // Gallery of Loud Objects and the curator's office.
  poster(-15.92, UP + 2.2, -2, PI / 2, 8), poster(-10.5, UP + 2.2, -0.22, PI, 1),
  poster(8.8, UP + 2.2, -5.72, PI, 0), poster(6.22, UP + 2.2, -7.2, PI / 2, 3),
];

const spawn = (x: number, y: number, z: number, yawDegrees: number): Spawn => ({ pos: [x, y, z], yaw: (yawDegrees * PI) / 180 });

export const museum: MapDef = {
  id: 'museum',
  name: 'Museum of Approved Objects',
  tagline: 'Please do not touch. It may touch back.',
  description:
    'A small museum of officially permitted furniture, on two floors around the Great Teapot. Short corridors, quick rounds and nowhere respectable to hide.',
  suggestedPlayers: [2, 8],
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.paper, fogNear: 40, fogFar: 130,
    sunColor: '#ffe9bd', sunIntensity: 2.3, sunDir: [0.3, 1, 0.25],
    ambientSky: INK.cream, ambientGround: INK.tan, ambientIntensity: 1.15,
  },
  bounds: { min: [-17, -2, -13], max: [17, 11, 13] },
  killY: -6,
  pieces: builder.pieces,
  props: MUSEUM_PROPS,
  posters,
  lamps,
  spawns: {
    props: [
      spawn(-12.6, 0, -5, 270), spawn(-7.4, 0, -8, 90), spawn(-8, 0, 6.2, 90), spawn(-13.6, 0, 8.6, 270),
      spawn(8, 0, -8, 270), spawn(13.3, 0, -4.4, 90), spawn(9, 0, 2, 180), spawn(12.9, 0, 7.7, 90),
      spawn(12.4, 0, 9.8, 90), spawn(-3.4, 0, -10, 270), spawn(3.4, 0, -10, 90), spawn(-13, UP, -6, 270),
      spawn(-8.6, UP, -7.5, 90), spawn(8, UP, -7.6, 270), spawn(12, UP, -3, 90), spawn(0, UP, -10, 180),
    ],
    hunters: [8.6, 10.2].flatMap((z) => [-2.1, -0.7, 0.7, 2.1].map((x) => spawn(x, 0, z, 0))),
  },
};
