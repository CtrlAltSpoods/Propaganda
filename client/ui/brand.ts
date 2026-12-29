import { h } from './dom.ts';

/** The one place the interface takes the game's name from (index.html has its own copy). */
export const GAME_NAME = 'Propergander';

/** The full logo, for the boot screen and the main menu. */
export function logo(): HTMLElement {
  return h('img', { class: 'logo', src: '/propergander-logo.svg', alt: GAME_NAME, width: 2468, height: 1026 });
}
