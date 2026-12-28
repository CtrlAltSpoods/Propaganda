// Option 1: The Lampshade Gander. A goose (a gander) hiding under a lampshade. Horizontal lockup.
import { text, textWidth, capHeight, P, rect, circ, ell, poly, rays, sticker, svg, iconTile } from '../lib.mjs';
const RED = '#d6332a', DRED = '#a82320', CRM = '#f3e3c3', CHA = '#2e2b2c', MUS = '#e8b23d', DMUS = '#c48a1f', ORA = '#f0782d', DORA = '#c9571a', SHADE = '#dccaa3';

// Goose bust in profile around (0,0) = middle of a 430-radius roundel. Faces right.
function goose() {
  const body = `M230 480C235 380 150 300 110 200C85 130 80 40 100 -30C108 -52 120 -62 135 -70C150 -100 152 -140 138 -170C120 -215 80 -232 40 -232C-25 -232 -68 -185 -68 -125C-68 -70 -50 -30 -52 30C-55 120 -120 170 -220 230C-330 290 -400 380 -420 480Z`;
  const shadow = `M230 480C235 380 150 300 110 200C85 130 80 40 100 -30C108 -52 120 -62 135 -70C112 -58 84 -52 62 -56C46 10 52 110 78 200C104 290 160 380 150 480Z`;
  const beak = `M132 -180C200 -184 285 -152 336 -110C275 -90 192 -74 126 -72C146 -100 148 -150 132 -180Z`;
  const beakLow = `M336 -110C275 -90 192 -74 126 -72C133 -82 138 -93 141 -105C212 -100 282 -104 336 -110Z`;
  return (
    P(body, CRM) + P(shadow, SHADE) + P(beak, ORA) + P(beakLow, DORA) +
    ell(176, -152, 9, 5, DORA, 'transform="rotate(16 176 -152)"') +
    circ(76, -126, 26, CHA) + circ(86, -122, 10, CRM)
  );
}
const SH = { cx: 30, cy: -168, rot: -11, bw: 172, tw: 90, h: 218, ry: 36 };
function shadeBack() {
  const { cx, cy, rot, bw, ry } = SH;
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})">${ell(0, 0, bw, ry, '#8f6212')}</g>`;
}
function shadeFront() {
  const { cx, cy, rot, bw, tw, h, ry } = SH;
  const body = `M${-tw} ${-h}L${tw} ${-h}L${bw} 0A${bw} ${ry} 0 0 1 ${-bw} 0Z`;
  const side = `M${tw * 0.3} ${-h}L${tw} ${-h}L${bw} 0A${bw} ${ry} 0 0 1 ${bw * 0.42} ${ry * 0.9}Z`;
  const bandB = `M${-bw} 0A${bw} ${ry} 0 0 0 ${bw} 0L${bw - 13} -34A${bw - 13} ${ry - 2} 0 0 1 ${-bw + 13} -34Z`;
  const bandT = `M${-tw} ${-h}L${tw} ${-h}L${tw + 11} ${-h + 28}A${tw + 11} 18 0 0 1 ${-tw - 11} ${-h + 28}Z`;
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})">
    ${rect(-8, -h - 30, 16, 34, CHA)}${circ(0, -h - 38, 17, CHA)}
    ${P(body, MUS)}${P(side, DMUS)}${P(bandB, RED)}${P(bandT, RED)}
    ${ell(0, -h, tw, 15, '#f6cf6a')}
    <path d="M${-bw + 40} 26V132" stroke="${CHA}" stroke-width="7" fill="none" stroke-dasharray="1 13" stroke-linecap="round"/>${circ(-bw + 40, 148, 14, CHA)}
  </g>`;
}
const bird = () => shadeBack() + goose() + shadeFront();

export function logo() {
  const W = 2520, H = 1040, cx = 510, cy = 560, r = 420;
  const F = 'Anton-Regular', SF = 'BebasNeue-Regular';
  const x0 = 1030, x1 = 2450;
  const tr = 0.03;
  const size = ((x1 - x0) / textWidth(F, 'PROPERGANDER', 100, 100 * tr)) * 100;
  const cap = capHeight(F, size);
  const base = 668;
  const ribbonY = base + 46, ribbonH = 118;
  const strapSize = 100, strapW = textWidth(SF, 'HAVE A', strapSize, 14);
  const strapBase = base - cap - 42;
  const art =
    `<g transform="translate(${cx} ${cy})">${circ(0, 0, r + 24, CHA)}${circ(0, 0, r, RED)}<g clip-path="url(#rc)">${rays(30, -110, r * 2.3, 22, DRED)}</g><g clip-path="url(#rb)"><g transform="translate(0 -40) scale(1.06)">${bird()}</g></g></g>` +
    P(text(SF, 'HAVE A', strapSize, x0 + 2, strapBase, { tracking: 14 }), RED) +
    rect(x0 + strapW + 30, strapBase - capHeight(SF, strapSize) / 2 - 9, x1 - x0 - strapW - 30, 18, RED) +
    P(text(F, 'PROPERGANDER', size, x0, base, { tracking: size * tr }), CHA) +
    poly([[x0, ribbonY], [x1, ribbonY], [x1 - 44, ribbonY + ribbonH / 2], [x1, ribbonY + ribbonH], [x0, ribbonY + ribbonH], [x0 + 44, ribbonY + ribbonH / 2]], RED) +
    P(text(SF, 'NOTHING TO SEE HERE', 90, (x0 + x1) / 2, ribbonY + ribbonH / 2 + capHeight(SF, 90) / 2, { anchor: 'middle', tracking: 15 }), CRM);
  // cream plate behind the lettering so the block holds together on dark backgrounds
  const plate = rect(x0 - 6, strapBase - capHeight(SF, strapSize) - 6, x1 - x0 + 12, ribbonY + ribbonH - strapBase + capHeight(SF, strapSize) + 12, CRM, 4);
  return svg(W, H, sticker(plate + art, 30),
    `<clipPath id="rc"><circle r="${r}"/></clipPath><clipPath id="rb"><path d="M-700 -700H700V0H${r}A${r} ${r} 0 0 1 ${-r} 0H-700Z"/></clipPath>`);
}

export function icon() {
  return iconTile(RED, `<g transform="translate(396 770) scale(1.5)">${rays(30, -110, 1500, 22, DRED)}${bird()}</g>`);
}
