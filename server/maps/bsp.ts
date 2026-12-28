/**
 * Turns a Source engine BSP into a GLB that the ordinary map importer reads.
 * Runs once, at upload, on the server; only the GLB is kept. So every player's
 * browser, the importer and the prop editor see one kind of file.
 *
 * A BSP holds the map's brushes, baked lighting and where things stand, but
 * not the game's textures or models, and none are fetched or bundled:
 *  - surfaces are drawn in each texture's average colour (stored in the BSP),
 *    lit by the map's own lightmaps;
 *  - model props become the game's own furniture, chosen by the model's name.
 */
import { deflateSync } from 'node:zlib';
import { MapImportError } from '../../shared/maps/glb-file.ts';
import { floorsUnder } from '../../shared/maps/glb-floor.ts';
import { PROPS } from '../../shared/props/catalog.ts';
import type { Vec3 } from '../../shared/types.ts';
import { type Bsp, type Entity, numbers, readBsp } from './bsp-file.ts';

/** A Source player is 72 units tall; the game's is 1.75 m. */
export const BSP_SCALE = 1.75 / 72;

const SURF = { sky2d: 0x2, sky: 0x4, warp: 0x8, trans: 0x10, trigger: 0x40, nodraw: 0x80, hint: 0x100, skip: 0x200, nolight: 0x400 };
const CONTENTS_PLAYERCLIP = 0x10000;
/** Lightmap values above this are clipped; sunlit surfaces reach about 2. */
const LIGHT_RANGE = 4;
const MAX_ATLAS = 8192;
const MAX_STAND_INS = 900;
const MAX_BRUSH_OBJECTS = 1500;
const MAX_BRUSH_PROPS = 200;
const MAX_SPAWNS = 64;

/** Source is Z up with Y to the left; the game is Y up. A rotation, so shapes keep their handedness. */
const turn = (x: number, y: number, z: number): Vec3 => [x, z, -y];
const place = (x: number, y: number, z: number): Vec3 => [x * BSP_SCALE, z * BSP_SCALE, -y * BSP_SCALE];

// ------------------------------------------------------------------ buffers

class Floats {
  data = new Float32Array(256);
  length = 0;
  push(a: number, b: number, c?: number): void {
    if (this.length + 3 > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    if (c !== undefined) this.data[this.length++] = c;
  }
  done(): Float32Array { return this.data.slice(0, this.length); }
}

class Ints {
  data = new Uint32Array(256);
  length = 0;
  push(a: number, b: number, c: number): void {
    if (this.length + 3 > this.data.length) {
      const next = new Uint32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    this.data[this.length++] = c;
  }
  done(): Uint32Array { return this.data.slice(0, this.length); }
}

/** One drawable surface being built; positions are relative to its object. */
class Surface {
  pos = new Floats();
  normal = new Floats();
  uv = new Floats();
  colour = new Floats();
  index = new Ints();
  get count(): number { return this.pos.length / 3; }
}

type Kind = 'opaque' | 'glass' | 'water';

interface Thing {
  name: string;
  /** In metres, game axes. */
  origin: Vec3;
  surfaces: Partial<Record<Kind, Surface>>;
  solid: boolean;
  extras?: unknown;
  /** A prop: copies of the same shape share one mesh, so they count as one kind. */
  prop?: boolean;
}

interface Job {
  face: number;
  thing: Thing;
  kind: Kind;
  rect: Rect | null;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** First sample in the lighting table. */
  first: number;
}

// --------------------------------------------------------------- stand-ins

/** Model file names to the game's own props. First match wins. */
const STAND_INS: [RegExp, string][] = [
  [/wheel.?barrow/, 'wheelbarrow'],
  [/armchair|recliner|lounge/, 'armchair'],
  [/sofa|couch/, 'sofa'],
  [/stool/, 'stool'],
  [/bench/, 'bench'],
  [/chair|seat/, 'chair'],
  [/cafe|coffee.?table|end.?table|table.?(round|small)|(round|small).?table/, 'cafe_table'],
  [/desk.?lamp|table.?lamp|lamp.?(desk|table)/, 'desk_lamp'],
  [/desk/, 'desk'],
  [/table/, 'table'],
  [/book.?(shelf|case)|shel(f|ves|ving)/, 'bookshelf'],
  [/file.?cabinet|filing|locker|dresser|drawer|wardrobe|fridge|refrigerator|cabinet|cupboard/, 'filing_cabinet'],
  [/book|binder|folder/, 'book_stack'],
  [/gas.?can|jerry|canister|propane|paint.?(can|bucket)/, 'ink_drum'],
  [/oil.?drum|drum/, 'oil_drum'],
  [/barrel|keg/, 'barrel'],
  [/tool.?box/, 'toolbox'],
  [/news.?(paper)?.?(box|stand|rack)/, 'newspaper_box'],
  [/mail.?box|post.?box/, 'mailbox'],
  [/cardboard|(small|shoe).?box|box.?small|crate.?small|small.?crate/, 'crate_small'],
  [/crate|pallet|box/, 'crate'],
  [/trash|garbage|dumpster|rubbish|waste|bin(?![a-z])/, 'trash_can'],
  [/cone/, 'traffic_cone'],
  [/tire|tyre|wheel/, 'tyre'],
  [/bucket|pail/, 'bucket'],
  [/extinguisher/, 'fire_extinguisher'],
  [/sack|sandbag|bag/, 'sack'],
  [/cart|trolley|dolly/, 'hand_cart'],
  [/safe(?![a-z])|vault/, 'safe'],
  [/typewriter|keyboard|computer|laptop|printer/, 'typewriter'],
  [/phone/, 'telephone'],
  [/globe/, 'globe'],
  [/lamp/, 'floor_lamp'],
  [/radio|boombox|stereo/, 'radio'],
  [/(^|_)tv|television|monitor/, 'television'],
  [/gramophone|record.?player|phonograph|jukebox/, 'gramophone'],
  [/teapot|kettle|cooking|(^|_)(pot|pan)(?![a-z])/, 'teapot'],
  [/potted|planter|flower|plant/, 'potted_plant'],
  [/vase|bottle|jar|jug|urn/, 'vase'],
  [/bath|tub/, 'bathtub'],
  [/suitcase|luggage|briefcase/, 'suitcase'],
  [/trunk|chest|footlocker/, 'trunk'],
  [/bollard|hydrant|parking.?meter/, 'bollard'],
  [/newspaper|paper|magazine/, 'leaflet_stack'],
  [/speaker|megaphone/, 'loudspeaker'],
  [/statue|bust/, 'bust'],
  [/vending|atm|arcade|payphone|kiosk|machine/, 'ticket_machine'],
  [/sign|easel/, 'poster_stand'],
  [/bush|shrub|hedge|fern/, 'shrub'],
  [/hay/, 'hay_bale'],
  [/milk/, 'milk_churn'],
  [/pumpkin|melon/, 'pumpkin'],
  [/turnip|cabbage|vegetable/, 'turnip'],
  [/scarecrow|mannequin|dummy/, 'scarecrow'],
  [/hive|bird.?house|dog.?house/, 'beehive'],
  [/gnome|doll|toy|teddy/, 'garden_gnome'],
  [/spool|roll/, 'paper_roll'],
];
/** Used, by turns, for physics props whose name says nothing. */
const PLAIN = ['crate_small', 'crate', 'barrel', 'sack', 'bucket', 'oil_drum'];
/** Parts of buildings and scenery, and bits of broken things: never furniture. */
const NOT_FURNITURE = /gib|chunk|shard|debris|door|window|glass|fence|rail|pipe|wire|cable|ladder|stair|wall|roof|beam|truss|tree|rock|cliff|building|vehicle|truck|light|ceiling|pole|bridge|tower|awning|curtain|frame/;

/** The game's own prop for a model path, or null. `always`: fall back to something plain. */
export function standInFor(model: string, always: boolean): string | null {
  const file = model.toLowerCase().replace(/\\/g, '/').replace(/^.*\//, '').replace(/\.mdl$/, '').replace(/(in|out)doors?/g, '');
  if (NOT_FURNITURE.test(file)) return always && !/gib|chunk|shard|debris/.test(file) ? plain(file) : null;
  for (const [pattern, id] of STAND_INS) if (pattern.test(file) && PROPS.has(id)) return id;
  return always ? plain(file) : null;
}

function plain(file: string): string {
  let n = 7;
  for (let i = 0; i < file.length; i++) n = (Math.imul(n, 31) + file.charCodeAt(i)) >>> 0;
  return PLAIN[n % PLAIN.length]!;
}

// -------------------------------------------------------------- brush kinds

const SOLID_BRUSHES = new Set([
  'func_brush', 'func_wall', 'func_wall_toggle', 'func_breakable', 'func_breakable_surf', 'func_lod', 'func_button',
  'func_rot_button', 'momentary_rot_button', 'func_rotating', 'func_tracktrain', 'func_tanktrain', 'func_train',
  'func_movelinear', 'func_plat', 'func_platrot', 'func_conveyor', 'func_reflective_glass', 'func_monitor',
  'func_healthcharger', 'func_recharge', 'func_guntarget',
]);
const OPEN_BRUSHES = new Set(['func_illusionary', 'func_water_analog']);
const PROP_BRUSHES = new Set(['func_physbox', 'func_physbox_multiplayer', 'func_pushable']);
const DOORS = new Set(['func_door', 'func_door_rotating']);

const PROP_SPAWNS = new Set(['info_player_terrorist', 'info_player_rebel', 'info_player_axis', 'info_player_red']);
const HUNTER_SPAWNS = new Set(['info_player_counterterrorist', 'info_player_combine', 'info_player_allies', 'info_player_blue']);
const ANY_SPAWNS = new Set(['info_player_start', 'info_player_deathmatch', 'gmod_player_start', 'info_player_coop', 'info_survivor_position']);

// ---------------------------------------------------------------- converter

export function convertBsp(bytes: Uint8Array): { glb: Uint8Array; warnings: string[] } {
  try {
    return convert(readBsp(bytes));
  } catch (e) {
    if (e instanceof RangeError) throw new MapImportError('The map is too big or too complicated to read.');
    throw e;
  }
}

function convert(bsp: Bsp): { glb: Uint8Array; warnings: string[] } {
  const warnings: string[] = [];
  const sky = skyRoom(bsp);
  const inSky = (x: number, y: number, z: number) => sky !== null
    && x >= sky[0] && y >= sky[1] && z >= sky[2] && x <= sky[3] && y <= sky[4] && z <= sky[5];

  // ---- which objects there are
  const world: Thing = { name: 'world', origin: [0, 0, 0], surfaces: {}, solid: true };
  const water: Thing = { name: 'water', origin: [0, 0, 0], surfaces: {}, solid: false };
  const things: Thing[] = [world, water];
  const brushProps: Thing[] = [];
  const jobs: Job[] = [];
  let doors = 0;

  const addModel = (model: number, thing: Thing, offset: readonly number[]) => {
    const first = bsp.models.i32(model, 40), count = bsp.models.i32(model, 44);
    if (first < 0 || count < 0 || first + count > bsp.faces.count) return;
    for (let f = first; f < first + count; f++) {
      const info = bsp.faces.i16(f, 10);
      if (info < 0 || info >= bsp.texinfo.count) continue;
      const flags = bsp.texinfo.i32(info, 64);
      if (flags & (SURF.sky | SURF.sky2d | SURF.nodraw | SURF.hint | SURF.skip | SURF.trigger)) continue;
      if (/^tools\//i.test(textureName(bsp, info))) continue;
      const corners = faceCorners(bsp, f);
      if (!corners) continue;
      if (sky && corners.every((v) => inSky(bsp.vertexes.f32(v, 0) + offset[0]!, bsp.vertexes.f32(v, 4) + offset[1]!, bsp.vertexes.f32(v, 8) + offset[2]!))) continue;
      const kind: Kind = flags & SURF.warp ? 'water' : flags & SURF.trans ? 'glass' : 'opaque';
      jobs.push({ face: f, thing: thing === world && kind === 'water' ? water : thing, kind, rect: null });
    }
  };
  addModel(0, world, [0, 0, 0]);

  const counts = new Map<string, number>();
  const numbered = (base: string): string => {
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    return `${base}_${n}`;
  };
  let brushObjects = 0;
  for (const e of bsp.entities) {
    const cls = (e.classname ?? '').toLowerCase();
    const model = /^\*(\d+)$/.exec(e.model ?? '');
    if (!model) continue;
    const index = Number(model[1]);
    if (index < 1 || index >= bsp.models.count) continue;
    if (DOORS.has(cls)) doors++;
    const isProp = PROP_BRUSHES.has(cls);
    if (!isProp && !SOLID_BRUSHES.has(cls) && !OPEN_BRUSHES.has(cls)) continue;
    if (e.rendermode === '10' || e.startdisabled === '1') continue;
    const origin = numbers(e.origin, 3);
    if (inSky(origin[0]!, origin[1]!, origin[2]!) || ++brushObjects > MAX_BRUSH_OBJECTS) continue;
    const thing: Thing = {
      name: numbered(cls), origin: place(origin[0]!, origin[1]!, origin[2]!), surfaces: {},
      solid: !isProp && !OPEN_BRUSHES.has(cls) && !(cls === 'func_brush' && e.solidity === '1'),
      extras: { bsp: { class: cls, ...(e.targetname && { name: e.targetname.slice(0, 60) }) } },
    };
    const before = jobs.length;
    addModel(index, thing, origin);
    if (jobs.length === before) continue;
    things.push(thing);
    if (isProp) brushProps.push(thing);
  }
  if (doors > 0) warnings.push(`${doors} sliding or swinging ${doors === 1 ? 'door was' : 'doors were'} left out, so the doorways stay open.`);
  if (sky) warnings.push('The map\'s miniature skybox scenery was left out.');

  // ---- lighting
  const atlas = packLightmaps(bsp, jobs);
  const lit = atlas !== null;

  // ---- geometry
  for (const job of jobs) emitFace(bsp, job, atlas);
  const clip = clipBrushes(bsp, inSky);

  // Brush props: named after what they are made of. Big ones stay scenery.
  let madeProps = 0;
  for (const thing of brushProps) {
    const s = thing.surfaces.opaque ?? thing.surfaces.glass;
    if (!s || madeProps >= MAX_BRUSH_PROPS) { thing.solid = true; continue; }
    let size = 0;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity, hi = -Infinity;
      for (let i = a; i < s.pos.length; i += 3) { lo = Math.min(lo, s.pos.data[i]!); hi = Math.max(hi, s.pos.data[i]!); }
      size = Math.max(size, hi - lo);
    }
    if (size > 4) { thing.solid = true; continue; }
    madeProps++;
    thing.prop = true;
    const job = jobs.find((j) => j.thing === thing)!;
    const made = textureName(bsp, bsp.faces.i16(job.face, 10)).replace(/^.*\//, '').replace(/[^a-z]+/gi, ' ').trim().split(' ')[0] ?? '';
    const label = made.length >= 3 ? made[0]!.toUpperCase() + made.slice(1, 24).toLowerCase() : 'Block';
    const n = (counts.get(`PROP_${label}`) ?? 0) + 1;
    counts.set(`PROP_${label}`, n);
    thing.name = `PROP_${label}.${String(n).padStart(3, '0')}`;
  }

  // ---- where the floor is, for things that must stand on it
  const solid = things.filter((t) => t.solid);
  let total = 0;
  for (const t of solid) for (const k of ['opaque', 'glass'] as const) total += (t.surfaces[k]?.index.length ?? 0) * 3;
  const soup = new Float32Array(total);
  let at = 0;
  for (const t of solid) {
    for (const k of ['opaque', 'glass'] as const) {
      const s = t.surfaces[k];
      if (!s) continue;
      for (let i = 0; i < s.index.length; i++) {
        const v = s.index.data[i]! * 3;
        soup[at++] = s.pos.data[v]! + t.origin[0];
        soup[at++] = s.pos.data[v + 1]! + t.origin[1];
        soup[at++] = s.pos.data[v + 2]! + t.origin[2];
      }
    }
  }

  // ---- model props, as the game's own furniture
  interface Wanted { id: string; pos: Vec3; yaw: number; cls: string; model: string; reach: number }
  const wanted: Wanted[] = [];
  let models = 0;
  const want = (cls: string, model: string, origin: number[], yaw: number, always: boolean, reach: number) => {
    if (!model || inSky(origin[0]!, origin[1]!, origin[2]!)) return;
    models++;
    const id = standInFor(model, always);
    if (id) wanted.push({ id, pos: place(origin[0]!, origin[1]!, origin[2]!), yaw, cls, model: model.slice(0, 120), reach });
  };
  for (const e of bsp.entities) {
    const cls = (e.classname ?? '').toLowerCase();
    const physics = /^prop_physics/.test(cls);
    if (!physics && !/^prop_dynamic/.test(cls)) continue;
    want(cls, e.model ?? '', numbers(e.origin, 3), numbers(e.angles, 3)[1]!, physics, physics ? 3 : 1.2);
  }
  for (const p of bsp.staticProps) want('prop_static', p.model, p.origin, p.angles[1], false, 1.2);
  wanted.sort((a, b) => Number(b.reach > 2) - Number(a.reach > 2));

  const floors = floorsUnder(soup, wanted.map((w) => [w.pos[0], w.pos[1] + 0.1, w.pos[2]] as Vec3));
  const taken = new Set<string>();
  const standIns: Json[] = [];
  let dropped = 0;
  wanted.forEach((w, i) => {
    const y = floors[i];
    if (y == null || w.pos[1] - y > w.reach) return;
    // One thing per spot: stacks and piles would end up inside each other.
    const size = PROPS.get(w.id)!.size;
    const cell = Math.max(0.5, Math.max(size[0], size[2]) * 0.8);
    const key = `${Math.round(w.pos[0] / cell)},${Math.round(y / 0.5)},${Math.round(w.pos[2] / cell)}`;
    if (taken.has(key)) return;
    if (standIns.length >= MAX_STAND_INS) { dropped++; return; }
    taken.add(key);
    const n = (counts.get(`PROP_${w.id}`) ?? 0) + 1;
    counts.set(`PROP_${w.id}`, n);
    // A model's front is Source +X; a prop's front is +Z.
    const half = ((w.yaw + 90) * Math.PI) / 360;
    standIns.push({
      name: `PROP_${w.id}.${String(n).padStart(3, '0')}`,
      translation: [w.pos[0], y, w.pos[2]], rotation: [0, round(Math.sin(half)), 0, round(Math.cos(half))],
      extras: { bsp: { class: w.cls, model: w.model } },
    });
  });
  if (models > 0) {
    warnings.push(`A BSP file does not hold the game's models, so the game's own furniture stands in for ${standIns.length} of the map's ${models} model props.`);
  }
  if (dropped > 0) warnings.push(`${dropped} more props were left out, to keep the map fast.`);

  // ---- starting places
  const spawns: Json[] = [];
  const starts = { prop: [] as Entity[], hunter: [] as Entity[], any: [] as Entity[] };
  for (const e of bsp.entities) {
    const cls = (e.classname ?? '').toLowerCase();
    const team = cls === 'info_player_teamspawn' ? (e.teamnum === '3' ? 'hunter' : 'prop')
      : PROP_SPAWNS.has(cls) ? 'prop' : HUNTER_SPAWNS.has(cls) ? 'hunter' : ANY_SPAWNS.has(cls) ? 'any' : null;
    if (team) starts[team].push(e);
  }
  if (starts.prop.length === 0) starts.prop = starts.any;
  for (const [team, name] of [['prop', 'SPAWN_PROP'], ['hunter', 'SPAWN_HUNTER']] as const) {
    starts[team].slice(0, MAX_SPAWNS).forEach((e, i) => {
      const o = numbers(e.origin, 3);
      if (inSky(o[0]!, o[1]!, o[2]!)) return;
      const p = place(o[0]!, o[1]!, o[2]!);
      // A player looks along the marker's -Z; Source yaw 0 looks along +X.
      const half = ((numbers(e.angles, 3)[1]! - 90) * Math.PI) / 360;
      spawns.push({ name: `${name}.${String(i + 1).padStart(3, '0')}`, translation: [p[0], p[1] + 0.25, p[2]], rotation: [0, round(Math.sin(half)), 0, round(Math.cos(half))] });
    });
  }

  if (lit) warnings.push('A BSP file does not hold the game\'s textures, so surfaces are drawn in each texture\'s average colour, with the map\'s own baked lighting.');
  else warnings.push('A BSP file does not hold the game\'s textures, and this one has no baked lighting, so surfaces are drawn in each texture\'s average colour.');

  return { glb: writeGlb(things, clip, atlas, [...standIns, ...spawns], lookOf(bsp, lit)), warnings };
}

const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0;

function textureName(bsp: Bsp, info: number): string {
  return bsp.textureNames[bsp.texinfo.i32(info, 68)] ?? '';
}

/** Point numbers around a face, or null when it is not a usable polygon. */
function faceCorners(bsp: Bsp, f: number): number[] | null {
  const first = bsp.faces.i32(f, 4), n = bsp.faces.i16(f, 8);
  if (n < 3 || n > 256 || first < 0 || first + n > bsp.surfedges.count) return null;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const e = bsp.surfedges.i32(first + k, 0), edge = Math.abs(e);
    if (edge >= bsp.edges.count) return null;
    const v = bsp.edges.u16(edge, e >= 0 ? 0 : 2);
    if (v >= bsp.vertexes.count) return null;
    out.push(v);
  }
  return out;
}

// ---------------------------------------------------------------- 3D skybox

/**
 * Many maps hold a small model of distant scenery in a sealed room, drawn
 * behind the real map by the engine. Returns that room's box in Source units.
 */
function skyRoom(bsp: Bsp): [number, number, number, number, number, number] | null {
  const leafOf = (p: number[]): number => {
    let node = bsp.models.i32(0, 36);
    for (let steps = 0; node >= 0 && steps <= bsp.nodes.count; steps++) {
      if (node >= bsp.nodes.count) return -1;
      const plane = bsp.nodes.i32(node, 0);
      if (plane < 0 || plane >= bsp.planes.count) return -1;
      const d = bsp.planes.f32(plane, 0) * p[0]! + bsp.planes.f32(plane, 4) * p[1]! + bsp.planes.f32(plane, 8) * p[2]! - bsp.planes.f32(plane, 12);
      node = bsp.nodes.i32(node, d >= 0 ? 4 : 8);
    }
    const leaf = -1 - node;
    return leaf >= 0 && leaf < bsp.leafs.count ? leaf : -1;
  };
  const areaOf = (e: Entity): number => {
    const leaf = leafOf(numbers(e.origin, 3));
    return leaf < 0 ? -1 : bsp.leafs.i16(leaf, 6) & 0x1ff;
  };
  const camera = bsp.entities.find((e) => e.classname === 'sky_camera');
  if (!camera) return null;
  const area = areaOf(camera);
  if (area <= 0) return null;
  // Not sealed off if a player can start in it.
  if (bsp.entities.some((e) => /^info_player_/.test(e.classname ?? '') && areaOf(e) === area)) return null;
  const box: [number, number, number, number, number, number] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < bsp.leafs.count; i++) {
    if ((bsp.leafs.i16(i, 6) & 0x1ff) !== area) continue;
    for (let a = 0; a < 3; a++) {
      box[a] = Math.min(box[a]!, bsp.leafs.i16(i, 8 + a * 2) - 1);
      box[a + 3] = Math.max(box[a + 3]!, bsp.leafs.i16(i, 14 + a * 2) + 1);
    }
  }
  return box[0] <= box[3] ? box : null;
}

// ----------------------------------------------------------------- lighting

interface Atlas {
  width: number;
  height: number;
  pixels: Uint8Array;
  /** Fully lit, for faces without a lightmap. */
  plain: [number, number];
}

/** Puts every face's lightmap into one picture. Null when the map has no baked lighting. */
function packLightmaps(bsp: Bsp, jobs: Job[]): Atlas | null {
  if (bsp.lighting.count === 0) return null;
  const rects: Rect[] = [];
  for (const job of jobs) {
    const f = job.face;
    const w = bsp.faces.i32(f, 36) + 1, h = bsp.faces.i32(f, 40) + 1;
    const offset = bsp.faces.i32(f, 20);
    if (job.kind === 'water' || bsp.faces.u8(f, 16) === 255 || offset < 0 || offset % 4 !== 0) continue;
    if (!(w >= 1 && w <= 256 && h >= 1 && h <= 256) || offset / 4 + w * h > bsp.lighting.count) continue;
    if (bsp.texinfo.i32(bsp.faces.i16(f, 10), 64) & SURF.nolight) continue;
    job.rect = { x: 0, y: 0, w, h, first: offset / 4 };
    rects.push(job.rect);
  }
  if (rects.length === 0) return null;

  // Shelves, tallest first. Each lightmap gets a one-pixel border so neighbours do not bleed in.
  const plain: Rect = { x: 0, y: 0, w: 2, h: 2, first: -1 };
  const all = [plain, ...rects].sort((a, b) => b.h - a.h);
  let area = 0;
  for (const r of all) area += (r.w + 2) * (r.h + 2);
  for (let width = 256; width <= MAX_ATLAS; width *= 2) {
    if (width * width < area * 1.1 && width < MAX_ATLAS) continue;
    let x = 0, y = 0, shelf = 0;
    for (const r of all) {
      if (x + r.w + 2 > width) { x = 0; y += shelf; shelf = 0; }
      r.x = x + 1;
      r.y = y + 1;
      x += r.w + 2;
      shelf = Math.max(shelf, r.h + 2);
    }
    const height = Math.ceil((y + shelf) / 4) * 4;
    if (height > MAX_ATLAS) continue;

    const pixels = new Uint8Array(width * height * 3).fill(128);
    const full = encodeLight(1);
    for (const r of all) {
      for (let j = -1; j <= r.h; j++) {
        for (let i = -1; i <= r.w; i++) {
          const to = ((r.y + j) * width + r.x + i) * 3;
          if (r.first < 0) { pixels[to] = pixels[to + 1] = pixels[to + 2] = full; continue; }
          const from = r.first + Math.min(r.h - 1, Math.max(0, j)) * r.w + Math.min(r.w - 1, Math.max(0, i));
          const gain = 2 ** bsp.lighting.i8(from, 3) / 255;
          for (let c = 0; c < 3; c++) pixels[to + c] = encodeLight(bsp.lighting.u8(from, c) * gain);
        }
      }
    }
    return { width, height, pixels, plain: [(plain.x + 1) / width, (plain.y + 1) / height] };
  }
  for (const job of jobs) job.rect = null;
  return null;
}

/** Linear light to an sRGB byte, with room for surfaces brighter than white. */
function encodeLight(v: number): number {
  const x = Math.min(1, Math.max(0, v / LIGHT_RANGE));
  return Math.round((x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255);
}

// -------------------------------------------------------------------- faces

function emitFace(bsp: Bsp, job: Job, atlas: Atlas | null): void {
  const f = job.face;
  const corners = faceCorners(bsp, f)!;
  const info = bsp.faces.i16(f, 10);
  const surface = (job.thing.surfaces[job.kind] ??= new Surface());

  // The side of the plane the face looks out from.
  const plane = bsp.faces.u16(f, 0);
  if (plane >= bsp.planes.count) return;
  const flip = bsp.faces.u8(f, 2) ? -1 : 1;
  const n = [bsp.planes.f32(plane, 0) * flip, bsp.planes.f32(plane, 4) * flip, bsp.planes.f32(plane, 8) * flip];
  const points = corners.map((v) => [bsp.vertexes.f32(v, 0), bsp.vertexes.f32(v, 4), bsp.vertexes.f32(v, 8)]);

  // Colour: the texture's average, which the compiler stored for bounced light.
  const data = bsp.texinfo.i32(info, 68);
  let colour = data >= 0 && data < bsp.texdata.count ? [0, 4, 8].map((o) => bsp.texdata.f32(data, o)) : [0, 0, 0];
  if (!colour.every((c) => c >= 0 && c <= 4) || Math.max(...colour) < 0.02) colour = [0.25, 0.25, 0.25];
  const scale = atlas ? LIGHT_RANGE : 1;
  const [r, g, b] = colour.map((c) => c * scale) as [number, number, number];

  // Where a point falls in this face's lightmap.
  const rect = job.rect;
  const luxel = (p: number[], row: number) => {
    const at = 32 + row * 16;
    return bsp.texinfo.f32(info, at) * p[0]! + bsp.texinfo.f32(info, at + 4) * p[1]! + bsp.texinfo.f32(info, at + 8) * p[2]!
      + bsp.texinfo.f32(info, at + 12) - bsp.faces.i32(f, 28 + row * 4);
  };
  const uv = (s: number, t: number): [number, number] => {
    if (!atlas) return [0, 0];
    if (!rect) return atlas.plain;
    const u = Math.min(rect.w - 1, Math.max(0, s)), v = Math.min(rect.h - 1, Math.max(0, t));
    return [(rect.x + u + 0.5) / atlas.width, (rect.y + v + 0.5) / atlas.height];
  };
  const base = surface.count;
  const add = (p: number[], normal: number[], at: [number, number]) => {
    const q = place(p[0]!, p[1]!, p[2]!), m = turn(normal[0]!, normal[1]!, normal[2]!);
    surface.pos.push(q[0], q[1], q[2]);
    surface.normal.push(m[0], m[1], m[2]);
    surface.uv.push(at[0], at[1]);
    surface.colour.push(r, g, b);
  };

  const disp = bsp.faces.i16(f, 12);
  if (disp >= 0) {
    if (disp >= bsp.dispinfo.count || points.length !== 4) return;
    const power = bsp.dispinfo.i32(disp, 20), first = bsp.dispinfo.i32(disp, 12);
    const side = (1 << power) + 1;
    if (power < 2 || power > 4 || first < 0 || first + side * side > bsp.dispverts.count) return;
    // The grid starts at the corner nearest the stored start point.
    const start = [0, 4, 8].map((o) => bsp.dispinfo.f32(disp, o));
    let nearest = 0, best = Infinity;
    points.forEach((p, i) => {
      const d = (p[0]! - start[0]!) ** 2 + (p[1]! - start[1]!) ** 2 + (p[2]! - start[2]!) ** 2;
      if (d < best) { best = d; nearest = i; }
    });
    const [p0, p1, p2, p3] = [0, 1, 2, 3].map((i) => points[(i + nearest) % 4]!) as [number[], number[], number[], number[]];
    const grid: number[][] = [];
    for (let i = 0; i < side; i++) {
      for (let j = 0; j < side; j++) {
        const u = i / (side - 1), v = j / (side - 1), k = first + i * side + j;
        const dist = bsp.dispverts.f32(k, 12);
        grid.push([0, 1, 2].map((a) => {
          const from = p0[a]! + (p1[a]! - p0[a]!) * u, to = p3[a]! + (p2[a]! - p3[a]!) * u;
          const moved = from + (to - from) * v + bsp.dispverts.f32(k, a * 4) * dist;
          return Number.isFinite(moved) ? moved : from + (to - from) * v;
        }));
      }
    }
    // Smooth normals from the grid itself.
    const cross = (a: number[], b: number[], c: number[]) => [
      (b[1]! - a[1]!) * (c[2]! - a[2]!) - (b[2]! - a[2]!) * (c[1]! - a[1]!),
      (b[2]! - a[2]!) * (c[0]! - a[0]!) - (b[0]! - a[0]!) * (c[2]! - a[2]!),
      (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!),
    ];
    const quad = cross(p0, p1, p3);
    const turned = quad[0]! * n[0]! + quad[1]! * n[1]! + quad[2]! * n[2]! < 0;
    const normals = grid.map(() => [0, 0, 0]);
    const cells: [number, number, number][] = [];
    for (let i = 0; i < side - 1; i++) {
      for (let j = 0; j < side - 1; j++) {
        const a = i * side + j, b2 = a + side, c = b2 + 1, d = a + 1;
        for (const tri of [[a, b2, c], [a, c, d]] as [number, number, number][]) {
          if (turned) tri.reverse();
          const m = cross(grid[tri[0]]!, grid[tri[1]]!, grid[tri[2]]!);
          for (const v of tri) for (let x = 0; x < 3; x++) normals[v]![x]! += m[x]!;
          cells.push(tri);
        }
      }
    }
    grid.forEach((p, k) => {
      const m = normals[k]!, length = Math.hypot(m[0]!, m[1]!, m[2]!);
      const i = Math.floor(k / side), j = k % side;
      add(p, length > 0 ? m.map((x) => x / length) : n, rect ? uv((j / (side - 1)) * (rect.w - 1), (i / (side - 1)) * (rect.h - 1)) : uv(0, 0));
    });
    for (const [a, b2, c] of cells) surface.index.push(base + a, base + b2, base + c);
    return;
  }

  // An ordinary flat polygon, as a fan. Wind it anticlockwise seen from its front.
  let facing = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!, q = points[(i + 1) % points.length]!;
    facing += n[0]! * (p[1]! - q[1]!) * (p[2]! + q[2]!) + n[1]! * (p[2]! - q[2]!) * (p[0]! + q[0]!) + n[2]! * (p[0]! - q[0]!) * (p[1]! + q[1]!);
  }
  for (const p of points) add(p, n, uv(luxel(p, 0), luxel(p, 1)));
  for (let i = 1; i < points.length - 1; i++) {
    if (facing >= 0) surface.index.push(base, base + i, base + i + 1);
    else surface.index.push(base, base + i + 1, base + i);
  }
}

// -------------------------------------------------------------- clip brushes

/** Invisible walls that only stop players. They are brushes, not faces, so their sides are cut out here. */
function clipBrushes(bsp: Bsp, inSky: (x: number, y: number, z: number) => boolean): Surface {
  const out = new Surface();
  let done = 0;
  for (let b = 0; b < bsp.brushes.count && done < 20_000; b++) {
    if (!(bsp.brushes.i32(b, 8) & CONTENTS_PLAYERCLIP)) continue;
    const first = bsp.brushes.i32(b, 0), count = bsp.brushes.i32(b, 4);
    if (first < 0 || count < 4 || count > 64 || first + count > bsp.brushsides.count) continue;
    const planes: number[][] = [];
    for (let s = first; s < first + count; s++) {
      const p = bsp.brushsides.u16(s, 0);
      if (p >= bsp.planes.count) continue;
      planes.push([bsp.planes.f32(p, 0), bsp.planes.f32(p, 4), bsp.planes.f32(p, 8), bsp.planes.f32(p, 12), bsp.brushsides.i16(s, 6)]);
    }
    done++;
    planes.forEach((plane, i) => {
      if (plane[4]) return;
      const [nx, ny, nz, d] = plane as [number, number, number, number];
      const length = Math.hypot(nx, ny, nz);
      if (!(length > 0.5 && length < 2) || !Number.isFinite(d)) return;
      // A huge square on the plane, cut down by every other side.
      const up = Math.abs(nz) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      let u = [up[1]! * nz - up[2]! * ny, up[2]! * nx - up[0]! * nz, up[0]! * ny - up[1]! * nx];
      const size = Math.hypot(u[0]!, u[1]!, u[2]!);
      u = u.map((x) => (x / size) * 70_000);
      const v = [ny * u[2]! - nz * u[1]!, nz * u[0]! - nx * u[2]!, nx * u[1]! - ny * u[0]!];
      let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [0, 1, 2].map((k) => [nx, ny, nz][k]! * d + u[k]! * a! + v[k]! * c!));
      for (let j = 0; j < planes.length && poly.length >= 3; j++) {
        if (j === i) continue;
        const [ox, oy, oz, od] = planes[j] as [number, number, number, number];
        const side = poly.map((p) => ox * p[0]! + oy * p[1]! + oz * p[2]! - od);
        const next: number[][] = [];
        poly.forEach((p, k) => {
          const q = poly[(k + 1) % poly.length]!, a = side[k]!, c = side[(k + 1) % poly.length]!;
          if (a <= 0.01) next.push(p);
          if ((a > 0.01) !== (c > 0.01)) next.push(p.map((x, m) => x + ((q[m]! - x) * (a - 0.01)) / (a - c)));
        });
        poly = next;
      }
      if (poly.length < 3 || poly.length > 64 || !poly.every((p) => p.every((x) => Math.abs(x) < 40_000))) return;
      if (poly.every((p) => inSky(p[0]!, p[1]!, p[2]!))) return;
      const base = out.count;
      for (const p of poly) {
        const q = place(p[0]!, p[1]!, p[2]!);
        out.pos.push(q[0], q[1], q[2]);
      }
      // u, v and the normal are right-handed, so the square is already anticlockwise from outside.
      for (let k = 1; k < poly.length - 1; k++) out.index.push(base, base + k, base + k + 1);
    });
  }
  return out;
}

// --------------------------------------------------------------------- look

function lookOf(bsp: Bsp, lit: boolean): Json {
  const look: Json = {};
  const hex = (c: number[]) => '#' + c.map((v) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const sun = bsp.entities.find((e) => e.classname === 'light_environment');
  if (sun) {
    const yaw = (numbers(sun.angles, 3)[1]! * Math.PI) / 180;
    const pitch = ((sun.pitch !== undefined ? numbers(sun.pitch, 1)[0]! : -numbers(sun.angles, 3)[0]!) * Math.PI) / 180;
    // The way the light travels; the look wants the way to the sun.
    const d = turn(-Math.cos(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch));
    if (d[1] > 0.05) look.sunDir = d.map(round);
    const colour = numbers(sun._light, 4);
    if (colour.slice(0, 3).some((v) => v > 0)) look.sunColor = hex(colour.slice(0, 3));
    const ambient = numbers(sun._ambient, 4);
    if (ambient.slice(0, 3).some((v) => v > 0)) look.ambientSky = hex(ambient.slice(0, 3).map((v) => 128 + v / 2));
  }
  if (lit) {
    // The scenery carries its own light. This lights only the props and players in it.
    look.sunIntensity = sun ? 2 : 0.4;
    look.ambientIntensity = 1.2;
  }
  return look;
}

// ---------------------------------------------------------------------- GLB

type Json = any;

function writeGlb(things: Thing[], clip: Surface, atlas: Atlas | null, markers: Json[], look: Json): Uint8Array {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const views: Json[] = [], accessors: Json[] = [];
  const view = (data: Uint8Array): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: data.length });
    chunks.push(data);
    length += data.length;
    const pad = (4 - (length % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); length += pad; }
    return views.length - 1;
  };
  const accessor = (data: Float32Array | Uint32Array, type: string, bounds = false): number => {
    const size = type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : 3;
    const a: Json = {
      bufferView: view(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
      componentType: data instanceof Uint32Array ? 5125 : 5126, type, count: data.length / size,
    };
    if (bounds) {
      a.min = [Infinity, Infinity, Infinity];
      a.max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < data.length; i++) {
        a.min[i % 3] = Math.min(a.min[i % 3], data[i]!);
        a.max[i % 3] = Math.max(a.max[i % 3], data[i]!);
      }
    }
    return accessors.push(a) - 1;
  };

  const unlit = atlas ? { extensions: { KHR_materials_unlit: {} } } : {};
  const paint = { metallicFactor: 0, roughnessFactor: 1, ...(atlas && { baseColorTexture: { index: 0 } }) };
  const materials: Json[] = [
    { name: 'surface', pbrMetallicRoughness: paint, ...unlit },
    { name: 'glass', pbrMetallicRoughness: { ...paint, baseColorFactor: [1, 1, 1, 0.45] }, alphaMode: 'BLEND', doubleSided: true, ...unlit },
    { name: 'water', pbrMetallicRoughness: { baseColorFactor: [0.16, 0.33, 0.4, 0.6], metallicFactor: 0, roughnessFactor: 0.2 }, alphaMode: 'BLEND', doubleSided: true },
  ];
  const kinds: Kind[] = ['opaque', 'glass', 'water'];

  const meshes: Json[] = [], nodes: Json[] = [], top: number[] = [];
  const shapes = new Map<string, number>();
  for (const thing of things) {
    // Copies of a brush prop differ only in their lightmaps; they take the first one's.
    let shape = '';
    if (thing.prop) {
      for (const kind of kinds) {
        const s = thing.surfaces[kind];
        if (s) shape += `|${kind}:${Array.from(s.pos.done(), (v) => Math.round(v * 500)).join()}:${Array.from(s.colour.data.subarray(0, 3), (v) => Math.round(v * 100)).join()}`;
      }
      const same = shapes.get(shape);
      if (same !== undefined) {
        top.push(nodes.push({ name: thing.name, translation: thing.origin, mesh: same, ...(thing.extras !== undefined && { extras: thing.extras }) }) - 1);
        continue;
      }
    }
    const drawn: Json[] = [], solid: Json[] = [];
    kinds.forEach((kind, material) => {
      const s = thing.surfaces[kind];
      if (!s || s.index.length === 0) return;
      const POSITION = accessor(s.pos.done(), 'VEC3', true), indices = accessor(s.index.done(), 'SCALAR');
      const NORMAL = accessor(s.normal.done(), 'VEC3');
      drawn.push({
        attributes: kind === 'water' ? { POSITION, NORMAL } : { POSITION, NORMAL, TEXCOORD_0: accessor(s.uv.done(), 'VEC2'), COLOR_0: accessor(s.colour.done(), 'VEC3') },
        indices, material,
      });
      if (kind !== 'water') solid.push({ attributes: { POSITION }, indices });
    });
    if (thing === things[0] && clip.index.length > 0) {
      solid.push({ attributes: { POSITION: accessor(clip.pos.done(), 'VEC3', true) }, indices: accessor(clip.index.done(), 'SCALAR') });
    }
    if (drawn.length === 0 && solid.length === 0) continue;
    const node: Json = { name: thing.name, ...(thing.extras !== undefined && { extras: thing.extras }) };
    if (thing.origin.some((v) => v !== 0)) node.translation = thing.origin;
    if (drawn.length > 0) node.mesh = meshes.push({ name: thing.name, primitives: drawn }) - 1;
    if (thing.prop && node.mesh !== undefined) shapes.set(shape, node.mesh);
    top.push(nodes.push(node) - 1);
    // Players collide with these copies of the shape. Inside a prop they are ignored.
    if (thing.solid && solid.length > 0) {
      const mesh = meshes.push({ name: `COL_${thing.name}`, primitives: solid }) - 1;
      node.children = [nodes.push({ name: `COL_${thing.name}`, mesh }) - 1];
    }
  }
  for (const marker of markers) top.push(nodes.push(marker) - 1);

  const json: Json = {
    asset: { version: '2.0', generator: 'Propergander BSP import' },
    scene: 0,
    scenes: [{ name: 'map', nodes: top, extras: { tagline: 'Converted from a Source engine map', look } }],
    nodes, meshes, materials, accessors,
  };
  if (atlas) {
    json.extensionsUsed = ['KHR_materials_unlit'];
    json.images = [{ name: 'lighting', mimeType: 'image/png', bufferView: view(png(atlas.width, atlas.height, atlas.pixels)) }];
    // No mipmaps: small ones would mix neighbouring lightmaps.
    json.samplers = [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }];
    json.textures = [{ source: 0, sampler: 0 }];
  }
  json.bufferViews = views;
  json.buffers = [{ byteLength: length }];

  const text = Buffer.from(JSON.stringify(json));
  const jsonLength = Math.ceil(text.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + jsonLength + 8 + length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLength, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsonLength);
  out.set(text, 20);
  dv.setUint32(20 + jsonLength, length, true);
  dv.setUint32(24 + jsonLength, 0x004e4942, true);
  let at = 28 + jsonLength;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

/** An RGB PNG from 3 bytes a pixel. */
function png(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    let c = 0xffffffff;
    for (let i = 0; i < body.length; i++) c = CRC[(c ^ body[i]!) & 255]! ^ (c >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
