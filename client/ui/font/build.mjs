// Draws "Ministry", the game's own poster typeface, and writes ministry.ttf.
// Run: node client/ui/font/build.mjs
// Letters are unions of blocks with corners cut off, like lino or cut paper.
// Capitals only: lowercase characters map to the same shapes.
import { writeFileSync } from 'node:fs';

const H = 700; // cap height
const S = 145; // vertical strokes
const B = 122; // horizontal strokes
const C = 78; // corner cut
const M0 = 292, M1 = 408; // middle bar
const GAP = 46; // space between letters

/** Block with optional cut corners: corners is a string such as 'tl br'. */
const R = (x0, y0, x1, y1, corners = '', c = C) => {
  const k = (n) => (corners.includes(n) ? c : 0);
  const [bl, tl, tr, br] = ['bl', 'tl', 'tr', 'br'].map(k);
  return [
    [x0, y0 + bl], [x0, y1 - tl], [x0 + tl, y1], [x1 - tr, y1],
    [x1, y1 - tr], [x1, y0 + br], [x1 - br, y0], [x0 + bl, y0],
  ];
};
const top = (a, b) => R(a, H - B, b, H);
const mid = (a, b) => R(a, M0, b, M1);
const bot = (a, b) => R(a, 0, b, B);
/** Slanted stroke between two heights, `t` wide. */
const D = (x0, y0, x1, y1, t = 155) => [[x0, y0], [x1, y1], [x1 + t, y1], [x0 + t, y0]];
const mirror = (w, parts) => parts.map((p) => p.map(([x, y]) => [w - x, y]));
const spin = (w, parts) => parts.map((p) => p.map(([x, y]) => [w - x, H - y]));

const W = 400;
const r = W - S; // left edge of the right-hand stroke
const O = [R(0, 0, S, H, 'tl bl'), R(r, 0, W, H, 'tr br'), top(C, W - C), bot(C, W - C)];
const P = [R(0, 0, S, H), top(0, W - C), R(0, 262, W - C, 262 + B), R(r, 262, W, H, 'tr br')];
const six = [R(0, 0, S, H, 'tl bl'), top(C, W - C), R(r, 505, W, H, 'tr'), mid(0, W - C), R(r, 0, W, M1, 'tr br'), bot(C, W - C)];

const glyphs = {
  ' ': [170, []],
  A: [430, [R(0, 0, S, H, 'tl', 105), R(285, 0, 430, H, 'tr', 105), top(105, 325), R(0, 165, 430, 280)]],
  B: [W, [R(0, 0, S, H), top(0, W - C - 12), mid(0, W - 50), bot(0, W - C), R(r - 12, 340, W - 12, H, 'tr br', 62), R(r, 0, W, 360, 'tr br', 62)]],
  C: [W, [R(0, 0, S, H, 'tl bl'), top(C, W - C), bot(C, W - C), R(r, 460, W, H, 'tr'), R(r, 0, W, 240, 'br')]],
  D: [W, [R(0, 0, S, H), top(0, W - C), bot(0, W - C), R(r, 0, W, H, 'tr br')]],
  E: [340, [R(0, 0, S, H), top(0, 340), mid(0, 305), bot(0, 340)]],
  F: [330, [R(0, 0, S, H), top(0, 330), mid(0, 295)]],
  G: [W, [R(0, 0, S, H, 'tl bl'), top(C, W - C), bot(C, W - C), R(r, 480, W, H, 'tr'), R(r, 0, W, 375, 'br'), R(200, 262, W, 375)]],
  H: [410, [R(0, 0, S, H), R(265, 0, 410, H), mid(0, 410)]],
  I: [S, [R(0, 0, S, H)]],
  J: [350, [R(350 - S, 0, 350, H, 'br'), bot(C, 350 - C), R(0, 0, S, 225, 'bl')]],
  K: [415, [R(0, 0, S, H), D(95, 320, 255, H, 160), D(95, 380, 260, 0, 160)]],
  L: [325, [R(0, 0, S, H), bot(0, 325)]],
  M: [550, [R(0, 0, S, H), R(405, 0, 550, H), D(0, H, 215, 170, 120), ...mirror(550, [D(0, H, 215, 170, 120)])]],
  N: [430, [R(0, 0, S - 5, H), R(290, 0, 430, H), D(0, H, 285, 0, 145)]],
  O: [W, O],
  P: [W, P],
  Q: [W, [...O, D(185, 190, 285, -70, 130)]],
  R: [410, [...P, D(125, 300, 262, 0, 152)]],
  S: [390, [top(C, 390 - C), R(0, M0, S, H, 'tl bl'), R(245, 510, 390, H, 'tr'), mid(C, 390 - C), R(245, 0, 390, M1, 'tr br'), R(0, 0, S, 190, 'bl'), bot(C, 390 - C)]],
  T: [385, [top(0, 385), R(120, 0, 265, H)]],
  U: [W, [R(0, 0, S, H, 'bl'), R(r, 0, W, H, 'br'), bot(C, W - C)]],
  V: [430, [D(0, H, 142, 0, 146), ...mirror(430, [D(0, H, 142, 0, 146)])]],
  W: [640, [D(0, H, 105, 0, 142), D(250, H, 105, 0, 142), ...mirror(640, [D(0, H, 105, 0, 142), D(250, H, 105, 0, 142)])]],
  X: [430, [D(0, H, 272, 0, 158), D(0, 0, 272, H, 158)]],
  Y: [420, [D(0, H, 137, 270, 146), ...mirror(420, [D(0, H, 137, 270, 146)]), R(137, 0, 283, 330)]],
  Z: [375, [top(0, 375), bot(0, 375), D(0, B - 6, 215, H - B + 6, 160)]],
  0: [W, O],
  1: [W, [R(150, 0, 295, H), [[60, 470], [60, 585], [190, H], [190, 540]], bot(60, 385)]],
  2: [W, [R(0, 500, S, H, 'tl'), top(C, W - C), R(r, M0, W, H, 'tr br'), mid(C, W - C), R(0, 0, S, M1, 'tl'), bot(0, W)]],
  3: [W, [R(0, 510, S, H, 'tl'), top(C, W - C), R(r, 340, W, H, 'tr br', 62), mid(110, W - 50), R(r, 0, W, 360, 'tr br', 62), bot(C, W - C), R(0, 0, S, 190, 'bl')]],
  4: [W, [R(0, 170, S, H), R(0, 170, W, 170 + B), R(r - 20, 0, W - 20, H)]],
  5: [W, [top(0, W - 15), R(0, M0, S, H), mid(0, W - C), R(r, 0, W, M1, 'tr br'), bot(C, W - C), R(0, 0, S, 185, 'bl')]],
  6: [W, six],
  7: [W, [top(0, W), D(75, 0, 238, H - B + 6, 162)]],
  8: [W, [R(8, 340, S + 8, H, 'tl bl', 62), R(r - 8, 340, W - 8, H, 'tr br', 62), R(0, 0, S, 360, 'tl bl', 62), R(r, 0, W, 360, 'tr br', 62), top(68, W - 68), mid(50, W - 50), bot(60, W - 60)]],
  9: [W, spin(W, six)],
  '.': [S, [R(0, 0, S, S)]],
  ',': [S, [R(0, 0, S, S), [[40, 10], [S, 10], [70, -120], [0, -120]]]],
  ':': [S, [R(0, 60, S, 60 + S), R(0, 400, S, 400 + S)]],
  '!': [S, [R(0, 0, S, S), [[0, H], [S, H], [S - 25, 210], [25, 210]]]],
  '?': [370, [R(0, 500, S, H, 'tl'), top(C, 370 - C), R(225, 330, 370, H, 'tr br'), R(112, 330, 292, 330 + B), R(112, 205, 112 + S, 400), R(112, 0, 112 + S, S)]],
  "'": [115, [[[0, H], [115, H], [85, 450], [30, 450]]]],
  '-': [250, [mid(0, 250)]],
  '+': [360, [R(0, M0, 360, M1), R(120, 170, 240, 530)]],
  '/': [330, [D(0, -40, 200, H + 40, 130)]],
  '(': [215, [R(0, -70, S - 10, H + 70, 'tl bl'), R(C, H - 40, 215, H + 70), R(C, -70, 215, 40)]],
  '&': [450, [R(35, 330, 165, H, 'tl', 62), R(235, 400, 365, H, 'tr br', 62), top(97, 303), R(0, 0, S, 370, 'tl bl'), bot(C, 330), D(50, 480, 295, 0, 155), D(255, 0, 320, 330, 125)]],
};
glyphs[')'] = [215, mirror(215, glyphs['('][1])];
glyphs['"'] = [270, [...glyphs["'"][1], ...glyphs["'"][1].map((p) => p.map(([x, y]) => [x + 155, y]))]];
glyphs['’'] = glyphs['‘'] = glyphs["'"];
glyphs['–'] = [340, [mid(0, 340)]];

const accents = {
  '\u0301': [[[-50, 745], [15, 875], [135, 875], [50, 745]]],
  '\u0300': [[[50, 745], [-15, 875], [-135, 875], [-50, 745]]],
  '\u0308': [R(-130, 750, -20, 860), R(20, 750, 130, 860)],
  '\u0302': [[[-130, 745], [-45, 875], [45, 875], [130, 745], [40, 745], [0, 800], [-40, 745]]],
};
for (const base of 'AEIOU') {
  for (const [mark, parts] of Object.entries(accents)) {
    const [w, shape] = glyphs[base];
    glyphs[(base + mark).normalize('NFC')] = [w, [...shape, ...parts.map((p) => p.map(([x, y]) => [x + w / 2, y]))]];
  }
}

// ------------------------------------------------------------ TrueType file

/** Drops repeated points and winds the outline clockwise, as TrueType fills expect. */
function tidy(points) {
  const p = points.map(([x, y]) => [Math.round(x), Math.round(y)])
    .filter(([x, y], i, a) => { const q = a[(i + 1) % a.length]; return x !== q[0] || y !== q[1]; });
  const area = p.reduce((s, [x, y], i) => { const q = p[(i + 1) % p.length]; return s + x * q[1] - q[0] * y; }, 0);
  return area > 0 ? p.reverse() : p;
}
const bytes = (write) => {
  const out = [];
  const u8 = (v) => out.push(v & 255);
  const u16 = (...vs) => vs.forEach((v) => { u8(v >> 8); u8(v); });
  const u32 = (...vs) => vs.forEach((v) => u16(Math.floor(v / 65536), v & 65535));
  write({ u8, u16, u32 });
  return Buffer.from(out);
};

const list = [['.notdef', [300, [R(0, 0, 300, H)]]], ...Object.entries(glyphs)];
const metrics = [], outlines = [];
let maxPoints = 0, maxContours = 0;
const box = [9999, 9999, -9999, -9999];
for (const [, [w, parts]] of list) {
  const shapes = parts.map((p) => tidy(p.map(([x, y]) => [x + GAP / 2, y])));
  const pts = shapes.flat();
  const b = pts.length
    ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]
    : [0, 0, 0, 0];
  if (pts.length) [0, 1].forEach((i) => { box[i] = Math.min(box[i], b[i]); box[i + 2] = Math.max(box[i + 2], b[i + 2]); });
  maxPoints = Math.max(maxPoints, pts.length);
  maxContours = Math.max(maxContours, shapes.length);
  metrics.push([w + GAP, b[0]]);
  let g = !pts.length ? Buffer.alloc(0) : bytes(({ u8, u16 }) => {
    u16(shapes.length, ...b);
    let end = -1;
    shapes.forEach((s) => u16((end += s.length)));
    u16(0);
    pts.forEach((_, i) => u8(i ? 1 : 0x41)); // on the curve; blocks overlap
    for (const axis of [0, 1]) pts.forEach((p, i) => u16(p[axis] - (i ? pts[i - 1][axis] : 0)));
  });
  if (g.length % 4) g = Buffer.concat([g, Buffer.alloc(4 - (g.length % 4))]);
  outlines.push(g);
}

const codes = [];
Object.keys(glyphs).forEach((ch, i) => {
  codes.push([ch.codePointAt(0), i + 1]);
  const low = ch.toLowerCase();
  if (low !== ch) codes.push([low.codePointAt(0), i + 1]);
});
codes.push([0xa0, 1 + Object.keys(glyphs).indexOf(' ')]);
codes.sort((a, b) => a[0] - b[0]);

const widest = Math.max(...metrics.map((m) => m[0]));
const ASC = 900, DESC = 200;
const string = (s) => Buffer.from(s, 'utf16le').swap16();
const names = [[1, 'Ministry'], [2, 'Regular'], [3, 'Ministry 1'], [4, 'Ministry'], [5, 'Version 1.0'], [6, 'Ministry-Regular']];

const tables = {
  'OS/2': bytes(({ u8, u16, u32 }) => {
    u16(4, 420, 900, 3, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0);
    for (let i = 0; i < 10; i++) u8(0);
    u32(3, 0, 0, 0);
    for (const c of 'MINF') u8(c.charCodeAt(0));
    u16(0x40, codes[0][0], codes.at(-1)[0], ASC, -DESC, 0, ASC, DESC);
    u32(1, 0);
    u16(H, H, 0, 32, 1);
  }),
  cmap: bytes(({ u16, u32 }) => {
    const n = codes.length + 1;
    const pow = Math.floor(Math.log2(n));
    u16(0, 1, 3, 1);
    u32(12);
    u16(4, 16 + n * 8, 0, n * 2, 2 ** (pow + 1), pow, n * 2 - 2 ** (pow + 1));
    codes.forEach(([c]) => u16(c));
    u16(0xffff, 0);
    codes.forEach(([c]) => u16(c));
    u16(0xffff);
    codes.forEach(([c, g]) => u16(g - c));
    u16(1);
    for (let i = 0; i < n; i++) u16(0);
  }),
  glyf: Buffer.concat(outlines),
  head: bytes(({ u16, u32 }) => {
    u32(0x10000, 0x10000, 0, 0x5f0f3cf5);
    u16(3, 1000);
    u32(0, 0, 0, 0);
    u16(...box, 0, 8, 2, 1, 0);
  }),
  hhea: bytes(({ u16, u32 }) => {
    u32(0x10000);
    u16(ASC, -DESC, 0, widest, box[0], 0, box[2], 1, 0, 0, 0, 0, 0, 0, 0, metrics.length);
  }),
  hmtx: bytes(({ u16 }) => metrics.forEach((m) => u16(...m))),
  loca: bytes(({ u32 }) => { let at = 0; u32(0); outlines.forEach((g) => u32((at += g.length))); }),
  maxp: bytes(({ u16, u32 }) => { u32(0x10000); u16(list.length, maxPoints, maxContours, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0); }),
  name: Buffer.concat([
    bytes(({ u16 }) => {
      u16(0, names.length, 6 + names.length * 12);
      let at = 0;
      for (const [id, s] of names) { u16(3, 1, 0x409, id, s.length * 2, at); at += s.length * 2; }
    }),
    ...names.map(([, s]) => string(s)),
  ]),
  post: bytes(({ u16, u32 }) => { u32(0x30000, 0); u16(-100, 50); u32(0, 0, 0, 0, 0); }),
};

const padded = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const sum = (b) => { let s = 0; const p = padded(b); for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s; };
const tags = Object.keys(tables).sort();
const pow = Math.floor(Math.log2(tags.length));
let at = 12 + tags.length * 16;
const header = bytes(({ u8, u16, u32 }) => {
  u32(0x10000);
  u16(tags.length, 16 * 2 ** pow, pow, 16 * (tags.length - 2 ** pow));
  for (const tag of tags) {
    for (const c of tag) u8(c.charCodeAt(0));
    u32(sum(tables[tag]), at, tables[tag].length);
    at += padded(tables[tag]).length;
  }
});
const font = Buffer.concat([header, ...tags.map((t) => padded(tables[t]))]);
const headAt = 12 + tags.length * 16 + tags.slice(0, tags.indexOf('head')).reduce((s, t) => s + padded(tables[t]).length, 0);
font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8);
writeFileSync(new URL('./ministry.ttf', import.meta.url), font);
console.log(`ministry.ttf: ${list.length} glyphs, ${font.length} bytes`);
