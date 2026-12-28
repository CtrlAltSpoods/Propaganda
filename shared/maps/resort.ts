/**
 * Merriment Sands, a state-run holiday resort. North is -Z.
 *
 *   chalets        |  Hotel Content (two floors)  |  Hall of Joy
 *   chalets        |  terrace, People's Pool      |  funfair
 *   mandatory golf |  bandstand, promenade        |  funfair, wheel
 *   beach huts     |  lifeguard, sandcastle, pier |  boathouse
 *   ------------------ a shallow sea, and the Approved Horizon ------------------
 */
import { INK } from '../palette.ts';
import type { MapDef, Spawn } from '../types.ts';
import { beach, BED, SEA } from './resort_beach.ts';
import { funfair, golf, hall } from './resort_fun.ts';
import { chalets, hotel } from './resort_hotel.ts';
import { FACE, LOW, ResortKit, TRIM } from './resort_kit.ts';

const { N, E, S, W } = FACE;
const EDGE = 48, NORTH = -40;
/** Floor of the pool. */
const POOL = -1;
const k = new ResortKit();

function ground(): void {
  const lawn = (x0: number, z0: number, x1: number, z1: number) => k.box([x0, -2, z0], [x1, 0, z1], INK.olive);
  // Lawn with a hole for the pool.
  lawn(-49, -41, 49, -10);
  lawn(-49, -10, -10, 2);
  lawn(10, -10, 49, 2);
  lawn(-49, 2, 49, 18.4);
  k.box([-49, -2, 18.4], [49, 0, 28], INK.paper);
  // The sand slopes into the sea.
  k.pieces.push({ shape: 'wedge', size: [98, -BED, 7], pos: [0, BED / 2, 31.5], rot: [0, Math.PI, 0], color: INK.paper });
  k.box([-49, -2, 28], [49, BED, 42], INK.tan);
  k.box([-48, -0.36, 31.1], [48, -0.33, SEA], INK.sky, { ...TRIM, surface: 'glass' });
  for (const [x, z, w] of [[-38, 33.4, 7], [-22, 35.6, 5], [-4, 33, 8], [6, 37.4, 6], [27, 34.2, 7], [40, 37, 5], [-32, 38.6, 6]] as const) {
    k.box([x, -0.33, z], [x + w, -0.31, z + 0.45], INK.cream, TRIM);
  }
  // Paths.
  k.paint(-20.4, -22.6, 20.4, -13.6, INK.paper, 1);
  k.paint(-20.4, 5.6, 20.4, 18.4, INK.tan, 1);
  k.paint(-31.5, -2.4, -20.4, 0.2, INK.tan, 2);
  k.paint(-20.4, -13.6, -16.2, 5.6, INK.tan, 1);
  k.paint(16.2, -13.6, 20.4, 5.6, INK.tan, 1);
}

function edges(): void {
  const wall = (x0: number, z0: number, x1: number, z1: number) => {
    k.box([x0, -1, z0], [x1, 4.6, z1], INK.cream);
    k.box([x0 - 0.08, 4.6, z0 - 0.08], [x1 + 0.08, 4.85, z1 + 0.08], INK.red);
  };
  wall(-48.5, -40.5, 48.5, NORTH);
  wall(-48.5, NORTH, -EDGE, SEA);
  wall(EDGE, NORTH, 48.5, SEA);
  k.box([-48, 0.9, NORTH], [48, 1.25, NORTH + 0.03], INK.teal, TRIM);
  for (const s of [-1, 1]) k.box([s * 47.985 - 0.015, 0.9, NORTH], [s * 47.985 + 0.015, 1.25, 28], INK.teal, TRIM);
  // The gate. Holidays end when they are over.
  k.box([-21.6, 0, NORTH], [-18.4, 3.3, NORTH + 0.12], INK.darkRed, TRIM);
  k.box([-20.06, 0, NORTH], [-19.94, 3.3, NORTH + 0.16], INK.mustard, TRIM);
  k.sign('EXIT', [-20, 3.85, NORTH + 0.02], S, 0.6, INK.red);
  k.sign('CLOSED FOR YOUR ENJOYMENT', [-20, 2.4, NORTH + 0.16], S, 0.14, INK.cream);
  for (const [x, z, yaw, art] of [
    [-34.5, -39.96, S, 3], [19.5, -39.96, S, 2], [-12, -39.96, S, 6], [6, -39.96, S, 7],
    [-47.95, -24.8, E, 5], [-47.95, -7, E, 7], [-47.95, 4, E, 6], [-47.95, 14, E, 8], [-47.95, 24, E, 0],
    [47.95, -26, W, 1], [47.95, -4, W, 4], [47.95, 6, W, 3], [47.95, 17, W, 9], [47.95, 23, W, 2],
  ] as const) k.poster(x, 2.6, z, yaw, art, 1.5);

  // The horizon, repainted yearly and lit from behind.
  const lit = { surface: 'glow' } as const;
  k.box([-48.5, -1, SEA], [48.5, 3.2, SEA + 0.5], INK.teal);
  k.box([-48.5, 3.2, SEA], [48.5, 10.5, SEA + 0.5], INK.orange, lit);
  k.box([-48.5, 5.4, SEA - 0.02], [48.5, 7.6, SEA], INK.mustard, { ...TRIM, ...lit });
  k.box([-48.5, 7.6, SEA - 0.02], [48.5, 10.5, SEA], INK.cream, { ...TRIM, ...lit });
  k.disc([-14, 3.2, SEA - 0.03], N, 9.5, 0.06, INK.red, lit);
  k.box([-20, -0.9, SEA - 0.1], [-8, 3.2, SEA - 0.06], INK.teal, TRIM);
  for (let i = 0; i < 26; i++) k.box([-46 + i * 3.6, 0.7 + (i % 3) * 0.8, SEA - 0.14], [-44 + i * 3.6, 1 + (i % 3) * 0.8, SEA - 0.1], INK.sky, TRIM);
  // A painted ship that never arrives.
  k.box([24, 3.2, SEA - 0.06], [32, 4.4, SEA - 0.02], INK.navy, TRIM);
  k.box([26, 4.4, SEA - 0.06], [30.4, 5.3, SEA - 0.02], INK.cream, TRIM);
  k.box([27.4, 5.3, SEA - 0.06], [28.6, 6.9, SEA - 0.02], INK.red, TRIM);
  k.sign('APPROVED HORIZON', [2, 8.9, SEA - 0.02], N, 1.3, INK.darkRed);

  // Hills beyond the wall, out of reach.
  for (const [x, z, w, h, color] of [
    [-62, -72, 60, 26, INK.green], [-10, -84, 70, 30, INK.teal], [48, -76, 56, 24, INK.green], [82, -14, 40, 22, INK.teal], [-84, 0, 44, 22, INK.teal],
  ] as const) k.pieces.push({ shape: 'sphere', size: [w, h, w * 0.6], pos: [x, 0, z], color, seg: 12, ...TRIM });
}

/** The terrace, the monument and the People's Pool. */
function centre(): void {
  // The Official Flavour is vanilla.
  k.post(0, -17.6, 0, 0.3, 4.4, INK.tan, { seg: 12 });
  k.box([-1.1, 0.3, -18.7], [1.1, 1.3, -16.5], INK.red);
  k.pieces.push({ shape: 'cone', size: [1.8, 3, 1.8], pos: [0, 2.7, -17.6], rot: [Math.PI, 0, 0], color: INK.orange, seg: 10 });
  k.pieces.push({ shape: 'sphere', size: [2.3, 2.1, 2.3], pos: [0, 4.8, -17.6], color: INK.cream, seg: 12 });
  k.pieces.push({ shape: 'sphere', size: [0.6, 0.6, 0.6], pos: [0, 6, -17.6], color: INK.red, seg: 8, solid: false });
  for (const yaw of [N, E, S, W]) k.sign('VANILLA', [Math.sin(yaw) * 1.1, 0.85, -17.6 + Math.cos(yaw) * 1.1], yaw, 0.3, INK.cream);
  for (const [x0, x1] of [[-19, -14], [14, 19]] as const) k.flowers(x0, -18.6, x1, -17.4, INK.red);
  for (const x of [-9, 9]) k.flowers(x - 2, -14.8, x + 2, -14, INK.orange);
  for (const [x, z, h] of [[-19.4, -20.8, 5.6], [-19.6, -14.2, 5], [19.6, -14.2, 5.4], [-15.4, 4.6, 5], [15.4, 4.6, 5.6]] as const) k.palm(x, z, h);
  for (const [prop, x, z, yaw] of [
    ['bench', -11.8, -18.6, S], ['bench', 11.8, -18.6, S], ['trash_can', -10.4, -18.6, 0], ['mailbox', -18.4, -22, S], ['newspaper_box', -13.6, -21.4, S],
    ['potted_plant', -3.2, -22.3, 0], ['potted_plant', 3.2, -22.3, 0], ['ticket_machine', 8.6, -22.5, S], ['poster_stand', 6, -14.4, S], ['suitcase', -8.4, -22, 0.4],
  ] as const) k.prop(prop, x, z, yaw);
  k.maybe('poster_stand', -6, -14.4, S);
  k.maybe('trunk', -9.8, -22.2, S);

  // Basin x -10 to 10, z -10 to 2, one metre deep, with ways out at both ends.
  k.paint(-16.2, -13.6, 16.2, -10, INK.cream, 1);
  k.paint(-16.2, 2, 16.2, 5.6, INK.cream, 1);
  k.paint(-16.2, -10, -10, 2, INK.cream, 1);
  k.paint(10, -10, 16.2, 2, INK.cream, 1);
  k.box([-10, -2, -10], [10, POOL, 2], INK.teal);
  for (const z of [-7.6, -5.2, -2.8, -0.4]) k.box([-5.8, POOL, z - 0.08], [6, POOL + 0.012, z + 0.08], INK.navy, TRIM);
  k.box([-10, -0.34, -10], [10, -0.31, 2], INK.sky, { ...TRIM, surface: 'glass' });
  k.stair([-6, POOL, -4], W, 4, 1, 12, INK.sky, INK.cream);
  k.stair([6.4, POOL, 0.8], E, 3.6, 1, 2.4, INK.sky, INK.cream);
  for (const [z0, z1] of [[-10.3, -10], [2, 2.3]] as const) k.box([-10.3, 0, z0], [10.3, 0.05, z1], INK.red, LOW);
  // Diving is optional; the queue is not.
  k.stair([12.4, 0, -10.6], S, 4.8, 2.5, 1.6, INK.navy, INK.mustard, ['l', 'r']);
  k.box([11.4, 2.3, -5.8], [13.4, 2.5, -2.8], INK.navy);
  for (const x of [11.6, 13.2]) k.box([x - 0.1, 0, -3.1], [x + 0.1, 2.3, -2.9], INK.navy);
  k.rail('x', -2.84, 11.4, 13.4, 2.5, INK.red);
  k.rail('z', 13.36, -5.8, -2.8, 2.5, INK.red);
  k.box([7.6, 2.4, -4.9], [11.4, 2.5, -3.7], INK.cream);
  k.board('SWIM IN STRAIGHT LINES', 0, -11.7, S, 6.4, 0.36, INK.navy, INK.cream);
  k.board('SPLASHING BY PERMIT ONLY', 0, 4.3, N, 6.4, 0.34, INK.red, INK.cream);
  for (const [i, z] of [-9, -6.4, -3.8, -1.2].entries()) k.lounger(-14.2, z, E, i % 2 ? INK.red : INK.teal);
  for (const [i, x] of [-7.6, -5.2, 5.2, 7.6].entries()) k.lounger(x, 4.4, N, i % 2 ? INK.orange : INK.navy);
  for (const [x, z, c] of [[-13.9, -7.7, INK.red], [-13.9, -2.5, INK.orange], [-6.4, 4.5, INK.teal], [6.4, 4.5, INK.red]] as const) k.parasol(x, z, c, INK.cream);
  for (const [prop, x, z, yaw] of [
    ['cafe_table', 14.6, 0.2, 0], ['chair', 14.6, 1.2, N], ['potted_plant', -10.9, -10.9, 0], ['potted_plant', 10.9, 2.9, 0],
    ['bucket', -11, 1.6, 0], ['stool', -12.4, -5.1, 0], ['loudspeaker', -11, 3.4, 2.4], ['trash_can', 15.6, -11.4, 0], ['crate_small', 12.4, -3.9, 0.4],
  ] as const) k.prop(prop, x, z, yaw);
  k.prop('teapot', 14.6, 0.2, 1, 0.78);
  k.maybe('chair', 13.7, 0.2, E);
  // Lost at the bottom.
  k.prop('bathtub', 2.4, -8.6, E, POOL);
  k.prop('tyre', -2, -1.6, 0, POOL);
  k.maybe('garden_gnome', 4.6, -3.6, 2, POOL);
}

/** Bandstand, kiosks and the walk above the beach. */
function promenade(): void {
  k.post(0, 12.4, 0, 0.12, 8.3, INK.tan, { seg: 8 });
  k.post(0, 12.4, 0, 0.25, 7.6, INK.cream, { seg: 8 });
  k.post(0, 12.4, 0.25, 0.262, 6.6, INK.red, { seg: 8, ...TRIM });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    k.post(Math.sin(a) * 3.2, 12.4 + Math.cos(a) * 3.2, 0.25, 3.3, 0.2, INK.teal, { seg: 6 });
  }
  k.post(0, 12.4, 3.3, 3.5, 7.8, INK.cream, { seg: 8 });
  k.pieces.push({ shape: 'cone', size: [8.4, 2, 8.4], pos: [0, 4.5, 12.4], color: INK.teal, seg: 8, solid: false });
  k.sign('HUM ALONG', [0, 3.75, 8.4], N, 0.5, INK.mustard);
  k.prop('chair', -1.3, 12, N, 0.25);
  k.maybe('chair', 1.3, 12, N, 0.25);
  k.prop('gramophone', 0, 11, N, 0.25);
  for (const [x, a, top] of [[-13, INK.orange, 'milk_churn'], [13, INK.teal, 'teapot']] as const) {
    k.stall([x, 0, 14.6], N, a, INK.cream);
    k.prop(top, x - 0.8, 14.6, N, 0.9);
  }
  k.board('ONE FLAVOUR PER CITIZEN', -13, 17.6, S, 6, 0.32, INK.darkRed, INK.cream);
  for (const x of [-7, 7]) k.flowers(x - 0.6, 8.6, x + 0.6, 13, x < 0 ? INK.mustard : INK.red);
  for (const [x, z] of [[-19.4, 7], [19.2, 7], [-19.4, 17.2], [9.5, 17.4]] as const) k.palm(x, z, 5.6);
  for (const x of [-9.6, 9.6]) k.hornMast(x, 8);
  k.bunting([-9.6, 4.9, 8], [9.6, 4.9, 8]);
  for (const [prop, x, z, yaw] of [
    ['bench', -4.8, 17.4, S], ['bench', 4.8, 17.4, S], ['bench', -8.4, 11, W], ['bench', 8.4, 11, E], ['cafe_table', -13.4, 9.4, 0], ['cafe_table', 13.4, 9.4, 0],
    ['chair', -14.3, 9.4, E], ['chair', 13.4, 10.4, N], ['trash_can', -3.4, 17.4, 0], ['newspaper_box', -17.8, 12.6, E], ['mailbox', 17.8, 12, W],
    ['sack', -14.4, 16.4, 0.3], ['milk_churn', 12, 16.4, 0], ['bollard', -2, 18, 0], ['bollard', 2, 18, 0],
  ] as const) k.prop(prop, x, z, yaw);
  for (const [prop, x, z, yaw] of [
    ['chair', -12.5, 9.4, W], ['poster_stand', -17.6, 9.6, E], ['trash_can', 17.4, 15.4, 0],
  ] as const) k.maybe(prop, x, z, yaw);
}

ground();
edges();
centre();
promenade();
beach(k);
hotel(k);
chalets(k);
hall(k);
funfair(k);
golf(k);

/** A spawn that looks towards the pool. */
const at = (x: number, z: number, y = 0): Spawn => ({ pos: [x, y, z], yaw: Math.atan2(x, z + 4) });

export const resort: MapDef = {
  id: 'resort',
  name: 'Merriment Sands',
  tagline: 'Fun is compulsory until further notice',
  description:
    'A sprawling state-run seaside resort: a grand hotel, eight identical chalets, a funfair, a dance hall and a sea with an approved horizon. Best with a full room.',
  suggestedPlayers: [10, 16],
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.cream, fogNear: 60, fogFar: 190,
    sunColor: '#ffeabf', sunIntensity: 2.5, sunDir: [-0.45, 1, 0.55],
    ambientSky: INK.sky, ambientGround: INK.tan, ambientIntensity: 1.05,
  },
  bounds: { min: [-48, -2, -40], max: [48, 14, 41] },
  killY: -6,
  pieces: k.pieces,
  props: k.props,
  posters: k.posters,
  lamps: k.lamps,
  spawns: {
    props: [
      at(-2, -26), at(-8, -28), at(8, -25), at(0, -26, 3.8), // hotel
      at(-34.5, -29), at(-34.5, -11.6), // chalets
      at(-37.6, 13.6), at(-34.8, 7), // golf
      at(27, -21), at(37, -23), // Hall of Joy
      at(36.6, 1.4), at(24.8, 5), // funfair
      at(-16, 14), at(16, 7.4), // promenade
      at(-26, 23), at(34.6, 23.4), // beach, boathouse
    ],
    hunters: [-10, -7.5, -5, -2.9, 2.9, 5, 7.5, 10].map((x) => ({ pos: [x, 0, -16], yaw: Math.PI })),
  },
};
