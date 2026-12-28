/**
 * Downloads source assets into `.asset-cache/` and records where each file
 * came from in `tools/realistic/sources.lock.json`. Nothing here is committed
 * except that record: the sources stay at their origin, pinned by checksum.
 *
 * Poly Haven: every asset is CC0. Its API asks for a User-Agent naming the tool.
 * Microsoft Rocketbox: MIT, fetched file by file from its GitHub repository at
 * a pinned commit.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = join(ROOT, '.asset-cache');
const LOCK = join(ROOT, 'tools', 'realistic', 'sources.lock.json');
const AGENT = { 'User-Agent': 'prop-hunt-asset-fetcher/0.1' };

/** The Rocketbox commit every file is taken from. */
export const ROCKETBOX_COMMIT = '0943055db6ec570bcef9f2c8b41c9e5467c808f9';

export interface LockFile {
  url: string;
  sha256: string;
  bytes: number;
}

export interface LockEntry {
  id: string;
  kind: 'model' | 'texture' | 'hdri' | 'person' | 'animation';
  source: 'Poly Haven' | 'Microsoft Rocketbox';
  licence: 'CC0-1.0' | 'MIT';
  page: string;
  authors?: string[];
  files: Record<string, LockFile>;
}

type Lock = Record<string, LockEntry>;

function readLock(): Lock {
  return existsSync(LOCK) ? (JSON.parse(readFileSync(LOCK, 'utf8')) as Lock) : {};
}

function writeLock(lock: Lock): void {
  const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(LOCK, `${JSON.stringify(sorted, null, 2)}\n`);
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function get(url: string): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { headers: AGENT });
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (attempt >= 3) throw new Error(`Could not download ${url}: ${(e as Error).message}`);
      await new Promise((done) => setTimeout(done, 1500 * (attempt + 1)));
    }
  }
}

/** Fetches one file unless the cache already holds the bytes the lock names. */
async function file(path: string, url: string, known: LockFile | undefined): Promise<LockFile> {
  if (existsSync(path)) {
    const bytes = readFileSync(path);
    const sum = sha256(bytes);
    if (!known || (known.sha256 === sum && known.url === url)) return { url, sha256: sum, bytes: bytes.length };
  }
  const bytes = await get(url);
  const sum = sha256(bytes);
  if (known && known.url === url && known.sha256 !== sum) {
    throw new Error(`${url} no longer matches its recorded checksum. Check the source before accepting the change.`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return { url, sha256: sum, bytes: bytes.length };
}

interface PhFile { url: string; include?: Record<string, { url: string }> }

async function polyHavenInfo(id: string): Promise<{ authors: string[] }> {
  const info = JSON.parse(new TextDecoder().decode(await get(`https://api.polyhaven.com/info/${id}`))) as { authors?: Record<string, string> };
  return { authors: Object.keys(info.authors ?? {}) };
}

async function polyHavenFiles(id: string): Promise<Record<string, Record<string, Record<string, PhFile>>>> {
  return JSON.parse(new TextDecoder().decode(await get(`https://api.polyhaven.com/files/${id}`)));
}

/** A Poly Haven model as glTF with textures at `res`. Returns the path of the .gltf. */
export async function model(id: string, res: '1k' | '2k' = '1k'): Promise<string> {
  const lock = readLock();
  const key = `model/${id}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'models', `${id}_${res}`);
  const had = lock[key];
  const main = had && Object.keys(had.files).find((f) => f.endsWith('.gltf'));
  if (had && main && Object.keys(had.files).every((f) => existsSync(join(dir, f)))) return join(dir, main);
  const files = await polyHavenFiles(id);
  const gltf = files.gltf?.[res]?.gltf;
  if (!gltf) throw new Error(`Poly Haven has no ${res} glTF for ${id}`);
  const name = gltf.url.split('/').pop()!;
  const out: Record<string, LockFile> = {};
  out[name] = await file(join(dir, name), gltf.url, had?.files[name]);
  for (const [rel, f] of Object.entries(gltf.include ?? {})) out[rel] = await file(join(dir, rel), f.url, had?.files[rel]);
  lock[key] = {
    id, kind: 'model', source: 'Poly Haven', licence: 'CC0-1.0', page: `https://polyhaven.com/a/${id}`,
    authors: (await polyHavenInfo(id)).authors, files: out,
  };
  writeLock(lock);
  return join(dir, name);
}

export interface TextureSet { color: string; normal: string; arm: string }

/** A Poly Haven surface: colour, OpenGL normal map, and AO/roughness/metal packed in one. */
export async function texture(id: string, res: '1k' | '2k' = '2k'): Promise<TextureSet> {
  const lock = readLock();
  const key = `texture/${id}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'textures', `${id}_${res}`);
  const had = lock[key];
  const files = had && Object.keys(had.files).every((f) => existsSync(join(dir, f))) ? null : await polyHavenFiles(id);
  const out: Record<string, LockFile> = {};
  const paths = {} as TextureSet;
  for (const [slot, map] of [['color', 'Diffuse'], ['normal', 'nor_gl'], ['arm', 'arm']] as const) {
    const name = `${slot}.jpg`;
    if (files) {
      const f = files[map]?.[res]?.jpg;
      if (!f) throw new Error(`Poly Haven has no ${res} ${map} JPEG for ${id}`);
      out[name] = await file(join(dir, name), f.url, had?.files[name]);
    }
    paths[slot] = join(dir, name);
  }
  if (files) {
    lock[key] = {
      id, kind: 'texture', source: 'Poly Haven', licence: 'CC0-1.0', page: `https://polyhaven.com/a/${id}`,
      authors: (await polyHavenInfo(id)).authors, files: out,
    };
    writeLock(lock);
  }
  return paths;
}

/** A Poly Haven panorama as Radiance .hdr. */
export async function hdri(id: string, res: '1k' | '2k' = '1k'): Promise<string> {
  const lock = readLock();
  const key = `hdri/${id}@${res}`;
  const path = join(CACHE, 'polyhaven', 'hdris', `${id}_${res}.hdr`);
  const had = lock[key];
  if (had && existsSync(path)) return path;
  const f = (await polyHavenFiles(id)).hdri?.[res]?.hdr;
  if (!f) throw new Error(`Poly Haven has no ${res} HDR for ${id}`);
  lock[key] = {
    id, kind: 'hdri', source: 'Poly Haven', licence: 'CC0-1.0', page: `https://polyhaven.com/a/${id}`,
    authors: (await polyHavenInfo(id)).authors, files: { [`${id}_${res}.hdr`]: await file(path, f.url, had?.files[`${id}_${res}.hdr`]) },
  };
  writeLock(lock);
  return path;
}

/** Files from the Rocketbox repository, by path inside it. Returns their local paths. */
export async function rocketbox(id: string, kind: 'person' | 'animation', paths: string[]): Promise<string[]> {
  const lock = readLock();
  const key = `${kind}/${id}`;
  const had = lock[key];
  const out: Record<string, LockFile> = {};
  const local: string[] = [];
  for (const p of paths) {
    const to = join(CACHE, 'rocketbox', p);
    const url = `https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/${ROCKETBOX_COMMIT}/${p.split('/').map(encodeURIComponent).join('/')}`;
    out[p] = await file(to, url, had?.files[p]);
    local.push(to);
  }
  lock[key] = {
    id, kind, source: 'Microsoft Rocketbox', licence: 'MIT',
    page: 'https://github.com/microsoft/Microsoft-Rocketbox', files: out,
  };
  writeLock(lock);
  return local;
}
