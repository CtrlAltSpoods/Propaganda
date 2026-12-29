/**
 * Work on the people's scanned pictures that sharp cannot be trusted with:
 * which way a normal map's green channel points, and shrinking hair without
 * losing the colour under its transparent parts.
 */

/** Rows from the top, four bytes a pixel. */
export interface Picture {
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * A normal map is the slope of a surface, and the slopes of a real surface
 * fit together: going round any small loop brings you back to the same
 * height. Read with green pointing the wrong way they do not. Returns how
 * badly the slopes fit under each reading; the smaller is the right one.
 */
export function greenLean(p: Picture): { up: number; down: number } {
  const { data, width: w, height: h } = p;
  const slopeX = new Float32Array(w * h), slopeY = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const z = Math.max(0.15, (data[i * 4 + 2]! / 255) * 2 - 1);
    slopeX[i] = -((data[i * 4]! / 255) * 2 - 1) / z;
    slopeY[i] = -((data[i * 4 + 1]! / 255) * 2 - 1) / z;
  }
  let up = 0, down = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      // Along the rows, and up the picture (towards row 0).
      const dYdx = (slopeY[i + 1]! - slopeY[i - 1]!) / 2;
      const dXdup = (slopeX[i - w]! - slopeX[i + w]!) / 2;
      up += (dXdup - dYdx) ** 2;
      down += (dXdup + dYdx) ** 2;
    }
  }
  return { up, down };
}

/** True when green means "this way up the picture", as glTF and three.js expect. */
export function greenPointsUp(p: Picture): boolean {
  const { up, down } = greenLean(p);
  return up <= down;
}

export function flipGreen(p: Picture): Picture {
  const data = new Uint8Array(p.data);
  for (let i = 1; i < data.length; i += 4) data[i] = 255 - data[i]!;
  return { ...p, data };
}

/**
 * Shrinks by a whole factor. Colour is averaged by how solid each pixel is,
 * so clear pixels around a strand of hair do not grey it.
 */
export function shrink(p: Picture, factor: number): Picture {
  if (factor <= 1) return p;
  const w = Math.floor(p.width / factor), h = Math.floor(p.height / factor);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * p.width + x * factor + dx) * 4;
          const alpha = p.data[i + 3]!;
          r += p.data[i]! * alpha;
          g += p.data[i + 1]! * alpha;
          b += p.data[i + 2]! * alpha;
          a += alpha;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) {
        data[o] = Math.round(r / a);
        data[o + 1] = Math.round(g / a);
        data[o + 2] = Math.round(b / a);
      }
      data[o + 3] = Math.round(a / (factor * factor));
    }
  }
  return { data, width: w, height: h };
}

/**
 * Spreads colour outwards into fully clear pixels, `reach` pixels far, so the
 * soft edge of hair blends towards hair colour and not towards black.
 */
export function bleed(p: Picture, reach: number): Picture {
  const { width: w, height: h } = p;
  const data = new Uint8Array(p.data);
  let known = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) known[i] = data[i * 4 + 3]! > 0 ? 1 : 0;
  for (let pass = 0; pass < reach; pass++) {
    const next = new Uint8Array(known);
    let changed = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (known[i]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h || !known[yy * w + xx]) continue;
            const j = (yy * w + xx) * 4;
            r += data[j]!;
            g += data[j + 1]!;
            b += data[j + 2]!;
            n++;
          }
        }
        if (!n) continue;
        data[i * 4] = Math.round(r / n);
        data[i * 4 + 1] = Math.round(g / n);
        data[i * 4 + 2] = Math.round(b / n);
        next[i] = 1;
        changed = true;
      }
    }
    known = next;
    if (!changed) break;
  }
  return { data, width: w, height: h };
}

/** The share of the picture that is neither solid nor clear: hair has plenty, a shirt has none. */
export function softShare(p: Picture): number {
  let soft = 0;
  for (let i = 3; i < p.data.length; i += 4) if (p.data[i]! > 8 && p.data[i]! < 247) soft++;
  return soft / (p.width * p.height);
}

/** What a costume is made of. */
export type Dye = 'fleece' | 'fur';

const DYES: Record<Dye, { colour: [number, number, number]; keep: number; grain: number; streak: number }> = {
  // White fleece: nearly flat, with a little of the cloth's own shading and a fine nap.
  fleece: { colour: [236, 228, 211], keep: 0.22, grain: 0.05, streak: 0 },
  // Black fur: darker, with streaks running down the picture as hair lies.
  fur: { colour: [34, 28, 24], keep: 0.5, grain: 0.22, streak: 0.3 },
};

/**
 * Redraws a body's picture as one cloth all over, for a costume: whatever was
 * printed on the clothes goes, and only their broad light and shade stays.
 * The same picture always gives the same result.
 */
export function dye(p: Picture, kind: Dye): Picture {
  const { colour, keep, grain, streak } = DYES[kind];
  const data = new Uint8Array(p.data.length);
  const noise = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295 - 0.5;
  };
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * 4;
      const light = (p.data[i]! * 0.299 + p.data[i + 1]! * 0.587 + p.data[i + 2]! * 0.114) / 255;
      // Hairs are a few pixels wide and many long.
      const hair = streak ? noise(x >> 1, y >> 5) * streak : 0;
      const k = 1 + (light - 0.5) * keep + noise(x, y) * grain + hair;
      for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round(colour[c]! * k)));
      data[i + 3] = p.data[i + 3]!;
    }
  }
  return { data, width: p.width, height: p.height };
}

/** A rectangle of a picture, in shares of its width and height, so it holds at any size. */
export interface Patch { x: number; y: number; w: number; h: number }

/**
 * Paints over what is printed inside each rectangle with the cloth around it:
 * every pixel is mixed from the four pixels straight out at the rectangle's
 * edges, nearest counting most. Folds running through are kept roughly; a
 * badge, flag or word is gone. Used on colour and normal maps alike.
 */
export function paintOver(p: Picture, patches: Patch[]): Picture {
  const data = new Uint8Array(p.data);
  const at = (x: number, y: number) => (y * p.width + x) * 4;
  for (const r of patches) {
    const x0 = Math.max(1, Math.round(r.x * p.width)), x1 = Math.min(p.width - 2, Math.round((r.x + r.w) * p.width));
    const y0 = Math.max(1, Math.round(r.y * p.height)), y1 = Math.min(p.height - 2, Math.round((r.y + r.h) * p.height));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const fromLeft = x - x0 + 1, fromRight = x1 - x + 1, fromTop = y - y0 + 1, fromBottom = y1 - y + 1;
        const edges: [number, number][] = [
          [at(x0 - 1, y), 1 / fromLeft], [at(x1 + 1, y), 1 / fromRight],
          [at(x, y0 - 1), 1 / fromTop], [at(x, y1 + 1), 1 / fromBottom],
        ];
        const whole = edges.reduce((n, e) => n + e[1], 0);
        const o = at(x, y);
        for (let c = 0; c < 3; c++) data[o + c] = Math.round(edges.reduce((n, [i, k]) => n + p.data[i + c]! * k, 0) / whole);
      }
    }
  }
  return { data, width: p.width, height: p.height };
}
