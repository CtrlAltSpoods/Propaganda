/**
 * Hot Potato: one player hunts, and whoever they catch swaps places with them.
 * The least time spent hunting wins. Everything both sides need to know about
 * this mode lives in this file. Pure: no sockets, no timers, no room.
 */
import type { ModeInfo, ModeView } from './index.ts';

export const info: ModeInfo = {
  id: 'hot_potato',
  name: 'Hot Potato',
  blurb: 'One player hunts. Catch someone and you swap places. Whoever spends the least time hunting wins.',
  built: true,
  fixed: { hunters: 1, caughtBecomeHunters: true },
};

export const HOT_POTATO = {
  /** A new hunter is blindfolded this long, so whoever caught them can get away. Their time is already running. */
  foldMs: 10_000,
  /** Whoever caught them cannot be caught themselves for this long, or the stamp would only go to and fro. */
  safeMs: 20_000,
  /**
   * The longer one player's turn goes on, the more often the others are made to taunt: from `after` on, at least
   * every `every`. Nobody should be stuck with the stamp all round.
   */
  blurts: [{ after: 45_000, every: 20_000 }, { after: 90_000, every: 12_000 }],
  /** Out of health from wrong stamps: blindfolded this long, then back at full health. */
  deskMs: 8_000,
  /** A hunter who lost their connection this long ago passes the stamp on. */
  awayMs: 10_000,
  /** So does one who has done nothing at all for this long. */
  idleMs: 30_000,
  /** Added to the hunting time of whoever let go of the stamp like that, so that it is never a way out. */
  quitCostMs: 30_000,
} as const;

/** Who holds the stamp, and how long everyone has held it this round. */
export class StampClock {
  private readonly spent = new Map<string, number>();
  private readonly turns = new Map<string, number>();
  private since: number | null = null;

  constructor(public holder: string) {}

  /** The hunt is on: from now the holder's time counts. */
  start(now: number): void {
    this.since = now;
    this.turns.set(this.holder, 1);
  }

  /** Stops the holder's time and starts that of `to`. Before the hunt only the holder changes. */
  pass(to: string, now: number): void {
    if (this.since !== null) {
      this.spent.set(this.holder, this.of(this.holder, now));
      this.since = now;
      this.turns.set(to, (this.turns.get(to) ?? 0) + 1);
    }
    this.holder = to;
  }

  /** The hunt is over: nobody's time counts any more. */
  stop(now: number): void {
    if (this.since === null) return;
    this.spent.set(this.holder, this.of(this.holder, now));
    this.since = null;
  }

  charge(id: string, ms: number): void {
    this.spent.set(id, (this.spent.get(id) ?? 0) + ms);
  }

  /** Milliseconds this player has hunted so far. */
  of(id: string, now: number): number {
    const running = this.since !== null && id === this.holder ? Math.max(0, now - this.since) : 0;
    return (this.spent.get(id) ?? 0) + running;
  }

  /** How often this player has been the hunter. */
  turnsOf(id: string): number {
    return this.turns.get(id) ?? 0;
  }

  /** Who hunts next when the holder is gone: whoever has hunted least, and by lot among equals. */
  next(ids: readonly string[], now: number, rng: () => number): string | null {
    const others = ids.filter((id) => id !== this.holder);
    if (!others.length) return null;
    const least = Math.min(...others.map((id) => this.of(id, now)));
    const pool = others.filter((id) => this.of(id, now) === least);
    return pool[Math.floor(rng() * pool.length)]!;
  }

  /**
   * Least time hunting wins, counted in whole seconds as the scores are. Among equals it is whoever taunted
   * most of their own accord, as that is what risks being caught. Anyone still level shares the win.
   */
  winners(ids: readonly string[], now: number, taunts: (id: string) => number): string[] {
    const rank = (id: string) => Math.round(this.of(id, now) / 1000) * 1e6 - taunts(id);
    const best = Math.min(...ids.map(rank));
    return ids.filter((id) => rank(id) === best);
  }
}

/** Points for a round: one for each second of the hunt that was not spent hunting. */
export function safePoints(huntedMs: number, lengthMs: number): number {
  return Math.max(0, Math.round((lengthMs - huntedMs) / 1000));
}

export interface Starter {
  id: string;
  score: number;
  /** Here and able to play. */
  here: boolean;
  /** Lower comes sooner: the room's usual turn order, with preferences in it. */
  due: number;
}

/** Who begins with the stamp: whoever leads, as they have hunted least. Among equals the usual turns decide. */
export function firstHunter(all: readonly Starter[]): string {
  return [...all].sort((a, b) => Number(b.here) - Number(a.here) || b.score - a.score || a.due - b.due)[0]!.id;
}

/** In `snap.mode`. Everyone may know all of it: who hunts, and for how long, is never a secret. */
export interface HotPotatoView extends ModeView {
  id: 'hot_potato';
  /** Who has the stamp. */
  holder: string;
  /** Server time in ms when their turn began; 0 while no time is running. */
  since: number;
  /** Milliseconds each player had hunted when that turn began. */
  spent: Record<string, number>;
  /** Whoever caught the holder, and when they can be caught again; null when nobody is safe. */
  safe: { id: string; until: number } | null;
  /** Why the holder was last blindfolded in the hunt: caught, handed a dropped stamp, or out of health. */
  why: 'caught' | 'dropped' | 'desk' | null;
}

/** The longest a prop may keep quiet when the turn has lasted `turnMs`, or null for the usual time. */
export function quietFor(turnMs: number): number | null {
  return HOT_POTATO.blurts.findLast((b) => turnMs >= b.after)?.every ?? null;
}

export const seconds = (ms: number) => Math.round(ms / 1000);

/** 'Ann', 'Ann and Bob', 'Ann, Bob and Cat'. */
export function nameList(names: readonly string[]): string {
  return names.length < 2 ? names[0] ?? 'Nobody' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** How long each player has hunted by `now`, least first. */
export function hunted(view: HotPotatoView, now: number): { id: string; ms: number }[] {
  return Object.entries(view.spent)
    .map(([id, ms]) => ({ id, ms: ms + (view.since && id === view.holder ? Math.max(0, now - view.since) : 0) }))
    .sort((a, b) => a.ms - b.ms);
}
