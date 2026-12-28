/** The harbour's water side: quays, container yard, pier, ship, breakwater and the bed at low tide. */
import { type HarbourBuilder, BED, BRIDGE, DECK, GLOW, HOLD, SAND, SEA, TRAWLER, TRIM } from './harbour_build.ts';
import type { InkName } from '../palette.ts';

const PI = Math.PI;
/** Thick enough that nothing below the floor counts as another floor. */
const DEEP = -5;

export function ground(b: HarbourBuilder): void {
  b.box(-50.6, 50.6, DEEP, 0, -40.6, 0, 'grey');
  b.box(-50.6, -42, DEEP, 0, 0, 40.6, 'grey'); // west quay
  b.box(46, 50.6, DEEP, 0, 0, 40.6, 'grey'); // east quay
  b.box(-42, 46, DEEP, 0, 33, 40.6, 'grey'); // breakwater
  b.box(40, 46, DEEP, 0, 0, 4, 'grey'); // head of the slipway
  b.box(-42, 46, DEEP, BED, 0, 33, 'sky');
  b.add('wedge', [6, -BED, 10], [43, BED / 2, 9], 'steel', { rot: [0, PI, 0] });
  for (const x of [41.6, 44.4]) b.add('box', [0.16, 0.05, 10.2], [x, BED / 2, 9], 'darkBrown', { ...TRIM, rot: [Math.atan2(-BED, 10), 0, 0] });

  // Shallow water, one sheet round everything that stands in it.
  b.box(-42, 46, SEA - 0.02, SEA, 0, 33, 'teal', { solid: false, shadow: false, surface: 'glass' });
  // Open sea, out of bounds.
  b.box(-190, -50.6, SEA - 0.4, SEA, -120, 190, 'teal', TRIM);
  b.box(50.6, 190, SEA - 0.4, SEA, -120, 190, 'teal', TRIM);
  b.box(-50.6, 50.6, SEA - 0.4, SEA, 40.6, 190, 'teal', TRIM);
  for (let i = 0; i < 26; i++) {
    const x = -88 + ((i * 47) % 176), z = 46 + ((i * 29) % 60);
    b.box(x - 2.2, x + 2.2, SEA, SEA + 0.03, z - 0.12, z + 0.12, 'sky', TRIM);
  }

  // Sea walls: too high to climb, even from a crate.
  for (const s of [-1, 1]) {
    b.box(s < 0 ? -50.6 : 50, s < 0 ? -50 : 50.6, 0, 2.9, 0, 40.6, 'cream');
    b.box(s < 0 ? -50.7 : 49.9, s < 0 ? -49.9 : 50.7, 2.9, 3.15, 0, 40.7, 'red');
  }
  b.box(-50, 50, 0, 2.9, 40, 40.6, 'cream');
  b.box(-50.6, 50.6, 2.9, 3.15, 39.9, 40.7, 'red');

  // Coping, warning line, mooring posts and tyre fenders along the main quay.
  const edge = (x0: number, x1: number, z0: number, z1: number) => b.box(x0, x1, 0, 0.014, z0, z1, 'cream', TRIM);
  edge(-42, 40, -0.4, 0);
  edge(-42.4, -42, 0, 33);
  edge(46, 46.4, 4, 33);
  edge(-42, 46, 33, 33.4);
  for (let x = -41; x < 40; x += 2) b.box(x, x + 1, 0, 0.014, -1.1, -0.8, 'mustard', TRIM);
  for (let x = -38; x < 40; x += 6.5) {
    if (x > -15 && x < -5) continue;
    b.add('torus', [0.9, 0.26, 0.9], [x, -0.7, 0.14], 'black', { solid: false, rot: [PI / 2, 0, 0] });
  }
  // Asphalt in the yards, joints in the paving.
  for (const [x0, x1] of [[-48, -20], [16, 48]] as const) b.box(x0, x1, 0, 0.01, -16.4, -1.4, 'steel', TRIM);
  for (const [x0, x1] of [[-22, -12], [12, 20]] as const) b.box(x0 + 1.6, x1 - 1.6, 0, 0.01, -39, -17.4, 'steel', TRIM);
  for (let z = -36; z < -18; z += 4) b.box(-17.1, -16.9, 0.01, 0.018, z, z + 2, 'cream', TRIM);
  for (let x = -40; x < 46; x += 5) b.box(x - 0.03, x + 0.03, 0, 0.012, 33.4, 40, 'steel', TRIM);
  for (let z = 4; z < 33; z += 5) for (const [x0, x1] of [[-46.2, -42.4], [46.4, 50]] as const) b.box(x0, x1, 0, 0.012, z - 0.03, z + 0.03, 'steel', TRIM);
  // Mud showing through the shallows.
  for (const [x, z, w, d] of [[-14, 14, 9, 5], [24, 25, 13, 6], [-36, 4, 7, 4], [40, 18, 6, 5], [3, 20, 7, 5]] as const) {
    b.add('cylinder', [w, 0.02, d], [x, BED + 0.01, z], 'tan', { ...TRIM, seg: 9 });
  }
  // Paving of the square.
  b.box(-14, 14, 0, 0.01, -16, -1.4, 'paper', TRIM);
  for (const x of [-14, 13.7]) b.box(x, x + 0.3, 0, 0.016, -16, -1.4, 'red', TRIM);

  // Ways up from the bed.
  b.stairs('z', 4, 0, BED, 0, -22, -19, 'grey', 'charcoal');
  b.stairs('z', 4, 0, BED, 0, -4, -1, 'grey', 'charcoal');
  b.stairs('x', -38, -42, BED, 0, 26, 28.6, 'grey', 'charcoal');
  b.stairs('z', 29, 33, BED, 0, -31, -28, 'grey', 'charcoal');
  b.stairs('z', 29, 33, BED, 0, 20, 23, 'grey', 'charcoal');
  b.stairs('x', 42, 46, BED, 0, 24, 26.6, 'grey', 'charcoal');
}

export function yard(b: HarbourBuilder): void {
  // West yard.
  b.container(-44, -12.2, 'red', 'navy');
  b.openContainer(-35.5, -12.2, 'teal');
  b.container(-27, -12.2, 'mustard');
  b.openContainer(-46, -7.4, 'orange');
  b.container(-37, -7.4, 'olive', 'red');
  b.container(-28, -7.4, 'navy', 'orange');
  // East yard.
  b.container(17, -12.2, 'teal', 'mustard');
  b.openContainer(37, -12.2, 'red');
  b.openContainer(18, -7, 'navy');
  b.container(38, -7, 'orange', 'olive');
  b.container(28, -8.6, 'red');

  // Gantry crane. The jib reaches over the ship with a crate of regret.
  const legs: InkName = 'mustard';
  for (const x of [26.5, 35.5]) {
    for (const z of [-15, -2.4]) {
      b.box(x - 0.35, x + 0.35, 0.5, 11, z - 0.35, z + 0.35, legs);
      b.box(x - 0.7, x + 0.7, 0, 0.5, z - 0.5, z + 0.5, 'charcoal');
    }
    b.box(x - 0.3, x + 0.3, 10.4, 11.2, -17, 16, legs, { solid: false });
    for (let z = -13; z < 15; z += 4) b.box(x - 0.32, x + 0.32, 10.5, 11.1, z, z + 1, 'charcoal', TRIM);
    b.box(x - 0.15, x + 0.15, 5, 5.4, -15, -2.4, legs, { solid: false });
  }
  for (const z of [-15, -2.4, 15.7]) b.box(26.5, 35.5, 10.5, 11.1, z - 0.3, z + 0.3, legs, { solid: false });
  for (const z of [-15, -2.4]) b.box(23, 39, 0, 0.012, z - 0.06, z + 0.06, 'steel', { ...TRIM, surface: 'metal' });
  b.box(28.8, 33.2, 11.2, 13.4, -7, -3, 'red', { solid: false });
  b.box(29.2, 32.8, 11.9, 12.9, -3, -2.95, 'sky', TRIM);
  b.box(26.2, 35.8, 11.2, 11.6, 7.4, 9.2, 'charcoal', { solid: false });
  b.post(31, 8.3, 9.3, 11.2, 0.08, 'charcoal', TRIM);
  b.box(30, 32, 7.9, 9.3, 7.4, 9.2, 'tan', { solid: false });
  b.box(29.95, 32.05, 8.45, 8.75, 7.35, 9.25, 'red', TRIM);

  // Monument to the Unmoved Anchor.
  b.post(0, -7, 0, 0.3, 4.6, 'charcoal', { seg: 8 });
  b.box(-1.1, 1.1, 0.3, 1.5, -8.1, -5.9, 'red');
  b.box(-1.25, 1.25, 1.5, 1.65, -8.25, -5.75, 'mustard');
  const iron = { surface: 'metal' } as const;
  b.box(-0.22, 0.22, 1.65, 5.2, -7.2, -6.8, 'navy', iron);
  b.box(-1.1, 1.1, 4.3, 4.65, -7.18, -6.82, 'navy', iron);
  b.add('torus', [1.1, 0.24, 1.1], [0, 5.7, -7], 'navy', { solid: false, rot: [PI / 2, 0, 0], seg: 14, ...iron });
  for (const s of [-1, 1]) {
    b.add('box', [1.9, 0.4, 0.4], [s * 0.85, 2.35, -7], 'navy', { rot: [0, 0, s * 0.6], ...iron });
    b.add('cone', [0.9, 0.9, 0.5], [s * 1.7, 3.1, -7], 'navy', { solid: false, rot: [0, 0, -s * 0.2], seg: 4, ...iron });
  }

  // Tea kiosk: tea is mandatory, biscuits are theoretical.
  b.wall('z', 7, -9.8, -6, 0, 2.8, 'red', [{ a: -8.7, b: -7.1, hi: 2.4 }], 0.2);
  b.wall('z', 12, -9.8, -6, 0, 2.8, 'red', [{ a: -8.7, b: -7.1, hi: 2.4 }], 0.2);
  for (const z of [-9.8, -6]) {
    b.wall('x', z, 7, 12, 0, 2.8, 'red', [{ a: 7.8, b: 11.2, lo: 1, hi: 2.3 }], 0.2);
    b.box(7.7, 11.3, 1, 1.05, z - 0.25, z + 0.25, 'cream');
    const s = z < -8 ? -1 : 1;
    for (let i = 0; i < 5; i++) {
      b.add('box', [0.72, 0.05, 0.9], [8.06 + i * 0.72, 2.45, z + s * 0.5], i % 2 ? 'cream' : 'teal', { solid: false, rot: [s * 0.35, 0, 0] });
    }
  }
  b.box(6.7, 12.3, 2.8, 3, -10.1, -5.7, 'navy');
}

export function pier(b: HarbourBuilder): void {
  // Deck on piles; there is a walk underneath.
  b.box(-14, -6, -0.3, 0, 0, 20, 'brown');
  b.box(-18, -4, -0.3, 0, 20, 33, 'brown');
  for (let z = 1; z < 20; z += 1) b.box(-14, -6, 0, 0.012, z - 0.03, z + 0.03, 'darkBrown', TRIM);
  for (let z = 5; z < 20; z += 5) for (const x of [-13.6, -6.4]) b.post(x, z, BED, -0.3, 0.45, 'darkBrown', { seg: 8 });
  for (const z of [20.4, 26.4, 32.4]) for (const x of [-17.6, -11, -4.4]) b.post(x, z, BED, -0.3, 0.45, 'darkBrown', { seg: 8 });
  for (let z = 4; z < 20; z += 5) b.box(-13.8, -6.2, -0.5, -0.3, z - 0.1, z + 0.1, 'darkBrown', { solid: false });

  // Fish stalls. Fish by appointment only.
  for (const [i, z] of [4, 9.4, 14.8].entries()) {
    const west = i % 2 === 0, x = west ? -13.8 : -8.4;
    b.box(x + 0.3, x + 1.9, 0, 0.85, z - 1.3, z + 1.3, 'teal');
    b.box(x + 0.2, x + 2, 0.85, 0.92, z - 1.4, z + 1.4, 'cream');
    for (const [px, pz] of [[0.1, -1.6], [2.1, -1.6], [0.1, 1.6], [2.1, 1.6]] as const) b.post(x + px, z + pz, 0, 2.5, 0.1, 'charcoal');
    for (let k = 0; k < 5; k++) b.box(x - 0.1, x + 2.3, 2.5, 2.58, z - 1.75 + k * 0.7, z - 1.05 + k * 0.7, k % 2 ? 'cream' : 'red', { solid: false });
  }

  // The Loose Lips: a public house where the public is not discussed.
  const W = -16.5, E = -6, N = 22.6, S = 31, H = 3.3;
  b.wall('x', N, W, E, 0, H, 'green', [{ a: -12, b: -10.2 }, { a: -15.6, b: -13.2, lo: 1, hi: 2.3, glass: true }, { a: -9, b: -6.8, lo: 1, hi: 2.3, glass: true }]);
  b.wall('x', S, W, E, 0, H, 'green', [{ a: -9.4, b: -7.6 }, { a: -15.4, b: -11.4, lo: 1, hi: 2.3, glass: true }]);
  b.wall('z', W, N, S, 0, H, 'green', [{ a: 25, b: 29, lo: 1, hi: 2.3, glass: true }]);
  b.wall('z', E, N, S, 0, H, 'green', [{ a: 25.6, b: 27.4 }]);
  b.box(W - 0.4, E + 0.4, H, H + 0.25, N - 0.4, S + 0.4, 'darkRed');
  b.add('wedge', [11.4, 1.8, 4.6], [(W + E) / 2, H + 1.15, 24.5], 'darkRed', { solid: false });
  b.add('wedge', [11.4, 1.8, 4.6], [(W + E) / 2, H + 1.15, 29.1], 'darkRed', { solid: false, rot: [0, PI, 0] });
  b.box(-16, -14.4, 0, 1.05, 25.6, 26.2, 'brown');
  b.box(-14.9, -14.3, 0, 1.05, 26.2, 29.4, 'brown');
  b.box(-16.1, -14.2, 1.05, 1.12, 25.5, 26.3, 'mustard');
  b.box(-15, -14.2, 1.05, 1.12, 26.3, 29.5, 'mustard');
  b.box(-16.35, -16, 1.7, 1.78, 26.6, 29.4, 'brown');
}

export function ship(b: HarbourBuilder): void {
  // SS Reasonable Doubt, moored until the paperwork floats.
  const X0 = 8, X1 = 38, Z0 = 7, Z1 = 18, KEEL = BED;
  const side = (z: number, holes: { a: number; b: number; lo: number; hi: number }[]) => {
    b.wall('x', z, X0, X1, KEEL, 0, 'darkRed', holes, 0.3);
    b.wall('x', z, X0, X1, 0, DECK, 'charcoal', holes.map((h) => ({ ...h, lo: 0, hi: h.hi })), 0.3);
  };
  side(Z0 + 0.15, [{ a: 28, b: 30, lo: KEEL, hi: 0.3 }]);
  side(Z1 - 0.15, [{ a: 15, b: 17.4, lo: KEEL, hi: 0.3 }]);
  b.box(X1 - 0.3, X1, KEEL, DECK, Z0, Z1, 'charcoal');
  b.box(X0, X1 - 0.3, KEEL, HOLD, Z0 + 0.3, Z1 - 0.3, 'brown');
  // Bow: a square block set cornerwise, its rear half hidden in the hull.
  const half = (Z1 - Z0) / 2, across = half * Math.SQRT2, cz = (Z0 + Z1) / 2;
  b.add('box', [across, DECK - 0.02 - KEEL, across], [X0, (DECK - 0.02 + KEEL) / 2, cz], 'charcoal', { rot: [0, PI / 4, 0] });
  b.add('box', [across + 0.04, -0.6 - KEEL, across + 0.04], [X0, (KEEL - 0.6) / 2, cz], 'darkRed', { solid: false, rot: [0, PI / 4, 0] });
  b.box(X0 + half, X0 + half + 0.2, HOLD, DECK - 0.3, Z0 + 0.3, Z1 - 0.3, 'steel');

  // Deck round the open hatch.
  const [hx0, hx1, hz0, hz1] = [17, 25, 10, 15];
  b.box(X0, hx0, DECK - 0.3, DECK, Z0, Z1, 'tan');
  b.box(hx1, X1, DECK - 0.3, DECK, Z0, Z1, 'tan');
  b.box(hx0, hx1, DECK - 0.3, DECK, Z0, hz0, 'tan');
  b.box(hx0, hx1, DECK - 0.3, DECK, hz1, Z1, 'tan');
  b.fence('x', hz0 - 0.06, hx0, hx1, DECK, 'red', 'cream');
  b.fence('x', hz1 + 0.06, hx0, hx1, DECK, 'red', 'cream');
  b.fence('z', hx1 + 0.06, hz0, hz1, DECK, 'red', 'cream');
  b.fence('z', hx0 - 0.06, hz0 + 2, hz1, DECK, 'red', 'cream');
  b.stairs('x', hx0 + 5.4, hx0, HOLD, DECK, hz0, hz0 + 2, 'steel', 'mustard', [hz0 + 1.96]);

  // Bulwarks, open where the gangways land.
  const wall = (x0: number, x1: number, z: number) => {
    b.box(x0, x1, DECK, DECK + 0.95, z - 0.08, z + 0.08, 'charcoal');
    b.box(x0, x1, DECK + 0.95, DECK + 1.05, z - 0.13, z + 0.13, 'cream');
  };
  wall(X0, 12, Z0 + 0.1);
  wall(14, 25.4, Z0 + 0.1);
  wall(27.2, X1, Z0 + 0.1);
  wall(X0, X1, Z1 - 0.1);
  b.box(X1 - 0.18, X1 - 0.02, DECK, DECK + 0.95, Z0, Z1, 'charcoal');
  b.box(X1 - 0.23, X1 + 0.03, DECK + 0.95, DECK + 1.05, Z0, Z1, 'cream');
  for (const s of [-1, 1]) {
    const pos = (y: number): [number, number, number] => [X0 - half / 2 + 0.06, y, cz + (s * half) / 2 - s * 0.06];
    b.add('box', [across, 0.95, 0.16], pos(DECK + 0.475), 'charcoal', { rot: [0, s < 0 ? PI / 4 : -PI / 4, 0] });
    b.add('box', [across, 0.1, 0.26], pos(DECK + 1), 'cream', { rot: [0, s < 0 ? PI / 4 : -PI / 4, 0] });
  }
  b.gangway(12, 14, -0.1, 7.1, 0, DECK);
  b.gangway(25.4, 27.2, -0.1, 7.1, 0, DECK);

  // Foremast, winch, hatch covers left ajar.
  b.post(10.4, cz, DECK, 10, 0.35, 'mustard');
  b.add('box', [7, 0.2, 0.2], [13.6, 6.6, cz], 'mustard', { solid: false, rot: [0, 0, 0.35] });
  b.box(5.6, 6.8, DECK, DECK + 0.7, cz - 0.7, cz + 0.7, 'olive');
  b.add('cylinder', [0.8, 1.7, 0.8], [6.2, DECK + 0.75, cz], 'steel', { rot: [PI / 2, 0, 0] });

  // Mess room, with the bridge on its roof.
  const M = { x0: 28, x1: 35, z0: 9.2, z1: 16 };
  const ceiling = BRIDGE - 0.2;
  b.wall('z', M.x0, M.z0, M.z1, DECK, ceiling, 'cream', [{ a: 11.8, b: 13.4 }], 0.2);
  b.wall('z', M.x1, M.z0, M.z1, DECK, ceiling, 'cream', [{ a: 11.8, b: 13.4 }], 0.2);
  for (const z of [M.z0, M.z1]) b.wall('x', z, M.x0, M.x1, DECK, ceiling, 'cream', [{ a: 29.6, b: 31, lo: 2.5, hi: 3.5, glass: true }, { a: 32.4, b: 33.8, lo: 2.5, hi: 3.5, glass: true }], 0.2);
  b.box(M.x0 - 0.3, M.x1 + 0.3, ceiling, BRIDGE, M.z0 - 0.1, M.z1 + 0.3, 'tan');
  b.box(33, M.x1 + 0.3, ceiling, BRIDGE, 7.3, M.z0 - 0.1, 'tan');
  b.stairs('x', 28.4, 33, DECK, BRIDGE, 7.35, 9.05, 'steel', 'mustard');
  b.fence('x', 7.36, 33, M.x1 + 0.3, BRIDGE, 'red', 'cream');
  b.fence('z', M.x1 + 0.24, 7.3, M.z1 + 0.3, BRIDGE, 'red', 'cream');
  b.fence('x', M.z1 + 0.24, M.x0 - 0.3, M.x1 + 0.3, BRIDGE, 'red', 'cream');
  b.fence('z', M.x0 - 0.24, M.z0 - 0.1, M.z1 + 0.3, BRIDGE, 'red', 'cream');
  b.fence('x', M.z0 - 0.04, M.x0 - 0.3, 33, BRIDGE, 'red', 'cream');
  const T = BRIDGE + 2.7;
  b.wall('z', 29, 10.2, 15.2, BRIDGE, T, 'cream', [{ a: 10.6, b: 14.8, lo: BRIDGE + 1, hi: BRIDGE + 2.1, glass: true }], 0.16);
  b.wall('z', 33.6, 10.2, 15.2, BRIDGE, T, 'cream', [{ a: 11.6, b: 13.4 }], 0.16);
  for (const z of [10.2, 15.2]) b.wall('x', z, 29, 33.6, BRIDGE, T, 'cream', [{ a: 29.5, b: 31.2, lo: BRIDGE + 1, hi: BRIDGE + 2.1, glass: true }], 0.16);
  b.box(28.6, 34, T, T + 0.2, 9.8, 15.6, 'teal');
  b.box(29.1, 29.7, BRIDGE, BRIDGE + 0.9, 10.8, 14.6, 'brown');
  b.add('torus', [0.9, 0.1, 0.9], [30.1, BRIDGE + 1.05, 12.7], 'mustard', { solid: false, rot: [0, 0, PI / 2], seg: 14 });
  b.post(30.1, 12.7, BRIDGE, BRIDGE + 0.9, 0.2, 'brown');
  // Funnel with the Ministry's stripe.
  b.post(31.6, 12.7, T + 0.2, 10.4, 2, 'red', { solid: false, seg: 14 });
  b.post(31.6, 12.7, 9, 9.7, 2.06, 'mustard', { solid: false, seg: 14 });
  for (const z of [8.6, 12.5, 16.4]) for (const x of [20, 32]) {
    if (z === 12.5) continue;
    b.add('cylinder', [0.7, 0.05, 0.7], [x, 0.6, z < 10 ? Z0 - 0.03 : Z1 + 0.03], 'mustard', { ...TRIM, rot: [PI / 2, 0, 0], seg: 12 });
  }

  // Cargo in the hold.
  b.box(33.4, 37.4, HOLD, HOLD + 1.2, 13.6, 17.4, 'tan');
  b.box(34.2, 37.4, HOLD + 1.2, HOLD + 2.2, 14.8, 17.4, 'olive');
  for (const x of [20, 31]) for (const z of [9, 16]) b.box(x - 0.12, x + 0.12, HOLD, DECK - 0.3, z - 0.12, z + 0.12, 'steel');
}

export function westBasin(b: HarbourBuilder): void {
  // Trawler, aground with dignity.
  b.box(-36, -26, BED, TRAWLER, 9, 13.4, 'teal');
  b.box(-36.05, -25.95, TRAWLER - 0.35, TRAWLER - 0.2, 8.95, 13.45, 'cream', TRIM);
  for (const z of [9.08, 13.32]) b.box(-36, -26, TRAWLER, TRAWLER + 0.5, z - 0.08, z + 0.08, 'red');
  b.box(-36, -35.84, TRAWLER, TRAWLER + 0.5, 9, 13.4, 'red');
  b.stairs('x', -23.4, -26, BED, TRAWLER, 10, 12.4, 'brown', 'mustard');
  for (const [z0, z1] of [[9, 10], [12.4, 13.4]] as const) b.box(-26.16, -26, TRAWLER, TRAWLER + 0.5, z0, z1, 'red');
  const T = TRAWLER + 2.6;
  b.wall('z', -32.2, 9.7, 12.7, TRAWLER, T, 'cream', [{ a: 10.4, b: 12 }], 0.14);
  b.wall('z', -35.2, 9.7, 12.7, TRAWLER, T, 'cream', [{ a: 10.2, b: 12.2, lo: TRAWLER + 1.1, hi: TRAWLER + 2, glass: true }], 0.14);
  for (const z of [9.7, 12.7]) b.wall('x', z, -35.2, -32.2, TRAWLER, T, 'cream', [{ a: -34.6, b: -32.8, lo: TRAWLER + 1.1, hi: TRAWLER + 2, glass: true }], 0.14);
  b.box(-35.6, -31.8, T, T + 0.15, 9.3, 13.1, 'orange');
  b.post(-29.4, 11.2, TRAWLER, 5.4, 0.22, 'brown');
  b.add('box', [4.2, 0.14, 0.14], [-27.6, 2.4, 11.2], 'brown', { solid: false, rot: [0, 0, 0.5] });

  // Sand bank: the Approved Beach.
  b.post(-29, 23.6, BED, SAND, 11, 'mustard', { seg: 12 });
  for (const [x, z, ink] of [[-31.6, 22, 'red'], [-26.6, 25.4, 'navy']] as const) {
    b.post(x, z, SAND, SAND + 2.3, 0.08, 'brown');
    b.add('cone', [2.6, 0.7, 2.6], [x, SAND + 2.5, z], ink, { solid: false, seg: 8 });
  }
  // Wreck ribs and mooring buoys.
  for (let i = 0; i < 5; i++) {
    for (const s of [-1, 1]) b.add('box', [0.18, 1.5, 0.18], [2 + i * 1.6, BED + 0.6, 24 + s * 1.3], 'darkBrown', { rot: [s * 0.35, 0, 0] });
  }
  b.box(1.4, 9, BED, BED + 0.25, 23.8, 24.2, 'darkBrown');
  for (const [x, z, ink] of [[-22, 15.4, 'red'], [31, 25, 'orange'], [14, 28, 'red']] as const) {
    b.add('sphere', [1.5, 1.5, 1.5], [x, BED + 0.6, z], ink, { seg: 10 });
    b.post(x, z, BED + 1.3, BED + 1.9, 0.18, 'charcoal', { solid: false });
  }
  // A dinghy on the slipway side.
  b.box(33, 37.4, BED, BED + 0.7, 27.4, 29.4, 'orange');
  b.box(33.2, 37.2, BED + 0.7, BED + 0.74, 27.6, 29.2, 'darkBrown', TRIM);
}

export function outerQuays(b: HarbourBuilder): void {
  // Net sheds on the west quay.
  for (const [i, ink] of (['red', 'teal', 'mustard'] as const).entries()) {
    const z = 3 + i * 7;
    b.wall('x', z, -50, -46.4, 0, 2.8, ink, [], 0.2);
    b.wall('x', z + 4.4, -50, -46.4, 0, 2.8, ink, [], 0.2);
    b.wall('z', -46.4, z, z + 4.4, 0, 2.8, ink, [{ a: z + 1.3, b: z + 3.1 }], 0.2);
    b.box(-50, -46.1, 2.8, 2.95, z - 0.3, z + 4.7, 'navy');
    b.add('wedge', [3.9, 1.3, 2.5], [-48.05, 3.6, z + 0.95], 'navy', { solid: false });
    b.add('wedge', [3.9, 1.3, 2.5], [-48.05, 3.6, z + 3.45], 'navy', { solid: false, rot: [0, PI, 0] });
  }

  // Lighthouse: a keeper's room, a gallery on its roof, and the light above.
  const [x0, x1, z0, z1, H] = [-49.8, -44.6, 34.6, 39.8, 3.8];
  b.wall('z', x1, z0, z1, 0, H, 'cream', [{ a: 36.2, b: 38 }]);
  b.wall('x', z0, x0, x1, 0, H, 'cream', [{ a: -47, b: -45.4, lo: 1, hi: 2.2, glass: true }]);
  b.box(x0 - 0.1, x1 + 0.3, H, UPPER, z0 - 0.3, z1 + 0.1, 'red');
  b.stairs('z', 28, 34.3, 0, UPPER, -49.9, -47.9, 'grey', 'red', [-47.86]);
  b.fence('x', z0 - 0.24, -47.8, x1 + 0.3, UPPER, 'navy');
  b.fence('z', x1 + 0.24, z0 - 0.3, z1 + 0.1, UPPER, 'navy');
  const cx = -47.2, cz = 37.2;
  ([['cream', 6], ['red', 8], ['cream', 10], ['red', 12]] as const).forEach(([ink, top], i) => {
    b.post(cx, cz, top - 2, top, 2.6 - i * 0.18, ink, { seg: 12 });
  });
  b.post(cx, cz, 12, 12.25, 2.9, 'navy', { solid: false, seg: 12 });
  b.post(cx, cz, 12.25, 13.9, 1.5, 'mustard', { ...GLOW, seg: 10 });
  b.add('cone', [2.4, 1.2, 2.4], [cx, 14.5, cz], 'navy', { solid: false, seg: 10 });

  // Storm glass on the sea walls. A jump from the gallery, or from there onto
  // the shed roofs, would otherwise clear them.
  const pane = { surface: 'glass', shadow: false } as const;
  b.box(-50.05, -49.95, 3.15, 7, 22, 40, 'sky', pane);
  b.box(-50.05, -49.95, 3.15, 5.2, 0.3, 22, 'sky', pane);
  b.box(-50, -28, 3.15, 7, 39.95, 40.05, 'sky', pane);
  for (let i = 0; i < 12; i++) b.box(-50.1, -49.9, 3.15, i < 6 ? 5.3 : 7.1, 0.4 + i * 3.6 - 0.07, 0.4 + i * 3.6 + 0.07, 'red');
  for (let x = -46.4; x <= -28; x += 3.65) b.box(x - 0.07, x + 0.07, 3.15, 7.1, 39.9, 40.1, 'red');
  b.box(-50.1, -49.9, 5.2, 5.32, 0.3, 22, 'red');
  b.box(-50.1, -49.9, 7, 7.12, 22, 40.1, 'red');
  b.box(-50.1, -27.9, 7, 7.12, 39.9, 40.1, 'red');

  // Fog Bureau, halfway along the breakwater. Fog is issued on Tuesdays.
  b.wall('x', 35.4, 6, 14, 0, 3, 'navy', [{ a: 9, b: 10.8 }, { a: 6.8, b: 8.2, lo: 1, hi: 2.2, glass: true }, { a: 11.6, b: 13.2, lo: 1, hi: 2.2, glass: true }], 0.24);
  b.wall('z', 6, 35.4, 40, 0, 3, 'navy', [{ a: 37, b: 38.6 }], 0.24);
  b.wall('z', 14, 35.4, 40, 0, 3, 'navy', [{ a: 37, b: 38.6 }], 0.24);
  b.box(5.6, 14.4, 3, 3.25, 35, 40.2, 'mustard');
  b.add('cone', [1.6, 2, 1.6], [10, 4.1, 36.4], 'red', { solid: false, rot: [-PI / 2, 0, 0] });
  b.box(9.7, 10.3, 3.25, 4, 36.6, 37.4, 'charcoal', { solid: false });

  // Upturned boats serving as shelters on the east quay and the breakwater.
  for (const [x, z] of [[48.3, 16], [48.3, 30]] as const) {
    b.box(x - 1.1, x + 1.1, 0, 0.5, z - 2.4, z + 2.4, 'cream');
    b.add('cylinder', [2.2, 4.6, 1.5], [x, 0.5, z], 'red', { rot: [PI / 2, 0, 0], seg: 10 });
  }
  // Lamp posts, for looks: the sun does the work.
  for (const [x, z] of [[-24, 39.3], [-2, 39.3], [26, 39.3], [40, 39.3], [-42.8, 23], [47, 22], [-16, -1.8], [15, -1.8]] as const) {
    b.post(x, z, 0, 4.2, 0.16, 'charcoal');
    b.add('sphere', [0.5, 0.5, 0.5], [x, 4.35, z], 'cream', GLOW);
  }
  // Ships of other, lesser harbours on the horizon.
  for (const [x, z, s] of [[-70, 95, 1], [48, 105, 1.4], [100, 30, 1.1], [-105, 10, 1.2]] as const) {
    b.box(x - 9 * s, x + 9 * s, SEA, SEA + 3 * s, z - 2 * s, z + 2 * s, 'navy', TRIM);
    b.box(x + 2 * s, x + 6 * s, SEA + 3 * s, SEA + 6 * s, z - 1.5 * s, z + 1.5 * s, 'cream', TRIM);
    b.post(x + 4 * s, z, SEA + 6 * s, SEA + 9 * s, 1.6 * s, 'red', TRIM);
  }
}

/** Gallery floor on the lighthouse. */
export const UPPER = 4;
