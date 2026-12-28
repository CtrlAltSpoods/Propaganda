/**
 * Turns a Part into three.js geometry. Used for BOTH drawing and collision,
 * so what players see is what they bump into. Works in Node (no DOM).
 */
import * as THREE from 'three';
import type { Part, Vec3 } from './types.ts';

function wedge(): THREE.BufferGeometry {
  // Unit ramp: low edge at -Z, high edge at +Z.
  const a = [-0.5, -0.5, -0.5], b = [0.5, -0.5, -0.5];
  const c = [0.5, -0.5, 0.5], d = [-0.5, -0.5, 0.5];
  const e = [0.5, 0.5, 0.5], f = [-0.5, 0.5, 0.5];
  const tris = [
    a, b, c, a, c, d, // bottom
    d, c, e, d, e, f, // back (+Z)
    a, f, e, a, e, b, // slope
    a, d, f, // left
    b, e, c, // right
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

/** Unindexed, flat-shaded geometry with the part's size, rotation and position applied. */
export function partGeometry(part: Part): THREE.BufferGeometry {
  const seg = Math.max(3, part.seg ?? 10);
  const [sx, sy, sz] = part.size;
  let g: THREE.BufferGeometry;
  switch (part.shape) {
    case 'box': g = new THREE.BoxGeometry(1, 1, 1); break;
    case 'cylinder': g = new THREE.CylinderGeometry(0.5, 0.5, 1, seg); break;
    case 'cone': g = new THREE.ConeGeometry(0.5, 1, seg); break;
    case 'sphere': g = new THREE.SphereGeometry(0.5, seg, Math.max(3, Math.round(seg * 0.6))); break;
    case 'wedge': g = wedge(); break;
    case 'torus': {
      const tube = Math.min(sy / 2, sx / 4);
      g = new THREE.TorusGeometry(sx / 2 - tube, tube, 6, seg);
      g.rotateX(Math.PI / 2);
      break;
    }
  }
  if (part.shape === 'torus') g.scale(1, 1, sz / sx);
  else g.scale(sx, sy, sz);
  if (g.index) {
    const flat = g.toNonIndexed();
    g.dispose();
    g = flat;
  }
  g.deleteAttribute('uv');
  if (part.rot) {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...part.rot, 'XYZ')));
  }
  g.translate(...part.pos);
  g.computeVertexNormals();
  return g;
}

/** Rotates a local offset by yaw and adds it to an origin. */
export function yawOffset(origin: Vec3, yaw: number, local: Vec3): Vec3 {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [origin[0] + local[0] * c + local[2] * s, origin[1] + local[1], origin[2] - local[0] * s + local[2] * c];
}

export function forward(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

/** Distance along a ray to an upright box rotated by yaw, or null. `pos` is the base centre. */
export function rayBox(origin: Vec3, dir: Vec3, pos: Vec3, yaw: number, size: Vec3): number | null {
  const s = Math.sin(-yaw), c = Math.cos(-yaw);
  const px = origin[0] - pos[0], py = origin[1] - pos[1] - size[1] / 2, pz = origin[2] - pos[2];
  const o = [px * c + pz * s, py, -px * s + pz * c];
  const d = [dir[0] * c + dir[2] * s, dir[1], -dir[0] * s + dir[2] * c];
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    const h = size[i]! / 2;
    if (Math.abs(d[i]!) < 1e-9) {
      if (Math.abs(o[i]!) > h) return null;
      continue;
    }
    let t0 = (-h - o[i]!) / d[i]!, t1 = (h - o[i]!) / d[i]!;
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return null;
  }
  return near;
}
