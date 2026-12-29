/**
 * Realistic people for maps in the `realistic` style: scanned, skinned
 * characters from the people pack. Guests stand in for props that have not
 * disguised themselves, security guards for hunters. Every character of one
 * sex shares one file of clips: idle, walk, run, jump, fall and land.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { PERSON } from '../../shared/constants.ts';
import { DEFAULT_HUNTER } from '../../shared/hunters.ts';
import { peopleFiles } from '../../shared/packs.ts';
import type { Role } from '../../shared/types.ts';
import type { RenderPlayer } from '../contracts.ts';
import { packFile, packIndex } from '../net/packs.ts';
import { loadModel } from './glb.ts';
import type { HunterKit, Plate, PlateKind } from './hunters/kit.ts';
import { CLIP_NAMES, type ClipName, type Gait, type Motion, elbow, newMotion, pick, poseEvery, stampHold, stepMotion } from './people-motion.ts';

/** What the cast needs from anything that stands in for a player. */
export interface Figure {
  readonly root: THREE.Object3D;
  update(p: RenderPlayer, speed: number, dt: number): void;
  dispose?(): void;
}

/**
 * How a set of clips strides, kept in the `extras` of its file's scene by
 * tools/realistic/bake-people.ts: metres a second and seconds a cycle for walk
 * and run, and where in each cycle the left foot leads.
 */
export interface Stride {
  walkPace: number;
  runPace: number;
  walkSeconds: number;
  runSeconds: number;
  walkLead: number;
  runLead: number;
}

/**
 * A character's file name says who it is: `guest_m1` is a guest (drawn for
 * props) with the men's clips, `hunter_f1` a guard with the women's.
 */
export function castOf(file: string): { id: string; role: 'prop' | 'hunter'; sex: string } | null {
  const m = /^people\/((guest|hunter)_([a-z])[0-9]+)\.glb$/.exec(file);
  return m ? { id: m[1]!, role: m[2] === 'hunter' ? 'hunter' : 'prop', sex: m[3]! } : null;
}

interface ClipSet {
  /** The skeleton the clips were made on, without skin, in the file's own units (centimetres). */
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  /** Length of the hip bone's offset in the clips' own skeleton, in its own units. */
  hipLocal: number;
  stride: Stride;
}

/** How one arm bone lies in the bind pose, so it can be pointed somewhere. */
interface Lie {
  /** The bone's own direction along its length. */
  axis: THREE.Vector3;
  /** Undoes the bone's bind-pose frame of (length, palm side, across). */
  fromLocal: THREE.Quaternion;
}

interface AimRig {
  upperArm: Lie;
  forearm: Lie;
  hand: Lie;
  upper: number;
  fore: number;
  /** Right-hand finger bones closed around a grip. */
  grip: Map<string, THREE.Quaternion>;
}

interface Model {
  id: string;
  scene: THREE.Object3D;
  clips: Map<ClipName, THREE.AnimationClip>;
  gait: Gait;
  lead: { walk: number; run: number };
  aim: AimRig | null;
}

const R = 'Bip01_R_';
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _d = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Vector3();
const _m = new THREE.Matrix4();
const LEFT = new THREE.Vector3(1, 0, 0);

/** The frame whose x is `axis` and whose y leans towards `palm`. */
function frame(axis: THREE.Vector3, palm: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _b.copy(palm).addScaledVector(axis, -palm.dot(axis)).normalize();
  _c.crossVectors(axis, _b);
  return out.setFromRotationMatrix(_m.makeBasis(axis, _b, _c));
}

function lie(bone: THREE.Object3D, towards: THREE.Vector3): Lie {
  const world = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
  const axis = towards.clone().sub(bone.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(world);
  // The characters are bound with their arms out and their palms down.
  const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(world);
  return { axis, fromLocal: frame(axis, palm, new THREE.Quaternion()).invert() };
}

/** Reads the right arm in the bind pose. Null if the skeleton is not the one expected. */
function aimRig(scene: THREE.Object3D): AimRig | null {
  scene.updateMatrixWorld(true);
  const upperArm = scene.getObjectByName(`${R}UpperArm`), forearm = scene.getObjectByName(`${R}Forearm`), hand = scene.getObjectByName(`${R}Hand`);
  if (!upperArm || !forearm || !hand) return null;
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  const tip = scene.getObjectByName(`${R}Finger2`);
  const grip = new Map<string, THREE.Quaternion>();
  hand.traverse((o) => {
    if (o === hand) return;
    // Curling a finger of the outstretched right hand is a turn about the character's front.
    const about = new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()).invert());
    const thumb = /Finger0/.test(o.name);
    grip.set(o.name, o.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(about, thumb ? 0.35 : 1.05)));
  });
  return {
    upperArm: lie(upperArm, at(forearm)),
    forearm: lie(forearm, at(hand)),
    hand: lie(hand, tip ? at(tip) : at(hand).add(at(hand)).sub(at(forearm))),
    upper: at(upperArm).distanceTo(at(forearm)),
    fore: at(forearm).distanceTo(at(hand)),
    grip,
  };
}

/** Turns a bone about an axis given in the world, whatever its parents are doing. */
function turn(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_q);
  bone.parent!.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(_d.setFromAxisAngle(axis, angle).multiply(_q)));
}

/** Swings a bone the short way round until it lies along `towards`, keeping its twist. */
function point(bone: THREE.Object3D, l: Lie, towards: THREE.Vector3): void {
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_q);
  bone.parent!.getWorldQuaternion(_p);
  _d.setFromUnitVectors(_a.copy(l.axis).applyQuaternion(_q).normalize(), towards);
  bone.quaternion.copy(_p.invert().multiply(_d.multiply(_q)));
}

/** Lays a bone along `towards` with its palm side facing `palm`. */
function lay(bone: THREE.Object3D, l: Lie, towards: THREE.Vector3, palm: THREE.Vector3): void {
  bone.updateWorldMatrix(true, false);
  bone.parent!.getWorldQuaternion(_p);
  bone.quaternion.copy(_p.invert().multiply(frame(towards, palm, _q).multiply(l.fromLocal)));
}

let stampParts: { metal: THREE.BufferGeometry; matte: THREE.BufferGeometry; metalMat: THREE.Material; matteMat: THREE.Material } | null = null;

function buildStamp(): NonNullable<typeof stampParts> {
  const paint = (g: THREE.BufferGeometry, colour: string, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry => {
    const c = new THREE.Color(colour);
    const n = g.getAttribute('position').count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    // Measured from the grip, which is where the hand is.
    return g.rotateX(tilt).translate(x, y + 0.055, z + 0.034).toNonIndexed();
  };
  const tube = (across: number, long: number) => new THREE.CylinderGeometry(across / 2, across / 2, long, 20).rotateX(Math.PI / 2);
  const metal = mergeGeometries([
    paint(new THREE.BoxGeometry(0.038, 0.046, 0.143), '#8d9399', 0, 0, 0.021),
    paint(new THREE.BoxGeometry(0.04, 0.0126, 0.092), '#b08a3c', 0, 0.025, 0.021),
    paint(tube(0.05, 0.067), '#2e3033', 0, 0, 0.118),
  ])!;
  const matte = mergeGeometries([
    paint(tube(0.088, 0.025), '#a3261d', 0, 0, 0.164),
    paint(tube(0.071, 0.008), '#5e1410', 0, 0, 0.181),
    paint(new THREE.CylinderGeometry(0.0125, 0.0125, 0.034, 12), '#6b4526', 0, 0.042, -0.008),
    paint(new THREE.SphereGeometry(0.023, 16, 12), '#6b4526', 0, 0.071, -0.008),
    paint(new THREE.BoxGeometry(0.0315, 0.084, 0.042), '#3d2716', 0, -0.055, -0.034, 0.3),
  ])!;
  return {
    metal, matte,
    metalMat: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.4 }),
    matteMat: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.62 }),
  };
}

/**
 * The hunter's stamp as other players see it: about 23 cm long, pointing
 * along +Z, with its grip on the origin. Every copy shares its geometry.
 */
export function stampModel(): THREE.Object3D {
  stampParts ??= buildStamp();
  const group = new THREE.Group();
  group.name = 'Stamp';
  for (const mesh of [new THREE.Mesh(stampParts.metal, stampParts.metalMat), new THREE.Mesh(stampParts.matte, stampParts.matteMat)]) {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** The clips of a set, sized for one character: its hips ride at its own height. */
function fitClips(set: ClipSet, scene: THREE.Object3D): { clips: Map<ClipName, THREE.AnimationClip>; ratio: number } {
  const names = new Set<string>();
  scene.traverse((o) => names.add(o.name));
  const hip = scene.getObjectByName('Bip01');
  const ratio = hip && set.hipLocal ? hip.position.length() / set.hipLocal : 1;
  const clips = new Map<ClipName, THREE.AnimationClip>();
  for (const clip of set.clips) {
    const tracks = clip.tracks.filter((t) => names.has(t.name.slice(0, t.name.lastIndexOf('.')))).map((t) => {
      if (!t.name.endsWith('.position')) return t;
      const sized = t.clone();
      for (let i = 0; i < sized.values.length; i++) sized.values[i]! *= ratio;
      return sized;
    });
    clips.set(clip.name as ClipName, new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }
  return { clips, ratio };
}

/** How far the head's joint sits under the top of a head, in metres: sizes a skeleton that has no skin to measure. */
const HEAD_ROOM = 0.235;

let plateMats: Record<PlateKind, THREE.MeshStandardMaterial> | null = null;

/** The four surfaces hard parts are made of. Their colours are in the vertices, so every model shares them. */
function plateMaterials(): Record<PlateKind, THREE.MeshStandardMaterial> {
  plateMats ??= {
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.32 }),
    gloss: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.36 }),
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.94 }),
    // Lit from inside: the colour goes out again as light, whatever the room is like.
    glow: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0 }),
  };
  return plateMats;
}

/**
 * Fixes hard parts to a skeleton standing in its bind pose under `scene`,
 * which must sit on the origin unturned. Parts of one surface become one mesh,
 * each vertex following its part's bone, so a figure costs a few draws however
 * many parts it has.
 */
export function addPlates(scene: THREE.Object3D, plates: readonly Plate[]): void {
  scene.updateMatrixWorld(true);
  const bones: THREE.Object3D[] = [];
  const slot = (name: string): number => {
    const bone = scene.getObjectByName(`Bip01_${name}`);
    if (!bone) throw new Error(`The skeleton has no bone Bip01_${name}.`);
    const had = bones.indexOf(bone);
    return had >= 0 ? had : bones.push(bone) - 1;
  };
  const byKind = new Map<PlateKind, { plate: Plate; bone: number }[]>();
  for (const plate of plates) {
    let list = byKind.get(plate.kind);
    if (!list) byKind.set(plate.kind, (list = []));
    list.push({ plate, bone: slot(plate.bone) });
  }
  const skeleton = new THREE.Skeleton(bones as THREE.Bone[]);
  const colour = new THREE.Color();
  for (const [kind, list] of byKind) {
    const flat = list.map(({ plate }) => (plate.geometry.index ? plate.geometry.toNonIndexed() : plate.geometry));
    const total = flat.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), colours = new Float32Array(total * 3);
    const index = new Uint16Array(total * 4), weight = new Float32Array(total * 4);
    let at = 0;
    flat.forEach((g, i) => {
      const n = g.getAttribute('position').count;
      position.set(g.getAttribute('position').array, at * 3);
      normal.set(g.getAttribute('normal').array, at * 3);
      colour.set(list[i]!.plate.color);
      for (let v = at; v < at + n; v++) {
        colour.toArray(colours, v * 3);
        index[v * 4] = list[i]!.bone;
        weight[v * 4] = 1;
      }
      at += n;
      g.dispose();
      list[i]!.plate.geometry.dispose();
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    const base = plateMaterials()[kind];
    const mesh = new THREE.SkinnedMesh(geometry, base);
    if (kind === 'glow') {
      // An emissive map is not worth a download; the vertex colours are sent out as light in the shader instead.
      mesh.material = glowMaterial();
    }
    mesh.name = `Plates_${kind}`;
    mesh.castShadow = mesh.receiveShadow = kind !== 'glow';
    scene.add(mesh);
    mesh.bind(skeleton, new THREE.Matrix4());
    // Whatever the pose, the parts stay inside this.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, PERSON.height / 2, 0), 1.5);
  }
}

let glowMat: THREE.MeshStandardMaterial | null = null;

function glowMaterial(): THREE.MeshStandardMaterial {
  if (glowMat) return glowMat;
  const m = plateMaterials().glow;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * 1.6;');
  };
  m.customProgramCacheKey = () => 'plate-glow';
  return (glowMat = m);
}

export class People {
  private readonly models: Model[] = [];
  private readonly extra: THREE.Material[] = [];
  /** Hunter models other than the guards, each fetched when somebody first wears it. */
  private readonly hunters = new Map<string, Model | 'loading' | 'failed'>();
  private renderer: THREE.WebGLRenderer | null = null;
  private lite = false;
  private readonly sets = new Map<string, Promise<ClipSet>>();
  private gone = false;

  /**
   * Loads every character the packs list. `lite` picks the smaller files, for
   * phones and Low quality. Files the lobby fetched already are not fetched again.
   */
  static async load(renderer: THREE.WebGLRenderer, lite: boolean): Promise<People> {
    const people = new People();
    people.renderer = renderer;
    people.lite = lite;
    const cast = peopleFiles(await packIndex(), false).map(castOf).filter((c) => c !== null);
    if (!cast.length) throw new Error('The packs hold no people.');
    const setOf = (sex: string) => people.setOf(sex);

    const loaded = await Promise.all(cast.map(async (p) => {
      const [gltf, set] = await Promise.all([packFile(`people/${p.id}.glb`, lite).then((url) => loadModel(url, renderer)), setOf(p.sex)]);
      return { p, scene: gltf.scene, set };
    }));
    for (const { p, scene, set } of loaded) {
      people.dress(scene, lite);
      people.models.push(people.model(p.id, scene, set, p.role === 'hunter'));
      (scene.userData as { role?: string }).role = p.role;
    }
    return people;
  }

  /** The clips one sex shares, fetched once. */
  private setOf(sex: string): Promise<ClipSet> {
    let set = this.sets.get(sex);
    if (!set) {
      set = packFile(`people/clips_${sex}.glb`, this.lite).then((url) => loadModel(url, this.renderer!)).then((gltf) => {
        const stride = (gltf.scene.userData as { stride?: Stride }).stride;
        if (!stride) throw new Error(`clips_${sex}.glb does not say how it strides.`);
        return { scene: gltf.scene, clips: gltf.animations, hipLocal: gltf.scene.getObjectByName('Bip01')?.position.length() ?? 0, stride };
      });
      this.sets.set(sex, set);
    }
    return set;
  }

  private model(id: string, scene: THREE.Object3D, set: ClipSet, hunter: boolean): Model {
    const { clips, ratio } = fitClips(set, scene);
    scene.updateMatrixWorld(true);
    // A character smaller than the clips' owner takes shorter strides.
    const size = ratio * (scene.getObjectByName('Bip01')?.parent?.getWorldScale(_a).y ?? 0.01) / 0.01;
    const s = set.stride;
    return {
      id, scene, clips,
      gait: { walkPace: s.walkPace * size, runPace: s.runPace * size, walkSeconds: s.walkSeconds, runSeconds: s.runSeconds },
      lead: { walk: s.walkLead, run: s.runLead },
      aim: hunter ? aimRig(scene) : null,
    };
  }

  /**
   * Whether a hunter model can be drawn yet. The first question about a model
   * starts fetching it; a model that cannot be had stays false, and whoever
   * wears it is drawn as a guard.
   */
  hunterReady(id: string, kit: HunterKit): boolean {
    const had = this.hunters.get(id);
    if (had === undefined) {
      this.hunters.set(id, 'loading');
      void this.loadHunter(id, kit).then((model) => {
        if (this.gone) disposeScene(model.scene, new Set());
        else this.hunters.set(id, model);
      }, (err) => {
        console.warn(`The realistic ${id} could not be loaded; drawing a guard.`, err);
        this.hunters.set(id, 'failed');
      });
      return false;
    }
    return typeof had === 'object';
  }

  private async loadHunter(id: string, kit: HunterKit): Promise<Model> {
    const real = kit.real;
    const setJob = this.setOf(real.clips);
    let scene: THREE.Object3D;
    if (real.body) {
      const [gltf] = await Promise.all([packFile(`hunters/${real.body}.glb`, this.lite).then((url) => loadModel(url, this.renderer!)), setJob]);
      scene = gltf.scene;
      this.dress(scene, this.lite);
    } else {
      // No body: the clips' own skeleton, stood at the height every hunter has.
      const bare = (await setJob).scene.clone(true);
      bare.updateMatrixWorld(true);
      const head = bare.getObjectByName('Bip01_Head')?.getWorldPosition(_a).y;
      if (!head) throw new Error('The clips hold no skeleton.');
      bare.scale.setScalar((PERSON.height - HEAD_ROOM) / head);
      scene = new THREE.Group();
      scene.name = 'Person';
      scene.add(bare);
    }
    scene.updateMatrixWorld(true);
    const at = (bone: string): THREE.Vector3 => {
      const o = scene.getObjectByName(`Bip01_${bone}`);
      if (!o) throw new Error(`The skeleton has no bone Bip01_${bone}.`);
      return o.getWorldPosition(new THREE.Vector3());
    };
    addPlates(scene, real.plates(at));
    const model = this.model(id, scene, await setJob, true);
    (scene.userData as { role?: string }).role = 'model';
    return model;
  }

  /** Shadows, culling, and hair with soft edges. */
  private dress(scene: THREE.Object3D, lite: boolean): void {
    scene.updateMatrixWorld(true);
    const fringes: [THREE.SkinnedMesh, THREE.SkinnedMesh][] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      // The bind pose has the arms out, so its sphere holds every pose once it is a little bigger.
      // Measured through the skeleton: the packed vertices alone are not in the mesh's own space.
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius *= 1.3;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material.alphaTest <= 0) return;
      // Hair, lashes and brows: cards with holes in.
      if (lite) {
        material.alphaTest = 0.4;
        return;
      }
      // The solid middle is drawn as before. Its soft edge is drawn again on top, blended, so strands fade out instead of ending in steps.
      material.alphaTest = 0.6;
      const soft = material.clone();
      soft.transparent = true;
      soft.alphaTest = 0.03;
      soft.depthWrite = false;
      soft.forceSinglePass = true;
      this.extra.push(soft);
      const fringe = mesh.clone();
      fringe.material = soft;
      fringe.castShadow = false;
      fringe.renderOrder = 1;
      fringe.name = `${mesh.name}_soft`;
      fringes.push([mesh, fringe]);
    });
    for (const [mesh, fringe] of fringes) mesh.parent!.add(fringe);
  }

  /** Who there is to draw for each side. */
  roster(role: 'hunter' | 'prop'): string[] {
    return this.models.filter((m) => (m.scene.userData as { role?: string }).role === role).map((m) => m.id);
  }

  /** `wears` is the hunter model worn; anything not ready here is drawn as a guard. */
  figure(role: Role, id: string, wears: string = DEFAULT_HUNTER): Figure | null {
    const hunter = role === 'hunter';
    const worn = hunter && wears !== DEFAULT_HUNTER ? this.hunters.get(wears) : undefined;
    if (typeof worn === 'object') return new RealPerson(worn, true);
    const model = pick(this.models.filter((m) => (m.scene.userData as { role?: string }).role === (hunter ? 'hunter' : 'prop')), id);
    return model ? new RealPerson(model, hunter) : null;
  }

  dispose(): void {
    this.gone = true;
    const seen = new Set<THREE.Material>();
    for (const m of this.models) disposeScene(m.scene, seen);
    for (const m of this.hunters.values()) if (typeof m === 'object') disposeScene(m.scene, seen);
    for (const mat of this.extra) mat.dispose();
    this.models.length = 0;
    this.hunters.clear();
  }
}

function disposeScene(scene: THREE.Object3D, seen: Set<THREE.Material>): void {
  // The hard parts' materials belong to every model, and stay.
  const shared = new Set<THREE.Material>(plateMats ? Object.values(plateMats) : []);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const mat of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      if (seen.has(mat) || shared.has(mat)) continue;
      seen.add(mat);
      mat.map?.dispose();
      mat.normalMap?.dispose();
      mat.dispose();
    }
  });
}

let nextSlot = 0;

class RealPerson implements Figure {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<ClipName, THREE.AnimationAction>();
  private readonly motion: Motion = newMotion();
  private readonly spine: THREE.Object3D | undefined;
  private readonly neck: THREE.Object3D | undefined;
  private readonly head: THREE.Object3D | undefined;
  private readonly arm: { upperArm: THREE.Object3D; forearm: THREE.Object3D; hand: THREE.Object3D; fingers: [THREE.Object3D, THREE.Quaternion][] } | null = null;
  private readonly stamp: THREE.Object3D | null = null;
  /** Staggers far people's pose updates, so they do not all land on one frame. */
  private readonly slot = nextSlot++;
  private tick = 0;
  private pending = 0;
  /** Drawn since the last update. Starts true so the first frame is posed. */
  private seen = true;
  private distance = 0;

  constructor(private readonly model: Model, hunter: boolean) {
    const body = cloneSkinned(model.scene);
    this.root.add(body);
    this.mixer = new THREE.AnimationMixer(body);
    for (const name of CLIP_NAMES) {
      const clip = model.clips.get(name);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.setEffectiveWeight(name === 'idle' ? 1 : 0);
      action.play();
      this.actions.set(name, action);
    }
    // Each copy starts somewhere else in its idle, so a row of people does not breathe in step.
    const idle = this.actions.get('idle');
    if (idle) idle.time = Math.random() * idle.getClip().duration;
    // The stride is set by hand each frame, to keep walk and run in step.
    for (const name of ['walk', 'run'] as const) this.actions.get(name)?.setEffectiveTimeScale(0);
    this.motion.phase = Math.random();

    this.spine = body.getObjectByName('Bip01_Spine2');
    this.neck = body.getObjectByName('Bip01_Neck');
    this.head = body.getObjectByName('Bip01_Head');
    if (hunter && model.aim) {
      const upperArm = body.getObjectByName(`${R}UpperArm`), forearm = body.getObjectByName(`${R}Forearm`), hand = body.getObjectByName(`${R}Hand`);
      if (upperArm && forearm && hand) {
        const fingers: [THREE.Object3D, THREE.Quaternion][] = [];
        hand.traverse((o) => {
          const q = model.aim!.grip.get(o.name);
          if (q) fingers.push([o, q]);
        });
        this.arm = { upperArm, forearm, hand, fingers };
        this.stamp = stampModel();
        this.root.add(this.stamp);
      }
    }

    let first = true;
    body.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.frustumCulled = mesh.boundingSphere !== null;
      if (!first) return;
      first = false;
      // Being drawn is the only news of the camera this class gets: people out of view are not posed.
      mesh.onBeforeRender = (_r, _s, camera) => {
        this.seen = true;
        if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) this.distance = _e.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.root.position);
      };
    });
  }

  update(p: RenderPlayer, speed: number, dt: number): void {
    const { model, motion } = this;
    stepMotion(motion, dt, p.moving, p.grounded, speed, p.pos[1], model.gait);
    this.root.rotation.y = p.yaw + Math.PI;
    this.pending += dt;
    this.tick++;
    const seen = this.seen;
    this.seen = false;
    if (!seen || (this.tick + this.slot) % poseEvery(this.distance)) return;

    for (const [name, action] of this.actions) {
      const w = motion.weight[name];
      action.setEffectiveWeight(w < 0.004 ? 0 : w);
    }
    const walk = this.actions.get('walk'), run = this.actions.get('run');
    if (walk) walk.time = ((motion.phase + model.lead.walk) % 1) * walk.getClip().duration;
    if (run) run.time = ((motion.phase + model.lead.run) % 1) * run.getClip().duration;
    this.mixer.update(this.pending);
    this.pending = 0;

    const pitch = THREE.MathUtils.clamp(p.pitch, -1.4, 1.4);
    const left = _c.copy(LEFT).applyQuaternion(this.root.quaternion).clone();
    // Looking up tips the head back, which is a turn the other way about the character's left.
    if (this.arm && this.spine) turn(this.spine, left, -pitch * 0.2);
    if (this.neck) turn(this.neck, left, -pitch * 0.15);
    if (this.head) turn(this.head, left, -pitch * (this.arm ? 0.3 : 0.45));
    if (this.arm && model.aim && this.stamp) this.aim(pitch, left);
  }

  /** Holds the stamp out in the right hand, pointed where the hunter looks. */
  private aim(pitch: number, left: THREE.Vector3): void {
    const { upperArm, forearm, hand, fingers } = this.arm!;
    const rig = this.model.aim!;
    const turnBack = _d.copy(this.root.quaternion).invert();
    upperArm.updateWorldMatrix(true, false);
    const shoulder = new THREE.Vector3().setFromMatrixPosition(upperArm.matrixWorld).sub(this.root.position).applyQuaternion(turnBack);
    const grip = stampHold(shoulder, pitch, (rig.upper + rig.fore) * 0.78, new THREE.Vector3());
    const bend = elbow(shoulder, grip, rig.upper, rig.fore, new THREE.Vector3(-0.5, -1, -0.25), new THREE.Vector3());
    const facing = this.root.quaternion;
    const along = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    const upperWay = bend.clone().sub(shoulder).normalize().applyQuaternion(facing);
    const foreWay = grip.clone().sub(bend).normalize().applyQuaternion(facing);
    const aimWay = along.clone().applyQuaternion(facing);
    point(upperArm, rig.upperArm, upperWay);
    // The palm turns from facing down at the elbow to facing inwards at the grip.
    lay(forearm, rig.forearm, foreWay, new THREE.Vector3(0.6, -0.8, 0).applyQuaternion(facing));
    lay(hand, rig.hand, aimWay, left);
    for (const [bone, q] of fingers) bone.quaternion.copy(q);
    this.stamp!.position.copy(grip).addScaledVector(along, 0.075);
    this.stamp!.rotation.x = -pitch;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
