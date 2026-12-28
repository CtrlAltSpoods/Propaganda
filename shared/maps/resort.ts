import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const resort: MapDef = starterMap({
  id: 'resort',
  name: 'The Holiday Resort',
  tagline: 'Relaxation is compulsory',
  description: 'Pools, huts and sun loungers by the sea.',
});
