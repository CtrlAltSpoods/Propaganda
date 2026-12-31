/** Classic needs no hooks: it is what the room does by itself. */
import type { ModeDef } from './api.ts';

export const mode: ModeDef = {
  id: 'classic',
  create: () => ({}),
};
