/** Discord sign-in: OAuth2 authorization code grant with state and PKCE, `identify` scope only. */
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_NAME } from '../../shared/constants.ts';
import type { Identity } from '../../shared/types.ts';
import type { Config } from '../http/config.ts';
import { readCookie, redirect, setCookie } from '../http/http.ts';
import { cleanName } from './name.ts';
import type { Signer } from './session.ts';

const AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const API = 'https://discord.com/api/v10';
const CALLBACK = '/api/auth/discord/callback';
const ATTEMPT_SECONDS = 600;
const TIMEOUT_MS = 10_000;

interface Attempt { state: string; verifier: string; room: string | null }

export interface DiscordAuth {
  start(req: IncomingMessage, res: ServerResponse, query: URLSearchParams): void;
  /** Checks the callback and returns the player and the room they were invited to. Throws on any problem. */
  finish(req: IncomingMessage, res: ServerResponse, query: URLSearchParams): Promise<{ identity: Identity; room: string | null }>;
}

export function createDiscordAuth(
  config: Config & { discord: NonNullable<Config['discord']> }, signer: Signer, fetcher: typeof fetch = fetch,
): DiscordAuth {
  const { clientId, clientSecret } = config.discord;
  const redirectUri = config.publicUrl + CALLBACK;
  const publicHost = new URL(config.publicUrl).host;
  const secure = config.secureCookies;
  const cookie = secure ? '__Host-propergander-discord' : 'propergander-discord';
  const headers = { 'user-agent': `DiscordBot (${config.publicUrl}, 1.0)`, accept: 'application/json' };

  async function call(url: string, init: RequestInit): Promise<Record<string, unknown>> {
    const response = await fetcher(url, {
      ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Discord answered ${response.status} to ${new URL(url).pathname}`);
    }
    return (await response.json()) as Record<string, unknown>;
  }

  return {
    start(req, res, query) {
      const code = query.get('room');
      const room = code && /^[A-Za-z0-9-]{1,16}$/.test(code) ? code : null;
      // Discord returns players to PUBLIC_URL, so the cookie must be set there.
      // `moved` prevents a loop when a proxy does not pass on the Host header.
      if (req.headers.host !== publicHost && !query.has('moved')) {
        redirect(res, `${config.publicUrl}/api/auth/discord?moved=1${room ? `&room=${room}` : ''}`);
        return;
      }
      const attempt: Attempt = {
        state: randomBytes(24).toString('base64url'), verifier: randomBytes(48).toString('base64url'), room,
      };
      setCookie(res, cookie, signer.sign('discord', attempt, ATTEMPT_SECONDS), { maxAgeSeconds: ATTEMPT_SECONDS, secure });
      redirect(res, `${AUTHORIZE_URL}?${new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        scope: 'identify',
        redirect_uri: redirectUri,
        state: attempt.state,
        code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
        code_challenge_method: 'S256',
      })}`);
    },

    async finish(req, res, query) {
      const attempt = signer.verify<Attempt>('discord', readCookie(req, cookie));
      setCookie(res, cookie, '', { maxAgeSeconds: 0, secure });
      if (!attempt || query.get('state') !== attempt.state) throw new Error('the sign-in attempt expired or was not started here');
      const code = query.get('code');
      if (!code) throw new Error('the player cancelled, or Discord refused');

      const token = await call(`${API}/oauth2/token`, {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` },
        body: new URLSearchParams({
          grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: attempt.verifier,
        }),
      });
      // Used once here and never stored.
      const user = await call(`${API}/users/@me`, { headers: { authorization: `Bearer ${String(token.access_token)}` } });

      const id = String(user.id);
      if (!/^\d{1,20}$/.test(id)) throw new Error('Discord sent no user id');
      const hash = typeof user.avatar === 'string' && /^\w+$/.test(user.avatar) ? user.avatar : null;
      return {
        room: attempt.room,
        identity: {
          id: `d_${id}`,
          name: cleanName(user.global_name, MAX_NAME) || cleanName(user.username, MAX_NAME) || 'Comrade',
          avatarUrl: hash && `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=128`,
          kind: 'discord',
        },
      };
    },
  };
}
