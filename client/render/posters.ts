/**
 * Draws the Ministry of Furniture's posters on a canvas. The renderer hangs
 * them in maps; the interface may reuse `drawPoster` or `posterDataUrl`.
 * Everything is drawn from shapes here: no image or font files.
 */
import * as THREE from 'three';
import { INK } from '../../shared/palette.ts';
import { POSTERS, type PosterArt, type PosterMotif } from '../../shared/posters.ts';
import { createRng } from '../../shared/rng.ts';

/** Heavy condensed faces that ship with most systems, then anything bold. */
export const POSTER_FONT = 'Impact, Haettenschweiler, "Arial Narrow Bold", "Franklin Gothic Heavy", "Arial Black", sans-serif';

export function posterArt(index: number): PosterArt {
  const n = POSTERS.length;
  return POSTERS[((Math.round(index) % n) + n) % n]!;
}

/**
 * Splits a headline over the number of lines that lets it be set largest.
 * `measure` returns the width of a string at a font size of 1.
 */
export function fitLines(
  text: string, boxW: number, boxH: number, measure: (s: string) => number, maxLines = 3, leading = 1.02,
): { lines: string[]; size: number } {
  const words = text.split(/\s+/).filter(Boolean);
  let best = { lines: [text], size: 0 };
  const consider = (lines: string[]) => {
    const widest = Math.max(...lines.map(measure), 1e-6);
    const size = Math.min(boxW / widest, boxH / (lines.length * leading));
    if (size > best.size) best = { lines, size };
  };
  const split = (from: number, left: number, acc: string[]) => {
    if (left === 1) {
      consider([...acc, words.slice(from).join(' ')]);
      return;
    }
    for (let i = from + 1; i <= words.length - (left - 1); i++) {
      split(i, left - 1, [...acc, words.slice(from, i).join(' ')]);
    }
  };
  for (let n = 1; n <= Math.min(maxLines, words.length); n++) split(0, n, []);
  return best;
}

type G = CanvasRenderingContext2D;

function poly(g: G, pts: number[]): void {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.closePath();
  g.fill();
}
function disc(g: G, x: number, y: number, rx: number, ry = rx, rot = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}
function box(g: G, x: number, y: number, w: number, h: number, r = 0): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
function line(g: G, pts: number[], width: number): void {
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.stroke();
}

/** Each motif fills roughly -1..1 on both axes; y runs downwards. */
const MOTIFS: Record<PosterMotif, (g: G, main: string, accent: string, paper: string) => void> = {
  chair(g, main, accent) {
    g.rotate(-0.1);
    g.fillStyle = main;
    box(g, -0.55, -0.95, 0.2, 1.9, 0.04);
    box(g, 0.38, 0.05, 0.2, 0.9, 0.04);
    box(g, -0.6, -0.02, 1.25, 0.22, 0.05);
    g.fillStyle = accent;
    box(g, -0.33, -0.8, 0.12, 0.72);
    box(g, -0.33, 0.42, 0.7, 0.1);
  },
  eye(g, main, accent, paper) {
    g.fillStyle = main;
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI * (0.12 + (0.76 * i) / 8);
      poly(g, [Math.cos(a - 0.04) * 0.62, Math.sin(a - 0.04) * 0.62, Math.cos(a) * 1, Math.sin(a) * 1, Math.cos(a + 0.04) * 0.62, Math.sin(a + 0.04) * 0.62]);
    }
    g.beginPath();
    g.moveTo(-1, 0.1);
    g.quadraticCurveTo(0, -0.75, 1, 0.1);
    g.quadraticCurveTo(0, 0.9, -1, 0.1);
    g.fill();
    g.fillStyle = paper;
    disc(g, 0, 0.1, 0.42);
    g.fillStyle = accent;
    disc(g, 0, 0.1, 0.3);
    g.fillStyle = paper;
    disc(g, 0.1, 0, 0.08);
  },
  lamp(g, main, accent) {
    g.fillStyle = accent;
    g.globalAlpha *= 0.55;
    poly(g, [0.1, -0.2, 1, 0.95, -0.35, 0.95]);
    g.globalAlpha /= 0.55;
    g.fillStyle = g.strokeStyle = main;
    line(g, [-0.55, 0.85, -0.7, 0, -0.1, -0.6], 0.12);
    box(g, -0.95, 0.8, 0.8, 0.16, 0.06);
    disc(g, -0.7, 0, 0.11);
    g.save();
    g.translate(-0.1, -0.6);
    g.rotate(0.55);
    poly(g, [-0.2, -0.28, 0.2, -0.28, 0.5, 0.3, -0.5, 0.3]);
    g.restore();
  },
  megaphone(g, main, accent) {
    g.rotate(-0.25);
    g.fillStyle = main;
    poly(g, [-0.75, -0.2, 0.35, -0.7, 0.35, 0.7, -0.75, 0.2]);
    box(g, -0.98, -0.22, 0.26, 0.44, 0.05);
    box(g, -0.5, 0.15, 0.2, 0.6, 0.05);
    g.strokeStyle = accent;
    for (let i = 0; i < 3; i++) {
      g.lineWidth = 0.09;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0.3, 0, 0.35 + i * 0.22, -0.7, 0.7);
      g.stroke();
    }
  },
  turnip(g, main, accent, paper) {
    g.fillStyle = accent;
    disc(g, -0.3, -0.62, 0.16, 0.42, -0.5);
    disc(g, 0.3, -0.62, 0.16, 0.42, 0.5);
    disc(g, 0, -0.7, 0.16, 0.45);
    g.fillStyle = main;
    g.beginPath();
    g.moveTo(-0.72, -0.1);
    g.bezierCurveTo(-0.75, -0.55, 0.75, -0.55, 0.72, -0.1);
    g.bezierCurveTo(0.7, 0.45, 0.15, 0.6, 0, 1);
    g.bezierCurveTo(-0.15, 0.6, -0.7, 0.45, -0.72, -0.1);
    g.fill();
    g.fillStyle = paper;
    g.globalAlpha *= 0.85;
    disc(g, -0.3, -0.12, 0.1, 0.2, 0.4);
    g.globalAlpha /= 0.85;
  },
  fist_spoon(g, main, accent, paper) {
    g.fillStyle = g.strokeStyle = accent;
    line(g, [0.05, 0.3, 0.05, -0.55], 0.1);
    disc(g, 0.05, -0.75, 0.2, 0.27);
    g.fillStyle = main;
    box(g, -0.3, 0.3, 0.6, 0.75);
    box(g, -0.42, -0.2, 0.8, 0.6, 0.12);
    box(g, 0.2, -0.05, 0.36, 0.26, 0.1);
    g.strokeStyle = paper;
    for (let i = 1; i < 4; i++) line(g, [-0.42 + i * 0.2, -0.16, -0.42 + i * 0.2, 0.12], 0.035);
  },
  teapot(g, main, accent, paper) {
    g.strokeStyle = accent;
    for (const x of [-0.25, 0.05, 0.35]) {
      g.lineWidth = 0.07;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, -0.55);
      g.bezierCurveTo(x - 0.15, -0.7, x + 0.15, -0.8, x, -0.98);
      g.stroke();
    }
    g.fillStyle = g.strokeStyle = main;
    g.lineWidth = 0.13;
    g.beginPath();
    g.arc(-0.6, 0.25, 0.28, Math.PI * 0.45, Math.PI * 1.55);
    g.stroke();
    disc(g, 0, 0.3, 0.62, 0.52);
    poly(g, [0.45, 0.25, 0.98, -0.25, 0.86, -0.3, 0.4, -0.05]);
    box(g, -0.35, -0.3, 0.7, 0.12, 0.05);
    disc(g, 0, -0.36, 0.09);
    box(g, -0.4, 0.74, 0.8, 0.1, 0.04);
    g.fillStyle = paper;
    g.globalAlpha *= 0.85;
    disc(g, -0.25, 0.15, 0.08, 0.2, 0.5);
    g.globalAlpha /= 0.85;
  },
  rays_crate(g, main, accent, paper) {
    g.fillStyle = main;
    box(g, -0.7, -0.6, 1.4, 1.4, 0.03);
    g.strokeStyle = accent;
    g.lineJoin = 'miter';
    g.lineWidth = 0.1;
    g.strokeRect(-0.6, -0.5, 1.2, 1.2);
    line(g, [-0.6, -0.5, 0.6, 0.7], 0.1);
    g.fillStyle = paper;
    g.font = `900 1.05px ${POSTER_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 0, 0.14);
  },
  sofa(g, main, accent) {
    g.fillStyle = main;
    box(g, -0.8, -0.5, 1.6, 0.8, 0.16);
    box(g, -1, -0.12, 0.34, 0.8, 0.12);
    box(g, 0.66, -0.12, 0.34, 0.8, 0.12);
    g.fillStyle = accent;
    box(g, -0.64, 0.12, 0.62, 0.3, 0.06);
    box(g, 0.02, 0.12, 0.62, 0.3, 0.06);
    g.fillStyle = main;
    box(g, -0.7, 0.4, 1.4, 0.28);
    box(g, -0.86, 0.66, 0.14, 0.18);
    box(g, 0.72, 0.66, 0.14, 0.18);
  },
  plant(g, main, accent, paper) {
    g.fillStyle = main;
    for (const [x, y, r] of [[-0.45, -0.3, -0.7], [0.45, -0.3, 0.7], [-0.22, -0.55, -0.25], [0.22, -0.55, 0.25], [0, -0.3, 0]] as const) {
      disc(g, x, y, 0.2, 0.5, r);
    }
    g.fillStyle = paper;
    disc(g, -0.13, -0.28, 0.1);
    disc(g, 0.13, -0.28, 0.1);
    g.fillStyle = INK.black;
    disc(g, -0.1, -0.26, 0.045);
    disc(g, 0.16, -0.26, 0.045);
    g.fillStyle = accent;
    poly(g, [-0.5, 0.15, 0.5, 0.15, 0.36, 0.95, -0.36, 0.95]);
    box(g, -0.58, 0.08, 1.16, 0.18, 0.04);
  },
};

/** Draws one poster filling a w x h canvas area at the origin. */
export function drawPoster(g: G, art: PosterArt, w: number, h: number): void {
  const paper = INK[art.paper], main = INK[art.main], accent = INK[art.accent];
  const u = Math.min(w, h);
  const m = u * 0.045;
  g.save();
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);

  // Picture area with a sunburst behind the motif.
  const footH = h * 0.11;
  const picH = (h - footH) * 0.6;
  const cx = w / 2, cy = m + picH * 0.52;
  g.save();
  g.beginPath();
  g.rect(m, m, w - 2 * m, picH);
  g.clip();
  g.fillStyle = main;
  g.globalAlpha = 0.16;
  const reach = Math.hypot(w, h);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const b = a + Math.PI / 12;
    poly(g, [cx, cy, cx + Math.cos(a) * reach, cy + Math.sin(a) * reach, cx + Math.cos(b) * reach, cy + Math.sin(b) * reach]);
  }
  g.globalAlpha = 1;
  const s = Math.min(w - 2 * m, picH) * 0.4;
  // The second colour is printed slightly out of register, as cheap presses do.
  for (const [dx, col, alpha] of [[s * 0.05, accent, 0.35], [0, null, 1]] as const) {
    g.save();
    g.translate(cx + dx, cy + dx * 0.6);
    g.scale(s, s);
    g.globalAlpha = alpha;
    MOTIFS[art.motif](g, col ?? main, col ?? accent, col ?? paper);
    g.restore();
  }
  g.restore();

  // Headline.
  const headTop = m + picH + u * 0.02;
  const headH = h - footH - headTop - u * 0.03;
  const fit = fitLines(art.headline, w - 4 * m, headH, (t) => {
    g.font = `900 100px ${POSTER_FONT}`;
    return g.measureText(t).width / 100;
  });
  g.font = `900 ${fit.size}px ${POSTER_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lineH = fit.size * 1.02;
  const y0 = headTop + (headH - lineH * fit.lines.length) / 2 + lineH / 2;
  fit.lines.forEach((t, i) => {
    g.fillStyle = accent;
    g.globalAlpha = 0.3;
    g.fillText(t, cx + fit.size * 0.035, y0 + i * lineH + fit.size * 0.035);
    g.globalAlpha = 1;
    g.fillStyle = main;
    g.fillText(t, cx, y0 + i * lineH);
  });

  // Footer strip.
  g.fillStyle = accent;
  g.fillRect(m, h - footH - m * 0.4, w - 2 * m, footH - m * 0.6);
  const foot = fitLines(art.footer.toUpperCase(), w - 5 * m, (footH - m * 0.6) * 0.62, (t) => {
    g.font = `700 100px ${POSTER_FONT}`;
    return g.measureText(t).width / 100;
  }, 1);
  g.font = `700 ${foot.size}px ${POSTER_FONT}`;
  g.fillStyle = paper;
  g.fillText(foot.lines[0]!, cx, h - footH / 2 - m * 0.7 + footH * 0.02);

  // Frame, then wear: specks of bare paper and of dirt.
  g.strokeStyle = main;
  g.lineWidth = m * 0.35;
  g.strokeRect(m * 0.5, m * 0.5, w - m, h - m);
  const rng = createRng(art.headline.length * 977 + art.footer.length * 31 + 7);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rng() < 0.6 ? paper : INK.darkBrown;
    g.globalAlpha = 0.12 + rng() * 0.3;
    const r = u * (0.002 + rng() * 0.006);
    g.fillRect(rng() * w, rng() * h, r, r * (0.5 + rng()));
  }
  g.restore();
}

export function posterCanvas(index: number, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(w));
  c.height = Math.max(8, Math.round(h));
  drawPoster(c.getContext('2d')!, posterArt(index), c.width, c.height);
  return c;
}

const urls = new Map<string, string>();
/** For the interface: a poster as an image address. */
export function posterDataUrl(index: number, w = 320, h = 480): string {
  const key = `${index}:${w}:${h}`;
  let url = urls.get(key);
  if (!url) urls.set(key, (url = posterCanvas(index, w, h).toDataURL('image/png')));
  return url;
}

const textures = new Map<string, THREE.Texture>();
/** Shared between maps; `aspect` is width / height of the wall space. */
export function posterTexture(index: number, aspect: number): THREE.Texture {
  const a = Math.min(4, Math.max(0.25, aspect));
  const key = `${posterArt(index).headline}:${Math.round(a * 16)}`;
  let tex = textures.get(key);
  if (!tex) {
    const long = 640;
    const c = a >= 1 ? posterCanvas(index, long, long / a) : posterCanvas(index, long * a, long);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.set(key, tex);
  }
  return tex;
}
