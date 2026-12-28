/**
 * The packs are the baked files of the realistic map style. They are too big
 * for git, so they live in a GitHub release, and packs.lock.json names the
 * release and the checksum of its one file, packs.tar.
 *
 *   npm run packs        fills packs/ from the release
 *   npm run packs:bake   bakes packs/ on this computer instead
 *
 * The Dockerfile runs this file by itself, without node_modules, so everything
 * outside bake() may use only Node's own modules and types that can be erased.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
  if (!existsSync(join(fresh, 'index.json'))) throw new Error('packs.tar has no index.json.');
  writeFileSync(join(fresh, '.sha256'), lock.sha256);
  rmSync(PACKS, { recursive: true, force: true });
  renameSync(fresh, PACKS);
  console.log(`packs/ now holds ${lock.tag}, ${(bytes.length / 1048576).toFixed(1)} MB.`);
}

/** Part `part/packs` fills this in: bake every pack into packs/ and write packs/index.json. */
async function bake(): Promise<void> {
  throw new Error('Baking all packs is not written yet. Until then use tools/realistic/bake-room.ts and bake-people.ts.');
}

try {
  await (process.argv[2] === 'bake' ? bake() : download());
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
