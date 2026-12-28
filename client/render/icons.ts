/** Small pictures of props for the interface, drawn once and kept. */
import * as THREE from 'three';
import { INK } from '../../shared/palette.ts';
import type { Vec3 } from '../../shared/types.ts';

const SIZE = 128;
const SUPER = 2;

/** Linear 0 - 255 to screen 0 - 255. */
export const srgb = (v: number): number => {
  const c = v / 255;
  return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
};

export class Icons {
  private readonly cache = new Map<string, string>();
  private readonly target = new THREE.WebGLRenderTarget(SIZE * SUPER, SIZE * SUPER);
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  private readonly holder = new THREE.Group();

  constructor() {
    const key = new THREE.DirectionalLight('#fff4dc', 2.4);
    key.position.set(-0.5, 1, 0.9);
    this.scene.add(new THREE.HemisphereLight('#ffffff', INK.tan, 1.5), key, this.holder);
  }

  get(key: string): string | undefined {
    return this.cache.get(key);
  }

  /** `object` has its base at the origin and fills `size`. It is not kept. */
  draw(renderer: THREE.WebGLRenderer, key: string, object: THREE.Object3D, size: Vec3, env: THREE.Texture | null): string {
    const n = SIZE * SUPER;
    this.holder.add(object);
    this.scene.environment = env;
    const r = Math.hypot(...size) * 0.5 * 1.04;
    const cam = this.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.updateProjectionMatrix();
    const centre = new THREE.Vector3(0, size[1] / 2, 0);
    cam.position.set(0.75, 0.6, 1).normalize().multiplyScalar(20).add(centre);
    cam.lookAt(centre);

    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearAlpha(0);
    renderer.clear();
    renderer.render(this.scene, cam);
    const px = new Uint8Array(n * n * 4);
    renderer.readRenderTargetPixels(this.target, 0, 0, n, n, px);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearAlpha(prevAlpha);
    this.holder.remove(object);

    // The target holds linear light, bottom row first.
    const big = document.createElement('canvas');
    big.width = big.height = n;
    const bg = big.getContext('2d')!;
    const img = bg.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      const src = (n - 1 - y) * n * 4, dst = y * n * 4;
      for (let x = 0; x < n * 4; x += 4) {
        img.data[dst + x] = srgb(px[src + x]!);
        img.data[dst + x + 1] = srgb(px[src + x + 1]!);
        img.data[dst + x + 2] = srgb(px[src + x + 2]!);
        img.data[dst + x + 3] = px[src + x + 3]! > 127 ? 255 : 0;
      }
    }
    bg.putImageData(img, 0, 0);

    // An ink silhouette, stamped around the picture as its key line.
    const ink = document.createElement('canvas');
    ink.width = ink.height = n;
    const ig = ink.getContext('2d')!;
    ig.drawImage(big, 0, 0);
    ig.globalCompositeOperation = 'source-in';
    ig.fillStyle = INK.black;
    ig.fillRect(0, 0, n, n);

    const out = document.createElement('canvas');
    out.width = out.height = SIZE;
    const g = out.getContext('2d')!;
    const inset = 6, s = SIZE - inset * 2;
    for (let a = 0; a < 12; a++) {
      g.drawImage(ink, inset + Math.cos((a / 12) * Math.PI * 2) * 2.6, inset + Math.sin((a / 12) * Math.PI * 2) * 2.6, s, s);
    }
    g.drawImage(big, inset, inset, s, s);
    const url = out.toDataURL('image/png');
    this.cache.set(key, url);
    return url;
  }

  dispose(): void {
    this.target.dispose();
  }
}
