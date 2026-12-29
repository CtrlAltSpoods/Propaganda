/**
 * The Breaker's Yard: a wreck cut in two, and round it the containers, cranes,
 * workshop and scrap of the people taking it apart. The sea is to the west,
 * the gate to the east. The ship itself is in `salvage_hull.ts`, the things to
 * hide as in `salvage_props.ts`.
 */
import type { Material } from '@gltf-transform/core';
import type { Builder } from './kit.ts';
import { clamp, cut, dice, dirt, hash, mix, noise, painted, type Rect, type Shade, smooth, SURFACES, type Surf, type V3, Yard } from './salvage_build.ts';
import { anchor, buildHull, cage, chain, DECK, half, hullZones, propeller, slice } from './salvage_hull.ts';

export const TITLE = "Breaker's Yard";
/** Edges of the ground people can walk on. */
export const EAST = 30, WEST = -30, NORTH = -26.5, SOUTH = 26.5;
/** The top of the slipway, and how low it runs. */
const SLIP = -23, LOW = -1.2, SEA = -0.55;
/** The workshop. */
export const SHED = { x0: 3, x1: 25, z0: 12.5, z1: 25.5, eaves: 6.2, ridge: 8, loft: 3, loftEnd: 12 };
export const CABIN = { x0: 22, x1: 28.5, z0: 6.5, z1: 11.3, floor: 0.16, top: 2.9 };
export const HUT = { x0: -14, x1: -6, z0: -25.5, z1: -19.5, top: 3.1 };

export interface Start { pos: V3; yaw: number }
export const STARTS: { props: Start[]; hunters: Start[] } = {
  props: ([
    [-19.5, 0, -9.5, 2], [-9, 0, -16.5, 0], [4.6, 0, -15.5, 2], [24.6, 0, -14, 1], [21, 0, -21, 3], [-20, 0, 9.5, 1],
    [-8.5, 0, 23.5, 0], [0.4, 0, 15.5, 2], [15, 0, 18.4, 3], [6, 0, 22.4, 0], [10, 3, 15, 1], [-15.2, 0.2, 2.6, 2],
    [-6.4, 0.2, -2.9, 1], [10.4, 0.2, -3, 1], [2.9, 2.8, 2.6, 2], [-18.4, 5.4, 1.6, 3],
  ] as const).map(([x, y, z, q]) => ({ pos: [x, y, z], yaw: (q * Math.PI) / 2 })),
  hunters: [24, 26.6].flatMap((x) => [-3.9, -1.3, 1.3, 3.9].map((z): Start => ({ pos: [x, 0, z], yaw: Math.PI / 2 }))),
};

const plain = (k: number): Shade => () => [k, k, k];

// ------------------------------------------------------------------ walls

interface WallStyle { shade?: Shade; cell?: number; turn?: boolean; group: string; surf: Surf; thick?: number; solid?: boolean }

/** A wall along an axis with holes cut in it, drawn and solid. */
function wall(y: Yard, axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, holes: Rect[], st: WallStyle): void {
  const t = (st.thick ?? 0.1) / 2;
  for (const r of cut({ a0, a1, b0: y0, b1: y1 }, holes)) {
    const min: V3 = axis === 'x' ? [r.a0, r.b0, at - t] : [at - t, r.b0, r.a0], max: V3 = axis === 'x' ? [r.a1, r.b1, at + t] : [at + t, r.b1, r.a1];
    y.box(st.group, st.surf, min, max, { shade: st.shade, cell: st.cell ?? 1.6, turn: st.turn });
    if (st.solid === false) continue;
    // Never thinner than a hand's width, or fast movers could slip through.
    const s = Math.max(t, 0.06);
    y.solid(axis === 'x' ? [r.a0, r.b0, at - s] : [at - s, r.b0, r.a0], axis === 'x' ? [r.a1, r.b1, at + s] : [at + s, r.b1, r.a1]);
  }
}

/** A steel frame round a doorway. */
function frame(y: Yard, group: string, axis: 'x' | 'z', at: number, r: Rect, surf: Surf = 'crane', w = 0.12): void {
  const p = (a: number, h: number): V3 => (axis === 'x' ? [a, h, at] : [at, h, a]);
  const [dx, dy] = axis === 'x' ? [w, 0.2] : [0.2, w];
  for (const a of [r.a0, r.a1]) y.box(group, surf, [p(a, 0)[0] - dx / 2, r.b0, p(a, 0)[2] - dy / 2], [p(a, 0)[0] + dx / 2, r.b1 + w / 2, p(a, 0)[2] + dy / 2]);
  y.beam(group, surf, p(r.a0, r.b1), p(r.a1, r.b1), 0.2, w);
}

// ------------------------------------------------------------------ containers

const LONG = 6.06, WIDE = 2.44, TALL = 2.59;
type End = 'n' | 's' | 'e' | 'w';
interface Box { id: string; x: number; z: number; y?: number; turn?: boolean; paint: V3; open?: End[]; cuts?: { side: End; a0: number; a1: number }[] }

/** Where the containers stand: the corner with the lowest x and z. */
export const BOXES: Box[] = [
  // The stair of boxes up to the bow.
  { id: 'steps', x: 1.7, z: -12.4, paint: [0.5, 0.13, 0.08], cuts: [{ side: 's', a0: 2.6, a1: 4.9 }, { side: 'n', a0: 5, a1: 7.2 }] },
  { id: 'under', x: 8, z: -12.4, paint: [0.1, 0.22, 0.34], open: ['e'] },
  { id: 'over', x: 8, z: -12.4, y: TALL, paint: [0.55, 0.32, 0.07] },
  // The maze in the north-east.
  { id: 'corner', x: 17.4, z: -11.6, paint: [0.12, 0.3, 0.22] },
  { id: 'gate', x: 26, z: -14, turn: true, paint: [0.5, 0.48, 0.43], open: ['s'], cuts: [{ side: 'w', a0: -13.4, a1: -11.4 }] },
  { id: 'tunnel', x: 9.4, z: -18.2, paint: [0.42, 0.44, 0.44], open: ['e', 'w'] },
  { id: 'middle', x: 17.8, z: -18.4, paint: [0.55, 0.2, 0.06] },
  { id: 'high', x: 17, z: -18.3, y: TALL, paint: [0.1, 0.24, 0.4] },
  { id: 'back', x: 26, z: -23.4, turn: true, paint: [0.45, 0.1, 0.08] },
  { id: 'far', x: 12, z: -24.6, paint: [0.14, 0.32, 0.36], cuts: [{ side: 's', a0: 13, a1: 16.6 }] },
  { id: 'store', x: 1.4, z: -22.6, paint: [0.42, 0.36, 0.2], open: ['w'], cuts: [{ side: 's', a0: 4.4, a1: 6.8 }] },
];

function container(y: Yard, c: Box): void {
  const g = 'containers', y0 = c.y ?? 0, X = c.turn ? WIDE : LONG, Z = c.turn ? LONG : WIDE;
  const x0 = c.x, x1 = c.x + X, z0 = c.z, z1 = c.z + Z, top = y0 + TALL, seed = Math.round(c.x * 7 + c.z * 3 + y0);
  const coat: Shade = (p) => {
    // Rust gathers along the bottom and in patches.
    const patch = clamp((noise(p[0] * 0.9 + p[2] * 0.9, p[1] * 0.8, seed) - 0.62) * 4), low = clamp(1 - (p[1] - y0) / 0.5) * 0.5, r = clamp(patch + low);
    const k = 0.7 + 0.3 * noise(p[0] * 0.5, p[1] + p[2] * 0.5, seed + 1);
    return [mix(c.paint[0], 0.26, r) * k * 1.5, mix(c.paint[1], 0.12, r) * k * 1.5, mix(c.paint[2], 0.06, r) * k * 1.5];
  };
  const edge: Shade = (p) => { const v = coat(p, [0, 1, 0]); return [v[0] * 0.7, v[1] * 0.7, v[2] * 0.7]; };
  const st: WallStyle = { group: g, surf: 'box', shade: coat, cell: 1, thick: 0.06 };
  const lo = y0 + 0.14, hi = top - 0.1, door = lo + 2.33;
  const holes = (side: End): Rect[] => [
    ...(c.cuts ?? []).filter((h) => h.side === side).map((h) => ({ a0: h.a0, a1: h.a1, b0: lo, b1: door })),
    ...(c.open?.includes(side) ? [side === 'n' || side === 's' ? { a0: x0 + 0.1, a1: x1 - 0.1, b0: lo, b1: door } : { a0: z0 + 0.1, a1: z1 - 0.1, b0: lo, b1: door }] : []),
  ];
  wall(y, 'x', z0 + 0.05, x0, x1, lo, hi, holes('n'), st);
  wall(y, 'x', z1 - 0.05, x0, x1, lo, hi, holes('s'), st);
  wall(y, 'z', x0 + 0.05, z0 + 0.08, z1 - 0.08, lo, hi, holes('w'), st);
  wall(y, 'z', x1 - 0.05, z0 + 0.08, z1 - 0.08, lo, hi, holes('e'), st);
  y.box(g, 'box', [x0 + 0.02, top - 0.1, z0 + 0.02], [x1 - 0.02, top - 0.02, z1 - 0.02], { shade: coat, cell: 1.2 });
  y.solid([x0, top - 0.1, z0], [x1, top, z1]);
  y.box(g, 'planks', [x0 + 0.05, y0 + 0.02, z0 + 0.05], [x1 - 0.05, lo, z1 - 0.05], { shade: dirt([0.75, 0.7, 0.62], seed), cell: 1.4 });
  // One that is shut is solid through and through.
  y.solid([x0, y0, z0], [x1, c.open || c.cuts ? lo : hi, z1]);
  // Posts, rails and corner castings.
  for (const x of [x0 + 0.05, x1 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) {
    y.beam(g, 'box', [x, y0, z], [x, top, z], 0.12, 0.12, edge);
    for (const h of [y0 + 0.06, top - 0.06]) y.box(g, 'steel', [x - 0.09, h - 0.06, z - 0.09], [x + 0.09, h + 0.06, z + 0.09]);
  }
  for (const h of [y0 + 0.07, top - 0.05]) {
    for (const z of [z0 + 0.04, z1 - 0.04]) y.beam(g, 'box', [x0, h, z], [x1, h, z], 0.1, 0.12, edge);
    for (const x of [x0 + 0.04, x1 - 0.04]) y.beam(g, 'box', [x, h, z0], [x, h, z1], 0.1, 0.12, edge);
  }
  for (const h of c.cuts ?? []) frame(y, g, h.side === 'n' || h.side === 's' ? 'x' : 'z', { n: z0 + 0.05, s: z1 - 0.05, w: x0 + 0.05, e: x1 - 0.05 }[h.side], { a0: h.a0, a1: h.a1, b0: lo, b1: door }, 'rust', 0.07);
  // The doors: shut with their four locking bars, or folded right back.
  const end: End = c.turn ? (c.open?.[0] === 's' ? 's' : 'n') : c.open?.[0] === 'w' ? 'w' : 'e';
  const out = end === 'e' || end === 's' ? 1 : -1, face = { e: x1, w: x0, s: z1, n: z0 }[end];
  const put = (a: number, h: number, d: number): V3 => (c.turn ? [x0 + a, h, face + d * out] : [face + d * out, h, z0 + a]);
  if (!c.open?.includes(end)) {
    for (const a of [0.45, 0.95, 1.5, 2]) {
      y.tube(g, 'steel', [put(a, y0 + 0.1, 0.03), put(a, top - 0.1, 0.03)], 0.02, 6);
      y.beam(g, 'steel', put(a, y0 + 1.1, 0.05), put(a + 0.3, y0 + 1.1, 0.05), 0.02, 0.04);
    }
  } else {
    for (const side of [-1, 1]) {
      const s = side < 0 ? -0.08 : WIDE + 0.08;
      const p = put(s - 0.03, lo, -1.2), q = put(s + 0.03, hi, -0.02);
      y.box(g, 'box', [Math.min(p[0], q[0]), lo, Math.min(p[2], q[2])], [Math.max(p[0], q[0]), hi, Math.max(p[2], q[2])], { shade: coat, cell: 1.2 });
    }
  }
  if (!c.cuts?.some((h) => h.side === (c.turn ? 'w' : 's'))) letters(y, 'CODE', c.turn ? [x0 - 0.02, y0 + 2.12, z0 + 0.5] : [x0 + 2.9, y0 + 2.12, z1 + 0.02], c.turn ? [0, 0, 1.7] : [1.7, 0, 0], 0.2, [0.85, 0.85, 0.82]);
}

// ------------------------------------------------------------------ painted letters

/** Rows of the picture with the lettering on it. */
export const LETTERS = { NAME: 'MORWENNA', PORT: 'FALMOUTH', SIGN: "BREAKER'S YARD", CODE: 'BRKU 417 320 7' } as const;
type Row = keyof typeof LETTERS;
const rowOf = (row: Row) => Object.keys(LETTERS).indexOf(row) / 4;

/** A line of lettering on a flat wall: `o` is its top left corner, `along` its length. */
function letters(y: Yard, row: Row, o: V3, along: V3, height: number, colour: V3): void {
  const v = rowOf(row);
  y.loft('signs', 'letters', 1, 1, (i, j) => [o[0] + along[0] * i, o[1] - height * j, o[2] + along[2] * i], { flip: true, plate: () => colour, uv: (i, j) => [i, v + j / 4] });
}

/** The ship's name on the bow, on both sides, following the plating. */
function hullName(y: Yard): void {
  // Its corners lie on the same lines as the plating's, or the plating would come through.
  const v = rowOf('NAME'), rows = [6.2, 6, 5.45], x0 = 11, n = 9;
  for (const side of [1, -1]) {
    y.loft('signs', 'letters', n, 2, (i, j) => {
      const x = x0 + (side > 0 ? i : n - i) * 0.5;
      return [x, rows[j]!, side * (half(x, rows[j]!) + 0.035)];
    }, { flip: true, plate: () => [0.75, 0.74, 0.68], uv: (i, j) => [i / n, v + (6.2 - rows[j]!) / 3] });
  }
  letters(y, 'NAME', [-24.03, 5.95, -1.7], [0, 0, 3.4], 0.5, [0.75, 0.74, 0.68]);
  letters(y, 'PORT', [-24.03, 5.3, -1.1], [0, 0, 2.2], 0.34, [0.75, 0.74, 0.68]);
}

// ------------------------------------------------------------------ ground, sea and what is beyond

const trodden: Shade = (p) => {
  const big = noise(p[0] * 0.13, p[2] * 0.13, 51), small = noise(p[0] * 0.7, p[2] * 0.7, 52);
  // Rust washes out round the wreck, and lorries have packed the way in from the gate.
  const red = clamp(1 - Math.abs(p[2]) / 11) * clamp((24 - Math.abs(p[0] + 2)) / 10) * small, road = clamp(1 - Math.abs(p[2] - Math.sin(p[0] * 0.2) * 2) / 4) * clamp((p[0] - 18) / 5);
  const k = mix(0.62, 1.05, big * 0.6 + small * 0.4) * mix(1, 0.8, road);
  return [k * mix(1, 1.1, red), k * mix(0.96, 0.74, red), k * mix(0.92, 0.6, red)];
};

function ground(y: Yard): void {
  const G = 'ground';
  y.sheet(G, 'mud', [SLIP, 0, SOUTH], [EAST - SLIP, 0, 0], [0, 0, NORTH - SOUTH], { shade: trodden, cell: 1.5 });
  y.solid([SLIP, -1.6, NORTH], [EAST, 0, SOUTH]);
  // The slipway runs down into the water between two strips of beach.
  const drop = (x: number) => clamp((SLIP - x) / (SLIP - WEST)) * LOW;
  const wet: Shade = (p) => { const k = mix(1, 0.42, smooth((0.1 - p[1]) / 0.75)) * (0.72 + 0.28 * noise(p[0] * 0.6, p[2] * 0.6, 8)); return [k, k, k * 0.97]; };
  y.loft(G, (_, j) => (j > 5 && j < 12 ? 'concrete' : 'sand'), 7, 18, (i, j) => [mix(WEST, SLIP, i / 7), drop(mix(WEST, SLIP, i / 7)), mix(SOUTH, NORTH, j / 18)], { shade: wet, uv: (i, j) => [i, -j * 2.944] });
  y.solidHex([[WEST, LOW - 1, NORTH], [SLIP, -1.6, NORTH], [SLIP, -1.6, SOUTH], [WEST, LOW - 1, SOUTH]], [[WEST, LOW, NORTH], [SLIP, 0, NORTH], [SLIP, 0, SOUTH], [WEST, LOW, SOUTH]]);
  for (const z of [-2.2, 2.2]) y.beam(G, 'rust', [WEST - 6, drop(WEST) - 1.02, z], [SLIP + 0.3, 0.02, z], 0.12, 0.1);

  // Concrete under the wreck, broken at its edges.
  y.loft(G, 'concrete', 30, 10, (i, j) => {
    const x = mix(-22, 20, i / 30), z = mix(7.2, -7.2, j / 10), out = i === 0 || i === 30 || j === 0 || j === 10;
    return [x + (out ? (hash(i, j, 1) - 0.5) * 1.1 : 0), 0.012, z + (out ? (hash(i, j, 2) - 0.5) * 1.1 : 0)];
  }, { shade: (p) => { const s = trodden(p, [0, 1, 0]); return [s[0] * 0.85, s[1] * 0.85, s[2] * 0.85]; }, uv: (i, j) => [i * 1.4, j * 1.44] });

  // Puddles, each a flat pool with a wandering edge.
  const pools: [number, number, number, number][] = [
    [20.5, 3.6, 1.9, 1.1], [16, -7.4, 1.6, 0.8], [-1, -6.6, 1.5, 1], [-12, 9.6, 2.2, 1.1], [-20, -7.6, 1.5, 1.9], [23.8, -7.2, 1.3, 1.1], [10.8, -13.9, 1.7, 0.7],
    [-4.6, 8.7, 1.2, 0.8], [0.5, 20.5, 1, 1.8], [26.6, 15, 0.8, 1.8], [-9.6, -9.4, 1.9, 0.9], [22, -14, 1.6, 0.8], [13.5, 9.6, 2, 0.8], [-1, 0.6, 1.2, 0.9], [-1.5, -18, 1.4, 1.1],
  ];
  for (const [cx, cz, rx, rz] of pools) {
    y.loft(G, 'puddle', 18, 1, (i, j) => {
      const a = (i / 18) * Math.PI * 2, k = j ? 0.72 + 0.5 * noise(Math.cos(a) * 1.7 + cx, Math.sin(a) * 1.7 + cz, 3) : 0;
      return [cx + Math.cos(a) * rx * k, 0.022, cz + Math.sin(a) * rz * k];
    });
  }
  // Rails for the gantry, sunk in the ground.
  for (const z of [-8.2, 8.2]) y.beam(G, 'steel', [-22, 0.02, z], [20, 0.02, z], 0.14, 0.06, dirt([1.6, 1.4, 1.2], 4));

  // ---- the sea, and the coast running out to the haze
  y.sheet('beyond', 'water', [-260, SEA, 220], [237, 0, 0], [0, 0, -440], { shade: plain(1), cell: 80 });
  const xs = [-100, -70, -50, -38, -30, -23, -8, 8, 22, 30, 36, 46, 62, 86, 120, 170], zs = [-190, -130, -90, -62, -46, -36, -30, NORTH, 0, SOUTH, 30, 36, 46, 62, 90, 130, 190];
  const height = (x: number, z: number) => {
    const beach = -23 - clamp((Math.abs(z) - 30) / 60) * 30 * (z > 0 ? 1.1 : 0.4), out = Math.max(Math.abs(z) - 34, x - 40, 0);
    if (x < beach) return Math.max(-3, (x - beach) * 0.17);
    return smooth(out / 110) * (10 + 26 * noise(x * 0.021, z * 0.021, 61)) + (out > 4 ? noise(x * 0.1, z * 0.1, 62) * 1.4 : 0);
  };
  y.loft('beyond', (i, j) => (xs[i]! < -24 ? 'sand' : Math.abs(zs[j]! + zs[j + 1]!) > 90 || xs[i]! > 45 ? 'hill' : 'mud'), xs.length - 1, zs.length - 1,
    (i, j) => { const x = xs[i]!, z = zs[zs.length - 1 - j]!; return [x, height(x, z), z]; }, {
      plate: (i, j) => { const x = (xs[i]! + xs[i + 1]!) / 2, z = (zs[zs.length - 1 - j]! + zs[zs.length - 2 - j]!) / 2; return x > WEST && x < EAST && z > NORTH && z < SOUTH ? null : [1, 1, 1]; },
      shade: (p) => { const k = 0.6 + 0.4 * noise(p[0] * 0.05, p[2] * 0.05, 9); return [k, k, k]; },
      uv: (i, j) => [xs[i]!, -zs[zs.length - 1 - j]!],
    });
  // Sheds, stacks and masts seen dimly over the fence.
  const d = dice(5);
  for (let i = 0; i < 15; i++) {
    const south = i % 2 === 0, x = mix(-14, 60, d()), z = (south ? 1 : -1) * mix(42, 74, d()), w = mix(6, 14, d()), h = mix(5, 11, d()), e = mix(4, 9, d()), b = height(x, z) - 1;
    y.box('beyond', 'iron', [x - w, b, z - e], [x + w, b + h, z + e], { shade: plain(mix(0.5, 0.85, d())), cell: 30 });
    y.loft('beyond', 'iron', 1, 2, (s, t) => [x + (s ? w + 0.4 : -w - 0.4), b + h + (t === 1 ? e * 0.42 : -0.1), z + (1 - t) * (e + 0.4)], { plate: () => [0.5, 0.5, 0.5], uv: (s, t) => [s * w * 2, t * e] });
  }
  for (const [x, z, h] of [[58, -34, 30], [66, 30, 36], [22, 72, 34]] as const) {
    y.lattice('beyond', 'crane', [x, 0, z], [x, h, z], 1.8, 1.6, 3.2, 0.22);
    y.lattice('beyond', 'crane', [x - 9, h, z + 3], [x + 26, h + 1, z - 8], 1.5, 0.8, 3, 0.18);
  }
  // Two hulks waiting their turn off the beach.
  for (const [cx, cz, s, turn, tone] of [[-78, 34, 1.7, 0.5, 0.5], [-96, -40, 2.2, -0.35, 0.42]] as const) {
    const ys = [0, 1.4, 2.8, 5.4, 6.6], c = Math.cos(turn), n = Math.sin(turn);
    const at = (x: number, yy: number, z: number): V3 => [cx + (x * c - z * n) * s, SEA - 1.6 + yy * s, cz + (x * n + z * c) * s];
    for (const side of [1, -1]) y.loft('beyond', 'rust', 14, 4, (i, j) => { const x = mix(-24, 19.4, i / 14); return at(x, ys[j]!, side * half(x, ys[j]!)); }, { flip: side < 0, plate: () => [tone, tone, tone * 1.1], uv: (i, j) => [i * 3, j * 2] });
    y.loft('beyond', 'rust', 1, 2, (i, j) => at(i ? 19 : -24, 5.6, (1 - j) * 5), { plate: () => [0.5, 0.45, 0.4], uv: (i, j) => [i * 40, j * 5] });
    for (const [x0, x1, w, h] of [[-21, -13, 4, 9.4], [-19, -14, 3.4, 12]] as const) {
      const ring = [[x0, w], [x1, w], [x1, -w], [x0, -w], [x0, w]] as const;
      y.loft('beyond', 'white', 4, 1, (i, j) => at(ring[i]![0], j ? h : 5.4, ring[i]![1]), { plate: () => [0.5, 0.5, 0.5], uv: (i, j) => [i * 4, j * 4] });
    }
    y.beam('beyond', 'rust', at(4, 5.4, 0), at(4, 17, 0), 0.5, 0.5);
  }
}

/** Sheets of old iron on posts, and the walls nobody sees above them. */
function fence(y: Yard): void {
  const H = 3.1, T = 0.05;
  const run = (axis: 'x' | 'z', at: number, a0: number, a1: number, inward: 1 | -1) => {
    const n = Math.round((a1 - a0) / 1.06), w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const a = a0 + i * w, k = 0.55 + 0.45 * hash(i, Math.round(at), 1), top = H + (hash(i, Math.round(at), 2) - 0.5) * 0.35, hue = hash(i, Math.round(at), 3);
      const tint: V3 = hue > 0.86 ? [k * 0.5, k * 0.72, k * 0.72] : hue > 0.7 ? [k, k * 0.72, k * 0.55] : [k, k * 0.95, k * 0.9], low = axis === 'x' && a < SLIP ? LOW : 0, o = 0.02 * (i % 2);
      const min: V3 = axis === 'x' ? [a - 0.03, low, at - T / 2 + o] : [at - T / 2 + o, low, a - 0.03], max: V3 = axis === 'x' ? [a + w + 0.03, top, at + T / 2 + o] : [at + T / 2 + o, top, a + w + 0.03];
      y.box('fence', 'iron', min, max, { shade: dirt(tint, i), cell: 3.4 });
    }
    for (let i = 0; i <= n; i += 3) {
      const a = a0 + i * w, s = at + inward * 0.12;
      y.beam('fence', 'rust', axis === 'x' ? [a, axis === 'x' && a < SLIP ? LOW : 0, s] : [s, 0, a], axis === 'x' ? [a, H - 0.2, s] : [s, H - 0.2, a], 0.1, 0.1);
    }
    for (const h of [0.7, 2.4]) y.beam('fence', 'rust', axis === 'x' ? [a0, h, at + inward * 0.07] : [at + inward * 0.07, h, a0], axis === 'x' ? [a1, h, at + inward * 0.07] : [at + inward * 0.07, h, a1], 0.06, 0.08);
  };
  run('x', NORTH, WEST, EAST, 1);
  run('x', SOUTH, WEST, EAST, -1);
  run('z', EAST, NORTH, -3.4, -1);
  run('z', EAST, 3.4, SOUTH, -1);
  const up = 16;
  y.solid([WEST - 0.5, -2.5, NORTH - 0.5], [EAST + 0.5, up, NORTH + 0.1]);
  y.solid([WEST - 0.5, -2.5, SOUTH - 0.1], [EAST + 0.5, up, SOUTH + 0.5]);
  y.solid([EAST - 0.1, -1, NORTH], [EAST + 0.5, up, SOUTH]);
  y.solid([WEST - 0.5, -2.5, NORTH], [WEST, up, SOUTH]);
  // The gate: two leaves of tube and mesh, chained, with the yard's name over them.
  for (const s of [-1, 1]) {
    y.block('fence', 'crane', [EAST - 0.25, 0, s * 3.4 - 0.15], [EAST + 0.05, 4.9, s * 3.4 + 0.15]);
    for (const h of [0.15, 1.3, 2.6]) y.tube('fence', 'crane', [[EAST - 0.1, h, s * 0.06], [EAST - 0.1, h, s * 3.2]], 0.035, 7);
    for (let i = 0; i <= 12; i++) y.tube('fence', 'steel', [[EAST - 0.1, 0.15, s * mix(0.06, 3.2, i / 12)], [EAST - 0.1, 2.6, s * mix(0.06, 3.2, i / 12)]], i % 12 ? 0.012 : 0.035, i % 12 ? 4 : 7);
  }
  chain(y, 'fence', [[EAST - 0.16, 1.4, -0.3], [EAST - 0.2, 1.2, 0], [EAST - 0.16, 1.4, 0.3]], 0.018);
  y.box('fence', 'white', [EAST - 0.16, 4, -3.4], [EAST - 0.04, 4.9, 3.4], { shade: painted([0.62, 0.6, 0.54], 2, -99, 0.75) });
  letters(y, 'SIGN', [EAST - 0.19, 4.78, -2.9], [0, 0, 5.8], 0.66, [0.1, 0.11, 0.13]);
}

// ------------------------------------------------------------------ workshop

const roofAt = (z: number) => { const m = (SHED.z0 + SHED.z1) / 2; return SHED.eaves + (SHED.ridge - SHED.eaves) * (1 - Math.abs(z - m) / (SHED.z1 - m)); };

function shed(y: Yard): void {
  const g = 'shed', { x0, x1, z0, z1, eaves, loft, loftEnd } = SHED, m = (z0 + z1) / 2, iron = (tint: V3, seed: number): WallStyle => ({ group: g, surf: 'iron', shade: dirt(tint, seed), cell: 2.2, thick: 0.08 });
  const doors = {
    big: { a0: 15.6, a1: 20, b0: 0, b1: 4.4 }, up: { a0: 5.9, a1: 7.9, b0: loft, b1: loft + 2.4 },
    west: { a0: 16.6, a1: 18.8, b0: 0, b1: 2.45 }, east: { a0: 14.2, a1: 16.4, b0: 0, b1: 2.6 }, store: { a0: 14.4, a1: 16.4, b0: 0, b1: 2.45 },
  };
  const panes = (list: number[], w: number, b0: number, b1: number): Rect[] => list.map((c) => ({ a0: c - w / 2, a1: c + w / 2, b0, b1 }));
  const north = panes([10, 13, 22.4], 1.7, 4, 5.3), south = panes([5, 8.4, 14, 18, 22], 2, 3.9, 5.3), west = panes([15, 21.5], 1.8, 4, 5.4);
  wall(y, 'x', z0, x0, x1, 0, eaves, [doors.big, doors.up, ...north], iron([0.95, 0.92, 0.88], 1));
  wall(y, 'x', z1, x0, x1, 0, eaves, south, iron([0.8, 0.85, 0.85], 2));
  wall(y, 'z', x0, z0, z1, 0, eaves, [doors.west, ...west], iron([0.95, 0.85, 0.78], 3));
  wall(y, 'z', x1, z0, z1, 0, eaves, [doors.east], iron([0.8, 0.82, 0.8], 4));
  const pane = (axis: 'x' | 'z', at: number, r: Rect) => {
    const mid = (r.a0 + r.a1) / 2, h = (r.b0 + r.b1) / 2, p = (a: number, b: number): V3 => (axis === 'x' ? [a, b, at] : [at, b, a]);
    y.box(g, 'glass', axis === 'x' ? [r.a0, r.b0, at - 0.01] : [at - 0.01, r.b0, r.a0], axis === 'x' ? [r.a1, r.b1, at + 0.01] : [at + 0.01, r.b1, r.a1]);
    y.solid(axis === 'x' ? [r.a0, r.b0, at - 0.06] : [at - 0.06, r.b0, r.a0], axis === 'x' ? [r.a1, r.b1, at + 0.06] : [at + 0.06, r.b1, r.a1]);
    for (const a of [r.a0, mid, r.a1]) y.beam(g, 'steel', p(a, r.b0), p(a, r.b1), 0.05, 0.12);
    for (const b of [r.b0, h, r.b1]) y.beam(g, 'steel', p(r.a0, b), p(r.a1, b), 0.12, 0.05);
  };
  north.forEach((r) => pane('x', z0, r));
  south.forEach((r) => pane('x', z1, r));
  west.forEach((r) => pane('z', x0, r));
  frame(y, g, 'x', z0, doors.big, 'crane', 0.2);
  frame(y, g, 'x', z0, doors.up);
  frame(y, g, 'z', x0, doors.west);
  frame(y, g, 'z', x1, doors.east);
  // The big door has been slid aside along its rail.
  y.beam(g, 'steel', [11, 4.62, z0 - 0.14], [20.4, 4.62, z0 - 0.14], 0.08, 0.12);
  y.box(g, 'iron', [11.1, 0.08, z0 - 0.2], [15.4, 4.55, z0 - 0.12], { shade: dirt([0.45, 0.6, 0.62], 7), cell: 1.6 });

  // Gables and roof. Some of its sheets are clear, and let the sun in.
  for (const x of [x0, x1]) for (const s of [1, -1]) y.loft(g, 'iron', 8, 1, (i, j) => { const z = mix(z0, z1, i / 8); return [x + s * 0.04, j ? roofAt(z) : eaves - 0.02, z]; }, { flip: s > 0, plate: () => [0.8, 0.76, 0.72], uv: (i, j) => [i * 1.6, -j * 1.8] });
  const clear = (i: number, j: number) => (j === 1 || j === 4) && [3, 7, 12, 16].includes(i);
  for (const [up, flip] of [[0.03, false], [-0.03, true]] as const) {
    y.loft(g, (i, j) => (clear(i, j) ? 'glass' : 'iron'), 20, 6, (i, j) => { const z = mix(z1 + 0.35, z0 - 0.35, j / 6); return [mix(x0 - 0.3, x1 + 0.3, i / 20), roofAt(z) + up, z]; },
      { flip, plate: (i, j) => (clear(i, j) && flip ? null : ((k): V3 => [k, k * 0.96, k * 0.92])(0.55 + 0.45 * hash(i, j, 14))), uv: (i, j) => [i * 1.13, j * 2.28] });
  }
  for (const [a, c] of [[z0 - 0.3, m], [m, z1 + 0.3]] as const) y.ramp('z', a, c, x0 - 0.3, x1 + 0.3, roofAt(a), roofAt(c), 0.1);
  for (const x of [x0 + 0.2, 7.5, loftEnd, 16.2 + 4.4, x1 - 0.2]) {
    for (const [z, s] of [[z0 + 0.2, 1], [z1 - 0.2, -1]] as const) {
      y.beam(g, 'crane', [x, 0, z], [x, eaves - 0.1, z], 0.2, 0.24);
      y.solid([x - 0.12, 0, z - 0.14], [x + 0.12, eaves, z + 0.14]);
      y.beam(g, 'crane', [x, eaves - 0.15, z], [x, SHED.ridge - 0.2, m], 0.16, 0.28);
      y.beam(g, 'crane', [x, eaves - 1, z], [x, roofAt(z + s * 1.3) - 0.2, z + s * 1.3], 0.1, 0.12);
    }
    y.beam(g, 'crane', [x, eaves - 0.12, z0], [x, eaves - 0.12, z1], 0.08, 0.1);
  }
  for (let k = 1; k < 8; k++) if (k !== 4) { const z = mix(z0, z1, k / 8); y.beam(g, 'rust', [x0, roofAt(z) - 0.12, z], [x1, roofAt(z) - 0.12, z], 0.07, 0.12); }
  // The travelling hoist, a hook block hanging from it.
  y.beam(g, 'crane', [14.4, 5.6, z0 + 0.4], [14.4, 5.6, z1 - 0.4], 0.24, 0.4);
  y.box(g, 'crane', [14.1, 5.2, 19.4], [14.7, 5.75, 20.4]);
  hook(y, g, [14.4, 5.2, 19.9], 2.1, 0.6);

  // Floor, loft and the wall of the store beneath it.
  const slab: Shade = (p) => { const k = 0.62 + 0.38 * noise(p[0] * 0.5, p[2] * 0.5, 71); return [k, k * 0.97, k * 0.92]; };
  y.sheet(g, 'concrete', [x0, 0.018, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { shade: slab, cell: 1.6 });
  const stair: Rect = { a0: loftEnd - 0.001, a1: loftEnd, b0: 0, b1: 0 };
  void stair;
  y.box(g, 'planks', [x0 + 0.05, loft - 0.08, z0 + 0.05], [loftEnd, loft, z1 - 0.05], { shade: dirt([0.95, 0.88, 0.8], 5), cell: 1.4 });
  y.solid([x0, loft - 0.2, z0], [loftEnd, loft, z1]);
  for (let x = x0 + 0.8; x < loftEnd; x += 1.2) y.beam(g, 'rust', [x, loft - 0.18, z0], [x, loft - 0.18, z1], 0.08, 0.2);
  y.beam(g, 'crane', [loftEnd - 0.08, loft - 0.16, z0], [loftEnd - 0.08, loft - 0.16, z1], 0.14, 0.3);
  wall(y, 'z', loftEnd - 0.1, z0 + 0.1, z1 - 0.1, 0, loft - 0.2, [doors.store, { a0: 21, a1: 23, b0: 0, b1: 2.45 }], { group: g, surf: 'planks', shade: dirt([0.7, 0.62, 0.54], 8), cell: 1.4, thick: 0.1, turn: true });
  frame(y, g, 'z', loftEnd - 0.1, doors.store);
  frame(y, g, 'z', loftEnd - 0.1, { a0: 21, a1: 23, b0: 0, b1: 2.45 });
  y.rail(g, [loftEnd - 0.05, loft, z0 + 0.15], [loftEnd - 0.05, loft, 23.8]);
  y.stairs(g, 'workshop stairs', 'x', 16.4, loftEnd, 23.9, 25.35, 0, loft, 'low');
  // The office on the loft: half glass, half boards.
  const o = { x: 8.4, z: 19.2 }, h = loft + 2.5;
  const office: WallStyle = { group: g, surf: 'planks', shade: dirt([0.62, 0.7, 0.66], 9), cell: 1.4, thick: 0.08, turn: true };
  const oDoor: Rect = { a0: 21.6, a1: 23.3, b0: loft, b1: loft + 2.35 }, oWin: Rect = { a0: 19.5, a1: 21.3, b0: loft + 1, b1: loft + 2.1 }, oDoor2: Rect = { a0: 3.5, a1: 5.2, b0: loft, b1: loft + 2.35 }, oWin2: Rect = { a0: 5.7, a1: 8, b0: loft + 1, b1: loft + 2.1 };
  wall(y, 'z', o.x, o.z, z1 - 0.05, loft, h, [oDoor, oWin], office);
  wall(y, 'x', o.z, x0 + 0.05, o.x, loft, h, [oDoor2, oWin2], office);
  pane('z', o.x, oWin);
  pane('x', o.z, oWin2);
  frame(y, g, 'z', o.x, oDoor, 'planks', 0.09);
  frame(y, g, 'x', o.z, oDoor2, 'planks', 0.09);
  y.block(g, 'planks', [x0 + 0.05, h, o.z - 0.04], [o.x + 0.04, h + 0.08, z1 - 0.05], { shade: dirt([0.7, 0.66, 0.6], 10) });

  // Benches along the south wall, and a rack of pipes.
  for (const [a, b] of [[17.2, 20], [21, 24.2]] as const) bench(y, g, a, z1 - 0.95, b, z1 - 0.15);
  // The way up to the bow.
  y.gangway('gangways', 'z', 5.35, z0 + 0.1, 6.1, 7.8, DECK + 0.02, loft + 0.02);
}

/** A workbench along x: thick boards on a steel frame, with a shelf below. */
function bench(y: Yard, g: string, x0: number, z0: number, x1: number, z1: number): void {
  const T = 0.9;
  y.box(g, 'planks', [x0, T - 0.07, z0], [x1, T, z1], { shade: dirt([0.8, 0.7, 0.6], Math.round(x0)), cell: 0.8 });
  y.box(g, 'planks', [x0 + 0.05, 0.22, z0 + 0.08], [x1 - 0.05, 0.26, z1], { shade: dirt([0.6, 0.55, 0.5], 3) });
  for (const x of [x0 + 0.06, (x0 + x1) / 2, x1 - 0.06]) for (const z of [z0 + 0.06, z1 - 0.06]) y.beam(g, 'crane', [x, 0, z], [x, T - 0.07, z], 0.07, 0.07);
  y.solid([x0, 0, z0], [x1, T, z1]);
}

/** A hook block on its ropes, hanging `drop` metres below `top`. */
function hook(y: Yard, g: string, top: V3, drop: number, s: number): void {
  const [x, h, z] = top, b = h - drop;
  for (const k of [-0.1, 0.1]) y.tube(g, 'rope', [[x + k * s, h, z], [x + k * s, b, z]], 0.014, 5);
  y.box(g, 'crane', [x - 0.2 * s, b - 0.5 * s, z - 0.13 * s], [x + 0.2 * s, b, z + 0.13 * s]);
  y.tube(g, 'steel', Array.from({ length: 12 }, (_, i): V3 => { const a = Math.PI * (0.5 - (i / 11) * 1.45); return [x + Math.cos(a) * 0.19 * s, b - 0.78 * s + Math.sin(a) * 0.2 * s, z]; }), (i) => s * mix(0.065, 0.025, i / 11), 8);
}

// ------------------------------------------------------------------ huts

function huts(y: Yard): void {
  // The site office by the gate.
  const c = CABIN, g = 'cabin', st: WallStyle = { group: g, surf: 'white', shade: painted([0.26, 0.42, 0.44], 21, 0.1), cell: 0.9, thick: 0.1 };
  const T = c.top - 0.12, win = (a: number, w: number): Rect => ({ a0: a - w / 2, a1: a + w / 2, b0: 1.15, b1: 2.05 });
  const west: Rect = { a0: 8.1, a1: 9.8, b0: c.floor, b1: 2.5 }, north: Rect = { a0: 25.6, a1: 27.3, b0: c.floor, b1: 2.5 };
  const nWin = [win(23.9, 1.5)], sWin = [win(24, 1.6), win(26.8, 1.6)];
  wall(y, 'x', c.z0, c.x0, c.x1, c.floor, T, [north, ...nWin], st);
  wall(y, 'x', c.z1, c.x0, c.x1, c.floor, T, sWin, st);
  wall(y, 'z', c.x0, c.z0 + 0.05, c.z1 - 0.05, c.floor, T, [west], st);
  wall(y, 'z', c.x1, c.z0 + 0.05, c.z1 - 0.05, c.floor, T, [], st);
  y.block(g, 'planks', [c.x0, 0, c.z0], [c.x1, c.floor, c.z1], { shade: dirt([0.6, 0.55, 0.5], 22), cell: 1.4 });
  y.block(g, 'white', [c.x0 - 0.15, T, c.z0 - 0.15], [c.x1 + 0.15, c.top, c.z1 + 0.15], { shade: painted([0.5, 0.5, 0.48], 23) });
  for (const [r, z] of [...nWin.map((r) => [r, c.z0] as const), ...sWin.map((r) => [r, c.z1] as const)]) {
    y.box(g, 'glass', [r.a0, r.b0, z - 0.01], [r.a1, r.b1, z + 0.01]);
    y.solid([r.a0, r.b0, z - 0.06], [r.a1, r.b1, z + 0.06]);
    for (const a of [r.a0, r.a1]) y.beam(g, 'steel', [a, r.b0, z], [a, r.b1, z], 0.05, 0.13);
    for (const b of [r.b0, r.b1]) y.beam(g, 'steel', [r.a0, b, z], [r.a1, b, z], 0.13, 0.05);
  }
  frame(y, g, 'z', c.x0, west, 'steel', 0.07);
  frame(y, g, 'x', c.z0, north, 'steel', 0.07);
  cage(y, g, [25.2, T - 0.1, 8.9]);
  y.lamp('office', [25.2, T - 0.25, 8.9], 12, 9, [1, 0.84, 0.62]);

  // The buoy store: concrete, with an iron roof that falls towards the fence.
  const h = HUT, H = 'hut', s: WallStyle = { group: H, surf: 'concrete', shade: dirt([1.2, 1.15, 1.05], 24), cell: 1.4, thick: 0.24 };
  const door: Rect = { a0: -11.4, a1: -8.9, b0: 0, b1: 2.45 }, side: Rect = { a0: -23.8, a1: -22, b0: 0, b1: 2.45 };
  wall(y, 'x', h.z1, h.x0, h.x1, 0, h.top - 0.1, [door], s);
  wall(y, 'x', h.z0, h.x0, h.x1, 0, h.top - 0.1, [], s);
  wall(y, 'z', h.x0 + 0.12, h.z0 + 0.12, h.z1 - 0.12, 0, h.top - 0.1, [{ a0: -23.3, a1: -21.8, b0: 1.3, b1: 2.2 }], s);
  wall(y, 'z', h.x1 - 0.12, h.z0 + 0.12, h.z1 - 0.12, 0, h.top - 0.1, [side], s);
  y.box(H, 'glass', [h.x0 + 0.11, 1.3, -23.3], [h.x0 + 0.13, 2.2, -21.8]);
  y.solid([h.x0 + 0.05, 1.3, -23.3], [h.x0 + 0.19, 2.2, -21.8]);
  frame(y, H, 'x', h.z1, door, 'planks', 0.12);
  frame(y, H, 'z', h.x1 - 0.12, side, 'planks', 0.12);
  y.block(H, 'iron', [h.x0 - 0.3, h.top - 0.1, h.z0 - 0.2], [h.x1 + 0.3, h.top, h.z1 + 0.5], { shade: dirt([0.8, 0.7, 0.62], 25), cell: 1.4, turn: true });
  for (let x = h.x0 + 1; x < h.x1; x += 1.5) y.beam(H, 'planks', [x, h.top - 0.2, h.z0], [x, h.top - 0.2, h.z1], 0.09, 0.18);
  y.sheet(H, 'concrete', [h.x0, 0.016, h.z1], [h.x1 - h.x0, 0, 0], [0, 0, h.z0 - h.z1], { cell: 1.6 });
  cage(y, H, [-10, 2.7, -22.6]);
  y.lamp('buoy_store', [-10, 2.55, -22.6], 16, 10);
}

// ------------------------------------------------------------------ cranes

function gantry(y: Yard): void {
  const g = 'gantry', foot = 8.2, top = 14.4;
  for (const s of [-1, 1]) {
    for (const x of [-3.2, 1.2]) {
      y.beam(g, 'crane', [x, 0.75, s * foot], [mix(x, -1, 0.35), top - 0.7, s * (foot - 0.4)], 0.42, 0.5, dirt([1, 1, 1], x));
      y.block(g, 'crane', [x - 0.55, 0.32, s * foot - 0.3], [x + 0.55, 0.8, s * foot + 0.3]);
      for (const k of [-0.34, 0.34]) y.tube(g, 'steel', [[x + k, 0.27, s * foot - 0.12], [x + k, 0.27, s * foot + 0.12]], 0.24, 14);
      y.solid([x - 0.6, 0, s * foot - 0.3], [x + 0.6, 0.8, s * foot + 0.3]);
      y.solid([x - 0.3, 0.8, s * foot - 0.32], [x + 0.35, 5, s * foot + 0.28]);
    }
    y.beam(g, 'crane', [-3.1, 3.2, s * (foot - 0.08)], [1.1, 3.2, s * (foot - 0.08)], 0.26, 0.34);
    y.solid([-3.2, 3, s * (foot - 0.08) - 0.14], [1.2, 3.4, s * (foot - 0.08) + 0.14]);
    y.beam(g, 'crane', [-3, 3.4, s * (foot - 0.08)], [0.35, 9, s * (foot - 0.26)], 0.14, 0.14);
    y.beam(g, 'crane', [1, 3.4, s * (foot - 0.08)], [-2.35, 9, s * (foot - 0.26)], 0.14, 0.14);
    y.beam(g, 'crane', [-2.6, 9, s * (foot - 0.26)], [0.6, 9, s * (foot - 0.26)], 0.2, 0.24);
  }
  for (const x of [-2.35, 0.35]) {
    y.box(g, 'crane', [x - 0.24, top - 0.8, -10.6], [x + 0.24, top + 0.5, 10.6], { cell: 1.6, shade: dirt([1, 1, 1], 31) });
    y.beam(g, 'steel', [x, top + 0.54, -10.5], [x, top + 0.54, 10.5], 0.08, 0.08);
  }
  for (const z of [-10.6, 10.6]) y.beam(g, 'crane', [-2.35, top, z], [0.35, top, z], 0.24, 0.7);
  y.box(g, 'white', [-2.5, top + 0.6, 1.2], [0.5, top + 1.5, 3.2], { shade: painted([0.4, 0.45, 0.45], 32) });
  // The driver's cab under one end, and the plate it has just lifted out of the wreck.
  y.box(g, 'white', [-1.9, top - 2.9, 6], [-0.1, top - 0.85, 7.4], { shade: painted([0.55, 0.55, 0.5], 33) });
  y.box(g, 'steel', [-1.8, top - 2.2, 5.97], [-0.2, top - 1.2, 6]);
  hook(y, g, [-1, top - 0.6, 2.2], 1.8, 1.1);
  const p = (i: number, j: number): V3 => [-2.7 + i * 0.57, 7.8 + j * 0.62, 2.2 + Math.sin((i / 6) * 2.4) * 0.35 - j * 0.05 + (hash(i, j, 6) - 0.5) * 0.08];
  for (const flip of [false, true]) y.loft(g, flip ? 'rust' : 'antifoul', 6, 4, p, { flip, plate: (i, j) => ((i === 0 && j === 3) || (i === 5 && j === 0) ? null : [0.95, 0.9, 0.85]), uv: (i, j) => [i * 0.57, j * 0.62] });
  for (const i of [1, 5]) y.tube(g, 'steel', [[-1, top - 3.2, 2.2], p(i, 4)], 0.018, 5);
}

/** The crawler crane in the scrapyard: tracks, body, cab and a long lattice boom. */
function crawler(y: Yard, cx: number, cz: number): void {
  const g = 'crawler', turn = -0.5, c = Math.cos(turn), n = Math.sin(turn);
  for (const s of [-1, 1]) {
    const z = cz + s * 1.35;
    const oval = Array.from({ length: 29 }, (_, i): [number, number] => { const t = i / 28, a = t * Math.PI * 2; return [clamp(Math.cos(a) * 3, -1, 1) * 1.75 + Math.cos(a) * 0.5, 0.52 + Math.sin(a) * 0.5]; });
    y.loft(g, 'steel', 28, 1, (i, j) => [cx + oval[i]![0], oval[i]![1], z + (j ? -0.33 : 0.33)], { flip: true, plate: (i) => (i % 2 ? [1.3, 1.2, 1.1] : [0.7, 0.65, 0.6]) });
    for (const e of [-0.33, 0.33]) y.loft(g, 'steel', 28, 1, (i, j) => [cx + oval[i]![0] * (j ? 0 : 1), j ? 0.52 : oval[i]![1], z + e], { flip: e < 0, plate: () => [0.8, 0.7, 0.6] });
    y.box(g, 'crane', [cx - 1.7, 0.35, z - 0.36], [cx + 1.7, 0.75, z + 0.36]);
    y.solid([cx - 2.25, 0, z - 0.36], [cx + 2.25, 1.04, z + 0.36]);
  }
  y.block(g, 'crane', [cx - 1.2, 0.5, cz - 1.1], [cx + 1.2, 0.95, cz + 1.1]);
  y.tube(g, 'steel', [[cx, 0.95, cz], [cx, 1.2, cz]], 0.95, 20);
  const at = (a: number, h: number, b: number): V3 => [cx + a * c - b * n, h, cz + a * n + b * c];
  const crate = (surf: Surf, a0: number, a1: number, h0: number, h1: number, b0: number, b1: number, tint: V3) => y.beam(g, surf, at((a0 + a1) / 2, h0, (b0 + b1) / 2), at((a0 + a1) / 2, h1, (b0 + b1) / 2), 1, 1, dirt(tint, 41));
  void crate;
  // The body turns on its ring, so it is drawn from bars laid across it.
  const slab = (surf: Surf, a0: number, a1: number, h0: number, h1: number, b0: number, b1: number, tint: V3 = [1, 1, 1]) =>
    y.beam(g, surf, at(a0, (h0 + h1) / 2, (b0 + b1) / 2), at(a1, (h0 + h1) / 2, (b0 + b1) / 2), b1 - b0, h1 - h0, dirt(tint, 42));
  slab('steel', -2.3, 1.6, 1.2, 1.4, -1.35, 1.35);
  slab('crane', -2.4, 0.2, 1.4, 2.75, -1.35, 1.35);
  slab('rust', -3, -2.4, 1.15, 2.5, -1.3, 1.3);
  slab('crane', 0.2, 1.6, 1.4, 2.95, 0.3, 1.35);
  slab('steel', 0.9, 1.63, 2.05, 2.8, 0.36, 1.29);
  slab('steel', 0.35, 1.45, 2.05, 2.8, 0.28, 1.37);
  y.tube(g, 'rust', [at(-1.8, 2.7, -0.7), at(-1.8, 3.4, -0.7), at(-1.95, 3.6, -0.7)], 0.07, 8);
  const ring = [at(-3, 1.1, -1.4), at(1.65, 1.1, -1.4), at(1.65, 1.1, 1.4), at(-3, 1.1, 1.4)];
  y.solidHex(ring, ring.map(([x, , z]): V3 => [x, 2.95, z]));
  const base = at(1.3, 1.5, -0.4), tip = at(9.5, 17.5, -0.4), mast = at(-1.2, 5.4, -0.4);
  y.lattice(g, 'crane', base, tip, 0.75, 0.5, 1.15, 0.09);
  for (const b of [-0.9, 0.1]) y.beam(g, 'crane', at(-0.4, 2.7, b), [mast[0], mast[1], mast[2]], 0.1, 0.1);
  for (const b of [-0.15, 0.15]) {
    const o: V3 = [-n * b, 0, c * b];
    y.tube(g, 'rope', [[mast[0] + o[0], mast[1], mast[2] + o[2]], [tip[0] + o[0], tip[1], tip[2] + o[2]]], 0.014, 4);
    y.tube(g, 'rope', [[mast[0] + o[0], mast[1], mast[2] + o[2]], at(-2.3, 2.7, b - 0.4)], 0.014, 4);
  }
  // A magnet for scrap on the end of its rope, high above everybody.
  y.tube(g, 'rope', [tip, [tip[0], 8.9, tip[2]]], 0.02, 5);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; y.tube(g, 'steel', [[tip[0], 8.9, tip[2]], [tip[0] + Math.cos(a) * 0.55, 8.15, tip[2] + Math.sin(a) * 0.55]], 0.02, 5); }
  y.tube(g, 'steel', [[tip[0], 7.85, tip[2]], [tip[0], 8.1, tip[2]], [tip[0], 8.2, tip[2]]], (i) => [0.72, 0.72, 0.4][i]!, 20, dirt([1.6, 1.4, 1.2], 43));
}

// ------------------------------------------------------------------ scrap

/** A steep heap of cut plate, frames and pipe. */
function heap(y: Yard, cx: number, cz: number, r: number, h: number, seed: number): void {
  const g = 'scrap', d = dice(seed);
  const rust = (k: number): Shade => () => [k, k * 0.86, k * 0.76];
  y.loft(g, 'rust', 14, 4, (i, j) => {
    const a = (i / 14) * Math.PI * 2, t = j / 4, k = j === 4 ? 0 : (1 - t * 0.72) * (0.86 + 0.22 * noise(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + t * 3, seed));
    return [cx + Math.cos(a) * r * k, h * 0.92 * Math.min(1, t * 1.25) * (j ? 0.85 + 0.15 * hash(i % 14, j, seed) : 1), cz + Math.sin(a) * r * k];
  }, { flip: true, plate: (i, j) => { const k = 0.4 + 0.5 * hash(i, j, seed); return [k, k * 0.86, k * 0.76]; }, uv: (i, j) => [i * 0.8, j * 0.8] });
  for (let i = 0; i < 46; i++) {
    const a = d() * Math.PI * 2, t = Math.sqrt(d()), rr = r * (1 - 0.72 * (1 - t)) * 0.86, yy = clamp(h * (1 - t) * 1.05 + 0.08, 0.05, h * 0.95), p: V3 = [cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr];
    const b = a + (d() - 0.5) * 2.2, l = mix(0.35, 0.95, d()), dip = (d() - 0.6) * 0.8, k = mix(0.45, 1, d()), way: V3 = [Math.sin(b) * l, dip * l * 0.7, -Math.cos(b) * l];
    const q = (s: number): V3 => [p[0] + way[0] * s, Math.max(0.05, p[1] + way[1] * s), p[2] + way[2] * s], kind = d();
    if (kind < 0.45) y.beam(g, d() < 0.25 ? 'antifoul' : d() < 0.4 ? 'white' : 'rust', q(-0.8), q(0.8), mix(0.3, 0.9, d()), 0.025, rust(k));
    else if (kind < 0.75) { y.beam(g, 'rust', q(-1), q(1), 0.14, 0.03, rust(k)); y.beam(g, 'rust', q(-1), q(1), 0.03, 0.18, rust(k * 0.9)); }
    else y.tube(g, d() < 0.4 ? 'crane' : 'rust', [q(-1.1), q(0), q(1.1)], mix(0.03, 0.09, d()), 8, rust(k));
  }
  // Too steep to walk up: about 62 degrees.
  const lo = r * 0.86, hi = lo - h / 1.9;
  const ring = (k: number, yy: number): V3[] => [[cx - k, yy, cz - k * 0.92], [cx + k, yy, cz - k * 0.92], [cx + k, yy, cz + k * 0.92], [cx - k, yy, cz + k * 0.92]];
  y.solidHex(ring(lo, 0), ring(Math.max(0.15, hi), h));
}

/** A stack of cut plates lying flat on sleepers. */
function plates(y: Yard, x0: number, z0: number, x1: number, z1: number, n: number): void {
  for (const x of [x0 + 0.4, x1 - 0.4]) y.box('scrap', 'planks', [x - 0.1, 0, z0], [x + 0.1, 0.14, z1]);
  for (let i = 0; i < n; i++) {
    const o = (hash(i, n, 1) - 0.5) * 0.24, p = (hash(i, n, 2) - 0.5) * 0.2, h = 0.14 + i * 0.07, k = 0.6 + 0.4 * hash(i, n, 3);
    y.box('scrap', hash(i, n, 4) > 0.6 ? 'antifoul' : hash(i, n, 5) > 0.5 ? 'topside' : 'rust', [x0 + o, h, z0 + p], [x1 + o, h + 0.045, z1 + p], { shade: dirt([k, k, k], i), cell: 1 });
  }
  y.solid([x0, 0, z0], [x1, 0.14 + n * 0.07, z1]);
}

function scrapyard(y: Yard): void {
  slice(y, -17, 14, 20.5);
  crawler(y, -4.2, 18.4);
  heap(y, -7.2, 11.9, 2.3, 2.5, 3);
  heap(y, -24.4, 11.6, 2, 1.7, 8);
  heap(y, -2.2, 24.6, 1.7, 1.9, 12);
  heap(y, 27.4, 22.6, 2, 2.2, 15);
  plates(y, -10.6, 15.2, -8, 17, 6);
  plates(y, 1.5, -26, 4.6, -24.2, 5);
  // The old anchor, a propeller on its cradle and a coil of chain in the north-west.
  y.block('yard', 'planks', [-20.4, 0, -14.9], [-20, 0.3, -12.3]);
  y.block('yard', 'planks', [-18, 0, -14.9], [-17.6, 0.3, -12.3]);
  anchor(y, 'yard', [-21.4, 0.52, -13.6], [1, 0, 0], [0, 0, 1], 4.2);
  y.solid([-21.4, 0, -13.9], [-17, 0.85, -13.3]);
  y.solid([-17.6, 0, -15.1], [-16.8, 0.85, -12.1]);
  y.block('yard', 'concrete', [-19, 0, -21.2], [-17.6, 0.5, -19.8], { shade: dirt([1, 0.95, 0.9], 6) });
  propeller(y, 'yard', [-18.3, 0.95, -20.5], 1.75, 'y');
  y.solid([-19.3, 0.5, -21.5], [-17.3, 1.15, -19.5]);
  chain(y, 'yard', Array.from({ length: 40 }, (_, i): V3 => { const a = i * 0.62, k = 0.95 - i * 0.012; return [-4.4 + Math.cos(a) * k, 0.07 + i * 0.012, -14.4 + Math.sin(a) * k * 0.8]; }), 0.055);
  y.solid([-5.2, 0, -15.1], [-3.6, 0.5, -13.7]);
  // Floodlight poles.
  for (const [x, z, a] of [[-14.5, -17.4, 0.9], [22.6, -5.9, 2.6], [1.9, 9.9, -1.9], [-11.5, 12, 1.9]] as const) {
    y.block('yard', 'concrete', [x - 0.3, 0, z - 0.3], [x + 0.3, 0.45, z + 0.3]);
    y.tube('yard', 'steel', [[x, 0.45, z], [x, 7.6, z]], (i) => (i ? 0.06 : 0.1), 9, dirt([2.4, 2.4, 2.3], 7));
    y.solid([x - 0.1, 0.45, z - 0.1], [x + 0.1, 7.6, z + 0.1]);
    const f: V3 = [Math.cos(a), 0, Math.sin(a)];
    y.beam('yard', 'steel', [x - f[2] * 0.7, 7.5, z + f[0] * 0.7], [x + f[2] * 0.7, 7.5, z - f[0] * 0.7], 0.08, 0.08);
    for (const s of [-0.5, 0.5]) {
      const p: V3 = [x + f[2] * s, 7.35, z - f[0] * s], q: V3 = [p[0] + f[0] * 0.2, 7.22, p[2] + f[2] * 0.2], r: V3 = [q[0] + f[0] * 0.02, q[1] - 0.012, q[2] + f[2] * 0.02];
      y.beam('yard', 'steel', p, q, 0.46, 0.34);
      y.beam('yard', 'lit', q, r, 0.4, 0.28, plain(1));
    }
    y.lamp(`flood_${Math.round(x)}`, [x + f[0] * 0.9, 6.9, z + f[2] * 0.9], 55, 20, [1, 0.86, 0.66]);
  }
}

/** The stair tower up to the after deck. */
function tower(y: Yard): void {
  const g = 'gangways';
  y.stairs(g, 'stair tower', 'x', -3.6, -11, 5.72, 7.1, 0, DECK, 'both');
  y.block(g, 'deck', [-12.7, DECK - 0.1, 5.42], [-11, DECK, 7.1]);
  y.rail(g, [-12.7, DECK, 7.06], [-11, DECK, 7.06]);
  y.rail(g, [-12.66, DECK, 5.6], [-12.66, DECK, 7.06]);
  for (const x of [-12.55, -9, -6.6]) for (const z of [5.8, 7]) {
    const top = x < -11 ? DECK - 0.1 : ((-3.6 - x) / 7.4) * DECK - 0.3;
    y.beam(g, 'crane', [x, 0, z], [x, top, z], 0.09, 0.09);
    if (x < -11) y.solid([x - 0.06, 0, z - 0.06], [x + 0.06, top, z + 0.06]);
  }
}

/** The boxes as steps up to the bow: stairs, a bridge of planks and a gangway. */
function boxes(y: Yard): void {
  for (const c of BOXES) container(y, c);
  y.stairs('gangways', 'stairs to the first box', 'x', -2, 1.7, -12.1, -10.7, 0, TALL, 'both');
  y.stairs('gangways', 'stairs to the second box', 'x', 4.3, 8, -12.35, -11.1, TALL, TALL * 2, 'both');
  y.gangway('gangways', 'z', -10.1, -5.35, 3.95, 5.6, TALL + 0.03, 2.82);
  y.gangway('gangways', 'z', -10.1, -5.35, 9.2, 10.8, TALL * 2 + 0.03, DECK + 0.02);
  const inside = (id: string, at: V3, cd: number) => { cage(y, 'boxlamps', at); y.lamp(id, [at[0], at[1] - 0.12, at[2]], cd, 6); };
  inside('box_steps', [4.9, 2.3, -11.6], 5);
  inside('box_under', [10.6, 2.3, -11.2], 4);
  inside('box_far', [15, 2.3, -23.6], 4);
  inside('box_store', [3.6, 2.3, -21.4], 4);
}

// ------------------------------------------------------------------ the whole

const LOOK = {
  style: 'realistic',
  exposure: 1.4,
  skyTop: '#7f9db8', skyHorizon: '#e6d9c3', fog: '#c9c6bd', fogNear: 14, fogFar: 190,
  sunColor: '#ffd9a6', sunIntensity: 9, sunDir: [0.62, 0.42, 0.6],
  ambientSky: '#c3d0da', ambientGround: '#6a5d4e', ambientIntensity: 1.4,
};

export function buildYard(b: Builder, material: (id: Surf) => Material): Yard {
  const y = new Yard(b, material);
  ground(y);
  fence(y);
  buildHull(y);
  hullName(y);
  boxes(y);
  shed(y);
  huts(y);
  gantry(y);
  scrapyard(y);
  tower(y);
  const lamp = (id: string, at: V3, cd: number, range: number) => { cage(y, 'shedlamps', at); y.lamp(id, [at[0], at[1] - 0.12, at[2]], cd * 1.7, range); };
  lamp('shop', [18.4, 5.4, 19], 26, 14);
  lamp('shop2', [22.6, 5.4, 15.4], 14, 10);
  lamp('store', [7.4, 2.6, 16], 7, 8);
  lamp('store2', [7.4, 2.6, 22.4], 7, 8);
  lamp('loft', [9.8, 5.7, 15.6], 9, 9);
  lamp('loft_office', [5.8, 5.4, 22.4], 6, 7);

  hullZones(y);
  y.zone('gap', [-3, 1], [0, 5], [-5.4, 5.4]);
  y.zone('north_west', [-30, -14], [0, 5.3], [-26.5, -5.4]);
  y.zone('north', [-14, 1.6], [0, 5.3], [-19.4, -5.4]);
  y.zone('hut', [HUT.x0 + 0.2, HUT.x1 - 0.2], [0, 3], [HUT.z0 + 0.2, HUT.z1 - 0.2], true);
  y.zone('bow_north', [1.6, 17.2], [0, 5.3], [-9.9, -5.4]);
  y.zone('maze', [1.6, 30], [0, 5.3], [-26.5, -12.5]);
  y.zone('gate', [17.2, 30], [0, 5.3], [-12.4, 6.4]);
  y.zone('bow_south', [-3, 22], [0, 5.3], [5.4, 12.4]);
  y.zone('scrapyard', [-11.4, 2.9], [0, 5.3], [8, 26.5]);
  y.zone('south_west', [-30, -11.4], [0, 5.3], [5.4, 14]);
  y.zone('slice', [-22.3, -11.7], [0.2, 5.2], [14.1, 20.4], true);
  y.zone('stern', [-30, -20], [0, 5.3], [-5.4, 5.4]);
  y.zone('back', [25.1, 30], [0, 5.3], [11.5, 26.5]);
  y.zone('workshop', [SHED.loftEnd, SHED.x1 - 0.1], [0, 6.6], [SHED.z0 + 0.1, SHED.z1 - 0.1], true);
  y.zone('store', [SHED.x0 + 0.1, SHED.loftEnd - 0.2], [0, 2.8], [SHED.z0 + 0.1, SHED.z1 - 0.1], true);
  y.zone('loft', [SHED.x0 + 0.1, SHED.loftEnd], [3, 6.6], [SHED.z0 + 0.1, 19.1], true);
  y.zone('loft_office', [SHED.x0 + 0.1, 8.3], [3, 5.5], [19.3, SHED.z1 - 0.1], true);
  y.zone('site_office', [CABIN.x0 + 0.1, CABIN.x1 - 0.1], [CABIN.floor, 2.7], [CABIN.z0 + 0.1, CABIN.z1 - 0.1], true);
  y.zone('box_steps', [1.8, 7.7], [0.1, 2.5], [-12.3, -10], true);
  y.zone('box_under', [8.1, 14], [0.1, 2.5], [-12.3, -10], true);

  y.lamps.sort((p, q) => q.candela - p.candela);
  // The file's own lights are for other programs; the game reads the list below.
  for (const l of y.lamps.slice(0, 16)) b.lamp(l.id, l.pos, l.color, l.candela, l.range);
  for (const s of STARTS.props) b.spawn('PROP', s.pos, s.yaw);
  for (const s of STARTS.hunters) b.spawn('HUNTER', s.pos, s.yaw);
  b.scene.setExtras({
    tagline: 'Every rivet accounted for.',
    description: "A ship cut in two on a foggy slipway. Climb through its holds, over its decks and up to the bridge, or hide among the containers, scrap and salvage around it.",
    suggestedPlayers: [6, 16],
    // Bots hunting for five minutes win four rounds in five here; in four minutes, about half.
    suggestedHunt: 240,
    look: LOOK,
    rooms: y.zones.map((z) => ({ id: z.id, kind: z.indoor ? 'inside' : 'yard', min: z.min, max: z.max })),
    lamps: y.lamps.map((l) => ({ pos: l.pos, color: l.color, intensity: l.candela, range: l.range })),
  });
  return y;
}

/** Flat colours in place of the scans, for the tests. */
export function flatMaterials(b: Builder): (id: Surf) => Material {
  return (id) => { const s = SURFACES[id]; return b.plain(id, s.flat, { roughness: s.roughness ?? 0.9, ...(s.alpha !== undefined && { alpha: s.alpha }) }); };
}
