/**
 * The Print Works building: floors, walls, roofs, upper floors and ramps.
 *
 *            north (-Z)
 *   +-----------+-----------------+-------------+
 *   | paper     | canteen         | post room   |
 *   | store     | (archive above) | (director)  |
 *   | (loft)    +-----------------+-------------+
 *   |           | press hall      | newsroom    |
 *   +-----------+ (catwalk ring   | (slogan     |
 *   | ink       |  and bridge)    |  department)|
 *   | room      |                 +-------------+
 *   |           +-----------------+ yard        |
 *   |           | dispatch        | (truck)     |
 *   +-----------+-----------------+-------------+
 */
import { INK } from '../palette.ts';
import type { MapPiece } from '../types.ts';
import {
  box, door, pendant, rail, ramp, roof, span, TRIM, UPPER, upperDoor, wall, windowPane,
} from './print_works_build.ts';

const PLASTER = '#ead7b0';
const RAIL = INK.mustard;
const GRATE = '#5d6668';

function floors(): MapPiece[] {
  const slab = (x0: number, z0: number, x1: number, z1: number, color: string) => span([x0, -1, z0], [x1, 0, z1], color);
  const line = (x0: number, z0: number, x1: number, z1: number, color: string = INK.mustard) =>
    span([x0, 0, z0], [x1, 0.012, z1], color, TRIM);
  const out = [
    slab(-28, -24, -12, 2, '#b08d60'),
    slab(-28, 2, -12, 24, '#73878a'),
    slab(-12, -24, 12, -14, '#d9c08c'),
    slab(-12, -14, 12, 12, '#9c9482'),
    slab(-12, 12, 12, 24, '#b39a74'),
    slab(12, -24, 28, -14, '#98704a'),
    slab(12, -14, 28, 4, '#86603f'),
    slab(12, 4, 28, 24, '#857e70'),
    // Painted walkways around the press.
    line(-4.6, -11, -4.45, 9.6), line(4.45, -11, 4.6, 9.6),
    line(-4.6, -11.15, 4.6, -11), line(-4.6, 9.6, 4.6, 9.75),
    // Yard bay markings.
    line(20.4, 13, 20.55, 20.9, INK.cream), line(24.45, 13, 24.6, 20.9, INK.cream),
  ];
  // Canteen checkerboard.
  for (let i = 0; i < 12; i++) {
    for (let j = i % 2; j < 5; j += 2) out.push(line(-12 + i * 2, -24 + j * 2, -10 + i * 2, -22 + j * 2, INK.red));
  }
  return out;
}

function walls(): MapPiece[] {
  const c = PLASTER;
  const brick = '#a8452f';
  return [
    // Outside walls.
    ...wall({ axis: 'x', line: -24, from: -28.2, to: -12, height: 7, color: c, dado: [null, INK.brown] }),
    ...wall({ axis: 'x', line: -24, from: -12, to: 12, height: 7, color: c, dado: [null, INK.teal] }),
    ...wall({ axis: 'x', line: -24, from: 12, to: 28.2, height: 7, color: c, dado: [null, INK.olive] }),
    ...wall({ axis: 'z', line: -28, from: -24, to: 2, height: 7, color: c, dado: [null, INK.brown] }),
    ...wall({ axis: 'z', line: -28, from: 2, to: 24, height: 7, color: c, dado: [null, INK.navy] }),
    ...wall({ axis: 'x', line: 24, from: -28.2, to: -12, height: 7, color: c, dado: [INK.navy, null] }),
    ...wall({ axis: 'x', line: 24, from: -12, to: 12, height: 7, color: c, dado: [INK.orange, null] }),
    ...wall({ axis: 'z', line: 28, from: -24, to: -14, height: 7, color: c, dado: [INK.olive, null] }),
    ...wall({ axis: 'z', line: 28, from: -14, to: 4, height: 7, color: c, dado: [INK.green, null] }),
    // Yard walls, too high to climb out over.
    ...wall({ axis: 'z', line: 28, from: 4, to: 24, height: 6.8, color: brick, dado: [INK.darkRed, null] }),
    ...wall({ axis: 'x', line: 24, from: 12, to: 28.2, height: 6.8, color: brick, dado: [INK.darkRed, null] }),

    // Paper store and ink room | canteen, press hall and dispatch.
    ...wall({
      axis: 'z', line: -12, from: -24, to: -14, height: 7, color: c, dado: [INK.brown, INK.teal],
      openings: [door(-19, 1.8), upperDoor(-19, 1.8)],
    }),
    ...wall({
      axis: 'z', line: -12, from: -14, to: 2, height: 10, color: c, dado: [INK.brown, INK.red],
      openings: [door(-8, 3.4, 2.7, INK.mustard)],
    }),
    ...wall({
      axis: 'z', line: -12, from: 2, to: 12, height: 10, color: c, dado: [INK.navy, INK.red],
      openings: [door(7, 2.4, 2.6, INK.mustard)],
    }),
    ...wall({
      axis: 'z', line: -12, from: 12, to: 24, height: 7, color: c, dado: [INK.navy, INK.orange],
      openings: [door(18, 2)],
    }),
    // Canteen, press hall and dispatch | offices and yard.
    ...wall({
      axis: 'z', line: 12, from: -24, to: -14, height: 7, color: c, dado: [INK.teal, INK.olive],
      openings: [door(-20, 1.8), upperDoor(-20, 1.8)],
    }),
    ...wall({
      axis: 'z', line: 12, from: -14, to: 4, height: 10, color: c, dado: [INK.red, INK.green],
      openings: [door(-2, 2), upperDoor(-8, 1.8)],
    }),
    ...wall({
      axis: 'z', line: 12, from: 4, to: 12, height: 10, color: brick, dado: [INK.red, INK.darkRed],
      openings: [door(8.4, 3, 2.7, INK.mustard)],
    }),
    ...wall({
      axis: 'z', line: 12, from: 12, to: 24, height: 7, color: brick, dado: [INK.orange, INK.darkRed],
      openings: [door(17.5, 3.2, 2.8, INK.mustard)],
    }),
    // Canteen | press hall, and archive | catwalk above it.
    ...wall({
      axis: 'x', line: -14, from: -12, to: 12, height: 10, color: c, dado: [INK.teal, INK.red],
      openings: [door(-6, 1.8), door(6, 1.8), upperDoor(0, 3)],
    }),
    // Press hall | dispatch.
    ...wall({
      axis: 'x', line: 12, from: -12, to: 12, height: 10, color: c, dado: [INK.red, INK.orange],
      openings: [door(-7, 2.4), door(3, 2), upperDoor(0, 1.8)],
    }),
    // Paper store | ink room.
    ...wall({
      axis: 'x', line: 2, from: -28, to: -12, height: 7, color: c, dado: [INK.brown, INK.navy],
      openings: [door(-24, 2), door(-15, 1.8)],
    }),
    // Post room | newsroom, and director | slogan department above.
    ...wall({
      axis: 'x', line: -14, from: 12, to: 28, height: 7, color: c, dado: [INK.olive, INK.green],
      openings: [door(20, 1.8), upperDoor(16, 1.8)],
    }),
    // Offices | yard.
    ...wall({
      axis: 'x', line: 4, from: 12, to: 28.2, height: 7, color: brick, dado: [INK.green, INK.darkRed],
      openings: [door(15, 1.8), upperDoor(25, 1.6)],
    }),
  ];
}

function upperFloors(): MapPiece[] {
  const deck = (x0: number, z0: number, x1: number, z1: number, color: string, thick = 0.3) =>
    span([x0, UPPER - thick, z0], [x1, UPPER, z1], color);
  const post = (x: number, z: number, color: string = INK.charcoal) => box(x, 0, z, [0.2, UPPER - 0.15, 0.2], color);
  const r = (x0: number, z0: number, x1: number, z1: number) => rail(x0, z0, x1, z1, UPPER, RAIL);
  return [
    // Paper loft.
    deck(-28, -24, -12, -17, '#8a5a35'),
    ...r(-25.7, -17.05, -12.2, -17.05),
    post(-24.5, -17.2), post(-20, -17.2), post(-15.6, -17.2),
    // The archive, over the canteen.
    deck(-12, -24, 12, -14, '#9b6b41'),
    // Offices: the slogan department has a stair well in its east side.
    deck(12, -24, 28, -14, '#5f7350'),
    deck(12, -14, 26, 4, '#a07a4c'),
    deck(26, -14, 28, -2.5, '#a07a4c'),
    deck(26, 1, 28, 4, '#a07a4c'),
    ...r(25.95, -2.4, 25.95, 1.05), ...r(26.05, 1.05, 27.75, 1.05),
    ...ramp(26.9, 2, 'north', 1.8, UPPER, 4.5, INK.brown, INK.darkBrown),

    // Catwalk ring and the bridge over the press.
    deck(-12, -14, 12, -11.8, GRATE, 0.15),
    deck(-12, 9.8, 12, 12, GRATE, 0.15),
    deck(-12, -11.8, -9.8, 9.8, GRATE, 0.15),
    deck(9.8, -11.8, 12, 9.8, GRATE, 0.15),
    deck(-9.8, -2.5, 9.8, -0.5, GRATE, 0.15),
    ...r(-9.8, -11.8, 9.8, -11.8), ...r(-9.8, 9.8, 9.8, 9.8),
    ...r(-9.8, -11.8, -9.8, -2.5), ...r(-9.8, -0.5, -9.8, 9.8),
    ...r(9.8, -11.8, 9.8, -2.5), ...r(9.8, -0.5, 9.8, 9.8),
    ...r(-9.8, -2.5, 7.55, -2.5), ...r(-7.55, -0.5, 9.8, -0.5),
    ...[-11.7, -6.8, 4.6, 9.7].flatMap((z) => [post(-9.9, z), post(9.9, z)]),
    ...[-4, 4].flatMap((x) => [post(x, -11.9), post(x, 9.9), post(x, -1.5)]),
    ...ramp(-8.5, 4, 'north', 1.8, UPPER, 4.5, INK.steel, INK.charcoal),
    ...ramp(8.5, -7, 'south', 1.8, UPPER, 4.5, INK.steel, INK.charcoal),

    // Paper store ramp to the loft.
    ...ramp(-26.8, -12.5, 'north', 2, UPPER, 4.5, INK.brown, INK.darkBrown),

    // Dispatch balcony and its ramp.
    deck(-2, 12, 6, 14.2, GRATE, 0.15),
    ...r(-2, 14.2, 6, 14.2), ...r(-2, 12.25, -2, 14.2),
    post(-1.9, 14.1), post(5.8, 14.1),
    ...ramp(10.5, 13.2, 'west', 2, UPPER, 4.5, INK.steel, INK.charcoal),

    // Fire escape from the slogan department to the yard.
    deck(23.5, 4, 27.8, 6.2, GRATE, 0.15),
    ...r(23.5, 6.2, 27.75, 6.2),
    post(23.65, 6.05), post(27.6, 6.05),
    ...ramp(19, 5.2, 'east', 2, UPPER, 4.5, INK.steel, INK.charcoal),
  ];
}

function roofs(): MapPiece[] {
  const dark = '#5a3a2c';
  return [
    ...roof(-12.2, 12.2, -14.2, 12.2, 10, 5, dark),
    ...roof(-28.2, -12.2, -24.2, 24.2, 7, 7, dark),
    ...roof(-12.2, 12.2, -24.2, -14.2, 7, 2, dark),
    ...roof(-12.2, 12.2, 12.2, 24.2, 7, 2, dark),
    ...roof(12.2, 28.2, -24.2, 4.2, 7, 5, dark),
    // Coping on the yard walls.
    span([12.2, 6.8, 23.7], [28.3, 7, 24.3], INK.cream, TRIM),
    span([27.7, 6.8, 4.2], [28.3, 7, 23.7], INK.cream, TRIM),
  ];
}

function windows(): MapPiece[] {
  const out: MapPiece[] = [];
  for (const x of [-24, -17]) out.push(...windowPane([x, 5.4, -23.8], 'south', 2.4, 1.4));
  for (const x of [-9, -3, 3, 9]) out.push(...windowPane([x, 5.9, -23.8], 'south', 2, 1.2));
  for (const x of [16, 24]) out.push(...windowPane([x, 5.2, -23.8], 'south', 2.4, 1.6));
  for (const z of [-20, -8, -2, 7, 13, 19]) out.push(...windowPane([-27.8, 4.6, z], 'east', 2.8, 2));
  for (const z of [-20, -11, -5]) out.push(...windowPane([27.8, 5, z], 'west', 2.4, 1.6));
  for (const z of [-10, -5]) out.push(...windowPane([27.8, 1.8, z], 'west', 2, 1.2));
  for (const x of [-24, -17]) out.push(...windowPane([x, 4.6, 23.8], 'north', 2.8, 2));
  for (const x of [-8, 8]) out.push(...windowPane([x, 4.8, 23.8], 'north', 2.8, 1.8));
  // Seen from the yard.
  for (const x of [15, 20]) out.push(...windowPane([x, 5, 4.2], 'south', 2, 1.4));
  return out;
}

function lamps(): MapPiece[] {
  return [
    ...pendant(-6.5, 7, -7, 10, INK.red), ...pendant(6.5, 7, -7, 10, INK.red),
    ...pendant(-6.5, 7, 5, 10, INK.red), ...pendant(6.5, 7, 5, 10, INK.red),
    ...pendant(-20.2, 5.2, -9, 7, INK.mustard), ...pendant(-19.5, 5.2, 13, 7, INK.teal),
    ...pendant(0, 5.2, 18.5, 7, INK.orange), ...pendant(0, 5.6, -20, 7, INK.olive),
    ...pendant(20, 5.6, -19, 7, INK.green), ...pendant(18, 5.6, -5, 7, INK.green),
    // Low rooms get shades close to the ceiling, above head height.
    ...pendant(-5, 2.45, -18, 2.9, INK.red), ...pendant(5, 2.45, -18, 2.9, INK.red),
    ...pendant(-20, 2.45, -20.5, 2.9, INK.mustard),
    ...pendant(20, 2.45, -19, 2.9, INK.green), ...pendant(17, 2.45, -6, 2.9, INK.green), ...pendant(23, 2.45, -6, 2.9, INK.green),
  ];
}

export function shell(): MapPiece[] {
  return [...floors(), ...walls(), ...upperFloors(), ...roofs(), ...windows(), ...lamps()];
}
