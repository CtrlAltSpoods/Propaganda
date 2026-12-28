// Option 8: Props of the World. A raised fist holding a suspicious chair aloft against a red sun. Poster format.
import { text, arcText, textWidth, capHeight, P, rect, circ, poly, rays, star, svg, iconTile, eyes } from '../lib.mjs';
const RED = '#d6332a', CRM = '#f3e3c3', PAPER2 = '#e7d2a6', INK = '#262324';

// Chair seen from the front, standing on (0,0); the rung between the front legs sits at y = -90.
function chair(fill, eyeWhite) {
  return (
    P('M-286 -970Q0 -1034 286 -970L280 -680H-280Z', fill) + // back panel
    P('M-280 -690H-218V-560H-280ZM218 -690H280V-560H218Z', fill) + // posts down to the seat
    P('M-306 -562H306L334 -470H-334Z', fill) + rect(-334, -472, 668, 58, fill) + // seat
    P('M-312 -420H-240L-250 0H-308ZM240 -420H312L308 0H250Z', fill) + // front legs
    P('M-190 -420H-150V-150H-190ZM150 -420H190V-150H150Z', fill) + // back legs
    rect(-270, -118, 540, 56, fill) + // rung
    eyes(0, -816, 66, 216, { white: eyeWhite, dark: fill, look: [0.45, 0.35], lid: 0.3, lidFill: fill })
  );
}
// Fist seen from the front, centred on (0,0), with the forearm running down.
function fist(fill, line) {
  let o = P('M-112 110H112L150 1000H-150Z', fill) + rect(-168, -70, 336, 230, fill, 56);
  for (let i = 0; i < 4; i++) o += rect(-168 + i * 84, -190, 84, 220, fill, 38);
  for (let i = 1; i < 4; i++) o += rect(-168 + i * 84 - 4, -168, 8, 176, line, 4);
  o += `<g transform="rotate(-9)">${rect(-186, 14, 262, 96, fill, 48, `stroke="${line}" stroke-width="9"`)}</g>`;
  o += rect(-168, 20, 30, 80, fill); // tuck the thumb's outline into the edge of the hand
  return o;
}

export function logo() {
  const W = 1500, H = 1900, cx = 750, F = 'PassionOne-Black', SF = 'BebasNeue-Regular';
  const sunY = 760, fistY = 1250;
  const size = ((W - 190) / textWidth(F, 'PROPERGANDER', 100, 3)) * 100, cap = capHeight(F, size);
  const bandY = 1560;
  const art = `<g clip-path="url(#poster)">` + rect(0, 0, W, H, CRM) + rays(cx, sunY, 1900, 28, PAPER2) + circ(cx, sunY, 530, RED) +
    P(arcText(SF, 'PROPS OF THE WORLD, UNITE!', 108, cx, sunY, 574, { tracking: 20 }), INK) +
    `<g transform="translate(${cx} ${fistY + 90}) scale(0.8)">${chair(INK, CRM)}</g>` +
    `<g transform="translate(${cx} ${fistY}) scale(0.8)">${fist(INK, CRM)}</g>` +
    rect(0, bandY, W, H - bandY, INK) + rect(0, bandY, W, 16, RED) +
    P(text(F, 'PROPERGANDER', size, cx, bandY + 64 + cap, { anchor: 'middle', tracking: size * 0.03 }), CRM) +
    P(text(SF, 'YOU HAVE NOTHING TO LOSE BUT YOUR CHAIRS', 62, cx, bandY + 64 + cap + 94, { anchor: 'middle', tracking: 9 }), CRM) +
    '</g>' + rect(26, 26, W - 52, H - 52, 'none', 30, `stroke="${INK}" stroke-width="12"`);
  return svg(W, H, art, `<clipPath id="poster"><rect width="${W}" height="${H}" rx="54"/></clipPath>`);
}

export function icon() {
  const inner = rays(512, 400, 1200, 28, PAPER2) + circ(512, 400, 372, RED) +
    `<g transform="translate(512 836) scale(0.66)">${chair(INK, CRM)}</g><g transform="translate(512 776) scale(0.66)">${fist(INK, CRM)}</g>`;
  return iconTile(CRM, inner);
}
