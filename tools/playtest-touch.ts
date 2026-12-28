// Plays a round by touch alone, as a phone would, against a running server.
//
//   npx tsx tools/playtest-touch.ts [output folder]     (env URL, default http://localhost:3000)
//
// MAP='Merriment Sands' picks a map, QUALITY=low|medium|high the picture quality.
// Two guests on phone-sized touch screens, one of them without pointer lock or
// full screen as on an iPhone. Checks that every on-screen control reaches the
// server, saves screenshots, and exits 1 on problems. This is Chrome pretending:
// it cannot show what Safari itself does.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type CDPSession, type Page } from 'playwright-core';
import { BUILTIN_MAPS } from '../shared/maps/index.ts';
import { readPackIndex, variantOf } from '../shared/packs.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

// Realistic maps are not in the code, so their names come from the server.
const packs = await fetch(`${base}/packs/index.json`).then(async (r) => (r.ok ? readPackIndex(await r.json()) : null), () => null);
const MAPS = [...BUILTIN_MAPS, ...(packs?.maps ?? [])];

const began = Date.now();
const issues: string[] = [];
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (who: string, what: string, ok: boolean) => { log(who, ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(`${who}: ${what}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const NO_LOCK = `
  delete Element.prototype.requestPointerLock;
  delete Element.prototype.requestFullscreen;
  delete Element.prototype.webkitRequestFullscreen;
  Object.defineProperty(document, 'fullscreenEnabled', { get: () => false });
`;

interface Player {
  name: string;
  page: Page;
  cdp: CDPSession;
  /** The map of the round this player was last told to load. */
  mapId: () => string;
  /** Everything this player sent to the server, newest last. */
  sent: any[];
  /** Files of realistic maps this player downloaded. */
  packs: string[];
}

async function player(name: string, size: { width: number; height: number }, likeIphone: boolean, path = '/'): Promise<Player> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: likeIphone ? 3 : 2, hasTouch: true, isMobile: true, ...(likeIphone && { userAgent: IPHONE }) });
  if (likeIphone) await context.addInitScript(NO_LOCK);
  if (process.env.QUALITY) await context.addInitScript(`if (!localStorage.getItem('propergander.settings.v1')) localStorage.setItem('propergander.settings.v1', '${JSON.stringify({ quality: process.env.QUALITY })}')`);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const sent: any[] = [], files: string[] = [];
  page.on('request', (r) => { const f = /\/packs\/(.+\.glb)/.exec(r.url())?.[1]; if (f) files.push(f); });
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') issues.push(`${name} error: ${m.text()}`); });
  let mapId = '';
  page.on('websocket', (ws) => {
    ws.on('framesent', (f) => { try { sent.push(JSON.parse(String(f.payload))); } catch { /* not ours */ } });
    ws.on('framereceived', (f) => { try { const m = JSON.parse(String(f.payload)); if (m.t === 'round') mapId = m.mapId; } catch { /* not ours */ } });
  });
  await page.goto(base + path);
  await page.getByLabel('Your name').fill(name);
  await page.screenshot({ path: `${out}/${name}-0-title.png` });
  await page.getByRole('button', { name: 'Play as guest' }).tap();
  return { name, page, mapId: () => mapId, cdp: await context.newCDPSession(page), sent, packs: files };
}

// ---- fingers
type Point = { x: number; y: number; id: number };
const fingers = new Map<CDPSession, Point[]>();
async function touch(p: Player, type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) {
  let all = fingers.get(p.cdp) ?? [];
  if (point) all = type === 'touchEnd' ? all.filter((f) => f.id !== point.id) : [...all.filter((f) => f.id !== point.id), point];
  fingers.set(p.cdp, all);
  await p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: all.map((f) => ({ x: f.x, y: f.y, id: f.id })) });
}
async function drag(p: Player, id: number, from: [number, number], to: [number, number], holdMs = 0, lift = true) {
  await touch(p, 'touchStart', { x: from[0], y: from[1], id });
  for (let i = 1; i <= 6; i++) {
    await touch(p, 'touchMove', { x: from[0] + ((to[0] - from[0]) * i) / 6, y: from[1] + ((to[1] - from[1]) * i) / 6, id });
    await p.page.waitForTimeout(16);
  }
  await p.page.waitForTimeout(holdMs);
  if (lift) await touch(p, 'touchEnd', { x: to[0], y: to[1], id });
}
async function centre(p: Player, selector: string): Promise<[number, number] | null> {
  const box = await p.page.locator(selector).first().boundingBox().catch(() => null);
  return box && box.width > 0 ? [box.x + box.width / 2, box.y + box.height / 2] : null;
}
/** Presses an on-screen button for a moment. False when it is not showing. */
async function press(p: Player, id: string, ms = 120, finger = 5): Promise<boolean> {
  const at = await centre(p, `.touch-pad [data-touch="${id}"]:not([hidden])`);
  if (!at) return false;
  await touch(p, 'touchStart', { x: at[0], y: at[1], id: finger });
  await p.page.waitForTimeout(ms);
  await touch(p, 'touchEnd', { x: at[0], y: at[1], id: finger });
  await p.page.waitForTimeout(150);
  return true;
}

const inputs = (p: Player, from: number) => p.sent.slice(from).filter((m) => m.t === 'input').flatMap((m) => m.cmds as any[]);
const saw = (p: Player, from: number, t: string) => p.sent.slice(from).some((m) => m.t === t);
const shot = (p: Player, n: string) => p.page.screenshot({ path: `${out}/${p.name}-${n}.png` });
const visible = (p: Player, sel: string) => p.page.locator(sel).first().isVisible().catch(() => false);
const role = async (p: Player) => (await p.page.locator('.status-card').getAttribute('data-role').catch(() => null)) ?? '';

async function play(p: Player) {
  const { page, name } = p;
  const { width: W, height: H } = page.viewportSize()!;
  await page.locator('.touch-pad').waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForTimeout(500);
  check(name, '"Click to play" is not shown', !(await visible(p, '.focus-button')));
  if (process.env.MAP) check(name, 'the round is on the map chosen just before Start', MAPS.find((m) => m.id === p.mapId())?.name === process.env.MAP);
  if (p.packs.length) check(name, `only the lighter files were downloaded (${p.packs.length})`, p.packs.every((f) => variantOf(packs!, f, true) === f));
  const side = await role(p);
  log(name, 'is a', side);
  await shot(p, '2-start');

  if (side === 'hunter') {
    // Blindfolded while the props hide: only the menu and chat can be reached.
    check(name, 'blindfold shows while waiting', await visible(p, '.blindfold'));
    await shot(p, '2-blindfold');
    await page.locator('.tp-left button', { hasText: 'Menu' }).tap();
    check(name, 'Menu can be reached while blindfolded', await visible(p, '.pause'));
    await page.getByRole('button', { name: 'Back to the game' }).tap();
    await page.locator('.blindfold').waitFor({ state: 'hidden', timeout: 100_000 });
    await page.waitForTimeout(400);
    await shot(p, '3-hunting');
  }

  // Stick: forwards, then pushed all the way for a sprint.
  let from = p.sent.length;
  const rest: [number, number] = [W * 0.14, H - 110];
  await drag(p, 1, rest, [rest[0], rest[1] - 34], 500);
  let cmds = inputs(p, from);
  check(name, 'stick walks forwards', cmds.some((c) => c.mz > 0.3 && !(c.buttons & 2)));
  from = p.sent.length;
  await drag(p, 1, rest, [rest[0] + 60, rest[1] - 60], 500, false);
  cmds = inputs(p, from);
  check(name, 'stick pushed to the edge sprints, with a sideways part', cmds.some((c) => c.buttons & 2 && c.mx > 0.3 && c.mz > 0.3));

  // Look with a second finger while the first still holds the stick.
  const yaw0 = cmds.at(-1)?.yaw ?? 0;
  from = p.sent.length;
  await drag(p, 2, [W * 0.62, H * 0.4], [W * 0.62 + 120, H * 0.4 - 30], 200);
  cmds = inputs(p, from);
  check(name, 'dragging on the right turns the view while moving', cmds.some((c) => Math.abs(c.yaw - yaw0) > 0.2 && c.mz > 0.3));
  await shot(p, '4-moving');
  await touch(p, 'touchEnd', { x: 0, y: 0, id: 1 });
  await page.waitForTimeout(200);
  from = p.sent.length;
  await page.waitForTimeout(300);
  check(name, 'letting go of the stick stops', inputs(p, from).every((c) => c.mx === 0 && c.mz === 0));

  log(name, 'frames a second:', await page.evaluate(`new Promise((done) => {
    let n = 0;
    const t0 = performance.now();
    requestAnimationFrame(function f(t) { n++; if (t - t0 < 2000) requestAnimationFrame(f); else done(Math.round(n / (t - t0) * 1000)); });
  })`));

  // Jump and crouch.
  from = p.sent.length;
  const covered = await p.page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.tp-bar button')].filter((b) => b.checkVisibility()).map((b) => ({ name: b.textContent, r: b.getBoundingClientRect() }));
    return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom).map((b) => a.name + ' and ' + b.name));
  });
  check(name, 'the buttons along the top do not cover each other' + (covered.length ? ': ' + covered.join(', ') : ''), covered.length === 0);
  check(name, 'Jump button shows', await press(p, 'jump', 250));
  check(name, 'Jump reaches the server', inputs(p, from).some((c) => c.buttons & 1));
  from = p.sent.length;
  await press(p, 'crouch');
  await page.waitForTimeout(250);
  check(name, 'Crouch stays on after a tap', inputs(p, from).slice(-3).every((c) => c.buttons & 4));
  await press(p, 'crouch');
  from = p.sent.length;
  await page.waitForTimeout(250);
  check(name, 'Crouch comes off with a second tap', inputs(p, from).every((c) => !(c.buttons & 4)));

  if (side === 'hunter') {
    from = p.sent.length;
    // Hold Stamp and drag from it: it must both repeat and aim.
    const at = await centre(p, '.touch-pad [data-touch="stamp"]:not([hidden])');
    check(name, 'Stamp button shows', !!at);
    if (at) {
      const before = inputs(p, Math.max(0, from - 30)).at(-1)?.yaw ?? 0;
      await drag(p, 3, at, [at[0] - 90, at[1] - 10], 900);
      const shots = p.sent.slice(from).filter((m) => m.t === 'shoot');
      check(name, `holding Stamp repeats (${shots.length} stamps)`, shots.length >= 2);
      check(name, 'dragging from Stamp aims', shots.some((s) => Math.abs(s.yaw - before) > 0.15));
    }
    from = p.sent.length;
    check(name, 'Megaphone button shows', await press(p, 'megaphone'));
    check(name, 'Megaphone reaches the server', saw(p, from, 'megaphone'));
    check(name, 'prop buttons are hidden from a hunter', !(await visible(p, '.touch-pad [data-touch="become"]')) && !(await visible(p, '.touch-pad [data-touch="taunt"]')));
  } else if (side === 'prop') {
    from = p.sent.length;
    check(name, 'Taunt button opens the list', (await press(p, 'taunt')) && await visible(p, '.tp-taunts'));
    await shot(p, '5-taunts');
    const any = await centre(p, '.tp-taunts [data-taunt="3"]');
    if (any) { await touch(p, 'touchStart', { x: any[0], y: any[1], id: 6 }); await touch(p, 'touchEnd', { x: any[0], y: any[1], id: 6 }); }
    await page.waitForTimeout(200);
    check(name, 'a chosen taunt reaches the server', p.sent.slice(from).some((m) => m.t === 'taunt' && m.id === 3));
    check(name, 'the list closes after choosing', !(await visible(p, '.tp-taunts')));
    from = p.sent.length;
    check(name, 'Leaflets button shows', await press(p, 'leaflets'));
    check(name, 'Leaflets reach the server', saw(p, from, 'leaflets'));

    // Turn until something can be copied, then become it.
    let became = false, offered = false;
    for (let i = 0; i < 90 && !became; i++) {
      if (await visible(p, '.prompt')) {
        offered = true;
        from = p.sent.length;
        await press(p, 'become');
        became = saw(p, from, 'disguise');
        break;
      }
      await drag(p, 2, [W * 0.6, H * 0.45], [W * 0.6 + 30, H * 0.45 + (i % 12 < 6 ? 16 : -16)], 60);
      if (i % 12 === 11) await drag(p, 1, rest, [rest[0], rest[1] - 34], 700);
      if (process.env.DEBUG_AIM && i % 9 === 4) await shot(p, `aim${i}`);
    }
    // Finding something to copy is down to where the round began; only a refused Become is a fault.
    if (offered) check(name, 'Become copies the outlined object', became);
    else log(name, 'never had an object in reach, so Become, Hold angle and Decoy were not tried');
    await page.waitForTimeout(600);
    await shot(p, '6-disguised');
    if (became) {
      from = p.sent.length;
      check(name, 'Hold angle shows once disguised', await press(p, 'hold'));
      check(name, 'Hold angle reaches the server', saw(p, from, 'lock'));
      from = p.sent.length;
      check(name, 'Decoy shows once disguised', await press(p, 'decoy'));
      check(name, 'Decoy reaches the server', saw(p, from, 'decoy'));
    }
    // Pinch on the view moves the camera; there is nothing to read back, so only that it does no harm.
    await touch(p, 'touchStart', { x: W * 0.55, y: H * 0.4, id: 7 });
    await touch(p, 'touchStart', { x: W * 0.7, y: H * 0.4, id: 8 });
    for (let i = 1; i <= 5; i++) await touch(p, 'touchMove', { x: W * 0.7 + i * 16, y: H * 0.4, id: 8 });
    await touch(p, 'touchEnd', { x: 0, y: 0, id: 7 });
    await touch(p, 'touchEnd', { x: 0, y: 0, id: 8 });
    check(name, 'hunter buttons are hidden from a prop', !(await visible(p, '.touch-pad [data-touch="stamp"]')));
  }

  // Scores, chat and the menu.
  await page.locator('.tp-right button', { hasText: 'Scores' }).tap();
  check(name, 'Scores opens the score sheet', await visible(p, '.scores'));
  await shot(p, '7-scores');
  await page.locator('.tp-right button', { hasText: 'Scores' }).tap();
  check(name, 'Scores closes it again', !(await visible(p, '.scores')));

  from = p.sent.length;
  await page.locator('.tp-left button', { hasText: 'Chat' }).tap();
  check(name, 'Chat puts the cursor in the message box', await page.evaluate(() => document.activeElement?.matches('.game-chat input') ?? false));
  await page.keyboard.type(`hello from ${name}`);
  await shot(p, '8-chat');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(name, 'the chat message is sent', saw(p, from, 'chat'));
  await page.locator('.tp-left button', { hasText: 'Chat' }).tap();
  await touch(p, 'touchStart', { x: W * 0.6, y: H * 0.5, id: 9 });
  await touch(p, 'touchEnd', { x: W * 0.6, y: H * 0.5, id: 9 });
  await page.waitForTimeout(150);
  check(name, 'touching the view puts chat away', !(await page.evaluate(() => document.activeElement?.matches('.game-chat input') ?? false)));

  await page.locator('.tp-left button', { hasText: 'Menu' }).tap();
  check(name, 'Menu opens the pause menu', await visible(p, '.pause'));
  await shot(p, '9-menu');
  const full = await visible(p, '.pause button:text("Full screen")');
  log(name, 'full screen button in the menu:', full);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await shot(p, '9-settings');
  await page.getByRole('button', { name: 'Done' }).tap();
  await page.getByRole('button', { name: 'Back to the game' }).tap();
  await page.waitForTimeout(200);
  check(name, 'Back to the game closes it, with no "Click to play"', !(await visible(p, '.pause')) && !(await visible(p, '.focus-button')));
  await shot(p, '10-after');
}

try {
  // Ann: an iPhone held sideways. Bob: a small phone held upright.
  const ann = await player('Ann', { width: 844, height: 390 }, true);
  await ann.page.locator('.home').waitFor();
  check('Ann', 'the interface knows a finger is in charge', await ann.page.evaluate(() => document.querySelector('#ui')!.classList.contains('touch')));
  await shot(ann, '1-home');
  await ann.page.getByRole('tab', { name: 'How to play' }).tap();
  await shot(ann, '1-help');
  await ann.page.getByRole('tab', { name: 'Maps' }).tap();
  await shot(ann, '1-maps');
  await ann.page.getByRole('tab', { name: 'Play', exact: true }).tap();
  await ann.page.getByRole('button', { name: 'Create a private room' }).tap();
  await ann.page.locator('.lobby').waitFor();
  const less = ann.page.getByRole('button', { name: 'Time to hide: less' });
  for (let i = 0; i < 40 && await less.isEnabled(); i++) await less.tap();
  await ann.page.getByRole('button', { name: 'Hunters: more' }).tap();
  await ann.page.waitForTimeout(800);
  const code = await ann.page.locator('strong.code').innerText();
  const bob = await player('Bob', { width: 390, height: 844 }, false, `/?room=${code}`);
  await bob.page.getByRole('button', { name: 'Ready' }).tap();
  await ann.page.waitForTimeout(500);
  await shot(ann, '1-lobby');
  await shot(bob, '1-lobby');
  await ann.page.getByRole('button', { name: 'Change map' }).tap();
  await shot(ann, '1-picker');
  if (process.env.MAP) await ann.page.locator('dialog.picker article.map').filter({ hasText: process.env.MAP }).getByRole('button').first().tap();
  else await ann.page.locator('dialog.picker').getByRole('button', { name: 'Close' }).tap();
  await ann.page.getByRole('button', { name: 'Start' }).tap();
  await Promise.all([ann, bob].map((p) => play(p).catch((err) => { issues.push(`${p.name} script: ${err instanceof Error ? err.message : String(err)}`); return shot(p, 'x-stuck').catch(() => {}); })));
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
}
log(issues.length ? 'PROBLEMS:' : 'no problems');
for (const i of [...new Set(issues)]) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
