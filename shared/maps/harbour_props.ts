/** Furniture of the harbour, place by place. */
import type { PropId } from '../props/catalog.ts';
import type { PropPlacement } from '../types.ts';
import { BED, BOX_FLOOR, BRIDGE, DECK, HOLD, LOFT, QUAY, SAND, TRAWLER, UP } from './harbour_build.ts';

/** [prop, x, z, degrees the front turns from +Z towards +X, height above the floor, optional] */
type Row = [prop: PropId, x: number, z: number, yaw?: number, lift?: number, optional?: boolean];

const OPT = true;

function place(floor: number, rows: Row[]): PropPlacement[] {
  return rows.map(([prop, x, z, yaw = 0, lift = 0, optional]) => ({
    prop, pos: [x, floor + lift, z], yaw: (yaw * Math.PI) / 180, ...(optional && { optional }),
  }));
}

export const HARBOUR_PROPS: PropPlacement[] = [
  // ------------------------------------------------------------- Crate Hall
  ...place(QUAY, [
    // Racks and floor
    ['crate', -41.2, -27], ['crate', -37.2, -27, 0, 0, OPT], ['barrel', -35, -27],
    ['crate_small', -40.4, -27, 12, 1.38], ['trunk', -36.6, -27, 0, 1.38],
    ['crate', -40.2, -21.4], ['crate', -38.9, -21.4, 0, 0, OPT], ['paper_roll', -34.8, -21.4], ['sack', -32.4, -21.4],
    ['crate', -39.6, -21.4, 0, 1.38], ['leaflet_stack', -37.2, -21.4, 0, 1.38], ['gramophone', -32.6, -21.4, 0, 1.38, OPT],
    ['hand_cart', -30.6, -25.4, 30], ['crate', -23, -18, 0], ['crate', -23, -19.3, 6],
    ['barrel', -47.2, -18], ['oil_drum', -47.3, -20], ['fire_extinguisher', -41.4, -17.5],
    // Sack store
    ['sack', -47.2, -37.3], ['sack', -46.4, -37.4, 10], ['sack', -45.5, -37.3, -8, 0, OPT], ['barrel', -47.3, -32],
    ['hand_cart', -39.2, -32.6, 0],
    // Sorting
    ['table', -36.8, -32.6], ['book_stack', -36.8, -32.6, 15, 0.78], ['mailbox', -37.4, -37.4], ['filing_cabinet', -30.6, -37.4],
    // Night watch
    ['desk', -22.8, -34.5, -90], ['chair', -23.8, -34.5, 90], ['radio', -22.8, -34.2, -90, 0.8], ['armchair', -28.6, -37.2], ['safe', -26, -37.3],
  ]),
  // Mezzanine: furniture awaiting a decision
  ...place(UP, [
    ['sofa', -40, -37.2], ['sofa', -37.7, -37.2, 0, 0, OPT], ['armchair', -35.6, -37.2], ['bathtub', -33, -36.8], ['bookshelf', -30, -37.5],
    ['crate', -43, -37.1], ['bust', -27.4, -37.4], ['trunk', -43.6, -32.4, 10], ['television', -34, -31.7, 180], ['scarecrow', -23.6, -37.5, 0, 0, OPT],
  ]),

  // ----------------------------------------------------------- Customs House
  ...place(QUAY, [
    // Hall
    ['ticket_machine', -11.45, -21, 90], ['ticket_machine', 11.45, -21, -90, 0, OPT], ['bench', -6, -19.6, 180], ['bench', 6, -19.6, 180],
    ['potted_plant', -11.3, -26.5], ['typewriter', -6, -23.2, 180, 1.06], ['telephone', 4, -23.2, 180, 1.06],
    ['ballot_box', 7.4, -23.2, 180, 1.06], ['stool', -6, -24.3],
    ['poster_stand', 3.2, -20.6], ['loudspeaker', 11.3, -27.4, -45],
    // Confiscated goods
    ['sofa', -10.5, -37.2], ['armchair', -8.4, -37.2], ['television', -6.8, -37.3], ['chair', -11.4, -34, 90], ['table', -5.2, -33],
    ['gramophone', -5.2, -33, 0, 0.78], ['garden_gnome', -11.5, -28.6, 45], ['floor_lamp', -5.4, -37.4],
    // Baggage inspection
    ['suitcase', 6, -32.6, 0, 0.7], ['suitcase', 7.4, -32.6, 12, 0.7], ['suitcase', 9, -32.6, 0, 0.7, OPT], ['trunk', 11.4, -36.9, -90],
    ['trunk', 11.4, -35.5, -90], ['desk', 6.6, -37.3], ['stool', 6.6, -36.4], ['hand_cart', 10.9, -29.4, 5],
  ]),
  ...place(UP, [
    // Radio room
    ['desk', -8, -19.7, 180], ['radio', -8, -19.7, 180, 0.8], ['chair', -8, -20.5, 0], ['desk', 8, -19.7, 180], ['typewriter', 8, -19.7, 180, 0.8],
    ['chair', 8, -20.5, 0, 0, OPT], ['sofa', 11.3, -24, -90], ['cafe_table', 9.8, -24], ['teapot', 9.8, -24, 40, 0.78],
    ['filing_cabinet', -11.4, -24.4, 90], ['globe', 4.6, -27.4],
    // Archive
    ['bookshelf', -10.6, -37.5], ['bookshelf', -9.3, -37.5], ['bookshelf', -8, -37.5, 0, 0, OPT], ['table', -8.4, -32.6], ['book_stack', -8.4, -32.6, 30, 0.78],
    ['leaflet_stack', -11.4, -30, 90],
    // Harbourmaster
    ['desk', 8, -34], ['chair', 8, -34.8], ['telephone', 7.6, -34, 0, 0.8], ['armchair', 11.2, -29, -90], ['safe', 11.3, -37.3], ['bust', 11.4, -33, -90],
    // Balcony
    ['bench', 4.2, -18.4], ['potted_plant', 5.4, -16.9],
  ]),

  // ---------------------------------------------------------------- Cannery
  ...place(QUAY, [
    ['crate', 20.9, -19], ['crate', 20.9, -20.3, 5], ['crate_small', 20.9, -19, 30, 1, OPT], ['barrel', 20.7, -24], ['barrel', 20.7, -24.9],
    ['milk_churn', 28.6, -18.6], ['milk_churn', 29.2, -18.6], ['hand_cart', 33, -22.6, 60],
    ['sack', 37, -18.7], ['bucket', 26.2, -28.5, 0, 0.9], ['crate_small', 29, -28.5, 8, 0.9], ['toolbox', 34.5, -28.5, 0, 0.9],
    ['ink_drum', 23, -26.8], ['oil_drum', 37.4, -37.3], ['trash_can', 43, -18.7], ['fire_extinguisher', 20.5, -27],
    // Cold store
    ['crate', 38.9, -37.1], ['barrel', 40.2, -37.2], ['bathtub', 47.1, -31], ['crate', 47, -37], ['milk_churn', 45.6, -37.4, 0, 0, OPT], ['sack', 47.3, -27, -90],
  ]),
  // Quota office
  ...place(LOFT, [
    ['desk', 47.2, -34, -90], ['chair', 46.3, -34, 90], ['typewriter', 47.2, -34, -90, 0.8], ['filing_cabinet', 38.6, -37.4], ['bookshelf', 41, -37.5],
    ['sofa', 43.6, -37.2], ['paper_roll', 38.7, -28, 0, 0, OPT],
  ]),

  // ------------------------------------------------------ yards and streets
  ...place(QUAY, [
    // West yard
    ['crate', -49.3, -9, 4], ['barrel', -49.4, -11.4, 0, 0, OPT], ['oil_drum', -29.2, -7.6], ['tyre', -38.6, -5],
    ['bollard', -34, -0.8], ['bollard', -24, -0.8], ['bench', -18.4, -2.6], ['trash_can', -16.8, -2.6], ['traffic_cone', -21, -9.8],
    ['wheelbarrow', -19.4, -14.6, 60], ['crate_small', -41, -10.2, 20],
    // Square
    ['bench', -4, -7, -90], ['bench', 4, -7, 90], ['mailbox', -13, -15.4, 90], ['newspaper_box', 13.2, -14.6, -90], ['poster_stand', -7.6, -4.4, 30],
    ['loudspeaker', 7.4, -14.8, -20], ['cafe_table', 5.6, -11.6], ['chair', 5.6, -12.4], ['cafe_table', 9, -12.4], ['chair', 9.9, -12.4, -90, 0, OPT],
    ['teapot', 9, -9.8, 0, 1.05], ['vase', 10.6, -6, 0, 1.05, OPT], ['potted_plant', -13, -4, 0], ['trash_can', 12.8, -9],
    // East yard
    ['bollard', 17, -0.8], ['bollard', 32, -0.8], ['crate', 45.6, -13, 8], ['crate_small', 45.6, -13, 30, 1, OPT],
    ['oil_drum', 25.4, -9.6], ['tyre', 49, -4], ['traffic_cone', 24.8, -4.4], ['hand_cart', 47.8, -7, 20], ['barrel', 16.2, -10.6],
    // Lorry road and weighbridge
    ['armchair', -17.8, -35, 180], ['trash_can', -13, -20], ['potted_plant', -13.2, -30],
    ['telephone', 18.1, -30.4, -90, 0.8], ['desk', 18, -30.1, -90], ['stool', 17.1, -30.1], ['filing_cabinet', 15.5, -30.5, 90], ['mailbox', 13, -20.2],
    // Back lane
    ['barrel', 6, -39.4], ['trash_can', -26, -39.5], ['crate', 30, -39.3, 3, 0, OPT],
  ]),
  ...place(BOX_FLOOR, [
    ['crate', -33.8, -12.75], ['sofa', -31.2, -12.84], ['barrel', -41, -7.9], ['armchair', -44.4, -8], ['sack', 38.4, -12.9, 0, 0, OPT], ['crate', 41.6, -12.75],
    ['barrel', 19.4, -7.6], ['trunk', 22, -7.75],
  ]),

  // ------------------------------------------------------------------- pier
  ...place(QUAY, [
    ['bucket', -12.6, 3.4, 0, 0.92], ['milk_churn', -11, 4.9], ['crate_small', -7.2, 9, 10, 0.92], ['barrel', -9.2, 8.2],
    ['crate_small', -12.6, 15.6, 0, 0.92], ['crate', -11.2, 13.8, 4], ['sack', -6.6, 14, -90], ['bench', -6.6, 4.6, -90, 0, OPT], ['garden_gnome', -6.5, 18.6, -60],
    // The Loose Lips
    ['stool', -13.7, 27], ['stool', -13.7, 28.2], ['teapot', -14.6, 28.6, 90, 1.12], ['radio', -15.4, 25.9, 0, 1.12],
    ['barrel', -15.9, 30.4], ['table', -8.4, 24.4], ['chair', -9.4, 24.4, 90], ['chair', -7.4, 24.4, -90, 0, OPT], ['vase', -8.4, 24.4, 0, 0.78],
    ['cafe_table', -10.8, 29.6], ['chair', -11.6, 29.6, 90], ['armchair', -6.8, 30.1, -90],
    ['bench', -16.9, 21.2, 90], ['poster_stand', -5, 21.4, 150],
  ]),

  // ------------------------------------------------------ SS Reasonable Doubt
  ...place(HOLD, [
    ['crate', 15, 8, 0], ['crate', 16.2, 8, 0], ['crate_small', 15, 8, 15, 1], ['barrel', 14.3, 13], ['oil_drum', 24, 17.2],
    ['sack', 26, 17.2, 180], ['crate', 36.8, 8.2], ['trunk', 33.4, 8], ['bathtub', 27, 13, 90], ['bust', 36.9, 11, -90, 0, OPT],
    ['crate', 34, 14.2, 0, 1.2],
  ]),
  ...place(DECK, [
    ['barrel', 10.2, 8.2], ['crate', 9.6, 16.8, 5], ['crate_small', 15.9, 16.9], ['hand_cart', 21, 16.4, 90], ['tyre', 8, 12.5], ['loudspeaker', 26.6, 16.9, 180],
    ['bench', 37.3, 14, -90],
    // Mess room
    ['table', 32.8, 14.6], ['stool', 31.9, 14.6], ['teapot', 32.8, 14.6, 0, 0.78], ['television', 28.6, 15.4, 90], ['bookshelf', 31, 9.55],
    ['sack', 34.5, 9.7],
  ]),
  ...place(BRIDGE, [
    ['telephone', 29.4, 11.3, 90, 0.9], ['globe', 32.9, 14.7], ['chair', 31.2, 12.7, -90], ['fire_extinguisher', 33.2, 10.6],
  ]),

  // ------------------------------------------------- the bed, at low tide
  ...place(BED, [
    ['tyre', -40, 6], ['barrel', -40.8, 15], ['crate', -23, 6.6, 20], ['bathtub', -17, 10, 30], ['oil_drum', -12.6, 6.4], ['crate', -8, 15, 8, 0, OPT],
    ['barrel', -13, 23], ['garden_gnome', -7, 28, 180], ['tyre', 3, 3], ['crate', 1, 27, -12], ['milk_churn', 4.4, 26.2],
    ['traffic_cone', 26, 22], ['crate_small', 39.2, 6], ['safe', 9.6, 30.8, 25], ['wheelbarrow', 38.8, 31.4, 100],
  ]),
  ...place(SAND, [
    ['chair', -31, 23.4, 30], ['chair', -26.8, 24.2, -20], ['cafe_table', -29, 22.4], ['bucket', -28, 26.4],
  ]),
  ...place(TRAWLER, [
    ['barrel', -27, 12.8], ['crate_small', -30.8, 9.7], ['milk_churn', -31.4, 12.8, 0, 0, OPT], ['stool', -34.6, 12.2],
  ]),

  // --------------------------------------------- west quay and breakwater
  ...place(QUAY, [
    ['sack', -49.5, 3.6], ['barrel', -49.5, 6.8], ['toolbox', -47.4, 3.4], ['crate', -49.3, 10.8], ['hand_cart', -48.9, 13.4, 90, 0, OPT],
    ['wheelbarrow', -48.8, 17.7, 90], ['crate_small', -49.4, 20.7],
    ['bench', -43.2, 9, 90], ['bollard', -42.8, 20], ['mailbox', -45.6, 24.4, 90],
    // Keeper's room
    ['desk', -49.3, 38, 90], ['chair', -48.4, 38, -90], ['desk_lamp', -49.3, 37.6, 90, 0.8], ['bookshelf', -46.6, 39.7, 180], ['trunk', -48.6, 35.2, 0, 0, OPT],
    // Breakwater
    ['bench', -36, 39.6, 180], ['bench', -20, 39.6, 180], ['loudspeaker', -28, 39.4, 180], ['bollard', -14, 34],
    ['poster_stand', -8, 39.4, 180], ['bench', 20, 39.6, 180], ['bench', 32, 39.6, 180, 0, OPT], ['potted_plant', 36, 39.5], ['ticket_machine', 24, 39.6, 180],
    // Fog Bureau
    ['desk', 11.8, 39.5, 180], ['typewriter', 11.8, 39.5, 180, 0.8], ['stool', 11.8, 38.7], ['filing_cabinet', 7, 39.5, 180], ['gramophone', 13.4, 36.1, -90],
    // East quay
    ['crate', 49.3, 6, 5], ['barrel', 49.4, 9], ['bollard', 46.9, 13], ['sack', 49.5, 25, -90, 0, OPT], ['toolbox', 47.4, 37.8, 30], ['trunk', 49.3, 36, 90],
  ]),
  ...place(UP, [['bench', -45, 37.2, 90], ['bucket', -49.4, 39.3]]),
];
