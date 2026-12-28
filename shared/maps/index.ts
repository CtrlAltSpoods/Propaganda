/** Built-in map registry and per-round prop layout. CONTRACT FILE. */
import { createRng } from '../rng.ts';
import type { ActiveProp, MapDef, MapSummary } from '../types.ts';
import { harbour } from './harbour.ts';
import { harvest } from './harvest.ts';
import { metro } from './metro.ts';
import { museum } from './museum.ts';
import { printWorks } from './print_works.ts';
import { resort } from './resort.ts';
import { showroom } from './showroom.ts';
import { town } from './town.ts';

export const BUILTIN_MAPS: readonly MapDef[] = [printWorks, town, harvest, metro, showroom, museum, harbour, resort];

export function builtinMap(id: string): MapDef | null {
  return BUILTIN_MAPS.find((m) => m.id === id) ?? null;
}

/** Chance that a prop marked `optional` appears in a given round. */
const OPTIONAL_CHANCE = 0.65;

/** The props present this round. Same seed, same answer, on both sides. */
export function activeProps(map: MapDef, seed: number): ActiveProp[] {
  const rng = createRng(seed);
  const out: ActiveProp[] = [];
  map.props.forEach((p, index) => {
    const roll = rng();
    if (!p.optional || roll < OPTIONAL_CHANCE) out.push({ ...p, index });
  });
  return out;
}

export function summarise(map: MapDef, ownerId?: string): MapSummary {
  return {
    id: map.id,
    name: map.name,
    tagline: map.tagline,
    description: map.description,
    imported: map.glbUrl !== undefined && !map.packed,
    style: map.look.style ?? 'poster',
    propCount: map.props.length,
    ...(map.suggestedPlayers && { suggestedPlayers: map.suggestedPlayers }),
    ...(map.suggestedHunt && { suggestedHunt: map.suggestedHunt }),
    ...(ownerId && { ownerId }),
  };
}
