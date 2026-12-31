/** Experience: how much a round gives, and which level it adds up to. CONTRACT FILE. */

export const MAX_LEVEL = 50;

/** Total experience at which a level begins: 0, 100, 250, 450, 700, 1000 and so on. */
export const xpAt = (level: number): number => 25 * (level - 1) * (level + 2);

export function levelFor(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpAt(level + 1)) level++;
  return level;
}

export const XP = {
  /** Playing the round to its end. */
  part: 20,
  win: 30,
  /** Lasting the whole hunt as a prop; a prop caught earlier gets its share of the time. */
  hiding: 30,
  survive: 40,
  catch: 25,
  catchBot: 5,
  taunt: 2,
  tauntMax: 10,
  /** A golden egg stolen in Prop Heist. */
  egg: 10,
  /** Share kept when nobody else in the round was a person, and the most of that in a day. */
  botsShare: 0.25,
  botsPerDay: 100,
} as const;

/** What one player did in a round, as the server saw it. */
export interface RoundTally {
  /** Moved or did something. Those who never did get nothing. */
  acted: boolean;
  won: boolean;
  survived: boolean;
  /** Share of the hunt spent as an uncaught prop, 0 - 1. */
  hid: number;
  /** People and bots caught. */
  people: number;
  bots: number;
  /** Taunts of their own accord during the hunt. */
  taunts: number;
  /** Golden eggs stolen, in Prop Heist. */
  eggs?: number;
}

export type XpReason = 'part' | 'win' | 'hiding' | 'survive' | 'catch' | 'taunt' | 'egg';

export interface XpGain {
  total: number;
  /** What it was for, before any limit. */
  parts: { why: XpReason; xp: number }[];
  /** Why the total is less than its parts. short: the hunt was over quickly. bots: no other person played. */
  limit: 'short' | 'bots' | null;
}

/** A player's own standing. `gain` comes with the end of a round. */
export interface Progress {
  xp: number;
  /** The hunter model they chose. */
  hunter: string;
  gain: XpGain | null;
}

/**
 * Experience for a round. Never more than a point for each second of the hunt,
 * so friends gain nothing by catching each other in a hurry. `company`: another
 * person played the round too.
 */
export function roundXp(t: RoundTally, huntedSeconds: number, company: boolean): XpGain | null {
  const cap = Math.floor(huntedSeconds);
  if (!t.acted || cap <= 0) return null;
  const all: [XpReason, number][] = [
    ['part', XP.part],
    ['win', t.won ? XP.win : 0],
    ['survive', t.survived ? XP.survive : 0],
    ['hiding', Math.round(XP.hiding * Math.min(1, Math.max(0, t.hid)))],
    ['catch', t.people * XP.catch + t.bots * XP.catchBot],
    ['taunt', Math.min(XP.tauntMax, t.taunts * XP.taunt)],
    ['egg', (t.eggs ?? 0) * XP.egg],
  ];
  const parts = all.filter(([, xp]) => xp > 0).map(([why, xp]) => ({ why, xp }));
  const sum = parts.reduce((n, p) => n + p.xp, 0);
  const held = Math.min(sum, cap);
  if (!company) return { total: Math.ceil(held * XP.botsShare), parts, limit: 'bots' };
  return { total: held, parts, limit: held < sum ? 'short' : null };
}
