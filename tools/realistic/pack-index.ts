/**
 * Checks the baked files in `packs/` and writes `packs/index.json`, which tells
 * the server and the client what there is. A folder with a map.glb is a map:
 * its id is the folder's name, its title the name of the GLB's scene.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Json, readContainer } from '../../shared/maps/glb-file.ts';
import { triangleCount } from '../../shared/maps/glb-geometry.ts';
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

const meshTriangles = (json: Json, mesh: number): number => json.meshes[mesh].primitives.reduce((n: number, p: Json) => n + triangleCount(json, p), 0);

/** What, besides pictures and simpler models, differs between two files of one map; null if nothing does. */
export function sceneDifference(full: Json, lite: Json): string | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(full.scenes, lite.scenes)) return 'the scene itself, or its extras';
  if (!same(full.extensions?.KHR_lights_punctual, lite.extensions?.KHR_lights_punctual)) return 'the lamps';
  if (full.nodes.length !== lite.nodes.length) return `${full.nodes.length} objects against ${lite.nodes.length}`;
  const look = (json: Json, p: Json) => {
    const m = json.materials?.[p.material] ?? {}, { baseColorFactor, metallicFactor, roughnessFactor } = m.pbrMetallicRoughness ?? {};
    return [p.mode, m.name, m.alphaMode, m.doubleSided, baseColorFactor, metallicFactor, roughnessFactor];
  };
  // Where a model's many copies stand is a list by number, and numbers shift when a simpler model shares fewer lists.
  const copies = (json: Json, node: Json) => {
    const list = node.extensions?.EXT_mesh_gpu_instancing?.attributes as Record<string, number> | undefined;
    return list ? { ...node, extensions: { ...node.extensions, EXT_mesh_gpu_instancing: Object.entries(list).map(([name, at]) => { const { count, type, componentType, normalized } = json.accessors[at]; return [name, count, type, componentType, normalized]; }) } } : node;
  };
  for (const [i, a] of full.nodes.entries()) {
    const b = lite.nodes[i], name = String(a.name ?? `object ${i}`);
    const { mesh: meshA, ...restA } = a, { mesh: meshB, ...restB } = b;
    if (!same(copies(full, restA), copies(lite, restB)) || (meshA === undefined) !== (meshB === undefined)) return `"${name}" has another name, place or contents`;
    if (meshA === undefined) continue;
    const pa = full.meshes[meshA].primitives as Json[], pb = lite.meshes[meshB].primitives as Json[];
    if (!same(pa.map((p) => look(full, p)), pb.map((p) => look(lite, p)))) return `"${name}" is made of other materials`;
    const na = meshTriangles(full, meshA), nb = meshTriangles(lite, meshB);
    if (nb > na) return `"${name}" is drawn with more triangles in the lite file`;
    if (nb === 0 && na > 0) return `"${name}" is empty in the lite file`;
  }
  return null;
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
    return { json, ...(await parseGlbMap(bytes, { id, name: entry.name, glbUrl: '', packed: true, checkAll: true })) };
  };
  const lite = await read(entry.lite), full = await read(entry.file);
  const a = full.map.triangles!, b = lite.map.triangles!;
  if (JSON.stringify(full.map.def) !== JSON.stringify(lite.map.def) || !sameTriangles(a, b)) {
    throw new Error(`${id}: the two variants differ in their walls, props or starting places, so players on them would collide with different walls.`);
  }
  // The lite file may draw a model with fewer triangles. Everything else in the scene is the same.
  const other = sceneDifference(full.json, lite.json);
  if (other) throw new Error(`${id}: the two variants show different things: ${other}.`);
  const drawn = (json: Json) => Math.round(json.nodes.reduce((n: number, node: Json) => n + (node.mesh === undefined || /^COL_/.test(node.name ?? '') ? 0 : meshTriangles(json, node.mesh)), 0) / 1000);
  say(`  ${id}: draws ${drawn(full.json)} thousand triangles, lite ${drawn(lite.json)} thousand`);
  if (full.map.def.look.style !== 'realistic') say(`  ${id}: its look.style is "${full.map.def.look.style}", not "realistic"`);
  for (const w of full.warnings) say(`  ${id}: ${w}`);
  return entry;
}

/** Whether two lists hold the same triangles in the same order. Packing a file may start a triangle at another of its corners, which moves no wall. */
export function sameTriangles(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 9) {
    if (![0, 3, 6].some((turn) => [0, 1, 2, 3, 4, 5, 6, 7, 8].every((k) => a[i + k] === b[i + ((k + turn) % 9)]))) return false;
  }
  return true;
}
