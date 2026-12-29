import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EYE_HEIGHT, PERSON } from '../shared/constants.ts';
import { DEFAULT_HUNTER, HUNTERS } from '../shared/hunters.ts';
import { HUNTER_IDS, hunterOf, loadHunter } from '../client/render/hunters/index.ts';
import { extent, mergeShaped, RIG, SHOULDER, STAMP } from '../client/render/hunters/kit.ts';
import { addPlates } from '../client/render/people.ts';

describe('hunter models', () => {
  it('has a model for every hunter in the shared list but the default', () => {
    expect([...HUNTER_IDS].sort()).toEqual(HUNTERS.map((h) => h.id).filter((id) => id !== DEFAULT_HUNTER).sort());
  });

  it('draws a player as their model only when they hunt and the model is known', () => {
    expect(hunterOf({ role: 'hunter', hunter: 'gander' })).toBe('gander');
    expect(hunterOf({ role: 'prop', hunter: 'gander' })).toBe(DEFAULT_HUNTER);
    expect(hunterOf({ role: 'hunter', hunter: 'dragon' })).toBe(DEFAULT_HUNTER);
    expect(hunterOf({ role: 'hunter', hunter: 'constructor' })).toBe(DEFAULT_HUNTER);
    expect(hunterOf({ role: 'hunter' })).toBe(DEFAULT_HUNTER);
  });

  it('gives no file for the default or an unknown id', async () => {
    expect(await loadHunter(DEFAULT_HUNTER)).toBeNull();
    expect(await loadHunter('dragon')).toBeNull();
  });

  for (const id of HUNTER_IDS) {
    describe(id, () => {
      it('stands on the floor, inside the hit box, with its eyes under its top', async () => {
        const kit = (await loadHunter(id))!;
        const e = extent(kit.poster);
        expect(e.bottom).toBeGreaterThan(-0.02);
        expect(e.bottom).toBeLessThan(0.03);
        expect(e.top).toBeLessThanOrEqual(PERSON.height + 0.012);
        expect(e.top).toBeGreaterThan(EYE_HEIGHT + 0.05);
        // The Inspector's arms reach 0.365 m from the middle; nobody is much wider.
        expect(e.across).toBeLessThanOrEqual(0.42);
      });

      it('holds the stamp where the Inspector does', async () => {
        const { poster } = (await loadHunter(id))!;
        expect(poster.rig.hip + poster.rig.shoulderY).toBeCloseTo(SHOULDER, 6);
        expect(poster.rig.shoulderX).toBe(RIG.shoulderX);
        for (const part of STAMP) expect(poster.limbs.armR).toContain(part);
        expect(poster.limbs.armL.some((p) => STAMP.includes(p))).toBe(false);
      });

      it('wears the hunters\' red where it shows', async () => {
        const { poster } = (await loadHunter(id))!;
        const red = [...poster.limbs.armL, ...poster.limbs.torso, ...poster.limbs.head].filter((p) => p.color === '#d6332a');
        expect(red.length).toBeGreaterThan(0);
      });

      it('builds every limb and the first-person hand', async () => {
        const { poster } = (await loadHunter(id))!;
        let triangles = 0;
        for (const parts of [...Object.values(poster.limbs), poster.hand]) {
          const g = mergeShaped(parts);
          const n = g.getAttribute('position').count;
          expect(n).toBeGreaterThan(0);
          for (const name of ['normal', 'color', 'aSurf', 'aPbr']) expect(g.getAttribute(name).count).toBe(n);
          expect(Array.from(g.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true);
          triangles += n / 3;
        }
        // Light enough for sixteen on a phone.
        expect(triangles).toBeLessThan(2500);
      });

      it('fits its realistic parts on the skeleton, under the same height', async () => {
        const { real } = (await loadHunter(id))!;
        const scene = skeleton();
        const at = (bone: string) => scene.getObjectByName(`Bip01_${bone}`)!.getWorldPosition(new THREE.Vector3());
        const plates = real.plates(at);
        expect(plates.length).toBeGreaterThan(0);
        let top = 0, triangles = 0;
        for (const p of plates) {
          p.geometry.computeBoundingBox();
          top = Math.max(top, p.geometry.boundingBox!.max.y);
          triangles += (p.geometry.index ?? p.geometry.getAttribute('position')).count / 3;
        }
        expect(top).toBeLessThanOrEqual(PERSON.height + 0.012);
        expect(triangles).toBeLessThan(12_000);
        addPlates(scene, plates);
        const meshes = scene.children.filter((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh[];
        expect(meshes.length).toBeGreaterThan(0);
        // A handful of draws, however many parts.
        expect(meshes.length).toBeLessThanOrEqual(4);
        for (const m of meshes) expect(m.geometry.getAttribute('skinIndex').count).toBe(m.geometry.getAttribute('position').count);
      });
    });
  }
});

/** The joints of the realistic skeleton in its bind pose, in metres, as the guard's file has them. */
function skeleton(): THREE.Object3D {
  const root = new THREE.Group();
  const joints: Record<string, [number, number, number]> = {
    Pelvis: [0, 0.856, 0], Spine: [0, 0.971, -0.002], Spine1: [0, 1.117, -0.008], Spine2: [0, 1.263, -0.019],
    Neck: [0, 1.453, -0.012], Head: [0, 1.517, 0.008],
  };
  const side: Record<string, [number, number, number]> = {
    UpperArm: [0.201, 1.365, -0.024], Forearm: [0.397, 1.175, -0.018], Hand: [0.561, 0.999, 0.077],
    Thigh: [0.084, 0.856, 0], Calf: [0.105, 0.476, 0.016], Foot: [0.112, 0.098, -0.014], Toe0: [0.144, 0.003, 0.114],
  };
  for (const [name, [x, y, z]] of Object.entries(side)) {
    joints[`L_${name}`] = [x, y, z];
    joints[`R_${name}`] = [-x, y, z];
  }
  for (const [name, pos] of Object.entries(joints)) {
    const bone = new THREE.Bone();
    bone.name = `Bip01_${name}`;
    bone.position.set(...pos);
    root.add(bone);
  }
  root.updateMatrixWorld(true);
  return root;
}

import { paintOver } from '../tools/realistic/people-textures.ts';

describe('painting over insignia', () => {
  it('replaces what is inside a patch with the cloth around it, and nothing else', () => {
    const w = 40, h = 40;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([60, 90, 130, 255], i * 4);
    // A red flag in the middle.
    for (let y = 15; y < 25; y++) for (let x = 12; x < 28; x++) data.set([220, 20, 20, 255], (y * w + x) * 4);
    const out = paintOver({ data, width: w, height: h }, [{ x: 0.25, y: 0.3, w: 0.5, h: 0.4 }]);
    for (let i = 0; i < w * h; i++) expect(Array.from(out.data.slice(i * 4, i * 4 + 4))).toEqual([60, 90, 130, 255]);
    expect(data[(20 * w + 20) * 4]).toBe(220);
  });
});
