// Option 7: The Crate. Shipping-crate stencil lettering, with someone lifting the lid for a look.
import { text, textWidth, capHeight, P, rect, circ, poly, svg, iconTile, eyes } from '../lib.mjs';
const WOOD = '#d6a868', WOOD2 = '#c89a5a', BATTEN = '#b07f43', LINE = '#96692f', INK = '#2a2420', DARK = '#17120e', RED = '#c9392b', CRM = '#f3e3c3';
const SF = 'SairaStencilOne-Regular';

const nails = (pts, r) => pts.map(([x, y]) => circ(x, y, r, INK, 'opacity="0.75"')).join('');
const upArrow = (x, y, s, fill) => poly([[x, y - s], [x + s * 0.62, y - s * 0.3], [x + s * 0.24, y - s * 0.3], [x + s * 0.24, y + s * 0.5], [x - s * 0.24, y + s * 0.5], [x - s * 0.24, y - s * 0.3], [x - s * 0.62, y - s * 0.3]], fill);

// Crate front from (x0,y0) to (x1,y1) with a lid propped open on the left. Returns {back, front} so eyes can sit between.
function crateParts(x0, y0, x1, y1, lidH, ang, bat, planks) {
  const w = x1 - x0, rise = Math.tan((ang * Math.PI) / 180) * w;
  const back = poly([[x0 + 12, y0 + 6], [x1, y0 + 6], [x0 + 12, y0 - rise]], DARK);
  let front = rect(x0, y0, w, y1 - y0, WOOD);
  const ph = (y1 - y0) / planks;
  for (let i = 0; i < planks; i++) if (i % 2) front += rect(x0, y0 + i * ph, w, ph, WOOD2);
  for (let i = 1; i < planks; i++) front += rect(x0, y0 + i * ph - 3, w, 6, LINE);
  front += rect(x0, y0, bat, y1 - y0, BATTEN) + rect(x1 - bat, y0, bat, y1 - y0, BATTEN) + rect(x0, y0, w, bat * 0.8, BATTEN) + rect(x0, y1 - bat * 0.8, w, bat * 0.8, BATTEN);
  front += rect(x0 + bat - 3, y0 + bat * 0.8, 6, y1 - y0 - bat * 1.6, LINE) + rect(x1 - bat - 3, y0 + bat * 0.8, 6, y1 - y0 - bat * 1.6, LINE) + rect(x0, y0 + bat * 0.8 - 3, w, 6, LINE) + rect(x0, y1 - bat * 0.8 - 3, w, 6, LINE);
  const nr = bat * 0.09, m = bat * 0.5, n = bat * 0.4;
  front += nails([[x0 + m, y0 + n], [x1 - m, y0 + n], [x0 + m, y1 - n], [x1 - m, y1 - n], [x0 + m, (y0 + y1) / 2], [x1 - m, (y0 + y1) / 2], [(x0 + x1) / 2, y0 + n], [(x0 + x1) / 2, y1 - n]], nr);
  const lid = `<g transform="rotate(${ang} ${x1} ${y0})">${rect(x0 - 28, y0 - lidH, w + 56, lidH, BATTEN, 6)}${rect(x0 - 28, y0 - lidH, w + 56, lidH * 0.3, WOOD2, 6)}${rect(x0 - 28, y0 - 9, w + 56, 9, LINE)}${nails([[x0 + m, y0 - lidH / 2], [x1 - m, y0 - lidH / 2], [(x0 + x1) / 2, y0 - lidH / 2]], nr)}</g>`;
  return { back, front, lid };
}

export function logo() {
  const W = 2360, H = 1230, x0 = 130, x1 = 2230, y0 = 330, y1 = 1150, bat = 120;
  const c = crateParts(x0, y0, x1, y1, 112, 3.6, bat, 5);
  const tx0 = x0 + bat + 70, tx1 = x1 - bat - 70;
  const size = ((tx1 - tx0) / textWidth(SF, 'PROPERGANDER', 100, 4)) * 100, cap = capHeight(SF, size);
  const base = 790, row1 = y0 + bat * 0.8 + 66;
  const small = 76, sc = capHeight(SF, small), up = textWidth(SF, 'THIS SIDE UP', small, 10);
  const st = 'DEFINITELY JUST A CRATE', stS = 54, stW = textWidth(SF, st, stS, 4), stC = capHeight(SF, stS);
  const stamp = `<g transform="translate(${tx1 - stW / 2 - 30} ${row1 + sc / 2 + 4}) rotate(-4)">${rect(-stW / 2 - 32, -stC / 2 - 26, stW + 64, stC + 52, 'none', 10, `stroke="${RED}" stroke-width="11"`)}${P(text(SF, st, stS, 0, stC / 2, { anchor: 'middle', tracking: 4 }), RED)}</g>`;
  const art =
    c.back + eyes(600, y0 - 40, 46, 108, { look: [0.55, 0.3], white: CRM, dark: INK }) + c.front + c.lid +
    P(text(SF, 'THIS SIDE UP', small, tx0, row1 + sc, { tracking: 10 }), INK) +
    upArrow(tx0 + up + 80, row1 + sc / 2, 56, INK) + upArrow(tx0 + up + 180, row1 + sc / 2, 56, INK) +
    P(text(SF, 'PROPERGANDER', size, tx0, base, { tracking: size * 0.04 }), INK) +
    P(text(SF, 'HANDLE WITH SUSPICION', small, (tx0 + tx1) / 2, base + 80 + sc, { anchor: 'middle', tracking: 24 }), INK) + stamp;
  return svg(W, H, art);
}

export function icon() {
  const c = crateParts(-140, 400, 1164, 1200, 150, 8, 150, 5);
  const inner = rect(0, 0, 1024, 1024, RED) + c.back + eyes(400, 318, 78, 190, { look: [0.5, 0.3], white: CRM, dark: INK }) + c.front + c.lid +
    P(text(SF, 'P', 470, 512, 960, { anchor: 'middle' }), INK);
  return iconTile(RED, inner);
}
