/** Pictures of an imported map's assets, for choosing which are props. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Vec3 } from '../../shared/types.ts';
import type { AssetSheet } from '../contracts.ts';
import { loadGlbAssets } from './glb.ts';
import { srgb } from './icons.ts';

const SIZE = 192;
const SAMPLES = 4;

/** `catalogueIcon` pictures the game's own props. */
export async function createAssetSheet(
  gl: THREE.WebGLRenderer, url: string, catalogueIcon: (id: string) => { url: string; size: Vec3 } | null,
): Promise<AssetSheet> {
  const loaded = await loadGlbAssets(url, gl);
  const byId = new Map(loaded.assets.map((a) => [a.id, a]));
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: SAMPLES });
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight('#ffffff', 2);
  key.position.set(0.6, 1, 0.9);
  scene.add(key);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const paper = canvas.getContext('2d')!;
  const sizes = new Map<number, Vec3 | null>();
  /** Only the still pictures; turning ones are made to be thrown away. */
  const stills = new Map<number, string>();
  let gone = false;

  function open(id: number): { object: THREE.Object3D; size: Vec3 } | null {
    const got = gone ? null : loaded.object(id);
    if (!gone) sizes.set(id, got?.size ?? null);
    return got;
  }

  function draw(object: THREE.Object3D, size: Vec3, turn: number): string {
    const holder = new THREE.Group();
    holder.add(object);
    holder.rotation.y = turn;
    scene.add(holder);
    // The same distance for every turn, so the object does not pulse as it spins.
    const r = Math.max(1e-3, Math.hypot(...size) / 2) * 1.03;
    camera.left = camera.bottom = -r;
    camera.right = camera.top = r;
    camera.near = r * 0.1;
    camera.far = r * 10;
    camera.updateProjectionMatrix();
    camera.position.set(0.7, 0.55, 1).normalize().multiplyScalar(r * 4);
    camera.position.y += size[1] / 2;
    camera.lookAt(0, size[1] / 2, 0);

    const before = gl.getRenderTarget(), alpha = gl.getClearAlpha();
    const colour = gl.getClearColor(new THREE.Color());
    gl.setRenderTarget(target);
    gl.setClearColor(0x000000, 0);
    gl.clear();
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
    gl.setRenderTarget(before);
    gl.setClearColor(colour, alpha);
    scene.remove(holder);

    // The target holds linear light, bottom row first, already multiplied by its cover.
    const image = paper.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) {
      const from = (SIZE - 1 - y) * SIZE * 4, to = y * SIZE * 4;
      for (let x = 0; x < SIZE * 4; x += 4) {
        const a = pixels[from + x + 3]!;
        for (let c = 0; c < 3; c++) image.data[to + x + c] = a ? srgb(Math.min(255, (pixels[from + x + c]! * 255) / a)) : 0;
        image.data[to + x + 3] = a;
      }
    }
    paper.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  return {
    assets: loaded.assets,
    size(id) {
      const { catalogue } = byId.get(id) ?? {};
      if (catalogue) return catalogueIcon(catalogue)?.size ?? null;
      if (!sizes.has(id)) open(id);
      return sizes.get(id) ?? null;
    },
    picture(id, turn = 0) {
      const { catalogue } = byId.get(id) ?? {};
      if (catalogue) return catalogueIcon(catalogue)?.url ?? '';
      const had = turn === 0 ? stills.get(id) : undefined;
      if (had !== undefined) return had;
      const got = open(id);
      const url = got ? draw(got.object, got.size, turn) : '';
      if (turn === 0 && !gone) stills.set(id, url);
      return url;
    },
    dispose() {
      if (gone) return;
      gone = true;
      stills.clear();
      target.dispose();
      env.dispose();
      disposeObject(loaded.scene);
    },
  };
}

/** Frees the models, materials and textures below `root`. */
export function disposeObject(root: THREE.Object3D, seen = new Set<THREE.Material>()): void {
  root.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture) (v as THREE.Texture).dispose();
      mat.dispose();
    }
  });
}
