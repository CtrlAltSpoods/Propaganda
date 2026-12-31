/**
 * The packs are the baked files of the realistic map style. They are too big
 * for git, so they live in a GitHub release, and packs.lock.json names the
 * release and the checksum of its one file, packs.tar.
 *
 *   npm run packs        fills packs/ from the release
 *   npm run packs:bake   bakes packs/ on this computer instead
 *
 * Baking takes names, to do only some of it: `npm run packs:bake people`,
 * `npm run packs:bake room` for the test room, which is never published, or
 * `npm run packs:bake index` to list what is in packs/ already.
 *
 * The Dockerfile runs this file by itself, without node_modules, so everything
 * outside bake() may use only Node's own modules and types that can be erased.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = join(ROOT, 'packs');
/** Says which release packs/ was filled from. */
const STAMP = join(PACKS, '.sha256');
const RELEASES = 'https://github.com/CtrlAltSpoods/Propaganda/releases/download';

async function download(): Promise<void> {
  const lock = JSON.parse(readFileSync(join(ROOT, 'packs.lock.json'), 'utf8')) as { tag: string | null; sha256: string | null };
  if (!lock.tag || !lock.sha256) {
    mkdirSync(PACKS, { recursive: true });
    console.log('No packs are published yet, so realistic maps are left out.');
    return;
  }
  if (existsSync(STAMP) && readFileSync(STAMP, 'utf8') === lock.sha256) {
    console.log(`packs/ already holds ${lock.tag}.`);
    return;
  }
  // Never throw away files somebody baked here.
  if (existsSync(join(PACKS, 'index.json')) && !existsSync(STAMP)) {
    throw new Error('packs/ holds files baked on this computer. Move or delete that folder first.');
  }

  const url = `${RELEASES}/${lock.tag}/packs.tar`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The packs could not be downloaded (${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const sum = createHash('sha256').update(bytes).digest('hex');
  if (sum !== lock.sha256) throw new Error(`packs.tar does not match packs.lock.json: expected ${lock.sha256}, got ${sum}.`);

  const fresh = join(ROOT, 'packs.new');
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(fresh);
  writeFileSync(join(fresh, 'packs.tar'), bytes);
  // Inside the folder, because some versions of tar read "D:" in a path as a computer's name.
  execFileSync('tar', ['-xf', 'packs.tar'], { cwd: fresh, stdio: 'inherit' });
  rmSync(join(fresh, 'packs.tar'));
  for (const name of ['index.json', 'ASSETS.md']) if (!existsSync(join(fresh, name))) throw new Error(`packs.tar has no ${name}.`);
  writeFileSync(join(fresh, '.sha256'), lock.sha256);
  rmSync(PACKS, { recursive: true, force: true });
  renameSync(fresh, PACKS);
  console.log(`packs/ now holds ${lock.tag}, ${(bytes.length / 1048576).toFixed(1)} MB.`);
}

/** The script that bakes each pack. */
const BAKES: Record<string, string> = { people: 'bake-people.ts', hotel: 'hotel.ts', castle: 'castle.ts', antarctic: 'antarctic.ts', nightmarket: 'nightmarket.ts', spacestation: 'spacestation.ts', roadhouse: 'roadhouse.ts', themepark: 'themepark.ts', salvage: 'salvage.ts', hospital: 'hospital.ts', tomb: 'tomb.ts', wildwest: 'wildwest.ts', mall: 'mall.ts', arcade: 'arcade.ts', room: 'bake-room.ts' };
/** Where bake scripts wrote before packs/ existed. Files left there would be used instead of fresh ones, and built into the client. */
const OLD = join(ROOT, 'client', 'public', 'packs');

/** Bakes packs into packs/ and writes packs/index.json. */
async function bake(names: string[]): Promise<void> {
  const script = (name: string) => join(ROOT, 'tools', 'realistic', BAKES[name] ?? '');
  const unknown = names.find((n) => n !== 'index' && !Object.hasOwn(BAKES, n));
  if (unknown) throw new Error(`There is no pack called ${unknown}. Choose from ${Object.keys(BAKES).join(', ')} and index.`);
  if (existsSync(OLD) && readdirSync(OLD).length) throw new Error('client/public/packs holds files from an older bake, which would hide the new ones. Move or delete that folder first.');
  mkdirSync(PACKS, { recursive: true });
  for (const name of names.length ? names.filter((n) => n !== 'index') : ['people', 'hotel', 'castle', 'antarctic', 'nightmarket', 'spacestation', 'roadhouse', 'themepark', 'salvage', 'hospital', 'tomb', 'wildwest', 'mall', 'arcade']) {
    if (!existsSync(script(name))) {
      console.log(`${name}: left out, because tools/realistic/${BAKES[name]} is not written yet`);
      continue;
    }
    console.log(`Baking ${name}`);
    execFileSync(process.execPath, ['--import', 'tsx', script(name)], { cwd: ROOT, stdio: 'inherit' });
  }
  const { writeIndex } = await import('./realistic/pack-index.ts');
  const index = await writeIndex(PACKS);
  // The licences travel with the files: Rocketbox's asks for its notice in every copy.
  copyFileSync(join(ROOT, 'docs', 'ASSETS.md'), join(PACKS, 'ASSETS.md'));
  // No longer what the release holds.
  rmSync(STAMP, { force: true });
  console.log(`packs/index.json lists ${index.maps.length} maps and ${Object.keys(index.files).length} files.`);
}

try {
  await (process.argv[2] === 'bake' ? bake(process.argv.slice(3)) : download());
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
