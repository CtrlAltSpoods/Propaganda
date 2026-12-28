import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const town: MapDef = starterMap({
  id: 'town',
  name: 'Contentment Square',
  tagline: 'Mandatory leisure, daily until six',
  description: 'A cheerful town square with a great deal of street furniture.',
});
