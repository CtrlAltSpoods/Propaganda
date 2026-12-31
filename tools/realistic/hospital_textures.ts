/**
 * The hospital's pictures that no scan has: chipped enamel, dull steel and
 * stained cloth for its furniture, water marks for its walls, the signs, and
 * the films on the light boxes. All of it is drawn here from fixed numbers, so
 * the same script gives the same pictures on any computer. They land in the
 * asset cache, never in git.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { CACHE, type TextureSet } from './fetch.ts';
import { SIGNS } from './hospital_shell.ts';
import { letters, random } from './spacestation_textures.ts';

export const HOSPITAL_CACHE = join(CACHE, 'hospital');
type RGB = [number, number, number];
const N = 1024;
const here = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).update(SIGNS.join()).digest('hex').slice(0, 10);

const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Cloudy noise from 0 to 1 that meets itself at the picture's edges. `fx` and `fy` are how many blobs fit. */
function clouds(seed: number, fx: number, fy: number, octaves: number): Float32Array {
  const out = new Float32Array(N * N);
  let total = 0;
  for (let o = 0, amp = 0.5; o < octaves; o++, amp *= 0.5) {
    const nx = fx << o, ny = fy << o;
    total += amp;
    for (let y = 0; y < N; y++) {
      const v = (y / N) * ny, y0 = Math.floor(v), ty = smooth(0, 1, v - y0), y1 = (y0 + 1) % ny;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * nx, x0 = Math.floor(u), tx = smooth(0, 1, u - x0), x1 = (x0 + 1) % nx;
        out[y * N + x]! += amp * mix(mix(hash(x0, y0, seed + o), hash(x1, y0, seed + o), tx), mix(hash(x0, y1, seed + o), hash(x1, y1, seed + o), tx), ty);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= total;
  return out;
}

interface Pixels { height: Float32Array; colour: (i: number, x: number, y: number) => RGB; rough: (i: number) => number; metal: (i: number) => number }

/** Colour, normal and roughness pictures from a height map in millimetres. */
async function save(name: string, metres: number, make: () => Pixels): Promise<TextureSet> {
  const path = (slot: string) => join(HOSPITAL_CACHE, `${name}-${here}_${slot}.jpg`);
  const set = { color: path('color'), normal: path('normal'), arm: path('arm') };
  if (Object.values(set).every((p) => existsSync(p))) return set;
  mkdirSync(HOSPITAL_CACHE, { recursive: true });
  const p = make(), mm = (metres * 1000) / N, color = Buffer.alloc(N * N * 3), normal = Buffer.alloc(N * N * 3), arm = Buffer.alloc(N * N * 3);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, at = (dx: number, dy: number) => p.height[((y + dy + N) % N) * N + ((x + dx + N) % N)]!;
      const nx = -(at(1, 0) - at(-1, 0)) / (2 * mm), ny = (at(0, 1) - at(0, -1)) / (2 * mm), len = Math.hypot(nx, ny, 1);
      normal.set([nx / len, ny / len, 1 / len].map((v) => Math.round(v * 127.5 + 127.5)), i * 3);
      color.set(p.colour(i, x, y).map((v) => Math.round(clamp(v) * 255)), i * 3);
      arm.set([255, Math.round(clamp(p.rough(i), 0.04) * 255), Math.round(clamp(p.metal(i)) * 255)], i * 3);
    }
  }
  const write = (data: Buffer, to: string) => sharp(data, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toFile(to);
  await Promise.all([write(color, set.color), write(normal, set.normal), write(arm, set.arm)]);
  return set;
}

/** White paint over steel, chipped at places down to the rust, which has run. One repeat is a metre. */
const enamel = () => save('enamel', 1, () => {
  const big = clouds(3, 5, 5, 6), fine = clouds(9, 34, 34, 4), dirt = clouds(21, 3, 4, 5), runs = clouds(33, 60, 2, 3), grain = clouds(41, 128, 128, 2);
  const chip = Float32Array.from(big, (v, i) => smooth(0.655, 0.675, v * 0.72 + fine[i]! * 0.28));
  // Rust runs down from every chip and fades.
  const run = new Float32Array(N * N);
  for (let x = 0; x < N; x++) {
    let r = 0;
    for (let y = 0; y < N * 2; y++) { const i = (y % N) * N + x; r = Math.max(r * 0.985, chip[i]!); run[i] = r; }
  }
  return {
    height: Float32Array.from(chip, (c, i) => -c * 0.35 + (grain[i]! - 0.5) * 0.04 + (fine[i]! - 0.5) * 0.06 * c),
    colour: (i) => {
      const c = chip[i]!, d = smooth(0.42, 0.8, dirt[i]!) * 0.3 + 0.03, stain = run[i]! * smooth(0.35, 0.7, runs[i]!) * 0.55;
      const paint: RGB = [0.9 - d * 0.35 - stain * 0.18, 0.89 - d * 0.42 - stain * 0.42, 0.85 - d * 0.55 - stain * 0.62], k = 0.5 + fine[i]! * 0.7;
      return [mix(paint[0], 0.36 * k, c), mix(paint[1], 0.2 * k, c), mix(paint[2], 0.12 * k, c)];
    },
    rough: (i) => mix(0.42 + dirt[i]! * 0.3, 0.92, chip[i]!),
    metal: () => 0,
  };
});

/** Stainless steel after years without a polish. One repeat is a metre. */
const steel = () => save('steel', 1, () => {
  const lines = clouds(5, 2, 256, 2), dirt = clouds(14, 5, 5, 6), spots = clouds(27, 26, 26, 4);
  const mark = (i: number) => smooth(0.5, 0.8, dirt[i]!), pit = (i: number) => smooth(0.68, 0.74, spots[i]!);
  return {
    height: Float32Array.from(lines, (v, i) => v * 0.02 - pit(i) * 0.05),
    colour: (i) => { const v = 0.7 + (lines[i]! - 0.5) * 0.1 - mark(i) * 0.16, r = pit(i) * 0.7; return [mix(v, 0.34, r), mix(v * 1.0, 0.22, r), mix(v * 0.98, 0.14, r)]; },
    rough: (i) => 0.34 + mark(i) * 0.34 + (lines[i]! - 0.5) * 0.12 + pit(i) * 0.3,
    metal: (i) => 1 - pit(i) * 0.8 - mark(i) * 0.15,
  };
});

/** Woven cotton that has been damp. One repeat is half a metre. */
const cloth = () => save('cloth', 0.5, () => {
  const damp = clouds(6, 3, 3, 5), fold = clouds(17, 4, 6, 3), fuzz = clouds(23, 200, 200, 1);
  const thread = (x: number, y: number) => Math.sin((x / N) * Math.PI * 2 * 128) * Math.cos((y / N) * Math.PI * 2 * 128);
  return {
    height: Float32Array.from(damp, (_, i) => thread(i % N, Math.floor(i / N)) * 0.07 + fold[i]! * 7),
    colour: (i, x, y) => {
      // A tide mark forms where the damp ended.
      const edge = Math.exp(-(((damp[i]! - 0.56) / 0.018) ** 2)) * 0.22, wet = smooth(0.53, 0.6, damp[i]!) * 0.16, v = 0.86 + thread(x, y) * 0.04 + (fuzz[i]! - 0.5) * 0.06;
      return [v - edge * 0.5 - wet * 0.5, v * 0.985 - edge * 0.8 - wet * 0.75, v * 0.94 - edge * 1.2 - wet * 1.1];
    },
    rough: () => 0.95,
    metal: () => 0,
  };
});

/** Rubber, vinyl and plastic: dusty, with fine cracks. One repeat is half a metre. */
const vinyl = () => save('vinyl', 0.5, () => {
  const dust = clouds(8, 4, 4, 5), a = clouds(19, 14, 14, 3), grain = clouds(29, 160, 160, 1);
  const crack = (i: number) => smooth(0.012, 0.003, Math.abs(a[i]! - 0.5)) * smooth(0.5, 0.7, dust[i]!);
  return {
    height: Float32Array.from(dust, (_, i) => grain[i]! * 0.06 - crack(i) * 0.25),
    colour: (i) => { const v = 0.9 - crack(i) * 0.45 - smooth(0.4, 0.8, dust[i]!) * 0.12; return [v, v * 0.985, v * 0.95]; },
    rough: (i) => 0.45 + dust[i]! * 0.35,
    metal: () => 0,
  };
});

export const DRAWN = { enamel, steel, cloth, vinyl };
export type Drawn = keyof typeof DRAWN;

async function sheet(name: string, make: () => Promise<Buffer> | Buffer, channels: 3 | 4): Promise<string> {
  const path = join(HOSPITAL_CACHE, `${name}-${here}.png`);
  if (!existsSync(path)) {
    mkdirSync(HOSPITAL_CACHE, { recursive: true });
    await sharp(await make(), { raw: { width: N, height: N, channels } }).png().toFile(path);
  }
  return path;
}

/** Four water marks that run down from the top edge, on nothing. */
export const leaks = () => sheet('leaks', () => {
  const wide = clouds(51, 8, 4, 5), thin = clouds(57, 48, 2, 4), tone = clouds(63, 12, 12, 5), out = Buffer.alloc(N * N * 4), H = N / 2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, u = (x % H) / H, v = (y % H) / H, side = smooth(0, 0.22, u) * smooth(1, 0.78, u);
      const reach = 0.25 + 0.85 * thin[i]! * side + (wide[i]! - 0.5) * 0.5, body = smooth(reach, reach - 0.45, v) * smooth(0.36, 0.62, thin[i]! * 0.6 + wide[i]! * 0.4);
      // The mark is darkest along its lower edge, where the dirt dried last.
      const rim = Math.exp(-(((v - reach + 0.12) / 0.05) ** 2)) * 0.4, k = tone[i]!;
      out.set([70 + k * 40, 56 + k * 34, 34 + k * 26, 255 * clamp((body * 0.62 + rim) * side * smooth(1, 0.86, v))].map(Math.round), i * 4);
    }
  }
  return out;
}, 4);

/** Four blotches of dirt and damp, on nothing. */
export const stains = () => sheet('stains', () => {
  const a = clouds(71, 8, 8, 6), b = clouds(77, 30, 30, 4), out = Buffer.alloc(N * N * 4), H = N / 2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, u = (x % H) / H - 0.5, v = (y % H) / H - 0.5, far = Math.hypot(u, v) * 2 + (a[i]! - 0.5) * 1.1, body = smooth(0.86, 0.45, far), rim = Math.exp(-(((far - 0.72) / 0.05) ** 2)) * 0.3;
      const k = b[i]!, edge = smooth(1, 0.86, Math.max(Math.abs(u), Math.abs(v)) * 2);
      out.set([38 + k * 34, 32 + k * 28, 22 + k * 22, 255 * clamp((body * (0.25 + k * 0.6) + rim) * edge)].map(Math.round), i * 4);
    }
  }
  return out;
}, 4);

/** The signs over the doors: two columns, eight rows, white on worn dark green. */
export const signs = () => sheet('signs', async () => {
  const W = N / 2, H = N / 8, size = 60;
  const body = SIGNS.map((text, i) => {
    const x = (i % 2) * W, y = Math.floor(i / 2) * H, wide = (text.length * 5.6 - 1.6) * (size / 6), s = Math.min(1, (W - 60) / wide), tall = size * s;
    return `<rect x="${x}" y="${y}" width="${W}" height="${H}" fill="${text === 'NO ENTRY' ? '#7c241c' : '#234038'}"/><rect x="${x + 8}" y="${y + 8}" width="${W - 16}" height="${H - 16}" fill="none" stroke="#d8d4c2" stroke-width="3"/>`
      + letters(text, x + (W - wide * s) / 2, y + (H - tall) / 2, tall, '#dedac8', 0.17);
  }).join('');
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">${body}</svg>`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const dirt = clouds(83, 6, 10, 6);
  for (let i = 0; i < N * N; i++) {
    const k = 1 - smooth(0.45, 0.8, dirt[i]!) * 0.55, chip = dirt[(i * 7) % (N * N)]! > 0.78 ? 0.6 : 1;
    for (let c = 0; c < 3; c++) data[i * 3 + c] = data[i * 3 + c]! * k * chip * (c === 2 ? 0.94 : 1);
  }
  return data;
}, 3);

/** Where each label is on its sheet, in pixels: left, top, width, height. */
export const LABELS = {
  chest: [0, 0, 400, 480], hand: [400, 0, 320, 480], knee: [720, 0, 304, 480],
  trace: [0, 480, 400, 260], dial: [400, 480, 260, 260], dials: [660, 480, 364, 260],
  form: [0, 740, 260, 284], chart: [260, 740, 260, 284], gas: [520, 740, 250, 130], drawer: [520, 870, 250, 154], eye: [770, 740, 254, 284],
} as const;
export type Label = keyof typeof LABELS;

/** Films, dials, papers and a reading chart for the eyes. */
export const labels = () => sheet('labels', async () => {
  const at = (k: Label, back: string, body: string) => { const [x, y, w, h] = LABELS[k]; return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${back}"/>${body}</svg>`; };
  const bone = '#c9dbe2', soft = '#3c5662', film = '#0b1419', ink = '#2b2b28', r = random(4);
  const blur = '<defs><filter id="b"><feGaussianBlur stdDeviation="3"/></filter><filter id="s"><feGaussianBlur stdDeviation="14"/></filter></defs>';
  let ribs = '';
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) ribs += `<path d="M200 ${70 + i * 32}C${200 + s * 70} ${40 + i * 32} ${200 + s * (120 + i * 4)} ${80 + i * 34} ${200 + s * (112 + i * 5)} ${130 + i * 33}" fill="none" stroke="${bone}" stroke-width="9" opacity="0.62"/>`;
  let spine = '';
  for (let i = 0; i < 15; i++) spine += `<rect x="184" y="${40 + i * 27}" width="32" height="21" rx="5" fill="${bone}" opacity="0.8"/>`;
  const chest = `${blur}<ellipse cx="200" cy="240" rx="180" ry="235" fill="${soft}" filter="url(#s)"/><ellipse cx="125" cy="215" rx="58" ry="140" fill="${film}" opacity="0.75" filter="url(#s)"/><ellipse cx="275" cy="215" rx="58" ry="140" fill="${film}" opacity="0.75" filter="url(#s)"/><g filter="url(#b)">${ribs}${spine}<path d="M200 60C140 40 90 45 40 75M200 60C260 40 310 45 360 75" fill="none" stroke="${bone}" stroke-width="13"/><path d="M215 200c60 10 80 90 60 130-30 20-70 10-90-10z" fill="${bone}" opacity="0.4"/></g>`;
  let fingers = '';
  for (const [x, y, a, l] of [[70, 250, -34, 0.72], [115, 185, -12, 1], [157, 170, -1, 1.1], [198, 182, 10, 1], [235, 212, 22, 0.8]] as const) {
    let d = '';
    for (const [k, h] of [[0, 74], [80, 50], [135, 34], [174, 24]] as const) d += `<path d="M-9 ${-k}Q-5 ${-k - h / 2} -8 ${-k - h}H8Q5 ${-k - h / 2} 9 ${-k}Z" fill="${bone}" opacity="0.85"/>`;
    fingers += `<g transform="translate(${x + 5} ${y + 90}) rotate(${a}) scale(${l * 0.92})"><rect x="-19" y="-215" width="38" height="235" rx="18" fill="${soft}" opacity="0.7"/>${d}</g>`;
  }
  const hand = `${blur}<g filter="url(#b)"><ellipse cx="160" cy="330" rx="86" ry="90" fill="${soft}"/><rect x="105" y="380" width="112" height="120" fill="${soft}"/>${fingers}${[[130, 372], [158, 366], [186, 374], [142, 394], [174, 396]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="${bone}" opacity="0.8"/>`).join('')}<path d="M118 410h34v80h-34zM166 412h26v78h-26z" fill="${bone}" opacity="0.8"/></g>`;
  const knee = `${blur}<g filter="url(#b)"><rect x="70" y="-10" width="165" height="500" rx="60" fill="${soft}"/><path d="M125 -5h55l6 160q34 20 22 58q-28 22-54 4q-28 18-56-4q-10-36 20-58z" fill="${bone}" opacity="0.85"/><path d="M96 236q56-16 114 0q8 36-26 60l-8 190h-44l-8-190q-34-22-28-60z" fill="${bone}" opacity="0.85"/><circle cx="152" cy="190" r="30" fill="#e9f2f5" opacity="0.5"/></g>`;
  let wave = 'M0 130';
  for (let x = 0; x < 400; x += 80) wave += `l24 0l6 -14l8 14l8 0l5 18l8 -110l9 132l6 -40l10 0l8 -16l${8 - 20 + 8} 16`;
  const grid = (w: number, h: number, c: string) => Array.from({ length: 14 }, (_, i) => `<path d="M${(i * w) / 13} 0V${h}M0 ${(i * h) / 13}H${w}" stroke="${c}" stroke-width="1"/>`).join('');
  const dial = (x: number, y: number, s: number, a: number) => `<circle cx="${x}" cy="${y}" r="${s}" fill="#dcd8c6" stroke="#2a2c2c" stroke-width="${s * 0.12}"/>${Array.from({ length: 11 }, (_, i) => { const t = (i * 27 - 225) * Math.PI / 180; return `<path d="M${x + Math.cos(t) * s * 0.66} ${y + Math.sin(t) * s * 0.66}L${x + Math.cos(t) * s * 0.84} ${y + Math.sin(t) * s * 0.84}" stroke="${ink}" stroke-width="${s * 0.05}"/>`; }).join('')}<path d="M${x} ${y}L${x + Math.cos(a) * s * 0.7} ${y + Math.sin(a) * s * 0.7}" stroke="#8c2a1e" stroke-width="${s * 0.07}"/><circle cx="${x}" cy="${y}" r="${s * 0.1}" fill="${ink}"/>`;
  const rows = (w: number, n: number, top: number) => Array.from({ length: n }, (_, i) => `<rect x="24" y="${top + i * 15}" width="${(w - 48) * (0.45 + r() * 0.55)}" height="4" fill="${ink}" opacity="0.55"/>`).join('');
  const eye = [['E', 74], ['F P', 46], ['T O Z', 32], ['L P E D', 23], ['P E C F D', 17], ['E D F C Z P', 12]].reduce<{ y: number; s: string }>((o, [t, s]) => { const size = s as number, text = t as string, wide = (text.length * 5.6 - 1.6) * (size / 6); return { y: o.y + size + 14, s: o.s + letters(text, 127 - wide / 2, o.y, size, ink, 0.2) }; }, { y: 14, s: '' }).s;
  const body = at('chest', film, chest) + at('hand', film, hand) + at('knee', film, knee)
    + at('trace', '#0a1a12', `${grid(400, 260, '#143524')}<path d="${wave}" fill="none" stroke="#4fe08a" stroke-width="4"/>`)
    + at('dial', '#57605c', dial(130, 130, 104, -2.2)) + at('dials', '#3a413e', dial(96, 90, 64, -2.6) + dial(268, 90, 64, -0.8) + [60, 140, 220, 300].map((x) => `<circle cx="${x}" cy="206" r="22" fill="#15181a" stroke="#8a8f8c" stroke-width="4"/><path d="M${x} 206l10 -14" stroke="#d8d4c2" stroke-width="4"/>`).join(''))
    + at('form', '#d5cfb8', letters('RECORD', 24, 20, 18, ink, 0.16) + rows(260, 14, 58)) + at('chart', '#d8d2bc', `${grid(260, 284, '#b9b39c')}<path d="M0 190L30 170L55 200L90 120L120 150L150 90L185 130L215 70L260 100" fill="none" stroke="#8c2a1e" stroke-width="4"/>`)
    + at('gas', '#d8d4c2', letters('OXYGEN', 26, 28, 34, '#1c4a38', 0.18) + rows(250, 2, 88)) + at('drawer', '#cfc9b2', letters('A - F', 60, 50, 44, ink, 0.15)) + at('eye', '#dedac8', eye);
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">${body}</svg>`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return data;
}, 3);

/** Ripples as a normal map that repeats: waves that each fit the picture a whole number of times. */
export async function ripples(): Promise<Buffer> {
  const S = 256, waves = Array.from({ length: 22 }, (_, i) => {
    const a = hash(i, 3, 1) * Math.PI * 2, f = 1.5 + i * 0.6;
    return { u: Math.round(Math.cos(a) * f), v: Math.round(Math.sin(a) * f), p: i * 2.399, h: 0.7 / (f + 2) };
  });
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0, dy = 0;
      for (const w of waves) { const c = Math.cos(((x * w.u + y * w.v) / S) * Math.PI * 2 + w.p) * w.h; dx += c * w.u * 0.018; dy += c * w.v * 0.018; }
      const l = Math.hypot(dx, dy, 1);
      out.set([-dx / l, -dy / l, 1 / l].map((v) => Math.round((v * 0.5 + 0.5) * 255)), (y * S + x) * 3);
    }
  }
  return sharp(out, { raw: { width: S, height: S, channels: 3 } }).png().toBuffer();
}
