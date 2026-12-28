import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const showroom: MapDef = starterMap({
  id: 'showroom',
  name: 'The Furniture Showroom',
  tagline: 'Everything must go. Somewhere.',
  description: 'A small shop full of furniture, some of it for sale.',
});
