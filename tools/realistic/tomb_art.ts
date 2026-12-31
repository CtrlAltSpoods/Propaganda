/**
 * The paintings of the Sunken Tomb. Everything here is made up: the signs
 * spell nothing, and the people belong to no real king's walls. They are drawn
 * as SVG and then aged with Poly Haven's scan of cracked plaster, down to the
 * bare stone where the plaster fell.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Material } from '@gltf-transform/core';
import sharp from 'sharp';
import { CACHE, texture, type TextureSet } from './fetch.ts';
import type { Builder } from './kit.ts';
import { clamp, fbm, lerp, pick, random, type Rgb, scan, smooth } from './sculpt.ts';

const INK = { red: '#8c3420', skin: '#8f4a2b', fair: '#c08a45', black: '#1b1817', white: '#e9dfc4', blue: '#2b5876', green: '#3d6b54', gold: '#c8922f', ground: '#d8b778', line: '#4a2417' };

/** Made-up signs, each in a box of 100 by 100. */
const SIGNS: string[] = [
  // A standing bird, a reed, water, an eye, the sun, a house, a loaf, a snake.
  '<path d="M14,40 q10,-22 26,-16 q12,4 14,20 q26,10 36,38 l-30,-10 l-4,16 l10,8 h-26 l6,-8 l-4,-14 q-18,-8 -14,-26 z"/>',
  '<path d="M46,96 V30 q-4,-20 10,-26 q18,14 4,46 l-6,4 V96 z"/>',
  '<path d="M4,46 l12,-14 l12,14 l12,-14 l12,14 l12,-14 l12,14 l12,-14 l8,10 v14 l-8,-10 l-12,14 l-12,-14 l-12,14 l-12,-14 l-12,14 l-12,-14 l-12,14 z"/>',
  '<path d="M4,50 q44,-42 92,0 q-46,34 -92,0 z M38,48 a13,13 0 1 0 26,0 a13,13 0 1 0 -26,0 z" fill-rule="evenodd"/><path d="M40,70 q4,24 -14,24 l2,-8 q8,-4 4,-18 z"/>',
  '<path d="M50,16 a34,34 0 1 0 .1,0 z M50,40 a10,10 0 1 1 -.1,0 z" fill-rule="evenodd"/>',
  '<path d="M8,22 h84 v58 h-28 v-12 h16 v-34 h-60 v34 h16 v12 h-28 z"/>',
  '<path d="M12,70 q38,-60 76,0 z"/>',
  '<path d="M6,60 q12,-22 28,-6 q14,16 28,0 q8,-24 22,-26 l10,10 l-14,4 q-2,30 -24,32 q-14,0 -24,-10 q-10,-8 -16,4 z"/>',
  // A jar, a leg, a feather, a basket, a tied loop, a horned viper, a hill, a hand.
  '<path d="M34,8 h32 v10 h-6 q26,14 20,44 q-6,28 -30,32 q-24,-4 -30,-32 q-6,-30 20,-44 h-6 z"/>',
  '<path d="M36,6 h20 l4,64 h28 v18 h-48 z"/>',
  '<path d="M50,96 V60 q-24,-34 6,-56 q26,30 2,56 V96 z"/>',
  '<path d="M6,36 h88 q-10,40 -44,40 q-34,0 -44,-40 z"/>',
  '<path d="M44,96 V56 H18 V44 H40 Q22,10 50,6 Q78,10 60,44 H82 V56 H56 V96 z M50,18 q-12,8 0,26 q12,-18 0,-26 z" fill-rule="evenodd"/>',
  '<path d="M4,66 h62 q4,-24 14,-34 l-2,-14 l6,10 l8,-10 v16 l4,8 l-10,4 q-4,30 -16,32 h-66 z"/>',
  '<path d="M4,78 q14,-54 30,0 h8 q14,-54 30,0 h24 v10 h-92 z"/>',
  '<path d="M6,42 h50 l30,-10 l6,8 l-24,12 h24 v8 h-24 l18,8 l-4,8 l-26,-10 h-50 z"/>',
];

const sign = (i: number, x: number, y: number, size: number, fill: string, tall = size): string =>
  `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(size / 100).toFixed(3)} ${(tall / 100).toFixed(3)})" fill="${fill}">${SIGNS[i % SIGNS.length]}</g>`;

/** One column of signs, grouped in ones and twos as such writing is. */
function column(rnd: () => number, x: number, y: number, w: number, h: number, paint: () => string): string {
  let out = '', at = y + w * 0.08;
  while (at < y + h - w * 0.45) {
    const kind = rnd(), s = Math.floor(rnd() * SIGNS.length);
    if (kind < 0.5) {
      const size = Math.min(w * 0.78, y + h - at);
      out += sign(s, x + (w - size) / 2, at, size, paint());
      at += size * 1.04;
    } else if (kind < 0.8) {
      const size = w * 0.42;
      out += sign(s, x + w * 0.06, at, size, paint()) + sign(Math.floor(rnd() * SIGNS.length), x + w * 0.52, at, size, paint());
      at += size * 1.12;
    } else {
      out += sign([2, 11, 14, 15][s % 4]!, x + w * 0.08, at, w * 0.84, paint(), w * 0.42);
      at += w * 0.48;
    }
  }
  return out;
}

type Head = 'king' | 'lady' | 'falcon' | 'jackal' | 'servant' | 'ibis';
/** Somebody in profile, `h` tall, feet at (x, y), looking right, or left when `turn` is -1. */
function person(x: number, y: number, h: number, head: Head, turn: 1 | -1, arms: 'staff' | 'offer' | 'greet'): string {
  const lady = head === 'lady', skin = lady ? INK.fair : head === 'falcon' || head === 'ibis' ? INK.green : head === 'jackal' ? INK.black : INK.skin;
  const limb = (d: string, w: number) => `<path d="${d}" fill="none" stroke="${INK.line}" stroke-width="${w + 12}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${skin}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const fill = (d: string, c: string) => `<path d="${d}" fill="${c}" stroke="${INK.line}" stroke-width="7" stroke-linejoin="round"/>`;
  const foot = (dx: number) => fill(`M${dx - 38},0 h150 q-4,-22 -50,-30 l-36,-40 h-56 z`, skin);
  let s = '';
  // The arm that is further away, then legs, clothes, chest and the near arm.
  if (arms === 'offer') s += limb('M110,-770 L200,-640 L330,-705', 46);
  if (arms === 'greet') s += limb('M110,-770 L215,-690 L290,-850', 44);
  if (arms === 'staff') s += limb('M110,-770 L210,-660 L275,-600', 46) + `<path d="M275,0 V-930" stroke="${INK.gold}" stroke-width="16"/><path d="M250,-930 q26,-40 52,-6" fill="none" stroke="${INK.gold}" stroke-width="14"/>`;
  if (lady) {
    s += foot(-46) + foot(22) + fill('M-72,-640 L72,-640 L88,-420 L100,-46 L-92,-46 L-96,-420 z', INK.white);
    s += `<path d="M-90,-300 h180 M-92,-200 h186 M-92,-100 h188" stroke="${INK.red}" stroke-width="12"/>`;
  } else {
    s += limb('M-34,-470 L-100,-250 L-118,-50', 74) + limb('M40,-470 L98,-250 L104,-50', 74) + foot(-120) + foot(102);
    s += fill('M-84,-565 L82,-565 L168,-318 L-138,-300 z', INK.white) + fill('M20,-560 L70,-560 L140,-322 L40,-312 z', head === 'servant' ? INK.white : INK.gold);
    s += fill('M-84,-580 h166 v30 h-166 z', head === 'servant' ? INK.white : INK.blue);
  }
  s += fill('M-74,-575 L74,-575 L142,-800 Q0,-836 -142,-800 z', lady ? INK.white : skin);
  if (head !== 'servant') s += `<path d="M-104,-806 Q0,-690 104,-806 Q0,-836 -104,-806 z" fill="${INK.blue}" stroke="${INK.gold}" stroke-width="12"/>`;
  s += arms === 'offer' ? limb('M-112,-775 L-20,-630 L320,-660', 46) : limb('M-122,-770 L-168,-610 L-140,-455', 46);
  if (arms === 'offer') s += fill('M300,-712 h96 q-10,52 -48,54 q-40,-4 -48,-54 z', INK.gold) + `<circle cx="348" cy="-738" r="24" fill="${INK.red}"/>`;
  if (arms !== 'offer') s += `<path d="M-140,-455 v70" stroke="${INK.gold}" stroke-width="16"/><circle cx="-140" cy="-470" r="22" fill="none" stroke="${INK.gold}" stroke-width="12"/>`;
  const face = `M-52,-815 L-60,-930 Q-20,-985 44,-958 L58,-918 L80,-888 L60,-878 L62,-852 L34,-838 L30,-810 z`;
  const eye = (ex: number, ey: number) => `<path d="M${ex - 18},${ey} q18,-16 38,0 q-20,12 -38,0 z" fill="${INK.white}"/><circle cx="${ex + 2}" cy="${ey - 1}" r="7" fill="${INK.black}"/><path d="M${ex - 34},${ey + 3} h16" stroke="${INK.black}" stroke-width="6"/>`;
  if (head === 'falcon') s += fill('M-56,-810 Q-80,-960 0,-972 Q58,-968 66,-920 L88,-884 L54,-890 Q44,-850 40,-810 z', INK.green) + eye(24, -925) + `<path d="M22,-908 l-10,40" stroke="${INK.black}" stroke-width="8"/>`;
  else if (head === 'jackal') s += fill('M-56,-810 L-60,-930 L-46,-1070 L-6,-950 L8,-1064 L34,-944 L150,-888 L146,-868 L40,-862 L36,-810 z', INK.black) + eye(30, -920);
  else if (head === 'ibis') s += fill('M-50,-810 Q-60,-960 6,-962 Q48,-958 52,-925 Q130,-900 140,-800 Q104,-870 40,-878 L34,-810 z', INK.green) + eye(18, -925);
  else s += fill(face, skin) + eye(28, -912);
  if (head === 'king') s += fill('M-62,-925 Q-84,-1150 -6,-1180 Q34,-1160 50,-952 Q0,-975 -62,-925 z', INK.white) + `<path d="M50,-960 q34,-10 26,-44" fill="none" stroke="${INK.gold}" stroke-width="13"/><path d="M40,-840 l12,56" stroke="${INK.black}" stroke-width="16"/>`;
  else if (head === 'lady') s += fill('M-84,-740 L-86,-920 Q-66,-1010 50,-958 L14,-938 L10,-740 z', INK.black) + `<circle cx="-14" cy="-1052" r="46" fill="${INK.red}" stroke="${INK.gold}" stroke-width="9"/>`;
  else if (head === 'servant') s += fill('M-72,-810 L-78,-930 Q-56,-1006 50,-958 L12,-936 L8,-860 L-16,-806 z', INK.black);
  else s += fill('M-88,-760 L-84,-900 Q-60,-960 -16,-956 L-10,-880 L-14,-760 z', INK.blue) + (head === 'falcon' ? `<circle cx="0" cy="-1028" r="56" fill="${INK.red}" stroke="${INK.gold}" stroke-width="10"/>` : '');
  return `<g transform="translate(${x} ${y}) scale(${((h / 1000) * turn).toFixed(4)} ${(h / 1000).toFixed(4)})">${s}</g>`;
}

function offerings(x: number, y: number, s: number): string {
  return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK.line}" stroke-width="5"><path d="M-14,0 L-8,-210 h16 L14,0 z" fill="${INK.gold}"/><path d="M-120,-210 h240 v20 h-240 z" fill="${INK.white}"/>
    <ellipse cx="-70" cy="-238" rx="42" ry="26" fill="${INK.gold}"/><ellipse cx="20" cy="-238" rx="42" ry="26" fill="${INK.fair}"/><path d="M64,-212 q-20,-70 20,-90 q40,20 20,90 z" fill="${INK.blue}"/>
    <ellipse cx="-24" cy="-284" rx="44" ry="24" fill="${INK.red}"/><path d="M-90,-300 q60,-60 130,-20 q-60,30 -130,20 z" fill="${INK.green}"/></g>`;
}

function boat(x: number, y: number, s: number): string {
  return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${INK.line}" stroke-width="5"><path d="M-330,-120 q30,20 40,70 q140,60 420,40 q130,-20 150,-120 q20,-20 40,-10 q-30,150 -180,190 h-300 q-130,-30 -170,-170 z" fill="${INK.gold}"/>
    <path d="M-90,-40 v-130 h190 v130 z" fill="${INK.gold}"/><path d="M-64,-40 v-130 M-40,-40 v-130 M50,-40 v-130 M74,-40 v-130" stroke-width="4"/><path d="M-110,-170 h230 v-22 h-230 z" fill="${INK.blue}"/><path d="M-20,-40 v-74 q25,-34 50,0 v74 z" fill="${INK.green}"/><path d="M230,-30 l70,130" stroke-width="14"/></g>`;
}

const WIDE = 2048, TALL = 1024;

const bands = (y: number, list: [number, string][]): string => {
  let out = '';
  for (const [h, c] of list) {
    out += `<rect x="0" y="${y}" width="${WIDE}" height="${h}" fill="${c}"/>`;
    y += h;
  }
  return out;
};

/** A row of bound bundles, which finishes the top of a wall. */
const frieze = (y: number, h: number): string => {
  const n = 40, w = WIDE / n;
  return Array.from({ length: n }, (_, i) => {
    const x = i * w, c = [INK.blue, INK.green, INK.red, INK.green][i % 4]!;
    return `<path d="M${x + w * 0.22},${y + h} L${x + w * 0.3},${y + h * 0.42} Q${x + w * 0.1},${y + h * 0.2} ${x + w * 0.24},${y} H${x + w * 0.76} Q${x + w * 0.9},${y + h * 0.2} ${x + w * 0.7},${y + h * 0.42} L${x + w * 0.78},${y + h} z" fill="${c}"/><rect x="${x + w * 0.28}" y="${y + h * 0.4}" width="${w * 0.44}" height="${h * 0.1}" fill="${INK.gold}"/>`;
  }).join('');
};

/** A wall of figures: eight metres long and as high as the room. */
function figures(): string {
  const rnd = random(41), floor = 772, tall = 455;
  const colour = () => [INK.black, INK.blue, INK.red, INK.black, INK.green][Math.floor(rnd() * 5)]!;
  let s = `<rect width="${WIDE}" height="${TALL}" fill="${INK.ground}"/>`;
  s += frieze(18, 96) + bands(118, [[10, INK.blue], [6, INK.white], [10, INK.red], [6, INK.white]]);
  s += bands(floor, [[8, INK.line], [22, INK.gold], [6, INK.line], [22, INK.red], [6, INK.line]]) + `<rect x="0" y="836" width="${WIDE}" height="188" fill="#a9793f"/>`;
  // Tall panels, like the front of a palace, round the foot of the wall.
  for (let i = 0; i < 32; i++) s += `<rect x="${i * 64 + 8}" y="852" width="48" height="156" fill="${[INK.red, INK.blue, INK.ground, INK.green][i % 4]}"/><rect x="${i * 64 + 22}" y="876" width="20" height="132" fill="${INK.ground}"/>`;
  s += person(170, floor, tall, 'king', 1, 'offer') + offerings(372, floor, 1) + person(560, floor, tall, 'jackal', -1, 'staff');
  s += person(800, floor, tall, 'lady', -1, 'greet') + boat(1105, floor - 60, 0.72) + person(1400, floor, tall, 'falcon', 1, 'staff');
  s += person(1640, floor, tall, 'servant', -1, 'offer') + person(1880, floor, tall, 'ibis', -1, 'staff');
  // Writing over and between them.
  const cell = (x: number, y: number, n: number, h: number, w = 46) => {
    for (let i = 0; i <= n; i++) s += `<path d="M${x + i * w},${y} v${h}" stroke="${INK.line}" stroke-width="3"/>`;
    for (let i = 0; i < n; i++) s += column(rnd, x + i * w, y, w, h, colour);
  };
  for (const [x, n, h] of [[24, 2, 120], [262, 4, 190], [640, 3, 150], [900, 9, 230], [1500, 2, 150], [1716, 2, 140], [1958, 1, 160]] as const) cell(x, 156, n, h);
  return s;
}

/** Nothing but writing, cut into the stone and once painted. */
function writing(): string {
  const rnd = random(97), n = 28, w = WIDE / n;
  let s = `<rect width="${WIDE}" height="${TALL}" fill="#fff" fill-opacity="0"/>`;
  s += bands(24, [[10, INK.blue], [70, INK.gold], [10, INK.red]]);
  for (let i = 0; i < 26; i++) s += sign(Math.floor(rnd() * 16), i * (WIDE / 26) + 9, 38, 58, INK.line);
  for (let i = 0; i < n; i++) {
    s += `<path d="M${i * w},130 V820" stroke="${INK.blue}" stroke-width="5"/>`;
    s += column(rnd, i * w + 4, 136, w - 8, 672, () => [INK.blue, INK.black, INK.blue, INK.red, INK.green][Math.floor(rnd() * 5)]!);
  }
  return s + bands(820, [[8, INK.red], [18, INK.gold], [8, INK.red]]);
}

function heaven(): string {
  let s = `<rect width="512" height="512" fill="#1d3550"/>`;
  const star = (x: number, y: number) => `<path d="${Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 7 : 27;
    return `${i ? 'L' : 'M'}${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ')} z" fill="#d9b04c"/><circle cx="${x}" cy="${y}" r="4" fill="${INK.red}"/>`;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) s += star(i * 64 + (j % 2 ? 48 : 16), j * 64 + 32);
  return s;
}

/** The skin of a pillar: once round, and from floor to ceiling. */
function pillar(): string {
  const rnd = random(12);
  let s = `<rect width="512" height="1024" fill="${INK.ground}"/>`;
  const band = (y: number, list: [number, string][]) => { for (const [h, c] of list) { s += `<rect y="${y}" width="512" height="${h}" fill="${c}"/>`; y += h; } };
  // The flower at the top, then bound stems, two rows of pictures, and leaves at the foot.
  s += `<rect width="512" height="210" fill="${INK.green}"/>`;
  for (let i = 0; i < 16; i++) s += `<path d="M${i * 32},210 q4,-120 16,-200 q12,80 16,200 z" fill="${i % 2 ? INK.blue : INK.ground}"/>`;
  band(210, [[14, INK.red], [14, INK.gold], [14, INK.blue], [14, INK.gold], [14, INK.red]]);
  for (let i = 0; i < 4; i++) s += person(70 + i * 128, 560, 235, (['king', 'falcon', 'lady', 'jackal'] as const)[i]!, i % 2 ? -1 : 1, i % 2 ? 'staff' : 'offer');
  band(566, [[10, INK.blue], [8, INK.gold]]);
  for (let i = 0; i < 8; i++) s += `<path d="M${i * 64},590 v210" stroke="${INK.line}" stroke-width="3"/>` + column(rnd, i * 64, 592, 64, 205, () => [INK.black, INK.blue, INK.red][Math.floor(rnd() * 3)]!);
  band(804, [[8, INK.gold], [10, INK.red], [8, INK.gold]]);
  for (let i = 0; i < 8; i++) s += `<path d="M${i * 64},1024 q2,-110 32,-190 q30,80 32,190 z" fill="${i % 2 ? INK.green : INK.blue}" stroke="${INK.gold}" stroke-width="5"/>`;
  return s;
}

interface Aged { name: string; svg: string; w: number; h: number; /** Metres that the picture covers. */ metres: number; /** Share of the plaster that is gone, and how deep the drawing is cut, in millimetres. */ lost: number; cut: number; bare?: boolean; photo?: boolean }

/** Ages a drawing and makes a material of it. */
async function age(b: Builder, a: Aged): Promise<Material> {
  const [sets, here] = [[await texture('sandstone_cracks'), await texture('clay_plaster')] as const, fileURLToPath(new URL('.', import.meta.url))];
  // Slow to paint, so a picture painted before is taken from the cache.
  const recipe = createHash('sha256').update(JSON.stringify(a)).update(readFileSync(join(here, 'tomb_art.ts'))).digest('hex').slice(0, 12), dir = join(CACHE, 'tomb');
  const kept = (slot: string) => join(dir, `art-${a.name}-${recipe}-${slot}.png`);
  if (!existsSync(kept('arm'))) await draw(a, sets, (slot, image) => { mkdirSync(dir, { recursive: true }); writeFileSync(kept(slot), image); });
  const { doc } = b, tex = (slot: string) => doc.createTexture(`${a.name}_${slot}`).setImage(new Uint8Array(readFileSync(kept(slot)))).setMimeType('image/png');
  const c = tex('color');
  if (a.photo) c.setExtras({ photo: true });
  return doc.createMaterial(a.name).setBaseColorTexture(c).setNormalTexture(tex('normal')).setMetallicRoughnessTexture(tex('arm')).setRoughnessFactor(1).setMetallicFactor(0);
}

async function draw(a: Aged, sets: readonly [TextureSet, TextureSet], keep: (slot: string, image: Buffer) => void): Promise<void> {
  const { w, h } = a, px = w / a.metres;
  const art = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${a.svg}</svg>`)).ensureAlpha().raw().toBuffer();
  const [stone, plaster] = [await scan(sets[0]), await scan(sets[1])];
  const color = Buffer.alloc(w * h * 3), arm = Buffer.alloc(w * h * 3, 255), height = new Float32Array(w * h), slopes = new Float32Array(w * h * 2);
  // Noise that meets itself at the two ends of the picture.
  const round = (x: number, y: number, k: number, z: number, o: number) => { const t = (x / w) * Math.PI * 2, r = (w / px) * k / (Math.PI * 2); return fbm(Math.cos(t) * r + 50, Math.sin(t) * r + 50, (y / px) * k + z, o); };
  const across = Math.max(1, Math.round(a.metres / 2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, u = (x / w) * across, v = ((y / px) * across) / a.metres, at = i * 4;
    const s = pick(stone, u, v), p = pick(plaster, u, v), grain = (s.color[0] + s.color[1] + s.color[2]) / 3, mean = (p.color[0] + p.color[1] + p.color[2]) / 3;
    const low = smooth(0.72, 1, y / h), n = round(x, y, 0.9, 3, 5);
    const lost = smooth(0.0, 0.012, n * 0.8 + (grain - 0.5) * 0.12 + 0.1 * low - (0.62 - a.lost));
    const rub = clamp(0.1 + 0.5 * smooth(0.42, 0.7, round(x, y, 3.2, 21, 4)) + 0.25 * low), ink = art[at + 3]! / 255;
    const bare: Rgb = [s.color[0] * 0.9, s.color[1] * 0.95, s.color[2] * 0.95], dust: Rgb = [0.74, 0.6, 0.42];
    const tone = clamp(0.62 + 0.75 * mean, 0.7, 1.12) * lerp(0.86, 1.06, round(x, y, 1.6, 40, 3));
    for (let k = 0; k < 3; k++) {
      const drawn = art[at + k]! / 255, wall = a.bare ? bare[k]! : drawn;
      const painted = a.bare ? lerp(wall, drawn * 0.8 + 0.06, ink * (1 - rub) * 0.8) * (1 - 0.32 * ink) : lerp(drawn * tone, dust[k]! * tone, rub * 0.55);
      color[i * 3 + k] = Math.round(clamp(lerp(painted, bare[k]! * lerp(0.82, 1, smooth(0, 0.05, lost)), lost)) * 255);
    }
    arm[i * 3 + 1] = Math.round(lerp(0.82, 0.96, lost) * 255);
    arm[i * 3 + 2] = 0;
    // Plaster stands a few millimetres proud of the stone, and signs are cut into it.
    height[i] = (1 - lost) * (a.bare ? 0 : 5) - ink * a.cut * (1 - lost);
    const src = lost > 0.5 || a.bare ? s : p, k = lost > 0.5 || a.bare ? 0.9 : 0.5;
    slopes[i * 2] = src.normal[0] * k;
    slopes[i * 2 + 1] = src.normal[1] * k;
  }
  const normal = Buffer.alloc(w * h * 3), byte = (v: number) => Math.round(clamp(v / 2 + 0.5) * 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, row = y * w, up = Math.max(0, y - 1) * w, dn = Math.min(h - 1, y + 1) * w;
    const nx = slopes[i * 2]! - ((height[row + ((x + 1) % w)]! - height[row + ((x + w - 1) % w)]!) / 1000) * px * 0.5, ny = slopes[i * 2 + 1]! - ((height[up + x]! - height[dn + x]!) / 1000) * px * 0.5, l = Math.hypot(nx, ny, 1);
    normal.set([byte(nx / l), byte(ny / l), byte(1 / l)], i * 3);
  }
  const png = (data: Buffer, scale: number) => sharp(data, { raw: { width: w, height: h, channels: 3 } }).resize(w * scale, h * scale).png().toBuffer();
  keep('color', await png(color, 1));
  keep('normal', await png(normal, a.photo ? 0.5 : 1));
  keep('arm', await png(arm, 0.25));
}

export type ArtId = 'painted' | 'texts' | 'stars' | 'pillar';
export async function paintings(b: Builder): Promise<Record<ArtId, Material>> {
  return {
    painted: await age(b, { name: 'painted', svg: figures(), w: WIDE, h: TALL, metres: 8, lost: 0.045, cut: 0, photo: true }),
    texts: await age(b, { name: 'texts', svg: writing(), w: WIDE, h: TALL, metres: 6, lost: 0.1, cut: 5, bare: true, photo: true }),
    stars: await age(b, { name: 'stars', svg: heaven(), w: 512, h: 512, metres: 2.4, lost: 0.1, cut: 0 }),
    pillar: await age(b, { name: 'pillar', svg: pillar(), w: 512, h: 1024, metres: 2.6, lost: 0.07, cut: 0 }),
  };
}
