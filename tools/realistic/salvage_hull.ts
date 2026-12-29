/**
 * The wreck in the middle of the Breaker's Yard: a coaster 43 m long, hauled
 * up bow first and cut in two. The bow points east (+X). Inside are a hold in
 * each half, a second deck, an engine room, and a bridge above the stern.
 *
 * Heights: hold floor 0.2, second deck 2.8, main deck 5.4, bridge 8.
 */
import { type Area, clamp, cut, dirt, hash, mix, noise, painted, type Rect, type Shade, smooth, type Surf, type V3, type Yard } from './salvage_build.ts';

export const FLOOR = 0.2, TWEEN = 2.8, DECK = 5.4, BRIDGE = 8, CASTLE = 6.6;
/** The two halves: from the stern to the cut, and from the cut to the stem. */
const AFT = [-24, -3] as const, FORE = [1, 19.5] as const;

const deckAt = (x: number) => (x > 13 ? CASTLE : DECK);
const railAt = (x: number) => (x > 13 ? 7.6 + (x - 13) * 0.07 : 6.4);
const keelAt = (x: number) => (x < -18 ? 2.8 * ((-18 - x) / 6) ** 1.5 : x > 17 ? (5 * (x - 17)) / 2.4 : 0);
const deckHalf = (x: number) => (x < -19 ? 5.5 * Math.sqrt(1 - 0.75 * ((-19 - x) / 5.6) ** 2) : x > 10 ? 5.5 * Math.max(0.005, 1 - ((x - 10) / 9.55) ** 2.2) : 5.5);
const waterHalf = (x: number) => (x < -17 ? mix(5.5, 0.8, smooth((-17 - x) / 7)) : x > 8.5 ? 5.5 * Math.max(0.005, 1 - ((x - 8.5) / 9.2) ** 1.9) : 5.5);
const flatHalf = (x: number) => (x < -14 ? 4.3 * Math.max(0.05, 1 - ((-14 - x) / 6.5) ** 1.6) : x > 8.5 ? 4.3 * Math.max(0.005, 1 - ((x - 8.5) / 8.8) ** 1.7) : 4.3);

/** Half the ship's width at a height. */
export function half(x: number, y: number): number {
  const side = mix(waterHalf(x), deckHalf(x), smooth((y - 1.5) / (deckAt(x) - 1.5))), flat = Math.min(flatHalf(x), side);
  const u = clamp((y - keelAt(x)) / 1.4);
  return flat + (side - flat) * Math.sqrt(1 - (1 - u) ** 2);
}

/** Holes cut in the plating: `side` is the sign of z. */
interface Hole { side: 1 | -1; x0: number; x1: number; y0: number; y1: number }
export const HOLES: Hole[] = [
  // Ways in at ground level.
  { side: 1, x0: 3.5, x1: 5.5, y0: 0, y1: 2.6 }, { side: -1, x0: -10.5, x1: -8, y0: 0, y1: 2.6 }, { side: 1, x0: -15.5, x1: -13, y0: 0, y1: 2.6 },
  // Onto the second deck from the containers.
  { side: -1, x0: 3.5, x1: 6, y0: 2.8, y1: 5.2 },
  // Light, too high or too small to climb through.
  { side: 1, x0: 9.5, x1: 11, y0: 3.4, y1: 4.8 }, { side: 1, x0: -8, x1: -5.5, y0: 3.4, y1: 4.8 }, { side: -1, x0: -17, x1: -15.5, y0: 3.4, y1: 4.8 },
  // Gaps in the bulwark for the gangways.
  { side: 1, x0: 6, x1: 8, y0: 5.4, y1: 9 }, { side: -1, x0: 9, x1: 11, y0: 5.4, y1: 9 }, { side: 1, x0: -13, x1: -11, y0: 5.4, y1: 9 },
];
const inHole = (side: number, x: number, y: number) => HOLES.some((h) => h.side === side && x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);

const LEVELS = [0, 0.25, 0.6, 1, 1.4, 2.2, 2.6, 2.8, 3.4, 4.1, 4.8, 5.2, 5.4, 6, 6.4, 7, 7.6];
/** How far the burnt edge of a strake stands back from the cut. */
const ragged = (j: number, half: number) => (hash(j >> 1, half, 3) * 0.7 + hash(j, half, 4) * 0.35);

/** Red paint below this, blue above. */
const WATERLINE = 2.2;
const RUST: V3 = [0.62, 0.4, 0.27];

/** Paint on the outside: plates of slightly different age, rust running down from the deck. */
function paint(x: number, y: number, side: number): V3 {
  const plate = 0.72 + 0.28 * hash(Math.floor((x + 30) / 2.5), y < 1.4 ? 0 : y < 2.2 ? 1 : y < 4.1 ? 2 : 3, side + 5);
  const run = noise(x * 1.7, side * 9, 21), old = noise(x * 0.35, y * 0.7 + side * 4, 8);
  const streak = clamp((run - 0.6) * 3.2) * clamp((y - 1) / 4.4);
  const burnt = clamp(1 - Math.min(Math.abs(x + 3), Math.abs(x - 1)) / 1.6);
  const k = plate * (0.74 + 0.26 * old), r = clamp(streak * 0.8 + burnt * 0.6);
  if (y < WATERLINE) return [k * mix(1, 0.8, r), k * mix(1, 0.52, r), k * mix(1, 0.36, r)];
  // Above the water she was dark blue, and still is where the rust has not come through.
  const bare = clamp(r + clamp((old - 0.56) * 5) * 0.85 + clamp((noise(x * 0.9, y * 1.3, side + 60) - 0.6) * 5) * 0.8);
  return [mix(0.1, 0.4, bare) * k * 1.5, mix(0.19, 0.17, bare) * k * 1.5, mix(0.29, 0.08, bare) * k * 1.5];
}

const steelDirt: Shade = (p) => { const k = 0.62 + 0.38 * noise(p[0] * 0.8 + p[2], p[2] * 0.8 + p[1] * 0.6, 31); return [k, k * 0.96, k * 0.9]; };
const wet: Shade = (p) => { const k = 0.5 + 0.5 * noise(p[0] * 0.55, p[2] * 0.55 + p[1], 12); return [k, k * 0.93, k * 0.86]; };

function skin(y: Yard, part: 0 | 1): void {
  const [from, to] = part ? FORE : AFT, ni = Math.round((to - from) / 0.5);
  /** A strake stops at its own ragged edge. */
  const X = (i: number, j: number) => {
    const x = from + i * 0.5;
    return part ? Math.max(x, from + ragged(j, 1)) : Math.min(x, to - ragged(j, 0));
  };
  for (const side of [1, -1] as const) {
    const point = (inset: number, low: number) => (i: number, j: number): V3 => {
      const x = X(i, j), top = railAt(x), yy = j === 0 ? Math.max(low, keelAt(x)) : clamp(LEVELS[j - 1]!, Math.max(low, keelAt(x)), top);
      return [x, yy, side * (j === 0 ? 0 : Math.max(0, half(x, yy) - inset))];
    };
    const open = (i: number, j: number) => j > 0 && inHole(side, from + (i + 0.5) * 0.5, (LEVELS[j - 1]! + (LEVELS[j] ?? 9)) / 2);
    const nj = LEVELS.length;
    y.loft('hull', (_, j) => (j <= 5 ? 'antifoul' : 'topside'), ni, nj, point(0, 0), {
      flip: side === -1,
      plate: (i, j) => (open(i, j) ? null : paint(from + (i + 0.5) * 0.5, LEVELS[Math.max(0, j - 1)]!, side)),
      uv: (i, j) => [from + i * 0.5, -(j === 0 ? -3 : LEVELS[j - 1]!)],
    });
    // The inside, up to the deck where there are rooms and to the rail above it.
    y.loft('hull', 'rust', ni, nj, point(0.09, FLOOR - 0.05), {
      flip: side === 1,
      plate: (i, j) => (j === 0 || open(i, j) ? null : ((k): V3 => [k, k * 0.95, k * 0.88])(0.55 + 0.45 * hash(Math.floor((from + i * 0.5 + 30) / 2.5), j >> 1, side + 40))),
      uv: (i, j) => [from + i * 0.5, -(j === 0 ? -3 : LEVELS[j - 1]!)],
    });
    // The thickness of the plating, bright where it was burnt through.
    const outer = point(0, 0), inner = point(0.09, FLOOR - 0.05), end = part ? 0 : ni;
    for (let j = 1; j < nj; j++) {
      const a = outer(end, j), b = outer(end, j + 1), c = inner(end, j + 1), d = inner(end, j);
      if (b[1] - a[1] < 0.02) continue;
      const cells = [[a, b], [d, c]] as const;
      y.loft('hull', 'rust', 1, 1, (s, t) => cells[s]![t]!, { flip: (side === 1) === (part === 0), plate: () => [1, 0.8, 0.62], uv: (s, t) => [s * 0.1, t * 0.5] });
    }
    // A pipe along the top of the bulwark, broken by the gaps.
    let line: V3[] = [];
    const cap = () => { if (line.length > 1) y.tube('hull', 'rust', line, 0.06, 6, steelDirt); line = []; };
    for (let i = part ? 2 : 0; i <= (part ? ni - 1 : ni - 2); i++) {
      const x = from + i * 0.5;
      if (HOLES.some((h) => h.side === side && h.y1 > 8 && x > h.x0 - 0.01 && x < h.x1 + 0.01) || (x > 12.9 && x < 13.1)) cap();
      else line.push([x, railAt(x), side * half(x, railAt(x))]);
    }
    cap();
    // Burnt frames round the ways in.
    for (const h of HOLES.filter((o) => o.side === side && o.y1 < 8 && o.x0 >= from && o.x1 <= to)) {
      const z = (yy: number) => side * (half((h.x0 + h.x1) / 2, yy) - 0.04), y0 = Math.max(h.y0, 0.1);
      for (const x of [h.x0, h.x1]) y.beam('hull', 'rust', [x, y0, z(y0)], [x, h.y1, z(h.y1)], 0.07, 0.16, () => [0.95, 0.75, 0.6]);
      y.beam('hull', 'rust', [h.x0, h.y1, z(h.y1)], [h.x1, h.y1, z(h.y1)], 0.16, 0.07, () => [0.95, 0.75, 0.6]);
    }
    // Ribs, a metre apart, where people can see them.
    for (let x = part ? 2 : -18.5; x <= (part ? 15.6 : -3.9); x += 1) {
      const rib = [0.25, 0.7, 1.4, 2.6, 2.95, 4, 5.2];
      for (let k = 0; k + 1 < rib.length; k++) {
        const a = rib[k]!, b = rib[k + 1]!;
        if (a < keelAt(x) + 0.1 || inHole(side, x, (a + b) / 2) || (k === 3 && x < -12)) continue;
        y.beam('hull', 'rust', [x, a, side * (half(x, a) - 0.18)], [x, b, side * (half(x, b) - 0.18)], 0.18, 0.08, steelDirt);
      }
    }
  }
}

/** A deck with holes: drawn a plate at a time out to the plating, on beams, and solid. */
function deck(y: Yard, x0: number, x1: number, top: number, holes: Rect[], opts: { surf?: Surf; wood?: boolean; ends?: [number, number] } = {}): void {
  const surf = opts.surf ?? 'deck', edge = (x: number) => Math.max(0.05, half(x, top) - 0.09), step = 0.5;
  const n = Math.round((x1 - x0) / step);
  const zs = Array.from({ length: 23 }, (_, k) => -5.5 + k * 0.5);
  for (const h of holes) for (const z of [h.b0, h.b1]) if (!zs.some((v) => Math.abs(v - z) < 1e-6)) zs.push(z);
  zs.sort((a, b) => a - b);
  const at = (h: number) => (i: number, j: number): V3 => { const x = x0 + (i * (x1 - x0)) / n, e = edge(x); return [x, h, clamp(zs[j]!, -e, e)]; };
  const open = (i: number, j: number) => {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n, z = (zs[j]! + zs[j + 1]!) / 2;
    return holes.some((h) => x > h.a0 && x < h.a1 && z > h.b0 && z < h.b1);
  };
  const tone = (i: number, j: number): V3 | null => {
    if (open(i, j)) return null;
    const k = 0.62 + 0.38 * hash(Math.floor((x0 + i * step + 40) / 3), Math.floor(zs[j]! / 1.5), Math.round(top));
    return [k, k * 0.94, k * 0.88];
  };
  y.loft('decks', surf, n, zs.length - 1, at(top), { flip: true, plate: tone, shade: wet, uv: (i, j) => [x0 + i * step, zs[j]!] });
  if (top > 1) {
    y.loft('decks', 'rust', n, zs.length - 1, at(top - 0.06), { plate: (i, j) => (open(i, j) ? null : [0.8, 0.76, 0.7]), shade: steelDirt, uv: (i, j) => [x0 + i * step, zs[j]!] });
    for (let x = Math.ceil(x0 + 0.3); x < x1; x++) {
      for (const r of cut({ a0: x - 0.01, a1: x + 0.01, b0: -edge(x), b1: edge(x) }, holes)) if (r.b1 - r.b0 > 0.2) y.beam('decks', 'rust', [x, top - 0.16, r.b0], [x, top - 0.16, r.b1], 0.08, 0.2, steelDirt);
    }
  }
  // Rims of the holes.
  for (const h of holes) {
    const rim = (p: V3, q: V3) => y.beam('decks', 'rust', p, q, 0.06, 0.24, steelDirt);
    rim([h.a0, top - 0.1, h.b0], [h.a1, top - 0.1, h.b0]);
    rim([h.a0, top - 0.1, h.b1], [h.a1, top - 0.1, h.b1]);
    rim([h.a0, top - 0.1, h.b0], [h.a0, top - 0.1, h.b1]);
    rim([h.a1, top - 0.1, h.b0], [h.a1, top - 0.1, h.b1]);
  }
  const under = top > 1 ? top - 0.2 : 0;
  // Full width where the ship is straight, metre by metre where it narrows.
  const spans: [number, number][] = [];
  const lo = Math.max(x0, -17), hi = Math.min(x1, 8.5);
  for (let x = x0; x < Math.min(lo, x1) - 1e-6; x += 0.5) spans.push([x, Math.min(x + 0.5, lo)]);
  if (hi > lo) spans.push([lo, hi]);
  for (let x = Math.max(x0, hi); x < x1 - 1e-6; x += 0.5) spans.push([x, Math.min(x + 0.5, x1)]);
  for (const [a, b] of spans) {
    const e = Math.max(half(a, top), half(b, top));
    for (const r of cut({ a0: a, a1: b, b0: -e, b1: e }, holes)) y.solid([r.a0, under, r.b0], [r.a1, top, r.b1]);
  }
}

/** The plating as something to run into. */
function sides(y: Yard): void {
  const THICK = 0.35;
  for (const side of [1, -1] as const) {
    const wall = (x0: number, x1: number) => {
      const holes = HOLES.filter((h) => h.side === side).map((h) => ({ a0: h.x0, a1: h.x1, b0: h.y0, b1: h.y1 }));
      for (const r of cut({ a0: x0, a1: x1, b0: 0, b1: 6.4 }, holes)) {
        // Above the deck the bulwark is thin.
        const parts: [number, number, number][] = r.b1 > DECK && r.b0 < DECK ? [[r.b0, DECK, THICK], [DECK, r.b1, 0.12]] : [[r.b0, r.b1, r.b0 >= DECK ? 0.12 : THICK]];
        for (const [b0, b1, t] of parts) y.solid(side > 0 ? [r.a0, b0, 5.5 - t] : [r.a0, b0, -5.5], side > 0 ? [r.a1, b1, 5.5] : [r.a1, b1, t - 5.5]);
      }
    };
    wall(-17, -3.5);
    wall(1.5, 8.5);
    const taper = (x0: number, x1: number, ys: number[]) => {
      for (let x = x0; x < x1 - 1e-6; x += 0.5) {
        for (let k = 0; k + 1 < ys.length; k++) {
          const a = ys[k]!, b = ys[k + 1]!, t = a >= deckAt(x + 0.25) ? 0.12 : THICK;
          if (inHole(side, x + 0.25, (a + b) / 2)) continue;
          const c = (px: number, py: number, inset: number): V3 => [px, py, side * Math.max(0.02, half(px, py) - inset)];
          y.solidHex([c(x, a, 0), c(x + 0.5, a, 0), c(x + 0.5, a, t), c(x, a, t)], [c(x, b, 0), c(x + 0.5, b, 0), c(x + 0.5, b, t), c(x, b, t)]);
        }
      }
    };
    taper(-24, -17, [5.4, 6.4]);
    taper(-19, -17, [0.2, 1.4, 2.8, 5.4]);
    taper(8.5, 13, [0, 1.4, 2.8, 4.1, 5.4, 6.4]);
    taper(13, 16, [0, 1.4, 2.8, 5.4, 6.6]);
    taper(13, 18.5, [6.6, 7.6]);
  }
  // The stern and the stem are filled in. Under the stern's overhang there is room to stand.
  const full = (x0: number, x1: number, ys: number[]) => {
    for (let x = x0; x < x1 - 1e-6; x += 0.5) {
      const low = Math.min(keelAt(x), keelAt(x + 0.5));
      const cuts = [low, ...ys.filter((v) => v > low + 0.15)];
      for (let k = 0; k + 1 < cuts.length; k++) {
        const ring = (yy: number): V3[] => {
          const a = Math.max(0.04, half(x, yy)), b = Math.max(0.04, half(x + 0.5, yy));
          return [[x, yy, -a], [x + 0.5, yy, -b], [x + 0.5, yy, b], [x, yy, a]];
        };
        y.solidHex(ring(cuts[k]!), ring(cuts[k + 1]!));
      }
    }
  };
  full(-24, -19, [0.7, 1.4, 2.8, 4.1, 5.2]);
  full(16, 19.4, [0.7, 1.4, 2.8, 4.1, 5.4, 6.4]);
}

/** A steel wall across the ship at `x`, with doorways. */
function bulkhead(y: Yard, x: number, y0: number, y1: number, doors: Rect[]): void {
  const surf: Surf = 'rust';
  // Drawn to the plating, so the pieces follow its curve.
  const ys = [...new Set([y0, 0.6, 1.4, 2.6, 2.8, 4, y1, ...doors.flatMap((d) => [d.b0, d.b1])])].filter((v) => v >= y0 && v <= y1).sort((a, b) => a - b);
  for (let k = 0; k + 1 < ys.length; k++) {
    const a = ys[k]!, b = ys[k + 1]!, e = (v: number) => Math.max(0.1, half(x, v) - 0.05);
    for (const r of cut({ a0: -5.5, a1: 5.5, b0: a, b1: b }, doors)) {
      for (const s of [1, -1]) {
        y.loft('decks', surf, 4, 1, (i, j) => { const yy = j ? b : a; return [x + s * 0.05, yy, clamp(mix(r.a0, r.a1, i / 4), -e(yy), e(yy))]; },
          { flip: s === 1, plate: () => [0.85, 0.8, 0.72], shade: steelDirt, uv: (i, j) => [mix(r.a0, r.a1, i / 4), -(j ? b : a)] });
      }
      const w = Math.max(e(a), e(b));
      if (Math.max(r.a0, -w) < Math.min(r.a1, w) - 0.01) y.solid([x - 0.08, a, Math.max(r.a0, -w)], [x + 0.08, b, Math.min(r.a1, w)]);
    }
  }
  for (const d of doors) {
    for (const z of [d.a0, d.a1]) y.beam('decks', 'crane', [x, d.b0, z], [x, d.b1, z], 0.08, 0.2);
    y.beam('decks', 'crane', [x, d.b1, d.a0], [x, d.b1, d.a1], 0.2, 0.08);
  }
}

/** A wall of the deckhouse with windows and doors in it, from `a0` to `a1` along it. */
function houseWall(y: Yard, axis: 'x' | 'z', at: number, a0: number, a1: number, y0: number, y1: number, doors: Rect[], windows: Rect[]): void {
  const T = 0.06, holes = [...doors, ...windows];
  const span = (r: Rect, t: number): Area => (axis === 'x'
    ? { min: [r.a0, r.b0, at - t], max: [r.a1, r.b1, at + t] } : { min: [at - t, r.b0, r.a0], max: [at + t, r.b1, r.a1] });
  for (const r of cut({ a0, a1, b0: y0, b1: y1 }, holes)) {
    const s = span(r, T);
    y.box('house', 'white', s.min, s.max, { shade: painted([0.62, 0.59, 0.5], 3, y0), cell: 0.9 });
  }
  for (const r of cut({ a0, a1, b0: y0, b1: y1 }, doors)) { const s = span(r, 0.1); y.solid(s.min, s.max); }
  for (const w of holes) {
    const f = (r: Rect) => { const s = span(r, T + 0.03); y.box('house', 'steel', s.min, s.max); };
    f({ a0: w.a0, a1: w.a0 + 0.05, b0: w.b0, b1: w.b1 });
    f({ a0: w.a1 - 0.05, a1: w.a1, b0: w.b0, b1: w.b1 });
    f({ a0: w.a0 + 0.05, a1: w.a1 - 0.05, b0: w.b1 - 0.05, b1: w.b1 });
  }
  windows.forEach((w, i) => {
    const s = span({ a0: w.a0 + 0.05, a1: w.a1 - 0.05, b0: w.b0, b1: w.b1 - 0.05 }, 0.008);
    // One pane in four is gone.
    if (hash(i, Math.round(at * 10), Math.round(y0)) > 0.25) y.box('house', 'glass', s.min, s.max);
  });
}

function house(y: Yard): void {
  const Z = 3.4;
  const win = (list: number[], w: number, b0: number, b1: number): Rect[] => list.map((c) => ({ a0: c - w / 2, a1: c + w / 2, b0, b1 }));
  // ---- the cabins on the main deck
  const y0 = DECK, y1 = BRIDGE - 0.2;
  houseWall(y, 'z', -13, -Z, Z, y0, y1, [{ a0: -0.85, a1: 0.85, b0: y0, b1: y0 + 2.35 }], win([-2.2, 2.2], 0.6, y0 + 1.2, y0 + 1.8));
  houseWall(y, 'z', -20, -Z, Z, y0, y1, [{ a0: -0.85, a1: 0.85, b0: y0, b1: y0 + 2.35 }], win([-2.2, 2.2], 0.6, y0 + 1.2, y0 + 1.8));
  for (const z of [Z, -Z]) houseWall(y, 'x', z, -20, -13, y0, y1, [], win([-18.8, -17.2, -15.6, -14.2], 0.6, y0 + 1.2, y0 + 1.8));
  // One wall inside, so the cabins are two rooms.
  houseWall(y, 'z', -16.6, -Z + 0.1, Z - 0.1, y0, y1, [{ a0: -0.85, a1: 0.85, b0: y0, b1: y0 + 2.35 }], []);
  // ---- the bridge
  const b0 = BRIDGE, b1 = 10.5;
  const slab = (x0: number, x1: number, z0: number, z1: number, top: number, thick: number, surf: Surf) => {
    y.box('house', surf, [x0, top - thick, z0], [x1, top, z1], { shade: dirt([0.85, 0.8, 0.75], 6), cell: 1.5 });
    y.solid([x0, top - thick, z0], [x1, top, z1]);
  };
  slab(-20.6, -12.7, -Z - 0.15, Z + 0.15, BRIDGE, 0.2, 'deck');
  slab(-20.6, -17.1, Z + 0.15, 4.95, BRIDGE, 0.2, 'deck');
  slab(-18.8, -12.5, -Z - 0.2, Z + 0.2, b1 + 0.15, 0.15, 'white');
  houseWall(y, 'z', -13, -Z, Z, b0, b1, [], win([-2.7, -1.35, 0, 1.35, 2.7], 1.15, b0 + 1.05, b0 + 2.05));
  houseWall(y, 'z', -18.5, -Z, Z, b0, b1, [{ a0: -0.85, a1: 0.85, b0, b1: b0 + 2.3 }], win([-2.3, 2.3], 0.9, b0 + 1.05, b0 + 1.95));
  houseWall(y, 'x', -Z, -18.5, -13, b0, b1, [], win([-17.4, -15.8, -14.2], 1.2, b0 + 1.05, b0 + 2.05));
  houseWall(y, 'x', Z, -18.5, -13, b0, b1, [{ a0: -18.3, a1: -16.7, b0, b1: b0 + 2.3 }], win([-15.6, -14.1], 1.2, b0 + 1.05, b0 + 2.05));
  y.stairs('house', 'bridge stairs', 'x', -13.4, -17.1, 3.6, 4.9, DECK, BRIDGE, 'high');
  y.rail('house', [-20.55, BRIDGE, -Z - 0.1], [-20.55, BRIDGE, 4.9], 'white');
  y.rail('house', [-20.55, BRIDGE, 4.9], [-17.2, BRIDGE, 4.9], 'white');
  y.rail('house', [-20.55, BRIDGE, -Z - 0.1], [-18.6, BRIDGE, -Z - 0.1], 'white');
  // ---- the steering stand, chart table and radar on the bridge
  y.block('house', 'white', [-14.2, b0, -1.6], [-13.55, b0 + 0.95, 1.6], { shade: painted([0.55, 0.6, 0.55], 9) });
  y.tube('house', 'planks', Array.from({ length: 17 }, (_, i): V3 => [-14.42, b0 + 1.05 + Math.sin((i / 8) * Math.PI) * 0.36, Math.cos((i / 8) * Math.PI) * 0.36]), 0.022, 6);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; y.tube('house', 'planks', [[-14.42, b0 + 1.05 + Math.sin(a) * 0.46, Math.cos(a) * 0.46], [-14.42, b0 + 1.05 - Math.sin(a) * 0.46, -Math.cos(a) * 0.46]], 0.016, 5); }
  y.block('house', 'planks', [-17, b0, -3.3], [-15.2, b0 + 0.92, -2.5], { shade: dirt([0.75, 0.6, 0.45], 2) });
  // ---- mast, funnel and vents
  const roof = b1 + 0.15;
  y.tube('house', 'white', [[-15.6, roof, 0], [-15.6, roof + 4.4, 0]], (i) => (i ? 0.06 : 0.12), 8);
  y.beam('house', 'white', [-15.6, roof + 2.4, -1.5], [-15.6, roof + 2.4, 1.5], 0.08, 0.08);
  y.box('house', 'steel', [-15.7, roof + 3, -0.75], [-15.45, roof + 3.16, 0.75]);
  for (const z of [-1.45, 1.45]) y.tube('house', 'rope', [[-15.6, roof + 2.4, z], [-18.6, roof, z * 2]], 0.012, 4);
  const funnel = (r: number, yy: number, a: number): V3 => [-22.2 + Math.cos(a) * r * 1.25 - (yy - DECK) * 0.09, yy, Math.sin(a) * r];
  const fy = [DECK, 7.6, 8.2, 9.2, 9.6, 10.6];
  y.loft('house', 'white', 20, fy.length - 1, (i, j) => funnel(0.76, fy[j]!, (i / 20) * Math.PI * 2), {
    flip: true, uv: (i, j) => [i * 0.3, -fy[j]!], shade: painted([1, 1, 1], 4, DECK),
    plate: (_, j) => (j === 2 ? [0.62, 0.16, 0.1] : j === 4 ? [0.12, 0.11, 0.11] : j === 0 ? [0.8, 0.74, 0.66] : [0.36, 0.42, 0.46]),
  });
  y.loft('house', 'steel', 20, 1, (i, j) => funnel(j ? 0.76 : 0.3, 10.55, (i / 20) * Math.PI * 2), { flip: true });
  y.solid([-23.4, DECK, -0.74], [-21.3, 10.6, 0.74]);
}

/** Things fixed to the ship: engine, hatch coamings, windlass, anchor, rudder and propeller. */
function fittings(y: Yard): void {
  // ---- the engine: a long block with six heads, pipes above it and a flywheel at the end
  const g = 'engine', green: V3 = [0.42, 0.55, 0.45];
  y.block(g, 'white', [-17.6, FLOOR, -0.95], [-13.6, 0.75, 0.95], { shade: painted([0.35, 0.36, 0.35], 5) });
  y.block(g, 'white', [-17.4, 0.75, -0.6], [-13.8, 1.9, 0.6], { shade: painted(green, 6), cell: 0.8 });
  for (let i = 0; i < 6; i++) {
    const x = -17.05 + i * 0.58;
    y.box(g, 'white', [x - 0.23, 1.9, -0.42], [x + 0.23, 2.3, 0.42], { shade: painted([green[0] * 0.8, green[1] * 0.8, green[2] * 0.8], i) });
    y.tube(g, 'steel', [[x, 2.3, 0.1], [x, 2.48, 0.1]], 0.1, 10);
    y.tube(g, 'rust', [[x, 2.15, -0.42], [x, 2.2, -0.7], [x, 2.42, -0.85]], 0.07, 8);
    y.box(g, 'steel', [x - 0.17, 1.05, 0.6], [x + 0.17, 1.6, 0.64]);
    y.tube(g, 'steel', [[x + 0.24, 1.9, 0.52], [x + 0.24, 0.75, 0.68]], 0.018, 5);
  }
  y.solid([-17.4, 1.9, -0.45], [-13.8, 2.45, 0.45]);
  y.tube(g, 'rust', [[-17.5, 2.45, -0.88], [-13.9, 2.45, -0.88], [-13.2, 2.8, -0.88], [-13.2, 5.1, -0.88]], 0.16, 12);
  y.tube(g, 'steel', [[-13.6, 1.2, 0], [-13.42, 1.2, 0]], 0.62, 22);
  y.tube(g, 'steel', [[-17.6, 0.95, 0], [-18.95, 0.95, 0]], 0.12, 12);
  for (const [z, r, s] of [[3.9, 0.07, 'crane'], [4.1, 0.1, 'rust'], [4.35, 0.05, 'steel']] as const) y.tube(g, s, [[-18.4, 4.55, z], [-12.2, 4.55, z]], r, 8);
  // The switchboard on the bulkhead.
  y.block(g, 'white', [-12.55, FLOOR, 3], [-12.1, 2.1, 4.6], { shade: painted([0.5, 0.56, 0.56], 8) });
  for (let i = 0; i < 6; i++) y.tube(g, 'steel', [[-12.55, 1.65 - 0.4 * (i % 2), 3.25 + 0.27 * i], [-12.59, 1.65 - 0.4 * (i % 2), 3.25 + 0.27 * i]], 0.09, 12);

  // ---- coamings round the two hatches, and one cover left askew
  const coaming = (x0: number, x1: number, z0: number, z1: number) => {
    const T = 0.12, H = 0.55, s = { shade: painted([0.16, 0.24, 0.3], 11), cell: 0.8 };
    y.block('decks', 'topside', [x0 - T, DECK, z0 - T], [x1 + T, DECK + H, z0], s);
    y.block('decks', 'topside', [x0 - T, DECK, z1], [x1 + T, DECK + H, z1 + T], s);
    y.block('decks', 'topside', [x0 - T, DECK, z0], [x0, DECK + H, z1], s);
    y.block('decks', 'topside', [x1, DECK, z0], [x1 + T, DECK + H, z1], s);
  };
  coaming(-10.5, -6.5, -1, 3.5);
  coaming(4, 7.5, -2.2, 2.2);
  y.block('decks', 'antifoul', [-10.7, DECK + 0.55, 1.6], [-9.2, DECK + 0.72, 3.7], { shade: dirt([0.9, 0.9, 0.9], 13) });

  // ---- on the forecastle: windlass, bollards, chain running out to the anchor
  const f = 'bow', c = CASTLE;
  y.block(f, 'crane', [15.1, c, -1.35], [15.9, c + 0.22, 1.35]);
  for (const z of [-0.75, 0.75]) {
    y.tube(f, 'rust', [[15.5, c + 0.62, z - 0.32], [15.5, c + 0.62, z - 0.2], [15.5, c + 0.62, z + 0.2], [15.5, c + 0.62, z + 0.32]], (i) => (i === 0 || i === 3 ? 0.42 : 0.28), 18, steelDirt);
    y.beam(f, 'crane', [15.5, c + 0.2, z - 0.42], [15.5, c + 0.85, z - 0.42], 0.1, 0.4);
  }
  y.box(f, 'crane', [15.2, c + 0.22, -0.22], [15.85, c + 1.05, 0.22]);
  y.solid([15.05, c, -1.35], [15.95, c + 1, 1.35]);
  for (const s of [1, -1]) {
    for (const x of [13.7, 14.25]) y.tube(f, 'steel', [[x, c, s * 2.9], [x, c + 0.45, s * 2.9], [x, c + 0.5, s * 2.9]], (i) => (i === 2 ? 0.17 : 0.13), 12);
    y.solid([13.55, c, s * 2.9 - 0.16], [14.4, c + 0.5, s * 2.9 + 0.16]);
    chain(y, f, [[15.9, c + 0.75, s * 0.75], [16.8, c + 0.25, s * 0.9], [17.3, c + 0.12, s * 1]], 0.05);
    // The hawse pipe and the anchor against the bow.
    const hx = 16.4, hz = (yy: number) => s * (half(hx, yy) + 0.12);
    y.tube(f, 'steel', [[hx, 5.35, hz(5.35) - s * 0.35], [hx, 5.2, hz(5.2) + s * 0.05]], 0.24, 14);
    anchor(y, f, [hx, 5.1, hz(4.4) + s * 0.12], [0, -1, 0], [1, 0, 0], 1.7);
  }

  // ---- under the stern: propeller, shaft and rudder
  const p = 'stern', px = -21.3, py = 1.35;
  y.tube(p, 'antifoul', [[-18.6, py, 0], [px + 0.35, py, 0]], (i) => (i ? 0.2 : 0.42), 12);
  y.solid([-21.6, 1, -0.28], [-19, 1.7, 0.28]);
  propeller(y, p, [px, py, 0], 1.15);
  y.box(p, 'antifoul', [-23.6, 0.35, -0.09], [-22.3, 3, 0.09], { shade: dirt([0.9, 0.85, 0.8], 15), cell: 0.7 });
  y.tube(p, 'steel', [[-22.5, 0.3, 0], [-22.5, 3.3, 0]], 0.12, 10);
  y.solid([-23.6, -0.2, -0.12], [-22.3, 3, 0.12]);

  // ---- shores holding the wreck up
  for (const [x, s] of [[-19.6, 1], [-19.6, -1], [12.4, 1], [14.6, -1], [14.6, 1]] as const) {
    const top = half(x, 3.4), foot = top + 1.5;
    y.beam('hull', 'planks', [x, 0, s * foot], [x, 3.4, s * (top - 0.05)], 0.28, 0.28);
    y.block('hull', 'concrete', [x - 0.4, 0, s * foot - 0.4], [x + 0.4, 0.25, s * foot + 0.4]);
    y.solidHex([[x - 0.14, 0, s * foot - 0.16], [x + 0.14, 0, s * foot - 0.16], [x + 0.14, 0, s * foot + 0.16], [x - 0.14, 0, s * foot + 0.16]],
      [[x - 0.14, 3.4, s * top - 0.16], [x + 0.14, 3.4, s * top - 0.16], [x + 0.14, 3.4, s * top + 0.16], [x - 0.14, 3.4, s * top + 0.16]]);
  }
}

/** Chain links along a line of points. */
export function chain(y: Yard, group: string, points: V3[], r: number): void {
  let turn = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.max(1, Math.round(Math.hypot(...d) / (r * 5.2)));
    for (let k = 0; k < n; k++) {
      const p = (t: number): V3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], flat = turn++ % 2 === 0;
      y.beam(group, 'rust', p((k - 0.12) / n), p((k + 1.12) / n), flat ? r * 3.2 : r * 1.1, flat ? r * 1.1 : r * 3.2, steelDirt);
    }
  }
}

/** An anchor: `along` is the way its shank points from the ring to the crown, `across` the way its arms spread. */
export function anchor(y: Yard, group: string, ring: V3, along: V3, across: V3, size: number): void {
  const at = (a: number, c: number): V3 => [ring[0] + (along[0] * a + across[0] * c) * size, ring[1] + (along[1] * a + across[1] * c) * size, ring[2] + (along[2] * a + across[2] * c) * size];
  const s: Shade = (p) => { const k = 0.6 + 0.4 * noise(p[0] * 3, p[1] * 3 + p[2] * 3, 6); return [k * RUST[0] * 1.5, k * RUST[1] * 1.6, k * RUST[2] * 1.7]; };
  y.beam(group, 'rust', at(0, 0), at(1, 0), 0.1 * size, 0.13 * size, s);
  y.beam(group, 'rust', at(0.98, -0.3), at(0.98, 0.3), 0.2 * size, 0.2 * size, s);
  for (const c of [-1, 1]) {
    y.beam(group, 'rust', at(1, c * 0.27), at(0.42, c * 0.42), 0.14 * size, 0.1 * size, s);
    y.beam(group, 'rust', at(0.62, c * 0.37), at(0.36, c * 0.44), 0.24 * size, 0.05 * size, s);
  }
  y.tube(group, 'steel', Array.from({ length: 11 }, (_, i) => at(-0.07 + Math.cos((i / 10) * Math.PI * 2) * 0.08, Math.sin((i / 10) * Math.PI * 2) * 0.08)), 0.02 * size, 6);
}

/** Four twisted blades on a boss, turning about x. */
export function propeller(y: Yard, group: string, c: V3, r: number, axis: 'x' | 'y' = 'x'): void {
  const put = (a: number, b: number, d: number): V3 => (axis === 'x' ? [c[0] + a, c[1] + b, c[2] + d] : [c[0] + b, c[1] + a, c[2] + d]);
  const bronze: Shade = (p) => { const k = 0.7 + 0.3 * noise(p[1] * 4, p[2] * 4 + p[0] * 3, 17); return [k, k * 0.74, k * 0.42]; };
  y.tube(group, 'crane', [put(-0.28, 0, 0), put(-0.1, 0, 0), put(0.24, 0, 0)], (i) => r * [0.08, 0.2, 0.22][i]!, 14, bronze);
  for (let b = 0; b < 4; b++) {
    const base = (b / 4) * Math.PI * 2 + 0.5;
    const at = (i: number, j: number): V3 => {
      const t = 0.14 + 0.86 * (j / 7), wide = Math.sin(Math.min(1, t * 1.02) * Math.PI * 0.86 + 0.25) * 0.62, a = base + (i / 4 - 0.5) * wide, twist = mix(1, 0.45, t) * (i / 4 - 0.5) * 0.62;
      return put(twist * r * 0.75, Math.cos(a) * t * r, Math.sin(a) * t * r);
    };
    for (const flip of [true, false]) y.loft(group, 'crane', 4, 7, at, { flip, shade: bronze, uv: (i, j) => [i * 0.12, j * 0.16] });
  }
}

/** A slice of the same ship standing on the ground by itself, its length along z. */
export function slice(y: Yard, cx: number, z0: number, z1: number): void {
  const ys = LEVELS.filter((v) => v <= 6), n = 6;
  for (const side of [1, -1] as const) {
    const at = (inset: number) => (i: number, j: number): V3 => {
      const yy = ys[j]!, w = (hash(j >> 1, side + 3, i ? 8 : 9) - 0.5) * 0.35;
      return [cx + side * (half(0, yy) - inset), yy, i === 0 ? z0 + Math.abs(w) : i === n ? z1 - Math.abs(w) : mix(z0, z1, i / n)];
    };
    const tone = (_: number, j: number): V3 => paint(side * 6.3 + 40, ys[j]!, side);
    y.loft('slice', (_, j) => (j < 5 ? 'antifoul' : 'topside'), n, ys.length - 1, at(0), { flip: side === 1, plate: tone, uv: (i, j) => [at(0)(i, j)[2], -ys[j]!] });
    y.loft('slice', 'rust', n, ys.length - 1, at(0.09), { flip: side === -1, plate: () => [0.8, 0.76, 0.7], uv: (i, j) => [at(0)(i, j)[2], -ys[j]!] });
    for (const e of [0, n]) {
      const o = at(0), q = at(0.09);
      for (let j = 0; j + 1 < ys.length; j++) y.loft('slice', 'rust', 1, 1, (s, t) => (s ? q(e, j + t) : o(e, j + t)), { flip: (side === 1) === (e === 0), plate: () => [1, 0.8, 0.62], uv: (s, t) => [s * 0.1, t * 0.5] });
    }
    for (let z = z0 + 0.5; z < z1; z += 1) {
      const rib = [0.25, 0.7, 1.4, 2.8, 5.2];
      for (let k = 0; k + 1 < rib.length; k++) y.beam('slice', 'rust', [cx + side * (half(0, rib[k]!) - 0.18), rib[k]!, z], [cx + side * (half(0, rib[k + 1]!) - 0.18), rib[k + 1]!, z], 0.08, 0.18, steelDirt);
    }
    y.solid(side > 0 ? [cx + 5.15, 0, z0] : [cx - 5.5, 0, z0], side > 0 ? [cx + 5.5, 6, z1] : [cx - 5.15, 6, z1]);
  }
  for (const [top, s] of [[FLOOR, 'rust'], [DECK, 'deck']] as const) y.block('slice', s, [cx - 5.4, top - 0.12, z0 + 0.1], [cx + 5.4, top, z1 - 0.1], { shade: wet, cell: 1.2 });
  for (let z = z0 + 0.5; z < z1; z += 1) y.beam('slice', 'rust', [cx - 5.3, DECK - 0.24, z], [cx + 5.3, DECK - 0.24, z], 0.08, 0.24, steelDirt);
}

/** The whole wreck, with the lamps the breakers have hung in it. */
export function buildHull(y: Yard): void {
  skin(y, 0);
  skin(y, 1);
  // The transom closes the stern.
  const ts = LEVELS.filter((v) => v >= 2.8 && v <= 6.4);
  y.loft('hull', 'topside', 8, ts.length - 1, (i, j) => [-24, ts[j]!, mix(-1, 1, i / 8) * half(-24, ts[j]!)], { flip: true, plate: (_, j) => paint(-24, ts[j]!, 1), uv: (i, j) => [i * 0.9, -ts[j]!] });
  y.loft('hull', 'rust', 8, ts.length - 1, (i, j) => [-23.92, ts[j]!, mix(-1, 1, i / 8) * half(-24, ts[j]!)], { uv: (i, j) => [i * 0.9, -ts[j]!] });
  y.solid([-24.1, DECK, -3.6], [-23.85, 6.4, 3.6]);
  sides(y);

  // ---- floors and decks, from the bottom up
  deck(y, -19, -3.5, FLOOR, [], { surf: 'rust' });
  deck(y, 1.5, 16, FLOOR, [], { surf: 'rust' });
  // Steel sills at the ways in, over the curve of the plating.
  for (const h of HOLES.filter((o) => o.y0 === 0)) {
    const z0 = h.side > 0 ? 4.2 : -5.9, z1 = h.side > 0 ? 5.9 : -4.2;
    y.block('decks', 'deck', [h.x0, 0.03, z0], [h.x1, FLOOR + 0.005, z1]);
  }
  const TWEEN_AFT: Rect = { a0: -12, a1: -3.5, b0: -1, b1: 5.6 }, stairUp: Rect = { a0: -8.1, a1: -4.9, b0: -5.1, b1: -3.9 };
  deck(y, -12, -3.5, TWEEN, [TWEEN_AFT]);
  deck(y, 1.5, 16.5, TWEEN, [{ a0: 4.5, a1: 8, b0: -1.8, b1: 1.8 }, { a0: 8.7, a1: 11.7, b0: 2.4, b1: 3.8 }]);
  deck(y, -24, -3.5, DECK, [{ a0: -19, a1: -14.5, b0: -5.1, b1: -3.6 }, { a0: -10.5, a1: -6.5, b0: -1, b1: 3.5 }, stairUp]);
  deck(y, 1.5, 13, DECK, [{ a0: 4, a1: 7.5, b0: -2.2, b1: 2.2 }, { a0: 8.2, a1: 11.3, b0: -3.8, b1: -2.4 }]);
  deck(y, 13, 19.4, CASTLE, []);

  // ---- walls across
  bulkhead(y, -12, FLOOR, DECK - 0.1, [{ a0: 0.7, a1: 2.4, b0: FLOOR, b1: FLOOR + 2.35 }]);
  bulkhead(y, -19.1, 0.3, DECK - 0.1, []);
  bulkhead(y, 13, FLOOR, CASTLE - 0.05, [{ a0: -0.85, a1: 0.85, b0: FLOOR, b1: FLOOR + 2.32 }, { a0: -0.85, a1: 0.85, b0: TWEEN, b1: TWEEN + 2.32 }]);

  // ---- stairs
  y.stairs('stairs', 'engine room stairs', 'x', -12.2, -19, -5.05, -3.6, FLOOR, DECK, 'high');
  y.stairs('stairs', 'aft hold stairs', 'x', -4, -7.6, -1, 0.3, FLOOR, TWEEN, 'both');
  y.block('stairs', 'deck', [-9.1, TWEEN - 0.12, -1], [-7.6, TWEEN, 0.3]);
  y.rail('stairs', [-9.1, TWEEN, 0.26], [-7.6, TWEEN, 0.26]);
  y.rail('stairs', [-9.06, TWEEN, -0.95], [-9.06, TWEEN, 0.26]);
  y.rail('decks', [-11.9, TWEEN, -1.05], [-9.1, TWEEN, -1.05]);
  y.rail('decks', [-7.6, TWEEN, -1.05], [-3.7, TWEEN, -1.05]);
  y.stairs('stairs', 'aft second deck stairs', 'x', -4.5, -8.1, -5.05, -3.9, TWEEN, DECK, 'high');
  y.stairs('stairs', 'fore hold stairs', 'x', 8.2, 11.7, 2.4, 3.8, FLOOR, TWEEN, 'both');
  y.stairs('stairs', 'fore second deck stairs', 'x', 11.7, 8.2, -3.8, -2.4, TWEEN, DECK, 'both');
  y.stairs('stairs', 'forecastle steps', 'x', 11.2, 13, 1.9, 3.5, DECK, CASTLE, 'none');
  y.stairs('stairs', 'forecastle steps', 'x', 11.2, 13, -1.6, 0, DECK, CASTLE, 'none');
  // Railings round the holes in the decks, open where the stairs come up.
  y.rail('decks', [-19, DECK, -3.56], [-14.5, DECK, -3.56]);
  y.rail('decks', [-14.46, DECK, -5.05], [-14.46, DECK, -3.56]);
  y.rail('decks', [-8.1, DECK, -3.86], [-4.9, DECK, -3.86]);
  y.rail('decks', [-4.86, DECK, -5.05], [-4.86, DECK, -3.86]);
  y.rail('decks', [8.2, DECK, -2.36], [11.3, DECK, -2.36]);
  y.rail('decks', [8.2, DECK, -3.84], [11.3, DECK, -3.84]);
  y.rail('decks', [11.34, DECK, -3.8], [11.34, DECK, -2.4]);
  y.rail('decks', [8.7, TWEEN, 2.36], [11.7, TWEEN, 2.36]);
  y.rail('decks', [8.66, TWEEN, 2.4], [8.66, TWEEN, 3.8]);
  // Across the break, one above the other.
  y.gangway('gap', 'x', -3.9, 1.9, 1.2, 2.9, DECK + 0.03, DECK + 0.03);
  y.gangway('gap', 'x', -3.9, 1.9, -4.3, -2.7, TWEEN + 0.03, TWEEN + 0.03);
  for (const [a, b] of [[-5.4, -1.2 + 2.3], [3, 5.4]] as const) {
    // Nothing guards the rest of the broken edge but a chain at waist height on the main deck.
    for (const x of [-3.75, 1.75]) {
      chain(y, 'gap', [[x, DECK + 0.85, a], [x, DECK + 0.66, (a + b) / 2], [x, DECK + 0.85, b]], 0.018);
      for (const z of [a, b]) y.tube('gap', 'crane', [[x, DECK, z], [x, DECK + 0.95, z]], 0.03, 6);
    }
  }

  house(y);
  fittings(y);

  // ---- lamps
  const work = (id: string, at: V3, candela: number, range = 11) => {
    cage(y, 'hull_lamps', at);
    y.lamp(id, [at[0], at[1] - 0.12, at[2]], candela * 2, range);
  };
  work('aft_hold', [-5, 4.9, 2.4], 11);
  work('aft_tween', [-10.6, 4.9, -2.6], 7, 8);
  work('aft_low', [-9.6, 2.45, -3.2], 6, 8);
  work('engine', [-14.9, 4.9, 1.9], 13);
  work('fore_low', [10.2, 2.45, -1], 9, 9);
  work('fore_low2', [3.1, 2.45, -2.6], 7, 8);
  work('fore_tween', [11.2, 4.9, 0.6], 9, 9);
  work('fore_tween2', [3, 4.9, -0.6], 7, 8);
  work('peak', [14.4, 5.1, 0], 7, 8);
  work('locker', [14.2, 2.45, 0], 4, 6);
  work('cabin', [-14.8, 7.65, 0], 6, 7);
  work('cabin2', [-18.3, 7.65, 0], 5, 7);
  work('bridge', [-16.3, 10.35, 0.6], 6, 8);
}

/** A caged work lamp hanging from its cable. */
export function cage(y: Yard, group: string, at: V3): void {
  y.tube(group, 'steel', [[at[0], at[1] + 0.02, at[2]], [at[0], at[1] + 0.16, at[2]]], 0.045, 8);
  y.tube(group, 'lit', [[at[0], at[1] - 0.13, at[2]], [at[0], at[1] - 0.05, at[2]], [at[0], at[1] + 0.02, at[2]]], (i) => [0.03, 0.055, 0.03][i]!, 8, () => [1, 1, 1]);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2, c = Math.cos(a) * 0.085, s = Math.sin(a) * 0.085;
    y.tube(group, 'steel', [[at[0] + c * 0.5, at[1] + 0.05, at[2] + s * 0.5], [at[0] + c, at[1] - 0.06, at[2] + s], [at[0], at[1] - 0.2, at[2]]], 0.006, 4);
  }
}

/** Boxes for the light and for what can be seen from where. */
export function hullZones(y: Yard): void {
  y.zone('aft_hold', [-11.9, -3.4], [0.2, 5.2], [-4.2, 5.3], true);
  y.zone('engine_room', [-18.9, -12.1], [0.2, 5.2], [-5.3, 5.3], true);
  y.zone('fore_hold', [1.4, 12.9], [0.2, 2.6], [-5.3, 5.3], true);
  y.zone('fore_tween', [1.4, 12.9], [2.8, 5.2], [-5.3, 5.3], true);
  y.zone('locker', [13.1, 15.6], [0.2, 2.6], [-1.3, 1.3], true);
  y.zone('peak', [13.1, 16.2], [2.8, 6.4], [-1.6, 1.6], true);
  y.zone('cabins', [-19.9, -13.1], [5.4, 7.8], [-3.3, 3.3], true);
  y.zone('bridge', [-18.4, -13.1], [8, 10.5], [-3.3, 3.3], true);
  y.zone('aft_deck', [-12.8, -3], [5.4, 9.4], [-5.5, 5.5]);
  y.zone('fore_deck', [1, 19.5], [5.4, 9.4], [-5.5, 5.5]);
}
