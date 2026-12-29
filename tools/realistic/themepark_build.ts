/**
 * Everjoy Park, abandoned: the ground, the rides, the stalls and the buildings.
 * One unit is a metre, north is -Z, and the way in is at the south.
 *
 *   north   a coaster station, and the wooden coaster climbing away east;
 *           its track is walked up like a path and has fallen in half way round
 *   middle  the big wheel, then the carousel
 *   west    a works yard, the ghost train, and an alley of stalls
 *   east    the dodgems, and south of them the helter-skelter and the teacups
 *   south   the entrance
 */
import { CatmullRomCurve3, Matrix4, Vector3 } from 'three';
import type { V3 } from './kit.ts';
import { clearance, type MaterialInfo, type Mesher, noise, smooth, type Tint } from './park_mesh.ts';
import { letters, type Sign, type Spot } from './themepark_textures.ts';

export const HALF: [number, number] = [32, 29];
const TAU = Math.PI * 2;

/** How large each surface's picture is on the ground. Its scan and colour are in themepark.ts. */
export const SURFACE: Record<string, MaterialInfo> = {
  paintRed: { tile: 2.2 }, paintBlue: { tile: 2.2 }, paintYellow: { tile: 2.2 }, paintCream: { tile: 2.2 }, rust: { tile: 1.8 },
  tread: { tile: 1.2 }, iron: { tile: 2 }, timber: { tile: 1.6 }, boards: { tile: 2 }, siding: { tile: 2, across: true },
  plaster: { tile: 2.4 }, wallpaper: { tile: 2 }, asphalt: { tile: 4 }, paving: { tile: 3 }, lawn: { tile: 3.5 }, grass: { tile: 3.5 }, leaves: { tile: 2.4 },
  canvas: { tile: 1.6 }, puddle: { tile: 5 }, sign: { tile: 1 }, mirror: { tile: 1 }, bulb: { tile: 1 }, black: { tile: 1 }, wire: { tile: 1.2 },
};

export const RED: V3 = [0.5, 0.075, 0.055], CREAM: V3 = [0.86, 0.78, 0.6], TEAL: V3 = [0.1, 0.32, 0.34], MUSTARD: V3 = [0.68, 0.42, 0.09], BLUE: V3 = [0.1, 0.19, 0.38],
  PLUM: V3 = [0.17, 0.09, 0.2], GREEN: V3 = [0.13, 0.27, 0.13], WHITE: V3 = [0.95, 0.95, 0.95];

const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export const SIGNS = {
  ghost: { text: 'GHOST TRAIN', back: '#231a2c', ink: '#c9d98a', edge: '#6d4480', shape: 'sun' },
  dodgems: { text: 'DODGEMS', back: '#a92c25', ink: '#f2e3b4', edge: '#24406b', shape: 'sun' },
  duck: { text: 'HOOK A DUCK', back: '#2f6a78', ink: '#f8ebbb', edge: '#b53a2a', shape: 'stripes', sub: 'EVERY PLAYER WINS' },
  coconut: { text: 'COCONUT SHY', back: '#c79a2c', ink: '#4a1a14', edge: '#8c2a1e', shape: 'sun', sub: '3 BALLS' },
  hoopla: { text: 'HOOPLA', back: '#e2d4ac', ink: '#a02a20', edge: '#1f4a63', shape: 'stripes' },
  darts: { text: 'LUCKY DARTS', back: '#1f3a63', ink: '#f2d98a', edge: '#a8322a', shape: 'sun' },
  sweets: { text: 'CANDY FLOSS', back: '#c98a94', ink: '#fbf2dd', edge: '#8a2a3a', shape: 'stripes', sub: 'TOFFEE APPLES' },
  prizes: { text: 'PRIZES', back: '#2c5a3c', ink: '#f2e0a0', edge: '#b33a2a', shape: 'sun' },
  teas: { text: 'TEA ROOM', back: '#ddd0ac', ink: '#24503e', edge: '#24503e', shape: 'plain', sub: 'CAKES & ICES' },
  skelter: { text: 'HELTER SKELTER', back: '#a92c25', ink: '#f8ecc8', edge: '#d1a030', shape: 'plain' },
  coaster: { text: 'THE WHIRLWIND', back: '#1f4a63', ink: '#f4e4b0', edge: '#b0382a', shape: 'sun' },
  wheel: { text: 'BIG WHEEL', back: '#c79a2c', ink: '#5a1a14', edge: '#f4e4b0', shape: 'plain', sub: 'SEE 3 COUNTIES' },
  closed: { text: 'CLOSED', back: '#d8d2c0', ink: '#9a1c18', edge: '#333333', shape: 'notice', sub: 'UNTIL FURTHER NOTICE' },
  out: { text: 'KEEP OUT', back: '#d2a92c', ink: '#1c1a18', edge: '#1c1a18', shape: 'notice', sub: 'RIDES ARE NOT SAFE' },
  tickets: { text: 'TICKETS', back: '#a92c25', ink: '#f4e4b0', edge: '#f4e4b0', shape: 'plain' },
  bye: { text: 'THANK YOU', back: '#2f6a78', ink: '#f8ebbb', edge: '#d1a030', shape: 'plain', sub: 'COME BACK SOON' },
} satisfies Record<string, Sign>;
export type SignId = keyof typeof SIGNS;

export interface Zone { id: string; kind: string; min: V3; max: V3 }

/** Rooms and stretches of the park, each lit by what surrounds it. */
export const ZONES: Zone[] = [
  { id: 'midway', kind: 'open', min: [-33, -1, 4], max: [-19, 14, 30] },
  { id: 'carousel', kind: 'open', min: [-13.6, -1, -6], max: [7, 14, 12] },
  // The ghost train's front has its own light, or the dark behind the wall would show through it.
  { id: 'ghost_front', kind: 'open', min: [-17.05, -1, -14], max: [-15.4, 14, 4] },
  { id: 'entrance', kind: 'open', min: [-15, -1, 16], max: [7, 14, 30] },
  { id: 'dodgems', kind: 'open', min: [11, -1, -6], max: [33, 14, 12] },
  { id: 'skelter', kind: 'open', min: [11, -1, 16], max: [33, 30, 30] },
  { id: 'wheel', kind: 'open', min: [-13.6, -1, -30], max: [7, 14, -10] },
  { id: 'coaster', kind: 'open', min: [11, -1, -30], max: [33, 14, -10] },
  { id: 'yard', kind: 'open', min: [-33, -1, -20.8], max: [-19, 14, -14] },
  { id: 'yard_end', kind: 'open', min: [-22.8, -1, -30], max: [-19, 14, -21.2] },
  { id: 'ghost_foyer', kind: 'room', min: [-22.4, 0, -6.9], max: [-17.2, 3.2, -0.1] },
  { id: 'ghost_parlour', kind: 'room', min: [-22.4, 0, 0.1], max: [-17.2, 3.2, 3.8] },
  { id: 'ghost_graves', kind: 'room', min: [-30.8, 0, -13.8], max: [-22.6, 3.2, -7.1] },
  { id: 'ghost_workshop', kind: 'room', min: [-22.4, 0, -13.8], max: [-17.2, 3.2, -7.1] },
  { id: 'ghost_crypt', kind: 'room', min: [-30.8, 0, -6.9], max: [-22.6, 3.2, -1.1] },
  { id: 'ghost_mirrors', kind: 'room', min: [-30.8, 0, -0.9], max: [-22.6, 3.2, 3.8] },
  { id: 'shed', kind: 'room', min: [-29.9, 0, -26.9], max: [-23.1, 3, -21.1] },
];

export const LAMPS: { pos: V3; color: V3; intensity: number; range: number }[] = [
  { pos: [-19.8, 2.5, -3.6], color: [1, 0.62, 0.3], intensity: 16, range: 11 },
  { pos: [-20, 2.5, 2], color: [1, 0.55, 0.28], intensity: 13, range: 10 },
  { pos: [-24.6, 2.5, -8.8], color: [0.45, 1, 0.55], intensity: 14, range: 11 },
  { pos: [-19.6, 2.5, -10.6], color: [1, 0.66, 0.36], intensity: 16, range: 11 },
  { pos: [-27, 2.5, -4], color: [0.75, 0.4, 1], intensity: 20, range: 11 },
  { pos: [-26.6, 2.5, 1.5], color: [1, 0.72, 0.42], intensity: 16, range: 11 },
  { pos: [-26.5, 2.6, -24], color: [1, 0.74, 0.45], intensity: 16, range: 11 },
];

/** Bits of the coaster's line, from the station round to the break, and from beyond it back to the station. */
const TRACK: V3[][] = [
  [[7.6, 0.95, -26], [10, 1.35, -26.2], [15, 3.9, -26.3], [21.5, 7.4, -26], [26.6, 8.7, -24], [28.9, 8.8, -19.5], [28.9, 7.6, -14.5], [26.4, 5.4, -10.4], [21.5, 3.5, -8.7], [18.6, 3.05, -8.6]],
  [[12, 2.6, -11], [10.3, 3, -14.2], [9.4, 3.5, -17.8], [6.6, 3.7, -20.4], [2, 3.6, -21.1], [-4.5, 3.3, -21.2], [-10.2, 2.7, -21.3], [-14.2, 2.05, -22.8], [-14.6, 1.6, -25], [-12, 1.1, -26], [-7.6, 0.95, -26]],
];

/** Every point where one of the wheel's cars hangs, clockwise from the bottom, by number of sixteen. */
export const WHEEL: V3 = [-3, 12.7, -12];
const WHEEL_R = 10.2;

export interface Climber { at: V3; out: V3; spread: number; /** Half the width it covers; next to nothing up a post. */ wide: number; /** The way it climbs. */ along: V3 }

export interface Plan {
  /** Spots under open sky where plants may take hold, and how wildly, 0 to 1. */
  wild(x: number, z: number): number;
  /** Lines and faces that ivy climbs: a point, the way it faces, and how far it spreads. */
  ivy: Climber[];
}

export function buildPark(p: Mesher, spots: Record<SignId, Spot>): Plan {
  const ivy: Plan['ivy'] = [];
  const climb = (at: V3, out: V3, spread: number, wide = 0.5 + spread * 0.3, along: V3 = [0, 1, 0]) => {
    const from = new Vector3(...p.world(at)), way = (d: V3) => new Vector3(...p.world([at[0] + d[0], at[1] + d[1], at[2] + d[2]])).sub(from).normalize().toArray() as V3;
    ivy.push({ at: from.toArray() as V3, out: way(out), spread, wide, along: way(along) });
  };

  /** A painted board `w` wide facing +Z, its middle at the origin. */
  const sign = (id: SignId, w: number, thick = 0.05): void => {
    const h = w / 4, [l, t, r, b] = spots[id], e = 0.004;
    p.box('boards', [-w / 2, -h / 2, -thick], [w / 2, h / 2, 0], { skip: '+z', cut: 9, c: [0.5, 0.45, 0.4] });
    p.sheet('sign', 6, 2, (u, v) => [(u - 0.5) * w, (v - 0.5) * h, 0], { uv: (u, v) => [l + e + (r - l - 2 * e) * u, b - e - (b - t - 2 * e) * v] });
  };

  /** A row of dead light bulbs. */
  const bulbs = (from: V3, to: V3, n: number, r = 0.045): void => {
    for (let i = 0; i < n; i++) {
      if (p.rng() < 0.25) continue;
      const t = n === 1 ? 0 : i / (n - 1);
      p.at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t, 0, () =>
        p.lathe('bulb', [[0, -r], [r, 0], [0, r]], 5, { c: [0.75, 0.68, 0.5] }));
    }
  };

  /** Four posts of a round thing are many-sided; this is one bar standing up. */
  const post = (mat: string, x: number, z: number, y0: number, y1: number, r: number, c?: Tint, solid = true): void => {
    p.tube(mat, [[x, y0, z], [x, (y0 + y1) / 2, z], [x, y1, z]], r, 8, { ...(c && { c }) });
    if (solid) p.at(x, 0, z, 0, () => p.solidRound(Math.max(r, 0.08), y0, y1, 6));
  };

  // ------------------------------------------------------------ the coaster
  const deckWidth = 1.7;

  const track = (points: V3[], o: { bents: boolean; from?: number }): void => {
    const curve = new CatmullRomCurve3(points.map((q) => new Vector3(...q)), false, 'centripetal'), length = curve.getLength();
    const n = Math.round(length / 0.7), at = Array.from({ length: n + 1 }, (_, i) => curve.getPointAt(i / n));
    const side = at.map((_, i) => {
      const d = at[Math.min(n, i + 1)]!.clone().sub(at[Math.max(0, i - 1)]!);
      return new Vector3(-d.z, 0, d.x).normalize();
    });
    const spot = (i: number, across: number, up: number): V3 => {
      const q = at[i]!.clone().addScaledVector(side[i]!, across);
      return [q.x, q.y + up, q.z];
    };
    const w = deckWidth / 2, step = length / n;
    p.sheet('boards', 1, n, (u, v) => spot(Math.round(v * n), (0.5 - u) * deckWidth, 0), {
      uv: (u, v) => [(v * length) / 2, (u * deckWidth) / 2], c: [0.92, 0.9, 0.86], flat: true, both: true,
    });
    // The deck must face up whichever way the line runs, so it is drawn on both sides.
    for (let i = 0; i < n; i++) {
      const ring = (k: number, up: number): V3[] => [spot(k, w, up), spot(k, -w, up)];
      const [a, b] = ring(i, 0) as [V3, V3], [d, c] = ring(i + 1, 0) as [V3, V3];
      const low = (q: V3): V3 => [q[0], q[1] - 0.28, q[2]];
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
      const loop = area < 0 ? [a, b, c, d] : [d, c, b, a];
      p.prism(loop.map(low), loop);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i += 3) {
        const j = Math.min(n, i + 3);
        p.beam('timber', spot(i, s * (w - 0.06), -0.15), spot(j, s * (w - 0.06), -0.15), 0.1, 0.28, { ends: false });
        p.beam('timber', spot(i, s * 0.3, -0.13), spot(j, s * 0.3, -0.13), 0.12, 0.22, { ends: false });
      }
      p.tube('rust', at.map((_, i) => spot(i, s * 0.42, 0.055)), 0.045, 6);
    }
    if (!o.bents) return;
    const count = Math.round(length / 2.5);
    let last: { l: V3; r: V3; y: number; s: Vector3 } | null = null;
    for (let k = 0; k <= count; k++) {
      const i = Math.round((k / count) * n), top = at[i]!, sd = side[i]!, y = top.y - 0.28;
      if (Math.abs(top.x) < 8.4 && top.z < -24.8) { last = null; continue; }
      const splay = (h: number) => 0.74 + (y - h) * 0.13;
      const leg = (s: number, h: number): V3 => [top.x + sd.x * s * splay(h), h, top.z + sd.z * s * splay(h)];
      for (const s of [-1, 1]) p.beam('timber', leg(s, 0), leg(s, y), 0.2, 0.2, { solid: true, ends: false });
      const levels: number[] = [];
      for (let h = y - 0.12; h > 1.9; h -= 2.1) levels.push(h);
      levels.forEach((h, q) => {
        const over = 0.18 / splay(h) + 1;
        const a = leg(-1, h), b = leg(1, h), m: V3 = [(a[0] + b[0]) / 2, h, (a[2] + b[2]) / 2], out = (e: V3): V3 => [m[0] + (e[0] - m[0]) * over, h, m[2] + (e[2] - m[2]) * over];
        p.beam('timber', out(a), out(b), 0.07, 0.2, { up: [0, 1, 0] });
        const below = levels[q + 1];
        if (below !== undefined) {
          p.beam('timber', leg(-1, h), leg(1, below), 0.06, 0.15, { ends: false });
          if (p.rng() > 0.15) p.beam('timber', leg(1, h), leg(-1, below), 0.06, 0.15, { ends: false });
        }
      });
      if (last) {
        for (const s of [-1, 1]) {
          for (let h = Math.min(y, last.y) - 1.9; h > 2; h -= 2.1) {
            const before = last;
            const k0 = 0.74 + (before.y - h) * 0.13, from: V3 = [(before.l[0] + before.r[0]) / 2 + before.s.x * s * k0, h, (before.l[2] + before.r[2]) / 2 + before.s.z * s * k0];
            p.beam('timber', from, leg(s, h), 0.06, 0.16, { ends: false });
            if (k % 2 && p.rng() > 0.1) p.beam('timber', from, leg(s, Math.min(h + 1.9, y)), 0.06, 0.14, { ends: false });
          }
        }
      }
      last = { l: leg(-1, 0), r: leg(1, 0), y, s: sd };
      if (k % 2 === 0) climb([top.x + sd.x * splay(0), 0.1, top.z + sd.z * splay(0)], [sd.x, 0, sd.z], Math.min(4.2, y), 0, [-sd.x * 0.13, 1, -sd.z * 0.13]);
    }
  };

  p.inZone('coaster', () => {
    track(TRACK[0]!, { bents: true });
    // The fallen length: one end still on the last trestle, the other in the ground.
    track([[18.7, 3.05, -8.6], [17.4, 2.2, -8.2], [15.8, 1.05, -7.6], [14.1, -0.12, -7]], { bents: false });
    for (let i = 0; i < 16; i++) {
      const x = p.random(12.2, 16.6), z = p.random(-10.4, -7), a = p.random(0, TAU), l = p.random(0.8, 2.6), y = p.random(0.05, 0.16);
      p.beam('timber', [x, y, z], [x + Math.cos(a) * l, y + p.random(0, 0.35), z + Math.sin(a) * l], p.random(0.07, 0.18), p.random(0.05, 0.14));
    }
  });
  p.inZone('coaster_west', () => track(TRACK[1]!, { bents: true }));

  // ------------------------------------------------------------ its station
  p.inZone('station', () => {
    const y = 1.2, x0 = -8, x1 = 8;
    p.box('boards', [x0, y - 0.08, -25], [x1, y, -22.4], { grain: 2 });
    p.solid([x0, 0, -25], [x1, y, -22.4]);
    p.solid([x0, 0, -27.4], [x1, 0.95, -25]);
    p.box('boards', [x0, 0.87, -27.4], [x1, 0.95, -25], { grain: 2, c: [0.8, 0.78, 0.74] });
    p.box('timber', [x0, 0, -22.44], [x1, y - 0.08, -22.36], { grain: 1, c: [0.85, 0.5, 0.42] });
    for (const x of [x0, x1]) p.box('timber', [x - 0.04, 0, -27.4], [x + 0.04, 0.87, -22.4], { grain: 1, c: [0.85, 0.5, 0.42] });
    for (const z of [-26.42, -25.58]) p.tube('rust', [[x0, 1.005, z], [0, 1.005, z], [x1, 1.005, z]], 0.045, 6);
    // Steps at both ends of the platform.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) p.box('boards', [Math.min(s * (8 + i * 0.5), s * (8.5 + i * 0.5)), 0, -24.8], [Math.max(s * (8 + i * 0.5), s * (8.5 + i * 0.5)), 0.96 - i * 0.24, -22.6], { grain: 2 });
      const lo: V3[] = [[8, 0, -22.6], [10.2, 0, -22.6], [10.2, 0, -24.8], [8, 0, -24.8]], hi: V3[] = [[8, 1.2, -22.6], [10.2, 0.02, -22.6], [10.2, 0.02, -24.8], [8, 1.2, -24.8]];
      const turn = (ring: V3[]): V3[] => (s > 0 ? ring : ring.map(([a, b, c]): V3 => [-a, b, c]).reverse());
      p.prism(turn(lo), turn(hi));
      for (const z of [-24.75, -22.65]) {
        p.tube('paintRed', [[s * 10, 0, z], [s * 10, 0.95, z], [s * 8.1, 2.1, z], [s * 7.4, 2.1, z]], 0.035, 6);
        p.tube('paintRed', [[s * 8.1, 1, z], [s * 8.1, 1.6, z], [s * 8.1, 2.1, z]], 0.03, 6);
      }
    }
    // A canopy on iron posts, some of its sheets gone.
    for (const x of [-7.6, -2.6, 2.6, 7.6]) {
      for (const z of [-27.3, -22.65]) post('paintCream', x, z, z > -23 ? y : 0, 4.3, 0.07);
      p.beam('paintCream', [x, 4.3, -27.6], [x, 4.9, -25], 0.09, 0.14);
      p.beam('paintCream', [x, 4.9, -25], [x, 4.3, -22.2], 0.09, 0.14);
    }
    for (const z of [-27.6, -25, -22.2]) p.beam('paintCream', [-8.4, z === -25 ? 4.93 : 4.34, z], [8.4, z === -25 ? 4.93 : 4.34, z], 0.08, 0.12);
    const holes = new Set([3, 11, 14]);
    for (const s of [0, 1]) for (let i = 0; i < 9; i++) {
      if (holes.has(i + s * 9)) continue;
      const a = -8.5 + (i * 17) / 9, z = s ? -22.05 : -27.75, lift = p.random(0, 0.05);
      p.sheet('iron', 1, 3, (u, v) => [s ? a + u * 1.93 : a + 1.93 - u * 1.93, 4.42 + lift + v * 0.62, z + (-25 - z) * v], { both: true, c: [0.75, 0.42, 0.34], uv: (u, v) => [u * 0.96, v * 1.4] });
    }
    for (let i = 0; i < 42; i++) {
      const x = -8.4 + (i * 16.8) / 42;
      p.quad('paintRed', [x, 3.98 + 0.12 * (i % 2), -22.12], [x + 0.4, 3.98 + 0.12 * (i % 2), -22.12], [x + 0.4, 4.4, -22.12], [x, 4.4, -22.12], { both: true });
    }
    p.at(0, 5.45, -22.3, 0, () => sign('coaster', 6.4));
    for (const x of [-2.4, 2.4]) p.beam('rust', [x, 4.4, -22.4], [x, 5.7, -22.4], 0.06);
    bulbs([-3.1, 6.35, -22.3], [3.1, 6.35, -22.3], 18);
    // Queue rails along the back of the platform, with gates into the cars.
    for (let i = 0; i < 5; i++) {
      const x = -6.6 + i * 2.9;
      for (const h of [1.65, 2.1]) p.tube('paintYellow', [[x, h, -24.75], [x + 0.8, h, -24.75], [x + 1.6, h, -24.75]], 0.03, 6);
      for (const d of [0, 1.6]) post('paintYellow', x + d, -24.75, y, 2.12, 0.035, undefined, false);
      p.solid([x - 0.03, y, -24.78], [x + 1.63, 2.1, -24.72]);
    }
    p.box('siding', [5.6, y, -24.2], [7.2, y + 1.15, -23.2], { c: TEAL, solid: true });
    p.box('boards', [5.5, y + 1.15, -24.3], [7.3, y + 1.22, -23.1], {});
    climb([-7.6, 1.2, -22.65], [0, 0, 1], 3, 0);
    climb([5.6, 0, -22.35], [0, 0, 1], 1.1);
    climb([-3, 0.1, -22.3], [0, 0, 1], 1);
  });

  // ------------------------------------------------------------ the big wheel
  p.inZone('wheel', () => {
    const [cx, cy, cz] = WHEEL, N = 16;
    const rim = (i: number, r: number, z: number): V3 => {
      // Stopped a little past a loading position.
      const a = (i / N) * TAU + 0.05;
      return [cx + Math.sin(a) * r, cy - Math.cos(a) * r, cz + z];
    };
    for (const z of [-0.95, 0.95]) {
      for (const [r, w] of [[WHEEL_R, 0.075], [WHEEL_R - 1.5, 0.05]] as const) p.tube('paintCream', Array.from({ length: 64 }, (_, i) => rim(i / 4, r, z)), w, 6, { closed: true });
      for (let i = 0; i < N; i++) {
        p.beam('rust', [cx, cy, cz + z * 1.1], rim(i, WHEEL_R, z), 0.07, 0.07, { ends: false });
        for (let q = 0; q < 4; q++) {
          p.beam('rust', rim(i + q / 4, WHEEL_R - 1.5, z), rim(i + (q + 0.5) / 4, WHEEL_R, z), 0.035, 0.035, { ends: false });
          p.beam('rust', rim(i + (q + 0.5) / 4, WHEEL_R, z), rim(i + (q + 1) / 4, WHEEL_R - 1.5, z), 0.035, 0.035, { ends: false });
        }
        // Stay rods crossing between the spokes, as thin as wires.
        p.beam('rust', rim(i, WHEEL_R - 1.5, z), rim(i + 1, 4.6, z), 0.025, 0.025, { ends: false });
        p.beam('rust', rim(i + 1, WHEEL_R - 1.5, z), rim(i, 4.6, z), 0.025, 0.025, { ends: false });
        for (let q = 0; q < 5; q++) { const at = rim(i + q / 5, WHEEL_R + 0.12, z * 1.05); bulbs(at, at, 1, 0.055); }
      }
      p.tube('rust', Array.from({ length: 32 }, (_, i) => rim(i / 2, 4.6, z)), 0.04, 5, { closed: true });
    }
    for (let i = 0; i < N; i++) {
      p.beam('paintCream', rim(i, WHEEL_R, -0.95), rim(i, WHEEL_R, 0.95), 0.07);
      p.beam('rust', rim(i, WHEEL_R - 1.5, -0.95), rim(i, WHEEL_R - 1.5, 0.95), 0.05);
      p.beam('rust', rim(i, WHEEL_R, -0.95), rim(i, WHEEL_R - 1.5, 0.95), 0.03);
      p.beam('rust', rim(i, 5.9, -0.95), rim(i, 7.2, 0.95), 0.03);
      if (i === 3 || i === 10) continue;
      const hang = rim(i, WHEEL_R, 0), colour = (['paintRed', 'paintYellow', 'paintBlue'] as const)[i % 3]!;
      p.within(new Matrix4().makeRotationZ(p.random(-0.07, 0.07) + (i === 6 ? 0.3 : 0)).setPosition(...hang), () => gondola(p, colour));
      if (hang[1] < 5.5) p.at(hang[0], hang[1] - 1.95, hang[2], 0, () => { p.solidRound(0.92, 0, 0.98, 10); });
    }
    // Hub and axle.
    p.within(new Matrix4().makeRotationX(Math.PI / 2).setPosition(cx, cy, cz), () => {
      p.lathe('rust', [[0, -2.7], [0.2, -2.7], [0.2, -1.2], [0.62, -1.15], [0.62, -0.85], [0.3, -0.8], [0.3, 0.8], [0.62, 0.85], [0.62, 1.15], [0.2, 1.2], [0.2, 2.7], [0, 2.7]], 14, { hard: true });
    });
    for (const s of [-1, 1]) {
      p.at(cx, cy, cz + s * 1.3, s > 0 ? 0 : Math.PI, () => p.within(new Matrix4().makeRotationX(Math.PI / 2), () => {
        for (let i = 0; i < 12; i++) p.lathe(i % 2 ? 'paintRed' : 'paintYellow', [[1.75, 0], [0.2, 0.18]], 2, { from: (i / 12) * TAU, to: ((i + 1) / 12) * TAU, both: true });
      }));
      // Lattice legs, a tall A on each side.
      for (const x of [-1, 1]) {
        const foot: V3 = [cx + x * 5.4, 0, cz + s * 3], head: V3 = [cx + x * 0.25, cy + 0.1, cz + s * 2.35];
        latticeLeg(p, foot, head, 0.62, 0.34, 'paintBlue', 'rust');
        p.box('plaster', [foot[0] - 0.75, 0, foot[2] - 0.75], [foot[0] + 0.75, 0.35, foot[2] + 0.75], { solid: true, c: [0.8, 0.8, 0.78] });
        p.solidBeam([foot[0], 0.3, foot[2]], [foot[0] + (head[0] - foot[0]) * 0.45, cy * 0.45, foot[2] + (head[2] - foot[2]) * 0.45], 0.6);
        climb([foot[0], 0.3, foot[2]], [0, 0, s], 6.5, 0.12, [head[0] - foot[0], head[1] - foot[1], head[2] - foot[2]]);
      }
      p.beam('paintBlue', [cx - 2.9, 5.9, cz + s * 2.68], [cx + 2.9, 5.9, cz + s * 2.68], 0.14, 0.2);
    }
    // Loading deck, worn steel, with a rail and a hut for the man who pulled the lever.
    const deck = 0.35;
    p.box('tread', [cx - 4, deck - 0.05, cz - 2.1], [cx + 4, deck, cz + 2.1], { cut: 1.2 });
    p.solid([cx - 4, 0, cz - 2.1], [cx + 4, deck, cz + 2.1]);
    for (const [a, b] of [[-2.1, -2.02], [2.02, 2.1]] as const) p.box('paintRed', [cx - 4, 0, cz + a], [cx + 4, deck - 0.05, cz + b]);
    for (const x of [cx - 4, cx + 3.92]) p.box('paintRed', [x, 0, cz - 2.1], [x + 0.08, deck - 0.05, cz + 2.1]);
    for (const [a, b] of [[-4, -1.9], [1.9, 4]] as const) for (const z of [cz + 2, cz - 2]) {
      for (const h of [0.55, 1]) p.tube('paintYellow', [[cx + a, deck + h, z], [cx + (a + b) / 2, deck + h, z], [cx + b, deck + h, z]], 0.03, 6);
      for (const x of [a, (a + b) / 2, b]) p.beam('paintYellow', [cx + x, deck, z], [cx + x, deck + 1.02, z], 0.05);
      p.solid([cx + a, deck, z - 0.03], [cx + b, deck + 1, z + 0.03]);
    }
    p.at(cx + 5.4, 0, cz + 6.2, -0.35, () => booth('wheel', MUSTARD, false));
  });

  /** A little hut, 2 m square, its hatch to +Z. `enter` leaves its back open. */
  function booth(id: SignId, tint: V3, enter: boolean): void {
    const w = 1.15, h = 2.45;
    p.box('siding', [-w, 0, w - 0.08], [w, 1, w], { c: tint });
    p.box('siding', [-w, 1.95, w - 0.08], [w, h, w], { c: tint });
    for (const s of [-1, 1]) {
      p.box('siding', [s > 0 ? w - 0.35 : -w, 1, w - 0.08], [s > 0 ? w : -w + 0.35, 1.95, w], { c: tint });
      p.box('siding', [s > 0 ? w - 0.08 : -w, 0, -w], [s > 0 ? w : -w + 0.08, h, w - 0.08], { c: tint });
      p.solid([s > 0 ? w - 0.08 : -w, 0, -w], [s > 0 ? w : -w + 0.08, h, w]);
      p.beam('timber', [s * w, 0, w + 0.01], [s * w, h, w + 0.01], 0.1);
    }
    p.box('boards', [-w - 0.05, 0.98, w - 0.15], [w + 0.05, 1.04, w + 0.28]);
    p.solid([-w, 0, w - 0.08], [w, 1.04, w]);
    if (enter) p.box('black', [-w + 0.08, h - 0.05, -w], [w - 0.08, h, w - 0.08]);
    else {
      p.box('siding', [-w, 0, -w], [w, h, -w + 0.08], { c: tint });
      p.solid([-w, 0, -w], [w, h, w]);
      p.quad('black', [-w + 0.3, 1.04, w - 0.2], [w - 0.3, 1.04, w - 0.2], [w - 0.3, 1.95, w - 0.2], [-w + 0.3, 1.95, w - 0.2]);
      // Boarded up.
      for (let i = 0; i < 3; i++) p.beam('boards', [-w + 0.1, 1.2 + i * 0.28 + p.random(-0.06, 0.06), w + 0.03], [w - 0.1, 1.2 + i * 0.28 + p.random(-0.06, 0.06), w + 0.03], 0.03, 0.17, { up: [0, 1, 0] });
    }
    // A little pointed roof, striped.
    for (let k = 0; k < 4; k++) p.at(0, 0, 0, (k * Math.PI) / 2, () => {
      for (let i = 0; i < 6; i++) {
        const a = -1.45 + (i * 2.9) / 6, b = a + 2.9 / 6;
        p.sheet('siding', 1, 2, (u, v) => [(a + (b - a) * u) * (1 - v), h - 0.12 + v * 1.05, 1.45 * (1 - v)], { c: i % 2 ? CREAM : tint, both: true });
      }
    });
    p.solid([-1.4, h, -1.4], [1.4, h + 0.4, 1.4]);
    p.at(0, 2.35, w + 0.14, 0, () => sign(id, 2));
    climb([-w, 0.1, 0], [-1, 0, 0], 2.4);
  }

  // ------------------------------------------------------------ the carousel
  p.inZone('carousel', () => p.at(-2, 0, 5, 0.2, () => {
    const R = 6, N = 16, deck = 0.35;
    p.sheet('boards', 48, 5, (u, v) => { const a = u * TAU, r = R - v * 4.75; return [Math.sin(a) * r, deck, Math.cos(a) * r]; }, { uv: (u, v) => [u * 14, v * 2.4], c: [0.85, 0.75, 0.62] });
    for (let i = 0; i < 24; i++) p.lathe(i % 2 ? 'paintRed' : 'paintCream', [[R - 0.05, 0], [R, deck], [R - 0.06, deck + 0.005]], 2, { from: (i / 24) * TAU, to: ((i + 1) / 24) * TAU });
    p.solidRound(R, 0, deck, 24);
    // The drum that held the engine and the organ: painted panels and clouded mirrors.
    const D = 1.35;
    p.solidRound(D + 0.08, 0, 3.7, 10);
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * TAU, half = Math.tan(Math.PI / 10) * D;
      p.at(0, 0, 0, a, () => {
        p.quad('timber', [-half, deck, D], [half, deck, D], [half, 1.1, D], [-half, 1.1, D], { c: i % 2 ? RED : TEAL });
        p.quad('mirror', [-half + 0.08, 1.15, D - 0.01], [half - 0.08, 1.15, D - 0.01], [half - 0.08, 2.55, D - 0.01], [-half + 0.08, 2.55, D - 0.01]);
        p.quad('timber', [-half, 2.6, D], [half, 2.6, D], [half, 3.7, D], [-half, 3.7, D], { c: i % 2 ? TEAL : RED });
        p.beam('paintYellow', [half, deck, D], [half, 3.7, D], 0.09);
        for (const y of [1.12, 2.58]) p.beam('paintYellow', [-half, y, D + 0.01], [half, y, D + 0.01], 0.05, 0.08);
      });
    }
    // Sweeps, and a canvas roof with whole panels gone.
    const gone = new Set([2, 3, 9]);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      p.at(0, 0, 0, a, () => {
        p.beam('timber', [0, 5.75, 0.3], [0, 3.95, 6.25], 0.07, 0.13);
        p.beam('rust', [0, 3.7, 1.3], [0, 3.85, 6.2], 0.05);
        // Rounding board: a painted shield with a scalloped top.
        const w = 2 * Math.tan(Math.PI / N) * 6.3;
        p.at(0, 0, 0, Math.PI / N, () => {
          const tint = [RED, CREAM, TEAL, MUSTARD][i % 4]!;
          p.sheet('timber', 8, 3, (u, v) => {
            const x = (u - 0.5) * w, top = 4.32 + 0.24 * Math.sin(u * Math.PI), low = 3.72 - 0.16 * Math.abs(Math.sin(u * Math.PI));
            return [x, low + (top - low) * v, 6.3 + 0.05 * v];
          }, { c: tint, both: true });
          for (let q = 0; q < 6; q++) { const u = (q + 0.5) / 6; bulbs([(u - 0.5) * w, 4.36 + 0.24 * Math.sin(u * Math.PI), 6.38], [0, 0, 0], 1, 0.05); }
          p.beam('paintYellow', [-w / 2, 3.72, 6.33], [w / 2, 3.72, 6.33], 0.05, 0.07);
        });
      });
      const strip = (from: number, to: number, c: V3) => p.sheet('canvas', 2, 8, (u, v) => {
        const b = ((from + (to - from) * u) / N) * TAU, r = 6.32 * (1 - v) + 0.35 * v, sag = 0.16 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
        return [Math.sin(b) * r, 4 + v * 1.9 - sag, Math.cos(b) * r];
      }, { c, both: true, ...(gone.has(i) && { keep: (_i: number, j: number) => j < 1 || (i !== 3 && j > 5) }) });
      strip(i, i + 0.5, mul(RED, 1.1));
      strip(i + 0.5, i + 1, CREAM);
    }
    p.lathe('paintYellow', [[0.4, 5.75], [0.42, 6], [0.12, 6.2], [0.3, 6.45], [0.1, 6.7], [0.02, 7.6]], 10);
    // Twisted brass poles for the horses; three horses have gone.
    for (const { x, z } of HORSES) {
      const l = Math.atan2(x, z);
      p.tube('paintYellow', [[x, deck, z], [x, 2, z], [x, 3.75, z]], 0.028, 6, { c: [1, 0.85, 0.6] });
      p.beam('rust', [Math.sin(l) * 1.3, 3.76, Math.cos(l) * 1.3], [x, 3.76, z], 0.04);
    }
    
    climb([-1.35, 0.4, 0], [-1, 0, 0], 3.2);
  }));

  // ------------------------------------------------------------ the dodgems
  p.inZone('dodgems', () => p.at(21, 0, 6, 0, () => {
    const X = 8, Z = 6, deck = 0.25;
    p.sheet('tread', 16, 12, (u, v) => [(u - 0.5) * 2 * X, deck, (0.5 - v) * 2 * Z], { c: [0.9, 0.86, 0.82] });
    p.solid([-X, 0, -Z], [X, deck, Z]);
    for (const s of [-1, 1]) {
      p.box('paintRed', [-X, 0, Math.min(s * Z, s * (Z + 0.06))], [X, deck, Math.max(s * Z, s * (Z + 0.06))]);
      p.box('paintRed', [Math.min(s * X, s * (X + 0.06)), 0, -Z], [Math.max(s * X, s * (X + 0.06)), deck, Z]);
    }
    const posts: [number, number][] = [];
    for (const x of [-7.7, -3.9, 0, 3.9, 7.7]) for (const z of [-5.7, 5.7]) posts.push([x, z]);
    for (const x of [-7.7, 7.7]) posts.push([x, 0]);
    for (const [x, z] of posts) {
      post('paintCream', x, z, deck, 3.6, 0.09);
      for (const s of [-1, 1]) if (Math.abs(z) > 1) p.beam('paintCream', [x, 2.95, z], [x + s * 0.6, 3.55, z], 0.06);
    }
    // A bumper rail with ways on, one in the middle of each side and one at each end.
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const w = x0 === x1 ? [0.09, 0] : [0, 0.09];
      p.box('paintBlue', [Math.min(x0, x1) - w[0]!, deck, Math.min(z0, z1) - w[1]!], [Math.max(x0, x1) + w[0]!, deck + 0.42, Math.max(z0, z1) + w[1]!], { solid: true });
      p.box('rust', [Math.min(x0, x1) - w[0]! * 1.4, deck + 0.42, Math.min(z0, z1) - w[1]! * 1.4], [Math.max(x0, x1) + w[0]! * 1.4, deck + 0.47, Math.max(z0, z1) + w[1]! * 1.4], {});
    };
    for (const z of [-5.75, 5.75]) { rail(-7.75, z, -5, z); rail(-3, z, 3, z); rail(5, z, 7.75, z); }
    for (const x of [-7.75, 7.75]) { rail(x, -5.6, x, -1.4); rail(x, 1.4, x, 5.6); }
    // Wire ceiling that carried the current, its frame, and a low hipped roof.
    p.sheet('wire', 8, 6, (u, v) => { const x = (u - 0.5) * 15.6, z = (v - 0.5) * 11.6; return [x, 3.45 - 0.5 * smooth(3.4, 0, Math.hypot(x - 4.5, z + 2)), z]; }, { both: true, uv: (u, v) => [u * 13, v * 9.6] });
    for (let i = 0; i <= 6; i++) p.beam('rust', [-7.8 + i * 2.6, 3.62, -5.8], [-7.8 + i * 2.6, 3.62, 5.8], 0.06, 0.12);
    for (const z of [-5.8, 0, 5.8]) p.beam('rust', [-7.9, 3.72, z], [7.9, 3.72, z], 0.08, 0.16);
    const roofTop = 5.15, ridge = 3.2, holes = (x: number, z: number) => Math.hypot(x + 3.4, z - 2.6) < 1.7 || Math.hypot(x - 5, z + 3.4) < 1.5;
    for (const s of [-1, 1]) {
      p.sheet('iron', 16, 6, (u, v) => { const x = s * (0.5 - u) * -2 * (8.4 + (ridge - 8.4) * v); return [x, 4.05 + (roofTop - 4.05) * v, s * 6.4 * (1 - v)]; }, {
        c: [0.62, 0.7, 0.66], both: true, uv: (u, v) => [u * 8.4, v * 3.3],
        keep: (i, j) => { const u = (i + 0.5) / 16, v = (j + 0.5) / 6; return !holes(s * (u - 0.5) * 2 * (8.4 + (ridge - 8.4) * v), s * 6.4 * (1 - v)); },
      });
      p.sheet('iron', 10, 5, (u, v) => [s * (8.4 + (ridge - 8.4) * v), 4.05 + (roofTop - 4.05) * v, s * (0.5 - u) * 12.8 * (1 - v)], { c: [0.62, 0.7, 0.66], both: true, uv: (u, v) => [u * 6.4, v * 2.8] });
    }
    // Fascia: painted panels with dead bulbs round them.
    const face = (n: number, span: number, off: number, yaw: number) => p.at(0, 0, 0, yaw, () => {
      for (let i = 0; i < n; i++) {
        const a = -span + (i * 2 * span) / n, b = a + (2 * span) / n, tint = [MUSTARD, RED, BLUE][i % 3]!;
        if (yaw === Math.PI && i === 1) continue;
        p.sheet('timber', 4, 2, (u, v) => [a + (b - a) * u, 3.62 + v * (0.72 + 0.2 * Math.sin(u * Math.PI)), off], { c: tint, both: true });
        bulbs([a + 0.1, 3.68, off + 0.05], [b - 0.1, 3.68, off + 0.05], 6);
      }
    });
    face(8, 8.4, 6.42, 0);
    face(8, 8.4, 6.42, Math.PI);
    face(6, 6.4, 8.42, Math.PI / 2);
    face(6, 6.4, 8.42, -Math.PI / 2);
    p.at(-8.5, 4.75, 0, -Math.PI / 2, () => sign('dodgems', 5.4));
    p.at(1, 4.75, 6.5, 0.02, () => sign('dodgems', 5.4));
    p.box('siding', [5.2, deck, -5.4], [7.2, deck + 1.1, -4], { c: RED, solid: true });
    p.box('boards', [5.1, deck + 1.1, -5.5], [7.3, deck + 1.16, -3.9]);
    climb([-7.7, 0.3, 5.7], [0, 0, 1], 3.4, 0);
    climb([7.7, 0.3, -5.7], [0, 0, -1], 3.6, 0);
    climb([3.9, 0.3, 5.7], [1, 0, 0], 3, 0);
    climb([-7.7, 0.3, -5.7], [-1, 0, 0], 2.6, 0);
  }));

  // ------------------------------------------------------- the helter-skelter
  p.inZone('skelter', () => p.at(24.5, 0, 21.5, -0.6, () => {
    const H = 11, base = 2.55, top = 1.75, N = 16, r = (y: number) => base + (top - base) * (y / H);
    // Boards in a barber's twist of red and cream.
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < 11; j++) {
        if (i === 0 && j < 2) continue;
        const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU, y0 = (j / 11) * H, y1 = ((j + 1) / 11) * H;
        const at = (a: number, y: number): V3 => [Math.sin(a) * r(y), y, Math.cos(a) * r(y)];
        const lit = (q: V3) => { const t = (Math.atan2(q[0], q[2]) / TAU) * 6 + q[1] * 0.55; return Math.floor(t + 60.25) % 2 ? RED : CREAM; };
        const mid = lit(at((a0 + a1) / 2, (y0 + y1) / 2));
        p.quad('siding', at(a0, y0), at(a1, y0), at(a1, y1), at(a0, y1), { c: mid });
      }
    }
    p.quad('black', [-0.1, 0, r(0) - 0.35], [1.1, 0, r(0) - 0.35], [1.1, 2, r(2) - 0.35], [-0.1, 2, r(2) - 0.35]);
    p.solidRound(base, 0, H, 16, top);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; p.beam('timber', [Math.sin(a) * (base + 0.03), 0, Math.cos(a) * (base + 0.03)], [Math.sin(a) * (top + 0.03), H, Math.cos(a) * (top + 0.03)], 0.12); }
    // The lantern and its roof.
    p.lathe('boards', [[top + 0.55, H - 0.02], [top + 0.55, H + 0.06], [0, H + 0.06]], 16, { hard: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, x = Math.sin(a) * (top + 0.4), z = Math.cos(a) * (top + 0.4);
      p.beam('timber', [x, H, z], [x, H + 1.7, z], 0.09, 0.09, { c: RED });
      const b = ((i + 1) / 8) * TAU;
      for (const y of [0.5, 0.9]) p.beam('timber', [x, H + y, z], [Math.sin(b) * (top + 0.4), H + y, Math.cos(b) * (top + 0.4)], 0.05, 0.05, { c: CREAM });
    }
    for (let i = 0; i < 16; i++) p.lathe('siding', [[top + 0.75, H + 1.62], [1.1, H + 2.5], [0.1, H + 3.7]], 1, { from: (i / 16) * TAU, to: ((i + 1) / 16) * TAU, c: i % 2 ? RED : CREAM, both: true });
    p.beam('rust', [0, H + 3.6, 0], [0, H + 4.9, 0], 0.05);
    p.sheet('canvas', 5, 2, (u, v) => [u * 0.9, H + 4.4 + v * 0.45 * (1 - u * 0.8) - u * 0.25, 0.08 * Math.sin(u * 7)], { both: true, c: RED });
    // The slide winds down outside, one turn and a third.
    const turns = 1.36, steps = 52, high = 6.6, inner = 2.5, outer = 3.75, start = -0.35;
    const y = (t: number) => high * (1 - t) ** 1.02 + 0.06, at = (t: number, rr: number, up: number): V3 => { const a = start - t * turns * TAU; return [Math.sin(a) * rr, y(t) + up, Math.cos(a) * rr]; };
    p.sheet('boards', 4, steps, (u, v) => at(v, outer + (inner - outer) * u, -0.1 * Math.sin(u * Math.PI)), { both: true, uv: (u, v) => [u * 0.6, v * 15], c: [0.95, 0.82, 0.62] });
    p.sheet('siding', 1, steps, (u, v) => at(v, outer + 0.02, 0.32 - u * 0.62), { both: true, tint: (_, v) => (Math.floor(v * 40) % 2 ? RED : CREAM) });
    for (let i = 0; i < steps; i++) {
      const a = i / steps, b = (i + 1) / steps;
      const ring = (d: number): V3[] => [at(a, inner - 0.2, d), at(b, inner - 0.2, d), at(b, outer, d), at(a, outer, d)];
      p.prism(ring(-0.35), ring(0));
    }
    for (let i = 1; i < 15; i++) {
      const t = i / 15, foot = at(t, outer - 0.08, 0);
      if (foot[1] < 0.9) continue;
      // Struts from the tower where the slide passes over itself, posts to the ground elsewhere.
      if (t > 0.26) p.beam('timber', [foot[0], 0, foot[2]], [foot[0], foot[1] - 0.3, foot[2]], 0.11, 0.11, { solid: true });
      p.beam('timber', at(t, inner - 0.1, -1), at(t, outer - 0.1, -0.2), 0.08);
    }
    p.box('canvas', [-4.9, 0.02, 1.2], [-3.2, 0.12, 2.4], { c: [0.5, 0.42, 0.3] });
    p.at(0.5, 3, r(3) + 0.12, 0, () => sign('skelter', 3.1));
    climb([0, 0.1, -base], [0, 0, -1], 6);
    climb([-base, 0.1, 0.4], [-1, 0, 0], 3.4);
  }));

  // ------------------------------------------------------------ the teacups
  p.inZone('teacups', () => p.at(13.2, 0, 20.6, 0.3, () => {
    p.disc('boards', 3.4, 0.2, 28, { c: [0.7, 0.68, 0.72] });
    for (let i = 0; i < 20; i++) p.lathe(i % 2 ? 'paintBlue' : 'paintCream', [[3.38, 0], [3.42, 0.2], [3.36, 0.205]], 2, { from: (i / 20) * TAU, to: ((i + 1) / 20) * TAU });
    p.solidRound(3.4, 0, 0.2, 20);
    [[0, 2, RED], [1.9, -0.3, TEAL], [-1.75, -0.4, MUSTARD], [0.1, -2.2, BLUE]].forEach(([x, z, tint], k) => p.at(x as number, 0.2, z as number, k * 1.3, () => {
      const c = tint as V3;
      p.lathe('paintCream', [[1.25, 0.04], [1.3, 0.1], [0.8, 0.12]], 22, { c });
      p.lathe('paintCream', [[0.62, 0.1], [0.75, 0.3], [0.92, 0.6], [0.98, 0.9], [0.93, 0.9]], 22, { tint: (_, v) => (v > 0.4 && v < 0.6 ? mul(c, 1.15) : [0.95, 0.92, 0.84]) });
      p.lathe('paintCream', [[0.93, 0.9], [0.86, 0.6], [0.68, 0.3]].reverse().map(([r, y]) => [r!, y!] as [number, number]), 22, { both: true, c: [0.8, 0.78, 0.72] });
      p.disc('boards', 0.72, 0.3, 14);
      p.tube('paintCream', [[0.94, 0.78, 0], [1.2, 0.8, 0], [1.3, 0.6, 0], [1.15, 0.38, 0], [0.8, 0.36, 0]], 0.05, 6);
      p.disc('paintYellow', 0.24, 0.72, 12);
      p.tube('rust', [[0, 0.3, 0], [0, 0.5, 0], [0, 0.72, 0]], 0.04, 6);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, b = ((i + 1) / 10) * TAU, ring = (r0: number, r1: number, y: number): V3[] => [[Math.sin(a) * r1, y, Math.cos(a) * r1], [Math.sin(b) * r1, y, Math.cos(b) * r1], [Math.sin(b) * r0, y, Math.cos(b) * r0], [Math.sin(a) * r0, y, Math.cos(a) * r0]];
        p.prism(ring(0.66, 0.92, 0), ring(0.82, 0.97, 0.88));
      }
      p.solidRound(0.72, 0, 0.3, 10);
    }));
    
  }));

  // ------------------------------------------------------------ stalls
  interface Stall { x: number; z: number; yaw: number; id: SignId; tint: V3; w?: number; ruin?: number; shut?: boolean }
  const stall = (s: Stall): void => p.at(s.x, 0, s.z, s.yaw, () => {
    const w = (s.w ?? 4.2) / 2, d = 1.5, ruin = s.ruin ?? 0.12, pale = CREAM;
    const at = (x: number, y: number, z: number) => p.world([x, y, z]);
    const lo = at(-w, 0, -d), hi = at(w, 2.6, d - 0.25);
    p.shades.push({ min: [Math.min(lo[0], hi[0]), 0, Math.min(lo[2], hi[2])], max: [Math.max(lo[0], hi[0]), 2.75, Math.max(lo[2], hi[2])], dark: 0.55 });
    p.box('boards', [-w, 0, -d], [w, 0.05, d], { grain: 0 });
    // Back and sides of painted boards.
    p.box('siding', [-w, 0, -d - 0.07], [w, 2.75, -d], { c: s.tint });
    p.solid([-w - 0.05, 0, -d - 0.1], [w + 0.05, 2.75, -d]);
    for (const e of [-1, 1]) {
      p.box('siding', [e > 0 ? w : -w - 0.07, 0, -d], [e > 0 ? w + 0.07 : -w, 2.6, d - 0.5], { c: mix(s.tint, pale, 0.25) });
      p.solid([e > 0 ? w : -w - 0.08, 0, -d], [e > 0 ? w + 0.08 : -w, 2.6, d - 0.5]);
      p.beam('timber', [e * (w + 0.02), 0, d], [e * (w + 0.02), 2.62, d], 0.11, 0.11, { solid: true });
    }
    // A counter with a gap to walk in by.
    const gap = 1.35, end = w - gap;
    p.box('timber', [-w, 0, d - 0.55], [end, 0.86, d - 0.48], { grain: 1, c: pale });
    p.box('siding', [-w, 0, d - 0.07], [end, 0.86, d], { c: s.tint });
    p.box('siding', [end - 0.07, 0, d - 0.48], [end, 0.86, d - 0.07], { c: s.tint });
    p.box('boards', [-w - 0.05, 0.86, d - 0.6], [end + 0.05, 0.92, d + 0.08]);
    p.solid([-w, 0, d - 0.58], [end, 0.92, d + 0.05]);
    for (const y of [1.25, 1.8]) {
      p.box('boards', [-w + 0.05, y, -d], [w - 0.05, y + 0.04, -d + 0.36]);
      for (const x of [-w * 0.6, w * 0.6]) p.beam('rust', [x, y - 0.22, -d + 0.02], [x, y, -d + 0.3], 0.03);
    }
    for (const y of [1.25, 1.8]) p.solid([-w, y, -d], [w, y + 0.04, -d + 0.36]);
    // Striped canvas over a light frame, sagging, torn, and hanging in scallops at the front.
    const strips = Math.round(w * 4), front = d + 0.75, back = -d - 0.15;
    const fall = ruin > 0.3 ? 0.9 : 0;
    const y = (x: number, t: number) => 2.62 + t * 0.62 - fall * smooth(-w * 0.2, w, x) * (1 - t) - 0.1 * Math.sin(t * Math.PI) * (1 + 0.4 * Math.sin(x * 3));
    for (let i = 0; i < strips; i++) {
      const a = -w - 0.2 + (i * (2 * w + 0.4)) / strips, b = a + (2 * w + 0.4) / strips, torn = p.rng() < ruin, c = i % 2 ? pale : mul(s.tint, 1.25);
      const edge = Math.floor(p.random(1, 5));
      p.sheet('canvas', 2, 7, (u, v) => { const x = a + (b - a) * u; return [x, y(x, v), front + (back - front) * v]; }, { c, both: true, keep: (_, j) => !torn || j < edge || j > edge + 1 });
      if (p.rng() > ruin * 0.8) {
        const drop = p.random(0.24, 0.34);
        p.sheet('canvas', 4, 2, (u, v) => { const x = a + (b - a) * u; return [x, y(x, 0) - (1 - v) * drop * (0.55 + 0.45 * Math.sin(u * Math.PI)), front + 0.02 + 0.04 * Math.sin(x * 9) * (1 - v)]; }, { c, both: true });
      }
    }
    for (const x of [-w - 0.1, w + 0.1]) p.beam('timber', [x, y(x, 0) - 0.05, front], [x, y(x, 1) - 0.05, back], 0.06, 0.08);
    p.beam('timber', [-w - 0.1, y(-w, 0) - 0.05, front - 0.05], [w + 0.1, y(w, 0) - 0.05, front - 0.05], 0.06, 0.08);
    p.beam('timber', [-w, 2.62, d], [w, 2.62 - fall * 0.5, d], 0.07, 0.1);
    if (!fall) p.solid([-w - 0.1, 2.68, back], [w + 0.1, 3, front]);
    p.within(new Matrix4().makeRotationZ(ruin > 0.2 ? -0.1 : 0.01).setPosition(0, ruin > 0.2 ? 3.35 : 3.55, d - 0.1), () => sign(s.id, Math.min(3.6, 2 * w - 0.4)));
    for (const x of [-1.1, 1.1]) p.beam('rust', [x, 2.8, d - 0.2], [x, 3.7, d - 0.2], 0.04);
    if (s.shut) {
      p.sheet('iron', 1, 1, (u, v) => [-w + u * (end + w), 0.95 + v * 1.65, d - 0.1], { both: true, c: [0.6, 0.62, 0.6], uv: (u, v) => [v * 0.8, u * 1.4] });
      p.solid([-w, 0.9, d - 0.14], [end, 2.6, d - 0.06]);
    }
    climb([-w - 0.08, 0.05, 0], [-1, 0, 0], 2.8);
    if (p.rng() > 0.4) climb([w * 0.4, 0.05, -d - 0.1], [0, 0, -1], 3);
    if (ruin > 0.2) climb([-w * 0.4, 0.05, d + 0.05], [0, 0, 1], 0.7, 0.9);
  });

  p.inZone('stalls_west', () => {
    stall({ x: -29.2, z: 8.6, yaw: Math.PI / 2, id: 'duck', tint: TEAL });
    stall({ x: -29.2, z: 14.4, yaw: Math.PI / 2, id: 'coconut', tint: MUSTARD, ruin: 0.4 });
    stall({ x: -29.2, z: 20.4, yaw: Math.PI / 2, id: 'darts', tint: BLUE });
    stall({ x: -24.2, z: 26.4, yaw: Math.PI, id: 'prizes', tint: GREEN, shut: true });
  });
  p.inZone('stalls_east', () => {
    stall({ x: -16.8, z: 11, yaw: -Math.PI / 2, id: 'hoopla', tint: RED });
    stall({ x: -16.8, z: 17, yaw: -Math.PI / 2, id: 'sweets', tint: [0.55, 0.2, 0.24], ruin: 0.25 });
  });
  p.inZone('teas', () => {
    stall({ x: 15.6, z: 27, yaw: Math.PI, id: 'teas', tint: GREEN, w: 6 });
  });

  // Test-your-strength, still standing, in the middle of the alley.
  p.inZone('stalls_west', () => p.at(-22.8, 0, 15.6, 0.5, () => {
    p.box('boards', [-0.7, 0, -0.5], [0.7, 0.25, 1.1], { c: [0.9, 0.6, 0.5], solid: true });
    p.box('timber', [-0.3, 0.25, -0.35], [0.3, 4.6, -0.2], { c: CREAM, solid: true });
    for (let i = 0; i < 9; i++) p.box('timber', [-0.26, 0.9 + i * 0.38, -0.2], [0.26, 1.06 + i * 0.38, -0.19], { c: [RED, MUSTARD, TEAL][i % 3]! });
    p.beam('rust', [0, 0.3, -0.16], [0, 4.6, -0.16], 0.05);
    p.within(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 4.85, -0.25), () => p.lathe('paintYellow', [[0.42, 0], [0.4, 0.09], [0.2, 0.2], [0, 0.22]], 14, { both: true }));
    p.at(0, 0.25, 0.55, 0, () => p.lathe('rust', [[0.16, 0], [0.16, 0.12], [0, 0.14]], 10));
    bulbs([-0.35, 0.8, -0.2], [-0.35, 4.5, -0.2], 12);
    bulbs([0.35, 0.8, -0.2], [0.35, 4.5, -0.2], 12);
  }));

  // ------------------------------------------------------------ the ghost train
  p.inZone('ghost', () => {
    const X0 = -31, X1 = -17, Z0 = -14, Z1 = 4, T = 0.2, H = 3.2;
    const dim: V3 = [0.95, 0.88, 0.8];
    /** A wall along x (`dir` 0) or z (2) at `at`, from a to b, with doorways [middle, width]. */
    const wall = (dir: 0 | 2, at: number, a: number, b: number, doors: [number, number][], t = T, mat = 'wallpaper', c: V3 = dim) => {
      const put = (from: number, to: number, y0: number, y1: number, touch: boolean) => {
        if (to - from < 0.01) return;
        const lo: V3 = dir === 0 ? [from, y0, at - t / 2] : [at - t / 2, y0, from], hi: V3 = dir === 0 ? [to, y1, at + t / 2] : [at + t / 2, y1, to];
        p.box(mat, lo, hi, { c, grain: 1, solid: touch });
      };
      let from = a;
      for (const [m, w] of [...doors].sort((q, r) => q[0] - r[0])) {
        put(from, m - w / 2, 0, H, true);
        put(m - w / 2, m + w / 2, 2.35, H, true);
        from = m + w / 2;
        // Door frame.
        for (const e of [-1, 1]) {
          const q = m + (e * w) / 2, lo: V3 = dir === 0 ? [q - 0.06, 0, at - t / 2 - 0.03] : [at - t / 2 - 0.03, 0, q - 0.06], hi: V3 = dir === 0 ? [q + 0.06, 2.41, at + t / 2 + 0.03] : [at + t / 2 + 0.03, 2.41, q + 0.06];
          p.box('timber', lo, hi, { c: [0.35, 0.25, 0.28] });
        }
      }
      put(from, b, 0, H, true);
    };
    const E = T / 2;
    wall(2, X1 - E, Z0, Z1, [[-3.5, 2.2], [2, 1.6]]);
    wall(2, X0 + E, Z0, Z1, []);
    wall(0, Z0 + E, X0, X1, [[-19.8, 1.8]]);
    wall(0, Z1 - E, X0, X1, [[-27.6, 1.8]]);
    wall(2, -22.5, Z0, Z1, [[-11, 1.7], [-4, 1.8], [2, 1.6]]);
    wall(0, -7, X0, X1, [[-28, 1.8], [-19.8, 1.6]]);
    wall(0, 0, -22.5, X1, []);
    wall(0, -1, X0, -22.5, [[-25, 1.8]]);
    // Floors: boards, with the ghost train's rails wandering from room to room.
    p.sheet('boards', 7, 9, (u, v) => [X0 + u * (X1 - X0), 0.015, Z1 + (Z0 - Z1) * v], { c: [0.55, 0.48, 0.42] });
    const line = new CatmullRomCurve3(([[-16, 0, -3.5], [-19.4, 0, -3.7], [-24, 0, -4], [-27.6, 0, -5], [-28, 0, -7.2], [-27.4, 0, -10], [-24.6, 0, -11], [-21, 0, -11], [-19.6, 0, -8.6], [-19.8, 0, -6.4], [-20.2, 0, -4.4], [-22.4, 0, -4]] as V3[]).map((q) => new Vector3(...q)), false, 'centripetal');
    const many = line.getSpacedPoints(70);
    for (const s of [-0.28, 0.28]) p.tube('rust', many.map((q, i) => { const d = many[Math.min(70, i + 1)]!.clone().sub(many[Math.max(0, i - 1)]!).normalize(); return [q.x - d.z * s, 0.05, q.z + d.x * s] as V3; }), 0.025, 5);
    // Ceiling with its boards showing, open to the sky in two places.
    const hole = (x: number, z: number) => Math.hypot(x + 28.2, z + 11.2) < 1.7 || Math.hypot(x + 25.2, (z + 3) * 0.8) < 1.1;
    const nx = 28, nz = 36, dx = (X1 - X0) / nx, dz = (Z1 - Z0) / nz;
    const open = (i: number, j: number) => hole(X0 + (i + 0.5) * dx, Z1 - (j + 0.5) * dz);
    p.sheet('boards', nx, nz, (u, v) => [X1 + (X0 - X1) * u, H, Z1 + (Z0 - Z1) * v], { c: [0.42, 0.37, 0.34], uv: (u, v) => [u * 7, v * 9], keep: (i, j) => !open(nx - 1 - i, j) });
    p.sheet('iron', nx, nz, (u, v) => [X0 + (X1 - X0) * u, H + 0.2, Z1 + (Z0 - Z1) * v], { c: [0.7, 0.6, 0.55], uv: (u, v) => [u * 7, v * 9], keep: (i, j) => !open(i, j) });
    for (let j = 0; j < nz; j += 2) {
      // The roof as solid strips, broken at the holes.
      let from = -1;
      for (let i = 0; i <= nx; i++) {
        const shut = i < nx && !(open(i, j) && open(i, j + 1));
        if (shut && from < 0) from = i;
        if (!shut && from >= 0) { p.solid([X0 + from * dx, H, Z1 - (j + 2) * dz], [X0 + i * dx, H + 0.2, Z1 - j * dz]); from = -1; }
      }
    }
    for (const [x, z, l] of [[-29.6, -11.9, 3], [-28.2, -11.2, 3.2], [-26.8, -11.4, 3]] as const) p.beam('boards', [x, H + 0.08, z - l / 2], [x + 0.1, H + 0.08, z + l / 2], 0.09, 0.15);
    for (let i = 0; i < 9; i++) { const x = p.random(-29.6, -27), z = p.random(-12.4, -10); p.beam('boards', [x, 0.06, z], [x + p.random(-1, 1), p.random(0.06, 0.4), z + p.random(-1, 1)], 0.14, 0.03); }

    // Outside: painted boards, and a front like a haunted street, three gables and a tower.
    const skin = 0.05;
    const clad = (dir: 0 | 2, at: number, out: number, a: number, b: number, doors: [number, number][], h: number, tint: V3) => {
      const put = (from: number, to: number, y0: number, y1: number) => {
        if (to - from < 0.01) return;
        const n0 = Math.min(at, at + out * skin), n1 = Math.max(at, at + out * skin);
        p.box('siding', dir === 0 ? [from, y0, n0] : [n0, y0, from], dir === 0 ? [to, y1, n1] : [n1, y1, to], { c: tint, grain: dir });
      };
      let from = a;
      for (const [m, w] of doors) { put(from, m - w / 2, 0, h); put(m - w / 2, m + w / 2, 2.35, h); from = m + w / 2; }
      put(from, b, 0, h);
    };
    clad(0, Z0, -1, X0, X1, [[-19.8, 1.8]], 3.6, mul(PLUM, 1.3));
    clad(0, Z1, 1, X0, X1, [[-27.6, 1.8]], 3.6, mul(PLUM, 1.3));
    clad(2, X0, -1, Z0, Z1, [], 3.6, PLUM);
    clad(2, X1, 1, Z0, Z1, [[-3.5, 2.2], [2, 1.6]], 3.6, PLUM);
    p.solid([X0, H, Z0], [X1, 3.6, Z0 + 0.12]);
    p.solid([X0, H, Z1 - 0.12], [X1, 3.6, Z1]);
    // Gables: [middle, half width, eaves, peak, tint].
    const gables: [number, number, number, number, V3][] = [[-11, 2.9, 4.4, 6.8, mul(GREEN, 0.75)], [-4, 3.9, 5, 8.6, mul(PLUM, 1.5)], [2, 2, 4.2, 6.2, [0.24, 0.16, 0.1]]];
    for (const [m, w, eaves, peak, tint] of gables) {
      const x = X1 + 0.07;
      for (let i = 0; i < 8; i++) {
        const a = m - w + (i * 2 * w) / 8, b = a + w / 4, top = (z: number) => peak - (Math.abs(z - m) / w) * (peak - eaves);
        p.sheet('siding', 1, 3, (u, v) => { const z = b + (a - b) * u; return [x + 0.03, 3.55 + (top(z) - 3.55) * v, z]; }, { c: tint, both: true });
      }
      for (const s of [-1, 1]) p.beam('timber', [x + 0.08, eaves - 0.25, m + s * (w + 0.25)], [x + 0.08, peak + 0.1, m], 0.2, 0.16, { c: [0.55, 0.5, 0.5] });
      // Crooked windows, black behind their bars, one shutter hanging.
      for (const z of w > 3 ? [m - 1.7, m + 1.7] : [m]) p.within(new Matrix4().makeRotationY(Math.PI / 2).multiply(new Matrix4().makeRotationZ(p.random(-0.09, 0.09))).setPosition(x + 0.06, w > 3 ? 5.9 : 4.7, z), () => {
        p.quad('black', [-0.45, -0.6, 0], [0.45, -0.6, 0], [0.45, 0.6, 0], [-0.45, 0.6, 0]);
        for (const [q, r] of [[[-0.5, -0.65], [0.5, -0.65]], [[-0.5, 0.65], [0.5, 0.65]], [[-0.5, -0.65], [-0.5, 0.65]], [[0.5, -0.65], [0.5, 0.65]], [[0, -0.6], [0, 0.6]], [[-0.45, 0], [0.45, 0]]] as [[number, number], [number, number]][]) p.beam('timber', [...q, 0.03], [...r, 0.03], 0.07, 0.07, { c: [0.7, 0.68, 0.6] });
      });
    }
    p.solid([X1 - 0.1, H, Z0], [X1 + 0.12, 5, Z1]);
    p.at(X1 + 0.3, 4.15, -3.6, Math.PI / 2, () => sign('ghost', 6.2));
    // The tower at the corner.
    p.at(X1 - 1.4, 3.4, Z0 + 1.6, 0, () => {
      p.box('siding', [-1.2, 0, -1.2], [1.2, 4.6, 1.2], { c: mul(PLUM, 1.1), solid: true });
      for (let k = 0; k < 4; k++) p.at(0, 0, 0, (k * Math.PI) / 2, () => {
        p.sheet('iron', 2, 4, (u, v) => { const r = 1.6 * (1 - v) ** 1.35 + 0.02; return [(u - 0.5) * 2 * r, 4.5 + v * 3.8, r]; }, { c: [0.42, 0.42, 0.46], both: true });
        p.quad('black', [-0.4, 2.3, 1.22], [0.4, 2.3, 1.22], [0.4, 3.7, 1.22], [-0.4, 3.7, 1.22]);
        for (const x of [-0.42, 0.42]) p.beam('timber', [x, 2.25, 1.25], [x, 3.75, 1.25], 0.07, 0.07, { c: [0.7, 0.68, 0.6] });
      });
      p.beam('rust', [0, 8, 0], [0.12, 9.3, 0], 0.04);
    });
    // Steps of the front: a short canopy over the way in.
    p.sheet('canvas', 10, 4, (u, v) => [X1 + 0.1 + (1 - v) * 1.5, 2.75 + v * 0.5 - 0.06 * Math.sin(v * 3), -1.9 - u * 3.2], { both: true, c: mul(PLUM, 2) });
    for (const z of [-2, -5]) p.beam('rust', [X1 + 1.5, 2.72, z], [X1 + 0.1, 3.2, z], 0.04);
    climb([X1 + 0.1, 0.1, -9.5], [1, 0, 0], 5.2);
    climb([X1 + 0.1, 0.1, -13.4], [1, 0, 0], 4.2);
    climb([X1 + 0.1, 0.1, 3.7], [1, 0, 0], 4);
    climb([-23, 0.1, Z1 + 0.06], [0, 0, 1], 3.4);
    climb([-30, 0.1, Z1 + 0.06], [0, 0, 1], 3.2);
    climb([-24, 0.1, Z0 - 0.06], [0, 0, -1], 3.4);
    climb([-28.6, 0.1, Z0 - 0.06], [0, 0, -1], 3.4);

    // Inside: a cemetery of plaster, a crypt, and a hall of mirrors.
    for (const [x, z, a] of [[-30, -9.2, 0.1], [-29.8, -12.9, -0.12], [-24.2, -13, 0.08], [-25.8, -8, 3.2]] as const) p.at(x, 0, z, a, () => {
      p.box('plaster', [-0.32, 0, -0.07], [0.32, 0.75, 0.07], { solid: true, c: [0.75, 0.78, 0.72] });
      p.within(new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.75, -0.07), () => p.lathe('plaster', [[0.32, 0], [0.32, 0.14], [0, 0.14]], 10, { from: Math.PI / 2, to: (Math.PI * 3) / 2, hard: true, both: true }));
    });
    for (const [x, z] of [[-30, -5.9], [-30, -2]] as const) {
      p.box('plaster', [x - 0.55, 0, z - 0.9], [x + 0.55, 0.62, z + 0.9], { solid: true, c: [0.7, 0.68, 0.66] });
      p.box('plaster', [x - 0.65, 0.62, z - 1], [x + 0.65, 0.74, z + 1], { solid: true, c: [0.82, 0.8, 0.76] });
    }
    const pane = (x: number, z: number, yaw: number) => p.at(x, 0, z, yaw, () => {
      p.box('timber', [-0.62, 0, -0.05], [0.62, 2.3, 0.05], { c: MUSTARD, solid: true });
      for (const s of [1, -1]) p.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => p.quad('mirror', [-0.53, 0.12, 0.055], [0.53, 0.12, 0.055], [0.53, 2.18, 0.055], [-0.53, 2.18, 0.055]));
    });
    pane(-29.3, 1.6, 0.3);
    pane(-25.4, 1.9, -0.5);
    pane(-24.2, 3.25, 0.15);
    pane(-29.9, -0.2, 1.3);
    for (const [x, z] of [[-20, -3.6], [-20, 2], [-24.6, -8.8], [-19.6, -10.6], [-27, -4], [-26.6, 1.5]] as const) p.beam('rust', [x, 2.75, z], [x, H, z], 0.015);
  });

  // ------------------------------------------------------------ the yard
  p.inZone('yard', () => {
    const x0 = -30, x1 = -23, z0 = -27, z1 = -21, H = 3, t = 0.1, grey: V3 = [0.72, 0.74, 0.72];
    const side = (lo: V3, hi: V3) => p.box('iron', lo, hi, { solid: true, c: grey, grain: 1 });
    side([x0, 0, z0], [x1, H, z0 + t]);
    side([x0, 0, z0], [x0 + t, H, z1]);
    side([x1 - t, 0, z0], [x1, H, -24.6]);
    side([x1 - t, 0, -23.1], [x1, H, z1]);
    side([x1 - t, 2.3, -24.6], [x1, H, -23.1]);
    side([x0, 0, z1 - t], [-28.6, H, z1]);
    side([-24.8, 0, z1 - t], [x1, H, z1]);
    side([-28.6, 2.6, z1 - t], [-24.8, H, z1]);
    p.box('plaster', [x0, 0, z0], [x1, 0.03, z1], { c: [0.5, 0.5, 0.5] });
    for (const s of [-1, 1]) p.sheet('iron', 4, 3, (u, v) => { return [s > 0 ? x0 - 0.3 + u * 7.6 : x1 + 0.3 - u * 7.6, 4 - (1 - v) * 1.05, -24 + s * (1 - v) * 3.35]; }, { both: true, c: [0.7, 0.55, 0.48], uv: (u, v) => [u * 3.8, v * 1.8] });
    for (const x of [x0 + 0.05, x1 - 0.05]) p.sheet('iron', 8, 1, (u, v) => { const z = z0 + u * 6; return [x, H + v * (1 - Math.abs(z + 24) / 3) * 0.95, z]; }, { both: true, c: grey });
    p.solid([x0 - 0.2, H, z0 - 0.2], [x1 + 0.2, H + 0.25, z1 + 0.2]);
    for (const x of [-28, -26.5, -25]) p.beam('boards', [x, H - 0.08, z0 + t], [x, H - 0.08, z1 - t], 0.08, 0.16);
    p.box('boards', [-29.8, 0.86, -26.85], [-25.4, 0.94, -26.1], { solid: true });
    for (const x of [-29.7, -27.6, -25.5]) for (const z of [-26.75, -26.2]) p.beam('boards', [x, 0, z], [x, 0.86, z], 0.09);
    p.beam('rust', [-26.5, 2.75, -24], [-26.5, H, -24], 0.02);
    // Doors that no longer slide.
    p.at(-24.2, 0, z1 + 0.12, 0, () => p.within(new Matrix4().makeRotationZ(-0.05), () => p.box('iron', [-0.9, 0, 0], [1, 2.6, 0.05], { c: [0.7, 0.4, 0.32], grain: 1 })));
    // A cargo box used for spares, open at one end.
    p.at(-19.6, 0, -25.6, 0.12, () => {
      const w = 1.2, l = 2.9, h = 2.5;
      p.box('paintBlue', [-w, 0, -l], [-w + 0.06, h, l], { solid: true });
      p.box('paintBlue', [w - 0.06, 0, -l], [w, h, l], { solid: true });
      p.box('paintBlue', [-w, 0, -l], [w, h, -l + 0.06], { solid: true });
      p.box('paintBlue', [-w, h - 0.06, -l], [w, h, l], { solid: true });
      p.box('boards', [-w, 0, -l], [w, 0.06, l], { c: [0.6, 0.56, 0.5] });
      for (let i = 0; i < 15; i++) for (const s of [-1, 1]) p.box('paintBlue', [s > 0 ? w : -w - 0.03, 0.12, -l + 0.12 + i * 0.38], [s > 0 ? w + 0.03 : -w, h - 0.12, -l + 0.3 + i * 0.38], {});
      p.at(-w, 0, l, -2.1, () => p.box('paintBlue', [0, 0.05, 0], [1.14, h - 0.05, 0.05], {}));
    });
    // Old ride parts: a car off the wheel, a length of its rim, a heap of timbers.
    p.within(new Matrix4().makeRotationZ(1.45).setPosition(-26.6, 0.98, -17.6), () => gondola(p, 'paintYellow', false));
    p.solid([-28.4, 0, -18.4], [-26.2, 1.4, -16.8]);
    p.tube('rust', Array.from({ length: 12 }, (_, i) => { const a = 0.5 + i * 0.16; return [-20 + Math.cos(a) * 5, 0.12 + i * 0.05, -21 + Math.sin(a) * 4.4] as V3; }), 0.07, 6);
    for (let i = 0; i < 12; i++) p.beam('timber', [-31 + p.random(0, 0.3), 0.1 + Math.floor(i / 4) * 0.17, -19.8 + (i % 4) * 0.24], [-28 + p.random(-0.4, 0.4), 0.1 + Math.floor(i / 4) * 0.17, -19.7 + (i % 4) * 0.24], 0.17, 0.15);
    p.solid([-31, 0, -19.95], [-27.9, 0.55, -18.85]);
    climb([x1 + 0.05, 0.1, -21.8], [1, 0, 0], 3);
    climb([-29, 0.1, z1 + 0.05], [0, 0, 1], 2.6);
  });

  // ------------------------------------------------------------ the entrance
  p.inZone('entrance', () => {
    for (const s of [-1, 1]) {
      p.at(s * 4.6, 0, 25.6, Math.PI, () => booth('tickets', s > 0 ? TEAL : RED, true));
      // Pylons of the arch.
      p.at(s * 7.2, 0, 26.2, 0, () => {
        p.box('plaster', [-0.7, 0, -0.7], [0.7, 0.8, 0.7], { solid: true });
        latticeLeg(p, [0, 0.8, 0], [0, 6.6, 0], 0.9, 0.7, 'paintCream', 'rust');
        p.solid([-0.42, 0.8, -0.42], [0.42, 6.6, 0.42]);
        p.at(0, 6.6, 0, 0, () => p.lathe('paintRed', [[0.7, 0], [0.7, 0.12], [0.2, 0.5], [0.3, 0.8], [0, 1.3]], 10));
      });
      climb([s * 7.2, 0.8, 25.75], [0, 0, -1], 5, 0.25);
    }
    for (const z of [-0.32, 0.32]) {
      p.tube('paintCream', Array.from({ length: 21 }, (_, i) => { const u = i / 20 - 0.5; return [u * 14, 6.35 + 1.5 * (1 - 4 * u * u), 26.2 + z] as V3; }), 0.06, 6);
      p.tube('paintCream', Array.from({ length: 21 }, (_, i) => { const u = i / 20 - 0.5; return [u * 14, 4.7 + 1.5 * (1 - 4 * u * u), 26.2 + z] as V3; }), 0.06, 6);
    }
    for (let i = 0; i <= 20; i++) {
      const u = i / 20 - 0.5, y = 1.5 * (1 - 4 * u * u), n = (i + 1) / 20 - 0.5, y1 = 1.5 * (1 - 4 * n * n);
      p.beam('rust', [u * 14, 4.7 + y, 25.88], [u * 14, 6.35 + y, 25.88], 0.04);
      p.beam('rust', [u * 14, 4.7 + y, 26.52], [u * 14, 6.35 + y, 26.52], 0.04);
      p.beam('rust', [u * 14, 6.35 + y, 25.88], [u * 14, 6.35 + y, 26.52], 0.035);
      if (i < 20) p.beam('rust', [u * 14, 4.7 + y, 26.52], [n * 14, 6.35 + y1, 26.52], 0.03);
    }
    // EVERJOY in sheet metal letters. They face the park too, so nobody reads them backwards; two hang loose.
    const word = letters('EVERJOY', 1.55, 1.9);
    word.each.forEach((l, i) => {
      const x = word.width / 2 - l.x - l.w / 2, u = x / 14, y = 5.55 + 1.5 * (1 - 4 * u * u);
      const loose = i === 3 ? 0.42 : i === 5 ? -0.16 : p.random(-0.03, 0.03);
      p.within(new Matrix4().makeRotationY(Math.PI).multiply(new Matrix4().makeRotationZ(-4 * 1.5 * 2 * u / 14 + loose)).setPosition(x, y - (i === 3 ? 0.35 : 0), 25.74), () => {
        for (const s of l.strokes) {
          const q = s.map(([a, b]) => [a - l.x - l.w / 2, 0.775 - b] as [number, number]);
          for (let k = 1; k < q.length; k++) p.beam('paintRed', [...q[k - 1]!, 0], [...q[k]!, 0], 0.24, 0.12, { up: [0, 0, 1] });
          for (const [a, b] of q.filter((_, k) => k % 2 === 0)) bulbs([a, b, 0.09], [a, b, 0.09], 1, 0.04);
        }
      });
    });
    // The gates, chained.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 14; i++) p.tube('rust', [[s * (0.1 + i * 0.235), 0.15, 28.2], [s * (0.1 + i * 0.235), 1.2, 28.2], [s * (0.1 + i * 0.235), 2.3 + 0.35 * Math.sin((i / 13) * Math.PI * 0.5), 28.2]], 0.016, 5);
      for (const y of [0.2, 1.2, 2.2]) p.beam('rust', [s * 0.05, y, 28.2], [s * 3.3, y, 28.2], 0.05);
      p.box('plaster', [s > 0 ? 3.3 : -3.9, 0, 27.9], [s > 0 ? 3.9 : -3.3, 2.9, 28.5], { solid: true });
      p.at(s * 3.6, 2.9, 28.2, 0, () => p.lathe('plaster', [[0.42, 0], [0.42, 0.12], [0.12, 0.2], [0.3, 0.42], [0.3, 0.6], [0, 0.85]], 12));
    }
    p.solid([-3.4, 0, 28.1], [3.4, 4, 28.3]);
    p.at(0, 1.5, 28.12, Math.PI, () => sign('closed', 1.8));
    // Turnstiles, seized.
    for (const x of [-1.7, 0, 1.7]) {
      p.box('paintBlue', [x - 0.18, 0, 25], [x + 0.18, 1.02, 26.1], { solid: true });
      for (let k = 0; k < 3; k++) p.beam('rust', [x + 0.18, 0.86, 25.5], [x + 0.62, 0.86 + 0.3 * Math.sin(k * 2.1), 25.5 + 0.36 * Math.cos(k * 2.1)], 0.045);
    }
    // A dry fountain in the middle of the square.
    p.at(0, 0, 18.4, 0, () => {
      p.lathe('plaster', [[2.2, 0], [2.2, 0.5], [2.3, 0.52], [2.3, 0.62], [1.95, 0.62], [1.95, 0.14]], 28, { hard: true, c: [0.86, 0.86, 0.82] });
      p.disc('puddle', 1.97, 0.3, 28);
      p.disc('leaves', 1.96, 0.16, 28);
      p.lathe('plaster', [[0.5, 0.1], [0.42, 0.4], [0.2, 0.6], [0.2, 1.2], [0.9, 1.5], [0.95, 1.58], [0.2, 1.52], [0.14, 2], [0.45, 2.2], [0.48, 2.26], [0, 2.2]], 18, { c: [0.86, 0.86, 0.82] });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU, b = ((i + 1) / 14) * TAU, ring = (y: number): V3[] => [[Math.sin(a) * 2.3, y, Math.cos(a) * 2.3], [Math.sin(b) * 2.3, y, Math.cos(b) * 2.3], [Math.sin(b) * 1.95, y, Math.cos(b) * 1.95], [Math.sin(a) * 1.95, y, Math.cos(a) * 1.95]];
        p.prism(ring(0), ring(0.62));
      }
      p.solidRound(0.45, 0, 2.2, 8);
      p.solidRound(1.98, 0, 0.15, 14);
    });
    p.at(-7.5, 1.7, 21.5, 2.2, () => { sign('bye', 2.4); for (const x of [-0.9, 0.9]) p.beam('timber', [x, -1.7, -0.08], [x, 0.4, -0.08], 0.09); });
    p.at(9.6, 1.4, 15.6, -2.6, () => { sign('out', 1.8); for (const x of [-0.7, 0.7]) p.beam('timber', [x, -1.4, -0.08], [x, 0.3, -0.08], 0.09); });
  });
  p.inZone('coaster', () => p.at(16.9, 1.3, -11.2, 0.5, () => { sign('out', 1.8); for (const x of [-0.7, 0.7]) p.beam('timber', [x, -1.3, -0.08], [x, 0.3, -0.08], 0.09); }));

  // ------------------------------------------------------ lamps, wires, flags
  p.inZone('lamps', () => {
    const heads: V3[] = [];
    for (const [x, z, lean] of [[-10, 14.5, 0.02], [8.4, 13, -0.05], [-12, -4.5, 0.03], [9.6, -4.4, 0.02], [-10.2, 23.2, 0.09], [9.4, 22.8, 0.01], [-22.6, 21.4, -0.03], [-14.5, -14.8, 0.02]] as const) {
      p.within(new Matrix4().makeRotationZ(lean).setPosition(x, 0, z), () => {
        p.lathe('paintCream', [[0.24, 0], [0.24, 0.1], [0.14, 0.2], [0.11, 0.7], [0.075, 0.85], [0.055, 4], [0.09, 4.1], [0, 4.2]], 10, { c: [0.35, 0.45, 0.42] });
        p.solidRound(0.16, 0, 4, 6);
        for (const s of [-1, 1]) {
          p.tube('paintCream', [[0, 3.8, 0], [s * 0.35, 4.05, 0], [s * 0.6, 3.95, 0], [s * 0.62, 3.8, 0]], 0.025, 6, { c: [0.35, 0.45, 0.42] });
          if (p.rng() > 0.3) p.at(s * 0.62, 3.6, 0, 0, () => p.lathe('bulb', [[0, -0.16], [0.13, -0.1], [0.17, 0.02], [0.12, 0.15], [0.06, 0.2]], 16, { c: [0.7, 0.68, 0.6] }));
        }
        climb([0, 0.1, 0], [0, 0, 1], x < 0 ? 2.8 : 1.2, 0);
      });
      heads.push([x - Math.sin(lean) * 4.1, 4.1, z]);
    }
    const string = (a: V3, b: V3, sag: number, flags: boolean) => {
      const n = 22, at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      p.tube('black', Array.from({ length: n + 1 }, (_, i) => at(i / n)), 0.012, 4);
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), many = Math.round(l / (flags ? 0.42 : 0.7));
      for (let i = 1; i < many; i++) {
        const q = at(i / many);
        if (!flags) { bulbs([q[0], q[1] - 0.07, q[2]], q, 1, 0.055); continue; }
        if (p.rng() < 0.22) continue;
        const w = 0.13, ux = (dx / l) * w, uz = (dz / l) * w, sw = p.random(-0.1, 0.1), c = [RED, CREAM, TEAL, MUSTARD][i % 4]!;
        p.quad('canvas', [q[0] - uz * sw * 3, q[1] - 0.3, q[2] + ux * sw * 3], [q[0] + 0.001 - uz * sw * 3, q[1] - 0.3, q[2] + ux * sw * 3], [q[0] + ux, q[1], q[2] + uz], [q[0] - ux, q[1], q[2] - uz], { both: true, c });
      }
    };
    string(heads[0]!, heads[4]!, 0.7, true);
    string(heads[1]!, heads[5]!, 0.6, true);
    string(heads[0]!, heads[1]!, 1.1, false);
    string(heads[4]!, heads[5]!, 1, true);
    string(heads[2]!, [-7.4, 4.1, 5.8], 0.5, true);
    string(heads[3]!, [4.2, 4.1, 4], 0.5, false);
    string([-27.2, 3.2, 11.4], [-18.6, 3.2, 13.2], 0.35, true);
    string([-27.2, 3.2, 17.4], heads[6]!, 0.3, false);
    string(heads[6]!, [-18.6, 3.2, 19], 0.3, true);
  });

  // ------------------------------------------------------------ the edge
  p.inZone('edge', () => {
    const [X, Z] = HALF, step = 2;
    const run = (from: [number, number], to: [number, number], wire: (at: number) => boolean) => {
      const dx = to[0] - from[0], dz = to[1] - from[1], l = Math.hypot(dx, dz), n = Math.round(l / step), yaw = Math.atan2(-dz, dx);
      for (let i = 0; i < n; i++) {
        const x = from[0] + (dx * (i + 0.5)) / n, z = from[1] + (dz * (i + 0.5)) / n;
        if (Math.abs(x) < 4 && z > 27) continue;
        p.within(new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(p.random(-0.05, 0.05))).setPosition(x, 0, z), () => {
          const w = l / n / 2;
          p.beam('rust', [-w, 0, -0.05], [-w, 2.5, -0.05], 0.07, 0.07, { ends: false });
          if (wire(i)) {
            p.quad('wire', [-w, 0.05, 0], [w, 0.05, 0], [w, 2.3, 0], [-w, 2.3, 0], { both: true });
            p.tube('rust', [[-w, 2.32, 0], [0, 2.32, 0], [w, 2.32, 0]], 0.025, 5);
          } else {
            const h = 2.35 + p.random(-0.08, 0.1), c = mix([0.8, 0.82, 0.8], [TEAL, [0.7, 0.3, 0.22], MUSTARD][i % 3]! as V3, 0.55);
            p.sheet('iron', 1, 2, (u, v) => [(u - 0.5) * 2 * w, 0.02 + v * h, 0.03 * Math.sin(v * 3)], { both: true, c });
          }
        });
        if (p.rng() > 0.35 && !wire(i)) climb([x + (Math.abs(dz) > 1 ? -Math.sign(x) * 0.05 : 0), 0.05, z + (Math.abs(dx) > 1 ? -Math.sign(z) * 0.05 : 0)], Math.abs(dz) > 1 ? [-Math.sign(x), 0, 0] : [0, 0, -Math.sign(z)], p.random(1.6, 2.8));
      }
    };
    run([-X, Z], [X, Z], () => false);
    run([-X, -Z], [-X, Z], () => false);
    run([X, -Z], [X, Z], (i) => i > 9 && i < 22);
    run([-X, -Z], [X, -Z], (i) => i > 18);
    // Nobody leaves, however high they have climbed.
    for (const s of [-1, 1]) {
      p.solid([-X - 0.5, 0, s * Z - (s < 0 ? 0.5 : 0)], [X + 0.5, 18, s * Z + (s > 0 ? 0.5 : 0)]);
      p.solid([s * X - (s < 0 ? 0.5 : 0), 0, -Z], [s * X + (s > 0 ? 0.5 : 0), 18, Z]);
    }
    // The slit between the ghost train and the fence is filled with brambles.
    p.solid([-X, 0, -14], [-31, 6, 4]);
  });

  // ------------------------------------------------------------ the ground
  const paths: [number, number, number, number, number][] = [
    // from, to, half width
    [0, 28, 0, 12, 5], [0, 12, -9, -1, 3], [0, 12, 6.5, -1, 2.4], [-9, -1, -12, -16.5, 2.2], [6.5, -1, 8, -8, 2], [8, -8, -12, -18, 2], [-9, 6, -21, 7, 2.4], [-23, 6, -23, 23, 3.4],
    [-23, 23, -9, 21, 2], [-9, 21, 0, 21, 2.4], [0, 14, 12, 14, 2], [12, 14, 21, 14.5, 2], [8, -3, 12, 6, 1.8], [18, 14, 18, 25, 2.2], [18, 24, 8, 24, 1.6], [-16, -16, -24, -18, 2.2], [-26, -20.5, -25, -18, 1.6], [-15, -3.5, -9, -2, 1.8],
    [-15.6, 2, -9, 5, 1.4], [8, -8, 20, -13, 1.6], [20, -13, 24, -17, 2.4], [-10, -18, 9, -18.4, 1.6], [-19, -16, -19.5, -21, 1.6],
  ];
  /** Under a sound roof nothing grows; under the holes in the ghost train's it does. */
  const roofed = (x: number, z: number) => (x > -31 && x < -17 && z > -14 && z < 4 && Math.hypot(x + 28.2, z + 11.2) > 2.1 && Math.hypot(x + 25.2, z + 3) > 1.5) || (x > -30 && x < -23 && z > -27 && z < -21);
  const wild = (x: number, z: number): number => {
    if (roofed(x, z)) return 0;
    let d = Infinity;
    for (const [ax, az, bx, bz, w] of paths) {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t) - w);
    }
    const n = noise(x * 0.3, 7, z * 0.3) * 0.6 + noise(x * 1.1, 3, z * 1.1) * 0.4;
    return Math.min(1, Math.max(0, smooth(-1.6, 3.4, d) * 0.85 + (n - 0.5) * 0.75));
  };
  p.inZone('ground', () => {
    const [X, Z] = HALF;
    p.solid([-X - 1, -1, -Z - 1], [X + 1, 0, Z + 1]);
    const tone = (q: V3): V3 => { const k = 0.5 + 0.35 * noise(q[0] * 0.23, 1, q[2] * 0.23); return [k, k * 0.98, k * 0.95]; };
    // Asphalt nearly everywhere, cracked slabs in the square and round the carousel.
    const paved = (x: number, z: number) => (Math.abs(x) < 9 && z > 14) || Math.hypot(x + 2, z - 5) < 9;
    for (const slab of [false, true]) {
      for (let a = -4; a < 4; a++) for (let b = -4; b < 4; b++) {
        const x0 = a * 8, z0 = b * 7.25;
        p.inZone(`ground_${a < 0 ? 'w' : 'e'}${b < 0 ? 'n' : 's'}`, () => p.sheet(slab ? 'paving' : 'asphalt', 8, 8, (u, v) => [x0 + u * 8, 0, z0 + (1 - v) * 7.25], {
          tint: (u, v) => tone([x0 + u * 8, 0, z0 + (1 - v) * 7.25]), uv: (u, v) => [(x0 + u * 8) / (slab ? 3 : 4), (z0 + (1 - v) * 7.25) / (slab ? 3 : 4)],
          keep: (i, j) => paved(x0 + i + 0.5, z0 + (7.5 - j) * (7.25 / 8)) === slab,
        }));
      }
    }
    // Grass and drifted leaves over it, with torn edges.
    const cover = (mat: string, lift: number, cell: number, amount: (x: number, z: number) => number, tint: (x: number, z: number) => V3) => {
      const n = 8, sx = (2 * X) / 8, sz = (2 * Z) / 8;
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
        const x0 = -X + a * sx, z0 = -Z + b * sz, q = Math.round(n / cell), at = (u: number, v: number): [number, number] => [x0 + u * sx, z0 + (1 - v) * sz];
        const near = (i: number, j: number) => { for (const [e, f] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) if (amount(...at((i + e) / q, (j + f) / q)) > 0.12) return true; return false; };
        p.inZone(`ground_${a < 4 ? 'w' : 'e'}${b < 4 ? 'n' : 's'}`, () => p.sheet(mat, q, q, (u, v) => { const [x, z] = at(u, v); return [x, lift, z]; }, {
          uv: (u, v) => { const [x, z] = at(u, v), t = SURFACE[mat]!.tile; return [x / t, z / t]; },
          tint: (u, v) => tint(...at(u, v)), alpha: (u, v) => amount(...at(u, v)), keep: near,
        }));
      }
    };
    cover('puddle', 0.008, 1, (x, z) => smooth(0.62, 0.8, noise(x * 0.34 + 9, 2, z * 0.34)) * (roofed(x, z) ? 0 : 1 - smooth(0.2, 0.45, wild(x, z))), () => [1, 1, 1]);
    cover('leaves', 0.014, 1, (x, z) => smooth(0.5, 0.86, noise(x * 0.42, 21, z * 0.42)) * (roofed(x, z) ? 0.45 : 0.95), () => [0.62, 0.52, 0.42]);
    cover('grass', 0.022, 1, (x, z) => smooth(0.12, 0.75, wild(x, z)), (x, z) => { const k = 0.62 + 0.3 * noise(x * 0.5, 4, z * 0.5); return [k * 0.86, k * 0.98, k * 0.72]; });
  });
  p.inZone('beyond', () => {
    // Fields past the fence, rising into the mist.
    const [X, Z] = HALF;
    p.sheet('lawn', 48, 10, (u, v) => {
      const a = u * TAU, k = v * v, out = 1 + k * 2.6;
      const sx = Math.cos(a), sz = Math.sin(a), m = Math.max(Math.abs(sx) / (X - 0.1), Math.abs(sz) / (Z - 0.1));
      const r = (1 / m) * (1 - k) + (1 / m) * k * out;
      return [sx * r, k * (3 + 5 * noise(sx * 3 + 5, 1, sz * 3 + 5)) - (v === 0 ? 0.03 : 0), sz * r];
    }, { both: true, c: [0.5, 0.55, 0.42], uv: (u, v) => [Math.cos(u * TAU) * (9 + v * 22), Math.sin(u * TAU) * (9 + v * 22)] });
  });

  return { ivy, wild };
}

/** Where the carousel's horses stand, in its own frame, and how they are turned. */
export const HORSES: { x: number; z: number; yaw: number; r: number }[] = [];
for (let i = 0; i < 16; i++) {
  if (i === 2 || i === 7 || i === 11 || i === 14) continue;
  const r = i % 2 ? 3.3 : 4.75, a = (i / 16) * TAU + 0.1;
  HORSES.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a + Math.PI / 2, r });
}
/** The carousel's middle and turn, to place them by. */
export const CAROUSEL = { x: -2, z: 5, yaw: 0.2, deck: 0.35 };

/** A car of the big wheel, hanging from the origin: a round tub under a striped parasol. */
function gondola(p: Mesher, paint: string, pole = true): void {
  p.lathe(paint, [[0, -1.96], [0.55, -1.95], [0.78, -1.75], [0.92, -1.4], [0.95, -1.02], [0.98, -0.98], [0.9, -0.98]], 14, {});
  p.lathe('paintCream', [[0.7, -1.7], [0.88, -1.3], [0.9, -0.98]], 14, { both: true, c: [0.6, 0.58, 0.52] });
  p.disc('boards', 0.86, -1.55, 12, { c: [0.6, 0.55, 0.5] });
  for (let i = 0; i < 12; i++) p.lathe(i % 2 ? paint : 'paintCream', [[1.08, -0.02], [1.02, 0.1], [0.5, 0.34], [0, 0.42]], 1, { from: (i / 12) * TAU, to: ((i + 1) / 12) * TAU, both: true });
  if (pole) p.tube('rust', [[0, -1.55, 0], [0, -0.6, 0], [0, 0.4, 0]], 0.035, 6);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; p.tube('rust', [[Math.sin(a) * 0.93, -0.98, Math.cos(a) * 0.93], [Math.sin(a) * 0.97, -0.5, Math.cos(a) * 0.97], [Math.sin(a) * 1, 0.02, Math.cos(a) * 1]], 0.02, 5); }
}

/** A tapering box girder from a to b: four corner bars and zigzag lacing. */
function latticeLeg(p: Mesher, a: V3, b: V3, w0: number, w1: number, chord: string, lace: string): void {
  const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A), n = Math.max(4, Math.round(dir.length() / 1.1));
  dir.normalize();
  const s = new Vector3(0, 0, 1).addScaledVector(dir, -dir.z).normalize(), t = dir.clone().cross(s);
  const at = (i: number, k: number): V3 => {
    const w = (w0 + ((w1 - w0) * i) / n) / 2, c = A.clone().lerp(B, i / n);
    return c.addScaledVector(s, w * (k === 0 || k === 3 ? -1 : 1)).addScaledVector(t, w * (k < 2 ? -1 : 1)).toArray() as V3;
  };
  for (let k = 0; k < 4; k++) {
    p.beam(chord, at(0, k), at(n, k), 0.09);
    for (let i = 0; i < n; i++) {
      p.beam(lace, at(i, i % 2 ? k : (k + 1) % 4), at(i + 1, i % 2 ? (k + 1) % 4 : k), 0.035, 0.035, { ends: false });
      if (i) p.beam(lace, at(i, k), at(i, (k + 1) % 4), 0.035, 0.035, { ends: false });
    }
  }
}

/** How far a spot is from everything solid that stands on the ground, up to `most`. */
export function room(p: Mesher, x: number, z: number, most = 3): number {
  let best = most;
  for (const s of p.solids) {
    if (s.max[1] < 0.1 || s.min[1] > 1.6) continue;
    if (x < s.min[0] - best || x > s.max[0] + best || z < s.min[2] - best || z > s.max[2] + best) continue;
    best = Math.min(best, clearance(s, x, z));
  }
  return best;
}
