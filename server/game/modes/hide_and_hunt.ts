/** Hide and Hunt on the server. See api.ts for the hooks, and docs/ARCHITECTURE.md, "Game modes". */
import type { ModeDef } from './api.ts';

export const mode: ModeDef = {
  id: 'hide_and_hunt',
  create: () => ({}),
};
