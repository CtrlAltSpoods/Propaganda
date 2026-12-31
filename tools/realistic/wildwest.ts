/**
 * Bakes Mercy Junction, the Wild West town at sundown: the buildings from
 * `wildwest_build.ts`, the train from `wildwest_train.ts`, the desert and the
 * sky from `wildwest_land.ts`, and the things to hide as from
 * `wildwest_props.ts`. Every scan is CC0, from Poly Haven. Writes
 *
 *   <out>/map.glb        desktop
 *   <out>/map.lite.glb   phones and Low quality
 *
 *   npm run packs:bake wildwest
 *
 * where <out> is packs/wildwest. The folder's name is the map's id.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Document, Material, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';
import { PACKS, texture } from './fetch.ts';
import { prepareItem } from './hotel_props.ts';
import { Builder, compress, createIo, type V3, writeVariant } from './kit.ts';
import { clearance, Mesher } from './park_mesh.ts';
import { repaint } from './themepark_textures.ts';
import { buildTown, type Town, ZONES } from './wildwest_build.ts';
import { SURFACE } from './wildwest_kit.ts';
import { drawLand, SUN, thinScrub } from './wildwest_land.ts';
import { floorAt, ITEMS, liteTriangles, placements, type WestKey } from './wildwest_props.ts';
import { signPicture, SPOTS } from './wildwest_textures.ts';

export const TITLE = 'Mercy Junction';

export const EXTRAS = {
  tagline: "Population: fewer than you'd think.",
  description: 'A frontier town at sundown: a saloon with a balcony, a bank with its vault open, a jail with a hole in it, stables with a hay loft, plank bridges between the roofs, and the evening train standing at the station.',
  suggestedPlayers: [6, 16],
  suggestedHunt: 210,
  look: {
    style: 'realistic', exposure: 1.15,
    skyTop: '#5a6c94', skyHorizon: '#e39a5c', fog: '#d99a68', fogNear: 60, fogFar: 900,
    sunColor: '#ffa868', sunIntensity: 11, sunDir: SUN,
    ambientSky: '#b4c2e6', ambientGround: '#86624a', ambientIntensity: 1.5,
  },
};

/** East end of the street, by the freight wagon. */
export const HUNTERS: [number, number, number][] = [[24.4, -2.6, 1.57], [26, -1.4, 1.57], [24.6, 0, 1.57], [26.2, 1.4, 1.57], [24.4, 2.8, 1.57], [27.6, -2.8, 1.57], [27.8, 0.2, 1.57], [27.4, 3, 1.57]];
/** Along the town, in and out of doors. */
export const HIDERS: [number, number, number][] = [
  [-19.6, -8.6, 0], [-16.4, -12.6, 1], [-29, -12, 1.5], [-6.8, -10.4, 0], [-5.6, -16.4, 0], [5.2, -9.4, 0], [5.2, -14, 0], [13.6, -9, 0], [-20.4, 9, 3.1], [-20.8, 14, 0], [-7.8, 8.8, 3.1], [12.4, 10.8, 3.1], [7.2, 12, 0], [1.2, 9.6, 0], [-9.8, -1.2, 0], [6.4, 0.6, 0],
];

export interface Placed { item: WestKey; name: string; pos: V3; yaw: number; size: V3; optional: boolean }
export interface Built { b: Builder; doc: Document; mesher: Mesher; town: Town; props: Placed[] }

const image = async (path: string | Buffer, side: number): Promise<Buffer> => {
  const meta = await sharp(path).metadata();
  if (Math.max(meta.width, meta.height) <= side) return typeof path === 'string' ? readFileSync(path) : path;
  return sharp(path).resize(side, side, { fit: 'inside', kernel: 'lanczos3' }).png().toBuffer();
};
const mime = (b: Buffer) => (b[0] === 0x89 ? 'image/png' : 'image/jpeg');

/** Every surface of the town. Without pictures they are plain, which is all the tests need. */
async function materials(doc: Document, pictures: boolean): Promise<Map<string, Material>> {
  const made = new Map<string, Material>();
  const plain = (name: string, colour: V3, rough: number, metal = 0): Material => {
    const m = doc.createMaterial(name).setBaseColorFactor([...colour, 1]).setRoughnessFactor(rough).setMetallicFactor(metal);
    made.set(name, m);
    return m;
  };
  if (!pictures) {
    for (const n of Object.keys(SURFACE)) plain(n, [0.6, 0.6, 0.6], 0.9);
    return made;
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
  /** A scan as a surface. `paint` replaces its colour, keeping its light and dark. */
  const scan = async (name: string, id: string, o: { paint?: V3; contrast?: number; factor?: V3; rough?: number; metal?: number; side?: number; fine?: number; matt?: boolean } = {}) => {
    const set = await texture(id, '1k'), side = o.side ?? 1024;
    const colour = o.paint ? await repaint(set.color, o.paint, () => 1, `west-${name}`, o.contrast ?? 1) : set.color;
    const arm = await put(`${id}_arm`, set.arm, 512), m = doc.createMaterial(name).setBaseColorTexture(await put(o.paint ? `${name}_color` : `${id}_color`, colour, side)).setBaseColorFactor([...(o.factor ?? [1, 1, 1]), 1])
      .setRoughnessFactor(o.rough ?? 1).setMetallicFactor(o.metal ?? 0).setMetallicRoughnessTexture(o.matt ? null : arm).setOcclusionTexture(arm).setNormalTexture(await put(`${id}_normal`, set.normal, o.fine ?? Math.min(side, 1024)));
    made.set(name, m);
  };
  // Boards that will be tinted plank by plank are painted pale first, so that a colour comes out as asked.
  await scan('clap', 'brown_planks_05', { paint: [214, 206, 192], contrast: 1.1 });
  await scan('barn', 'weathered_planks', { paint: [176, 158, 138], contrast: 1.05 });
  await scan('deck', 'weathered_brown_planks', { paint: [168, 146, 122], contrast: 1.1, matt: true });
  await scan('floor', 'wood_floor_worn', { paint: [158, 126, 98], contrast: 1.15 });
  await scan('timber', 'wood_planks_grey', { paint: [172, 148, 122], contrast: 1.1, side: 512 });
  await scan('paint', 'weathered_peeling_timber', { paint: [206, 200, 188], contrast: 0.7, side: 512 });
  await scan('brick', 'large_red_bricks', { factor: [0.82, 0.84, 0.84] });
  await scan('adobe', 'patterned_clay_plaster', { paint: [206, 176, 138], contrast: 1 });
  await scan('stone', 'old_sandstone_02', { side: 512 });
  await scan('wallpaper', 'decrepit_wallpaper', { paint: [206, 198, 178], contrast: 1.1 });
  await scan('panel', 'dark_paneled_wood', { paint: [128, 88, 62], contrast: 1, side: 512 });
  await scan('shingle', 'grey_roof_01', { paint: [140, 112, 88], contrast: 1 });
  await scan('corrugated', 'worn_corrugated_iron', { paint: [158, 142, 128], contrast: 0.8, metal: 0.15 });
  await scan('iron', 'rusty_metal_02', { paint: [66, 64, 62], contrast: 0.6, metal: 0.35, rough: 0.85, side: 512 });
  await scan('rust', 'rusty_metal_05', { metal: 0.3, side: 512 });
  await scan('canvas', 'rough_linen', { paint: [212, 200, 174], side: 512, fine: 256 });
  await scan('sack', 'hessian_380', { paint: [172, 142, 100], side: 512, fine: 256 });
  await scan('hay', 'reed_roof_04', { paint: [188, 164, 118], contrast: 1.2 });
  await scan('leather', 'brown_leather', { paint: [140, 92, 58], side: 512, fine: 256 });
  await scan('velvet', 'velour_velvet', { paint: [112, 28, 28], contrast: 1.7, side: 512, fine: 256 });
  // Seen against a low sun, a scan's smoother stones flash white, so stone far off is dull all over.
  await scan('ballast', 'rocky_trail', { factor: [0.9, 0.86, 0.82], matt: true });
  await scan('bark', 'rough_wood', { side: 512 });
  await scan('dirt', 'dirt_floor', { paint: [186, 148, 110], contrast: 1.05 });
  await scan('rock', 'rock_face_03', { paint: [176, 116, 86], contrast: 1, matt: true });
  made.get('rock')!.setDoubleSided(true);
  plain('brass', [0.72, 0.5, 0.2], 0.36, 0.9);
  plain('mirror', [0.74, 0.74, 0.7], 0.12, 1);
  plain('plain', [1, 1, 1], 0.8);
  plain('cactus', [1, 1, 1], 0.72);
  plain('bottle', [1, 1, 1], 0.09);
  plain('water', [1, 1, 1], 0.06);
  plain('glow', [1, 1, 1], 0.6).setEmissiveFactor([1, 0.62, 0.24]);
  plain('glass', [0.95, 0.9, 0.78], 0.08).setBaseColorFactor([0.95, 0.9, 0.78, 0.16]).setAlphaMode('BLEND');
  made.set('sign', doc.createMaterial('sign').setBaseColorTexture(await put('sign_color', await signPicture(), 1024)).setRoughnessFactor(1).setMetallicFactor(0));
  return made;
}

export async function buildWildwest(io: NodeIO, pictures = true): Promise<Built> {
  const b = new Builder(io, TITLE), doc = b.doc, made = await materials(doc, pictures), p = new Mesher(SURFACE);
  const get = (n: string): Material => made.get(n) ?? (() => { throw new Error(`No material ${n}`); })();
  const town = buildTown(p, SPOTS);

  // Things to be. Copies share one model.
  const props: Placed[] = [], order = placements(), sizes = new Map<WestKey, { size: V3; path?: string; parts?: ReturnType<Mesher['flush']> }>();
  for (const key of new Set(order.map((o) => o.item))) {
    const item = ITEMS[key];
    if ('asset' in item && pictures) {
      const cut = await prepareItem(io, key, item, 'wildwest', false);
      if (cut.size.some((v, i) => Math.abs(v - item.size[i]!) > 0.02)) console.log(`  ! ${key} is ${cut.size.map((v) => +v.toFixed(2)).join(', ')}, but its list says ${item.size}`);
      sizes.set(key, cut);
      continue;
    }
    const m = new Mesher(SURFACE), [w, h, d] = item.size;
    // Without pictures there are no scans either, so a block stands in for each.
    if ('build' in item) item.build(m);
    else m.box('timber', [-w / 2, 0, -d / 2], [w / 2, h, d / 2]);
    const parts = m.flush(doc, b.scene, get), lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (const n of parts) {
      b.scene.removeChild(n);
      const a = n.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!, mn = a.getMin([]), mx = a.getMax([]);
      for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, mn[i]!); hi[i] = Math.max(hi[i]!, mx[i]!); }
    }
    const size: V3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    if (size.some((v, i) => Math.abs(v - item.size[i]!) > 0.08) || Math.abs(lo[1]) > 0.03) console.log(`  ! ${key} is ${size.map((v) => v.toFixed(2))} from ${lo[1].toFixed(2)}, but its list says ${item.size}`);
    sizes.set(key, { size, parts });
  }
  const counts = new Map<string, number>();
  for (const o of order) {
    const item = ITEMS[o.item], had = sizes.get(o.item)!, name = `PROP_${item.name}${o.optional ? '_OPT' : ''}`;
    const under = floorAt(p, o.x, o.z, o.y === undefined ? 1.05 : o.y + 0.12);
    // Given a height with no floor there, it lies on something else that can be moved: a hat on a table.
    const pos: V3 = [o.x, o.y !== undefined && Math.abs(under - o.y) > 0.13 ? o.y : under, o.z];
    if (had.path) await b.place(had.path, name, pos, o.yaw);
    else {
      const n = counts.get(name) ?? 0;
      counts.set(name, n + 1);
      const holder = doc.createNode(n ? `${name}.${String(n).padStart(3, '0')}` : name).setTranslation(pos).setRotation([0, Math.sin(o.yaw / 2), 0, Math.cos(o.yaw / 2)]);
      for (const part of had.parts!) holder.addChild(doc.createNode(part.getMesh()!.getName()).setMesh(part.getMesh()));
      b.scene.addChild(holder);
    }
    props.push({ item: o.item, name: item.name, pos, yaw: o.yaw, size: had.size, optional: o.optional });
  }
  for (const s of sizes.values()) for (const n of s.parts ?? []) n.dispose();

  p.flush(doc, b.scene, get);
  if (pictures) {
    console.log(`  ${p.triangles()} triangles of town`);
    await drawLand(b, p, { dirt: get('dirt'), rock: get('rock') }, props.map((q) => ({ x: q.pos[0], z: q.pos[2], r: Math.max(q.size[0], q.size[2]) * 0.45 })));
  }
  for (const [x, z, yaw] of HIDERS) b.spawn('PROP', [x, floorAt(p, x, z), z], yaw);
  for (const [x, z, yaw] of HUNTERS) b.spawn('HUNTER', [x, floorAt(p, x, z), z], yaw);
  b.scene.setExtras({ ...EXTRAS, rooms: ZONES, lamps: town.lamps, flames: town.flames });
  await b.finish();
  return { b, doc, mesher: p, town, props };
}

/** Props that stand in something solid, or in each other. */
export function clashes({ mesher, props }: Pick<Built, 'mesher' | 'props'>): string[] {
  const out: string[] = [], at = (q: Placed) => `${q.name} at ${q.pos.map((v) => v.toFixed(1))}`;
  props.forEach((q, i) => {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), hx = q.size[0] / 2 - 0.03, hz = q.size[2] / 2 - 0.03;
    const pts = Array.from({ length: 49 }, (_, k) => { const u = ((k % 7) / 3 - 1) * hx, v = (Math.floor(k / 7) / 3 - 1) * hz; return [q.pos[0] + u * c + v * s, q.pos[2] - u * s + v * c] as const; });
    for (const o of mesher.solids) {
      if (o.max[1] < q.pos[1] + 0.03 || o.min[1] > q.pos[1] + q.size[1] - 0.03) continue;
      if (pts.some(([x, z]) => x > o.min[0] && x < o.max[0] && z > o.min[2] && z < o.max[2] && clearance(o, x, z) === 0)) { out.push(`${at(q)} is in ${o.zone} ${o.min.map((v) => v.toFixed(1))} to ${o.max.map((v) => v.toFixed(1))}`); break; }
    }
    for (const o of props.slice(i + 1)) {
      if (o.pos[1] > q.pos[1] + q.size[1] - 0.02 || q.pos[1] > o.pos[1] + o.size[1] - 0.02 || Math.hypot(o.pos[0] - q.pos[0], o.pos[2] - q.pos[2]) > 4) continue;
      const oc = Math.cos(o.yaw), os = Math.sin(o.yaw);
      if (pts.some(([x, z]) => { const dx = x - o.pos[0], dz = z - o.pos[2]; return Math.abs(dx * oc - dz * os) < o.size[0] / 2 - 0.03 && Math.abs(dx * os + dz * oc) < o.size[2] / 2 - 0.03; })) out.push(`${at(q)} meets ${at(o)}`);
    }
  });
  return out;
}

/** `only` makes one of the two files, or a quick `draft` of the first. */
export async function bakeWildwest(out: string, only?: string): Promise<void> {
  const io = await createIo(), built = await buildWildwest(io), { doc, props } = built;
  for (const c of clashes(built)) console.log(`  ! ${c}`);
  console.log(`  ${props.length} props of ${new Set(props.map((q) => q.item)).size} kinds, ${props.filter((q) => q.optional).length} of them only in some rounds`);
  mkdirSync(out, { recursive: true });
  if (only === 'draft') {
    // For looking at while building: the pictures as they are, which takes seconds instead of minutes.
    writeFileSync(join(out, 'map.glb'), (await compress(io, doc, null)).glb);
    return;
  }
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  for (const [name, file, variant] of [
    ['desktop', 'map.glb', { textureSize: 1024, roughSize: 512, quality: 160, sharpNormals: false }],
    ['lite', 'map.lite.glb', { textureSize: 512, roughSize: 256, quality: 62, sharpNormals: false, budget: liteTriangles }],
  ] as const) {
    if (only && only !== name) continue;
    if (name === 'lite') thinScrub(doc);
    const made = await writeVariant(io, doc, join(out, file), variant);
    console.log(`${name} ${mb(made.bytes)} (textures ${mb(made.textures)})`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) await bakeWildwest(process.argv[2] ?? join(PACKS, 'wildwest'), process.argv[3]);
