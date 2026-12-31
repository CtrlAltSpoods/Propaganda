/** Prop Heist: the rules both sides need. The props steal the Gander's golden eggs while the hunters look for them. */
import type { Vec3 } from '../types.ts';
import type { ModeInfo, ModeView } from './index.ts';

export const info: ModeInfo = {
  id: 'heist',
  name: 'Prop Heist',
  blurb: 'Props win by stealing golden eggs, so nobody can sit still all round. Stay beside an egg to take it.',
  built: true,
  // A caught thief starts again as a prop, so the clock decides the round and nobody sits out.
  fixed: { caughtBecomeHunters: false },
};

/** How long a prop must stay beside an egg to steal it. */
export const STEAL_MS = 3000;
/** How close, from the middle of the prop to the egg along the floor, beyond the prop's own radius. */
export const STEAL_REACH = 1.3;
/** An egg on a floor above or below is out of reach. */
export const STEAL_HEIGHT = 1.1;
/** An egg that is being stolen is seen to rock from this near. Nobody further off is told. */
export const ROCK_RANGE = 12;
/** A hunter this near an egg is guarding it. */
export const GUARD_RANGE = 6;
/** An egg that has been guarded for this long is moved somewhere else, so standing beside one does not pay. */
export const GUARD_MS = 15_000;
/** A new egg appears this long after one was stolen or moved. */
export const EGG_BACK_MS = 3000;
/** How long the place of a theft stays marked for the hunters. */
export const ALARM_MS = 6000;
/** After being caught, a thief cannot be stamped for this long, and cannot steal either: time to find a disguise. */
export const SAFE_MS = 10_000;
export const SCORE_EGG = 50;

/** Thefts asked of each prop in a hunt of the usual length: more when there are many props to a hunter, up to a limit. */
const EGGS_EACH = 0.75;
const EGGS_EACH_MAX = 3;
const USUAL_HUNT = 210;

/** How many eggs the props must steal between them. Measured with bots, so that either side wins about as often. */
export const eggGoal = (props: number, hunters: number, huntSeconds: number): number =>
  Math.max(3, Math.round((props * Math.min(EGGS_EACH_MAX, (EGGS_EACH * props) / Math.max(1, hunters)) * huntSeconds) / USUAL_HUNT));

/** How many eggs lie on the map at once: always more than the hunters can well guard. */
export const eggsOut = (props: number): number => Math.min(6, Math.max(3, Math.ceil(props / 2) + 1));

/** One egg as a player is told of it. */
export interface EggSnap {
  id: number;
  p: Vec3;
  /** It rocks, because someone near the receiver is stealing it. */
  busy?: true;
  /** The receiver is stealing it, and has it at this server time (ms). */
  mine?: number;
}

/** The state of a heist. */
export interface HeistSnap {
  stolen: number;
  goal: number;
  eggs: EggSnap[];
}

/** The state of a heist as one player is told it. */
export interface HeistView extends ModeView, HeistSnap {
  id: 'heist';
  /** For hunters: where an egg was just stolen, marked until this server time (ms). */
  alarm?: { p: Vec3; until: number };
  /** For a thief who was just caught: safe from stamps, but unable to steal, until this server time (ms). */
  safe?: number;
}