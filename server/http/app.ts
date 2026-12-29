/** The web server: client files, the HTTP API and the /ws upgrade. Routes are listed in docs/ARCHITECTURE.md. */
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_NAME } from '../../shared/constants.ts';
import { readChoices } from '../../shared/maps/glb-assets.ts';
import { MapImportError } from '../../shared/maps/glb.ts';
import type { ServerMsg } from '../../shared/protocol.ts';
import { isSoundId, MAX_TAUNT_NAME, maxBytes, sizeProblem } from '../../shared/sounds.ts';
import type { Identity } from '../../shared/types.ts';
import { isAdmin } from '../auth/admin.ts';
import { createDiscordAuth } from '../auth/discord.ts';
import { cleanName } from '../auth/name.ts';
import { createSessions, createSigner, type Session } from '../auth/session.ts';
import type { BanBook, Hub, LevelBook, Logger, MapStore, SettingsBook } from '../contracts.ts';
import { GUESTS_OFF } from '../game/hub.ts';
import { SoundError } from '../sounds/probe.ts';
import { createSoundStore } from '../sounds/store.ts';
import type { Config } from './config.ts';
import { clientAddress, createLimiter, HttpError, isSameOrigin, readBody, readJson, redirect, sendJson } from './http.ts';
import { createPacks, createStatic, sendFile } from './static.ts';
import { createUploads } from './uploads.ts';

const MAX_MAP_NAME = 40;
const MAX_SOUND_NAME = 80;
const UPLOAD_STALL_MS = 60_000;
const MAX_WS_MESSAGE = 64 * 1024;
const MAX_CHOICES_BYTES = 32 * 1024;
const PING_MS = 25_000;
/** How long a refused upload may keep sending, so that the player still receives the reason. */
const DRAIN_MS = 30_000;
const CLOSE_GRACE_MS = 1000;
const CLOSE_LIMIT_MS = 3000;

export interface AppOptions {
  config: Config;
  sessionSecret: string;
  maps: MapStore;
  hub: Hub;
  /** Saved before closing. */
  levels?: LevelBook;
  bans: BanBook;
  settings: SettingsBook;
  log: Logger;
  /** Folder of the built client. */
  clientDir: string;
  /** Folder of the baked map packs. */
  packsDir?: string;
  /** For tests. */
  fetch?: typeof fetch;
  maxUploadBytes?: number;
}

export interface App {
  listen(port: number): Promise<number>;
  /** Closes rooms and connections; takes about three seconds at most. */
  close(): Promise<void>;
}

export async function createApp(opts: AppOptions): Promise<App> {
  const { config, maps, hub, bans, settings, log } = opts;
  const signer = createSigner(opts.sessionSecret);
  const sessions = createSessions(signer, config.secureCookies);
  const discord = config.discord ? createDiscordAuth({ ...config, discord: config.discord }, signer, opts.fetch) : null;
  const uploads = await createUploads({ dir: path.join(config.dataDir, 'uploads'), maps, maxBytes: opts.maxUploadBytes });
  const sounds = await createSoundStore({ dir: path.join(config.dataDir, 'sounds'), log });
  const serveClient = createStatic(opts.clientDir);
  const servePacks = opts.packsDir ? createPacks(opts.packsDir) : null;

  // Generous, because a household or a proxy can share one address.
  const signInLimit = createLimiter(60, 60_000);
  const uploadLimit = createLimiter(30, 600_000);
  const editLimit = createLimiter(60, 600_000);
  const soundLimit = createLimiter(200, 600_000);
  const socketLimit = createLimiter(240, 60_000);

  const sockets = new Map<WebSocket, { sid: string; alive: boolean }>();
  let closing = false;

  const limit = (allowed: (key: string) => boolean, req: IncomingMessage) => {
    if (!allowed(clientAddress(req, config.trustProxy))) throw new HttpError(429, 'Too many requests. Wait a minute and try again.');
  };
  /**
   * Who is asking. While the admin has guests turned off, a guest counts only
   * as long as they have a place in a room. Their cookie is left alone, so they
   * are the same player again if guests are let back in.
   */
  const signedIn = (req: IncomingMessage): Session | null => {
    const session = sessions.read(req);
    if (session?.identity.kind === 'guest' && !settings.guestsAllowed() && !hub.inRoom(session.identity.id)) return null;
    return session;
  };
  const mapId = (text: string) => {
    try {
      return decodeURIComponent(text);
    } catch {
      throw new HttpError(404, 'That map does not exist.');
    }
  };

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const method = req.method === 'HEAD' ? 'GET' : req.method ?? '';
    if (method !== 'GET' && !isSameOrigin(req, config.publicUrl)) {
      throw new HttpError(403, 'That request came from another website.');
    }

    // The one check for everything under /api/admin/, on every request. Routes there need none of their own.
    if (url.pathname.startsWith('/api/admin/')) {
      const session = signedIn(req);
      if (!session) throw new HttpError(401, 'Sign in first.');
      if (!isAdmin(session.identity, config.admins)) throw new HttpError(403, 'Only the admin can do that.');
    }

    const adminSound = /^\/api\/admin\/sounds\/(\w+)$/.exec(url.pathname);
    if (adminSound && (method === 'PUT' || method === 'DELETE')) {
      const id = adminSound[1]!;
      if (!isSoundId(id)) throw new HttpError(404, 'There is no such sound.');
      if (method === 'DELETE') await sounds.reset(id);
      else {
        limit(soundLimit, req);
        req.setTimeout(UPLOAD_STALL_MS, () => req.destroy());
        const bytes = await readBody(req, maxBytes(id), sizeProblem(id, Infinity)!).finally(() => req.setTimeout(0));
        try {
          await sounds.save(id, bytes, cleanName(url.searchParams.get('name'), MAX_SOUND_NAME) || 'Untitled');
        } catch (err) {
          if (err instanceof SoundError) throw new HttpError(422, err.message);
          throw err;
        }
      }
      return sendJson(res, 200, sounds.list());
    }

    const soundName = /^\/api\/admin\/sounds\/(\w+)\/name$/.exec(url.pathname);
    if (soundName && method === 'PUT') {
      const id = soundName[1]!;
      if (!isSoundId(id)) throw new HttpError(404, 'There is no such sound.');
      limit(soundLimit, req);
      const body = await readJson(req) as { name?: unknown } | null;
      if (typeof body?.name !== 'string') throw new HttpError(400, 'That name could not be read.');
      const name = cleanName(body.name, Infinity);
      if (name.length > MAX_TAUNT_NAME) throw new HttpError(422, `A taunt's name can be at most ${MAX_TAUNT_NAME} characters.`);
      try {
        await sounds.label(id, name);
      } catch (err) {
        if (err instanceof SoundError) throw new HttpError(422, err.message);
        throw err;
      }
      return sendJson(res, 200, sounds.list());
    }

    const soundFile = /^\/api\/sounds\/([\w.-]+)$/.exec(url.pathname);
    if (soundFile && method === 'GET') {
      const file = sounds.filePath(soundFile[1]!);
      if (file && await sendFile(req, res, file, 'public, max-age=31536000, immutable')) return;
      throw new HttpError(404, 'That sound does not exist.');
    }

    // POST .../lift and .../extend, or DELETE. Each answers with the list as it is afterwards.
    const banItem = /^\/api\/admin\/bans\/([\w-]{1,32})(?:\/(lift|extend))?$/.exec(url.pathname);
    if (banItem && method === (banItem[2] ? 'POST' : 'DELETE')) {
      const id = banItem[1]!;
      const done = banItem[2] === 'lift' ? bans.lift(id) : banItem[2] === 'extend' ? bans.extend(id) : bans.forget(id);
      if (done === 'missing') throw new HttpError(404, 'That ban is no longer on file.');
      if (done === 'admin') throw new HttpError(409, 'An admin cannot be banned from the server.');
      if (done === 'current') throw new HttpError(409, 'Lift that ban before removing it.');
      if (done === 'done' && banItem[2] === 'extend') throw new HttpError(409, 'That player is already banned from the whole server.');
      if (!await bans.flush()) throw new HttpError(500, 'That works for now, but the server could not save it. Check its data folder.');
      return sendJson(res, 200, bans.list());
    }
    const mapFile = /^\/api\/maps\/([^/]+)\/file\.glb$/.exec(url.pathname);
    if (mapFile && method === 'GET') {
      const file = maps.glbPath(mapId(mapFile[1]!));
      if (file && await sendFile(req, res, file, 'private, max-age=31536000, immutable')) return;
      throw new HttpError(404, 'That map does not exist.');
    }

    const mapProps = /^\/api\/maps\/([^/]+)\/props$/.exec(url.pathname);
    if (mapProps && (method === 'GET' || method === 'PUT')) {
      const id = mapId(mapProps[1]!);
      if (method === 'GET') {
        if (!maps.has(id)) throw new HttpError(404, 'That map does not exist.');
        return sendJson(res, 200, maps.propChoices(id) ?? { on: [], off: [] });
      }
      const session = signedIn(req);
      if (!session) throw new HttpError(401, 'Sign in first.');
      limit(editLimit, req);
      if (!maps.has(id)) throw new HttpError(404, 'That map does not exist.');
      const choices = readChoices(await readJson(req, MAX_CHOICES_BYTES));
      if (!choices) throw new HttpError(400, 'Those choices could not be read.');
      try {
        const saved = await maps.setPropChoices(id, choices, session.identity.id);
        if (!saved) throw new HttpError(403, 'Only the player who imported a map can change its props.');
        return sendJson(res, 200, saved);
      } catch (err) {
        if (err instanceof MapImportError) throw new HttpError(422, err.message);
        throw err;
      }
    }

    const mapItem = /^\/api\/maps\/([^/]+)$/.exec(url.pathname);
    if (mapItem && method === 'DELETE') {
      const session = signedIn(req);
      if (!session) throw new HttpError(401, 'Sign in first.');
      const id = mapId(mapItem[1]!);
      if (!maps.has(id)) throw new HttpError(404, 'That map does not exist.');
      if (!await maps.remove(id, session.identity.id)) throw new HttpError(403, 'Only the player who imported a map can delete it.');
      return sendJson(res, 200, { ok: true });
    }

    switch (`${method} ${url.pathname}`) {
      case 'GET /api/health':
        if (closing) throw new HttpError(503, 'The server is shutting down.');
        return sendJson(res, 200, { ok: true });

      case 'GET /api/me': {
        const session = signedIn(req);
        if (session) sessions.renew(res, session);
        sessions.markDevice(req, res);
        return sendJson(res, 200, {
          identity: session?.identity ?? null, discordEnabled: discord !== null,
          // Only decides whether the page offers the menu. Every admin request is checked again.
          ...(isAdmin(session?.identity, config.admins) && { admin: true }),
          ...(!settings.guestsAllowed() && { guestsOff: true }),
        });
      }

      case 'POST /api/guest': {
        limit(signInLimit, req);
        if (!settings.guestsAllowed()) throw new HttpError(403, GUESTS_OFF);
        const body = await readJson(req);
        const name = cleanName((body as { name?: unknown } | null)?.name, MAX_NAME);
        if (!name) throw new HttpError(400, 'Enter a name first.');
        // A guest who changes name stays the same player, and keeps their maps.
        const current = sessions.read(req)?.identity;
        const id = current?.kind === 'guest' ? current.id : `g_${randomBytes(12).toString('base64url')}`;
        const identity: Identity = { id, name, avatarUrl: null, kind: 'guest' };
        sessions.start(res, identity);
        return sendJson(res, 200, { identity });
      }

      case 'GET /api/auth/discord':
        limit(signInLimit, req);
        if (!discord) return redirect(res, '/?error=discord');
        return discord.start(req, res, url.searchParams);

      case 'GET /api/auth/discord/callback': {
        limit(signInLimit, req);
        if (!discord) return redirect(res, '/?error=discord');
        try {
          const { identity, room } = await discord.finish(req, res, url.searchParams);
          sessions.start(res, identity);
          return redirect(res, room ? `/?room=${room}` : '/');
        } catch (err) {
          log.warn('Discord sign-in failed', { reason: (err as Error).message });
          return redirect(res, '/?error=discord');
        }
      }

      case 'POST /api/logout': {
        const session = sessions.read(req);
        sessions.end(res, session);
        for (const [ws, info] of sockets) if (info.sid === session?.sid) ws.close(1000, 'Signed out');
        return sendJson(res, 200, { ok: true });
      }

      case 'GET /api/sounds':
        return sendJson(res, 200, sounds.list());

      case 'GET /api/admin/settings':
        return sendJson(res, 200, settings.get());

      case 'PUT /api/admin/settings': {
        const body = await readJson(req) as { guests?: unknown } | null;
        if (typeof body?.guests !== 'boolean') throw new HttpError(400, 'Those settings could not be read.');
        if (!body.guests && !discord) throw new HttpError(409, 'Set up Discord sign-in first, or nobody could play.');
        if (!await settings.change({ guests: body.guests })) throw new HttpError(500, 'The server could not save that, so nothing changed. Check its data folder.');
        return sendJson(res, 200, settings.get());
      }

      case 'GET /api/admin/bans':
        return sendJson(res, 200, bans.list());

      case 'GET /api/rooms':
        return sendJson(res, 200, hub.publicRooms());

      case 'GET /api/maps':
        return sendJson(res, 200, maps.list());

      case 'POST /api/maps': {
        const session = signedIn(req);
        if (!session) throw new HttpError(401, 'Sign in before importing a map.');
        if (bans.onServer(session.identity.id, sessions.device(req))) throw new HttpError(403, 'The admin banned you from this server.');
        limit(uploadLimit, req);
        const name = cleanName(url.searchParams.get('name'), MAX_MAP_NAME) || 'Untitled map';
        const result = await uploads.receive(req, res, name, session.identity.id);
        if (result) sendJson(res, 200, result);
        else res.destroy();
        return;
      }
    }
    throw new HttpError(404, 'There is nothing at that address.');
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader('content-security-policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    if (!URL.canParse(req.url ?? '', 'http://game')) throw new HttpError(400, 'That address is not valid.');
    const url = new URL(req.url!, 'http://game');
    if (url.pathname.startsWith('/api/')) return api(req, res, url);

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'That is not possible here.');
    if (servePacks && url.pathname.startsWith('/packs/')) {
      if (await servePacks(req, res, url)) return;
      throw new HttpError(404, 'There is nothing at that address.');
    }
    if (await serveClient(req, res, url.pathname)) return;
    if (url.pathname === '/') throw new HttpError(503, 'The game has not been built yet. Run "npm start".');
    throw new HttpError(404, 'There is nothing at that address.');
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      // The player left, for example during an upload.
      if (res.destroyed || req.destroyed && !req.complete) return void res.destroy();
      if (!(err instanceof HttpError)) {
        log.error('Request failed', { method: req.method, path: req.url?.split('?')[0], error: String((err as Error)?.stack ?? err) });
      }
      if (res.headersSent) return void res.destroy();
      if (!req.complete) {
        req.resume();
        setTimeout(() => { if (!req.complete) req.destroy(); }, DRAIN_MS).unref();
      }
      if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
      else sendJson(res, 500, { error: 'Something went wrong on the server. Try again.' });
    });
  });
  // Large maps on slow connections need longer than Node's five minutes. Stalled uploads end sooner.
  server.requestTimeout = 60 * 60_000;

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_MESSAGE });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    if (closing) return refuse('503 Service Unavailable');
    if (req.url?.split('?')[0] !== '/ws') return refuse('404 Not Found');
    if (!isSameOrigin(req, config.publicUrl)) return refuse('403 Forbidden');
    if (!socketLimit(clientAddress(req, config.trustProxy))) return refuse('429 Too Many Requests');

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => ws.terminate());
      const session = signedIn(req);
      if (!session) {
        // Browsers hide the status of a refused upgrade, so say it over the socket.
        ws.send(JSON.stringify({ t: 'error', code: 'not_signed_in', message: sessions.read(req) ? GUESTS_OFF : 'Sign in first.' } satisfies ServerMsg));
        ws.close(4401, 'Not signed in');
        return;
      }
      const info = { sid: session.sid, alive: true };
      sockets.set(ws, info);
      ws.on('pong', () => { info.alive = true; });
      ws.on('close', () => sockets.delete(ws));
      hub.attach(ws, session.identity, sessions.device(req));
    });
  });

  // Finds dead connections, and stops proxies from closing quiet ones.
  const pinger = setInterval(() => {
    for (const [ws, info] of sockets) {
      if (!info.alive) ws.terminate();
      else {
        info.alive = false;
        ws.ping();
      }
    }
  }, PING_MS);
  pinger.unref();

  return {
    listen: (port) => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, () => {
        server.off('error', reject);
        resolve((server.address() as AddressInfo).port);
      });
    }),
    async close() {
      if (closing) return;
      closing = true;
      clearInterval(pinger);
      hub.close();
      for (const ws of wss.clients) ws.close(1001, 'Server closing');
      const stopped = new Promise<void>((resolve) => { server.close(() => resolve()); });
      const drop = setTimeout(() => {
        for (const ws of wss.clients) ws.terminate();
        server.closeAllConnections();
      }, CLOSE_GRACE_MS);
      let giveUp: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.all([stopped, uploads.close(), bans.flush(), opts.levels?.flush()]),
        new Promise((resolve) => { giveUp = setTimeout(resolve, CLOSE_LIMIT_MS); }),
      ]);
      clearTimeout(drop);
      clearTimeout(giveUp);
    },
  };
}
