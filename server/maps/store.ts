import { BUILTIN_MAPS, builtinMap, summarise } from '../../shared/maps/index.ts';
import { MapImportError } from '../../shared/maps/glb.ts';
import type { Logger, MapStore } from '../contracts.ts';

/** Placeholder: built-in maps only. */
export async function createMapStore(_opts: { dir: string; log: Logger }): Promise<MapStore> {
  return {
    list: () => BUILTIN_MAPS.map((m) => summarise(m)),
    has: (id) => builtinMap(id) !== null,
    get: async (id) => {
      const def = builtinMap(id);
      return def && { def };
    },
    importGlb: async () => { throw new MapImportError('Map import is not built yet'); },
    glbPath: () => null,
    remove: async () => false,
  };
}
