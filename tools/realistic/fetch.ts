/**
 * Downloads source assets into `.asset-cache/` and records where each file
 * came from in `tools/realistic/sources.lock.json`. Nothing here is committed
 * except that record: the sources stay at their origin, pinned by checksum.
 *
 * To add an asset, call the function for it in a bake script. The first run
 * records it here and in docs/ASSETS.md; commit both. From then on only the
 * recorded address and checksum are used, and a file that differs stops the
 * bake. To accept a changed file, delete its entry from the record first.
 *
 * Poly Haven: every asset is CC0. Its API asks for a User-Agent naming the tool.
 * Microsoft Rocketbox: MIT, fetched file by file from its GitHub repository at
 * a pinned commit.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ledger } from './ledger.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = join(ROOT, '.asset-cache');
/** Bake scripts write packs/<map id>/map.glb and map.lite.glb, or packs/people/<name>.glb and .lite.glb. */
export const PACKS = join(ROOT, 'packs');
const LOCK = join(ROOT, 'tools', 'realistic', 'sources.lock.json');
const LEDGER = join(ROOT, 'docs', 'ASSETS.md');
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

export type Lock = Record<string, LockEntry>;

function readLock(): Lock {
  return existsSync(LOCK) ? (JSON.parse(readFileSync(LOCK, 'utf8')) as Lock) : {};
}

const sorted = (lock: Lock): Lock => Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));

/** Writes the record and docs/ASSETS.md, which is made from it. */
export function writeLock(lock: Lock): void {
  writeFileSync(LOCK, `${JSON.stringify(sorted(lock), null, 2)}\n`);
  writeFileSync(LEDGER, ledger(sorted(lock)));
}

/** Adds to the record. Reads it again first, because other downloads may have finished meanwhile. */
function record(key: string, entry: LockEntry): void {
  const lock = readLock();
  const files = { ...lock[key]?.files, ...entry.files };
  if (lock[key] && JSON.stringify(lock[key].files) === JSON.stringify(files)) return;
  lock[key] = { ...entry, files };
  writeLock(lock);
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

/** Fetches one file unless the cache already holds it. A recorded file must have the recorded bytes. */
async function file(path: string, url: string, known: LockFile | undefined): Promise<LockFile> {
  if (known && known.url !== url) {
    throw new Error(`${path} was recorded from ${known.url}, but would now come from ${url}. Delete its entry from sources.lock.json to accept that.`);
  }
  if (existsSync(path)) {
    const bytes = readFileSync(path);
    const sum = sha256(bytes);
    if (!known || known.sha256 === sum) return { url, sha256: sum, bytes: bytes.length };
  }
  const bytes = await get(url);
  const sum = sha256(bytes);
  if (known && known.sha256 !== sum) {
    throw new Error(`${url} no longer matches its recorded checksum. Check the source before accepting the change.`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return { url, sha256: sum, bytes: bytes.length };
}

/** Brings a recorded asset into `dir` from the record alone. False when it is not recorded. */
async function recorded(key: string, dir: string): Promise<LockEntry | null> {
  const had = readLock()[key];
  if (!had) return null;
  for (const [name, f] of Object.entries(had.files)) await file(join(dir, name), f.url, f);
  return had;
}

interface PhFile { url: string; include?: Record<string, { url: string }> }

async function polyHavenAuthors(id: string): Promise<string[]> {
  const info = JSON.parse(new TextDecoder().decode(await get(`https://api.polyhaven.com/info/${id}`))) as { authors?: Record<string, string> };
  return Object.keys(info.authors ?? {});
}

async function polyHavenFiles(id: string): Promise<Record<string, Record<string, Record<string, PhFile>>>> {
  return JSON.parse(new TextDecoder().decode(await get(`https://api.polyhaven.com/files/${id}`)));
}

async function recordPolyHaven(key: string, id: string, kind: 'model' | 'texture' | 'hdri', dir: string, urls: Record<string, string>): Promise<void> {
  const files: Record<string, LockFile> = {};
  for (const [name, url] of Object.entries(urls)) files[name] = await file(join(dir, name), url, undefined);
  record(key, {
    id, kind, source: 'Poly Haven', licence: 'CC0-1.0', page: `https://polyhaven.com/a/${id}`, authors: await polyHavenAuthors(id), files,
  });
}

/** A Poly Haven model as glTF with textures at `res`. Returns the path of the .gltf. */
export async function model(id: string, res: '1k' | '2k' = '1k'): Promise<string> {
  const key = `model/${id}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'models', `${id}_${res}`);
  const had = await recorded(key, dir);
  if (had) return join(dir, Object.keys(had.files).find((f) => f.endsWith('.gltf'))!);
  const gltf = (await polyHavenFiles(id)).gltf?.[res]?.gltf;
  if (!gltf) throw new Error(`Poly Haven has no ${res} glTF for ${id}`);
  const name = gltf.url.split('/').pop()!;
  const included = Object.entries(gltf.include ?? {}).map(([rel, f]) => [rel, f.url]);
  await recordPolyHaven(key, id, 'model', dir, { [name]: gltf.url, ...Object.fromEntries(included) });
  return join(dir, name);
}

/**
 * One of a Poly Haven model's own pictures by itself. Its glTF files leave out
 * the cut-out of leaves and wire, which is offered separately under a name
 * such as `Alpha` or `leaves_alpha`.
 */
export async function modelMap(id: string, map: string, res: '1k' | '2k' = '1k'): Promise<string> {
  const key = `model/${id}/${map}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'models', `${id}_${res}`);
  const name = `${id}_${map}_${res}.png`;
  if (!await recorded(key, dir)) {
    const f = (await polyHavenFiles(id))[map]?.[res]?.png;
    if (!f) throw new Error(`Poly Haven has no ${res} ${map} PNG for ${id}`);
    await recordPolyHaven(key, id, 'model', dir, { [name]: f.url });
  }
  return join(dir, name);
}

export interface TextureSet { color: string; normal: string; arm: string }

/** A Poly Haven surface: colour, OpenGL normal map, and AO/roughness/metal packed in one. */
export async function texture(id: string, res: '1k' | '2k' = '2k'): Promise<TextureSet> {
  const key = `texture/${id}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'textures', `${id}_${res}`);
  if (!await recorded(key, dir)) {
    const files = await polyHavenFiles(id);
    const urls: Record<string, string> = {};
    for (const [slot, map] of [['color', 'Diffuse'], ['normal', 'nor_gl'], ['arm', 'arm']] as const) {
      const f = files[map]?.[res]?.jpg;
      if (!f) throw new Error(`Poly Haven has no ${res} ${map} JPEG for ${id}`);
      urls[`${slot}.jpg`] = f.url;
    }
    await recordPolyHaven(key, id, 'texture', dir, urls);
  }
  return { color: join(dir, 'color.jpg'), normal: join(dir, 'normal.jpg'), arm: join(dir, 'arm.jpg') };
}

/** A Poly Haven panorama as Radiance .hdr. */
export async function hdri(id: string, res: '1k' | '2k' = '1k'): Promise<string> {
  const key = `hdri/${id}@${res}`;
  const dir = join(CACHE, 'polyhaven', 'hdris');
  const name = `${id}_${res}.hdr`;
  if (!await recorded(key, dir)) {
    const f = (await polyHavenFiles(id)).hdri?.[res]?.hdr;
    if (!f) throw new Error(`Poly Haven has no ${res} HDR for ${id}`);
    await recordPolyHaven(key, id, 'hdri', dir, { [name]: f.url });
  }
  return join(dir, name);
}

/** Files from the Rocketbox repository, by path inside it. Returns their local paths. */
export async function rocketbox(id: string, kind: 'person' | 'animation', paths: string[]): Promise<string[]> {
  const key = `${kind}/${id}`;
  const known = readLock()[key]?.files ?? {};
  const files: Record<string, LockFile> = {};
  const local: string[] = [];
  for (const p of paths) {
    const to = join(CACHE, 'rocketbox', p);
    const url = `https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/${ROCKETBOX_COMMIT}/${p.split('/').map(encodeURIComponent).join('/')}`;
    files[p] = await file(to, url, known[p]);
    local.push(to);
  }
  record(key, { id, kind, source: 'Microsoft Rocketbox', licence: 'MIT', page: 'https://github.com/microsoft/Microsoft-Rocketbox', files });
  return local;
}
