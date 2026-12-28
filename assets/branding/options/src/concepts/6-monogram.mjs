// Option 6: The Monogram. A slab P on a field badge with someone peering out of the bowl, plus a stacked wordmark.
import { text, textWidth, capHeight, P, rect, circ, star, sticker, svg, iconTile, eyes } from '../lib.mjs';
const OLIVE = '#56653a', DOLIVE = '#333d1e', CRM = '#f3e3c3', RED = '#c9392b', CHA = '#2a2826';

// Slab P in a 640 x 760 box (x from -60).
function bigP(fill, shadow) {
  const outer = 'M-60 0H330A250 250 0 0 1 330 500H184V690H264V760H-60V690H10V70H-60Z';
  const counter = 'M184 150H318A100 100 0 0 1 318 350H184Z';
  return (
    (shadow ? P(outer, shadow, 'transform="translate(22 22)"') : '') + P(outer, fill) + P(counter, CHA) +
    `<g clip-path="url(#pc)">${eyes(292, 262, 50, 116, { look: [0.55, 0.15], lid: 0.36, lidFill: CHA })}</g>`
  );
}
const PCLIP = '<clipPath id="pc"><path d="M184 150H318A100 100 0 0 1 318 350H184Z"/></clipPath>';

export function logo() {
  const W = 2360, H = 1000, F = 'AlfaSlabOne-Regular', SF = 'BebasNeue-Regular';
  const sx = 420, sy = 480;
  const shield = 'M-330 -400H330V130C330 300 170 372 0 440C-170 372 -330 300 -330 130Z';
  const x0 = 880, x1 = 2290;
  const s1 = ((x1 - x0) / textWidth(F, 'PROPER', 100, 2)) * 100, s2 = ((x1 - x0) / textWidth(F, 'GANDER', 100, 2)) * 100;
  const c1 = capHeight(F, s1), c2 = capHeight(F, s2);
  const top = 110, b1 = top + c1, b2 = b1 + 44 + c2;
  const sl = 'LOOK TWICE', sS = 96, sT = 60;
  const sw = textWidth(SF, sl, sS, sT), sBase = b2 + 62 + capHeight(SF, sS), ruleY = sBase - capHeight(SF, sS) / 2 - 7, ruleW = (x1 - x0 - sw) / 2 - 50;
  const plate = rect(x0 - 8, top - 8, x1 - x0 + 16, sBase - top + 16, CRM, 4);
  const art =
    `<g transform="translate(${sx} ${sy})">${P(shield, OLIVE)}${P(shield, 'none', `stroke="${CRM}" stroke-width="10" transform="scale(0.91)"`)}
      <g transform="translate(-142 -322) scale(0.78)">${bigP(CRM, DOLIVE)}</g></g>` +
    P(text(F, 'PROPER', s1, x0, b1, { tracking: s1 * 0.02 }), DOLIVE) + P(text(F, 'GANDER', s2, x0, b2, { tracking: s2 * 0.02 }), RED) +
    P(text(SF, sl, sS, (x0 + x1) / 2, sBase, { anchor: 'middle', tracking: sT }), DOLIVE) +
    rect(x0, ruleY, ruleW, 14, RED) + rect(x1 - ruleW, ruleY, ruleW, 14, RED);
  return svg(W, H, sticker(plate + art, 30), PCLIP);
}

export function icon() {
  return iconTile(OLIVE, `<g transform="translate(250 160) scale(0.93)">${bigP(CRM, DOLIVE)}</g>`).replace('<defs>', '<defs>' + PCLIP);
}
