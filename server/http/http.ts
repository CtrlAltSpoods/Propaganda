/** Small helpers for requests and responses. */
import type { IncomingMessage, ServerResponse } from 'node:http';

/** An error whose message is shown to the player. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
  });
  res.end(text);
}

export function redirect(res: ServerResponse, location: string): void {
  res.writeHead(302, { location, 'cache-control': 'no-store' });
  res.end();
}

/** The whole body, for uploads small enough to hold in memory. */
export async function readBody(req: IncomingMessage, maxBytes: number, tooLarge = 'That request is too large.'): Promise<Buffer> {
  if (Number(req.headers['content-length'] ?? 0) > maxBytes) throw new HttpError(413, tooLarge);
  const chunks: Buffer[] = [];
  let size = 0;
  // Keeps the request open on early exit, so the error can still be sent.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) throw new HttpError(413, tooLarge);
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req: IncomingMessage, maxBytes = 4096): Promise<unknown> {
  const body = await readBody(req, maxBytes);
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'That request could not be read.');
  }
}

export function readCookie(req: IncomingMessage, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/** Adds a cookie that scripts cannot read. A max age of 0 deletes it. */
export function setCookie(
  res: ServerResponse, name: string, value: string, opts: { maxAgeSeconds: number; secure: boolean },
): void {
  res.appendHeader('set-cookie',
    `${name}=${value}; Path=/; Max-Age=${opts.maxAgeSeconds}; HttpOnly; SameSite=Lax${opts.secure ? '; Secure' : ''}`);
}

/**
 * The player's address. Behind the host's own proxy it is the last entry of
 * X-Forwarded-For; earlier entries come from the player and can be made up.
 */
export function clientAddress(req: IncomingMessage, trustProxy: boolean): string {
  const header = trustProxy ? req.headers['x-forwarded-for'] : undefined;
  const last = (Array.isArray(header) ? header.join(',') : header)?.split(',').at(-1)?.trim();
  return last || req.socket.remoteAddress || 'unknown';
}

/** Blocks other websites from acting with a player's cookie. Tools that send no Origin are fine. */
export function isSameOrigin(req: IncomingMessage, publicUrl: string): boolean {
  const origin = req.headers.origin;
  if (origin === undefined || origin === publicUrl) return true;
  return URL.canParse(origin) && new URL(origin).host === req.headers.host;
}

/** Allows `max` calls per key in each window. */
export function createLimiter(max: number, windowMs: number): (key: string) => boolean {
  let counts = new Map<string, number>();
  let resetAt = 0;
  return (key) => {
    const now = Date.now();
    if (now >= resetAt) {
      counts = new Map();
      resetAt = now + windowMs;
    }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n <= max;
  };
}
