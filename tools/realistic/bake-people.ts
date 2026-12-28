/**
 * Bakes realistic people from Microsoft Rocketbox (MIT licence) into GLB
 * files the game can animate:
 *
 *   client/public/packs/people/<id>.glb        desktop
 *   client/public/packs/people/<id>.lite.glb   phones and Low quality
 *
 *   npx tsx tools/realistic/bake-people.ts
 *
 * The FBX files are read by three.js in Chrome, because that is the reader
 * this project already ships; nothing else needs installing.
 */
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { rocketbox } from './fetch.ts';
import { createIo, writeVariant } from './kit.ts';
import type { PersonSpec } from './people-page.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'client', 'public', 'packs', 'people');
const urlOf = (path: string) => '/' + relative(ROOT, path).split('\\').join('/').split('/').map(encodeURIComponent).join('/');

interface Person {
  /** File name in the pack. */
  id: string;
  /** Folder under Assets/Avatars. */
  folder: string;
  /** Prefix of its texture files, such as m002. */
  code: string;
  parts: string[];
  sex: 'm' | 'f';
}

const PEOPLE: Person[] = [
  { id: 'guest_m1', folder: 'Adults/Male_Adult_01', code: 'm002', parts: ['body', 'head', 'opacity'], sex: 'm' },
  { id: 'hunter_m1', folder: 'Professions/Security_Male_01', code: 'm171', parts: ['body', 'head', 'equipment'], sex: 'm' },
];

/** Clip name in the game to its Rocketbox file. */
const CLIPS = { idle: 'static/{s}_idle_neutral_01', walk: 'xy/{s}_walk_neutral', run: 'xy/{s}_run_neutral' };

const server = await createServer({ root: ROOT, configFile: false, server: { port: 5198, fs: { strict: false } }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log(`[page] ${m.text()}`); });
page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
await page.goto(`http://localhost:${server.config.server.port}/tools/realistic/people.html`);
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 });
const io = await createIo();

for (const p of PEOPLE) {
  const name = p.folder.split('/')[1]!;
  const base = `Assets/Avatars/${p.folder}`;
  const [fbx] = await rocketbox(name, 'person', [
    `${base}/Export/${name}.fbx`,
    ...p.parts.flatMap((part) => [`${base}/Textures/${p.code}_${part}_color.tga`, ...(part === 'opacity' ? [] : [`${base}/Textures/${p.code}_${part}_normal.tga`])]),
  ]);
  const tga = (part: string, kind: string) => urlOf(join(dirname(dirname(fbx!)), 'Textures', `${p.code}_${part}_${kind}.tga`));
  const clips: Record<string, string> = {};
  for (const [clip, pattern] of Object.entries(CLIPS)) {
    const file = pattern.replace('{s}', p.sex);
    const [local] = await rocketbox(file.split('/')[1]!, 'animation', [`Assets/Animations/all_animations_max_motextr_${file}.max.fbx`]);
    clips[clip] = urlOf(local!);
  }
  const spec: PersonSpec = {
    fbx: urlOf(fbx!),
    textures: Object.fromEntries(p.parts.map((part) => [part, { color: tga(part, 'color'), ...(part !== 'opacity' && { normal: tga(part, 'normal') }) }])),
    clips,
    textureSize: 1024,
    flipNormalGreen: false,
  };
  const { glb, report } = await page.evaluate((s) => (window as unknown as { convert(s: PersonSpec): Promise<{ glb: string; report: unknown }> }).convert(s), spec);
  console.log(p.id, JSON.stringify(report));
  const doc = await io.readBinary(new Uint8Array(Buffer.from(glb, 'base64')));
  const desktop = await writeVariant(io, doc, join(OUT, `${p.id}.glb`), { textureSize: 1024, quality: 200, sharpNormals: false });
  const lite = await writeVariant(io, doc, join(OUT, `${p.id}.lite.glb`), { textureSize: 512, quality: 128, sharpNormals: false });
  console.log(`  desktop ${(desktop.bytes / 1048576).toFixed(2)} MB, lite ${(lite.bytes / 1048576).toFixed(2)} MB`);
}

await browser.close();
await server.close();
