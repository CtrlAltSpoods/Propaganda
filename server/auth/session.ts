/**
 * Sessions live in a signed cookie, so they survive restarts without a
 * database. Ended sessions are remembered in memory only.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Identity } from '../../shared/types.ts';
import { readCookie, setCookie } from '../http/http.ts';

const SESSION_SECONDS = 180 * 24 * 3600;
const RENEW_AFTER_MS = 24 * 3600 * 1000;
const MAX_ENDED = 10_000;
const DEVICE = /^[\w-]{22}$/;

/** Signs small values. `purpose` stops a token made for one use from working in another. */
export function createSigner(secret: string) {
  const mac = (purpose: string, body: string) => createHmac('sha256', secret).update(`${purpose}\n${body}`).digest();
  return {
    sign(purpose: string, value: unknown, maxAgeSeconds: number): string {
      const body = Buffer.from(JSON.stringify({ value, exp: Date.now() + maxAgeSeconds * 1000 })).toString('base64url');
      return `${body}.${mac(purpose, body).toString('base64url')}`;
    },
    verify<T>(purpose: string, token: string | null): T | null {
      const [body, sig, extra] = token?.split('.') ?? [];
      if (!body || !sig || extra !== undefined) return null;
      const given = Buffer.from(sig, 'base64url');
      const wanted = mac(purpose, body);
      if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
      const { value, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { value: T; exp: number };
      return exp > Date.now() ? value : null;
    },
  };
}
export type Signer = ReturnType<typeof createSigner>;

export interface Session {
  /** Random; identifies this sign-in, not the player. */
  sid: string;
  identity: Identity;
  issued: number;
}

export function createSessions(signer: Signer, secure: boolean) {
  // Browsers only accept __Host- cookies that are Secure and tied to this exact host.
  const cookie = secure ? '__Host-propergander' : 'propergander';
  const deviceCookie = `${cookie}-device`;
  const ended = new Set<string>();

  const write = (res: ServerResponse, session: Session) =>
    setCookie(res, cookie, signer.sign('session', session, SESSION_SECONDS), { maxAgeSeconds: SESSION_SECONDS, secure });

  return {
    read(req: IncomingMessage): Session | null {
      const session = signer.verify<Session>('session', readCookie(req, cookie));
      return session && !ended.has(session.sid) ? session : null;
    },
    /**
     * A random mark on the browser. It outlives signing out, so that a player
     * banned from a room cannot walk back in under a new guest name.
     */
    device(req: IncomingMessage): string | null {
      const value = readCookie(req, deviceCookie);
      return value && DEVICE.test(value) ? value : null;
    },
    markDevice(req: IncomingMessage, res: ServerResponse): void {
      if (this.device(req)) return;
      setCookie(res, deviceCookie, randomBytes(16).toString('base64url'), { maxAgeSeconds: SESSION_SECONDS, secure });
    },
    start(res: ServerResponse, identity: Identity): void {
      write(res, { sid: randomBytes(16).toString('base64url'), identity, issued: Date.now() });
    },
    /** Extends the session of a player who keeps coming back. */
    renew(res: ServerResponse, session: Session): void {
      if (Date.now() - session.issued > RENEW_AFTER_MS) write(res, { ...session, issued: Date.now() });
    },
    end(res: ServerResponse, session: Session | null): void {
      if (session) {
        ended.add(session.sid);
        if (ended.size > MAX_ENDED) ended.delete(ended.values().next().value!);
      }
      setCookie(res, cookie, '', { maxAgeSeconds: 0, secure });
    },
  };
}
