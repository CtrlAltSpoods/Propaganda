/** Maps that ship with the game as baked files in `packs/`, rather than as code. */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { builtinMap, summarise } from '../../shared/maps/index.ts';
import { downloadBytes, type PackedMap, type PackIndex, packUrl, readPackIndex } from '../../shared/packs.ts';
import type { LoadedMap, MapSummary } from '../../shared/types.ts';
import type { Logger } from '../contracts.ts';
import type { ParseJob } from './worker.ts';

export interface PackedEntry {
  map: LoadedMap;
  summary: MapSummary;
}

/** The index, or null when there is none. Throws when there is one that cannot be used. */
export async function readIndexFile(dir: string): Promise<PackIndex | null> {
  let text: string;
  try {
    text = await readFile(join(dir, 'index.json'), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  const index = readPackIndex(JSON.parse(text));
  if (!index) throw new Error('packs/index.json has unexpected content');
  return index;
}

/**
 * Reads every packed map as an import would be read. One that is missing or
 * broken is left out with a line in the log: the game goes on without it.
 */
export async function loadPackedMaps(
  dir: string, log: Logger, parse: (job: ParseJob) => Promise<{ map: LoadedMap }>,
): Promise<Map<string, PackedEntry>> {
  const out = new Map<string, PackedEntry>();
  let index: PackIndex | null = null;
  try {
    index = await readIndexFile(dir);
  } catch (e) {
    log.error('The map packs could not be read', { error: String(e) });
  }
  if (!index) {
    log.info('No map packs are installed, so the realistic maps are left out');
    return out;
  }
  for (const entry of index.maps) {
    try {
      out.set(entry.id, await load(dir, index, entry, parse));
      log.info('Packed map ready', { id: entry.id });
    } catch (e) {
      log.error('A packed map is left out', { id: entry.id, error: String(e) });
    }
  }
  return out;
}

async function load(
  dir: string, index: PackIndex, entry: PackedMap, parse: (job: ParseJob) => Promise<{ map: LoadedMap }>,
): Promise<PackedEntry> {
  if (builtinMap(entry.id)) throw new Error('another built-in map has this id');
  for (const name of [entry.file, entry.lite]) {
    const { size } = await stat(join(dir, name));
    if (size !== index.files[name]!.bytes) throw new Error(`${name} is not the file the index describes`);
  }
  const { map } = await parse({
    file: join(dir, entry.file), opts: { id: entry.id, name: entry.name, glbUrl: packUrl(index, entry.file), packed: true },
  });
  map.def = { ...map.def, glbLiteUrl: packUrl(index, entry.lite) };
  return {
    map,
    summary: {
      ...summarise(map.def),
      download: { bytes: downloadBytes(index, entry, false), liteBytes: downloadBytes(index, entry, true) },
    },
  };
}
