/** Reads the settings listed in docs/ARCHITECTURE.md. */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from '../contracts.ts';

export interface Config {
  port: number;
  dataDir: string;
  /** Origin only, with no trailing slash. */
  publicUrl: string;
  secureCookies: boolean;
  trustProxy: boolean;
  discord: { clientId: string; clientSecret: string } | null;
  /** Player ids (`d_<Discord user ID>`) of those who may use the admin menu. Empty: nobody. */
  admins: ReadonlySet<string>;
  /** Null until resolveSessionSecret has supplied one. */
  sessionSecret: string | null;
}

/** A setting the person hosting the game has to correct. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function readConfig(env: Record<string, string | undefined>, log: Logger): Config {
  // Docker and Unraid pass blank fields as empty strings.
  const get = (key: string) => env[key]?.trim() || null;

  const portText = get('PORT') ?? '3000';
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port > 65535) throw new ConfigError(`PORT must be a number from 0 to 65535, not "${portText}"`);

  const publicText = get('PUBLIC_URL') ?? `http://localhost:${port}`;
  const url = URL.canParse(publicText) ? new URL(publicText) : null;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new ConfigError(`PUBLIC_URL must be a full address such as https://propergander.example.com, not "${publicText}"`);
  }
  if (url.pathname !== '/' || url.search) log.warn(`PUBLIC_URL: only ${url.origin} is used; the game cannot run under a path`);

  const clientId = get('DISCORD_CLIENT_ID');
  const clientSecret = get('DISCORD_CLIENT_SECRET');
  if (!clientId !== !clientSecret) {
    log.warn('Discord sign-in is off: set both DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, or neither');
  }

  const admins = new Set<string>();
  for (const id of (get('ADMIN_DISCORD_ID') ?? '').split(/[\s,;]+/)) {
    if (!id) continue;
    if (/^\d{15,20}$/.test(id)) admins.add(`d_${id}`);
    else log.warn('ADMIN_DISCORD_ID: skipped an entry that is not a Discord user ID, which is a number of 17 to 20 digits and not a name', { entry: id });
  }
  if (admins.size && !(clientId && clientSecret)) log.warn('ADMIN_DISCORD_ID has no effect while Discord sign-in is off');

  return {
    port,
    dataDir: path.resolve(get('DATA_DIR') ?? './data'),
    publicUrl: url.origin,
    secureCookies: url.protocol === 'https:',
    trustProxy: /^(1|true|yes|on)$/i.test(get('TRUST_PROXY') ?? ''),
    discord: clientId && clientSecret ? { clientId, clientSecret } : null,
    admins,
    sessionSecret: get('SESSION_SECRET'),
  };
}

/** The configured secret, or a random one kept in the data folder so restarts do not sign players out. */
export async function resolveSessionSecret(config: Config): Promise<string> {
  if (config.sessionSecret) return config.sessionSecret;
  const file = path.join(config.dataDir, 'session-secret');
  const saved = await readFile(file, 'utf8').then((s) => s.trim(), (err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return '';
    throw err;
  });
  if (saved.length >= 32) return saved;
  const secret = randomBytes(32).toString('base64url');
  await mkdir(config.dataDir, { recursive: true });
  await writeFile(file, `${secret}\n`, { mode: 0o600 });
  return secret;
}
