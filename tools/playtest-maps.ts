// Uses the tabs for kinds of map in Chrome, wherever a map is chosen: on the home
// screen, in the lobby and in the host menu during a match. By mouse, keyboard and touch.
//
//   npx tsx tools/playtest-maps.ts [output folder]     (env URL, default http://localhost:3000)
//
// The server needs its packs, for there to be realistic maps. Imports a small map
// and deletes it again. Exits 1 on problems. Screenshots go to the output folder.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import type { MapSummary } from '../shared/types.ts';
import { mapsIn, type MapTab } from '../client/ui/map-tabs.ts';
import { enterAsGuest, launchChrome } from './chrome.ts';

const base = process.env.URL ?? 'http://localhost:3000';
const out = resolve(process.argv[2] ?? 'test-output');
mkdirSync(out, { recursive: true });

const issues: string[] = [];
const check = (ok: boolean, what: string) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) issues.push(what); };
const browser = await launchChrome();
const TEST_MAP = 'Tab test hills';
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

let maps: MapSummary[] = [];
async function guest(name: string, options: object): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => issues.push(`${name}: ${e.message}`));
  await page.goto(base);
  await page.getByLabel('Your name').fill(name);
  await enterAsGuest(page);
  return page;
}
/** One player after another would take too long, so each part has its own and they run together. */
async function part(name: string, options: object, run: (page: Page) => Promise<void>) {
  let page: Page | undefined;
  try {
    page = await guest(name, options);
    await run(page);
  } catch (err) {
    issues.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    await page?.screenshot({ path: `${out}/maps-stuck-${name}.png` }).catch(() => {});
  }
}
const tab = (at: Locator, name: string) => at.locator('.map-tabs').getByRole('tab', { name: new RegExp(`^${name}`) });
const cards = (at: Locator) => at.locator('.map h3').allInnerTexts();
const names = (t: MapTab) => mapsIn(t, maps).map((m) => m.name);
const same = (a: string[], b: string[]) => JSON.stringify(a.map((s) => s.toLowerCase()).sort()) === JSON.stringify(b.map((s) => s.toLowerCase()).sort());
const TABS: [string, MapTab][] = [['Poster', 'poster'], ['Realistic', 'realistic'], ['Imported', 'imported'], ['All', 'all']];
/** Nothing runs off the side, and every tab is big enough for a finger. */
async function fits(at: Locator, where: string) {
  const r = await at.locator('.map-tabs').evaluate((el: any) => ({
    over: el.scrollWidth - el.clientWidth, tops: new Set([...el.children].map((c: any) => Math.round(c.getBoundingClientRect().top))).size,
    low: Math.min(...[...el.children].map((c: any) => c.getBoundingClientRect().height)),
  }));
  check(r.over <= 0 && r.tops === 1 && r.low >= 40, `${where}: the tabs fit on one line, ${Math.round(r.low)} px high`);
}

const listMaps = async (): Promise<MapSummary[]> => (await fetch(`${base}/api/maps`)).json() as Promise<MapSummary[]>;
const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
maps = (await listMaps()).filter((m) => m.name !== TEST_MAP);

async function atHome(ann: Page) {
  // ---- with a mouse
  await ann.getByRole('tab', { name: 'Maps', exact: true }).click();
  const home = ann.locator('.home .library');
  check(names('realistic').length > 0, `the server has ${names('poster').length} poster and ${names('realistic').length} realistic maps`);
  for (const [name, id] of TABS) {
    await tab(home, name).click();
    check(same(await cards(home), names(id)), `home: ${name} lists its ${names(id).length} maps`);
    check((await tab(home, name).innerText()).endsWith(String(names(id).length)), `home: ${name} says how many`);
  }
  await tab(home, 'Realistic').click();
  await ann.mouse.move(5, 5);
  await ann.waitForTimeout(400);
  await ann.screenshot({ path: `${out}/maps-home.png` });

  // ---- from the keyboard
  await tab(home, 'Realistic').focus();
  const seen: string[] = [];
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End']) {
    await ann.keyboard.press(key);
    seen.push(await ann.evaluate(() => (document as any).activeElement.id.split('-').pop() + (document as any).activeElement.getAttribute('aria-selected')));
  }
  check(seen.join() === 'importedtrue,alltrue,importedtrue,alltrue,importedtrue', `home: arrows, Home and End turn the tabs (${seen.join()})`);
  await tab(home, 'All').click();
  await tab(home, 'All').focus();
  await ann.keyboard.press('Tab');
  check(await ann.evaluate(() => !!(document as any).activeElement.closest('.map')), 'home: Tab goes from the tabs to the first map');

  // ---- scrolled down, the tabs stay and another list begins at its top
  await home.locator('.map').last().scrollIntoViewIfNeeded();
  const inView = () => home.evaluate((el: any) => {
    const tabs = el.querySelector('.map-tabs').getBoundingClientRect(), box = el.closest('.pages, dialog').getBoundingClientRect(), first = el.querySelector('.map').getBoundingClientRect();
    return { tabs: tabs.top >= box.top - 1 && tabs.bottom <= box.bottom, first: first.top >= tabs.bottom - 1 && first.top < tabs.bottom + 40 };
  });
  check((await inView()).tabs, 'home: the tabs stay in view at the end of the list');
  await tab(home, 'Poster').click();
  const after = await inView();
  check(after.tabs && after.first, 'home: the next list begins at its first map');

  // ---- an import lands under a tab that shows it
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/sample-map.ts'], { stdio: 'ignore' });
  await ann.locator('.home .library input[type=file]').setInputFiles('test-output/sample-hills.glb');
  await home.getByLabel('Map name').fill(TEST_MAP);
  await home.getByRole('button', { name: 'Import map' }).click();
  await home.locator('.outcome .good').waitFor({ timeout: 60_000 });
  check((await tab(home, 'Imported').getAttribute('aria-selected')) === 'true' && (await cards(home)).some((n) => /tab test hills/i.test(n)), 'home: a new import is shown under Imported');
  const mine = home.locator('.map', { hasText: TEST_MAP });
  await mine.getByRole('button', { name: 'Delete' }).click();
  await mine.getByRole('button', { name: 'Delete for good?' }).click();
  await mine.waitFor({ state: 'detached' });
  check(true, 'home: the test map is deleted again');
}

async function inMatch(ann: Page) {
  // ---- the lobby
  await ann.getByRole('button', { name: 'Create a private room' }).click();
  await ann.getByRole('button', { name: 'Change map' }).click();
  const picker = ann.getByRole('dialog', { name: 'Choose a map' });
  await tab(picker, 'Realistic').click();
  await ann.waitForTimeout(300);
  await ann.screenshot({ path: `${out}/maps-lobby.png` });
  check(same(await cards(picker), names('realistic')), 'lobby: Realistic lists its maps');
  await tab(picker, 'Poster').click();
  const town = names('poster')[1]!;
  await picker.locator('.map', { hasText: town }).getByRole('button', { name: 'Choose' }).click();
  await ann.locator('.lobby-map h2', { hasText: town }).waitFor();
  check(!(await picker.isVisible()), `lobby: ${town} is chosen from its tab`);

  // ---- the host menu in a match
  await ann.locator('.lobby').getByRole('button', { name: 'Bots: more' }).click();
  await ann.getByRole('button', { name: 'Start' }).click();
  await ann.locator('.clock').waitFor({ timeout: 90_000 });
  await ann.waitForTimeout(500);
  await ann.keyboard.press('h');
  const menu = ann.locator('dialog.host-menu'), select = menu.locator('#host-map');
  await menu.waitFor();
  const listed = () => select.locator('option').allInnerTexts();
  const groups = () => select.locator('optgroup').evaluateAll((all: any[]) => all.map((g) => g.label));
  const picked = () => select.evaluate((s: any) => s.selectedOptions[0]?.text);
  await fits(menu, 'host menu');
  const everything = await listed();
  check(names('all').every((n) => everything.includes(n)) && (await groups()).slice(0, 2).join() === 'Poster,Realistic', 'host menu: All lists the kinds one after another');
  await tab(menu, 'Realistic').click();
  check((await picked()) === town && (await groups()).join() === 'Chosen now,Realistic', 'host menu: looking through a tab keeps the chosen map');
  check((await listed()).length === names('realistic').length + 1, 'host menu: Realistic lists its maps');
  const inn = names('realistic').at(-1)!;
  await select.selectOption({ label: inn });
  await ann.waitForTimeout(600);
  check((await picked()) === inn && (await groups()).join() === 'Realistic', `host menu: ${inn} is chosen for the next round`);
  await menu.locator('.map-tabs').scrollIntoViewIfNeeded();
  await ann.screenshot({ path: `${out}/maps-host.png` });
  await tab(menu, 'Realistic').focus();
  await ann.keyboard.press('ArrowLeft');
  check((await tab(menu, 'Poster').getAttribute('aria-selected')) === 'true' && (await picked()) === inn, 'host menu: the arrow keys turn the tabs');
  await ann.screenshot({ path: `${out}/maps-host-other.png` });

}

async function onPhone(bob: Page) {
  await bob.getByRole('tab', { name: 'Maps', exact: true }).tap();
  const small = bob.locator('.home .library');
  await fits(small, 'phone, home');
  await tab(small, 'Realistic').tap();
  check(same(await cards(small), names('realistic')), 'phone, home: a tap turns the tab');
  await small.locator('.map-tabs').scrollIntoViewIfNeeded();
  await bob.screenshot({ path: `${out}/maps-phone-home.png` });
  await bob.getByRole('tab', { name: 'Play', exact: true }).tap();
  await bob.getByRole('button', { name: 'Create a private room' }).tap();
  await bob.getByRole('button', { name: 'Change map' }).tap();
  const sheet = bob.getByRole('dialog', { name: 'Choose a map' });
  await fits(sheet, 'phone, lobby');
  await tab(sheet, 'Realistic').tap();
  await sheet.locator('.map').last().scrollIntoViewIfNeeded();
  await tab(sheet, 'Poster').tap();
  await bob.waitForTimeout(300);
  await bob.screenshot({ path: `${out}/maps-phone-lobby.png` });
  check(same(await cards(sheet), names('poster')), 'phone, lobby: the tabs are still in reach at the end of a list');
  for (const width of [360, 320]) {
    await bob.setViewportSize({ width, height: 740 });
    await fits(sheet, `phone ${width} wide, lobby`);
  }
}

await Promise.all([part('Ann', desk, atHome), part('Cat', desk, inMatch), part('Bob', phone, onPhone)]);
console.log(issues.length ? 'PROBLEMS:' : 'all good');
for (const i of new Set(issues)) console.log('  ', i);
await browser.close();
process.exit(issues.length ? 1 : 0);
