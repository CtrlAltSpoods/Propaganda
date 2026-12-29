/** Starts the game server. Settings are described in .env.example. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBanBook } from './admin/bans.ts';
import { openSettings } from './admin/settings.ts';
import { createHub } from './game/hub.ts';
import { createApp } from './http/app.ts';
import { ConfigError, readConfig, resolveSessionSecret } from './http/config.ts';
import { createLogger } from './http/log.ts';
import { openLevelBook } from './levels/book.ts';
import { createMapStore } from './maps/store.ts';

const EXIT_LIMIT_MS = 4500;
const root = fileURLToPath(new URL('..', import.meta.url));
const log = createLogger();

async function main(): Promise<void> {
  try {
    // Variables that are already set win over the file.
    process.loadEnvFile(path.join(root, '.env'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  const config = readConfig(process.env, log);
  const sessionSecret = await resolveSessionSecret(config);
  const packsDir = path.join(root, 'packs');
  const maps = await createMapStore({ dir: path.join(config.dataDir, 'maps'), log, packsDir });
  const levels = await openLevelBook({ file: path.join(config.dataDir, 'levels.json'), log });
  const bans = await createBanBook({ file: path.join(config.dataDir, 'bans.json'), log, admins: config.admins });
  const settings = await openSettings({ file: path.join(config.dataDir, 'settings.json'), log, discord: config.discord !== null });
  const hub = createHub({ maps, log, bans, levels, guestsAllowed: settings.guestsAllowed });
  const app = await createApp({ config, sessionSecret, maps, hub, bans, levels, settings, log, clientDir: path.join(root, 'dist'), packsDir });

  const stop = (signal: string) => {
    log.info(`${signal}: closing`);
    setTimeout(() => process.exit(0), EXIT_LIMIT_MS).unref();
    app.close().then(() => process.exit(0), (err: unknown) => {
      log.error('Could not close cleanly', { error: String(err) });
      process.exit(1);
    });
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);

  const port = await app.listen(config.port);
  log.info(`Propergander is running on port ${port}`, { publicUrl: config.publicUrl, discord: config.discord !== null, admins: config.admins.size, guests: settings.guestsAllowed() });
}

main().catch((err: unknown) => {
  log.error(err instanceof ConfigError ? err.message : `Could not start: ${String((err as Error)?.stack ?? err)}`);
  process.exit(1);
});
