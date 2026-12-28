/** Finds the map for a round: built in, or an import downloaded and parsed here. */
import { choicesKey } from '../../shared/maps/glb-assets.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { builtinMap } from '../../shared/maps/index.ts';
import type { LoadedMap, PropChoices } from '../../shared/types.ts';
import { api, mapFileUrl } from '../net/api.ts';

export function createMapLoader(nameOf: (id: string) => string): (id: string, choices?: PropChoices) => Promise<LoadedMap> {
  // Imports are big; keep the last one so the next round on it starts at once.
  let last: { key: string; map: Promise<LoadedMap> } | null = null;

  return (id, choices) => {
    const builtin = builtinMap(id);
    if (builtin) return Promise.resolve({ def: builtin });
    // The same file with other props is another map: its collision differs.
    const key = `${id} ${choicesKey(choices)}`;
    if (last?.key === key) return last.map;
    const map = api
      .mapFile(id)
      .then((bytes) => parseGlbMap(bytes, { id, name: nameOf(id), glbUrl: mapFileUrl(id), propChoices: choices }))
      .then((parsed) => parsed.map);
    const entry = { key, map };
    last = entry;
    map.catch(() => {
      if (last === entry) last = null;
    });
    return map;
  };
}
