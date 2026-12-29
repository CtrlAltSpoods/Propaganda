/**
 * The night market's own drawings: lettering and pictures bent from neon tube,
 * and the lit panels, screens and windows. Everything is drawn here from
 * lines, so the bake needs no fonts and looks the same on every computer.
 */
import sharp from 'sharp';
import { type Geometry, newGeometry, type V3 } from './kit.ts';

type P = [number, number];
type Stroke = P[];

/** Points along part of an oval, angles in degrees, anticlockwise from the right. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number): Stroke {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 22));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P;
  });
}

/** One line for each stroke, on a letter 1 high. The width comes first. */
const LETTERS: Record<string, [number, Stroke[]]> = {
  ' ': [0.35, []],
  '-': [0.45, [[[0.05, 0.5], [0.4, 0.5]]]],
  A: [0.64, [[[0, 0], [0.32, 1], [0.64, 0]], [[0.12, 0.36], [0.52, 0.36]]]],
  B: [0.56, [[[0, 0], [0, 1], [0.28, 1], ...arc(0.28, 0.76, 0.24, 0.24, 80, -90), [0, 0.52]], [[0.28, 0.52], ...arc(0.28, 0.26, 0.28, 0.26, 80, -90), [0, 0]]]],
  C: [0.62, [arc(0.34, 0.5, 0.34, 0.5, 48, 312)]],
  D: [0.62, [[[0, 0], [0, 1], [0.2, 1], ...arc(0.2, 0.5, 0.42, 0.5, 80, -80), [0.2, 0], [0, 0]]]],
  E: [0.5, [[[0.5, 1], [0, 1], [0, 0], [0.5, 0]], [[0, 0.52], [0.42, 0.52]]]],
  F: [0.5, [[[0.5, 1], [0, 1], [0, 0]], [[0, 0.52], [0.42, 0.52]]]],
  G: [0.66, [[...arc(0.34, 0.5, 0.34, 0.5, 48, 350), [0.66, 0.46], [0.4, 0.46]]]],
  H: [0.58, [[[0, 0], [0, 1]], [[0.58, 0], [0.58, 1]], [[0, 0.52], [0.58, 0.52]]]],
  I: [0.06, [[[0.03, 0], [0.03, 1]]]],
  K: [0.56, [[[0, 0], [0, 1]], [[0.54, 1], [0, 0.42]], [[0.2, 0.62], [0.56, 0]]]],
  L: [0.48, [[[0, 1], [0, 0], [0.48, 0]]]],
  M: [0.74, [[[0, 0], [0.04, 1], [0.37, 0.3], [0.7, 1], [0.74, 0]]]],
  N: [0.6, [[[0, 0], [0, 1], [0.6, 0], [0.6, 1]]]],
  O: [0.68, [arc(0.34, 0.5, 0.34, 0.5, 90, 446)]],
  P: [0.54, [[[0, 0], [0, 1], [0.28, 1], ...arc(0.28, 0.74, 0.26, 0.26, 80, -90), [0, 0.48]]]],
  R: [0.56, [[[0, 0], [0, 1], [0.28, 1], ...arc(0.28, 0.74, 0.26, 0.26, 80, -90), [0, 0.48]], [[0.26, 0.48], [0.56, 0]]]],
  S: [0.54, [[...arc(0.27, 0.755, 0.25, 0.245, 35, 270), ...arc(0.27, 0.255, 0.27, 0.255, 90, -145)]]],
  T: [0.58, [[[0, 1], [0.58, 1]], [[0.29, 1], [0.29, 0]]]],
  U: [0.6, [[[0, 1], [0, 0.32], ...arc(0.3, 0.3, 0.3, 0.3, 180, 360), [0.6, 1]]]],
  V: [0.6, [[[0, 1], [0.3, 0], [0.6, 1]]]],
  Y: [0.6, [[[0, 1], [0.3, 0.5], [0.6, 1]], [[0.3, 0.5], [0.3, 0]]]],
  2: [0.54, [[...arc(0.27, 0.73, 0.26, 0.27, 165, -30), [0, 0], [0.54, 0]]]],
  4: [0.6, [[[0.42, 0], [0.42, 1], [0, 0.3], [0.6, 0.3]]]],
};

/** Pictures in a square from 0 to 1, lines only. */
const ICONS = {
  bowl: [
    [[0.02, 0.48], [0.98, 0.48], ...arc(0.5, 0.48, 0.42, 0.38, -8, -172), [0.02, 0.48]], [[0.34, 0.06], [0.66, 0.06]],
    [[0.26, 0.58], [0.3, 0.7], [0.24, 0.8], [0.3, 0.94]], [[0.46, 0.58], [0.5, 0.7], [0.44, 0.8], [0.5, 0.94]], [[0.6, 0.52], [0.98, 0.96]], [[0.7, 0.52], [1.05, 0.88]],
  ],
  fish: [
    [...arc(0.42, 0.5, 0.4, 0.26, 25, 335), [0.98, 0.76], [0.9, 0.5], [0.98, 0.24], [0.78, 0.39]], arc(0.2, 0.56, 0.035, 0.035, 0, 360),
    arc(0.24, 0.5, 0.1, 0.2, 60, -60), arc(0.42, 0.5, 0.08, 0.12, 60, -60), arc(0.56, 0.5, 0.08, 0.1, 60, -60),
  ],
  cup: [
    [[0.12, 0.6], [0.2, 0.12], [0.66, 0.12], [0.74, 0.6], [0.12, 0.6]], arc(0.74, 0.38, 0.18, 0.14, 100, -110),
    [[0.32, 0.7], [0.36, 0.8], [0.3, 0.88], [0.34, 1]], [[0.52, 0.7], [0.56, 0.8], [0.5, 0.88], [0.54, 1]],
  ],
  star: [Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.21 : 0.5;
    return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r] as P;
  })],
  umbrella: [
    [...arc(0.5, 0.5, 0.48, 0.44, 0, 180), ...arc(0.18, 0.5, 0.16, 0.08, 180, 0), ...arc(0.5, 0.5, 0.16, 0.08, 180, 0), ...arc(0.82, 0.5, 0.16, 0.08, 180, 0)],
    [[0.5, 0.94], [0.5, 0.14], ...arc(0.42, 0.14, 0.08, 0.1, 0, -180)],
  ],
  arrow: [[[0.5, 1], [0.5, 0.05]], [[0.2, 0.36], [0.5, 0.02], [0.8, 0.36]]],
  note: [[[0.3, 0.2], [0.3, 0.92], [0.8, 1], [0.8, 0.3]], arc(0.2, 0.2, 0.1, 0.08, 0, 360), arc(0.7, 0.3, 0.1, 0.08, 0, 360), [[0.3, 0.76], [0.8, 0.84]]],
  ring: [arc(0.5, 0.5, 0.5, 0.5, 0, 360)],
} satisfies Record<string, Stroke[]>;

export type Icon = keyof typeof ICONS;

/** The lines of a word, its middle at x = 0 and its foot at y = 0, letters `height` high. */
export function lettering(text: string, height: number, gap = 0.2): Stroke[] {
  const out: Stroke[] = [];
  let x = 0;
  for (const ch of text) {
    const l = LETTERS[ch];
    if (!l) throw new Error(`No neon letter for ${ch}`);
    for (const s of l[1]) out.push(s.map(([a, b]) => [(a + x) * height, b * height]));
    x += l[0] + gap;
  }
  const shift = ((x - gap) * height) / 2;
  return out.map((s) => s.map(([a, b]) => [a - shift, b]));
}

export const wordWidth = (text: string, height: number, gap = 0.2): number =>
  ([...text].reduce((n, ch) => n + (LETTERS[ch]?.[0] ?? 0) + gap, 0) - gap) * height;

export const icon = (name: Icon, size: number): Stroke[] => (ICONS[name] as Stroke[]).map((s) => s.map(([a, b]) => [(a - 0.5) * size, b * size]));

/** Glass tube along flat lines, facing +Z, `off` in front of the board behind it. */
export function tube(strokes: readonly Stroke[], radius: number, off: number, sides = 6): Geometry {
  const g = newGeometry();
  for (const raw of strokes) {
    const pts = raw.filter((p, i) => i === 0 || Math.hypot(p[0] - raw[i - 1]![0], p[1] - raw[i - 1]![1]) > 1e-4);
    const closed = pts.length > 3 && Math.hypot(pts[0]![0] - pts.at(-1)![0], pts[0]![1] - pts.at(-1)![1]) < 1e-3;
    const at = g.pos.length / 3, n = pts.length;
    pts.forEach((p, i) => {
      const a = pts[i ? i - 1 : closed ? n - 2 : 0]!, b = pts[i < n - 1 ? i + 1 : closed ? 1 : n - 1]!;
      const into = [p[0] - a[0], p[1] - a[1]], out = [b[0] - p[0], b[1] - p[1]];
      const li = Math.hypot(into[0]!, into[1]!) || 1, lo = Math.hypot(out[0]!, out[1]!) || 1;
      let dx = into[0]! / li + out[0]! / lo, dy = into[1]! / li + out[1]! / lo;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      // Wider at a sharp bend, so the tube keeps its thickness round the corner.
      const w = li > 1e-6 && lo > 1e-6 ? Math.min(1.8, 2 / Math.max(l, 0.9)) : 1;
      for (let k = 0; k < sides; k++) {
        const t = (k / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        g.pos.push(p[0] - dy * c * radius * w, p[1] + dx * c * radius * w, off + s * radius);
        g.nor.push(-dy * c, dx * c, s);
        g.uv.push(0.5, 0.5);
      }
    });
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < sides; k++) {
        const a = at + i * sides + k, b = at + i * sides + ((k + 1) % sides);
        g.idx.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  return g;
}

/** Moves a drawing to its wall: turned by `yaw` (0 faces +Z), its own origin at `pos`. */
export function put(g: Geometry, pos: V3, yaw: number): Geometry {
  const c = Math.cos(yaw), s = Math.sin(yaw), out = newGeometry();
  for (let i = 0; i < g.pos.length; i += 3) {
    const [x, y, z] = [g.pos[i]!, g.pos[i + 1]!, g.pos[i + 2]!], [a, b, d] = [g.nor[i]!, g.nor[i + 1]!, g.nor[i + 2]!];
    out.pos.push(x * c + z * s + pos[0], y + pos[1], z * c - x * s + pos[2]);
    out.nor.push(a * c + d * s, b, d * c - a * s);
  }
  out.uv = [...g.uv];
  out.idx = [...g.idx];
  return out;
}

/** The same thing seen in still water at height 0. */
export function mirrored(g: Geometry): Geometry {
  const out: Geometry = { pos: g.pos.map((v, i) => (i % 3 === 1 ? -v : v)), nor: g.nor.map((v, i) => (i % 3 === 1 ? -v : v)), uv: [...g.uv], idx: [] };
  for (let i = 0; i < g.idx.length; i += 3) out.idx.push(g.idx[i]!, g.idx[i + 2]!, g.idx[i + 1]!);
  return out;
}

/** An upright rectangle facing +Z, its middle at the origin. `uv` is the part of the picture on it: left, top, right, bottom. */
export function panel(w: number, h: number, uv: [number, number, number, number] = [0, 0, 1, 1]): Geometry {
  const [l, t, r, b] = uv;
  return {
    pos: [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0],
    nor: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [l, b, r, b, r, t, l, t], idx: [0, 1, 2, 0, 2, 3],
  };
}

/** A round shape from its outline: pairs of radius and height, from the bottom up. */
export function lathe(outline: readonly P[], sides: number): Geometry {
  const g = newGeometry();
  outline.forEach(([r, y], i) => {
    const a = outline[Math.max(0, i - 1)]!, b = outline[Math.min(outline.length - 1, i + 1)]!;
    const nr = b[1] - a[1], ny = a[0] - b[0], l = Math.hypot(nr, ny) || 1;
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      g.pos.push(c * r, y, -s * r);
      g.nor.push((c * nr) / l, ny / l, (-s * nr) / l);
      g.uv.push(k / sides, 1 - i / (outline.length - 1));
    }
  });
  const w = sides + 1;
  for (let i = 0; i + 1 < outline.length; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * w + k;
      g.idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  return g;
}

// ------------------------------------------------------------------ pictures

const png = async (w: number, h: number, body: string): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)).png().toBuffer());

/** Lines as an SVG path, middle at x, foot at y (down is positive here). */
const path = (strokes: Stroke[], x: number, y: number, colour: string, width: number): string =>
  `<path fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${strokes.map((s) => `M${s.map(([a, b]) => `${(x + a).toFixed(1)} ${(y - b).toFixed(1)}`).join('L')}`).join('')}"/>`;

const say = (text: string, x: number, y: number, size: number, colour: string, width = size * 0.16): string => path(lettering(text, size, 0.28), x, y, colour, width);

/** A repeatable stream of numbers from 0 to 1. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return ((s >>> 8) & 0xffff) / 0x10000;
  };
}

/** Where each lit panel sits in the picture `signSheet` draws: left, top, right, bottom. */
export const SHEET = {
  noodles: [0, 0, 0.5, 0.25], dumplings: [0.5, 0, 1, 0.25], fresh: [0, 0.25, 0.5, 0.5], tea: [0.5, 0.25, 1, 0.5],
  parcels: [0, 0.5, 0.5, 0.75], repairs: [0.5, 0.5, 1, 0.75], menu: [0, 0.75, 0.25, 1], cans: [0.25, 0.75, 0.5, 1], gameA: [0.5, 0.75, 0.75, 1], gameB: [0.75, 0.75, 1, 1],
} satisfies Record<string, [number, number, number, number]>;

/** Every lit panel and screen of the map on one 1024 picture. */
export async function signSheet(): Promise<Uint8Array<ArrayBuffer>> {
  const at = (x: number, y: number, body: string) => `<svg x="${x}" y="${y}" width="512" height="256" viewBox="0 0 512 256">${body}</svg>`;
  const small = (x: number, y: number, body: string) => `<svg x="${x}" y="${y}" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`;
  const back = (c: string, edge: string) => `<rect width="512" height="256" fill="${c}"/><rect x="10" y="10" width="492" height="236" fill="none" stroke="${edge}" stroke-width="6"/>`;
  const roll = dice(7);
  const can = (x: number, y: number, c: string) => `<rect x="${x}" y="${y}" width="22" height="42" rx="4" fill="${c}"/><rect x="${x}" y="${y + 14}" width="22" height="12" fill="#fff" opacity=".7"/><rect x="${x + 4}" y="${y}" width="4" height="42" fill="#fff" opacity=".35"/>`;
  const colours = ['#d8402f', '#2f7bd8', '#36a852', '#e8a020', '#8a3fc0', '#e8e4d8'];
  const cans = [0, 1, 2, 3].flatMap((r) => Array.from({ length: 8 }, (_, i) => can(14 + i * 29, 14 + r * 60, colours[(r * 3 + (i >> 1)) % 6]!)));
  const shelves = [0, 1, 2, 3].map((r) => `<rect x="6" y="${58 + r * 60}" width="244" height="8" fill="#9fb6c8"/>`);
  const invader = ['0010000100', '0001001000', '0011111100', '0110110110', '1111111111', '1011111101', '1010000101', '0001101100'];
  const sprite = (x: number, y: number, s: number, c: string) => invader.map((row, j) => [...row].map((v, i) => (v === '1' ? `<rect x="${x + i * s}" y="${y + j * s}" width="${s}" height="${s}" fill="${c}"/>` : '')).join('')).join('');
  return png(1024, 1024, [
    at(0, 0, back('#b3160f', '#ffd9a0') + path(icon('bowl', 96), 256, 128, '#ffe9c8', 8) + say('NOODLES', 256, 220, 72, '#ffe9c8')),
    at(512, 0, back('#8f1710', '#ffd98a') + say('DUMPLINGS', 256, 128, 62, '#ffe9b0') + [0, 1, 2, 3, 4].map((i) => `<path d="M${86 + i * 72} 206c4-34 48-34 52 0z" fill="#ffe9b0" stroke="#5a0c08" stroke-width="5"/>`).join('')),
    at(0, 256, back('#12663a', '#e6f3c9') + say('FRESH', 188, 166, 74, '#f2f8dc') + `<circle cx="420" cy="134" r="52" fill="#f0a21c"/><path d="M420 82c10-24 34-26 46-20-8 18-26 26-46 20z" fill="#9fd05a"/>`),
    at(512, 256, back('#0f4a56', '#d8f0ea') + path(icon('cup', 150), 120, 204, '#e4f7f2', 10) + say('TEA', 330, 172, 92, '#e4f7f2')),
    at(0, 512, back('#e9b41c', '#26221c') + say('PARCELS', 256, 160, 76, '#26221c')),
    at(512, 512, back('#dfe6ea', '#1f4fa0') + say('REPAIRS', 256, 160, 76, '#1f4fa0')),
    small(0, 768, `<rect width="256" height="256" fill="#f4e3bd"/><rect width="256" height="52" fill="#b3160f"/>${say('OPEN', 128, 42, 32, '#ffe9c8')}${[0, 1, 2, 3, 4].map((i) => `<circle cx="38" cy="${80 + i * 38}" r="14" fill="${colours[i]}"/><rect x="64" y="${74 + i * 38}" width="${70 + roll() * 60}" height="9" fill="#5a4030"/><rect x="214" y="${74 + i * 38}" width="26" height="9" fill="#b3160f"/>`).join('')}`),
    small(256, 768, `<rect width="256" height="256" fill="#dfeefa"/>${cans.join('')}${shelves.join('')}`),
    small(512, 768, `<rect width="256" height="256" fill="#05030f"/>${Array.from({ length: 50 }, () => `<rect x="${roll() * 256}" y="${roll() * 256}" width="2" height="2" fill="#9ab"/>`).join('')}${[0, 1, 2].map((i) => sprite(24 + i * 74, 34, 6, '#46f08a')).join('')}${[0, 1, 2].map((i) => sprite(24 + i * 74, 96, 6, '#f04a9a')).join('')}<path d="M112 226h32v-12h-10v-10h-12v10h-10z" fill="#4ad0ff"/><path d="M128 194v-30" stroke="#fff" stroke-width="4"/>`),
    small(768, 768, `<rect width="256" height="256" fill="#1c0b3a"/><circle cx="128" cy="112" r="56" fill="#ff7a3c"/><rect y="146" width="256" height="110" fill="#2b0f52"/>${Array.from({ length: 13 }, (_, i) => `<path d="M128 146L${-256 + i * 64} 256" stroke="#ff4fc0" stroke-width="2"/>`).join('')}${[0, 1, 2, 3, 4].map((i) => `<path d="M0 ${150 + i * i * 6}h256" stroke="#ff4fc0" stroke-width="2"/>`).join('')}<path d="M88 236l10-26h60l10 26z" fill="#e33"/><path d="M104 212l6-14h36l6 14z" fill="#9df"/>`),
  ].join(''));
}

/** Eight windows with somebody at home: two rows of four, each a curtain or blind lit from behind. */
export async function windowSheet(): Promise<Uint8Array<ArrayBuffer>> {
  const roll = dice(31);
  const tones = ['#ffc27a', '#ffd9a0', '#e8a45a', '#bfe0ff', '#ffb060', '#f2d0b0', '#ff9c5a', '#d8f0e0'];
  return png(512, 512, tones.map((c, i) => {
    const x = (i % 4) * 128, y = Math.floor(i / 4) * 256;
    const folds = Array.from({ length: 16 }, (_, k) => `<rect x="${k * 8}" width="${3 + roll() * 3}" height="256" fill="#000" opacity="${(0.05 + roll() * 0.2).toFixed(2)}"/>`).join('');
    const blind = Array.from({ length: 18 }, (_, k) => `<rect y="${k * 9}" width="128" height="3" fill="#000" opacity=".45"/>`).join('');
    const plant = '<path d="M20 256c0-40-10-50-14-60 14 4 20 20 22 34 2-26 8-44 20-54 0 20-8 50-12 80z" fill="#0a0a08" opacity=".85"/>';
    const inside = i % 3 === 0 ? `${folds}<rect x="46" width="36" height="256" fill="#fff" opacity=".35"/>` : i % 3 === 1 ? blind : `${folds}${plant}`;
    return `<svg x="${x}" y="${y}" width="128" height="256" viewBox="0 0 128 256"><defs><linearGradient id="g${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".45"/></linearGradient></defs><rect width="128" height="256" fill="#120a06"/><rect width="128" height="256" fill="url(#g${i})"/>${inside}</svg>`;
  }).join(''));
}

/** Far-off towers at night: a grid of windows, a few of them lit. Repeats. */
export async function citySheet(): Promise<Uint8Array<ArrayBuffer>> {
  const roll = dice(5), lit = ['#ffcf8a', '#ffe2b0', '#a8d0ff', '#ffb070'];
  let body = '<rect width="256" height="256" fill="#000"/>';
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (roll() < 0.3) body += `<rect x="${x * 16 + 4}" y="${y * 16 + 3}" width="8" height="9" fill="${lit[Math.floor(roll() * 4)]}" opacity="${(0.25 + roll() * 0.75).toFixed(2)}"/>`;
    }
  }
  return png(256, 256, body);
}

/** A soft round spot, clear at the edge: the glow of a sign on the wall behind it. */
export async function haloSpot(): Promise<Uint8Array<ArrayBuffer>> {
  const n = 128, data = Buffer.alloc(n * n * 4, 255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.min(1, Math.hypot(x - 63.5, y - 63.5) / 62);
      data[(y * n + x) * 4 + 3] = Math.round(255 * (1 - d) ** 2.2);
    }
  }
  return new Uint8Array(await sharp(data, { raw: { width: n, height: n, channels: 4 } }).png().toBuffer());
}
