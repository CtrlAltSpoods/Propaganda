/**
 * Hide and Hunt: everyone hides a prop at once, leaves it standing, and hunts for everyone else's.
 * Everything both sides need to know about this mode lives in this file. The rules are in
 * server/game/hide-and-hunt.ts.
 */
import type { ModeInfo, ModeView } from './index.ts';

export const info: ModeInfo = {
  id: 'hide_and_hunt',
  name: 'Hide and Hunt',
  blurb: 'Everyone hides a prop at the same time, leaves it there, and then hunts for everyone else\'s. The last prop standing wins.',
  built: true,
  // Everyone is both, so there is nothing to choose.
  fixed: { hunters: 0, caughtBecomeHunters: false },
};

/** Hunters cannot stamp for this long after they come back, so nobody is found while the others still find their feet. */
export const HEAD_START_MS = 3000;
/** Closer than this to their own prop, a hunter is hanging about it. */
export const GUARD_RADIUS = 6;
/** They may for this long, all told: enough to walk past it, or away from the entrance if they hid beside it. */
export const GUARD_GRACE_MS = 6000;
/** After that their prop taunts this often, for as long as they stay. */
export const GUARD_REPEAT_MS = 4000;
/** On top of SCORE_SURVIVE, for the one prop that outlasted every other. */
export const SCORE_LAST = 100;

export interface HideAndHuntView extends ModeView {
  id: 'hide_and_hunt';
  /** Props left standing when the hunt began, and those not found yet. Both 0 while everyone hides. */
  hid: number;
  standing: number;
  /**
   * The receiver's own prop, while it stands: the id it is sent under among the players, so the page can
   * mark it as theirs. Null once it is found, and before the hunt.
   */
  mine: string | null;
  /** They had a prop, and it was found. */
  found: boolean;
  /** They are hanging about their own prop, and it will taunt if they stay. */
  lurking: boolean;
  /** For spectators only: the player each standing prop belongs to, by the id it is sent under. */
  owners?: Record<string, string>;
}
