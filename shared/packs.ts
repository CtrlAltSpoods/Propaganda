/** The list of downloadable map packs, `packs/index.json`. Written by tools/packs.ts, read by the server and the client. */

export interface PackFile {
  /** Start of the file's SHA-256. In the address, so a file can be cached for good. */
  hash: string;
  bytes: number;
}

export interface PackedMap {
  id: string;
  name: string;
  /** Desktop file, by its name in `files`. */
  file: string;
  /** Lighter textures, for phones and Low quality. The geometry is the same. */
  lite: string;
}

export interface PackIndex {
  version: 1;
  maps: PackedMap[];
  /** Every file, by its path inside `packs/`. */
  files: Record<string, PackFile>;
}

const NAME = /^[a-z0-9][a-z0-9_-]*(\/[A-Za-z0-9][A-Za-z0-9_.-]*)+$/;
const MAP_ID = /^[a-z][a-z0-9_-]{0,39}$/;

/** Imported maps are `m_` and 16 hex digits; no pack may look like one. */
export const isImportId = (id: string) => /^m_[0-9a-f]{16}$/.test(id);

/** Checks what was read from index.json; null when it cannot be used. */
export function readPackIndex(value: unknown): PackIndex | null {
  const v = value as PackIndex | null;
  if (!v || typeof v !== 'object' || v.version !== 1 || !Array.isArray(v.maps) || !v.files || typeof v.files !== 'object') return null;
  const files = new Map(Object.entries(v.files));
  for (const [name, f] of files) {
    if (!NAME.test(name) || !/^[0-9a-f]{16}$/.test(f?.hash) || !Number.isSafeInteger(f.bytes) || f.bytes <= 0) return null;
  }
  for (const m of v.maps) {
    if (!MAP_ID.test(m?.id) || isImportId(m.id) || typeof m.name !== 'string' || !files.has(m.file) || !files.has(m.lite)) return null;
  }
  return v;
}

export function packUrl(index: PackIndex, name: string): string {
  return `/packs/${name}?v=${index.files[name]!.hash}`;
}

const liteName = (name: string) => name.replace(/\.glb$/, '.lite.glb');

/** The name to download for a file: its lighter twin when that is wanted and exists. */
export function variantOf(index: PackIndex, name: string, lite: boolean): string {
  return lite && index.files[liteName(name)] ? liteName(name) : name;
}

/** The realistic people, drawn on every realistic map. */
export function peopleFiles(index: PackIndex, lite: boolean): string[] {
  return Object.keys(index.files)
    .filter((n) => n.startsWith('people/') && n.endsWith('.glb') && !n.endsWith('.lite.glb'))
    .map((n) => variantOf(index, n, lite));
}

/** What a player who has nothing yet downloads for a map: the map and the people. */
export function downloadBytes(index: PackIndex, map: PackedMap, lite: boolean): number {
  return [lite ? map.lite : map.file, ...peopleFiles(index, lite)].reduce((n, name) => n + index.files[name]!.bytes, 0);
}
