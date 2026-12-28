/**
 * Central Station: a glass-roofed terminus on two floors.
 *
 * North is -Z. The ticket hall, tea room and offices sit at y = 4 over a
 * warren of service rooms at y = 0; to the south lie three platforms, two
 * tracks (y = -0.9) and a walk-through train, tied together by a footbridge
 * and by service tunnels beyond the end walls.
 */
import { Builder, GLOW, TRIM } from './metro_build.ts';
import { METRO_PROPS } from './metro_props.ts';
import { INK } from '../palette.ts';
import type { Lamp, MapDef, Poster, Spawn } from '../types.ts';

const PI = Math.PI;
/** Upper floor and track bed heights. */
const UP = 4;
const BED = -0.9;

function foundations(b: Builder): void {
  b.box(-32.5, 32.5, -1.9, BED, -24.5, 24.5, 'charcoal');
  b.box(-26, 26, BED, 0, -24, 2, 'tan'); // platform one and the service level
  b.box(-26, 26, BED, 0, 6, 13, 'tan'); // island platform
  b.box(-26, 26, BED, 0, 17, 24, 'tan'); // platform three

  // Upper floor, with a well for the staff stairs.
  b.box(-26, 22, UP - 0.3, UP, -24, -6, 'paper');
  b.box(22, 26, UP - 0.3, UP, -24, -22, 'paper');
  b.box(22, 26, UP - 0.3, UP, -14, -6, 'paper');

  // Outer walls, with tunnel mouths for both tracks.
  const mouths = [{ a: 2, b: 6, hi: 3 }, { a: 13, b: 17, hi: 3 }];
  b.wall('z', -26.25, -24.5, 24.5, BED, 8, 'cream', mouths, 0.5);
  b.wall('z', 26.25, -24.5, 24.5, BED, 8, 'cream', [...mouths, { a: -12, b: -10, lo: 0, hi: 2.5 }], 0.5);
  b.wall('x', -24.25, -26, 26, BED, 9, 'cream', [], 0.5);
  b.wall('x', 24.25, -26, 26, BED, 8, 'cream', [], 0.5);

  // Platform edges: a white coping and a yellow line nobody may question.
  for (const [z, side] of [[2, -1], [6, 1], [13, -1], [17, 1]] as const) {
    const line = z + side * 0.7;
    b.box(-26, 26, 0, 0.015, Math.min(z, z + side * 0.4), Math.max(z, z + side * 0.4), 'cream', TRIM);
    b.box(-26, 26, 0, 0.015, line - 0.12, line + 0.12, 'mustard', TRIM);
  }
  // Tiled dado and picture rail round the train shed.
  b.box(-26, 26, 0, 1.2, 23.95, 24, 'teal', TRIM);
  b.box(-26, 26, 1.2, 1.32, 23.92, 24, 'mustard', TRIM);
  b.box(-26, 26, 4.6, 5.1, 23.94, 24, 'darkRed', TRIM);
  for (const s of [-1, 1]) {
    const x = (d: number): [number, number] => (s < 0 ? [-26, -26 + d] : [26 - d, 26]);
    for (const [z0, z1] of [[-6, 2], [6, 13], [17, 24]] as const) {
      b.box(...x(0.05), 0, 1.2, z0, z1, 'teal', TRIM);
      b.box(...x(0.08), 1.2, 1.32, z0, z1, 'mustard', TRIM);
    }
    b.box(...x(0.06), 4.6, 5.1, -6, 24, 'darkRed', TRIM);
    // Surrounds of the tunnel mouths.
    for (const z of [2, 13]) {
      b.box(...x(0.14), 3, 3.6, z - 0.4, z + 4.4, 'navy', TRIM);
      b.box(...x(0.14), 0, 3, z - 0.4, z, 'navy', TRIM);
      b.box(...x(0.14), 0, 3, z + 4, z + 4.4, 'navy', TRIM);
      b.add('sphere', [0.36, 0.36, 0.36], [s * 25.8, 3.95, z + 2], 'red', GLOW);
    }
  }
}

function tracks(b: Builder): void {
  // Rails and sleepers are flush decoration, so nobody trips.
  for (const z of [4, 15]) {
    for (const side of [-0.75, 0.75]) {
      b.box(-32, 32, BED, BED + 0.09, z + side - 0.05, z + side + 0.05, 'steel', { ...TRIM, surface: 'metal' });
    }
    for (let x = -31; x <= 31; x += 1.6) {
      if (z === 4 && Math.abs(x) < 17) continue;
      b.box(x - 0.14, x + 0.14, BED, BED + 0.035, z - 1.2, z + 1.2, 'brown', TRIM);
    }
  }
  // Board crossings, with full-width ramps down to the bed.
  const crossing = (x0: number, x1: number, z: number) => {
    b.box(x0, x1, BED, 0, z, z + 4, 'brown');
    for (let x = x0 + 0.25; x < x1; x += 0.5) b.box(x - 0.02, x + 0.02, 0, 0.012, z, z + 4, 'darkBrown', TRIM);
  };
  const ramp = (xLow: number, xHigh: number, z: number) => b.add(
    'wedge', [4, -BED, Math.abs(xHigh - xLow)], [(xLow + xHigh) / 2, BED / 2, z + 2], 'darkBrown',
    { rot: [0, (Math.sign(xHigh - xLow) * PI) / 2, 0] },
  );
  crossing(-17, -14.55, 2);
  ramp(-20, -17, 2);
  crossing(14.55, 17, 2);
  ramp(20, 17, 2);
  crossing(6, 9, 13);
  ramp(3, 6, 13);
  ramp(12, 9, 13);

  // Works wagon on the far track.
  b.box(-15, -9, BED + 0.35, -0.1, 13.7, 16.3, 'olive');
  b.box(-14.8, -9.2, BED, BED + 0.35, 14, 16, 'charcoal');
  for (const x of [-14, -10]) for (const z of [13.85, 16.15]) {
    b.add('cylinder', [0.6, 0.12, 0.6], [x, BED + 0.3, z], 'steel', { solid: false, rot: [PI / 2, 0, 0], seg: 12 });
  }
}

function tunnels(b: Builder): void {
  // West: a loop joining both tracks.
  b.wall('z', -32.25, 1.5, 17.5, BED, 3.5, 'steel', [], 0.5);
  b.wall('x', 1.75, -32, -26.5, BED, 3.5, 'steel', [], 0.5);
  b.wall('x', 17.25, -32, -26.5, BED, 3.5, 'steel', [], 0.5);
  b.box(-32, -26.5, 3.2, 3.5, 2, 17, 'charcoal');
  // East: the same, plus a ramp north to the maintenance room.
  b.wall('z', 32.25, -16.5, 17.5, BED, 3.5, 'steel', [], 0.5);
  b.wall('x', -16.25, 26.5, 32, BED, 3.5, 'steel', [], 0.5);
  b.wall('x', 17.25, 26.5, 32, BED, 3.5, 'steel', [], 0.5);
  b.box(26.5, 32, 3.2, 3.5, -16, 17, 'charcoal');
  b.box(26.5, 32, BED, 0, -16, -2, 'grey');
  b.add('wedge', [5.5, -BED, 4], [29.25, BED / 2, 0], 'grey', { rot: [0, PI, 0] });
  // Ribs and cables.
  for (const [x, zs] of [[-31.9, [4, 8, 12, 16]], [31.9, [-14, -10, -6, -2, 4, 8, 12, 16]]] as const) {
    const [x0, x1] = x < 0 ? [-32, -31.8] : [31.8, 32];
    for (const z of zs) b.box(x0, x1, BED, 3.2, z - 0.15, z + 0.15, 'navy', { solid: false });
    const from = x < 0 ? 2 : -16;
    b.box(x0 + 0.05, x1 - 0.05, 2.2, 2.3, from, 17, 'red', TRIM);
    b.box(x0 + 0.05, x1 - 0.05, 2.4, 2.5, from, 17, 'mustard', TRIM);
  }
}

function train(b: Builder): void {
  const F = 0.04, TOP = 2.9, ZN = 2.1, ZS = 5.9;
  b.box(-14.55, 14.55, BED, F, 2.03, 5.97, 'charcoal');
  b.box(-14.55, 14.55, TOP, TOP + 0.2, 2.03, 5.97, 'steel');
  b.box(-14.2, 14.2, TOP + 0.2, TOP + 0.38, 2.7, 5.3, 'grey');
  const doors = [-11.3, -7.5, -3.7, 3.7, 7.5, 11.3];
  for (const z of [ZN, ZS]) {
    const out = z === ZN ? -1 : 1;
    let x = -14.55;
    for (const door of [...doors, null]) {
      const x1 = door === null ? 14.55 : door - 0.85;
      b.box(x, x1, F, 0.95, z - 0.06, z + 0.06, 'red');
      b.box(x, x1, 0.95, 1.95, z - 0.03, z + 0.03, 'sky', { surface: 'glass', shadow: false });
      b.box(x, x1, 1.95, TOP, z - 0.06, z + 0.06, 'cream');
      b.box(x, x1, 0.78, 0.9, z + out * 0.06 - 0.01, z + out * 0.06 + 0.01, 'mustard', TRIM);
      for (const post of [x + 0.06, x1 - 0.06]) b.box(post - 0.06, post + 0.06, 0.95, 1.95, z - 0.06, z + 0.06, 'red');
      if (door !== null) {
        b.box(x1, door + 0.85, 2.4, TOP, z - 0.06, z + 0.06, 'cream');
        x = door + 0.85;
      }
    }
    // Bellows between the cars.
    b.box(-0.6, 0.6, F, TOP, z - 0.07, z + 0.07, 'charcoal');
  }
  // Partition between the cars, with a wide opening.
  for (const [z0, z1] of [[2.16, 3.2], [4.8, 5.84]] as const) b.box(-0.08, 0.08, F, TOP, z0, z1, 'teal');
  b.box(-0.08, 0.08, 2.4, TOP, 3.2, 4.8, 'teal');
  // Cab ends.
  for (const s of [-1, 1]) {
    const x0 = Math.min(s * 14.55, s * 14.43), x1 = Math.max(s * 14.55, s * 14.43);
    b.box(x0, x1, F, 1.2, 2.16, 5.84, 'red');
    b.box(x0 + 0.03, x1 - 0.03, 1.2, 2.2, 2.16, 5.84, 'sky', { surface: 'glass', shadow: false });
    b.box(x0, x1, 2.2, TOP, 2.16, 5.84, 'cream');
    b.box(x0, x1, 1.2, 2.2, 3.93, 4.07, 'red');
    for (const z of [2.8, 5.2]) b.add('sphere', [0.24, 0.36, 0.36], [s * 14.56, 0.75, z], 'cream', GLOW);
    b.add('cylinder', [0.7, 0.06, 0.7], [s * 14.57, 0.75, 4], 'mustard', { ...TRIM, surface: 'metal', rot: [0, 0, PI / 2], seg: 12 });
  }
  // Longitudinal seats between the doors, and strip lights.
  for (const [x0, x1] of [[-14, -12.4], [-10.2, -8.6], [-6.4, -4.8], [4.8, 6.4], [8.6, 10.2], [12.4, 14]] as const) {
    for (const s of [-1, 1]) {
      const a = 4 + s * 1.84, c = 4 + s * 1.34, back = 4 + s * 1.72;
      b.box(x0, x1, F, F + 0.45, Math.min(a, c), Math.max(a, c), 'olive');
      b.box(x0, x1, F + 0.45, F + 0.9, Math.min(a, back), Math.max(a, back), 'olive');
    }
  }
  for (const x of [-10, -5, 5, 10]) b.box(x - 1.2, x + 1.2, TOP - 0.05, TOP, 3.9, 4.1, 'cream', GLOW);
}

function footbridgeAndStairs(b: Builder): void {
  // Grand stairs from the ticket hall to platform one.
  for (const s of [-1, 1]) {
    b.box(Math.min(s * 9, s * 12), Math.max(s * 9, s * 12), UP - 0.3, UP, -6, -3, 'paper');
    b.stairsX(s * 19, s * 12, 0, UP, -6, -3, [-3.06]);
    b.rail('x', -3.06, Math.min(s * 9, s * 12), Math.max(s * 9, s * 12), UP);
    b.rail('z', s * 9.06, -6, -3, UP);
    b.post(s * 9.4, -3.4, 0, UP - 0.3, 0.4, 'navy', { seg: 8 });
  }
  // Footbridge to the island and to platform three.
  b.box(-2, 2, UP - 0.3, UP, -6, 22, 'paper');
  for (const x of [-2.02, 2.02]) b.box(x - 0.03, x + 0.03, UP - 0.55, UP + 0.02, -6, 22, 'darkRed', TRIM);
  b.rail('z', 1.94, -6, 8, UP);
  b.rail('z', 1.94, 11, 22, UP);
  b.rail('z', -1.94, -6, 19, UP);
  b.rail('x', 21.94, -2, 2, UP);
  b.stairsX(9, 2, 0, UP, 8, 11, [8.06, 10.94]);
  b.stairsX(-9, -2, 0, UP, 19, 22, [19.06, 21.94]);
  for (const [x, z] of [[-1.6, 1], [1.6, 1], [-1.6, 7], [-1.6, 12], [1.6, 18], [1.6, 21.6]] as const) {
    b.post(x, z, 0, UP - 0.3, 0.4, 'navy', { seg: 8 });
  }
  // Gallery edge.
  for (const [x0, x1] of [[-26, -12], [-9, -2], [2, 9], [12, 26]] as const) b.rail('x', -6.06, x0, x1, UP);
  b.box(-26, -12, UP - 0.32, UP + 0.02, -6, -5.94, 'darkRed', TRIM);
  b.box(12, 26, UP - 0.32, UP + 0.02, -6, -5.94, 'darkRed', TRIM);
}

function serviceLevel(b: Builder): void {
  const H = UP - 0.3;
  // North rooms: lost property, confiscated furniture, boiler room.
  b.wall('x', -16, -26, 22, 0, H, 'teal', [
    { a: -22, b: -20 }, { a: -13, b: -11 }, { a: -5, b: -3 }, { a: 3, b: 5 }, { a: 10, b: 12 }, { a: 18, b: 20 },
  ]);
  b.wall('z', -10, -24, -16.15, 0, H, 'mustard', [{ a: -21, b: -19.2 }]);
  b.wall('z', 8, -24, -16.15, 0, H, 'darkRed', [{ a: -21, b: -19.2 }]);
  b.wall('z', 22, -24, -16, 0, H, 'steel');
  // Newsagent (west) and maintenance room (east).
  for (const s of [-1, 1]) {
    const span = (p: number, q: number) => ({ a: Math.min(s * p, s * q), b: Math.max(s * p, s * q) });
    const ink = s < 0 ? 'orange' : 'olive';
    b.wall('x', -13, Math.min(s * 14, s * 26), Math.max(s * 14, s * 26), 0, H, ink, [span(16, 18)]);
    b.wall('z', s * 14, -13.15, -6, 0, H, ink, [{ a: -10.5, b: -8.5 }]);
    b.wall('x', -6.15, Math.min(s * 14.15, s * 26), Math.max(s * 14.15, s * 26), 0, H, ink, [
      span(22, 24), { ...span(19.6, 21.4), lo: 1.1, hi: 2.3, glass: true },
    ]);
  }
  // Undercroft columns.
  for (const x of [-12, -6, 6, 12]) b.column(x, -6.6, 0, H, 'red');
  for (const x of [-6, 6]) b.column(x, -11.5, 0, H, 'red');
  // Staff stairs in the north-east corner.
  b.add('wedge', [4, UP, 7], [24, UP / 2, -18.5], 'grey', { rot: [0, PI, 0] });
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16;
    b.add('box', [3.7, 0.03, 0.22], [24, UP * t, -15 - 7 * t], 'charcoal', { ...TRIM, rot: [Math.atan2(UP, 7), 0, 0] });
  }

  // Boiler, pipes and gauge.
  b.add('cylinder', [2, 4.4, 2], [15, 1.15, -22.6], 'darkRed', { rot: [0, 0, PI / 2], seg: 14, surface: 'metal' });
  for (const x of [13.2, 15, 16.8]) {
    b.add('cylinder', [2.1, 0.14, 2.1], [x, 1.15, -22.6], 'mustard', { solid: false, rot: [0, 0, PI / 2], seg: 14, surface: 'metal' });
  }
  b.box(12.8, 17.2, 0, 0.4, -23.5, -21.7, 'charcoal');
  b.post(14, -22.8, 2, H, 0.5, 'steel', { surface: 'metal' });
  b.add('cylinder', [0.6, 0.1, 0.6], [15, 1.4, -21.56], 'cream', { ...GLOW, rot: [PI / 2, 0, 0], seg: 12 });
  b.box(8.15, 21.85, 3.2, 3.4, -20.6, -20.4, 'orange', { solid: false, surface: 'metal' });
  b.box(8.15, 21.85, 3.2, 3.4, -20.1, -19.9, 'steel', { solid: false, surface: 'metal' });

  // Lost property shelves: open bays deep enough to hide in.
  for (const x of [-24, -18.5, -13.5]) {
    b.box(x - 1.1, x + 1.1, 1.3, 1.38, -24, -23.1, 'brown');
    b.box(x - 1.1, x + 1.1, 2.3, 2.38, -24, -23.1, 'brown');
    for (const e of [-1.1, 1.04]) b.box(x + e, x + e + 0.06, 0, 2.38, -24, -23.1, 'darkBrown');
  }
  // Counters.
  b.box(-20, -14.5, 0, 1, -19.7, -19.1, 'brown');
  b.box(-20.1, -14.4, 1, 1.06, -19.8, -19, 'mustard');
  b.box(-25.8, -21, 0, 0.9, -11.4, -10.8, 'brown');
  b.box(-25.8, -20.9, 0.9, 0.96, -11.5, -10.7, 'cream');
  // Maintenance workbench.
  b.box(19.5, 24.5, 0.85, 0.95, -12.75, -12, 'brown');
  for (const x of [19.6, 24.3]) b.box(x, x + 0.1, 0, 0.85, -12.7, -12.05, 'darkBrown');
}

function upperFloor(b: Builder): void {
  // Partition walls.
  b.wall('z', -14, -24, -6, UP, 9, 'cream', [{ a: -20, b: -18 }, { a: -11, b: -9 }]);
  b.wall('z', 14, -24, -6, UP, 9, 'cream', [{ a: -21, b: -19 }, { a: -11, b: -9 }]);
  b.wall('x', -14, 14.15, 26, UP, 8, 'olive', [{ a: 16.5, b: 18.5 }]);
  b.wall('z', 22, -24, -14.15, UP, 8, 'olive', [{ a: -23.8, b: -22.2 }]);
  // Hall dado.
  const dado = (x0: number, spans: [number, number][]) => {
    for (const [z0, z1] of spans) {
      b.box(x0, x0 + 0.05, UP, UP + 1.2, z0, z1, 'darkRed', TRIM);
      b.box(x0, x0 + 0.05, UP + 1.2, UP + 1.3, z0, z1, 'mustard', TRIM);
    }
  };
  dado(-13.85, [[-24, -20], [-18, -11], [-9, -6.4]]);
  dado(13.8, [[-24, -21], [-19, -11], [-9, -6.4]]);
  for (const x of [-13.4, -8.5, 8.5, 13.4]) b.column(x, -6.7, UP, 9, 'red');
  for (const s of [-1, 1]) b.column(s * 20, -6.7, UP, 8, 'teal');

  // Floor finishes: a carpet of authority from the counters to the bridge.
  b.box(-1.4, 1.4, UP, UP + 0.012, -18.6, -6, 'red', TRIM);
  for (const x of [-1.4, 1.25]) b.box(x, x + 0.15, UP, UP + 0.016, -18.6, -6, 'mustard', TRIM);
  for (const z of [-17.5, -7.5]) b.box(-13, 13, UP, UP + 0.008, z - 0.15, z + 0.15, 'teal', TRIM);
  for (const x of [-13, 12.7]) b.box(x, x + 0.3, UP, UP + 0.008, -17.35, -7.65, 'teal', TRIM);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) {
    if ((i + j) % 2) b.box(-26 + i * 2, -24 + i * 2, UP, UP + 0.01, -24 + j * 2, -22 + j * 2, 'teal', TRIM);
  }
  b.box(15, 21.5, UP, UP + 0.012, -23, -15, 'darkRed', TRIM);
  b.box(15.5, 24.5, UP, UP + 0.012, -12.5, -8, 'navy', TRIM);

  // Ticket office: four windows, one queue.
  b.box(-7, 7, UP, UP + 1.05, -19.3, -18.8, 'darkRed');
  b.box(-7.1, 7.1, UP + 1.05, UP + 1.12, -19.45, -18.65, 'mustard', { surface: 'metal' });
  for (const x of [-6.9, -3.5, 0, 3.5, 6.9]) b.box(x - 0.12, x + 0.12, UP + 1.12, UP + 2.8, -19.2, -18.9, 'brown');
  b.box(-7.1, 7.1, UP + 2.8, UP + 3.1, -19.45, -18.65, 'brown');
  for (const s of [-1, 1]) b.wall('z', s * 7.1, -24, -18.65, UP, UP + 3.1, 'brown', [{ a: -22.8, b: -21 }]);
  // Departures board: every train is on time.
  b.box(-5, 5, UP + 3.1, UP + 4.7, -19.25, -18.95, 'black', { solid: false });
  b.box(-5.15, 5.15, UP + 4.7, UP + 4.85, -19.3, -18.9, 'mustard', { ...TRIM, surface: 'metal' });
  [1.9, 1.3, 2.2, 1.6, 2].forEach((width, row) => {
    const y = UP + 3.28 + row * 0.27;
    b.box(-4.7, -4.1, y, y + 0.13, -18.95, -18.92, 'cream', GLOW);
    b.box(-3.8, -3.8 + width, y, y + 0.13, -18.95, -18.92, 'mustard', GLOW);
    b.box(-0.6, 0.6 + width / 4, y, y + 0.13, -18.95, -18.92, 'mustard', GLOW);
    b.box(3.2, 4.6, y, y + 0.13, -18.95, -18.92, 'orange', GLOW);
  });

  // The Unknown Armchair, monument to furniture everywhere.
  const gold = { surface: 'metal' } as const;
  b.box(-1.5, 1.5, UP, UP + 0.3, -14.5, -11.5, 'charcoal');
  b.box(-1.15, 1.15, UP + 0.3, UP + 1.3, -14.15, -11.85, 'cream');
  b.box(-1.2, 1.2, UP + 1.3, UP + 1.42, -14.2, -11.8, 'mustard', gold);
  const y = UP + 1.42;
  b.box(-0.8, 0.8, y + 0.2, y + 0.75, -13.7, -12.2, 'mustard', gold);
  b.box(-0.8, 0.8, y + 0.75, y + 2, -13.8, -13.4, 'mustard', gold);
  b.add('cylinder', [1.6, 0.4, 0.7], [0, y + 2, -13.6], 'mustard', { rot: [PI / 2, 0, 0], seg: 14, ...gold });
  for (const s of [-1, 1]) {
    b.box(s * 0.92 - 0.17, s * 0.92 + 0.17, y + 0.2, y + 1.15, -13.7, -12.1, 'mustard', gold);
    b.add('cylinder', [0.44, 1.6, 0.44], [s * 0.92, y + 1.15, -12.9], 'mustard', { rot: [PI / 2, 0, 0], ...gold });
    for (const z of [-13.5, -12.3]) b.post(s * 0.8, z, y, y + 0.2, 0.2, 'brown');
  }

  // Tea room bar and back shelves.
  b.box(-22.5, -16.5, UP, UP + 1, -21.6, -21, 'darkRed');
  b.box(-22.6, -16.4, UP + 1, UP + 1.06, -21.7, -20.9, 'cream');
  b.box(-23, -16, UP + 1.4, UP + 1.48, -24, -23.6, 'brown');
  b.box(-23, -16, UP + 2.1, UP + 2.18, -24, -23.6, 'brown');
  // Main doors, sealed for everybody's convenience.
  for (const x of [-10.5, 10.5]) {
    b.box(x - 1.6, x + 1.6, UP, UP + 3, -24, -23.9, 'brown', TRIM);
    b.box(x - 1.75, x + 1.75, UP + 3, UP + 3.2, -24, -23.8, 'mustard', { ...TRIM, surface: 'metal' });
    for (const s of [-0.8, 0.8]) b.box(x + s - 0.5, x + s + 0.5, UP + 1.6, UP + 2.6, -23.9, -23.87, 'cream', GLOW);
  }
}

function southRooms(b: Builder): void {
  // Parcels office (west) and signal cabin (east).
  for (const s of [-1, 1]) {
    const span = (p: number, q: number) => ({ a: Math.min(s * p, s * q), b: Math.max(s * p, s * q) });
    const ink = s < 0 ? 'mustard' : 'red';
    b.wall('x', 19.5, Math.min(s * 15, s * 26), Math.max(s * 15, s * 26), 0, 3, ink, [
      span(18, 20), { ...span(21.5, 24.5), lo: 1, hi: 2.3, glass: true },
    ]);
    b.wall('z', s * 15, 19.35, 24, 0, 3, ink, [{ a: 21, b: 22.8 }]);
    b.box(Math.min(s * 14.6, s * 26), Math.max(s * 14.6, s * 26), 3, 3.2, 19.1, 24, 'navy');
  }
  // Signal levers and board.
  b.box(18, 24, 0, 0.8, 23.4, 24, 'steel');
  for (let i = 0; i < 9; i++) {
    const x = 18.6 + i * 0.6;
    b.box(x - 0.04, x + 0.04, 0.8, 1.5, 23.55, 23.63, i % 3 ? 'red' : 'mustard', TRIM);
    b.add('sphere', [0.14, 0.14, 0.14], [x, 1.55, 23.59], 'cream', TRIM);
  }
  b.box(18.5, 23.5, 1.8, 2.8, 23.9, 24, 'black', TRIM);
  for (let i = 0; i < 6; i++) {
    b.add('sphere', [0.14, 0.14, 0.1], [19.1 + i * 0.76, 2.1 + (i % 3) * 0.2, 23.88], i % 2 ? 'red' : 'mustard', GLOW);
  }
  // Parcel racks.
  b.box(-25.9, -21, 1.2, 1.28, 23.2, 24, 'brown');
  for (const x of [-25.9, -23.5, -21.1]) b.box(x, x + 0.1, 0, 1.2, 23.2, 24, 'darkBrown');
}

function island(b: Builder): void {
  // Walk-through tea kiosk.
  b.wall('z', -14, 8, 11, 0, 2.9, 'orange', [{ a: 8.7, b: 10.3, hi: 2.4 }], 0.2);
  b.wall('z', -20, 8, 11, 0, 2.9, 'orange', [{ a: 8.7, b: 10.3, hi: 2.4 }], 0.2);
  for (const z of [8.1, 10.9]) {
    b.wall('x', z, -19.9, -14.1, 0, 2.9, 'orange', [{ a: -19, b: -15, lo: 1, hi: 2.3 }], 0.2);
    b.box(-19.1, -14.9, 1, 1.05, z - 0.22, z + 0.22, 'cream');
    const s = z < 9 ? -1 : 1;
    for (let i = 0; i < 5; i++) {
      b.add('box', [0.8, 0.05, 0.9], [-18.6 + i * 0.8, 2.45, z + s * 0.5], i % 2 ? 'cream' : 'red', { solid: false, rot: [s * 0.35, 0, 0] });
    }
  }
  b.box(-20.3, -13.7, 2.9, 3.1, 7.7, 11.3, 'darkRed');
  // Canopies and planters.
  for (const x of [-23.5, 12.5, 23]) {
    b.column(x, 9.5, 0, 3.6, 'teal');
    b.box(x - 2, x + 2, 3.6, 3.75, 7.4, 11.6, 'navy');
    b.box(x - 1.2, x + 1.2, 3.55, 3.6, 8.6, 8.8, 'cream', GLOW);
  }
  for (const x of [16, 19.5]) {
    b.box(x - 1.3, x + 1.3, 0, 0.45, 9, 10, 'cream');
    b.box(x - 1.15, x + 1.15, 0.45, 0.47, 9.15, 9.85, 'darkBrown', TRIM);
  }
}

function roof(b: Builder): void {
  // Glass barrel vault over the platforms: half an ellipse in six facets.
  const pts = Array.from({ length: 7 }, (_, i) => {
    const t = (i * PI) / 6;
    return { z: 9 - 15 * Math.cos(t), y: 8 + 5 * Math.sin(t) };
  });
  for (let i = 0; i < 6; i++) {
    const p = pts[i]!, q = pts[i + 1]!;
    const length = Math.hypot(q.z - p.z, q.y - p.y), tilt = -Math.atan2(q.y - p.y, q.z - p.z);
    const y = (p.y + q.y) / 2, z = (p.z + q.z) / 2;
    b.add('box', [52, 0.06, length], [0, y, z], 'sky', { solid: false, shadow: false, surface: 'glass', rot: [tilt, 0, 0] });
    for (let x = -26; x <= 26; x += 6.5) {
      b.add('box', [0.32, 0.4, length + 0.1], [x, y, z], 'navy', { solid: false, rot: [tilt, 0, 0] });
    }
    if (i > 0) b.box(-26, 26, p.y - 0.1, p.y + 0.1, p.z - 0.1, p.z + 0.1, 'navy', { solid: false });
  }
  for (const s of [-1, 1]) {
    b.add('cylinder', [10, 0.08, 30], [s * 26.1, 8, 9], 'sky', { solid: false, shadow: false, surface: 'glass', rot: [0, 0, PI / 2], seg: 12 });
    for (const z of [1.5, 9, 16.5]) b.box(s * 26.1 - 0.1, s * 26.1 + 0.1, 8, z === 9 ? 13 : 12.2, z - 0.12, z + 0.12, 'navy', { solid: false });
  }
  for (let x = -19.5; x <= 19.5; x += 6.5) b.box(x - 0.3, x + 0.3, Math.abs(x) > 15 ? 3.2 : 0, 8, 23.75, 24, 'navy');
  b.box(-26.5, 26.5, 8, 8.4, 23.8, 24.5, 'mustard');
  b.box(-26.5, 26.5, 8, 9, -6.4, -5.9, 'mustard');

  // Flat roofs over the wings; a skylight over the ticket hall.
  b.box(-26.5, -14.15, 8, 8.3, -24.5, -6.4, 'teal');
  b.box(14.15, 26.5, 8, 8.3, -24.5, -6.4, 'teal');
  b.box(-14.15, 14.15, 9, 9.3, -24.5, -20, 'cream');
  b.box(-14.15, 14.15, 9, 9.3, -10, -5.9, 'cream');
  b.box(-14.15, -8, 9, 9.3, -20, -10, 'cream');
  b.box(8, 14.15, 9, 9.3, -20, -10, 'cream');
  b.box(-8, 8, 9.1, 9.16, -20, -10, 'sky', { solid: false, shadow: false, surface: 'glass' });
  for (const x of [-4, 0, 4]) b.box(x - 0.1, x + 0.1, 9, 9.3, -20, -10, 'mustard', { solid: false });
  b.box(-8, 8, 9.01, 9.29, -15.1, -14.9, 'mustard', { solid: false });
}

function lighting(b: Builder): Lamp[] {
  const lamps: Lamp[] = [];
  const lamp = (x: number, y: number, z: number, color: string, intensity: number, range: number) => {
    lamps.push({ pos: [x, y, z], color, intensity, range });
  };
  const WARM = '#ffd9a0', COOL = '#d8efe6', RED = '#ff8a66';
  // Globes hung on long rods under the vault.
  for (const [x, z] of [[-16, 0], [16, 0], [-10, 11.9], [12, 6.9], [-13, 18], [13, 18]] as const) {
    const top = 8 + 5 * Math.sqrt(1 - ((z - 9) / 15) ** 2) - 0.1;
    b.post(x, z, 5.3, top, 0.05, 'charcoal', TRIM);
    b.add('sphere', [0.7, 0.7, 0.7], [x, 5, z], 'cream', { ...GLOW, seg: 12 });
    b.add('cone', [0.9, 0.35, 0.9], [x, 5.4, z], 'red', TRIM);
    lamp(x, 4.6, z, WARM, 22, 16);
  }
  // Ceiling plates on the service level.
  for (const [x, z, color] of [
    [-19, -20.5, WARM], [-1, -19, WARM], [12, -18.5, RED], [0, -9.5, WARM], [-20, -9, WARM], [20, -9, COOL], [24, -13.6, COOL], [-20, -14.5, WARM],
  ] as const) {
    b.post(x, z, 3.6, 3.7, 0.7, 'cream', { ...GLOW, seg: 12 });
    lamp(x, 2.7, z, color, 11, 12);
  }
  // Upper rooms.
  for (const [x, z] of [[-20, -14], [18, -19], [20, -10]] as const) {
    b.post(x, z, 7.3, 8, 0.05, 'charcoal', TRIM);
    b.add('sphere', [0.6, 0.6, 0.6], [x, 7, z], 'cream', { ...GLOW, seg: 12 });
    lamp(x, 6.6, z, WARM, 18, 13);
  }
  for (const x of [-10, 10]) {
    b.post(x, -13, 7.5, 9, 0.06, 'charcoal', TRIM);
    b.add('torus', [1.8, 0.2, 1.8], [x, 7.4, -13], 'mustard', { ...TRIM, surface: 'metal', seg: 14 });
    b.add('sphere', [0.9, 0.7, 0.9], [x, 7.4, -13], 'cream', { ...GLOW, seg: 12 });
    lamp(x, 6.8, -13, WARM, 22, 15);
  }
  // Tunnels, parcels office and signal cabin.
  for (const [x, y, z, color] of [
    [-29, 3.1, 9.5, RED], [29, 3.1, 9.5, RED], [29, 3.1, -8, WARM], [-20, 2.95, 22, WARM], [20, 2.95, 22, COOL],
  ] as const) {
    b.box(x - 0.6, x + 0.6, y, y + 0.09, z - 0.12, z + 0.12, 'cream', GLOW);
    lamp(x, y - 0.7, z, color, 10, 12);
  }

  // The approved time, everywhere.
  b.clock(0, 6.4, 23.74, PI, 2.4);
  b.clock(-25.95, 6.6, 9, PI / 2, 2.2);
  b.clock(25.95, 6.6, 9, -PI / 2, 2.2);
  b.clock(0, 8.5, -5.9, 0, 0.9);
  return lamps;
}

const builder = new Builder();
foundations(builder);
tracks(builder);
tunnels(builder);
train(builder);
footbridgeAndStairs(builder);
serviceLevel(builder);
upperFloor(builder);
southRooms(builder);
island(builder);
roof(builder);
const lamps = lighting(builder);

const poster = (x: number, y: number, z: number, yaw: number, art: number, height = 2.1): Poster => ({
  pos: [x, y, z], yaw, width: height * 0.7, height, art,
});

const posters: Poster[] = [
  // Platform three, facing the tracks.
  ...[-11.5, -9, 3.3, 9.5, 11.5].map((x, i) => poster(x, 2.9, 23.9, PI, i * 3 + 2, 2.4)),
  // End walls.
  poster(-25.9, 2.9, -2, PI / 2, 0, 2.4), poster(25.9, 2.9, -2, -PI / 2, 8, 2.4),
  poster(-25.9, 2.9, 9.5, PI / 2, 4, 2.4), poster(25.9, 2.9, 9.5, -PI / 2, 3, 2.4),
  // Ticket hall and tea room.
  poster(-13.78, 6.6, -14.5, PI / 2, 9), poster(13.78, 6.6, -15, -PI / 2, 1),
  poster(-14.22, 6.3, -14.5, -PI / 2, 5), poster(-25.96, 6.2, -12, PI / 2, 6),
  // Offices and waiting room.
  poster(18, 6.2, -23.96, 0, 4, 1.8), poster(25.96, 6.2, -10, -PI / 2, 7),
  // Service level.
  poster(-8, 1.95, -15.8, 0, 2, 1.8), poster(0, 1.95, -15.8, 0, 0, 1.8), poster(7.5, 1.95, -15.8, 0, 7, 1.8),
  poster(-25.96, 1.9, -14.5, PI / 2, 1, 1.6), poster(-2, 1.95, -23.96, 0, 3, 1.8),
  // Tunnels.
  poster(-26.56, 1.4, 9.5, -PI / 2, 8, 1.8), poster(26.56, 1.4, 9.5, PI / 2, 0, 1.8),
];

const spawn = (x: number, y: number, z: number, yawDegrees: number): Spawn => ({ pos: [x, y, z], yaw: (yawDegrees * PI) / 180 });

export const metro: MapDef = {
  id: 'metro',
  name: 'Central Station',
  tagline: 'Every train is on time by decree',
  description:
    'A glass-roofed terminus with a walk-through train, a tea room, two tracks and a warren of service rooms. Mind the gap; the gap minds you.',
  suggestedPlayers: [6, 16],
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.paper, fogNear: 45, fogFar: 150,
    sunColor: '#ffe9bd', sunIntensity: 2.3, sunDir: [0.4, 1, 0.3],
    ambientSky: INK.cream, ambientGround: INK.tan, ambientIntensity: 1.1,
  },
  bounds: { min: [-33, -2, -25], max: [33, 14, 25] },
  killY: -6,
  pieces: builder.pieces,
  props: METRO_PROPS,
  posters,
  lamps,
  spawns: {
    props: [
      spawn(-22, 0, -1, 270), spawn(22, 0, -1, 90), spawn(-6, 0, -2, 180), spawn(6, 0, -9, 180),
      spawn(-11.5, 0, 9.5, 270), spawn(21.2, 0, 7.4, 90), spawn(-12, 0, 20, 90), spawn(11, 0, 20.5, 90),
      spawn(-17, 0, 21.5, 90), spawn(17, 0, 21.2, 270), spawn(-17, 0, -17.6, 90), spawn(-3, 0, -19, 180),
      spawn(20, 0, -18, 90), spawn(29, 0, -9, 180), spawn(-29, BED, 9.5, 90), spawn(7.5, 0.04, 4, 90),
    ],
    hunters: [-7.5, -5.5, -3.5, -2.2, 2.2, 3.5, 5.5, 7.5].map((x) => spawn(x, UP, -9, 180)),
  },
};
