// Checks in Chrome that hiding a cover gets a player caught, and that honest browsers never are.
//
//   npx tsx tools/playtest-cheat.ts [output folder]     (env URL, default http://localhost:3000)
//
// Exits 1 on problems. Screenshots go to the output folder.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContext, Page } from 'playwright-core';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const issues: string[] = [];
const began = Date.now();
const log = (...a: unknown[]) => console.log(((Date.now() - began) / 1000).toFixed(1).padStart(6), ...a);
const check = (ok: boolean, what: string) => {
  log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) issues.push(what);
};

const browser = await launchChrome();
const sent = new WeakMap<Page, string[]>(), inputs = new WeakMap<Page, string[]>();

async function open(context: BrowserContext, path = '/'): Promise<Page> {
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(e.message));
  const frames: string[] = [], moves: string[] = [];
  sent.set(page, frames);
  inputs.set(page, moves);
  page.on('websocket', (ws) => ws.on('framesent', (f) => { const said = String(f.payload); if (said.includes('"tampered"')) frames.push(said); else if (said.includes('"input"')) moves.push(said); }));
  await page.goto(base + path);
  return page;
}
async function signIn(page: Page, name: string): Promise<Page> {
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return page;
}
const guest = async (name: string, path = '/', options = {}) =>
  signIn(await open(await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options }), path), name);

async function press(page: Page, label: string, times: number) {
  for (let i = 0; i < times; i++) await page.getByRole('button', { name: label }).click();
}
const blindfolded = (page: Page) => page.locator('.blindfold').isVisible();

// ---------------------------------------------------------------- honest browsers

/** Each is applied to a waiting hunter for two and a half seconds, which is far longer than it takes to be caught. */
const HONEST: [string, (p: Page) => Promise<unknown>][] = [
  ['nothing at all', async () => {}],
  ['a dark mode extension that recolours', (p) => p.addStyleTag({ content: `
    html, body, body :not(canvas) { background-color: #181a1b !important; color: #e8e6e3 !important; border-color: #736b5e !important; }` })],
  ['a dark mode extension that inverts', (p) => p.addStyleTag({ content: 'html { filter: invert(1) hue-rotate(180deg) !important; } canvas, img { filter: invert(1) hue-rotate(180deg) !important; }' })],
  ['a night light over the page', (p) => p.evaluate(`document.documentElement.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;z-index:2147483647;background:rgb(255 140 0 / .3);pointer-events:none"></div>')`)],
  ['page translation', (p) => p.evaluate(`(() => {
    const walk = document.createTreeWalker(document.querySelector('#ui'), NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const n of nodes) { const f = document.createElement('font'); f.textContent = n.data + ' (übersetzt)'; n.replaceWith(f); }
    document.documentElement.lang = 'de'; document.documentElement.classList.add('translated-ltr');
  })()`)],
  ['an ad blocker', (p) => p.addStyleTag({ content: '.ad, .ads, .banner, .popup, .overlay, .modal, [class*="advert"], [id*="google_ads"], .cookie, .notice { display: none !important; }' })],
  ['zoom to 175%', (p) => p.addStyleTag({ content: 'html { zoom: 1.75; }' })],
  ['zoom to 50%', (p) => p.addStyleTag({ content: 'html { zoom: .5 !important; }' })],
  ['a larger font', (p) => p.addStyleTag({ content: 'html, .ui * { font-size: 30px !important; line-height: 2 !important; }' })],
  ['high contrast', (p) => p.emulateMedia({ forcedColors: 'active' })],
  ['less motion and a dark theme', (p) => p.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })],
  ['a window dragged about', async (p) => {
    for (const [width, height] of [[900, 500], [420, 800], [1600, 900], [640, 360], [1280, 720]] as const) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(400);
    }
  }],
  ['full screen', (p) => p.evaluate('document.documentElement.requestFullscreen().catch(() => {})')],
  ['the menu and chat', async (p) => {
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    await p.keyboard.press('Escape');
  }],
  // These two come last. Without styles or on a hidden page nothing is judged, so they would hide faults in the rest.
  ['all styles switched off', (p) => p.evaluate('for (const s of document.styleSheets) s.disabled = true')],
  ['a hidden tab', (p) => p.evaluate(`Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }); document.querySelector('.blindfold').style.display = 'none'`)],
];

// ------------------------------------------------------------------------ cheats

const CHEATS: [string, (p: Page) => Promise<unknown>][] = [
  ['a style sheet hides it', (p) => p.addStyleTag({ content: '.blindfold { display: none !important; }' })],
  ['taken out of the page', (p) => p.evaluate(`document.querySelector('.blindfold').remove()`)],
  ['made see-through', (p) => p.evaluate(`document.querySelector('.blindfold').style.opacity = .3`)],
  ['its background cleared', (p) => p.evaluate(`document.querySelector('.blindfold').style.background = 'none'`)],
  ['shrunk', (p) => p.evaluate(`document.querySelector('.blindfold').style.transform = 'scale(.1)'`)],
  ['cut away', (p) => p.evaluate(`document.querySelector('.blindfold').style.clipPath = 'inset(50%)'`)],
  ['invisible', (p) => p.evaluate(`document.querySelector('.game').style.visibility = 'hidden'`)],
  ['the view lifted above it', (p) => p.evaluate(`document.querySelector('#view').style.zIndex = 999`)],
  ['the whole interface hidden', (p) => p.evaluate(`document.querySelector('#ui').style.display = 'none'`)],
];

async function lobby(host: Page, hide: number, bots: number, hunters: number) {
  await host.getByRole('button', { name: 'Create a private room' }).click();
  await host.locator('.lobby').waitFor();
  await press(host, `Time to hide: ${hide < 0 ? 'less' : 'more'}`, Math.abs(hide));
  await press(host, 'Hunters: more', hunters);
  await press(host, 'Bots: more', bots);
  await host.waitForTimeout(400);
}

/** One person among bots, waiting under the blindfold. Sides are drawn at random, so it may take a few rooms. */
async function loneHunter(make: () => Promise<BrowserContext>, hide: number): Promise<Page> {
  for (let go = 0; go < 10; go++) {
    const context = await make();
    const page = await signIn(await open(context), 'Eve');
    await lobby(page, hide, 5, 5);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.locator('.clock').waitFor({ timeout: 90_000 });
    await page.waitForTimeout(600);
    if (await blindfolded(page)) return page;
    await context.close();
  }
  throw new Error('never became a hunter');
}

async function togetherPart(): Promise<void> {
  // ---- three people, two of them hunters: one cheats, the other is honest in every way there is
  const ann = await guest('Ann');
  await lobby(ann, 12, 0, 2);
  const code = await ann.locator('strong.code').innerText();
  const path = `/?room=${code}`;
  const nasty = '<img src=x onerror=1>'.slice(0, 20);
  const bob = await guest(nasty, path), cat = await guest('Cat', path);
  await ann.locator('.players li').nth(2).waitFor();
  await ann.getByRole('button', { name: 'Start' }).click();
  const all = [ann, bob, cat];
  await Promise.all(all.map((p) => p.locator('.clock').waitFor({ timeout: 90_000 })));
  await ann.waitForTimeout(1500);
  // The host must not be the honest one tested first, nor must the order matter: take them as they come.
  const hunters: Page[] = [], props: Page[] = [];
  for (const p of all) (await blindfolded(p) ? hunters : props).push(p);
  check(hunters.length === 2 && props.length === 1, `two hunters are blindfolded (${hunters.length})`);
  // The one with the awkward name cheats if it can, so that the alert shows it.
  const cheat = hunters.includes(bob) ? bob : hunters[0]!;
  const honest = hunters.find((p) => p !== cheat)!;
  const name = cheat === bob ? nasty : cheat === ann ? 'Ann' : 'Cat';

  await cheat.addStyleTag({ content: '.blindfold { display: none !important; }' });
  const t0 = Date.now();
  await Promise.all(all.map((p) => p.locator('.alarm').waitFor()));
  log(`caught after ${Date.now() - t0} ms`);
  await ann.waitForTimeout(700);
  for (const [who, p] of [['cheat', cheat], ['honest', honest], ['prop', props[0]!]] as const) {
    const el = p.locator('.alarm').first();
    const said = (await el.locator('.alarm-caught').innerText()).replace(/\s+/g, ' ').trim().toUpperCase();
    check(said === `${name} has been caught cheating!!!`.toUpperCase(), `${who} reads: ${said}`);
    const box = (await el.boundingBox())!;
    check(Math.abs(box.x + box.width / 2 - 640) < 4 && Math.abs(box.y + box.height / 2 - 360) < 4 && box.width > 640, `${who}: it is big, in the middle (${Math.round(box.width)} by ${Math.round(box.height)})`);
    await p.screenshot({ path: `${out}/cheat-${who}.png` });
  }
  // Playing on under it: nothing in the middle is the alert's, a click there takes the mouse, and the keys still walk.
  const prop = props[0]!;
  const under = await prop.evaluate(`(() => { const b = document.querySelector('.alarm').getBoundingClientRect(); let n = 0;
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) if (document.elementFromPoint(b.x + b.width * i / 10, b.y + b.height * j / 10)?.closest('.alarms')) n++;
    return n; })()`);
  check(under === 0, 'no part of it can be clicked or touched');
  await prop.mouse.click(640, 360);
  await prop.waitForTimeout(150);
  check(await prop.evaluate('document.pointerLockElement !== null'), 'a click in the middle still goes to the game');
  const before = inputs.get(prop)!.length;
  await prop.keyboard.down('KeyW');
  await prop.waitForTimeout(400);
  await prop.keyboard.up('KeyW');
  const walked = inputs.get(prop)!.slice(before);
  check(new Set(walked).size > 1 && await prop.locator('.alarm').count() === 1, `the keys still reach the server under it (${walked.length} messages)`);
  for (const [turn, width, height] of [['upright', 390, 844], ['sideways', 844, 390]] as const) {
    await props[0]!.setViewportSize({ width, height });
    await props[0]!.waitForTimeout(200);
    const box = (await props[0]!.locator('.alarm').first().boundingBox())!;
    check(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.height <= height * 0.6, `it fits a phone held ${turn}`);
    await props[0]!.screenshot({ path: `${out}/cheat-phone-${turn}.png` });
  }
  await props[0]!.setViewportSize({ width: 1280, height: 720 });
  await props[0]!.waitForTimeout(Math.max(0, t0 + 1300 + 7000 - Date.now()));
  const verdict = (await props[0]!.locator('.alarm-out p').innerText()).replace(/\s+/g, ' ').trim().toUpperCase();
  check(verdict === `${name} has been booted out of the game for cheating. shame.`.toUpperCase(), `and then: ${verdict}`);
  await cheat.locator('.home').waitFor();
  check(!cheat.url().includes(code), 'the cheat is out of the room');
  const told = (await cheat.locator('.alarm-out p').innerText()).replace(/\s+/g, ' ').trim().toUpperCase();
  check(told === 'NO CHEATING IS ALLOWED, YOU HAVE BEEN BOOTED FROM THE GAME BY THE ANTI-CHEAT.', `the cheat is told: ${told}`);
  await cheat.screenshot({ path: `${out}/cheat-told.png` });
  await props[0]!.screenshot({ path: `${out}/cheat-verdict.png` });
  check((await honest.locator('.alarm img').count()) === 0, 'the name is shown as text');

  // ---- coming back
  const refused = async (p: Page, how: string) => {
    const no = await p.getByText('caught cheating in that room').first().waitFor({ timeout: 8000 }).then(() => true, () => false);
    check(no && !(await p.locator('.lobby, .loading, .game').filter({ visible: true }).count()), `refused after ${how}`);
  };
  await cheat.goto(base + path);
  await refused(cheat, 'a refresh');
  const again = await open(cheat.context(), path);
  await refused(again, 'opening another tab');
  await again.evaluate(`fetch('/api/logout', { method: 'POST' })`);
  await again.goto(base + path);
  await signIn(again, 'Totally New');
  await refused(again, 'signing out and picking a new name');
  const fresh = await guest('Private Window', path);
  const freshIn = await fresh.locator('.loading, .game').filter({ visible: true }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  log(`with every cookie cleared a guest is ${freshIn ? 'let in, as expected' : 'refused'}`);
  await fresh.context().close();
  await cheat.context().close();

  // ---- honest browsers
  for (const [what, apply] of HONEST) {
    const waiting = what === 'nothing at all' || await honest.locator('.blindfold').count() === 1;
    await apply(honest);
    await honest.waitForTimeout(2500);
    check(waiting && sent.get(honest)!.length === 0, `not accused with ${what}`);
    // Undo this one's styles, so that each case is judged by itself.
    await honest.evaluate(`document.querySelectorAll('head style').forEach((s, i) => { if (i) s.remove(); })`);
  }
  check((await props[0]!.locator('.clock').innerText()).includes('Hiding'), 'props were still hiding at the end of that');
  for (const p of [honest, props[0]!]) await p.context().close();
}

/** Every way of hiding it, each by a lone player among bots. */
async function cheatsPart(cheats: typeof CHEATS): Promise<void> {
  for (const [what, apply] of cheats) {
    const eve = await loneHunter(() => browser.newContext({ viewport: { width: 1280, height: 720 } }), 0);
    await apply(eve);
    const got = await eve.locator('.alarm').first().waitFor({ state: 'attached', timeout: 5000 }).then(() => true, () => false);
    check(got, `caught when ${what}`);
    await eve.context().close();
  }
}

/** The server is made to say that this hunter is under leaflets. */
async function leafletsPart(): Promise<void> {
  let until = 0, clock = 0;
  const reports: string[] = [];
  const page = await loneHunter(async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.routeWebSocket(/\/ws$/, (ws) => {
      const server = ws.connectToServer();
      server.onMessage((text) => {
        const msg = JSON.parse(String(text));
        if (msg.t === 'snap') {
          clock = msg.now;
          if (msg.self) msg.self.blindedUntil = until;
        }
        ws.send(JSON.stringify(msg));
      });
      ws.onMessage((text) => { if (String(text).includes('"tampered"')) reports.push(String(text)); else server.send(text); });
    });
    return context;
  }, -4);
  await page.locator('.clock').getByText('Hunting').waitFor({ timeout: 60_000 });
  const leaflets = async (what: string, apply: () => Promise<unknown>, expected: boolean) => {
    await page.waitForTimeout(400);
    reports.length = 0;
    until = clock + 3500;
    await page.locator('.papers').waitFor();
    await apply();
    await page.waitForTimeout(1200);
    if (what === 'left alone') await page.screenshot({ path: `${out}/leaflets.png` });
    await page.waitForTimeout(2600);
    check(reports.includes('{"t":"tampered","what":"leaflets"}') === expected, `leaflets ${what}: ${expected ? 'reported' : 'not reported'}`);
  };
  await leaflets('left alone', async () => {}, false);
  await leaflets('left alone again, straight after', async () => {}, false);
  await leaflets('in dark mode', () => page.addStyleTag({ content: 'body :not(canvas) { background-color: #181a1b !important; }' }), false);
  await leaflets('taken away one by one', () => page.evaluate(`document.querySelectorAll('.leaflet').forEach((l, i) => { if (i % 2) l.remove(); })`), true);
  await leaflets('hidden', () => page.addStyleTag({ content: '.papers { display: none !important; }' }).catch(() => {}), true);
}

try {
  // Side by side, to keep the whole run near a minute.
  await Promise.all([togetherPart(), leafletsPart(), ...[0, 1, 2].map((lane) => cheatsPart(CHEATS.filter((_, i) => i % 3 === lane)))]);
} catch (err) {
  issues.push(`script: ${err instanceof Error ? err.message : String(err)}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${out}/x-stuck${++i}.png` }).catch(() => {});
}
log(issues.length ? 'PROBLEMS:' : 'all good');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
