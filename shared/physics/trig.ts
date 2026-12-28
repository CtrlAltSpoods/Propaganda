/**
 * Sine and cosine built from + - * / only. Math.sin and Math.cos may differ in
 * the last bit between JavaScript engines, which would make a browser's
 * prediction drift from the server; these give the same bits everywhere.
 */
const HALF_PI = 1.5707963267948966;

/** Writes [sin(x), cos(x)] into `out`. Accurate to about 1e-13. */
export function sinCos(x: number, out: [number, number]): void {
  if (!Number.isFinite(x)) x = 0;
  const k = Math.round(x / HALF_PI);
  const t = x - k * HALF_PI; // |t| <= pi/4
  const t2 = t * t;
  const s = t * (1 + t2 * (-1 / 6 + t2 * (1 / 120 + t2 * (-1 / 5040 + t2 * (1 / 362880
    + t2 * (-1 / 39916800 + t2 * (1 / 6227020800)))))));
  const c = 1 + t2 * (-1 / 2 + t2 * (1 / 24 + t2 * (-1 / 720 + t2 * (1 / 40320
    + t2 * (-1 / 3628800 + t2 * (1 / 479001600 + t2 * (-1 / 87178291200)))))));
  switch (((k % 4) + 4) % 4) {
    case 0: out[0] = s; out[1] = c; break;
    case 1: out[0] = c; out[1] = -s; break;
    case 2: out[0] = -s; out[1] = -c; break;
    default: out[0] = -c; out[1] = s; break;
  }
}
