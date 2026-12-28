/** Hotel Content (two floors) and the eight identical chalets. */
import { INK } from '../palette.ts';
import type { PropId } from '../props/catalog.ts';
import { door, FACE, TRIM, window, type ResortKit } from './resort_kit.ts';

const { N, E, S, W } = FACE;

/** x -17 to 17, z -37 to -23. Lobby in the middle, dining room and kitchen west, games room and bureau east. */
export function hotel(k: ResortKit): void {
  const up = 3.8, top = 7.4;
  k.room(-17, -37, 17, -23, 0, top, INK.cream, INK.sky, INK.red, {
    s: [
      door(0, 2.8, 0, 2.7), window(-13.5, 2.2), window(-9, 2.2), window(9, 2.2), window(13.5, 2.2),
      door(0, 2.4, up), door(-9.5, 1.6, up), door(9.5, 1.6, up), window(-14.5, 1.6, up + 1, up + 2.5), window(14.5, 1.6, up + 1, up + 2.5),
    ],
    n: [door(-14.5), door(14.5), window(-10, 2, up + 1, up + 2.5), window(10, 2, up + 1, up + 2.5)],
    w: [door(-27), window(-34, 1.6), window(-34, 1.6, up + 1, up + 2.5)],
    e: [door(-27), window(-34, 1.6), window(-34, 1.6, up + 1, up + 2.5)],
  });
  k.paint(-16.7, -36.7, 16.7, -23.3, INK.paper, 1);
  k.paint(-1.2, -34.6, 1.2, -23, INK.red, 2);
  // Upper floor, open over the stairs (x -4 to 2.5 along the north wall).
  k.box([-16.7, 3.6, -34.8], [16.7, up, -23.3], INK.brown);
  k.box([-16.7, 3.6, -36.7], [-4, up, -34.8], INK.brown);
  k.box([2.5, 3.6, -36.7], [16.7, up, -34.8], INK.brown);
  k.stair([-4, 0, -35.75], E, 6.5, up, 1.9, INK.brown, INK.mustard);
  k.rail('x', -34.76, -4, 2.5, up);
  k.rail('z', -4.04, -36.7, -34.8, up);
  k.box([-17, top, -37], [17, top + 0.2, -23], INK.tan);
  k.box([-17.3, top + 0.2, -37.3], [17.3, top + 0.7, -22.7], INK.red);

  // Ground floor walls.
  k.wall('z', -6, -36.7, -23.3, 0, 3.6, INK.teal, [door(-27, 2)]);
  k.wall('z', 6, -36.7, -23.3, 0, 3.6, INK.teal, [door(-27, 2), door(-34, 1.6)]);
  k.wall('x', -32, -16.7, -6.1, 0, 3.6, INK.sky, [door(-8), { c: -12, w: 2.6, y0: 1.1, y1: 2.4 }]);
  k.wall('x', -31, 6.1, 16.7, 0, 3.6, INK.sky, [door(14.5)]);
  // Upstairs: two bedrooms on each side of the sun lounge, linked to each other.
  for (const s of [-1, 1]) {
    k.wall('z', s * 6, -36.7, -23.3, up, top, INK.paper, [door(-33, 1.6, up), door(-26, 1.6, up)]);
    k.wall('x', -30, Math.min(s * 16.7, s * 6.1), Math.max(s * 16.7, s * 6.1), up, top, INK.paper, [door(s * 15, 1.6, up)]);
    k.paint(Math.min(s * 14, s * 8), -28.6, Math.max(s * 14, s * 8), -25, INK.teal, 1, up);
    k.paint(Math.min(s * 14, s * 8), -35, Math.max(s * 14, s * 8), -31.5, INK.darkRed, 1, up);
  }

  // Balcony over the porch, with its own stairs down to the terrace.
  k.box([-12, 3.6, -23], [12, up, -20.8], INK.tan);
  k.box([-12, 3.55, -20.85], [12, up + 0.02, -20.75], INK.red, TRIM);
  k.rail('x', -20.86, -12, 12, up, INK.navy);
  k.rail('z', -11.94, -23, -20.86, up, INK.navy);
  k.stair([18.5, 0, -21.95], W, 6.5, up, 1.7, INK.tan, INK.red, ['l', 'r']);
  for (const x of [-11.6, -6.5, -2.2, 2.2, 6.5, 11.6]) k.post(x, -21.1, 0, 3.6, 0.4, INK.red);
  k.sign('HOTEL CONTENT', [0, top + 1.45, -23.1], S, 1.3, INK.red);
  for (const x of [-9, -3, 3, 9]) k.box([x - 0.08, top + 0.7, -23.3], [x + 0.08, top + 1.6, -23.14], INK.charcoal, TRIM);
  k.sign('YOU ARE HAVING A LOVELY TIME', [0, 3.3, -22.96], S, 0.3, INK.navy);
  for (const [x, art] of [[-6.6, 3], [-3.4, 0], [3.4, 8], [6.6, 5]] as const) k.poster(x, 1.7, -22.97, S, art, 1.15);

  // Lobby: the reception desk is part of the building.
  k.box([2.6, 0, -31.8], [3.2, 1.05, -28.6], INK.darkRed);
  k.box([2.5, 1.05, -31.9], [3.3, 1.13, -28.5], INK.mustard);
  k.box([5.7, 1.3, -31.6], [5.88, 2.7, -28.8], INK.darkBrown, TRIM);
  for (let i = 0; i < 12; i++) k.box([5.62, 1.45 + Math.floor(i / 6) * 0.6, -31.4 + (i % 6) * 0.43], [5.7, 1.7 + Math.floor(i / 6) * 0.6, -31.3 + (i % 6) * 0.43], INK.mustard, TRIM);
  k.poster(-5.88, 1.8, -31, E, 1);
  k.prop('stool', 4.3, -30.2, W);
  k.prop('telephone', 2.9, -29.2, E, 1.13);
  k.prop('potted_plant', -5.5, -23.8);
  k.prop('potted_plant', 5.5, -23.8);
  k.prop('sofa', -5.4, -29.6, E);
  k.maybe('suitcase', -4.6, -31.7, 0.4);
  k.maybe('trunk', 5.4, -25, W);
  k.prop('bust', 5.5, -36.2, S);

  // Dining room: one sitting, one soup.
  for (const [x, z] of [[-14.5, -29.8], [-10, -29.6], [-9.6, -25], [-13.6, -24.8]] as const) k.prop('table', x, z);
  k.prop('chair', -14.5, -28.8, N);
  k.prop('chair', -9, -29.6, W);
  k.prop('chair', -9.6, -26, S);
  k.prop('chair', -12.6, -24.8, W);
  k.prop('teapot', -14.5, -29.8, 0.6, 0.78);
  k.prop('teapot', -9.6, -25, 2, 0.78);
  k.prop('potted_plant', -16.3, -23.8);
  k.poster(-16.68, 1.8, -30, E, 9);
  // Kitchen.
  k.box([-13.2, 0, -33.4], [-9.4, 0.95, -32.7], INK.steel);
  k.box([-13.3, 0.95, -33.5], [-9.3, 1.03, -32.6], INK.cream);
  k.box([-12.8, 0, -36.7], [-10.8, 1, -35.9], INK.charcoal);
  k.box([-12.5, 1, -36.7], [-11.1, 2.9, -36.1], INK.steel);
  k.prop('teapot', -12.4, -33.05, 1, 1.03);
  k.prop('milk_churn', -16.3, -32.6);
  k.maybe('milk_churn', -15.8, -32.6);
  k.prop('sack', -8.6, -36.3, S);
  k.prop('barrel', -16.2, -36.2);

  // Games room.
  k.box([9.2, 0.35, -28.4], [12, 0.85, -26.8], INK.darkBrown);
  k.box([9.35, 0.85, -28.25], [11.85, 0.88, -26.95], INK.green, TRIM);
  for (const x of [9.4, 11.6]) for (const z of [-28.2, -27.2]) k.box([x, 0, z], [x + 0.2, 0.35, z + 0.2], INK.darkBrown);
  k.prop('armchair', 6.8, -23.95, 2.6);
  k.prop('television', 8.6, -30.5, S);
  k.prop('floor_lamp', 16.3, -23.7);
  k.prop('radio', 10.6, -27.6, 0.4, 0.85);
  k.prop('cafe_table', 14.6, -24.4);
  k.prop('stool', 13.7, -24.4);
  k.prop('bookshelf', 11.2, -30.65, S);
  k.poster(16.68, 1.8, -30, W, 4);
  // Bureau of Enjoyment: complaints are filed under fiction.
  k.prop('desk', 9.4, -33.6, S);
  k.prop('chair', 9.4, -34.5, S);
  k.prop('typewriter', 9.2, -33.6, N, 0.8);
  k.prop('desk_lamp', 9.9, -33.6, N, 0.8);
  k.prop('filing_cabinet', 7, -36.3, S);
  k.maybe('filing_cabinet', 7.6, -36.3, S);
  k.prop('safe', 12, -36.25, S);
  k.prop('globe', 16.2, -32);

  // Upstairs.
  const wing = (s: 1 | -1, color: string) => {
    const wall = s > 0 ? W : E;
    k.bed(s * 11, up, -35.65, S, color);
    k.bed(s * 11.5, up, -28.85, S, color);
    k.prop('stool', s * 10, -36.4, S, up);
    k.prop('trunk', s * 16.3, -36, wall, up);
    k.prop('desk', s * 9.5, -30.55, N, up);
    k.prop('desk_lamp', s * 9.1, -30.55, N, up + 0.8);
    k.prop('armchair', s * 16.1, -26.6, wall, up);
    k.prop('floor_lamp', s * 16.3, -23.8, 0, up);
    k.pendant(s * 11, up + 2.6, -27, top, 9, 10);
    k.pendant(s * 11, up + 2.6, -33.4, top, 8, 9);
    k.poster(s * 6.12, up + 1.7, -29, s > 0 ? E : W, s > 0 ? 7 : 6);
  };
  wing(-1, INK.red);
  wing(1, INK.orange);
  // Sun lounge.
  k.prop('sofa', -4, -29.6, E, up);
  k.maybe('sofa', 4, -29.6, W, up);
  k.prop('table', 0, -29.6, 0, up);
  k.prop('teapot', 0.2, -29.6, 1, up + 0.78);
  k.prop('potted_plant', -5.5, -23.8, 0, up);
  k.prop('bust', -5.5, -30.8, E, up);
  // Balcony.
  k.prop('cafe_table', -4.5, -21.6, 0, up);
  k.prop('chair', -5.4, -21.6, E, up);
  k.prop('potted_plant', 6, -21.4, 0, up);
  k.maybe('loudspeaker', -11.4, -21.4, S, up);

  k.pendant(0, 2.8, -28.5, 3.6, 10, 11);
  k.pendant(-11.5, 2.8, -27.4, 3.6, 10, 11);
  k.pendant(-11.5, 2.8, -34.4, 3.6, 8, 8);
  k.pendant(11, 2.8, -27.4, 3.6, 10, 11);
  k.pendant(11, 2.8, -34, 3.6, 8, 8);
  k.pendant(0, up + 2.6, -28.5, top, 10, 11);

  // Service alley behind.
  k.prop('crate', -9.4, -38.6, 0.1);
  k.prop('trash_can', -16.6, -37.4, N);
  k.prop('hand_cart', 1, -38.9, E);
}

interface Chalet {
  name: string;
  roof: string;
  /** Against the north wall, in the corner by the door, against the south wall, in the last corner. */
  props: [PropId, PropId, PropId, PropId];
}

const CHALETS: Chalet[] = [
  { name: 'JOY', roof: INK.red, props: ['bookshelf', 'armchair', 'table', 'floor_lamp'] },
  { name: 'GLEE', roof: INK.teal, props: ['television', 'potted_plant', 'desk', 'chair'] },
  { name: 'MIRTH', roof: INK.navy, props: ['filing_cabinet', 'floor_lamp', 'sofa', 'armchair'] },
  { name: 'BLISS', roof: INK.orange, props: ['bookshelf', 'chair', 'trunk', 'potted_plant'] },
  { name: 'CHEER', roof: INK.orange, props: ['trunk', 'armchair', 'desk', 'globe'] },
  { name: 'DELIGHT', roof: INK.navy, props: ['gramophone', 'floor_lamp', 'table', 'chair'] },
  { name: 'WHIMSY', roof: INK.teal, props: ['television', 'armchair', 'trunk', 'vase'] },
  { name: 'GRINS', roof: INK.red, props: ['bookshelf', 'potted_plant', 'sofa', 'stool'] },
];

/** Two columns of four, facing each other across a lane. x -45.5 to -23.5, z -36.8 to -4. */
export function chalets(k: ResortKit): void {
  k.paint(-37.5, -39.5, -31.5, -2, INK.tan, 1);
  CHALETS.forEach((c, i) => {
    const s = i < 4 ? 1 : -1; // which way the front faces along x
    const cx = s > 0 ? -41.5 : -27.5, cz = -33.6 + (i % 4) * 8.8;
    const x = (u: number) => cx + s * u, front = s > 0 ? E : W, back = s > 0 ? W : E;
    const wide = [door(cz)], rear = [door(cz + 1.4)];
    k.room(cx - 4, cz - 3.2, cx + 4, cz + 3.2, 0, 3, i % 2 ? INK.cream : INK.mustard, INK.paper, c.roof, {
      e: s > 0 ? wide : rear, w: s > 0 ? rear : wide, n: [window(x(2.4), 1.4)], s: [window(x(2.4), 1.4), window(x(-1.8), 1.4)],
    });
    k.paint(cx - 3.7, cz - 2.9, cx + 3.7, cz + 2.9, INK.brown, 1);
    k.paint(cx - 1.4, cz - 1.2, cx + 1.4, cz + 1.2, c.roof, 2);
    k.box([cx - 4, 3, cz - 3.2], [cx + 4, 3.15, cz + 3.2], INK.tan);
    k.gable('x', cx - 4.4, cz - 3.6, cx + 4.4, cz + 3.6, 3.15, 1.7, c.roof);
    k.sign(c.name, [x(4), 2.8, cz], front, 0.3, c.roof);
    k.bed(x(-2.7), 0, cz - 2.35, back, c.roof);
    k.pendant(cx, 2.4, cz, 3, 8, 8);
    if (i % 2) k.poster(x(-3.68), 1.8, cz - 0.9, front, i + 2, 0.9);

    const [a, b, d, e] = c.props;
    // Nothing deeper than the armchair, so 0.45 off the wall clears everything.
    k.prop(a, x(0.6), cz - 2.45, S);
    k.prop(b, x(3.1), cz - 2.4, b === 'armchair' || b === 'chair' ? S : 0);
    k.prop(d, x(0.2), cz + (d === 'table' ? 2.25 : 2.42), N);
    k.maybe(e, x(3.1), cz + 2.4, N);

    // Identical gardens, for individuality.
    k.flowers(Math.min(x(4.3), x(4.9)), cz - 3, Math.max(x(4.3), x(4.9)), cz - 1.2, c.roof);
  });
  for (const [prop, x, z] of [
    ['garden_gnome', -37.1, -32], ['garden_gnome', -31.9, -23.2], ['mailbox', -37, -14.2], ['trash_can', -32, -14.2],
    ['bench', -34.5, -38.9], ['shrub', -38.6, -29.2], ['beehive', -46.8, -20.4], ['wheelbarrow', -46.8, -11.6],
  ] as const) k.prop(prop, x, z);
  for (const [prop, x, z] of [
    ['shrub', -38.6, -11.6], ['garden_gnome', -31.9, -5.6],
  ] as const) k.maybe(prop, x, z);
}
