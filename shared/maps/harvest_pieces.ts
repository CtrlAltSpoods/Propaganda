/**
 * Buildings, ground and scenery of Glorious Turnip Farm.
 * North is -Z, east is +X. The playable yard is 58 m square around the origin.
 */
import { INK } from '../palette.ts';
import { yawOffset } from '../geometry.ts';
import type { Lamp, MapPiece, Vec3 } from '../types.ts';

type Extra = Partial<Pick<MapPiece, 'solid' | 'shadow' | 'surface' | 'seg' | 'rot'>>;
type Range = readonly [number, number];
/** A hole in a wall: `along` the wall, and from/to in height. */
interface Opening { along: Range; y: Range }

/** Floor heights, shared with the prop layout. */
export const FLOOR = { barn: 0.08, loft: 3, house: 0.1, upstairs: 3.1, silo: 0.06, mill: 0.1, glass: 0.06, bench: 0.8, shed: 0.1 };

const HALF = Math.PI / 2;
const DECOR: Extra = { solid: false, shadow: false };

const pieces: MapPiece[] = [];
const lamps: Lamp[] = [];

/** A box given by its extents on each axis. */
function box(x: Range, y: Range, z: Range, color: string, extra: Extra = {}): void {
  pieces.push({
    shape: 'box',
    size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]],
    pos: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2],
    color,
    ...extra,
  });
}

function round(shape: 'cylinder' | 'cone' | 'sphere' | 'torus', d: number, y: Range, x: number, z: number, color: string, extra: Extra = {}): void {
  pieces.push({ shape, size: [d, y[1] - y[0], d], pos: [x, (y[0] + y[1]) / 2, z], color, ...extra });
}

/** A ramp from the ground to `top`, over x/z extents, climbing towards `up`. */
function ramp(x: Range, z: Range, top: number, up: '+x' | '-x' | '+z' | '-z', color: string): void {
  const w = x[1] - x[0], d = z[1] - z[0];
  const alongX = up.endsWith('x');
  const yaw = { '+z': 0, '-z': Math.PI, '+x': HALF, '-x': -HALF }[up];
  pieces.push({
    shape: 'wedge', size: alongX ? [d, top, w] : [w, top, d],
    pos: [(x[0] + x[1]) / 2, top / 2, (z[0] + z[1]) / 2], rot: [0, yaw, 0], color,
  });
}

/** A straight wall running along one axis, with doors and windows cut out. */
function wall(axis: 'x' | 'z', along: Range, across: Range, y: Range, color: string, openings: Opening[] = [], extra: Extra = {}): void {
  const put = (a: Range, h: Range) => {
    if (a[1] - a[0] < 1e-3 || h[1] - h[0] < 1e-3) return;
    if (axis === 'x') box(a, h, across, color, extra);
    else box(across, h, a, color, extra);
  };
  // Slice into columns at every opening edge, then fill what is left of each.
  const cuts = [...new Set([...along, ...openings.flatMap((o) => o.along)])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a: Range = [cuts[i]!, cuts[i + 1]!];
    const holes = openings.filter((o) => o.along[0] <= a[0] && o.along[1] >= a[1]).sort((p, q) => p.y[0] - q.y[0]);
    let from = y[0];
    for (const hole of holes) {
      put(a, [from, hole.y[0]]);
      from = hole.y[1];
    }
    put(a, [from, y[1]]);
  }
}

/** Two roof slabs and a ridge cap over a rectangle. `ridge` is the ridge's axis. */
function gableRoof(x: Range, z: Range, eave: number, rise: number, ridge: 'x' | 'z', color: string, cap: string, extra: Extra = {}): void {
  const t = 0.24, over = 0.6;
  const across = ridge === 'z' ? x : z, along = ridge === 'z' ? z : x;
  const half = (across[1] - across[0]) / 2, mid = (across[0] + across[1]) / 2;
  const a = Math.atan2(rise, half), len = half / Math.cos(a) + over;
  const run = along[1] - along[0] + over * 2, centre = (along[0] + along[1]) / 2;
  const off = (Math.cos(a) * len + Math.sin(a) * t) / 2;
  const y = eave + rise - (Math.sin(a) * len) / 2 + (Math.cos(a) * t) / 2;
  for (const side of [-1, 1]) {
    pieces.push(ridge === 'z'
      ? { shape: 'box', size: [len, t, run], pos: [mid + side * off, y, centre], rot: [0, 0, -side * a], color, ...extra }
      : { shape: 'box', size: [run, t, len], pos: [centre, y, mid + side * off], rot: [side * a, 0, 0], color, ...extra });
  }
  const m: Range = [mid - 0.22, mid + 0.22], l: Range = [along[0] - over - 0.05, along[1] + over + 0.05];
  const h: Range = [eave + rise + 0.05, eave + rise + 0.34];
  if (ridge === 'z') box(m, h, l, cap);
  else box(l, h, m, cap);
}

/** The triangular wall under a gable roof. `at` is its thickness range along the ridge. */
function gable(across: Range, at: Range, eave: number, rise: number, ridge: 'x' | 'z', color: string, extra: Extra = {}): void {
  const half = (across[1] - across[0]) / 2, mid = (across[0] + across[1]) / 2;
  for (const side of [-1, 1]) {
    const c = mid + (side * half) / 2, a = (at[0] + at[1]) / 2;
    const yaw = ridge === 'z' ? -side * HALF : side < 0 ? 0 : Math.PI;
    pieces.push({
      shape: 'wedge', size: [at[1] - at[0], rise, half],
      pos: ridge === 'z' ? [c, eave + rise / 2, a] : [a, eave + rise / 2, c], rot: [0, yaw, 0], color, ...extra,
    });
  }
}

/** An eight-sided hollow tower. Side 0 faces +Z, 2 faces +X, 4 faces -Z, 6 faces -X. */
function tower(x: number, z: number, r: number, height: number, doors: number[], color: string, floor: number, floorColor: string): void {
  const t = 0.3, width = 2 * r * Math.tan(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, from = doors.includes(i) ? 2.6 : 0;
    pieces.push({
      shape: 'box', size: [width, height - from, t],
      pos: [x + Math.sin(a) * (r - t / 2), (height + from) / 2, z + Math.cos(a) * (r - t / 2)], rot: [0, a, 0], color,
    });
  }
  round('cylinder', (2 * (r - 0.02)) / Math.cos(Math.PI / 8), [0, floor], x, z, floorColor, { seg: 8, rot: [0, Math.PI / 8, 0] });
}

/** Pieces described around their own origin, then placed and turned as one. */
function group(origin: Vec3, yaw: number, parts: MapPiece[]): void {
  for (const p of parts) pieces.push({ ...p, pos: yawOffset(origin, yaw, p.pos), rot: [0, yaw + (p.rot?.[1] ?? 0), 0] });
}

function lantern(x: number, y: number, z: number, intensity = 7, range = 9): void {
  box([x - 0.12, x + 0.12], [y - 0.16, y + 0.12], [z - 0.12, z + 0.12], INK.mustard, { surface: 'glow', ...DECOR });
  box([x - 0.17, x + 0.17], [y + 0.12, y + 0.2], [z - 0.17, z + 0.17], INK.charcoal, DECOR);
  lamps.push({ pos: [x, y - 0.3, z], color: '#ffd58a', intensity, range });
}

function fence(axis: 'x' | 'z', along: Range, at: number): void {
  const n = Math.max(1, Math.round((along[1] - along[0]) / 2.2));
  const line: Range = [at - 0.04, at + 0.04];
  for (let i = 0; i <= n; i++) {
    const c = along[0] + ((along[1] - along[0]) * i) / n;
    const a: Range = [c - 0.08, c + 0.08], b: Range = [at - 0.08, at + 0.08];
    box(axis === 'x' ? a : b, [0, 1.15], axis === 'x' ? b : a, INK.cream);
  }
  for (const y of [[0.35, 0.5], [0.8, 0.95]] as const) {
    if (axis === 'x') box(along, y, line, INK.paper);
    else box(line, y, along, INK.paper);
  }
}

/** An officially counted cow: painted plywood on a stand. Faces local +Z. */
function plywoodCow(x: number, y: number, z: number, yaw: number, spots: string): void {
  const flat = (cx: number, cy: number, w: number, h: number, color: string, d = 0.08): MapPiece =>
    ({ shape: 'box', size: [w, h, d], pos: [cx, cy, 0], color });
  group([x, y, z], yaw, [
    flat(0, 0.98, 1.5, 0.75, INK.cream),
    flat(0.92, 1.3, 0.48, 0.42, INK.cream, 0.1),
    flat(1.1, 1.2, 0.2, 0.22, INK.orange, 0.13),
    flat(0.8, 1.56, 0.1, 0.14, INK.tan),
    flat(-0.6, 0.32, 0.16, 0.64, INK.cream),
    flat(-0.3, 0.32, 0.16, 0.64, INK.cream),
    flat(0.3, 0.32, 0.16, 0.64, INK.cream),
    flat(0.6, 0.32, 0.16, 0.64, INK.cream),
    flat(-0.35, 1.08, 0.5, 0.38, spots, 0.11),
    flat(0.3, 0.92, 0.34, 0.3, spots, 0.11),
    { shape: 'box', size: [1.5, 0.06, 0.6], pos: [0, 0.03, 0], color: INK.tan },
  ]);
}

/** Stacked bales too big to be anybody. */
function hayBlock(x: Range, z: Range, height: number): void {
  box(x, [0, height], z, INK.mustard);
  for (let y = 0.7; y < height - 0.1; y += 0.7) {
    box([x[0] - 0.02, x[1] + 0.02], [y - 0.03, y + 0.03], [z[0] - 0.02, z[1] + 0.02], INK.tan, DECOR);
  }
}

function tree(x: number, z: number, h: number, leaf: string): void {
  round('cylinder', 0.42, [0, h], x, z, INK.brown, { seg: 7 });
  round('sphere', 3, [h - 0.6, h + 1.7], x, z, leaf, { seg: 8, solid: false });
  round('sphere', 1.9, [h + 0.8, h + 2.6], x + 0.5, z - 0.3, leaf, { seg: 7, solid: false });
}

function turnipSculpture(x: number, y: number, z: number, d: number): void {
  round('sphere', d, [y, y + d * 0.9], x, z, INK.cream, { seg: 12 });
  round('sphere', d * 0.94, [y + d * 0.36, y + d * 0.95], x, z, INK.darkRed, { seg: 12 });
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    round('cone', d * 0.24, [y + d * 0.85, y + d * 1.45], x + Math.sin(a) * d * 0.17, z + Math.cos(a) * d * 0.17, i % 2 ? INK.green : INK.olive, { seg: 5 });
  }
}

// ------------------------------------------------------------------ ground

function ground(): void {
  box([-31, 31], [-1, 0], [-31, 31], INK.olive);
  // Paths and yard sit just above the grass and are only paint.
  const path = (x: Range, z: Range, layer = 0) => box(x, [0, 0.02 + layer * 0.01], z, INK.tan, DECOR);
  path([-2.2, 2.2], [-18.5, 28.5]);
  path([-22, 26], [-8, -3.6], 1);
  path([-8.4, 12], [9.4, 11.8], 1);
  round('cylinder', 13, [0, 0.04], 0, 0, INK.paper, { ...DECOR, seg: 16 });

  // Stone footing and hedge all round, tall enough to stay put behind.
  const edge = (x: Range, z: Range) => {
    box(x, [0, 0.9], z, INK.grey);
    const thin = 0.12;
    box([x[0] + thin, x[1] - thin], [0.9, 3.6], [z[0] + thin, z[1] - thin], INK.green);
  };
  edge([-31, 31], [-31, -29]);
  edge([-31, -3.2], [29, 31]);
  edge([3.2, 31], [29, 31]);
  edge([-31, -29], [-29.4, 29.4]);
  edge([29, 31], [-29.4, 29.4]);

  // South gate: shut, for everyone's convenience.
  box([-3.4, -2.8], [0, 5.2], [28.95, 30.4], INK.red);
  box([2.8, 3.4], [0, 5.2], [28.95, 30.4], INK.red);
  box([-3.9, 3.9], [5.2, 5.8], [28.85, 30.5], INK.cream);
  box([-2.8, 2.8], [0, 4], [29.5, 29.8], INK.navy);
  for (const x of [-2.1, -0.7, 0.7, 2.1]) box([x - 0.1, x + 0.1], [0.1, 3.9], [29.42, 29.5], INK.mustard, DECOR);
  turnipSculpture(0, 5.8, 29.7, 1.8);

  // Beyond the hedge: scenery nobody can visit.
  box([-120, 120], [-1.6, -1.5], [-120, 120], INK.olive, DECOR);
  const hill = (x: number, z: number, w: number, h: number, color: string) =>
    pieces.push({ shape: 'sphere', size: [w, h * 2, w * 0.6], pos: [x, -1.5, z], color, seg: 14, ...DECOR });
  hill(-48, -74, 70, 15, INK.green);
  hill(24, -82, 90, 19, INK.teal);
  hill(76, -30, 60, 12, INK.green);
  hill(80, 44, 74, 15, INK.teal);
  hill(-78, 10, 66, 13, INK.teal);
  hill(-52, 76, 80, 14, INK.green);
  hill(30, 80, 76, 11, INK.green);
}

// ------------------------------------------------------------------ the yard

function yard(): void {
  // Monument to the Unknown Turnip.
  round('cylinder', 6, [0, 0.3], 0, 0, INK.grey, { seg: 8 });
  round('cylinder', 4.4, [0.3, 0.6], 0, 0, INK.steel, { seg: 8 });
  box([-0.9, 0.9], [0.6, 3], [-0.9, 0.9], INK.red);
  box([-1.1, 1.1], [3, 3.2], [-1.1, 1.1], INK.mustard);
  turnipSculpture(0, 3.2, 0, 2.6);

  // Water tower.
  for (const x of [-27.2, -24.8]) for (const z of [-4.2, -1.8]) box([x - 0.12, x + 0.12], [0, 5], [z - 0.12, z + 0.12], INK.darkBrown);
  box([-27.6, -24.4], [5, 5.2], [-4.6, -1.4], INK.darkBrown);
  round('cylinder', 3, [5.2, 7.9], -26, -3, INK.red, { seg: 12 });
  round('cylinder', 3.06, [6.3, 6.7], -26, -3, INK.cream, { ...DECOR, seg: 12 });
  round('cone', 3.5, [7.9, 9.1], -26, -3, INK.navy, { seg: 12 });

  // Drinking trough, for the plywood cows.
  box([-20.4, -17.4], [0, 0.12], [-2.4, -1.4], INK.steel);
  box([-20.4, -17.4], [0.12, 0.6], [-2.4, -2.28], INK.steel);
  box([-20.4, -17.4], [0.12, 0.6], [-1.52, -1.4], INK.steel);
  box([-20.4, -20.28], [0.12, 0.6], [-2.28, -1.52], INK.steel);
  box([-17.52, -17.4], [0.12, 0.6], [-2.28, -1.52], INK.steel);
  box([-20.28, -17.52], [0.12, 0.45], [-2.28, -1.52], INK.teal);
  plywoodCow(-18.6, 0, -0.4, Math.PI, INK.charcoal);
  plywoodCow(-22.6, 0, 0.6, 2.7, INK.brown);

  // Tractor of the People. It has never moved.
  group([-8.6, 0, -2.4], -0.5, [
    { shape: 'box', size: [0.9, 0.75, 2.2], pos: [0, 0.95, 0.75], color: INK.red },
    { shape: 'box', size: [0.7, 0.1, 1.9], pos: [0, 1.37, 0.75], color: INK.darkRed },
    { shape: 'box', size: [0.75, 0.5, 0.1], pos: [0, 0.95, 1.89], color: INK.cream },
    { shape: 'box', size: [1.3, 0.5, 1.2], pos: [0, 0.8, -0.95], color: INK.darkRed },
    { shape: 'box', size: [0.6, 0.55, 0.14], pos: [0, 1.32, -1.35], color: INK.charcoal },
    { shape: 'cylinder', size: [0.14, 0.9, 0.14], pos: [0.25, 1.85, 1.2], color: INK.charcoal, seg: 6 },
    ...[-0.85, 0.85].map((x): MapPiece => ({ shape: 'box', size: [0.34, 1.45, 1.05], pos: [x, 0.725, -0.95], color: INK.charcoal })),
    ...[-0.85, 0.85].map((x): MapPiece => ({ shape: 'box', size: [0.33, 1.05, 1.45], pos: [x, 0.725, -0.95], color: INK.charcoal })),
    ...[-0.85, 0.85].map((x): MapPiece => ({ shape: 'box', size: [0.4, 0.5, 0.5], pos: [x, 0.725, -0.95], color: INK.mustard })),
    ...[-0.62, 0.62].map((x): MapPiece => ({ shape: 'box', size: [0.24, 0.8, 0.6], pos: [x, 0.4, 1.35], color: INK.charcoal })),
    ...[-0.62, 0.62].map((x): MapPiece => ({ shape: 'box', size: [0.23, 0.6, 0.8], pos: [x, 0.4, 1.35], color: INK.charcoal })),
  ]);
}

// ------------------------------------------------------------------ barn

function barn(): void {
  const red = INK.red, y: Range = [0, 5.6];
  wall('x', [-24, -8], [-9.3, -9], y, red, [
    { along: [-18, -14], y: [0, 3.6] },
    { along: [-22.4, -20.4], y: [3, 5.1] },
  ]);
  wall('x', [-24, -8], [-23, -22.7], y, red, [{ along: [-12.2, -10.6], y: [0, 2.5] }]);
  wall('z', [-22.7, -9.3], [-8.3, -8], y, red, [{ along: [-18, -16], y: [0, 2.6] }]);
  wall('z', [-22.7, -9.3], [-24, -23.7], y, red, [
    { along: [-20.8, -19.6], y: [1.3, 2.3] },
    { along: [-13.8, -12.6], y: [1.3, 2.3] },
  ]);
  gable([-24, -8], [-9.3, -9], 5.5, 4, 'z', red);
  gable([-24, -8], [-23, -22.7], 5.5, 4, 'z', red);
  gableRoof([-24, -8], [-23, -9], 5.5, 4, 'z', INK.charcoal, INK.cream);
  box([-23.7, -8.3], [0, FLOOR.barn], [-22.7, -9.3], INK.brown);

  // Trim, and the big doors folded back against the wall.
  for (const x of [-24.06, -8.24] as const) box([x, x + 0.3], [0, 5.3], [-9, -8.92], INK.cream, DECOR);
  box([-18.2, -13.8], [3.6, 3.85], [-9, -8.9], INK.cream, DECOR);
  box([-22.6, -20.2], [5.1, 5.3], [-9, -8.9], INK.cream, DECOR);
  for (const x of [-20.1, -13.9]) {
    box([x, x + 2], [0.06, 2.95], [-9, -8.86], INK.darkRed);
    box([x, x + 2], [0.06, 0.3], [-8.86, -8.81], INK.cream, DECOR);
    box([x, x + 2], [2.7, 2.95], [-8.86, -8.81], INK.cream, DECOR);
    pieces.push({ shape: 'box', size: [0.2, 3, 0.04], pos: [x + 1, 1.5, -8.84], rot: [0, 0, 0.62], color: INK.cream, ...DECOR });
  }

  // Hayloft: a west strip and a north strip.
  box([-23.7, -19], [2.8, FLOOR.loft], [-22.7, -9.3], INK.tan);
  box([-19, -8.3], [2.8, FLOOR.loft], [-22.7, -19], INK.tan);
  for (const z of [-18.9, -15.4, -9.6]) box([-19.25, -19], [FLOOR.barn, 2.8], [z - 0.12, z + 0.12], INK.darkBrown);
  for (const x of [-15.5, -8.6]) box([x - 0.12, x + 0.12], [FLOOR.barn, 2.8], [-19.24, -19], INK.darkBrown);
  const rail = (x: Range, z: Range) => {
    box(x, [3.75, 3.87], z, INK.darkBrown);
    box(x, [3.35, 3.45], z, INK.darkBrown);
  };
  rail([-19.08, -19], [-19.08, -15.3]);
  rail([-19.08, -19], [-13.3, -9.3]);
  rail([-19, -13.4], [-19.08, -19]);
  rail([-11.4, -8.3], [-19.08, -19]);

  // Up by ramp, or by jumping up the bales.
  ramp([-13.2, -11.6], [-19, -14], FLOOR.loft, '-z', INK.tan);
  hayBlock([-18.98, -17.6], [-15.1, -13.5], 2.05);
  hayBlock([-17.6, -16.2], [-15.1, -13.5], 1.05);

  // Stalls under the loft.
  for (const z of [-19.2, -15.7, -12.2]) box([-23.7, -20.9], [FLOOR.barn, 1.4], [z - 0.07, z + 0.07], INK.darkBrown);
  plywoodCow(-22.3, FLOOR.barn, -17.5, HALF + 0.2, INK.brown);

  // A soft landing under the loft door.
  hayBlock([-22.6, -20.3], [-8.7, -7.2], 1.05);

  lantern(-15.5, 4.6, -16, 12, 13);
  lantern(-21.5, 2.45, -10.8);
  lantern(-10, 2.45, -20.8);
}

// ------------------------------------------------------------------ farmhouse

function farmhouse(): void {
  const c = INK.cream, y: Range = [0, 5.9];
  const up = FLOOR.upstairs;
  wall('x', [9, 22], [-14.25, -14], y, c, [
    { along: [14.4, 16], y: [0, 2.5] },
    { along: [10.4, 12.2], y: [1, 2.1] },
    { along: [18.6, 20.4], y: [1, 2.1] },
    { along: [11, 12.6], y: [up, 5.5] },
    { along: [18, 19.6], y: [up, 5.5] },
  ]);
  wall('x', [9, 22], [-24, -23.75], y, c, [
    { along: [10, 11.6], y: [1.2, 2.2] },
    { along: [10.4, 12], y: [4.1, 5.2] },
  ]);
  wall('z', [-23.75, -14.25], [9, 9.25], y, c, [
    { along: [-21.8, -20.2], y: [0, 2.5] },
    { along: [-17.2, -15.6], y: [1, 2.1] },
    { along: [-19.6, -18], y: [4.1, 5.2] },
  ]);
  wall('z', [-23.75, -14.25], [21.75, 22], y, c, [
    { along: [-17.4, -15.8], y: [0, 2.5] },
    { along: [-20.8, -19.2], y: [4.1, 5.2] },
  ]);
  gable([-24, -14], [9, 9.25], 5.8, 3, 'x', c);
  gable([-24, -14], [21.75, 22], 5.8, 3, 'x', c);
  gableRoof([9, 22], [-24, -14], 5.8, 3, 'x', INK.teal, INK.navy);
  box([11, 12.1], [7.6, 10], [-21.3, -20.6], INK.darkRed);
  box([10.9, 12.2], [10, 10.25], [-21.4, -20.5], INK.charcoal);

  // Ground floor: kitchen across the north, parlour south-west, office south-east.
  box([9.25, 21.75], [0, FLOOR.house], [-23.75, -14.25], INK.brown);
  wall('x', [9.25, 21.75], [-19.08, -18.92], [FLOOR.house, 2.9], INK.mustard, [
    { along: [11, 12.6], y: [FLOOR.house, 2.5] },
    { along: [18.4, 20], y: [FLOOR.house, 2.5] },
  ]);
  wall('z', [-18.92, -14.25], [17, 17.16], [FLOOR.house, 2.9], INK.mustard, [{ along: [-17.5, -15.9], y: [FLOOR.house, 2.5] }]);

  // Upstairs: bedroom west, Bureau of Yields east.
  box([9.25, 21.75], [2.9, up], [-22.3, -14.25], INK.tan);
  box([9.25, 13], [2.9, up], [-23.75, -22.3], INK.tan);
  box([18, 21.75], [2.9, up], [-23.75, -22.3], INK.tan);
  ramp([13, 18], [-23.75, -22.3], up, '+x', INK.tan);
  box([13, 18], [3.95, 4.05], [-22.3, -22.22], INK.darkBrown);
  for (const x of [13.05, 15.5, 17.95]) box([x - 0.05, x + 0.05], [up, 3.95], [-22.3, -22.22], INK.darkBrown);
  wall('z', [-22.22, -14.25], [15.4, 15.56], [up, 5.8], INK.sky, [{ along: [-19, -17.4], y: [up, 5.5] }]);

  // Porch, balcony and the outside way up.
  box([9, 22], [0, FLOOR.house], [-14, -11.4], INK.tan);
  box([9, 22], [2.9, up], [-14, -11.4], INK.tan);
  for (const x of [9.15, 13.2, 17.2, 21.85]) box([x - 0.12, x + 0.12], [FLOOR.house, 2.9], [-11.64, -11.4], INK.red);
  box([9, 22], [3.95, 4.05], [-11.5, -11.4], INK.red);
  box([21.9, 22], [3.95, 4.05], [-14, -11.5], INK.red);
  for (let i = 0; i <= 10; i++) {
    const x = 9.05 + i * 1.29;
    box([x - 0.05, x + 0.05], [up, 3.95], [-11.5, -11.4], INK.red);
  }
  ramp([4, 9], [-13.7, -12.2], up, '+x', INK.tan);

  lantern(15.2, 2.7, -21.2);
  lantern(12.4, 2.7, -16.4);
  lantern(19.4, 2.7, -17.6);
  lantern(12.2, 5.4, -18.2);
  lantern(18.8, 5.4, -18.4);
}

// ------------------------------------------------------------------ towers

function towers(): void {
  // The Turnip Silo: walk in one side, out of another.
  tower(0.4, -22.4, 3.3, 9, [0, 6], INK.steel, FLOOR.silo, INK.grey);
  round('cone', 7.7, [9, 11.2], 0.4, -22.4, INK.red, { seg: 8, rot: [0, Math.PI / 8, 0] });
  for (const y of [3.4, 6.2]) {
    round('torus', 7.4, [y, y + 0.18], 0.4, -22.4, INK.charcoal, { ...DECOR, seg: 8, rot: [0, Math.PI / 8, 0] });
  }
  lantern(0.4, 4.2, -22.4, 8, 9);

  // Its smaller, sealed colleague.
  round('cylinder', 3.2, [0, 7], 6, -26.2, INK.grey, { seg: 12 });
  round('sphere', 3.2, [6.1, 7.9], 6, -26.2, INK.darkRed, { seg: 12 });

  // Windmill in the south-west corner.
  const x = -21, z = 23;
  tower(x, z, 3, 7.6, [2, 4], INK.cream, FLOOR.mill, INK.brown);
  round('cone', 7.2, [7.6, 10.4], x, z, INK.navy, { seg: 8, rot: [0, Math.PI / 8, 0] });
  round('cylinder', 1.7, [FLOOR.mill, 0.7], x - 1, z + 0.9, INK.grey, { seg: 12 });
  round('cylinder', 1.3, [0.7, 1.05], x - 1, z + 0.9, INK.steel, { seg: 12 });
  box([x - 0.14, x + 0.14], [6.86, 7.14], [z - 4, z - 2.9], INK.charcoal);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * HALF, s = Math.sin(a), k = Math.cos(a);
    pieces.push({ shape: 'box', size: [0.16, 4.6, 0.1], pos: [x - s * 2.3, 7 + k * 2.3, z - 3.7], rot: [0, 0, a], color: INK.darkBrown, solid: false });
    pieces.push({ shape: 'box', size: [1, 3.4, 0.05], pos: [x - s * 2.8 - k * 0.5, 7 + k * 2.8 - s * 0.5, z - 3.8], rot: [0, 0, a], color: i % 2 ? INK.red : INK.mustard, solid: false });
  }
  lantern(x, 3.4, z, 7, 8);
}

// ------------------------------------------------------------------ field and hay

function field(): void {
  box([-29, -8.6], [0, 0.03], [2.6, 17.4], INK.brown, DECOR);
  for (let i = 0; i < 7; i++) {
    const z = 4.4 + i * 1.9;
    box([-27.6, -10.4], [0, 0.2], [z - 0.45, z + 0.45], INK.darkBrown);
    // Seedlings, too small to be a disguise.
    for (let k = 0; k < 9; k++) {
      const x = -26.8 + k * 1.95 + (i % 2) * 0.7;
      round('cone', 0.22, [0.2, 0.42], x, z, k % 2 ? INK.green : INK.olive, { ...DECOR, seg: 4 });
    }
  }
  fence('x', [-29, -20.4], 2.4);
  fence('x', [-17.8, -8.4], 2.4);
  fence('z', [2.4, 9.2], -8.4);
  fence('z', [12, 17.6], -8.4);
  fence('x', [-29, -24.6], 17.6);
  fence('x', [-22.2, -8.4], 17.6);

  // The yield board: posters on both sides.
  for (const x of [-16.6, -10.2]) box([x - 0.12, x + 0.12], [0, 4.4], [18.7, 18.94], INK.darkBrown);
  box([-17, -9.8], [1.3, 4.2], [18.74, 18.9], INK.navy);
  box([-17.1, -9.7], [4.4, 4.6], [18.62, 19.02], INK.red);
}

function hayYard(): void {
  // A loose maze between the house and the greenhouse.
  hayBlock([9, 12.6], [-7.6, -6.4], 2.1);
  hayBlock([9, 10.2], [-6.4, -2.4], 1.4);
  hayBlock([14.6, 19.4], [-5.2, -4], 2.1);
  hayBlock([18.2, 19.4], [-4, -0.6], 2.8);
  hayBlock([12.2, 16], [-1.8, -0.6], 1.4);
  hayBlock([12.2, 13.4], [-0.6, 2.4], 2.1);
  hayBlock([15.6, 20.8], [2, 3.2], 1.4);
  hayBlock([21.8, 23], [-7.8, -4.2], 2.1);
  hayBlock([21.8, 25.4], [-1.8, -0.6], 2.1);
  hayBlock([24.2, 25.4], [-0.6, 2.8], 1.4);
  hayBlock([27, 28.4], [-7, -3.6], 1.05);

  // Cart to nowhere, loaded with the same hay as last year.
  box([4.6, 7], [0.75, 0.9], [3, 6.2], INK.brown);
  box([4.7, 6.9], [0.9, 1.7], [3.1, 6.1], INK.mustard);
  for (const x of [4.42, 7]) for (const z of [3.8, 5.4]) {
    pieces.push({ shape: 'cylinder', size: [0.95, 0.18, 0.95], pos: [x + 0.09, 0.475, z], rot: [0, 0, HALF], color: INK.darkBrown, seg: 10 });
  }
}

// ------------------------------------------------------------------ greenhouse, orchard, checkpoint

function greenhouse(): void {
  const glass: Extra = { surface: 'glass', shadow: false };
  const x: Range = [12, 25], z: Range = [7, 15];
  const ends: Opening[] = [{ along: [10.2, 11.8], y: [0, 2.5] }];
  const front: Opening[] = [{ along: [17.7, 19.3], y: [0, 2.5] }];
  box([12.15, 24.85], [0, FLOOR.glass], [7.15, 14.85], INK.grey);
  // Brick below, glass above.
  wall('x', x, [7, 7.15], [0, 0.7], INK.darkRed);
  wall('x', x, [14.85, 15], [0, 0.7], INK.darkRed, front);
  wall('z', [7.15, 14.85], [12, 12.15], [0, 0.7], INK.darkRed, ends);
  wall('z', [7.15, 14.85], [24.85, 25], [0, 0.7], INK.darkRed, ends);
  wall('x', x, [7.04, 7.1], [0.7, 2.7], INK.sky, [], glass);
  wall('x', x, [14.9, 14.96], [0.7, 2.7], INK.sky, front, glass);
  wall('z', [7.1, 14.9], [12.04, 12.1], [0.7, 2.7], INK.sky, ends, glass);
  wall('z', [7.1, 14.9], [24.9, 24.96], [0.7, 2.7], INK.sky, ends, glass);
  box(x, [2.7, 2.85], [6.98, 7.16], INK.cream);
  box(x, [2.7, 2.85], [14.84, 15.02], INK.cream);
  box([11.98, 12.16], [2.7, 2.85], [7.16, 14.84], INK.cream);
  box([24.84, 25.02], [2.7, 2.85], [7.16, 14.84], INK.cream);
  for (const px of [11.98, 15.2, 17.57, 19.28, 21.9, 24.88]) for (const pz of [6.97, 14.87]) {
    box([px, px + 0.15], [0, 2.72], [pz, pz + 0.16], INK.cream);
  }
  for (const px of [11.97, 24.87]) for (const pz of [10.08, 11.78]) box([px, px + 0.16], [0, 2.72], [pz, pz + 0.14], INK.cream);
  gable(z, [12.04, 12.1], 2.85, 1.9, 'x', INK.sky, glass);
  gable(z, [24.9, 24.96], 2.85, 1.9, 'x', INK.sky, glass);
  gableRoof(x, z, 2.85, 1.9, 'x', INK.sky, INK.cream, glass);

  // Planting benches.
  for (const bx of [[13.6, 17.2], [19.8, 23.4]] as const) for (const bz of [[8.3, 9.2], [12.8, 13.7]] as const) {
    box(bx, [FLOOR.bench - 0.12, FLOOR.bench], bz, INK.tan);
    box([bx[0] + 0.1, bx[1] - 0.1], [FLOOR.glass, FLOOR.bench - 0.12], [bz[0] + 0.1, bz[1] - 0.1], INK.brown);
  }
}

function orchard(): void {
  // Duck pond, flat on the ground and only ankle deep.
  pieces.push({ shape: 'cylinder', size: [9, 0.04, 6.4], pos: [22, 0.02, 23], color: INK.tan, seg: 16, ...DECOR });
  pieces.push({ shape: 'cylinder', size: [8, 0.06, 5.4], pos: [22, 0.03, 23], color: INK.teal, seg: 16, ...DECOR });
  box([21.2, 22.8], [0, 0.3], [19.2, 27.2], INK.brown);
  for (const x of [21.2, 22.65]) for (const z of [19.3, 23.1, 26.95]) box([x, x + 0.15], [0.3, 1], [z, z + 0.15], INK.darkBrown);
  for (const [x, z, h, leaf] of [
    [13.6, 19.2, 2.9, INK.green], [15.2, 24.8, 3.1, INK.olive], [27, 18.2, 3, INK.olive], [27.2, 27, 2.8, INK.green], [17.6, 27.4, 3, INK.green],
    [27, 11, 3.2, INK.green], [25.6, -20.8, 3.2, INK.green], [26.4, -12.6, 3, INK.olive], [-27, -26.4, 3, INK.green], [-5.4, -26.8, 2.9, INK.olive],
    [-26.8, 20.4, 3, INK.olive], [-13.4, 25.8, 3.1, INK.green], [-5.6, 14.8, 3, INK.olive], [-27.2, -11.6, 3.1, INK.olive],
  ] as const) tree(x, z, h, leaf);
}

function checkpoint(): void {
  // Turnip Weighing and Regret Office: open to the north and west.
  box([4.3, 11.1], [0, FLOOR.shed], [20.3, 26.1], INK.tan);
  wall('x', [4.4, 11], [25.8, 26], [0, 3.2], INK.navy, [{ along: [7, 8.6], y: [0, 2.5] }]);
  wall('z', [20.4, 25.8], [10.8, 11], [0, 3.2], INK.navy, [{ along: [22, 23.6], y: [1.1, 2.1] }]);
  box([4.4, 4.6], [FLOOR.shed, 3.2], [20.4, 20.6], INK.cream);
  box([7.6, 7.8], [FLOOR.shed, 3.2], [20.4, 20.6], INK.cream);
  box([4.4, 4.6], [FLOOR.shed, 1.1], [23.2, 25.8], INK.navy);
  box([4.4, 4.6], [1.1, 3.2], [25.6, 25.8], INK.cream);
  box([4, 11.4], [3.2, 3.4], [20, 26.4], INK.red);
  box([3.95, 11.45], [3.05, 3.2], [19.9, 20], INK.cream, DECOR);
  lantern(7.7, 3, 23.2, 8, 9);

  // The big scales. They always say "plenty".
  box([-7.6, -5.2], [0, 0.25], [20.6, 23], INK.steel);
  box([-6.55, -6.25], [0.25, 2.9], [22.65, 22.95], INK.charcoal);
  pieces.push({ shape: 'cylinder', size: [1.5, 0.2, 1.5], pos: [-6.4, 3.1, 22.75], rot: [HALF, 0, 0], color: INK.cream, seg: 14 });
  pieces.push({ shape: 'box', size: [0.08, 0.6, 0.05], pos: [-6.24, 3.28, 22.62], rot: [0, 0, -0.7], color: INK.red, ...DECOR });
}

ground();
yard();
barn();
farmhouse();
towers();
field();
hayYard();
greenhouse();
orchard();
checkpoint();

export { lamps as harvestLamps, pieces as harvestPieces };
