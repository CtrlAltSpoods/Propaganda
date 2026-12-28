// Shared helpers: lettering as outlines (so the SVGs need no fonts), shapes, and PNG rendering.
import opentype from 'opentype.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = process.env.FONT_DIR || path.join(HERE, 'fonts');
const cache = {};
export function font(name) {
  if (!cache[name]) {
    const buf = fs.readFileSync(path.join(FONT_DIR, name + '.ttf'));
    cache[name] = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  }
  return cache[name];
}

const r1 = (n) => Math.round(n * 10) / 10;

// Lay text out as glyph commands in font units scaled to `size`. Returns {cmds, width}.
function layout(fontName, str, size, tracking = 0) {
  const f = font(fontName);
  const scale = size / f.unitsPerEm;
  const glyphs = f.stringToGlyphs(str);
  let x = 0;
  const out = [];
  glyphs.forEach((g, i) => {
    if (i) x += f.getKerningValue(glyphs[i - 1], g) * scale + tracking;
    out.push({ g, x, adv: g.advanceWidth * scale });
    x += g.advanceWidth * scale;
  });
  return { glyphs: out, width: x, scale, f };
}

export function textWidth(fontName, str, size, tracking = 0) {
  return layout(fontName, str, size, tracking).width;
}

// Cap height of a font at a size (measured from the H glyph).
export function capHeight(fontName, size) {
  const f = font(fontName);
  const bb = f.charToGlyph('H').getBoundingBox();
  return (bb.y2 * size) / f.unitsPerEm;
}

function cmdsToD(cmds, map) {
  let d = '';
  for (const c of cmds) {
    if (c.type === 'M' || c.type === 'L') {
      const [x, y] = map(c.x, c.y);
      d += `${c.type}${r1(x)} ${r1(y)}`;
    } else if (c.type === 'Q') {
      const [x1, y1] = map(c.x1, c.y1);
      const [x, y] = map(c.x, c.y);
      d += `Q${r1(x1)} ${r1(y1)} ${r1(x)} ${r1(y)}`;
    } else if (c.type === 'C') {
      const [x1, y1] = map(c.x1, c.y1);
      const [x2, y2] = map(c.x2, c.y2);
      const [x, y] = map(c.x, c.y);
      d += `C${r1(x1)} ${r1(y1)} ${r1(x2)} ${r1(y2)} ${r1(x)} ${r1(y)}`;
    } else if (c.type === 'Z') d += 'Z';
  }
  return d;
}

// Split curves and long lines into short pieces so a warp bends them smoothly.
function subdivide(cmds, step = 6) {
  const out = [];
  let px = 0, py = 0, sx = 0, sy = 0;
  const line = (x, y) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / step));
    for (let i = 1; i <= n; i++) out.push({ type: 'L', x: px + ((x - px) * i) / n, y: py + ((y - py) * i) / n });
    px = x; py = y;
  };
  for (const c of cmds) {
    if (c.type === 'M') { out.push(c); px = sx = c.x; py = sy = c.y; }
    else if (c.type === 'L') line(c.x, c.y);
    else if (c.type === 'Q') {
      const x0 = px, y0 = py;
      const n = Math.max(4, Math.ceil((Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x - c.x1, c.y - c.y1)) / step));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        out.push({ type: 'L', x: u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, y: u * u * y0 + 2 * u * t * c.y1 + t * t * c.y });
      }
      px = c.x; py = c.y;
    } else if (c.type === 'C') {
      const x0 = px, y0 = py;
      const n = Math.max(4, Math.ceil((Math.hypot(c.x1 - x0, c.y1 - y0) + Math.hypot(c.x2 - c.x1, c.y2 - c.y1) + Math.hypot(c.x - c.x2, c.y - c.y2)) / step));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        out.push({
          type: 'L',
          x: u * u * u * x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          y: u * u * u * y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        });
      }
      px = c.x; py = c.y;
    } else if (c.type === 'Z') { line(sx, sy); out.push(c); }
  }
  return out;
}

// Straight text as one path `d`. anchor: start | middle | end. (x, y) is the baseline point.
// opts.warp(u, v, width) -> [x, y] bends the text; u runs 0..width along the line, v is up from the baseline.
export function text(fontName, str, size, x, y, opts = {}) {
  const { anchor = 'start', tracking = 0, warp = null } = opts;
  const L = layout(fontName, str, size, tracking);
  const off = anchor === 'middle' ? -L.width / 2 : anchor === 'end' ? -L.width : 0;
  let d = '';
  for (const { g, x: gx } of L.glyphs) {
    const p = g.getPath(0, 0, size);
    if (!p.commands.length) continue;
    if (warp) {
      d += cmdsToD(subdivide(p.commands, size / 40), (px, py) => {
        const [wx, wy] = warp(gx + px, -py, L.width);
        return [x + wx, y + wy];
      });
    } else {
      d += cmdsToD(p.commands, (px, py) => [x + off + gx + px, y + py]);
    }
  }
  return d;
}

// Text on a circle. Each glyph is rotated rigidly. `top` true: reads clockwise over the top, centred on angle `at`
// (degrees, 0 = 12 o'clock). false: reads left to right along the bottom, centred on `at` measured from 6 o'clock.
// `r` is the baseline radius.
export function arcText(fontName, str, size, cx, cy, r, opts = {}) {
  const { tracking = 0, top = true, at = 0 } = opts;
  const L = layout(fontName, str, size, tracking);
  let d = '';
  for (const { g, x: gx, adv } of L.glyphs) {
    const p = g.getPath(0, 0, size);
    if (!p.commands.length) continue;
    const mid = gx + adv / 2 - L.width / 2; // arc length from centre to glyph middle
    if (top) {
      const a = (at * Math.PI) / 180 + mid / r;
      const ca = Math.cos(a), sa = Math.sin(a);
      d += cmdsToD(p.commands, (px, py) => {
        const lx = px - adv / 2, ly = py - r; // glyph centred on x, baseline at -r
        return [cx + lx * ca - ly * sa, cy + lx * sa + ly * ca];
      });
    } else {
      const a = (at * Math.PI) / 180 - mid / r;
      const ca = Math.cos(a), sa = Math.sin(a);
      d += cmdsToD(p.commands, (px, py) => {
        const lx = px - adv / 2, ly = py + r; // baseline at +r, letters upright at the bottom
        return [cx + lx * ca - ly * sa, cy + lx * sa + ly * ca];
      });
    }
  }
  return d;
}

// Warp factories ------------------------------------------------------------
// Arch: baseline follows a circle of radius R (bulging up), letters fan out.
export const archWarp = (R) => (u, v, w) => {
  const a = (u - w / 2) / R;
  return [(R + v) * Math.sin(a), R - (R + v) * Math.cos(a)];
};
// Bulge: flat baseline, top edge rises in the middle (classic "arch top" poster lettering).
export const bulgeWarp = (amount, cap) => (u, v, w) => {
  const t = (u / w) * 2 - 1;
  return [u - w / 2, -v * (1 + amount * (1 - t * t))];
};
// Wedge: letters grow from h0 to h1 scale across the line, centred vertically on mid-cap.
export const wedgeWarp = (s0, s1, cap) => (u, v, w) => {
  const s = s0 + ((s1 - s0) * u) / w;
  return [u - w / 2, -(cap / 2 + (v - cap / 2) * s)];
};

// Shapes ---------------------------------------------------------------------
export const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const rect = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${rx}" fill="${fill}" ${extra}/>`;
export const circ = (cx, cy, r, fill, extra = '') => `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${fill}" ${extra}/>`;
export const ell = (cx, cy, rx, ry, fill, extra = '') =>
  `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${fill}" ${extra}/>`;
export const poly = (pts, fill, extra = '') => `<path d="M${pts.map((p) => `${r1(p[0])} ${r1(p[1])}`).join('L')}Z" fill="${fill}" ${extra}/>`;
export const g = (inner, attrs = '') => `<g ${attrs}>${inner}</g>`;

// Sunburst rays from (cx, cy): n wedges between angles a0..a1 (degrees, 0 = up, clockwise), every other one drawn.
export function rays(cx, cy, r, n, fill, a0 = 0, a1 = 360, r0 = 0, duty = 0.5) {
  let d = '';
  const step = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const s = ((a0 + i * step - 90) * Math.PI) / 180;
    const e = ((a0 + (i + duty) * step - 90) * Math.PI) / 180;
    d += `M${r1(cx + r0 * Math.cos(s))} ${r1(cy + r0 * Math.sin(s))}L${r1(cx + r * Math.cos(s))} ${r1(cy + r * Math.sin(s))}L${r1(cx + r * Math.cos(e))} ${r1(cy + r * Math.sin(e))}L${r1(cx + r0 * Math.cos(e))} ${r1(cy + r0 * Math.sin(e))}Z`;
  }
  return P(d, fill);
}

// Five-point star path.
export function star(cx, cy, R, fill, rot = 0, inner = 0.4, extra = '') {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = ((rot - 90 + i * 36) * Math.PI) / 180;
    const rr = i % 2 ? R * inner : R;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return poly(pts, fill, extra);
}

// A pair of shifty cartoon eyes. (cx, cy) centre between them; s = eye radius; look = [-1..1, -1..1].
export function eyes(cx, cy, s, gap, { white = '#f3e3c3', dark = '#2e2b2c', look = [0.4, 0.1], lid = 0, lidFill = null, ry = 1 } = {}) {
  let out = '';
  for (const sx of [-1, 1]) {
    const ex = cx + (sx * gap) / 2;
    out += ell(ex, cy, s, s * ry, white);
    out += circ(ex + look[0] * s * 0.42, cy + look[1] * s * ry * 0.42, s * 0.46, dark);
    if (lid && lidFill) {
      // flat heavy eyelid cutting the top of the eye
      out += `<path d="M${r1(ex - s - 2)} ${r1(cy - s * ry - 2)}H${r1(ex + s + 2)}V${r1(cy - s * ry + 2 * s * ry * lid)}H${r1(ex - s - 2)}Z" fill="${lidFill}"/>`;
    }
  }
  return out;
}

// Wrap art in a sticker: a cream keyline behind everything, like the first logo.
export function sticker(inner, width = 26, colour = '#f3e3c3') {
  return `<g stroke="${colour}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${inner}</g>${inner}`;
}

export function svg(w, h, inner, defs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>\n`;
}

// Standard app icon: 1024 rounded square, art drawn in a 1024 box and clipped to the tile.
export function iconTile(bg, inner, id = 'tile') {
  return svg(
    1024,
    1024,
    `<g clip-path="url(#${id})">${rect(0, 0, 1024, 1024, bg)}${inner}</g>`,
    `<clipPath id="${id}"><rect width="1024" height="1024" rx="184"/></clipPath>`,
  );
}
