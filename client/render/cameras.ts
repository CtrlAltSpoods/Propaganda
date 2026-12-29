/** Spectators and flying props, as props and spectators see them: little video cameras in the air. */
import * as THREE from 'three';
import { MAX_WATCHERS, SETTING_LIMITS } from '../../shared/constants.ts';
import { INK } from '../../shared/palette.ts';
import type { Part, Vec3 } from '../../shared/types.ts';
import type { RenderCamera } from '../contracts.ts';
import { mergeParts } from './world.ts';

/** Nearer the viewer than this a camera is not drawn, so nobody can fly up and block a player's view. */
export const CLEAR_VIEW = 1.3;
/** Every spectator and every player. */
const MOST = MAX_WATCHERS + SETTING_LIMITS.maxPlayers[1];
/** Names show up to here. Further off, the camera alone is enough. */
const NAME_RANGE = 12;
/** A jump longer than this is a cut to another place and not flight. */
const CUT = 8;

const HALF = Math.PI / 2;
const drum = (size: Vec3, pos: Vec3, color: string, along: 'x' | 'z', surface?: Part['surface']): Part =>
  ({ shape: 'cylinder', size, pos, color, seg: 14, rot: along === 'x' ? [0, 0, HALF] : [HALF, 0, 0], ...(surface && { surface }) });

/** Around its own middle, lens towards +Z. About 45 cm long. */
export function cameraParts(): Part[] {
  const reel = (z: number, d: number): Part[] => [
    drum([d, 0.06, d], [0, 0.11 + d / 2, z], INK.charcoal, 'x'),
    drum([d * 0.62, 0.068, d * 0.62], [0, 0.11 + d / 2, z], INK.cream, 'x'),
    drum([d * 0.2, 0.076, d * 0.2], [0, 0.11 + d / 2, z], INK.red, 'x'),
  ];
  return [
    { shape: 'box', size: [0.15, 0.2, 0.28], pos: [0, 0, -0.04], color: INK.red },
    { shape: 'box', size: [0.156, 0.045, 0.286], pos: [0, -0.03, -0.04], color: INK.cream },
    ...reel(0.03, 0.17), ...reel(-0.13, 0.13),
    drum([0.13, 0.05, 0.13], [0, 0.01, 0.12], INK.steel, 'z', 'metal'),
    drum([0.1, 0.1, 0.1], [0, 0.01, 0.17], INK.charcoal, 'z'),
    drum([0.135, 0.04, 0.135], [0, 0.01, 0.23], INK.charcoal, 'z'),
    drum([0.1, 0.012, 0.1], [0, 0.01, 0.252], INK.teal, 'z', 'metal'),
    { shape: 'box', size: [0.05, 0.05, 0.1], pos: [0.09, 0.07, -0.16], color: INK.charcoal },
    { shape: 'sphere', size: [0.035, 0.035, 0.035], pos: [0.05, 0.06, 0.11], color: '#ff3b2e', surface: 'glow' },
  ];
}

interface Shown {
  pos: THREE.Vector3;
  turn: THREE.Quaternion;
  tag: THREE.Sprite | null;
  name: string;
}

export class CameraFleet {
  /** All of them in one draw call. */
  readonly mesh: THREE.InstancedMesh;
  private readonly shown = new Map<string, Shown>();
  private readonly to = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly at = new THREE.Matrix4();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(
    material: THREE.Material, private readonly tags: THREE.Group,
    private readonly makeTag: (name: string) => THREE.Sprite, private readonly dropTag: (of: { tag: THREE.Sprite | null }) => void,
  ) {
    this.mesh = new THREE.InstancedMesh(mergeParts(cameraParts(), false)!, material, MOST);
    this.mesh.count = 0;
    this.mesh.visible = false;
    // They move about, and the box three.js would test covers only where they first were.
    this.mesh.frustumCulled = false;
  }

  update(cameras: readonly RenderCamera[], dt: number, viewer: THREE.Vector3): void {
    const seen = new Set<string>();
    // They arrive a few times a second, so they glide towards the newest place.
    const k = 1 - Math.exp(-dt * 9);
    let n = 0;
    for (const c of cameras) {
      if (seen.size >= MOST) break;
      seen.add(c.id);
      this.to.set(...c.pos);
      // The model looks along +Z, a view with no turn along -Z.
      this.turn.setFromEuler(this.euler.set(-c.pitch, c.yaw + Math.PI, 0));
      let s = this.shown.get(c.id);
      if (!s) this.shown.set(c.id, (s = { pos: this.to.clone(), turn: this.turn.clone(), tag: null, name: '' }));
      else if (s.pos.distanceTo(this.to) > CUT) {
        s.pos.copy(this.to);
        s.turn.copy(this.turn);
      } else {
        s.pos.lerp(this.to, k);
        s.turn.slerp(this.turn, k);
      }
      const away = s.pos.distanceTo(viewer);
      if (away < CLEAR_VIEW) {
        this.dropTag(s);
        continue;
      }
      this.mesh.setMatrixAt(n++, this.at.compose(s.pos, s.turn, this.one));
      if (away > NAME_RANGE) {
        this.dropTag(s);
        continue;
      }
      if (!s.tag || s.name !== c.name) {
        this.dropTag(s);
        s.tag = this.makeTag(c.name);
        s.name = c.name;
        this.tags.add(s.tag);
      }
      const h = Math.max(0.14, away * 0.024);
      s.tag.scale.set(h * (s.tag.userData.aspect as number), h, 1);
      s.tag.position.set(s.pos.x, s.pos.y + 0.36 + h * 0.6, s.pos.z);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
    for (const [id, s] of this.shown) {
      if (seen.has(id)) continue;
      this.dropTag(s);
      this.shown.delete(id);
    }
  }

  dispose(): void {
    for (const s of this.shown.values()) this.dropTag(s);
    this.shown.clear();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
