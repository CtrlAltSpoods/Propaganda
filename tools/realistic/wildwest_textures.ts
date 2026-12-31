/**
 * The Wild West town's painted signs and posters, all in one picture. Drawn
 * here stroke by stroke, so the bake needs no font, then worn down over a scan
 * of old wood.
 */
import sharp from 'sharp';
import { clamp, fbm, lerp, lettering, pick, scan, smooth } from './sculpt.ts';
import { texture } from './fetch.ts';

interface Board { x: number; y: number; w: number; h: number }
export const SIDE = 1024;

export const SIGNS = {
  saloon: { x: 0, y: 0, w: 1024, h: 132 }, store: { x: 0, y: 136, w: 1024, h: 130 }, bank: { x: 0, y: 270, w: 1024, h: 112 }, livery: { x: 0, y: 386, w: 620, h: 116 }, sheriff: { x: 624, y: 386, w: 400, h: 116 },
  smith: { x: 0, y: 506, w: 620, h: 116 }, station: { x: 624, y: 506, w: 400, h: 90 }, tickets: { x: 624, y: 600, w: 300, h: 76 }, jail: { x: 928, y: 600, w: 96, h: 60 },
  boothill: { x: 0, y: 626, w: 400, h: 84 }, water: { x: 404, y: 626, w: 216, h: 84 }, times: { x: 624, y: 680, w: 300, h: 340 }, dancer: { x: 0, y: 714, w: 200, h: 306 },
  wanted1: { x: 204, y: 714, w: 206, h: 151 }, wanted2: { x: 414, y: 714, w: 206, h: 151 }, wanted3: { x: 204, y: 869, w: 206, h: 151 }, wanted4: { x: 414, y: 869, w: 206, h: 151 },
} satisfies Record<string, Board>;
export type SignId = keyof typeof SIGNS;
/** Where a sign is in the picture: left, top, right, bottom, 0 to 1. */
export const SPOTS = Object.fromEntries(Object.entries(SIGNS).map(([k, s]) => [k, [s.x / SIDE, s.y / SIDE, (s.x + s.w) / SIDE, (s.y + s.h) / SIDE]])) as Record<SignId, [number, number, number, number]>;
/** Paper wears otherwise than paint. */
const PAPER = new Set<SignId>(['times', 'dancer', 'wanted1', 'wanted2', 'wanted3', 'wanted4']);

function art(): string {
  const S = SIGNS, cream = '#ecdcb4', ink = '#241812', red = '#8a2016', gold = '#d6a443', paper = '#d9c594';
  const plate = (s: Board, fill: string, edge?: string) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${fill}"/>${edge ? `<rect x="${s.x + 8}" y="${s.y + 8}" width="${s.w - 16}" height="${s.h - 16}" fill="none" stroke="${edge}" stroke-width="4"/><rect x="${s.x + 15}" y="${s.y + 15}" width="${s.w - 30}" height="${s.h - 30}" fill="none" stroke="${edge}" stroke-width="1.5"/>` : ''}`;
  // A second, shifted coat behind the letters gives them the depth sign painters loved.
  const text = (s: Board, t: string, fx: number, fy: number, size: number, color: string, o: { weight?: number; squash?: number; shade?: string } = {}) => {
    const at = (d: number, c: string) => lettering({ text: t, x: s.x + s.w * fx + d, y: s.y + s.h * fy + d, size, color: c, weight: o.weight ?? 1.2, squash: o.squash ?? 0.85 });
    return (o.shade ? at(size * 0.06, o.shade) : '') + at(0, color);
  };
  const star = (x: number, y: number, r: number, fill: string) => `<path fill="${fill}" d="M${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.42 : r; return `${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z"/>`;
  // The town is looking for four suspicious objects.
  const wanted = (s: Board, picture: string, name: string, sum: string) => `${plate(s, paper)}${text(s, 'WANTED', 0.5, 0.15, 25, ink, { weight: 1.35, squash: 1 })}<g transform="translate(${s.x + s.w / 2} ${s.y + s.h * 0.49})">${picture}</g>${text(s, name, 0.5, 0.79, 12, ink, { weight: 1.1, squash: 0.8 })}${text(s, sum, 0.5, 0.92, 13, red, { weight: 1.2 })}`;
  const barrel = `<path fill="#4a3526" d="M-21-29h42q9 29 0 58h-42q-9-29 0-58z"/><path stroke="${ink}" stroke-width="4" d="M-24-17h48M-24 17h48"/>`;
  const chair = `<path fill="none" stroke="#4a3526" stroke-width="6" d="M-15-31v60M-15 2h30v27M-15-26h0M-15-29q15-5 17 0v30M-15-13h16"/>`;
  const cactus = `<path fill="none" stroke="#4a4a2a" stroke-width="12" stroke-linecap="round" d="M0 28v-52M0 8h-18v-18M0 0h18v-16"/>`;
  const bucket = `<path fill="#4a3526" d="M-20-13h40l-6 40h-28z"/><path fill="none" stroke="${ink}" stroke-width="3" d="M-19-13q19-32 38 0M-18 0h36"/>`;
  const dancer = `<g transform="translate(${S.dancer.x + 100} ${S.dancer.y + 158})"><circle r="78" fill="${gold}" opacity=".55"/><path fill="${red}" d="M-9-44h18l5 32q44 22 52 64-56 22-132 0 12-44 52-64z"/><path fill="${cream}" d="M-60 50q60 22 122 0l2 9q-62 24-128 0z"/><circle cy="-60" r="12" fill="#6a4630"/><path fill="none" stroke="#6a4630" stroke-width="7" stroke-linecap="round" d="M-9-38l-36-22M9-38l36-24M-10 62l-10 34M12 62l34 16"/><path fill="${red}" d="M-14-68q14-22 30-2l10-16-2 22z"/></g>`;
  const rows = [['EAST', 'NOON', 'GONE'], ['WEST', '6 20', 'HERE'], ['COAST', '9 45', 'LATE'], ['MINE', 'DAWN', 'MAYBE']];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}"><rect width="${SIDE}" height="${SIDE}" fill="#5a4636"/>
    ${plate(S.saloon, '#3a120d', gold)}${text(S.saloon, 'THE LAST CHANCE SALOON', 0.5, 0.52, 66, gold, { shade: '#120604', weight: 1.35, squash: 0.68 })}
    ${plate(S.store, cream, '#2f4a3a')}${text(S.store, 'GENERAL STORE', 0.5, 0.4, 58, '#2f4a3a', { shade: '#b59a62', weight: 1.35, squash: 0.95 })}${text(S.store, 'DRY GOODS - TOOLS - BEANS', 0.5, 0.8, 19, red, { weight: 1.1, squash: 1 })}
    ${plate(S.bank, '#1f2a24', gold)}${text(S.bank, 'MERCY JUNCTION BANK', 0.5, 0.52, 56, gold, { shade: '#0a0f0c', weight: 1.3, squash: 0.76 })}
    ${plate(S.livery, '#5a2116', cream)}${text(S.livery, 'LIVERY & FEED', 0.5, 0.52, 58, cream, { shade: '#2a0d08', weight: 1.3, squash: 0.76 })}
    ${plate(S.sheriff, '#e4d3aa', ink)}${text(S.sheriff, 'SHERIFF', 0.56, 0.52, 50, ink, { weight: 1.35, squash: 0.8 })}${star(S.sheriff.x + 56, S.sheriff.y + 59, 28, gold)}
    ${plate(S.smith, '#2a2622', '#b9a582')}${text(S.smith, 'BLACKSMITH', 0.5, 0.42, 50, '#d8c49a', { shade: '#0c0a09', weight: 1.35, squash: 0.95 })}${text(S.smith, 'SHOEING - WHEELS - SMALL TALK', 0.5, 0.8, 15, '#d8c49a', { squash: 0.9 })}
    ${plate(S.station, cream, '#2f4a3a')}${text(S.station, 'MERCY JUNCTION', 0.5, 0.52, 34, '#2f4a3a', { weight: 1.35, squash: 0.78 })}
    ${plate(S.tickets, '#2f4a3a', cream)}${text(S.tickets, 'TICKETS', 0.5, 0.52, 34, cream, { weight: 1.3, squash: 1 })}
    ${plate(S.jail, '#e4d3aa')}${text(S.jail, 'JAIL', 0.5, 0.52, 28, ink, { weight: 1.4, squash: 0.85 })}
    ${plate(S.boothill, '#6a5644')}${text(S.boothill, 'BOOT HILL', 0.5, 0.52, 44, '#1c1410', { weight: 1.2, squash: 0.95 })}
    ${plate(S.water, cream)}${text(S.water, 'WATER', 0.5, 0.52, 40, '#2f4a3a', { weight: 1.35, squash: 0.9 })}
    ${plate(S.times, '#26221e', '#8a7350')}${text(S.times, 'TRAINS', 0.5, 0.12, 32, cream, { weight: 1.2 })}${rows.map((r, i) => r.map((t, j) => text(S.times, t, [0.2, 0.5, 0.8][j]!, 0.3 + i * 0.15, 17, j === 2 ? gold : cream, { weight: 1, squash: 0.85 })).join('')).join('')}${text(S.times, 'NO REFUNDS', 0.5, 0.92, 15, '#b9a582', { weight: 1 })}
    ${plate(S.dancer, paper, red)}${dancer}${text(S.dancer, 'TONIGHT', 0.5, 0.12, 27, red, { weight: 1.3, squash: 0.9 })}${text(S.dancer, 'MISS LULU', 0.5, 0.92, 21, ink, { weight: 1.2, squash: 0.85 })}
    ${wanted(S.wanted1, barrel, 'A NERVOUS BARREL', '$500')}${wanted(S.wanted2, chair, 'THE CREEPING CHAIR', '$250')}${wanted(S.wanted3, cactus, 'CACTUS THAT COUGHED', '$900')}${wanted(S.wanted4, bucket, 'ONE BUCKET TOO MANY', '$75')}
  </svg>`;
}

/** Paints the signs, then lets the desert at them. */
export async function signPicture(): Promise<Buffer> {
  const paint = await sharp(Buffer.from(art())).removeAlpha().raw().toBuffer(), wood = await scan(await texture('wood_planks_grey', '1k')), out = Buffer.alloc(SIDE * SIDE * 3);
  const boards = Object.entries(SIGNS) as [SignId, Board][];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const at = (y * SIDE + x) * 3, found = boards.find(([, q]) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h), s = found?.[1], sheet = found && PAPER.has(found[0]);
    // The grain runs along a board.
    const w = pick(wood, y / 520, x / 520), grain = (w.color[0] + w.color[1] + w.color[2]) / 3, rim = s ? Math.min(x - s.x, s.x + s.w - x, y - s.y, s.y + s.h - y) : 0;
    const gone = sheet ? 0 : smooth(0.6, 0.72, fbm(x / 70, y / 26, 4, 5) * 0.8 + (0.42 - grain) * 0.55 + 0.16 * smooth(22, 0, rim)) * 0.9;
    const stain = sheet ? 0.72 + 0.4 * fbm(x / 34, y / 34, 8, 4) - 0.32 * smooth(9, 0, rim) : (0.72 + 0.5 * (fbm(x / 30, y / 120, 8, 4) - 0.25)) * (0.72 + 0.65 * grain);
    for (let k = 0; k < 3; k++) out[at + k] = Math.round(clamp(lerp((paint[at + k]! / 255) * 0.94 * stain + 0.015, w.color[k]! * 0.85, gone)) * 255);
  }
  return sharp(out, { raw: { width: SIDE, height: SIDE, channels: 3 } }).png().toBuffer();
}
