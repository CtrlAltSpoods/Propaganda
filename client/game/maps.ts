/** Finds the map for a round: built in, or an import downloaded and parsed here. */
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { builtinMap } from '../../shared/maps/index.ts';
import type { LoadedMap } from '../../shared/types.ts';
import { api, mapFileUrl } from '../net/api.ts';

export function createMapLoader(nameOf: (id: string) => string): (id: string) => Promise<LoadedMap> {
  // Imports are big; keep the last one so the next round on it starts at once.
  let last: { id: string; map: Promise<LoadedMap> } | null = null;

  return (id) => {
    const builtin = builtinMap(id);
    if (builtin) return Promise.resolve({ def: builtin });
    if (last?.id === id) return last.map;
    const map = api
      .mapFile(id)
      .then((bytes) => parseGlbMap(bytes, { id, name: nameOf(id), glbUrl: mapFileUrl(id) }))
      .then((parsed) => parsed.map);
    const entry = { id, map };
    last = entry;
    map.catch(() => {
      if (last === entry) last = null;
    });
    return map;
  };
}
