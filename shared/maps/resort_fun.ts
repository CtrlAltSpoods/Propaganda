/** The Hall of Joy, the funfair and the golf course. */
import { INK } from '../palette.ts';
import type { MapPiece } from '../types.ts';
import { door, FACE, LOW, TRIM, window, type ResortKit } from './resort_kit.ts';

const { N, E, S, W } = FACE;

/** Theatre and dance floor, x 22 to 46, z -38 to -16. The stage is at the north end, between two wings. */
export function hall(k: ResortKit): void {
  const H = 6, stage = 0.8;
  k.room(22, -38, 46, -16, 0, H, INK.darkRed, INK.paper, INK.mustard, {
    s: [door(34, 3, 0, 2.8), window(26, 2.4), window(42, 2.4)],
    w: [door(-20), door(-34.5), window(-27, 2.4)],
    e: [door(-22), door(-34.5), window(-28, 2.4)],
  });
  k.paint(22.3, -37.7, 45.7, -16.3, INK.brown, 1);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const x = 28 + i * 2, z = -26.4 + j * 2;
    k.paint(x, z, x + 2, z + 2, (i + j) % 2 ? INK.cream : INK.red, 2);
  }
  k.box([22, H, -38], [46, H + 0.25, -16], INK.charcoal);
  k.gable('z', 21.6, -38.4, 46.4, -15.6, H + 0.25, 3, INK.navy);
  k.sign('HALL OF JOY', [34, 4.6, -15.94], S, 1.1, INK.mustard);
  k.sign('ATTENDANCE IS FUN', [34, 3.35, -15.94], S, 0.4, INK.cream);
  for (const [x, art] of [[29.6, 8], [31.3, 9], [36.7, 9], [38.4, 8]] as const) k.poster(x, 1.6, -15.97, S, art, 1.1);

  // Stage and wings.
  k.box([27.4, 0, -37.7], [40.6, stage, -31.8], INK.darkBrown);
  k.box([27.4, stage - 0.12, -31.84], [40.6, stage + 0.01, -31.76], INK.mustard, TRIM);
  for (const s of [-1, 1]) {
    const x = (d: number) => 34 + s * d, span = (p: number, q: number) => [Math.min(x(p), x(q)), Math.max(x(p), x(q))] as const;
    const [w0, w1] = span(6.6, 11.7);
    k.wall('x', -31.9, w0, w1, 0, H, INK.teal, [door(x(9.8))]);
    k.wall('z', x(6.7), -37.7, -31.8, 0, H, INK.teal, [door(-35.6, 1.8, stage)]);
    k.stair([x(9.3), 0, -35.6], s > 0 ? W : E, 2.5, stage, 1.7, INK.brown, INK.mustard);
    const [c0, c1] = span(5, 6.6);
    k.box([c0, stage, -32.5], [c1, 4.8, -32.2], INK.red);
    k.poster(x(6.55), 2.9, -34, s > 0 ? W : E, s > 0 ? 0 : 4, 0.9);
  }
  k.box([27.4, 4.6, -32.5], [40.6, H, -32], INK.red);
  k.sign('CLAP NOW', [34, 5.3, -31.98], S, 0.7, INK.mustard, 'glow');
  k.disc([34, 2.9, -37.64], S, 3.2, 0.08, INK.mustard);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    k.pieces.push({ shape: 'box', size: [0.3, 1.2, 0.05], pos: [34 + Math.sin(a) * 2.4, 2.9 + Math.cos(a) * 2.4, -37.66], rot: [0, 0, -a], color: INK.orange, ...TRIM });
  }
  k.prop('loudspeaker', 29.8, -33.2, S, stage);
  k.prop('loudspeaker', 38.2, -33.2, S, stage);
  k.prop('chair', 32.4, -34.6, S, stage);
  k.prop('stool', 34, -34.8, 0, stage);
  k.maybe('chair', 35.6, -34.6, S, stage);
  k.prop('gramophone', 36.9, -36.8, S, stage);
  k.prop('potted_plant', 30.6, -37.2, 0, stage);
  // Dressing room (west) and scenery store (east).
  k.prop('trunk', 22.8, -36.6, E);
  k.prop('bookshelf', 25.6, -37.45, S);
  k.prop('stool', 22.7, -32.7);
  k.prop('crate', 45.1, -37.1);
  k.prop('bust', 43.6, -37.3, S);
  k.prop('toolbox', 41.4, -32.4, S);
  // Tables round the dance floor, and the squash bar.
  k.box([44.2, 0, -30], [44.8, 1.05, -25], INK.teal);
  k.box([44.1, 1.05, -30.1], [44.9, 1.13, -24.9], INK.mustard);
  k.prop('stool', 43.6, -29.2);
  k.prop('stool', 43.6, -27.4);
  k.prop('teapot', 44.5, -28.6, W, 1.13);
  for (const [x, z] of [[24.2, -29.4], [24.2, -24.4], [26.6, -17.7], [42, -17.7]] as const) {
    k.prop('cafe_table', x, z);
    k.prop('chair', x + 0.9, z, W);
  }
  k.prop('bench', 31.4, -29, N);
  k.maybe('bench', 36.6, -29, N);
  k.prop('bench', 34, -28, N);
  k.prop('potted_plant', 38.2, -16.8);
  k.maybe('potted_plant', 29.8, -16.8);
  for (const [x, z] of [[29, -26], [39, -26], [34, -19.5]] as const) k.pendant(x, 4.2, z, H, 16, 14);
  k.pendant(34, 4.6, -35, H, 14, 9, '#ffb070');
  k.pendant(24.8, 3, -34.6, H, 7, 7);
  k.pendant(43.2, 3, -34.6, H, 7, 7);
}

/** x 21 to 47, z -13 to 18: carousel, chute, wheel, bumper armchairs and stalls. */
export function funfair(k: ResortKit): void {
  k.paint(20.5, -14.4, 47.7, 17.8, INK.tan, 1);
  // The Merry Go Round, which is merry by regulation.
  const cx = 30, cz = -6;
  k.post(cx, cz, 0, 0.25, 9.6, INK.red, { seg: 24 });
  k.post(cx, cz, 0.25, 0.262, 8.6, INK.cream, { seg: 24, ...TRIM });
  k.post(cx, cz, 0.25, 4, 1.7, INK.mustard, { seg: 10 });
  k.post(cx, cz, 3.7, 4.1, 9.8, INK.cream, { seg: 24 });
  k.pieces.push({ shape: 'cone', size: [10.2, 2, 10.2], pos: [cx, 5.1, cz], color: INK.red, seg: 24, solid: false });
  k.pieces.push({ shape: 'sphere', size: [0.7, 0.7, 0.7], pos: [cx, 6.2, cz], color: INK.mustard, surface: 'glow', seg: 8, ...TRIM });
  const ride = ['armchair', 'bathtub', 'armchair', 'turnip', 'armchair', 'bathtub', 'armchair', 'pumpkin'] as const;
  ride.forEach((prop, i) => {
    const a = (i * Math.PI) / 4, s = Math.sin(a), c = Math.cos(a);
    // Everyone rides facing the way it turns.
    (i % 4 === 2 ? k.maybe : k.prop).call(k, prop, cx + s * 3.1, cz + c * 3.1, a + Math.PI / 2, 0.25);
    const b = a + Math.PI / 8;
    k.post(cx + Math.sin(b) * 4.3, cz + Math.cos(b) * 4.3, 0.25, 3.7, 0.12, INK.mustard, { seg: 6 });
  });

  // The Chute of Joy.
  k.stair([42.8, 0, -13.6], S, 5.4, 2.8, 1.6, INK.navy, INK.mustard, ['l', 'r']);
  k.box([41.9, 0, -8.2], [43.7, 2.8, -6], INK.navy);
  k.rail('z', 41.94, -8.2, -6, 2.8, INK.red);
  k.rail('z', 43.66, -8.2, -6, 2.8, INK.red);
  k.stair([42.8, 0, -0.2], N, 5.8, 2.8, 1.6, INK.mustard, INK.orange);
  k.sign('CHUTE OF JOY', [43.72, 1.6, -7.1], E, 0.22, INK.cream);
  k.sign('NO SIGHING', [41.88, 1.6, -7.1], W, 0.26, INK.cream);

  // The Wheel of Contentment. It does not turn; you are already where you belong.
  const wx = 41, wy = 9, wz = 9, R = 7.4;
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const len = Math.hypot(wy, 3.4);
      k.pieces.push({ shape: 'box', size: [0.35, len, 0.35], pos: [wx + s * 1.3, wy / 2, wz + d * 1.7], rot: [-d * Math.atan2(3.4, wy), 0, 0], color: INK.navy });
    }
    const ring: MapPiece[] = [];
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) * Math.PI) / 8;
      ring.push({ shape: 'box', size: [0.16, 0.22, 2 * R * Math.tan(Math.PI / 16) + 0.05], pos: [0, Math.cos(a) * R, Math.sin(a) * R], rot: [a, 0, 0], color: i % 2 ? INK.red : INK.mustard, solid: false });
    }
    for (let i = 0; i < 8; i++) {
      ring.push({ shape: 'box', size: [0.1, R * 2, 0.12], pos: [0, 0, 0], rot: [(i * Math.PI) / 8, 0, 0], color: INK.cream, ...TRIM });
    }
    for (const p of ring) k.pieces.push({ ...p, pos: [wx + s * 0.8, wy + p.pos[1], wz + p.pos[2]] });
  }
  k.pieces.push({ shape: 'cylinder', size: [0.8, 3.2, 0.8], pos: [wx, wy, wz], rot: [0, 0, Math.PI / 2], color: INK.red, seg: 10, solid: false });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8, y = wy - Math.cos(a) * R, z = wz + Math.sin(a) * R;
    const color = [INK.red, INK.teal, INK.mustard, INK.orange][i % 4]!;
    k.box([wx - 0.65, y - 1.1, z - 0.6], [wx + 0.65, y - 0.35, z + 0.6], color, { solid: false });
    k.box([wx - 0.7, y + 0.35, z - 0.7], [wx + 0.7, y + 0.5, z + 0.7], INK.cream, { solid: false });
  }
  for (const z of [wz - 1.7, wz + 1.7]) k.box([wx - 0.4, 0, z - 0.4], [wx + 0.4, 0.35, z + 0.4], INK.grey, LOW);
  k.board('WHEEL CLOSED FOR FUN', 37.6, 5, W, 4.4, 0.3, INK.navy, INK.cream);

  // Bumper armchairs.
  k.paint(26, 3.2, 35, 12.2, INK.steel, 2);
  for (const [x0, z0, x1, z1] of [[26, 3, 35, 3.25], [26, 12.15, 35, 12.4], [25.8, 3, 26.05, 12.4]] as const) k.box([x0, 0, z0], [x1, 0.3, z1], INK.red, LOW);
  for (const [x, z, yaw] of [[27.6, 5, 0.6], [31.4, 4.7, 2.2], [29.6, 8.2, 4], [33.2, 9.4, 5.4], [27.8, 10.8, 1.4]] as const) k.prop('armchair', x, z, yaw);
  k.maybe('armchair', 33.6, 6.4, 3);
  k.prop('tyre', 34.4, 3.9);
  k.sign('BUMPER ARMCHAIRS', [30.5, 0.16, 12.4], S, 0.2, INK.cream);

  // Stalls along the avenue.
  for (const [z, a, top] of [[-10.6, INK.teal, 'turnip'], [1.4, INK.red, 'garden_gnome'], [7.6, INK.navy, 'pumpkin'], [13.8, INK.orange, 'bucket']] as const) {
    k.stall([21.9, 0, z], W, a, INK.cream);
    k.prop(top, 21.9, z - 0.7, W, 0.9);
  }
  k.prop('ticket_machine', 36, -12.6, S);
  k.maybe('ticket_machine', 35.1, -12.6, S);
  k.prop('ticket_machine', 47.4, 2.6, W);
  k.prop('trash_can', 37, -12.6);
  k.prop('bench', 38.2, -4, W);
  k.prop('bench', 47.3, -8, W);
  k.prop('traffic_cone', 40.6, -1);
  k.prop('oil_drum', 47.2, 14.8);
  k.maybe('oil_drum', 47.2, 15.6);
  k.prop('toolbox', 46.2, 15.6, S);
  k.prop('barrel', 36.4, 14.6);
  k.prop('poster_stand', 24.6, -13.4, S);
  k.prop('loudspeaker', 47.2, 9, W);
  for (const [x0, z0, x1, z1] of [[20.6, -12.6, 47, -12.6], [20.6, 17, 36, 17]] as const) k.bunting([x0, 4.6, z0], [x1, 4.6, z1]);
  for (const [x, z] of [[20.6, -12.8], [47, -12.8], [20.6, 17], [36, 17]] as const) k.post(x, z, 0, 4.7, 0.16, INK.navy, { seg: 6 });
}

/** Mandatory golf: x -46 to -22, z 1 to 17. */
export function golf(k: ResortKit): void {
  const lane = (x0: number, z0: number, x1: number, z1: number, hx: number, hz: number) => {
    k.paint(x0, z0, x1, z1, INK.green, 1);
    for (const [a, b, c, d] of [[x0 - 0.15, z0 - 0.15, x1 + 0.15, z0], [x0 - 0.15, z1, x1 + 0.15, z1 + 0.15], [x0 - 0.15, z0, x0, z1], [x1, z0, x1 + 0.15, z1]] as const) {
      k.box([a, 0, b], [c, 0.16, d], INK.red, LOW);
    }
    k.post(hx, hz, 0, 0.02, 0.35, INK.black, { ...TRIM });
    k.post(hx, hz, 0, 1.8, 0.05, INK.cream, { seg: 5, solid: false });
    k.box([hx, 1.4, hz - 0.02], [hx + 0.55, 1.78, hz + 0.02], INK.orange, TRIM);
  };
  lane(-46, 2, -36, 5.6, -45, 3);
  lane(-46, 8, -42.4, 16.4, -44, 15.4);
  lane(-33.4, 2, -23, 5.6, -24, 4.6);
  lane(-39.6, 8.6, -28, 12, -29, 10.2);
  k.board('MANDATORY GOLF', -34.7, 0.4, N, 4.6, 0.42, INK.red, INK.cream);
  k.board('EVERYONE WINS OR ELSE', -40.4, 16.9, N, 4.8, 0.32, INK.navy, INK.mustard);
  // Windmill with a way through.
  k.box([-41.7, 0, 2], [-40.2, 2.4, 2.9], INK.cream);
  k.box([-41.7, 0, 4.7], [-40.2, 2.4, 5.6], INK.cream);
  k.box([-41.7, 2.4, 2], [-40.2, 4.6, 5.6], INK.cream);
  k.pieces.push({ shape: 'cone', size: [4.4, 1.5, 4.4], pos: [-40.95, 5.35, 3.8], rot: [0, Math.PI / 4, 0], color: INK.red, seg: 4 });
  for (const a of [0.4, 0.4 + Math.PI / 2]) k.pieces.push({ shape: 'box', size: [0.08, 5, 0.5], pos: [-40.05, 4, 3.8], rot: [a, 0, 0], color: INK.navy, solid: false });
  // A chair of record size, to putt beneath.
  for (const [x, z] of [[-30, 2.3], [-27, 2.3], [-30, 5], [-27, 5]] as const) k.box([x - 0.15, 0, z - 0.15], [x + 0.15, 2.3, z + 0.15], INK.orange);
  k.box([-30.3, 2.3, 2], [-26.7, 2.6, 5.3], INK.orange);
  k.box([-30.3, 2.6, 2], [-26.7, 5.2, 2.3], INK.orange);
  // The giant teapot.
  k.pieces.push({ shape: 'sphere', size: [3, 2.8, 3], pos: [-34, 1, 10.3], color: INK.teal, seg: 12 });
  k.pieces.push({ shape: 'sphere', size: [0.5, 0.5, 0.5], pos: [-34, 2.55, 10.3], color: INK.mustard, seg: 8, solid: false });
  k.pieces.push({ shape: 'torus', size: [1.5, 0.28, 1.5], pos: [-35.7, 1.3, 10.3], rot: [Math.PI / 2, 0, 0], color: INK.teal, seg: 12, solid: false });
  k.pieces.push({ shape: 'cone', size: [0.6, 1.8, 0.6], pos: [-32.3, 1.7, 10.3], rot: [0, 0, -0.9], color: INK.teal, seg: 8, solid: false });

  for (const [prop, x, z, yaw] of [
    ['garden_gnome', -38, 2.6, S], ['garden_gnome', -25, 2.5, W], ['garden_gnome', -45.4, 9, E], ['turnip', -43, 12.4, 0], ['pumpkin', -44.8, 11, 0],
    ['shrub', -39.8, 6.8, 0], ['shrub', -36, 6.9, 0], ['shrub', -26.4, 7.2, 0], ['bench', -34.6, 14.2, N],
    ['trash_can', -36.2, 14.4, 0], ['shrub', -24, 11, 0], ['wheelbarrow', -26.4, 14.6, 1], ['mailbox', -47.4, 6.8, E],
  ] as const) k.prop(prop, x, z, yaw);
  for (const [prop, x, z, yaw] of [
    ['garden_gnome', -29, 8.2, S], ['garden_gnome', -40.6, 14.6, E],
    ['hay_bale', -41, 11.8, E],
  ] as const) k.maybe(prop, x, z, yaw);
}
