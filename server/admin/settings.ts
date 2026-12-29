/** What the admin set for the whole server, kept in one file in the data folder. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ServerSettings } from '../../shared/types.ts';
import type { Logger, SettingsBook } from '../contracts.ts';

/** `discord`: players can sign in with Discord. Without that guests always may play, or nobody could. */
export async function openSettings(opts: { file: string; log: Logger; discord: boolean }): Promise<SettingsBook> {
  const { file, log, discord } = opts;
  let settings: ServerSettings = { guests: true };
  let queue: Promise<unknown> = Promise.resolve();

  const text = await readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (text !== null) {
    try {
      const saved = JSON.parse(text) as Partial<ServerSettings> | null;
      if (typeof saved?.guests !== 'boolean') throw new Error('guests is missing');
      settings = { guests: saved.guests };
    } catch (err) {
      log.error('The admin\'s settings could not be read. They were set aside and are back to the defaults', { file: `${file}.broken`, error: String(err) });
      await rename(file, `${file}.broken`);
    }
  }
  if (!settings.guests && !discord) log.warn('The admin turned guests off, but Discord sign-in is not set up, so guests may play');

  return {
    get: () => settings,
    guestsAllowed: () => settings.guests || !discord,
    change(next) {
      // Saved first: a change that would be lost at the next restart is not made at all.
      const job = queue.then(async () => {
        try {
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 });
          await rename(`${file}.tmp`, file);
        } catch (err) {
          log.error('The admin\'s settings could not be saved', { error: String(err) });
          return false;
        }
        settings = { ...next };
        log.info('The admin changed the settings', { ...next });
        return true;
      });
      queue = job;
      return job;
    },
  };
}
