/**
 * Musical Chairs: every so often during the hunt music plays, and until it stops every prop must
 * become another kind of object and get well away from where it stood. The rules both sides need.
 */
import type { Vec3 } from '../types.ts';
import type { ModeInfo, ModeView } from './index.ts';

export const info: ModeInfo = {
  id: 'musical_chairs',
  name: 'Musical Chairs',
  blurb: 'Music plays every 45 seconds. Before it stops, every prop must become a different object somewhere else, or lose half its health.',
  built: true,
};

/** From one start of the music to the next, the first counted from the start of the hunt. */
export const CHANGE_EVERY_MS = 45_000;
/** How long the music plays, and so how long props have. */
export const CHANGE_MS = 15_000;
/** Sheet music covers the hunters' view for the first part of it, so that nobody is followed from their old place. */
export const CHANGE_COVER_MS = 10_000;
/** How far a prop must be from where it stood when the music began, in a straight line, once it stops. */
export const CHANGE_DISTANCE = 8;
/** No change begins that would leave hunters less than this after it. */
export const CHANGE_TAIL_MS = 10_000;
/** A prop that misses a change loses this share of its full health, so the second miss puts it out. */
export const CHANGE_MISS_SHARE = 0.5;
/** For each change made in time. */
export const SCORE_CHANGE = 20;

/** Where a prop stood, and as what, when the music began. */
export interface Seat {
  pos: Vec3;
  prop: string | null;
}

export interface SeatProgress {
  /** It is another kind of object than it was. */
  changed: boolean;
  /** Metres still to go; 0 once it is far enough. */
  left: number;
  done: boolean;
}

/** How a prop is doing. The page works this out from its own position, the server when the music stops. */
export function seatProgress(from: Seat, pos: Vec3, prop: string | null): SeatProgress {
  const gone = Math.hypot(pos[0] - from.pos[0], pos[1] - from.pos[1], pos[2] - from.pos[2]);
  const changed = prop !== null && prop !== from.prop;
  const left = Math.max(0, CHANGE_DISTANCE - gone);
  return { changed, left, done: changed && left === 0 };
}

/** When the music starts during a hunt, in server time. */
export function changeTimes(huntStart: number, huntEnd: number): number[] {
  const out: number[] = [];
  for (let at = huntStart + CHANGE_EVERY_MS; at + CHANGE_MS + CHANGE_TAIL_MS <= huntEnd; at += CHANGE_EVERY_MS) out.push(at);
  return out;
}
export interface ChairsView extends ModeView {
  id: 'musical_chairs';
  /** Server time in ms at which the music that is playing stops; 0 while there is none. */
  endsAt: number;
  /** Server time in ms at which it next starts; 0 when it will not again this round. */
  nextAt: number;
  /** Only for a prop, about itself, while music plays: what it has to get away from. */
  seat: Seat | null;
}

export const isChairsView = (v: ModeView | null | undefined): v is ChairsView => v?.id === 'musical_chairs';
