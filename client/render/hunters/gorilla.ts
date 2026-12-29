/** The Gorilla: short legs, a barrel chest, one long arm and an inspector's cap a size too small. */
import * as THREE from 'three';
import { PERSON } from '../../../shared/constants.ts';
import { INK } from '../../../shared/palette.ts';
import { armband, armbandPlate, ball, box, fuse, type HunterKit, lathe, placed, type Plate, rig, STAMP } from './kit.ts';

const FUR = INK.black, SKIN = INK.brown;

const kit: HunterKit = {
  poster: {
    rig: rig(0.6, 1.36, 0.14),
    limbs: {
      torso: [
        box([0.46, 0.62, 0.34], [0, 0.42, 0], FUR, { taper: 1.3 }),
        box([0.44, 0.26, 0.32], [0, 0.0, 0], FUR),
        ball([0.56, 0.3, 0.42], [0, 0.72, -0.04], FUR),
        // The silver back, and the bare chest.
        box([0.4, 0.4, 0.03], [0, 0.46, -0.205], INK.grey, { taper: 1.2 }),
        box([0.4, 0.22, 0.03], [0, 0.56, 0.212], SKIN, { taper: 1.1 }),
        box([0.02, 0.2, 0.035], [0, 0.56, 0.214], FUR),
      ],
      head: [
        box([0.3, 0.28, 0.3], [0, 0.14, 0.04], FUR, { taper: 0.8 }),
        box([0.29, 0.05, 0.07], [0, 0.2, 0.2], FUR),
        box([0.22, 0.1, 0.04], [0, 0.13, 0.2], SKIN),
        box([0.035, 0.03, 0.02], [-0.055, 0.155, 0.222], INK.mustard),
        box([0.035, 0.03, 0.02], [0.055, 0.155, 0.222], INK.mustard),
        box([0.2, 0.12, 0.1], [0, 0.05, 0.22], SKIN, { taper: 0.85 }),
        box([0.03, 0.02, 0.02], [-0.03, 0.08, 0.272], FUR),
        box([0.03, 0.02, 0.02], [0.03, 0.08, 0.272], FUR),
        box([0.12, 0.012, 0.02], [0, 0.03, 0.272], FUR),
        box([0.05, 0.08, 0.04], [-0.16, 0.14, 0.04], SKIN),
        box([0.05, 0.08, 0.04], [0.16, 0.14, 0.04], SKIN),
        // The cap.
        box([0.2, 0.06, 0.2], [0, 0.31, 0.03], INK.red),
        box([0.21, 0.025, 0.21], [0, 0.285, 0.03], INK.mustard),
        box([0.17, 0.02, 0.09], [0, 0.28, 0.16], INK.black),
      ],
      armL: [
        box([0.19, 0.44, 0.21], [0, -0.17, 0], FUR),
        box([0.21, 0.4, 0.23], [0, -0.56, 0.02], FUR, { taper: 0.82 }),
        box([0.17, 0.14, 0.2], [0, -0.82, 0.03], SKIN),
        armband(0.2, 0.22),
      ],
      armR: [
        box([0.19, 0.32, 0.21], [0, -0.11, 0], FUR),
        box([0.2, 0.26, 0.22], [0, -0.39, 0], FUR, { taper: 0.85 }),
        box([0.16, 0.12, 0.18], [0, -0.57, 0], SKIN),
        ...STAMP,
      ],
      leg: [
        box([0.21, 0.36, 0.25], [0, -0.16, 0], FUR),
        box([0.17, 0.2, 0.2], [0, -0.42, 0], FUR),
        box([0.2, 0.08, 0.32], [0, -0.56, 0.05], SKIN),
      ],
    },
    hand: [
      box([0.15, 0.16, 0.17], [0, -0.14, 0.1], SKIN, { rot: [0.3, 0, 0] }),
      box([0.21, 0.21, 0.5], [0.03, -0.26, 0.42], FUR, { rot: [0.4, -0.08, 0] }),
    ],
  },
  real: {
    // Somebody in a gorilla suit: a body dyed to black fur, under a mask.
    body: 'gorilla',
    clips: 'm',
    plates(at) {
      const head = at('Head'), neck = at('Neck');
      const top = PERSON.height;
      // The skull fills the space from the collar to just under the cap.
      const cy = (neck.y + top - 0.05) / 2 + 0.02, ry = (top - 0.05 - neck.y) / 2 - 0.01;
      const z = head.z + 0.02;
      const fur: THREE.BufferGeometry[] = [
        placed(new THREE.SphereGeometry(1, 20, 14), [0, cy, z], [0, 0, 0], [0.125, ry, 0.14]),
        // Brow ridge, crest and the hump of the neck.
        placed(new THREE.CapsuleGeometry(0.032, 0.15, 4, 12), [0, cy + ry * 0.28, z + 0.115], [0, 0, Math.PI / 2]),
        placed(new THREE.SphereGeometry(1, 16, 10), [0, neck.y + 0.01, neck.z - 0.03], [0, 0, 0], [0.19, 0.085, 0.13]),
      ];
      const skin: THREE.BufferGeometry[] = [
        placed(new THREE.SphereGeometry(1, 16, 12), [0, cy - ry * 0.02, z + 0.085], [0, 0, 0], [0.085, ry * 0.5, 0.06]),
        placed(new THREE.SphereGeometry(1, 16, 12), [0, cy - ry * 0.45, z + 0.115], [0, 0, 0], [0.075, ry * 0.36, 0.065]),
        placed(new THREE.SphereGeometry(1, 10, 8), [-0.125, cy, z], [0, 0, 0], [0.02, 0.035, 0.025]),
        placed(new THREE.SphereGeometry(1, 10, 8), [0.125, cy, z], [0, 0, 0], [0.02, 0.035, 0.025]),
      ];
      const dark = [-0.022, 0.022].map((x) => placed(new THREE.SphereGeometry(0.012, 8, 6), [x, cy - ry * 0.32, z + 0.172]));
      const eyes = [-0.045, 0.045].map((x) => placed(new THREE.SphereGeometry(0.014, 10, 8), [x, cy + ry * 0.12, z + 0.128]));
      const cap = top - 0.055;
      // The suit's padding: a barrel chest and a belly.
      const spine = at('Spine1'), shoulders = at('L_UpperArm'), pelvis = at('Pelvis');
      const padding = fuse([
        placed(new THREE.SphereGeometry(1, 20, 14), [0, shoulders.y - 0.12, spine.z], [0, 0, 0], [0.225, 0.2, 0.185]),
        placed(new THREE.SphereGeometry(1, 20, 14), [0, (pelvis.y + spine.y) / 2 + 0.03, spine.z + 0.015], [0, 0, 0], [0.2, 0.2, 0.18]),
      ]);
      const pecs = placed(new THREE.SphereGeometry(1, 18, 12), [0, shoulders.y - 0.1, spine.z + 0.1], [0, 0, 0], [0.16, 0.12, 0.1]);
      const plates: Plate[] = [
        { bone: 'Head', geometry: fuse(fur), color: '#15110e', kind: 'matte' },
        { bone: 'Head', geometry: fuse(skin), color: '#2c2521', kind: 'matte' },
        { bone: 'Spine1', geometry: padding, color: '#15110e', kind: 'matte' },
        { bone: 'Spine2', geometry: pecs, color: '#2c2521', kind: 'matte' },
        { bone: 'Head', geometry: fuse(dark), color: '#0b0908', kind: 'matte' },
        { bone: 'Head', geometry: fuse(eyes), color: '#6b4a1e', kind: 'gloss' },
        { bone: 'Head', geometry: placed(lathe([[0, 0], [0.085, 0], [0.09, 0.012], [0.092, 0.05], [0, 0.055]], 20), [0, cap, z]), color: '#b3261e', kind: 'matte' },
        { bone: 'Head', geometry: placed(lathe([[0.086, 0], [0.093, 0], [0.093, 0.016], [0.086, 0.016]], 20), [0, cap, z]), color: '#c79a3a', kind: 'matte' },
        { bone: 'Head', geometry: placed(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 16, 1, false, -0.9, 1.8), [0, cap + 0.004, z + 0.05]), color: '#111111', kind: 'gloss' },
        armbandPlate(at, 0.066),
      ];
      return plates;
    },
    hand: {
      glove: { color: '#221c19', roughness: 0.7 },
      cuff: { color: '#15110e', roughness: 1 },
      sleeve: { color: '#15110e', roughness: 1 },
    },
  },
};

export default kit;
