/**
 * Contentment Square. North is -Z.
 *
 *   depot      | Ministry (two floors) | tea garden
 *   café       |                       | cinema
 *   lane       |        square         |
 *   furniture  |                       | market lane, post office
 *   allotment  |  leisure garden, tram | tram stop
 *
 * An alley runs behind the buildings all the way round.
 */
import { INK } from '../palette.ts';
import type { MapDef, Spawn, Vec3 } from '../types.ts';
import { door, FACE, TownKit, TRIM, window } from './town_kit.ts';

const { N, E, S, W } = FACE;
const EDGE = 28;
const k = new TownKit();

function ground(): void {
  k.box([-30, -1, -30], [30, 0, 30], INK.grey);
  // The square is printed with sun rays. They all point at the chair.
  k.pieces.push({ shape: 'cylinder', size: [27, 0.012, 27], pos: [0, 0.006, 0], color: INK.paper, seg: 40, ...TRIM });
  for (let i = 0; i < 8; i++) {
    k.pieces.push({ shape: 'box', size: [26.2, 0.012, 1.7], pos: [0, 0.018, 0], rot: [0, (i * Math.PI) / 8, 0], color: INK.mustard, ...TRIM });
  }
  k.paint(-13.4, 14.2, 13.4, 23, INK.olive);
  k.paint(-28, 14.8, -14.4, 28, INK.olive);
  k.paint(11.4, -28, 28, -11.4, INK.olive);
  k.paint(-28, -28, -12.8, -11.4, INK.tan);
  k.paint(14, 3, 28, 7, INK.tan);
  k.paint(-14, 23.4, 28, 27, INK.steel);
  for (const z of [24.4, 25.9]) k.paint(-14, z, 28, z + 0.12, INK.charcoal, 2);
}

function edgeOfTown(): void {
  const walls = [INK.cream, INK.orange, INK.sky, INK.paper, INK.darkRed, INK.tan, INK.teal, INK.mustard];
  const roofs = [INK.darkRed, INK.navy, INK.darkBrown, INK.charcoal, INK.navy];
  let seed = 0;
  const row = (length: number, place: (a: number) => Vec3, yaw: number) => {
    const n = 8, w = length / n;
    for (let i = 0; i < n; i++, seed++) {
      const wall = walls[(seed * 3) % walls.length]!;
      const trim = wall === INK.cream || wall === INK.paper ? INK.brown : INK.cream;
      k.house(place(-length / 2 + w * (i + 0.5)), yaw, w, 10.6 + ((seed * 5) % 4) * 0.7, wall, trim, roofs[seed % roofs.length]!, seed);
    }
  };
  row(60, (a) => [a, 0, -EDGE], S);
  row(60, (a) => [a, 0, EDGE], N);
  row(56, (a) => [-EDGE, 0, a], E);
  row(56, (a) => [EDGE, 0, a], W);
  for (const [x, z, yaw, art] of [
    [-20, -27.9, S, 2], [3, -27.9, S, 0], [18, -27.9, S, 7], [-27.9, -14, E, 4], [-27.9, 1, E, 3], [-27.9, 20, E, 6],
    [27.9, -16, W, 7], [27.9, 5, W, 5], [27.9, 21, W, 8], [-9, 27.9, N, 9], [10.5, 27.9, N, 0],
  ] as const) k.poster(x, 1.75, z, yaw, art, 1.3);
}

/** The square itself, watched over by the Eternal Chair. */
function square(): void {
  // Two easy steps, then a plinth low enough to jump onto.
  k.pieces.push({ shape: 'cylinder', size: [9, 0.25, 9], pos: [0, 0.125, 0], color: INK.tan, seg: 16 });
  k.pieces.push({ shape: 'cylinder', size: [7.4, 0.5, 7.4], pos: [0, 0.25, 0], color: INK.cream, seg: 16 });
  k.box([-1.7, 0.5, -1.7], [1.7, 1.55, 1.7], INK.charcoal);
  k.box([-1.8, 1.55, -1.8], [1.8, 1.7, 1.8], INK.tan);
  for (const yaw of [N, E, S, W]) {
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    k.sign('THE CHAIR', [s * 1.7, 1.22, c * 1.7], yaw, 0.32, INK.mustard);
    k.sign('IT STANDS SO WE MAY SIT', [s * 1.7, 0.8, c * 1.7], yaw, 0.15, INK.cream);
  }
  for (const x of [-1.15, 1.15]) {
    k.box([x - 0.2, 1.7, 0.95], [x + 0.2, 4.4, 1.35], INK.red);
    k.box([x - 0.2, 1.7, -1.35], [x + 0.2, 8.2, -0.95], INK.red);
  }
  k.box([-1.45, 4.4, -1.4], [1.45, 4.75, 1.45], INK.red);
  for (const y of [5.5, 6.4, 7.3]) k.box([-0.95, y, -1.25], [0.95, y + 0.5, -1.05], INK.red);
  k.pieces.push({ shape: 'sphere', size: [0.9, 0.9, 0.9], pos: [0, 8.5, -1.15], color: INK.mustard, surface: 'glow', solid: false, seg: 10 });

  for (const [x, z] of [[-11.5, -10.5], [11.5, -10.5], [-11.5, 11.5], [11.5, 11.5]] as const) k.hornMast(x, z);
  k.bunting([-11.5, 4.9, -10.5], [11.5, 4.9, -10.5]);
  k.bunting([-11.5, 4.9, 11.5], [11.5, 4.9, 11.5]);
  k.bunting([-11.5, 4.9, -10.5], [-11.5, 4.9, 11.5]);
  k.bunting([11.5, 4.9, -10.5], [11.5, 4.9, 11.5]);
  for (const [x, z] of [[-6.2, -6.2], [6.2, -6.2], [-6.2, 6.2], [6.2, 6.2]] as const) k.streetLamp(x, z);

  // Flower beds, just high enough to crouch behind.
  for (const [x0, z0, x1, z1] of [[-9.6, -1.8, -8.4, 1.8], [8.4, -1.8, 9.6, 1.8], [-1.8, 8.2, 1.8, 9.4]] as const) {
    k.box([x0, 0, z0], [x1, 0.55, z1], INK.brown);
    k.box([x0 + 0.1, 0.55, z0 + 0.1], [x1 - 0.1, 0.85, z1 - 0.1], INK.green);
    const along = x1 - x0 > z1 - z0;
    for (let i = 0; i < 6; i++) {
      const t = -1.4 + i * 0.56;
      k.pieces.push({ shape: 'sphere', size: [0.3, 0.3, 0.3], pos: [(x0 + x1) / 2 + (along ? t : 0.15), 0.95, (z0 + z1) / 2 + (along ? 0.15 : t)], color: i % 2 ? INK.red : INK.cream, seg: 6, ...TRIM });
    }
  }
  // Poster columns break the long views.
  for (const [x, z, art] of [[-7.5, -9.5, 0], [7.5, -9.5, 3], [0, 12, 6]] as const) {
    k.box([x - 0.7, 0, z - 0.7], [x + 0.7, 2.7, z + 0.7], INK.teal);
    k.box([x - 0.85, 2.7, z - 0.85], [x + 0.85, 2.85, z + 0.85], INK.navy);
    k.pieces.push({ shape: 'cone', size: [1.9, 0.9, 1.9], pos: [x, 3.3, z], color: INK.navy, seg: 8 });
    [N, E, S, W].forEach((yaw, i) => k.poster(x + Math.sin(yaw) * 0.72, 1.45, z + Math.cos(yaw) * 0.72, yaw, art + i, 1.1));
  }
  k.stall([8.6, 0, 7.4], W, INK.red, INK.cream);
  k.stall([-8.6, 0, 7.4], E, INK.teal, INK.cream);

  k.prop('turnip', 8.6, 6.6, W, 0.9);
  k.maybe('pumpkin', 8.6, 7.6, W, 0.9);
  k.prop('vase', -8.6, 6.7, E, 0.9);
  k.maybe('gramophone', -8.6, 7.5, E, 0.9);
  k.prop('crate_small', 10.1, 8.3, 0.3);
  k.maybe('sack', 10.1, 6.5, W);

  k.prop('bench', -6.6, 0, E);
  k.prop('bench', 6.6, 0, W);
  k.prop('bench', 0, 7, N);
  k.prop('trash_can', -6.6, 1.6, E);
  k.prop('mailbox', 12.7, 6.2, W);
  k.prop('newspaper_box', -9.1, -9.4, S);
  k.maybe('poster_stand', 4.6, 10.8, N);
  k.prop('potted_plant', -12.9, 1.9);
  k.maybe('loudspeaker', 3.9, 3.9, Math.PI / 4);
  k.prop('bust', -2.6, 0, W, 0.5);
  k.maybe('garden_gnome', 0, 0, S, 1.7);
  for (const x of [-6, 6]) k.prop('bollard', x, -12.6);
}

/** Ministry of Contentment: lobby and offices below, council chamber above. */
function ministry(): void {
  const up = 3.8;
  k.room(-11, -25, 11, -14, 0, 7.4, INK.cream, INK.sky, INK.red, {
    s: [door(0, 2.6, 0, 2.7), window(-7.5), window(7.5), door(0, 2, up, 2.4), window(-7.5, 2, up + 1, up + 2.6), window(7.5, 2, up + 1, up + 2.6)],
    n: [door(-2.5), window(-7.5), window(-6, 2, up + 1, up + 2.6)],
    w: [door(-22, 1.5, up, 2.4), window(-17, 2, up + 1, up + 2.6)],
    e: [door(-17), window(-18.5, 2, up + 1, up + 2.6)],
  });
  k.paint(-10.7, -24.7, 10.7, -14.3, INK.paper, 1);
  k.paint(-1, -24.6, 1, -11.2, INK.red, 2);
  // Upper floor, with a gap over the stairs (x 1.5 to 8 along the north wall).
  k.box([-10.7, 3.6, -22.8], [10.7, up, -14.3], INK.brown);
  k.box([-10.7, 3.6, -24.7], [1.5, up, -22.8], INK.brown);
  k.box([8, 3.6, -24.7], [10.7, up, -22.8], INK.brown);
  k.box([-11, 7.4, -25], [11, 7.6, -14], INK.tan);
  k.box([-11.2, 7.6, -25.2], [11.2, 8, -13.8], INK.red);
  k.stair([1.5, 0, -23.75], E, 6.5, up, 1.9, INK.brown, INK.mustard);
  k.rail('x', -22.76, 1.5, 8, up);
  k.rail('z', 1.46, -24.7, -22.8, up);

  // Ground floor walls.
  k.wall('z', -4, -24.7, -14.3, 0, 3.6, INK.sky, [door(-17.5), door(-23, 1.5)]);
  k.wall('z', 4, -22.7, -14.3, 0, 3.6, INK.sky, [door(-17.5)]);
  // Upper floor wall between the chamber and the minister's office.
  k.wall('z', 4, -22.7, -14.3, up, 7.4, INK.sky, [door(-17.5, 1.6, up)]);

  // Porch and balcony.
  for (const x of [-4.1, 4.1]) k.pieces.push({ shape: 'cylinder', size: [0.5, 3.6, 0.5], pos: [x, 1.8, -11.9], color: INK.red, seg: 10 });
  k.box([-4.6, 3.6, -14], [4.6, up, -11.5], INK.tan);
  k.box([-4.6, up, -11.65], [4.6, up + 0.95, -11.5], INK.red);
  k.box([-4.6, up, -14], [-4.45, up + 0.95, -11.65], INK.red);
  k.box([4.45, up, -14], [4.6, up + 0.95, -11.65], INK.red);
  k.sign('MINISTRY OF CONTENTMENT', [0, up + 0.48, -11.5], S, 0.46, INK.cream);

  // Clock tower.
  k.box([-2.2, 8, -20.5], [2.2, 13, -16.1], INK.cream);
  k.box([-2.4, 13, -20.7], [2.4, 13.35, -15.9], INK.red);
  k.pieces.push({ shape: 'cone', size: [6, 3, 6], pos: [0, 14.85, -18.3], rot: [0, Math.PI / 4, 0], color: INK.navy, seg: 4 });
  k.pieces.push({ shape: 'cylinder', size: [2.8, 0.1, 2.8], pos: [0, 11.3, -16.05], rot: [Math.PI / 2, 0, 0], color: INK.charcoal, seg: 20, ...TRIM });
  k.pieces.push({ shape: 'cylinder', size: [2.5, 0.1, 2.5], pos: [0, 11.3, -16], rot: [Math.PI / 2, 0, 0], color: INK.paper, surface: 'glow', seg: 20, ...TRIM });
  // Five to six: nearly time to stop being happy.
  k.box([-0.06, 10.4, -15.95], [0.06, 11.3, -15.9], INK.charcoal, TRIM);
  k.pieces.push({ shape: 'box', size: [0.08, 1.1, 0.05], pos: [-0.27, 11.78, -15.9], rot: [0, 0, Math.PI / 6], color: INK.red, ...TRIM });
  k.sign('BE HAPPY BY SIX', [0, 9, -16.1], S, 0.42, INK.red);

  // Fire stairs up the west side.
  k.stair([-11.8, 0, -14.6], N, 6.5, up, 1.6, INK.steel, INK.mustard, ['l']);
  k.box([-12.6, 3.6, -23.1], [-11, up, -21.1], INK.steel);
  k.box([-12.6, 0, -23.1], [-12.45, 3.6, -22.95], INK.charcoal);
  k.rail('z', -12.56, -23.1, -21.1, up);
  k.rail('x', -23.06, -12.6, -11, up);

  k.poster(-3.2, 1.6, -13.97, S, 9);
  k.poster(3.2, 1.6, -13.97, S, 3);
  k.poster(10, 1.6, -13.97, S, 1);
  k.poster(-10, 1.6, -13.97, S, 4);
  k.poster(-3.88, 1.7, -20.5, E, 8);
  k.poster(3.88, 1.7, -20.5, W, 5);
  k.poster(-2.5, up + 1.7, -24.68, S, 0, 1.4);
  for (const x of [-7.4, 0, 7.4]) k.pendant(x, 2.95, -18, 3.6, 9, 10);
  k.pendant(-4, 6.4, -19.6, 7.4, 11, 13);
  k.pendant(7.4, 6.4, -18.5, 7.4, 8, 9);

  // Fixed furniture: things to dodge around that can never be anyone.
  for (const [z0, z1] of [[-22.4, -19.4], [-17.7, -15.6]] as const) k.box([-8, 0, z0], [-7.88, 1.45, z1], INK.teal);
  k.box([5.6, 0, -18.7], [8.8, 2.3, -18.3], INK.darkBrown);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
    const x = 5.7 + c * 0.51, y = 0.15 + r * 0.54, color = [INK.red, INK.mustard, INK.teal, INK.cream][(r * 3 + c) % 4]!;
    for (const [z0, z1] of [[-18.72, -18.7], [-18.3, -18.28]] as const) k.box([x, y, z0], [x + 0.45, y + 0.4, z1], color, TRIM);
  }
  k.paint(-9.2, -22, -1.6, -17.2, INK.red, 1, up);
  k.box([-10.7, up, -21.6], [-9.5, up + 0.3, -17.6], INK.mustard);
  k.box([-9.95, up + 0.3, -20], [-9.6, up + 1.4, -19.2], INK.darkBrown);
  for (const z of [-21.8, -16.6]) k.pieces.push({ shape: 'cylinder', size: [0.55, 3.6, 0.55], pos: [-0.6, up + 1.8, z], color: INK.red, seg: 10 });

  // Lobby.
  k.prop('desk', -2.2, -20, S);
  k.prop('typewriter', -2.4, -20, N, 0.8);
  k.prop('potted_plant', -3.2, -15);
  k.maybe('potted_plant', 3.2, -15);
  k.prop('bench', 3.4, -19.6, W);
  k.maybe('ballot_box', 3.4, -21.4, W);
  k.maybe('bust', -3.4, -21.6, E);

  // Bureau of Smiles.
  for (const [x, z] of [[-6.4, -20], [-9.2, -16.8]] as const) {
    k.prop('desk', x, z, S);
    k.prop('chair', x + 0.1, z - 0.85, S);
  }
  k.prop('typewriter', -6.4, -20, N, 0.8);
  k.maybe('telephone', -9.2, -16.8, N, 0.8);
  for (const x of [-10.3, -9.7]) k.prop('filing_cabinet', x, -24.35, S);
  k.maybe('leaflet_stack', -5.1, -15, 0.3);

  // Archive.
  k.prop('bookshelf', 6.6, -20.6, S);
  k.maybe('bookshelf', 7.8, -20.6, S);
  k.prop('filing_cabinet', 10.3, -20.2, W);
  k.prop('book_stack', 8.8, -20.5, 0.5);
  k.maybe('globe', 9.9, -15.1);
  k.maybe('safe', 9.6, -24.2, S);

  // Council chamber.
  k.box([-8.6, up + 0.72, -20.6], [-2.6, up + 0.82, -18.6], INK.darkBrown);
  for (const x of [-8, -3.2]) k.box([x - 0.3, up, -20.2], [x + 0.3, up + 0.72, -19], INK.brown);
  for (const x of [-7, -4.2]) {
    k.prop('chair', x, -21.1, S, up);
    k.prop('chair', x, -18.1, N, up);
  }
  k.prop('globe', -5.6, -19.6, 0.4, up + 0.82);
  k.maybe('teapot', -4, -19.8, 1, up + 0.82);
  k.prop('loudspeaker', -10.2, -14.9, E, up);
  k.maybe('television', -10.2, -24.1, E, up);

  // Minister's office.
  k.prop('desk', 7.6, -17.6, W, up);
  k.prop('telephone', 7.6, -17.2, W, up + 0.8);
  k.prop('armchair', 8.9, -17.6, W, up);
  k.prop('sofa', 7.5, -15, N, up);
  k.maybe('floor_lamp', 10.2, -14.9, 0, up);
  k.maybe('gramophone', 10.2, -21.8, W, up);

  // Balcony.
  k.prop('loudspeaker', -3.8, -12.3, S, up);
}

/** Tea is compulsory. So is enjoying it. The roof terrace is reached from the lane. */
function cafe(): void {
  k.room(-25, -11, -14, -1, 0, 3.6, INK.teal, INK.cream, INK.mustard, {
    e: [door(-6, 1.8), window(-9, 2.2), window(-3, 2.2)],
    w: [door(-9.6, 1.5)],
    n: [window(-17.5)],
    s: [door(-23, 1.5)],
  });
  k.box([-25, 3.6, -11], [-14, 3.8, -1], INK.tan);
  for (const [x0, z0, x1, z1] of [[-25, -11, -14, -10.7], [-25, -10.7, -24.7, -1], [-14.3, -10.7, -14, -1], [-21, -1.3, -14.3, -1]] as const) {
    k.box([x0, 3.8, z0], [x1, 4.4, z1], INK.teal);
  }
  k.sign('COMPULSORY CAFE', [-14, 3.85, -6], E, 0.6, INK.mustard);
  k.awning([-14, 3.2, -9], E, 2.8, 1.5, INK.mustard, INK.cream);
  k.awning([-14, 3.2, -3], E, 2.8, 1.5, INK.mustard, INK.cream);
  k.paint(-21.5, -10.7, -14.3, -1.3, INK.brown);
  k.paint(-24.7, -10.7, -21.7, -1.3, INK.grey, 2);
  // Kitchen wall with a serving hatch, and the counter in front of it.
  k.wall('z', -21.6, -10.7, -1.3, 0, 3.6, INK.cream, [door(-2.5), { c: -7.6, w: 2.4, y0: 1.05, y1: 2.3 }]);
  k.box([-19.6, 0, -10.7], [-18.9, 1.05, -5.6], INK.darkBrown);
  k.box([-19.7, 1.05, -10.7], [-18.8, 1.12, -5.5], INK.mustard);
  k.box([-24.7, 0, -7.5], [-24, 0.95, -4.5], INK.steel);
  for (const z of [-7, -5.2]) k.pieces.push({ shape: 'cylinder', size: [0.45, 0.35, 0.45], pos: [-24.35, 1.12, z], color: INK.red, seg: 8 });

  k.prop('teapot', -19.2, -9.8, E, 1.12);
  k.prop('radio', -19.25, -6.3, E, 1.12);
  for (const [x, z] of [[-16.2, -8.8], [-16.2, -3.1], [-19.2, -3.1]] as const) {
    k.prop('cafe_table', x, z);
    k.prop('chair', x, z + 0.75, N);
  }
  k.maybe('teapot', -16.2, -8.8, 0.6, 0.78);
  k.prop('stool', -18.3, -8.4);
  k.prop('milk_churn', -22.2, -10.2);

  // Tables outside, and up on the terrace.
  for (const [x, z] of [[-12.6, -9], [-12.6, -3]] as const) {
    k.prop('cafe_table', x, z);
    k.prop('chair', x, z + 0.75, N);
  }
  k.prop('cafe_table', -17, -8, 0, 3.8);
  k.maybe('chair', -17, -8.75, S, 3.8);
  k.prop('potted_plant', -24, -10, 0, 3.8);
  k.prop('shrub', -23.9, -5.6, 0, 3.8);
  k.pendant(-17, 2.95, -6, 3.6);
  k.pendant(-23.2, 2.95, -6, 3.6, 6, 7);

  // The lane: stairs to a footbridge joining the two roofs.
  k.stair([-14.6, 0, -0.2], W, 6.4, 3.8, 1.6, INK.brown, INK.mustard, ['l']);
  k.box([-24.6, 3.6, -1], [-21, 3.8, 3], INK.brown);
  k.rail('z', -24.56, -1, 3, 3.8);
  k.rail('z', -21.04, 0.6, 3, 3.8);
  k.prop('trash_can', -17, 2.5, N);
}

/** Every seat here has been approved. Some have been watched. */
function furnitureShop(): void {
  k.room(-25, 3, -14, 13, 0, 3.6, INK.mustard, INK.paper, INK.darkRed, {
    e: [door(8, 2), window(5, 2.4, 0.5, 2.6), window(11, 2.4, 0.5, 2.6)],
    w: [door(5, 1.5)],
    n: [door(-17.5, 1.5)],
  });
  k.box([-25, 3.6, 3], [-14, 3.8, 13], INK.tan);
  for (const [x0, z0, x1, z1] of [[-25, 3.3, -24.7, 13], [-14.3, 3.3, -14, 13], [-21, 3, -14, 3.3], [-21.1, 12.7, -14.3, 13]] as const) {
    k.box([x0, 3.8, z0], [x1, 4.4, z1], INK.mustard);
  }
  k.sign('APPROVED SEATING', [-14, 3.85, 8], E, 0.56, INK.darkRed);
  k.awning([-14, 3.25, 5], E, 2.9, 1.3, INK.darkRed, INK.cream);
  k.awning([-14, 3.25, 11], E, 2.9, 1.3, INK.darkRed, INK.cream);
  k.paint(-24.7, 3.3, -14.3, 12.7, INK.tan);
  k.paint(-19.6, 5.6, -15.6, 10.6, INK.darkRed, 2);
  // Store room behind the showroom.
  k.wall('z', -20.6, 3.3, 12.7, 0, 3.6, INK.paper, [door(4.6), door(11.2)]);
  // Display platforms.
  k.box([-16.6, 0, 3.7], [-14.4, 0.3, 6.3], INK.red);
  k.box([-16.6, 0, 9.7], [-14.4, 0.3, 12.3], INK.red);

  k.prop('armchair', -15.5, 5.3, E, 0.3);
  k.maybe('floor_lamp', -15.1, 4.2, 0, 0.3);
  k.prop('bathtub', -15.5, 11.2, 0.3, 0.3);
  k.prop('sofa', -17.6, 9.9, N);
  k.maybe('armchair', -18.9, 6.2, S);
  k.prop('table', -17.6, 8);
  k.prop('vase', -17.6, 8, 0, 0.78);
  k.prop('television', -19.9, 9.8, E);
  k.maybe('stool', -17.7, 12.2);

  k.prop('trunk', -21.3, 7, E);
  k.maybe('bookshelf', -23.5, 12.4, N);
  k.prop('crate', -24, 8.2);
  k.maybe('hand_cart', -22.8, 10, 0.2);
  k.pendant(-17.6, 2.95, 8, 3.6, 10, 10);
  k.pendant(-22.7, 2.95, 8, 3.6, 6, 7);

  // Roof, with a second way down.
  k.stair([-14.6, 0, 13.8], W, 6.5, 3.8, 1.6, INK.steel, INK.mustard, ['r']);
  k.box([-24.6, 3.6, 13], [-21.1, 3.8, 14.6], INK.steel);
  k.rail('x', 14.56, -24.6, -21.1, 3.8);
  k.rail('z', -24.56, 13, 14.6, 3.8);
  // A chimney and a skylight to hide behind.
  k.box([-18, 3.8, 5], [-16.8, 5.4, 6.2], INK.darkRed);
  k.box([-20.4, 3.8, 8.4], [-17.6, 4.5, 10.4], INK.steel);
  k.box([-20.2, 4.5, 8.6], [-17.8, 4.56, 10.2], INK.sky, { ...TRIM, surface: 'glass' });
  k.prop('armchair', -22.6, 6.2, S, 3.8);
  k.maybe('barrel', -24, 11.8, 0, 3.8);
}

/** Now showing: a chair, for ninety minutes. */
function cinema(): void {
  k.room(14, -11, 25, 3, 0, 5.8, INK.navy, INK.darkRed, INK.mustard, {
    w: [door(-6.5, 1.8, 0, 2.6), door(-1.5, 1.8, 0, 2.6)],
    n: [door(23.7, 1.5)],
    e: [door(1.9, 1.5)],
    s: [door(16, 1.5)],
  });
  k.box([14, 5.8, -11], [25, 6, 3], INK.charcoal);
  k.box([13.9, 6, -11.1], [14.3, 6.7, 3.1], INK.mustard);
  k.paint(14.3, -10.7, 24.7, 2.7, INK.brown);
  // Marquee.
  k.box([12.5, 3.1, -8.2], [14, 4.1, 0.2], INK.red);
  k.sign('THE ONLY CINEMA', [12.5, 3.6, -4], W, 0.58, INK.cream, 'glow');
  for (let i = 0; i < 11; i++) {
    k.pieces.push({ shape: 'sphere', size: [0.18, 0.18, 0.18], pos: [12.5, 3.1, -8 + i * 0.8], color: INK.mustard, surface: 'glow', seg: 6, ...TRIM });
  }
  // A watchful eye above it.
  k.pieces.push({ shape: 'sphere', size: [0.3, 1.1, 2.4], pos: [13.95, 5, -4], color: INK.cream, seg: 12, ...TRIM });
  k.pieces.push({ shape: 'sphere', size: [0.3, 0.8, 0.8], pos: [13.85, 5, -4], color: INK.red, seg: 12, ...TRIM });
  k.poster(13.97, 1.6, -4, W, 4, 1.4);
  k.poster(13.97, 1.6, -9.3, W, 0, 1.4);
  k.poster(13.97, 1.6, 1.4, W, 8, 1.4);

  // Foyer, then doors onto the two side aisles.
  k.wall('z', 17.7, -10.7, 2.7, 0, 5.8, INK.darkRed, [door(-9.85, 1.5), door(1.85, 1.5)]);
  k.box([16.7, 0, -6], [17.3, 1.05, -2], INK.mustard);
  k.prop('television', 17.1, -8, W);
  k.maybe('potted_plant', 14.8, -10.2);
  k.prop('bench', 14.8, 0.8, E);
  k.maybe('radio', 17, -3, W, 1.05);
  k.pendant(15.9, 3.7, -4, 5.8, 10, 10);

  // Stepped rows facing the screen.
  k.box([17.8, 0, -8.9], [19.7, 0.7, 0.9], INK.brown);
  k.box([19.7, 0, -8.9], [21.4, 0.35, 0.9], INK.brown);
  for (const [x, y] of [[18.9, 0.7], [20.6, 0.35], [22, 0]] as const) {
    [-7.4, -5.8, -2.2, -0.6].forEach((z, i) => {
      if ((i + Math.round(x)) % 3 === 0) k.maybe('chair', x, z, E, y);
      else k.prop('chair', x, z, E, y);
    });
  }
  // Stage and screen.
  k.box([23.6, 0, -8.4], [24.7, 0.4, 0.4], INK.darkBrown);
  k.box([24.55, 1.1, -7.8], [24.68, 4.9, -0.2], INK.paper, { surface: 'glow' });
  k.sign('NOW SITTING', [24.55, 3.9, -4], W, 0.7, INK.charcoal);
  k.sign('CHAIR II', [24.55, 2.8, -4], W, 0.95, INK.red);
  k.sign('THE RECLINING', [24.55, 1.75, -4], W, 0.45, INK.charcoal);
  k.box([24.4, 0.4, -8.4], [24.7, 5.2, -7.8], INK.red);
  k.box([24.4, 0.4, -0.2], [24.7, 5.2, 0.4], INK.red);
  k.prop('loudspeaker', 24.1, -0.7, W, 0.4);
  k.maybe('fire_extinguisher', 18.1, 1.2);
  k.lamp([23, 3.4, -4], 9, 10, '#fff0cf');
}

/** Your letters matter to us. We have read them all. */
function postOffice(): void {
  k.room(14, 7, 25, 17, 0, 4.4, INK.red, INK.cream, INK.navy, {
    w: [door(12, 1.8), window(9, 2), window(15, 2)],
    n: [door(22.8, 1.5)],
    e: [door(15.4, 1.5)],
    s: [window(17)],
  });
  k.box([14, 4.4, 7], [25, 4.6, 17], INK.tan);
  k.gable('z', 13.6, 6.7, 25.4, 17.3, 4.6, 2.4, INK.navy);
  k.sign('POST OFFICE', [14, 3.85, 12], W, 0.62, INK.cream);
  k.sign('WE READ IT FIRST', [14, 3.1, 12], W, 0.34, INK.mustard);
  k.paint(14.3, 7.3, 24.7, 16.7, INK.tan);
  // Counter, then the sorting room.
  k.box([18.2, 0, 9.2], [18.9, 1.05, 16.7], INK.brown);
  k.box([18.1, 1.05, 9.1], [19, 1.12, 16.7], INK.mustard);
  k.wall('z', 21, 7.3, 16.7, 0, 4.4, INK.cream, [door(8.3, 1.5), { c: 13.5, w: 2.4, y0: 1.05, y1: 2.3 }]);
  // Pigeonholes along the south wall.
  k.box([21.4, 0, 16.2], [24, 2.2, 16.7], INK.darkBrown);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 5; c++) k.box([21.5 + c * 0.5, 0.25 + r * 0.65, 16.17], [21.9 + c * 0.5, 0.75 + r * 0.65, 16.2], (r + c) % 3 ? INK.paper : INK.red, TRIM);
  }

  k.prop('mailbox', 14.8, 7.9, E);
  k.prop('telephone', 18.5, 10.4, W, 1.12);
  k.maybe('ballot_box', 18.5, 12.2, W, 1.12);
  k.prop('typewriter', 18.5, 14.2, W, 1.12);
  k.maybe('stool', 19.7, 12.2);
  k.prop('bench', 16.4, 16.2, N);
  k.prop('sack', 21.7, 10.2, E);
  k.maybe('sack', 21.7, 10.9, E);
  k.prop('hand_cart', 24, 10.4, 0.2);
  k.prop('crate', 24, 12.8);
  k.maybe('suitcase', 24, 12.8, 0.3, 1);
  k.pendant(16.5, 3.4, 12, 4.4, 9, 10);
  k.pendant(22.9, 3.4, 12, 4.4, 8, 8);
  k.poster(16.6, 1.7, 7.32, S, 1);

  // Market lane, between here and the cinema.
  k.stall([19.2, 0, 6], N, INK.orange, INK.cream);
  k.prop('pumpkin', 18.5, 6, N, 0.9);
  k.maybe('turnip', 19.3, 6, N, 0.9);
  k.maybe('wheelbarrow', 25.8, 6.2, 0.2);
  k.poster(20, 1.7, 3.03, S, 6);
}

function depot(): void {
  // An open shed.
  k.box([-25.5, 0, -25.5], [-19, 2.8, -25.2], INK.orange);
  k.box([-25.5, 0, -25.2], [-25.2, 2.8, -21], INK.orange);
  k.box([-19.3, 0, -25.2], [-19, 2.8, -21], INK.orange);
  k.box([-25.8, 2.8, -25.8], [-18.7, 3, -20.6], INK.darkBrown);
  k.box([-22.3, 0, -21.3], [-22.1, 2.8, -21.1], INK.darkBrown);
  k.box([-25.2, 0.85, -25.2], [-19.3, 0.93, -24.5], INK.tan);
  for (const x of [-25.1, -22.3, -19.5]) k.box([x, 0, -24.7], [x + 0.1, 0.85, -24.6], INK.brown);
  // The announcement van.
  k.box([-17.9, 0.4, -20.4], [-15.9, 2.3, -17], INK.navy);
  k.box([-17.9, 0.4, -17], [-15.9, 1.3, -15.7], INK.navy);
  k.box([-17.8, 1.3, -17], [-16, 1.9, -16.7], INK.sky, { surface: 'glass' });
  for (const x of [-17.9, -16.2]) for (const z of [-19.6, -16.4]) {
    k.pieces.push({ shape: 'cylinder', size: [0.8, 0.3, 0.8], pos: [x + 0.15, 0.4, z], rot: [0, 0, Math.PI / 2], color: INK.black, seg: 10 });
  }
  k.sign('SMILE', [-15.9, 1.4, -18.7], E, 0.7, INK.mustard);
  k.sign('SMILE', [-17.9, 1.4, -18.7], W, 0.7, INK.mustard);
  // Fence towards the square, with a wide gate.
  k.box([-14.2, 0, -13.2], [-12.7, 2, -13], INK.brown);

  // A pile of fixed crates to climb.
  k.box([-27.6, 0, -19.6], [-26.2, 1.1, -18.2], INK.brown);
  k.box([-27.6, 1.1, -19.4], [-26.6, 2.1, -18.4], INK.tan);

  k.prop('toolbox', -24.4, -24.85, S, 0.93);
  k.prop('tyre', -20.2, -22.4);
  k.prop('oil_drum', -24.6, -21.8);
  k.maybe('ink_drum', -23.6, -23.6);
  k.prop('crate', -27.2, -23.4, 0.1);
  k.maybe('barrel', -27.3, -21.6);
  k.maybe('tyre', -18.6, -17.4);
  k.prop('traffic_cone', -18.8, -15.2);
  k.maybe('crate', -22.6, -12, 0);
}

function teaGarden(): void {
  // Hedges with gaps at the corners and in the middle.
  k.hedge(13.4, -14.2, 17.6, -13.4);
  k.hedge(20.4, -14.2, 25.4, -13.4);
  k.hedge(13.4, -20.4, 14.2, -16);
  k.hedge(24.8, -21.6, 25.6, -16.4);
  k.hedge(15.6, -25.6, 21.4, -24.8);
  // Pergola.
  for (const x of [17.2, 22]) for (const z of [-21.6, -17]) k.box([x - 0.12, 0, z - 0.12], [x + 0.12, 2.8, z + 0.12], INK.brown);
  for (const z of [-21.6, -17]) k.box([16.6, 2.8, z - 0.1], [22.6, 3, z + 0.1], INK.brown);
  for (let i = 0; i < 6; i++) k.box([16.9 + i, 3, -22.2], [17.05 + i, 3.15, -16.4], INK.tan);
  k.paint(17, -21.8, 22.2, -16.8, INK.paper, 2);
  k.tree(26, -25.6, 3.2, INK.green);
  k.tree(13, -23.8, 3, INK.olive);

  k.prop('table', 19.6, -19.3);
  k.prop('teapot', 19.6, -19.3, 0.5, 0.78);
  k.prop('chair', 18.6, -19.3, E);
  k.prop('garden_gnome', 16.4, -15.6, S);
  k.prop('shrub', 24, -15.4);
  k.maybe('shrub', 15.3, -21.4);
  k.prop('beehive', 26.8, -20, W);
  k.maybe('beehive', 26.8, -18.6, W);
}

/** Leisure is mandatory between the hedges. */
function leisureGarden(): void {
  k.hedge(-13, 14.4, -8.4, 15.2);
  k.hedge(-5.6, 14.4, -1.6, 15.2);
  k.hedge(1.6, 14.4, 5.6, 15.2);
  k.hedge(8.4, 14.4, 13, 15.2);
  k.hedge(-13, 22, -7.4, 22.8);
  k.hedge(7.4, 22, 13, 22.8);
  k.hedge(-8.2, 17.2, -7.4, 20.2);
  k.hedge(7.4, 17.2, 8.2, 20.2);
  k.tree(-10.8, 18.8, 3, INK.green);
  k.tree(10.8, 18.8, 3.2, INK.olive);
  // Bandstand.
  k.pieces.push({ shape: 'cylinder', size: [6.6, 0.35, 6.6], pos: [0, 0.175, 19], color: INK.tan, seg: 8 });
  k.pieces.push({ shape: 'cylinder', size: [5.6, 0.7, 5.6], pos: [0, 0.35, 19], color: INK.red, seg: 8 });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    k.pieces.push({ shape: 'cylinder', size: [0.16, 2.5, 0.16], pos: [Math.sin(a) * 2.45, 1.95, 19 + Math.cos(a) * 2.45], color: INK.cream, seg: 6 });
  }
  k.pieces.push({ shape: 'cylinder', size: [6, 0.25, 6], pos: [0, 3.3, 19], color: INK.cream, seg: 8 });
  k.pieces.push({ shape: 'cone', size: [6.2, 1.6, 6.2], pos: [0, 4.2, 19], color: INK.teal, seg: 8 });

  k.prop('gramophone', 0, 19.9, N, 0.7);
  k.prop('stool', -1.2, 19.4, 0, 0.7);
  k.prop('bench', -5.4, 19, E);
  k.maybe('shrub', -12.2, 16.2);
  k.prop('shrub', 12.2, 16.2);
  k.prop('garden_gnome', -9, 21.3, E);
  k.maybe('wheelbarrow', 12, 20.6, 0.5);
}

/** The inspectors arrive by tram. It has never left. */
function tram(): void {
  const [x0, x1, z0, z1, f] = [-6.4, 6.4, 24, 26.4, 0.35];
  k.box([x0, 0.1, z0], [x1, f, z1], INK.charcoal);
  const doors = [door(-3.4, 1.5, f, 2.35), door(3.4, 1.5, f, 2.35)];
  const panes = [window(-5.4, 1.2, 1.35, 2.5), window(-1.3, 1.6, 1.35, 2.5), window(1.3, 1.6, 1.35, 2.5), window(5.4, 1.2, 1.35, 2.5)];
  for (const z of [z0 + 0.06, z1 - 0.06]) {
    k.wall('x', z, x0, x1, f, 1.35, INK.red, doors, 0.12);
    k.wall('x', z, x0, x1, 1.35, 2.9, INK.cream, [...doors, ...panes], 0.12);
  }
  for (const x of [x0 + 0.06, x1 - 0.06]) {
    k.wall('z', x, z0 + 0.12, z1 - 0.12, f, 1.35, INK.red, [], 0.12);
    k.wall('z', x, z0 + 0.12, z1 - 0.12, 1.35, 2.9, INK.cream, [window((z0 + z1) / 2, 1.5, 1.35, 2.5)], 0.12);
  }
  k.box([x0 - 0.15, 2.9, z0 - 0.1], [x1 + 0.15, 3.08, z1 + 0.1], INK.charcoal);
  k.box([-3, 3.08, 24.6], [3, 3.5, 25.8], INK.red);
  k.sign('CONTENTMENT VIA CONTENTMENT', [0, 3.29, 24.6], N, 0.24, INK.cream);
  k.sign('CONTENTMENT VIA CONTENTMENT', [0, 3.29, 25.8], S, 0.24, INK.cream);
  k.pieces.push({ shape: 'box', size: [0.08, 0.08, 2.4], pos: [0, 4.3, 25.2], rot: [0.75, 0, 0], color: INK.charcoal, solid: false });
  k.lamp([0, 2.6, 25.2], 7, 8);
  // Buffers at the end of the line.
  for (const z of [24.46, 25.96]) k.box([-13.8, 0, z - 0.3], [-13.3, 0.9, z + 0.3], INK.red);

  k.prop('suitcase', -6, 26, E, f);

  // Tram stop.
  k.box([16, 0, 22.4], [21, 2.6, 22.6], INK.teal);
  k.box([16, 0, 20.8], [16.2, 2.6, 22.4], INK.teal);
  k.box([20.8, 0, 20.8], [21, 2.6, 22.4], INK.teal);
  k.box([15.7, 2.6, 20.3], [21.3, 2.8, 22.9], INK.navy);
  k.sign('PLEASE WAIT FOREVER', [18.5, 2.7, 22.9], S, 0.17, INK.cream);
  k.poster(18.5, 1.45, 22.37, N, 2);
  k.streetLamp(14.8, 22.6);
  k.streetLamp(24.6, 22.8);
  k.tree(25.4, 19.6, 3, INK.green);
  k.box([13.4, 0, 17.6], [14.6, 0.6, 20], INK.brown);
  k.box([13.5, 0.6, 17.7], [14.5, 0.9, 19.9], INK.green);

  k.prop('bench', 17.4, 21.9, N);
  k.prop('ticket_machine', 21.6, 21.6, N);
  k.prop('trunk', 22.8, 20.9, 0.3);
  k.maybe('suitcase', 22.8, 20.9, 0.6, 0.65);
  k.prop('traffic_cone', 11.2, 24.4);
}

/** Turnips for the people. The greenhouse glass is on order. */
function allotment(): void {
  // Greenhouse: a low wall, a frame, and no glass at all.
  const [x0, x1, z0, z1] = [-24.6, -18.2, 19, 24.4];
  k.wall('x', z0, x0, x1, 0, 0.8, INK.darkRed, [door(-21.4, 1.6)]);
  k.wall('x', z1, x0, x1, 0, 0.8, INK.darkRed, [door(-21.4, 1.6)]);
  k.wall('z', x0, z0 + 0.1, z1 - 0.1, 0, 0.8, INK.darkRed);
  k.wall('z', x1, z0 + 0.1, z1 - 0.1, 0, 0.8, INK.darkRed);
  for (const x of [x0, -22.3, -20.5, x1]) for (const z of [z0, z1]) k.box([x - 0.06, 0, z - 0.06], [x + 0.06, 2.6, z + 0.06], INK.cream);
  for (const x of [x0, x1]) k.box([x - 0.06, 0, 21.64], [x + 0.06, 2.6, 21.76], INK.cream);
  k.box([x0 - 0.06, 2.6, z0 - 0.06], [x1 + 0.06, 2.72, z0 + 0.06], INK.cream);
  k.box([x0 - 0.06, 2.6, z1 - 0.06], [x1 + 0.06, 2.72, z1 + 0.06], INK.cream);
  for (let i = 0; i < 5; i++) {
    const x = x0 + ((x1 - x0) * i) / 4;
    for (const side of [1, -1]) {
      k.pieces.push({ shape: 'box', size: [0.1, 0.1, 3.1], pos: [x, 3.4, 21.7 + side * 1.35], rot: [side * 0.52, 0, 0], color: INK.cream, solid: false });
    }
  }
  k.box([x0, 4.1, 21.63], [x1, 4.22, 21.77], INK.cream, { solid: false });
  k.box([-24.4, 0.75, 19.3], [-23.6, 0.85, 24.1], INK.tan);
  for (const z of [19.6, 23.8]) k.box([-24.3, 0, z - 0.05], [-23.7, 0.75, z + 0.05], INK.brown);

  // Beds.
  for (const [bx, bz] of [[-16.4, 17.4], [-16.4, 20.6], [-16.4, 24.4]] as const) {
    k.box([bx - 0.9, 0, bz - 1.1], [bx + 0.9, 0.25, bz + 1.1], INK.darkBrown);
    for (const dx of [-0.6, 0.6]) for (const dz of [-0.7, 0, 0.7]) {
      k.pieces.push({ shape: 'cone', size: [0.24, 0.3, 0.24], pos: [bx + dx, 0.4, bz + dz], color: INK.green, seg: 5, ...TRIM });
    }
  }
  k.hedge(-28, 15.4, -25.4, 16.2);
  k.tree(-26.6, 26.2, 3, INK.olive);
  // Water butt on bricks.
  k.pieces.push({ shape: 'cylinder', size: [1.1, 1.3, 1.1], pos: [-26.9, 0.65, 18], color: INK.navy, seg: 10 });

  k.prop('turnip', -16.4, 17, 0, 0.25);
  k.prop('pumpkin', -16.4, 20.2, 0, 0.25);
  k.prop('scarecrow', -16.4, 24.4, E, 0.25);
  k.maybe('potted_plant', -18.9, 19.8);
  k.prop('wheelbarrow', -22, 17.2, 1.1);
  k.prop('beehive', -27.2, 21.4, E);
}

ground();
edgeOfTown();
square();
ministry();
cafe();
furnitureShop();
cinema();
postOffice();
depot();
teaGarden();
leisureGarden();
tram();
allotment();

/** A spawn that looks at the Eternal Chair. */
const at = (x: number, z: number, y = 0): Spawn => ({ pos: [x, y, z], yaw: Math.atan2(x, z) });

export const town: MapDef = {
  id: 'town',
  name: 'Contentment Square',
  tagline: 'Mandatory leisure, daily until six',
  description:
    'A cheerful town square under the gaze of a very large chair. Hide in the Compulsory Café, the Only Cinema or the Ministry itself. The inspectors arrive by tram.',
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.cream, fogNear: 45, fogFar: 150,
    sunColor: '#ffe6b8', sunIntensity: 2.4, sunDir: [0.55, 0.85, 0.5],
    ambientSky: INK.sky, ambientGround: INK.brown, ambientIntensity: 0.95,
  },
  bounds: { min: [-30, -2, -30], max: [30, 18, 30] },
  killY: -6,
  pieces: k.pieces,
  props: k.props,
  posters: k.posters,
  lamps: k.lamps,
  spawns: {
    props: [
      at(-4, -4), at(4, -4), at(-4, 5), at(4, 5), // around the chair
      at(-7, -16), at(1.8, -21), // Ministry
      at(-17.6, -5.5), at(-18.6, 4.6), // café, furniture shop
      at(15.4, -6.5), at(20.5, 10.4), // cinema, post office
      at(-21, -18.6), at(20, -15.6), // depot, tea garden
      at(-21.4, 21.6), at(-4, 16.4), at(4, 16.4), // allotment, leisure garden
      at(24, 4.8), // market lane
    ],
    hunters: [-4.9, -3.5, -2.1, -0.7, 0.7, 2.1, 3.5, 4.9].map((x) => ({ pos: [x, 0.35, 25.2], yaw: 0 })),
  },
  suggestedPlayers: [6, 16],
};
