import type { Logger } from '../contracts.ts';

/** One line per event, for `docker logs`. Never pass secrets, cookies or query strings. */
export function createLogger(): Logger {
  const write = (level: 'info' | 'warn' | 'error') => (msg: string, extra?: Record<string, unknown>) =>
    console[level](`${new Date().toISOString()} ${level.toUpperCase()} ${msg}${extra ? ` ${JSON.stringify(extra)}` : ''}`);
  return { info: write('info'), warn: write('warn'), error: write('error') };
}
