/** Parses one map file in its own thread, so a big one cannot stall running games. */
import { readFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { MapImportError, parseGlbMap } from '../../shared/maps/glb.ts';
import type { LoadedMap, PropChoices } from '../../shared/types.ts';

export interface ParseJob {
  file: string;
  opts: { id: string; name: string; glbUrl: string; checkAll?: boolean; propChoices?: PropChoices | null };
}

export type ParseResult =
  | { ok: true; map: LoadedMap; warnings: string[] }
  /** `forPlayers`: the message explains what is wrong with the file. */
  | { ok: false; message: string; forPlayers: boolean };

const { file, opts } = workerData as ParseJob;
try {
  const { map, warnings } = await parseGlbMap(await readFile(file), opts);
  const result: ParseResult = { ok: true, map, warnings };
  parentPort!.postMessage(result, map.triangles ? [map.triangles.buffer as ArrayBuffer] : []);
} catch (e) {
  const result: ParseResult = {
    ok: false, forPlayers: e instanceof MapImportError, message: e instanceof Error ? e.message : String(e),
  };
  parentPort!.postMessage(result);
}
