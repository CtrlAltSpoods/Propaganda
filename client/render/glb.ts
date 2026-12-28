/** Loads the visible side of an imported map with three.js. */
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import dracoJs from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import basisJs from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import basisWasm from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';
import { type Json, readContainer } from '../../shared/maps/glb-file.ts';
import { applyPropChoices, listAssets } from '../../shared/maps/glb-assets.ts';
import { matrixYaw, nodeKeys, sunNode, walkScene } from '../../shared/maps/glb-nodes.ts';
import type { MapAsset, PropChoices, Vec3 } from '../../shared/types.ts';
import type { GlbVisual } from '../contracts.ts';

/** More lamps than this would make every surface expensive to draw. */
const MAX_LAMPS = 16;

/**
 * Loads a map's scenery and prop models. Pass the game's renderer so that KTX2
 * textures use the formats its graphics card supports; without it a temporary
 * one is made to find out. `choices` must be the ones the map was read with.
 */
export async function loadGlbVisual(url: string, renderer?: THREE.WebGLRenderer, choices?: PropChoices): Promise<GlbVisual> {
  const { json, bin } = await download(url);
  applyPropChoices(json, choices);
  const walked = walkScene(json);
  const keys = nodeKeys(json);
  const lit = walked.filter((n) => n.prop < 0 && json.nodes[n.index].extensions?.KHR_lights_punctual?.light !== undefined);
  const sun = sunNode(json, lit.map((n) => n.index));
  const hidden = new Set(walked.filter((n) => n.kind === 'col' || n.kind === 'spawnProp' || n.kind === 'spawnHunter').map((n) => n.index));
  prepare(json, hidden);
  const gltf = await decode(json, bin, renderer);
  return split(gltf, json, keys, new Map(walked.map((n) => [n.index, n])), hidden, sun);
}

export interface GlbAssets {
  assets: MapAsset[];
  /** One copy of an asset, base at the origin and front +Z, with its size. Shares its geometry and materials. */
  object(id: number): { object: THREE.Object3D; size: Vec3 } | null;
  /** Everything that was loaded, for disposal. */
  scene: THREE.Object3D;
}

/** Loads a map's file to look at its assets one by one. */
export async function loadGlbAssets(url: string, renderer?: THREE.WebGLRenderer): Promise<GlbAssets> {
  const { json, bin } = await download(url);
  const assets = listAssets(json);
  const walked = walkScene(json);
  const hidden = new Set(walked.filter((n) => n.kind === 'col' || n.kind === 'spawnProp' || n.kind === 'spawnHunter').map((n) => n.index));
  prepare(json, hidden);
  const { scene, parser } = await decode(json, bin, renderer);
  scene.updateMatrixWorld(true);
  const byNode = new Map<number, THREE.Object3D>();
  scene.traverse((o) => {
    const index = (parser.associations.get(o) as { nodes?: number } | undefined)?.nodes;
    // The pieces of a mesh with several materials carry its number too; the parent comes first.
    if (index !== undefined && !byNode.has(index)) byNode.set(index, o);
  });
  return {
    assets,
    scene,
    object(id) {
      const source = byNode.get(id);
      if (!source) return null;
      const copy = source.clone();
      const lights: THREE.Object3D[] = [];
      copy.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o); });
      for (const l of lights) l.removeFromParent();
      const object = asProp(copy);
      const box = new THREE.Box3().setFromObject(object, true);
      return box.isEmpty() ? null : { object, size: box.getSize(new THREE.Vector3()).toArray() as Vec3 };
    },
  };
}

/** Loads any GLB as it is, animations included, with the decoders the game bundles. */
export async function loadModel(url: string, renderer?: THREE.WebGLRenderer): Promise<GLTF> {
  const { json, bin } = await download(url);
  return decode(json, bin, renderer);
}

async function download(url: string): Promise<{ json: Json; bin: Uint8Array }> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`The map could not be downloaded (${response.status}).`);
  const { json, bin } = readContainer(new Uint8Array(await response.arrayBuffer()));
  json.scene ??= 0;
  json.nodes ??= [];
  for (const n of json.nodes) n.children ??= [];
  json.scenes[json.scene].nodes ??= [];
  return { json, bin };
}

/** One decoder of KTX2 textures for all files being read at the same time, because each starts its own workers. */
let shared: { loader: KTX2Loader; users: number } | null = null;

function borrowKtx2(renderer?: THREE.WebGLRenderer): { loader: KTX2Loader; done(): void } {
  if (!shared) {
    const manager = new THREE.LoadingManager();
    // The transcoder's files have hashed names in a build, so point its fixed names at them.
    manager.setURLModifier((u) => (u.endsWith('basis_transcoder.js') ? basisJs : u.endsWith('basis_transcoder.wasm') ? basisWasm : u));
    const loader = new KTX2Loader(manager).setTranscoderPath('basis/');
    const probe = renderer ?? new THREE.WebGLRenderer();
    loader.detectSupport(probe);
    if (!renderer) {
      probe.dispose();
      probe.forceContextLoss();
    }
    shared = { loader, users: 0 };
  }
  const mine = shared;
  mine.users++;
  return {
    loader: mine.loader,
    done() {
      if (--mine.users > 0) return;
      mine.loader.dispose();
      shared = null;
    },
  };
}

async function decode(json: Json, bin: Uint8Array, renderer?: THREE.WebGLRenderer): Promise<GLTF> {
  const manager = new THREE.LoadingManager();
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const draco = new DRACOLoader(manager).setDecoderPath({ js: dracoJs, wasm: dracoWasm } as unknown as string);
  loader.setDRACOLoader(draco);
  const ktx2 = json.textures?.some((t: Json) => t.extensions?.KHR_texture_basisu) ? borrowKtx2(renderer) : null;
  if (ktx2) loader.setKTX2Loader(ktx2.loader);
  try {
    return await loader.parseAsync(pack(json, bin), '');
  } finally {
    draco.dispose();
    ktx2?.done();
  }
}

/** Leaves out what the game never draws, and translates one old kind of material. */
function prepare(json: Json, hidden: Set<number>): void {
  delete json.animations;
  json.scenes = [json.scenes[json.scene]];
  json.scene = 0;
  for (const node of json.nodes) delete node.camera;
  for (const i of hidden) {
    const node = json.nodes[i];
    delete node.mesh;
    delete node.skin;
    delete node.extensions;
  }
  for (const m of json.materials ?? []) {
    const old = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if (!old || m.pbrMetallicRoughness?.baseColorTexture) continue;
    m.pbrMetallicRoughness = {
      baseColorFactor: old.diffuseFactor ?? [1, 1, 1, 1],
      ...(old.diffuseTexture && { baseColorTexture: old.diffuseTexture }),
      metallicFactor: 0,
      roughnessFactor: old.specularGlossinessTexture ? 0.7 : 1 - (old.glossinessFactor ?? 1),
    };
  }
}

/** Puts the edited description and the original data back into one GLB. */
function pack(json: Json, bin: Uint8Array): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(text.length / 4) * 4, binLength = Math.ceil(bin.length / 4) * 4;
  const out = new ArrayBuffer(12 + 8 + jsonLength + (binLength ? 8 + binLength : 0));
  const view = new DataView(out), bytes = new Uint8Array(out);
  const header = (at: number, a: number, b: number) => {
    view.setUint32(at, a, true);
    view.setUint32(at + 4, b, true);
  };
  header(0, 0x46546c67, 2);
  view.setUint32(8, out.byteLength, true);
  header(12, jsonLength, 0x4e4f534a);
  bytes.fill(0x20, 20, 20 + jsonLength).set(text, 20);
  if (binLength) {
    header(20 + jsonLength, binLength, 0x004e4942);
    bytes.set(bin, 28 + jsonLength);
  }
  return out;
}

function split(
  gltf: GLTF, json: Json, keys: string[], nodes: Map<number, ReturnType<typeof walkScene>[number]>, hidden: Set<number>, sun: number,
): GlbVisual {
  const { scene } = gltf;
  scene.updateMatrixWorld(true);
  const props = new Map<string, THREE.Object3D>();
  const lamps: THREE.Light[] = [];
  const remove: THREE.Object3D[] = [], propRoots: [number, THREE.Object3D][] = [];
  scene.traverse((o) => {
    const index = (gltf.parser.associations.get(o) as { nodes?: number } | undefined)?.nodes;
    if (index !== undefined) {
      // Only the top of a hidden or prop branch: the rest goes with it.
      if (hidden.has(index) && json.nodes[index]) remove.push(o);
      else if (nodes.get(index)?.prop === index) propRoots.push([index, o]);
    }
    if ((o as THREE.Light).isLight) {
      let node: THREE.Object3D | null = o, at = -1;
      while (node && at < 0) {
        at = (gltf.parser.associations.get(node) as { nodes?: number } | undefined)?.nodes ?? -1;
        node = node.parent;
      }
      // The sun is in the map's look. Lamps inside props would light up every copy and disguise.
      if (at === sun || (nodes.get(at)?.prop ?? -1) >= 0) remove.push(o);
      else lamps.push(o as THREE.Light);
    }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const see = [mesh.material].flat().some((m) => m.transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0);
      mesh.castShadow = !see;
      mesh.receiveShadow = true;
    }
  });

  // Children of a hidden marker or collision object are hidden too, so whole branches can go.
  for (const [index, o] of propRoots) {
    for (const r of remove) if (isInside(r, o)) r.removeFromParent();
    props.set(keys[index]!, asProp(o));
  }
  for (const r of remove) {
    // A node that is both hidden and a light holder may already be detached.
    r.removeFromParent();
  }
  tameLamps(lamps);
  return { scenery: scene, props };
}

function isInside(o: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let p = o.parent; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

/** Same steps as the importer: undo the facing, then stand the model on the origin. */
function asProp(o: THREE.Object3D): THREE.Object3D {
  const matrix = new THREE.Matrix4().makeRotationY(-matrixYaw(o.matrixWorld.elements)).multiply(o.matrixWorld);
  o.removeFromParent();
  const holder = new THREE.Group();
  const model = new THREE.Group();
  holder.name = o.name;
  // Kept as a matrix: a stretched parent can make a shape that position, rotation and scale cannot express.
  model.matrixAutoUpdate = false;
  model.matrix.copy(matrix);
  o.matrixAutoUpdate = false;
  o.matrix.identity();
  model.add(o);
  holder.add(model);
  holder.updateMatrixWorld(true);

  const box = new THREE.Box3(), v = new THREE.Vector3(), m = new THREE.Matrix4();
  holder.traverse((c) => {
    const mesh = c as THREE.InstancedMesh;
    // Characters with skeletons do not count, as in the importer.
    if (!mesh.isMesh || (c as THREE.SkinnedMesh).isSkinnedMesh) return;
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      m.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) m.multiply(new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, i * 16));
      for (let p = 0; p < position.count; p++) box.expandByPoint(v.fromBufferAttribute(position, p).applyMatrix4(m));
    }
  });
  if (!box.isEmpty()) {
    model.matrix.premultiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
  }
  holder.updateMatrixWorld(true);
  return holder;
}

/** Editors disagree about lamp units by a factor of 683, and some maps have hundreds of lamps. */
function tameLamps(lamps: THREE.Light[]): void {
  const suns = lamps.filter((l) => (l as THREE.DirectionalLight).isDirectionalLight);
  for (const l of suns) l.intensity = Math.min(l.intensity, 3);
  const local = lamps.filter((l) => !suns.includes(l)).sort((a, b) => b.intensity - a.intensity);
  const middle = local[Math.floor(local.length / 2)]?.intensity ?? 0;
  if (middle > 400) for (const l of local) l.intensity /= 683;
  for (const l of local.slice(MAX_LAMPS)) l.removeFromParent();
}
