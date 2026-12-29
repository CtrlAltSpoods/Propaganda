/** The Constable: black tunic, silver buttons and a tall helmet. */
import { INK } from '../../../shared/palette.ts';
import { armband, armbandPlate, ball, box, cyl, type HunterKit, rig, type Shaped, STAMP } from './kit.ts';

const metal = { surface: 'metal' as const };
const TUNIC = INK.black;

const arm = (): Shaped[] => [
  box([0.13, 0.56, 0.15], [0, -0.24, 0], TUNIC),
  box([0.135, 0.03, 0.155], [0, -0.47, 0], INK.cream),
  box([0.11, 0.1, 0.12], [0, -0.57, 0], INK.cream),
];

const kit: HunterKit = {
  poster: {
    // A short neck leaves room for the helmet under the same height as everyone else.
    rig: rig(0.84, 1.36),
    limbs: {
      torso: [
        box([0.46, 0.58, 0.27], [0, 0.31, 0], TUNIC),
        box([0.5, 0.32, 0.3], [0, -0.1, 0], TUNIC),
        box([0.48, 0.06, 0.29], [0, 0.08, 0], INK.cream),
        box([0.08, 0.07, 0.02], [0, 0.08, 0.15], INK.steel, metal),
        box([0.3, 0.05, 0.28], [0, 0.565, 0], TUNIC),
        ...[0.2, 0.32, 0.44].map((y) => box([0.04, 0.04, 0.02], [0, y, 0.14], INK.steel, metal)),
        // Badge, whistle chain and a radio on the shoulder.
        box([0.07, 0.08, 0.02], [-0.13, 0.42, 0.14], INK.steel, metal),
        box([0.012, 0.012, 0.02], [0.06, 0.4, 0.14], INK.steel, metal),
        box([0.1, 0.012, 0.02], [0.11, 0.44, 0.14], INK.steel, { ...metal, rot: [0, 0, 0.5] }),
        box([0.07, 0.1, 0.05], [0.15, 0.5, 0.13], INK.charcoal),
      ],
      head: [
        box([0.26, 0.24, 0.25], [0, 0.14, 0], INK.paper),
        box([0.05, 0.06, 0.05], [0, 0.12, 0.14], INK.paper),
        box([0.04, 0.04, 0.02], [-0.06, 0.17, 0.127], INK.black),
        box([0.04, 0.04, 0.02], [0.06, 0.17, 0.127], INK.black),
        box([0.1, 0.06, 0.1], [0, 0, 0], INK.paper),
        box([0.16, 0.035, 0.03], [0, 0.075, 0.135], INK.darkBrown),
        // The helmet: brim, dome, badge and boss.
        cyl([0.37, 0.03, 0.39], [0, 0.245, 0.01], TUNIC, { seg: 10 }),
        cyl([0.3, 0.115, 0.3], [0, 0.3175, 0], TUNIC, { seg: 10, taper: 0.55 }),
        cyl([0.31, 0.025, 0.31], [0, 0.272, 0], INK.steel, { seg: 10, ...metal }),
        box([0.09, 0.09, 0.02], [0, 0.31, 0.125], INK.steel, { ...metal, rot: [-0.45, 0, 0] }),
        ball([0.06, 0.03, 0.06], [0, 0.375, 0], INK.steel, metal),
        box([0.27, 0.02, 0.02], [0, 0.02, 0.1], TUNIC),
      ],
      armL: [...arm(), armband()],
      armR: [...arm(), ...STAMP],
      leg: [box([0.17, 0.72, 0.2], [0, -0.38, 0], INK.charcoal), box([0.19, 0.1, 0.28], [0, -0.79, 0.03], INK.black)],
    },
    hand: [
      box([0.12, 0.14, 0.15], [0, -0.14, 0.1], INK.cream, { rot: [0.3, 0, 0] }),
      box([0.15, 0.15, 0.5], [0.03, -0.24, 0.4], TUNIC, { rot: [0.4, -0.08, 0] }),
      box([0.16, 0.16, 0.05], [0.02, -0.17, 0.2], INK.cream, { rot: [0.4, -0.08, 0] }),
      box([0.04, 0.04, 0.02], [0.02, -0.07, 0.3], INK.steel, { ...metal, rot: [0.4, -0.08, 0] }),
    ],
  },
  real: {
    body: 'police',
    clips: 'm',
    plates: (at) => [armbandPlate(at, 0.062)],
    hand: {
      glove: { color: '#141414', roughness: 0.5 },
      cuff: { color: '#c9ccd0', roughness: 0.35, metalness: 1 },
      sleeve: { color: '#15171c', roughness: 0.95 },
    },
  },
};

export default kit;
