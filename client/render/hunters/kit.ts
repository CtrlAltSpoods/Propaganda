/**
 * What every hunter model is made from. A model is only a look: each one
 * stands PERSON.height tall in a body about 0.7 m across, with its right
 * shoulder where the Inspector's is, so the stamp is held in the same place.
 */
import * as THREE from 'three';
import { partGeometry } from '../../../shared/geometry.ts';
import { INK } from '../../../shared/palette.ts';
import type { Part, SurfaceKind, Vec3 } from '../../../shared/types.ts';
import { SURF } from '../look.ts';

/** A part that may narrow towards its top, and lean. Both happen before it is turned and placed. */
export interface Shaped extends Part {
  /** Width of the top as a share of the bottom's. */
  taper?: number;
  /** How far the top is pushed sideways and forwards, in metres. */
  lean?: [number, number];
}

/** The shapes of one figure; each limb is given around its own joint. Front is +Z. */
export interface Limbs {
  torso: Shaped[];
  head: Shaped[];
  armL: Shaped[];
  armR: Shaped[];
  leg: Shaped[];
}

/** Where the joints are, in metres. */
export interface Rig {
  /** Height of the hips above the feet. */
  hip: number;
  /** Height of the neck joint above the hips. */
  neck: number;
  /** Shoulders: across from the middle, and above the hips. */
  shoulderX: number;
  shoulderY: number;
  /** Each leg, across from the middle. */
  legX: number;
}

/** The Inspector's joints. */
export const RIG: Rig = { hip: 0.84, neck: 0.58, shoulderX: 0.3, shoulderY: 0.54, legX: 0.11 };
/** Height of every model's shoulders above its feet, which puts the stamp where the Inspector holds it. */
export const SHOULDER = RIG.hip + RIG.shoulderY;

/** Joints for a model whose hips are at another height: the shoulders stay where they are. */
export const rig = (hip: number, neckAboveFeet: number, legX = RIG.legX): Rig =>
  ({ hip, neck: neckAboveFeet - hip, shoulderX: RIG.shoulderX, shoulderY: SHOULDER - hip, legX });

export interface PosterHunter {
  rig: Rig;
  limbs: Limbs;
  /** The hand and sleeve round the first-person stamp, in the stamp gun's own space (see viewmodel.ts). */
  hand: Shaped[];
}

/** One surface of the realistic first-person hand. */
export interface Finish { color: string; roughness: number; metalness?: number }

/** The realistic first-person hand: what the glove, cuff and sleeve are made of. */
export interface RealHand { glove: Finish; cuff: Finish; sleeve: Finish }

/** How a hard part takes the light: bare metal, glossy paint, cloth or fur, or a lamp that shines by itself. */
export type PlateKind = 'metal' | 'gloss' | 'matte' | 'glow';

/**
 * A hard part that rides on one bone of the realistic skeleton. A model made
 * only of these needs no download; a costume adds them to a baked body.
 */
export interface Plate {
  /** Bone name without the Bip01_ prefix: Head, Spine2, L_UpperArm ... */
  bone: string;
  /** In the character's own space as it stands in the bind pose (arms straight out), in metres: x its left, y up, z its front. */
  geometry: THREE.BufferGeometry;
  color: string;
  kind: PlateKind;
}

/** Where a bone's joint is in the bind pose, in the same space as a plate. */
export type Joints = (bone: string) => THREE.Vector3;

export interface RealHunter {
  /** Pack file of the body, without `.glb`, or null when the model is all plates. */
  body: string | null;
  /** Which sex's clips move it. */
  clips: 'm' | 'f';
  plates(at: Joints): Plate[];
  hand: RealHand;
}
export interface HunterKit {
  poster: PosterHunter;
  real: RealHunter;
}

type Extra = { seg?: number; rot?: Vec3; taper?: number; lean?: [number, number]; surface?: SurfaceKind };

export const box = (size: Vec3, pos: Vec3, color: string, x: Extra = {}): Shaped => ({ shape: 'box', size, pos, color, ...x });
export const cyl = (size: Vec3, pos: Vec3, color: string, x: Extra = {}): Shaped => ({ shape: 'cylinder', size, pos, color, seg: 8, ...x });
export const ball = (size: Vec3, pos: Vec3, color: string, x: Extra = {}): Shaped => ({ shape: 'sphere', size, pos, color, seg: 8, ...x });
export const cone = (size: Vec3, pos: Vec3, color: string, x: Extra = {}): Shaped => ({ shape: 'cone', size, pos, color, seg: 8, ...x });

/** The stamp in a hunter's right hand, around the shoulder joint: the same for every model. */
export const STAMP: Shaped[] = [
  box([0.07, 0.07, 0.2], [0, -0.6, 0.08], INK.brown),
  box([0.09, 0.14, 0.1], [0, -0.7, 0.14], INK.steel, { surface: 'metal' }),
  cyl([0.17, 0.05, 0.17], [0, -0.79, 0.14], INK.red),
];

/** The red band every hunter wears on the left arm, so the team reads at a distance. */
export const armband = (across = 0.145, deep = 0.165, y = -0.14): Shaped => box([across, 0.08, deep], [0, y, 0], INK.red);

const colour = new THREE.Color();
const turn = new THREE.Matrix4();

function shapedGeometry(p: Shaped): THREE.BufferGeometry {
  if (p.taper === undefined && !p.lean) return partGeometry(p);
  const { rot, ...plain } = p;
  const g = partGeometry({ ...plain, pos: [0, 0, 0] });
  const at = g.getAttribute('position');
  const h = p.size[1], taper = p.taper ?? 1, [lx, lz] = p.lean ?? [0, 0];
  for (let i = 0; i < at.count; i++) {
    const up = THREE.MathUtils.clamp(at.getY(i) / h + 0.5, 0, 1);
    const f = 1 + (taper - 1) * up;
    at.setXYZ(i, at.getX(i) * f + lx * up, at.getY(i), at.getZ(i) * f + lz * up);
  }
  if (rot) g.applyMatrix4(turn.makeRotationFromEuler(new THREE.Euler(...rot, 'XYZ')));
  g.translate(...p.pos);
  g.computeVertexNormals();
  return g;
}

/** Merges shapes into one geometry, with the attributes the poster and natural materials read (as mergeParts does). */
export function mergeShaped(parts: readonly Shaped[]): THREE.BufferGeometry {
  const geos = parts.map(shapedGeometry);
  const total = geos.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), colors = new Float32Array(total * 3);
  const surf = new Float32Array(total), pbr = new Float32Array(total * 2);
  let at = 0;
  geos.forEach((g, i) => {
    const part = parts[i]!;
    const count = g.getAttribute('position').count;
    position.set(g.getAttribute('position').array, at * 3);
    normal.set(g.getAttribute('normal').array, at * 3);
    colour.set(part.color);
    const metal = part.surface === 'metal';
    for (let v = at; v < at + count; v++) {
      colour.toArray(colors, v * 3);
      pbr[v * 2] = metal ? 0.38 : 0.82;
      pbr[v * 2 + 1] = metal ? 0.85 : 0;
    }
    surf.fill(SURF[part.surface ?? 'matte'], at, at + count);
    at += count;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 1));
  out.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
  return out;
}

/** The lowest and highest point of a standing figure, and its widest reach from the middle, arms at its sides. */
export function extent(h: PosterHunter): { bottom: number; top: number; across: number } {
  const r = h.rig;
  const box3 = new THREE.Box3();
  const add = (parts: Shaped[], x: number, y: number) => {
    const g = mergeShaped(parts);
    g.translate(x, y, 0);
    g.computeBoundingBox();
    box3.union(g.boundingBox!);
    g.dispose();
  };
  add(h.limbs.torso, 0, r.hip);
  add(h.limbs.head, 0, r.hip + r.neck);
  add(h.limbs.armL, -r.shoulderX, r.hip + r.shoulderY);
  add(h.limbs.leg, -r.legX, r.hip);
  add(h.limbs.leg, r.legX, r.hip);
  return { bottom: box3.min.y, top: box3.max.y, across: Math.max(-box3.min.x, box3.max.x) };
}

// ---- pieces for the realistic models

/** A geometry turned and moved into place, ready to be a plate. */
export function placed(g: THREE.BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): THREE.BufferGeometry {
  g.scale(...scale);
  if (rot[0] || rot[1] || rot[2]) g.applyMatrix4(turn.makeRotationFromEuler(new THREE.Euler(...rot, 'XYZ')));
  return g.translate(...pos);
}

/** A turned shape: radius and height pairs, bottom to top. */
export const lathe = (profile: [number, number][], seg = 24): THREE.BufferGeometry =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** A tube from one point to another, wider at one end if wanted. */
export function limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1 = r0, seg = 16): THREE.BufferGeometry {
  const d = new THREE.Vector3().subVectors(to, from);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate(...from.clone().addScaledVector(d, 0.5).toArray());
}

/** Several geometries as one. All must have the same attributes. */
export function fuse(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    return n;
  });
  const total = flat.reduce((n, g) => n + g.getAttribute('position').count, 0);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3);
  let at = 0;
  for (const g of flat) {
    position.set(g.getAttribute('position').array, at * 3);
    normal.set(g.getAttribute('normal').array, at * 3);
    at += g.getAttribute('position').count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return out;
}

/** The hunters' red band, round the left upper arm of a realistic figure. */
export function armbandPlate(at: Joints, radius: number): Plate {
  const a = at('L_UpperArm'), b = at('L_Forearm');
  const from = a.clone().lerp(b, 0.42), to = a.clone().lerp(b, 0.68);
  return { bone: 'L_UpperArm', geometry: limb(from, to, radius), color: '#b3261e', kind: 'matte' };
}

/** A box between two points along z, for feet. */
export const slab = (w: number, h: number, d: number, pos: [number, number, number]): THREE.BufferGeometry =>
  new THREE.BoxGeometry(w, h, d).translate(...pos);