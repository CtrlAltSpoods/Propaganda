/**
 * The Model Home: a small furniture showroom for quick rounds.
 *
 * North is -Z. A double-height sales floor fills the middle. Along the north
 * side are three room sets, with a café, a bedroom and the returns office on
 * the floor above; the warehouse is to the east. A staircase in the west and a
 * loading ramp in the east join the floors, so every room is part of a loop.
 */
import { Builder, GLOW, TRIM } from './metro_build.ts';
import { SHOWROOM_PROPS, UP } from './showroom_props.ts';
import { INK, type InkName } from '../palette.ts';
import type { Lamp, MapDef, Poster, Spawn } from '../types.ts';

const PI = Math.PI;
const TOP = 7;
/** Underside of the upper floor. */
const LOW = UP - 0.25;

function shell(b: Builder): void {
  b.box(-14.4, 14.4, -0.4, 0, -11.4, 11.4, 'tan');
  b.box(-14, 14, LOW, UP, -11, -3.5, 'paper');

  b.wall('z', -14.2, -11.4, 11.4, 0, TOP, 'cream', [], 0.4);
  b.wall('z', 14.2, -11.4, 11.4, 0, TOP, 'cream', [], 0.4);
  b.wall('x', -11.2, -14, 14, 0, TOP, 'cream', [], 0.4);
  // Shop front. The doors are locked for the duration of the sale.
  b.wall('x', 11.2, -14, 14, 0, TOP, 'cream', [
    { a: -6.8, b: -2, lo: 0.6, hi: 3.2, glass: true }, { a: -1.6, b: 1.6, lo: 0, hi: 3.2, glass: true },
    { a: 2, b: 7, lo: 0.6, hi: 3.2, glass: true },
  ], 0.4);
  for (const x of [-1.6, 0, 1.6]) b.box(x - 0.08, x + 0.08, 0, 3.2, 11.02, 11.38, 'darkRed');
  b.box(-1.6, 1.6, 1, 1.12, 10.98, 11.04, 'mustard', { ...TRIM, surface: 'metal' });

  // Ground-floor partitions, linking the room sets at the back and the front.
  b.wall('z', -5, -11, -3.5, 0, LOW, 'teal', [{ a: -10.1, b: -8.5 }]);
  b.wall('z', 4.5, -11, -3.5, 0, LOW, 'orange', [{ a: -6.5, b: -4.9 }]);
  b.wall('x', -3.5, 4.35, 8, 0, LOW, 'orange', [{ a: 5.3, b: 6.9 }]);
  b.wall('x', -3.5, 8, 12, 0, LOW, 'orange', [{ a: 9.4, b: 11 }]);
  // Upper partitions stop short of the balcony.
  b.wall('z', -3, -11, -5.5, UP, TOP, 'mustard', [{ a: -10.2, b: -8.6 }]);
  b.wall('z', 5, -11, -5.5, UP, TOP, 'navy', [{ a: -10.2, b: -8.6 }]);
  // Between the sales floor and the warehouse.
  b.wall('z', 8, -3.35, 11, 0, TOP, 'mustard', [
    { a: -2.9, b: -1.3 }, { a: 7.2, b: 8.8 }, { a: 1.5, b: 6, lo: 4, hi: 5.8, glass: true },
  ]);

  // Balcony rails, and posts to carry the floor.
  b.rail('x', -3.56, -12, 12, UP);
  for (const x of [-8.5, 0.6]) b.post(x, -3.7, 0, LOW, 0.3, 'darkRed', { seg: 8 });
  b.box(-12, 8, LOW - 0.02, UP + 0.02, -3.5, -3.44, 'red', TRIM);

  // Roof with a long skylight over the sales floor.
  b.box(-14.4, 14.4, TOP, TOP + 0.3, -11.4, -2.5, 'darkRed');
  b.box(-14.4, 14.4, TOP, TOP + 0.3, 7.5, 11.4, 'darkRed');
  b.box(-14.4, -9, TOP, TOP + 0.3, -2.5, 7.5, 'darkRed');
  b.box(5, 14.4, TOP, TOP + 0.3, -2.5, 7.5, 'darkRed');
  b.box(-9, 5, TOP + 0.1, TOP + 0.16, -2.5, 7.5, 'sky', { solid: false, shadow: false, surface: 'glass' });
  for (const x of [-5.5, -2, 1.5]) b.box(x - 0.08, x + 0.08, TOP, TOP + 0.3, -2.5, 7.5, 'navy', { solid: false });
}

/** Stairs or a ramp up to the north, with a handrail on one side. */
function rise(b: Builder, x0: number, x1: number, zLow: number, zHigh: number, ink: InkName, stripe: InkName, railX: number): void {
  const run = zLow - zHigh, mid = (x0 + x1) / 2, z = (zLow + zHigh) / 2;
  const tilt = Math.atan2(UP, run), length = Math.hypot(run, UP);
  b.add('wedge', [x1 - x0, UP, run], [mid, UP / 2, z], ink, { rot: [0, PI, 0] });
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    b.add('box', [x1 - x0 - 0.5, 0.03, (length / steps) * 0.5], [mid, UP * t, zLow - run * t], stripe, { ...TRIM, rot: [tilt, 0, 0] });
  }
  // A little short, so the tilted ends stay clear of both floors.
  b.add('box', [0.12, 0.9, length - 0.5], [railX, UP / 2 + 0.5, z], 'teal', { rot: [tilt, 0, 0] });
  b.add('box', [0.22, 0.08, length - 0.3], [railX, UP / 2 + 1.03, z], 'mustard', { rot: [tilt, 0, 0], surface: 'metal' });
  b.box(railX - 0.13, railX + 0.13, UP, UP + 1.12, zHigh - 0.2, zHigh + 0.06, 'darkRed');
}

function floors(b: Builder): void {
  const lay = (x0: number, x1: number, z0: number, z1: number, y: number, ink: InkName) => b.box(x0, x1, y, y + 0.012, z0, z1, ink, TRIM);
  // Room sets.
  lay(-14, -5.15, -11, -3.5, 0, 'brown');
  lay(-11.6, -7.4, -9.6, -5.6, 0.012, 'darkRed');
  lay(-11.3, -7.7, -9.3, -5.9, 0.024, 'mustard');
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) {
    if ((i + j) % 2) lay(-4.85 + i * 1.02, -3.83 + i * 1.02, -11 + j * 1.07, -9.93 + j * 1.07, 0, 'charcoal');
  }
  lay(4.65, 14, -11, -3.65, 0, 'sky');
  lay(-14, -8.1, 4.6, 11, 0, 'green');
  lay(8.15, 14, -3.35, 11, 0, 'grey');
  // Upstairs.
  lay(-14, -3.15, -11, -5.5, UP, 'red');
  lay(-2.85, 4.85, -11, -5.5, UP, 'teal');
  lay(5.15, 14, -11, -5.5, UP, 'olive');
  // The Approved Route: arrows round the sales floor. Shortcuts are noted.
  const arrow = (x: number, z: number, yaw: number) => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const side of [-1, 1]) {
      const right = side * 0.24, back = 0.24;
      b.add('box', [0.2, 0.015, 0.85], [x + right * c + back * s, 0.0085, z - right * s + back * c], 'red', { ...TRIM, rot: [0, yaw + side * (PI / 4), 0] });
    }
  };
  for (const [x, z, turn] of [
    [0.9, 7.6, 0], [1.4, 4.4, 0], [1.4, 0.8, 0], [0.4, -1.9, 90], [-3, -2.2, 90], [-6, -2.4, 90], [-10.4, 0.9, 180], [-10.6, 3.6, 270],
    [-5, 7.6, 270], [5, -2.4, 270],
  ] as const) arrow(x, z, (turn * PI) / 180);
}

/** The pride of the showroom: a chair nobody is important enough to sit on. */
function greatChair(b: Builder): void {
  const x = -2, z = 2.4, base = 0.3, seat = 2.6;
  b.post(x, z, 0, base / 2, 5, 'navy', { seg: 20 });
  b.post(x, z, base / 2, base, 4.4, 'darkRed', { seg: 20 });
  b.post(x, z, base, base + 0.012, 3.9, 'mustard', { ...TRIM, seg: 20 });
  for (const sx of [-1, 1]) {
    b.box(x + sx - 0.14, x + sx + 0.14, base, seat, z + 0.86, z + 1.14, 'brown');
    b.box(x + sx - 0.14, x + sx + 0.14, base, 5.3, z - 1.14, z - 0.86, 'brown');
  }
  b.box(x - 1.2, x + 1.2, seat, seat + 0.2, z - 1.2, z + 1.2, 'brown');
  b.box(x - 1.05, x + 1.05, seat + 0.2, seat + 0.4, z - 0.8, z + 1.1, 'red');
  b.box(x - 1.2, x + 1.2, 4.7, 5.35, z - 1.12, z - 0.88, 'brown');
  b.box(x - 0.9, x + 0.9, 3.7, 3.95, z - 1.08, z - 0.92, 'brown');
  for (const dx of [-0.5, 0, 0.5]) b.box(x + dx - 0.12, x + dx + 0.12, 3.95, 4.7, z - 1.05, z - 0.95, 'tan');
  // Price tag, with the price removed for morale.
  b.add('box', [0.8, 0.5, 0.03], [x + 0.55, 2.25, z + 1.22], 'cream', { ...TRIM, rot: [0, 0, -0.15] });
  b.add('box', [0.55, 0.08, 0.04], [x + 0.55, 2.25, z + 1.23], 'red', { ...TRIM, rot: [0, 0, -0.15] });
}

function salesFloor(b: Builder): void {
  // Identical chairs, for comparison.
  b.box(3, 6.6, 0, 0.3, 0.9, 3.1, 'navy');
  b.box(3, 6.6, 0.3, 0.312, 0.9, 1, 'mustard', TRIM);
  b.box(3, 6.6, 0.3, 0.312, 3, 3.1, 'mustard', TRIM);
  // Lamp counter.
  b.box(-7.7, -5.3, 0, 0.9, 4.55, 5.25, 'cream');
  b.box(-7.7, -5.3, 0.62, 0.74, 5.25, 5.27, 'red', TRIM);
  // Till.
  b.box(3.4, 6.6, 0, 1, 6.2, 6.9, 'red');
  b.box(3.4, 6.6, 0.75, 0.85, 6.9, 6.92, 'mustard', TRIM);
  // Study: head-high display walls without a ceiling.
  b.wall('x', 4.5, -14, -8, 0, 2.4, 'green', [{ a: -10.4, b: -8.8, hi: 2.4 }], 0.2);
  b.wall('z', -8, 4.4, 11, 0, 2.4, 'green', [{ a: 7.6, b: 9.2, hi: 2.4 }], 0.2);
  // Hanging banners, clear of every head and camera.
  for (const [x, ink] of [[-6.4, 'red'], [3.2, 'teal']] as const) {
    b.box(x - 0.6, x + 0.6, 4.3, 6.9, -0.03, 0.03, ink, { solid: false });
    b.box(x - 0.6, x + 0.6, 4.5, 4.65, -0.05, 0.05, 'mustard', TRIM);
    b.add('sphere', [0.7, 0.7, 0.12], [x, 5.8, 0], 'cream', TRIM);
  }
  b.clock(0, 5.3, 10.98, PI, 1.8);
}

function roomSets(b: Builder): void {
  // The way from the living room to the kitchen is through the wardrobe.
  for (const [x0, x1] of [[-5.5, -5.15], [-4.85, -4.6]] as const) {
    b.box(x0, x1, 0, 2.75, -8.5, -8.38, 'darkBrown');
    b.box(x0, x1, 0, 2.75, -10.22, -10.1, 'darkBrown');
    b.box(x0, x1, 2.5, 2.75, -10.1, -8.5, 'darkBrown');
  }
  // Fireplace on the west wall.
  b.box(-14, -13.75, 0, 1.2, -8.05, -6.85, 'darkRed');
  b.box(-13.76, -13.72, 0.1, 0.8, -7.75, -7.15, 'orange', GLOW);

  // Kitchen units, hob, sink and breakfast bar.
  b.box(-4, 3, 0, 0.9, -11, -10.3, 'cream');
  for (let x = -3.3; x < 3; x += 0.7) b.box(x - 0.015, x + 0.015, 0.08, 0.82, -10.3, -10.29, 'charcoal', TRIM);
  b.box(-4, 3, 1.75, 2.45, -11, -10.65, 'mustard');
  for (let x = -3; x < 3; x += 1) b.box(x - 0.015, x + 0.015, 1.83, 2.37, -10.65, -10.64, 'charcoal', TRIM);
  b.box(-1.9, -0.7, 0.9, 0.93, -10.95, -10.4, 'charcoal', TRIM);
  for (const x of [-1.6, -1]) b.post(x, -10.68, 0.93, 0.95, 0.36, 'red', GLOW);
  b.box(0.4, 1.5, 0.9, 0.92, -10.9, -10.45, 'steel', { ...TRIM, surface: 'metal' });
  b.box(1.5, 3.7, 0, 1.05, -4.05, -3.55, 'teal');
  b.box(1.4, 3.8, 1.05, 1.11, -4.15, -3.45, 'cream');

  // Three model lavatories. Please do not.
  for (const z of [-9.4, -8.1, -6.8]) {
    b.box(13.6, 14, 0, 1.05, z - 0.27, z + 0.27, 'cream');
    b.box(13, 13.6, 0, 0.45, z - 0.22, z + 0.22, 'cream');
    b.box(12.95, 13.6, 0.45, 0.5, z - 0.25, z + 0.25, 'red');
  }
  // Tiled dado, and a folding screen for the modest.
  b.box(4.65, 14, 0, 1.1, -11, -10.985, 'teal', TRIM);
  b.box(4.65, 14, 1.1, 1.18, -11, -10.98, 'cream', TRIM);
  b.box(13.985, 14, 0, 1.1, -11, -3.65, 'teal', TRIM);
  b.box(13.98, 14, 1.1, 1.18, -11, -3.65, 'cream', TRIM);
  [0.5, -0.5, 0.5].forEach((turn, i) => {
    b.add('box', [0.66, 1.75, 0.05], [10.2 + i * 0.57, 0.9, -8.2], i % 2 ? 'cream' : 'red', { rot: [0, turn, 0] });
  });
  // Basin and mirror.
  b.box(11.4, 12.6, 0, 0.85, -11, -10.4, 'teal');
  b.box(11.5, 12.5, 1.2, 2.3, -11, -10.96, 'sky', { ...TRIM, surface: 'glass' });
}

function upstairs(b: Builder): void {
  // Café bar.
  b.box(-12.4, -8.4, UP, UP + 1.05, -9.95, -9.3, 'teal');
  b.box(-12.5, -8.3, UP + 0.95, UP + 1.05, -9.3, -9.22, 'mustard', TRIM);
  b.box(-12, -9, UP + 1.6, UP + 1.68, -11, -10.7, 'brown');
  for (let i = 0; i < 7; i++) b.post(-11.7 + i * 0.4, -10.85, UP + 1.68, UP + 1.95, 0.18, i % 2 ? 'red' : 'cream', TRIM);
  // Bed: the only one, under permanent review.
  b.box(-0.4, 1.6, UP, UP + 0.35, -10.9, -8.75, 'brown');
  b.box(-0.35, 1.55, UP + 0.35, UP + 0.6, -10.85, -8.8, 'cream');
  b.box(-0.38, 1.58, UP + 0.55, UP + 0.65, -10.1, -8.78, 'red');
  b.box(-0.4, 1.6, UP, UP + 1.3, -11, -10.9, 'brown');
  // Wardrobe, not a door this time.
  b.box(2.7, 4.5, UP, UP + 2.2, -11, -10.4, 'darkBrown');
  b.box(3.58, 3.62, UP + 0.1, UP + 2.1, -10.4, -10.38, 'mustard', TRIM);
  for (const x of [3.45, 3.75]) b.add('sphere', [0.08, 0.08, 0.08], [x, UP + 1.1, -10.37], 'mustard', TRIM);
}

function warehouse(b: Builder): void {
  // Racks: two shelves at 1.3 and 2.6 m, open below.
  for (const y of [1.3, 2.6]) {
    b.box(8.15, 9.27, y - 0.08, y, 0.33, 5.77, 'orange');
    b.box(9.53, 14, y - 0.08, y, 9.93, 11, 'orange');
  }
  for (const z of [0.3, 5.7]) for (const x of [8.15, 9.2]) b.box(x, x + 0.1, 0, 3.4, z, z + 0.1, 'navy');
  for (const x of [9.5, 13.9]) for (const z of [9.9, 10.9]) b.box(x, x + 0.1, 0, 3.4, z, z + 0.1, 'navy');
  // Roller door, which has never been seen open.
  b.box(13.94, 14, 0, 3, 4.4, 7.8, 'steel', { ...TRIM, surface: 'metal' });
  for (let y = 0.3; y < 3; y += 0.3) b.box(13.92, 13.94, y - 0.02, y + 0.02, 4.4, 7.8, 'charcoal', TRIM);
}

/** What can be seen of the street through the shop window. Nobody can go there. */
function street(b: Builder): void {
  const far = { solid: false, shadow: false };
  b.box(-30, 30, -0.45, -0.1, 11.4, 14.5, 'grey', far);
  b.box(-30, 30, -0.5, -0.25, 14.5, 21, 'charcoal', far);
  for (let x = -24; x <= 24; x += 4) b.box(x - 0.9, x + 0.9, -0.25, -0.23, 17.6, 17.8, 'cream', far);
  const inks: InkName[] = ['red', 'mustard', 'teal', 'orange', 'navy', 'darkRed'];
  inks.forEach((ink, i) => {
    const x = -30 + i * 10, h = 7 + ((i * 5) % 4);
    b.box(x, x + 10, -0.5, h, 21, 24, ink, far);
    for (let k = 0; k < 3; k++) for (const y of [1.2, 4]) b.box(x + 1.4 + k * 2.8, x + 3 + k * 2.8, y, y + 1.6, 20.95, 21, 'cream', GLOW);
  });
}

const builder = new Builder();
shell(builder);
rise(builder, -14, -12, 2.2, -3.5, 'cream', 'darkRed', -12);
rise(builder, 12, 14, 3.4, -3.5, 'steel', 'mustard', 12);
floors(builder);
greatChair(builder);
salesFloor(builder);
roomSets(builder);
upstairs(builder);
warehouse(builder);
street(builder);

const WARM = '#ffd9a0', COOL = '#d8efe6';
const lamps: Lamp[] = [];
/** A ceiling light hanging `drop` below `ceiling`. */
const pendant = (x: number, z: number, ceiling: number, drop: number, ink: InkName, color: string, intensity: number, range: number) => {
  const y = ceiling - drop;
  if (drop > 0.3) builder.post(x, z, y + 0.2, ceiling, 0.05, 'charcoal', TRIM);
  builder.add('cone', [0.8, 0.3, 0.8], [x, y + 0.15, z], ink, TRIM);
  builder.add('sphere', [0.4, 0.3, 0.4], [x, y, z], 'cream', GLOW);
  lamps.push({ pos: [x, y - 0.3, z], color, intensity, range });
};
pendant(-9.5, -7, LOW, 0.3, 'red', WARM, 10, 11);
pendant(0, -7.2, LOW, 0.3, 'mustard', WARM, 10, 11);
pendant(9.2, -7.5, LOW, 0.3, 'teal', COOL, 11, 12);
pendant(-9, -7.5, TOP, 1, 'mustard', WARM, 16, 12);
pendant(1, -7.4, TOP, 1, 'red', WARM, 14, 11);
pendant(9.5, -7.4, TOP, 1, 'orange', COOL, 15, 12);
pendant(-11, 7.6, TOP, 2.4, 'green', WARM, 18, 12);
pendant(5, 6.4, TOP, 2.2, 'red', WARM, 18, 13);
pendant(10.8, 7.4, TOP, 1.6, 'steel', COOL, 18, 13);
pendant(10.6, 1, TOP, 1.6, 'steel', COOL, 18, 13);

const poster = (x: number, y: number, z: number, yaw: number, art: number, height: number): Poster => ({
  pos: [x, y, z], yaw, width: height * 0.7, height, art,
});
const EAST = PI / 2, WEST = -PI / 2, NORTH = PI, SOUTH = 0;
const posters: Poster[] = [
  // Sales floor.
  poster(-13.96, 5, 6.4, EAST, 0, 3), poster(7.82, 5.2, -1.3, WEST, 4, 2.8), poster(7.82, 2.2, 3.4, WEST, 6, 1.8),
  poster(-10.6, 4.8, 10.96, NORTH, 3, 3), poster(5, 5.2, 10.96, NORTH, 8, 2.4),
  // Room sets.
  poster(-6.6, 1.9, -10.96, SOUTH, 3, 1.5), poster(4.32, 1.75, -8.4, WEST, 5, 1.6), poster(4.68, 1.8, -9.4, EAST, 1, 1.5),
  poster(11.5, 1.9, -3.68, NORTH, 7, 1.25),
  // Upstairs.
  poster(-6.6, UP + 2, -10.96, SOUTH, 5, 1.9), poster(-3.18, UP + 1.9, -7, WEST, 9, 1.8), poster(-2.82, UP + 1.9, -7.4, EAST, 1, 1.8),
  poster(5.18, UP + 2.2, -7.2, EAST, 0, 1.6), poster(9, UP + 2.2, -10.96, SOUTH, 7, 1.8), poster(13.96, UP + 1.9, -9.3, WEST, 4, 1.6),
  // Warehouse.
  poster(8.18, 2.1, 10, EAST, 2, 1.6), poster(13.96, 4.9, 3, WEST, 2, 2.4),
];

const spawn = (x: number, y: number, z: number, yawDegrees: number): Spawn => ({ pos: [x, y, z], yaw: (yawDegrees * PI) / 180 });

export const showroom: MapDef = {
  id: 'showroom',
  name: 'The Model Home',
  tagline: 'Everything must go. Nobody may leave.',
  description:
    'A pocket-sized furniture showroom for quick rounds. Follow the Approved Route past the Great Chair, through the wardrobe, and up to Returns and Regrets.',
  suggestedPlayers: [2, 8],
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.paper, fogNear: 40, fogFar: 120,
    sunColor: '#ffe9bd', sunIntensity: 2.2, sunDir: [0.3, 1, 0.35],
    ambientSky: INK.cream, ambientGround: INK.tan, ambientIntensity: 1.15,
  },
  bounds: { min: [-14.2, -1, -11.2], max: [14.2, 7.4, 11.2] },
  killY: -5,
  pieces: builder.pieces,
  props: SHOWROOM_PROPS,
  posters,
  lamps,
  spawns: {
    props: [
      spawn(-11.2, 0, -6, 270), spawn(-7, 0, -8, 90), spawn(-2.8, 0, -5.4, 270), spawn(2.8, 0, -8.6, 90),
      spawn(7.6, 0, -7.8, 270), spawn(11.8, 0, -6, 90), spawn(-10.4, 0, 8.2, 270), spawn(10.6, 0, 1, 180),
      spawn(10.8, 0, 8.4, 0), spawn(1.8, 0, -1.6, 90), spawn(1.6, 0, 4.4, 0), spawn(-9, UP, -4.7, 270),
      spawn(-4.6, UP, -6.4, 90), spawn(2.8, UP, -7.4, 90), spawn(7.6, UP, -8.4, 270), spawn(11.4, UP, -5, 90),
    ],
    hunters: [-5, -3.9, -2.8, -1.7, -0.6, 0.5, 1.6, 2.7].map((x) => spawn(x, 0, 8.7, 0)),
  },
};
