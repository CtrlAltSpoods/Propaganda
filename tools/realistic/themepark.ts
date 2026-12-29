/**
 * Bakes Everjoy Park, the abandoned theme park: the rides and buildings from
 * `themepark_build.ts`, what has grown over them from `park_plants.ts`, and
 * the things to hide as from `themepark_props.ts`. Every scan is CC0, from
 * Poly Haven. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake themepark
 *
 * where <out> is packs/themepark. The folder's name is the map's id.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Document, Material, NodeIO } from '@gltf-transform/core';
import { EXTMeshGPUInstancing, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Vector3 } from 'three';
import sharp from 'sharp';
import { hdri, model, modelMap, PACKS, texture } from './fetch.ts';
import { createRng } from '../../shared/rng.ts';
import { Builder, compress, createIo, type V3, writeVariant } from './kit.ts';
import { clearance, Mesher, smooth } from './park_mesh.ts';
import { type Growing, type LeafPicture, NETTLES, plantAll, type PlantKind, SPRIG, standing, thinPlants } from './park_plants.ts';
import { buildPark, HALF, LAMPS, type Plan, SIGNS, type SignId, SURFACE, ZONES } from './themepark_build.ts';
import { builtMesher, cutProp, floorAt, liteTriangles, PARK_ITEMS, type ParkKey, placements, SCAN_SIZES } from './themepark_props.ts';
import { boughs, cover, cutOut, ragged, repaint, signs, sky, type Spot } from './themepark_textures.ts';

/** The colour everything fades to, as the sky picture has it at the horizon. */
const MIST: V3 = [184, 189, 190];

export const EXTRAS = {
  tagline: 'The fun stopped. The props stayed.',
  description: 'Everjoy Park, years after closing day: a big wheel, a coaster track you can climb, dodgems, a ghost train and an alley of stalls, all rusting under the ivy.',
  suggestedPlayers: [6, 16],
  // Open ground with long views: bots who hunt here find everyone sooner than in the hotel, and at this length win about half the rounds.
  suggestedHunt: 150,
  look: {
    style: 'realistic', exposure: 1.55,
    skyTop: '#8d9aa6', skyHorizon: '#c3c8c8', fog: '#b4babb', fogNear: 14, fogFar: 190,
    sunColor: '#ffe6c6', sunIntensity: 3.9, sunDir: [-0.62, 0.42, 0.66],
    ambientSky: '#c4ced6', ambientGround: '#5c584c', ambientIntensity: 1.1,
  },
  rooms: ZONES,
  lamps: LAMPS,
};

export const HUNTERS: [number, number, number][] = [[-1.6, 23.6, 0], [0, 23.9, 0], [3.4, 23.9, 0], [-3.2, 24, 0], [-5.2, 21.2, 0], [5.2, 21, 0], [-1, 21.9, 0], [6, 23.2, 0]];
export const HIDERS: [number, number, number][] = [
  [-24.8, 9.6, 2], [-21, 19, 0.6], [-13, 12.6, -1], [-9.6, 5, 1.4], [3.8, 7.6, -1.6], [11.6, 2, -1.6], [20.8, 13.4, 0], [17, 22.4, 1], [28.8, 14.4, -0.6], [22, -17, 0.6], [13.4, -13, 2.4],
  [4.6, -8, 1], [-11.4, -15.6, 2.4], [-24.4, -18.8, 1.2], [-20.4, -5.4, 0.8], [-27.2, 2.6, 0],
];

export interface Built { doc: Document; mesher: Mesher; plan: Plan; props: { item: ParkKey; name: string; pos: V3; yaw: number; size: V3; optional: boolean }[] }

const image = async (path: string | Buffer, side: number): Promise<Buffer> => {
  const meta = await sharp(path).metadata();
  if (Math.max(meta.width, meta.height) <= side) return typeof path === 'string' ? readFileSync(path) : path;
  return sharp(path).resize(side, side, { fit: 'inside', kernel: 'lanczos3' }).png().toBuffer();
};
const mime = (b: Buffer) => (b[0] === 0x89 ? 'image/png' : 'image/jpeg');

/** Every surface of the park. Without pictures they are plain, which is all the tests need. */
async function materials(doc: Document, pictures: boolean): Promise<{ get: (name: string) => Material; leaf: (m: LeafPicture) => Material; spots: Record<SignId, Spot> }> {
  const made = new Map<string, Material>(), names = Object.keys(SIGNS) as SignId[];
  const blank = Object.fromEntries(names.map((n) => [n, [0, 0, 1, 1] as Spot])) as Record<SignId, Spot>;
  const plain = (name: string, colour: V3, rough: number, metal = 0) => {
    const m = doc.createMaterial(name).setBaseColorFactor([...colour, 1]).setRoughnessFactor(rough).setMetallicFactor(metal);
    made.set(name, m);
    return m;
  };
  if (!pictures) {
    for (const n of Object.keys(SURFACE)) plain(n, [0.6, 0.6, 0.6], 0.9);
    for (const [i, n] of ['bough', 'cover', 'nettle', 'grassy', 'fern', 'dock', 'bark'].entries()) plain(`leaf_${n}`, [0.3, 0.5, i / 10], 0.9);
    return { get: (n) => made.get(n)!, leaf: (m) => made.get(`leaf_${m}`)!, spots: blank };
  }
  const shared = new Map<string, ReturnType<Document['createTexture']>>();
  const put = async (key: string, source: string | Buffer, side: number) => {
    let t = shared.get(key);
    if (!t) {
      const bytes = await image(source, side);
      shared.set(key, (t = doc.createTexture(key).setImage(new Uint8Array(bytes)).setMimeType(mime(bytes))));
    }
    return t;
  };
  /** A scan as a surface; `colour` replaces its picture, and `fine` is how sharp its relief is kept. */
  const scan = async (name: string, id: string, o: { colour?: Buffer; factor?: V3; rough?: number; metal?: number; fine?: number; side?: number; cut?: boolean; flat?: boolean } = {}) => {
    const set = await texture(id, '1k'), fine = o.fine ?? 512;
    const m = doc.createMaterial(name).setBaseColorTexture(await put(o.colour ? `${name}_color` : `${id}_color`, o.colour ?? set.color, o.side ?? 1024))
      .setBaseColorFactor([...(o.factor ?? [1, 1, 1]), 1]).setRoughnessFactor(o.rough ?? 1).setMetallicFactor(o.metal ?? 1);
    const arm = await put(`${id}_arm`, set.arm, 512);
    m.setMetallicRoughnessTexture(arm).setOcclusionTexture(arm);
    if (!o.flat) m.setNormalTexture(await put(`${id}_normal`, set.normal, fine));
    if (o.cut) m.setAlphaMode('MASK').setAlphaCutoff(0.42);
    made.set(name, m);
  };
  const sat = (r: number, g: number, b: number) => { const hi = Math.max(r, g, b); return hi ? (hi - Math.min(r, g, b)) / hi : 0; };
  const rusty = await texture('rusty_metal_02', '1k'), clean = (r: number, g: number, b: number) => 1 - smooth(0.42, 0.66, sat(r, g, b));
  const coat = (c: V3) => repaint(rusty.color, c, clean, 'clean', 0.8, [0.52, 0.36, 0.3]);
  await scan('paintRed', 'rusty_metal_02', { colour: await coat([138, 32, 26]), metal: 0.2, rough: 0.9 });
  await scan('paintBlue', 'rusty_metal_02', { colour: await coat([44, 82, 106]), metal: 0.2, rough: 0.9 });
  await scan('paintYellow', 'rusty_metal_02', { colour: await coat([190, 134, 42]), metal: 0.2, rough: 0.9 });
  await scan('paintCream', 'rusty_metal_02', { colour: await coat([196, 188, 166]), metal: 0.2, rough: 0.9 });
  await scan('rust', 'rusty_metal_05', { metal: 0.35, factor: [0.85, 0.8, 0.78] });
  await scan('tread', 'metal_plate', { metal: 0.5, factor: [1, 0.96, 0.92] });
  await scan('iron', 'worn_corrugated_iron', { metal: 0.45 });
  const peel = await texture('weathered_peeling_timber', '1k');
  await scan('timber', 'weathered_peeling_timber', { colour: await repaint(peel.color, [214, 208, 192], (r, g) => (g - r * 0.9) / 22 + 0.05, 'peel', 0.55, [0.86, 0.82, 0.8]), metal: 0, fine: 1024 });
  await scan('boards', 'wood_planks_grey', { metal: 0 });
  const blue = await texture('blue_painted_planks', '1k');
  await scan('siding', 'blue_painted_planks', { colour: await repaint(blue.color, [198, 194, 184], (r, _g, b) => (b - r) / 14 + 0.35, 'pale', 1), metal: 0 });
  await scan('plaster', 'worn_mossy_plasterwall', { metal: 0 });
  await scan('wallpaper', 'decrepit_wallpaper', { metal: 0 });
  await scan('asphalt', 'asphalt_04', { metal: 0, factor: [0.62, 0.62, 0.63], fine: 1024 });
  await scan('paving', 'cracked_concrete', { metal: 0, factor: [0.98, 1, 1], fine: 1024 });
  const lawn = await texture('leafy_grass', '1k'), litter = await texture('leaves_forest_ground', '1k');
  const turf = await ragged(lawn.color, 'grass', [0.86, 0.95, 0.8]);
  await scan('grass', 'leafy_grass', { colour: turf, metal: 0, cut: true });
  made.set('lawn', doc.createMaterial('lawn').setBaseColorTexture(shared.get('grass_color')!).setRoughnessFactor(1).setMetallicFactor(0));
  await scan('leaves', 'leaves_forest_ground', { colour: await ragged(litter.color, 'leaves', [1, 1, 1], 2), metal: 0, cut: true });
  await scan('canvas', 'rough_linen', { metal: 0, colour: await repaint((await texture('rough_linen', '1k')).color, [205, 200, 188], () => 1, 'cloth', 1.2), side: 512, fine: 256 });
  const rag = await ragged(lawn.color, 'puddle', [0, 0, 0], 0.4);
  made.set('puddle', doc.createMaterial('puddle').setBaseColorTexture(await put('puddle_color', rag, 512)).setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.12).setMetallicFactor(0).setAlphaMode('BLEND'));
  const painted = await signs(names.map((n) => SIGNS[n]), peel.color);
  made.set('sign', doc.createMaterial('sign').setBaseColorTexture(await put('sign_color', painted.image, 1024)).setRoughnessFactor(0.75).setMetallicFactor(0));
  plain('mirror', [0.62, 0.64, 0.62], 0.3, 1);
  plain('bulb', [0.8, 0.8, 0.8], 0.4);
  plain('black', [0.9, 0.9, 0.9], 0.75);
  made.get('black')!.setBaseColorFactor([0.8, 0.8, 0.8, 1]);
  const cut = async (name: string, id: string, map: string, find: RegExp, side: number, cutoff = 0.35, factor: V3 = [1, 1, 1], make = async (b: Buffer) => b) => {
    const doc0 = await readIo.read(await model(id)), mats = doc0.getRoot().listMaterials();
    const src = (mats.find((m) => find.test(m.getName())) ?? mats[0]!).getBaseColorTexture()!.getImage()!;
    const m = doc.createMaterial(name).setBaseColorTexture(await put(`${name}_color`, await make(await cutOut(Buffer.from(src), await modelMap(id, map), side)), side)).setBaseColorFactor([...factor, 1])
      .setRoughnessFactor(1).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(cutoff);
    // A leaf's back is lit as its front is, and seen against the sun such a surface would shine white.
    if (name !== 'wire') m.setExtension('KHR_materials_specular', doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0));
    made.set(name, m);
  };
  const readIo = await createIo();
  readIo.registerExtensions([KHRTextureTransform]);
  await cut('wire', 'modular_chainlink_fence', 'wire_alpha', /wire/, 512, 0.3, [0.8, 0.62, 0.5]);
  await cut('leaf_bough', 'tree_small_02', 'leaves_alpha', /leaves/, 1024, 0.4, [1, 1, 1], (b) => boughs(b, SPRIG, createRng(21)));
  await cut('leaf_cover', 'nettle_plant', 'Alpha', /./, 1024, 0.4, [1, 1, 1], (b) => cover(b, NETTLES, createRng(22)));
  await cut('leaf_nettle', 'nettle_plant', 'Alpha', /./, 1024);
  await cut('leaf_grassy', 'grass_medium_01', 'Alpha', /./, 1024, 0.3);
  await cut('leaf_fern', 'fern_02', 'Alpha', /./, 512);
  await cut('leaf_dock', 'weed_plant_02', 'Alpha', /./, 512);
  await cut('leaf_bark', 'searsia_lucida', 'Alpha', /^searsia_lucida$/, 512, 0.3);
  return { get: (n) => made.get(n) ?? (() => { throw new Error(`No material ${n}`); })(), leaf: (m) => made.get(`leaf_${m}`)!, spots: Object.fromEntries(names.map((n, i) => [n, painted.spots[i]!])) as Record<SignId, Spot> };
}

/** Trees that stand inside the fence, trunks solid. */
const TREES: { x: number; z: number; kind: PlantKind; scale: number; from?: number }[] = [
  { x: -13.4, z: -9.4, kind: 'Tree', scale: 0.8 }, { x: 11.2, z: -5.6, kind: 'Tree_Thin', scale: 0.75 }, { x: -12.6, z: 20.4, kind: 'Tree', scale: 0.72 }, { x: 30.2, z: -4.6, kind: 'Tree', scale: 0.7 },
  { x: 25.6, z: 16.6, kind: 'Tree_Thin', scale: 0.62 }, { x: 19.6, z: -17.4, kind: 'Tree', scale: 0.62 }, { x: -29.8, z: 24.6, kind: 'Tree_Thin', scale: 0.8 }, { x: 11.8, z: 18, kind: 'Sapling', scale: 1 },
  { x: 17.4, z: 8.7, kind: 'Sapling', scale: 1.25, from: 0.25 }, { x: -28.3, z: -11.3, kind: 'Sapling', scale: 1.2 }, { x: -18.6, z: 6.4, kind: 'Sapling', scale: 0.9 }, { x: 4.6, z: -18.2, kind: 'Sapling', scale: 1.1 },
  { x: -29.6, z: -18, kind: 'Sapling', scale: 1 }, { x: 24.6, z: -19.6, kind: 'Sapling', scale: 0.9 },
];

function growth(p: Mesher, plan: Plan, props: Built['props']): Growing[] {
  const out: Growing[] = [], [X, Z] = HALF, r = p.random.bind(p), TAU = Math.PI * 2;
  const indoors = (x: number, z: number) => ZONES.some((q) => q.kind === 'room' && x > q.min[0] - 0.3 && x < q.max[0] + 0.3 && z > q.min[2] - 0.3 && z < q.max[2] + 0.3);
  const low = p.solids.filter((s) => s.max[1] > 0.05 && s.min[1] < 0.5 && s.zone !== 'edge');
  const gap = (x: number, z: number) => { let d = 3; for (const s of low) if (x > s.min[0] - d && x < s.max[0] + d && z > s.min[2] - d && z < s.max[2] + d) d = Math.min(d, clearance(s, x, z)); return d; };
  const beside = (x: number, z: number) => props.every((q) => Math.hypot(q.pos[0] - x, q.pos[2] - z) > Math.max(q.size[0], q.size[2]) * 0.45);
  for (const t of TREES) {
    const y = t.from ?? 0;
    out.push({ kind: t.kind, matrix: standing(t.x, y, t.z, r(0, TAU), t.scale) });
  }
  // Tufts come up where feet do not go, and along the foot of anything that stands still.
  for (let i = 0; i < 9000; i++) {
    const x = r(-X + 0.2, X - 0.2), z = r(-Z + 0.2, Z - 0.2), d = gap(x, z);
    if (d < 0.06 || indoors(x, z)) continue;
    const w = plan.wild(x, z), edge = Math.min(X - Math.abs(x), Z - Math.abs(z)), foot = smooth(0.7, 0.1, Math.min(d, edge));
    const want = Math.max(smooth(0.3, 0.95, w) * 0.75, foot * 0.5 * smooth(0.02, 0.4, w + 0.12));
    if (p.rng() > want || !beside(x, z)) continue;
    const q = p.rng(), thick = w > 0.7;
    const kind: PlantKind = q < 0.34 ? 'Grass' : q < 0.58 ? 'Grass_Low' : q < (thick ? 0.8 : 0.66) ? 'Long_Grass' : q < 0.86 ? 'Nettles' : q < 0.93 ? 'Dock' : 'Fern';
    out.push({ kind, matrix: standing(x, 0, z, r(0, TAU), r(0.7, 1.25)) });
  }
  // Bushes in the corners and against the fence.
  let bushes = 0;
  for (let i = 0; i < 4000 && bushes < 95; i++) {
    const x = r(-X + 0.6, X - 0.6), z = r(-Z + 0.6, Z - 0.6), d = gap(x, z), edge = Math.min(X - Math.abs(x), Z - Math.abs(z));
    if (d < 0.5 || indoors(x, z) || plan.wild(x, z) < 0.62 || (edge > 2 && p.rng() < 0.7) || !beside(x, z)) continue;
    out.push({ kind: p.rng() < 0.6 ? 'Shrub' : 'Thicket', matrix: standing(x, -0.05, z, r(0, TAU), r(0.65, 1.25)) });
    bushes++;
  }
  // Brambles fill the slit behind the ghost train.
  for (let z = -13; z < 4; z += 1.1) out.push({ kind: 'Thicket', matrix: standing(-31.5, 0, z, r(0, TAU), 0.8) });
  // Ivy: thick at the foot, thinner and narrower as it climbs.
  for (const c of plan.ivy) {
    const along = new Vector3(...c.along), side = new Vector3().crossVectors(along, new Vector3(...c.out)).normalize(), face = new Vector3().crossVectors(side, along).normalize(), at = new Vector3(...c.at);
    const post = c.wide < 0.3, step = post ? 0.42 : 0.3;
    for (let h = 0.15; h < c.spread; h += step) {
      const t = h / c.spread, half = post ? 0 : c.wide * (1 - t * 0.75) * r(0.6, 1.1), many = post ? 1 : Math.max(1, Math.round(half * 2.1));
      for (let k = 0; k < many; k++) {
        if (p.rng() < t * 0.45) continue;
        const s = post ? r(0.75, 1.2) * (1 - t * 0.35) : r(0.75, 1.25) * (1 - t * 0.3), e = post ? 0 : ((k + 0.5) / many - 0.5) * 2 * half + r(-0.15, 0.15);
        const q = at.clone().addScaledVector(along, h + r(-0.1, 0.1)).addScaledVector(side, e).addScaledVector(face, post ? 0 : 0.01);
        const basis = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, along, face)).multiply(new Quaternion().setFromAxisAngle(new Vector3(post ? 0 : 0, post ? 1 : 0, post ? 0 : 1), post ? r(0, TAU) : r(-0.5, 0.5)));
        out.push({ kind: post ? 'Ivy_Post' : p.rng() < 0.5 + t * 0.4 ? 'Ivy_Sparse' : 'Ivy', matrix: new Matrix4().compose(q, basis, new Vector3(s, s, s)) });
      }
    }
  }
  // The wood beyond the fence, fading into the mist.
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * TAU + r(-0.04, 0.04), k = i % 3, d = 3 + k * 9 + r(0, 7);
    const m = Math.max(Math.abs(Math.cos(a)) / X, Math.abs(Math.sin(a)) / Z), e = 1 / m + d;
    const x = Math.cos(a) * e, z = Math.sin(a) * e;
    out.push({ kind: k ? 'Tree_Far' : p.rng() < 0.5 ? 'Tree' : 'Tree_Thin', matrix: standing(x, k * 0.25 - 0.2, z, r(0, TAU), r(0.8, 1.45)) });
  }
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * TAU, m = Math.max(Math.abs(Math.cos(a)) / X, Math.abs(Math.sin(a)) / Z), e = 1 / m + r(1.2, 4);
    out.push({ kind: p.rng() < 0.5 ? 'Shrub' : 'Thicket', matrix: standing(Math.cos(a) * e, 0, Math.sin(a) * e, r(0, TAU), r(1.2, 2.2)) });
  }
  return out;
}

export async function buildThemepark(io: NodeIO, pictures = true): Promise<Built> {
  const b = new Builder(io, 'Everjoy Park'), doc = b.doc;
  const mats = await materials(doc, pictures), p = new Mesher(SURFACE);
  const plan = buildPark(p, mats.spots);
  p.inZone('trees', () => { for (const t of TREES) p.at(t.x, 0, t.z, 0, () => p.solidRound(t.kind === 'Sapling' ? 0.1 : 0.24, t.from ?? 0, 3.5, 6)); });

  // Things to be. Copies share one model.
  const props: Built['props'] = [], order = placements(), sizes = new Map<ParkKey, { size: V3; path?: string; parts?: ReturnType<Mesher['flush']> }>();
  for (const key of new Set(order.map((o) => o.item))) {
    const item = PARK_ITEMS[key];
    if (item.build || !pictures) {
      const m = builtMesher(), [w, h, d] = SCAN_SIZES[key] ?? [1, 1, 1];
      // Without pictures there are no scans either, so a block stands in for each.
      if (item.build) item.build(m);
      else m.box('timber', [-w / 2, 0, -d / 2], [w / 2, h, d / 2]);
      const parts = m.flush(doc, b.scene, mats.get);
      const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
      for (const n of parts) {
        b.scene.removeChild(n);
        const a = n.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!, mn = a.getMin([]), mx = a.getMax([]);
        for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, mn[i]!); hi[i] = Math.max(hi[i]!, mx[i]!); }
      }
      sizes.set(key, { size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], parts });
    } else {
      const path = await cutProp(io, key);
      const size = await b.size(path), was = SCAN_SIZES[key];
      if (!was || size.some((v, i) => Math.abs(v - was[i]!) > 0.02)) console.log(`  ! SCAN_SIZES says ${was} for ${key}, but it is ${size.map((v) => v.toFixed(3)).join(', ')}`);
      sizes.set(key, { size, path });
    }
  }
  const counts = new Map<string, number>();
  for (const o of order) {
    const item = PARK_ITEMS[o.item], had = sizes.get(o.item)!, name = `PROP_${item.name}${o.optional ? '_OPT' : ''}`;
    const under = floorAt(p, o.x, o.z, o.y === undefined ? 1.25 : o.y + 0.12);
    // Given a height with no floor there, it lies on something else that can be moved: a tyre on a tyre.
    const pos: V3 = [o.x, o.y !== undefined && Math.abs(under - o.y) > 0.13 ? o.y : under, o.z];
    if (had.path) await b.place(had.path, name, pos, o.yaw);
    else {
      const n = counts.get(name) ?? 0;
      counts.set(name, n + 1);
      const holder = doc.createNode(n ? `${name}.${String(n).padStart(3, '0')}` : name).setTranslation(pos).setRotation([0, Math.sin(o.yaw / 2), 0, Math.cos(o.yaw / 2)]);
      for (const part of had.parts!) holder.addChild(doc.createNode(part.getMesh()!.getName().replace('NOCOL_park_', '')).setMesh(part.getMesh()));
      b.scene.addChild(holder);
    }
    props.push({ item: o.item, name: item.name, pos, yaw: o.yaw, size: had.size, optional: o.optional });
  }
  for (const s of sizes.values()) for (const n of s.parts ?? []) n.dispose();

  p.flush(doc, b.scene, mats.get);
  const grown = plantAll(doc, b.scene, growth(p, plan, props), mats.leaf);
  console.log(`  ${p.triangles()} triangles of park, ${Math.round(grown.triangles)} of plants in ${grown.copies} copies`);

  if (pictures) {
    const at = 118, dome = doc.createMaterial('sky_glass').setBaseColorTexture(doc.createTexture('sky').setImage(new Uint8Array(await sky(await hdri('kloofendal_overcast_puresky', '1k'), MIST, 0.85, 1.2, 0.45))).setMimeType('image/png'))
      .setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit());
    const [sx, , sz] = EXTRAS.look.sunDir as V3, sun = Math.atan2(sx, sz), pos: number[] = [], uv: number[] = [], idx: number[] = [], nu = 40, nv = 16;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const up = -0.12 + (j / nv) * (Math.PI / 2 + 0.12), a = (i / nu) * Math.PI * 2;
      pos.push(Math.sin(a) * Math.cos(up) * at, Math.sin(up) * at, Math.cos(a) * Math.cos(up) * at);
      // The picture's middle is its brightest part, and goes where the sun is. Seen from inside, it runs the other way.
      uv.push(0.5 - (a - sun) / (Math.PI * 2), 0.5 - up / Math.PI);
      if (i < nu && j < nv) { const k = j * (nu + 1) + i; idx.push(k, k + nu + 2, k + 1, k, k + nu + 1, k + nu + 2); }
    }
    const buffer = doc.getRoot().listBuffers()[0]!, prim = doc.createPrimitive().setMaterial(dome).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer))
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer)).setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buffer));
    b.scene.addChild(doc.createNode('NOCOL_Sky').setMesh(doc.createMesh('NOCOL_Sky').addPrimitive(prim)));
  }
  for (const [x, z, yaw] of HIDERS) b.spawn('PROP', [x, floorAt(p, x, z), z], yaw);
  for (const [x, z, yaw] of HUNTERS) b.spawn('HUNTER', [x, floorAt(p, x, z), z], yaw);
  b.scene.setExtras(EXTRAS);
  await b.finish();
  return { doc, mesher: p, plan, props };
}

/** Props that stand in something solid, or in each other. */
export function clashes({ mesher, props }: Built): string[] {
  const out: string[] = [];
  const foot = (q: Built['props'][number], grow = -0.02) => {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), hx = q.size[0] / 2 + grow, hz = q.size[2] / 2 + grow;
    return Array.from({ length: 49 }, (_, i) => { const u = ((i % 7) / 3 - 1) * hx, v = (Math.floor(i / 7) / 3 - 1) * hz; return [q.pos[0] + u * c + v * s, q.pos[2] - u * s + v * c] as const; });
  };
  props.forEach((q, i) => {
    const pts = foot(q);
    for (const s of mesher.solids) {
      if (s.max[1] < q.pos[1] + 0.03 || s.min[1] > q.pos[1] + q.size[1] - 0.03) continue;
      if (pts.some(([x, z]) => x > s.min[0] && x < s.max[0] && z > s.min[2] && z < s.max[2] && clearance(s, x, z) === 0)) { out.push(`${q.name} at ${q.pos[0].toFixed(1)}, ${q.pos[2].toFixed(1)} is in ${s.zone} ${s.min.map((v) => v.toFixed(1))} to ${s.max.map((v) => v.toFixed(1))}`); break; }
    }
    for (const o of props.slice(i + 1)) {
      if (o.pos[1] > q.pos[1] + q.size[1] - 0.02 || q.pos[1] > o.pos[1] + o.size[1] - 0.02 || Math.hypot(o.pos[0] - q.pos[0], o.pos[2] - q.pos[2]) > 4) continue;
      const c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      if (pts.some(([x, z]) => { const dx = x - o.pos[0], dz = z - o.pos[2]; return Math.abs(dx * c - dz * s) < o.size[0] / 2 - 0.02 && Math.abs(dx * s + dz * c) < o.size[2] / 2 - 0.02; })) out.push(`${q.name} at ${q.pos[0].toFixed(1)}, ${q.pos[2].toFixed(1)} meets ${o.name} at ${o.pos[0].toFixed(1)}, ${o.pos[2].toFixed(1)}`);
    }
  });
  return out;
}

export async function parkIo(): Promise<NodeIO> {
  return (await createIo()).registerExtensions([EXTMeshGPUInstancing, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform]);
}

export async function bakeThemepark(out: string, draft = false, phonesOnly = false): Promise<void> {
  const io = await parkIo(), built = await buildThemepark(io), { doc, props } = built;
  for (const c of clashes(built)) console.log(`  ! ${c}`);
  console.log(`  ${props.length} props of ${new Set(props.map((q) => q.item)).size} kinds, ${props.filter((q) => q.optional).length} of them only in some rounds`);
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  if (draft) {
    // For looking at while building: the pictures as they are, which takes seconds instead of minutes.
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'map.glb'), (await compress(io, doc, null)).glb);
    return;
  }
  if (!phonesOnly) {
    const desktop = await writeVariant(io, doc, join(out, 'map.glb'), { textureSize: 1024, quality: 190, sharpNormals: false });
    console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)})`);
  }
  // Phones get the same plants in the same places, each drawn with far fewer leaves.
  thinPlants(doc);
  const small = await writeVariant(io, doc, join(out, 'map.lite.glb'), { textureSize: 512, quality: 95, sharpNormals: false, budget: liteTriangles });
  console.log(`lite ${mb(small.bytes)} (textures ${mb(small.textures)})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  await bakeThemepark(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : join(PACKS, 'themepark'), process.argv.includes('--draft'), process.argv.includes('--phones'));
}
