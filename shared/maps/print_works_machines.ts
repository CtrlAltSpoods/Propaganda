/** Fixed scenery in the Print Works: the press, ink vats, racks, truck and other fittings. */
import { INK } from '../palette.ts';
import type { MapPiece, Part } from '../types.ts';
import { box, deg, drum, FACE, group, rail, ramp, roller, span, TRIM, UPPER } from './print_works_build.ts';

const SHEET = '#fbf1d9';
const STEEL = INK.steel;

// ------------------------------------------------------------- press hall

/** One printing tower, `z` at its middle. */
function pressUnit(z: number, body: string, ink: string): MapPiece[] {
  const out: MapPiece[] = [
    span([-2.6, 0, z - 1.2], [-2.3, 4.2, z + 1.2], body),
    span([2.3, 0, z - 1.2], [2.6, 4.2, z + 1.2], body),
    span([-2.3, 0, z - 0.75], [2.3, 4, z + 0.75], INK.charcoal),
    span([-2.7, 4.2, z - 1.3], [2.7, 4.45, z + 1.3], INK.darkRed),
    span([-2.3, 0, z - 1.2], [2.3, 0.35, z + 1.2], INK.black),
  ];
  for (const s of [-1, 1]) {
    out.push(
      roller('x', [0, 0.95, z + s * 0.7], 0.8, 4.6, STEEL, { seg: 14 }),
      roller('x', [0, 1.85, z + s * 0.7], 0.8, 4.6, ink, { seg: 14 }),
      roller('x', [0, 2.75, z + s * 0.7], 0.8, 4.6, SHEET, { seg: 14 }),
      roller('x', [0, 3.55, z + s * 0.75], 0.55, 4.6, STEEL, { seg: 12 }),
      // Gear train on each side plate.
      roller('x', [s * 2.67, 1.3, z - 0.3], 1.3, 0.14, INK.mustard, { solid: false, seg: 14 }),
      roller('x', [s * 2.67, 2.45, z + 0.3], 1, 0.14, INK.brown, { solid: false, seg: 12 }),
      roller('x', [s * 2.67, 3.4, z - 0.25], 0.75, 0.14, INK.mustard, { solid: false, seg: 12 }),
      roller('x', [s * 2.76, 1.3, z - 0.3], 0.3, 0.1, INK.charcoal, TRIM),
      roller('x', [s * 2.76, 2.45, z + 0.3], 0.25, 0.1, INK.charcoal, TRIM),
      box(s * 2.62, 0.35, z, [0.06, 0.2, 2.2], INK.mustard, TRIM),
    );
  }
  return out;
}

function press(): MapPiece[] {
  const out: MapPiece[] = [
    ...pressUnit(-8.2, INK.red, INK.navy),
    ...pressUnit(-4.7, INK.red, INK.mustard),
    ...pressUnit(1.5, INK.red, INK.teal),
    // Reel stand feeding the first tower.
    roller('x', [0, 0.95, -10.35], 1.5, 3.4, SHEET, { seg: 16 }),
    roller('x', [0, 0.95, -10.35], 0.35, 4.4, INK.brown),
    box(-2, 0, -10.35, [0.25, 1.3, 0.7], INK.darkRed), box(2, 0, -10.35, [0.25, 1.3, 0.7], INK.darkRed),
    // The run under the bridge, low enough to vault.
    span([-1.9, 0, -3.5], [1.9, 0.75, 0.3], INK.charcoal),
    span([-1.7, 0.75, -3.5], [1.7, 0.82, 0.3], SHEET),
    span([-2, 0, -3.5], [-1.9, 0.95, 0.3], INK.mustard), span([1.9, 0, -3.5], [2, 0.95, 0.3], INK.mustard),
    // Paper web over the towers.
    span([-1.7, 4.62, -9.2], [1.7, 4.66, -3.7], SHEET, { solid: false }),
    span([-1.7, 4.62, 0.5], [1.7, 4.66, 2.5], SHEET, { solid: false }),
    ...[-9.2, -7.2, -5.7, -3.7, 0.5, 2.5].map((z) => roller('x', [0, 4.52, z], 0.2, 4, STEEL, { solid: false })),
    // Folder and delivery belt.
    span([-1.9, 0, 3.4], [1.9, 2.1, 5.4], INK.navy),
    span([-2, 2.1, 3.3], [2, 2.25, 5.5], INK.mustard),
    span([-1.5, 1.2, 5.38], [1.5, 1.8, 5.46], INK.black, TRIM),
    span([-1.1, 0, 5.4], [1.1, 0.75, 8.6], STEEL),
    span([-0.9, 0.75, 5.4], [0.9, 0.8, 8.6], INK.black),
    ...[5.9, 6.8, 7.7].map((z) => box(0, 0.8, z, [0.7, 0.05, 0.55], SHEET, TRIM)),
    // Control desk with far too many buttons.
    ...group([5.1, 0, 2.6], FACE.east, [
      { shape: 'box', size: [1.7, 1, 0.6], pos: [0, 0.5, 0], color: INK.teal },
      { shape: 'box', size: [1.7, 0.55, 0.25], pos: [0, 1.27, -0.17], color: INK.navy },
      { shape: 'cylinder', size: [0.3, 0.12, 0.3], pos: [0.55, 1.05, 0.1], color: INK.red, surface: 'glow', ...TRIM },
      ...[-0.6, -0.35, -0.1, 0.15].map((x, i): Part & typeof TRIM => ({
        shape: 'cylinder', size: [0.13, 0.08, 0.13], pos: [x, 1.03, 0.12],
        color: [INK.mustard, INK.cream, INK.orange, INK.mustard][i]!, ...TRIM,
      })),
      ...[-0.55, 0, 0.55].map((x): Part & typeof TRIM => ({
        shape: 'cylinder', size: [0.32, 0.05, 0.32], pos: [x, 1.3, -0.03], rot: [Math.PI / 2, 0, 0], color: INK.cream, ...TRIM,
      })),
    ]),
  ];
  // Newly printed sheets drying on lines high across the hall.
  for (const z of [-9.5, 7.6]) {
    out.push(span([-9.6, 6.6, z - 0.02], [9.6, 6.64, z + 0.02], INK.black, TRIM));
    for (let i = 0; i < 9; i++) {
      const color = [SHEET, INK.red, SHEET, INK.mustard, SHEET, INK.teal][i % 6]!;
      out.push(box(-8 + i * 2, 5.5, z, [1, 1.12, 0.03], color, TRIM));
    }
  }
  // Ink pipes from the vats to the towers.
  [INK.navy, INK.mustard, INK.teal].forEach((color, i) => {
    const z = [-8.2, -4.7, 1.5][i]!, y = 8.2 + i * 0.35;
    out.push(
      roller('x', [-6, y, z], 0.2, 12, color, TRIM),
      span([-0.1, 4.45, z - 0.1], [0.1, y, z + 0.1], color, TRIM),
    );
  });
  return out;
}

// ------------------------------------------------------------ paper store

function rack(x: number, z0: number, z1: number): MapPiece[] {
  const out: MapPiece[] = [];
  for (const top of [0.12, 1.42, 2.72]) out.push(span([x - 0.65, top - 0.1, z0], [x + 0.65, top, z1], INK.orange));
  for (const z of [z0 + 0.06, (z0 + z1) / 2, z1 - 0.06]) {
    for (const s of [-1, 1]) out.push(box(x + s * 0.6, 0, z, [0.1, 3.3, 0.1], INK.navy));
  }
  return out;
}

const reel = (x: number, y: number, z: number, length: number): MapPiece[] => [
  roller('x', [x, y, z], 1.3, length, SHEET, { seg: 14 }),
  roller('x', [x, y, z], 0.3, length + 0.03, INK.brown, TRIM),
];

function paperStore(): MapPiece[] {
  return [
    ...rack(-23, -12, -3.4), ...rack(-17.4, -12, -3.4),
    ...reel(-14, 0.65, -15.6, 2.8), ...reel(-14, 0.65, -14.3, 2.8), ...reel(-14, 1.77, -14.95, 2.8),
    // Forklift, parked with great confidence.
    ...group([-20.2, 0, -0.9], FACE.east, [
      { shape: 'box', size: [1.1, 0.7, 1.7], pos: [0, 0.6, -0.1], color: INK.mustard },
      { shape: 'box', size: [1.1, 0.4, 0.5], pos: [0, 1.1, -0.7], color: INK.charcoal },
      { shape: 'box', size: [0.08, 1.2, 0.08], pos: [-0.48, 1.5, 0.55], color: INK.charcoal },
      { shape: 'box', size: [0.08, 1.2, 0.08], pos: [0.48, 1.5, 0.55], color: INK.charcoal },
      { shape: 'box', size: [0.08, 0.9, 0.08], pos: [-0.48, 1.7, -0.75], color: INK.charcoal },
      { shape: 'box', size: [0.08, 0.9, 0.08], pos: [0.48, 1.7, -0.75], color: INK.charcoal },
      { shape: 'box', size: [1.15, 0.08, 1.5], pos: [0, 2.14, -0.1], color: INK.red },
      { shape: 'box', size: [0.8, 2.3, 0.12], pos: [0, 1.25, 0.85], color: INK.charcoal },
      { shape: 'box', size: [0.14, 0.08, 1], pos: [-0.28, 0.16, 1.4], color: STEEL },
      { shape: 'box', size: [0.14, 0.08, 1], pos: [0.28, 0.16, 1.4], color: STEEL },
      ...[-0.5, 0.5].flatMap((x) => [-0.65, 0.45].map((z): Part => ({
        shape: 'cylinder', size: [0.55, 0.2, 0.55], pos: [x, 0.275, z], rot: [0, 0, Math.PI / 2], color: INK.black, seg: 12,
      }))),
    ]),
  ];
}

// --------------------------------------------------------------- ink room

function inkRoom(): MapPiece[] {
  const out: MapPiece[] = [];
  ([[7.6, INK.navy], [12.6, INK.mustard], [17.6, INK.teal]] as const).forEach(([z, color], i) => {
    out.push(
      drum(-26, 0, z, 3.5, 2.5, STEEL, { seg: 18 }),
      drum(-26, 2.5, z, 3.2, 0.03, color, { ...TRIM, seg: 18 }),
      { shape: 'torus', size: [3.6, 0.2, 3.6], pos: [-26, 2.5, z], color: INK.charcoal, seg: 18, solid: false },
      { shape: 'torus', size: [3.62, 0.16, 3.62], pos: [-26, 1.2, z], color, seg: 18, solid: false },
      box(-24.2, 0.9, z, [0.12, 1, 0.7], color, TRIM),
      // Feed pipe up the wall and off towards the press.
      span([-27.7, 2.5, z - 0.1], [-27.5, 5.9 + i * 0.35, z + 0.1], color, TRIM),
      roller('x', [-19.8, 5.9 + i * 0.35, z], 0.2, 15.6, color, TRIM),
    );
  });
  // Service walkway along the vats, with a crawl space for smaller furniture.
  out.push(
    span([-24.1, 1.48, 7], [-22.3, 1.6, 18.5], INK.charcoal),
    ...rail(-22.3, 7, -22.3, 18.5, 1.6, INK.mustard),
    ...ramp(-23.2, 21.2, 'north', 1.8, 1.6, 2.7, STEEL, INK.charcoal),
    ...ramp(-23.2, 4.3, 'south', 1.8, 1.6, 2.7, STEEL, INK.charcoal),
    ...[10, 13, 16].flatMap((z) => [box(-22.4, 0, z, [0.12, 1.48, 0.12], INK.charcoal)]),
    // Pumps between the vats, which double as the way out for anyone who falls in.
    ...[10.1, 15.1].flatMap((z) => [
      box(-25.1, 0, z, [2, 0.8, 0.9], INK.orange),
      drum(-25.7, 0.8, z, 0.4, 0.18, INK.charcoal, TRIM),
    ]),
    // The mixer.
    drum(-17.6, 0, 12.6, 2.4, 1.1, INK.red, { seg: 16 }),
    drum(-17.6, 1.1, 12.6, 1.1, 1.3, INK.charcoal, { seg: 12 }),
    { shape: 'cone', size: [2, 0.9, 2], pos: [-17.6, 2.85, 12.6], rot: [Math.PI, 0, 0], color: INK.mustard, seg: 14 },
    // Spills nobody has owned up to.
    drum(-20.4, 0, 9.2, 1.8, 0.015, INK.navy, { ...TRIM, seg: 9 }),
    drum(-19.5, 0, 8.5, 0.9, 0.016, INK.navy, { ...TRIM, seg: 7 }),
    drum(-15, 0, 16.2, 1.6, 0.015, INK.red, { ...TRIM, seg: 8 }),
    drum(-20.6, 0, 18.2, 1.4, 0.015, INK.teal, { ...TRIM, seg: 9 }),
    // Workbench.
    span([-19.6, 0.8, 22.9], [-15, 0.92, 23.8], INK.brown),
    ...[-19.5, -17.3, -15.1].map((x) => box(x, 0, 23.35, [0.12, 0.8, 0.8], INK.darkBrown)),
  );
  return out;
}

// ------------------------------------------------------ canteen and archive

function canteen(): MapPiece[] {
  return [
    // Serving counter with room to get behind it at both ends.
    span([-6, 0, -22], [5, 1, -21.2], INK.teal),
    span([-6.1, 1, -22.1], [5.1, 1.08, -21.1], INK.cream),
    // Stoves and an ambitious soup.
    span([-4.6, 0, -23.8], [-1.2, 0.95, -23.1], INK.charcoal),
    ...[-4, -2.9, -1.8].map((x) => drum(x, 0.95, -23.45, 0.5, 0.03, INK.orange, { ...TRIM, surface: 'glow' })),
    drum(-2.9, 0.98, -23.45, 0.6, 0.45, STEEL),
    span([0.4, 0, -23.8], [3.8, 0.95, -23.2], STEEL),
    span([0.4, 1.7, -23.8], [3.8, 1.78, -23.45], INK.brown),
    ...[0.8, 1.3, 1.8, 2.3, 2.8, 3.3].map((x, i) =>
      drum(x, 1.78, -23.62, 0.2, 0.24, [INK.red, INK.cream, INK.mustard][i % 3]!, TRIM)),
  ];
}

function shelves(x: number, z0: number, z1: number, y: number): MapPiece[] {
  const out = [span([x - 0.35, y, z0], [x + 0.35, y + 2.2, z1], INK.darkBrown)];
  const spines = [INK.red, INK.navy, INK.mustard, INK.green, INK.orange, INK.teal];
  let n = Math.round(Math.abs(x) * 3);
  for (let level = 0; level < 4; level++) {
    for (let z = z0 + 0.15; z < z1 - 0.7; z += 0.85) {
      out.push(span([x - 0.38, y + 0.15 + level * 0.52, z], [x + 0.38, y + 0.52 + level * 0.52, z + 0.7],
        spines[n++ % spines.length]!, TRIM));
    }
  }
  return out;
}

const archive = (): MapPiece[] => [-8, -4, 4, 8].flatMap((x) => shelves(x, -22.4, -17.4, UPPER));

// ---------------------------------------------------------------- offices

function offices(): MapPiece[] {
  const out: MapPiece[] = [
    // Newsroom partitions: see over them, not through them.
    span([15.2, 0, -10.6], [15.35, 1.3, -5.2], INK.olive),
    span([20, 0, -10.6], [20.15, 1.3, -5.2], INK.olive),
    span([17, 0, -1.2], [22.6, 1.3, -1.05], INK.olive),
    // Post room pigeonholes.
    span([14, 0, -23.8], [18.5, 2.2, -23.3], INK.brown),
    span([22, 0, -23.8], [27, 2.2, -23.3], INK.brown),
    // Sorting table.
    span([18, 0.75, -20.2], [22, 0.87, -18.8], INK.tan),
    ...[18.15, 21.85].flatMap((x) => [-20.05, -18.95].map((z) => box(x, 0, z, [0.14, 0.75, 0.14], INK.darkBrown))),
    // Director's dais and carpet.
    span([22.6, UPPER, -23.8], [27.8, UPPER + 0.25, -17.6], INK.darkRed),
    span([14.8, UPPER, -20.6], [22.6, UPPER + 0.015, -19.2], INK.red, TRIM),
    // Slogan department: the drafting wall.
    span([13.2, UPPER, -13.8], [14.6, UPPER + 1.2, -13.4], INK.navy),
  ];
  for (const [x0, x1] of [[14, 18.5], [22, 27]] as const) {
    for (let x = x0 + 0.1; x < x1 - 0.4; x += 0.5) {
      for (let j = 0; j < 4; j++) {
        out.push(span([x, 0.12 + j * 0.52, -23.3], [x + 0.4, 0.54 + j * 0.52, -23.28], INK.charcoal, TRIM));
        if ((Math.round(x * 2) + j) % 3 !== 0) {
          out.push(span([x + 0.05, 0.14 + j * 0.52, -23.29], [x + 0.35, 0.34 + j * 0.52, -23.25], SHEET, TRIM));
        }
      }
    }
  }
  return out;
}

// ------------------------------------------------------ dispatch and yard

function dispatch(): MapPiece[] {
  const out: MapPiece[] = [
    // Sorting belt along the back wall.
    span([-10.6, 0, 22.3], [0.6, 0.75, 23.8], STEEL),
    span([-10.6, 0.75, 22.45], [0.6, 0.8, 23.65], INK.black),
    span([-10.6, 0.5, 22.27], [0.6, 0.62, 22.3], INK.mustard, TRIM),
    // Three chutes, all of which lead to the same place.
    ...[-8.6, -5, -1.4].flatMap((x, i) => [
      box(x, 2.6, 23.35, [1.3, 1.2, 0.9], [INK.red, INK.mustard, INK.teal][i]!),
      box(x, 2.5, 23.35, [1.1, 0.12, 0.7], INK.black, TRIM),
    ]),
  ];
  for (let x = -10; x < 0.4; x += 0.8) out.push(box(x, 0.8, 23.05, [0.06, 0.01, 1.2], STEEL, TRIM));
  return out;
}

function truck(): MapPiece[] {
  const wheel = (x: number, z: number) => roller('x', [x, 0.42, z], 0.84, 0.32, INK.black, { seg: 14 });
  return [
    // Open cargo box, backed up to the loading dock.
    span([21.2, 0.85, 15.4], [23.8, 1, 20.95], INK.brown),
    span([21.2, 1, 15.4], [21.3, 3.3, 20.95], INK.red), span([23.7, 1, 15.4], [23.8, 3.3, 20.95], INK.red),
    span([21.3, 1, 15.4], [23.7, 3.3, 15.5], INK.red),
    span([21.2, 3.3, 15.4], [23.8, 3.4, 20.95], INK.darkRed),
    ...[21.17, 23.8].map((x) => span([x, 1.5, 15.9], [x + 0.03, 1.8, 20.5], INK.cream, TRIM)),
    // Cab.
    span([21.35, 0.55, 13.1], [23.65, 1.5, 15.3], INK.navy),
    span([21.5, 1.5, 13.75], [23.5, 2.45, 15.3], INK.navy),
    span([21.62, 1.6, 13.71], [23.38, 2.3, 13.75], INK.sky, { ...TRIM, surface: 'glass' }),
    ...[21.46, 23.5].map((x) => span([x, 1.6, 14.1], [x + 0.04, 2.3, 15.05], INK.sky, { ...TRIM, surface: 'glass' })),
    span([21.3, 0.4, 12.95], [23.7, 0.65, 13.1], STEEL),
    ...[21.75, 23.25].map((x) => drum(x, 0.95, 13.08, 0.3, 0.3, '#ffe2a0', { ...TRIM, surface: 'glow' })),
    ...[21.55, 23.45].flatMap((x) => [wheel(x, 14.1), wheel(x, 16.8), wheel(x, 19.4)]),
  ];
}

function yard(): MapPiece[] {
  const steps = INK.grey;
  return [
    ...truck(),
    // Loading dock and its ramp.
    span([12.2, 0, 21], [27.8, 1, 23.8], steps),
    span([12.2, 0.88, 20.96], [16.2, 1.004, 21.1], INK.mustard, TRIM), span([18.4, 0.88, 20.96], [27.8, 1.004, 21.1], INK.mustard, TRIM),
    ...ramp(17.3, 17.5, 'south', 2.2, 1, 3.5, steps, INK.charcoal),
    // Street gates, closed for the duration.
    span([27.72, 0, 10], [27.8, 4.2, 16], INK.green, TRIM),
    span([27.68, 0, 12.95], [27.72, 4.2, 13.05], INK.charcoal, TRIM),
    ...[1, 3.2].map((y) => span([27.66, y, 10.1], [27.72, y + 0.2, 15.9], INK.mustard, TRIM)),
    // Monument to the First Chair.
    ...group([16.6, 0, 12.6], deg(35), [
      { shape: 'box', size: [2.6, 0.35, 2.6], pos: [0, 0.175, 0], color: steps },
      { shape: 'box', size: [2, 0.55, 2], pos: [0, 0.625, 0], color: INK.cream },
      { shape: 'box', size: [1.2, 0.3, 0.06], pos: [0, 0.65, 1.02], color: INK.mustard, ...TRIM },
      ...[-0.55, 0.55].flatMap((x) => [-0.55, 0.55].map((z): Part => ({
        shape: 'box', size: [0.2, 1, 0.2], pos: [x, 1.4, z], color: INK.red,
      }))),
      { shape: 'box', size: [1.4, 0.2, 1.4], pos: [0, 2, 0], color: INK.red },
      { shape: 'box', size: [0.2, 1.3, 0.2], pos: [-0.55, 2.75, -0.55], color: INK.red },
      { shape: 'box', size: [0.2, 1.3, 0.2], pos: [0.55, 2.75, -0.55], color: INK.red },
      { shape: 'box', size: [0.9, 0.3, 0.14], pos: [0, 3.15, -0.55], color: INK.red },
      { shape: 'box', size: [0.9, 0.3, 0.14], pos: [0, 2.6, -0.55], color: INK.red },
    ]),
  ];
}

/** Rooftops beyond the yard, only ever seen from a distance. */
function skyline(): MapPiece[] {
  const far = '#8d5a4a', farther = '#b98a6c';
  const chimney = (x: number, z: number, h: number, color: string): MapPiece[] => [
    drum(x, -1, z, 2.2, h, color, TRIM), drum(x, h - 2, z, 2.5, 0.8, INK.cream, TRIM),
    ...[0, 1, 2].map((i): MapPiece => ({
      shape: 'sphere', size: [2.4 + i, 1.8 + i * 0.6, 2.4 + i], pos: [x + i * 1.7, h + 0.4 + i * 1.8, z - i], color: INK.cream, seg: 7, ...TRIM,
    })),
  ];
  return [
    span([38, -1, -6], [48, 9, 12], far, TRIM), span([40, -1, 14], [52, 12.5, 26], farther, TRIM),
    span([6, -1, 36], [20, 9.5, 46], far, TRIM), span([24, -1, 40], [38, 13, 50], farther, TRIM),
    ...chimney(43, 3, 17, far), ...chimney(31, 45, 20, farther), ...chimney(12, 41, 15, far),
  ];
}

export function machines(): MapPiece[] {
  return [
    ...press(), ...paperStore(), ...inkRoom(), ...canteen(), ...archive(),
    ...offices(), ...dispatch(), ...yard(), ...skyline(),
  ];
}
