/**
 * Bakes the test room for the realistic style: one worn hotel bedroom, built
 * from Poly Haven scans (all CC0). Writes
 *
 *   packs/realistic-room/map.glb        desktop
 *   packs/realistic-room/map.lite.glb   phones and Low quality
 *
 *   npx tsx tools/realistic/bake-room.ts
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { model, texture } from './fetch.ts';
import { Builder, createIo, type V3, writeVariant } from './kit.ts';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'public', 'packs', 'realistic-room');

const io = await createIo();
const b = new Builder(io, 'Room 214');

// ---- the shell: x from -3.5 to 3.5, z from -3 to 3, 3.2 m high
const W = 3.5, D = 3, H = 3.2, T = 0.25;
console.log('Fetching surfaces');
const parquet = b.surface('parquet', await texture('herringbone_parquet'));
const wallpaper = b.surface('wallpaper', await texture('beige_wall_001'), { tint: [1, 0.97, 0.9] });
const plaster = b.surface('plaster', await texture('painted_plaster_wall'), { tint: [0.95, 0.93, 0.88] });
const darkWood = b.surface('dark_wood', await texture('dark_wood'));
const carpet = b.surface('carpet', await texture('floral_jacquard'), { tint: [0.9, 0.55, 0.5] });

b.box('Floor', [-W - T, -0.3, -D - T], [W + T, 0, D + T], parquet, 1.6);
b.box('Ceiling', [-W - T, H, -D - T], [W + T, H + 0.3, D + T], plaster, 2.4);
b.box('Wall_North', [-W - T, 0, -D - T], [W + T, H, -D], wallpaper, 2);
b.box('Wall_South', [-W - T, 0, D], [W + T, H, D + T], wallpaper, 2);
b.box('Wall_West', [-W - T, 0, -D], [-W, H, D], wallpaper, 2);
// The east wall has a window: z from -0.8 to 0.8, y from 0.85 to 2.45.
const wz = 0.8, wy0 = 0.85, wy1 = 2.45;
b.box('Wall_East_Left', [W, 0, -D], [W + T, H, -wz], wallpaper, 2);
b.box('Wall_East_Right', [W, 0, wz], [W + T, H, D], wallpaper, 2);
b.box('Wall_East_Below', [W, 0, -wz], [W + T, wy0, wz], wallpaper, 2);
b.box('Wall_East_Above', [W, wy1, -wz], [W + T, H, wz], wallpaper, 2);
// Window frame, sill and glazing bars.
b.box('NOCOL_Window_Sill', [W - 0.12, wy0 - 0.05, -wz - 0.08], [W + T, wy0, wz + 0.08], darkWood, 1);
b.box('NOCOL_Window_Head', [W - 0.04, wy1, -wz - 0.08], [W + T, wy1 + 0.08, wz + 0.08], darkWood, 1);
for (const z of [-wz - 0.04, wz + 0.04]) b.box('NOCOL_Window_Jamb', [W - 0.04, wy0, z - 0.04], [W + T, wy1 + 0.08, z + 0.04], darkWood, 1);
b.box('NOCOL_Window_Mullion', [W + 0.1, wy0, -0.025], [W + 0.15, wy1, 0.025], darkWood, 1);
b.box('NOCOL_Window_Transom', [W + 0.1, 1.62, -wz], [W + 0.15, 1.67, wz], darkWood, 1);
// Skirting and picture rail on every wall.
const trim = (name: string, y0: number, y1: number, out: number) => {
  b.box(`NOCOL_${name}_N`, [-W, y0, -D], [W, y1, -D + out], darkWood, 1);
  b.box(`NOCOL_${name}_S`, [-W, y0, D - out], [W, y1, D], darkWood, 1);
  b.box(`NOCOL_${name}_W`, [-W, y0, -D], [-W + out, y1, D], darkWood, 1);
  b.box(`NOCOL_${name}_E1`, [W - out, y0, -D], [W, y1, -wz - 0.08], darkWood, 1);
  b.box(`NOCOL_${name}_E2`, [W - out, y0, wz + 0.08], [W, y1, D], darkWood, 1);
};
trim('Skirting', 0, 0.14, 0.025);
trim('Rail', 2.62, 2.68, 0.03);
b.box('NOCOL_Rug', [-1.7, 0, -1.2], [1.3, 0.012, 1.4], carpet, 1.5);

// ---- furniture, all of it a possible disguise
console.log('Fetching models');
const P = {
  bed: await model('GothicBed_01'),
  nightstand: await model('ClassicNightstand_01'),
  armchair: await model('ArmChair_01'),
  clock: await model('vintage_grandfather_clock_01'),
  suitcase: await model('vintage_suitcase'),
  sideTable: await model('side_table_01'),
  ottoman: await model('Ottoman_01'),
  console: await model('ClassicConsole_01'),
  television: await model('Television_01'),
  plant: await model('potted_plant_01'),
  vase: await model('brass_vase_01'),
  mantelClock: await model('mantel_clock_01'),
  cabinet: await model('GothicCabinet_01'),
  chair: await model('painted_wooden_chair_01'),
  chandelier: await model('Chandelier_01'),
  mirror: await model('ornate_mirror_01'),
  frame: await model('fancy_picture_frame_01'),
};

const half = async (path: string): Promise<V3> => (await b.size(path)).map((v) => v / 2) as V3;
const TURN = Math.PI / 2;

// Bed with its head against the north wall, a nightstand each side.
const bed = await half(P.bed);
await b.place(P.bed, 'PROP_Bed', [-1.6, 0, -D + bed[2] + 0.05], 0);
const ns = await half(P.nightstand);
await b.place(P.nightstand, 'PROP_Nightstand', [-1.6 - bed[0] - ns[0] - 0.12, 0, -D + ns[2] + 0.04], 0);
await b.place(P.nightstand, 'PROP_Nightstand', [-1.6 + bed[0] + ns[0] + 0.12, 0, -D + ns[2] + 0.04], 0);
// Sitting corner by the window.
await b.place(P.armchair, 'PROP_Armchair', [2.35, 0, -1.9], -TURN * 0.6);
await b.place(P.armchair, 'PROP_Armchair', [2.3, 0, 1.95], -TURN * 1.45);
await b.place(P.sideTable, 'PROP_Side_Table', [2.75, 0, -0.95], 0);
await b.place(P.ottoman, 'PROP_Ottoman', [1.45, 0, -1.55], 0.3);
await b.place(P.plant, 'PROP_Potted_Plant', [2.95, 0, 1.15], 0.6);
// South wall: console with the television, the tall clock, a cabinet.
const con = await half(P.console);
await b.place(P.console, 'PROP_Console', [0.4, 0, D - con[2] - 0.04], Math.PI);
await b.place(P.television, 'PROP_Television', [-1.25, 0, D - 0.42], Math.PI);
const clock = await half(P.clock);
await b.place(P.clock, 'PROP_Grandfather_Clock', [-W + clock[2] + 0.05, 0, 0.9], TURN);
const cab = await half(P.cabinet);
await b.place(P.cabinet, 'PROP_Cabinet', [-W + cab[2] + 0.05, 0, 2.05], TURN);
// Loose things on the floor.
await b.place(P.suitcase, 'PROP_Suitcase', [-0.35, 0, -0.5], 0.4);
await b.place(P.suitcase, 'PROP_Suitcase_OPT', [1.9, 0, 0.55], -1.1);
await b.place(P.chair, 'PROP_Chair', [1.6, 0, 2.3], Math.PI * 0.9);
await b.place(P.chair, 'PROP_Chair_OPT', [-2.55, 0, -0.6], TURN);
await b.place(P.vase, 'PROP_Brass_Vase', [-2.9, 0, -0.05], 0);
await b.place(P.mantelClock, 'PROP_Mantel_Clock', [0.75, (await b.size(P.console))[1], D - con[2] - 0.05], Math.PI);
// Scenery nobody collides with.
const chand = await b.size(P.chandelier);
await b.place(P.chandelier, 'NOCOL_Chandelier', [0, H - chand[1], 0.1], 0);
await b.place(P.mirror, 'NOCOL_Mirror', [-W + 0.04, 1.25, -1.5], TURN);
await b.place(P.frame, 'NOCOL_Picture', [0.9, 1.45, -D + 0.04], 0);
await b.place(P.frame, 'NOCOL_Picture', [2.4, 1.45, -D + 0.04], 0);

// ---- light
b.lamp('Chandelier_Light', [0, H - chand[1] * 0.55, 0.1], [1, 0.82, 0.6], 9, 9);
b.lamp('Bedside_Light', [-1.6 - bed[0] - ns[0] - 0.12, 0.95, -D + 0.35], [1, 0.74, 0.48], 1.6, 4);

// ---- players
for (const [x, z, yaw] of [[-0.6, 1.2, 0], [0.6, 0.4, 1], [1.2, -0.6, 2], [-0.4, -0.2, 3], [0.2, 1.6, 4], [2, 1.2, 5], [-2.4, 0.6, 0.5], [0.9, -1.2, 2.5]] as const) {
  b.spawn('PROP', [x, 0.05, z], yaw);
}
for (const [x, z, yaw] of [[0.2, 0.9, 0], [-0.9, 0.3, 1.5], [1.1, 0.2, -1.5], [0, -0.4, 3]] as const) b.spawn('HUNTER', [x, 0.05, z], yaw);

b.scene.setExtras({
  tagline: 'Do not disturb.',
  description: 'One worn bedroom of the Grand Hotel, for trying out the realistic look.',
  suggestedPlayers: [2, 4],
  look: {
    style: 'realistic',
    exposure: 1.25,
    skyTop: '#7ea4cf', skyHorizon: '#e9e3d6', fog: '#d9d2c4', fogNear: 60, fogFar: 300,
    sunColor: '#ffe9c4', sunIntensity: 11, sunDir: [0.78, 0.52, 0.34],
    ambientSky: '#cfdcec', ambientGround: '#6b5a48', ambientIntensity: 1.5,
  },
});

await b.finish();
console.log('Compressing');
const desktop = await writeVariant(io, b.doc, join(OUT, 'map.glb'), { textureSize: 1024, quality: 200, sharpNormals: false });
const lite = await writeVariant(io, b.doc, join(OUT, 'map.lite.glb'), { textureSize: 512, quality: 128, sharpNormals: false });
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
console.log(`desktop ${mb(desktop.bytes)} (textures ${mb(desktop.textures)}), lite ${mb(lite.bytes)} (textures ${mb(lite.textures)})`);
