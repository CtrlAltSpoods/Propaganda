/**
 * Port Compliance: a working harbour, and the largest built-in map.
 *
 * North is -Z. Warehouse, customs house and cannery stand along a back lane;
 * container yards and a square lie between them and the quay at z = 0. The
 * basin beyond is at low tide by decree, so its bed (y = -2.4) is one more way
 * round, under the pier, past the trawler and into the ship's hold. Quays and
 * a breakwater close the loop round the basin. Seven ways lead up from it.
 *
 * The bounds stay under 12,000 square metres, where bot navigation would need
 * a coarser grid. Lamps are few and indoors, because low quality draws four.
 */
import { BED, BRIDGE, DECK, HarbourBuilder, HOLD, LOFT, TRAWLER, UP } from './harbour_build.ts';
import { HARBOUR_PROPS } from './harbour_props.ts';
import { ground, outerQuays, pier, ship, westBasin, yard } from './harbour_quay.ts';
import { cannery, customsHouse, streets, warehouse } from './harbour_town.ts';
import { INK } from '../palette.ts';
import type { Lamp, MapDef, Poster, Spawn } from '../types.ts';

const rad = (degrees: number) => (degrees * Math.PI) / 180;

const b = new HarbourBuilder();
ground(b);
streets(b);
warehouse(b);
customsHouse(b);
cannery(b);
yard(b);
pier(b);
ship(b);
westBasin(b);
outerQuays(b);

const WARM = '#ffd9a0', COOL = '#d8efe6';
const lamps: Lamp[] = [];
/** A hanging lamp; `ceiling` is where its rod starts. */
function hang(x: number, z: number, ceiling: number, drop: number, intensity: number, range: number, color = WARM): void {
  b.pendant(x, z, ceiling, drop);
  lamps.push({ pos: [x, ceiling - drop - 0.45, z], color, intensity, range });
}
// Crate Hall
hang(-38, -24.2, 8, 2.6, 26, 17);
hang(-27, -20.5, 8, 2.6, 24, 16);
hang(-42.5, -34.5, UP - 0.3, 0.5, 9, 10);
hang(-26, -34.5, UP - 0.3, 0.5, 9, 10);
hang(-35, -34.5, 8, 1.2, 14, 13);
// Customs House
hang(-6, -25.4, UP - 0.3, 0.5, 11, 12);
hang(6, -25.4, UP - 0.3, 0.5, 11, 12);
hang(-7.4, -33.6, UP - 0.3, 0.5, 9, 10);
hang(7.4, -34.6, UP - 0.3, 0.5, 9, 10, COOL);
hang(0, -23.4, 8, 1.1, 14, 14);
hang(-7.4, -33.6, 8, 1.1, 11, 11);
hang(7.4, -33.6, 8, 1.1, 11, 11);
// Cannery
hang(29, -23.6, 7.4, 2.4, 24, 16);
hang(42.5, -22, 7.4, 2.4, 18, 14);
hang(43, -32, LOFT - 0.3, 0.4, 9, 10, COOL);
hang(43, -32, 7.4, 1.2, 12, 12);
// Pub, ship, lighthouse, Fog Bureau
hang(-10.6, 27, 3.3, 0.6, 12, 12);
hang(29.4, 13.6, DECK - 0.3, 0.4, 12, 13);
hang(31.4, 12.8, BRIDGE - 0.2, 0.4, 8, 8);
hang(-47, 37.2, 3.8, 0.6, 9, 8);
hang(10, 37.6, 3, 0.4, 9, 9);

/** Centre, degrees it faces from +Z towards +X, art, height. */
const poster = (x: number, y: number, z: number, turn: number, art: number, height = 2.1): Poster => ({
  pos: [x, y, z], yaw: rad(turn), width: height * 0.7, height, art,
});

const posters: Poster[] = [
  // Warehouse front and side
  poster(-33, 2.2, -16.78, 0, 2, 2.6), poster(-44, 2.2, -16.78, 0, 8, 2.6), poster(-21.78, 2.2, -21.5, 90, 0, 2.6), poster(-21.78, 2.2, -34, 90, 3, 2.4),
  poster(-34, 6, -37.78, 0, 3), poster(-24.1, 1.9, -30.98, 0, 9, 1.6),
  // Customs House
  poster(-2.8, 1.9, -18.78, 0, 5, 1.9), poster(2.8, 1.9, -18.78, 0, 4, 1.9), poster(12.22, 2.2, -29, 90, 1, 2.4), poster(-12.22, 2.2, -29, -90, 6, 2.4),
  poster(-4.6, 1.9, -27.83, 0, 2, 1.8), poster(4.6, 1.9, -27.83, 0, 0, 1.8), poster(-10.1, 5.9, -27.83, 0, 8, 1.8), poster(7.4, 6, -37.78, 0, 4, 1.8),
  // Cannery
  poster(22, 2.2, -17.78, 0, 9, 2.4), poster(45, 2.2, -17.78, 0, 6, 2.6), poster(19.78, 2.2, -23, -90, 7, 2.6), poster(19.78, 2.2, -35, -90, 2, 2.4), poster(20.22, 2, -22.4, 90, 6, 1.8),
  // Sea walls
  poster(-32, 1.5, 39.98, 180, 0), poster(-16, 1.5, 39.98, 180, 5), poster(-4, 1.5, 39.98, 180, 1), poster(17, 1.5, 39.98, 180, 7), poster(28, 1.5, 39.98, 180, 8), poster(44, 1.5, 39.98, 180, 4),
  poster(-49.98, 1.5, 26, 90, 3), poster(49.98, 1.5, 12, -90, 0), poster(49.98, 1.5, 27, -90, 9), poster(49.98, 1.5, 34, -90, 5),
  // Pub and mess room
  poster(-6.18, 1.9, 29.2, -90, 5, 1.6), poster(-5.82, 1.9, 24.2, 90, 2, 1.6), poster(28.12, 3, 10.6, 90, 5, 1.3),
  // Back lane
  poster(-10, 2.2, -39.98, 0, 1, 2.4), poster(26, 2.2, -39.98, 0, 4, 2.4), poster(-38, 2.2, -39.98, 0, 7, 2.4),
];

/** Standing at x/z, looking towards a point. */
function facing(x: number, y: number, z: number, lookX: number, lookZ: number): Spawn {
  return { pos: [x, y, z], yaw: Math.atan2(x - lookX, z - lookZ) };
}

export const harbour: MapDef = {
  id: 'harbour',
  name: 'Port Compliance',
  tagline: 'The tide is out by decree',
  description:
    'A big harbour for full rooms: a warehouse, a customs house, a cannery, a cargo ship you can search and a sea bed you can walk on. Declare everything. Especially yourself.',
  look: {
    style: 'poster',
    skyTop: INK.teal, skyHorizon: '#f6dca6', fog: '#eed9ad', fogNear: 60, fogFar: 210,
    sunColor: '#ffe6b4', sunIntensity: 2.5, sunDir: [-0.55, 0.9, 0.55],
    ambientSky: INK.cream, ambientGround: INK.tan, ambientIntensity: 1.05,
  },
  bounds: { min: [-51, -3, -41], max: [51, 17, 41] },
  killY: -7,
  pieces: b.pieces,
  props: HARBOUR_PROPS,
  posters,
  lamps,
  spawns: {
    props: [
      facing(-36, 0, -24.3, -36, -17), facing(-33, UP, -34, -33, -20), facing(-7.4, 0, -30.6, -7, -20), facing(8, UP, -30, 8, -20),
      facing(30, 0, -24, 30, -10), facing(43, 0, -30, 43, -20), facing(-20.5, 0, -8, 0, -5), facing(26, 0, -17, 20, 0),
      facing(-10, 0, 12, -10, 30), facing(-10.6, 0, 26.4, -10, 20), facing(20, DECK, 8.6, 20, 0), facing(24, HOLD, 13.6, 14, 13),
      facing(-44.4, 0, 13, -20, 13), facing(-32, BED, 17.4, -20, 20), facing(24, 0, 36.4, 24, 20), facing(48, 0, 20, 30, 20),
    ],
    hunters: [-5.4, -3.6, -1.8, 0, 1.8, 3.6].map((x) => facing(x, 0, -13, x, 0))
      .concat([facing(-2.7, 0, -14.8, -2.7, 0), facing(2.7, 0, -14.8, 2.7, 0)]),
  },
  suggestedPlayers: [10, 16],
};

/** Kept for the test: a point in every area, by name. */
export const HARBOUR_PLACES: Record<string, [number, number, number]> = {
  crateHall: [-44, 0, -23], sackStore: [-42, 0, -35], sorting: [-34, 0, -35], nightWatch: [-26, 0, -33.5], mezzanine: [-33, UP, -33.5],
  customsHall: [0, 0, -25.5], confiscated: [-7, 0, -30], baggage: [8, 0, -30], customsStairs: [-1.7, 2, -31.5], landing: [-1.5, UP, -36.2],
  radioRoom: [0, UP, -23], archive: [-5.4, UP, -30.5], harbourmaster: [5, UP, -31], balcony: [0, UP, -17.6],
  packing: [29, 0, -23], vats: [34.5, 0, -35], coldStore: [43, 0, -31], quotaOffice: [43, LOFT, -31], catwalk: [32, LOFT, -31.8],
  backLane: [0, 0, -39], westLane: [-49, 0, -30], eastLane: [49, 0, -30], weighbridge: [16.8, 0, -28], kiosk: [9.5, 0, -7.9],
  westContainer: [-32, 0.1, -11.7], eastContainer: [40, 0.1, -11.7], pier: [-10, 0, 8], pub: [-11, 0, 26], underPier: [-10, BED, 10],
  hold: [20, HOLD, 14], mess: [30.5, DECK, 12.6], bridge: [32, BRIDGE, 12.4], bow: [6, DECK - 0.02, 14.4], aftDeck: [36, DECK, 12],
  trawler: [-28, TRAWLER, 10.4], wheelhouse: [-33.6, TRAWLER, 11.2], beach: [-29, -2.05, 25], slipway: [43, -1.2, 9],
  eastBed: [39, BED, 24], shed: [-48, 0, 5.4], keeper: [-46.4, 0, 37.2], gallery: [-49.2, UP, 36], fogBureau: [10, 0, 37.6], eastQuay: [48, 0, 24],
};
