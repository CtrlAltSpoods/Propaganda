// Replaces sounds as the admin in Chrome, then plays a round to check that another player hears them.
//
//   npm run build && npx tsx tools/playtest-sounds.ts [output folder]
//
// Starts its own server with an empty data folder. SONG and TAUNT name sound
// files to use in place of the made-up ones: a TAUNT must last 1.1 to 1.4 s.
// Exits 1 on problems. Screenshots go to the output folder.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { createSigner } from '../server/auth/session.ts';
import { launchChrome } from './chrome.ts';

const PORT = Number(process.env.PORT ?? 3417);
const base = `http://localhost:${PORT}`;
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'propergander-sounds-'));
const issues: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) issues.push(what);
};

function wav(name: string, seconds: number, gain: number): string {
  const rate = 44_100, n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (const side of [0, 2]) b.writeInt16LE(Math.round(32_000 * gain * Math.sin(i * 0.08)), 44 + i * 4 + side);
  const file = join(work, name);
  writeFileSync(file, b);
  return file;
}
const song = process.env.SONG ?? wav('song.wav', 60, 0.9);
const taunt = process.env.TAUNT ?? wav('taunt.wav', 1.2, 0.02);
const alert = wav('alert.wav', 1.7, 0.5);
const junk = join(work, 'junk.mp3');
writeFileSync(junk, 'this is not music');

// The second admin is free to use the menu while the first is in a round.
const ADMIN = '80351110224678912', DEPUTY = '80351110224678913', SECRET = 'playtest-only-'.repeat(3);
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'ignore', 'inherit'],
  env: { ...process.env, PORT: String(PORT), DATA_DIR: join(work, 'data'), PUBLIC_URL: base, SESSION_SECRET: SECRET, DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: '2', ADMIN_DISCORD_ID: `${ADMIN},${DEPUTY}` },
});
const browser = await launchChrome();

interface Played { seconds: number; channels: number; loud: number; placed: boolean; loop: boolean; gain: number }
/** Notes every sound the page starts. */
const LISTEN = `(() => {
  const next = new WeakMap(), connect = AudioNode.prototype.connect, start = AudioBufferSourceNode.prototype.start;
  AudioNode.prototype.connect = function (to, ...rest) { next.set(this, to); return connect.call(this, to, ...rest); };
  window.played = [];
  AudioBufferSourceNode.prototype.start = function (...args) {
    const b = this.buffer, d = b.getChannelData(0), w = Math.round(b.sampleRate * 0.05);
    let sum = 0, best = 0;
    for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; if (i >= w) sum -= d[i - w] * d[i - w]; if (sum > best) best = sum; }
    const note = { seconds: b.duration, channels: b.numberOfChannels, loud: Math.sqrt(best / w), placed: false, loop: this.loop, gain: 1 };
    for (let n = this, i = 0; n && i < 5; n = next.get(n), i++) if (n instanceof PannerNode) note.placed = true;
    window.played.push(note);
    const g = next.get(this);
    if (g instanceof GainNode) setTimeout(() => { note.gain = g.gain.value; }, 1500);
    return start.apply(this, args);
  };
})()`;
const played = (p: Page) => p.evaluate('window.played') as Promise<Played[]>;
const near = (a: number, b: number, by = 0.12) => Math.abs(a - b) < by;

async function open(name: string, cookie?: string, path = '/', prepare?: (p: Page) => Promise<unknown>): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookie) await context.addCookies([{ name: 'propergander', value: cookie, url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  await page.addInitScript(LISTEN);
  await prepare?.(page);
  await page.goto(base + path);
  if (!cookie) {
    await page.getByLabel('Your name').fill(name);
    await page.getByRole('button', { name: 'Play as guest' }).click();
  }
  return page;
}
async function most(page: Page, label: string) {
  const b = page.getByRole('button', { name: label });
  for (let i = 0; i < 40 && await b.isEnabled(); i++) await b.click();
}

try {
  for (let i = 0; i < 100 && !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200));

  // ---- the admin's page
  const identity = { id: `d_${ADMIN}`, name: 'Boss', avatarUrl: null, kind: 'discord' };
  const boss = await open('Boss', createSigner(SECRET).sign('session', { sid: 'playtest', identity, issued: Date.now() }, 3600));
  const menu = async () => {
    await boss.getByRole('button', { name: 'Admin' }).click();
    await boss.getByRole('tab', { name: 'Sounds' }).click();
  };
  await menu();
  const row = (name: string) => boss.locator('.sound').filter({ has: boss.locator('strong', { hasText: new RegExp(`^${name}$`) }) });
  await boss.getByRole('button', { name: 'Upload: Honk' }).waitFor();
  await boss.waitForTimeout(500);
  await boss.screenshot({ path: `${out}/1-sounds.png` });
  const upload = async (name: string, file: string) => {
    await row(name).locator('input[type=file]').setInputFiles(file);
    await row(name).locator('.facts', { hasText: 'Yours:' }).waitFor();
  };
  await upload('Menu music', song);
  await upload('Hunting music', song);
  await upload('Hunt starts', alert);
  await upload('Round starts', alert);
  for (const name of ['Bugle', 'Squeak', 'Honk', 'Slide Whistle', 'Announcement', 'Cuckoo', 'Rattle', 'Tuba']) await upload(name, taunt);
  // One long and wide, one in words.
  const rename = async (usual: string, to: string) => {
    await boss.getByLabel(`Name players see for taunt: ${usual}`).fill(to);
    await boss.getByRole('button', { name: `Save name: ${usual}` }).click();
    await boss.locator('.sound strong', { hasText: to ? `${to} (was ${usual})` : new RegExp(`^${usual}$`) }).waitFor();
  };
  for (const name of ['Bugle', 'Squeak', 'Slide Whistle', 'Announcement', 'Cuckoo', 'Rattle', 'Tuba']) await rename(name, 'WWWWWWWWWWWWWW');
  await rename('Honk', 'Angry Goose');
  await row('Jump').locator('input[type=file]').setInputFiles(alert);
  await row('Jump').locator('.error', { hasText: 'at most 1 second' }).waitFor();
  await row('Landing').locator('input[type=file]').setInputFiles(junk);
  await row('Landing').locator('.error', { hasText: 'cannot play' }).waitFor();
  check(true, 'uploads are taken, and a long or broken file is refused with a reason');
  await boss.screenshot({ path: `${out}/2-replaced.png` });

  const hear = async (label: string) => {
    const before = (await played(boss)).length;
    await boss.getByRole('button', { name: label, exact: true }).click();
    await boss.waitForTimeout(600);
    return (await played(boss)).slice(before).filter((s) => !near(s.seconds, 0.16, 0.01) && s.seconds > 0.1);
  };
  const own = (await hear('Play yours: Angry Goose')).at(-1);
  check(!!own && own.seconds > 1 && own.seconds < 1.5 && own.channels === 1 && near(own.loud, 0.25, 0.03), `your taunt plays as loud as the defaults: ${JSON.stringify(own)}`);
  const standard = (await hear('Play default: Honk')).at(-1);
  check(!!standard && near(standard.seconds, 2, 0.01), `the default taunt still plays: ${JSON.stringify(standard)}`);
  const music = (await hear('Play yours: Menu music')).at(-1);
  await boss.waitForTimeout(1500);
  check(!!music && music.seconds > 10, `your music plays: ${JSON.stringify(music)}`);
  check(await boss.locator('.sound .btn.on').count() === 1, 'the button shows what is playing');
  await boss.getByRole('button', { name: 'Done' }).click();
  await boss.waitForTimeout(400);
  await menu();
  check(await boss.locator('.sound .btn.on').count() === 0, 'closing the menu stops it');
  await boss.setViewportSize({ width: 390, height: 780 });
  await boss.waitForTimeout(300);
  await boss.screenshot({ path: `${out}/3-phone.png` });
  check(await boss.evaluate(`(() => { const e = document.querySelector('.admin-pages'); return e.scrollWidth <= e.clientWidth; })()`) as boolean, 'the page fits a phone');
  await boss.setViewportSize({ width: 1280, height: 800 });
  await boss.getByRole('button', { name: 'Done' }).click();

  // ---- a round, where Bob's copy of one alert arrives broken
  await boss.getByRole('button', { name: 'Create a private room' }).click();
  await boss.locator('.lobby').waitFor();
  await most(boss, 'Time to hide: less');
  for (let i = 0; i < 5; i++) await boss.getByRole('button', { name: 'Bots: more' }).click();
  await boss.waitForTimeout(500);
  const code = await boss.locator('strong.code').innerText();
  const bob = await open('Bob', undefined, `/?room=${code}`, (p) => p.route('**/api/sounds/round_start-*', (r) => r.fulfill({ body: 'junk' })));
  await bob.getByRole('button', { name: 'Ready' }).click();
  await bob.waitForTimeout(3000);
  check((await played(bob)).some((s) => s.loop && s.seconds > 50), 'another player hears your menu music');
  await boss.getByRole('button', { name: 'Start' }).click();
  await bob.locator('.focus-button').waitFor({ timeout: 60_000 });
  await bob.locator('.focus-button').click();

  // ---- the names, on the buttons of phones and in the help
  const tray = `(() => {
    const box = document.querySelector('.tp-taunts');
    const pad = box.closest('.touch-pad');
    box.hidden = pad.hidden = false;
    for (const other of pad.parentElement.children) if (other !== pad) other.style.visibility = 'hidden';
    const all = [...box.children].map((b) => {
      const r = b.getBoundingClientRect(), s = b.firstElementChild.getBoundingClientRect();
      return { name: b.textContent, fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && s.left >= r.left && s.right <= r.right && s.top >= r.top && s.bottom <= r.bottom };
    });
    return { names: all.map((b) => b.name), bad: all.filter((b) => !b.fits).length };
  })()`;
  const help = (p: Page) => p.evaluate(`[...document.querySelectorAll('.help .hint')].map((e) => e.textContent).filter((t) => t.startsWith('Taunts, in order'))`) as Promise<string[]>;
  const wide = 'WWWWWWWWWWWWWW', shown = ['Any', wide, wide, 'Angry Goose', wide, wide, wide, wide, wide];
  const phone = await open('Pat');
  await phone.getByRole('button', { name: 'Create a private room' }).waitFor();
  for (const [width, height] of [[360, 640], [390, 780], [667, 375]] as const) {
    await phone.setViewportSize({ width, height });
    await phone.waitForTimeout(200);
    const seen = await phone.evaluate(tray) as { names: string[]; bad: number };
    check(seen.names.join() === shown.join() && seen.bad === 0, `the new names fit the taunt buttons at ${width} by ${height}: ${seen.bad} do not`);
    await phone.screenshot({ path: `${out}/5-buttons-${width}.png` });
  }
  const lines = await help(bob);
  check(lines.length === 2 && lines.every((l) => l.includes(', Angry Goose, ')), `the help and the pause menu say the new name: ${lines[0]}`);

  const from = Date.now();
  let heard: Played[] = [];
  while (Date.now() - from < 90_000) {
    await bob.waitForTimeout(1000);
    await bob.keyboard.press('KeyT');
    heard = await played(bob);
    if (heard.some((s) => s.placed && s.seconds > 1.05 && s.seconds < 1.45 && near(s.loud, 0.25, 0.03)) && heard.filter((s) => s.loop && s.seconds > 50).length > 1) break;
  }
  await bob.screenshot({ path: `${out}/4-round.png` });
  check(heard.some((s) => near(s.seconds, 1.7, 0.02) && near(s.loud, 0.2, 0.01)), 'a broken file gives way to the default alert');
  check(heard.some((s) => near(s.seconds, 1.7, 0.02) && near(s.loud, 0.22, 0.01)), 'the hunt starts with your alert');
  check(heard.some((s) => s.placed && s.seconds > 1.05 && s.seconds < 1.45 && near(s.loud, 0.25, 0.03)), 'your taunt comes from a place in the world, at the usual loudness');
  check(!heard.some((s) => s.placed && near(s.seconds, 2, 0.005)), 'no default taunt is heard');
  const songs = heard.filter((s) => s.loop && s.seconds > 50);
  check(songs.length > 1, `your hunting music plays: ${JSON.stringify(songs)}`);

  // ---- back to the default, and so to the usual name
  const again = await open('Deputy', createSigner(SECRET).sign('session', { sid: 'playtest-2', identity: { ...identity, id: `d_${DEPUTY}`, name: 'Deputy' }, issued: Date.now() }, 3600));
  await again.getByRole('button', { name: 'Admin' }).click();
  await again.getByRole('tab', { name: 'Sounds' }).click();
  await again.getByRole('button', { name: 'Use default: Angry Goose' }).click();
  await again.getByRole('button', { name: 'Remove yours and use the default: Angry Goose' }).click();
  await again.getByRole('button', { name: 'Upload: Honk' }).waitFor();
  await again.screenshot({ path: `${out}/6-restored.png` });
  await phone.reload();
  await phone.waitForFunction(`document.querySelector('.tp-taunts')?.textContent.includes('Honk')`);
  check((await help(phone)).every((l) => l.includes(', Honk, ')), 'with the default sound, the usual name is back');
} catch (err) {
  issues.push(err instanceof Error ? err.message : String(err));
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${out}/x-stuck${++i}.png` }).catch(() => {});
}
console.log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
server.kill();
await new Promise((r) => setTimeout(r, 500));
rmSync(work, { recursive: true, force: true, maxRetries: 5 });
process.exit(issues.length ? 1 : 0);
