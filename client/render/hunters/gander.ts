/** The Gander: the goose from the logo, lampshade and all. */
import * as THREE from 'three';
import { PERSON } from '../../../shared/constants.ts';
import { INK } from '../../../shared/palette.ts';
import { ball, box, cone, cyl, fuse, type HunterKit, lathe, limb, placed, type Plate, rig, slab, STAMP } from './kit.ts';

const DOWN = INK.cream, SHADE = INK.paper, BILL = INK.orange;

const kit: HunterKit = {
  poster: {
    rig: rig(0.4, 1.43, 0.11),
    limbs: {
      torso: [
        // A pear: round below, narrowing to the neck.
        ball([0.62, 0.72, 0.68], [0, 0.38, -0.04], DOWN, { seg: 10 }),
        cyl([0.57, 0.52, 0.56], [0, 0.78, -0.02], DOWN, { taper: 0.42, lean: [0, 0.05], seg: 10 }),
        cone([0.32, 0.4, 0.14], [0, 0.2, -0.4], DOWN, { rot: [-1.05, 0, 0] }),
        ball([0.5, 0.46, 0.2], [0, 0.36, -0.22], SHADE),
        cyl([0.2, 0.12, 0.2], [0, 1.04, 0.035], DOWN, { taper: 0.85 }),
        // The hunters' red, as a neckerchief.
        cyl([0.25, 0.05, 0.25], [0, 1.0, 0.03], INK.red),
        cone([0.11, 0.14, 0.04], [0, 0.92, 0.16], INK.red, { rot: [Math.PI, 0, 0], seg: 4 }),
      ],
      head: [
        ball([0.27, 0.25, 0.3], [0, 0.085, 0.03], DOWN),
        cone([0.15, 0.3, 0.1], [0, 0.05, 0.3], BILL, { rot: [Math.PI / 2, 0, 0] }),
        box([0.1, 0.02, 0.14], [0, 0.015, 0.23], '#c9571a'),
        ball([0.055, 0.055, 0.03], [-0.108, 0.1, 0.1], INK.charcoal),
        ball([0.055, 0.055, 0.03], [0.108, 0.1, 0.1], INK.charcoal),
        // The lampshade, its two red bands, the finial and the pull cord.
        cyl([0.42, 0.17, 0.42], [0, 0.2, 0], INK.mustard, { taper: 0.52, seg: 10 }),
        cyl([0.43, 0.035, 0.43], [0, 0.13, 0], INK.red, { taper: 0.94, seg: 10 }),
        cyl([0.245, 0.03, 0.245], [0, 0.272, 0], INK.red, { taper: 0.92, seg: 10 }),
        ball([0.05, 0.045, 0.05], [0, 0.297, 0], INK.charcoal),
        cyl([0.012, 0.15, 0.012], [-0.19, 0.045, 0.04], INK.charcoal, { seg: 4 }),
        ball([0.04, 0.04, 0.04], [-0.19, -0.04, 0.04], INK.charcoal, { seg: 6 }),
      ],
      armL: [
        ball([0.24, 0.2, 0.26], [0.09, -0.02, 0], DOWN),
        ball([0.1, 0.66, 0.3], [0.02, -0.3, -0.03], DOWN),
        ball([0.08, 0.42, 0.22], [0.0, -0.5, -0.08], SHADE),
        box([0.11, 0.07, 0.27], [0.02, -0.14, -0.03], INK.red),
      ],
      armR: [
        ball([0.24, 0.2, 0.26], [-0.09, -0.02, 0], DOWN),
        ball([0.1, 0.62, 0.26], [-0.02, -0.28, 0], DOWN),
        box([0.11, 0.1, 0.11], [0, -0.58, 0.02], SHADE),
        ...STAMP,
      ],
      leg: [
        cyl([0.055, 0.38, 0.055], [0, -0.19, 0], BILL, { seg: 6 }),
        box([0.2, 0.04, 0.28], [0, -0.38, 0.08], BILL, { taper: 0.7 }),
      ],
    },
    hand: [
      box([0.13, 0.15, 0.15], [0, -0.14, 0.1], DOWN, { rot: [0.3, 0, 0] }),
      box([0.1, 0.24, 0.52], [0.03, -0.25, 0.4], DOWN, { rot: [0.4, -0.08, 0] }),
      box([0.105, 0.12, 0.42], [0.03, -0.34, 0.44], SHADE, { rot: [0.4, -0.08, 0] }),
    ],
  },
  real: {
    // A mascot costume: a body dyed to white fleece, under the goose's head and lampshade.
    body: 'gander',
    clips: 'm',
    plates(at) {
      const head = at('Head'), neck = at('Neck');
      const top = PERSON.height;
      const z = head.z + 0.015;
      // Head, shade and finial share the space between the collar and the top of the hit box.
      const shadeTop = top - 0.03, shadeLow = shadeTop - 0.15;
      const cy = shadeLow - 0.035;
      const down: THREE.BufferGeometry[] = [
        placed(new THREE.SphereGeometry(1, 20, 14), [0, cy, z], [0, 0, 0], [0.115, 0.105, 0.125]),
        limb(new THREE.Vector3(0, neck.y - 0.05, neck.z), new THREE.Vector3(0, cy - 0.04, z - 0.01), 0.1, 0.08, 18),
        // A tail.
      ];
      const pelvis = at('Pelvis'), chest = at('Spine1');
      // The costume's padded belly: an egg from the hips to the collar.
      const low = pelvis.y - 0.1, high = neck.y - 0.04;
      const belly = placed(new THREE.SphereGeometry(1, 22, 16), [0, (low + high) / 2, chest.z + 0.01], [0, 0, 0], [0.235, (high - low) / 2, 0.225]);
      const tail = placed(new THREE.ConeGeometry(0.11, 0.26, 14), [0, pelvis.y + 0.02, pelvis.z - 0.26], [-1.15, 0, 0], [1, 1, 0.55]);
      const bill = placed(new THREE.ConeGeometry(0.05, 0.19, 14), [0, cy - 0.015, z + 0.2], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
      const eyes = [-0.075, 0.075].map((x) => placed(new THREE.SphereGeometry(0.02, 10, 8), [x, cy + 0.025, z + 0.085]));
      const h = shadeTop - shadeLow;
      const shade = placed(lathe([[0.205, 0], [0.212, 0.004], [0.115, h - 0.004], [0.108, h], [0.1, h - 0.004], [0.198, 0.004]]), [0, shadeLow, z]);
      const bands = fuse([
        placed(lathe([[0.213, 0.004], [0.216, 0.008], [0.196, 0.04], [0.193, 0.036]]), [0, shadeLow, z]),
        placed(lathe([[0.131, h - 0.03], [0.134, h - 0.026], [0.119, h - 0.004], [0.116, h - 0.008]]), [0, shadeLow, z]),
      ]);
      const brass = fuse([
        placed(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 8), [0, shadeTop, z]),
        placed(new THREE.SphereGeometry(0.016, 10, 8), [0, shadeTop + 0.014, z]),
        placed(new THREE.CylinderGeometry(0.004, 0.004, 0.11, 6), [0.185, shadeLow - 0.05, z + 0.03]),
        placed(new THREE.SphereGeometry(0.014, 10, 8), [0.185, shadeLow - 0.11, z + 0.03]),
      ]);
      const scarf = placed(lathe([[0.09, 0], [0.108, 0.01], [0.104, 0.05], [0.086, 0.06]], 18), [0, neck.y - 0.045, neck.z]);
      const feet = (['L', 'R'] as const).map((s): Plate => {
        const foot = at(`${s}_Foot`), toe = at(`${s}_Toe0`);
        // Webbed feet worn over the shoes: a low dome, wide at the toes.
        const web = placed(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), [foot.x, 0.004, (foot.z + toe.z) / 2 + 0.035], [0, 0, 0], [0.085, foot.y + 0.035, 0.2]);
        return { bone: `${s}_Foot`, geometry: fuse([web, slab(0.2, 0.02, 0.16, [foot.x, 0.012, toe.z + 0.07])]), color: '#d9742a', kind: 'matte' };
      });
      return [
        { bone: 'Head', geometry: fuse(down), color: '#efe7d6', kind: 'matte' },
        { bone: 'Pelvis', geometry: tail, color: '#efe7d6', kind: 'matte' },
        { bone: 'Spine1', geometry: belly, color: '#efe7d6', kind: 'matte' },
        { bone: 'Head', geometry: bill, color: '#e0761f', kind: 'gloss' },
        { bone: 'Head', geometry: fuse(eyes), color: '#141212', kind: 'gloss' },
        { bone: 'Head', geometry: shade, color: '#dba640', kind: 'matte' },
        { bone: 'Head', geometry: bands, color: '#b3261e', kind: 'matte' },
        { bone: 'Head', geometry: brass, color: '#2b2726', kind: 'gloss' },
        { bone: 'Neck', geometry: scarf, color: '#b3261e', kind: 'matte' },
        ...feet,
      ];
    },
    hand: {
      glove: { color: '#efe7d6', roughness: 0.95 },
      cuff: { color: '#b3261e', roughness: 0.9 },
      sleeve: { color: '#efe7d6', roughness: 0.98 },
    },
  },
};

export default kit;
