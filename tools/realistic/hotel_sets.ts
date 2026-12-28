/**
 * Decides where everything in the hotel stands, from the list of rooms alone, so
 * it can be tested without a model. `furnish` in hotel_props.ts places the result.
 *
 * Each kind of room has a set below: a list of wishes in order of importance.
 * A wish is granted where the thing fits: clear of doorways, windows, counters
 * and other furniture, and never where it would cut one doorway off from
 * another. So the sets follow the building when its rooms change. The layout
 * is the same on every bake, because chance is seeded by the room's id.
 */
import { HOTEL_ITEMS, type ItemKey } from './hotel_props.ts';
import type { V3 } from './kit.ts';

export type RoomKind = 'lobby' | 'lounge' | 'dining' | 'bar' | 'kitchen' | 'corridor' | 'landing' | 'bedroom' | 'store';
/** North is -Z, east is +X. */
export type WallSide = 'n' | 's' | 'e' | 'w';
export interface Box { min: V3; max: V3 }

export interface HotelRoom {
  id: string;
  kind: RoomKind;
  /** The clear inside: wall faces, top of the floor, underside of the ceiling. */
  min: V3;
  max: V3;
  /** `from` and `to` run along the wall, in world X or Z. A window's `sill` is its height above the floor. */
  openings: { wall: WallSide; from: number; to: number; kind: 'door' | 'window'; sill?: number }[];
  /** Front desk, bar, worktops: built by the shell, kept clear of, and set with things. */
  counters?: Box[];
  /** Stairs, pillars, voids and starting places: nothing goes here. */
  blocked?: Box[];
}

export interface Placement {
  item: ItemKey;
  room: string;
  /** Middle of the underside. */
  pos: V3;
  yaw: number;
  /** Left out of some rounds. */
  optional?: true;
  /** When there are too many props, higher ranks are the first to go. 1 always stays. */
  rank: 1 | 2 | 3;
  /** What it stands on, if not the floor. */
  on?: Placement;
}

/** A carpet on the floor: seen, but too thin to matter to anyone's feet. */
export interface Rug { room: string; min: V3; max: V3; colour?: 'blue' | 'green' }

export interface HotelLight { room: string; kind: RoomKind; pos: V3; grand: boolean }

/** As many as the rules in docs/PARTS.md allow. */
const MOST_PROPS = 160;
const PI = Math.PI;
const FACING: Record<WallSide, number> = { n: 0, s: PI, w: PI / 2, e: -PI / 2 };
const WALLS: WallSide[] = ['n', 's', 'e', 'w'];
/** Room for a standing person, with a little to spare. */
const BODY = 0.42;
const CELL = 0.2;

/** A rectangle on the floor, turned by `yaw`, reaching from y0 to y1. */
interface Foot { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }

function overlap(a: Foot, b: Foot, gap = 0): boolean {
  if (a.y1 <= b.y0 + 0.01 || b.y1 <= a.y0 + 0.01) return false;
  const reach = (f: Foot, nx: number, nz: number) =>
    Math.abs(nx * Math.cos(f.yaw) - nz * Math.sin(f.yaw)) * f.hx + Math.abs(nx * Math.sin(f.yaw) + nz * Math.cos(f.yaw)) * f.hz;
  for (const t of [a.yaw, a.yaw + PI / 2, b.yaw, b.yaw + PI / 2]) {
    const nx = Math.cos(t), nz = -Math.sin(t);
    if (Math.abs((b.x - a.x) * nx + (b.z - a.z) * nz) >= reach(a, nx, nz) + reach(b, nx, nz) + gap) return false;
  }
  return true;
}

const footOfBox = (b: Box): Foot => ({
  x: (b.min[0] + b.max[0]) / 2, z: (b.min[2] + b.max[2]) / 2, hx: (b.max[0] - b.min[0]) / 2, hz: (b.max[2] - b.min[2]) / 2,
  yaw: 0, y0: b.min[1], y1: b.max[1],
});

/** The hotel marks each starting place with a square of 1.2 m. */
const isStart = (b: Box) => [0, 2].every((i) => Math.abs(b.max[i]! - b.min[i]! - 1.2) < 0.001);

function footOf(item: ItemKey, pos: V3, yaw: number): Foot {
  const [w, h, d] = HOTEL_ITEMS[item].size;
  return { x: pos[0], z: pos[2], hx: w / 2, hz: d / 2, yaw, y0: pos[1], y1: pos[1] + h };
}

export const placementFoot = (p: Placement): Foot => footOf(p.item, p.pos, p.yaw);

interface Wish { rank?: 1 | 2 | 3; optional?: boolean }
interface WallWish extends Wish {
  walls?: WallSide[];
  /** Where along the wall: into a corner, in the middle, near a spot, or anywhere. */
  at?: 'corner' | 'middle' | 'any' | { x: number; z: number };
  /** Space kept free on each side. */
  gap?: number;
}
/** One thing in a group: metres right of and in front of the group's middle. */
type Part = [item: ItemKey, x: number, z: number, yaw: number, wish?: Wish];

class Room {
  readonly placed: Placement[] = [];
  readonly lights: HotelLight[] = [];
  readonly rugs: Rug[] = [];
  readonly width: number;
  readonly depth: number;
  readonly area: number;
  readonly height: number;
  /** Sides with a wall. A gallery is open towards the hall it hangs in. */
  private readonly sides: WallSide[];
  private readonly solid: Foot[];
  /** Starting places: kept clear, but walked across. */
  private readonly starts: Foot[];
  private readonly doorways: Foot[];
  private readonly doorCells: number[];
  private readonly nx: number;
  private readonly nz: number;
  private empty: ReturnType<Room['walk']> | null = null;
  private seed = 2166136261;

  constructor(readonly def: HotelRoom, readonly nth = 0, private readonly turns = new Map<string, number>(), others: HotelRoom[] = []) {
    for (const c of def.id) this.seed = Math.imul(this.seed ^ c.charCodeAt(0), 16777619);
    this.width = def.max[0] - def.min[0];
    this.depth = def.max[2] - def.min[2];
    this.height = def.max[1] - def.min[1];
    const blocked = def.blocked ?? [];
    this.solid = [...(def.counters ?? []), ...blocked.filter((b) => !isStart(b))].map(footOfBox);
    this.starts = blocked.filter(isStart).map(footOfBox);
    this.sides = WALLS.filter((side) => {
      const y = def.min[1] + 1, m = this.middle;
      const [x, z] = { n: [m.x, def.min[2] - 0.1], s: [m.x, def.max[2] + 0.1], w: [def.min[0] - 0.1, m.z], e: [def.max[0] + 0.1, m.z] }[side] as [number, number];
      return !others.some((o) => o !== def && x > o.min[0] && x < o.max[0] && y > o.min[1] && y < o.max[1] && z > o.min[2] && z < o.max[2]);
    });
    const free = this.solid.reduce((n, s) => n - s.hx * s.hz * 4, this.width * this.depth);
    this.area = Math.max(1, free);
    this.nx = Math.ceil(this.width / CELL);
    this.nz = Math.ceil(this.depth / CELL);
    this.doorways = def.openings.filter((o) => o.kind === 'door').map((o) => {
      const mid = (o.from + o.to) / 2, half = (o.to - o.from) / 2 + 0.1, reach = 0.55;
      const flat = o.wall === 'n' || o.wall === 's';
      const edge = { n: def.min[2] + reach, s: def.max[2] - reach, w: def.min[0] + reach, e: def.max[0] - reach }[o.wall];
      return { x: flat ? mid : edge, z: flat ? edge : mid, hx: flat ? half : reach, hz: flat ? reach : half, yaw: 0, y0: def.min[1], y1: def.max[1] };
    });
    this.doorCells = this.doorways.map((d) => this.cell(d.x, d.z));
  }

  random(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** One of a list. Every room that asks with the same list gets the next one, so neighbours differ. */
  pick<T>(...list: T[]): T {
    const key = JSON.stringify(list), turn = this.turns.get(key) ?? 0;
    this.turns.set(key, turn + 1);
    return list[turn % list.length]!;
  }

  get middle(): { x: number; z: number } {
    return { x: (this.def.min[0] + this.def.max[0]) / 2, z: (this.def.min[2] + this.def.max[2]) / 2 };
  }

  private cell(x: number, z: number): number {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.def.min[0]) / CELL)));
    const j = Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.def.min[2]) / CELL)));
    return j * this.nx + i;
  }

  private fits(f: Foot, gap = 0.02): boolean {
    const { min, max } = this.def;
    const ex = Math.abs(Math.cos(f.yaw)) * f.hx + Math.abs(Math.sin(f.yaw)) * f.hz;
    const ez = Math.abs(Math.sin(f.yaw)) * f.hx + Math.abs(Math.cos(f.yaw)) * f.hz;
    if (f.x - ex < min[0] || f.x + ex > max[0] || f.z - ez < min[2] || f.z + ez > max[2] || f.y1 > max[1]) return false;
    for (const o of this.def.openings) {
      if (o.kind !== 'window' || f.y1 <= min[1] + (o.sill ?? 0.9)) continue;
      // Nothing tall right in front of a window.
      const flat = o.wall === 'n' || o.wall === 's';
      const near = { n: f.z - ez - min[2], s: max[2] - f.z - ez, w: f.x - ex - min[0], e: max[0] - f.x - ex }[o.wall] < 0.35;
      const [at, half] = flat ? [f.x, ex] : [f.z, ez];
      if (near && at + half > o.from && at - half < o.to) return false;
    }
    if ([...this.solid, ...this.starts, ...this.doorways].some((s) => overlap(f, s, gap))) return false;
    return !this.placed.some((p) => overlap(f, placementFoot(p), gap));
  }

  /** Marks the floor a person can stand on, walks it from the first open doorway, and counts. */
  private walk(things: Foot[]): { free: number; reached: number; doors: boolean[] } {
    const { min } = this.def;
    const shut = new Uint8Array(this.nx * this.nz);
    for (const f of things) {
      if (f.y0 > min[1] + 1.7) continue;
      const r = Math.hypot(f.hx, f.hz) + BODY, c = Math.cos(f.yaw), s = Math.sin(f.yaw);
      for (let j = Math.max(0, Math.floor((f.z - r - min[2]) / CELL)); j < Math.min(this.nz, (f.z + r - min[2]) / CELL); j++) {
        for (let i = Math.max(0, Math.floor((f.x - r - min[0]) / CELL)); i < Math.min(this.nx, (f.x + r - min[0]) / CELL); i++) {
          const dx = min[0] + (i + 0.5) * CELL - f.x, dz = min[2] + (j + 0.5) * CELL - f.z;
          const u = Math.max(0, Math.abs(dx * c - dz * s) - f.hx), v = Math.max(0, Math.abs(dx * s + dz * c) - f.hz);
          if (u * u + v * v < BODY * BODY) shut[j * this.nx + i] = 1;
        }
      }
    }
    let free = 0;
    for (const v of shut) if (!v) free++;
    const start = this.doorCells.find((d) => !shut[d]) ?? shut.indexOf(0);
    const queue = start >= 0 ? [start] : [];
    if (start >= 0) shut[start] = 2;
    for (let q = 0; q < queue.length; q++) {
      const at = queue[q]!, i = at % this.nx;
      for (const [ok, to] of [[i > 0, at - 1], [i < this.nx - 1, at + 1], [at >= this.nx, at - this.nx], [at + this.nx < shut.length, at + this.nx]] as const) {
        if (ok && !shut[to]) {
          shut[to] = 2;
          queue.push(to);
        }
      }
    }
    return { free, reached: queue.length, doors: this.doorCells.map((d) => shut[d] === 2) };
  }

  /**
   * Whether a person can still get from every doorway to every other, and
   * nearly everywhere else, as they could in the empty room. Doorways under a
   * staircase do not count: the plan marks their floor as taken.
   */
  private open(extra: Foot[]): boolean {
    this.empty ??= this.walk(this.solid);
    const walls = this.placed.filter((p) => !p.on && !HOTEL_ITEMS[p.item].scenery).map(placementFoot);
    const now = this.walk([...this.solid, ...walls, ...extra]);
    return this.empty.doors.every((was, i) => !was || now.doors[i]) && now.reached * this.empty.free > now.free * this.empty.reached * 0.92;
  }
  private add(item: ItemKey, pos: V3, yaw: number, wish: Wish = {}, on?: Placement): Placement {
    const p: Placement = {
      item, room: this.def.id, pos: pos.map((v) => Math.round(v * 1000) / 1000) as V3, yaw, rank: wish.rank ?? 2,
      ...(wish.optional && { optional: true as const }), ...(on && { on }),
    };
    this.placed.push(p);
    return p;
  }

  /** Stands something with its back to a wall. */
  wall(item: ItemKey, wish: WallWish = {}): Placement | null {
    const { min, max } = this.def, [w, , d] = HOTEL_ITEMS[item].size, gap = wish.gap ?? 0.06;
    const spots: { x: number; z: number; yaw: number; score: number }[] = [];
    for (const side of (wish.walls ?? WALLS).filter((w) => this.sides.includes(w))) {
      const flat = side === 'n' || side === 's';
      const lo = (flat ? min[0] : min[2]) + w / 2 + 0.05, hi = (flat ? max[0] : max[2]) - w / 2 - 0.05;
      const back = { n: min[2] + d / 2, s: max[2] - d / 2, w: min[0] + d / 2, e: max[0] - d / 2 }[side];
      // Clear of the skirting board.
      const line = back + (side === 'n' || side === 'w' ? 0.035 : -0.035);
      for (let t = lo; t <= hi; t += 0.1) {
        const x = flat ? t : line, z = flat ? line : t, at = wish.at ?? 'any';
        const score = at === 'corner' ? Math.min(t - lo, hi - t) + this.random() * 0.05
          : at === 'middle' ? Math.abs(t - (lo + hi) / 2) + this.random() * 0.05
          : at === 'any' ? this.random() : Math.hypot(x - at.x, z - at.z);
        spots.push({ x, z, yaw: FACING[side], score });
      }
    }
    spots.sort((a, b) => a.score - b.score);
    let tries = 0;
    for (const s of spots) {
      const pos: V3 = [s.x, min[1], s.z], f = footOf(item, pos, s.yaw);
      if (!this.fits(f, gap)) continue;
      if (this.open([f])) return this.add(item, pos, s.yaw, wish);
      if (++tries > 40) break;
    }
    return null;
  }

  /** Stands a group somewhere on the open floor, as near to `near` as it goes. All of it or none. */
  group(parts: Part[], opts: { near?: { x: number; z: number }; yaws?: number[]; gap?: number } = {}): Placement[] | null {
    const { min, max } = this.def, near = opts.near ?? this.middle, gap = opts.gap ?? 0.5;
    const spots: { x: number; z: number; score: number }[] = [];
    for (let x = min[0] + 0.5; x < max[0] - 0.4; x += 0.25) {
      for (let z = min[2] + 0.5; z < max[2] - 0.4; z += 0.25) spots.push({ x, z, score: Math.hypot(x - near.x, z - near.z) });
    }
    spots.sort((a, b) => a.score - b.score);
    let tries = 0;
    for (const s of spots) {
      for (const yaw of opts.yaws ?? [0, PI / 2]) {
        const c = Math.cos(yaw), n = Math.sin(yaw);
        const at = parts.map(([item, dx, dz, turn, wish]) => ({ item, pos: [s.x + dx * c + dz * n, min[1], s.z - dx * n + dz * c] as V3, yaw: yaw + turn, wish }));
        const feet = at.map((p) => footOf(p.item, p.pos, p.yaw));
        if (!feet.every((f) => this.fits(f, gap))) continue;
        if (this.open(feet)) return at.map((p) => this.add(p.item, p.pos, p.yaw, p.wish));
        if (++tries > 40) return null;
      }
    }
    return null;
  }

  /** Puts something on top of a piece of furniture, `x` right of and `z` in front of its middle. */
  on(host: Placement | null | undefined, item: ItemKey, x = 0, z = 0, yaw = 0, wish: Wish = {}): Placement | null {
    // Nothing may be left hanging when its table sits a round out.
    if (!host || host.optional || !this.placed.includes(host)) return null;
    const c = Math.cos(host.yaw), n = Math.sin(host.yaw), [w, h, d] = HOTEL_ITEMS[host.item].size;
    if (Math.abs(x) > w / 2 - 0.05 || Math.abs(z) > d / 2 - 0.05) return null;
    const pos: V3 = [host.pos[0] + x * c + z * n, host.pos[1] + h, host.pos[2] - x * n + z * c];
    return this.fits(footOf(item, pos, host.yaw + yaw), 0) ? this.add(item, pos, host.yaw + yaw, wish, host) : null;
  }

  /** The longest counter: the front of the desk or the bar. */
  get counter(): Box | undefined {
    const long = (c: Box) => Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]);
    return [...(this.def.counters ?? [])].sort((a, b) => long(b) - long(a))[0];
  }

  /** Puts something on a counter, `t` of the way along it, facing the room. `back` moves it away from the front edge, or towards it. */
  onCounter(counter: Box, item: ItemKey, t: number, wish: Wish = {}, back = 0): Placement | null {
    const f = footOfBox(counter), long = f.hx >= f.hz, [w, , d] = HOTEL_ITEMS[item].size;
    const half = (long ? f.hx : f.hz) - Math.max(w, d) / 2 - 0.05, off = (t * 2 - 1) * half;
    const spare = Math.max(0, (long ? f.hz : f.hx) - d / 2 - 0.04), to = long ? Math.sign(this.middle.z - f.z) || 1 : Math.sign(this.middle.x - f.x) || 1;
    const deep = -to * Math.max(-spare, Math.min(spare, back));
    const pos: V3 = [f.x + (long ? off : deep), f.y1, f.z + (long ? deep : off)];
    // The till faces whoever works behind the counter.
    const m = this.middle, yaw = (long ? (m.z >= f.z ? 0 : PI) : (m.x >= f.x ? PI / 2 : -PI / 2)) + (item === 'register' ? PI : 0);
    const foot = footOf(item, pos, yaw);
    if (foot.y1 > this.def.max[1] || this.placed.some((p) => overlap(foot, placementFoot(p), 0.02))) return null;
    return this.add(item, pos, yaw, wish);
  }

  /** Stands a row of seats along the open side of a counter. */
  alongCounter(counter: Box, item: ItemKey, spacing: number, most: number, wish: Wish = {}): void {
    const f = footOfBox(counter), long = f.hx >= f.hz, m = this.middle, d = HOTEL_ITEMS[item].size[2];
    const side = long ? Math.sign(m.z - f.z) || 1 : Math.sign(m.x - f.x) || 1;
    const half = long ? f.hx : f.hz, n = Math.min(most, Math.floor((half * 2) / spacing));
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * spacing, out = (long ? f.hz : f.hx) + d / 2 + 0.12;
      const pos: V3 = long ? [f.x + t, this.def.min[1], f.z + side * out] : [f.x + side * out, this.def.min[1], f.z + t];
      const yaw = (long ? (side > 0 ? PI : 0) : (side > 0 ? -PI / 2 : PI / 2)) + (this.random() - 0.5) * 0.5;
      const foot = footOf(item, pos, yaw);
      if (this.fits(foot) && this.open([foot])) this.add(item, pos, yaw, { ...wish, rank: i < 2 ? 1 : i < 4 ? 2 : 3, optional: i % 3 === 2 });
    }
  }

  /** Lays a carpet of this size around a spot, cut short at the walls. `yaw` swaps the sides at a quarter turn. */
  rug(at: { x: number; z: number } | undefined, w: number, d: number, yaw = 0, colour?: Rug['colour']): void {
    if (!at) return;
    const { min, max } = this.def, turned = Math.abs(Math.sin(yaw)) > 0.5, hx = (turned ? d : w) / 2, hz = (turned ? w : d) / 2;
    const lo: V3 = [Math.max(at.x - hx, min[0] + 0.25), min[1], Math.max(at.z - hz, min[2] + 0.25)];
    const hi: V3 = [Math.min(at.x + hx, max[0] - 0.25), min[1] + 0.012, Math.min(at.z + hz, max[2] - 0.25)];
    const foot = { ...footOfBox({ min: lo, max: hi }), y1: min[1] + 0.05 };
    if (hi[0] - lo[0] < 0.8 || hi[2] - lo[2] < 0.8 || this.solid.some((s) => overlap(foot, s))) return;
    this.rugs.push({ room: this.def.id, min: lo, max: hi, ...(colour && { colour }) });
  }

  /** Hangs something flat on a wall, its middle `y` above the floor. */
  hang(item: ItemKey, opts: { above?: Placement | null; walls?: WallSide[]; y?: number } = {}): void {
    if (opts.above === null) return;
    const { min, max } = this.def, [w, h, d] = HOTEL_ITEMS[item].size;
    const spots: { x: number; z: number; yaw: number; score: number }[] = [];
    for (const side of (opts.walls ?? WALLS).filter((w) => this.sides.includes(w))) {
      const flat = side === 'n' || side === 's', lo = (flat ? min[0] : min[2]) + w / 2 + 0.2, hi = (flat ? max[0] : max[2]) - w / 2 - 0.2;
      const line = { n: min[2] + d / 2 + 0.004, s: max[2] - d / 2 - 0.004, w: min[0] + d / 2 + 0.004, e: max[0] - d / 2 - 0.004 }[side];
      for (let t = lo; t <= hi; t += 0.1) {
        // Not across a doorway or window.
        if (this.def.openings.some((o) => o.wall === side && t + w / 2 + 0.12 > o.from && t - w / 2 - 0.12 < o.to)) continue;
        const x = flat ? t : line, z = flat ? line : t;
        spots.push({ x, z, yaw: FACING[side], score: opts.above ? Math.hypot(x - opts.above.pos[0], z - opts.above.pos[2]) : this.random() });
      }
    }
    spots.sort((a, b) => a.score - b.score);
    const over = opts.above ? opts.above.pos[1] - min[1] + HOTEL_ITEMS[opts.above.item].size[1] + 0.25 + h / 2 : 0;
    const y = Math.max(opts.y ?? 1.65, over) - h / 2;
    if (y + h > this.height - 0.15) return;
    for (const s of spots) {
      // Measured from its middle, so half its depth is on the way to the wall.
      if (opts.above && s.score > HOTEL_ITEMS[opts.above.item].size[2] / 2 + 0.35) return;
      const pos: V3 = [s.x, min[1] + y, s.z];
      // Seen from the room, so nothing may stand right in front of it either.
      const foot = { ...footOf(item, pos, s.yaw) }, deep = { ...foot, hz: 0.5 };
      if (this.solid.some((f) => overlap(deep, f)) || this.placed.some((p) => overlap(HOTEL_ITEMS[p.item].scenery ? foot : deep, placementFoot(p), 0.1))) continue;
      this.add(item, pos, s.yaw, { rank: 1 });
      return;
    }
  }

  /** Hangs chandeliers from the ceiling, spread along the room, if a person can walk under them. */
  chandeliers(item: 'chandelier' | 'grandChandelier', every: number): void {
    const { min, max } = this.def, h = HOTEL_ITEMS[item].size[1];
    // A gallery is lit by the hall.
    if (this.height - h < 2.2 || this.sides.length < 4) return;
    const nx = Math.max(1, Math.round(this.width / every)), nz = Math.max(1, Math.round(this.depth / every));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const pos: V3 = [min[0] + ((i + 0.5) * this.width) / nx, max[1] - h, min[2] + ((j + 0.5) * this.depth) / nz];
        const foot = footOf(item, pos, 0);
        if (this.solid.some((f) => overlap(foot, f)) || this.placed.some((p) => overlap(foot, placementFoot(p)))) continue;
        this.add(item, pos, 0, { rank: 1 });
        this.lights.push({ room: this.def.id, kind: this.def.kind, pos: [pos[0], pos[1] + h * 0.35, pos[2]], grand: item === 'grandChandelier' });
      }
    }
  }
}

// ---- the sets

const spot = (p: Placement | null | undefined) => p ? { x: p.pos[0], z: p.pos[2] } : undefined;
const seatDepth = HOTEL_ITEMS.diningChair.size[2];
/** A round table with chairs drawn up to it. */
function tableFor(chairs: number, chair: ItemKey = 'diningChair'): Part[] {
  const r = HOTEL_ITEMS.diningTable.size[0] / 2 + seatDepth / 2 + 0.06;
  const parts: Part[] = [['diningTable', 0, 0, 0, { rank: 1 }]];
  for (let i = 0; i < chairs; i++) {
    const a = (i * PI * 2) / (chairs === 3 ? 4 : chairs);
    parts.push([chair, Math.sin(a) * r, Math.cos(a) * r, a + PI, { rank: i < 2 ? 1 : 2, optional: i === 3 }]);
  }
  return parts;
}

/** Two sofas facing each other over a low table, with a chair at each end. */
function parlour(sofa: ItemKey, chair: ItemKey): Part[] {
  const out = HOTEL_ITEMS.coffeeTable.size[2] / 2 + HOTEL_ITEMS[sofa].size[2] / 2 + 0.4;
  const end = HOTEL_ITEMS.coffeeTable.size[0] / 2 + HOTEL_ITEMS[chair].size[2] / 2 + 0.45;
  return [
    ['coffeeTable', 0, 0, 0, { rank: 1 }], [sofa, 0, -out, 0, { rank: 1 }], [sofa, 0, out, PI, { rank: 1 }],
    [chair, end, 0, -PI / 2, { rank: 2 }], [chair, -end, 0, PI / 2, { rank: 2, optional: true }],
  ];
}

/** A small table between two easy chairs. */
function corner(chair: ItemKey): Part[] {
  return [['plantStand', 0, 0, 0, { rank: 2 }], [chair, -0.75, 0.1, 0.35, { rank: 2 }], [chair, 0.75, 0.1, -0.35, { rank: 2 }]];
}

/** Bags somebody has put down for a moment. */
function luggage(r: Room): Part[] {
  return [
    ['trunk', 0, 0, 0, { rank: 1 }], ['suitcase', 0.95, 0.05, 0.25, { rank: 2 }],
    [r.pick<ItemKey>('labelledSuitcase', 'suitcase'), 0.1, 0.55, -0.12, { rank: 2, optional: true }],
  ];
}

/** What lies about on the kitchen's worktops, longest worktop first: thing, how far along, how far back. */
const WORKTOPS: [ItemKey, number, number][][] = [
  [['milkChurn', 0.03, 0.1], ['milkChurn', 0.07, 0], ['copperPot', 0.2, 0.05], ['jug', 0.31, 0], ['teapot', 0.42, -0.05], ['kettle', 0.53, 0.05],
    ['books', 0.64, 0.12], ['wine', 0.73, 0.1], ['basket', 0.83, 0], ['copperPot', 0.95, 0.05]],
  [['basket', 0.1, 0], ['cake', 0.5, 0.05], ['copperPot', 0.85, 0]],
  [['succulent', 0.2, 0.1], ['milkCrate', 0.45, 0], ['milkChurn', 0.72, 0.05], ['jug', 0.95, 0]],
];

const SETS: Record<RoomKind, (r: Room) => void> = {
  lobby(r) {
    for (const c of r.counter ? [r.counter] : []) {
      r.onCounter(c, 'register', 0.25, { rank: 1 });
      r.onCounter(c, 'succulent', 0.55, { rank: 2 });
      r.onCounter(c, 'blueVase', 0.9, { rank: 2 });
      r.onCounter(c, 'books', 0.72, { rank: 3, optional: true });
    }
    r.wall('grandfatherClock', { at: 'middle', rank: 1 });
    const groups = Math.max(1, Math.min(2, Math.round(r.area / 60)));
    for (let i = 0; i < groups; i++) {
      const set = i % 2 ? parlour('leatherSofa', 'greenChair') : parlour('whiteSofa', 'armchair');
      const near = groups === 1 ? r.middle : { x: r.def.min[0] + ((i + 0.5) * r.width) / groups, z: r.middle.z };
      const placed = r.group(set, { near, gap: 0.3 });
      r.rug(spot(placed?.[0]), 4, 3.4, placed?.[0]?.yaw);
      r.on(placed?.[0], i % 2 ? 'ewer' : 'candelabra', 0.35, 0, 0.4);
      r.on(placed?.[0], 'teapot', -0.4, 0.15, 1, { optional: true });
    }
    const hall = r.wall('console', { at: 'middle', rank: 1 });
    r.on(hall, 'mantelClock', 0, 0, 0, { rank: 1 });
    r.on(hall, 'brassVase', 0.55, 0);
    r.on(hall, 'brassVase', -0.55, 0, 0, { optional: true });
    r.hang('mirror', { above: hall });
    for (let i = 0; i < Math.min(4, 2 + Math.floor(r.area / 50)); i++) r.wall(i % 2 ? 'broadPlant' : 'plant', { at: 'corner', rank: i < 2 ? 1 : 2, optional: i === 3 });
    r.group(luggage(r), { near: r.pick({ x: r.def.min[0], z: r.def.max[2] }, { x: r.def.max[0], z: r.def.max[2] }), gap: 0.15, yaws: [0, PI] });
    for (const top of ['bust', 'lion'] as const) r.on(r.wall('plantStand', { rank: 2 }), top, 0, 0, 0, { rank: 2 });
    r.wall('carvedChair', { rank: 3 });
    r.wall('carvedChair', { rank: 3, optional: true });
    r.wall('labelledSuitcase', { rank: 2, optional: true });
    r.group([['floorSign', 0, 0, 0.6, { rank: 3, optional: true }]], { near: { x: r.middle.x + 2, z: r.def.min[2] + 2 }, gap: 0.4 });
    for (let i = 0; i < 4; i++) r.hang(i % 2 ? 'cityPicture' : 'landscape');
    r.chandeliers('grandChandelier', 16);
    if (r.lights.length === 0) r.chandeliers('chandelier', 7);
  },

  lounge(r) {
    const groups = Math.max(1, Math.min(2, Math.round(r.area / 50)));
    for (let i = 0; i < groups; i++) {
      const near = { x: r.def.min[0] + ((i + 0.5) * r.width) / groups, z: r.middle.z };
      const placed = r.group(i % 2 ? parlour('whiteSofa', 'greenChair') : parlour('leatherSofa', 'armchair'), { near, gap: 0.3 });
      r.rug(spot(placed?.[0]), 4, 3.4, placed?.[0]?.yaw);
      r.on(placed?.[0], 'books', 0.35, 0, 0.3);
      r.on(placed?.[0], 'goblet', -0.3, 0.1, 0, { rank: 3 });
    }
    r.wall('dresser', { at: 'middle', rank: 1 });
    const chest = r.wall('oakChest', { at: 'middle', rank: 1 });
    r.on(chest, 'television', 0, 0, 0, { rank: 1 });
    r.group(corner('greenChair'), { near: { x: r.def.min[0], z: r.def.min[2] }, gap: 0.12, yaws: [0, PI / 2, PI, -PI / 2] });
    r.wall('rockingChair', { at: 'corner' });
    r.wall('ottoman', { at: 'any' });
    r.wall('plant', { at: 'corner', rank: 1 });
    r.wall('broadPlant', { at: 'corner', optional: true });
    r.on(r.wall('plantStand', { rank: 2 }), 'blueVase');
    r.wall('ukulele', { rank: 3 });
    r.wall('grandfatherClock', { at: 'any' });
    r.wall('ottoman', { rank: 3, optional: true });
    r.hang('mirror');
    for (let i = 0; i < 3; i++) r.hang(i % 2 ? 'landscape' : 'cityPicture');
    r.chandeliers('chandelier', 7);
  },

  dining(r) {
    const tables = Math.max(1, Math.min(3, Math.floor(r.area / 14)));
    const cols = Math.max(1, Math.round(Math.sqrt((tables * r.width) / r.depth))), rows = Math.ceil(tables / cols);
    for (let i = 0; i < tables; i++) {
      const near = { x: r.def.min[0] + (((i % cols) + 0.5) * r.width) / cols, z: r.def.min[2] + ((Math.floor(i / cols) + 0.5) * r.depth) / rows };
      const t = r.group(tableFor(i % 3 === 1 ? 3 : 4, i % 3 === 2 ? 'carvedChair' : 'diningChair'), { near, gap: 0.2, yaws: [i % 2 ? PI / 4 : 0, 0] })?.[0];
      if (i % 3 === 0) r.on(t, 'candelabra');
      else if (i % 3 === 1) {
        r.on(t, 'wine', 0.05, 0.1);
        r.on(t, 'goblet', -0.25, -0.1, 0, { rank: 3 });
      } else {
        r.on(t, 'cake', 0.1, 0.05);
        r.on(t, 'teapot', -0.25, -0.12, 0.8, { rank: 3 });
      }
    }
    r.wall('dresser', { at: 'middle', rank: 1 });
    const side = r.wall('console', { at: 'middle', rank: 1 });
    r.on(side, 'candelabra', 0, 0, 0, { rank: 2 });
    r.on(side, 'champagne', 0.5, 0.05);
    r.on(side, 'ewer', -0.5, 0);
    r.hang('mirror', { above: side });
    for (let i = 0; i < 2; i++) r.wall('plant', { at: 'corner', rank: 2, optional: i === 1 });
    r.wall('broadPlant', { at: 'corner' });
    r.wall('screen', { at: 'corner' });
    r.on(r.wall('plantStand', { rank: 3 }), 'bust', 0, 0, 0, { rank: 3 });
    for (let i = 0; i < 4; i++) r.hang(i % 2 ? 'cityPicture' : 'landscape');
    r.chandeliers('chandelier', 6);
  },

  bar(r) {
    for (const c of r.counter ? [r.counter] : []) {
      r.alongCounter(c, 'barStool', 0.95, 5, { rank: 2 });
      r.onCounter(c, 'register', 0.08, { rank: 1 });
      r.onCounter(c, 'wine', 0.3);
      r.onCounter(c, 'champagne', 0.4);
      r.onCounter(c, 'goblet', 0.55);
      r.onCounter(c, 'wine', 0.7, { optional: true });
      r.onCounter(c, 'ewer', 0.92, { rank: 3 });
    }
    if (!r.def.counters?.length) for (let i = 0; i < 3; i++) r.wall('barStool', { rank: 1 });
    const tables = Math.max(1, Math.min(2, Math.floor(r.area / 22)));
    for (let i = 0; i < tables; i++) {
      const t = r.group(tableFor(3, i ? 'carvedChair' : 'greenChair'), { near: { x: r.def.min[0] + ((i + 0.5) * r.width) / tables, z: r.middle.z }, gap: 0.15 })?.[0];
      r.on(t, i ? 'champagne' : 'wine', 0.1, 0.1);
      r.on(t, 'goblet', -0.2, 0, 0, { rank: 3 });
    }
    r.wall('leatherSofa', { at: 'middle', rank: 1 });
    const cask = r.wall('barrel', { at: 'corner', rank: 1 });
    r.on(cask, 'goblet', 0.1, 0, 0, { rank: 3 });
    r.wall('barrel', { at: cask ? { x: cask.pos[0], z: cask.pos[2] } : 'corner' });
    r.wall('barrel', { at: 'corner', optional: true });
    r.wall('crate', { at: 'corner' });
    r.wall('ukulele', { rank: 2 });
    r.wall('plant', { at: 'corner', rank: 3, optional: true });
    r.hang('dartboard', { y: 1.73 });
    r.hang('landscape');
    r.hang('mirror');
    r.chandeliers('chandelier', 6);
  },

  kitchen(r) {
    const stove = r.wall('stove', { at: 'middle', rank: 1 });
    r.on(stove, 'copperPot', 0, 0.05, 0.3);
    r.on(stove ? r.wall('stove', { at: { x: stove.pos[0], z: stove.pos[2] } }) : null, 'kettle', 0, 0.05, 0.4);
    const table = r.def.counters?.length ? null : r.group([['kitchenTable', 0, 0, 0, { rank: 1 }], ['kitchenStool', 0.3, 0.72, 0, { rank: 1 }], ['kitchenStool', -0.3, -0.72, 0, { rank: 2, optional: true }]], { gap: 0.3 })?.[0];
    r.on(table, 'basket', 0.25, 0, 0.2);
    r.on(table, 'jug', -0.3, 0.1, 0.5);
    r.on(table, 'cake', -0.05, -0.18, 0, { rank: 3 });
    const tops = [...(r.def.counters ?? [])].sort((a, b) => b.max[0] - b.min[0] - a.max[0] + a.min[0]);
    for (const [i, c] of tops.entries()) {
      const set = WORKTOPS[i % WORKTOPS.length]!;
      for (const [k, [item, t, back]] of set.entries()) r.onCounter(c, item, t, k % 4 === 3 ? { rank: 2, optional: true } : { rank: 1 }, back);
    }
    // Stools drawn up to the block in the middle, which stands clear of the walls.
    const block = tops.find((c) => c.min[0] > r.def.min[0] + 1 && c.min[2] > r.def.min[2] + 1);
    if (block) r.alongCounter(block, 'barStool', 0.95, 3);
    const side = r.wall('kitchenCabinet', { at: 'middle', rank: 1 });
    r.on(side, 'copperPot', 0.3, 0);
    r.on(side, 'milkChurn', -0.3, 0);
    r.on(r.wall('kitchenCabinet', {}), 'jug', 0, 0, 0.4, { rank: 3 });
    r.wall('bin', { at: 'corner', rank: 1 });
    r.wall('bin', { at: 'corner', optional: true });
    const crate = r.wall('crate', { at: 'corner' });
    r.on(crate, 'milkCrate', 0, 0, PI / 2);
    r.wall('milkCrate', { at: 'corner' });
    r.wall('bucket', { at: 'any' });
    r.wall('milkChurn', { at: 'corner', rank: 3 });
    r.wall('kitchenStool', { rank: 3 });
    r.group([['floorSign', 0, 0, 0.4, { rank: 2, optional: true }]], { gap: 0.4 });
    r.hang('wallClock', { y: 2.1 });
  },

  corridor(r) {
    const long = Math.max(r.width, r.depth), bays = Math.max(1, Math.round(long / 7));
    const across = r.width > r.depth;
    for (let i = 0; i < bays; i++) {
      const t = (i + 0.5) / bays;
      const at = { x: across ? r.def.min[0] + t * r.width : r.pick(r.def.min[0], r.def.max[0]), z: across ? r.pick(r.def.min[2], r.def.max[2]) : r.def.min[2] + t * r.depth };
      const kind = i % 3;
      if (kind === 0) {
        const hall = r.wall('console', { at });
        r.on(hall, r.pick<ItemKey>('blueVase', 'brassVase'), 0.45, 0);
        r.on(hall, r.pick<ItemKey>('mantelClock', 'succulent'), -0.2, 0, 0, { rank: 3 });
        r.hang(r.pick<ItemKey>('mirror', 'cityPicture'), { above: hall });
      } else if (kind === 1) {
        r.wall('carvedChair', { at });
        r.wall('broadPlant', { at, optional: true });
      } else {
        r.on(r.wall('oakChest', { at }), r.pick<ItemKey>('lion', 'ewer'));
      }
    }
    r.wall('plant', { at: 'corner', rank: 2 });
    r.wall(r.pick<ItemKey>('suitcase', 'trunk', 'suitcase'), { at: 'any', rank: 2 });
    r.wall('labelledSuitcase', { at: 'any', rank: 3, optional: true });
    if (r.nth % 2 === 0) r.wall('bucket', { at: 'any', rank: 3 });
    for (let i = 0; i < bays + 1; i++) r.hang(i % 2 ? 'cityPicture' : 'landscape');
    r.chandeliers('chandelier', 8);
  },

  landing(r) {
    if (/stairs/.test(r.def.id)) {
      // Hardly more than a strip of floor in front of the steps.
      r.wall(r.nth % 2 ? 'bucket' : 'floorSign', { at: 'corner', rank: 2 });
      r.wall('plant', { at: 'corner', rank: 2 });
    } else {
      const turn = r.nth % 3;
      const hall = turn === 1 ? null : r.wall('console', { at: 'middle', rank: 1 });
      r.on(hall, turn ? 'candelabra' : 'ewer', 0.3, 0, 0, { rank: 1 });
      r.hang('mirror', { above: hall });
      if (turn === 1) r.wall('grandfatherClock', { at: 'middle', rank: 1 });
      r.on(r.wall('plantStand', { rank: 1 }), r.pick<ItemKey>('lion', 'bust', 'lion'), 0, 0, 0, { rank: 1 });
      r.wall(r.pick<ItemKey>('armchair', 'carvedChair', 'greenChair'), { at: 'any', rank: 2 });
      r.wall('broadPlant', { at: 'corner', rank: 2, optional: turn === 2 });
    }
    for (let i = 0; i < 2; i++) r.hang(i % 2 ? 'cityPicture' : 'landscape');
    r.chandeliers('chandelier', 8);
  },
  bedroom(r) {
    const kind = r.pick<ItemKey>('redBed', 'bed', 'blueBed', 'greenBed');
    const bed = r.wall(kind, { at: 'middle', rank: 1, gap: 0.1 });
    if (bed) {
      const c = Math.cos(bed.yaw), n = Math.sin(bed.yaw), wall = WALLS.filter((w) => FACING[w] === bed.yaw);
      for (const side of [-1, 1]) {
        const off = side * ((HOTEL_ITEMS.bed.size[0] + HOTEL_ITEMS.nightstand.size[0]) / 2 + 0.1);
        const stand = r.wall('nightstand', { walls: wall, at: { x: bed.pos[0] + off * c, z: bed.pos[2] - off * n }, rank: side < 0 ? 1 : 3 });
        r.on(stand, side < 0 ? 'bedsideLamp' : r.pick<ItemKey>('mantelClock', 'succulent', 'books', 'bedsideLamp'), 0, 0, 0, { rank: side < 0 ? 2 : 3 });
      }
      r.hang(r.pick<ItemKey>('landscape', 'streetPicture', 'ridersPicture', 'cityPicture', 'millPicture'), { above: bed });
      r.rug({ x: bed.pos[0] + n * 0.5, z: bed.pos[2] + c * 0.5 }, 2.9, 2.3, bed.yaw, kind === 'blueBed' ? 'blue' : kind === 'greenBed' ? 'green' : undefined);
    }
    if (r.nth % 2 === 0) r.wall('wardrobe', { at: 'corner', rank: 1 });
    else {
      const chest = r.wall('commode', { at: 'middle', rank: 1 });
      r.on(chest, r.pick<ItemKey>('television', 'blueVase', 'mantelClock', 'bust', 'television'), 0.1, 0, 0, { rank: 2 });
      r.hang('mirror', { above: chest });
    }
    r.wall(r.pick<ItemKey>('armchair', 'greenChair', 'rockingChair'), { at: 'corner', rank: 2, optional: r.nth % 2 === 0 });
    r.wall(r.pick<ItemKey>('suitcase', 'ottoman', 'labelledSuitcase', 'screen', 'plant', 'trunk'), { at: 'corner', rank: 2, optional: r.nth % 3 === 0 });
    r.wall(r.pick<ItemKey>('ukulele', 'broadPlant', 'ottoman'), { at: 'any', rank: 3, optional: true });
    r.hang(r.pick<ItemKey>('millPicture', 'cityPicture', 'streetPicture', 'landscape', 'ridersPicture'));
    r.chandeliers('chandelier', 9);
  },

  store(r) {
    if (/office/.test(r.def.id)) {
      // The manager's desk stands free, with a chair on each side of it.
      const desk = r.group([['console', 0, 0, 0, { rank: 1 }], ['carvedChair', 0, -0.72, 0, { rank: 1 }], ['greenChair', 0.1, 0.9, PI - 0.2, { rank: 1 }]], { gap: 0.1 })?.[0];
      r.on(desk, 'books', 0.45, 0, 0, { rank: 1 });
      r.on(desk, 'bedsideLamp', -0.5, 0, 0, { rank: 1 });
      const chest = r.wall('commode', { at: 'middle', rank: 1 });
      r.on(chest, 'books', 0.3, 0, 0, { rank: 1 });
      r.on(chest, 'mantelClock', -0.2, 0);
      r.on(r.wall('oakChest', { at: 'corner', rank: 1 }), 'succulent');
      r.wall('suitcase', { at: 'corner', rank: 3, optional: true });
      r.hang('landscape');
    } else if (/luggage/.test(r.def.id)) {
      for (const bag of ['suitcase', 'labelledSuitcase', 'suitcase', 'labelledSuitcase'] as const) r.wall(bag, { at: 'any', rank: 1 });
      r.group(luggage(r), { gap: 0.15 });
      r.wall('trunk', { at: 'corner', rank: 1 });
      r.wall('crate', { at: 'corner' });
      r.wall('ukulele', { rank: 3, optional: true });
      r.wall('suitcase', { at: 'corner', optional: true });
    } else {
      // Low things only: the cupboard has shelves 46 cm above it, in three bays.
      for (const c of r.counter ? [r.counter] : []) {
        for (const [item, t] of [['basket', 0.09], ['books', 0.25], ['jug', 0.42], ['basket', 0.58], ['milkChurn', 0.75], ['kettle', 0.92]] as const) r.onCounter(c, item, t, item === 'jug' || item === 'kettle' ? { rank: 2, optional: true } : { rank: 1 }, -0.02);
      }
      for (let i = 0; i < 2; i++) r.on(r.wall('crate', { at: 'corner', rank: i ? 2 : 1 }), i % 2 ? 'milkCrate' : 'basket', 0, 0, i % 2 ? PI / 2 : 0);
      r.wall('ottoman', { rank: 1 });
      r.wall('bucket', { rank: 1 });
      r.wall('floorSign', { rank: 2 });
      r.wall('bin', { at: 'corner', rank: 2 });
    }
    r.chandeliers('chandelier', 9);
  },
};
export interface HotelPlan { placements: Placement[]; lights: HotelLight[]; rugs: Rug[] }

/** A room with no more than this gives up nothing while a fuller one can. */
const LEAST: Record<RoomKind, number> = { lobby: 12, lounge: 11, dining: 12, bar: 12, kitchen: 18, bedroom: 4, store: 7, corridor: 3, landing: 2 };

export const isProp = (p: Placement) => !HOTEL_ITEMS[p.item].scenery;

/** Decides what stands where. The same rooms always give the same plan. */
export function planFurniture(rooms: HotelRoom[]): HotelPlan {
  const seen = new Map<RoomKind, number>(), turns = new Map<string, number>();
  const done = rooms.map((def) => {
    const nth = seen.get(def.kind) ?? 0;
    seen.set(def.kind, nth + 1);
    const room = new Room(def, nth, turns, rooms);
    SETS[def.kind](room);
    return room;
  });
  // Too many: take away extras of what there is most of, and keep the last few of everything.
  const all = () => done.flatMap((r) => r.placed.filter(isProp).map((p) => ({ r, p })));
  for (let list = all(); list.length > MOST_PROPS; list = all()) {
    const count = new Map<ItemKey, number>();
    for (const { p } of list) count.set(p.item, (count.get(p.item) ?? 0) + 1);
    const hosts = new Set(list.map(({ p }) => p.on));
    const spareness = ({ r, p }: typeof list[number]) => count.get(p.item)! + (p.rank === 3 ? 6 : 0) - (p.optional ? 5 : 0)
      - (count.get(p.item)! <= 2 ? 8 : 0) - (list.filter((q) => q.r === r).length <= LEAST[r.def.kind] ? 100 : 0)
      + (list.filter((q) => q.r === r).length - LEAST[r.def.kind]) * 0.5;
    const spare = list.filter(({ p }) => p.rank > 1 && !hosts.has(p)).sort((a, b) => spareness(b) - spareness(a))[0];
    if (!spare) break;
    spare.r.placed.splice(spare.r.placed.indexOf(spare.p), 1);
  }
  return { placements: done.flatMap((r) => r.placed), lights: done.flatMap((r) => r.lights), rugs: done.flatMap((r) => r.rugs) };
}
