/**
 * The Print Works: a poster press on deadline. Rooms ring a tall press
 * hall on two levels, so there are always at least two ways out.
 */
import { INK } from '../palette.ts';
import type { Lamp, MapDef, Poster, Vec3 } from '../types.ts';
import { FACE, UPPER, type Side } from './print_works_build.ts';
import { machines } from './print_works_machines.ts';
import { props, spawns } from './print_works_props.ts';
import { shell } from './print_works_shell.ts';

const poster = (art: number, pos: Vec3, side: Side, height: number): Poster =>
  ({ art, pos, yaw: FACE[side], width: Math.round(height * 67) / 100, height });

/** How far a poster's centre sits from a wall's centre line. */
const OFF = 0.24;

const posters: Poster[] = [
  // Press hall, large enough to read from the far catwalk.
  poster(8, [-6.5, 7, -14 + OFF], 'south', 4),
  poster(0, [6.5, 7, -14 + OFF], 'south', 4),
  poster(4, [-12 + OFF, 7, 3], 'east', 4),
  poster(1, [12 - OFF, 7, 2], 'west', 4),
  poster(9, [6.5, 7, 12 - OFF], 'north', 4),
  poster(2, [-2.5, 2, 12 - OFF], 'north', 1.6),
  // Paper store and ink room
  poster(2, [-28 + OFF, 2.1, -6.5], 'east', 1.8),
  poster(3, [-19.5, 2.3, 2 - OFF], 'north', 1.8),
  poster(5, [-19.6, 2.5, 2 + OFF], 'south', 2),
  poster(4, [-12 - OFF, 2.5, 14], 'west', 2),
  // Canteen
  poster(5, [-12 + OFF, 2, -16.3], 'east', 1.6),
  poster(6, [12 - OFF, 2, -17], 'west', 1.6),
  poster(9, [2.5, 2, -14 - OFF], 'north', 1.6),
  // Offices
  poster(1, [23.5, 2, -14 + OFF], 'south', 1.6),
  poster(3, [12 + OFF, 2, -5.5], 'east', 1.6),
  poster(8, [24, 2, -14 - OFF], 'north', 1.6),
  poster(7, [21, UPPER + 1.9, -14 + OFF], 'south', 2),
  poster(0, [20, UPPER + 1.9, -14 - OFF], 'north', 2),
  // Dispatch and yard
  poster(6, [-12 + OFF, 2.4, 14.8], 'east', 1.8),
  poster(8, [9, 2.1, 24 - OFF], 'north', 1.6),
  poster(7, [12 + OFF, 2.6, 13.4], 'east', 2.2),
  poster(2, [28 - OFF, 3.2, 19], 'west', 2.4),
  poster(0, [18.5, 3.4, 24 - OFF], 'north', 2.6),
];

const WARM = '#ffd08a';
const lamp = (x: number, y: number, z: number, intensity: number, range: number, color = WARM): Lamp =>
  ({ pos: [x, y - 0.15, z], color, intensity, range });

const lamps: Lamp[] = [
  // Low rooms first: they get no sun.
  lamp(-5, 2.45, -18, 20, 12), lamp(5, 2.45, -18, 20, 12), lamp(-20, 2.45, -20.5, 18, 12),
  lamp(20, 2.45, -19, 22, 13), lamp(17, 2.45, -6, 20, 12), lamp(23, 2.45, -6, 20, 12),
  lamp(-6.5, 7, -7, 22, 15), lamp(6.5, 7, -7, 22, 15), lamp(-6.5, 7, 5, 22, 15), lamp(6.5, 7, 5, 22, 15),
  lamp(-19.5, 5.2, 13, 20, 14, '#bfe8d8'), lamp(-20.2, 5.2, -9, 20, 14), lamp(0, 5.2, 18.5, 18, 13),
];

export const printWorks: MapDef = {
  id: 'print_works',
  name: 'The Print Works',
  tagline: 'The truth, in triplicate',
  description:
    'A paper-choked poster press, mid-deadline. Hide among the reels and ink drums, slip along the catwalks, or sit very still in the Slogan Department.',
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: '#f6d493', fog: '#efcf97', fogNear: 45, fogFar: 150,
    sunColor: '#ffe3ae', sunIntensity: 2.3, sunDir: [0.45, 1, 0.3],
    ambientSky: '#dfe3d0', ambientGround: '#8a6444', ambientIntensity: 1.05,
  },
  bounds: { min: [-28.2, -1, -24.2], max: [28.2, 10.3, 24.2] },
  killY: -5,
  pieces: [...shell(), ...machines()],
  props,
  posters,
  lamps,
  spawns,
  suggestedPlayers: [6, 16],
};
