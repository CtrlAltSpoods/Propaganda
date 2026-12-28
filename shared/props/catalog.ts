/**
 * Every built-in prop. CONTRACT FILE for ids and sizes; the shapes live in
 * ./parts.ts. Sizes are full extents [width x, height y, depth z] in metres.
 */
import { INK } from '../palette.ts';
import type { LoadedMap, MapDef, PropDef, Vec3 } from '../types.ts';
import { PROP_PARTS } from './parts.ts';

const SPECS = {
  // storage and industry
  crate: ['Crate', [1, 1, 1]],
  crate_small: ['Small Crate', [0.6, 0.6, 0.6]],
  barrel: ['Barrel', [0.7, 1, 0.7]],
  oil_drum: ['Oil Drum', [0.62, 0.95, 0.62]],
  ink_drum: ['Ink Drum', [0.5, 0.6, 0.5]],
  paper_roll: ['Paper Roll', [0.8, 1.2, 0.8]],
  leaflet_stack: ['Leaflet Stack', [0.5, 0.45, 0.4]],
  toolbox: ['Toolbox', [0.55, 0.35, 0.3]],
  tyre: ['Tyre', [0.75, 0.25, 0.75]],
  bucket: ['Bucket', [0.35, 0.4, 0.35]],
  fire_extinguisher: ['Fire Extinguisher', [0.25, 0.65, 0.25]],
  sack: ['Sack', [0.6, 0.75, 0.5]],
  hand_cart: ['Hand Cart', [0.8, 1.1, 1.3]],
  safe: ['Safe', [0.8, 1, 0.75]],
  // office
  desk: ['Desk', [1.5, 0.8, 0.75]],
  filing_cabinet: ['Filing Cabinet', [0.5, 1.35, 0.6]],
  typewriter: ['Typewriter', [0.45, 0.3, 0.4]],
  telephone: ['Telephone', [0.3, 0.25, 0.28]],
  book_stack: ['Book Stack', [0.35, 0.4, 0.3]],
  bookshelf: ['Bookshelf', [1.1, 1.9, 0.4]],
  globe: ['Globe', [0.5, 0.75, 0.5]],
  ballot_box: ['Ballot Box', [0.5, 0.6, 0.4]],
  desk_lamp: ['Desk Lamp', [0.3, 0.5, 0.3]],
  // home
  chair: ['Chair', [0.5, 0.95, 0.5]],
  armchair: ['Armchair', [0.9, 1, 0.85]],
  sofa: ['Sofa', [1.9, 0.9, 0.85]],
  stool: ['Stool', [0.4, 0.6, 0.4]],
  table: ['Table', [1.2, 0.78, 1.2]],
  cafe_table: ['Café Table', [0.75, 0.78, 0.75]],
  floor_lamp: ['Floor Lamp', [0.5, 1.65, 0.5]],
  radio: ['Radio', [0.55, 0.4, 0.28]],
  television: ['Television', [0.7, 1, 0.55]],
  gramophone: ['Gramophone', [0.55, 0.85, 0.6]],
  teapot: ['Teapot', [0.4, 0.32, 0.28]],
  vase: ['Vase', [0.35, 0.65, 0.35]],
  bathtub: ['Bathtub', [0.85, 0.7, 1.6]],
  suitcase: ['Suitcase', [0.6, 0.45, 0.22]],
  trunk: ['Travel Trunk', [1, 0.65, 0.6]],
  // street and public
  bench: ['Bench', [1.6, 0.85, 0.6]],
  mailbox: ['Postbox', [0.5, 1.3, 0.5]],
  trash_can: ['Rubbish Bin', [0.5, 0.85, 0.5]],
  bollard: ['Bollard', [0.3, 0.9, 0.3]],
  traffic_cone: ['Traffic Cone', [0.42, 0.65, 0.42]],
  newspaper_box: ['Newspaper Box', [0.5, 1.05, 0.45]],
  loudspeaker: ['Loudspeaker', [0.6, 1.5, 0.6]],
  poster_stand: ['Poster Stand', [0.8, 1.35, 0.5]],
  bust: ['Heroic Bust', [0.5, 1.5, 0.5]],
  ticket_machine: ['Ticket Machine', [0.7, 1.7, 0.55]],
  // garden and farm
  potted_plant: ['Potted Plant', [0.6, 1.1, 0.6]],
  shrub: ['Shrub', [0.9, 0.85, 0.9]],
  hay_bale: ['Hay Bale', [1.2, 0.7, 0.7]],
  milk_churn: ['Milk Churn', [0.4, 0.75, 0.4]],
  wheelbarrow: ['Wheelbarrow', [0.7, 0.7, 1.4]],
  turnip: ['Prize Turnip', [0.55, 0.7, 0.55]],
  pumpkin: ['Pumpkin', [0.65, 0.5, 0.65]],
  scarecrow: ['Scarecrow', [1.2, 1.8, 0.35]],
  beehive: ['Beehive', [0.6, 0.95, 0.6]],
  garden_gnome: ['Garden Gnome', [0.3, 0.6, 0.3]],
} satisfies Record<string, [string, Vec3]>;

export type PropId = keyof typeof SPECS;

function build(id: PropId): PropDef {
  const [name, size] = SPECS[id] as [string, Vec3];
  const parts = PROP_PARTS[id] ?? [
    { shape: 'box' as const, size, pos: [0, size[1] / 2, 0] as Vec3, color: INK.tan },
  ];
  return { id, name, size, parts };
}

export const PROPS: ReadonlyMap<string, PropDef> = new Map(
  (Object.keys(SPECS) as PropId[]).map((id) => [id, build(id)]),
);

/** Looks up a prop, including ones that exist only in an imported map. */
export function getProp(map: MapDef | LoadedMap | null, id: string | null): PropDef | null {
  if (!id) return null;
  const def = map && 'def' in map ? map.def : map;
  return PROPS.get(id) ?? def?.customProps?.find((p) => p.id === id) ?? null;
}
