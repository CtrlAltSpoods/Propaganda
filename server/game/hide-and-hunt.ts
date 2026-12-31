/**
 * Everyone Hides, Everyone Hunts: the rules of the mode. Pure: no sockets, no timers.
 *
 * While the props hide, everyone is a prop. When the hunt begins each player's disguise stays
 * where it stood, as a `Statue`, and its player comes back as a hunter at the hunters' entrance.
 * From then on each player is two things: a hunter who walks about, and a statue that cannot move.
 *
 *  - One stamp finds a statue. It cannot run, so health would only draw it out.
 *  - A player whose statue is found keeps hunting, for points. Nobody sits a round out for being found first.
 *  - A hunter who stamps too much furniture is sent home as in any round, but their statue stays in play.
 *  - The round ends when one statue is left, which wins it; when the time is up, which every statue still
 *    standing wins; or when no hunter is left to look, which they win as well.
 *  - A player who leaves takes their statue with them.
 *  - Nobody can stamp their own statue: such a shot is not fired at all, so it cannot pass the statue off
 *    as an innocent object either. A hunter who hangs about their own statue makes it taunt.
 *
 * A statue is sent to the hunters under a name of its own, never its owner's, formed like the name of bait
 * (see `Room.tendBait`), so a page that marks the players cannot tell the two apart.
 */
import { SCORE_CATCH, SCORE_SURVIVE } from '../../shared/constants.ts';
import type { PlayerSnap } from '../../shared/protocol.ts';
import type { ActiveProp, PropDef, Vec3 } from '../../shared/types.ts';
import type { ShotTarget } from './combat.ts';

/** Hunters cannot stamp for this long after they come back, so nobody is caught while the others still find their feet. */
export const HEAD_START_MS = 3000;
/** Closer than this to their own statue, a hunter is hanging about it. */
export const GUARD_RADIUS = 6;
/** They may for this long, all told: enough to walk past it, or away from the entrance if they hid beside it. */
export const GUARD_GRACE_MS = 6000;
/** After that their statue taunts this often, for as long as they stay. */
export const GUARD_REPEAT_MS = 4000;
/** On top of SCORE_SURVIVE, for the one statue that outlasted every other. */
export const SCORE_LAST = 100;

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** A name as a guest has, and as bait has. */
export function ghostId(rng: () => number): string {
  let id = 'g_';
  for (let i = 0; i < 16; i++) id += ID_CHARS[Math.floor(rng() * 64)];
  return id;
}

/** A player as the hiding ends. */
export interface Hider {
  owner: string;
  bot: boolean;
  prop: PropDef;
  pos: Vec3;
  yaw: number;
  pitch: number;
}

/** A disguise left behind. */
export interface Statue {
  /** What the hunters are sent. It says nothing about the owner. */
  id: string;
  owner: string;
  bot: boolean;
  prop: PropDef;
  pos: Vec3;
  yaw: number;
  snap: PlayerSnap;
}

export interface Found {
  owner: string;
  /** Null when the owner left. */
  by: string | null;
  /** Share of the hunt it stood for, 0 - 1. */
  stood: number;
}

/**
 * last: one statue outlasted the rest. time: the hunt ran out. huntersOut: nobody is left to look.
 * left: there was never a second statue, or the last ones left together, so nobody won.
 */
export interface Verdict {
  reason: 'last' | 'time' | 'huntersOut' | 'left';
  /** Owners of the statues still standing. Empty for `left`. */
  winners: string[];
}

/** What a shot at the statues comes to. own: the shooter's own statue was in the way, so the shot is not fired. */
export type StatueHit = { hit: 'own' } | { hit: 'found'; statue: Statue };

/**
 * The object a player becomes who never chose one: the kind that stands nearest. Null on a map without objects,
 * and then they have nothing to leave behind.
 */
export function nearestProp(pos: Vec3, active: readonly ActiveProp[], def: (id: string) => PropDef | null): PropDef | null {
  let best: PropDef | null = null, bestD = Infinity;
  for (const a of active) {
    const d = Math.hypot(a.pos[0] - pos[0], a.pos[1] - pos[1], a.pos[2] - pos[2]);
    if (d >= bestD) continue;
    const found = def(a.prop);
    if (found) [best, bestD] = [found, d];
  }
  return best;
}

export class HideAndHunt {
  private statues: Statue[] = [];
  private readonly found: Found[] = [];
  /** How long each hunter has hung about their own statue, in ms. */
  private readonly lurk = new Map<string, number>();
  private began = 0;
  private huntMs = 1;
  /** How many statues the hunt began with. */
  private hid = 0;

  constructor(private readonly rng: () => number) {}

  /** The hiding is over: every disguise stays where it is. */
  begin(hiders: readonly Hider[], now: number, huntMs: number): void {
    this.began = now;
    this.huntMs = Math.max(1, huntMs);
    this.hid = hiders.length;
    const taken = new Set<string>();
    this.statues = hiders.map((h) => {
      let id = ghostId(this.rng);
      while (taken.has(id)) id = ghostId(this.rng);
      taken.add(id);
      const pos: Vec3 = [h.pos[0], h.pos[1], h.pos[2]];
      return {
        id, owner: h.owner, bot: h.bot, prop: h.prop, pos, yaw: h.yaw,
        snap: {
          id, p: [r3(pos[0]), r3(pos[1]), r3(pos[2])], yaw: r3(h.yaw), pitch: r3(h.pitch), prop: h.prop.id, role: 'prop',
          moving: false, grounded: true,
        },
      };
    });
    // In an order that says nothing about whose is whose.
    for (let i = this.statues.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.statues[i], this.statues[j]] = [this.statues[j]!, this.statues[i]!];
    }
  }

  get standing(): readonly Statue[] {
    return this.statues;
  }

  /** In the order they went. */
  get gone(): readonly Found[] {
    return this.found;
  }

  statueOf(owner: string): Statue | null {
    return this.statues.find((s) => s.owner === owner) ?? null;
  }

  /** What a shot can strike. The shooter's own statue is among them, so that it stops the shot. */
  targets(): ShotTarget[] {
    return this.statues.map((s) => ({ id: s.id, pose: { pos: s.pos, yaw: s.yaw, prop: s.prop } }));
  }

  /** A shot by `shooter` struck the statue `id`. Null when there is no such statue. */
  strike(id: string, shooter: string, now: number): StatueHit | null {
    const statue = this.statues.find((s) => s.id === id);
    if (!statue) return null;
    if (statue.owner === shooter) return { hit: 'own' };
    this.remove(statue, shooter, now);
    return { hit: 'found', statue };
  }

  /** The owner left the room, and their statue goes with them. */
  withdraw(owner: string, now: number): Statue | null {
    const statue = this.statueOf(owner);
    if (!statue) return null;
    this.remove(statue, null, now);
    return statue;
  }

  private remove(statue: Statue, by: string | null, now: number): void {
    this.statues = this.statues.filter((s) => s !== statue);
    this.lurk.delete(statue.owner);
    this.found.push({ owner: statue.owner, by, stood: Math.min(1, Math.max(0, (now - this.began) / this.huntMs)) });
  }

  /** Whether the round is over. `hunters` counts those who can still stamp. */
  verdict(timeUp: boolean, hunters: number): Verdict | null {
    const winners = this.statues.map((s) => s.owner);
    // A statue that never had another to outlast wins nothing, and nor does anyone once the last ones left together.
    if (this.hid < 2 || winners.length === 0) return { reason: 'left', winners: [] };
    if (winners.length === 1) return { reason: 'last', winners };
    if (timeUp) return { reason: 'time', winners };
    if (hunters <= 0) return { reason: 'huntersOut', winners };
    return null;
  }

  /**
   * A hunter who can still stamp stands at `pos`, `ms` after the last call. True when their own statue
   * must taunt now, because they have hung about it too long.
   */
  guard(owner: string, pos: Vec3, ms: number): boolean {
    const statue = this.statueOf(owner);
    if (!statue) return false;
    const near = Math.hypot(pos[0] - statue.pos[0], pos[2] - statue.pos[2]) <= GUARD_RADIUS && Math.abs(pos[1] - statue.pos[1]) <= GUARD_RADIUS;
    const was = this.lurk.get(owner) ?? 0;
    const now = near ? was + ms : Math.max(0, was - ms);
    if (now < GUARD_GRACE_MS) {
      this.lurk.set(owner, now);
      return false;
    }
    this.lurk.set(owner, GUARD_GRACE_MS - GUARD_REPEAT_MS);
    return true;
  }

  /** Share of the hunt this player's statue stood for; 1 while it stands, 0 if they never had one. */
  stood(owner: string): number {
    if (this.statueOf(owner)) return 1;
    return this.found.find((f) => f.owner === owner)?.stood ?? 0;
  }
}

/** Points for finding a statue, and what a verdict gives each winner. */
export const findScore = SCORE_CATCH;
export function winScore(v: Verdict): number {
  return v.reason === 'last' ? SCORE_SURVIVE + SCORE_LAST : SCORE_SURVIVE;
}
