/**
 * The space station's own surfaces. Nobody scans spacecraft for free use, so
 * these are drawn here: a height map for each surface, and from it the colour,
 * normal and roughness pictures a scan would have. Everything is made from
 * fixed numbers, so the same script gives the same pictures on any computer.
 *
 * The pictures land in the asset cache, never in git.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { CACHE, type TextureSet } from './fetch.ts';

export const STATION_CACHE = join(CACHE, 'spacestation');
type RGB = [number, number, number];

// ---- numbers that look random

const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function random(seed: number): () => number {
  let i = 0;
  return () => hash(++i, 7, seed);
}
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Cloudy noise from 0 to 1 that repeats across the picture. `fx` and `fy` are how many blobs fit. */
function clouds(w: number, h: number, seed: number, fx: number, fy: number, octaves: number): Float32Array {
  const out = new Float32Array(w * h);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, amp *= 0.5) {
    const nx = fx << o, ny = fy << o;
    total += amp;
    for (let y = 0; y < h; y++) {
      const v = (y / h) * ny, y0 = Math.floor(v), ty = ease(v - y0), y1 = (y0 + 1) % ny;
      for (let x = 0; x < w; x++) {
        const u = (x / w) * nx, x0 = Math.floor(u), tx = ease(u - x0), x1 = (x0 + 1) % nx;
        out[y * w + x]! += amp * mix(mix(hash(x0, y0, seed + o), hash(x1, y0, seed + o), tx), mix(hash(x0, y1, seed + o), hash(x1, y1, seed + o), tx), ty);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

// ---- drawings turned into numbers

const svg = (w: number, h: number, body: string, vw = w, vh = h) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}">${body}</svg>`);

/** A drawing in greys as numbers from 0 to 1, softened by `blur` pixels, wrapping round the edges. */
async function greys(w: number, h: number, body: string, blur = 0, back = '#808080'): Promise<Float32Array> {
  const pad = Math.ceil(blur * 3) + 2;
  let img = sharp(svg(w, h, `<rect width="${w}" height="${h}" fill="${back}"/>${body}`)).removeAlpha().greyscale();
  if (blur > 0) {
    const wide = await img.extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: 'repeat' }).png().toBuffer();
    img = sharp(await sharp(wide).blur(blur).png().toBuffer()).extract({ left: pad, top: pad, width: w, height: h }).greyscale();
  }
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return Float32Array.from({ length: w * h }, (_, i) => data[i * info.channels]! / 255);
}

/** Softens numbers, wrapping round the edges: three passes of a running average. */
function soften(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = Float32Array.from(src);
  const n = 2 * r + 1;
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[y * w + ((k + w) % w)]!;
      for (let x = 0; x < w; x++) {
        b[y * w + x] = sum / n;
        sum += a[y * w + ((x + r + 1) % w)]! - a[y * w + ((x - r + w) % w)]!;
      }
    }
    const c = new Float32Array(a.length);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += b[((k + h) % h) * w + x]!;
      for (let y = 0; y < h; y++) {
        c[y * w + x] = sum / n;
        sum += b[((y + r + 1) % h) * w + x]! - b[((y - r + h) % h) * w + x]!;
      }
    }
    a = c;
  }
  return a;
}

/** Fine straight scratches, more of them short than long. */
function scratches(w: number, h: number, seed: number, count: number, longest: number): string {
  const r = random(seed);
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, len = longest * r() ** 3 + 6, a = (r() - 0.5) * 2.4 + (r() < 0.5 ? 0 : 1.57);
    const line = (dx: number, dy: number) => `<line x1="${(x + dx).toFixed(1)}" y1="${(y + dy).toFixed(1)}" x2="${(x + dx + Math.cos(a) * len).toFixed(1)}" y2="${(y + dy + Math.sin(a) * len).toFixed(1)}" stroke="#fff" stroke-opacity="${(0.15 + r() * 0.6).toFixed(2)}" stroke-width="${(0.5 + r() * 0.8).toFixed(2)}"/>`;
    for (const dx of [0, -w]) for (const dy of [0, -h]) out += line(dx, dy);
  }
  return out;
}

interface Pixels {
  /** Height in millimetres. */
  height: Float32Array;
  /** Colour in sRGB, 0 to 1, at a pixel. */
  colour: (i: number, x: number, y: number) => RGB;
  rough: (i: number) => number;
  metal: (i: number) => number;
  /** How dark the hollows are. */
  hollow?: number;
}

const RECIPE = 4;
const here = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 10);

async function save(name: string, w: number, h: number, metres: number, make: () => Promise<Pixels>): Promise<TextureSet> {
  const path = (slot: string) => join(STATION_CACHE, `${name}-${RECIPE}-${here}_${slot}.jpg`);
  const set = { color: path('color'), normal: path('normal'), arm: path('arm') };
  if (Object.values(set).every((p) => existsSync(p))) return set;
  mkdirSync(STATION_CACHE, { recursive: true });
  const p = await make();
  const mm = (metres * 1000) / w;
  const color = Buffer.alloc(w * h * 3), normal = Buffer.alloc(w * h * 3), arm = Buffer.alloc(w * h * 3);
  const near = soften(p.height, w, h, 5), far = soften(p.height, w, h, 18);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, at = (dx: number, dy: number) => p.height[((y + dy + h) % h) * w + ((x + dx + w) % w)]!;
      const nx = -(at(1, 0) - at(-1, 0)) / (2 * mm), ny = (at(0, 1) - at(0, -1)) / (2 * mm), len = Math.hypot(nx, ny, 1);
      normal[i * 3] = Math.round((nx / len) * 127.5 + 127.5);
      normal[i * 3 + 1] = Math.round((ny / len) * 127.5 + 127.5);
      normal[i * 3 + 2] = Math.round((1 / len) * 127.5 + 127.5);
      const k = p.hollow ?? 0.25;
      const ao = clamp(1 - k * Math.max(0, near[i]! - p.height[i]!) - k * 0.6 * Math.max(0, far[i]! - p.height[i]!), 0.15, 1);
      const c = p.colour(i, x, y);
      for (let a = 0; a < 3; a++) color[i * 3 + a] = Math.round(clamp(c[a]! * mix(0.55, 1, ao)) * 255);
      arm[i * 3] = Math.round(ao * 255);
      arm[i * 3 + 1] = Math.round(clamp(p.rough(i), 0.04, 1) * 255);
      arm[i * 3 + 2] = Math.round(clamp(p.metal(i)) * 255);
    }
  }
  const write = (data: Buffer, to: string) => sharp(data, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(to);
  await write(color, set.color);
  await write(normal, set.normal);
  await write(arm, set.arm);
  return set;
}

const N = 1024;
const rr = (x: number, y: number, w: number, h: number, r: number, fill: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
/** A cross-headed screw in a shallow well. */
const screw = (x: number, y: number, r = 9) => dot(x, y, r + 3, '#606060') + dot(x, y, r, '#a0a0a0') + `<path d="M${x - r * 0.6} ${y - r * 0.2}L${x + r * 0.6} ${y + r * 0.2}M${x + r * 0.2} ${y - r * 0.6}L${x - r * 0.2} ${y + r * 0.6}" stroke="#404040" stroke-width="2.4"/>`;
const corners = (x: number, y: number, w: number, h: number, inset = 24) => [[x + inset, y + inset], [x + w - inset, y + inset], [x + inset, y + h - inset], [x + w - inset, y + h - inset]].map(([a, b]) => screw(a!, b!)).join('');

/** What painted things pick up over the years: finger marks, dust in the corners, scuffs. */
async function wear(seed: number, lines = 90) {
  const dirt = clouds(N, N, seed, 9, 9, 6), blotch = clouds(N, N, seed + 50, 2, 3, 4), grain = clouds(N, N, seed + 90, 128, 128, 2);
  const marks = await greys(N, N, scratches(N, N, seed, lines, 130), 0, '#000');
  return { dirt, blotch, grain, marks };
}

type Panel = { body: string; seed: number; paint: RGB; depth: number; tone?: string; metal?: number };

/** Painted panels: the drawing's greys are heights, `depth` millimetres from black to white. */
async function panel(name: string, metres: number, p: Panel): Promise<TextureSet> {
  return save(name, N, N, metres, async () => {
    const shape = await greys(N, N, p.body, 1.1), tone = p.tone ? await greys(N, N, p.tone, 0.4, '#fff') : null;
    const { dirt, blotch, grain, marks } = await wear(p.seed);
    const height = shape.map((v, i) => v * p.depth + (grain[i]! - 0.5) * 0.05 - marks[i]! * 0.05);
    const low = soften(shape, N, N, 9);
    return {
      height,
      hollow: 0.22,
      colour: (i) => {
        const grime = smooth(0.4, 0.9, dirt[i]!) * 0.08 + smooth(0.0, 0.12, low[i]! - shape[i]!) * 0.22;
        const t = (tone ? tone[i]! : 1) * (0.95 + blotch[i]! * 0.09) * (1 - grime) * (1 - marks[i]! * 0.1);
        return [p.paint[0] * t, p.paint[1] * t * (1 - grime * 0.05), p.paint[2] * t * (1 - grime * 0.18)];
      },
      rough: (i) => 0.44 + (dirt[i]! - 0.5) * 0.25 + (blotch[i]! - 0.5) * 0.2 + marks[i]! * 0.15,
      metal: () => p.metal ?? 0,
    };
  });
}

/** Lower wall: lockers with recessed latches. 1.24 m square. */
const lockerWall = () => {
  let s = `<rect width="1024" height="1024" fill="#303030"/>`;
  const door = (x: number, y: number, w: number, h: number) => rr(x, y, w, h, 14, '#909090') + rr(x + 10, y + 10, w - 20, h - 20, 10, '#a4a4a4') + corners(x, y, w, h, 30);
  s += door(6, 6, 500, 660) + door(518, 6, 500, 660) + door(6, 678, 500, 340) + door(518, 678, 240, 340) + door(770, 678, 248, 340);
  const latch = (x: number, y: number, w = 96, h = 44) => rr(x - w / 2, y - h / 2, w, h, 10, '#484848') + rr(x - w / 2 + 10, y - 9, w - 20, 18, 8, '#b8b8b8');
  s += latch(256, 70) + latch(768, 70) + latch(256, 735) + latch(638, 735) + latch(894, 735);
  for (let i = 0; i < 9; i++) s += rr(120, 900 + i * 10, 272, 5, 2, '#383838');
  s += rr(60, 540, 392, 70, 8, '#989898');
  for (let i = 0; i < 6; i++) s += rr(596, 520 + i * 16, 344, 8, 4, '#404040');
  return s;
};
const lockerTone = () => rr(80, 556, 130, 38, 3, '#7c8790') + rr(600, 930, 76, 40, 3, '#b9bcc0') + rr(850, 930, 88, 40, 3, '#7c8790');

/** Upper wall: smooth covers with an access plate and an air grille. */
const coverWall = () => {
  let s = `<rect width="1024" height="1024" fill="#343434"/>`;
  s += rr(6, 6, 664, 1012, 16, '#989898') + corners(6, 6, 664, 1012, 28) + screw(338, 34) + screw(338, 990) + screw(34, 512) + screw(642, 512);
  s += rr(682, 6, 336, 420, 16, '#a4a4a4') + corners(682, 6, 336, 420, 28);
  s += rr(682, 438, 336, 580, 16, '#989898') + corners(682, 438, 336, 580, 28);
  s += rr(90, 640, 240, 180, 12, '#787878') + rr(98, 648, 224, 164, 9, '#a8a8a8') + corners(90, 640, 240, 180, 24);
  for (let y = 0; y < 15; y++) s += rr(742, 500 + y * 24, 216, 12, 6, '#282828');
  s += dot(480, 730, 52, '#707070') + dot(480, 730, 44, '#b0b0b0') + dot(480, 730, 14, '#505050');
  return s;
};
const coverTone = () => rr(740, 80, 220, 60, 4, '#a6abb0') + rr(108, 660, 90, 26, 2, '#8b9298');

/** Ceiling: long covers and rows of air holes. */
const ceilingPanel = () => {
  let s = `<rect width="1024" height="1024" fill="#383838"/>`;
  for (const [x, w] of [[6, 330], [348, 328], [688, 330]] as const) s += rr(x, 6, w, 1012, 12, '#989898') + corners(x, 6, w, 1012, 26) + screw(x + 26, 512) + screw(x + w - 26, 512);
  for (let y = 0; y < 34; y++) for (let x = 0; x < 9; x++) s += dot(404 + x * 27, 74 + y * 27, 7.5, '#202020');
  return s;
};

/** Triangle ribs milled into aluminium, as tank and hull walls are. One metre square. */
const isogrid = () => {
  const side = 256, tall = 1024 / 4;
  let s = '<rect width="1024" height="1024" fill="#404040"/>';
  const lines: string[] = [];
  for (let k = 0; k <= 4; k++) lines.push(`M0 ${k * tall}H1024`);
  for (let k = -8; k <= 8; k++) lines.push(`M${k * side} 0L${k * side + 4 * (side / 2)} 1024`, `M${k * side} 0L${k * side - 4 * (side / 2)} 1024`);
  s += `<path d="${lines.join('')}" stroke="#a8a8a8" stroke-width="17" fill="none"/>`;
  for (let r = 0; r <= 4; r++) for (let c = -1; c <= 5; c++) s += dot(c * side + (r % 2) * (side / 2), r * tall, 26, '#b0b0b0') + dot(c * side + (r % 2) * (side / 2), r * tall, 9, '#303030');
  return s;
};

async function metalSheet(name: string, metres: number, o: { body: string; depth: number; seed: number; base: RGB; rough: number; lines?: number; brushed?: boolean }): Promise<TextureSet> {
  return save(name, N, N, metres, async () => {
    const shape = await greys(N, N, o.body, 1.6);
    const { dirt, blotch, grain, marks } = await wear(o.seed, o.lines ?? 160);
    const brush = clouds(N, N, o.seed + 7, 3, 512, 2);
    return {
      height: shape.map((v, i) => v * o.depth + (grain[i]! - 0.5) * 0.03 - marks[i]! * 0.04 + (o.brushed ? (brush[i]! - 0.5) * 0.05 : 0)),
      hollow: 0.12,
      colour: (i) => {
        const t = 0.88 + (blotch[i]! - 0.5) * 0.16 - smooth(0.4, 0.95, dirt[i]!) * 0.12 + marks[i]! * 0.06;
        return [o.base[0] * t, o.base[1] * t, o.base[2] * t];
      },
      rough: (i) => o.rough + (dirt[i]! - 0.45) * 0.25 + (o.brushed ? (brush[i]! - 0.5) * 0.22 : 0) + marks[i]! * 0.1,
      metal: (i) => 1 - smooth(0.7, 0.95, dirt[i]!) * 0.25,
    };
  });
}

/** Paint on props: a little orange peel, scuffs, and dirt that settles unevenly. Grey, to be tinted. */
const enamel = () => save('enamel', N, N, 1, async () => {
  const { dirt, blotch, grain, marks } = await wear(21, 240);
  const peel = clouds(N, N, 77, 90, 90, 2), chips = clouds(N, N, 78, 60, 60, 3);
  return {
    height: peel.map((v, i) => v * 0.05 + grain[i]! * 0.02 - marks[i]! * 0.08),
    colour: (i) => {
      const t = 0.96 - smooth(0.35, 0.95, dirt[i]!) * 0.1 + (blotch[i]! - 0.5) * 0.05 - marks[i]! * 0.13 - smooth(0.74, 0.8, chips[i]!) * 0.04;
      return [t, t * 0.995, t * 0.985];
    },
    rough: (i) => 0.42 + (dirt[i]! - 0.45) * 0.3 + marks[i]! * 0.2,
    metal: () => 0,
  };
});

/** Moulded plastic with a leather-like grain. Grey, to be tinted. */
const plastic = () => save('plastic', 512, 512, 0.4, async () => {
  const w = 512, a = clouds(w, w, 5, 64, 64, 3), dirt = clouds(w, w, 9, 6, 6, 6);
  return {
    height: a.map((v) => Math.abs(v - 0.5) * 0.5),
    colour: (i) => {
      const t = 0.94 - smooth(0.4, 0.95, dirt[i]!) * 0.08;
      return [t, t, t];
    },
    rough: (i) => 0.55 + (dirt[i]! - 0.5) * 0.4,
    metal: () => 0,
  };
});

/** Crumpled foil: flat facets with sharp folds between them. Grey, to be tinted gold or silver. */
const foil = () => save('foil', N, N, 0.7, async () => {
  const height = new Float32Array(N * N);
  for (const [cells, size, seed] of [[7, 9, 3], [17, 3.4, 4], [41, 1.1, 5]] as const) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const u = (x / N) * cells, v = (y / N) * cells, cx = Math.floor(u), cy = Math.floor(v);
        let a = 9, b = 9;
        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const gx = (cx + i + cells) % cells, gy = (cy + j + cells) % cells;
            const d = Math.hypot(cx + i + hash(gx, gy, seed) - u, cy + j + hash(gx, gy, seed + 9) - v) + hash(gx, gy, seed + 20) * 0.3;
            if (d < a) { b = a; a = d; } else if (d < b) b = d;
          }
        }
        height[y * N + x]! += Math.min(0.8, b - a) * size;
      }
    }
  }
  const dirt = clouds(N, N, 31, 4, 4, 5);
  return {
    height: soften(height, N, N, 1),
    hollow: 0.05,
    colour: (i) => { const t = 0.9 + (dirt[i]! - 0.5) * 0.14; return [t, t, t]; },
    rough: (i) => 0.2 + dirt[i]! * 0.22,
    metal: () => 1,
  };
});

/** Quilted thermal blanket on the outside of the modules, two metres square. */
const blanket = () => save('blanket', N, N, 2, async () => {
  let seams = '';
  for (const k of [0, 512, 1024]) seams += `<path d="M${k} 0V1024M0 ${k}H1024" stroke="#000" stroke-width="7"/>`;
  for (let k = 0; k < 1024; k += 64) for (const j of [0, 512, 1024]) seams += dot(j + 14, k + 32, 4, '#000') + dot(k + 32, j + 14, 4, '#000');
  const seam = await greys(N, N, seams, 0.8, '#fff'), wide = soften(seam, N, N, 26);
  const folds = clouds(N, N, 41, 7, 9, 5), dirt = clouds(N, N, 43, 3, 3, 6);
  return {
    height: seam.map((v, i) => v * 2 + wide[i]! * 26 + Math.abs(folds[i]! - 0.5) * 26),
    hollow: 0.07,
    colour: (i) => {
      const t = 0.88 - smooth(0.45, 0.85, dirt[i]!) * 0.16;
      return [t, t * 0.985, t * 0.95];
    },
    rough: () => 0.7,
    metal: () => 0,
  };
});

/** Solar cells: dark blue squares with silver lines, two metres square. */
const solar = () => save('solar', N, N, 2, async () => {
  let cells = '', lines = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      cells += `<path d="M${x * 128 + 14} ${y * 128 + 4}h100l10 10v100l-10 10h-100l-10 -10v-100z" fill="#fff"/>`;
      for (const k of [36, 64, 92]) lines += `<path d="M${x * 128 + k} ${y * 128}v128" stroke="#fff" stroke-width="3"/>`;
      for (let k = 12; k < 124; k += 8) lines += `<path d="M${x * 128 + 5} ${y * 128 + k}h118" stroke="#fff" stroke-opacity="0.35" stroke-width="1"/>`;
    }
  }
  const cell = await greys(N, N, cells, 0.4, '#000'), line = await greys(N, N, lines, 0.3, '#000'), tone = clouds(N, N, 61, 8, 8, 2);
  return {
    height: cell.map((v) => v * 0.6),
    colour: (i) => {
      const c = cell[i]!, l = line[i]! * c, t = 0.8 + tone[i]! * 0.5;
      return [mix(mix(0.62, 0.05 * t, c), 0.6, l), mix(mix(0.6, 0.09 * t, c), 0.62, l), mix(mix(0.56, 0.25 * t, c), 0.66, l)];
    },
    rough: (i) => mix(0.5, 0.22, cell[i]!),
    metal: (i) => mix(0.2, 0.55, cell[i]!),
  };
});

/** Woven cloth for bags, straps and suits: crossed threads with creases. Grey, to be tinted. */
const canvas = () => save('canvas', N, N, 0.5, async () => {
  const folds = clouds(N, N, 71, 3, 3, 5), dirt = clouds(N, N, 73, 8, 8, 6), threads = 128;
  const height = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x / N) * threads, v = (y / N) * threads, over = (Math.floor(u) + Math.floor(v)) % 2 === 0;
      const a = Math.sin((u % 1) * Math.PI), b = Math.sin((v % 1) * Math.PI);
      height[y * N + x] = (over ? a * 0.8 + b * 0.2 : b * 0.8 + a * 0.2) * 0.42 + Math.abs(folds[y * N + x]! - 0.5) * 9;
    }
  }
  return {
    height,
    hollow: 0.35,
    colour: (i) => { const t = 0.95 - smooth(0.4, 0.95, dirt[i]!) * 0.08; return [t, t * 0.99, t * 0.965]; },
    rough: () => 0.86,
    metal: () => 0,
  };
});

/** One leaf, stalk at the bottom: a pale rib, side veins and blistered skin between them. */
const leaf = () => save('leaf', 512, 512, 0.2, async () => {
  const w = 512;
  let veins = '<path d="M256 512L256 20" stroke="#fff" stroke-width="16"/>';
  for (let k = 0; k < 9; k++) for (const s of [-1, 1]) veins += `<path d="M256 ${490 - k * 52}Q${256 + s * 110} ${450 - k * 54} ${256 + s * 250} ${350 - k * 52}" stroke="#fff" stroke-width="${6 - k * 0.3}" fill="none"/>`;
  const vein = await greys(w, w, veins, 1.6, '#000'), blister = clouds(w, w, 15, 22, 22, 3), tone = clouds(w, w, 19, 4, 4, 4);
  return {
    height: vein.map((v, i) => blister[i]! * 2.2 - v * 1.4),
    hollow: 0.15,
    colour: (i, _, y) => {
      const v = vein[i]!, t = 0.75 + tone[i]! * 0.5, base = smooth(330, 512, y) * 0.55;
      return [mix(0.29 * t, 0.62, Math.max(v * 0.6, base)), mix(0.47 * t, 0.72, Math.max(v * 0.6, base)), mix(0.15 * t, 0.42, Math.max(v * 0.6, base))];
    },
    rough: (i) => 0.42 + tone[i]! * 0.25,
    metal: () => 0,
  };
});

export type StationTexture = 'lockers' | 'covers' | 'ceiling' | 'isogrid' | 'aluminium' | 'enamel' | 'plastic' | 'foil' | 'blanket' | 'solar' | 'canvas' | 'leaf';

export const TEXTURES: Record<StationTexture, () => Promise<TextureSet>> = {
  lockers: () => panel('lockers', 1.24, { body: lockerWall(), tone: lockerTone(), seed: 3, paint: [0.87, 0.875, 0.865], depth: 13 }),
  covers: () => panel('covers', 1.24, { body: coverWall(), tone: coverTone(), seed: 13, paint: [0.88, 0.885, 0.875], depth: 11 }),
  ceiling: () => panel('ceiling', 1.2, { body: ceilingPanel(), seed: 23, paint: [0.86, 0.865, 0.86], depth: 10 }),
  isogrid: () => metalSheet('isogrid', 1, { body: isogrid(), depth: 16, seed: 33, base: [0.72, 0.725, 0.72], rough: 0.42 }),
  aluminium: () => metalSheet('aluminium', 1, { body: '', depth: 1, seed: 35, base: [0.86, 0.865, 0.87], rough: 0.32, lines: 260, brushed: true }),
  enamel, plastic, foil, blanket, solar, canvas, leaf,
};

// ---- letters: strokes on a grid four wide and six high, so no font is needed

const GLYPHS: Record<string, string> = {
  A: '0 6 0 2 2 0 4 2 4 6|0 4 4 4', B: '0 0 0 6 3 6 4 5 4 4 3 3 0 3|0 0 3 0 4 1 4 2 3 3', C: '4 1 3 0 1 0 0 1 0 5 1 6 3 6 4 5', D: '0 0 0 6 2 6 4 4 4 2 2 0 0 0',
  E: '4 0 0 0 0 6 4 6|0 3 3 3', F: '4 0 0 0 0 6|0 3 3 3', G: '4 1 3 0 1 0 0 1 0 5 1 6 3 6 4 5 4 3 2 3', H: '0 0 0 6|4 0 4 6|0 3 4 3', I: '2 0 2 6|1 0 3 0|1 6 3 6',
  J: '4 0 4 5 3 6 1 6 0 5', K: '0 0 0 6|4 0 0 3 4 6', L: '0 0 0 6 4 6', M: '0 6 0 0 2 3 4 0 4 6', N: '0 6 0 0 4 6 4 0', O: '1 0 3 0 4 1 4 5 3 6 1 6 0 5 0 1 1 0',
  P: '0 6 0 0 3 0 4 1 4 2 3 3 0 3', Q: '1 0 3 0 4 1 4 5 3 6 1 6 0 5 0 1 1 0|2 4 4 6', R: '0 6 0 0 3 0 4 1 4 2 3 3 0 3|2 3 4 6', S: '4 1 3 0 1 0 0 1 0 2 1 3 3 3 4 4 4 5 3 6 1 6 0 5',
  T: '0 0 4 0|2 0 2 6', U: '0 0 0 5 1 6 3 6 4 5 4 0', V: '0 0 2 6 4 0', W: '0 0 1 6 2 3 3 6 4 0', X: '0 0 4 6|4 0 0 6', Y: '0 0 2 3 4 0|2 3 2 6', Z: '0 0 4 0 0 6 4 6',
  0: '1 0 3 0 4 1 4 5 3 6 1 6 0 5 0 1 1 0|1 4 3 2', 1: '1 1 2 0 2 6|1 6 3 6', 2: '0 1 1 0 3 0 4 1 4 2 0 6 4 6', 3: '0 0 4 0 2 2 4 4 4 5 3 6 1 6 0 5', 4: '3 6 3 0 0 4 4 4',
  5: '4 0 0 0 0 3 3 3 4 4 4 5 3 6 0 6', 6: '3 0 1 0 0 1 0 5 1 6 3 6 4 5 4 4 3 3 0 3', 7: '0 0 4 0 1 6', 8: '1 0 3 0 4 1 4 2 3 3 1 3 0 2 0 1 1 0|1 3 0 4 0 5 1 6 3 6 4 5 4 4 3 3', 9: '4 3 1 3 0 2 0 1 1 0 3 0 4 1 4 5 3 6 1 6',
  '-': '1 3 3 3', '.': '2 5.6 2 6', ':': '2 1.6 2 2|2 4.6 2 5', '/': '4 0 0 6', '+': '2 1 2 5|0 3 4 3', '%': '4 0 0 6|0 0 1 1|3 5 4 6', '>': '1 1 3 3 1 5',
};
/** Text `size` units high with its top left corner at x, y. */
export function letters(text: string, x: number, y: number, size: number, colour: string, weight = 0.16): string {
  const u = size / 6;
  let d = '';
  [...text.toUpperCase()].forEach((c, i) => {
    for (const stroke of GLYPHS[c]?.split('|') ?? []) {
      const n = stroke.split(' ').map(Number);
      for (let k = 0; k < n.length; k += 2) d += `${k ? 'L' : 'M'}${(x + (i * 5.6 + n[k]!) * u).toFixed(1)} ${(y + n[k + 1]! * u).toFixed(1)}`;
    }
  });
  return `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${(size * weight).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
const widthOf = (text: string, size: number) => ((text.length * 5.6 - 1.6) * size) / 6;
const centred = (text: string, cx: number, y: number, size: number, colour: string, weight?: number) => letters(text, cx - widthOf(text, size) / 2, y, size, colour, weight);

/** Where each picture lies on its sheet: left, top, width, height in pixels of 1024. */
export const DECALS = {
  hazard: [0, 0, 1024, 96], orange: [0, 100, 1024, 28],
  name: [0, 136, 512, 100], cargo: [520, 136, 248, 100], fragile: [776, 136, 248, 100],
  caution: [0, 244, 248, 124], noStep: [256, 244, 248, 124], oxygen: [512, 244, 248, 124], water: [768, 244, 248, 124],
  patch: [0, 376, 200, 200], medical: [208, 376, 160, 160], barcode: [376, 376, 200, 120], tag: [584, 376, 200, 120], lab: [792, 376, 224, 120],
  rescue: [376, 504, 248, 80], bay1: [632, 504, 184, 184], bay2: [824, 504, 184, 184],
  keys: [0, 592, 368, 180], dials: [376, 592, 248, 180],
  arrow: [0, 780, 240, 120], module: [248, 780, 376, 120], airlock: [632, 696, 392, 100], garden: [632, 804, 392, 100], bayName: [0, 908, 392, 100], medbay: [400, 908, 304, 100], hub: [712, 908, 304, 100],
} as const;
export type Decal = keyof typeof DECALS;

/** The sheet of labels and warning signs. One picture for the entire station. */
export async function decalSheet(): Promise<string> {
  const path = join(STATION_CACHE, `decals-${RECIPE}-${here}.png`);
  if (existsSync(path)) return path;
  mkdirSync(STATION_CACHE, { recursive: true });
  const at = (k: Decal, body: string, back: string) => {
    const [x, y, w, h] = DECALS[k];
    return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${back}"/>${body}</svg>`;
  };
  const r = random(5), ink = '#23272b', paper = '#e4e4de';
  let stripes = '';
  for (let x = -128; x < 1100; x += 128) stripes += `<path d="M${x} 96L${x + 96} 0h64L${x + 64} 96z" fill="${ink}"/>`;
  const bars = (x: number, y: number, w: number, h: number) => {
    let s = '';
    for (let a = x; a < x + w;) { const t = 2 + Math.floor(r() * 5); s += `<rect x="${a}" y="${y}" width="${t}" height="${h}" fill="${ink}"/>`; a += t + 2 + Math.floor(r() * 5); }
    return s;
  };
  const small = (x: number, y: number, n: number, w: number) => Array.from({ length: n }, (_, i) => `<rect x="${x}" y="${y + i * 9}" width="${w * (0.5 + r() * 0.5)}" height="3" fill="${ink}" opacity="0.7"/>`).join('');
  const sign = (k: Decal, text: string, sub: string, back = '#29485f') => {
    const [, , w] = DECALS[k];
    return at(k, `<rect x="6" y="6" width="${w - 12}" height="88" rx="8" fill="none" stroke="#e8ecee" stroke-width="3"/>` + centred(text, w / 2, 22, 34, '#f0f3f4') + centred(sub, w / 2, 70, 13, '#b8c6cf', 0.12), back);
  };
  let keys = '';
  for (let y = 0; y < 5; y++) for (let x = 0; x < 11; x++) {
    const c = r() < 0.08 ? '#b5452c' : r() < 0.12 ? '#c79a35' : r() < 0.3 ? '#8d959b' : '#d2d4d2';
    keys += rr(10 + x * 32, 10 + y * 33, 26, 26, 4, '#15181b') + rr(12 + x * 32, 11 + y * 33, 22, 21, 3, c) + `<rect x="${17 + x * 32}" y="${19 + y * 33}" width="${6 + r() * 7}" height="3" fill="${ink}" opacity="0.7"/>`;
  }
  let dials = '';
  for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) {
    const cx = 44 + x * 80, cy = 46 + y * 86, a = r() * 4 - 2;
    dials += dot(cx, cy, 34, '#0c0e10') + dot(cx, cy, 30, '#d8dad6');
    for (let k = 0; k < 11; k++) { const t = -2.2 + k * 0.44; dials += `<path d="M${cx + Math.sin(t) * 27} ${cy - Math.cos(t) * 27}L${cx + Math.sin(t) * 21} ${cy - Math.cos(t) * 21}" stroke="${ink}" stroke-width="2"/>`; }
    dials += `<path d="M${cx} ${cy}L${cx + Math.sin(a) * 23} ${cy - Math.cos(a) * 23}" stroke="#b5452c" stroke-width="3"/>` + dot(cx, cy, 5, ink);
  }
  const body = [
    at('hazard', stripes, '#c9992b'), at('orange', '', '#b8562a'),
    at('name', letters('HALCYON', 16, 18, 58, ink) + letters('ORBITAL STATION', 18, 84, 11, ink, 0.12), paper),
    at('cargo', centred('CARGO', 124, 16, 40, ink) + small(24, 68, 3, 200), paper),
    at('fragile', centred('FRAGILE', 124, 26, 32, '#f0eee8') + centred('THIS SIDE UP', 124, 72, 12, '#f0eee8', 0.12), '#a53b28'),
    at('caution', `<rect width="248" height="44" fill="${ink}"/>` + centred('CAUTION', 124, 9, 26, '#d8a62e') + small(20, 60, 6, 208), '#d8a62e'),
    at('noStep', centred('NO STEP', 124, 34, 34, '#a53b28') + `<rect x="8" y="8" width="232" height="108" fill="none" stroke="#a53b28" stroke-width="5"/>` + small(30, 88, 2, 188), paper),
    at('oxygen', letters('O2', 20, 26, 70, '#f1f4f4') + small(140, 34, 7, 90).replaceAll(ink, '#f1f4f4'), '#2d6a4a'),
    at('water', letters('H2O', 20, 32, 56, '#f1f4f4') + small(180, 40, 5, 54).replaceAll(ink, '#f1f4f4'), '#2a5c86'),
    at('patch', dot(100, 100, 98, '#c9992b') + dot(100, 100, 90, '#1c2f4a') + dot(100, 118, 44, '#4d86a8') + `<ellipse cx="100" cy="112" rx="82" ry="24" fill="none" stroke="#e8ecee" stroke-width="5" transform="rotate(-22 100 112)"/><path d="M100 26l9 24 25 1-20 16 7 24-21-14-21 14 7-24-20-16 25-1z" fill="#e8ecee"/>`, paper),
    at('medical', rr(8, 8, 144, 144, 14, '#2d7a55') + rr(62, 28, 36, 104, 3, '#f1f4f4') + rr(28, 62, 104, 36, 3, '#f1f4f4'), paper),
    at('barcode', bars(14, 14, 170, 62) + centred('HS-20417', 100, 88, 16, ink, 0.12), paper),
    at('tag', `<rect width="200" height="26" fill="#29485f"/>` + small(14, 40, 7, 168), paper),
    at('lab', letters('SAMPLE', 14, 14, 26, ink) + bars(14, 56, 110, 48) + small(140, 58, 5, 70), '#d9dfe0'),
    at('rescue', `<path d="M8 40L70 6V26H240V54H70V74z" fill="#d8a62e"/>` + letters('RESCUE', 92, 32, 17, ink), paper),
    at('bay1', centred('01', 92, 44, 96, paper), '#b8562a'), at('bay2', centred('02', 92, 44, 96, paper), '#29485f'),
    at('keys', keys, '#2a2e32'), at('dials', dials, '#33383d'),
    at('arrow', `<path d="M16 60L84 14V40H224V80H84V106z" fill="#2d7a55"/>`, paper),
    sign('module', 'HALCYON', 'CREW MODULES', '#3a4249'), sign('airlock', 'AIRLOCK', 'SUIT UP BEFORE CYCLING', '#8a3a22'), sign('garden', 'GREENHOUSE', 'KEEP DOORS CLOSED', '#2f5f45'),
    sign('bayName', 'CARGO BAY', 'MIND THE CRANE', '#7a5a1c'), sign('medbay', 'MEDBAY', 'QUIET PLEASE'), sign('hub', 'COMMAND', 'CREW ONLY', '#3a4249'),
  ].join('');
  // Worn a little, so labels do not look printed yesterday.
  const { dirt, marks } = await wear(8, 300);
  const { data } = await sharp(svg(N, N, body)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < N * N; i++) {
    const t = 1 - smooth(0.5, 0.85, dirt[i]!) * 0.2;
    for (let a = 0; a < 3; a++) data[i * 3 + a] = Math.round(mix(data[i * 3 + a]!, 170, marks[i]! * 0.4) * t);
  }
  await sharp(data, { raw: { width: N, height: N, channels: 3 } }).png().toFile(path);
  return path;
}

export const SCREENS = {
  orbit: [0, 0, 512, 320], power: [512, 0, 512, 320], air: [0, 320, 512, 320], camera: [512, 320, 512, 320],
  text: [0, 640, 340, 212], vitals: [340, 640, 340, 212], radar: [680, 640, 344, 212],
  lights: [0, 852, 512, 172], server: [512, 852, 512, 172],
} as const;
export type Screen = keyof typeof SCREENS;

/** The sheet of glowing displays. */
export async function screenSheet(): Promise<string> {
  const path = join(STATION_CACHE, `screens-${RECIPE}-${here}.png`);
  if (existsSync(path)) return path;
  mkdirSync(STATION_CACHE, { recursive: true });
  const r = random(17), blue = '#5fb4dc', pale = '#cfe6ee', amber = '#e0a23c', green = '#58c08a', red = '#d5553c', dim = '#23475a';
  const at = (k: Screen, body: string, back = '#04121b') => {
    const [x, y, w, h] = SCREENS[k];
    return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${back}"/>${body}</svg>`;
  };
  const title = (t: string, w: number) => `<rect width="${w}" height="30" fill="#0d3346"/>` + letters(t, 12, 9, 13, pale, 0.13) + letters('14:07:32', w - 108, 9, 13, amber, 0.13);
  const graph = (x: number, y: number, w: number, h: number, c: string, rough = 0.5) => {
    let v = 0.5, d = '', grid = '';
    for (let k = 0; k <= 4; k++) grid += `<path d="M${x} ${y + (h * k) / 4}h${w}" stroke="${dim}" stroke-width="1"/>`;
    for (let k = 0; k <= 40; k++) { v = clamp(v + (r() - 0.5) * rough, 0.06, 0.94); d += `${k ? 'L' : 'M'}${(x + (w * k) / 40).toFixed(1)} ${(y + h * v).toFixed(1)}`; }
    return `${grid}<path d="${d}" fill="none" stroke="${c}" stroke-width="2.5"/><path d="${d}L${x + w} ${y + h}L${x} ${y + h}z" fill="${c}" opacity="0.14"/>`;
  };
  const rows = (x: number, y: number, w: number, n: number, step: number) => Array.from({ length: n }, (_, i) => {
    const word = ['PUMP', 'VALVE', 'CELL', 'LOOP', 'FAN', 'TANK', 'BUS', 'GYRO'][i % 8]!;
    return letters(`${word} ${1 + Math.floor(r() * 9)}`, x, y + i * step, 11, blue, 0.12) + letters(`${Math.floor(r() * 90) + 10}.${Math.floor(r() * 10)}`, x + w - 56, y + i * step, 11, r() < 0.15 ? amber : pale, 0.12);
  }).join('');
  let track = '';
  for (const [k, o] of [[0, 1], [1, 0.55], [2, 0.3]] as const) {
    let d = '';
    for (let x = 0; x <= 488; x += 8) d += `${x ? 'L' : 'M'}${x + 12} ${(172 + Math.sin((x / 488) * Math.PI * 2 + k * 0.7) * 92).toFixed(1)}`;
    track += `<path d="${d}" fill="none" stroke="${amber}" stroke-width="2.5" opacity="${o}"/>`;
  }
  let land = '';
  for (let i = 0; i < 26; i++) land += `<ellipse cx="${20 + r() * 470}" cy="${70 + r() * 210}" rx="${12 + r() * 44}" ry="${8 + r() * 22}" fill="#17506a"/>`;
  let bulbs = '', slots = '';
  for (let y = 0; y < 6; y++) for (let x = 0; x < 18; x++) if (r() < 0.55) bulbs += rr(12 + x * 28, 12 + y * 27, 14, 8, 2, [green, green, amber, blue, pale, red][Math.floor(r() * 6)]!);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 32; x++) if (r() < 0.45) slots += `<rect x="${10 + x * 15.5}" y="${8 + y * 13.4}" width="6" height="4" fill="${r() < 0.75 ? green : r() < 0.6 ? blue : amber}"/>`;
  const gauge = (cx: number, cy: number, t: number, c: string, label: string) => {
    const a = -2.2 + 4.4 * t, p = (q: number, R: number) => `${(cx + Math.sin(q) * R).toFixed(1)} ${(cy - Math.cos(q) * R).toFixed(1)}`;
    return `<path d="M${p(-2.2, 46)}A46 46 0 1 1 ${p(2.2, 46)}" fill="none" stroke="${dim}" stroke-width="10"/><path d="M${p(-2.2, 46)}A46 46 0 ${a > 0.94 ? 1 : 0} 1 ${p(a, 46)}" fill="none" stroke="${c}" stroke-width="10"/>` + centred(String(Math.round(t * 100)), cx, cy - 12, 24, pale, 0.13) + centred(label, cx, cy + 46, 12, blue, 0.13);
  };
  const beat = (y: number, c: string) => { let d = `M10 ${y}`; for (let k = 0; k < 4; k++) d += `h22l5 -8l5 8h8l5 10l7 -52l8 62l5 -20h${-65 + 62}`; return `<path d="${d}" fill="none" stroke="${c}" stroke-width="2.5"/>`; };
  const body = [
    at('orbit', land + title('GROUND TRACK', 512) + track + dot(256, 172, 7, pale) + `<circle cx="256" cy="172" r="26" fill="none" stroke="${pale}" stroke-width="1.5"/>`, '#07222f'),
    at('power', title('POWER', 512) + graph(16, 46, 300, 120, amber) + graph(16, 184, 300, 120, blue) + rows(336, 50, 160, 11, 23)),
    at('air', title('LIFE SUPPORT', 512) + gauge(80, 112, 0.94, green, 'O2') + gauge(216, 112, 0.41, amber, 'CO2') + gauge(352, 112, 0.72, blue, 'WATER') + gauge(456, 250, 0.58, green, 'TEMP') + graph(16, 200, 360, 104, green, 0.3)),
    at('camera', `<rect width="512" height="320" fill="#0a1216"/><path d="M0 250Q256 130 512 230V320H0z" fill="#2f6f92"/><path d="M0 262Q256 142 512 242V320H0z" fill="#87aebd" opacity="0.5"/>` + rr(70, 90, 210, 70, 8, '#9aa3a6') + rr(86, 102, 178, 46, 5, '#6d777b') + `<path d="M280 124h170v-46h-90v92h90z" fill="#33507a"/>` + letters('CAM 04 AFT TRUSS', 16, 16, 13, pale, 0.13) + dot(490, 22, 7, red)),
    at('text', title('LOG', 340) + Array.from({ length: 11 }, (_, i) => `<rect x="12" y="${42 + i * 15}" width="${60 + r() * 240}" height="5" fill="${r() < 0.2 ? amber : blue}" opacity="0.8"/>`).join('')),
    at('vitals', title('VITALS', 340) + beat(84, green) + beat(150, amber) + letters('72', 288, 62, 22, green, 0.13) + letters('98', 288, 132, 22, amber, 0.13) + rows(12, 188, 310, 1, 20)),
    at('radar', [90, 62, 34].map((q) => `<circle cx="172" cy="108" r="${q}" fill="none" stroke="#1f6a50" stroke-width="2"/>`).join('') + `<path d="M172 108L238 44A92 92 0 0 0 172 16z" fill="${green}" opacity="0.3"/><path d="M172 14v188M78 108h188" stroke="#1f6a50"/>` + dot(206, 66, 5, green) + dot(132, 132, 4, green) + letters('DOCK 1.4', 10, 10, 11, pale, 0.12), '#03140e'),
    at('lights', bulbs, '#0b0d0f'), at('server', slots, '#070809'),
  ].join('');
  await sharp(svg(N, N, body)).removeAlpha().png().toFile(path);
  return path;
}

/**
 * The planet below, as a map to wrap round a ball: seas, dry land, ice and
 * swirling cloud, already lit from one side. `sun` points at the sun in the
 * ball's own directions.
 */
export async function planetMap(sun: [number, number, number]): Promise<string> {
  const key = createHash('sha256').update(JSON.stringify(sun)).digest('hex').slice(0, 6);
  const path = join(STATION_CACHE, `planet-${RECIPE}-${here}-${key}.png`);
  if (existsSync(path)) return path;
  mkdirSync(STATION_CACHE, { recursive: true });
  const w = 2048, h = 1024;
  // Noise in space rather than on the map, so nothing pinches at the poles.
  const noise = (x: number, y: number, z: number, seed: number): number => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), tx = ease(x - xi), ty = ease(y - yi), tz = ease(z - zi);
    const at = (a: number, b: number, c: number) => hash(xi + a + (zi + c) * 157, yi + b, seed);
    return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), tx), mix(at(0, 1, 0), at(1, 1, 0), tx), ty), mix(mix(at(0, 0, 1), at(1, 0, 1), tx), mix(at(0, 1, 1), at(1, 1, 1), tx), ty), tz);
  };
  const fbm = (x: number, y: number, z: number, seed: number, o: number) => {
    let s = 0, a = 0.5, n = 0;
    for (let k = 0; k < o; k++, a *= 0.52) { s += a * noise(x, y, z, seed + k); n += a; x *= 2.03; y *= 2.03; z *= 2.03; }
    return s / n;
  };
  const len = Math.hypot(...sun), out = Buffer.alloc(w * h * 3);
  for (let j = 0; j < h; j++) {
    const lat = Math.PI * (0.5 - (j + 0.5) / h);
    for (let i = 0; i < w; i++) {
      // The same way round as three.js wraps a sphere.
      const lon = ((i + 0.5) / w) * Math.PI * 2, x = -Math.cos(lon) * Math.cos(lat), y = Math.sin(lat), z = Math.sin(lon) * Math.cos(lat);
      const bend = fbm(x * 2 + 9, y * 2, z * 2, 3, 4) - 0.5;
      const land = fbm(x * 1.9 + bend + 20, y * 1.9 + bend + 20, z * 1.9 + 20, 11, 8), dry = fbm(x * 3 + 40, y * 3 + 40, z * 3 + 40, 29, 5);
      const shore = smooth(0.515, 0.53, land), deep = smooth(0.38, 0.52, land);
      let c: RGB = [mix(0.006, 0.02, deep), mix(0.03, 0.1, deep), mix(0.1, 0.2, deep)];
      const green: RGB = [0.05, 0.085, 0.03], sand: RGB = [0.3, 0.2, 0.11], high = smooth(0.58, 0.72, land);
      for (let a = 0; a < 3; a++) c[a] = mix(c[a]!, mix(mix(green[a]!, sand[a]!, smooth(0.42, 0.58, dry)), 0.32, high * 0.5), shore);
      const ice = smooth(0.8, 0.9, Math.abs(y) + (dry - 0.5) * 0.25);
      c = c.map((v) => mix(v, 0.72, ice)) as RGB;
      const s1 = fbm(x * 2.2 + bend * 2.4 + 60, y * 4.4 + bend * 1.4 + 60, z * 2.2 + bend * 2 + 60, 41, 8), s2 = fbm(x * 9 + bend * 6 + 80, y * 12 + 80, z * 9 + 80, 53, 5);
      const cloud = clamp(smooth(0.47, 0.68, s1) * (0.55 + 0.7 * s2) + smooth(0.6, 0.75, s2) * 0.25);
      c = c.map((v) => mix(v, 0.82, cloud)) as RGB;
      const day = (x * sun[0] + y * sun[1] + z * sun[2]) / len, lit = smooth(-0.1, 0.35, day) * (0.25 + 0.75 * clamp(day)) + 0.002, dusk = smooth(-0.12, 0.05, day) * (1 - smooth(0.05, 0.3, day));
      const glow = 0.045 * smooth(-0.1, 0.4, day);
      const rgb = [c[0] * lit * (1 + dusk * 0.8) + glow * 0.35, c[1] * lit + glow * 0.7, c[2] * lit * (1 - dusk * 0.4) + glow * 1.3];
      for (let a = 0; a < 3; a++) out[(j * w + i) * 3 + a] = Math.round(clamp(rgb[a]!) ** (1 / 2.2) * 255);
    }
  }
  await sharp(out, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path);
  return path;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  // `npx tsx tools/realistic/spacestation_textures.ts` draws everything and says where.
  for (const [name, make] of Object.entries(TEXTURES)) console.log(name, (await make()).color);
  console.log(await decalSheet());
  console.log(await screenSheet());
  console.log(await planetMap([0.6, 0.5, 0.7]));
}
