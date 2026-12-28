import { h } from './dom.ts';

/** The one place the interface takes the game's name from (index.html has its own copy). */
export const GAME_NAME = 'Propergander';

/** The full logo, for the title and boot screens. */
export function logo(): HTMLElement {
  return h('img', { class: 'logo', src: '/propergander-logo.svg', alt: GAME_NAME, width: 2468, height: 1026 });
}

/**
 * The name set in the poster typeface. One of the letters is somebody hiding:
 * eyes look out of the A and follow the pointer.
 */
export function wordmark(): HTMLElement {
  const at = GAME_NAME.toUpperCase().indexOf('A');
  if (at < 0) return h('span', { class: 'wordmark' }, GAME_NAME);
  const pupils = [h('i'), h('i')];
  const hidden = h('span', { class: 'spy' }, GAME_NAME[at]!, h('b', {}, pupils[0]!), h('b', {}, pupils[1]!));
  const el = h('span', { class: 'wordmark', role: 'img', 'aria-label': GAME_NAME },
    h('span', { 'aria-hidden': 'true' }, GAME_NAME.slice(0, at), hidden, GAME_NAME.slice(at + 1)));
  addEventListener('pointermove', (e) => {
    if (!el.offsetParent) return;
    const box = hidden.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = e.clientY - (box.top + box.height * 0.42);
    const far = Math.max(Math.hypot(dx, dy), 60);
    for (const p of pupils) p.style.transform = `translate(${((dx / far) * 45).toFixed(0)}%, ${((dy / far) * 60).toFixed(0)}%)`;
  }, { passive: true });
  return el;
}
