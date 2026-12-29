// Checks the admin's guest switch in Chrome against a real server.
//
//   npm run build && npx tsx tools/playtest-guests.ts [output folder]
//
// It starts its own server on port 3178 with an empty data folder. Exits 1 on problems.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Page } from 'playwright-core';
import { createSigner } from '../server/auth/session.ts';
import type { Identity } from '../shared/types.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const PORT = '3178', base = `http://localhost:${PORT}`, SECRET = 'playtest-secret-of-no-value-whatever', BOSS = '80351110224678912';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'propergander-playtest-'));

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) failed = true;
};
let said = '';
async function serve(discord: boolean): Promise<ChildProcess> {
  said = '';
  const id = discord ? '1' : '';
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT, PUBLIC_URL: '', DATA_DIR: data, SESSION_SECRET: SECRET, ADMIN_DISCORD_ID: BOSS, DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: id },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { said += String(d); });
  for (const end = Date.now() + 30_000; !said.includes('is running'); await new Promise((r) => setTimeout(r, 50))) {
    if (Date.now() > end) throw new Error('The server did not start');
  }
  return child;
}
const stop = async (child: ChildProcess) => {
  if (child.exitCode !== null || child.signalCode) return;
  const gone = new Promise((r) => { child.once('exit', r); });
  child.kill();
  await gone;
};

let server = await serve(true);
const browser = await launchChrome();
const open = async (address = '/', identity?: Identity, viewport = { width: 1280, height: 720 }): Promise<Page> => {
  const context = await browser.newContext({ viewport });
  if (identity) {
    const value = createSigner(SECRET).sign('session', { sid: identity.id, identity, issued: Date.now() }, 600);
    await context.addCookies([{ name: 'propergander', value, url: base }]);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
  await page.goto(base + address);
  await page.locator('.title, .home, .lobby').filter({ visible: true }).first().waitFor();
  return page;
};
const guest = async (name: string, page?: Page) => {
  page ??= await open();
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return page;
};
const seen = (page: Page, name: string) => page.getByRole('button', { name }).filter({ visible: true }).count().then((n) => n > 0);
const discordOnly = (page: Page) => page.locator('.discord-only').filter({ visible: true });

try {
  const [boss, idle, host, early] = await Promise.all([
    open('/', { id: `d_${BOSS}`, name: 'Boss', avatarUrl: null, kind: 'discord' }), guest('Idle'), guest('Host'), open(),
  ]);
  await host.getByRole('button', { name: 'Create a private room' }).click();
  await host.locator('.lobby').waitFor();
  const invite = new URL(host.url()).search;

  await boss.getByRole('button', { name: 'Admin' }).click();
  await boss.getByRole('tab', { name: 'Sign-in' }).click();
  const box = boss.getByLabel('Let people play as guests');
  await boss.getByText('Anyone can play by typing a name').waitFor();
  check(await box.isChecked(), 'guests are allowed to begin with');
  await box.click();
  await boss.getByText('Everyone must sign in with Discord.').waitFor();
  check(!await box.isChecked(), 'the admin turns guests off');
  await boss.waitForTimeout(300);
  await boss.screenshot({ path: join(out, 'guests-admin.png') });

  const [title, invited] = await Promise.all([open(), open(`/${invite}`)]);
  await discordOnly(title).waitFor();
  check(!await seen(title, 'Play as guest'), 'the main menu asks for Discord and offers no guest play');
  await title.screenshot({ path: join(out, 'guests-title.png') });
  check((await discordOnly(invited).innerText()).includes('to join it') && await invited.getByText('You have been invited to room').isVisible(), 'an invite link explains it too');
  await invited.screenshot({ path: join(out, 'guests-invite.png') });
  await invited.setViewportSize({ width: 390, height: 780 });
  await invited.screenshot({ path: join(out, 'guests-phone.png') });
  const [asked] = await Promise.all([
    invited.waitForRequest((r) => r.url().includes('/api/auth/discord')),
    invited.route('**/api/auth/discord**', (r) => r.abort()).then(() => discordOnly(invited).getByRole('button').click()),
  ]);
  check(asked.url().endsWith(invite), 'signing in from an invite keeps the room');

  await early.getByLabel('Your name').fill('Early');
  await early.getByRole('button', { name: 'Play as guest' }).click();
  await early.getByRole('button', { name: 'Continue as guest' }).click();
  await discordOnly(early).waitFor();
  check(true, 'a page opened before the change learns of it');

  await idle.getByRole('button', { name: 'Create a room', exact: true }).click();
  await discordOnly(idle).waitFor();
  check(true, 'a guest outside a room is asked to sign in when they try to play');

  await host.reload();
  await host.locator('.lobby').waitFor();
  check(true, 'a guest in a room keeps it, even when they reload the page');

  await stop(server);
  server = await serve(true);
  const after = await open();
  await discordOnly(after).waitFor();
  check(true, 'the choice outlives a restart');

  await stop(server);
  server = await serve(false);
  const without = await guest('Rescued');
  await without.locator('.home').waitFor();
  check(said.includes('so guests may play'), 'without Discord sign-in guests can play again, and the log says why');
} catch (err) {
  check(false, String(err));
  console.log(said);
} finally {
  await browser.close();
  await stop(server);
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
