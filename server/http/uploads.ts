/**
 * Map uploads. Each body goes straight to disk, and files are then read into
 * memory and imported strictly one at a time, because each can be MAX_GLB_BYTES.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { MAX_GLB_BYTES } from '../../shared/constants.ts';
import { MapImportError } from '../../shared/maps/glb.ts';
import type { MapSummary } from '../../shared/types.ts';
import type { MapStore } from '../contracts.ts';
import { HttpError } from './http.ts';

/** Uploading, waiting or importing. Bounds the disk space uploads can take. */
const MAX_PENDING = 6;
const STALL_MS = 60_000;

export type ImportResult = { summary: MapSummary; warnings: string[] };

export interface Uploads {
  /** Resolves to null when the player left before the import began. */
  receive(req: IncomingMessage, res: ServerResponse, name: string, ownerId: string): Promise<ImportResult | null>;
  /** Drops waiting imports and resolves when the running one ends. */
  close(): Promise<void>;
}

export async function createUploads(opts: { dir: string; maps: MapStore; maxBytes?: number }): Promise<Uploads> {
  const { dir, maps, maxBytes = MAX_GLB_BYTES } = opts;
  const tooLarge = () => new HttpError(413, `That map is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
  // Anything here was left by a crash.
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const owners = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();
  let closed = false;

  async function save(req: IncomingMessage, file: string): Promise<void> {
    const out = await open(file, 'wx');
    req.setTimeout(STALL_MS, () => req.destroy());
    try {
      let size = 0;
      let checked = false;
      let head = Buffer.alloc(0);
      // Keeps the request open on early exit, so the error can still be sent.
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        const bytes = chunk as Buffer;
        size += bytes.length;
        if (size > maxBytes) throw tooLarge();
        if (!checked) {
          head = Buffer.concat([head, bytes.subarray(0, 4)]);
          if (head.length >= 4) {
            if (!['glTF', 'VBSP'].includes(head.toString('latin1', 0, 4))) break;
            checked = true;
          }
        }
        await out.appendFile(bytes);
      }
      if (!checked) throw new HttpError(400, 'That is not a GLB or Source engine BSP file. Export the map as glTF Binary (.glb).');
    } finally {
      req.setTimeout(0);
      await out.close();
    }
  }

  return {
    async receive(req, res, name, ownerId) {
      if (Number(req.headers['content-length'] ?? 0) > maxBytes) throw tooLarge();
      if (owners.has(ownerId)) throw new HttpError(429, 'Your last map is still being imported. Try again when it is done.');
      if (closed || owners.size >= MAX_PENDING) throw new HttpError(503, 'Too many maps are being imported. Try again in a few minutes.');

      owners.add(ownerId);
      const file = path.join(dir, `${randomUUID()}.part`);
      try {
        await save(req, file);
        const turn = queue.then(async () => {
          if (closed || res.destroyed) return null;
          return maps.importGlb(await readFile(file), name, ownerId);
        });
        queue = turn.catch(() => {});
        return await turn;
      } catch (err) {
        if (err instanceof MapImportError) throw new HttpError(422, err.message);
        throw err;
      } finally {
        owners.delete(ownerId);
        await rm(file, { force: true }).catch(() => {});
      }
    },
    async close() {
      closed = true;
      await queue;
    },
  };
}
