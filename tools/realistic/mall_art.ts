/**
 * The mall's own drawings: floors, carpets, posters, lit signs and screens.
 * Every shop, film, game and band here is made up. All is drawn from shapes and
 * the stroke letters of `market_art.ts`, so the bake needs no fonts.
 */
import sharp from 'sharp';
import { type Geometry, newGeometry, type V3 } from './kit.ts';
import { lettering, wordWidth } from './market_art.ts';
import { random as dice } from './sculpt.ts';

type P = [number, number];
type Stroke = P[];
export type Rect = [number, number, number, number];
export type Png = Uint8Array<ArrayBuffer>;

// ------------------------------------------------------------------ letters

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Stroke => {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 22));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P;
  });
};

/** The letters the night market had no use for. */
const MORE: Record<string, [number, Stroke[]]> = {
  J: [0.5, [[[0.5, 1], [0.5, 0.26], ...arc(0.25, 0.26, 0.25, 0.26, 0, -180)]]],
  Q: [0.7, [arc(0.34, 0.5, 0.34, 0.5, 90, 446), [[0.42, 0.24], [0.7, -0.06]]]],
  W: [0.84, [[[0, 1], [0.2, 0], [0.42, 0.74], [0.64, 0], [0.84, 1]]]],
  X: [0.6, [[[0, 0], [0.6, 1]], [[0, 1], [0.6, 0]]]],
  Z: [0.56, [[[0, 1], [0.56, 1], [0, 0], [0.56, 0]]]],
  0: [0.58, [arc(0.29, 0.5, 0.29, 0.5, 90, 446)]],
  1: [0.24, [[[0, 0.78], [0.22, 1], [0.22, 0]]]],
  3: [0.54, [[...arc(0.27, 0.76, 0.25, 0.24, 150, -80), ...arc(0.27, 0.26, 0.27, 0.26, 80, -150)]]],
  5: [0.54, [[[0.5, 1], [0.06, 1], [0.02, 0.54], ...arc(0.26, 0.32, 0.28, 0.32, 110, -145)]]],
  6: [0.54, [[[0.44, 1], [0.08, 0.5], ...arc(0.27, 0.28, 0.27, 0.28, 150, 510)]]],
  7: [0.52, [[[0, 1], [0.52, 1], [0.16, 0]]]],
  8: [0.54, [arc(0.27, 0.76, 0.23, 0.24, -90, 270), arc(0.27, 0.27, 0.27, 0.27, 90, 450)]],
  9: [0.54, [[[0.1, 0], [0.46, 0.5], ...arc(0.27, 0.72, 0.27, 0.28, -30, 330)]]],
  '&': [0.7, [[[0.7, 0], [0.16, 0.7], ...arc(0.3, 0.82, 0.17, 0.18, 200, -20), [0.06, 0.36], ...arc(0.27, 0.24, 0.25, 0.24, 160, 330), [0.68, 0.44]]]],
  "'": [0.08, [[[0.06, 1], [0.02, 0.78]]]],
  '!': [0.08, [[[0.04, 1], [0.04, 0.3]], [[0.04, 0.04], [0.04, 0]]]],
  '.': [0.08, [[[0.04, 0.03], [0.04, 0]]]],
  ':': [0.08, [[[0.04, 0.68], [0.04, 0.64]], [[0.04, 0.24], [0.04, 0.2]]]],
  '%': [0.7, [[[0.06, 0], [0.64, 1]], arc(0.14, 0.82, 0.14, 0.17, 0, 360), arc(0.56, 0.18, 0.14, 0.17, 0, 360)]],
};
const glyph = (ch: string): [number, Stroke[]] => {
  if (MORE[ch]) return MORE[ch];
  const w = wordWidth(ch, 1);
  return [w, lettering(ch, 1).map((s) => s.map(([x, y]) => [x + w / 2, y]))];
};

/** The lines of a word, middle at x = 0, foot at y = 0. */
export function word(text: string, height: number, gap = 0.22): Stroke[] {
  const out: Stroke[] = [];
  let x = 0;
  for (const ch of text) {
    const [w, strokes] = glyph(ch);
    for (const s of strokes) out.push(s.map(([a, b]) => [(a + x) * height, b * height]));
    x += w + gap;
  }
  const shift = ((x - gap) * height) / 2;
  return out.map((s) => s.map(([a, b]) => [a - shift, b]));
}

export const widthOf = (text: string, height: number, gap = 0.22): number => ([...text].reduce((n, ch) => n + glyph(ch)[0] + gap, 0) - gap) * height;

/** Neon drawings in a square from 0 to 1. */
const DRAWINGS = {
  moon: [[...arc(0.5, 0.5, 0.48, 0.48, 60, 300), ...arc(0.82, 0.5, 0.44, 0.42, 252, 108)]],
  rocket: [[[0.5, 1], [0.3, 0.7], [0.3, 0.28], [0.7, 0.28], [0.7, 0.7], [0.5, 1]], [[0.3, 0.46], [0.1, 0.18], [0.3, 0.28]], [[0.7, 0.46], [0.9, 0.18], [0.7, 0.28]], arc(0.5, 0.62, 0.09, 0.09, 0, 360), [[0.4, 0.22], [0.5, 0], [0.6, 0.22]]],
  bolt: [[[0.62, 1], [0.18, 0.44], [0.48, 0.44], [0.36, 0], [0.84, 0.6], [0.52, 0.6], [0.62, 1]]],
  scissors: [arc(0.24, 0.16, 0.15, 0.14, 0, 360), arc(0.76, 0.16, 0.15, 0.14, 0, 360), [[0.32, 0.28], [0.74, 1]], [[0.68, 0.28], [0.26, 1]]],
  record: [arc(0.5, 0.5, 0.48, 0.48, 0, 360), arc(0.5, 0.5, 0.17, 0.17, 0, 360), arc(0.5, 0.5, 0.33, 0.33, 20, 70), arc(0.5, 0.5, 0.33, 0.33, 200, 250)],
  book: [[[0.5, 0.2], [0.06, 0.3], [0.06, 0.86], [0.5, 0.76], [0.94, 0.86], [0.94, 0.3], [0.5, 0.2], [0.5, 0.76]]],
  camera: [[[0.04, 0.2], [0.04, 0.76], [0.3, 0.76], [0.38, 0.9], [0.62, 0.9], [0.7, 0.76], [0.96, 0.76], [0.96, 0.2], [0.04, 0.2]], arc(0.5, 0.47, 0.2, 0.2, 0, 360)],
  coin: [arc(0.5, 0.5, 0.48, 0.48, 0, 360), [[0.5, 0.78], [0.5, 0.22]], [[0.36, 0.64], [0.5, 0.78], [0.64, 0.64]]],
  burger: [[[0.08, 0.6], ...arc(0.5, 0.6, 0.42, 0.34, 180, 0), [0.08, 0.6]], [[0.04, 0.48], [0.2, 0.42], [0.36, 0.5], [0.52, 0.42], [0.68, 0.5], [0.84, 0.42], [0.96, 0.48]], [[0.1, 0.32], [0.9, 0.32], [0.84, 0.14], [0.16, 0.14], [0.1, 0.32]]],
  cone: [[[0.26, 0.52], [0.5, 0], [0.74, 0.52]], [[0.2, 0.52], [0.8, 0.52]], arc(0.36, 0.64, 0.17, 0.15, 20, 220), arc(0.64, 0.64, 0.17, 0.15, -40, 160), arc(0.5, 0.82, 0.17, 0.16, -20, 200)],
  slice: [[[0.5, 0], [0.08, 0.84], [0.92, 0.84], [0.5, 0]], [[0.04, 0.96], [0.96, 0.96]], arc(0.4, 0.64, 0.08, 0.08, 0, 360), arc(0.62, 0.56, 0.08, 0.08, 0, 360), arc(0.5, 0.34, 0.06, 0.06, 0, 360)],
  zigzag: [[[0, 0.2], [0.17, 0.8], [0.33, 0.2], [0.5, 0.8], [0.67, 0.2], [0.83, 0.8], [1, 0.2]]],
  triangle: [[[0.5, 0.94], [0.02, 0.1], [0.98, 0.1], [0.5, 0.94]]],
  ring: [arc(0.5, 0.5, 0.5, 0.5, 0, 360)],
  palm: [[[0.46, 0], [0.5, 0.3], [0.5, 0.62]], ...[[0.06, 0.52], [0.14, 0.86], [0.44, 0.98], [0.8, 0.9], [0.96, 0.54]].map(([x, y]): Stroke => [[0.5, 0.62], [(0.5 + x!) / 2, (0.62 + y!) / 2 + 0.12], [x!, y!]])],
} satisfies Record<string, Stroke[]>;
export type Drawing = keyof typeof DRAWINGS;
export const drawing = (name: Drawing, size: number): Stroke[] => (DRAWINGS[name] as Stroke[]).map((s) => s.map(([a, b]) => [(a - 0.5) * size, b * size]));

// ------------------------------------------------------------------ shapes

/** A box with rounded edges: real things have no knife edges, and the light on them gives it away. */
export function rounded(min: V3, max: V3, r: number, parts = 1): Geometry {
  const g = newGeometry(), half = max.map((v, i) => (v - min[i]!) / 2) as V3, mid = max.map((v, i) => (v + min[i]!) / 2) as V3;
  const k = Math.min(r, ...half.map((h) => h * 0.98));
  // Each side is a grid whose outer cells bend round the edge.
  const n = parts + 1, line = (h: number): [number, number][] => {
    const bend = Array.from({ length: n }, (_, i) => (i / parts) * (Math.PI / 4));
    return [...bend.map((a): [number, number] => [-(h - k) - Math.tan(Math.PI / 4 - a), a - Math.PI / 4]), ...bend.map((a): [number, number] => [h - k + Math.tan(a), a])];
  };
  for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, U = line(half[u]!), V = line(half[v]!), at = g.pos.length / 3;
    for (const [a] of U) for (const [b] of V) {
      const core: V3 = [0, 0, 0], d: V3 = [0, 0, 0];
      core[axis] = s * (half[axis]! - k);
      core[u] = Math.max(-(half[u]! - k), Math.min(half[u]! - k, a));
      core[v] = Math.max(-(half[v]! - k), Math.min(half[v]! - k, b));
      d[axis] = s;
      d[u] = a - core[u]!;
      d[v] = b - core[v]!;
      const l = Math.hypot(...d);
      for (let i = 0; i < 3; i++) {
        g.nor.push(d[i]! / l);
        g.pos.push(mid[i]! + core[i]! + (d[i]! / l) * k);
      }
      const p = g.pos.slice(-3);
      g.uv.push(axis === 0 ? p[2]! : p[0]!, axis === 1 ? p[2]! : -p[1]!);
    }
    const w = V.length;
    for (let i = 0; i + 1 < U.length; i++) for (let j = 0; j + 1 < w; j++) {
      const a = at + i * w + j, q = [a, a + w, a + w + 1, a + 1];
      g.idx.push(...(s > 0 ? [q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!] : [q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!]));
    }
  }
  return g;
}

/** A round bar along points in space. */
export function pipe(points: readonly V3[], radius: number | ((t: number) => number), sides = 8, caps = true): Geometry {
  const g = newGeometry(), n = points.length, r = typeof radius === 'number' ? () => radius : radius;
  let side: V3 | null = null, run = 0;
  const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ends: { at: number; d: V3 }[] = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(n - 1, i + 1)]!, d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const from: V3 = side ?? (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const y = unit(cross(d, from)), x = unit(cross(y, d));
    side = x;
    if (i) run += Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1], p[2] - points[i - 1]![2]);
    if (i === 0 || i === n - 1) ends.push({ at: g.pos.length / 3, d: i ? d : [-d[0], -d[1], -d[2]] });
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), m: V3 = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s], w = r(i / (n - 1));
      g.pos.push(p[0] + m[0] * w, p[1] + m[1] * w, p[2] + m[2] * w);
      g.nor.push(...m);
      g.uv.push(k / sides, run);
    }
  });
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) {
    const a = i * (sides + 1) + k, b = a + sides + 1;
    g.idx.push(a, a + 1, b + 1, a, b + 1, b);
  }
  if (caps) ends.forEach(({ at, d }, e) => {
    const base = g.pos.length / 3;
    for (let k = 0; k < sides; k++) {
      g.pos.push(...g.pos.slice((at + k) * 3, (at + k) * 3 + 3));
      g.nor.push(...d);
      g.uv.push(0.5, 0.5);
    }
    for (let k = 1; k + 1 < sides; k++) g.idx.push(...(e ? [base, base + k, base + k + 1] : [base, base + k + 1, base + k]));
  });
  return g;
}

/** A flat outline in x and y given thickness along z, both faces and the rim. Corners anticlockwise. */
export function plate(outline: readonly P[], z0: number, z1: number): Geometry {
  const g = newGeometry(), n = outline.length;
  const mid: P = [outline.reduce((s, p) => s + p[0], 0) / n, outline.reduce((s, p) => s + p[1], 0) / n];
  for (const [z, s] of [[z1, 1], [z0, -1]] as const) {
    const at = g.pos.length / 3;
    for (const [x, y] of [mid, ...outline]) {
      g.pos.push(x, y, z);
      g.nor.push(0, 0, s);
      g.uv.push(x, -y);
    }
    for (let i = 0; i < n; i++) g.idx.push(...(s > 0 ? [at, at + 1 + i, at + 1 + ((i + 1) % n)] : [at, at + 1 + ((i + 1) % n), at + 1 + i]));
  }
  for (let i = 0; i < n; i++) {
    const a = outline[i]!, b = outline[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, at = g.pos.length / 3;
    for (const [p, z] of [[a, z0], [b, z0], [b, z1], [a, z1]] as const) {
      g.pos.push(p[0], p[1], z);
      g.nor.push((b[1] - a[1]) / l, (a[0] - b[0]) / l, 0);
      g.uv.push(p[0] + p[1], z);
    }
    g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  return g;
}

/** A ball, squashed to three radii. */
export function ball(at: V3, r: V3, sides = 16, rows = 10): Geometry {
  const g = newGeometry();
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= sides; k++) {
    const a = (i / rows) * Math.PI, t = (k / sides) * Math.PI * 2, d: V3 = [Math.sin(a) * Math.cos(t), -Math.cos(a), -Math.sin(a) * Math.sin(t)];
    const m: V3 = [d[0] / r[0], d[1] / r[1], d[2] / r[2]], l = Math.hypot(...m);
    g.pos.push(at[0] + d[0] * r[0], at[1] + d[1] * r[1], at[2] + d[2] * r[2]);
    g.nor.push(m[0] / l, m[1] / l, m[2] / l);
    g.uv.push((k / sides) * r[0] * 6.28, (i / rows) * r[1] * 3.14);
  }
  for (let i = 0; i < rows; i++) for (let k = 0; k < sides; k++) {
    const a = i * (sides + 1) + k, b = a + sides + 1;
    if (i) g.idx.push(a, a + 1, b + 1);
    if (i < rows - 1) g.idx.push(a, b + 1, b);
  }
  return g;
}

/** Turns a shape about the X axis, then moves it. */
export function tilt(g: Geometry, a: number, by: V3 = [0, 0, 0]): Geometry {
  const c = Math.cos(a), s = Math.sin(a), out: Geometry = { pos: [], nor: [], uv: [...g.uv], idx: [...g.idx] };
  for (const [from, to, add] of [[g.pos, out.pos, by], [g.nor, out.nor, [0, 0, 0]]] as const) {
    for (let i = 0; i < from.length; i += 3) to.push(from[i]! + add[0]!, from[i + 1]! * c - from[i + 2]! * s + add[1]!, from[i + 1]! * s + from[i + 2]! * c + add[2]!);
  }
  return out;
}

// ------------------------------------------------------------------ pictures

export const svg = async (w: number, h: number, body: string): Promise<Png> =>
  new Uint8Array(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)).png().toBuffer());

export const path = (strokes: Stroke[], x: number, y: number, colour: string, width: number): string =>
  `<path fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${strokes.map((s) => `M${s.map(([a, b]) => `${(x + a).toFixed(1)} ${(y - b).toFixed(1)}`).join('L')}`).join('')}"/>`;
/** Words no wider than `most`. */
export const say = (text: string, x: number, y: number, size: number, colour: string, most = Infinity, weight = 0.17): string => {
  const s = Math.min(size, (size * most) / widthOf(text, size, 0.28));
  return path(word(text, s, 0.28), x, y, colour, s * weight);
};

const PINK = '#ff5fa8', TEAL = '#24c3bf', SUN = '#ffc244', PLUM = '#4a2a86', CREAM = '#fff1dc', INK = '#1d1438', SKY = '#6fb8ff', RED = '#e8383a';

/** Every picture is laid out on a sheet of eight by eight squares: left, top, right, bottom. */
export const cells = <T extends Record<string, Rect>>(t: T): T => Object.fromEntries(Object.entries(t).map(([k, r]) => [k, r.map((v) => v / 8)])) as T;
export const sheet = async (table: Record<string, Rect>, size: number, bodies: Record<string, (w: number, h: number) => string>, ground = '#000'): Promise<Png> =>
  svg(size, size, `<rect width="${size}" height="${size}" fill="${ground}"/>` + Object.entries(table).map(([k, r]) => {
    const [w, h] = [Math.round((r[2] - r[0]) * 8) * 128, Math.round((r[3] - r[1]) * 8) * 128];
    if (!bodies[k]) throw new Error(`Nothing drawn for ${k}`);
    return `<svg x="${r[0] * size}" y="${r[1] * size}" width="${(r[2] - r[0]) * size}" height="${(r[3] - r[1]) * size}" viewBox="0 0 ${w} ${h}">${bodies[k](w, h)}</svg>`;
  }).join(''));

/** Lit from behind: signs, menus, machine fronts. */
export const SIGNS = cells({
  burger: [0, 0, 4, 1], slice: [4, 0, 8, 1], disco: [0, 1, 4, 2], frosty: [4, 1, 8, 2],
  menuA: [0, 2, 2, 4], menuB: [2, 2, 4, 4], cans: [4, 2, 6, 4], plan: [6, 2, 8, 4],
  photos: [0, 4, 4, 5], drinks: [4, 4, 8, 5],
  now: [0, 5, 4, 6], tickets: [4, 5, 6, 6], exit: [6, 5, 7, 6], phone: [7, 5, 8, 6],
  juke: [0, 6, 2, 8], claw: [2, 6, 4, 8], filmA: [4, 6, 5, 8], filmB: [5, 6, 6, 8], filmC: [6, 6, 7, 8], pop: [7, 6, 8, 7], open: [7, 7, 8, 8],
} satisfies Record<string, Rect>);

/** Screens: games, television. */
export const SCREENS = cells({
  duck: [0, 0, 2, 2], sock: [2, 0, 4, 2], race: [4, 0, 6, 2], pong: [6, 0, 8, 2],
  duckTop: [0, 2, 4, 3], sockTop: [4, 2, 8, 3], raceTop: [0, 3, 4, 4], pongTop: [4, 3, 8, 4],
  bars: [0, 4, 2, 6], news: [2, 4, 4, 6], sport: [4, 4, 6, 6], palm: [6, 4, 8, 6], cctv: [0, 6, 2, 8], snow: [2, 6, 4, 8], dance: [4, 6, 6, 8], blue: [6, 6, 8, 8],
} satisfies Record<string, Rect>);

/** Printed things in ordinary light: posters, covers, boxes, backs of books. */
export const PRINT = cells({
  poster1: [0, 0, 2, 3], poster2: [2, 0, 4, 3], poster3: [4, 0, 6, 3], poster4: [6, 0, 8, 3],
  cover1: [0, 3, 1, 4], cover2: [1, 3, 2, 4], cover3: [2, 3, 3, 4], cover4: [3, 3, 4, 4], cover5: [4, 3, 5, 4], cover6: [5, 3, 6, 4], cover7: [6, 3, 7, 4], cover8: [7, 3, 8, 4],
  spines: [0, 4, 4, 5], tapes: [4, 4, 8, 5],
  toyRobot: [0, 5, 2, 7], toyRocket: [2, 5, 4, 7], toyGame: [4, 5, 6, 7], toyBear: [6, 5, 8, 7],
  sale: [0, 7, 2, 8], cuts: [2, 7, 4, 8], carton: [4, 7, 5, 8], cup: [5, 7, 6, 8], board: [6, 7, 8, 8],
} satisfies Record<string, Rect>);

export const star = (x: number, y: number, r: number, c: string) => `<path fill="${c}" d="M${Array.from({ length: 10 }, (_, i) => `${(x + Math.sin((i * Math.PI) / 5) * r * (i % 2 ? 0.45 : 1)).toFixed(1)} ${(y - Math.cos((i * Math.PI) / 5) * r * (i % 2 ? 0.45 : 1)).toFixed(1)}`).join('L')}z"/>`;
export const grid = (w: number, y0: number, h: number, c: string) => Array.from({ length: 15 }, (_, i) => `<path d="M${w / 2} ${y0}L${w / 2 + (i - 7) * w * 0.22} ${h}" stroke="${c}" stroke-width="2"/>`).join('') + [0, 1, 2, 3, 4, 5].map((i) => `<path d="M0 ${y0 + ((h - y0) * i * i) / 26}h${w}" stroke="${c}" stroke-width="2"/>`).join('');
export const sunset = (id: string, w: number, h: number, r: number, y: number) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1060"/><stop offset="1" stop-color="#ff5f9a"/></linearGradient><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe26a"/><stop offset="1" stop-color="#ff5a7a"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id})"/><circle cx="${w / 2}" cy="${y}" r="${r}" fill="url(#${id}s)"/>${[0, 1, 2, 3].map((i) => `<rect x="${w / 2 - r}" y="${y + r * (0.1 + i * 0.24)}" width="${r * 2}" height="${r * (0.04 + i * 0.03)}" fill="#a03a88"/>`).join('')}`;
/** Little shapes thrown about, the pattern of the time. */
export const confetti = (w: number, h: number, n: number, seed: number, colours: string[], size = 14) => {
  const roll = dice(seed);
  return Array.from({ length: n }, (_, i) => {
    const x = roll() * w, y = roll() * h, c = colours[i % colours.length]!, s = size * (0.6 + roll() * 0.8), a = Math.round(roll() * 360), kind = i % 4;
    // Whatever leaves one side comes back on the other, so the pattern repeats.
    return [-w, 0, w].flatMap((dx) => [-h, 0, h].map((dy) => [x + dx, y + dy] as P)).filter(([p, q]) => p > -3 * s && p < w + 3 * s && q > -3 * s && q < h + 3 * s).map(([p, q]) => `<g transform="translate(${p.toFixed(1)} ${q.toFixed(1)}) rotate(${a})">${
      kind === 0 ? `<path d="M${-s * 1.5} 0q${s * 0.5} ${-s} ${s} 0t${s} 0t${s} 0" fill="none" stroke="${c}" stroke-width="${s * 0.35}" stroke-linecap="round"/>`
        : kind === 1 ? `<path d="M0 ${-s}L${s} ${s * 0.7}L${-s} ${s * 0.7}z" fill="${c}"/>` : kind === 2 ? `<circle r="${s * 0.6}" fill="none" stroke="${c}" stroke-width="${s * 0.35}"/>` : `<rect x="${-s}" y="${-s * 0.2}" width="${s * 2}" height="${s * 0.4}" rx="${s * 0.2}" fill="${c}"/>`}</g>`).join('');
  }).join('');
};
export const icon = (d: Drawing, x: number, y: number, size: number, c: string, width = size * 0.07) => path(drawing(d, size), x, y, c, width);

export const signSheet = (): Promise<Png> => sheet(SIGNS, 1024, (() => {
  const band = (name: string, pic: Drawing, back: string, ink: string, extra = '') => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${back}"/>${extra}${icon(pic, 66, 106, 86, ink)}${say(name, 304, 90, 56, ink, 370)}`;
  const menu = (head: string, back: string, ink: string, seed: number, dishes: string[]) => (w: number, h: number) => {
    const roll = dice(seed);
    return `<rect width="${w}" height="${h}" fill="${back}"/><rect width="${w}" height="54" fill="${ink}"/>${say(head, w / 2, 42, 30, back, 220)}${dishes.map((d, i) => `${path(word(d, 15, 0.3), 24 + widthOf(d, 15, 0.3) / 2, 92 + i * 34, ink, 2.6)}${path(word(`${1 + Math.floor(roll() * 3)}.${['25', '50', '95'][Math.floor(roll() * 3)]}`, 15, 0.3), 218, 92 + i * 34, RED, 2.8)}`).join('')}`;
  };
  const film = (id: string, title: string[], art: string, tone: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${tone}"/>${art}${title.map((t, i) => say(t, w / 2, 196 + i * 28, 22, CREAM, 108)).join('')}<rect x="3" y="3" width="${w - 6}" height="${h - 6}" fill="none" stroke="#ffe9b0" stroke-width="3"/>`;
  return {
    burger: band('BURGER ORBIT', 'burger', '#e23a2c', '#fff3c4', '<ellipse cx="66" cy="66" rx="60" ry="18" fill="none" stroke="#ffc244" stroke-width="5" transform="rotate(-18 66 66)"/>'),
    slice: band('SLICE CITY', 'slice', '#1f9a62', '#fff6d8'),
    disco: band('NOODLE DISCO', 'zigzag', '#5a2ba8', '#8ff6ff'),
    frosty: band('FROSTY LOOP', 'cone', '#ffd3e6', '#c0287a'),
    menuA: menu('EATS', '#fff4d6', '#3a1c10', 3, ['ORBIT BURGER', 'DOUBLE MOON', 'CRATER FRIES', 'SPACE DOG', 'COMET SHAKE']),
    menuB: menu('SLICES', '#eafff0', '#0f4a30', 9, ['PLAIN JANE', 'TOO CHEESY', 'THE WORKS', 'HOT KNOT', 'FIZZY POP']),
    cans: (w, h) => {
      const c = [RED, '#2f7bd8', '#36a852', SUN, '#8a3fc0', CREAM];
      return `<rect width="${w}" height="${h}" fill="#dff3ff"/>${[0, 1, 2, 3].map((r) => Array.from({ length: 7 }, (_, i) => `<g transform="translate(${16 + i * 33} ${12 + r * 60})"><rect width="25" height="44" rx="5" fill="${c[(r * 2 + (i >> 1)) % 6]}"/><path d="M0 26q12 -14 25 0v8q-13 -12 -25 0z" fill="#fff" opacity=".8"/><rect x="4" width="4" height="44" fill="#fff" opacity=".4"/></g>`).join('') + `<rect x="6" y="${56 + r * 60}" width="244" height="7" fill="#90a8ba"/>`).join('')}`;
    },
    plan: (w, h) => {
      const block = (x: number, y: number, a: number, b: number, c: string) => `<rect x="${x}" y="${y}" width="${a}" height="${b}" rx="3" fill="${c}"/>`;
      const c = [PINK, TEAL, SUN, SKY, '#9a6be0'];
      return `<rect width="${w}" height="${h}" fill="#f7f2ff"/><rect width="${w}" height="40" fill="${PLUM}"/>${say('YOU ARE HERE', w / 2, 30, 20, '#fff', 200)}${[[14, 50], [84, 50], [128, 50], [178, 50], [14, 104], [14, 132], [66, 132], [150, 132], [200, 104], [200, 50]].map(([x, y], i) => block(x!, y!, i === 0 ? 66 : i === 4 || i === 8 ? 42 : 40, i === 4 || i === 8 ? 24 : 46, c[i % 5]!)).join('')}<circle cx="128" cy="114" r="9" fill="${SKY}"/><path d="M128 100l-7 -16h14z" fill="${RED}"/>${[0, 1, 2].map((i) => `<rect x="16" y="${196 + i * 18}" width="12" height="12" fill="${c[i]}"/><rect x="34" y="${199 + i * 18}" width="${70 - i * 12}" height="5" fill="#6a5a90"/><rect x="132" y="${196 + i * 18}" width="12" height="12" fill="${c[(i + 3) % 5]}"/><rect x="150" y="${199 + i * 18}" width="${54 + i * 12}" height="5" fill="#6a5a90"/>`).join('')}`;
    },
    photos: (w, h) => `<rect width="${w}" height="${h}" fill="${SUN}"/>${confetti(w, h, 24, 4, [PINK, TEAL, '#fff'], 12)}<rect x="50" y="22" width="412" height="84" rx="12" fill="${PLUM}"/>${say('4 POSES 1 FACE', w / 2, 86, 42, '#fff', 370)}`,
    drinks: (w, h) => `<rect width="${w}" height="${h}" fill="#0c3fae"/><path d="M0 100q130 -90 260 -20t252 -40v88h-512z" fill="#1aa3ea"/>${say('FIZZ BANG', w / 2, 92, 62, '#fff', 440)}`,
    now: (w, h) => `<rect width="${w}" height="${h}" fill="#fff7e0"/>${[42, 84].map((y) => `<path d="M10 ${y}h${w - 20}" stroke="#d8c8a0" stroke-width="2"/>`).join('')}${say('ATTACK OF THE SOCKS', w / 2, 36, 25, INK, 470)}${say('ROBOT PROM 2', w / 2, 78, 25, RED, 470)}${say('MY DAD IS A YETI', w / 2, 118, 25, INK, 470)}`,
    tickets: (w, h) => `<rect width="${w}" height="${h}" fill="${RED}"/>${say('TICKETS', w / 2, 82, 42, '#fff3c4', 220)}`,
    exit: (w, h) => `<rect width="${w}" height="${h}" fill="#0a7a44"/>${say('EXIT', w / 2, 80, 40, '#eafff2', 104)}`,
    phone: (w, h) => `<rect width="${w}" height="${h}" fill="#1b57c8"/>${say('PHONE', w / 2, 76, 30, '#fff', 104)}`,
    juke: (w, h) => `<rect width="${w}" height="${h}" fill="#ff8a3c"/><circle cx="128" cy="128" r="120" fill="${SUN}"/><circle cx="128" cy="128" r="96" fill="#ff5f8a"/><circle cx="128" cy="128" r="72" fill="#7a3fd0"/><circle cx="128" cy="128" r="48" fill="#111"/><circle cx="128" cy="128" r="20" fill="${SUN}"/>${Array.from({ length: 12 }, (_, i) => `<path d="M128 128L${128 + Math.cos(i * 0.5236) * 180} ${128 + Math.sin(i * 0.5236) * 180}" stroke="#fff" opacity=".18" stroke-width="10"/>`).join('')}`,
    claw: (w, h) => `<rect width="${w}" height="${h}" fill="#ff9ad0"/>${confetti(w, h, 40, 12, ['#fff', SUN, TEAL, '#b05ae0'], 15)}${star(128, 100, 70, '#fff')}${star(128, 100, 52, SUN)}`,
    filmA: film('a', ['ATTACK', 'OF SOCKS'], `<circle cx="64" cy="70" r="44" fill="${SUN}"/><path d="M44 30h30v70q30 4 34 26q2 20 -24 20h-26q-16 0 -14 -26z" fill="#fff"/><path d="M44 44h30M44 58h30" stroke="${RED}" stroke-width="7"/><circle cx="82" cy="118" r="5" fill="#000"/><path d="M88 134l5 -8l5 8l5 -8" stroke="#000" stroke-width="3" fill="none"/>`, '#7a1420'),
    filmB: film('b', ['ROBOT', 'PROM 2'], `${[20, 58, 98].map((x, i) => star(x, 26 + i * 9, 9, SUN)).join('')}<rect x="32" y="50" width="64" height="48" rx="8" fill="#a8b8d0"/><circle cx="50" cy="72" r="9" fill="${PINK}"/><circle cx="78" cy="72" r="9" fill="${PINK}"/><path d="M48 88h32" stroke="${INK}" stroke-width="4"/><path d="M64 50v-16" stroke="#a8b8d0" stroke-width="5"/><circle cx="64" cy="30" r="7" fill="${RED}"/><path d="M40 104h48l16 60h-80z" fill="${PINK}"/>`, '#20307a'),
    filmC: film('c', ['DAD IS', 'A YETI'], `<path d="M0 150L40 60L70 110L96 50L128 150z" fill="#bfe4ff"/><path d="M30 164v-60q0 -38 34 -38t34 38v60z" fill="#fff"/><circle cx="54" cy="100" r="5"/><circle cx="74" cy="100" r="5"/><path d="M52 122q12 9 24 0" stroke="#000" stroke-width="4" fill="none"/><path d="M58 134h12l4 26l-10 8l-10 -8z" fill="${RED}"/>`, '#0f5a80'),
    pop: (w, h) => `${[0, 1, 2, 3].map((i) => `<rect x="${i * 32}" width="32" height="${h}" fill="${i % 2 ? '#fff' : RED}"/>`).join('')}<rect x="8" y="38" width="112" height="50" rx="8" fill="#fff"/>${say('POP!', w / 2, 80, 34, RED, 90)}`,
    open: (w, h) => `<rect width="${w}" height="${h}" fill="${INK}"/>${say('OPEN', w / 2, 80, 36, PINK, 104)}`,
  };
})());

export const screenSheet = (): Promise<Png> => sheet(SCREENS, 1024, (() => {
  const roll = dice(41);
  const sprite = (rows: string[], x: number, y: number, s: number, c: string) => rows.map((r, j) => [...r].map((v, i) => (v === '1' ? `<rect x="${x + i * s}" y="${y + j * s}" width="${s + 0.4}" height="${s + 0.4}" fill="${c}"/>` : '')).join('')).join('');
  const DUCK = ['0001110000', '0011111000', '0011011110', '0011111110', '1000111000', '1111111110', '1111111110', '0111111100', '0011111000'];
  const SOCK = ['11110000', '11110000', '11110000', '11110000', '11111110', '11111111', '01111110'];
  const stars = () => Array.from({ length: 46 }, () => `<rect x="${(roll() * 256).toFixed(0)}" y="${(roll() * 256).toFixed(0)}" width="3" height="3" fill="#8fa6c8"/>`).join('');
  const score = (c: string) => say(`${1000 + Math.floor(roll() * 8999)}`, 52, 28, 16, c) + say('HI 98450', 190, 28, 16, c);
  const top = (t: string, a: string, b: string, ink: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${a}"/>${[0, 1, 2, 3, 4].map((i) => `<path d="M${i * 130 - 60} ${h}L${i * 130 + 20} 0h40L${i * 130 - 20} ${h}z" fill="${b}"/>`).join('')}${say(t, w / 2 + 5, 97, 62, '#000', 450)}${say(t, w / 2, 92, 62, ink, 450)}`;
  const lines = (w: number, h: number) => Array.from({ length: h / 8 }, (_, i) => `<rect y="${i * 8}" width="${w}" height="2" fill="#000" opacity=".3"/>`).join('');
  const face = (x: number, y: number, skin: string, hair: string) => `<path d="M${x - 46} ${y + 100}q46 -50 92 0z" fill="${PLUM}"/><circle cx="${x}" cy="${y}" r="36" fill="${skin}"/><path d="M${x - 46} ${y + 6}q-8 -58 46 -58t46 58q-14 -34 -46 -34t-46 34z" fill="${hair}"/><circle cx="${x - 12}" cy="${y}" r="4"/><circle cx="${x + 12}" cy="${y}" r="4"/><path d="M${x - 10} ${y + 18}q10 8 20 0" stroke="#7a2a2a" stroke-width="4" fill="none"/>`;
  return {
    duck: () => `<rect width="256" height="256" fill="#04041a"/>${stars()}${score('#fff')}${[0, 1, 2].map((i) => sprite(DUCK, 22 + i * 76, 52, 5.4, SUN)).join('')}${[0, 1, 2].map((i) => sprite(DUCK, 22 + i * 76, 118, 5.4, PINK)).join('')}<path d="M116 236l12 -34l12 34z" fill="#5ff0ff"/><path d="M128 196v-24" stroke="#fff" stroke-width="4"/>`,
    sock: () => `<rect width="256" height="256" fill="#0b2a1c"/>${score('#fff')}${[80, 140, 200].map((y) => `<rect x="10" y="${y + 24}" width="236" height="8" fill="#c86a30"/>`).join('')}${[[30, 53], [150, 53], [90, 113], [200, 113]].map(([x, y], i) => sprite(SOCK, x!, y!, 7, [RED, SKY, '#fff', PINK][i]!)).join('')}<circle cx="60" cy="210" r="12" fill="${SUN}"/>`,
    race: () => `${sunset('rc', 256, 256, 46, 100)}<rect y="130" width="256" height="126" fill="#2b0f52"/>${grid(256, 130, 256, PINK)}<path d="M112 130L40 256h176L144 130z" fill="#1a1a22"/><path d="M128 140v20M128 172v26M128 214v42" stroke="#fff" stroke-width="5"/><path d="M92 240l10 -28h52l10 28z" fill="${RED}"/><path d="M108 214l8 -14h24l8 14z" fill="#9df"/><rect x="92" y="238" width="16" height="10" fill="#000"/><rect x="148" y="238" width="16" height="10" fill="#000"/>`,
    pong: () => `<rect width="256" height="256" fill="#08040f"/>${score(TEAL)}<rect x="20" y="96" width="12" height="60" fill="#fff"/><rect x="224" y="140" width="12" height="60" fill="#fff"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="125" y="${46 + i * 30}" width="6" height="16" fill="#667"/>`).join('')}<rect x="150" y="150" width="13" height="13" fill="${SUN}"/>`,
    duckTop: top('ASTRO DUCK', '#1b2a9a', '#2c46d8', SUN), sockTop: top('SOCK ATTACK', '#b01c3c', '#e0385a', '#fff'), raceTop: top('TURBO NAN', '#7a1fa8', '#a838dc', '#7ff4ff'), pongTop: top('PING OR PONG', '#0c6a60', '#12988a', '#fff'),
    bars: (w, h) => ['#c8c8c8', '#c8c820', '#20c8c8', '#20c820', '#c820c8', '#c82020', '#2020c8'].map((c, i) => `<rect x="${(i * w) / 7}" width="${w / 7 + 1}" height="${h * 0.72}" fill="${c}"/>`).join('') + ['#101040', '#e8e8e8', '#301050', '#101010'].map((c, i) => `<rect x="${(i * w) / 4}" y="${h * 0.72}" width="${w / 4 + 1}" height="${h}" fill="${c}"/>`).join(''),
    news: (w, h) => `<rect width="${w}" height="${h}" fill="#2a6ac0"/><circle cx="196" cy="70" r="40" fill="#5a9ae8"/>${face(100, 120, '#e8b088', '#5a2a14')}<rect y="196" width="${w}" height="60" fill="#c02030"/>${say('HAIR UP 40%', w / 2, 238, 26, '#fff', 230)}`,
    sport: (w, h) => `<rect width="${w}" height="${h}" fill="#2f9a48"/>${[0, 2, 4, 6].map((i) => `<rect x="${i * 32}" width="32" height="${h}" fill="#38ac54"/>`).join('')}<circle cx="128" cy="128" r="40" fill="none" stroke="#fff" stroke-width="4"/><path d="M128 0v256" stroke="#fff" stroke-width="4"/>${[[50, 60, RED], [90, 170, RED], [180, 90, '#fff'], [210, 190, '#fff'], [140, 110, RED]].map(([x, y, c]) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="16" fill="${c}"/>`).join('')}`,
    palm: (w, h) => `${sunset('pt', w, h, 58, 120)}<rect y="180" width="${w}" height="76" fill="#241050"/>${icon('palm', 60, 236, 170, INK, 9)}`,
    cctv: (w, h) => `<rect width="${w}" height="${h}" fill="#0c1a14"/>${[[4, 4], [132, 4], [4, 132], [132, 132]].map(([x, y], i) => `<g transform="translate(${x} ${y})"><rect width="120" height="120" fill="#1c3a2c"/><path d="M0 120L40 50h50L120 120z" fill="#2e5a44"/><rect x="${20 + i * 14}" y="${40 + i * 6}" width="22" height="40" fill="#63a084"/><path d="M0 50h120" stroke="#4a8068" stroke-width="2"/></g>`).join('')}${lines(w, h)}`,
    snow: (w, h) => `<rect width="${w}" height="${h}" fill="#555"/>${Array.from({ length: 900 }, () => `<rect x="${(roll() * w).toFixed(0)}" y="${(roll() * h).toFixed(0)}" width="6" height="3" fill="${roll() < 0.5 ? '#ddd' : '#222'}"/>`).join('')}`,
    dance: (w, h) => `<rect width="${w}" height="${h}" fill="#3a0f6a"/>${confetti(w, h, 26, 8, [PINK, TEAL, SUN], 16)}${face(128, 112, '#8a5030', '#101010')}`,
    blue: (w, h) => `<rect width="${w}" height="${h}" fill="#2030b0"/>${say('READY', 70, 56, 24, '#b8c4ff')}<rect x="20" y="76" width="20" height="24" fill="#b8c4ff"/>`,
  };
})());

export const printSheet = (): Promise<Png> => sheet(PRINT, 1024, (() => {
  const roll = dice(97), frame = (w: number, h: number, body: string, edge = '#fff') => `${body}<rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="none" stroke="${edge}" stroke-width="8"/>`;
  const cover = (body: (w: number) => string) => (w: number, h: number) => `${body(w)}<rect width="${w}" height="${h}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="4"/>`;
  const toy = (title: string, a: string, b: string, art: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${a}"/><path d="M0 0h${w}v80L0 130z" fill="${b}"/><circle cx="128" cy="150" r="78" fill="#fff" opacity=".85"/>${art}${say(title, w / 2, 56, 34, '#fff', 230)}<rect x="8" y="${h - 34}" width="92" height="24" rx="6" fill="${SUN}"/>${say('AGES 3-99', 54, h - 16, 12, INK, 80)}`;
  return {
    poster1: (w, h) => frame(w, h, `${sunset('p1', w, h, 80, 150)}<rect y="230" width="${w}" height="154" fill="#2b0f52"/>${grid(w, 230, h, TEAL)}${say('SUMMER', w / 2, 316, 40, '#fff', 210)}${say('OF 85', w / 2, 362, 30, SUN, 200)}`),
    poster2: (w, h) => frame(w, h, `<rect width="${w}" height="${h}" fill="${TEAL}"/>${confetti(w, h, 30, 3, ['#fff', PINK, SUN, INK], 20)}<circle cx="128" cy="170" r="84" fill="${PINK}"/>${icon('bolt', 128, 230, 124, '#fff', 12)}<rect x="8" y="272" width="240" height="100" fill="${TEAL}"/>${say('THE SOCKETS', w / 2, 316, 34, INK, 214)}${say('LIVE!', w / 2, 362, 30, '#fff', 200)}`),
    poster3: (w, h) => frame(w, h, `<rect width="${w}" height="${h}" fill="${SUN}"/><path d="M128 40L236 230H20z" fill="${RED}"/><circle cx="128" cy="170" r="54" fill="${PLUM}"/>${star(128, 170, 40, '#fff')}${say('BIG HAIR', w / 2, 296, 40, INK, 210)}${say('SMALL PRICES', w / 2, 346, 26, INK, 210)}`),
    poster4: (w, h) => frame(w, h, `<rect width="${w}" height="${h}" fill="#1c2a70"/>${Array.from({ length: 30 }, () => star(roll() * w, roll() * 250, 3 + roll() * 5, '#fff')).join('')}${icon('rocket', 128, 262, 210, PINK, 12)}${say('MOONGLOW', w / 2, 320, 36, '#fff', 210)}${say('OPEN LATE', w / 2, 362, 24, SUN, 200)}`),
    cover1: cover(() => sunset('c1', 128, 128, 34, 66)),
    cover2: cover(() => `<rect width="128" height="128" fill="#111"/>${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M0 ${26 + i * 17}q32 ${-26 + i * 9} 64 0t64 0" stroke="${[PINK, SUN, TEAL, SKY, PINK, SUN][i]}" stroke-width="6" fill="none"/>`).join('')}`),
    cover3: cover(() => `<rect width="128" height="128" fill="${PINK}"/>${confetti(128, 128, 14, 21, ['#fff', INK, SUN], 11)}`),
    cover4: cover(() => `<rect width="128" height="128" fill="${SUN}"/><circle cx="64" cy="56" r="26" fill="#a05a34"/><path d="M34 60q-10 -46 30 -46t30 46q-8 -24 -30 -24t-30 24z" fill="${INK}"/><rect x="42" y="50" width="44" height="12" rx="4" fill="${INK}"/><path d="M24 128q40 -56 80 0z" fill="${RED}"/>`),
    cover5: cover(() => `<rect width="128" height="128" fill="#e8e4f4"/>${[0, 1, 2, 3].map((i) => `<circle cx="64" cy="64" r="${54 - i * 13}" fill="${[TEAL, '#fff', PLUM, PINK][i]}"/>`).join('')}`),
    cover6: cover(() => `<rect width="128" height="128" fill="${PLUM}"/>${icon('moon', 64, 104, 84, SUN, 8)}${star(96, 34, 9, '#fff')}`),
    cover7: cover(() => [RED, SUN, TEAL, SKY, PLUM].map((c, i) => `<path d="M0 ${i * 26}L128 ${i * 26 - 20}v30L0 ${i * 26 + 30}z" fill="${c}"/>`).join('')),
    cover8: cover(() => `<rect width="128" height="128" fill="#0f5a50"/>${icon('palm', 64, 112, 96, '#ffd8a0', 7)}`),
    // Nearly white: the colour of each comes from the thing it is on.
    spines: (w, h) => `<rect width="${w}" height="${h}" fill="#f0f0f0"/>${Array.from({ length: 16 }, (_, i) => `<g transform="translate(${i * 32} 0)"><rect width="1.5" height="${h}" fill="#777"/><rect x="5" y="${10 + (i % 3) * 5}" width="22" height="5" fill="#fff"/><rect x="5" y="${h - 22 - (i % 4) * 4}" width="22" height="4" fill="#fff"/><rect x="${11 + (i % 2) * 3}" y="34" width="8" height="${36 + roll() * 34}" fill="${i % 5 ? '#fff' : '#444'}"/></g>`).join('')}`,
    tapes: (w, h) => `<rect width="${w}" height="${h}" fill="#f2f2f2"/>${Array.from({ length: 16 }, (_, i) => `<g transform="translate(${i * 32} 0)"><rect width="3" height="${h}" fill="#333"/><rect x="4" y="6" width="27" height="20" fill="${[PINK, TEAL, SUN, RED][i % 4]}"/><rect x="10" y="34" width="12" height="${50 + roll() * 26}" fill="${i % 3 ? '#fff' : '#222'}"/><circle cx="17" cy="116" r="7" fill="#fff"/></g>`).join('')}`,
    toyRobot: toy('MEGA MIKE', '#2c56c8', '#e23a2c', `<rect x="92" y="104" width="72" height="50" rx="8" fill="#8a98b0"/><circle cx="112" cy="128" r="9" fill="${RED}"/><circle cx="144" cy="128" r="9" fill="${RED}"/><rect x="86" y="160" width="84" height="54" rx="6" fill="#aab8cc"/><rect x="104" y="172" width="48" height="24" fill="${SUN}"/>`),
    toyRocket: toy('MOON HOP', '#241a5a', PINK, icon('rocket', 128, 214, 130, RED, 11)),
    toyGame: toy('SOCK IT', '#f0a020', '#8a2ac0', `${[0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => `<rect x="${80 + i * 24}" y="${102 + j * 24}" width="24" height="24" fill="${(i + j) % 2 ? '#fff' : RED}"/>`).join('')).join('')}<circle cx="116" cy="138" r="10" fill="${INK}"/>`),
    toyBear: toy('MR SNUGS', '#ff9ac4', '#24a8a4', `<circle cx="98" cy="118" r="17" fill="#8a5a34"/><circle cx="158" cy="118" r="17" fill="#8a5a34"/><circle cx="128" cy="152" r="46" fill="#a87044"/><ellipse cx="128" cy="166" rx="20" ry="15" fill="#e8c8a0"/><circle cx="112" cy="144" r="6"/><circle cx="144" cy="144" r="6"/><circle cx="128" cy="160" r="6"/>`),
    sale: (w, h) => `<rect width="${w}" height="${h}" fill="${RED}"/>${say('SALE', w / 2, 96, 66, '#fff', 210, 0.2)}`,
    cuts: (w, h) => `<rect width="${w}" height="${h}" fill="#ffe3ee"/>${[RED, PLUM, '#7a4a20'].map((c, i) => `<circle cx="${44 + i * 84}" cy="70" r="22" fill="#e8b088"/><path d="M${10 + i * 84} 90q-8 -76 34 -76t34 76q-6 -40 -34 -40t-34 40z" fill="${c}"/>`).join('')}`,
    carton: (w, h) => `<rect width="${w}" height="${h}" fill="#c49a6a"/><rect y="56" width="${w}" height="14" fill="#e0c8a0"/><path d="M20 24l10 -12l10 12M30 12v28" stroke="#5a3a1c" stroke-width="4" fill="none"/>`,
    cup: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/><path d="M0 74q32 -34 64 0t64 0v26q-32 -30 -64 0t-64 0z" fill="${TEAL}"/><path d="M0 60q32 -34 64 0t64 0" stroke="${PINK}" stroke-width="7" fill="none"/>`,
    board: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/>${[0, 1, 2, 3].map((i) => `<rect x="${10 + i * 62}" y="${14 + (i % 2) * 14}" width="50" height="${62 + (i % 3) * 12}" fill="${['#fff6a0', '#d8ecff', '#ffd8e4', '#e6ffd8'][i]}" stroke="#ccc"/>${[0, 1, 2].map((k) => `<rect x="${16 + i * 62}" y="${30 + (i % 2) * 14 + k * 13}" width="${36 - k * 7}" height="4" fill="#667"/>`).join('')}`).join('')}`,
  };
})(), '#fff');

/** Pastel terrazzo: chips of many colours in cream. Repeats. */
export async function terrazzo(): Promise<Png> {
  const S = 1024, roll = dice(19), tones = ['#e58aa6', '#58b3ae', '#e3b35c', '#ffffff', '#a78fc4', '#d9a08a', '#8b7f7c', '#f4c6d2'];
  const chips: string[] = [];
  for (let i = 0; i < 2100; i++) {
    const r = i < 220 ? 11 + roll() * 11 : i < 800 ? 5 + roll() * 6 : 1.5 + roll() * 3, x = roll() * S, y = roll() * S, n = 5 + Math.floor(roll() * 3), turn = roll() * 6;
    const pts = Array.from({ length: n }, (_, k) => [Math.cos(turn + (k / n) * 6.283) * r * (0.65 + roll() * 0.5), Math.sin(turn + (k / n) * 6.283) * r * (0.65 + roll() * 0.5)]);
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      if (x + dx < -30 || x + dx > S + 30 || y + dy < -30 || y + dy > S + 30) continue;
      chips.push(`<path fill="${tones[i % tones.length]}" fill-opacity="${(0.55 + (i % 5) * 0.09).toFixed(2)}" d="M${pts.map(([a, b]) => `${(x + dx + a!).toFixed(1)} ${(y + dy + b!).toFixed(1)}`).join('L')}z"/>`);
    }
  }
  return svg(S, S, `<rect width="${S}" height="${S}" fill="#eadfce"/>${chips.join('')}<path d="M0 0H${S}M0 ${S}H${S}M0 0V${S}M${S} 0V${S}" stroke="#b48a4a" stroke-width="7"/>`);
}

/** The arcade's carpet: shapes that glow against the dark. Repeats. */
export const carpet = (): Promise<Png> => svg(1024, 1024, `<rect width="1024" height="1024" fill="#17103a"/>${confetti(1024, 1024, 120, 33, ['#f0308c', '#18c8c8', '#f0b020', '#7a3ae0', '#38d868'], 34)}${confetti(1024, 1024, 160, 5, ['#4a3a90', '#2a5a90', '#7a2a70'], 11)}`);

/** Black and white squares for the diner floor. Repeats. */
export const checker = (): Promise<Png> => {
  const roll = dice(61);
  return svg(512, 512, `<rect width="512" height="512" fill="#f1ece4"/><rect width="256" height="256" fill="#2a2632"/><rect x="256" y="256" width="256" height="256" fill="#2a2632"/>${Array.from({ length: 1400 }, () => `<circle cx="${(roll() * 512).toFixed(1)}" cy="${(roll() * 512).toFixed(1)}" r="${(0.6 + roll() * 1.6).toFixed(1)}" fill="${roll() < 0.5 ? '#fff' : '#000'}" opacity=".16"/>`).join('')}<path d="M0 0H512M0 256H512M0 0V512M256 0V512" stroke="#8a8488" stroke-width="3"/>`);
};

/** How rough a much-touched smooth surface is: faint wipes and finger marks, in the channels glTF wants. Repeats. */
export async function smudges(): Promise<Png> {
  const S = 512, roll = dice(71), marks: string[] = [];
  for (let i = 0; i < 260; i++) {
    const x = roll() * S, y = roll() * S, a = roll() * 180, l = 20 + roll() * 90, w = 2 + roll() * 16, v = roll() < 0.6 ? 255 : 120;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) marks.push(`<ellipse cx="${x + dx}" cy="${y + dy}" rx="${l}" ry="${w}" transform="rotate(${a.toFixed(0)} ${x + dx} ${y + dy})" fill="rgb(${v},${v},${v})" opacity=".09"/>`);
  }
  const grey = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="#b4b4b4"/>${marks.join('')}</svg>`)).blur(2).greyscale().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(S * S * 3, 255);
  for (let i = 0; i < S * S; i++) out[i * 3 + 1] = grey.data[i * grey.info.channels]!;
  return new Uint8Array(await sharp(out, { raw: { width: S, height: S, channels: 3 } }).png().toBuffer());
}

/** Low roofs, palms and hills against the last of the sun, seen through the doors. */
export const dusk = (): Promise<Png> => {
  const roll = dice(15);
  return svg(1024, 256, `<defs><linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a4a9a"/><stop offset=".5" stop-color="#e87a8a"/><stop offset="1" stop-color="#ffc27a"/></linearGradient></defs><rect width="1024" height="256" fill="url(#d)"/><path d="M0 190q160 -50 330 -16t360 -20t334 26v76H0z" fill="#7a4a80"/>${Array.from({ length: 16 }, (_, i) => `<rect x="${i * 66}" y="${196 - roll() * 24}" width="${50 + roll() * 30}" height="90" fill="#3a2450"/>${[0, 1, 2].map((k) => `<rect x="${i * 66 + 8 + k * 14}" y="${212 + roll() * 12}" width="7" height="8" fill="${roll() < 0.6 ? '#ffd890' : '#3a2450'}"/>`).join('')}`).join('')}${[90, 250, 420, 640, 700, 930].map((x) => icon('palm', x, 240, 96 + roll() * 40, '#22142e', 5)).join('')}`);
};

/** The same scan without its colour and nearly white, so that any paint can go over it. */
export async function pale(file: string, contrast = 0.6): Promise<Png> {
  const { channels } = await sharp(file).greyscale().stats(), mean = channels[0]!.mean;
  return new Uint8Array(await sharp(file).greyscale().linear(contrast * (205 / mean), 205 * (1 - contrast)).toColourspace('srgb').resize(1024, 1024).png().toBuffer());
}

/** Ripples as a normal map that repeats: waves that each fit the picture a whole number of times. */
export async function ripples(): Promise<Png> {
  const N = 256, roll = dice(23), out = Buffer.alloc(N * N * 3);
  const waves = Array.from({ length: 24 }, (_, i) => ({ u: Math.round((roll() - 0.5) * (6 + i)), v: Math.round((roll() - 0.5) * (6 + i)), p: roll() * 6.28, h: 0.05 / (1 + i * 0.12) }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const c = Math.cos(((x * w.u + y * w.v) / N) * Math.PI * 2 + w.p) * w.h;
      dx += c * w.u * 0.4;
      dy += c * w.v * 0.4;
    }
    const l = Math.hypot(dx, dy, 1);
    out.set([-dx / l, -dy / l, 1 / l].map((v) => Math.round((v * 0.5 + 0.5) * 255)), (y * N + x) * 3);
  }
  return new Uint8Array(await sharp(out, { raw: { width: N, height: N, channels: 3 } }).png().toBuffer());
}
