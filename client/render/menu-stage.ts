/**
 * The scene behind the main menu: a game of grandmother's footsteps. An
 * inspector paces with their back to a crowd of furniture. The furniture
 * creeps up, and stands perfectly still whenever the inspector looks round.
 *
 * Everything is worked out from the time alone, so the scene can be frozen at
 * any moment, and it needs no download.
 */
import { INK } from '../../shared/palette.ts';
import {
  ball, box, cyl, place, posterParts, ring, rod, sides, taper, type Piece,
} from '../../shared/props/parts_kit.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { MapDef, MapPiece, PropDef, Vec3 } from '../../shared/types.ts';
import type { RenderPlayer } from '../contracts.ts';

export const MENU_ID = '_menu';
/** What the camera must fit in: metres wide and high, and the middle of it. */
export const MENU_FRAME = { width: 6.5, height: 3, centre: [0, 1.15, 0] as Vec3 };

const GANDER = 'lampshade_gander';

/** The bird on the logo, sure that nobody can tell it from a lamp. Front is +Z. */
const gander = (): Piece[] => [
  ...sides((s) => [
    rod('orangePaint', [s * 0.11, 0.02, 0], [s * 0.11, 0.36, -0.02], 0.045, 6),
    box('orangePaint', [0.13, 0.03, 0.22], [s * 0.12, 0, 0.05]),
    ball('paperOld', [0.1, 0.27, 0.56], [s * 0.23, 0.57, -0.1], 10, [0.2, 0, 0]),
    ball('inkBlack', [0.05, 0.1, 0.1], [s * 0.125, 1.33, 0.36], 10),
    ball('bulb', [0.03, 0.04, 0.04], [s * 0.145, 1.345, 0.385], 6),
  ]),
  ball('porcelain', [0.5, 0.46, 0.8], [0, 0.54, -0.05], 14),
  ball('porcelain', [0.24, 0.16, 0.44], [0, 0.68, -0.42], 10, [0.6, 0, 0]),
  rod('porcelain', [0, 0.55, 0.2], [0, 1.3, 0.3], 0.19, 12),
  ball('porcelain', [0.27, 0.26, 0.32], [0, 1.32, 0.33], 14),
  { shape: 'cone', mat: 'orangePaint', size: [0.16, 0.3, 0.1], pos: [0, 1.29, 0.6], rot: [Math.PI / 2, 0, 0], seg: 10 },
  ...place([
    ...taper('clothMustard', 0.56, 0.3, 0.36, [0, 0, 0], 16, 0.012),
    ring('clothRed', 0.57, 0.05, [0, 0.01, 0], 'y', 16),
    ring('clothRed', 0.32, 0.04, [0, 0.35, 0], 'y', 16),
    cyl('clothMustard', 0.3, 0.02, [0, 0.33, 0], 16),
    ball('inkBlack', [0.08, 0.09, 0.08], [0, 0.4, 0], 8),
  ], [0, 1.42, 0.22], [-0.2, 0, 0]),
];

/** Flat rays fanning out over the back wall, as on the badge of the logo. */
function rays(colour: string, z: number): MapPiece[] {
  const n = 14, reach = 70, wide = 2 * reach * Math.tan(Math.PI / n / 2);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return {
      shape: 'cone', size: [wide, reach, 0.02], seg: 4, color: colour, solid: false, shadow: false,
      pos: [(Math.sin(a) * reach) / 2, 1.5 - (Math.cos(a) * reach) / 2, z], rot: [0, 0, a],
    };
  });
}

export function menuStage(): MapDef {
  const def: PropDef = { id: GANDER, name: 'Lamp', size: [0.62, 1.85, 1], parts: posterParts(gander) };
  return {
    id: MENU_ID, name: 'Main menu', tagline: '', description: '',
    look: {
      skyTop: INK.teal, skyHorizon: INK.teal, fog: INK.teal, fogNear: 150, fogFar: 200,
      sunColor: '#fff0cf', sunIntensity: 2.3, sunDir: [-0.45, 0.9, 0.75],
      ambientSky: '#fff3da', ambientGround: INK.tan, ambientIntensity: 1.25,
    },
    bounds: { min: [-6, -1, -6], max: [6, 4, 6] },
    killY: -5,
    pieces: [
      { shape: 'box', size: [160, 160, 0.2], pos: [0, 0, -7.2], color: INK.teal, shadow: false },
      ...rays('#26696a', -7.05),
      // The badge behind the bird, which also covers the point where the rays meet.
      { shape: 'cylinder', size: [4, 0.06, 4], pos: [0, 1.5, -7], rot: [Math.PI / 2, 0, 0], color: INK.cream, seg: 48, shadow: false },
      { shape: 'cylinder', size: [3.6, 0.12, 3.6], pos: [0, 1.5, -7], rot: [Math.PI / 2, 0, 0], color: INK.navy, seg: 48, shadow: false },
      { shape: 'box', size: [160, 1, 80], pos: [0, -0.5, 33], color: INK.mustard, shadow: false },
      { shape: 'cylinder', size: [14, 0.04, 11.6], pos: [0, 0, -0.4], color: INK.orange, seg: 48, shadow: false },
      { shape: 'cylinder', size: [8.4, 0.12, 6.8], pos: [0, 0.02, -0.4], color: INK.red, seg: 40, shadow: false },
      { shape: 'cylinder', size: [7.8, 0.12, 6.2], pos: [0, 0.04, -0.4], color: INK.cream, seg: 40, shadow: false },
    ],
    props: [], posters: [], lamps: [],
    spawns: { props: [{ pos: [0, 0.1, 0], yaw: 0 }], hunters: [{ pos: [0, 0.1, 2], yaw: 0 }] },
    customProps: [def],
  };
}

const FLOOR = 0.1;

/** Prop, where it starts, how far to the side it stands from the inspector when it is closest, and its habits. */
const CROWD: { prop: string; home: [number, number]; near: [number, number]; hops: number; late: number; turn: number }[] = [
  { prop: GANDER, home: [0, -1.5], near: [0.1, 0.5], hops: 6, late: 0, turn: 0.95 },
  { prop: 'armchair', home: [-1.75, -1.6], near: [-1.0, -0.5], hops: 5, late: 0.35, turn: 0.35 },
  { prop: 'floor_lamp', home: [-2.65, -1.9], near: [-1.8, -0.9], hops: 7, late: 0.1, turn: 0 },
  { prop: 'mailbox', home: [0.98, -1.9], near: [1, -0.75], hops: 6, late: 0.5, turn: -0.2 },
  { prop: 'chair', home: [-0.8, -2.1], near: [-0.35, -1.1], hops: 8, late: 0.2, turn: 0.2 },
  { prop: 'barrel', home: [1.8, -1.5], near: [1.65, -0.2], hops: 5, late: 0.7, turn: 0 },
  { prop: 'potted_plant', home: [2.6, -2], near: [2.3, -1.1], hops: 7, late: 0.25, turn: 0 },
  { prop: 'gramophone', home: [-1.15, -0.6], near: [-0.8, 0.4], hops: 6, late: 0.6, turn: 0.4 },
];

const WALK = 4, TURN = 0.4, LOOK = 2.4;
const LEG = WALK + TURN + LOOK + TURN;
/** Three walks to creep up, and one to scurry home. */
const LEGS = 4;
export const MENU_LOOP = LEG * LEGS;
/** How close the crowd is, 0 at home to 1 right behind the inspector, at the end of each walk. */
const CLOSE = [0.35, 0.7, 1, 0];
/** How far to each side of the middle the inspector walks. */
const BEAT = 2.1;
/** The moment that tells the whole joke, for people who asked for less motion. */
export const MENU_STILL = LEG * 2 + WALK + TURN + 0.9;

const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** True while the inspector can see the furniture. Nothing but the inspector may move then. */
export function menuWatched(time: number): boolean {
  const t = ((time % MENU_LOOP) + MENU_LOOP) % MENU_LOOP % LEG;
  return t >= WALK + TURN / 2 && t <= LEG - TURN / 2;
}

/** Everyone in the scene at a moment. */
export function menuCast(time: number): RenderPlayer[] {
  const loop = ((time % MENU_LOOP) + MENU_LOOP) % MENU_LOOP;
  const leg = Math.floor(loop / LEG), t = loop - leg * LEG;
  const heading = leg % 2 ? -1 : 1;

  // yaw: a quarter turn to one side while walking, 0 when facing the crowd.
  const side = (-heading * Math.PI) / 2;
  const walked = Math.min(1, t / WALK);
  const yaw = t < WALK ? side
    : t < WALK + TURN ? side * (1 - smooth((t - WALK) / TURN))
    : t < LEG - TURN ? Math.sin(((t - WALK - TURN) / LOOK) * Math.PI * 2) * 0.5
    : -side * smooth((t - LEG + TURN) / TURN);
  const looking = t >= WALK + TURN && t < LEG - TURN;
  const person: RenderPlayer = {
    id: 'inspector', name: '', role: 'hunter', prop: null, isSelf: false, showName: false, grounded: true,
    pos: [heading * BEAT * (walked * 2 - 1), FLOOR, 1.75], yaw, pitch: looking ? -0.12 : 0, moving: t < WALK,
  };

  const from = CLOSE[(leg + LEGS - 1) % LEGS]!, to = CLOSE[leg]!;
  const crowd = CROWD.map((c, i): RenderPlayer => {
    // All of them have stopped well before the inspector turns.
    const start = 0.3 + c.late, end = WALK - 0.35;
    const steps = Math.min(1, Math.max(0, (t - start) / (end - start))) * c.hops;
    const n = Math.floor(steps), part = steps - n;
    // A hop, then a moment of looking innocent.
    const hop = Math.min(1, part / 0.62);
    const share = Math.min(1, (n + smooth(hop)) / c.hops);
    const close = from + (to - from) * share;
    const x = c.home[0] + (c.near[0] - c.home[0]) * close, z = c.home[1] + (c.near[1] - c.home[1]) * close;
    const air = hop > 0 && hop < 1 ? Math.sin(hop * Math.PI) : 0;
    return {
      id: `crowd${i}`, name: '', role: 'prop', prop: c.prop, isSelf: false, showName: false, pitch: 0,
      pos: [x, FLOOR + air * 0.13, z], yaw: c.turn + air * (n % 2 ? 0.16 : -0.16), moving: air > 0, grounded: air === 0,
    };
  });
  return [person, ...crowd];
}

/** Every prop the scene uses exists; checked by a test. */
export const menuProps = (): (PropDef | null)[] => CROWD.map((c) => getProp(menuStage(), c.prop));
