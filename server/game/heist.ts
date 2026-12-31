/**
 * Prop Heist on the server: where the eggs lie, who is stealing one, and how many are gone.
 * It knows nothing of rooms or messages; the room asks it each tick.
 */
import {
  EGG_BACK_MS, GUARD_MS, GUARD_RANGE, ROCK_RANGE, STEAL_HEIGHT, STEAL_MS, STEAL_REACH, type EggSnap, type HeistSnap,
} from '../../shared/heist.ts';
import type { CollisionWorld } from '../../shared/physics/index.ts';
import type { ActiveProp, LoadedMap, Vec3 } from '../../shared/types.ts';
import type { NavGrid } from '../contracts.ts';

/** Places kept for a round, and how many points are looked at to find them. */
const SPOTS = 24;
const SAMPLES = 400;
/** Ordinary objects this near make a disguise beside the egg believable. */
const COVER_RANGE = 4;
/** Eggs keep this far from where the hunters start. */
const START_CLEAR = 8;
/** A new egg never appears this near a hunter, where one could be seen to. */
const HUNTER_CLEAR = 10;

export interface EggSpot {
  pos: Vec3;
  /** Ordinary objects around it, up to 4. */
  cover: number;
}

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Is there nothing of the map between two points a little above the floor? */
function open(world: CollisionWorld, a: Vec3, b: Vec3): boolean {
  const d = dist(a, b);
  return d < 0.05 || !world.raycast(a, [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d], d);
}

/**
 * Finds places for eggs on any map, from the grid that bots walk on: open floor that can be walked to from
 * where the props start and back again, spread out, with objects around to hide among. Yields between
 * searches, so that a big map does not hold up other rooms.
 */
export function* eggSpots(nav: NavGrid, map: LoadedMap, props: readonly ActiveProp[], rng: () => number): Generator<void, EggSpot[], void> {
  const { spawns } = map.def;
  const home = (spawns.props[0] ?? spawns.hunters[0])!.pos;
  const pool: EggSpot[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const pos = nav.randomPoint(rng);
    let cover = 0;
    for (const p of props) if (cover < 4 && Math.abs(p.pos[1] - pos[1]) < 1.5 && flat(p.pos, pos) < COVER_RANGE) cover++;
    pool.push({ pos, cover });
    if (i % 50 === 49) yield;
  }
  const found: EggSpot[] = [];
  const fits = (s: EggSpot, clear: boolean) => !clear || spawns.hunters.every((h) => dist(h.pos, s.pos) >= START_CLEAR);
  // A tiny map may have nowhere clear of the hunters' start; then anywhere will do.
  for (const clear of [true, false]) {
    let left = pool.filter((s) => !found.includes(s) && fits(s, clear));
    while (found.length < SPOTS && left.length) {
      let best = left[0]!, bestScore = -Infinity;
      for (const s of left) {
        let near = 25;
        for (const f of found) near = Math.min(near, dist(f.pos, s.pos));
        const score = near + Math.min(s.cover, 3) * 4;
        if (score > bestScore) { best = s; bestScore = score; }
      }
      left = left.filter((s) => s !== best && dist(s.pos, best.pos) > 2);
      if (nav.path(home, best.pos) && nav.path(best.pos, home)) found.push(best);
      yield;
    }
    if (found.length >= 8) break;
  }
  return found;
}

/** A prop who is still in, and could be stealing. */
export interface Thief {
  id: string;
  pos: Vec3;
  radius: number;
  height: number;
  /** False while they fly a camera: a pinned disguise steals nothing. */
  able: boolean;
}

interface Egg {
  id: number;
  spot: EggSpot;
  thief: string | null;
  /** 0 - 1 */
  done: number;
  guarded: number;
}

export interface Theft {
  by: string;
  pos: Vec3;
}

export class Heist {
  stolen = 0;
  eggs: Egg[] = [];
  private seq = 0;
  /** When each missing egg is put out. */
  private due: number[] = [];
  /** Places used of late, oldest first, so that the next egg is somewhere new. */
  private readonly recent: EggSpot[] = [];

  constructor(
    private readonly world: CollisionWorld, private readonly spots: readonly EggSpot[], private readonly rng: () => number,
    readonly goal: number, out: number, now: number,
  ) {
    this.due = new Array<number>(Math.min(out, spots.length)).fill(now);
  }

  /** False on a map without a single place for an egg, where the mode cannot be played. */
  get playable(): boolean {
    return this.spots.length > 0;
  }

  get won(): boolean {
    return this.stolen >= this.goal;
  }

  /** A thief who is hit loses their grip and must begin again. */
  hit(id: string): void {
    for (const e of this.eggs) {
      if (e.thief !== id) continue;
      e.thief = null;
      e.done = 0;
    }
  }

  /** Moves the heist on by `dt` seconds. Returns what was stolen in that time. */
  tick(now: number, dt: number, thieves: readonly Thief[], hunters: readonly Vec3[]): Theft[] {
    const thefts: Theft[] = [];
    /** Nobody steals two eggs at a time. */
    const taken = new Set<string>();
    for (const e of this.eggs) if (e.thief) taken.add(e.thief);
    for (const e of [...this.eggs]) {
      const { pos } = e.spot;
      let thief = e.thief ? thieves.find((t) => t.id === e.thief && this.reaches(t, pos)) : undefined;
      if (e.thief && !thief) {
        taken.delete(e.thief);
        e.thief = null;
        e.done = 0;
      }
      if (!thief) {
        thief = thieves.find((t) => !taken.has(t.id) && this.reaches(t, pos));
        if (thief) {
          taken.add(thief.id);
          e.thief = thief.id;
        }
      }
      if (thief) {
        e.done += (dt * 1000) / STEAL_MS;
        if (e.done >= 1 && !this.won) {
          this.stolen++;
          thefts.push({ by: thief.id, pos });
          this.clear(e, now);
        }
        continue;
      }
      if (hunters.some((h) => dist(h, pos) <= GUARD_RANGE)) e.guarded += dt * 1000;
      else e.guarded = Math.max(0, e.guarded - dt * 500);
      if (e.guarded >= GUARD_MS) this.clear(e, now);
    }
    while (this.due.length && now >= this.due[0]!) {
      const spot = this.choose(hunters);
      this.due.shift();
      if (spot) this.eggs.push({ id: ++this.seq, spot, thief: null, done: 0, guarded: 0 });
      else this.due.push(now + 1000); // hunters everywhere: try again in a moment
    }
    return thefts;
  }

  private clear(e: Egg, now: number): void {
    this.eggs = this.eggs.filter((o) => o !== e);
    this.due.push(now + EGG_BACK_MS);
    this.recent.push(e.spot);
    if (this.recent.length > Math.floor(this.spots.length / 3)) this.recent.shift();
  }

  private reaches(t: Thief, egg: Vec3): boolean {
    if (!t.able || Math.abs(t.pos[1] - egg[1]) > STEAL_HEIGHT || flat(t.pos, egg) > t.radius + STEAL_REACH) return false;
    // Not through a wall. Low objects in between do not matter, so it is enough that one of two heights is open.
    return [0.25, 1].some((up) => open(this.world, [t.pos[0], t.pos[1] + Math.min(up, t.height * 0.7), t.pos[2]], [egg[0], egg[1] + up, egg[2]]));
  }

  private choose(hunters: readonly Vec3[]): EggSpot | null {
    let best: EggSpot | null = null, bestScore = -Infinity;
    for (const s of this.spots) {
      if (this.recent.includes(s) || this.eggs.some((e) => e.spot === s)) continue;
      let hunter = 30, egg = 20;
      for (const h of hunters) hunter = Math.min(hunter, dist(h, s.pos));
      if (hunter < HUNTER_CLEAR) continue;
      for (const e of this.eggs) egg = Math.min(egg, dist(e.spot.pos, s.pos));
      const score = egg + hunter * 0.3 + s.cover * 1.5 + this.rng() * 10;
      if (score > bestScore) { best = s; bestScore = score; }
    }
    return best;
  }

  /**
   * What one player is told. `eye` is where they are, or null for someone who only watches and may see everything.
   * Whether an egg is being stolen gives a prop away, so it is said only of eggs near enough to be seen.
   */
  snap(id: string, eye: Vec3 | null): HeistSnap {
    return {
      stolen: this.stolen, goal: this.goal,
      eggs: this.eggs.map((e): EggSnap => ({
        id: e.id, p: e.spot.pos,
        ...(e.thief && (!eye || dist(eye, e.spot.pos) <= ROCK_RANGE) && { busy: true as const }),
        ...(e.thief === id && { mine: Math.round(Math.min(1, e.done) * 100) / 100 }),
      })),
    };
  }
}
