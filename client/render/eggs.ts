/** Prop Heist: the Gander's golden eggs, each on a red cushion, standing about the map. */
import * as THREE from 'three';
import { INK } from '../../shared/palette.ts';
import type { Part } from '../../shared/types.ts';
import type { RenderEgg } from '../contracts.ts';
import type { Materials } from './look.ts';
import { mergeParts } from './world.ts';

/** More than shared/heist.ts ever puts out at once. */
const MOST = 12;
/** Height of the middle of the egg, where the thief's sparks fly from. */
export const EGG_MIDDLE = 0.36;
const EGG_HEIGHT = 0.44;
const SEAT = 0.11;

/** `real` maps get rounder shapes and quieter colours. */
export function cushionParts(real: boolean): Part[] {
  const seg = real ? 28 : 10;
  const cloth = real ? '#7d1a1c' : INK.red, cord = real ? '#a57c2e' : INK.mustard;
  return [
    { shape: 'sphere', size: [0.56, 0.2, 0.56], pos: [0, 0.08, 0], color: cloth, seg },
    { shape: 'torus', size: [0.57, 0.035, 0.57], pos: [0, 0.08, 0], color: cord, seg },
  ];
}

/** An ellipsoid drawn in towards the top, which is what makes it an egg. */
function eggGeometry(real: boolean): THREE.BufferGeometry {
  const g = mergeParts([{
    shape: 'sphere', size: [0.33, EGG_HEIGHT, 0.33], pos: [0, EGG_HEIGHT / 2, 0], color: real ? '#d9a531' : INK.mustard, surface: 'metal', seg: real ? 36 : 12,
  }], false, real)!;
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const k = 1 - 0.24 * (at.getY(i) / EGG_HEIGHT) ** 2;
    at.setX(i, at.getX(i) * k);
    at.setZ(i, at.getZ(i) * k);
  }
  return g;
}

export class Eggs {
  readonly group = new THREE.Group();
  private readonly eggs: THREE.InstancedMesh;
  private readonly cushions: THREE.InstancedMesh;
  /** How long each egg has been in view, for its little entrance, and how hard it rocks. */
  private readonly shown = new Map<number, { age: number; rock: number }>();
  private readonly at = new THREE.Object3D();
  private time = 0;

  constructor(mats: Materials, real: boolean) {
    const make = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, mats.opaque, MOST);
      m.count = 0;
      m.castShadow = m.receiveShadow = true;
      // They change places, and the box three.js would test covers only where they first were.
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.eggs = make(eggGeometry(real));
    this.cushions = make(mergeParts(cushionParts(real), false, real)!);
    this.group.visible = false;
  }

  update(eggs: readonly RenderEgg[], dt: number): void {
    this.time += dt;
    const { at } = this;
    let n = 0;
    for (const e of eggs) {
      if (n >= MOST) break;
      let s = this.shown.get(e.id);
      if (!s) this.shown.set(e.id, (s = { age: 0, rock: 0 }));
      s.age += dt;
      s.rock += ((e.busy ? 1 : 0) - s.rock) * (1 - Math.exp(-dt * 8));
      const size = Math.min(1, s.age * 4);
      at.scale.setScalar(size);
      at.rotation.set(0, e.id * 2.4, 0);
      at.position.set(...e.pos);
      at.updateMatrix();
      this.cushions.setMatrixAt(n, at.matrix);
      const swing = this.time * 17;
      at.rotation.set(Math.sin(swing) * 0.2 * s.rock, e.id * 2.4, Math.cos(swing * 0.83) * 0.2 * s.rock);
      at.position.y += SEAT * size;
      at.updateMatrix();
      this.eggs.setMatrixAt(n++, at.matrix);
    }
    if (this.shown.size > eggs.length) {
      const live = new Set(eggs.map((e) => e.id));
      for (const id of this.shown.keys()) if (!live.has(id)) this.shown.delete(id);
    }
    this.group.visible = n > 0;
    for (const m of [this.eggs, this.cushions]) {
      m.count = n;
      if (n) m.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.eggs, this.cushions]) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
