/** Everything on display in the Model Home, room by room. */
import type { PropId } from '../props/catalog.ts';
import type { PropPlacement } from '../types.ts';

/** [prop, x, z, yaw in degrees, height above the room's floor, optional] */
type Row = [prop: PropId, x: number, z: number, yaw?: number, lift?: number, optional?: boolean];

const OPT = true;
/** Height of the upper floor. */
export const UP = 3.2;

function room(floor: number, rows: Row[]): PropPlacement[] {
  return rows.map(([prop, x, z, yaw = 0, lift = 0, optional]) => ({
    prop, pos: [x, floor + lift, z], yaw: (yaw * Math.PI) / 180, ...(optional && { optional }),
  }));
}

export const SHOWROOM_PROPS: PropPlacement[] = [
  // ----------------------------------------------------------- ground floor
  // Living room
  ...room(0, [
    ['sofa', -9.5, -10.4], ['table', -9.5, -8.2], ['radio', -9.5, -8.2, 0, 0.78], ['television', -9.3, -5, 180],
    ['armchair', -12.6, -8.3, 90],  ['floor_lamp', -11.3, -10.5, 0, 0, OPT],
    ['bookshelf', -13.7, -6, 90], ['gramophone', -7.6, -10.5, 0, 0, OPT], ['potted_plant', -13.5, -10.4],
  ]),
  // Kitchen
  ...room(0, [
    ['table', 0, -7.2], ['teapot', 0, -7.2, 30, 0.78], ['chair', 0, -8.15], ['chair', 0, -6.25, 180, 0, OPT],
    ['chair', -0.95, -7.2, 90], ['teapot', -3, -10.65, 0, 0.9], 
    ['milk_churn', 3.9, -10.6], ['trash_can', -4.45, -10.6, 0, 0, OPT], ['stool', 2.1, -4.7],
  ]),
  // Bathroom
  ...room(0, [
    ['bathtub', 6.6, -10.4, 90], ['bathtub', 9.2, -10.4, 90, 0, OPT], ['bucket', 7.9, -10.6, 0, 0, OPT], ['stool', 10.6, -10.6],
    ['potted_plant', 5.2, -7.8], ['bust', 9.4, -6.6, 0, 0, OPT], ['trash_can', 13.6, -5.2, -90],
  ]),
  // Study
  ...room(0, [
    ['desk', -11.5, 10.5, 180], ['chair', -11.5, 9.7], ['typewriter', -11.7, 10.5, 180, 0.8], ['desk_lamp', -11.05, 10.5, 180, 0.8],
    ['bookshelf', -13.75, 9, 90],  ['globe', -13.5, 5.3], ['filing_cabinet', -8.8, 10.6, 180],
    ['safe', -13.4, 10.5, 180], ['armchair', -11.2, 6.4, 150, 0, OPT],
  ]),
  // Main showroom: identical chairs, lamps, sofas and the till
  ...room(0, [
    ['chair', 3.6, 1.4, 0, 0.3],  ['chair', 6, 1.4, 0, 0.3],
    ['chair', 3.6, 2.6, 0, 0.3, OPT], ['chair', 4.8, 2.6, 0, 0.3], ['chair', 6, 2.6, 0, 0.3, OPT],
    ['sofa', -7, -1], 
    ['desk_lamp', -7.2, 4.9, 0, 0.9], ['desk_lamp', -6.5, 4.9, 0, 0.9, OPT], ['vase', -5.8, 4.9, 0, 0.9],
    ['floor_lamp', -7.6, 3.7],
    ['typewriter', 4, 6.55, 0, 1], ['telephone', 5, 6.55, 0, 1], ['ballot_box', 6, 6.55, 0, 1, OPT], ['stool', 4.6, 5.5],
    ['poster_stand', -3.2, 6.9], ['newspaper_box', 7.5, 10.6, 180], ['trash_can', 7.5, 4.9, -90],
    ['hand_cart', 5.9, 9.8, 90],  ['mailbox', -7.4, 10.5, 180], ['bench', -5, 10.5, 180, 0, OPT],
    ['potted_plant', -2.4, 10.5], ['potted_plant', 2.4, 10.5, 0, 0, OPT], ['loudspeaker', 7.4, 0.2, -90],
  ]),
  // Self-service warehouse
  ...room(0, [
    ['crate', 8.72, 1],  ['crate_small', 8.7, 3.6, 15], ['paper_roll', 8.72, 5],
    ['trunk', 8.72, 1.1, 90, 1.3, OPT], ['toolbox', 8.72, 2.5, 90, 1.3],
     ['sack', 8.72, 4.2, 90, 2.6],
    ['crate', 10.2, 10.45], ['barrel', 12, 10.45], ['oil_drum', 13.4, 10.45, 0, 0, OPT],
    ['suitcase', 10, 10.45, 0, 1.3],
    ['crate', 13.4, 6.4], ['crate_small', 13.4, 6.4, 20, 1], ['hand_cart', 10.8, 6.4, 20], ['fire_extinguisher', 13.8, 8.8],
    ['traffic_cone', 11.6, 3.9],
  ]),

  // ------------------------------------------------------------ upper floor
  // Café
  ...room(UP, [
    ['cafe_table', -10.5, -6.6], ['chair', -11.3, -6.6, 90],  ['teapot', -10.5, -6.6, 40, 0.78],
    ['cafe_table', -7.4, -6.3], ['chair', -6.6, -6.3, -90], ['vase', -7.4, -6.3, 0, 0.78, OPT],
    ['cafe_table', -5.4, -8.6], ['chair', -5.4, -9.4],
    ['teapot', -11.5, -9.6, 0, 1.05],  ['stool', -10.6, -8.95],
    ['potted_plant', -13.5, -10.5, 0, 0, OPT],
  ]),
  // Bedroom
  ...room(UP, [
    ['stool', -0.75, -10.6], ['desk_lamp', -0.75, -10.6, 0, 0.6], ['stool', 1.95, -10.6], ['telephone', 1.95, -10.6, 0, 0.6],
    ['trunk', 0.6, -8.2], ['floor_lamp', -2.4, -10.6], ['armchair', -1.8, -6.6, 150],
  ]),
  // Returns and Regrets
  ...room(UP, [
    ['desk', 9.5, -7], ['chair', 9.5, -7.85], ['typewriter', 9.3, -7, 0, 0.8],
    ['filing_cabinet', 10.6, -10.6], ['filing_cabinet', 11.2, -10.6],
    ['bookshelf', 7.4, -10.75], ['garden_gnome', 7.4, -10.75, 0, 1.9], ['television', 13.5, -8, -60],
    ['sofa', 5.8, -6.8, 90, 0, OPT], ['globe', 13.5, -10.5, 0, 0, OPT],
  ]),
];
