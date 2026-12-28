import { starterMap } from './starter.ts';
import type { MapDef } from '../types.ts';

// Placeholder room; replaced by the real map.
export const harvest: MapDef = starterMap({
  id: 'harvest',
  name: 'Glorious Turnip Farm',
  tagline: 'Record yields, again, somehow',
  description: 'Barns, hay and suspiciously many turnips.',
});
