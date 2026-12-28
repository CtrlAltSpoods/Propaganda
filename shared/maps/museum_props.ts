/** The collection of the Museum of Approved Objects, room by room. */
import type { PropId } from '../props/catalog.ts';
import type { PropPlacement } from '../types.ts';

/** [prop, x, z, yaw in degrees, height above the room's floor, optional] */
type Row = [prop: PropId, x: number, z: number, yaw?: number, lift?: number, optional?: boolean];

const OPT = true;
const UP = 4;

function room(floor: number, rows: Row[]): PropPlacement[] {
  return rows.map(([prop, x, z, yaw = 0, lift = 0, optional]) => ({
    prop, pos: [x, floor + lift, z], yaw: (yaw * Math.PI) / 180, ...(optional && { optional }),
  }));
}

export const MUSEUM_PROPS: PropPlacement[] = [
  // Hall, ticket desk (east) and gift shop (west)
  ...room(0, [
    ['bust', -5.45, -2.3, 90], ['bust', 5.45, -2.3, -90],
    ['potted_plant', -5.4, 0.4], ['trash_can', 5.4, 5.9, -90],
    ['ticket_machine', 5.4, 11.65, 180], ['mailbox', -5.4, 11.65, 180],
    ['telephone', 5.45, 7.4, -90, 1.02], ['leaflet_stack', 5.45, 8.6, -90, 1.02],
    ['teapot', -5.45, 7.2, 90, 1.02], ['garden_gnome', -5.45, 7.9, 90, 1.02], ['vase', -5.45, 8.6, 90, 1.02, OPT],
    // Under the balcony
    ['bench', 0, -11.5, 0], ['globe', 1.6, -11.6],
    ['fire_extinguisher', 5.6, -8.2, -90],
  ]),
  // Hall of Seating
  ...room(0, [
    ['stool', -15.2, -11, 90, 0.3], ['chair', -15.2, -9.7, 90, 0.3], ['armchair', -15.2, -8, 90, 0.3],
    ['sofa', -15.2, -5.7, 90, 0.3], ['bench', -15.2, -3.2, 90, 0.3],
    ['armchair', -10.4, -6.5, 90, 0.45],
    ['sofa', -11.5, -11.35, 0], ['floor_lamp', -9.9, -11.5],
    ['chair', -6.6, -7.2, -90], ['potted_plant', -6.65, -0.7],
  ]),
  // The Approved Home
  ...room(0, [
    ['table', -11, 3.2], ['chair', -11, 2.25, 0], ['chair', -11, 4.15, 180, 0, OPT], ['teapot', -11, 3.2, 40, 0.78],
    ['sofa', -10, 11.35, 180], ['television', -10, 7.4, 0], ['cafe_table', -10, 9.7], ['radio', -10, 9.7, 160, 0.78, OPT],
    ['armchair', -12.3, 9.6, 90], ['floor_lamp', -8.5, 11.5], ['bookshelf', -15.65, 8.4, 90],
    ['bathtub', -15.3, 10.9, 0], ['gramophone', -6.6, 6.2, -90],
  ]),
  // Hall of Useful Things
  ...room(0, [
    ['crate', 15.2, -10.9, -90, 0.3], ['barrel', 15.2, -9.5, -90, 0.3], ['oil_drum', 15.2, -8.2, -90, 0.3],
    ['ink_drum', 15.2, -7.1, -90, 0.3, OPT], ['paper_roll', 15.2, -5.9, -90, 0.3], ['sack', 15.2, -4.6, -90, 0.3],
    ['tyre', 15.2, -3.3, 0, 0.3], ['safe', 15.2, -1.8, -90, 0.3],
    ['crate', 10.5, -11.3, 0], ['crate_small', 10.5, -11.3, 15, 1, OPT], ['crate', 9.35, -11.3, 4], ['hand_cart', 7.2, -7.2, 0],
    ['toolbox', 12.9, -11.6, 10], ['bucket', 6.65, -2.1, 0, 0, OPT], ['fire_extinguisher', 11, -0.45, 180],
  ]),
  // Garden hall
  ...room(0, [
    ['shrub', 11.2, 1.7, 0, 0.35], ['turnip', 12.1, 2.6, 20, 0.35],
    ['turnip', 11.1, 5.4, 0, 0.35], ['turnip', 12.1, 5.4, 70, 0.35, OPT], ['shrub', 12, 6.5, 0, 0.35], ['pumpkin', 11.1, 6.5, 40, 0.35],
    ['scarecrow', 7.1, 2.1, 90], ['garden_gnome', 7.6, 6.3, 130], ['beehive', 6.65, 0.7], ['wheelbarrow', 15.1, 7.4, 90],
    ['hay_bale', 12.3, 3.95, 90],
  ]),
  // Store of Regrets
  ...room(0, [
    ['trunk', 8.2, 11.55, 180], ['suitcase', 7.4, 11.5, 180, 1.23], ['radio', 8.5, 11.5, 180, 1.23, OPT],
    ['crate_small', 10.6, 11.55, 6], ['desk_lamp', 11.5, 11.5, 180, 1.23],
    ['traffic_cone', 13.4, 11.5], ['book_stack', 13.6, 11.5, 170, 1.23],
    ['crate', 15.4, 10.2, 5], ['loudspeaker', 11.4, 9.05, 0],
  ]),
  // Gallery of Loud Objects
  ...room(UP, [
    ['radio', -11.1, -8, 90, 0.75], ['typewriter', -11.1, -6.8, 90, 0.75], ['telephone', -11.1, -5.6, -90, 0.75, OPT],
    ['gramophone', -13, -11.4, 0, 0.5], ['television', -10.6, -11.4, 0, 0.5], ['ballot_box', -15.4, -4.6, 90, 0.5],
    ['loudspeaker', -15.4, -11.4, 45], ['newspaper_box', -15.6, -6.8, 90],
    ['mailbox', -15.6, -8.4, 90], ['bench', -11, -0.6, 180],
  ]),
  // Balcony
  ...room(UP, [['bench', 0, -11.5, 0], ['potted_plant', 2, -11.55]]),
  // Curator's office
  ...room(UP, [
    ['desk', 11, -9, 0], ['typewriter', 10.7, -9, 0, 0.8], ['desk_lamp', 11.5, -9, 0, 0.8, OPT], ['chair', 11, -9.9, 0],
    ['armchair', 9.5, -7.2, 160], ['filing_cabinet', 15.55, -10.5, -90],
    ['bookshelf', 7.6, -11.65, 0], ['globe', 14.9, -6.2], ['floor_lamp', 8.7, -11.55],
    ['book_stack', 13.3, -11.65, 10],
  ]),
  // Portrait gallery
  ...room(UP, [
    ['vase', 7.6, -4.8, 0, 0.8], ['teapot', 14.9, -4.8, 0, 0.8], ['bench', 10.2, -2.8, 0],
    ['bust', 7, -0.6, 180], ['stool', 15.5, -2.6, -90],
  ]),
];
