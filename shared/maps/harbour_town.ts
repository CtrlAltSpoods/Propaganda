/** The harbour's land side: warehouse, customs house, cannery and the walls round them. */
import { type HarbourBuilder, GLOW, LOFT, TRIM, UP } from './harbour_build.ts';

const PI = Math.PI;

/** Crate Hall: racks on the ground, three rooms under a mezzanine. x -48..-22, z -38..-17. */
export function warehouse(b: HarbourBuilder): void {
  const TOP = 8;
  b.wall('x', -17, -48, -22, 0, TOP, 'darkRed', [
    { a: -40, b: -36, hi: 4 }, { a: -30, b: -26, hi: 4 },
    { a: -46.5, b: -42, lo: 5, hi: 6.6, glass: true }, { a: -34.8, b: -31.2, lo: 5, hi: 6.6, glass: true },
  ], 0.4);
  b.wall('x', -38, -48, -22, 0, TOP, 'darkRed', [{ a: -35, b: -33 }], 0.4);
  b.wall('z', -48, -38, -17, 0, TOP, 'darkRed', [{ a: -24, b: -22 }], 0.4);
  b.wall('z', -22, -38, -17, 0, TOP, 'darkRed', [{ a: -30, b: -27.5 }, { a: -36.5, b: -32.5, lo: 5, hi: 6.6, glass: true }], 0.4);
  // Roof with a glazed ridge.
  b.box(-48.5, -21.5, TOP, TOP + 0.3, -38.5, -30, 'navy');
  b.box(-48.5, -21.5, TOP, TOP + 0.3, -26, -16.5, 'navy');
  b.box(-48.5, -21.5, TOP + 0.05, TOP + 0.12, -30, -26, 'sky', { solid: false, shadow: false, surface: 'glass' });
  for (let x = -48; x <= -22; x += 5.2) b.box(x - 0.1, x + 0.1, TOP, TOP + 0.3, -30, -26, 'mustard', { solid: false });
  // Painted band and door surrounds.
  b.box(-48.2, -21.8, 4.3, 4.7, -16.8, -16.74, 'cream', TRIM);
  for (const x of [-40, -30]) {
    b.box(x - 0.3, x, 0, 4.3, -16.8, -16.7, 'mustard', TRIM);
    b.box(x + 4, x + 4.3, 0, 4.3, -16.8, -16.7, 'mustard', TRIM);
  }

  // Mezzanine and its stairs.
  b.box(-47.8, -22.2, UP - 0.3, UP, -37.8, -31, 'tan');
  b.stairs('z', -25, -31, 0, UP, -47.6, -45.4, 'brown', 'mustard', [-45.36]);
  b.stairs('z', -25, -31, 0, UP, -25.2, -23, 'brown', 'mustard', [-25.24]);
  b.fence('x', -31.06, -45.4, -25.2, UP);
  b.fence('x', -31.06, -23, -22.2, UP);
  for (const x of [-42, -36, -31]) b.post(x, -30.7, 0, UP - 0.3, 0.3, 'navy', { seg: 8 });

  // Rooms underneath: sacks, sorting, the night watch.
  b.wall('x', -31.15, -47.8, -22.2, 0, UP - 0.3, 'olive', [{ a: -43, b: -41 }, { a: -35, b: -33 }, { a: -29, b: -27 }]);
  for (const x of [-38, -30]) b.wall('z', x, -37.8, -31.3, 0, UP - 0.3, 'olive', [{ a: -36, b: -34.2 }]);

  // Racks: open bays to stand in, shelves to stand on, and goods nobody has claimed.
  const rack = (x0: number, x1: number, z: number, ups: number[]) => {
    for (const y of [1.3, 2.5]) b.box(x0, x1, y, y + 0.08, z - 0.6, z + 0.6, 'orange');
    for (const x of ups) for (const s of [-0.55, 0.55]) b.box(x - 0.05, x + 0.05, 0, 3.6, z + s - 0.05, z + s + 0.05, 'navy');
  };
  rack(-42, -34, -27, [-42, -38, -34]);
  rack(-41, -31, -21.4, [-41, -36, -31]);
  for (const [x, z, w, h, ink] of [
    [-40.8, -27, 1.6, 0.9, 'tan'], [-36.4, -27, 2.2, 0.7, 'mustard'], [-39.2, -21.4, 2, 0.8, 'olive'], [-33.4, -21.4, 2.6, 0.9, 'tan'],
  ] as const) b.box(x - w / 2, x + w / 2, 2.58, 2.58 + h, z - 0.45, z + 0.45, ink);

  // The forklift, on its lunch break since spring.
  b.box(-28.9, -27.1, 0.25, 0.95, -22.6, -21.4, 'mustard');
  b.box(-28.9, -28.3, 0.95, 1.5, -22.6, -21.4, 'mustard');
  for (const z of [-22.5, -21.5]) {
    b.box(-28.3, -28.2, 1.5, 2.3, z - 0.05, z + 0.05, 'charcoal');
    b.box(-27.4, -27.3, 0.95, 2.3, z - 0.05, z + 0.05, 'charcoal');
    b.box(-27, -26.9, 0.1, 2.5, z - 0.06, z + 0.06, 'steel', { surface: 'metal' });
    b.box(-26.9, -25.9, 0.1, 0.16, z + 0.05, z + 0.17, 'steel', TRIM);
    for (const x of [-28.5, -27.4]) b.add('cylinder', [0.5, 0.2, 0.5], [x, 0.25, z], 'black', { solid: false, rot: [PI / 2, 0, 0] });
  }
  b.box(-28.4, -27.2, 2.3, 2.38, -22.6, -21.4, 'charcoal');
  // Floor markings.
  for (const z of [-24.5, -18.6]) b.box(-44.5, -25.8, 0, 0.012, z - 0.06, z + 0.06, 'mustard', TRIM);
}

/** Customs House: two floors, a clock tower and a balcony for announcements. x -12..12, z -38..-19. */
export function customsHouse(b: HarbourBuilder): void {
  const TOP = 8;
  const pane = (a: number, c: number, y: number) => ({ a, b: c, lo: y + 1, hi: y + 2.5, glass: true });
  // Outer walls, floor by floor.
  b.wall('x', -19, -12, 12, 0, UP, 'cream', [{ a: -1.5, b: 1.5, hi: 2.8 }, pane(-9, -4, 0), pane(4, 9, 0)], 0.4);
  b.wall('x', -19, -12, 12, UP, TOP, 'cream', [{ a: -1, b: 1 }, pane(-10, -6.5, UP), pane(-4.5, -2.5, UP), pane(2.5, 4.5, UP), pane(6.5, 10, UP)], 0.4);
  b.wall('x', -38, -12, 12, 0, TOP, 'cream', [{ a: 0.5, b: 2.5 }], 0.4);
  b.wall('z', -12, -38, -19, 0, TOP, 'cream', [{ a: -25, b: -23 }, { a: -35, b: -32, lo: 5, hi: 6.5, glass: true }], 0.4);
  b.wall('z', 12, -38, -19, 0, TOP, 'cream', [{ a: -25, b: -23 }, { a: -35, b: -32, lo: 5, hi: 6.5, glass: true }], 0.4);
  b.box(-12.5, 12.5, TOP, TOP + 0.3, -38.5, -18.5, 'teal');
  // Mustard string course, corner strips.
  b.box(-12.3, 12.3, UP - 0.2, UP + 0.1, -18.8, -18.7, 'mustard', TRIM);
  for (const s of [-1, 1]) {
    b.box(Math.min(s * 11.4, s * 12.2), Math.max(s * 11.4, s * 12.2), 0, TOP, -18.8, -18.72, 'red', TRIM);
    b.box(Math.min(s * 12.2, s * 12.28), Math.max(s * 12.2, s * 12.28), UP - 0.2, UP + 0.1, -38, -19, 'mustard', TRIM);
  }

  // Upper floor, with a well for the stairs.
  b.box(-11.8, -3, UP - 0.3, UP, -37.8, -19.2, 'paper');
  b.box(-0.5, 11.8, UP - 0.3, UP, -37.8, -19.2, 'paper');
  b.box(-3, -0.5, UP - 0.3, UP, -37.8, -34.5, 'paper');
  b.box(-3, -0.5, UP - 0.3, UP, -28.15, -19.2, 'paper');
  b.stairs('z', -28.5, -34.5, 0, UP, -2.85, -0.6, 'cream', 'darkRed');
  b.fence('z', -0.5, -34.5, -28.15, UP, 'teal');

  // Inner walls.
  b.wall('x', -28, -11.8, 11.8, 0, UP - 0.3, 'teal', [{ a: -8, b: -6 }, { a: -2.85, b: 2.85, hi: 3 }, { a: 7, b: 9 }]);
  b.wall('x', -28, -11.8, 11.8, UP, TOP, 'olive', [{ a: -8, b: -6.2 }, { a: 0.2, b: 2.2 }, { a: 7, b: 8.8 }]);
  for (const x of [-3, 3]) {
    b.wall('z', x, -37.8, -28.15, 0, UP - 0.3, 'teal', [{ a: -37.2, b: -35.4 }]);
    b.wall('z', x, -37.8, -28.15, UP, TOP, 'olive', [{ a: -37.2, b: -35.4 }]);
  }

  // Customs counters, baggage belt.
  for (const [x0, x1] of [[-9, -2.4], [2.4, 9]] as const) {
    b.box(x0, x1, 0, 1, -23.5, -22.9, 'darkRed');
    b.box(x0 - 0.1, x1 + 0.1, 1, 1.06, -23.6, -22.8, 'mustard');
  }
  b.box(5, 10, 0, 0.62, -33, -32.2, 'steel');
  b.box(4.9, 10.1, 0.62, 0.7, -33.1, -32.1, 'charcoal');
  // Carpet of declaration, checked floor.
  b.box(-1.2, 1.2, 0, 0.012, -28, -19.3, 'red', TRIM);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    if ((i + j) % 2) b.box(-11.8 + i * 1.6, -10.2 + i * 1.6, 0, 0.01, -27.8 + j * 1.05, -26.75 + j * 1.05, 'tan', TRIM);
    if ((i + j) % 2) b.box(2.2 + i * 1.6, 3.8 + i * 1.6, 0, 0.01, -27.8 + j * 1.05, -26.75 + j * 1.05, 'tan', TRIM);
  }
  b.box(5, 11, UP, UP + 0.012, -36.5, -31.5, 'navy', TRIM);
  b.box(-9, 9, UP, UP + 0.012, -25.5, -21.5, 'darkRed', TRIM);

  // Balcony with its own stairs down to the square.
  b.box(-6, 6, UP - 0.3, UP, -18.8, -16.4, 'cream');
  b.fence('x', -16.46, -6, 6, UP, 'red');
  b.fence('z', 5.94, -18.8, -16.4, UP, 'red');
  b.stairs('x', -12, -6, 0, UP, -18.7, -16.4, 'cream', 'darkRed', [-16.46]);
  for (const x of [-3.5, 3.5]) b.post(x, -16.8, 0, UP - 0.3, 0.4, 'red', { seg: 8 });

  // Clock tower. Out of reach, like the truth.
  b.box(-2.6, 2.6, TOP + 0.3, 14, -29, -23.8, 'cream');
  b.box(-2.9, 2.9, 14, 14.4, -29.3, -23.5, 'red');
  b.add('cone', [6.4, 3, 6.4], [0, 15.9, -26.4], 'teal', { solid: false, rot: [0, PI / 4, 0], seg: 4 });
  b.clock(0, 11.6, -23.8, 0, 3.2);
  b.clock(0, 11.6, -29, PI, 3.2);
  b.clock(2.6, 11.6, -26.4, PI / 2, 3.2);
  b.clock(-2.6, 11.6, -26.4, -PI / 2, 3.2);
}

/** Sardine Equality Works: every tin contains the same sardine. x 20..48, z -38..-18. */
export function cannery(b: HarbourBuilder): void {
  const TOP = 7.4;
  b.wall('x', -18, 20, 48, 0, TOP, 'orange', [
    { a: 24, b: 27, hi: 3.4 }, { a: 40, b: 42 },
    { a: 29, b: 37, lo: 1.1, hi: 2.6, glass: true },
  ], 0.4);
  b.wall('x', -38, 20, 48, 0, TOP, 'orange', [{ a: 33.5, b: 35.5 }, { a: 42, b: 44 }], 0.4);
  b.wall('z', 20, -38, -18, 0, TOP, 'orange', [{ a: -30, b: -28 }, { a: -25, b: -20, lo: 4, hi: 6, glass: true }], 0.4);
  b.wall('z', 48, -38, -18, 0, TOP, 'orange', [{ a: -35, b: -29, lo: 4.4, hi: 6, glass: true }], 0.4);
  // Saw-tooth roof: flat to stand under, toothed to look at.
  b.box(19.5, 48.5, TOP, TOP + 0.3, -38.5, -17.5, 'darkRed');
  for (let x = 21; x < 47; x += 5.4) {
    b.add('wedge', [20, 1.8, 5], [x + 2.5, TOP + 1.2, -28], 'darkRed', { solid: false, rot: [0, PI / 2, 0] });
    b.box(x + 5, x + 5.06, TOP + 0.5, TOP + 1.9, -37.5, -18.5, 'cream', GLOW);
  }
  for (const x of [23, 30.6]) b.post(x, -36.2, TOP + 0.3, 13.6, 1.3, 'red', { solid: false, seg: 12 });
  for (const x of [23, 30.6]) b.post(x, -36.2, 12.4, 13, 1.4, 'cream', { solid: false, seg: 12 });

  // Cold store, with the quota office on top of it.
  b.wall('z', 38, -37.8, -26, 0, LOFT - 0.3, 'sky', [{ a: -33, b: -31 }]);
  b.wall('x', -26, 37.85, 47.8, 0, LOFT - 0.3, 'sky', [{ a: 42, b: 44 }]);
  b.box(37.85, 47.8, LOFT - 0.3, LOFT, -37.8, -25.85, 'tan');
  b.fence('z', 37.92, -37.8, -32.6, LOFT, 'teal');
  b.fence('z', 37.92, -31, -25.85, LOFT, 'teal');
  b.fence('x', -25.92, 37.85, 45.4, LOFT, 'teal');
  b.stairs('z', -20.6, -25.85, 0, LOFT, 45.4, 47.7, 'brown', 'mustard', [45.36]);

  // Catwalk past the vats.
  b.box(27, 37.9, LOFT - 0.2, LOFT, -32.6, -31, 'steel');
  b.stairs('x', 22, 27, 0, LOFT, -32.6, -31, 'steel', 'mustard', [-32.56]);
  b.fence('x', -32.56, 27, 37.9, LOFT, 'red', 'cream');
  b.fence('x', -31.04, 27, 37.9, LOFT, 'red', 'cream');
  for (const x of [28, 36.6]) for (const z of [-32.4, -31.2]) b.post(x, z, 0, LOFT - 0.2, 0.18, 'navy');

  // Vats of approved brine.
  for (const [i, x] of [23.5, 27, 30.5].entries()) {
    b.post(x, -35.2, 0, 2.7, 2.7, 'teal', { seg: 14, surface: 'metal' });
    for (const y of [0.5, 2.2]) b.post(x, -35.2, y, y + 0.14, 2.8, 'mustard', { solid: false, seg: 14 });
    b.post(x, -35.2, 2.7, 3, 0.5, 'charcoal', { solid: false });
    b.post(x, -36.9, 3.4, TOP, 0.35, i % 2 ? 'red' : 'mustard', { solid: false });
    b.box(x - 0.15, x + 0.15, 3, 3.3, -36.9, -35, i % 2 ? 'red' : 'mustard', TRIM);
  }

  // The packing line, with sardines at every stage of equality.
  b.box(24, 36, 0.78, 0.9, -29, -28, 'charcoal');
  b.box(23.9, 36.1, 0.55, 0.78, -29.08, -27.92, 'steel', { surface: 'metal' });
  for (const x of [24.4, 28.2, 32, 35.6]) b.box(x - 0.1, x + 0.1, 0, 0.55, -28.9, -28.1, 'navy');
  b.box(30.9, 32.7, 0.9, 2.4, -29.2, -27.8, 'red');
  b.box(30.8, 32.8, 2.4, 2.55, -29.3, -27.7, 'mustard');
  b.add('sphere', [0.3, 0.3, 0.3], [31.8, 2.7, -28.5], 'orange', GLOW);
  for (const x of [24.6, 25.2, 27, 27.6, 29.8, 33.6, 35.3]) b.post(x, -28.5, 0.9, 1.05, 0.36, 'mustard', { ...TRIM, surface: 'metal', seg: 12 });
  // Floor lines.
  b.box(22, 37, 0, 0.012, -26.3, -26.1, 'mustard', TRIM);
  b.box(22, 37, 0, 0.012, -20.3, -20.1, 'mustard', TRIM);
}

/** Boundary wall, back lane, lorry and weighbridge hut. */
export function streets(b: HarbourBuilder): void {
  // North wall with the locked main gate.
  b.wall('x', -40.3, -50.6, 50.6, 0, 4.6, 'brown', [], 0.6);
  b.box(-50.6, 50.6, 4.6, 4.9, -40.75, -39.85, 'cream');
  for (const s of [-1, 1]) {
    b.wall('z', s * 50.3, -40, 0, 0, 4.6, 'brown', [], 0.6);
    b.box(s * 50.3 - 0.45, s * 50.3 + 0.45, 4.6, 4.9, -40, 0.3, 'cream');
  }

  // Lorry full of undeclared upholstery.
  b.box(-19, -16.6, 0.7, 0.9, -34, -27, 'charcoal');
  b.box(-19, -16.6, 0.9, 3.1, -34, -29.3, 'teal');
  b.box(-19.04, -16.56, 1.7, 2.2, -33.6, -29.7, 'cream', TRIM);
  b.box(-18.9, -16.7, 0.9, 1.7, -29.1, -27.1, 'red');
  b.box(-18.9, -16.7, 1.7, 2.6, -29.1, -27.9, 'red');
  b.box(-18.7, -16.9, 1.8, 2.45, -27.92, -27.86, 'sky', TRIM);
  for (const x of [-18.5, -17.1]) b.add('sphere', [0.3, 0.3, 0.12], [x, 1.2, -27.08], 'cream', GLOW);
  for (const z of [-33, -31.8, -28]) for (const x of [-18.9, -16.7]) {
    b.add('cylinder', [0.95, 0.3, 0.95], [x, 0.48, z], 'black', { rot: [0, 0, PI / 2], seg: 12 });
  }

  // Weighbridge and its hut.
  b.box(13.2, 14.6, 0, 0.05, -33, -25, 'steel', { shadow: false });
  b.wall('x', -26, 15, 18.6, 0, 2.9, 'mustard', [{ a: 16, b: 17.6 }], 0.2);
  b.wall('x', -31, 15, 18.6, 0, 2.9, 'mustard', [], 0.2);
  b.wall('z', 15, -31, -26, 0, 2.9, 'mustard', [{ a: -30, b: -28.4 }], 0.2);
  b.wall('z', 18.6, -31, -26, 0, 2.9, 'mustard', [{ a: -29.6, b: -27.4, lo: 1, hi: 2.2, glass: true }], 0.2);
  b.box(14.7, 18.9, 2.9, 3.1, -31.3, -25.7, 'red');

  // Town and hills behind the wall, for morale.
  const roofs = ['red', 'teal', 'orange', 'navy'] as const;
  for (let i = 0; i < 15; i++) {
    const x = -56 + i * 8, h = 6 + ((i * 7) % 5) * 1.3, z = -50 - ((i * 5) % 4) * 2;
    b.box(x - 3, x + 3, 0, h, z - 3, z + 3, i % 3 ? 'paper' : 'cream', { solid: false });
    b.add('wedge', [6.4, 2.2, 3.4], [x, h + 1.1, z + 1.7], roofs[i % 4]!, { solid: false, rot: [0, PI, 0] });
    b.add('wedge', [6.4, 2.2, 3.4], [x, h + 1.1, z - 1.7], roofs[i % 4]!, { solid: false });
  }
  for (const [x, z, w, h] of [[-60, -92, 70, 34], [0, -100, 90, 26], [62, -90, 76, 38]] as const) {
    b.add('cone', [w, h, w], [x, h / 2 - 1, z], 'green', { ...TRIM, seg: 9 });
  }
  b.box(-120, 120, -1.2, -0.2, -120, -40.7, 'olive', TRIM);
}
