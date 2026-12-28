import type { LoadedMap } from '../types.ts';

/** A problem with an imported map, worded for the player who uploaded it. */
export class MapImportError extends Error {
  override name = 'MapImportError';
}

/**
 * Reads a GLB into a playable map. Runs on the server and in the browser and
 * must give identical results, because both build collision from it.
 */
export async function parseGlbMap(
  _bytes: Uint8Array,
  _opts: { id: string; name: string; glbUrl: string },
): Promise<{ map: LoadedMap; warnings: string[] }> {
  throw new MapImportError('Map import is not built yet');
}
