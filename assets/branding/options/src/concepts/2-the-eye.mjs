// Option 2: The Proper Gander. A watchful eye in a rising sunburst, with a chair caught in the pupil.
import { text, arcText, textWidth, capHeight, P, rect, circ, ell, poly, rays, star, sticker, svg, iconTile } from '../lib.mjs';
import { chairFront } from '../props.mjs';
const TEAL = '#1f6f78', DTEAL = '#123f46', ORA = '#f0782d', CRM = '#f3e3c3', CHA = '#2e2b2c', LTEAL = '#3aa0a8';

// Eye centred on (0,0), w wide.
function eye(w) {
  const h = w * 0.3, ir = w * 0.185;
  const almond = `M${-w / 2} 0C${-w * 0.25} ${-h * 1.05} ${w * 0.25} ${-h * 1.05} ${w / 2} 0C${w * 0.25} ${h * 0.95} ${-w * 0.25} ${h * 0.95} ${-w / 2} 0Z`;
  return (
    P(almond, CHA, `stroke="${CHA}" stroke-width="${w * 0.045}" stroke-linejoin="round"`) + P(almond, CRM) +
    `<g clip-path="url(#eyeclip)">${circ(0, -h * 0.06, ir, DTEAL)}${circ(0, -h * 0.06, ir * 0.86, LTEAL)}${rays(0, -h * 0.06, ir * 0.86, 28, TEAL)}${circ(0, -h * 0.06, ir * 0.56, CHA)}
    <g transform="translate(0 ${-h * 0.06 + ir * 0.37})">${chairFront(CRM, ir * 0.0073)}</g>
    ${P(`M${-w / 2} ${-h}H${w / 2}V${-h * 0.5}C${w * 0.2} ${-h * 0.83} ${-w * 0.2} ${-h * 0.83} ${-w / 2} ${-h * 0.5}Z`, CHA, 'opacity="0.22"')}</g>` +
    `<clipPath id="eyeclip"><path d="${almond}"/></clipPath>`
  );
}

export function logo() {
  const W = 2000, H = 1280, cx = 1000, by = 930, R = 800, rin = 690;
  const F = 'BowlbyOne-Regular', SF = 'BebasNeue-Regular';
  const bx0 = 90, bx1 = 1910, bh = 300;
  const size = ((bx1 - bx0 - 210) / textWidth(F, 'PROPERGANDER', 100, 2)) * 100;
  const cap = capHeight(F, size);
  const dome = (r) => `M${cx - r} ${by}A${r} ${r} 0 0 1 ${cx + r} ${by}Z`;
  const art =
    P(dome(R), CRM) + P(dome(rin), DTEAL) +
    `<g clip-path="url(#dome)">${rays(cx, by - 300, 1400, 44, ORA)}</g>` +
    P(arcText(SF, 'KEEP YOUR EYES PEELED', 80, cx, by, rin + 26, { tracking: 26 }), DTEAL) +
    `<g transform="translate(${cx} ${by - 300})">${eye(940)}</g>` +
    // banner
    poly([[bx0, by - 20], [bx1, by - 20], [bx1 - 70, by - 20 + bh / 2], [bx1, by - 20 + bh], [bx0, by - 20 + bh], [bx0 + 70, by - 20 + bh / 2]], CHA) +
    P(text(F, 'PROPERGANDER', size, cx, by - 20 + bh / 2 + cap / 2, { anchor: 'middle', tracking: size * 0.02 }), CRM) +
    '';
  return svg(W, H, sticker(art, 30), `<clipPath id="dome"><path d="${dome(rin)}"/></clipPath>`);
}

export function icon() {
  const inner = rays(512, 520, 1100, 36, ORA) + `<g transform="translate(512 520)">${eye(900)}</g>`;
  return iconTile(DTEAL, inner);
}
