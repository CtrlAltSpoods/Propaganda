import type { ScreenBox } from '../contracts.ts';
import { h } from './dom.ts';

/** An empty part of a menu through which the scene behind it is meant to be seen. */
export const stageView = () => h('div', { class: 'stage-view', 'aria-hidden': 'true' });

/**
 * Where that part is on the page, for the camera to aim at. Scrolling is left
 * out, so the scene stays put while a menu scrolls over it.
 */
export function stageRect(root: HTMLElement): ScreenBox | null {
  for (const el of root.getElementsByClassName('stage-view') as HTMLCollectionOf<HTMLElement>) {
    if (!el.offsetParent) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return { x: r.x, y: r.y + (el.closest('.screen')?.scrollTop ?? 0), width: r.width, height: r.height };
  }
  return null;
}
