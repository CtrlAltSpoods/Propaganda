/** Heist. Everything both sides need to know about this mode lives in this file. */
import type { ModeInfo } from './index.ts';

export const info: ModeInfo = {
  id: 'heist',
  name: 'Heist',
  blurb: 'Not built yet.',
  // Turn this on once the mode can be played; until then no host is offered it and the server refuses it.
  built: false,
};
