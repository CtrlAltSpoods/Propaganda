/**
 * The arcade's own drawings: screens in four frames each, so that the game can
 * step through them, lit signs, posters, carpets and the night outside. Every
 * game, name and character here is made up, and all of it is drawn from shapes
 * and the stroke letters of the other maps, so the bake needs no fonts.
 */
import sharp from 'sharp';
import { cells, confetti, grid, icon, path, type Png, type Rect, say, sheet, star, sunset, svg, widthOf, word } from './mall_art.ts';
import { dice } from './market_art.ts';

type P = [number, number];
type Stroke = P[];

const PINK = '#ff3fa4', TEAL = '#1fe0d8', SUN = '#ffc93a', VIOLET = '#8a4dff', BLUE = '#3a7bff', GREEN = '#46f08a', RED = '#ff4040', INK = '#0a0618', CREAM = '#fff4e0', ORANGE = '#ff8a2a';

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number): Stroke => {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 18));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P;
  });
};

/** Neon drawings in a square from 0 to 1, lines only. */
const DRAWINGS = {
  star: [Array.from({ length: 11 }, (_, i): P => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.21 : 0.5; return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]; })],
  joystick: [arc(0.5, 0.82, 0.16, 0.16, 0, 360), [[0.5, 0.66], [0.5, 0.3]], [[0.14, 0.3], [0.86, 0.3], [0.96, 0.04], [0.04, 0.04], [0.14, 0.3]], arc(0.76, 0.17, 0.05, 0.05, 0, 360)],
  ghost: [[[0.1, 0.02], [0.1, 0.6], ...arc(0.5, 0.6, 0.4, 0.38, 180, 0), [0.9, 0.02], [0.74, 0.16], [0.58, 0.02], [0.42, 0.16], [0.26, 0.02], [0.1, 0.16]], arc(0.36, 0.6, 0.07, 0.09, 0, 360), arc(0.64, 0.6, 0.07, 0.09, 0, 360)],
  heart: [[[0.5, 0.06], [0.06, 0.56], ...arc(0.28, 0.7, 0.24, 0.24, 200, 20), ...arc(0.72, 0.7, 0.24, 0.24, 160, -20), [0.5, 0.06]]],
  planet: [arc(0.5, 0.5, 0.3, 0.3, 0, 360), arc(0.5, 0.5, 0.5, 0.14, 200, 520).map(([x, y]): P => [0.5 + (x - 0.5) * 0.95 - (y - 0.5) * 0.3, 0.5 + (y - 0.5) * 0.95 + (x - 0.5) * 0.3])],
  pad: [[[0.3, 0.2], ...arc(0.22, 0.5, 0.2, 0.3, 240, 120), [0.7, 0.8], ...arc(0.78, 0.5, 0.2, 0.3, 60, -60), [0.3, 0.2]], [[0.2, 0.5], [0.36, 0.5]], [[0.28, 0.4], [0.28, 0.6]], arc(0.7, 0.56, 0.035, 0.05, 0, 360), arc(0.8, 0.44, 0.035, 0.05, 0, 360)],
  invader: [[[0.2, 0.3], [0.2, 0.62], [0.32, 0.62], [0.32, 0.76], [0.68, 0.76], [0.68, 0.62], [0.8, 0.62], [0.8, 0.3], [0.68, 0.3], [0.68, 0.44], [0.32, 0.44], [0.32, 0.3], [0.2, 0.3]], [[0.32, 0.76], [0.22, 0.94]], [[0.68, 0.76], [0.78, 0.94]], [[0.2, 0.3], [0.08, 0.14]], [[0.8, 0.3], [0.92, 0.14]], arc(0.42, 0.6, 0.03, 0.04, 0, 360), arc(0.58, 0.6, 0.03, 0.04, 0, 360)],
  cherry: [arc(0.3, 0.26, 0.2, 0.2, 0, 360), arc(0.72, 0.2, 0.2, 0.2, 0, 360), [[0.3, 0.46], [0.56, 0.96], [0.72, 0.4]], [[0.56, 0.96], [0.84, 0.86], [0.7, 0.76], [0.56, 0.96]]],
  crown: [[[0.06, 0.1], [0.94, 0.1], [0.98, 0.78], [0.72, 0.42], [0.5, 0.92], [0.28, 0.42], [0.02, 0.78], [0.06, 0.1]], [[0.1, 0.24], [0.9, 0.24]]],
  arrow: [[[0.02, 0.5], [0.86, 0.5]], [[0.56, 0.82], [0.98, 0.5], [0.56, 0.18]]],
  bolt: [[[0.62, 1], [0.18, 0.44], [0.48, 0.44], [0.36, 0], [0.84, 0.6], [0.52, 0.6], [0.62, 1]]],
  rocket: [[[0.5, 1], [0.3, 0.7], [0.3, 0.28], [0.7, 0.28], [0.7, 0.7], [0.5, 1]], [[0.3, 0.46], [0.1, 0.18], [0.3, 0.28]], [[0.7, 0.46], [0.9, 0.18], [0.7, 0.28]], arc(0.5, 0.62, 0.09, 0.09, 0, 360), [[0.4, 0.22], [0.5, 0], [0.6, 0.22]]],
  coin: [arc(0.5, 0.5, 0.48, 0.48, 0, 360), arc(0.5, 0.5, 0.34, 0.34, 0, 360), [[0.5, 0.72], [0.5, 0.28]], [[0.4, 0.62], [0.5, 0.72]]],
  note: [[[0.3, 0.2], [0.3, 0.92], [0.8, 1], [0.8, 0.3]], arc(0.2, 0.2, 0.1, 0.08, 0, 360), arc(0.7, 0.3, 0.1, 0.08, 0, 360)],
  cup: [[[0.2, 0.96], [0.8, 0.96], [0.68, 0.14], [0.32, 0.14], [0.2, 0.96]], [[0.56, 0.96], [0.66, 1.16]], [[0.26, 0.6], [0.74, 0.6]]],
  ring: [arc(0.5, 0.5, 0.5, 0.5, 0, 360)],
} satisfies Record<string, Stroke[]>;
export type Glyph = keyof typeof DRAWINGS;
/** The lines of a drawing `size` across, its middle at x = 0 and its foot at y = 0. */
export const glyph = (name: Glyph, size: number): Stroke[] => (DRAWINGS[name] as Stroke[]).map((s) => s.map(([a, b]) => [(a - 0.5) * size, b * size]));
const draw = (name: Glyph, x: number, y: number, size: number, colour: string, width = size * 0.07) => path(glyph(name, size), x, y, colour, width);

const sprite = (rows: string[], x: number, y: number, s: number, c: string) => rows.map((r, j) => [...r].map((v, i) => (v === '1' ? `<rect x="${(x + i * s).toFixed(1)}" y="${(y + j * s).toFixed(1)}" width="${s + 0.4}" height="${s + 0.4}" fill="${c}"/>` : '')).join('')).join('');
const GOOSE = [['000110000', '001111000', '001101100', '000111000', '100110001', '111111111', '011111110', '001111100', '000101000'], ['000110000', '001111000', '001101100', '000111000', '000110000', '011111110', '111111111', '101111101', '000101000']];
const TOAST = ['0111111110', '1111111111', '1101111011', '1111111111', '1110000111', '1111111111', '0111111110'];
const LLAMA = ['01100000', '01100000', '01110000', '01111110', '01111111', '01111111', '01000101', '01000101'];
const MOLE = ['00111100', '01111110', '11011011', '11111111', '11100111', '01111110'];

// ------------------------------------------------------------------ screens that move

/** Four games, each in four frames: a game is a column of the sheet, a frame is a row. */
export const GAMES = { goose: 0, toaster: 1, llama: 2, mole: 3 } as const;
export type Game = keyof typeof GAMES;
export const FRAMES = 4;
/** The first frame of a game on the sheet: left, top, right, bottom. The renderer moves it down a row at a time. */
export const frame = (g: Game): Rect => [GAMES[g] / 4, 0, (GAMES[g] + 1) / 4, 1 / FRAMES];

function gameFrame(g: Game, f: number): string {
  const roll = dice(GAMES[g] * 31 + 5);
  const stars = Array.from({ length: 40 }, () => `<rect x="${(roll() * 256).toFixed(0)}" y="${(roll() * 256).toFixed(0)}" width="3" height="3" fill="#7f8fc0"/>`).join('');
  const top = (score: number, c: string) => say(`${score}`, 46, 26, 15, c) + say('HI 99990', 196, 26, 15, c);
  if (g === 'goose') {
    const dx = [0, 10, 20, 10][f]!;
    return `<rect width="256" height="256" fill="#03031a"/>${stars}${top(4200 + f * 50, '#fff')}`
      + [0, 1, 2, 3].map((i) => sprite(GOOSE[f % 2]!, 14 + dx + i * 56, 48, 5, SUN)).join('') + [0, 1, 2, 3].map((i) => sprite(GOOSE[(f + 1) % 2]!, 34 - dx + i * 56, 104, 5, PINK)).join('')
      + `<path d="M${110 + f * 12} 238l12 -30l12 30z" fill="${TEAL}"/><rect x="${120 + f * 12}" y="${178 - f * 34}" width="4" height="18" fill="#fff"/>`;
  }
  if (g === 'toaster') {
    const sway = [0, 8, 0, -8][f]!;
    return `${sunset(`ts${f}`, 256, 256, 44, 92)}<rect y="126" width="256" height="130" fill="#240a4a"/>${grid(256, 126, 256, PINK)}<path d="M114 126L36 256h184L142 126z" fill="#15151f"/>`
      + [0, 1, 2, 3].map((i) => { const t = ((i + f / 4) % 4) / 4, y = 130 + t * t * 126; return `<rect x="${125 - t * 4}" y="${y.toFixed(0)}" width="${6 + t * 8}" height="${8 + t * 26}" fill="#fff"/>`; }).join('')
      + `<g transform="translate(${88 + sway} 196)">${sprite(TOAST, 0, 0, 8, ORANGE)}<rect x="8" y="48" width="18" height="10" fill="#000"/><rect x="54" y="48" width="18" height="10" fill="#000"/></g>${top(880 + f * 10, '#fff')}`;
  }
  if (g === 'llama') {
    const walls = [[16, 44, 224, 8], [16, 44, 8, 196], [232, 44, 8, 196], [16, 232, 224, 8], [56, 84, 60, 8], [140, 84, 60, 8], [56, 84, 8, 60], [192, 84, 8, 60], [96, 124, 64, 8], [56, 184, 60, 8], [140, 184, 60, 8], [124, 132, 8, 52]];
    const dots = Array.from({ length: 11 }, (_, i) => (i * 18 + 36 > 40 + f * 36 + 20 ? `<circle cx="${36 + i * 18}" cy="212" r="3" fill="${CREAM}"/>` : '')).join('');
    return `<rect width="256" height="256" fill="#050518"/>${walls.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="none" stroke="${BLUE}" stroke-width="3"/>`).join('')}${dots}`
      + sprite(LLAMA, 30 + f * 36, 196, 3.4, SUN) + sprite(MOLE, 196 - f * 22, 60, 3.2, PINK) + sprite(MOLE, 70, 150 - f * 12, 3.2, TEAL)
      + `<path d="M${24} ${110 + f * 20}h208" stroke="${RED}" stroke-width="2" opacity=".8"/>${top(15300 + f * 10, SUN)}`;
  }
  const well = [[0, 9, VIOLET], [1, 9, VIOLET], [2, 9, TEAL], [3, 9, TEAL], [4, 9, SUN], [6, 9, PINK], [7, 9, PINK], [0, 8, GREEN], [1, 8, GREEN], [2, 8, GREEN], [4, 8, SUN], [6, 8, RED], [7, 8, PINK], [0, 7, ORANGE], [4, 7, SUN], [7, 7, BLUE], [7, 6, BLUE]] as const;
  const piece = [[0, 0], [1, 0], [1, 1], [2, 1]].map(([i, j]) => `<rect x="${42 + (3 + i!) * 18}" y="${44 + (f + j!) * 18 + f * 4}" width="17" height="17" fill="${[TEAL, SUN, PINK, GREEN][f]}"/>`).join('');
  return `<rect width="256" height="256" fill="#0c0420"/><rect x="38" y="40" width="152" height="188" fill="#000" stroke="${VIOLET}" stroke-width="4"/>`
    + well.map(([i, j, c]) => `<rect x="${42 + i * 18}" y="${44 + j * 18}" width="17" height="17" fill="${c}"/>`).join('') + piece
    + sprite(MOLE, 202, 60, 5, SUN) + say('LV', 222, 150, 16, '#fff') + say(`${3 + f}`, 222, 180, 22, TEAL) + say(`${700 + f * 40}`, 222, 216, 12, '#fff', 56);
}

export const screenSheet = (): Promise<Png> => svg(1024, 1024, (Object.keys(GAMES) as Game[]).map((g) => [0, 1, 2, 3].map((f) => `<svg x="${GAMES[g] * 256}" y="${f * 256}" width="256" height="256" viewBox="0 0 256 256">${gameFrame(g, f)}</svg>`).join('')).join(''));

/** The screen of the giant machine in the hall: four wide frames, one above the other. */
export const bigScreen = (): Promise<Png> => {
  const roll = dice(77);
  const stars = Array.from({ length: 60 }, () => [roll() * 512, roll() * 110, 1.5 + roll() * 2]);
  const one = (f: number) => `<defs><linearGradient id="t${f}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TEAL}"/><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="${PINK}"/></linearGradient></defs>`
    + `<rect width="512" height="256" fill="#0a0428"/><circle cx="256" cy="118" r="86" fill="#ff7a3c"/><circle cx="256" cy="118" r="86" fill="${PINK}" opacity=".45"/>${[0, 1, 2, 3].map((i) => `<rect x="170" y="${130 + i * 17}" width="172" height="${4 + i * 2}" fill="#0a0428"/>`).join('')}`
    + stars.map(([x, y, r], i) => `<circle cx="${x!.toFixed(0)}" cy="${y!.toFixed(0)}" r="${(i % 4 === f ? r! * 1.5 : r!).toFixed(1)}" fill="#fff" opacity="${i % 4 === f ? 1 : 0.55}"/>`).join('')
    + `<rect y="176" width="512" height="80" fill="#1a0840"/>${Array.from({ length: 17 }, (_, i) => `<path d="M256 176L${-256 + i * 64} 256" stroke="${VIOLET}" stroke-width="2"/>`).join('')}${[0, 1, 2, 3].map((i) => { const t = (i + f / 4) / 4; return `<path d="M0 ${(176 + t * t * 80).toFixed(0)}h512" stroke="${VIOLET}" stroke-width="2"/>`; }).join('')}`
    + path(word('HYPERGLOW', 62, 0.2), 258, 114, '#1a0440', 17) + `<g stroke="url(#t${f})">${path(word('HYPERGLOW', 62, 0.2), 256, 110, 'inherit', 11).replace('stroke="inherit"', '')}</g>`
    + [0, 1, 2, 3, 4].map((i) => sprite(GOOSE[(i + f) % 2]!, 40 + i * 92 + f * 10, 150, 4, [SUN, TEAL, PINK, GREEN, SUN][i]!)).join('')
    + say('INSERT COIN', 256, 236, 20, f % 2 ? SUN : '#fff', 300) + draw('arrow', 120 + (f % 2) * 6, 219, 22, SUN, 4);
  return svg(512, 1024, [0, 1, 2, 3].map((f) => `<svg y="${f * 256}" width="512" height="256" viewBox="0 0 512 256">${one(f)}</svg>`).join(''));
};

/** Words in lamps that run round the hall. Repeats from end to end. */
export const ticker = (): Promise<Png> => {
  const text = 'HIGH SCORE 999990 - INSERT COIN - PLAYER ONE READY - WIN TICKETS - ';
  const w = widthOf(text, 34, 0.3), s = 1024 / (w + 34 * 0.3);
  const dots = Array.from({ length: 256 }, (_, i) => `<rect x="${i * 4 + 3}" width="1" height="64" fill="#000"/>`).join('') + Array.from({ length: 16 }, (_, j) => `<rect y="${j * 4 + 3}" width="1024" height="1" fill="#000"/>`).join('');
  return svg(1024, 64, `<rect width="1024" height="64" fill="#070310"/><g transform="translate(0 0) scale(${s.toFixed(4)} 1)">${path(word(text, 34, 0.3), (w + 34 * 0.3) / 2, 49, SUN, 6)}</g>${dots}`);
};

/** Lamps that chase each other along a strip: bright heads with fading tails. Repeats. */
export async function chase(): Promise<Png> {
  const W = 256, H = 16, data = Buffer.alloc(W * H * 3);
  for (let x = 0; x < W; x++) {
    const t = (x % 64) / 64, v = Math.round(255 * (0.06 + 0.94 * t ** 3));
    for (let y = 0; y < H; y++) data.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3);
  }
  return new Uint8Array(await sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer());
}

// ------------------------------------------------------------------ lit signs

export const SIGNS = cells({
  goose: [0, 0, 4, 1], toaster: [4, 0, 8, 1], llama: [0, 1, 4, 2], mole: [4, 1, 8, 2],
  comet: [0, 2, 2, 4], stomp: [2, 2, 4, 4], hoop: [4, 2, 6, 4], wheel: [6, 2, 8, 4],
  prizes: [0, 4, 4, 5], tokens: [4, 4, 8, 5], bar: [0, 5, 4, 6], warp: [4, 5, 8, 6],
  scores: [0, 6, 2, 8], menu: [2, 6, 4, 8], skee: [4, 6, 6, 7], patrol: [6, 6, 8, 7], ticket: [4, 7, 5, 8], change: [5, 7, 6, 8], exit: [6, 7, 7, 8], staff: [7, 7, 8, 8],
} satisfies Record<string, Rect>);

export const signSheet = (): Promise<Png> => sheet(SIGNS, 1024, (() => {
  const roll = dice(13);
  const top = (t: string, a: string, b: string, ink: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${a}"/>${[0, 1, 2, 3, 4].map((i) => `<path d="M${i * 130 - 60} ${h}L${i * 130 + 20} 0h40L${i * 130 - 20} ${h}z" fill="${b}"/>`).join('')}${say(t, w / 2 + 4, 96, 58, '#000', w - 62)}${say(t, w / 2, 92, 58, ink, w - 62)}`;
  const band = (t: string, pic: Glyph, back: string, ink: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${back}"/><rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="none" stroke="${ink}" stroke-width="4"/>${draw(pic, 70, 104, 80, ink)}${say(t, 310, 90, 56, ink, 350)}`;
  const small = (t: string, back: string, ink: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${back}"/>${say(t, w / 2, 82, 38, ink, w - 22)}`;
  return {
    goose: top('GRAVITY GOOSE', '#141c8a', '#2438d0', SUN), toaster: top('TURBO TOASTER', '#8a1470', '#c62aa0', '#8ff6ff'), llama: top('LASER LLAMA', '#0c5a52', '#12907e', '#fff'), mole: top('MECHA MOLE', '#5a2a08', '#a04c10', SUN),
    comet: (w, h) => `<rect width="${w}" height="${h}" fill="#120636"/>${Array.from({ length: 30 }, () => star(roll() * w, roll() * h, 2 + roll() * 4, '#fff')).join('')}<path d="M30 60q90 -40 170 60" stroke="${TEAL}" stroke-width="16" fill="none" stroke-linecap="round" opacity=".7"/><circle cx="188" cy="118" r="34" fill="${SUN}"/><path d="M162 96l-8 -22l22 10zM214 96l8 -22l-22 10z" fill="${SUN}"/><circle cx="176" cy="114" r="5"/><circle cx="200" cy="114" r="5"/><path d="M180 130q8 6 16 0" stroke="#000" stroke-width="3" fill="none"/>${say('COMET', w / 2, 200, 44, PINK, 220)}${say('CAT', w / 2, 244, 36, '#fff', 200)}`,
    stomp: (w, h) => `<rect width="${w}" height="${h}" fill="#2a0a5a"/>${confetti(w, h, 22, 6, [PINK, TEAL, SUN], 15)}${star(128, 100, 74, PINK)}${star(128, 100, 50, '#fff')}${say('STOMP', w / 2, 204, 46, SUN, 220)}${say('STAR', w / 2, 246, 38, TEAL, 200)}`,
    hoop: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/><rect x="8" y="8" width="${w - 16}" height="${h - 16}" fill="none" stroke="${RED}" stroke-width="10"/><rect x="78" y="96" width="100" height="78" fill="none" stroke="${RED}" stroke-width="8"/>${say('HOOP LOOP', w / 2, 70, 34, INK, 210)}<circle cx="128" cy="212" r="26" fill="${ORANGE}"/><path d="M102 212h52M128 186v52" stroke="#000" stroke-width="3"/>`,
    wheel: (w) => { const c = [PINK, SUN, TEAL, VIOLET, GREEN, ORANGE, BLUE, RED], r = w / 2 - 4; return `<rect width="${w}" height="${w}" fill="#000"/>${c.map((k, i) => { const a = (i / 8) * 6.2832, b = ((i + 1) / 8) * 6.2832, m = (a + b) / 2; return `<path d="M128 128L${128 + Math.cos(a) * r} ${128 + Math.sin(a) * r}A${r} ${r} 0 0 1 ${128 + Math.cos(b) * r} ${128 + Math.sin(b) * r}z" fill="${k}"/>${say(`${[5, 50, 10, 500, 5, 100, 20, 250][i]}`, 128 + Math.cos(m) * r * 0.66, 128 + Math.sin(m) * r * 0.66 + 9, 20, '#000', 50, 0.2)}`; }).join('')}<circle cx="128" cy="128" r="22" fill="#fff"/>${star(128, 128, 16, SUN)}`; },
    prizes: band('PRIZES', 'crown', '#ffd23a', '#3a0a5a'), tokens: band('TOKENS', 'coin', '#0c1a5a', SUN), bar: band('BYTE BAR', 'cup', '#ff3fa4', '#fff'), warp: band('WARP TUNNEL', 'arrow', '#060214', TEAL),
    scores: (w, h) => `<rect width="${w}" height="${h}" fill="#04020c"/>${say('TOP TEN', w / 2, 34, 24, PINK, 200)}${['ZED', 'MOO', 'PIP', 'ACE', 'YAK', 'BOP', 'JAM', 'OWL'].map((n, i) => say(`${i + 1}`, 22, 68 + i * 24, 14, '#8a8ab0') + say(n, 78, 68 + i * 24, 14, [SUN, '#fff', TEAL][i % 3]!) + say(`${99990 - i * 7340 - Math.floor(roll() * 900) * 10}`, 190, 68 + i * 24, 14, GREEN)).join('')}`,
    menu: (w, h) => `<rect width="${w}" height="${h}" fill="#1a0a30"/><rect width="${w}" height="50" fill="${PINK}"/>${say('SNACKS', w / 2, 40, 28, '#fff', 200)}${['PIXEL FRIES', 'MEGA NACHOS', 'BLUE SLUSH', 'HOT DOG 64', 'POP ROCKETS'].map((d, i) => path(word(d, 14, 0.3), 22 + widthOf(d, 14, 0.3) / 2, 90 + i * 34, CREAM, 2.6) + path(word(`${2 + i}`, 15, 0.3), 226, 90 + i * 34, SUN, 2.8)).join('')}`,
    skee: top('ROLL-O-RAMA', '#0c3a8a', '#1a5ad0', '#fff'), patrol: top('MOLE PATROL', '#1c6a1c', '#2a9a2a', SUN),
    ticket: small('TICKETS', '#e02a50', '#fff'), change: small('CHANGE', '#1a8a4a', '#fff'), exit: small('EXIT', '#0a7a44', '#eafff2'), staff: small('STAFF', '#2a2a36', SUN),
  };
})());

// ------------------------------------------------------------------ printed things, lit by the room

export const PRINT = cells({
  poster1: [0, 0, 2, 3], poster2: [2, 0, 4, 3], poster3: [4, 0, 6, 3], poster4: [6, 0, 8, 3],
  side0: [0, 3, 1, 5], side1: [1, 3, 2, 5], side2: [2, 3, 3, 5], side3: [3, 3, 4, 5],
  pinfield: [4, 3, 6, 7], hockey: [6, 3, 8, 4], skee: [6, 4, 7, 7], pad: [7, 4, 8, 5], rings: [7, 5, 8, 6], plain: [7, 6, 8, 7],
  moles: [0, 5, 2, 6], carton: [2, 5, 3, 6], tag: [3, 5, 4, 6], banner: [0, 6, 4, 7], tickets: [0, 7, 2, 8], board: [2, 7, 4, 8], keys: [4, 7, 6, 8], dial: [6, 7, 7, 8], grille: [7, 7, 8, 8],
} satisfies Record<string, Rect>);

export const printSheet = (): Promise<Png> => sheet(PRINT, 1024, (() => {
  const roll = dice(53), edge = (w: number, h: number, body: string, c = '#fff') => `${body}<rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="none" stroke="${c}" stroke-width="8"/>`;
  const side = (a: string, b: string, pic: Glyph, c: string) => (w: number, h: number) => `<rect width="${w}" height="${h}" fill="${a}"/><path d="M0 ${h}L${w} ${h * 0.45}V${h}z" fill="${b}"/><path d="M0 ${h * 0.5}L${w} ${h * 0.1}v20L0 ${h * 0.5 + 20}z" fill="${c}"/>${draw(pic, w / 2, h * 0.5, 84, c, 8)}`;
  return {
    poster1: (w, h) => edge(w, h, `${sunset('ap1', w, h, 80, 150)}<rect y="230" width="${w}" height="154" fill="#1a0840"/>${grid(w, 230, h, TEAL)}${say('GAME ON', w / 2, 316, 40, '#fff', 210)}${say('ALL NIGHT', w / 2, 362, 28, SUN, 200)}`),
    poster2: (w, h) => edge(w, h, `<rect width="${w}" height="${h}" fill="#0c0c3a"/>${Array.from({ length: 26 }, () => star(roll() * w, roll() * 240, 3 + roll() * 5, '#fff')).join('')}${sprite(GOOSE[0]!, 60, 90, 15, SUN)}${say('GRAVITY', w / 2, 300, 38, PINK, 214)}${say('GOOSE', w / 2, 350, 40, '#fff', 200)}`, PINK),
    poster3: (w, h) => edge(w, h, `<rect width="${w}" height="${h}" fill="${SUN}"/>${confetti(w, h, 26, 9, [PINK, VIOLET, '#fff'], 18)}<circle cx="128" cy="150" r="80" fill="${VIOLET}"/>${draw('crown', 128, 196, 110, '#fff', 10)}${say('TUESDAY', w / 2, 296, 36, INK, 210)}${say('TOURNAMENT', w / 2, 344, 28, INK, 214)}`, INK),
    poster4: (w, h) => edge(w, h, `<rect width="${w}" height="${h}" fill="#0a3a36"/>${draw('ghost', 128, 236, 170, TEAL, 12)}${say('BEAT THE', w / 2, 300, 30, '#fff', 210)}${say('HIGH SCORE', w / 2, 346, 30, SUN, 214)}`, TEAL),
    side0: side('#141c8a', '#0c1050', 'star', SUN), side1: side('#8a1470', '#4a0a40', 'bolt', '#8ff6ff'), side2: side('#0c5a52', '#06302c', 'ghost', '#fff'), side3: side('#5a2a08', '#2c1404', 'invader', SUN),
    pinfield: (w, h) => `<rect width="${w}" height="${h}" fill="#1a0a4a"/>${Array.from({ length: 30 }, () => star(roll() * w, roll() * h, 2 + roll() * 3, '#8a8ad0')).join('')}<path d="M30 ${h - 40}V120q0 -96 98 -96t98 96v${h - 160}" stroke="${TEAL}" stroke-width="8" fill="none"/>${[[80, 130, PINK], [176, 130, SUN], [128, 200, GREEN]].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="26" fill="${c}"/><circle cx="${x}" cy="${y}" r="15" fill="#fff"/>`).join('')}${[0, 1, 2, 3, 4].map((i) => `<circle cx="${56 + i * 36}" cy="290" r="9" fill="${[RED, SUN, GREEN, TEAL, PINK][i]}"/>`).join('')}<path d="M40 400l60 44M216 400l-60 44" stroke="${RED}" stroke-width="14" stroke-linecap="round"/><path d="M52 340l34 40M204 340l-34 40" stroke="${SUN}" stroke-width="10" stroke-linecap="round"/>${say('COMET CAT', w / 2, 96, 22, '#fff', 150)}`,
    hockey: (w, h) => `<rect width="${w}" height="${h}" fill="#eef4ff"/><rect x="5" y="5" width="${w - 10}" height="${h - 10}" fill="none" stroke="${RED}" stroke-width="4"/><path d="M${w / 2} 5v${h - 10}" stroke="${RED}" stroke-width="4"/><circle cx="${w / 2}" cy="${h / 2}" r="26" fill="none" stroke="${BLUE}" stroke-width="4"/><path d="M5 ${h / 2 - 26}a26 26 0 0 1 0 52M${w - 5} ${h / 2 - 26}a26 26 0 0 0 0 52" fill="none" stroke="${BLUE}" stroke-width="4"/>`,
    skee: (w, h) => `<rect width="${w}" height="${h}" fill="#1a3a8a"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${i * 16}" width="2" height="${h}" fill="#0c2260"/>`).join('')}<path d="M10 ${h - 20}h108" stroke="#fff" stroke-width="5"/><path d="M64 ${h - 60}v-110M44 ${h - 140}l20 -34l20 34" stroke="${SUN}" stroke-width="7" fill="none"/>`,
    pad: (w, h) => `<rect width="${w}" height="${h}" fill="#101018"/>${[[64, 22, 0], [106, 64, 90], [64, 106, 180], [22, 64, 270]].map(([x, y, a], i) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="-19" y="-19" width="38" height="38" rx="4" fill="${[PINK, TEAL, PINK, TEAL][i]}"/><path d="M0 -12l11 13h-6v10h-10v-10h-6z" fill="#fff"/></g>`).join('')}<rect x="45" y="45" width="38" height="38" rx="4" fill="#2a2a3a"/>`,
    rings: (w) => `<rect width="${w}" height="${w}" fill="#101a4a"/>${[[64, 100, 30, '10'], [64, 54, 18, '50']].map(([x, y, r, t]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="5"/>${say(`${t}`, Number(x), Number(y) + 6, 12, SUN)}`).join('')}${[[22, 22], [106, 22]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="${RED}" stroke-width="5"/>`).join('')}`,
    plain: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/>`,
    moles: (w, h) => `<rect width="${w}" height="${h}" fill="#2a8a2a"/>${confetti(w, h, 18, 14, ['#3aa83a', '#1c6a1c'], 12)}${[0, 1, 2, 3, 4, 5].map((i) => `<ellipse cx="${44 + (i % 3) * 84}" cy="${36 + Math.floor(i / 3) * 56}" rx="26" ry="15" fill="#0a1a0a"/>`).join('')}`,
    carton: (w, h) => `<rect width="${w}" height="${h}" fill="#c49a6a"/><rect y="56" width="${w}" height="14" fill="#e0c8a0"/><path d="M20 24l10 -12l10 12M30 12v28" stroke="#5a3a1c" stroke-width="4" fill="none"/>${say('PRIZES', 84, 110, 14, '#5a3a1c', 70)}`,
    tag: (w, h) => `<rect width="${w}" height="${h}" fill="${SUN}"/>${star(64, 52, 44, '#fff')}${say('500', w / 2, 66, 28, RED, 70, 0.2)}${say('TICKETS', w / 2, 114, 15, INK, 110)}`,
    banner: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${i * 64} 0h64l-32 46z" fill="${[PINK, TEAL, SUN, VIOLET][i % 4]}"/>`).join('')}${say('HAPPY BIRTHDAY', w / 2, 112, 44, VIOLET, 470)}`,
    tickets: (w, h) => `<rect width="${w}" height="${h}" fill="#ffd23a"/>${[0, 1, 2, 3].map((i) => `<g transform="translate(${i * 64} 0)"><rect x="2" y="6" width="60" height="${h - 12}" fill="none" stroke="#a06a00" stroke-width="2" stroke-dasharray="4 3"/>${star(32, 42, 15, RED)}${say('1', 32, 100, 22, RED)}</g>`).join('')}`,
    board: (w, h) => `<rect width="${w}" height="${h}" fill="#b48a5a"/>${[0, 1, 2, 3].map((i) => `<rect x="${10 + i * 62}" y="${14 + (i % 2) * 14}" width="50" height="${62 + (i % 3) * 12}" fill="${['#fff6a0', '#d8ecff', '#ffd8e4', '#e6ffd8'][i]}"/>${[0, 1, 2].map((k) => `<rect x="${16 + i * 62}" y="${30 + (i % 2) * 14 + k * 13}" width="${36 - k * 7}" height="4" fill="#667"/>`).join('')}<circle cx="${35 + i * 62}" cy="${20 + (i % 2) * 14}" r="4" fill="${RED}"/>`).join('')}`,
    keys: (w, h) => `<rect width="${w}" height="${h}" fill="#22222c"/>${[0, 1, 2, 3].map((j) => Array.from({ length: 12 }, (_, i) => `<rect x="${8 + i * 20 + j * 3}" y="${12 + j * 26}" width="16" height="20" rx="3" fill="${(i + j) % 7 === 0 ? PINK : '#d8d8e4'}"/>`).join('')).join('')}`,
    dial: (w) => `<rect width="${w}" height="${w}" fill="#3a3a44"/><circle cx="64" cy="64" r="50" fill="#16161c"/>${Array.from({ length: 24 }, (_, i) => `<path d="M64 64m${Math.cos(i * 0.2618) * 40} ${Math.sin(i * 0.2618) * 40}l${Math.cos(i * 0.2618) * 8} ${Math.sin(i * 0.2618) * 8}" stroke="#fff" stroke-width="${i % 6 ? 1.5 : 4}"/>`).join('')}<circle cx="64" cy="64" r="22" fill="#8a8a96"/>`,
    grille: (w, h) => `<rect width="${w}" height="${h}" fill="#16161c"/>${Array.from({ length: 12 }, (_, j) => Array.from({ length: 12 }, (_, i) => `<circle cx="${9 + i * 10}" cy="${9 + j * 10}" r="2.6" fill="#000"/>`).join('')).join('')}`,
  };
})(), '#fff');

// ------------------------------------------------------------------ floors, ceilings, what is outside

/** The balcony's carpet: planets and stars against deep blue. Repeats. */
export const starCarpet = (): Promise<Png> => {
  const roll = dice(29), S = 1024, wrap = (x: number, y: number, r: number, body: (x: number, y: number) => string) => [-S, 0, S].flatMap((dx) => [-S, 0, S].map((dy) => [x + dx, y + dy] as P)).filter(([p, q]) => p > -r && p < S + r && q > -r && q < S + r).map(([p, q]) => body(p, q)).join('');
  const things = Array.from({ length: 90 }, (_, i) => {
    const x = roll() * S, y = roll() * S, c = ['#ff3fa4', '#1fd0c8', '#ffc93a', '#8a4dff', '#46d07a'][i % 5]!, r = 14 + roll() * 22;
    return wrap(x, y, r * 3, (p, q) => (i % 3 === 0 ? `<circle cx="${p.toFixed(0)}" cy="${q.toFixed(0)}" r="${r.toFixed(0)}" fill="none" stroke="${c}" stroke-width="7"/><ellipse cx="${p.toFixed(0)}" cy="${q.toFixed(0)}" rx="${(r * 1.9).toFixed(0)}" ry="${(r * 0.5).toFixed(0)}" fill="none" stroke="${c}" stroke-width="5" transform="rotate(-20 ${p.toFixed(0)} ${q.toFixed(0)})"/>` : i % 3 === 1 ? star(p, q, r, c) : `<path d="M${(p - r).toFixed(0)} ${q.toFixed(0)}q${(r / 2).toFixed(0)} ${(-r).toFixed(0)} ${r.toFixed(0)} 0t${r.toFixed(0)} 0" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/>`));
  }).join('');
  const dust = Array.from({ length: 500 }, () => `<circle cx="${(roll() * S).toFixed(0)}" cy="${(roll() * S).toFixed(0)}" r="${(1 + roll() * 2.5).toFixed(1)}" fill="#5a6ad0"/>`).join('');
  return svg(S, S, `<rect width="${S}" height="${S}" fill="#0c1038"/>${dust}${things}`);
};

/** The hall's floor: black polished tiles with a fleck in them. Repeats. */
export const blackTiles = (): Promise<Png> => {
  const roll = dice(83);
  return svg(512, 512, `<rect width="512" height="512" fill="#0b0a12"/>${Array.from({ length: 900 }, () => `<circle cx="${(roll() * 512).toFixed(1)}" cy="${(roll() * 512).toFixed(1)}" r="${(0.5 + roll() * 1.4).toFixed(1)}" fill="${['#3a3a5a', '#5a4a7a', '#2a4a5a'][Math.floor(roll() * 3)]}"/>`).join('')}<path d="M0 0H512M0 256H512M0 0V512M256 0V512" stroke="#1c1a2c" stroke-width="4"/>`);
};

/** The hall's ceiling, far up in the dark: stars, and a grid of thin light. Repeats. */
export const starCeiling = (): Promise<Png> => {
  const roll = dice(101);
  return svg(512, 512, `<rect width="512" height="512" fill="#03020a"/>${Array.from({ length: 220 }, () => { const r = roll() < 0.08 ? 3 : 1 + roll() * 1.2; return `<circle cx="${(roll() * 512).toFixed(0)}" cy="${(roll() * 512).toFixed(0)}" r="${r.toFixed(1)}" fill="${['#fff', '#bcd0ff', '#ffd0f0'][Math.floor(roll() * 3)]}"/>`; }).join('')}<path d="M0 2H512M2 0V512" stroke="#6a2ad0" stroke-width="3"/><path d="M0 258H512M258 0V512" stroke="#2a1a6a" stroke-width="2"/>`);
};

/** Squares of coloured light to dance on. Repeats. */
export const danceTiles = (): Promise<Png> => {
  const c = [PINK, TEAL, VIOLET, SUN, BLUE, PINK, GREEN, VIOLET, TEAL, SUN, PINK, BLUE, VIOLET, GREEN, TEAL, PINK];
  return svg(256, 256, `<rect width="256" height="256" fill="#000"/>${c.map((k, i) => `<rect x="${(i % 4) * 64 + 3}" y="${Math.floor(i / 4) * 64 + 3}" width="58" height="58" rx="3" fill="${k}"/><rect x="${(i % 4) * 64 + 14}" y="${Math.floor(i / 4) * 64 + 14}" width="36" height="36" rx="3" fill="#fff" opacity=".22"/>`).join('')}`);
};

/** The street outside the doors, late at night. */
export const night = (): Promise<Png> => {
  const roll = dice(15);
  return svg(1024, 256, `<defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05061a"/><stop offset="1" stop-color="#2a1a5a"/></linearGradient></defs><rect width="1024" height="256" fill="url(#n)"/>${Array.from({ length: 70 }, () => `<circle cx="${(roll() * 1024).toFixed(0)}" cy="${(roll() * 120).toFixed(0)}" r="1.3" fill="#fff"/>`).join('')}`
    + Array.from({ length: 18 }, (_, i) => { const h = 60 + roll() * 110, x = i * 58, w = 46 + roll() * 22; return `<rect x="${x}" y="${256 - h}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="#0c0a22"/>${Array.from({ length: Math.floor(h / 14) }, (_, k) => [0, 1, 2].map((j) => (roll() < 0.45 ? `<rect x="${x + 6 + j * 13}" y="${262 - h + k * 14}" width="7" height="8" fill="${[SUN, '#ffe2b0', TEAL, PINK][Math.floor(roll() * 4)]}" opacity="${(0.4 + roll() * 0.6).toFixed(2)}"/>` : '')).join('')).join('')}`; }).join(''));
};

/** A band of glow, soft across and even along: the haze round a long tube. */
export async function bandHalo(): Promise<Png> {
  const W = 8, H = 64, data = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[(y * W + x) * 4 + 3] = Math.round(255 * (1 - Math.min(1, Math.abs(y - 31.5) / 31)) ** 2.4);
  return new Uint8Array(await sharp(data, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer());
}

export { icon as mallIcon };
