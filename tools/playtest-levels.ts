// Plays a round by touch on two pretend phones and checks what it earns. Build the client first.
//
//   npx vite build && npx tsx tools/playtest-levels.ts [output folder]     (env PORT, default 3471)
//
// It starts its own server with an empty data folder, in which both players are half way to level 2,
// so that the shortest round (60 s) is enough. Checks that the prop reaches level 2, may then pick
// the Gander, still has both after a reload, and that everything fits a phone held either way.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { createSigner } from '../server/auth/session.ts';

const port = process.env.PORT ?? '3471';
const base = `http://localhost:${port}`;
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const data = mkdtempSync(join(tmpdir(), 'propergander-levels-'));
const secret = 'only-for-this-playtest'.repeat(2);
const saved = { xp: 50, hunter: 'inspector', day: 0, bots: 0 };
writeFileSync(join(data, 'levels.json'), JSON.stringify({ version: 1, players: { d_1: saved, d_2: saved } }));
const root = fileURLToPath(new URL('..', import.meta.url));
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: port, DATA_DIR: data, PUBLIC_URL: base, SESSION_SECRET: secret },
});
process.on('exit', () => server.kill());
for (let i = 0; ; i++) {
  if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
  if (i > 100) throw new Error('The server did not start.');
  await new Promise((r) => setTimeout(r, 200));
}
const issues: string[] = [];
const check = (what: string, ok: boolean) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
async function phone(name: string, id: string, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  // Even a hidden browser would take the mouse of whoever is using this computer.
  await context.addInitScript('delete Element.prototype.requestPointerLock;');
  const session = { sid: name, identity: { id, name, avatarUrl: null, kind: id.startsWith('g_') ? 'guest' : 'discord' }, issued: Date.now() };
  await context.addCookies([{ name: 'propergander', value: createSigner(secret).sign('session', session, 3600), url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  await page.goto(base);
  await page.locator('.home .level-chip').waitFor();
  return page;
}
const shot = (p: Page, name: string) => p.screenshot({ path: `${out}/levels-${name}.png` });
/** Nothing may stick out to the side of the screen. */
const fits = (p: Page, sel: string) => p.evaluate((s) => {
  const el = document.querySelector(s)!;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
}, sel);

const [first, second, visitor] = await Promise.all([phone('Side', 'd_1', 844, 390), phone('Up', 'd_2', 390, 844), phone('Guest', 'g_1', 390, 844)]);
const pages = { side: first, up: second };
for (const [name, p] of Object.entries(pages)) {
  await shot(p, `${name}-home`);
  await p.locator('.home .level-chip').tap();
  await p.locator('dialog.levels[open]').waitFor();
  check(`${name}: the window fits`, await fits(p, 'dialog.levels'));
  check(`${name}: only the first hunter is open`, await p.locator('.hunter:not(:disabled)').count() === 1);
  check(`${name}: hunters have pictures`, await p.locator('.hunter img[src^="data:"]').count() === await p.locator('.hunter').count());
  await shot(p, `${name}-picker`);
  await p.locator('dialog.levels').getByRole('button', { name: 'Close' }).tap();
}

await visitor.locator('.home .level-chip').tap();
check('a guest is told that their level is not saved', (await visitor.locator('.level-guest').innerText()).includes('not saved'));
check('nobody else is', !await pages.up.locator('.level-guest').isVisible());
await shot(visitor, 'guest');
await visitor.context().close();

const { side, up } = pages;
await side.getByRole('button', { name: 'Create a private room' }).tap();
await side.locator('.lobby .code').waitFor();
const code = await side.locator('.lobby .code').innerText();
// The shortest match there is, set through the page's own controls.
const least = async (label: string) => { while (await side.getByLabel(label).isEnabled()) await side.getByLabel(label).tap(); };
for (const rule of ['Time to hide', 'Time to hunt', 'Rounds']) await least(`${rule}: less`);
await up.locator('#room-code').fill(code);
await up.getByRole('button', { name: 'Join', exact: true }).first().tap();
await up.locator('.lobby .code').waitFor();
await side.waitForTimeout(800);
check('up: the lobby fits', await up.evaluate(() => document.querySelector('.lobby')!.scrollWidth <= innerWidth));
check('the lobby shows levels', (await up.locator('.players').innerText()).includes('Level 1'));
await shot(side, 'side-lobby');
await shot(up, 'up-lobby');
await side.getByRole('button', { name: 'Start', exact: true }).tap();

for (const p of [side, up]) await p.locator('.status-card').waitFor({ timeout: 90_000 });
const role = (p: Page) => p.locator('.status-card').getAttribute('data-role');
const prop = await role(side) === 'prop' ? side : up, hunter = prop === side ? up : side;
/** Pushes the stick for a moment, so the server sees this player take part. */
async function push(p: Page) {
  const cdp = await p.context().newCDPSession(p);
  const { width, height } = p.viewportSize()!;
  const x = 100, y = height > width ? height - 270 : height - 104;
  const at = (dy: number) => ({ touchPoints: [{ x, y: y - dy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(0) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(40) });
  await p.waitForTimeout(500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
await push(prop);
await push(hunter);
await prop.locator('.gain:not([hidden])').waitFor({ timeout: 100_000 });
await prop.waitForTimeout(900);
for (const [name, p] of [['prop', prop], ['hunter', hunter]] as const) {
  console.log(name, (await p.locator('.gain').innerText()).replace(/\s+/g, ' '));
  check(`${name}: the result fits`, await fits(p, '.result'));
  await shot(p, `result-${name}`);
}
check('the prop unlocked the Gander', (await prop.locator('.gain-prize').innerText()).includes('The Gander'));

await prop.locator('.lobby .level-chip').waitFor({ timeout: 60_000 });
await prop.locator('.lobby .level-chip').tap();
await prop.locator('.hunter', { hasText: 'The Gander' }).tap();
await prop.locator('.hunter.chosen', { hasText: 'The Gander' }).waitFor();
await shot(prop, 'chosen');
await prop.reload();
await prop.locator('.lobby .level-chip', { hasText: 'The Gander' }).waitFor();
check('level and hunter are still there after a reload', (await prop.locator('.lobby .level-chip').innerText()).includes('Level 2'));

await browser.close();
server.kill();
await new Promise((r) => server.once('exit', r));
rmSync(data, { recursive: true, force: true, maxRetries: 5 });
console.log(issues.length ? `Problems:\n${issues.join('\n')}` : 'All good.');
process.exit(issues.length ? 1 : 0);
