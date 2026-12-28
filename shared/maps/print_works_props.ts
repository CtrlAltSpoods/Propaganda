/** Everything in the Print Works that a player could pretend to be, plus where players start. */
import type { PropId } from '../props/catalog.ts';
import type { PropPlacement, Spawn } from '../types.ts';
import { deg, UPPER } from './print_works_build.ts';

type Row = [prop: PropId, x: number, z: number, yawDegrees?: number, y?: number];

const place = (rows: Row[], optional: boolean): PropPlacement[] =>
  rows.map(([prop, x, z, yaw = 0, y = 0]) => ({
    prop, pos: [x, y, z], yaw: deg(yaw), ...(optional && { optional: true }),
  }));

/** Tops of the paper store racks. */
const SHELF = [0.12, 1.42, 2.72] as const;
const DESK = 0.8;
const TABLE = 0.78;
const UP_DESK = UPPER + DESK;

/** Always there. Anything another prop stands on must be in this list. */
const FIXED: Row[] = [
  // Press hall
  ['paper_roll', -4, -10.6], ['paper_roll', 3.6, -10.9, 30], ['ink_drum', -3.4, -7.6], ['ink_drum', 3.4, -4.2],
  ['leaflet_stack', 0, 9.1, 8], ['leaflet_stack', 2.2, 6.6, -12],
  ['hand_cart', -5.6, 8.2, 60], ['crate', -11.1, 3.6, 5], ['crate', 11, 5.6], ['barrel', 11.2, 0.4],
  ['fire_extinguisher', 11.4, -4], ['fire_extinguisher', -11.4, -11.4], ['stool', 6.1, 2.6, 15],
  ['trash_can', -8.6, 11.3], ['loudspeaker', 11.45, 11.4, -90],
  // Catwalks
  ['toolbox', -11.4, -4.6, 90, UPPER], ['ink_drum', 11.3, 11.3, 0, UPPER],
  // Paper store
  ['paper_roll', -13.2, -11.6], ['paper_roll', -13.2, -3.4], ['paper_roll', -20.2, -13.4],
  ['crate', -27.1, -8.6, 4], ['hand_cart', -20.3, -8.2, 170], ['crate', -19.2, -21.6, 12],
  ['crate_small', -23, -10.8, 6, SHELF[0]], ['leaflet_stack', -23, -9.2, 90, SHELF[0]], ['crate_small', -23, -5, -8, SHELF[0]],
  ['crate_small', -23, -9.8, 0, SHELF[1]], ['ink_drum', -17.4, -10.8, 0, SHELF[0]],
  ['leaflet_stack', -17.4, -9.6, 96, SHELF[1]], ['crate_small', -17.4, -4.6, 0, SHELF[1]],
  ['sack', -26.9, -22.9, 40],
  // Loft
  ['sofa', -20, -23.2, 0, UPPER], ['floor_lamp', -18.4, -23.2, 0, UPPER], ['paper_roll', -23.5, -18.2, 0, UPPER],
  ['crate', -27.2, -23.1, 0, UPPER], ['leaflet_stack', -16.4, -20.4, 25, UPPER],
  // Ink room
  ['ink_drum', -13, 3.2], ['ink_drum', -19.7, 11.4],
  ['barrel', -13, 21.8], ['oil_drum', -27.2, 22.8],
  ['bucket', -18.9, 23.3, 0, 0.92], ['bucket', -21, 15.4], ['toolbox', -16.2, 23.3, 6, 0.92], ['safe', -18.6, 2.8],
  ['milk_churn', -20.9, 22.9], ['ink_drum', -22.9, 9, 0, 0],
  // Canteen
  ['cafe_table', -8.6, -17], ['cafe_table', -2, -17], ['cafe_table', 9.4, -17.6],
  ['stool', -9.4, -16.4], ['stool', -2.7, -16.4], ['stool', 9.9, -16.7],
  ['chair', -1.2, -17.6, -140], ['chair', 8.6, -18.2, 40],
  ['teapot', -4.2, -21.6, 30, 1.08], ['teapot', -8.6, -17, 70, TABLE],
  ['radio', 0.2, -21.6, 0, 1.08], ['turnip', -7.4, -23.3], ['sack', 8.2, -23.3, 10], ['milk_churn', 6.9, -23.3],
  ['bench', 0, -14.8, 180],
  // Archive
  ['filing_cabinet', -11.4, -23.3, 0, UPPER], ['filing_cabinet', 11.3, -23.3, 0, UPPER],
  ['book_stack', -6, -20.4, 20, UPPER], ['book_stack', 2.4, -18.2, -15, UPPER], ['globe', 0, -23.1, 0, UPPER],
  ['desk', -5.6, -15.3, 180, UPPER], ['desk_lamp', -6.1, -15.2, 180, UP_DESK], ['chair', -5.6, -16.3, 10, UPPER],
  // Post room
  ['mailbox', 13, -22.9], ['telephone', 19, -19.5, 30, 0.87], ['leaflet_stack', 20.6, -19.4, 12, 0.87],
  ['sack', 23.4, -20.4, 60], ['ballot_box', 27.2, -18.6, -90], ['stool', 20, -17.9],
  // Newsroom
  ['desk', 14.2, -9.4, 90], ['desk', 16.2, -7, -90], ['desk', 19.2, -9.4, 90], ['desk', 19.6, -0.3],
  ['typewriter', 14.2, -9.6, 90, DESK], ['typewriter', 16.2, -7.1, -90, DESK], ['typewriter', 19.2, -9.2, 90, DESK],
  ['typewriter', 19.4, -0.3, 0, DESK],
  ['chair', 13.4, -9.4, 90], ['chair', 17.2, -7, -90],
  ['filing_cabinet', 13, -13.4], ['potted_plant', 27.3, -13.2], ['trash_can', 23.4, -11.4],
  // Slogan department
  ['desk', 17, -9.2, 0, UPPER], ['table', 17.6, -3.4, 0, UPPER],
  ['typewriter', 17.2, -9.2, 0, UP_DESK], ['book_stack', 17.4, -3.2, 25, UPPER + TABLE],
  ['chair', 17, -8.2, 185, UPPER], ['stool', 20.6, -8.3, 0, UPPER], ['poster_stand', 14, -4.4, 60, UPPER],
  ['gramophone', 23.2, -13.2, 0, UPPER], ['potted_plant', 12.9, 3.3, 0, UPPER],
  // Director's office
  ['desk', 25.4, -20.6, -90, UPPER + 0.25], ['armchair', 26.7, -20.6, -90, UPPER + 0.25], ['bust', 23.4, -23.2, 0, UPPER + 0.25],
  ['globe', 27.2, -18.3, 0, UPPER + 0.25], ['telephone', 25.4, -20.9, -90, UP_DESK + 0.25], ['armchair', 15.4, -22.6, 30, UPPER],
  ['bookshelf', 19, -23.5, 0, UPPER], ['vase', 13, -14.8, 0, UPPER],
  // Dispatch
  ['crate', -11, 13.1, 3], ['crate', 11, 22.8, -4], ['crate_small', 11, 22.8, 20, 1],
  ['leaflet_stack', -8.6, 23, 6, 0.8], ['leaflet_stack', -5, 23.1, -9, 0.8], ['newspaper_box', 11.4, 15, -90],
  ['newspaper_box', 2, 23.4, 180], ['hand_cart', 6.9, 22.3, 80], ['sack', -11.4, 20.7, 15],
  // Yard
  ['bollard', 15.9, 17.4], ['traffic_cone', 20.1, 13.4],
  ['crate', 27, 22.9, 0, 1], ['barrel', 19.4, 23.2, 0, 1], ['crate', 22, 16.2, 5, 1], ['paper_roll', 23.1, 16.3, 0, 1],
  ['tyre', 27.2, 18.2], ['mailbox', 13, 5, 0], ['bench', 13, 13.6, 90], ['shrub', 14, 10.8],
  ['shrub', 18.6, 14.6],
];

/** Left out of some rounds, so nobody can learn the room by heart. */
const SOMETIMES: Row[] = [
  // Press hall, catwalks and bridge
  ['paper_roll', 4, 8.8], ['crate_small', -11.2, 1.4, 15], ['hand_cart', 7.2, -10.2, -70],
  ['ink_drum', -4, 2.4],
  ['crate_small', -4.6, 11.4, 0, UPPER], ['leaflet_stack', 3.2, -13.4, 0, UPPER],
  // Paper store and loft
  ['leaflet_stack', -17.4, -11, 80, SHELF[2]], ['crate_small', -23, -7.6, 30, SHELF[2]],
  ['tyre', -18.2, 1.1],
  ['trunk', -24.6, -23.2, 0, UPPER], ['stool', -21.8, -21, 0, UPPER], ['radio', -27.2, -23.1, 20, UPPER + 1],
  // Ink room
  ['ink_drum', -13, 4.4], ['barrel', -14.2, 22.7], ['bucket', -23, 14.4, 0, 1.6], ['hand_cart', -14.6, 10.4, 30],
  // Canteen and archive
  ['pumpkin', -8.3, -23.3], ['gramophone', 11.3, -23.2],
  ['book_stack', 6, -21, 40, UPPER], ['trunk', -11.3, -15, 90, UPPER], ['stool', 5.8, -16.4, 0, UPPER],
  // Offices
  ['crate_small', 13, -21.6, 10], ['desk_lamp', 20, -0.3, 0, DESK],
  ['chair', 19.6, 0.7, 175], ['book_stack', 24.8, -13.4, 0],
  ['television', 18.6, -13.3, 0, UPPER], ['chair', 16.4, -3.4, 90, UPPER],
  ['armchair', 17.6, -22.8, -20, UPPER], ['potted_plant', 27.3, -23.2, 0, UPPER + 0.25],
  // Dispatch and yard
  ['crate_small', -11.2, 14.3, 0], ['suitcase', -2, 22.9, 12, 0.8],
  ['traffic_cone', 20.1, 16], ['garden_gnome', 14.7, 14.2, 160], ['crate_small', 25.6, 23, 30, 1], ['wheelbarrow', 26.4, 9.2, 20],
];

export const props: PropPlacement[] = [...place(FIXED, false), ...place(SOMETIMES, true)];

const at = (x: number, z: number, yaw: number, y = 0): Spawn => ({ pos: [x, y, z], yaw: deg(yaw) });

export const spawns: { props: Spawn[]; hunters: Spawn[] } = {
  // Spread through every room but dispatch, which is where the hunters wait.
  props: [
    at(-6.6, -9.8, 180), at(6.8, 8.2, 0), at(7, -4.8, 90), at(0, -13, 0, UPPER),
    at(-20.2, -10.6, 180), at(-15.4, -19, 90), at(-18, -20.4, 180, UPPER),
    at(-18.4, 6, 180), at(-17.6, 19.6, 0),
    at(-4.6, -19, 180), at(5.6, -19, 90), at(-2, -19.6, 180, UPPER),
    at(24.6, -16.6, 0), at(23.6, -3.4, 90), at(21, -5.6, 90, UPPER), at(18, 10.2, 0),
  ],
  hunters: [
    ...[-6, -3, 0, 3].map((x) => at(x, 17.4, 0)),
    ...[-6, -3, 0, 3].map((x) => at(x, 20.2, 0)),
  ],
};
