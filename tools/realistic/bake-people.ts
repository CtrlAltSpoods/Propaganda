/**
 * Bakes the realistic people from Microsoft Rocketbox (MIT licence) into the
 * people pack:
 *
 *   packs/people/<id>.glb          one character, desktop
 *   packs/people/<id>.lite.glb     the same for phones and Low quality
 *   packs/people/clips_<sex>.glb   the clips every character of that sex shares
 *   packs/hunters/<id>.glb         the body of a hunter model a player may pick, and its .lite.glb
 *
 *   npm run packs:bake people                           all of them, and the packs' index
 *   npx tsx tools/realistic/bake-people.ts [id ...]     only these characters
 *
 * A file's name says who it is: guest_m1 is a guest, drawn for props, with the
 * men's clips; hunter_f1 is a guard with the women's.
 *
 * The FBX files are read by three.js in Chrome, because that is the reader
 * this project already ships; nothing else needs installing. Rocketbox has no
 * jump, fall or landing, so those three are posed here from the standing pose.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Document } from '@gltf-transform/core';
import { cloneDocument, prune, resample, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { createServer } from 'vite';
import { PERSON } from '../../shared/constants.ts';
import { PACKS, rocketbox } from './fetch.ts';
import { createIo, writeVariant } from './kit.ts';
import type { ClipSpec, PersonSpec, Pose } from './people-page.ts';
import { bleed, dye, type Dye, flipGreen, greenLean, paintOver, type Patch, type Picture, shrink } from './people-textures.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(PACKS, 'people');
const urlOf = (path: string) => '/' + relative(ROOT, path).split('\\').join('/').split('/').map(encodeURIComponent).join('/');

interface Person {
  /** File name in the pack. */
  id: string;
  role: 'prop' | 'hunter';
  sex: 'm' | 'f';
  /** Folder under Assets/Avatars. */
  folder: string;
  /** Prefix of its texture files, such as m002. */
  code: string;
  parts: string[];
  /** Parts left out. Hunters carry a stamp, so a guard's pistol goes. */
  drop?: string[];
  /** Folder in the packs, when not people/. Files there are fetched only when somebody wears the model. */
  out?: string;
  /** A costume: the body's picture is redrawn as one cloth all over. */
  dye?: Dye;
  /** Another colour for the body's cloth, as red, green and blue parts of its brightness. Skin keeps its own. */
  cloth?: [number, number, number];
  /** Places on a part's pictures to paint over with plain cloth. */
  plain?: Record<string, Patch[]>;
}

const GUEST = ['body', 'head', 'opacity'];
export const PEOPLE: Person[] = [
  { id: 'guest_m1', role: 'prop', sex: 'm', folder: 'Adults/Male_Adult_01', code: 'm002', parts: GUEST },
  { id: 'guest_m2', role: 'prop', sex: 'm', folder: 'Adults/Male_Adult_03', code: 'm004', parts: GUEST },
  { id: 'guest_m3', role: 'prop', sex: 'm', folder: 'Adults/Male_Adult_08', code: 'm014', parts: GUEST },
  { id: 'guest_f1', role: 'prop', sex: 'f', folder: 'Adults/Female_Adult_02', code: 'f002', parts: GUEST },
  { id: 'guest_f2', role: 'prop', sex: 'f', folder: 'Adults/Female_Adult_09', code: 'f009', parts: GUEST },
  { id: 'guest_f3', role: 'prop', sex: 'f', folder: 'Professions/Business_Female_03', code: 'f016', parts: GUEST,
    // Her suit is scanned in the brown of skin, and in bright sun she looked undressed.
    cloth: [0.5, 0.72, 0.98] },
  { id: 'hunter_m1', role: 'hunter', sex: 'm', folder: 'Professions/Security_Male_01', code: 'm171', parts: ['body', 'head', 'equipment'] },
  { id: 'hunter_f1', role: 'hunter', sex: 'f', folder: 'Professions/Security_Female_01', code: 'f170', parts: ['body', 'head', 'hat'], drop: ['pistol'] },
];

/**
 * Bodies of the hunter models that are not made in code (client/render/hunters).
 * The Constable is a Rocketbox officer. The Gander and the Gorilla are costumes:
 * a body without its head, dyed to white fleece or black fur, which the game
 * tops with the mascot's head.
 */
/**
 * The scanned officer wears a real country's flag on one sleeve and a real
 * police force's badge on the other. The game shows no real countries or
 * forces, so both are painted over, on the costumes made from this body too.
 */
const NO_INSIGNIA = { body: [{ x: 0.108, y: 0.496, w: 0.074, h: 0.054 }, { x: 0.812, y: 0.49, w: 0.076, h: 0.077 }] };
// The officer's own body, because long sleeves, trousers and boots make the better suit.
const COSTUME = { sex: 'm' as const, folder: 'Professions/Police_Male_01', code: 'm220', parts: ['body'], drop: ['head', 'equipment', 'pistol'], plain: NO_INSIGNIA };
export const HUNTER_BODIES: Person[] = [
  { id: 'police', role: 'hunter', sex: 'm', folder: 'Professions/Police_Male_01', code: 'm220', parts: ['body', 'head', 'equipment'], drop: ['pistol'], out: 'hunters', plain: NO_INSIGNIA },
  { id: 'gander', role: 'hunter', ...COSTUME, out: 'hunters', dye: 'fleece' },
  { id: 'gorilla', role: 'hunter', ...COSTUME, out: 'hunters', dye: 'fur' },
];

/** Clip name in the game to its Rocketbox file; {s} is the sex. */
const RECORDED = { idle: 'static/{s}_idle_neutral_01', walk: 'xy/{s}_walk_neutral', run: 'xy/{s}_run_fast_01' };

const L = 'Bip01_L_', R = 'Bip01_R_';
/** Made-up clips: turns in degrees about the character's own axes (x its left, y up, z its front). */
const POSED: Record<string, { seconds: number; poses: Pose[] }> = {
  // Going up: one knee drawn up, the other leg trailing.
  jump: {
    seconds: 1,
    poses: [{
      turns: [
        ['Bip01_Spine', 'x', 8],
        [`${L}Thigh`, 'x', -58], [`${L}Calf`, 'x', 80],
        [`${R}Thigh`, 'x', 12], [`${R}Calf`, 'x', 28], [`${R}Foot`, 'x', 25],
        [`${L}UpperArm`, 'x', 30], [`${L}Forearm`, 'x', -25],
        [`${R}UpperArm`, 'x', -45], [`${R}Forearm`, 'x', -45],
      ],
    }],
  },
  // Coming down: arms out for balance, legs reaching for the floor, with a slow flail.
  fall: {
    seconds: 0.9,
    poses: [
      {
        turns: [
          ['Bip01_Spine', 'x', 5],
          [`${L}Thigh`, 'x', -24], [`${L}Calf`, 'x', 38], [`${L}Foot`, 'x', 22],
          [`${R}Thigh`, 'x', -6], [`${R}Calf`, 'x', 26], [`${R}Foot`, 'x', 22],
          [`${L}UpperArm`, 'z', 52], [`${L}Forearm`, 'z', 14],
          [`${R}UpperArm`, 'z', -64], [`${R}Forearm`, 'z', -10],
        ],
      },
      {
        turns: [
          ['Bip01_Spine', 'x', 5],
          [`${L}Thigh`, 'x', -8], [`${L}Calf`, 'x', 26], [`${L}Foot`, 'x', 22],
          [`${R}Thigh`, 'x', -22], [`${R}Calf`, 'x', 38], [`${R}Foot`, 'x', 22],
          [`${L}UpperArm`, 'z', 66], [`${L}Forearm`, 'z', 10],
          [`${R}UpperArm`, 'z', -50], [`${R}Forearm`, 'z', -14],
        ],
      },
    ],
  },
  // Touching down: knees bent, feet flat, hips lowered to keep them on the floor.
  land: {
    seconds: 1,
    poses: [{
      grounded: true,
      turns: [
        ['Bip01_Spine', 'x', 22],
        [`${L}Thigh`, 'x', -52], [`${L}Calf`, 'x', 96], [`${L}Foot`, 'x', -44],
        [`${R}Thigh`, 'x', -52], [`${R}Calf`, 'x', 96], [`${R}Foot`, 'x', -44],
        [`${L}UpperArm`, 'x', -22], [`${L}UpperArm`, 'z', 12],
        [`${R}UpperArm`, 'x', -22], [`${R}UpperArm`, 'z', -12],
      ],
    }],
  },
};

/** Longest side of the pictures: the body's, and everything else's (head, hair, hat), which covers far less skin and cloth. */
interface Sizes { body: number; rest: number; quality: number; keep: number }
const VARIANTS: Record<'desktop' | 'lite', Sizes> = {
  desktop: { body: 2048, rest: 1024, quality: 200, keep: 1 },
  // Phones draw the same people from fewer triangles and smaller pictures.
  lite: { body: 1024, rest: 512, quality: 150, keep: 0.6 },
};

/**
 * Rocketbox normal maps have green pointing up the picture, as glTF wants.
 * The bake measures every map it reads and stops if the library as a whole
 * says otherwise; single maps with painted-in detail can measure either way.
 */
const GREEN_POINTS_UP = true;

function tga(path: string): Picture {
  const bytes = readFileSync(path);
  const t = new TGALoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) as unknown as { data: Uint8Array; width: number; height: number };
  return { data: t.data, width: t.width, height: t.height };
}

/** Gives cloth another colour. Skin is redder or brighter than the cloth here, which tells them apart. */
function recolour(p: Picture, [r, g, b]: [number, number, number]): Picture {
  const data = new Uint8Array(p.data);
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i]!, green = data[i + 1]!, blue = data[i + 2]!;
    // Pale skin is no redder, but brighter than her suit ever is.
    const cloth = Math.min(1, Math.max(0, (0.38 - (red - blue) / Math.max(red, 1)) / 0.08)) * Math.min(1, Math.max(0, (185 - red) / 15));
    const light = 0.3 * red + 0.59 * green + 0.11 * blue;
    for (const [k, part] of [r, g, b].entries()) data[i + k] = Math.min(255, data[i + k]! * (1 - cloth) + light * part * cloth);
  }
  return { ...p, data };
}

const raw = (p: Picture) => sharp(p.data, { raw: { width: p.width, height: p.height, channels: 4 } });

async function png(p: Picture, side: number, alpha: boolean): Promise<Uint8Array> {
  if (alpha) {
    // Hair: shrunk by hand, because a resize in sharp blackens what lies under clear pixels.
    const small = bleed(shrink(p, Math.max(1, Math.round(Math.max(p.width, p.height) / side))), 12);
    return new Uint8Array(await raw(small).png().toBuffer());
  }
  const k = Math.min(1, side / Math.max(p.width, p.height));
  return new Uint8Array(await raw(p).removeAlpha().resize(Math.round(p.width * k), Math.round(p.height * k), { kernel: 'lanczos3' }).png().toBuffer());
}

/** glTF counts a picture's rows from the top, three.js from the bottom. */
function flipV(doc: Document): void {
  const done = new Set<unknown>();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute('TEXCOORD_0');
      if (!uv || done.has(uv)) continue;
      done.add(uv);
      const a = uv.getArray()!.slice();
      for (let i = 1; i < a.length; i += 2) a[i] = 1 - a[i]!;
      uv.setArray(a);
    }
  }
}

const mb = (n: number) => (n / 1048576).toFixed(2);
const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

const server = await createServer({ root: ROOT, configFile: false, server: { port: 5198, fs: { strict: false } }, logLevel: 'warn' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log(`[page] ${m.text()}`); });
page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
await page.goto(`http://localhost:${server.config.server.port}/tools/realistic/people.html`);
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 });
const io = await createIo();
const call = <S, T>(fn: string, spec: S) => page.evaluate(([f, s]) => (window as unknown as Record<string, (s: S) => Promise<T>>)[f as string]!(s as S), [fn, spec] as const);

async function source(p: Person): Promise<{ fbx: string; textures: string }> {
  const name = p.folder.split('/')[1]!;
  const base = `Assets/Avatars/${p.folder}`;
  const [fbx] = await rocketbox(name, 'person', [
    `${base}/Export/${name}.fbx`,
    ...p.parts.flatMap((part) => [`${base}/Textures/${p.code}_${part}_color.tga`, ...(part === 'opacity' ? [] : [`${base}/Textures/${p.code}_${part}_normal.tga`])]),
  ]);
  return { fbx: fbx!, textures: join(dirname(dirname(fbx!)), 'Textures') };
}


// ---- the clips each sex shares
for (const sex of ['m', 'f'] as const) {
  // Asked for single characters only: the clips of the last bake stay as they are.
  if (only.length && existsSync(join(OUT, `clips_${sex}.glb`))) continue;
  const owner = PEOPLE.find((p) => p.sex === sex)!;
  const recorded: Record<string, string> = {};
  for (const [clip, pattern] of Object.entries(RECORDED)) {
    const file = pattern.replace('{s}', sex);
    const [local] = await rocketbox(file.split('/')[1]!, 'animation', [`Assets/Animations/all_animations_max_motextr_${file}.max.fbx`]);
    recorded[clip] = urlOf(local!);
  }
  const spec: ClipSpec = { fbx: urlOf((await source(owner)).fbx), recorded, posed: POSED, fps: 24, longest: 6 };
  type Stride = { seconds: number; pace: number; lead: number };
  const { glb, report } = await call<ClipSpec, { glb: string; report: { hip: number; walk: Stride; run: Stride } }>('clips', spec);
  console.log(`clips_${sex}`, JSON.stringify(report));
  const doc = await io.readBinary(new Uint8Array(Buffer.from(glb, 'base64')));
  await doc.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }));
  // The game reads how the clips stride from here (Stride in client/render/people.ts).
  doc.getRoot().listScenes()[0]!.setExtras({
    stride: {
      walkPace: report.walk.pace, runPace: report.run.pace, walkSeconds: report.walk.seconds, runSeconds: report.run.seconds,
      walkLead: report.walk.lead, runLead: report.run.lead,
    },
  });
  const { bytes } = await writeVariant(io, doc, join(OUT, `clips_${sex}.glb`), { textureSize: 4, quality: 1, sharpNormals: false });
  console.log(`  ${mb(bytes)} MB`);
}

// ---- the characters
const green = { up: 0, down: 0 };
for (const p of [...PEOPLE, ...HUNTER_BODIES]) {
  // Not asked for this time: what the last bake wrote stays.
  if (only.length && !only.includes(p.id)) continue;
  const { fbx, textures } = await source(p);
  // Nobody stands taller than the hit box; the shortest are let be a little shorter.
  const spec: PersonSpec = { fbx: urlOf(fbx), parts: p.parts, drop: p.drop ?? [], minHeight: PERSON.height - 0.11, maxHeight: PERSON.height };
  if (p.dye && p.drop?.length) {
    // A costume's body has lost its head, so it is sized as the whole character would be, not by its own height.
    type Size = { report: { natural: number; height: number } };
    const whole = await call<PersonSpec, Size>('convert', { ...spec, parts: [...p.parts, ...p.drop], drop: [] });
    const cut = await call<PersonSpec, Size>('convert', spec);
    spec.minHeight = spec.maxHeight = cut.report.natural * (whole.report.height / whole.report.natural);
  }
  const { glb, report } = await call<PersonSpec, { glb: string; report: { height: number } }>('convert', spec);
  console.log(p.id, JSON.stringify(report));
  const base = await io.readBinary(new Uint8Array(Buffer.from(glb, 'base64')));
  // No dedup here: the materials are alike until they get their pictures, and would be merged into one.
  await base.transform(weld(), prune());
  flipV(base);

  const pictures = new Map<string, { colour: Picture; normal?: Picture }>();
  for (const part of p.parts) {
    const plain = p.plain?.[part] ?? [];
    const scanned = paintOver(tga(join(textures, `${p.code}_${part}_color.tga`)), plain);
    const colour = part !== 'body' ? scanned : p.dye ? dye(scanned, p.dye) : p.cloth ? recolour(scanned, p.cloth) : scanned;
    if (part === 'opacity') {
      pictures.set(part, { colour });
      continue;
    }
    let normal = paintOver(tga(join(textures, `${p.code}_${part}_normal.tga`)), plain);
    const lean = greenLean(await (async () => {
      // Judged at a size where one pixel's noise does not drown the shape.
      const k = 512 / Math.max(normal.width, normal.height);
      const { data, info } = await raw(normal).resize(Math.round(normal.width * k), Math.round(normal.height * k)).raw().toBuffer({ resolveWithObject: true });
      return { data: new Uint8Array(data), width: info.width, height: info.height };
    })());
    console.log(`  ${part} normal map: slopes misfit by ${lean.up.toFixed(0)} with green up, ${lean.down.toFixed(0)} with green down`);
    green.up += lean.up;
    green.down += lean.down;
    if (!GREEN_POINTS_UP) normal = flipGreen(normal);
    pictures.set(part, { colour, normal });
  }

  for (const [variant, v] of Object.entries(VARIANTS) as ['desktop' | 'lite', Sizes][]) {
    const doc = cloneDocument(base);
    for (const material of doc.getRoot().listMaterials()) {
      const part = material.getName();
      const set = pictures.get(part);
      if (!set) throw new Error(`No pictures for ${part}`);
      const hair = part === 'opacity';
      const full = part === 'body' ? v.body : v.rest;
      // A dyed body is one cloth all over, which a small picture holds as well.
      const side = p.dye ? v.rest / 2 : full;
      material.setBaseColorTexture(doc.createTexture(`${part}_colour`).setMimeType('image/png').setImage(await png(set.colour, side, hair)));
      // Folds and seams are broad shapes: half the colour's size shows them as well.
      if (set.normal) material.setNormalTexture(doc.createTexture(`${part}_normal`).setMimeType('image/png').setImage(await png(set.normal, full / 2, false)));
      material.setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(p.dye ? 0.97 : 0.8).setMetallicFactor(0);
      if (hair) material.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
    }
    // Also drops the stand-in picture the page exported.
    await doc.transform(...(v.keep < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: v.keep, error: 0.002 })] : []), prune());
    for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) if (!prim.getAttribute('TEXCOORD_0')) throw new Error(`${p.id} has a mesh without texture coordinates.`);
    const folder = p.out ? join(PACKS, p.out) : OUT;
    mkdirSync(folder, { recursive: true });
    const path = join(folder, variant === 'lite' ? `${p.id}.lite.glb` : `${p.id}.glb`);
    const { bytes, textures: textureBytes } = await writeVariant(io, doc, path, { textureSize: 4096, quality: v.quality, sharpNormals: false });
    const triangles = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, prim) => n + (prim.getIndices()?.getCount() ?? 0) / 3, 0);
    console.log(`  ${variant}: ${mb(bytes)} MB, pictures ${mb(textureBytes)} MB, ${triangles} triangles`);
  }
}

if (green.up + green.down > 0) {
  console.log(`Normal maps altogether: misfit ${green.up.toFixed(0)} with green up, ${green.down.toFixed(0)} with green down`);
  if ((green.up < green.down) !== GREEN_POINTS_UP) throw new Error('The normal maps measure the other way round from GREEN_POINTS_UP. Look at one before changing it.');
}
// What a player downloads: the clips, and one variant of everybody.
const files = readdirSync(OUT).filter((n) => n.endsWith('.glb'));
const weigh = (keep: (name: string) => boolean) => files.filter(keep).reduce((n, name) => n + statSync(join(OUT, name)).size, 0);
const clipBytes = weigh((n) => n.startsWith('clips_'));
console.log(`All people: desktop ${mb(clipBytes + weigh((n) => !n.startsWith('clips_') && !n.endsWith('.lite.glb')))} MB, lite ${mb(clipBytes + weigh((n) => n.endsWith('.lite.glb')))} MB, of which clips ${mb(clipBytes)} MB`);

await browser.close();
await server.close();
