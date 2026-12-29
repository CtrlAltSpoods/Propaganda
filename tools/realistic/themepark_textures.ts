/**
 * The theme park's pictures that no scan has as it is: the same rusty scan in
 * the colours of the rides, leaf cut-outs put back into plants, ragged edges
 * for grass and leaves, painted signs, and the sky. All of it is made from
 * CC0 scans and shapes drawn here; the lettering is drawn stroke by stroke, so
 * that the bake needs no font and comes out the same everywhere.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CACHE } from './fetch.ts';
import type { V3 } from './kit.ts';
import { clamp01, noise, smooth } from './park_mesh.ts';

const DIR = join(CACHE, 'themepark');

/** Makes a file once for each recipe and source. */
async function once(name: string, recipe: unknown, make: () => Promise<Buffer>): Promise<Buffer> {
  const path = join(DIR, `${name}-${createHash('sha256').update(JSON.stringify(recipe)).digest('hex').slice(0, 10)}`);
  if (!existsSync(path)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, await make());
  }
  return readFileSync(path);
}

interface Pixels { data: Buffer; w: number; h: number; n: number }

async function pixels(path: string | Buffer, side = 1024): Promise<Pixels> {
  const { data, info } = await sharp(path).resize(side, side, { fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, n: info.channels };
}

const png = (data: Buffer, width: number, height: number, channels: 3 | 4) => sharp(data, { raw: { width, height, channels } }).png().toBuffer();

/**
 * Repaints a scan. `paint` says how much of a pixel is paint, 0 to 1, from its
 * red, green and blue; that share takes the new colour (0 to 255) and keeps
 * its light and dark, and the rest, rust or bare wood, is multiplied by `bare`.
 */
export function repaint(path: string, colour: V3, paint: (r: number, g: number, b: number) => number, recipe: string, contrast = 1, bare: V3 = [1, 1, 1]): Promise<Buffer> {
  return once('paint', [path.split(/[\\/]/).slice(-2), colour, recipe, contrast, bare, 3], async () => {
    const p = await pixels(path), out = Buffer.alloc(p.w * p.h * 3);
    let sum = 0, weight = 0;
    const share = new Float32Array(p.w * p.h);
    for (let i = 0; i < share.length; i++) {
      const [r, g, b] = [p.data[i * p.n]!, p.data[i * p.n + 1]!, p.data[i * p.n + 2]!];
      const w = (share[i] = clamp01(paint(r, g, b)));
      sum += w * (0.3 * r + 0.59 * g + 0.11 * b);
      weight += w;
    }
    const mean = sum / Math.max(1, weight);
    for (let i = 0; i < share.length; i++) {
      const src = [p.data[i * p.n]!, p.data[i * p.n + 1]!, p.data[i * p.n + 2]!];
      const light = ((0.3 * src[0]! + 0.59 * src[1]! + 0.11 * src[2]!) / mean) ** contrast;
      for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.min(255, share[i]! * colour[k]! * light + (1 - share[i]!) * src[k]! * bare[k]!);
    }
    return png(out, p.w, p.h, 3);
  });
}

/** A picture and its separate cut-out as one, at most `side` pixels. */
export function cutOut(colour: Buffer, alpha: string, side: number): Promise<Buffer> {
  const mark = createHash('sha256').update(colour).digest('hex').slice(0, 12);
  return once('leaf', [mark, alpha.split(/[\\/]/).slice(-2), side, 1], async () => {
    const mask = sharp(alpha).resize(side, side, { fit: 'fill' }).greyscale().raw();
    const rgb = await sharp(colour).resize(side, side, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const a = await mask.toBuffer({ resolveWithObject: true });
    const out = Buffer.alloc(side * side * 4);
    // The background's colour would shine through at leaf edges, so it becomes the leaves' own.
    const mean = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < side * side; i++) {
      if (a.data[i * a.info.channels]! < 200) continue;
      n++;
      for (let k = 0; k < 3; k++) mean[k]! += rgb[i * 3 + k]!;
    }
    for (let i = 0; i < side * side; i++) {
      const w = a.data[i * a.info.channels]! / 255;
      for (let k = 0; k < 3; k++) out[i * 4 + k] = w * rgb[i * 3 + k]! + (1 - w) * (mean[k]! / Math.max(1, n));
      out[i * 4 + 3] = w * 255;
    }
    return png(out, side, side, 4);
  });
}

/** A ground scan whose see-through part is noise, so that a painted edge breaks up into tufts and leaves. */
export function ragged(path: string, kind: string, tint: V3 = [1, 1, 1], fine = 1): Promise<Buffer> {
  return once('ragged', [path.split(/[\\/]/).slice(-2), kind, tint, fine, 3], async () => {
    const p = await pixels(path), out = Buffer.alloc(p.w * p.h * 4);
    let mean = 0;
    for (let i = 0; i < p.w * p.h; i++) mean += (p.data[i * p.n]! + p.data[i * p.n + 1]! + p.data[i * p.n + 2]!) / 3 / (p.w * p.h);
    // Noise that meets itself at the picture's edges.
    const wrap = (x: number, y: number, f: number) => {
      const u = (x / p.w) * f, v = (y / p.h) * f, a = smooth(0.7, 1, x / p.w), b = smooth(0.7, 1, y / p.h);
      const at = (s: number, t: number) => noise(u - s * f + 40, v - t * f + 40, f);
      return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
    };
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x, light = (p.data[i * p.n]! + p.data[i * p.n + 1]! + p.data[i * p.n + 2]!) / 3 / mean;
        const n = 0.4 * wrap(x, y, 10 * fine) + 0.3 * wrap(x, y, 28 * fine) + 0.3 * clamp01(light * 0.5);
        for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, p.data[i * p.n + k]! * tint[k]!);
        out[i * 4 + 3] = 255 * clamp01(0.5 + (n - 0.5) * 1.5);
      }
    }
    return png(out, p.w, p.h, 4);
  });
}

// ------------------------------------------------------------- lettering

type Stroke = [number, number][];

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Stroke => {
  const n = Math.max(3, Math.ceil(Math.abs(a1 - a0) / 18));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
};

/** Letters four wide and six high, y down, as pen strokes. */
const GLYPHS: Record<string, { w: number; s: Stroke[] }> = {
  A: { w: 4, s: [[[0, 6], [2, 0], [4, 6]], [[0.8, 3.9], [3.2, 3.9]]] },
  B: { w: 3.7, s: [[[0, 0], [0, 6], ...arc(2.2, 4.4, 1.5, 1.6, 90, -90), [0, 2.8], ...arc(2, 1.4, 1.4, 1.4, 90, -90), [0, 0]]] },
  C: { w: 4, s: [arc(2.2, 3, 2.2, 3, -45, -315)] },
  D: { w: 4, s: [[[0, 0], [0, 6], [1.5, 6], ...arc(1.6, 3, 2.4, 3, 90, -90), [0, 0]]] },
  E: { w: 3.4, s: [[[3.4, 0], [0, 0], [0, 6], [3.4, 6]], [[0, 2.9], [2.8, 2.9]]] },
  F: { w: 3.4, s: [[[3.4, 0], [0, 0], [0, 6]], [[0, 2.9], [2.7, 2.9]]] },
  G: { w: 4, s: [[...arc(2.2, 3, 2.2, 3, -45, -345), [4.2, 3.4], [2.5, 3.4]]] },
  H: { w: 4, s: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]] },
  I: { w: 0.4, s: [[[0.2, 0], [0.2, 6]]] },
  J: { w: 3.2, s: [[[3.2, 0], ...arc(1.6, 4.4, 1.6, 1.6, 0, 180)]] },
  K: { w: 3.8, s: [[[0, 0], [0, 6]], [[3.7, 0], [0, 3.6]], [[1.4, 2.4], [3.8, 6]]] },
  L: { w: 3.3, s: [[[0, 0], [0, 6], [3.3, 6]]] },
  M: { w: 4.8, s: [[[0, 6], [0, 0], [2.4, 3.8], [4.8, 0], [4.8, 6]]] },
  N: { w: 4, s: [[[0, 6], [0, 0], [4, 6], [4, 0]]] },
  O: { w: 4.4, s: [arc(2.2, 3, 2.2, 3, -90, 270)] },
  P: { w: 3.6, s: [[[0, 6], [0, 0], ...arc(1.9, 1.7, 1.7, 1.7, -90, 90), [0, 3.4]]] },
  Q: { w: 4.4, s: [arc(2.2, 3, 2.2, 3, -90, 270), [[2.8, 4.3], [4.4, 6.3]]] },
  R: { w: 3.8, s: [[[0, 6], [0, 0], ...arc(1.9, 1.7, 1.7, 1.7, -90, 90), [0, 3.4]], [[1.8, 3.4], [3.8, 6]]] },
  S: { w: 3.8, s: [[...arc(1.9, 1.5, 1.8, 1.5, -30, -270), ...arc(1.9, 4.5, 1.9, 1.5, -90, 150)]] },
  T: { w: 4, s: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]] },
  U: { w: 4, s: [[[0, 0], ...arc(2, 4, 2, 2, 180, 0), [4, 0]]] },
  V: { w: 4, s: [[[0, 0], [2, 6], [4, 0]]] },
  W: { w: 5.4, s: [[[0, 0], [1.3, 6], [2.7, 1.4], [4.1, 6], [5.4, 0]]] },
  X: { w: 3.8, s: [[[0, 0], [3.8, 6]], [[3.8, 0], [0, 6]]] },
  Y: { w: 4, s: [[[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]] },
  Z: { w: 3.8, s: [[[0, 0], [3.8, 0], [0, 6], [3.8, 6]]] },
  '&': { w: 4.2, s: [[[4.2, 6], [0.9, 1.8], ...arc(1.9, 1.2, 1, 1.2, 160, 380), [0.7, 3.4], ...arc(1.7, 4.6, 1.6, 1.4, 215, 60), [4, 3.4]]] },
  '!': { w: 0.4, s: [[[0.2, 0], [0.2, 4]], [[0.2, 5.8], [0.2, 6]]] },
  '1': { w: 1.4, s: [[[0, 1.2], [1.2, 0], [1.2, 6]]] },
  '3': { w: 3.4, s: [[...arc(1.7, 1.4, 1.6, 1.4, -150, 90), ...arc(1.7, 4.4, 1.7, 1.6, -90, 150)]] },
  ' ': { w: 1.6, s: [] },
};

/** The strokes of a word set `height` high from the left, y down, and its width. */
export function letters(text: string, height: number, gap = 1.3): { width: number; strokes: Stroke[]; each: { x: number; w: number; strokes: Stroke[] }[] } {
  const k = height / 6, each: { x: number; w: number; strokes: Stroke[] }[] = [];
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`No letter ${ch}`);
    each.push({ x: x * k, w: g.w * k, strokes: g.s.map((s) => s.map(([a, b]) => [(a + x) * k, b * k] as [number, number])) });
    x += g.w + gap;
  }
  return { width: (x - gap) * k, strokes: each.flatMap((e) => e.strokes), each };
}

const svgStrokes = (strokes: Stroke[], dx: number, dy: number) => strokes.map((s) => `M${s.map(([x, y]) => `${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}`).join('L')}`).join('');

export interface Sign { text: string; back: string; ink: string; edge: string; shape?: 'sun' | 'plain' | 'stripes' | 'notice'; sub?: string }

/** Where a sign sits in the shared picture: left, top, right, bottom, 0 to 1. */
export type Spot = [number, number, number, number];

/** Paints every sign into one picture, 2 across, over a scan of worn wood that shows through where paint has gone. */
export async function signs(list: readonly Sign[], wood: string): Promise<{ image: Buffer; spots: Spot[]; aspect: number }> {
  const W = 1024, cols = 2, w = W / cols, rows = 8, h = W / rows;
  if (list.length > cols * rows) throw new Error('Too many signs');
  const cells = list.map((s, i) => {
    const x = (i % cols) * w, y = Math.floor(i / cols) * h, out: string[] = [`<svg x="${x}" y="${y}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${s.back}"/>`];
    if (s.shape === 'sun') for (let k = 0; k < 24; k += 2) {
      const a = (k / 24) * Math.PI * 2, b = ((k + 1) / 24) * Math.PI * 2, R = 400;
      out.push(`<path d="M${w / 2} ${h / 2}L${w / 2 + Math.cos(a) * R} ${h / 2 + Math.sin(a) * R}L${w / 2 + Math.cos(b) * R} ${h / 2 + Math.sin(b) * R}Z" fill="${s.edge}" opacity="0.35"/>`);
    }
    if (s.shape === 'stripes') for (let k = 0; k < 16; k += 2) out.push(`<rect x="${(k * w) / 16}" width="${w / 16}" height="${h}" fill="${s.edge}" opacity="0.5"/>`);
    if (s.shape !== 'notice') out.push(`<rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="14" fill="none" stroke="${s.edge}" stroke-width="5"/>`);
    let size = s.sub ? h * 0.42 : h * 0.5;
    let word = letters(s.text, size);
    if (word.width > w - 70) word = letters(s.text, (size *= (w - 70) / word.width));
    const dx = (w - word.width) / 2, dy = s.sub ? h * 0.2 : (h - size) / 2, pen = size * (s.shape === 'notice' ? 0.16 : 0.2);
    if (s.shape !== 'notice') out.push(`<path d="${svgStrokes(word.strokes, dx + 4, dy + 4)}" fill="none" stroke="${s.edge}" stroke-width="${pen * 1.25}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${svgStrokes(word.strokes, dx, dy)}" fill="none" stroke="${s.ink}" stroke-width="${pen}" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (s.sub) {
      let small = h * 0.14, sub = letters(s.sub, small);
      if (sub.width > w - 60) sub = letters(s.sub, (small *= (w - 60) / sub.width));
      out.push(`<path d="${svgStrokes(sub.strokes, (w - sub.width) / 2, h * 0.74)}" fill="none" stroke="${s.ink}" stroke-width="${small * 0.17}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    return `${out.join('')}</svg>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">${cells.join('')}</svg>`;
  const image = await once('signs', [svg, wood.split(/[\\/]/).slice(-2), 4], async () => {
    const paint = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
    const under = await sharp(wood).resize(W, W).removeAlpha().raw().toBuffer(), out = Buffer.alloc(W * W * 3);
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3, grain = (under[i]! + under[i + 1]! + under[i + 2]!) / 3 / 110;
        // Paint flakes off in patches, first where the wood is darkest, and runs with rust and rain.
        const patch = 0.5 * noise(x / 46, y / 30, 5) + 0.3 * noise(x / 13, y / 9, 9) + 0.2 * noise(x / 4, y / 4, 2);
        const gone = smooth(0.6, 0.68, patch + (0.9 - grain) * 0.12);
        const run = 0.72 + 0.34 * noise(x / 9, y / 90, 7), fade = 0.8;
        for (let k = 0; k < 3; k++) {
          const c = (paint[i + k]! * fade + 128 * (1 - fade) * 0.9) * run * (0.65 + 0.35 * Math.min(1.3, grain));
          out[i + k] = Math.min(255, c * (1 - gone) + under[i + k]! * 0.75 * gone);
        }
      }
    }
    return png(out, W, W, 3);
  });
  return { image, aspect: w / h, spots: list.map((_, i) => [(i % cols) / cols, Math.floor(i / cols) / rows, ((i % cols) + 1) / cols, (Math.floor(i / cols) + 1) / rows]) };
}

// ------------------------------------------------------------------- sky

/**
 * The sky as an ordinary picture, from a high dynamic range panorama. The
 * brightest part, where the sun is behind the cloud, is moved to the middle.
 * Below the horizon it fades to the colour of the mist.
 */
export async function sky(path: string, mist: V3, gain: number, contrast: number, grey: number): Promise<Buffer> {
  return once('sky', [path.split(/[\\/]/).slice(-1), mist, gain, contrast, grey, 7], async () => {
    const raw = readFileSync(path);
    const hdr = new HDRLoader().setDataType(FloatType).parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer) as unknown as { data: Float32Array; width: number; height: number };
    const { width: w, height: h, data } = hdr, n = data.length / (w * h);
    const light = (x: number, y: number) => { const i = (y * w + x) * n; return 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!; };
    // The brightest column of the upper sky, over a wide window.
    const column = Array.from({ length: w }, (_, x) => { let s = 0; for (let y = 0; y < h / 2; y++) s += light(x, y); return s; });
    let best = 0, sun = 0;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let d = -40; d <= 40; d++) s += column[(x + d + w) % w]!;
      if (s > best) { best = s; sun = x; }
    }
    let mean = 0;
    for (let y = 0; y < h / 2; y++) for (let x = 0; x < w; x++) mean += light(x, y) / (w * (h / 2));
    const out = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      const up = 90 - ((y + 0.5) / h) * 180;
      const haze = smooth(24, 1, up);
      for (let x = 0; x < w; x++) {
        const i = (y * w + ((x + sun + w / 2) % w)) * n, o = (y * w + x) * 3, own = 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!;
        for (let k = 0; k < 3; k++) {
          const v = 1 - Math.exp(-(((data[i + k]! * (1 - grey) + own * grey) / mean) ** contrast) * gain);
          out[o + k] = 255 * (v * (1 - haze) + (mist[k]! / 255) * haze);
        }
      }
    }
    return png(out, w, h, 3);
  });
}
