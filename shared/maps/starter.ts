import { INK } from '../palette.ts';
import type { MapDef, MapPiece, Vec3 } from '../types.ts';

/** A plain walled room, standing in until a map's real layout exists. */
export function starterMap(meta: Pick<MapDef, 'id' | 'name' | 'tagline' | 'description'>): MapDef {
  const box = (size: Vec3, pos: Vec3, color: string): MapPiece => ({ shape: 'box', size, pos, color });
  const ids = ['crate', 'barrel', 'chair', 'armchair', 'mailbox', 'potted_plant', 'radio', 'bench', 'globe', 'table'];
  return {
    ...meta,
    look: {
      skyTop: INK.teal, skyHorizon: INK.cream, fog: INK.cream, fogNear: 30, fogFar: 120,
      sunColor: '#fff0cf', sunIntensity: 2.2, sunDir: [0.5, 1, 0.35],
      ambientSky: INK.sky, ambientGround: INK.brown, ambientIntensity: 0.9,
    },
    bounds: { min: [-12, -2, -12], max: [12, 8, 12] },
    killY: -5,
    pieces: [
      box([24, 1, 24], [0, -0.5, 0], INK.tan),
      box([24, 4, 0.5], [0, 2, -12], INK.red),
      box([24, 4, 0.5], [0, 2, 12], INK.red),
      box([0.5, 4, 24], [-12, 2, 0], INK.cream),
      box([0.5, 4, 24], [12, 2, 0], INK.cream),
      { shape: 'wedge', size: [3, 1.5, 4], pos: [6, 0.75, -4], color: INK.navy },
    ],
    props: ids.map((prop, i) => ({
      prop, pos: [-8 + (i % 5) * 3, 0, 3 + Math.floor(i / 5) * 4] as Vec3, yaw: i * 0.7, optional: i % 4 === 3,
    })),
    posters: [{ pos: [0, 2, -11.7], yaw: 0, width: 1.6, height: 2.4, art: 0 }],
    lamps: [],
    spawns: {
      props: [-6, -2, 2, 6].map((x) => ({ pos: [x, 0, 0] as Vec3, yaw: Math.PI })),
      hunters: [-3, 0, 3].map((x) => ({ pos: [x, 0, -10] as Vec3, yaw: Math.PI })),
    },
  };
}
