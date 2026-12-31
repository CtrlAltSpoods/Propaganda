import { GLB_LIMITS, SETTING_LIMITS } from '../constants.ts';
import { getProp, PROPS } from '../props/catalog.ts';
import { createRng } from '../rng.ts';
import type { LoadedMap, MapDef, MapLook, PropChoices, PropDef, PropPlacement, Spawn, Vec3, Weather } from '../types.ts';
import { applyPropChoices } from './glb-assets.ts';
import { checkGltf, type Gltf, INSTANCING, type Json, MapImportError, readContainer } from './glb-file.ts';
import { type FloorSpot, floorsUnder, openFloor } from './glb-floor.ts';
import { GeometryReader, isSurface, triangleCount } from './glb-geometry.ts';
import { apply, compose, facingYaw, kindOfName, matrixFacing, matrixYaw, type Mat4, multiply, nodeKeys, parsePropName, sunNode, turnMatrix, walkScene } from './glb-nodes.ts';

export { MapImportError } from './glb-file.ts';

const MAX_PROPS = 2000;
const MAX_PROP_TYPES = 400;
const PROP_SPAWNS = 16;
const HUNTER_SPAWNS = 8;

const DEFAULT_LOOK: MapLook = {
  style: 'natural', exposure: 1,
  skyTop: '#4f86c6', skyHorizon: '#dbe6ee', fog: '#dbe6ee', fogNear: 60, fogFar: 400,
  sunColor: '#fff4e0', sunIntensity: 3, sunDir: [0.45, 1, 0.35],
  ambientSky: '#cfe0f2', ambientGround: '#7d766a', ambientIntensity: 1,
};

/** A mesh in the world; instanced objects give one per copy. */
interface Placed {
  mesh: number;
  matrix: Mat4;
}

export interface ParseOptions {
  id: string;
  name: string;
  glbUrl: string;
  /** Also decodes parts the game rules do not need; used at upload. */
  checkAll?: boolean;
  /** Changes which objects are props. */
  propChoices?: PropChoices | null;
  /** For maps that ship with the game: they must bring every prop themselves. */
  packed?: boolean;
}

/**
 * Reads a GLB into a playable map. Runs on the server and in the browser and
 * must give identical results, because both build collision from it.
 */
export async function parseGlbMap(
  bytes: Uint8Array,
  opts: ParseOptions,
): Promise<{ map: LoadedMap; warnings: string[] }> {
  try {
    return await parse(bytes, opts);
  } catch (e) {
    if (e instanceof MapImportError) throw e;
    if (e instanceof RangeError) throw new MapImportError('The map is too big or too complicated to read.');
    throw e;
  }
}

async function parse(
  bytes: Uint8Array, opts: ParseOptions,
): Promise<{ map: LoadedMap; warnings: string[] }> {
  const gltf: Gltf = readContainer(bytes);
  const warnings = checkGltf(gltf);
  const { json } = gltf;
  const { applied, demoted } = applyPropChoices(json, opts.propChoices);
  const reader = new GeometryReader(gltf);
  await reader.prepare();
  if (opts.checkAll) reader.checkAll();

  // ---- sort objects by what their names mean
  const walked = walkScene(json);
  const scenery: Placed[] = [], colliders: Placed[] = [], formerProps: Placed[] = [];
  const props = new Map<number, { world: Mat4; parts: Placed[] }>();
  const markers = { props: [] as Mat4[], hunters: [] as Mat4[] };
  let drawn = 0, skinned = 0, misspelt = '';
  const lights: number[] = [];
  for (const { index, kind, prop, world } of walked) {
    const node = json.nodes[index];
    if (world.some((v) => !Number.isFinite(v))) throw new MapImportError('An object in the map has an impossible size or position.');
    const own = kindOfName(node.name);
    if (own === 'spawnProp' && kind === own) markers.props.push(world);
    if (own === 'spawnHunter' && kind === own) markers.hunters.push(world);
    if (!own && typeof node.name === 'string' && kindOfName(node.name.toUpperCase()) && /^(col|nocol|prop|spawn)_/i.test(node.name)) misspelt ||= node.name;
    if (prop === index) props.set(index, { world, parts: [] });
    if (node.extensions?.KHR_lights_punctual?.light !== undefined && prop < 0) lights.push(index);
    if (node.mesh === undefined) continue;

    const matrices = instances(reader, node, world);
    if (kind !== 'col' && kind !== 'spawnProp' && kind !== 'spawnHunter') {
      const each = json.meshes[node.mesh].primitives.reduce((n: number, p: Json) => n + triangleCount(json, p), 0);
      drawn += each * matrices.length;
      if (drawn > GLB_LIMITS.triangles) {
        throw new MapImportError(`The map has more than ${GLB_LIMITS.triangles.toLocaleString('en-GB')} triangles. Simplify the models or remove some.`);
      }
    }
    if (node.skin !== undefined) {
      // Its shape comes from a skeleton, so its own position means nothing.
      skinned++;
      continue;
    }
    const target = kind === 'col' ? (prop < 0 ? colliders : null) : kind === 'prop' ? props.get(prop)!.parts : kind === 'scenery' ? scenery : null;
    if (target) for (const matrix of matrices) target.push({ mesh: node.mesh, matrix });
    if (kind === 'scenery' && demoted.has(index)) for (const matrix of matrices) formerProps.push({ mesh: node.mesh, matrix });
  }
  if (skinned > 0) warnings.push('Characters with skeletons are shown standing still, and players can walk through them.');
  if (json.animations?.length > 0) warnings.push('Animations do not play in the game.');
  if (lights.length > 17) warnings.push('Only the 16 brightest lamps are drawn, to keep the game fast.');
  if (misspelt) warnings.push(`"${misspelt.slice(0, 40)}" was treated as ordinary scenery. Special names must be in capitals, like PROP_Chair.`);

  // ---- collision
  // COL_ meshes do not cover what the author made a prop, so those objects stay solid by themselves.
  const solid = colliders.length > 0 ? [...colliders, ...formerProps] : scenery;
  const triangles = buildTriangles(json, reader, solid, colliders.length > 0);
  if (triangles.length === 0) {
    throw new MapImportError('The map has nothing solid to stand on. It needs at least one ordinary mesh or one named COL_.');
  }
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < triangles.length; i++) {
    const a = i % 3, v = triangles[i]!;
    if (v < min[a]!) min[a] = v;
    if (v > max[a]!) max[a] = v;
  }
  const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (extent > GLB_LIMITS.extent) {
    throw new MapImportError(`The map is ${Math.round(extent)} m across. The limit is ${GLB_LIMITS.extent} m. If it was made in centimetres, scale it down by 100. If only the background is that big, name it NOCOL_.`);
  }
  if (Math.max(max[0] - min[0], max[2] - min[2]) < 4) {
    throw new MapImportError(`The map is only ${extent.toFixed(2)} m across. One unit must be one metre, so scale it up.`);
  }

  // ---- props
  const customProps: PropDef[] = [], placements: PropPlacement[] = [];
  readProps(json, reader, props, customProps, placements, warnings);
  if (opts.packed) {
    const foreign = placements.find((p) => !customProps.some((d) => d.id === p.prop));
    if (foreign) throw new MapImportError(`A packed map must bring its own props, but it places the game's own "${foreign.prop}".`);
    if (placements.length === 0) throw new MapImportError('A packed map must bring its own props, and this one has none.');
  }

  // ---- spawns, and props for maps that have none
  const drop = (list: Mat4[], who: string): Spawn[] => {
    const floors = floorsUnder(triangles, list.map((m) => [m[12]!, m[13]!, m[14]!] as Vec3));
    const lost = floors.filter((y) => y === null).length;
    if (lost > 0) warnings.push(`${lost} ${who} spawn ${lost === 1 ? 'marker has' : 'markers have'} no floor below and ${lost === 1 ? 'was' : 'were'} left out.`);
    return list.flatMap((m, i) => {
      const y = floors[i];
      // A player looks along the marker's -Z, which is +Y in Blender.
      return y == null ? [] : [{ pos: [m[12]!, y, m[14]!] as Vec3, yaw: matrixYaw(m) }];
    });
  };
  const spawns = { props: drop(markers.props, 'prop'), hunters: drop(markers.hunters, 'hunter') };
  if (spawns.props.length === 0 || spawns.hunters.length === 0 || placements.length === 0) {
    const free = awayFromProps(openFloor(triangles, min, max), placements, { customProps } as unknown as MapDef);
    fillSpawns(free, spawns, warnings);
    if (placements.length === 0) {
      placements.push(...furnish(free, spawns, opts.id));
      if (placements.length === 0) throw new MapImportError('The map has no props, and no flat open floor to put any on. Name some objects PROP_ so players can copy them.');
      warnings.push(applied
        ? `None of the map's own assets are props now, so ${placements.length} of the game's own props were placed in it.`
        : `The map has no objects named PROP_, so ${placements.length} of the game's own props were placed in it. Props from the map itself hide players better.`);
    }
  } else {
    if (spawns.props.length < 8) warnings.push(`Only ${spawns.props.length} prop spawns. Eight or more stops players starting on top of each other.`);
    if (spawns.hunters.length < 4) warnings.push(`Only ${spawns.hunters.length} hunter spawns. Four or more is better.`);
  }
  if (placements.length < 20) warnings.push(`The map has only ${placements.length} props, so hiding will be hard. Forty or more is better.`);

  // Everything placed must lie inside the bounds.
  for (const p of [...placements, ...spawns.props, ...spawns.hunters]) {
    p.pos.forEach((v, a) => {
      min[a] = Math.min(min[a]!, v);
      max[a] = Math.max(max[a]!, v);
    });
  }

  const extras = objectOf(json.scenes[json.scene].extras);
  const width = Math.max(max[0] - min[0], max[2] - min[2]);
  const bounds = {
    min: [min[0] - 1, min[1] - 1, min[2] - 1] as Vec3,
    max: [max[0] + 1, max[1] + 4, max[2] + 1] as Vec3,
  };
  const players = extras.suggestedPlayers;
  const suggested: [number, number] = Array.isArray(players) && players.length === 2 && players.every((n) => Number.isInteger(n) && n >= 2 && n <= 16) && players[0] <= players[1]
    ? [players[0], players[1]] : width < 25 ? [2, 6] : width < 60 ? [4, 12] : [6, 16];
  const hunt = extras.suggestedHunt;
  const [shortest, longest] = SETTING_LIMITS.huntSeconds;
  const weather = readWeather(extras.weather);
  const def: MapDef = {
    id: opts.id,
    name: cleanText(opts.name, 40) || 'Imported map',
    tagline: cleanText(extras.tagline, 80) || 'An imported map',
    description: cleanText(extras.description, 300),
    look: readLook(json, lights, new Map(walked.map((n) => [n.index, n.world])), extras.look, width, warnings),
    bounds,
    killY: min[1] - 6,
    pieces: [],
    props: placements,
    posters: [],
    // The file's own lamps come with its scenery.
    lamps: [],
    spawns,
    ...(customProps.length > 0 && { customProps }),
    glbUrl: opts.glbUrl,
    ...(opts.packed && { packed: true as const }),
    ...(applied && { propChoices: applied }),
    suggestedPlayers: suggested,
    ...(Number.isInteger(hunt) && hunt >= shortest && hunt <= longest && { suggestedHunt: hunt as number }),
    ...(weather && { weather }),
  };
  return { map: { def, triangles }, warnings };
}

/** The fastest wind a map may ask for, metres per second: a full gale. */
export const MAX_WIND = 30;

/** `weather` from a scene's extras, or nothing if it is not rain or snow that falls. */
export function readWeather(v: unknown): Weather | undefined {
  const w = objectOf(v);
  if ((w.kind !== 'rain' && w.kind !== 'snow') || !Number.isFinite(w.amount) || w.amount <= 0) return undefined;
  const wind: unknown = w.wind;
  const blows = Array.isArray(wind) && wind.length === 2 && wind.every((n) => Number.isFinite(n)) && Math.hypot(wind[0], wind[1]) > 0;
  const clamp = blows ? Math.min(1, MAX_WIND / Math.hypot(wind[0], wind[1])) : 1;
  return { kind: w.kind, amount: Math.min(1, w.amount), ...(blows && { wind: [wind[0] * clamp, wind[1] * clamp] as [number, number] }) };
}

/** Control characters out, spaces tidied, length capped. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return [...v.slice(0, 2000).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()].slice(0, max).join('').trim();
}

function objectOf(v: unknown): Json {
  // Some editors can only store text, so JSON text works too.
  if (typeof v === 'string' && v.length < 10_000) {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function instances(reader: GeometryReader, node: Json, world: Mat4): Mat4[] {
  const attributes = node.extensions?.[INSTANCING]?.attributes;
  if (!attributes) return [world];
  const t = attributes.TRANSLATION === undefined ? null : reader.read(attributes.TRANSLATION);
  const r = attributes.ROTATION === undefined ? null : reader.read(attributes.ROTATION);
  const s = attributes.SCALE === undefined ? null : reader.read(attributes.SCALE);
  const count = t ? t.length / 3 : r ? r.length / 4 : s ? s.length / 3 : 1;
  if (count > 1_000_000) throw new MapImportError('The map repeats an object too many times.');
  return Array.from({ length: count }, (_, i) => multiply(world, compose(
    t ? t.subarray(i * 3, i * 3 + 3) : [0, 0, 0],
    r ? r.subarray(i * 4, i * 4 + 4) : [0, 0, 0, 1],
    s ? s.subarray(i * 3, i * 3 + 3) : [1, 1, 1],
  )));
}

function buildTriangles(json: Json, reader: GeometryReader, placed: Placed[], fromCol: boolean): Float32Array {
  const surfaces = (mesh: number): Json[] => json.meshes[mesh].primitives.filter(isSurface);
  let total = 0;
  for (const { mesh } of placed) for (const p of surfaces(mesh)) total += triangleCount(json, p);
  if (total > GLB_LIMITS.collisionTriangles) {
    const n = (v: number) => v.toLocaleString('en-GB');
    throw new MapImportError(fromCol
      ? `The COL_ meshes have ${n(total)} triangles. The limit is ${n(GLB_LIMITS.collisionTriangles)}, so make them simpler.`
      : `Players would collide with ${n(total)} triangles. The limit is ${n(GLB_LIMITS.collisionTriangles)}. Add simple meshes named COL_ for the floor and walls, or name detailed scenery NOCOL_.`);
  }
  const out = new Float32Array(total * 9);
  let n = 0;
  for (const { mesh, matrix: m } of placed) {
    // A mirrored object turns its triangles inside out; swap two corners to undo it.
    const mirrored = m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) + m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!) < 0;
    for (const p of surfaces(mesh)) {
      const { positions, indices } = reader.mesh(p);
      for (let i = 0; i < indices.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const v = indices[i + (mirrored && k > 0 ? 3 - k : k)]! * 3;
          const [x, y, z] = apply(m, positions[v]!, positions[v + 1]!, positions[v + 2]!);
          out[n + k * 3] = x;
          out[n + k * 3 + 1] = y;
          out[n + k * 3 + 2] = z;
        }
        // Skip triangles with no area, or with a broken corner (NaN fails the test).
        const ux = out[n + 3]! - out[n]!, uy = out[n + 4]! - out[n + 1]!, uz = out[n + 5]! - out[n + 2]!;
        const vx = out[n + 6]! - out[n]!, vy = out[n + 7]! - out[n + 1]!, vz = out[n + 8]! - out[n + 2]!;
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        const area = cx * cx + cy * cy + cz * cz;
        if (area > 1e-16 && area < Infinity) n += 9;
      }
    }
  }
  return n === out.length ? out : out.slice(0, n);
}

const seeThrough = (m: Json | undefined): boolean => m?.alphaMode === 'BLEND' || !!m?.extensions?.KHR_materials_transmission;

function readProps(
  json: Json, reader: GeometryReader, found: Map<number, { world: Mat4; parts: Placed[] }>,
  defs: PropDef[], placements: PropPlacement[], warnings: string[],
): void {
  if (found.size > MAX_PROPS) throw new MapImportError(`The map has ${found.size} props. The limit is ${MAX_PROPS}.`);
  const keys = nodeKeys(json);
  const types = new Map<string, string>();
  const used = new Set<string>();
  const ignored: string[] = [], huge: string[] = [];
  for (const [index, { world, parts }] of found) {
    const node = json.nodes[index];
    const { base, optional: named } = parsePropName(node.name);
    const optional = named || objectOf(node.extras).optional === true || objectOf(node.extras).optional === 1;
    const [sin, cos] = matrixFacing(world);
    const yaw = facingYaw([sin, cos]);
    const place = (prop: string, pos: Vec3) => placements.push({ prop, pos, yaw, ...(optional && { optional }) });

    const catalogue = base.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (parts.length === 0) {
      // An empty named after one of the game's own props puts that prop there.
      if (PROPS.has(catalogue)) place(catalogue, [world[12]!, world[13]!, world[14]!]);
      else ignored.push(node.name);
      continue;
    }

    // Measure it standing at the origin with its front along +Z.
    const turn = turnMatrix(-sin, cos);
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const { mesh, matrix } of parts) {
      const m = multiply(turn, matrix);
      for (const p of json.meshes[mesh].primitives) {
        if (!isSurface(p)) continue;
        const { positions } = reader.mesh(p);
        for (let i = 0; i < positions.length; i += 3) {
          const v = apply(m, positions[i]!, positions[i + 1]!, positions[i + 2]!);
          for (let a = 0; a < 3; a++) {
            if (v[a]! < lo[a]!) lo[a] = v[a]!;
            if (v[a]! > hi[a]!) hi[a] = v[a]!;
          }
        }
      }
    }
    if (!lo.every(Number.isFinite) || !hi.every(Number.isFinite)) {
      ignored.push(node.name);
      continue;
    }
    const size = lo.map((v, a) => Math.max(0.05, Math.round((hi[a]! - v) * 1000) / 1000)) as Vec3;
    if (Math.max(...size) > 5) huge.push(base.replace(/_/g, ' '));
    const pos = apply(turnMatrix(sin, cos), (lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2);

    // Copies of the same model share one type, so a disguise matches all of them.
    const shape = multiply(turn, parts[0]!.matrix).slice(0, 11);
    const signature = JSON.stringify([base, parts.map((p) => p.mesh), size.map((v) => Math.round(v * 50)), [...shape].map((v) => Math.round(v * 20) + 0)]);
    let id = types.get(signature);
    if (!id) {
      const slug = `glb_${catalogue.slice(0, 40).replace(/^_+|_+$/g, '') || 'prop'}`;
      id = slug;
      for (let n = 2; used.has(id); n++) id = `${slug}_${n}`;
      used.add(id);
      types.set(signature, id);
      if (types.size > MAX_PROP_TYPES) throw new MapImportError(`The map has more than ${MAX_PROP_TYPES} different kinds of prop. Give copies of an object the same name and shape.`);
      const glass = parts.some(({ mesh }) => json.meshes[mesh].primitives.some((p: Json) => seeThrough(json.materials?.[p.material])));
      defs.push({ id, name: cleanText(base.replace(/_/g, ' '), 30) || 'Prop', size, parts: [], glbNode: keys[index]!, ...(glass && { glass }) });
    }
    place(id, pos);
  }
  const names = (list: string[]) => list.slice(0, 3).map((n) => `"${n.slice(0, 40)}"`).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  if (ignored.length > 0) warnings.push(`${names(ignored)} left out: no mesh inside, and not the name of one of the game's own props.`);
  if (huge.length > 0) warnings.push(`${names([...new Set(huge)])}: more than 5 m across, so players may get stuck when disguised as it.`);
}

const flatDistance = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2;

function awayFromProps(floor: FloorSpot[], placements: PropPlacement[], def: MapDef): FloorSpot[] {
  if (placements.length === 0) return floor;
  const taken = placements.map((p) => {
    const size = getProp(def, p.prop)!.size;
    return { p, reach: (Math.sqrt(size[0] ** 2 + size[2] ** 2) / 2 + 0.5) ** 2, top: p.pos[1] + size[1] };
  });
  return floor.filter((f) => !taken.some((t) => flatDistance(f.pos, t.p.pos) < t.reach && t.top > f.pos[1] && t.p.pos[1] < f.pos[1] + 1.8));
}

/** Hunters together near the middle; props spread out, far from them. */
function fillSpawns(floor: FloorSpot[], spawns: MapDef['spawns'], warnings: string[]): void {
  const missing = [spawns.props.length === 0 && 'SPAWN_PROP', spawns.hunters.length === 0 && 'SPAWN_HUNTER'].filter(Boolean);
  if (missing.length === 0) return;
  if (floor.length === 0) {
    throw new MapImportError(`No open floor was found for players to start on. Add empty objects named ${missing.join(' and ')} where they should start.`);
  }
  const middle: Vec3 = [0, 0, 0];
  for (const f of floor) f.pos.forEach((v, a) => (middle[a] = middle[a]! + v / floor.length));
  const facing = (pos: Vec3, to: Vec3): number => Math.round(Math.atan2(pos[0] - to[0], pos[2] - to[2]) * 1e5) / 1e5 + 0;
  if (spawns.hunters.length === 0) {
    const near = floor.map((f) => f.pos).sort((a, b) => flatDistance(a, middle) - flatDistance(b, middle));
    for (const gap of [1.44, 0.3, 0]) {
      for (const pos of near) {
        if (spawns.hunters.length >= HUNTER_SPAWNS) break;
        if (spawns.hunters.every((s) => flatDistance(s.pos, pos) > gap)) spawns.hunters.push({ pos: [...pos], yaw: facing(middle, pos) });
      }
    }
  }
  if (spawns.props.length === 0) {
    const from = floor.map((f) => Math.min(...spawns.hunters.map((s) => flatDistance(s.pos, f.pos))));
    while (spawns.props.length < Math.min(PROP_SPAWNS, floor.length)) {
      let best = 0;
      from.forEach((v, i) => { if (v > from[best]!) best = i; });
      const pos = floor[best]!.pos;
      spawns.props.push({ pos: [...pos], yaw: facing(pos, middle) });
      floor.forEach((f, i) => (from[i] = Math.min(from[i]!, flatDistance(f.pos, pos))));
    }
  }
  warnings.push(`The map has no ${missing.join(' or ')} markers, so starting places were chosen automatically.`);
}

/** Scatters the game's own props over open floor, the same way every time. */
function furnish(floor: FloorSpot[], spawns: MapDef['spawns'], id: string): PropPlacement[] {
  let seed = 7;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const rng = createRng(seed);
  const kinds = [...PROPS.values()].filter((p) => Math.sqrt(p.size[0] ** 2 + p.size[2] ** 2) < 1.25).map((p) => p.id);
  const level = floor.filter((f) => f.level);
  const spots = (level.length >= 12 ? level : floor).map((f) => f.pos);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [spots[i], spots[j]] = [spots[j]!, spots[i]!];
  }
  const starts = [...spawns.props, ...spawns.hunters].map((s) => s.pos);
  const out: PropPlacement[] = [];
  for (const pos of spots) {
    if (out.length >= 110) break;
    if (starts.some((s) => flatDistance(s, pos) < 1.7) || out.some((p) => flatDistance(p.pos, pos) < 3.2)) continue;
    out.push({
      prop: kinds[Math.floor(rng() * kinds.length)]!, pos: [...pos], yaw: Math.round(rng() * 6283) / 1000,
      ...(out.length % 3 === 2 && { optional: true }),
    });
  }
  return out;
}

function readLook(json: Json, lights: number[], worlds: Map<number, Mat4>, custom: unknown, width: number, warnings: string[]): MapLook {
  const look: MapLook = { ...DEFAULT_LOOK, sunDir: [...DEFAULT_LOOK.sunDir], fogNear: Math.max(60, width), fogFar: Math.max(400, width * 5) };
  const sun = sunNode(json, lights);
  if (sun >= 0) {
    const light = json.extensions.KHR_lights_punctual.lights[json.nodes[sun].extensions.KHR_lights_punctual.light];
    const m = worlds.get(sun)!;
    const length = Math.sqrt(m[8]! ** 2 + m[9]! ** 2 + m[10]! ** 2);
    // A light shines along its -Z, so +Z points back towards the sun.
    if (length > 0) look.sunDir = [m[8]! / length, m[9]! / length, m[10]! / length];
    look.sunColor = hexColour(light.color ?? [1, 1, 1]);
    // Real sunlight is about 100,000 lux; editors usually store a small number instead.
    const strength = light.intensity ?? 1;
    look.sunIntensity = strength > 20 ? 3.5 : strength;
  } else if (lights.length > 0) {
    // Lit by its own lamps: keep the sky quiet.
    look.sunIntensity = 0.8;
    look.ambientIntensity = 0.5;
  }

  const wanted = objectOf(custom);
  const bad: string[] = [];
  const ranges: Partial<Record<keyof MapLook, [number, number]>> = {
    exposure: [0.05, 8], fogNear: [0, 5000], fogFar: [1, 10_000], sunIntensity: [0, 20], ambientIntensity: [0, 10],
  };
  for (const key of Object.keys(DEFAULT_LOOK) as (keyof MapLook)[]) {
    if (!Object.hasOwn(wanted, key)) continue;
    const v: unknown = wanted[key];
    const range = ranges[key];
    let ok = false;
    if (key === 'style') ok = v === 'poster' || v === 'natural' || v === 'realistic';
    else if (key === 'sunDir') ok = Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) && v.some((n) => n !== 0);
    else if (range) ok = Number.isFinite(v) && (v as number) >= range[0] && (v as number) <= range[1];
    else ok = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (ok) Object.assign(look, { [key]: key === 'sunDir' ? [...(v as Vec3)] : v });
    else bad.push(key);
  }
  if (look.fogFar <= look.fogNear) look.fogFar = look.fogNear + 1;
  if (bad.length > 0) warnings.push(`Some "look" settings were not understood and were left out: ${bad.join(', ')}.`);
  return look;
}

/** Linear colour, as glTF stores it, to '#rrggbb'. */
function hexColour(c: number[]): string {
  return '#' + c.map((v) => {
    const x = Math.min(1, Math.max(0, v));
    const s = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(s * 255).toString(16).padStart(2, '0');
  }).join('');
}
