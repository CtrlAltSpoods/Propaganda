/** Furniture of Central Station, room by room. */
import type { PropId } from '../props/catalog.ts';
import type { PropPlacement } from '../types.ts';

/** [prop, x, z, yaw in degrees, height above the room's floor, optional] */
type Row = [prop: PropId, x: number, z: number, yaw?: number, lift?: number, optional?: boolean];

const OPT = true;

function room(floor: number, rows: Row[]): PropPlacement[] {
  return rows.map(([prop, x, z, yaw = 0, lift = 0, optional]) => ({
    prop, pos: [x, floor + lift, z], yaw: (yaw * Math.PI) / 180, ...(optional && { optional }),
  }));
}

export const METRO_PROPS: PropPlacement[] = [
  // ------------------------------------------------------------ upper floor
  // Ticket hall
  ...room(4, [
    ['ticket_machine', -13.4, -16.5, 90], ['ticket_machine', -13.4, -15.5, 90],
    ['ticket_machine', 13.4, -13, -90, 0, OPT],
    ['bench', -9, -12, 90], ['bench', 9, -12, -90, 0, OPT],
    ['potted_plant', -13.3, -12, 0], ['potted_plant', 13.3, -8, 0],
    ['trash_can', -7.7, -18.2], ['suitcase', -9, -13.4, 75, 0, OPT], ['trunk', 5, -14.5, 20],
    ['poster_stand', -5, -16.8, 0], ['bust', -10.5, -22.8, 0], ['bust', 10.5, -22.8, 0, 0, OPT],
    ['loudspeaker', 12.8, -22.8, -45],
  ]),
  // Ticket office
  ...room(4, [
    ['stool', -5.2, -20.2], ['stool', -1.8, -20.2, 0], ['stool', 5.2, -20.2, 0, 0, OPT],
    ['typewriter', -5.2, -19.05, 180, 1.12], ['telephone', 1.8, -19.05, 180, 1.12],
    ['filing_cabinet', -3.5, -23.6], ['safe', 3.4, -23.5], ['bookshelf', 0, -23.7],
  ]),
  // Tea room
  ...room(4, [
    ['cafe_table', -23.5, -17], ['cafe_table', -19.5, -16.5], ['cafe_table', -23.5, -12.5], ['cafe_table', -18.5, -12],
    ['chair', -24.5, -17, 90], ['chair', -19.5, -15.5, 180, 0, OPT],
    ['chair', -23.5, -11.5, 180], ['chair', -17.5, -12, -90, 0, OPT],
    ['teapot', -23.5, -17, 30, 0.78], ['teapot', -18.5, -12, 200, 0.78], ['vase', -19.5, -16.5, 0, 0.78],
    ['gramophone', -17.2, -21.3, 0, 1.06, OPT], ['teapot', -19, -23.8, 0, 1.48],
    ['milk_churn', -24.6, -23.4], ['stool', -20.5, -20.3], ['potted_plant', -25.5, -7],
  ]),
  // Stationmaster's office
  ...room(4, [
    ['desk', 18.5, -20, 0], ['chair', 18.5, -20.9, 0], ['typewriter', 18.2, -20, 0, 0.8], ['desk_lamp', 19, -20, 0, 0.8], ['armchair', 17.5, -17, 150],
    ['globe', 21.3, -15], ['bookshelf', 15.2, -23.75], ['floor_lamp', 14.7, -15, 0, 0, OPT],
  ]),
  // Waiting room
  ...room(4, [
    ['sofa', 19, -13.3, 0], ['sofa', 25.4, -10, -90], ['armchair', 22, -13.3, 0, 0, OPT], ['table', 20, -10.3], ['radio', 20, -10.3, 0, 0.78],
    ['television', 24.8, -13.3, -30], ['potted_plant', 14.8, -7], ['trunk', 23.5, -7.5, 5, 0, OPT],
  ]),
  // Footbridge
  ...room(4, [['bench', 1.4, 3, -90], ['suitcase', 1.3, 15, 90, 0, OPT]]),

  // ---------------------------------------------------------- service level
  // Undercroft and corridors
  ...room(0, [
    ['mailbox', -8, -15.3, 0], ['bench', 1.3, -15.3, 0], ['trash_can', 13.4, -12, -90],
    ['bust', 0, -11.5, 180], ['potted_plant', -3, -11.5, 0, 0, OPT],
    ['hand_cart', -24.8, -14.5, 90], ['traffic_cone', 25.4, -13.6, 0, 0, OPT],
  ]),
  // Lost property
  ...room(0, [
    ['suitcase', -24.4, -23.5, 0], ['trunk', -18.5, -23.55, 0], ['gramophone', -18.9, -23.5, 0, 1.38],
    ['garden_gnome', -18.1, -23.5, 0, 1.38], ['globe', -13.8, -23.5], ['vase', -13.1, -23.5, 0, 1.38],
    ['radio', -18.5, -19.4, 0, 1.06], ['trunk', -25.3, -18, 90, 0, OPT], ['scarecrow', -10.5, -22.6, -90],
    ['wheelbarrow', -11.5, -17.6, 60, 0, OPT],
  ]),
  // Confiscated furniture
  ...room(0, [
    ['armchair', -8.8, -23.2, 30], ['sofa', -6, -23.4, 0], ['chair', -4.2, -23.3, -20, 0, OPT], ['table', 2.5, -22.8],
    ['chair', 2.5, -22.8, 45, 0.78], ['television', 6.9, -23.4, -30], ['bookshelf', 7.6, -17.7, -90],
    ['desk', -0.5, -17, 180], ['desk_lamp', -0.9, -17, 180, 0.8], ['sofa', 0, -20.4, 170, 0, OPT],
  ]),
  // Boiler room
  ...room(0, [
    ['oil_drum', 8.8, -23.3], ['oil_drum', 9.6, -23.4, 0, 0, OPT], ['barrel', 20.9, -23.2],
    ['sack', 18.5, -23.3, 10, 0, OPT], ['toolbox', 11.6, -21.6, 30], ['fire_extinguisher', 21.5, -16.6],
  ]),
  // Newsagent
  ...room(0, [
    ['leaflet_stack', -24.5, -11.1, 0, 0.96], ['book_stack', -23.5, -11.1, 20, 0.96], ['stool', -23.8, -12.2],
    ['newspaper_box', -21, -6.7, 180], ['bookshelf', -15, -12.6, 0], ['poster_stand', -18.4, -9.3, 40, 0, OPT],
  ]),
  // Maintenance
  ...room(0, [
    ['toolbox', 20.5, -12.4, 0, 0.95], ['radio', 22.5, -12.4, 0, 0.95], ['tyre', 25.4, -7], ['tyre', 25.4, -7, 0, 0.25],
    ['crate', 15, -7.2, 5], ['crate_small', 16, -7, 25, 0, OPT], ['hand_cart', 19, -8.5, 30],
  ]),

  // -------------------------------------------------------------- platforms
  // Platform one
  ...room(0, [
    ['bench', -7, 0, 180], ['trash_can', -5.4, 0], ['mailbox', 4.8, -0.2, 180],
    ['trunk', 9.2, -0.3, 80, 0, OPT], ['suitcase', -9, -0.2, 20, 0, OPT], ['loudspeaker', -25.2, 0.5, 90], ['hand_cart', 20.5, -4.6, 70], ['ticket_machine', 25.4, -4, -90],
    ['bollard', -19.8, -2.2],
  ]),
  // Island platform
  ...room(0, [
    ['stool', -18.5, 9.1], ['milk_churn', -15, 10.4], ['teapot', -18, 8.1, 180, 1.05],
    ['bench', -9.5, 9.5, 90], ['trash_can', -4.5, 9.5], ['newspaper_box', -12.4, 9, 90, 0, OPT], ['mailbox', 11, 9.5, 90],
    ['shrub', 15.5, 9.5, 0, 0.45], ['shrub', 19, 9.5, 0, 0.45],
    ['bench', 25.3, 11.7, -90], ['bust', 25.2, 7.2, -90, 0, OPT],
  ]),
  // Platform three
  ...room(0, [
    ['bench', 5, 23.2, 180], ['trash_can', 6.5, 23.4], ['ticket_machine', 11, 23.4, 180], ['potted_plant', 14.4, 23.4, 0, 0, OPT],
    ['mailbox', -10.8, 23.3, 180], ['trunk', 12.5, 20.3, 30, 0, OPT], ['loudspeaker', 25.2, 18.7, -90],
  ]),
  // Parcels office
  ...room(0, [
    ['crate', -25.3, 20.2, 0], ['crate_small', -25.3, 20.2, 20, 1], ['crate', -24.1, 20.3, 8],
    ['sack', -22.4, 23.6, 0, 0, OPT], ['paper_roll', -16, 23.4], ['barrel', -15.8, 20.1, 0, 0, OPT], ['hand_cart', -20, 22.5, 100],
  ]),
  // Signal cabin
  ...room(0, [
    ['chair', 21, 22.6, 0], ['telephone', 23.7, 23.7, 180, 0.8], ['filing_cabinet', 25.6, 22, -90], ['stool', 16.1, 23.3, 0, 0, OPT], ['desk', 23, 20.1, 0],
  ]),

  // ------------------------------------------------------- train and tracks
  ...room(0.04, [
    ['suitcase', -13.2, 2.45, 0, 0.45], ['trunk', -9.4, 5, 0], ['suitcase', 5.3, 2.45, 0, 0.45, OPT],
    ['sack', 9.4, 5.05, 0, 0, OPT], ['radio', 13.2, 5.52, 180, 0.45],
  ]),
  ...room(-0.9, [
    ['traffic_cone', -22, 4.9], ['tyre', 20, 14.2], ['crate', 15, 16.2, 12, 0, OPT],
    ['crate_small', -4, 14, 30, 0, OPT], ['oil_drum', -31.2, 3], ['wheelbarrow', -30.8, 9, 0],
    ['bathtub', 31, 9, 0], ['barrel', 27.2, 8, 0, 0, OPT], ['garden_gnome', 31.4, 16.4, 200],
    ['crate', -13.6, 15, 5, 0.8], ['oil_drum', -11.5, 14.5, 0, 0.8],
  ]),
  // Service passage
  ...room(0, [
    ['crate', 31.2, -15.2], ['paper_roll', 27.2, -15.2, 0, 0, OPT], ['fire_extinguisher', 27, -9.3],
  ]),
];
