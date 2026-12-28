/** Parses one map file in its own thread, so a big one cannot stall running games. */
import { readFile, writeFile } from 'node:fs/promises';
import { parentPort, workerData } from 'node:worker_threads';
import { MapImportError, parseGlbMap } from '../../shared/maps/glb.ts';
import type { LoadedMap, PropChoices } from '../../shared/types.ts';
import { isBsp } from './bsp-file.ts';
import { convertBsp } from './bsp.ts';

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
  let bytes: Uint8Array = await readFile(file);
  const notes: string[] = [];
  // A new upload may be a Source BSP: it becomes a GLB here, once, and only the GLB is kept.
  if (opts.checkAll && isBsp(bytes)) {
    const made = convertBsp(bytes);
    bytes = made.glb;
    notes.push(...made.warnings);
    await writeFile(file, bytes);
  }
  const { map, warnings } = await parseGlbMap(bytes, opts);
  const result: ParseResult = { ok: true, map, warnings: [...notes, ...warnings] };
  parentPort!.postMessage(result, map.triangles ? [map.triangles.buffer as ArrayBuffer] : []);
} catch (e) {
  const result: ParseResult = {
    ok: false, forPlayers: e instanceof MapImportError, message: e instanceof Error ? e.message : String(e),
  };
  parentPort!.postMessage(result);
}
