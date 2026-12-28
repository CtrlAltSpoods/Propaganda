// Option 4: The Ministry Seal. An official-looking badge for the Ministry of Plain Sight, with a suspicious pot plant.
import { arcText, P, rect, circ, ell, poly, rays, star, svg, iconTile } from '../lib.mjs';
import { potPlant, leaf } from '../props.mjs';
const NAVY = '#1d2b4f', DNAVY = '#141d38', GOLD = '#e2a93b', CRM = '#f3e3c3', RED = '#d6332a';

function wreath(R, n, a0, a1, len, wid, fill) {
  let o = '';
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / (n - 1)) * Math.PI) / 180;
    const x = s * R * Math.sin(a), y = R * Math.cos(a);
    const dir = (Math.atan2(s * Math.cos(a), Math.sin(a)) * 180) / Math.PI;
    const k = 1 - 0.3 * (i / (n - 1));
    o += leaf(x, y, len * k, wid * k, dir + 38, fill) + leaf(x, y, len * k, wid * k, dir - 38, fill);
  }
  return o;
}
function scallop(R, n, bump, fill) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI, b = ((i + 1) / n) * 2 * Math.PI;
    d += `${i ? '' : `M${R * Math.cos(a)} ${R * Math.sin(a)}`}A${bump} ${bump} 0 0 1 ${R * Math.cos(b)} ${R * Math.sin(b)}`;
  }
  return P(d + 'Z', fill);
}

export function logo() {
  const S = 1700, c = S / 2;
  const art = `<g transform="translate(${c} ${c})">` +
    scallop(792, 44, 62, GOLD) + circ(0, 0, 772, CRM) + circ(0, 0, 750, NAVY) +
    circ(0, 0, 716, 'none', `stroke="${GOLD}" stroke-width="7"`) +
    P(arcText('AlfaSlabOne-Regular', 'PROPERGANDER', 168, 0, 0, 548, { tracking: 12 }), CRM) +
    P(arcText('BebasNeue-Regular', 'MINISTRY OF PLAIN SIGHT', 108, 0, 0, 648, { tracking: 20, top: false }), GOLD) +
    star(-612, 150, 34, GOLD, -76) + star(612, 150, 34, GOLD, 76) +
    circ(0, 0, 500, GOLD) + circ(0, 0, 478, CRM) +
    wreath(385, 9, 20, 138, 120, 30, NAVY) +
    star(0, -372, 52, RED) +
    `<g transform="translate(0 300)">${potPlant(215)}</g>` +
    '</g>';
  return svg(S, S, art);
}

export function icon() {
  const inner = scallop(468, 36, 46, GOLD).replace('<path', '<path transform="translate(512 512)"') + circ(512, 512, 430, CRM) + `<g transform="translate(512 512)"><g transform="translate(0 372)">${potPlant(262)}</g></g>`;
  return iconTile(NAVY, inner);
}
