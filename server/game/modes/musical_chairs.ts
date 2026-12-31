/** Musical Chairs on the server. See api.ts for the hooks, and docs/ARCHITECTURE.md, "Game modes". */
import type { ModeDef } from './api.ts';

export const mode: ModeDef = {
  id: 'musical_chairs',
  create: () => ({}),
};
