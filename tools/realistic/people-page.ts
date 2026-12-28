/**
 * Runs in Chrome, driven by bake-people.ts: reads a Rocketbox character and
 * its animations from FBX with three.js and hands back one GLB.
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';

const quiet = new THREE.LoadingManager();
// Textures are attached by hand below, so the loader's own requests go nowhere.
quiet.setURLModifier((url) => (/\.(tga|png|jpg|jpeg|bmp|dds)$/i.test(url) ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' : url));
quiet.addHandler(/\.tga$/i, new THREE.TextureLoader(quiet));

async function inspect(url: string): Promise<unknown> {
  const fbx = await new FBXLoader(quiet).loadAsync(url);
  const box = new THREE.Box3().setFromObject(fbx);
  const meshes: unknown[] = [];
  const bones: string[] = [];
  fbx.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if ((o as THREE.Bone).isBone) bones.push(o.name);
    if (m.isMesh) {
      meshes.push({
        name: m.name, skinned: !!m.isSkinnedMesh, vertices: m.geometry.getAttribute('position').count,
        groups: m.geometry.groups.length,
        materials: [m.material].flat().map((mat) => ({ name: mat.name, type: mat.type, map: (mat as THREE.MeshPhongMaterial).map?.name, transparent: mat.transparent })),
      });
    }
  });
  return {
    size: box.getSize(new THREE.Vector3()).toArray(), min: box.min.toArray(), scale: fbx.scale.toArray(), rotation: fbx.rotation.toArray(),
    children: fbx.children.map((c) => `${c.type}:${c.name}`), meshes, bones: bones.length, firstBones: bones.slice(0, 12),
    animations: fbx.animations.map((a) => ({ name: a.name, duration: a.duration, tracks: a.tracks.length, first: a.tracks.slice(0, 6).map((t) => t.name) })),
  };
}

export interface PersonSpec {
  fbx: string;
  /** Material name (as in the FBX, without the character's prefix) to its pictures. */
  textures: Record<string, { color: string; normal?: string }>;
  /** Clip name to the FBX that holds it. */
  clips: Record<string, string>;
  textureSize: number;
  flipNormalGreen: boolean;
}

async function picture(url: string, size: number, flipGreen = false): Promise<{ canvas: HTMLCanvasElement; alpha: boolean }> {
  const data = await new TGALoader().loadAsync(url);
  const { width, height } = data.image as { width: number; height: number };
  const pixels = new Uint8ClampedArray((data.image as { data: Uint8Array }).data);
  let alpha = false;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i]! < 250) alpha = true;
    if (flipGreen) pixels[i - 2] = 255 - pixels[i - 2]!;
  }
  const full = document.createElement('canvas');
  full.width = width;
  full.height = height;
  full.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(size, width);
  canvas.height = Math.min(size, height);
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(full, 0, 0, canvas.width, canvas.height);
  return { canvas, alpha };
}

async function convert(spec: PersonSpec): Promise<{ glb: string; report: unknown }> {
  const fbx = await new FBXLoader(quiet).loadAsync(spec.fbx);
  const bones = new Set<string>();
  const drop: THREE.Object3D[] = [];
  let body: THREE.SkinnedMesh | null = null;
  fbx.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.add(o.name);
    else if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh;
    else if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  if (!body) throw new Error('No skinned mesh in the character.');
  const mesh = body as THREE.SkinnedMesh;

  // ---- materials from the scanned pictures
  const used: string[] = [];
  const made = await Promise.all([mesh.material].flat().map(async (old) => {
    const key = Object.keys(spec.textures).find((k) => old.name.endsWith(k));
    if (!key) throw new Error(`No pictures given for material ${old.name}`);
    used.push(`${old.name} -> ${key}`);
    const t = spec.textures[key]!;
    const colour = await picture(t.color, spec.textureSize);
    const map = new THREE.CanvasTexture(colour.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ name: key, map, roughness: 0.78, metalness: 0 });
    if (t.normal) mat.normalMap = new THREE.CanvasTexture((await picture(t.normal, spec.textureSize, spec.flipNormalGreen)).canvas);
    if (colour.alpha) {
      // Hair, lashes and the like: cut out, seen from both sides.
      mat.alphaTest = 0.45;
      mat.side = THREE.DoubleSide;
    }
    return mat;
  }));
  mesh.material = Array.isArray(mesh.material) ? made : made[0]!;

  // ---- stand it on the origin, in metres, facing +Z
  fbx.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const position = mesh.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) box.expandByPoint(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld));
  const height = box.max.y - box.min.y;
  const root = new THREE.Group();
  root.name = 'Person';
  const scale = height > 10 ? 0.01 : 1;
  fbx.scale.multiplyScalar(scale);
  fbx.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
  root.add(fbx);

  // ---- animations: turns of the bones this character has, and the hips' rise and fall
  const clips: THREE.AnimationClip[] = [];
  const clipReport: unknown[] = [];
  for (const [name, url] of Object.entries(spec.clips)) {
    const source = (await new FBXLoader(quiet).loadAsync(url)).animations[0];
    if (!source) throw new Error(`No animation in ${url}`);
    const tracks: THREE.KeyframeTrack[] = [];
    let travel = [0, 0, 0];
    for (const track of source.tracks) {
      const [bone, property] = track.name.split('.') as [string, string];
      if (!bones.has(bone)) continue;
      if (property === 'quaternion') tracks.push(track);
      if (property === 'position' && bone === 'Bip01') {
        const values = track.values;
        const n = values.length / 3;
        travel = [0, 1, 2].map((a) => values[(n - 1) * 3 + a]! - values[a]!);
        // Walks and runs cover ground in the file; the game moves the player, so the stride stays on the spot.
        const still = values.slice();
        for (let i = 0; i < n; i++) for (const a of [0, 2]) still[i * 3 + a] = values[i * 3 + a]! - values[a]! - (travel[a]! * i) / (n - 1) ;
        tracks.push(new THREE.VectorKeyframeTrack(track.name, track.times, still));
      }
    }
    clips.push(new THREE.AnimationClip(name, source.duration, tracks));
    // Metres a second the feet were moving at, so the game can match the stride to the speed.
    clips[clips.length - 1]!.userData = { speed: (Math.hypot(travel[0]!, travel[2]!) * scale) / source.duration };
    clipReport.push({ name, duration: source.duration, tracks: tracks.length, travel });
  }

  const glb = (await new GLTFExporter().parseAsync(root, { binary: true, animations: clips, onlyVisible: false })) as ArrayBuffer;
  const bytes = new Uint8Array(glb);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return {
    glb: btoa(text),
    report: { height: height * scale, scale, size: box.getSize(new THREE.Vector3()).toArray(), rotation: fbx.rotation.toArray(), materials: used, bones: bones.size, clips: clipReport, bytes: bytes.length },
  };
}

Object.assign(window, { inspect, convert });
document.title = 'ready';
