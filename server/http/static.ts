/** Serves the built client and imported map files. */
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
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

export function createStatic(dir: string) {
  const root = path.resolve(dir);
  const compressed = new Map<string, Promise<Buffer>>();

  return async (req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> => {
    let name: string;
    try {
      name = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (name.includes('\0')) return false;
    const file = path.join(root, name === '/' ? 'index.html' : name);
    if (!file.startsWith(root + path.sep)) return false;
    // Vite puts a content hash in the names of everything under /assets/.
    const cache = name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    return sendFile(req, res, file, cache, compressed);
  };
}
