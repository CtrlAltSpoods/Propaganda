/** Built-in map: Glorious Turnip Farm. Buildings are in ./harvest_pieces.ts. */
import { INK } from '../palette.ts';
import type { PropId } from '../props/catalog.ts';
import type { MapDef, Poster, PropPlacement, Spawn, Vec3 } from '../types.ts';
import { FLOOR, harvestLamps, harvestPieces } from './harvest_pieces.ts';

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** id, x, z, degrees the front is turned from +Z towards +X, height of the surface, optional. */
type Row = [id: PropId, x: number, z: number, turn?: number, y?: number, optional?: 'maybe'];

/** Rows whose heights are measured from a floor at `y`. */
const on = (y: number, rows: Row[]): Row[] => rows.map(([id, x, z, turn, dy, opt]) => [id, x, z, turn, y + (dy ?? 0), opt]);

const ROWS: Row[] = [
  // Barn floor
  ...on(FLOOR.barn, [
    ['milk_churn', -23.2, -14.9], ['milk_churn', -22.6, -14.4, 40, 0, 'maybe'], ['bucket', -21.4, -18.7],
    ['sack', -23.2, -9.8, 180], ['crate', -23, -11.4, 5], ['barrel', -23.2, -22.2],
    ['wheelbarrow', -21.4, -20.6, 70], ['hay_bale', -14.5, -21.9], ['hay_bale', -14.4, -21.9, 8, 0.7, 'maybe'],
    ['hay_bale', -15.9, -21.9, 4], ['oil_drum', -8.8, -10], ['toolbox', -9.7, -9.7, 170], ['tyre', -8.9, -11.2],
    ['hand_cart', -10.1, -12.6, 25], ['crate', -9, -21.9], ['chair', -12.6, -10, 160], ['crate', -11.3, -10, 0], ['radio', -11.3, -10, 180, 1],
  ]),
  // Hayloft
  ...on(FLOOR.loft, [
    ['hay_bale', -23, -21.9], ['hay_bale', -21.7, -21.9, 3, 0, 'maybe'], ['hay_bale', -23.2, -17, 90],
    ['sack', -23.2, -12, 90], ['gramophone', -19.8, -22.2], ['pumpkin', -17, -22.2],
    ['crate', -15.4, -22], ['suitcase', -12, -22.4, 0, 0, 'maybe'], ['bust', -8.8, -20.2, -90], ['armchair', -19.7, -10.2, 200],
  ]),
  // Around the barn
  ['barrel', -7.4, -10], ['crate', -7.3, -14.6, 6], ['oil_drum', -16, -23.6], ['bathtub', -18.6, -26, 40],

  // Farmhouse, ground floor
  ...on(FLOOR.house, [
    ['table', 15.6, -20.7], ['chair', 14.6, -20.7, 90], ['teapot', 15.7, -20.6, 30, 0.78],
    ['milk_churn', 21.4, -23.3], ['sack', 20.7, -23.3, 0, 0, 'maybe'], ['bookshelf', 19.4, -23.5], ['potted_plant', 21.3, -19.6],
    ['sofa', 12.2, -14.8, 180], ['armchair', 9.8, -16.4, 90], ['cafe_table', 12.2, -16.4], ['radio', 12.2, -16.4, 180, 0.78],
    ['floor_lamp', 9.7, -14.7, 135], ['television', 13.6, -18.5], ['bookshelf', 15.3, -18.65],
    ['desk', 19.5, -14.8, 180], ['chair', 19.5, -15.6, 180], ['typewriter', 19.7, -14.8, 180, 0.8], ['telephone', 19, -14.8, 170, 0.8],
    ['filing_cabinet', 17.6, -14.7, 180], ['safe', 21.2, -18.4, -90],
    // Porch
    ['armchair', 10, -13.4, 10], ['mailbox', 17.4, -12.4], ['garden_gnome', 13.7, -11.9, 0, 0, 'maybe'], ['bench', 19.5, -13.6],
  ]),
  // Farmhouse, upstairs
  ...on(FLOOR.upstairs, [
    ['bathtub', 10, -21.6], ['trunk', 15, -20.4, -90], ['chair', 14.9, -14.8, 200, 0, 'maybe'], ['floor_lamp', 9.6, -14.7, 45], ['sofa', 9.8, -16.6, 90],
    ['vase', 15.1, -16.4], ['desk', 17.4, -20.9, 180], ['typewriter', 17.4, -20.9, 180, 0.8], ['desk', 20.7, -17, 90],
    ['desk_lamp', 20.7, -17.4, 90, 0.8], ['filing_cabinet', 21.4, -15, -90], ['bookshelf', 15.8, -15.3, 90],
    ['ballot_box', 16, -20, 90], ['leaflet_stack', 16, -16.5, 90, 0, 'maybe'],
    // Balcony
    ['bench', 14.9, -11.9, 180], ['loudspeaker', 21.3, -12, 45], ['potted_plant', 16.8, -12, 0, 0, 'maybe'],
  ]),

  // Turnip Silo
  ...on(FLOOR.silo, [
    ['turnip', 1.6, -23.8], ['turnip', 2.3, -22.9, 70], ['sack', 2.4, -21.6, -90], ['crate', -0.6, -24.2, 8], ['bucket', -1.5, -23.8, 0, 0, 'maybe'],
  ]),
  ['hand_cart', 5, -19.6, 30], ['oil_drum', 3.4, -27.6],

  // Monument and yard
  ['potted_plant', 0.918, 2.217, 22.5, 0.3], ['potted_plant', 2.217, -0.918, 112.5, 0.3], ['potted_plant', -0.918, -2.217, 202.5, 0.3, 'maybe'], ['potted_plant', -2.217, 0.918, 292.5, 0.3],
  ['bench', 0, 4.6, 180], ['bench', -5, 1.4, 105], ['loudspeaker', 4.6, -2.6, 60], ['poster_stand', 2.8, -4.4, 145], ['bust', -3.4, -4.6, 145], ['trash_can', -3.6, 3.8],
  ['tyre', -11, -4], ['toolbox', -10.6, -1.2, 30, 0, 'maybe'], ['bucket', -16.9, -1.2], ['milk_churn', -21, -2],
  ['wheelbarrow', -14.8, -4.6, 60], ['barrel', -26, -3], ['hay_bale', 5.8, 4.6, 90, 1.7],

  // Turnip field, on the ridges
  ...on(0.2, [
    ['turnip', -25.8, 4.4], ['turnip', -21.9, 4.4, 60], ['scarecrow', -14.1, 4.4, 10], ['turnip', -11.6, 6.3, 20],
    ['scarecrow', -23.2, 8.2, -15], ['turnip', -18, 8.2, 45], ['pumpkin', -13.4, 10.1, 30], ['turnip', -25.1, 10.1, 80, 0, 'maybe'], ['turnip', -20, 12, 10],
    ['pumpkin', -23.2, 13.9], ['scarecrow', -16, 13.9, 170, 0, 'maybe'], ['turnip', -26, 15.8, 200], ['turnip', -18, 15.8, 15],
  ]),
  ['wheelbarrow', -9.4, 7.4, 15], ['sack', -9.2, 3.2, 90],

  // Hay yard
  ['hay_bale', 13.4, -7], ['hay_bale', 13.4, -7, 12, 0.7, 'maybe'], ['hay_bale', 11.2, -4.4, 90], ['hay_bale', 16.6, -3.4, 5], ['hay_bale', 14.2, -1.2, 3, 1.4],
  ['hay_bale', 21, -3, 80], ['hay_bale', 26.2, 1.4, 90], ['hay_bale', 23.4, 0.6, 20, 0, 'maybe'], ['scarecrow', 23.8, -3.2, 160],
  ['pumpkin', 10.8, -0.6], ['wheelbarrow', 26.6, 4.8, -50],

  // Greenhouse
  ...on(FLOOR.bench, [
    ['potted_plant', 14.1, 8.75], ['vase', 15.4, 8.75], ['turnip', 20.4, 8.75, 30], ['bucket', 21.6, 8.75], ['potted_plant', 22.8, 8.75, 0, 0, 'maybe'],
    ['potted_plant', 14.2, 13.25], ['pumpkin', 15.6, 13.25], ['teapot', 16.7, 13.25, 160], ['potted_plant', 20.4, 13.25], ['potted_plant', 22.9, 13.25],
  ]),
  ...on(FLOOR.glass, [['shrub', 18.5, 7.9], ['sack', 24.3, 8, -90]]),
  ['shrub', 11.2, 8.4], ['barrel', 26, 8],

  // Orchard and pond
  ['beehive', 15.6, 21.2], ['beehive', 17, 20.2, 30], ['bench', 19, 18.4], ['garden_gnome', 18.4, 20.6, 60],
  ['garden_gnome', 26.4, 21.6, -90, 0, 'maybe'], ['bucket', 22.3, 25.2, 0, 0.3], ['shrub', 12.8, 22],

  // Weighing office and south gate
  ...on(FLOOR.shed, [
    ['desk', 9.7, 24.8, 180], ['typewriter', 9.7, 24.8, 180, 0.8], ['chair', 9.7, 23.8], ['filing_cabinet', 10.4, 21, -90], ['safe', 5.2, 25.2, 180], ['ballot_box', 5.1, 23.9, 90, 0, 'maybe'],
  ]),
  ['turnip', -6.8, 21.4, 0, 0.25], ['mailbox', -4, 28.4, 180], ['bollard', -2.8, 19], ['bollard', 2.8, 19], ['poster_stand', -3.6, 23.4, 90],

  // Windmill
  ...on(FLOOR.mill, [['sack', -19.4, 24.6, -120], ['sack', -20.3, 25.1, 180, 0, 'maybe'], ['crate_small', -22.6, 21.5, 45]]),
  ['hay_bale', -17, 26.4, 30],
];

const props: PropPlacement[] = ROWS.map(([prop, x, z, turn = 0, y = 0, optional]) => ({
  prop, pos: [x, y, z], yaw: rad(turn), ...(optional && { optional: true }),
}));

/** Centre of the sheet, degrees it faces from +Z towards +X, art, width (height is 1.5 times that). */
const sheet = (pos: Vec3, turn: number, art: number, width = 1.6): Poster => ({ pos, yaw: rad(turn), width, height: width * 1.5, art });

const posters: Poster[] = [
  sheet([-10.2, 2.1, -8.95], 0, 6),
  sheet([-7.95, 2.1, -12.6], 90, 2),
  sheet([-17.4, 1.45, -22.65], 0, 9, 1.4),
  sheet([-23.65, 4.4, -19], 90, 8, 1.2),
  // Monument
  sheet([0, 1.8, 0.95], 0, 6, 1.4),
  sheet([0.95, 1.8, 0], 90, 9, 1.4),
  sheet([0, 1.8, -0.95], 180, 8, 1.4),
  sheet([-0.95, 1.8, 0], -90, 4, 1.4),
  // Farmhouse
  sheet([13.3, 1.75, -13.95], 0, 0, 1.3),
  sheet([17.3, 1.75, -13.95], 0, 7, 1.3),
  sheet([15.35, 4.5, -20.8], -90, 1, 1.2),
  sheet([21.7, 1.6, -21.4], -90, 5, 1.3),
  sheet([15.61, 4.5, -20.6], 90, 3, 1.2),
  // Yield board
  sheet([-15.6, 2.75, 18.95], 0, 6), sheet([-13.4, 2.75, 18.95], 0, 7), sheet([-11.2, 2.75, 18.95], 0, 6),
  sheet([-15.6, 2.75, 18.69], 180, 9), sheet([-13.4, 2.75, 18.69], 180, 6), sheet([-11.2, 2.75, 18.69], 180, 8),
  // Weighing office
  sheet([5.7, 1.75, 25.75], 180, 4, 1.3),
  sheet([11.05, 1.75, 24.8], 90, 2, 1.3),
  // Towers
  sheet([0.4 + 3.35 * Math.SQRT1_2, 2.2, -22.4 + 3.35 * Math.SQRT1_2], 45, 6),
  sheet([-21 + 3.05 * Math.SQRT1_2, 2.2, 23 - 3.05 * Math.SQRT1_2], 135, 1),
];

/** Standing at x/z, looking towards a point. */
function facing(x: number, y: number, z: number, lookX: number, lookZ: number): Spawn {
  return { pos: [x, y, z], yaw: Math.atan2(x - lookX, z - lookZ) };
}

export const harvest: MapDef = {
  id: 'harvest',
  name: 'Glorious Turnip Farm',
  tagline: 'Record yields, again, somehow',
  description: 'A barn, a farmhouse, a windmill and suspiciously many turnips. The cows are plywood. Do not mention the cows.',
  look: {
    skyTop: INK.teal, skyHorizon: '#f6d894', fog: '#efd9a4', fogNear: 45, fogFar: 170,
    sunColor: '#ffe2a8', sunIntensity: 2.5, sunDir: [-0.6, 0.85, 0.5],
    ambientSky: INK.sky, ambientGround: INK.tan, ambientIntensity: 1,
  },
  bounds: { min: [-31, -2, -31], max: [31, 16, 31] },
  killY: -5,
  pieces: harvestPieces,
  props,
  posters,
  lamps: harvestLamps,
  spawns: {
    props: [
      facing(-16, FLOOR.barn, -11, -16, -20), facing(-21.5, FLOOR.loft, -14.5, -15, -20), facing(-14, FLOOR.barn, -19.8, -15, -9),
      facing(13.5, FLOOR.house, -16.6, 15, -10), facing(19.5, FLOOR.house, -21, 12, -21), facing(12.5, FLOOR.upstairs, -18, 18, -18), facing(18.6, FLOOR.upstairs, -18.5, 18, -12),
      facing(0.4, FLOOR.silo, -21, 0, -10), facing(-4.5, 0, -7, 0, 0), facing(-24.5, 0, -7.5, -10, 0),
      facing(-19, 0, 7.25, -10, 10), facing(-11, 0, 14.85, -20, 10), facing(18.4, FLOOR.glass, 11, 5, 11), facing(20.4, 0, -1, 15, 0),
      facing(10.6, 0, 5, 0, 0), facing(24, 0, -10.5, 15, -8),
    ],
    hunters: [-4.2, -1.4, 1.4, 4].flatMap((x) => [facing(x * 0.85, 0, 24.6, 0, 0), facing(x * 0.6, 0, 27, 0, 0)]),
  },
  suggestedPlayers: [6, 16],
};
