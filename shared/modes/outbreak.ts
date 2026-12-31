/** Outbreak: one hunter starts, everyone caught joins them, and the clock speeds up as survivors fall. */
import type { ModeInfo, ModeView } from './index.ts';

export const info: ModeInfo = {
  id: 'outbreak',
  name: 'Outbreak',
  blurb: 'One hunter starts. Everyone they catch joins the hunt, the clock runs faster with each catch, and the last survivor wins.',
  built: true,
  fixed: { hunters: 1, caughtBecomeHunters: true },
};

/** How fast the clock runs with one survivor left. */
export const OUTBREAK_TOP_RATE = 3;
/** To each prop still hiding, every time another is caught. */
export const OUTBREAK_OUTLAST = 25;
/** To a survivor who is the only one left when time runs out. */
export const OUTBREAK_LAST = 200;
/** To the last prop caught, when the hunters get everyone. */
export const OUTBREAK_HELD_OUT = 75;
/** A hunter who runs out of health is back at the start, and cannot stamp for this long. */
export const OUTBREAK_BENCH_MS = 8000;

/**
 * How many clock seconds pass in a real one: 1 with everyone still hiding, the top rate with one
 * survivor left. It rises slowly at first and steeply at the end, because the first catches are the
 * slow ones, made by one hunter alone. Measured with tools/playtest-bots.ts (10 players, 210 s):
 * rising evenly, 3 to 5 survived most rounds; this way 1 to 3 do, and now and then nobody.
 */
export function outbreakRate(start: number, left: number): number {
  if (start <= 1) return 1;
  const fallen = Math.min(start - 1, Math.max(0, start - left));
  return 1 + (OUTBREAK_TOP_RATE - 1) * (fallen / (start - 1)) ** 2;
}

export interface OutbreakView extends ModeView {
  id: 'outbreak';
  /** Clock seconds per real second. The clock shows the real time left, times this. */
  rate: number;
  /** Props at the start of the round, and props still hiding. */
  start: number;
  left: number;
}
