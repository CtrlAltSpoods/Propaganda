/**
 * Checks the baked files in `packs/` and writes `packs/index.json`, which tells
 * the server and the client what there is. A folder with a map.glb is a map:
 * its id is the folder's name, its title the name of the GLB's scene.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readContainer } from '../../shared/maps/glb-file.ts';
import { parseGlbMap } from '../../shared/maps/glb.ts';
import { builtinMap } from '../../shared/maps/index.ts';
import { type PackedMap, type PackIndex, peopleFiles, readPackIndex } from '../../shared/packs.ts';

const MB = 1048576;
/** Download budgets in MB from docs/REALISTIC.md: desktop, lite. */
const BUDGET = { map: [35, 12], people: [12, 7] } as const;

export async function writeIndex(dir: string, say: (line: string) => void = console.log): Promise<PackIndex> {
  const files: PackIndex['files'] = {};
  const maps: PackedMap[] = [];
  const folders = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
  for (const folder of folders) {
    for (const name of readdirSync(join(dir, folder)).filter((n) => n.endsWith('.glb')).sort()) {
      const bytes = readFileSync(join(dir, folder, name));
      files[`${folder}/${name}`] = { hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16), bytes: bytes.length };
    }
    if (files[`${folder}/map.glb`]) maps.push(await checkMap(dir, folder, say));
  }
  const index: PackIndex = { version: 1, maps, files };
  if (!readPackIndex(index)) throw new Error('A pack has a name the game cannot use: folders are lower case letters, digits, - and _.');

  const weigh = (what: string, names: string[], budget: number) => {
    const size = names.reduce((n, name) => n + files[name]!.bytes, 0) / MB;
    say(`  ${what}: ${size.toFixed(1)} MB${size > budget ? `, OVER its budget of ${budget} MB` : ''}`);
  };
  for (const m of maps) {
    weigh(`${m.name} (${m.id})`, [m.file], BUDGET.map[0]);
    weigh(`${m.name} (${m.id}), lite`, [m.lite], BUDGET.map[1]);
  }
  weigh('People', peopleFiles(index, false), BUDGET.people[0]);
  weigh('People, lite', peopleFiles(index, true), BUDGET.people[1]);
  writeFileSync(join(dir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return index;
}

/** Reads both variants as the game will, because a fault found here costs nobody a round. */
async function checkMap(dir: string, id: string, say: (line: string) => void): Promise<PackedMap> {
  if (builtinMap(id)) throw new Error(`${id}: another built-in map has this id.`);
  const entry = { id, name: '', file: `${id}/map.glb`, lite: `${id}/map.lite.glb` };
  if (!existsSync(join(dir, entry.lite))) throw new Error(`${id}: there is no map.lite.glb beside map.glb.`);
  const read = async (name: string) => {
    const bytes = new Uint8Array(readFileSync(join(dir, name)));
    const { json } = readContainer(bytes);
    entry.name = String(json.scenes?.[json.scene ?? 0]?.name ?? '').trim();
    if (!entry.name) throw new Error(`${id}: the scene in ${name} has no name to use as the map's title.`);
    return parseGlbMap(bytes, { id, name: entry.name, glbUrl: '', packed: true, checkAll: true });
  };
  const lite = await read(entry.lite), full = await read(entry.file);
  const a = full.map.triangles!, b = lite.map.triangles!;
  if (JSON.stringify(full.map.def) !== JSON.stringify(lite.map.def) || a.length !== b.length || a.some((v, i) => v !== b[i])) {
    throw new Error(`${id}: the two variants differ in more than their textures, so players on them would collide with different walls.`);
  }
  if (full.map.def.look.style !== 'realistic') say(`  ${id}: its look.style is "${full.map.def.look.style}", not "realistic"`);
  for (const w of full.warnings) say(`  ${id}: ${w}`);
  return entry;
}
