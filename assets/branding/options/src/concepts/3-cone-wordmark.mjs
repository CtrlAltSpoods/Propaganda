// Option 3: The Cone. A wordmark plaque where the A is a traffic cone with someone inside it.
import { text, textWidth, capHeight, P, rect, rays, svg, iconTile } from '../lib.mjs';
import { cone } from '../props.mjs';
const ORA = '#f0782d', CRM = '#f3e3c3', CHA = '#2e2b2c', INK = '#141213';

export function logo() {
  const F = 'Bungee-Regular', SF = 'BebasNeue-Regular';
  const size = 300, tr = 8;
  const cap = capHeight(F, size);
  const left = 'PROPERG', right = 'NDER';
  const wl = textWidth(F, left, size, tr), wr = textWidth(F, right, size, tr);
  const coneW = cap * 1.5, coneH = cap * 2.05, gapL = -6, gapR = 0;
  const total = wl + gapL + coneW + gapR + wr;
  const W = Math.ceil(total + 280), H = 1000;
  const x0 = (W - total) / 2, base = 650;
  const word = text(F, left, size, x0, base, { tracking: tr }) + text(F, right, size, x0 + wl + gapL + coneW + gapR, base, { tracking: tr });
  const coneX = x0 + wl + gapL + coneW / 2;
  const sl = 'HIDE IN PLAIN SIGHT', sSize = 96, sTr = 50;
  const sw = textWidth(SF, sl, sSize, sTr);
  const sy = base + 180;
  const ruleY = sy - capHeight(SF, sSize) / 2 - 7, ruleW = (total - sw) / 2 - 56;
  const art =
    rect(0, 0, W, H, CHA, 70) + rect(26, 26, W - 52, H - 52, 'none', 48, `stroke="${CRM}" stroke-width="8"`) +
    P(word, ORA, 'transform="translate(14 14)"') + P(word, CRM) +
    `<g transform="translate(${coneX} ${base + 10})">${cone(coneH, coneW, { slot: INK })}</g>` +
    P(text(SF, sl, sSize, W / 2, sy, { anchor: 'middle', tracking: sTr }), CRM) +
    rect(x0, ruleY, ruleW, 14, ORA) + rect(x0 + total - ruleW, ruleY, ruleW, 14, ORA);
  return svg(W, H, art);
}

export function icon() {
  const inner = rays(512, 600, 1100, 20, '#3a3637') + `<g transform="translate(512 900)">${cone(790, 680, { slot: INK })}</g>`;
  return iconTile(CHA, inner);
}
