import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const museum: MapDef = starterMap({
  id: 'museum',
  name: 'The Museum',
  tagline: 'Please do not touch the exhibits',
  description: 'A small museum with more exhibits than labels.',
});
