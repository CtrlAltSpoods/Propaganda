/**
 * Realistic people for maps in the `realistic` style: scanned, skinned
 * characters with idle, walk and run animations, loaded from the people pack.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { Role } from '../../shared/types.ts';
import type { RenderPlayer } from '../contracts.ts';
import { loadModel } from './glb.ts';

/** What the cast needs from anything that stands in for a player. */
export interface Figure {
  readonly root: THREE.Object3D;
  update(p: RenderPlayer, speed: number, dt: number): void;
  dispose?(): void;
}

const BASE = '/packs/people/';
/** Characters each side is drawn from. */
const ROSTER: Record<'hunter' | 'prop', string[]> = { hunter: ['hunter_m1'], prop: ['guest_m1'] };

interface Model {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** Metres a second each clip's stride covers. */
  pace: Map<string, number>;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Ground speed a clip was recorded at, measured from how far the feet swing. */
const PACE: Record<string, number> = { walk: 1.4, run: 3.07 };

export class People {
  private readonly models = new Map<string, Model>();

  /** `lite` picks the smaller textures, for phones and Low quality. */
  static async load(renderer: THREE.WebGLRenderer, lite: boolean): Promise<People> {
    const people = new People();
    const ids = [...new Set(Object.values(ROSTER).flat())];
    await Promise.all(ids.map(async (id) => {
      const gltf = await loadModel(`${BASE}${id}${lite ? '.lite' : ''}.glb`, renderer);
      gltf.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        // The bind pose's bounds say nothing once the skeleton moves.
        m.frustumCulled = false;
      });
      people.models.set(id, {
        scene: gltf.scene,
        clips: new Map(gltf.animations.map((c) => [c.name, c])),
        pace: new Map(gltf.animations.map((c) => [c.name, PACE[c.name] ?? 0])),
      });
    }));
    return people;
  }

  figure(role: Role, id: string): Figure | null {
    const roster = ROSTER[role === 'hunter' ? 'hunter' : 'prop'];
    const model = this.models.get(roster[hash(id) % roster.length]!);
    return model ? new RealPerson(model) : null;
  }

  dispose(): void {
    const seen = new Set<THREE.Material>();
    for (const m of this.models.values()) {
      m.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const mat of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
          if (seen.has(mat)) continue;
          seen.add(mat);
          mat.map?.dispose();
          mat.normalMap?.dispose();
          mat.dispose();
        }
      });
    }
    this.models.clear();
  }
}

class RealPerson implements Figure {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<'idle' | 'walk' | 'run', THREE.AnimationAction>;
  private readonly weight = { idle: 1, walk: 0, run: 0 };

  constructor(private readonly model: Model) {
    const body = cloneSkinned(model.scene);
    this.root.add(body);
    this.mixer = new THREE.AnimationMixer(body);
    const play = (name: string) => {
      const a = this.mixer.clipAction(model.clips.get(name) ?? new THREE.AnimationClip(name, 1, []));
      a.play();
      return a;
    };
    this.actions = { idle: play('idle'), walk: play('walk'), run: play('run') };
    // Each copy starts somewhere else in its idle, so a row of people does not breathe in step.
    this.actions.idle.time = Math.random() * this.actions.idle.getClip().duration;
    this.actions.walk.setEffectiveWeight(0);
    this.actions.run.setEffectiveWeight(0);
  }

  update(p: RenderPlayer, speed: number, dt: number): void {
    const moving = p.moving && speed > 0.3;
    const walkPace = this.model.pace.get('walk') || 1.4, runPace = this.model.pace.get('run') || 3;
    // Below a brisk walk the walk stretches its stride; above it the run takes over.
    const run = moving ? THREE.MathUtils.smoothstep(speed, walkPace * 1.4, runPace * 0.9) : 0;
    const want = { idle: moving ? 0 : 1, walk: moving ? 1 - run : 0, run: moving ? run : 0 };
    const k = 1 - Math.exp(-dt * 10);
    for (const key of ['idle', 'walk', 'run'] as const) {
      this.weight[key] += (want[key] - this.weight[key]) * k;
      this.actions[key].setEffectiveWeight(this.weight[key]);
    }
    this.actions.walk.timeScale = THREE.MathUtils.clamp(speed / walkPace, 0.6, 1.6);
    this.actions.run.timeScale = THREE.MathUtils.clamp(speed / runPace, 0.7, 1.9);
    // In the air the legs hold their stride.
    this.mixer.update(p.grounded ? dt : dt * 0.25);
    this.root.rotation.y = p.yaw + Math.PI;
  }

  dispose(): void {
    this.mixer.stopAllAction();
  }
}
