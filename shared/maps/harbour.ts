import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const harbour: MapDef = starterMap({
  id: 'harbour',
  name: 'The Harbour',
  tagline: 'Nothing to declare',
  description: 'Quays, sheds and cargo that nobody signed for.',
});
