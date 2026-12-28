/** Everything south of the promenade: huts, sandcastle, boathouse, pier and sea. */
import { INK } from '../palette.ts';
import { door, FACE, TRIM, window, type ResortKit } from './resort_kit.ts';

const { N, E, S, W } = FACE;
/** Where the horizon stands, and how deep the sea is. */
export const SEA = 41, BED = -0.8;

function huts(k: ResortKit): void {
  const paint = [INK.red, INK.mustard, INK.teal, INK.orange, INK.navy, INK.cream, INK.darkRed];
  const inside = ['bucket', 'suitcase', 'potted_plant', 'crate_small', 'stool', 'barrel', 'trunk'] as const;
  paint.forEach((color, i) => {
    const x = -43.6 + i * 3.8, trim = color === INK.cream ? INK.red : INK.cream;
    k.box([x - 1.4, 0, 18.8], [x + 1.4, 3, 19], color);
    for (const s of [-1, 1]) k.box([x + s * 1.3 - 0.1, 0, 19], [x + s * 1.3 + 0.1, 3, 21.4], color);
    k.box([x - 1.2, 2.6, 21.2], [x + 1.2, 3, 21.4], color);
    k.box([x - 1.4, 3, 18.8], [x + 1.4, 3.1, 21.4], trim);
    k.gable('z', x - 1.6, 18.6, x + 1.6, 21.7, 3.1, 1, trim);
    k.paint(x - 1.2, 19, x + 1.2, 21.4, INK.brown, 1);
    if (i % 3 === 2) k.maybe(inside[i]!, x - 0.55, 19.6, S);
    else k.prop(inside[i]!, x - 0.55, 19.6, S);
  });
  k.sign('KEEP SMILING', [-19.38, 2.2, 20.1], E, 0.18, INK.cream);
}

/** Watches the bathers, not the sea. */
function lifeguard(k: ResortKit): void {
  k.stair([-8.2, 0, 26.6], N, 4, 2, 1.6, INK.cream, INK.red);
  k.box([-9.5, 1.8, 20], [-6.9, 2, 22.6], INK.red);
  for (const x of [-9.3, -7.1]) for (const z of [20.2, 22.4]) k.box([x - 0.1, 0, z - 0.1], [x + 0.1, 1.8, z + 0.1], INK.cream);
  k.rail('x', 20.06, -9.5, -6.9, 2, INK.navy);
  k.rail('z', -9.46, 20, 22.6, 2, INK.navy);
  k.board('WADE WITH PRIDE', -13.4, 22.6, S, 3.6, 0.3, INK.navy, INK.cream);
  k.prop('chair', -8.8, 20.7, S, 2);
  k.maybe('loudspeaker', -7.4, 20.6, S, 2);
}

/** The State Sandcastle, x 2 to 9. */
function castle(k: ResortKit): void {
  const gate = (c: number, w: number) => [{ c, w, y0: 0, y1: 2.6 }];
  k.wall('x', 21.4, 2, 9, 0, 2.6, INK.mustard, gate(5.5, 1.8), 0.5);
  k.wall('x', 27, 2, 9, 0, 2.6, INK.mustard, gate(4, 1.8), 0.5);
  k.wall('z', 2, 21.4, 27, 0, 2.6, INK.mustard, [], 0.5);
  k.wall('z', 9, 21.4, 27, 0, 2.6, INK.mustard, gate(25, 1.6), 0.5);
  for (const x of [2, 9]) for (const z of [21.4, 27]) {
    k.post(x, z, 0, 3.4, 1.7, INK.mustard, { seg: 10 });
    k.pieces.push({ shape: 'cone', size: [2, 1.3, 2], pos: [x, 4.05, z], color: INK.tan, seg: 10 });
  }
  k.prop('bucket', 3.2, 22.8);
  k.prop('crate_small', 3.3, 25.6);
  k.prop('crate_small', 7.7, 22.6);
  k.prop('bust', 7.7, 26.3, N);
  k.maybe('hay_bale', 5.8, 26.3, N);
}

/** Boathouse and lost property, x 26 to 45. */
function boathouse(k: ResortKit): void {
  k.room(26, 19.4, 45, 26.6, 0, 3.4, INK.teal, INK.paper, INK.cream, {
    n: [door(30), window(41, 2.2)], s: [door(33, 2.2), door(41, 2.2), window(28.4, 1.8)], w: [door(23)], e: [door(23)],
  });
  k.paint(26.3, 19.7, 44.7, 26.3, INK.brown, 1);
  k.box([26, 3.4, 19.4], [45, 3.5, 26.6], INK.tan);
  k.gable('x', 25.6, 19, 45.4, 27, 3.5, 1.8, INK.red);
  k.wall('z', 37, 19.7, 26.3, 0, 3.4, INK.sky, [door(22.4)]);
  k.sign('LOST FUN OFFICE', [37, 3, 26.6], S, 0.44, INK.cream);
  k.box([28.6, 0, 21.6], [31, 1, 22.2], INK.darkRed);
  k.box([28.5, 1, 21.5], [31.1, 1.06, 22.3], INK.mustard);
  k.poster(36.88, 1.8, 24.9, W, 1);
  k.poster(37.12, 1.8, 24.9, E, 8);
  for (const [prop, x, z, yaw, y] of [
    ['telephone', 29.2, 21.9, S, 1.06], ['trunk', 34, 20.1, S, 0], ['suitcase', 34, 20.1, 0.3, 0.65], ['filing_cabinet', 36.5, 21, W, 0],
    ['stool', 28, 20.4, 0, 0], ['scarecrow', 27.6, 26, N, 0], ['bathtub', 43.9, 25, 0, 0], ['oil_drum', 38, 20.2, 0, 0], ['toolbox', 39, 19.95, S, 0], ['tyre', 44.1, 20.4, 0, 0],
    ['barrel', 37.6, 25.8, 0, 0], ['hand_cart', 42.6, 20.8, S, 0],
  ] as const) k.prop(prop, x, z, yaw, y);
  for (const [prop, x, z, yaw, y] of [ ['tyre', 44.1, 20.4, 0, 0.25], ['armchair', 36.3, 25.7, W, 0],
  ] as const) k.maybe(prop, x, z, yaw, y);
  k.pendant(31.5, 2.7, 23, 3.4, 9, 10);
  k.pendant(41, 2.7, 23, 3.4, 9, 10);
}

/** Deckchairs in ranks. */
function sand(k: ResortKit): void {
  for (const [i, x] of [-42, -39, -33, -30, -24, -21, -15, -12].entries()) k.lounger(x, 25.4, S, i % 2 ? INK.red : INK.teal);
  for (const [x, c] of [[-40.5, INK.red], [-31.5, INK.mustard], [-22.5, INK.teal], [-13.5, INK.orange], [11.4, INK.red], [22.4, INK.teal]] as const) k.parasol(x, 25, c, INK.cream);
  for (const [prop, x, z, yaw] of [
    ['bucket', -36.2, 25.2, 0], ['suitcase', -27.4, 24.6, 0.8], ['radio', -40.5, 26.6, S], ['cafe_table', 22.6, 23.4, 0], ['stool', 21.7, 23.4, 0],
    ['trash_can', -16.8, 20, 0], ['barrel', 11.4, 20.4, 0], ['tyre', -4, 24.6, 0], ['wheelbarrow', -47.2, 25.6, 0], ['garden_gnome', 11.4, 26.8, S],
    ['bench', -13, 20.2, S], ['poster_stand', 24.6, 20.6, S], ['potted_plant', -18.6, 20.2, 0], ['pumpkin', -34.6, 27, 0],
  ] as const) k.prop(prop, x, z, yaw);
  for (const [prop, x, z, yaw] of [
    ['turnip', -10.8, 23.6, 0], ['traffic_cone', 0, 26.8, 0],
  ] as const) k.maybe(prop, x, z, yaw);
}

/** x 13 to 18. It stops where the budget did. */
function pier(k: ResortKit): void {
  const D = 1.6;
  k.stair([15.5, 0, 20.6], S, 5, D, 5, INK.brown, INK.tan);
  k.box([13, D - 0.2, 25.6], [18, D, SEA], INK.brown);
  for (let z = 26; z < SEA; z += 0.6) k.box([13, D, z], [18, D + 0.012, z + 0.04], INK.darkBrown, TRIM);
  for (const z of [33, 37, 40.6]) for (const x of [13.3, 17.7]) k.post(x, z, BED, D - 0.2, 0.35, INK.darkBrown, { seg: 7 });
  // Gaps in the rail, for those who have had enough.
  k.rail('z', 13.05, 25.6, 31, D, INK.cream);
  k.rail('z', 13.05, 33, SEA, D, INK.cream);
  k.rail('z', 17.95, 25.6, 35, D, INK.cream);
  k.rail('z', 17.95, 37, SEA, D, INK.cream);
  for (const x of [13.4, 17.6]) for (const z of [35.4, 40.4]) k.post(x, z, D, D + 2.8, 0.2, INK.red, { seg: 6 });
  k.box([12.8, D + 2.8, 35], [18.2, D + 3, SEA], INK.cream);
  k.pieces.push({ shape: 'cone', size: [8, 1.6, 8], pos: [15.5, D + 3.8, 38], rot: [0, Math.PI / 4, 0], color: INK.red, seg: 4, solid: false });
  k.box([13.6, D + 2.35, 35.16], [17.4, D + 2.8, 35.24], INK.red);
  k.sign('END OF FUN', [15.5, D + 2.58, 35.16], N, 0.3, INK.cream);
  k.prop('bench', 14, 28.4, E, D);
  k.prop('bench', 17, 31.6, W, D);
  k.prop('trash_can', 13.6, 34.4, 0, D);
  k.prop('barrel', 17.3, 34.4, 0, D);
  k.prop('ticket_machine', 14.4, 40.4, N, D);
  k.prop('cafe_table', 15.8, 38.4, 0, D);
  k.prop('teapot', 15.8, 38.4, 2, D + 0.78);
  k.prop('chair', 16.7, 38.4, W, D);
}

/** Out at sea, all of thirty centimetres past your knees. */
function sea(k: ResortKit): void {
  for (const [x, z, d] of [[-45.5, 38.6, 3.4], [-42.6, 39.8, 2], [45.4, 38.8, 3.2], [-2, 39.8, 2]] as const) {
    k.pieces.push({ shape: 'sphere', size: [d, d * 0.8, d * 0.9], pos: [x, BED + 0.2, z], color: INK.steel, seg: 7 });
  }
  for (const [prop, x, z, yaw] of [
    ['bathtub', -30, 37.6, 0.7], ['bathtub', 28, 37.4, 2], ['barrel', -14, 38.6, 0], ['tyre', 6, 37, 0], ['crate', 36, 38.8, 0.5], ['oil_drum', -36.6, 39.4, 0],
  ] as const) k.prop(prop, x, z, yaw, BED);
  for (const [prop, x, z, yaw] of [['bathtub', -8, 37, 4], ['tyre', -22, 36.6, 0]] as const) k.maybe(prop, x, z, yaw, BED);
}

export function beach(k: ResortKit): void {
  huts(k);
  lifeguard(k);
  castle(k);
  boathouse(k);
  sand(k);
  pier(k);
  sea(k);
}
