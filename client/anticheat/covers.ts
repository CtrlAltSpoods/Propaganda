/**
 * Notices when a player has hidden something that is meant to block their view.
 *
 * An accusation removes the player in front of everyone, so this looks only at
 * the few covers that matter, only while one must be up, and only believes what
 * it has seen for a full second. Whatever changes the whole page alike (zoom,
 * dark mode, translation, a turned phone) also changes the view under the
 * cover, so each cover is compared with the view and never with fixed numbers.
 *
 * Code in a page can always be got round by someone who rewrites it. What a
 * player must not know is therefore also held back by the server (room.ts).
 */
import type { Cover } from '../../shared/protocol.ts';

const CHECK_MS = 100;
/** A cover must be missing for this long without a break. Longer than any animation or slow frame. */
export const SURE_MS = 1000;
/** ... and be seen missing this often, so that a stalled page is not taken for a cheat. */
export const SURE_CHECKS = 8;
/** Checks further apart than this say nothing about the time between them. */
const GAP_MS = 500;
/** The server may refuse a report that came too late; then it may be made again. */
const REPORT_AGAIN_MS = 3000;

/** Less opaque than this can be seen through. */
const OPAQUE = 0.9;
/** The part of the view a cover must reach over, leaving room for rounding and scroll bars. */
const REACH = 0.9;
/** Leaflets overlap, so a few may be missing. */
const ENOUGH_PIECES = 0.7;

/** Turns single looks into a verdict. `null` means the look told nothing. */
export class Suspicion {
  private since = 0;
  private last = 0;
  private seen = 0;

  look(now: number, hidden: boolean | null): boolean {
    if (!hidden) {
      this.seen = 0;
      return false;
    }
    if (this.seen === 0 || now - this.last > GAP_MS) {
      this.seen = 0;
      this.since = now;
    }
    this.last = now;
    this.seen++;
    return this.seen >= SURE_CHECKS && now - this.since >= SURE_MS;
  }
}

/** How solid a computed colour is, 0 - 1: 'rgb(1, 2, 3)', 'rgba(1, 2, 3, 0.5)', 'oklch(1 0 0 / 0.5)'. */
export function alphaOf(color: string): number {
  if (color === 'transparent') return 0;
  const a = /\/\s*([\d.]+)(%?)\s*\)$/.exec(color) ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)(%?)\s*\)$/.exec(color);
  return a ? Number(a[1]) / (a[2] ? 100 : 1) : 1;
}

interface Needed {
  el: HTMLElement;
  /** Set when the cover is made of these pieces and has no background of its own. */
  pieces?: readonly HTMLElement[];
}
const needed = new Map<Cover, Needed>();

/** Called by the interface as it draws: whether this cover must be blocking the view now. */
export function needCover(what: Cover, on: boolean, el: HTMLElement, pieces?: readonly HTMLElement[]): void {
  if (on) needed.set(what, { el, pieces });
  else needed.delete(what);
}

/** Whether the styles of `el` and everything it sits in, up to `root`, let it be seen. */
function shown(el: HTMLElement, root: HTMLElement): boolean {
  if (getComputedStyle(el).visibility !== 'visible') return false;
  let opacity = 1;
  for (let at: HTMLElement | null = el; ; at = at.parentElement) {
    if (!at) return false; // taken out of the page
    const s = getComputedStyle(at);
    if (s.display === 'none' || s.getPropertyValue('content-visibility') === 'hidden') return false;
    if (s.clipPath && s.clipPath !== 'none') return false;
    if (s.maskImage && s.maskImage !== 'none') return false;
    opacity *= Number(s.opacity);
    const filter = /opacity\(([\d.]+)\)/.exec(s.filter);
    if (filter) opacity *= Number(filter[1]);
    if (opacity < OPAQUE) return false;
    if (at === root) return true;
  }
}

/** The part of `view` that `el` lies over, 0 - 1. */
function reach(el: HTMLElement, view: DOMRect): number {
  const r = el.getBoundingClientRect();
  const w = Math.min(r.right, view.right) - Math.max(r.left, view.left);
  const h = Math.min(r.bottom, view.bottom) - Math.max(r.top, view.top);
  return w > 0 && h > 0 ? (w * h) / (view.width * view.height) : 0;
}

/** The view was lifted above the interface. */
function viewOnTop(view: HTMLElement, root: HTMLElement): boolean {
  const z = (el: HTMLElement) => Number.parseInt(getComputedStyle(el).zIndex, 10) || 0;
  const a = z(view), b = z(root);
  return a > b || (a === b && (root.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
}

/** True: the cover should block the view but does not. Null: this look cannot tell. */
function isHidden({ el, pieces }: Needed, view: HTMLElement, root: HTMLElement): boolean | null {
  if (document.visibilityState !== 'visible') return null;
  // Some browsers and extensions can fill the screen with one element alone.
  const full = document.fullscreenElement;
  if (full && !full.contains(root)) return null;
  // Styles are switched off altogether, or have not arrived.
  if (!getComputedStyle(root).getPropertyValue('--cut')) return null;
  const area = view.getBoundingClientRect();
  if (!view.isConnected || area.width < 1 || area.height < 1) return null;

  if (viewOnTop(view, root) || !shown(el, root) || reach(el, area) < REACH) return true;
  if (!pieces) return alphaOf(getComputedStyle(el).backgroundColor) < OPAQUE;
  const good = pieces.filter((p) => shown(p, root) && alphaOf(getComputedStyle(p).backgroundColor) >= OPAQUE && reach(p, area) > 0.005);
  return good.length < pieces.length * ENOUGH_PIECES;
}

export interface WatchOptions {
  /** The canvas the covers block. */
  view: HTMLElement;
  /** The element that holds the interface. */
  root: HTMLElement;
  /** False while the game itself is not on screen. */
  active(): boolean;
  report(what: Cover): void;
}

export function watchCovers({ view, root, active, report }: WatchOptions): void {
  const suspicions: Record<Cover, Suspicion> = { blindfold: new Suspicion(), leaflets: new Suspicion() };
  let quietUntil = 0;
  setInterval(() => {
    const now = performance.now();
    for (const what of Object.keys(suspicions) as Cover[]) {
      const cover = active() ? needed.get(what) : undefined;
      const sure = suspicions[what].look(now, cover ? isHidden(cover, view, root) : null);
      if (!sure || now < quietUntil) continue;
      quietUntil = now + REPORT_AGAIN_MS;
      report(what);
    }
  }, CHECK_MS);
}
