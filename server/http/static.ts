/** Serves the built client, map packs and imported map and sound files. */
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { readIndexFile } from '../maps/packs.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
};
const COMPRESS = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.txt', '.svg', '.wasm']);
const gzipAsync = promisify(gzip);

/** Sends a file, or answers 304. Returns false when there is no such file. */
export async function sendFile(
  req: IncomingMessage, res: ServerResponse, file: string, cacheControl: string,
  compressed?: Map<string, Promise<Buffer>>,
): Promise<boolean> {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;

  const ext = path.extname(file).toLowerCase();
  const tag = `${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}`;
  const etag = `W/"${tag}"`;
  res.setHeader('etag', etag);
  res.setHeader('cache-control', cacheControl);
  if (req.headers['if-none-match']?.split(',').some((t) => t.trim() === etag)) {
    res.writeHead(304).end();
    return true;
  }
  res.setHeader('content-type', TYPES[ext] ?? 'application/octet-stream');

  if (compressed && COMPRESS.has(ext)) {
    res.setHeader('vary', 'accept-encoding');
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      const key = `${file}|${tag}`;
      let body = compressed.get(key);
      if (!body) {
        body = readFile(file).then((b) => gzipAsync(b));
        body.catch(() => compressed.delete(key));
        compressed.set(key, body);
      }
      const bytes = await body;
      res.writeHead(200, { 'content-encoding': 'gzip', 'content-length': bytes.length });
      res.end(req.method === 'HEAD' ? undefined : bytes);
      return true;
    }
  }

  res.writeHead(200, { 'content-length': info.size });
  if (req.method === 'HEAD') res.end();
  // A player leaving halfway through a download is not an error.
  else await pipeline(createReadStream(file), res).catch(() => res.destroy());
  return true;
}

/** The file a request path names inside `root`, or null when it is not a name in there. */
function fileIn(root: string, pathname: string): { name: string; file: string } | null {
  let name: string;
  try {
    name = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (name.includes('\0')) return null;
  const file = path.join(root, name === '/' ? 'index.html' : name);
  return file.startsWith(root + path.sep) ? { name, file } : null;
}

const FOR_GOOD = 'public, max-age=31536000, immutable';

/**
 * Serves `/packs/`. An address with the file's hash (`?v=`) never changes its
 * content, so it is cached for good; one with an old hash is not found, and
 * the client reads the index again. Without a hash the browser asks each time.
 */
export function createPacks(dir: string) {
  const root = path.resolve(dir);
  return async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> => {
    const found = fileIn(root, url.pathname.slice('/packs'.length));
    if (!found) return false;
    const version = url.searchParams.get('v');
    if (version !== null) {
      const index = await readIndexFile(root).catch(() => null);
      if (index?.files[found.name.slice(1)]?.hash !== version) return false;
    }
    return sendFile(req, res, found.file, version === null ? 'no-cache' : FOR_GOOD);
  };
}

export function createStatic(dir: string) {
  const root = path.resolve(dir);
  const compressed = new Map<string, Promise<Buffer>>();

  return async (req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> => {
    const found = fileIn(root, pathname);
    if (!found) return false;
    // Vite puts a content hash in the names of everything under /assets/.
    return sendFile(req, res, found.file, found.name.startsWith('/assets/') ? FOR_GOOD : 'no-cache', compressed);
  };
}
