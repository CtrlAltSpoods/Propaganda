/**
 * Runs in Chrome, driven by bake-people.ts: reads Rocketbox characters and
 * animations from FBX with three.js and hands back GLB files without pictures.
 * The pictures are added afterwards, in Node, where their alpha survives.
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const quiet = new THREE.LoadingManager();
// No picture is wanted from the FBX files, so the loader's own requests go nowhere.
quiet.setURLModifier((url) => (/\.(tga|png|jpg|jpeg|bmp|dds)$/i.test(url) ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' : url));
quiet.addHandler(/\.tga$/i, new THREE.TextureLoader(quiet));

const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const rad = THREE.MathUtils.degToRad;

export interface PersonSpec {
  fbx: string;
  /** Material names to keep, as the FBX ends them: body, head, opacity and so on. */
  parts: string[];
  /** Materials left out with their triangles, such as a holstered pistol. */
  drop: string[];
  /** The character is scaled to stand between these, in metres, so it fits the players' hit box. */
  minHeight: number;
  maxHeight: number;
}

interface Loaded {
  fbx: THREE.Group;
  meshes: THREE.SkinnedMesh[];
  bones: Map<string, THREE.Bone>;
}

async function load(url: string): Promise<Loaded> {
  const fbx = await new FBXLoader(quiet).loadAsync(url);
  const bones = new Map<string, THREE.Bone>();
  const meshes: THREE.SkinnedMesh[] = [];
  const drop: THREE.Object3D[] = [];
  fbx.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
    else if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
    else if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera || (o as THREE.Mesh).isMesh) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  if (!meshes.length) throw new Error(`No skinned mesh in ${url}`);
  return { fbx, meshes, bones };
}

function toBase64(glb: ArrayBuffer): string {
  const bytes = new Uint8Array(glb);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const dot = document.createElement('canvas');
dot.width = dot.height = 4;
dot.getContext('2d')!.fillRect(0, 0, 4, 4);
const blank = new THREE.CanvasTexture(dot);

/** One character: skin and skeleton, standing on the origin in metres, facing +Z. No animations. */
async function convert(spec: PersonSpec): Promise<{ glb: string; report: unknown }> {
  const { fbx, meshes, bones } = await load(spec.fbx);
  const used: string[] = [];
  let triangles = 0;
  const made = new Map<string, THREE.MeshStandardMaterial>();
  for (const mesh of meshes) {
    const olds = [mesh.material].flat();
    const geometry = mesh.geometry;
    const count = (geometry.index ?? geometry.getAttribute('position')).count;
    const at = (i: number) => (geometry.index ? geometry.index.getX(i) : i);
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
    // The file cuts each material into several runs; one run a material means one draw each.
    const runs = new Map<THREE.MeshStandardMaterial, number[]>();
    for (const g of groups) {
      const old = olds[g.materialIndex ?? 0]!;
      if (spec.drop.some((k) => old.name.endsWith(k))) {
        if (!used.includes(`${old.name} dropped`)) used.push(`${old.name} dropped`);
        continue;
      }
      const key = spec.parts.find((k) => old.name.endsWith(k));
      if (!key) throw new Error(`Material ${old.name} is neither kept nor dropped`);
      let mat = made.get(key);
      if (!mat) {
        // A stand-in picture, or the exporter leaves out the texture coordinates of a material that has none.
        mat = new THREE.MeshStandardMaterial({ name: key, roughness: 0.8, metalness: 0, map: blank });
        made.set(key, mat);
        used.push(`${old.name} -> ${key}`);
      }
      let run = runs.get(mat);
      if (!run) runs.set(mat, (run = []));
      for (let i = g.start; i < g.start + g.count; i++) run.push(at(i));
    }
    if (!runs.size) {
      mesh.removeFromParent();
      continue;
    }
    const index: number[] = [];
    geometry.clearGroups();
    for (const run of runs.values()) {
      geometry.addGroup(index.length, run.length, geometry.groups.length);
      for (const i of run) index.push(i);
      triangles += run.length / 3;
    }
    geometry.setIndex(index);
    mesh.material = [...runs.keys()];
  }
  const live = meshes.filter((m) => m.parent);

  fbx.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const mesh of live) {
    const index = mesh.geometry.index!;
    for (let i = 0; i < index.count; i++) box.expandByPoint(mesh.getVertexPosition(index.getX(i), v).applyMatrix4(mesh.matrixWorld));
  }
  const raw = box.max.y - box.min.y;
  const unit = raw > 10 ? 0.01 : 1;
  const natural = raw * unit;
  const height = THREE.MathUtils.clamp(natural, spec.minHeight, spec.maxHeight);
  const scale = (unit * height) / natural;
  const hips = bones.get('Bip01')!.getWorldPosition(new THREE.Vector3());
  const root = new THREE.Group();
  root.name = 'Person';
  fbx.scale.multiplyScalar(scale);
  fbx.position.set(-hips.x * scale, -box.min.y * scale, -hips.z * scale);
  root.add(fbx);

  const glb = (await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false })) as ArrayBuffer;
  return {
    glb: toBase64(glb),
    report: {
      natural: +natural.toFixed(3), height: +height.toFixed(3), depth: +((box.max.z - box.min.z) * unit).toFixed(2),
      hips: +((hips.y - box.min.y) * unit).toFixed(3), triangles, materials: used, bones: bones.size,
    },
  };
}

/** A turn of one bone about an axis of the character (x is its left, y up, z its front), in degrees. */
export type Turn = [bone: string, axis: 'x' | 'y' | 'z', degrees: number];

export interface Pose {
  /** Turns applied on top of the standing pose, parents before children. */
  turns: Turn[];
  /** Lower the hips until the feet are back on the floor. */
  grounded?: boolean;
}

export interface ClipSpec {
  /** A character of the sex these clips are for; only its skeleton is used. */
  fbx: string;
  /** Clip name to the FBX that holds it. */
  recorded: Record<string, string>;
  /** Clips made here from poses: each is a loop through its poses. */
  posed: Record<string, { seconds: number; poses: Pose[] }>;
  /** Frames a second kept from the recordings. */
  fps: number;
  /** Longest a recorded clip may run, in seconds; the end is blended into the start. */
  longest: number;
}

const FINGERS = /Finger|Toe/;

function turn(bone: THREE.Object3D, axis: THREE.Vector3, degrees: number): void {
  bone.updateWorldMatrix(true, false);
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, rad(degrees)).multiply(world)));
}

/** The clips one sex shares: a skeleton without skin, and the animations that move it. */
async function clips(spec: ClipSpec): Promise<{ glb: string; report: unknown }> {
  const { fbx, meshes, bones } = await load(spec.fbx);
  for (const m of meshes) m.removeFromParent();
  const hip = bones.get('Bip01')!;
  const rest = new Map([...bones].map(([name, b]) => [name, b.quaternion.clone()]));
  const restHip = hip.position.clone();
  const unit = restHip.length() > 10 ? 0.01 : 1;
  const out: THREE.AnimationClip[] = [];
  const report: Record<string, unknown> = { hip: +(restHip.length() * unit).toFixed(3) };
  let standing: Map<string, THREE.Quaternion> | null = null;
  let standingHip = restHip.clone();

  for (const [name, url] of Object.entries(spec.recorded)) {
    const source = (await new FBXLoader(quiet).loadAsync(url)).animations[0];
    if (!source) throw new Error(`No animation in ${url}`);
    const length = Math.min(source.duration, spec.longest);
    const n = Math.max(2, Math.round(length * spec.fps) + 1);
    const times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * length);
    const tracks: THREE.KeyframeTrack[] = [];
    let travel = 0;
    // A clip cut short would jump at the loop, so its last stretch slides back into its first frame.
    const cut = length < source.duration - 1e-3;
    const blendFrom = cut ? Math.max(0, n - 1 - Math.round(spec.fps * 0.6)) : n;
    const back = (i: number) => (i >= blendFrom ? (i - blendFrom + 1) / (n - blendFrom) : 0);
    for (const track of source.tracks) {
      const [bone, property] = track.name.split('.') as [string, string];
      if (!bones.has(bone)) continue;
      const sample = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
      const at = (t: number) => Array.from(sample.evaluate(t) as ArrayLike<number>);
      if (property === 'quaternion') {
        if (FINGERS.test(bone)) {
          // Fingers and toes hold one pose for the whole clip.
          tracks.push(new THREE.QuaternionKeyframeTrack(track.name, [0], at(length / 2)));
          continue;
        }
        const values: number[] = [];
        const first = new THREE.Quaternion().fromArray(at(0));
        const q = new THREE.Quaternion();
        for (let i = 0; i < n; i++) {
          q.fromArray(at(times[i]!));
          if (back(i)) q.slerp(first, back(i));
          values.push(...q.toArray());
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(track.name, times, values));
      } else if (property === 'position' && bone === 'Bip01') {
        const start = at(0), end = at(source.duration);
        const full = [0, 1, 2].map((a) => end[a]! - start[a]!);
        travel = (Math.hypot(full[0]!, full[2]!) / source.duration) * unit;
        const values: number[] = [];
        for (let i = 0; i < n; i++) {
          const p = at(times[i]!);
          const part = times[i]! / source.duration;
          // Walks and runs cover ground in the file; the game moves the player, so the stride stays on the spot.
          const w = back(i);
          values.push((p[0]! - start[0]! - full[0]! * part) * (1 - w), p[1]! + (start[1]! - p[1]!) * w, (p[2]! - start[2]! - full[2]! * part) * (1 - w));
        }
        tracks.push(new THREE.VectorKeyframeTrack(track.name, times, values));
      }
    }
    const clip = new THREE.AnimationClip(name, length, tracks);
    out.push(clip);
    // Where in the clip the left foot is furthest ahead of the right, so walk and run can be kept in step.
    const mixer = new THREE.AnimationMixer(fbx);
    mixer.clipAction(clip).play();
    let lead = 0, most = -Infinity;
    const l = new THREE.Vector3(), r = new THREE.Vector3();
    for (let i = 0; i < 48; i++) {
      mixer.setTime((i / 48) * length);
      fbx.updateMatrixWorld(true);
      const ahead = bones.get('Bip01_L_Foot')!.getWorldPosition(l).z - bones.get('Bip01_R_Foot')!.getWorldPosition(r).z;
      if (ahead > most) {
        most = ahead;
        lead = i / 48;
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(fbx);
    report[name] = { seconds: +length.toFixed(3), of: +source.duration.toFixed(2), tracks: tracks.length, frames: n, pace: +travel.toFixed(3), lead: +lead.toFixed(3), reach: +(most * unit).toFixed(2) };

    if (name === 'idle') {
      // The standing pose the made-up clips start from.
      standing = new Map();
      for (const track of tracks) {
        const [bone, property] = track.name.split('.') as [string, string];
        if (property === 'quaternion') standing.set(bone, new THREE.Quaternion().fromArray(Array.from(track.values.slice(0, 4))));
        else standingHip = new THREE.Vector3().fromArray(Array.from(track.values.slice(0, 3)));
      }
    }
  }
  if (!standing) throw new Error('The clips need an idle to pose from.');
  const posed = standing;

  const stand = () => {
    for (const [name, b] of bones) b.quaternion.copy(posed.get(name) ?? rest.get(name)!);
    hip.position.copy(standingHip);
    fbx.updateMatrixWorld(true);
  };
  const soles = () => Math.min(...['Bip01_L_Toe0', 'Bip01_R_Toe0', 'Bip01_L_Foot', 'Bip01_R_Foot'].map((n) => bones.get(n)?.getWorldPosition(new THREE.Vector3()).y ?? Infinity));
  stand();
  const floor = soles();
  for (const [name, { seconds, poses }] of Object.entries(spec.posed)) {
    const keys = [...poses, poses[0]!];
    const times = keys.map((_, i) => (i / (keys.length - 1)) * seconds);
    const values = new Map<string, number[]>();
    const hips: number[] = [];
    for (const pose of keys) {
      stand();
      for (const [bone, axis, degrees] of pose.turns) {
        const b = bones.get(bone);
        if (!b) throw new Error(`No bone ${bone}`);
        turn(b, AXES[axis], degrees);
      }
      fbx.updateMatrixWorld(true);
      // The skeleton is still in the file's own units here, as hip heights are.
      const drop = pose.grounded ? soles() - floor : 0;
      hips.push(standingHip.x, standingHip.y - drop, standingHip.z);
      for (const [bone, b] of bones) {
        if (!posed.has(bone)) continue;
        let list = values.get(bone);
        if (!list) values.set(bone, (list = []));
        list.push(...b.quaternion.toArray());
      }
    }
    const tracks: THREE.KeyframeTrack[] = [new THREE.VectorKeyframeTrack('Bip01.position', times, hips)];
    for (const [bone, list] of values) {
      // A bone no pose moves needs one key, not one for each pose.
      const same = list.every((x, i) => Math.abs(x - list[i % 4]!) < 1e-6);
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, same ? [0] : times, same ? list.slice(0, 4) : list));
    }
    out.push(new THREE.AnimationClip(name, seconds, tracks));
    report[name] = { seconds, tracks: tracks.length, poses: poses.length };
  }

  // Back to the bind pose, so the skeleton in the file says how tall the clips' owner is.
  for (const [name, b] of bones) b.quaternion.copy(rest.get(name)!);
  hip.position.copy(restHip);
  const root = new THREE.Group();
  root.name = 'Clips';
  root.add(fbx);
  const glb = (await new GLTFExporter().parseAsync(root, { binary: true, animations: out, onlyVisible: false })) as ArrayBuffer;
  return { glb: toBase64(glb), report };
}

Object.assign(window, { convert, clips });
document.title = 'ready';
