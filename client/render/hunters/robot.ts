/** The Auditor 3000: a tin robot with a dial on its chest. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PERSON } from '../../../shared/constants.ts';
import { INK } from '../../../shared/palette.ts';
import { armband, armbandPlate, ball, box, cyl, fuse, type HunterKit, type Joints, limb, placed, type Plate, RIG, type Shaped, slab, STAMP } from './kit.ts';

const metal = { surface: 'metal' as const };
const glow = { surface: 'glow' as const };
const X90: [number, number, number] = [Math.PI / 2, 0, 0];
const Z90: [number, number, number] = [0, 0, Math.PI / 2];

const arm = (): Shaped[] => [
  ball([0.17, 0.17, 0.17], [0, 0, 0], INK.charcoal),
  cyl([0.11, 0.26, 0.11], [0, -0.17, 0], INK.steel, metal),
  ball([0.13, 0.13, 0.13], [0, -0.31, 0], INK.charcoal),
  cyl([0.125, 0.2, 0.125], [0, -0.42, 0], INK.teal),
  box([0.12, 0.09, 0.13], [0, -0.565, 0], INK.charcoal),
];

/** Arms and legs of the realistic one: tubes between the joints, with a ball at each joint. */
function limbs(at: Joints): Plate[] {
  const out: Plate[] = [];
  for (const s of ['L', 'R'] as const) {
    const [shoulder, elbow, wrist] = [at(`${s}_UpperArm`), at(`${s}_Forearm`), at(`${s}_Hand`)];
    const [hip, knee, ankle, toe] = [at(`${s}_Thigh`), at(`${s}_Calf`), at(`${s}_Foot`), at(`${s}_Toe0`)];
    const out1 = wrist.clone().sub(elbow).normalize();
    const steel = (bone: string, geometry: THREE.BufferGeometry): Plate => ({ bone: `${s}_${bone}`, geometry, color: '#a3aab0', kind: 'metal' });
    const joint = (bone: string, p: THREE.Vector3, r: number): Plate => ({ bone: `${s}_${bone}`, geometry: placed(new THREE.SphereGeometry(r, 14, 10), p.toArray()), color: '#2b2d30', kind: 'gloss' });
    const paint = (bone: string, geometry: THREE.BufferGeometry): Plate => ({ bone: `${s}_${bone}`, geometry, color: '#2c6f6b', kind: 'gloss' });
    out.push(
      joint('UpperArm', shoulder, 0.07),
      steel('UpperArm', limb(shoulder, elbow, 0.045)),
      joint('Forearm', elbow, 0.058),
      paint('Forearm', limb(elbow.clone().lerp(wrist, 0.12), wrist, 0.055, 0.05)),
      // A clamp for a hand: a block with two jaws.
      { bone: `${s}_Hand`, geometry: fuse([
        limb(wrist, wrist.clone().addScaledVector(out1, 0.05), 0.04),
        placed(new THREE.BoxGeometry(0.03, 0.085, 0.02), wrist.clone().addScaledVector(out1, 0.085).add(new THREE.Vector3(0, 0, 0.04)).toArray()),
        placed(new THREE.BoxGeometry(0.03, 0.085, 0.02), wrist.clone().addScaledVector(out1, 0.085).add(new THREE.Vector3(0, 0, -0.04)).toArray()),
        placed(new THREE.BoxGeometry(0.03, 0.085, 0.1), wrist.clone().addScaledVector(out1, 0.06).toArray()),
      ]), color: '#2b2d30', kind: 'gloss' },
      joint('Thigh', hip, 0.08),
      steel('Thigh', limb(hip, knee, 0.058)),
      joint('Calf', knee, 0.07),
      paint('Calf', limb(knee.clone().lerp(ankle, 0.1), ankle, 0.07, 0.062)),
      { bone: `${s}_Foot`, geometry: slab(0.12, ankle.y + 0.02, 0.29, [ankle.x, (ankle.y + 0.02) / 2, (ankle.z + toe.z) / 2 + 0.02]), color: '#2b2d30', kind: 'gloss' },
    );
  }
  return out;
}

const kit: HunterKit = {
  poster: {
    rig: RIG,
    limbs: {
      torso: [
        box([0.46, 0.5, 0.3], [0, 0.33, 0], INK.steel, metal),
        cyl([0.26, 0.14, 0.24], [0, 0.03, 0], INK.charcoal),
        box([0.42, 0.18, 0.27], [0, -0.1, 0], INK.teal),
        box([0.32, 0.26, 0.02], [0, 0.35, 0.155], INK.cream),
        // The dial and its needle, three lamps and a slot for forms.
        cyl([0.13, 0.02, 0.13], [-0.07, 0.39, 0.17], INK.charcoal, { rot: X90, seg: 10 }),
        cyl([0.1, 0.02, 0.1], [-0.07, 0.39, 0.175], INK.mustard, { rot: X90, seg: 10 }),
        box([0.012, 0.05, 0.01], [-0.06, 0.4, 0.19], INK.red, { rot: [0, 0, -0.6] }),
        box([0.035, 0.035, 0.02], [0.05, 0.43, 0.17], INK.red, glow),
        box([0.035, 0.035, 0.02], [0.1, 0.43, 0.17], INK.mustard, glow),
        box([0.035, 0.035, 0.02], [0.05, 0.37, 0.17], INK.green),
        box([0.035, 0.035, 0.02], [0.1, 0.37, 0.17], INK.cream),
        box([0.22, 0.02, 0.02], [0, 0.27, 0.17], INK.charcoal),
        cyl([0.12, 0.07, 0.12], [0, 0.6, 0], INK.charcoal),
        // A winding key in the back.
        cyl([0.03, 0.1, 0.03], [0, 0.36, -0.2], INK.mustard, { rot: X90, ...metal }),
        box([0.16, 0.08, 0.02], [0, 0.36, -0.26], INK.mustard, metal),
      ],
      head: [
        box([0.3, 0.24, 0.26], [0, 0.15, 0], INK.steel, metal),
        cyl([0.075, 0.03, 0.075], [-0.07, 0.18, 0.135], INK.mustard, { rot: X90, ...glow }),
        cyl([0.075, 0.03, 0.075], [0.07, 0.18, 0.135], INK.mustard, { rot: X90, ...glow }),
        box([0.17, 0.05, 0.02], [0, 0.08, 0.135], INK.charcoal),
        ...[-0.05, 0, 0.05].map((x) => box([0.012, 0.05, 0.022], [x, 0.08, 0.136], INK.steel, metal)),
        cyl([0.09, 0.05, 0.09], [-0.17, 0.15, 0], INK.teal, { rot: Z90 }),
        cyl([0.09, 0.05, 0.09], [0.17, 0.15, 0], INK.teal, { rot: Z90 }),
        cyl([0.02, 0.05, 0.02], [0, 0.29, 0], INK.charcoal, { seg: 4 }),
        ball([0.05, 0.04, 0.05], [0, 0.31, 0], INK.red, glow),
      ],
      armL: [...arm(), armband(0.13, 0.13)],
      armR: [...arm(), ...STAMP],
      leg: [
        cyl([0.13, 0.36, 0.13], [0, -0.2, 0], INK.steel, metal),
        ball([0.15, 0.15, 0.15], [0, -0.4, 0], INK.charcoal),
        cyl([0.145, 0.3, 0.145], [0, -0.58, 0], INK.teal),
        box([0.2, 0.1, 0.3], [0, -0.79, 0.03], INK.charcoal),
      ],
    },
    hand: [
      box([0.12, 0.14, 0.15], [0, -0.14, 0.1], INK.charcoal, { rot: [0.3, 0, 0] }),
      box([0.14, 0.14, 0.5], [0.03, -0.24, 0.4], INK.teal, { rot: [0.4, -0.08, 0] }),
      box([0.16, 0.16, 0.07], [0.02, -0.17, 0.2], INK.steel, { rot: [0.4, -0.08, 0], ...metal }),
    ],
  },
  real: {
    // Nothing to download: every part is made here and rides on the skeleton.
    body: null,
    clips: 'm',
    plates(at) {
      const head = at('Head'), neck = at('Neck'), spine = at('Spine'), pelvis = at('Pelvis');
      const shoulders = at('L_UpperArm');
      const top = PERSON.height;
      const chestTop = shoulders.y + 0.05, chestLow = spine.y + 0.06;
      const cy = (chestTop + chestLow) / 2, ch = chestTop - chestLow;
      const half = Math.min(0.2, shoulders.x - 0.045);
      const front = spine.z + 0.125;
      const headLow = head.y - 0.01, headTop = top - 0.05, hy = (headLow + headTop) / 2, hh = headTop - headLow;
      const hz = head.z + 0.02;
      const disc = (r: number, x: number, y: number, z: number, deep = 0.012) => placed(new THREE.CylinderGeometry(r, r, deep, 20), [x, y, z], X90);
      return [
        { bone: 'Spine2', geometry: placed(new RoundedBoxGeometry(half * 2, ch, 0.25, 3, 0.03), [0, cy, spine.z]), color: '#a3aab0', kind: 'metal' },
        { bone: 'Spine2', geometry: placed(new RoundedBoxGeometry(half * 1.45, ch * 0.62, 0.012, 2, 0.006), [0, cy, front + 0.002]), color: '#e9e1cc', kind: 'gloss' },
        { bone: 'Spine2', geometry: fuse([disc(0.052, -0.055, cy + 0.03, front + 0.01), placed(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 12), [0, cy, spine.z - 0.14], X90)]), color: '#b8923f', kind: 'metal' },
        { bone: 'Spine2', geometry: fuse([disc(0.043, -0.055, cy + 0.03, front + 0.013), placed(new THREE.BoxGeometry(half * 1.1, 0.012, 0.012), [0, cy - ch * 0.2, front + 0.008])]), color: '#f3ecd8', kind: 'matte' },
        { bone: 'Spine2', geometry: fuse([
          placed(new THREE.BoxGeometry(0.005, 0.04, 0.004), [-0.047, cy + 0.04, front + 0.021], [0, 0, -0.6]),
          disc(0.012, 0.05, cy + 0.05, front + 0.012),
        ]), color: '#ff4a32', kind: 'glow' },
        { bone: 'Spine2', geometry: disc(0.012, 0.09, cy + 0.05, front + 0.012), color: '#ffc457', kind: 'glow' },
        { bone: 'Spine2', geometry: placed(new THREE.TorusGeometry(0.04, 0.008, 8, 20), [0, cy, spine.z - 0.19], [0, Math.PI / 2, 0]), color: '#b8923f', kind: 'metal' },
        { bone: 'Spine', geometry: limb(new THREE.Vector3(0, pelvis.y + 0.04, spine.z), new THREE.Vector3(0, chestLow + 0.01, spine.z), 0.1, 0.11, 20), color: '#2b2d30', kind: 'gloss' },
        { bone: 'Pelvis', geometry: placed(new RoundedBoxGeometry(0.34, 0.16, 0.22, 3, 0.03), [0, pelvis.y - 0.01, pelvis.z]), color: '#2c6f6b', kind: 'gloss' },
        { bone: 'Neck', geometry: limb(new THREE.Vector3(0, neck.y - 0.03, neck.z), new THREE.Vector3(0, headLow + 0.01, hz), 0.05, 0.05, 16), color: '#2b2d30', kind: 'gloss' },
        { bone: 'Head', geometry: placed(new RoundedBoxGeometry(0.25, hh, 0.23, 3, 0.03), [0, hy, hz]), color: '#a3aab0', kind: 'metal' },
        { bone: 'Head', geometry: fuse([disc(0.034, -0.06, hy + hh * 0.14, hz + 0.116), disc(0.034, 0.06, hy + hh * 0.14, hz + 0.116)]), color: '#ffc457', kind: 'glow' },
        { bone: 'Head', geometry: fuse([
          placed(new THREE.BoxGeometry(0.14, 0.04, 0.01), [0, hy - hh * 0.26, hz + 0.116]),
          placed(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6), [0, headTop + 0.02, hz]),
          disc(0.042, -0.06, hy + hh * 0.14, hz + 0.113), disc(0.042, 0.06, hy + hh * 0.14, hz + 0.113),
        ]), color: '#2b2d30', kind: 'gloss' },
        { bone: 'Head', geometry: fuse([-0.135, 0.135].map((x) => placed(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 16), [x, hy, hz], Z90))), color: '#2c6f6b', kind: 'gloss' },
        { bone: 'Head', geometry: placed(new THREE.SphereGeometry(0.014, 10, 8), [0, headTop + 0.035, hz]), color: '#ff4a32', kind: 'glow' },
        ...limbs(at),
        armbandPlate(at, 0.05),
      ];
    },
    hand: {
      glove: { color: '#2b2d30', roughness: 0.4, metalness: 0.6 },
      cuff: { color: '#a3aab0', roughness: 0.35, metalness: 1 },
      sleeve: { color: '#2c6f6b', roughness: 0.4, metalness: 0.3 },
    },
  },
};

export default kit;
