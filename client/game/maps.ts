/** Finds the map for a round: built in, packed with the game, or an import downloaded and parsed here. */
import { choicesKey } from '../../shared/maps/glb-assets.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { builtinMap } from '../../shared/maps/index.ts';
import { isImportId, peopleFiles } from '../../shared/packs.ts';
import type { LoadedMap, PropChoices } from '../../shared/types.ts';
import type { UiState } from '../contracts.ts';
import { api, mapFileUrl } from '../net/api.ts';
import { blobUrl, downloadPack, keepPeople, packIndex } from '../net/packs.ts';

/** The renderer may still be reading a file when the next map is chosen. */
const FORGET_MS = 60_000;

export interface MapLoaderDeps {
  nameOf(id: string): string;
  /** Whether this device should get the lighter files now. */
  lite(): boolean;
  /** Progress of a packed map's download; null when there is none. */
  onDownload(state: NonNullable<UiState['download']> | null): void;
}

export interface MapLoader {
  load(id: string, choices?: PropChoices): Promise<LoadedMap>;
  /** Starts fetching the map chosen in the lobby, so the round need not wait for it. */
  prefetch(id: string): void;
}

interface Entry {
  key: string;
  map: Promise<LoadedMap>;
  /** Packed maps: stops the download, or lets go of the file. */
  drop?(): void;
}

export function createMapLoader(deps: MapLoaderDeps): MapLoader {
  // Files are big; keep the last one so the next round on it starts at once.
  let last: Entry | null = null;

  function keep(entry: Entry): Promise<LoadedMap> {
    last?.drop?.();
    last = entry;
    entry.map.catch(() => {
      if (last === entry) last = null;
    });
    return entry.map;
  }

  function imported(id: string, choices?: PropChoices): Promise<LoadedMap> {
    // The same file with other props is another map: its collision differs.
    const key = `${id} ${choicesKey(choices)}`;
    if (last?.key === key) return last.map;
    return keep({
      key,
      map: api
        .mapFile(id)
        .then((bytes) => parseGlbMap(bytes, { id, name: deps.nameOf(id), glbUrl: mapFileUrl(id), propChoices: choices }))
        .then((parsed) => parsed.map),
    });
  }

  function packed(id: string, lite: boolean): Promise<LoadedMap> {
    const stop = new AbortController();
    let url = '', dropped = false;
    const report = (state: Parameters<MapLoaderDeps['onDownload']>[0]) => { if (!dropped) deps.onDownload(state); };

    const fetchMap = async (): Promise<LoadedMap> => {
      const index = await packIndex();
      const entry = index.maps.find((m) => m.id === id);
      if (!entry) throw new Error('This server does not have the files for that map.');
      const name = lite ? entry.lite : entry.file;
      const people = peopleFiles(index, lite);
      const total = [name, ...people].reduce((n, f) => n + index.files[f]!.bytes, 0);
      const got = new Map<string, number>();
      const tell = (file: string, n: number) => {
        got.set(file, n);
        report({ done: Math.min(total, [...got.values()].reduce((a, b) => a + b, 0)), total });
      };
      report({ done: 0, total });
      const bytes = await downloadPack(name, (n) => tell(name, n), stop.signal);
      // The map comes first: a round can begin with the simple people, but not without its map.
      void keepPeople(index, lite, tell).then(() => report(null));
      const { map } = await parseGlbMap(bytes, { id, name: entry.name, glbUrl: '', packed: true });
      // The renderer reads the file again; from memory, whatever the browser's cache thought of its size.
      if (!dropped) url = blobUrl(bytes);
      map.def.glbUrl = url;
      return map;
    };

    const map = fetchMap();
    map.catch(() => report(null));
    return keep({
      key: `${id} ${lite ? 'lite' : 'full'}`,
      map,
      drop() {
        report(null);
        dropped = true;
        stop.abort();
        setTimeout(() => { if (url) URL.revokeObjectURL(url); }, FORGET_MS);
      },
    });
  }

  const isPacked = (id: string) => !builtinMap(id) && !isImportId(id);

  return {
    load(id, choices) {
      const def = builtinMap(id);
      if (def) return Promise.resolve({ def });
      if (!isPacked(id)) return imported(id, choices);
      // Either variant will do once it is here or on its way: only the textures differ.
      return last?.key.startsWith(`${id} `) ? last.map : packed(id, deps.lite());
    },

    prefetch(id) {
      if (isPacked(id)) {
        const lite = deps.lite();
        if (last?.key !== `${id} ${lite ? 'lite' : 'full'}`) packed(id, lite).catch(() => {});
        return;
      }
      // Another map was chosen: a download that is still running would only slow things down.
      if (last?.drop) {
        last.drop();
        last = null;
      }
      // If the choices change before the round, the round's own ones are read again then.
      if (isImportId(id)) api.propChoices(id).then((choices) => imported(id, choices)).catch(() => {});
    },
  };
}
