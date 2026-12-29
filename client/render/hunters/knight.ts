/** The Night Watch: an empty suit of armour with a red plume. */
import * as THREE from 'three';
import { PERSON } from '../../../shared/constants.ts';
import { INK } from '../../../shared/palette.ts';
import { armband, armbandPlate, ball, box, cyl, fuse, type HunterKit, type Joints, lathe, limb, placed, type Plate, rig, type Shaped, slab, STAMP } from './kit.ts';

const metal = { surface: 'metal' as const };
const STEEL = INK.steel, TRIM = INK.mustard, MAIL = INK.charcoal;

/** `inward` is the side of the body: the shoulder guard leans that way, to stay inside the hit box. */
const arm = (inward: number): Shaped[] => [
  ball([0.2, 0.18, 0.24], [inward * 0.03, 0.02, 0], STEEL, metal),
  box([0.12, 0.26, 0.14], [0, -0.17, 0], MAIL),
  ball([0.14, 0.12, 0.16], [0, -0.31, 0], TRIM, metal),
  cyl([0.135, 0.2, 0.145], [0, -0.43, 0], STEEL, { ...metal, taper: 1.15 }),
  box([0.12, 0.1, 0.14], [0, -0.57, 0], STEEL, metal),
];

const STEEL_REAL = '#b4b9be', BRASS = '#b8923f', MAIL_REAL = '#33363a';

function limbs(at: Joints): Plate[] {
  const out: Plate[] = [];
  for (const s of ['L', 'R'] as const) {
    const [shoulder, elbow, wrist] = [at(`${s}_UpperArm`), at(`${s}_Forearm`), at(`${s}_Hand`)];
    const [hip, knee, ankle, toe] = [at(`${s}_Thigh`), at(`${s}_Calf`), at(`${s}_Foot`), at(`${s}_Toe0`)];
    const along = wrist.clone().sub(elbow).normalize();
    const steel = (bone: string, geometry: THREE.BufferGeometry): Plate => ({ bone: `${s}_${bone}`, geometry, color: STEEL_REAL, kind: 'metal' });
    const brass = (bone: string, p: THREE.Vector3, r: number): Plate => ({ bone: `${s}_${bone}`, geometry: placed(new THREE.SphereGeometry(r, 14, 10), p.toArray()), color: BRASS, kind: 'metal' });
    out.push(
      // Shoulder guard, mail sleeve, elbow cop, vambrace and gauntlet.
      steel('UpperArm', placed(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), shoulder.clone().lerp(elbow, 0.08).toArray(), [0, 0, 0], [0.085, 0.08, 0.095])),
      { bone: `${s}_UpperArm`, geometry: limb(shoulder, elbow, 0.042), color: MAIL_REAL, kind: 'gloss' },
      brass('Forearm', elbow, 0.052),
      steel('Forearm', limb(elbow.clone().lerp(wrist, 0.14), wrist, 0.052, 0.042)),
      steel('Hand', fuse([
        limb(wrist.clone().addScaledVector(along, -0.02), wrist.clone().addScaledVector(along, 0.03), 0.05, 0.046),
        placed(new THREE.BoxGeometry(0.1, 0.035, 0.085), wrist.clone().addScaledVector(along, 0.07).toArray()),
      ])),
      // Thigh plate, knee, greave and a pointed shoe.
      steel('Thigh', limb(hip.clone().lerp(knee, 0.08), knee, 0.078, 0.06)),
      brass('Calf', knee.clone().add(new THREE.Vector3(0, 0, 0.012)), 0.062),
      steel('Calf', limb(knee.clone().lerp(ankle, 0.12), ankle, 0.062, 0.048)),
      steel('Foot', fuse([
        slab(0.1, ankle.y + 0.015, 0.2, [ankle.x, (ankle.y + 0.015) / 2, (ankle.z + toe.z) / 2 - 0.01]),
        placed(new THREE.ConeGeometry(0.05, 0.12, 4), [ankle.x, 0.03, toe.z + 0.1], [Math.PI / 2, Math.PI / 4, 0], [1, 1, 0.6]),
      ])),
    );
  }
  return out;
}

const kit: HunterKit = {
  poster: {
    rig: rig(0.84, 1.4),
    limbs: {
      torso: [
        box([0.42, 0.5, 0.26], [0, 0.34, 0], STEEL, { ...metal, taper: 1.1 }),
        box([0.03, 0.46, 0.03], [0, 0.34, 0.15], TRIM, metal),
        cyl([0.27, 0.07, 0.27], [0, 0.58, 0], STEEL, metal),
        box([0.4, 0.07, 0.27], [0, 0.07, 0], INK.brown),
        box([0.07, 0.08, 0.02], [0, 0.07, 0.14], TRIM, metal),
        // The skirt of plates, and mail showing under it.
        box([0.5, 0.24, 0.31], [0, -0.07, 0], STEEL, { ...metal, taper: 0.84 }),
        box([0.44, 0.08, 0.27], [0, -0.21, 0], MAIL),
      ],
      head: [
        cyl([0.3, 0.29, 0.3], [0, 0.145, 0], STEEL, { ...metal, taper: 0.82 }),
        box([0.21, 0.028, 0.03], [0, 0.17, 0.132], INK.black),
        box([0.03, 0.22, 0.03], [0, 0.13, 0.142], TRIM, metal),
        ...[-0.05, 0.05].flatMap((x) => [0.06, 0.1].map((y) => box([0.02, 0.02, 0.02], [x, y, 0.14], INK.black))),
        cyl([0.31, 0.03, 0.31], [0, 0.015, 0], TRIM, metal),
        // The crest and the plume, swept back to stay under the height everyone shares.
        box([0.035, 0.03, 0.28], [0, 0.3, -0.01], TRIM, metal),
        box([0.07, 0.09, 0.2], [0, 0.28, -0.2], INK.red, { rot: [-0.55, 0, 0], taper: 0.6 }),
        box([0.06, 0.16, 0.08], [0, 0.17, -0.27], INK.red, { taper: 1.3 }),
      ],
      armL: [...arm(1), armband(0.13, 0.15)],
      armR: [...arm(-1), ...STAMP],
      leg: [
        box([0.17, 0.36, 0.2], [0, -0.2, 0], STEEL, metal),
        ball([0.17, 0.13, 0.2], [0, -0.4, 0.02], TRIM, metal),
        box([0.16, 0.32, 0.19], [0, -0.58, 0], STEEL, { ...metal, taper: 1.12 }),
        box([0.18, 0.1, 0.3], [0, -0.79, 0.04], STEEL, { ...metal, taper: 0.8 }),
      ],
    },
    hand: [
      box([0.12, 0.14, 0.15], [0, -0.14, 0.1], STEEL, { rot: [0.3, 0, 0], ...metal }),
      box([0.14, 0.14, 0.5], [0.03, -0.24, 0.4], STEEL, { rot: [0.4, -0.08, 0], ...metal }),
      box([0.16, 0.16, 0.06], [0.02, -0.17, 0.2], TRIM, { rot: [0.4, -0.08, 0], ...metal }),
    ],
  },
  real: {
    // Nothing to download: plates on the skeleton, with nobody inside.
    body: null,
    clips: 'm',
    plates(at) {
      const head = at('Head'), neck = at('Neck'), spine = at('Spine'), pelvis = at('Pelvis'), shoulders = at('L_UpperArm');
      const top = PERSON.height;
      const z = head.z + 0.01;
      const helmLow = neck.y - 0.01, helmTop = top - 0.045, hh = helmTop - helmLow;
      const chestTop = shoulders.y + 0.03, chestLow = spine.y + 0.05;
      const cy = (chestTop + chestLow) / 2, ry = (chestTop - chestLow) / 2 + 0.03;
      const wide = Math.min(0.19, shoulders.x - 0.03);
      const helm = lathe([[0.09, 0], [0.118, 0.03], [0.122, hh * 0.55], [0.11, hh * 0.78], [0.07, hh * 0.94], [0, hh]], 24);
      return [
        { bone: 'Head', geometry: placed(helm, [0, helmLow, z]), color: STEEL_REAL, kind: 'metal' },
        { bone: 'Head', geometry: fuse([
          placed(new THREE.BoxGeometry(0.17, 0.016, 0.03), [0, helmLow + hh * 0.6, z + 0.11]),
          ...[-0.035, 0.035].flatMap((x) => [0.3, 0.4].map((f) => placed(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 8), [x, helmLow + hh * f, z + 0.115], [Math.PI / 2, 0, 0]))),
        ]), color: '#0c0c0d', kind: 'matte' },
        { bone: 'Head', geometry: fuse([
          placed(new THREE.BoxGeometry(0.014, hh * 0.5, 0.02), [0, helmLow + hh * 0.36, z + 0.117]),
          placed(new THREE.TorusGeometry(0.105, 0.012, 8, 24), [0, helmLow + 0.012, z], [Math.PI / 2, 0, 0]),
          placed(new THREE.BoxGeometry(0.016, 0.022, 0.2), [0, helmTop - 0.012, z - 0.01]),
        ]), color: BRASS, kind: 'metal' },
        // The plume falls down the back of the helmet.
        { bone: 'Head', geometry: fuse([
          placed(new THREE.SphereGeometry(1, 12, 10), [0, helmTop - 0.03, z - 0.12], [0.5, 0, 0], [0.028, 0.045, 0.07]),
          placed(new THREE.SphereGeometry(1, 12, 10), [0, helmTop - 0.1, z - 0.16], [1.2, 0, 0], [0.026, 0.035, 0.085]),
        ]), color: '#a3261d', kind: 'matte' },
        { bone: 'Neck', geometry: placed(lathe([[0.125, 0], [0.105, 0.03], [0.095, 0.07]], 20), [0, neck.y - 0.06, neck.z]), color: STEEL_REAL, kind: 'metal' },
        { bone: 'Spine2', geometry: placed(new THREE.SphereGeometry(1, 22, 16), [0, cy, spine.z + 0.005], [0, 0, 0], [wide, ry, 0.135]), color: STEEL_REAL, kind: 'metal' },
        { bone: 'Spine2', geometry: placed(new THREE.BoxGeometry(0.012, ry * 1.3, 0.02), [0, cy, spine.z + 0.132]), color: BRASS, kind: 'metal' },
        { bone: 'Spine', geometry: limb(new THREE.Vector3(0, pelvis.y, spine.z), new THREE.Vector3(0, chestLow + 0.04, spine.z), 0.115, 0.125, 20), color: MAIL_REAL, kind: 'gloss' },
        { bone: 'Pelvis', geometry: placed(lathe([[0.2, -0.17], [0.19, -0.1], [0.165, 0.03], [0.15, 0.06]], 22), [0, pelvis.y, pelvis.z], [0, 0, 0], [1, 1, 0.78]), color: STEEL_REAL, kind: 'metal' },
        { bone: 'Pelvis', geometry: placed(new THREE.TorusGeometry(0.158, 0.014, 8, 24), [0, pelvis.y + 0.045, pelvis.z], [Math.PI / 2, 0, 0], [1, 0.78, 1]), color: '#4a2f1c', kind: 'matte' },
        ...limbs(at),
        armbandPlate(at, 0.048),
      ];
    },
    hand: {
      glove: { color: STEEL_REAL, roughness: 0.3, metalness: 1 },
      cuff: { color: BRASS, roughness: 0.3, metalness: 1 },
      sleeve: { color: STEEL_REAL, roughness: 0.32, metalness: 1 },
    },
  },
};

export default kit;
