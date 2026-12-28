import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const metro: MapDef = starterMap({
  id: 'metro',
  name: 'Central Station',
  tagline: 'Every train is on time by decree',
  description: 'A grand underground station with long halls and quiet corners.',
});
