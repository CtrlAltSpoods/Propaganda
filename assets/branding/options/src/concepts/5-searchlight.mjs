// Option 5: The Searchlight. Night-time poster: the O is a searchlight that has just caught a barrel out.
import { text, textWidth, capHeight, P, rect, circ, ell, poly, svg, iconTile, font } from '../lib.mjs';
import { cone, potPlant, floorLamp, barrel, crate, chairFront } from '../props.mjs';
const NIGHT = '#19234a', DEEP = '#0b1024', YEL = '#ffd23f', CRM = '#f3e3c3', RED = '#e2412f', LENS = '#fff6cf', BEAM = '#34467f';
const sil = { body: DEEP, dark: DEEP, band: DEEP, slot: DEEP, withEyes: false };
const plantSil = { pot: DEEP, potDark: DEEP, leafA: DEEP, leafB: DEEP, withEyes: false };

function stars(pts) { return pts.map(([x, y, r]) => circ(x, y, r, CRM, 'opacity="0.7"')).join(''); }

export function logo() {
  const W = 2400, H = 1200, F = 'Staatliches-Regular', SF = 'BebasNeue-Regular';
  const x0 = 170, x1 = 2230, tr = 0.035;
  // the O is a round searchlight, as wide as the letters are tall
  const unit = (s) => textWidth(F, 'PR', s, s * tr) + textWidth(F, 'PERGANDER', s, s * tr) + 2 * s * tr + capHeight(F, s) * 1.02;
  const size = ((x1 - x0) / unit(100)) * 100;
  const cap = capHeight(F, size), base = 140 + cap, lampR = cap * 0.51;
  const wPR = textWidth(F, 'PR', size, size * tr);
  const ox = x0 + wPR + size * tr + lampR, oy = base - cap / 2;
  const word = text(F, 'PR', size, x0, base, { tracking: size * tr }) + text(F, 'PERGANDER', size, ox + lampR + size * tr, base, { tracking: size * tr });
  const ground = 1010, bx = 1330, SL = 'THEY ARE AMONG THE FURNITURE', slw = textWidth(SF, SL, 92, 34);
  const beam = poly([[ox - 70, oy + 20], [ox + 70, oy - 20], [bx + 250, ground + 6], [bx - 250, ground + 6]], BEAM);
  const row =
    `<g transform="translate(300 ${ground})">${floorLamp(DEEP, 2.3)}</g>` +
    `<g transform="translate(620 ${ground})">${chairFront(DEEP, 2.7)}</g>` +
    `<g transform="translate(905 ${ground})">${crate(1.9, { body: DEEP, dark: DEEP })}</g>` +
    `<g transform="translate(1690 ${ground})">${cone(260, 200, sil)}</g>` +
    `<g transform="translate(1940 ${ground})">${potPlant(120, plantSil)}</g>` +
    `<g transform="translate(2190 ${ground})">${crate(1.5, { body: DEEP, dark: DEEP })}</g><g transform="translate(2170 ${ground - 126})">${crate(1.1, { body: DEEP, dark: DEEP })}</g>`;
  const art =
    `<g clip-path="url(#panel)">` + rect(0, 0, W, H, NIGHT) +
    stars([[420, 520, 5], [860, 610, 4], [1500, 560, 5], [1800, 640, 4], [2100, 540, 5], [1180, 520, 3], [230, 700, 4], [1960, 760, 3], [700, 760, 3], [2260, 700, 4]]) +
    beam + ell(bx, ground + 8, 262, 30, YEL, 'opacity="0.55"') + row +
    rect(0, ground, W, H - ground, DEEP) + ell(bx, ground + 8, 262, 30, YEL, 'opacity="0.35"') +
    `<g transform="translate(${bx} ${ground + 6})">${barrel(2.5, { eyesOn: true })}</g>` +
    // sweat drop and startled marks
    P(`M${bx + 150} ${ground - 262}l26 -44l-48 14z M${bx + 176} ${ground - 196}l54 -16l-50 -14z M${bx - 150} ${ground - 262}l-26 -44l48 14z`, YEL) +
    P(word, YEL) + circ(ox, oy, lampR, YEL) + circ(ox, oy, lampR * 0.7, DEEP) + circ(ox, oy, lampR * 0.56, LENS) + circ(ox - lampR * 0.16, oy - lampR * 0.16, lampR * 0.16, '#fff') +
    P(text(SF, SL, 92, W / 2, ground + 124, { anchor: 'middle', tracking: 34 }), CRM) +
    rect(W / 2 - slw / 2 - 200, ground + 86, 140, 12, RED) + rect(W / 2 + slw / 2 + 60, ground + 86, 140, 12, RED) +
    '</g>' + rect(20, 20, W - 40, H - 40, 'none', 44, `stroke="${YEL}" stroke-width="10"`);
  return svg(W, H, art, `<clipPath id="panel"><rect width="${W}" height="${H}" rx="64"/></clipPath>`);
}

export function icon() {
  const g = 820, bx = 540;
  const inner =
    circ(150, 150, 5, CRM) + circ(860, 230, 6, CRM) + circ(700, 110, 4, CRM) + circ(930, 520, 5, CRM) + circ(110, 560, 4, CRM) +
    poly([[-40, -10], [130, -60], [bx + 330, g + 8], [bx - 330, g + 8]], BEAM) +
    rect(0, g, 1024, 300, DEEP) + ell(bx, g + 10, 350, 40, YEL, 'opacity="0.6"') +
    `<g transform="translate(${bx} ${g + 12})">${barrel(5.6, { eyesOn: true })}</g>`;
  return iconTile(NIGHT, inner);
}
