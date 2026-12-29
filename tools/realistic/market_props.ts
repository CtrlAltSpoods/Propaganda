/**
 * The night market's things: which Poly Haven scans each is made of, how far
 * it is cut down for the download, and where every one stands. All CC0;
 * docs/ASSETS.md lists the authors. A few are put together from several scans
 * (a crate and a heap of lemons), and two machines are built from plain shapes.
 *
 * `SIZES` is measured, not wished for: `prepare` stops the bake if a model no
 * longer matches, and the tests lay everything out from it without a model.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Document, getBounds, Logger, type Material, type Node, type NodeIO } from '@gltf-transform/core';
import { dedup, flatten, join as joinPrimitives, mergeDocuments, prune, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, model } from './fetch.ts';
import { Builder, createIo, type V3 } from './kit.ts';
import { dice, panel, put, SHEET, signSheet, tube } from './market_art.ts';
import type { Area, Market, PlanFitting } from './market_shell.ts';

interface Part {
  asset: string;
  /** Keep only the pieces of the scan whose names match. */
  pick?: RegExp;
  at?: V3;
  /** Degrees. */
  yaw?: number;
  scale?: number;
  triangles?: number;
  /** How far a surface may move when triangles are dropped, as a share of the model's size. */
  error?: number;
  /** Turns the colours, in degrees. */
  hue?: number;
}

/** Many of one small thing, dropped in layers into the space `w` by `d` starting at height `y`. */
interface Heap extends Part { n: number; w: number; d: number; y: number; round?: true; flat?: true }

export interface Item {
  name: string;
  parts?: Part[];
  heap?: Heap;
  /** Built here instead of scanned. */
  made?: 'drinks' | 'arcade';
  /** Longest side of the colour pictures; the others get half. */
  texture?: 256 | 512 | 1024;
  /** Leave out see-through parts. */
  noGlass?: true;
  /** Most triangles in the file for phones. */
  lite?: number;
}

const one = (name: string, asset: string, triangles: number, more: Partial<Part> & Pick<Item, 'texture' | 'noGlass' | 'lite'> = {}): Item => {
  const { texture: t, noGlass, lite, ...part } = more;
  return { name, parts: [{ asset, triangles, ...part }], ...(t && { texture: t }), ...(noGlass && { noGlass }), ...(lite && { lite }) };
};
const CRATE = 'plastic_crate_02';
/** The one crate that thins well, in other plastics: how far to turn its blue round the colour wheel. */
const crate = (hue: number, triangles = 1500): Part => ({ asset: CRATE, triangles, ...(hue && { hue }) });

const items = {
  // ---- on the stalls
  lemons: { name: 'Crate_Of_Lemons', parts: [crate(140)], heap: { asset: 'lemon', n: 40, w: 0.44, d: 0.34, y: 0.13, triangles: 80 } },
  limes: { name: 'Crate_Of_Limes', parts: [crate(0)], heap: { asset: 'food_lime_01', n: 60, w: 0.44, d: 0.34, y: 0.15, triangles: 60 } },
  apples: { name: 'Crate_Of_Apples', parts: [crate(270)], heap: { asset: 'food_apple_01', n: 24, w: 0.44, d: 0.34, y: 0.14, triangles: 120 } },
  pomegranates: { name: 'Crate_Of_Pomegranates', parts: [crate(0)], heap: { asset: 'food_pomegranate_01', n: 20, w: 0.44, d: 0.34, y: 0.13, triangles: 130 } },
  avocados: { name: 'Crate_Of_Avocados', parts: [crate(140)], heap: { asset: 'food_avocado_01', n: 22, w: 0.44, d: 0.34, y: 0.14, triangles: 90, flat: true } },
  bananas: { name: 'Crate_Of_Bananas', parts: [crate(270), ...[[-0.14, 0.14, -0.03, 10], [0.02, 0.15, 0.05, 200], [0.15, 0.15, -0.02, 100], [0, 0.23, 0, 60]].map(([x, y, z, yaw]): Part => ({ asset: 'bananas', pick: /bunch/, triangles: 700, error: 0.03, at: [x!, y!, z!], yaw: yaw! }))] },
  potatoes: { name: 'Box_Of_Sweet_Potatoes', parts: [{ asset: 'planter_box_01', triangles: 1800 }], heap: { asset: 'sweet_potato', n: 70, w: 0.76, d: 0.28, y: 0.27, triangles: 70, scale: 1.4, flat: true } },
  onions: { name: 'Tub_Of_Onions', parts: [{ asset: 'wooden_bucket_02', triangles: 2500 }], heap: { asset: 'yellow_onion', n: 44, w: 0.46, d: 0.46, y: 0.2, triangles: 90, round: true } },
  lychees: { name: 'Bowl_Of_Lychees', parts: [{ asset: 'wooden_bowl_01', triangles: 1400 }], heap: { asset: 'food_lychee_01', n: 34, w: 0.22, d: 0.22, y: 0.035, triangles: 60, round: true } },
  buns: { name: 'Tray_Of_Buns', parts: [{ asset: 'wooden_cutting_board', triangles: 600 }, ...[[-0.15, -0.06], [-0.03, -0.06], [0.09, -0.06], [-0.1, 0.06], [0.03, 0.06], [0.14, 0.05]].map(([x, z], i): Part => ({ asset: 'hamburger_buns', pick: /_01$/, triangles: 350, at: [x!, 0.036, z!], yaw: i * 70 }))] },
  croissants: { name: 'Basket_Of_Croissants', parts: [{ asset: 'wicker_basket_02', pick: /base/, triangles: 4500, error: 0.02 }, ...[[-0.03, 0.12, 0.03, 20], [0.03, 0.13, -0.03, 100], [0, 0.17, 0, 160]].map(([x, y, z, yaw]): Part => ({ asset: 'croissant', triangles: 700, at: [x!, y!, z!], yaw: yaw! }))], lite: 3000 },
  stockPot: one('Stock_Pot', 'brass_pot_01', 3000, { scale: 1.5 }),
  copperPan: one('Copper_Pan', 'brass_pot_02', 2200, { scale: 1.25 }),
  enamelPot: one('Enamel_Pot', 'pot_enamel_01', 2500, { scale: 1.2 }),
  teapot: one('Teapot', 'tea_set_01', 2600, { pick: /teapot/, texture: 256 }),
  thermos: one('Thermos', 'plastic_thermos', 1500, { texture: 256 }),
  register: one('Cash_Register', 'CashRegister_01', 4000, { noGlass: true }),
  cat: one('Stone_Cat', 'concrete_cat_statue', 2200, { scale: 1.4 }),
  gnome: one('Garden_Gnome', 'garden_gnome', 2500),
  duck: one('Rubber_Duck', 'rubber_duck_toy', 1600),
  boombox: one('Boombox', 'boombox', 3500),
  television: one('Old_Television', 'television_02', 2500),
  microwave: one('Microwave', 'vintage_microwave', 3000, { noGlass: true }),
  lantern: one('Wooden_Lantern', 'wooden_lantern_01', 3500, { noGlass: true }),
  vase: one('Painted_Vase', 'ceramic_vase_01', 1500),
  // ---- on the ground
  blueCrate: one('Blue_Crate', CRATE, 3000, { lite: 2600 }),
  crateStack: { name: 'Stack_Of_Crates', parts: [0, 1, 2, 3].map((i): Part => ({ ...crate([0, 140, 0, 270][i]!, 1300), at: [0, i * 0.235, 0], yaw: [0, 3, -4, 2][i]! })), lite: 3600 },
  cardboard: one('Cardboard_Box', 'cardboard_box_01', 1200),
  tub: one('Storage_Tub', 'industrial_pastic_container', 2600),
  woodCrate: one('Long_Crate', 'wooden_crate_02', 2400),
  gas: one('Gas_Bottle', 'propane_tank', 2600),
  oldGas: one('Rusty_Gas_Bottle', 'small_lpg_tank', 2600),
  fuel: one('Fuel_Can', 'plastic_jerrycan', 1800),
  redBarrel: one('Red_Barrel', 'Barrel_01', 2200),
  blueBarrel: one('Blue_Barrel', 'barrel_03', 2400),
  bin: one('Dustbin', 'metal_trash_can', 4000, { pick: /^metal_trash_can_(?!rust)|^metal_trash_can$/ }),
  bag: one('Rubbish_Bag', 'trashbag', 2800),
  tyre: one('Old_Tyre', 'old_tyre', 2400),
  handTruck: one('Hand_Truck', 'hand_truck', 4500, { lite: 3000 }),
  coffeeCart: one('Coffee_Cart', 'CoffeeCart_01', 11000, { texture: 1024, lite: 6000, noGlass: true }),
  generator: one('Generator', 'portable_generator', 7000, { noGlass: true, lite: 4000 }),
  menuBoard: one('Menu_Board', 'standing_chalkboard_01', 1500),
  hydrant: one('Fire_Hydrant', 'fire_hydrant', 5000, { pick: /_aged$/, lite: 3000 }),
  plasticChair: one('Plastic_Chair', 'plastic_monobloc_chair_01', 3200),
  gardenTable: one('Folding_Table', 'outdoor_table_chair_set_01', 2324, { pick: /table$/ }),
  gardenChair: one('Folding_Chair', 'outdoor_table_chair_set_01', 3400, { pick: /chair_01/, yaw: 180 }),
  whiteStool: one('White_Stool', 'painted_wooden_stool', 2200),
  metalStool: one('Metal_Stool', 'metal_stool_02', 2500),
  foldingStool: one('Folding_Stool', 'folding_wooden_stool', 2200),
  teaStool: one('Tea_Stool', 'chinese_stool', 2400),
  teaTable: one('Tea_Table', 'chinese_tea_table', 3000),
  teaChair: one('Carved_Armchair', 'chinese_armchair', 4500, { lite: 3000 }),
  longTable: one('Long_Table', 'chinese_console_table', 3800),
  bench: one('Painted_Bench', 'painted_wooden_bench', 2600),
  metalCart: one('Metal_Cart', 'industrial_storage_cart', 5000, { texture: 1024 }),
  floorSign: one('Wet_Floor_Sign', 'WetFloorSign_01', 800),
  extinguisher: one('Fire_Extinguisher', 'korean_fire_extinguisher_01', 3500, { noGlass: true }),
  barrier: one('Concrete_Barrier', 'concrete_road_barrier_02', 1600),
  fuseBox: one('Fuse_Box', 'utility_box_01', 1500),
  drinks: { name: 'Drinks_Machine', made: 'drinks' },
  arcade: { name: 'Arcade_Machine', made: 'arcade' },
} satisfies Record<string, Item>;

export type ItemKey = keyof typeof items;
export const MARKET_ITEMS: Record<ItemKey, Item> = items;

/** Width, height and depth of each in metres, front along +Z. */
export const SIZES: Record<ItemKey, V3> = {
  lemons: [0.506, 0.254, 0.406],
  limes: [0.506, 0.254, 0.406],
  apples: [0.506, 0.254, 0.406],
  pomegranates: [0.506, 0.339, 0.406],
  avocados: [0.506, 0.256, 0.406],
  bananas: [0.511, 0.408, 0.406],
  potatoes: [0.913, 0.552, 0.413],
  onions: [0.614, 0.35, 0.614],
  lychees: [0.313, 0.12, 0.308],
  buns: [0.45, 0.099, 0.246],
  croissants: [0.237, 0.232, 0.233],
  stockPot: [0.453, 0.436, 0.453],
  copperPan: [0.458, 0.136, 0.378],
  enamelPot: [0.315, 0.213, 0.216],
  teapot: [0.165, 0.164, 0.268],
  thermos: [0.141, 0.32, 0.109],
  register: [0.598, 0.621, 0.624],
  cat: [0.214, 0.396, 0.35],
  gnome: [0.257, 0.598, 0.21],
  duck: [0.214, 0.285, 0.3],
  boombox: [0.724, 0.47, 0.186],
  television: [0.4, 0.411, 0.35],
  microwave: [1.074, 0.526, 0.746],
  lantern: [0.221, 0.53, 0.234],
  vase: [0.202, 0.4, 0.202],
  blueCrate: [0.506, 0.254, 0.406],
  crateStack: [0.525, 0.959, 0.433],
  cardboard: [0.387, 0.341, 0.516],
  tub: [0.457, 0.419, 0.631],
  woodCrate: [0.529, 0.464, 1.166],
  gas: [0.337, 0.554, 0.337],
  oldGas: [0.409, 0.642, 0.408],
  fuel: [0.268, 0.318, 0.341],
  redBarrel: [0.563, 0.88, 0.563],
  blueBarrel: [0.634, 0.93, 0.639],
  bin: [0.777, 0.906, 0.554],
  bag: [0.528, 0.575, 0.463],
  tyre: [0.6, 0.6, 0.165],
  handTruck: [0.593, 1.402, 0.692],
  coffeeCart: [2.167, 1.718, 1.073],
  generator: [0.817, 0.575, 0.564],
  menuBoard: [0.92, 1.509, 0.759],
  hydrant: [0.275, 0.799, 0.317],
  plasticChair: [0.642, 0.88, 0.628],
  gardenTable: [0.692, 0.726, 0.692],
  gardenChair: [0.574, 0.859, 0.661],
  whiteStool: [0.385, 0.579, 0.406],
  metalStool: [0.448, 0.458, 0.473],
  foldingStool: [0.527, 0.442, 0.547],
  teaStool: [0.599, 0.631, 0.506],
  teaTable: [0.841, 0.499, 0.836],
  teaChair: [0.848, 1.587, 0.789],
  longTable: [1.719, 0.66, 0.337],
  bench: [1.165, 0.889, 0.497],
  metalCart: [1.601, 1.377, 1.088],
  floorSign: [0.3, 0.63, 0.359],
  extinguisher: [0.279, 0.659, 0.367],
  barrier: [1.562, 1.111, 0.442],
  fuseBox: [0.52, 1.12, 0.431],
  drinks: [0.96, 1.86, 0.78],
  arcade: [0.68, 1.76, 0.816],
};

/** The budget for one model in the file for phones, by the name it has in the map. */
export function liteTriangles(name: string): number {
  const found = (Object.entries(MARKET_ITEMS) as [ItemKey, Item][]).find(([, i]) => i.name === name);
  if (!found) return Infinity;
  const longest = Math.max(...SIZES[found[0]]);
  return found[1].lite ?? (found[1].heap ? 2600 : longest > 1.4 ? 2800 : longest > 0.7 ? 2000 : longest > 0.35 ? 1500 : 1000);
}

// ------------------------------------------------------------------ making them

/** Bump when `prepare` itself changes, so cached models are made again. */
const RECIPE = 1;
const DIR = join(CACHE, 'market');
const quat = (yaw: number, tilt = 0): [number, number, number, number] => {
  const [s, c, a, b] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(tilt / 2), Math.cos(tilt / 2)];
  // Tilted about X first, then turned.
  return [c * a, s * b, -s * a, c * b];
};

const trianglesOf = (doc: Document): number => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() ?? p.getAttribute('POSITION')!).getCount() / 3, 0);

async function shrink(doc: Document, side: number): Promise<void> {
  for (const mat of doc.getRoot().listMaterials()) {
    const detail = side === 1024 ? 1024 : side / 2;
    for (const [t, most] of [[mat.getBaseColorTexture(), side], [mat.getEmissiveTexture(), side], [mat.getNormalTexture(), detail], [mat.getMetallicRoughnessTexture(), detail], [mat.getOcclusionTexture(), detail]] as const) {
      const image = t?.getImage();
      if (!t || !image) continue;
      const meta = await sharp(image).metadata();
      if (Math.max(meta.width, meta.height) > most) t.setImage(new Uint8Array(await sharp(image).resize(most, most, { fit: 'inside', kernel: 'lanczos3' }).png().toBuffer())).setMimeType('image/png').setURI('');
    }
  }
}

/** One scan, cut down, standing at the origin of its own document. */
async function cut(io: NodeIO, part: Part, side: number, noGlass: boolean): Promise<Document> {
  const doc = await io.read(await model(part.asset));
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  const root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0]!;
  for (const node of scene.listChildren()) if (part.pick && !part.pick.test(node.getName())) node.dispose();
  if (!scene.listChildren().length) throw new Error(`No part of ${part.asset} matches ${part.pick}`);
  for (const mat of root.listMaterials()) {
    const orm = mat.getMetallicRoughnessTexture();
    // The red channel holds occlusion, except in a few scans that left it black.
    const red = orm?.getImage() && (await sharp(orm.getImage()!).stats()).channels[0]!.mean;
    if (orm && red && red > 30 && !mat.getOcclusionTexture() && /_arm_/i.test(orm.getURI() || orm.getName())) mat.setOcclusionTexture(orm);
    const base = part.hue && mat.getBaseColorTexture();
    // Its own name too: two crates in one thing must not end up sharing a picture.
    if (base) {
      mat.setName(`${mat.getName()}_${part.hue}`);
      base.setImage(new Uint8Array(await sharp(base.getImage()!).modulate({ hue: part.hue! }).png().toBuffer())).setMimeType('image/png').setURI('');
    }
  }
  for (const prim of root.listMeshes().flatMap((m) => m.listPrimitives())) {
    const mat = prim.getMaterial();
    if (mat?.getAlphaMode() !== 'BLEND') continue;
    // Old glass and stickers would render as dark sheets. A crate that is only see-through on paper is solid.
    if (noGlass || /glass|paper/i.test(mat.getName())) prim.dispose();
    else mat.setAlphaMode('OPAQUE');
  }
  await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld());
  const drawn = trianglesOf(doc);
  if (part.triangles && drawn > part.triangles) {
    await MeshoptSimplifier.ready;
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: part.triangles / drawn, error: part.error ?? (part.triangles < 200 ? 0.08 : 0.006) }));
  }
  await shrink(doc, side);
  return doc;
}

/** Where the things of a heap lie: rows that fill up, each layer smaller than the last, nudged and turned. */
function pile(h: Heap, size: V3): { pos: V3; yaw: number; tilt: number }[] {
  const roll = dice(Math.round(h.w * 1000) + h.n * 7), out: { pos: V3; yaw: number; tilt: number }[] = [];
  const across = Math.max(size[0], size[2]) * 0.93, up = Math.min(size[1], across) * 0.72;
  for (let layer = 0; out.length < h.n && layer < 9; layer++) {
    const w = h.w - layer * across * 0.75, d = h.d - layer * across * 0.75;
    const nx = Math.max(1, Math.floor(w / across)), nz = Math.max(1, Math.floor(d / across));
    if (w < 0 && d < 0) break;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = nx === 1 ? 0 : (i / (nx - 1) - 0.5) * (w - across), z = nz === 1 ? 0 : (j / (nz - 1) - 0.5) * (d - across);
        if (h.round && Math.hypot(x, z) > w / 2) continue;
        if (out.length >= h.n) break;
        out.push({ pos: [x + (roll() - 0.5) * 0.012, h.y + layer * up + roll() * 0.008, z + (roll() - 0.5) * 0.012], yaw: roll() * 6.28, tilt: h.flat ? 1.2 + roll() * 0.5 : (roll() - 0.5) * 2.4 });
      }
    }
  }
  return out;
}

/** The two machines that no scan exists of. */
async function machine(io: NodeIO, kind: 'drinks' | 'arcade'): Promise<Document> {
  const b = new Builder(io, kind), black = b.plain('machine_black', [0.02, 0.02, 0.024], { roughness: 0.4 });
  const art = b.glow('machine_art', [1, 1, 1], 1.6, await signSheet());
  const show = (what: keyof typeof SHEET, w: number, h: number, at: V3, lean = 0) => {
    const g = panel(w, h, SHEET[what]), c = Math.cos(lean), s = Math.sin(lean);
    for (const list of [g.pos, g.nor]) for (let i = 0; i < list.length; i += 3) [list[i + 1], list[i + 2]] = [list[i + 1]! * c - list[i + 2]! * s, list[i + 1]! * s + list[i + 2]! * c];
    b.shape('machine', art, put(g, at, 0));
  };
  if (kind === 'drinks') {
    const red = b.plain('machine_red', [0.55, 0.03, 0.025], { roughness: 0.32 });
    b.slab('machine', [-0.48, 0.08, -0.38], [0.48, 1.86, 0.3], red, 1.5);
    for (const [x0, x1, y0, y1] of [[-0.48, -0.42, 0.08, 1.86], [0.42, 0.48, 0.08, 1.86], [-0.42, 0.42, 1.78, 1.86], [-0.42, 0.42, 0.08, 0.2], [0.2, 0.24, 0.2, 1.78], [-0.42, 0.2, 1.46, 1.52], [-0.42, 0.2, 0.46, 0.52]] as const) b.slab('machine', [x0, y0, 0.3], [x1, y1, 0.38], red, 1.5);
    b.slab('machine', [-0.44, 0, -0.34], [0.44, 0.08, 0.32], black, 1);
    b.slab('machine', [-0.42, 0.2, 0.28], [0.42, 1.78, 0.302], black, 1);
    show('cans', 0.62, 0.94, [-0.11, 0.99, 0.306]);
    show('noodles', 0.62, 0.26, [-0.11, 1.65, 0.306]);
    b.slab('machine', [-0.36, 0.24, 0.3], [0.14, 0.42, 0.33], b.plain('machine_flap', [0.1, 0.1, 0.11], { roughness: 0.25 }), 1);
    b.slab('machine', [0.27, 1.28, 0.3], [0.39, 1.42, 0.325], b.plain('machine_steel', [0.5, 0.5, 0.52], { roughness: 0.3 }), 1);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.slab('machine', [0.275 + j * 0.04, 1.05 + i * 0.045, 0.3], [0.305 + j * 0.04, 1.085 + i * 0.045, 0.318], b.plain('machine_steel', [0.5, 0.5, 0.52]), 1);
    b.shape('machine', b.glow('machine_light', [0.3, 0.8, 1], 4), put(tube([[[-0.42, 0], [0.2, 0]]], 0.012, 0), [0, 1.49, 0.39], 0));
  } else {
    const side = b.plain('machine_side', [0.09, 0.03, 0.2], { roughness: 0.35 });
    const trim = b.glow('machine_trim', [1, 0.1, 0.75], 4);
    // Seen from the side: a base, a sloping deck, a screen that leans back, and a lit head.
    const edge: [number, number][] = [[0, 0.34], [0.86, 0.34], [0.98, 0.42], [1.04, 0.4], [1.12, 0.14], [1.5, 0.02], [1.52, 0.24], [1.76, 0.24]];
    const slice = (x0: number, x1: number, m: Material, inset: number) => {
      for (let i = 0; i + 1 < edge.length; i++) {
        const [y0, z0] = edge[i]!, [y1, z1] = edge[i + 1]!;
        b.wedge('machine', [[x0, y0, z0 - inset], [x1, y0, z0 - inset], [x1, y0, -0.38], [x0, y0, -0.38]], [[x0, y1, z1 - inset], [x1, y1, z1 - inset], [x1, y1, -0.38], [x0, y1, -0.38]], m, 1);
      }
    };
    slice(-0.34, -0.3, side, 0);
    slice(0.3, 0.34, side, 0);
    slice(-0.3, 0.3, black, 0.04);
    for (const x of [-0.32, 0.32]) {
      const line = edge.slice(1).map(([y, z]): [number, number] => [-z, y]);
      b.shape('machine', trim, put(tube([line], 0.007, 0), [x, 0, 0.008], Math.PI / 2));
    }
    show('gameA', 0.5, 0.4, [0, 1.31, 0.055], -0.3);
    show('gameB', 0.58, 0.2, [0, 1.65, 0.206]);
    const stick = b.plain('machine_steel', [0.5, 0.5, 0.52], { roughness: 0.3 });
    b.slab('machine', [-0.17, 1.0, 0.27], [-0.155, 1.1, 0.285], stick, 1);
    b.slab('machine', [-0.185, 1.09, 0.255], [-0.14, 1.13, 0.3], b.plain('machine_knob', [0.7, 0.03, 0.03], { roughness: 0.25 }), 1);
    for (let i = 0; i < 6; i++) b.slab('machine', [0.02 + (i % 3) * 0.07, 1.0, 0.24 + (i >> 1 & 1) * 0.06], [0.055 + (i % 3) * 0.07, 1.055, 0.275 + (i >> 1 & 1) * 0.06], b.glow('machine_light', [0.3, 0.8, 1], 4), 1);
    b.slab('machine', [-0.14, 0.42, 0.29], [0.14, 0.7, 0.315], stick, 1);
    for (const x of [-0.06, 0.06]) b.slab('machine', [x - 0.02, 0.56, 0.31], [x + 0.02, 0.62, 0.32], b.plain('machine_knob', [0.7, 0.03, 0.03]), 1);
  }
  await b.finish();
  await shrink(b.doc, 512);
  return b.doc;
}

export interface Prepared { path: string; size: V3; triangles: number }

/** Makes one thing, or finds it in the asset cache. */
export async function prepare(io: NodeIO, key: ItemKey, check = true): Promise<Prepared> {
  const item = MARKET_ITEMS[key], { lite: _, name: __, ...recipe } = item;
  const text = JSON.stringify([RECIPE, recipe], (_k, v: unknown) => (v instanceof RegExp ? String(v) : v)) + (item.made ? machine.toString() : '');
  const path = join(DIR, `${key}-${createHash('sha256').update(text).digest('hex').slice(0, 10)}.glb`);
  if (!existsSync(path)) {
    let doc: Document;
    if (item.made) doc = await machine(io, item.made);
    else {
      const side = item.texture ?? 512, made = new Map<string, Document>();
      const get = async (p: Part): Promise<Document> => {
        const id = JSON.stringify([p.asset, String(p.pick), p.triangles, p.hue]);
        if (!made.has(id)) made.set(id, await cut(io, p, item.heap === p ? 256 : side, !!item.noGlass));
        return made.get(id)!;
      };
      const spots: { part: Part; pos: V3; yaw: number; tilt: number; middle: boolean }[] =
        (item.parts ?? []).map((part) => ({ part, pos: part.at ?? [0, 0, 0], yaw: ((part.yaw ?? 0) * Math.PI) / 180, tilt: 0, middle: false }));
      if (item.heap) {
        const { min, max } = getBounds((await get(item.heap)).getRoot().listScenes()[0]!), s = item.heap.scale ?? 1;
        const size = max.map((v, i) => (v - min[i]!) * s) as V3;
        for (const at of pile(item.heap, size)) spots.push({ part: item.heap, ...at, middle: true });
      }
      doc = (await io.readBinary(await io.writeBinary(await get(spots[0]!.part)))).setLogger(new Logger(Logger.Verbosity.ERROR));
      const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
      const roots = new Map<Document, { nodes: Node[]; min: V3; max: V3 }>();
      const first = await get(spots[0]!.part), whole = getBounds(scene);
      roots.set(first, { nodes: scene.listChildren(), min: whole.min as V3, max: whole.max as V3 });
      for (const n of scene.listChildren()) scene.removeChild(n);
      for (const s of spots) {
        const from = await get(s.part);
        let r = roots.get(from);
        if (!r) {
          const before = new Set(doc.getRoot().listScenes()), box = getBounds(from.getRoot().listScenes()[0]!);
          mergeDocuments(doc, from);
          const nodes: Node[] = [];
          for (const extra of doc.getRoot().listScenes()) {
            if (before.has(extra)) continue;
            for (const n of extra.listChildren()) {
              extra.removeChild(n);
              nodes.push(n);
            }
            extra.dispose();
          }
          roots.set(from, (r = { nodes, min: box.min as V3, max: box.max as V3 }));
        }
        const k = s.part.scale ?? 1, holder = doc.createNode('part').setTranslation(s.pos).setRotation(quat(s.yaw, s.tilt)).setScale([k, k, k]);
        // Standing on its foot, or for a heap turning about its middle.
        const base = doc.createNode('base').setTranslation([-(r.min[0] + r.max[0]) / 2, s.middle ? -(r.min[1] + r.max[1]) / 2 : -r.min[1], -(r.min[2] + r.max[2]) / 2]);
        for (const n of r.nodes) base.addChild(doc.createNode(n.getName()).setMesh(n.getMesh()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale()));
        scene.addChild(holder.addChild(base));
      }
      for (const r of roots.values()) for (const n of r.nodes) n.dispose();
    }
    await doc.transform(prune(), flatten(), dedup(), joinPrimitives(), weld(), prune(), unpartition());
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, await io.writeBinary(doc));
  }
  const made = await io.read(path), { min, max } = getBounds(made.getRoot().listScenes()[0]!);
  const size = max.map((v, i) => Math.round((v - min[i]!) * 1000) / 1000) as V3;
  if (check && size.some((v, i) => Math.abs(v - SIZES[key]?.[i]!) > 0.02 || !SIZES[key])) throw new Error(`${key} is ${size.join(' x ')} m, but market_props.ts says ${SIZES[key]?.join(' x ')}`);
  return { path, size, triangles: trianglesOf(made) };
}

// ------------------------------------------------------------------ where they stand

export interface Placement { item: ItemKey; room: string; pos: V3; yaw: number; optional: boolean; /** What it stands on, if that is another prop. */ on?: Placement }

type Spot = [item: ItemKey, x: number, z: number, yaw?: number, how?: 'up' | 'opt' | 'up opt'];

/** By room: what, where, turned how many degrees (0 faces south), and whether it stands on something or may be missing. */
const SPOTS: Record<string, Spot[]> = {
  street_w: [
    ['lemons', -21.1, 1.5, 0, 'up'], ['limes', -20.3, 1.5, 0, 'up'], ['apples', -19.4, 1.5, 0, 'up'],
    ['buns', -20.9, -1.5, 180, 'up'], ['stockPot', -20, -1.5, 180, 'up'], ['cat', -19.1, -1.5, 160, 'up opt'],
    ['teapot', -13.9, 1.5, 30, 'up'], ['lantern', -13.1, 1.5, 0, 'up'], ['register', -12, 1.5, 180, 'up'],
    ['copperPan', -13.6, -1.5, 180, 'up'], ['stockPot', -12.7, -1.5, 180, 'up'], 
    ['crateStack', -19.3, -0.2, 90], 
    ['drinks', -25.4, 1.6, 90], ['bin', -24.8, -4.3, 180], ['hydrant', -15.6, 4.5, 180, 'opt'], ['bench', -18.2, 4.5, 180],
    ['metalStool', -12.4, -4.2], ['metalStool', -11, -4.15, 40], 
  ],
  street_m: [
    ['pomegranates', -6.7, 1.5, 0, 'up'], ['avocados', -5.9, 1.5, 0, 'up opt'], ['bananas', -4.8, 1.5, 0, 'up'],
    ['enamelPot', -6.6, -1.5, 200, 'up'], ['stockPot', -5.7, -1.5, 180, 'up'], 
    ['copperPan', 4.8, 1.5, 0, 'up'], ['stockPot', 5.7, 1.5, 0, 'up'], ['buns', 6.6, 1.5, 0, 'up'],
    ['teapot', 4.6, -1.5, 200, 'up'], ['cat', 5.4, -1.5, 180, 'up opt'], 
    ['gas', 5.3, 0.2, 90], ['coffeeCart', 2.9, -4.2], ['menuBoard', -4.4, -4.1, -15],
  ],
  street_e: [
    ['apples', 11.8, 1.5, 0, 'up'], ['lemons', 13.6, 1.5, 0, 'up'],
    ['gnome', 12, -1.5, 180, 'up'], ['duck', 12.8, -1.5, 160, 'up opt'], ['boombox', 13.7, -1.5, 180, 'up'],
    ['potatoes', 19.2, 1.5, 0, 'up'], ['onions', 20.4, 1.5, 0, 'up'], ['croissants', 20.6, -1.5, 180, 'up opt'],
    ['crateStack', 12.3, 0.1, 80], ['blueBarrel', 20.3, 0], ['drinks', 25.4, 1.8, -90], ['barrier', 24.5, -4.5], ['hydrant', 18.8, 4.5, 180], 
  ],
  grocer: [
    ['cardboard', -25.52, -12.9, 90, 'up'], ['limes', -25.52, -11.9, 90, 'up opt'], ['apples', -25.52, -10.9, 90, 'up'], 
    ['potatoes', -25.52, -8.8, 90, 'up'], ['bananas', -25.52, -7.2, 90, 'up'], ['register', -20.2, -11.8, 180, 'up'],
    ['avocados', -22.2, -8.85, 0, 'up'], ['tub', -22.2, -8.85, 90, 'up'], ['onions', -18, -6.2], 
  ],
  noodles: [
    ['metalStool', -12.2, -7.1], ['metalStool', -10.9, -7.1, 30, 'opt'], ['teapot', -11.6, -7.9, 0, 'up'], ['register', -8.5, -7.9, 0, 'up'],
    ['lantern', -9.2, -5.1, 0, 'up'], ['gardenTable', -3.9, -6.1], ['gardenChair', -3.9, -7.1, 0], ['extinguisher', -8.4, -9.6],
  ],
  kitchen: [
    ['stockPot', -13.1, -10.5, 0, 'up'], 
    ['enamelPot', -6.4, -13.5, 0, 'up'], ['tub', -5.4, -13.5, 90, 'up'], ['stockPot', -4.2, -13.5, 0, 'up'], ['oldGas', -13.8, -13.5, 0, 'opt'], 
  ],
  stairs: [['boombox', 3, -7.3, -90, 'up'], ['vase', 3, -6.1, 0, 'up'], ['drinks', 3.3, -13.44], ['floorSign', 0.1, -11, 30, 'opt'], ['thermos', 2.6, -6.7, 0, 'up opt'], ['blueCrate', 0.2, -13.3, 90]],
  landing: [['longTable', 2.8, -5.36, 180], ['lantern', 2.4, -5.36, 0, 'up'], ['bench', 0.3, -13.55]],
  tea: [
    ['teaTable', -11.4, -11.6], ['teaTable', -7.4, -11.6], ['teaTable', -5.2, -7.3], ['teapot', -11.4, -11.6, 40, 'up'], ['teapot', -5.2, -7.3, 100, 'up'], ['lychees', -7.4, -11.6, 0, 'up'],
    ['teaStool', -12.5, -11.6, 90], ['teaStool', -10.3, -11.6, 90], ['teaStool', -5.2, -8.4, 0, 'opt'], ['teaChair', -7.4, -13.2], ['register', -13.55, -6.3, 90, 'up'],
  ],
  arcade: [
    ['arcade', 10.6, -13.42], ['arcade', 11.8, -13.42], ['arcade', 13, -13.42, 0, 'opt'], ['arcade', 16.42, -6.3, -90], ['arcade', 16.42, -7.5, -90], 
    ['metalStool', 11.8, -12.3], ['metalStool', 15.4, -7.5, 20], ['plasticChair', 12.6, -7.4, 200],
  ],
  workshop: [
    ['television', 18.7, -13.2, 20, 'up'], ['microwave', 19.9, -13.2, 0, 'up'], ['fuel', 25.5, -10.8, -90, 'up'], ['cardboard', 25.5, -9.2, 90, 'up'], 
    ['generator', 18.1, -7.2, 90], ['tyre', 17.32, -12.2, 90], ['metalCart', 23.6, -7.5, 90], ['redBarrel', 25.3, -13.3],
  ],
  passage_w: [['crateStack', -14.9, -9.6, 90], ],
  passage_e: [['bin', 6.1, -7.6, -90]],
  alley_w: [['drinks', -15.6, -17.4], ['bin', -12.9, -14.52, 180], ['bag', -13.8, -14.5, 30, 'opt'], ['gas', -9.9, -14.45], ['blueBarrel', -7.4, -17.45], ['woodCrate', -4.6, -17.5, 90], ],
  alley_e: [['bin', 3.3, -14.55, 180], ['bag', 7.1, -14.5, 20, 'opt'], ['crateStack', 10.2, -17.4], ['redBarrel', 16.3, -17.45], ['barrier', 25.3, -16.2, 90], ['tub', 14, -14.9, 10], ],
  terrace_w: [['gardenTable', -23.6, -7.2], ['plasticChair', -24.5, -7.2, 90], ['plasticChair', -22.7, -7.2, -90], ['crateStack', -18, -12.9], ['foldingStool', -19, -6.3]],
  terrace_e: [['gardenTable', 9.4, -7.2], ['plasticChair', 8.5, -7.2, 90], ['foldingStool', 10.4, -7.2], ['fuseBox', 16.5, -6.6, -90], ['blueBarrel', 7.4, -12.8]],
  hall: [
    ['tub', -23.2, 10.5, 0, 'up'], ['pomegranates', -23.2, 11.9, 90, 'up'], ['onions', -23.2, 13.3, 0, 'up'], ['potatoes', -18, 10.7, 90, 'up'], ['bananas', -18, 12.9, 90, 'up'],
    ['lemons', -12.9, 10.8, 90, 'up'], ['register', -12.9, 12.6, 90, 'up'], 
    ['floorSign', -16.4, 8, 20, 'opt'], ['handTruck', -25.3, 16.8, 90], ['blueBarrel', -25.4, 15.2], 
  ],
  court: [
    ['gardenTable', -6.4, 9.6], ['plasticChair', -7.3, 9.6, 90], ['plasticChair', -5.5, 9.6, -90], ['gardenTable', 5.6, 12.4], ['gardenChair', 4.7, 12.4, 90], ['gardenChair', 6.5, 12.4, -90],
    ['stockPot', -6.9, 16.75, 180, 'up'], ['buns', -0.6, 16.75, 180, 'up'], 
    ['teapot', 5.6, 16.75, 180, 'up'], ['vase', 6.8, 16.75, 0, 'up'], ['menuBoard', 2.9, 6.4, 170, 'opt'], ['whiteStool', 0.4, 18.1], ['bin', -9.4, 12.2, 90], ['drinks', 9.42, 15.4, -90],
  ],
  depot: [
    ['cardboard', 10.65, 6.7, 90, 'up'], ['woodCrate', 10.65, 9.4, 0, 'up'], ['cardboard', 14, 11.2, 0, 'up'], ['woodCrate', 14, 13, 90, 'up'], ['tub', 14, 14.8, 90, 'up'], 
    ['handTruck', 17.3, 12.8, -90], ['extinguisher', 10.5, 14.6, 90], ['register', 16.2, 16.6, 180, 'up'],
  ],
  yard: [['tyre', 18.4, 11.6, 90, 'opt'], ['redBarrel', 18.7, 12.9], ['generator', 19, 17.8, 30], ['fuel', 25.42, 13.2, -90, 'up'], ['barrier', 22.2, 18.4], ],
};

export function planProps(m: Market): Placement[] {
  const out: Placement[] = [];
  for (const [id, spots] of Object.entries(SPOTS)) {
    const room = m.rooms.find((r) => r.id === id);
    if (!room) throw new Error(`No room called ${id}`);
    for (const [item, x, z, yaw = 0, how = ''] of spots) {
      const p: Placement = { item, room: id, pos: [x, room.min[1], z], yaw: (yaw * Math.PI) / 180, optional: how.includes('opt') };
      if (how.includes('up')) {
        const tall = SIZES[item][1], over = (a: Area) => x > a.min[0] && x < a.max[0] && z > a.min[2] && z < a.max[2] && a.max[1] >= room.min[1] && a.max[1] < room.min[1] + 2.2;
        // The highest board with room above it, or the prop under it.
        const boards = m.tops.filter(over).map((t) => t.max[1]).sort((a, b) => b - a);
        const free = boards.filter((y, i) => i === 0 || boards[i - 1]! - y > tall + 0.05);
        const under = out.filter((q) => !q.optional && Math.abs(q.pos[0] - x) < SIZES[q.item][0] / 2 && Math.abs(q.pos[2] - z) < SIZES[q.item][2] / 2 && q.room === id)
          .sort((a, b) => b.pos[1] + SIZES[b.item][1] - a.pos[1] - SIZES[a.item][1])[0];
        const taken = (y: number) => out.some((q) => Math.abs(q.pos[1] - y) < 0.01 && Math.hypot(q.pos[0] - x, q.pos[2] - z) < 0.15);
        const y = free.find((v) => !taken(v));
        if (under && (y === undefined || under.pos[1] + SIZES[under.item][1] > y)) {
          p.on = under;
          p.pos[1] = under.pos[1] + SIZES[under.item][1];
        } else if (y !== undefined) p.pos[1] = y;
        else throw new Error(`${item} at ${x}, ${z} in ${id} has nothing to stand on`);
      }
      out.push(p);
    }
  }
  return out;
}

// ------------------------------------------------------------------ scenery from scans

const FITTINGS: Record<PlanFitting['item'], { asset: string; pick?: RegExp; triangles: number; texture?: number; glass?: true }> = {
  lampWall: { asset: 'street_lamp_02', triangles: 2500 },
  streetLamp: { asset: 'street_lamp_01', triangles: 3500 },
  aircon: { asset: 'exterior_aircon_unit', pick: /unit$/, triangles: 1800 },
  airconRusty: { asset: 'exterior_aircon_unit', pick: /rusted$/, triangles: 1800 },
  camera: { asset: 'security_camera_01', triangles: 1200, texture: 256 },
  hangingLamp: { asset: 'hanging_industrial_lamp', triangles: 1400 },
  cagedLight: { asset: 'caged_hanging_light', triangles: 2200 },
  meter: { asset: 'utility_box_01', triangles: 900 },
  meterWide: { asset: 'utility_box_02', triangles: 900 },
  shutterDoor: { asset: 'rollershutter_door', pick: /door$/, triangles: 552 },
  shutterDoorPainted: { asset: 'rollershutter_door', pick: /graffiti$/, triangles: 552 },
  shutterWindow: { asset: 'rollershutter_window_01', pick: /_01$/, triangles: 552 },
  shutterWindowPainted: { asset: 'rollershutter_window_01', pick: /graffiti$/, triangles: 552 },
  manhole: { asset: 'water_manhole_cover', triangles: 900 },
  car: { asset: 'covered_car', triangles: 9000, texture: 1024 },
  duct: { asset: 'modular_airduct_rectangular_01', pick: /tripple_01$/, triangles: 700 },
  extinguisher: { asset: 'korean_fire_extinguisher_01', triangles: 1500 },
  crown: { asset: 'modular_urban_apartments_facade', pick: /^crown_standard_standard_01$/, triangles: 500 },
  cornice: { asset: 'modular_urban_apartments_facade', pick: /^cornice_standard_standard_01$/, triangles: 18 },
};

/** Cuts down one scan for use as scenery. Its own origin is kept for the wall fronts, which are drawn to fit. */
async function fitting(io: NodeIO, name: string, f: { asset: string; pick?: RegExp; triangles: number; texture?: number }): Promise<string> {
  const path = join(DIR, `fit-${name}-${createHash('sha256').update(JSON.stringify([RECIPE, { ...f, pick: String(f.pick) }])).digest('hex').slice(0, 10)}.glb`);
  if (existsSync(path)) return path;
  const doc = await cut(io, { ...f, error: 0.01 }, f.texture ?? 512, true);
  await doc.transform(prune(), unpartition());
  mkdirSync(DIR, { recursive: true });
  writeFileSync(path, await io.writeBinary(doc));
  return path;
}

/** Hangs the scanned fittings and window frames on the buildings. */
export async function dress(b: Builder, m: Market): Promise<void> {
  const io = await createIo(), shared = new Map<string, Material>();
  // Two cuts of one scan bring the same material twice; the first is used for both.
  const swap = (mat: Material): Material => {
    const had = shared.get(mat.getName());
    if (had) return had;
    shared.set(mat.getName(), mat);
    if (/bulb/i.test(mat.getName())) mat.setEmissiveFactor([1, 0.7, 0.4]).setBaseColorFactor([0, 0, 0, 1]);
    return mat;
  };
  for (const f of m.fittings) await b.stamp(f.group, await fitting(io, f.item, FITTINGS[f.item]), f.pos, f.yaw, { ...(f.scale && { scale: f.scale }), swap });
  for (const kind of ['large', 'small'] as const) {
    const path = await fitting(io, `window-${kind}`, { asset: 'modular_urban_apartments_facade', pick: new RegExp(`^window_centered_${kind}_01$`), triangles: kind === 'large' ? 500 : 320 });
    for (const w of m.windows.filter((v) => v.kind === kind)) await b.stamp('frames', path, w.pos, w.yaw, { swap });
  }
}

/** Puts every prop in the map. */
export async function furnish(b: Builder, m: Market): Promise<Placement[]> {
  const io = await createIo(), placements = planProps(m), paths = new Map<ItemKey, string>();
  // One after another: every fetch updates the same record of sources.
  for (const item of new Set(placements.map((p) => p.item))) paths.set(item, (await prepare(io, item)).path);
  for (const p of placements) await b.place(paths.get(p.item)!, `PROP_${MARKET_ITEMS[p.item].name}${p.optional ? '_OPT' : ''}`, p.pos, p.yaw);
  return placements;
}
