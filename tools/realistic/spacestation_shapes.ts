/**
 * What the space station's hardware is made of: its materials, and the shapes
 * a workshop would use, measured in metres. `spacestation_models.ts` builds
 * the things themselves from these.
 */
import { readFileSync } from 'node:fs';
import type { Document, Material } from '@gltf-transform/core';
import { KHRMaterialsEmissiveStrength, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { texture, type TextureSet } from './fetch.ts';
import { type Geometry, paint, type V3 } from './kit.ts';
import { DECALS, type Decal, decalSheet, type Screen, SCREENS, screenSheet, type StationTexture, TEXTURES } from './spacestation_textures.ts';

interface Look {
  /** A surface drawn for the station, or a Poly Haven scan. */
  drawn?: StationTexture;
  scan?: string;
  tint: V3;
  /** Metres one repeat of the picture covers. */
  tile?: number;
  rough?: number;
  metal?: number;
  glow?: V3;
  strength?: number;
  alpha?: number;
  bothSides?: true;
}

const looks = {
  // ---- building
  lockers: { drawn: 'lockers', tint: [0.95, 0.95, 0.94], tile: 1.24 },
  covers: { drawn: 'covers', tint: [0.95, 0.95, 0.94], tile: 1.24 },
  lockersWarm: { drawn: 'lockers', tint: [0.78, 0.7, 0.58], tile: 1.24 },
  coversWarm: { drawn: 'covers', tint: [0.9, 0.85, 0.75], tile: 1.24 },
  lockersBlue: { drawn: 'lockers', tint: [0.3, 0.42, 0.52], tile: 1.24 },
  lockersGreen: { drawn: 'lockers', tint: [0.42, 0.55, 0.45], tile: 1.24 },
  lockersDark: { drawn: 'lockers', tint: [0.2, 0.22, 0.245], tile: 1.24 },
  coversDark: { drawn: 'covers', tint: [0.33, 0.355, 0.39], tile: 1.24 },
  ceiling: { drawn: 'ceiling', tint: [0.85, 0.86, 0.86], tile: 1.2 },
  ceilingDark: { drawn: 'ceiling', tint: [0.3, 0.32, 0.35], tile: 1.2 },
  isogrid: { drawn: 'isogrid', tint: [0.85, 0.87, 0.88], tile: 1 },
  deck: { scan: 'rubber_tiles', tint: [1, 1, 1], tile: 1.6 },
  plate: { drawn: 'ceiling', tint: [0.27, 0.285, 0.31], tile: 1.2 },
  soil: { scan: 'farm_soil', tint: [0.6, 0.55, 0.5], tile: 1.6 },
  blanket: { drawn: 'blanket', tint: [0.34, 0.34, 0.35], tile: 2 },
  glass: { tint: [0.1, 0.12, 0.14], rough: 0.03, metal: 0, alpha: 0.02 },
  // ---- things
  white: { drawn: 'enamel', tint: [0.86, 0.87, 0.87] },
  cream: { drawn: 'enamel', tint: [0.8, 0.76, 0.66] },
  grey: { drawn: 'enamel', tint: [0.34, 0.36, 0.38] },
  dark: { drawn: 'enamel', tint: [0.075, 0.083, 0.095] },
  orange: { drawn: 'enamel', tint: [0.72, 0.2, 0.05] },
  yellow: { drawn: 'enamel', tint: [0.78, 0.5, 0.06] },
  blue: { drawn: 'enamel', tint: [0.07, 0.17, 0.32] },
  green: { drawn: 'enamel', tint: [0.05, 0.24, 0.13] },
  red: { drawn: 'enamel', tint: [0.5, 0.05, 0.04] },
  metal: { drawn: 'aluminium', tint: [0.8, 0.81, 0.82] },
  darkMetal: { drawn: 'aluminium', tint: [0.3, 0.31, 0.33] },
  copper: { drawn: 'aluminium', tint: [0.75, 0.42, 0.26] },
  rubber: { drawn: 'plastic', tint: [0.035, 0.037, 0.04], tile: 0.4 },
  plastic: { drawn: 'plastic', tint: [0.62, 0.63, 0.63], tile: 0.4 },
  cloth: { drawn: 'canvas', tint: [0.8, 0.8, 0.78], tile: 0.5 },
  clothBlue: { drawn: 'canvas', tint: [0.08, 0.15, 0.27], tile: 0.5 },
  clothGrey: { drawn: 'canvas', tint: [0.2, 0.215, 0.235], tile: 0.5 },
  clothOrange: { drawn: 'canvas', tint: [0.68, 0.21, 0.05], tile: 0.5 },
  webbing: { drawn: 'canvas', tint: [0.05, 0.055, 0.06], tile: 0.25 },
  gold: { drawn: 'foil', tint: [0.95, 0.62, 0.2], tile: 0.7 },
  silver: { drawn: 'foil', tint: [0.82, 0.83, 0.85], tile: 0.7 },
  solar: { drawn: 'solar', tint: [0.4, 0.4, 0.45], tile: 2 },
  leaf: { drawn: 'leaf', tint: [0.85, 1, 0.7], bothSides: true },
  leafRed: { drawn: 'leaf', tint: [1, 0.42, 0.55], bothSides: true },
  visor: { tint: [0.95, 0.6, 0.22], rough: 0.09, metal: 1 },
  mirror: { tint: [0.85, 0.87, 0.88], rough: 0.05, metal: 1 },
  black: { drawn: 'plastic', tint: [0.014, 0.015, 0.017], tile: 0.4 },
  // ---- light
  glowWhite: { tint: [0.9, 0.9, 0.9], rough: 0.5, metal: 0, glow: [1, 0.96, 0.88], strength: 5 },
  glowWarm: { tint: [0.9, 0.85, 0.7], rough: 0.5, metal: 0, glow: [1, 0.72, 0.4], strength: 4 },
  glowBlue: { tint: [0.3, 0.5, 0.8], rough: 0.5, metal: 0, glow: [0.25, 0.6, 1], strength: 3.5 },
  glowGreen: { tint: [0.2, 0.6, 0.3], rough: 0.5, metal: 0, glow: [0.15, 1, 0.4], strength: 2 },
  glowRed: { tint: [0.6, 0.1, 0.05], rough: 0.5, metal: 0, glow: [1, 0.12, 0.05], strength: 2.5 },
  glowPink: { tint: [0.9, 0.6, 0.8], rough: 0.5, metal: 0, glow: [1, 0.42, 0.8], strength: 4 },
} satisfies Record<string, Look>;

export type Stuff = keyof typeof looks | 'decal' | 'screen';
const LOOKS: Record<string, Look> = looks;
/**
 * Everything drawn with one picture is one material, and its colour goes on
 * the corners instead: a room's paintwork is then drawn in one go.
 */
const first = new Map<string, Stuff>();
for (const [id, l] of Object.entries(LOOKS)) if (l.drawn && !first.has(l.drawn)) first.set(l.drawn, id as Stuff);
export function painted(id: Stuff): { as: Stuff; tint?: V3 } {
  const l = LOOKS[id];
  return l?.drawn ? { as: first.get(l.drawn)!, tint: l.tint } : { as: id };
}
/** A shape's triangles by the material that draws them. */
export function joined(parts: ReadonlyMap<Stuff, Geometry>): Map<Stuff, Geometry> {
  const out = new Map<Stuff, Geometry>();
  for (const [id, g] of parts) {
    const { as, tint } = painted(id);
    let to = out.get(as);
    if (!to) out.set(as, (to = { pos: [], nor: [], uv: [], idx: [] }));
    const at = to.pos.length / 3;
    for (const v of g.pos) to.pos.push(v);
    for (const v of g.nor) to.nor.push(v);
    for (const v of g.uv) to.uv.push(v);
    for (const i of g.idx) to.idx.push(at + i);
    if (tint) paint(to, tint);
  }
  return out;
}
export const tileOf = (id: Stuff): number => LOOKS[id]?.tile ?? 1;

/** Fetches or draws the pictures a set of materials needs, so that `material` can be quick. */
export async function pictures(used: Iterable<Stuff>): Promise<Map<Stuff, TextureSet | string>> {
  const out = new Map<Stuff, TextureSet | string>();
  // One after another: every fetch updates the same record of sources.
  for (const id of new Set(used)) {
    const l = LOOKS[id];
    if (id === 'decal') out.set(id, await decalSheet());
    else if (id === 'screen') out.set(id, await screenSheet());
    else if (l?.drawn) out.set(id, await TEXTURES[l.drawn]());
    else if (l?.scan) out.set(id, await texture(l.scan));
  }
  return out;
}

/** Makes one material in a document. Without pictures it is a flat colour, which is all the tests need. */
export function material(doc: Document, id: Stuff, from?: Map<Stuff, TextureSet | string>): Material {
  const l: Look = LOOKS[id] ?? { tint: [0.7, 0.7, 0.7], rough: id === 'screen' ? 0.12 : 0.55, metal: 0 };
  const m = doc.createMaterial(id === 'glass' ? 'glass' : `station_${id}`).setBaseColorFactor([...(l.drawn ? [1, 1, 1] as V3 : l.tint), l.alpha ?? 1]).setRoughnessFactor(l.rough ?? 1).setMetallicFactor(l.metal ?? 1);
  if (l.alpha !== undefined) m.setAlphaMode('BLEND').setDoubleSided(true);
  // A lit room mirrored in its windows would hide the stars.
  if (id === 'glass') m.setExtension('KHR_materials_specular', doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(0.22));
  if (l.bothSides) m.setDoubleSided(true);
  if (l.glow) {
    m.setEmissiveFactor(l.glow).setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(l.strength ?? 1));
  }
  const set = from?.get(id);
  if (typeof set === 'string') {
    const t = doc.createTexture(`station_${id}`).setImage(readFileSync(set)).setMimeType('image/png');
    if (id === 'screen') {
      m.setBaseColorFactor([0.02, 0.022, 0.025, 1]).setEmissiveTexture(t).setEmissiveFactor([1, 1, 1])
        .setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(1.7));
    } else m.setBaseColorTexture(t).setBaseColorFactor([1, 1, 1, 1]);
  } else if (set) {
    const picture = (slot: keyof TextureSet) => doc.createTexture(`${l.drawn ?? l.scan}_${slot}`).setImage(readFileSync(set[slot])).setMimeType('image/jpeg');
    const arm = picture('arm');
    m.setBaseColorTexture(picture('color')).setNormalTexture(picture('normal')).setMetallicRoughnessTexture(arm).setOcclusionTexture(arm);
  }
  return m;
}

/** Where something goes: position, then turns about x, y and z in radians. */
export type At = readonly [number, number, number, number?, number?, number?];
export const matrix = (at: At): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(at[0], at[1], at[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(at[3] ?? 0, at[4] ?? 0, at[5] ?? 0, 'YXZ')), new THREE.Vector3(1, 1, 1));

/** Something being built: triangles sorted by material. */
export class Shape {
  readonly parts = new Map<Stuff, Geometry>();
  private seed = 0;

  /** Adds a piece. Its picture is projected from the side each triangle faces, unless `own` keeps the piece's own. */
  add(stuff: Stuff, piece: THREE.BufferGeometry, at: At = [0, 0, 0], own = false): this {
    const g = piece.index ? piece.toNonIndexed() : piece.clone();
    g.applyMatrix4(matrix(at));
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv');
    let to = this.parts.get(stuff);
    if (!to) this.parts.set(stuff, (to = { pos: [], nor: [], uv: [], idx: [] }));
    const tile = tileOf(stuff);
    // Pieces of one kind of paint must not all show the same scratch.
    const shift = own || stuff === 'solar' ? 0 : (this.seed = (this.seed + 0.381966) % 1);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      b.cross(c);
      if (b.lengthSq() < 1e-16) continue;
      const ax = Math.abs(b.x), ay = Math.abs(b.y), az = Math.abs(b.z);
      for (let k = i; k < i + 3; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        to.idx.push(to.pos.length / 3);
        to.pos.push(x, y, z);
        to.nor.push(n.getX(k), n.getY(k), n.getZ(k));
        if (own) to.uv.push(t!.getX(k), t!.getY(k));
        else if (ay >= ax && ay >= az) to.uv.push(x / tile + shift, z / tile + shift);
        else if (ax >= az) to.uv.push(z / tile + shift, -y / tile + shift);
        else to.uv.push(x / tile + shift, -y / tile + shift);
      }
    }
    return this;
  }

  /** Copies another shape in. */
  put(other: Shape, at: At = [0, 0, 0]): this {
    const m = matrix(at), turn = new THREE.Matrix3().setFromMatrix4(m), v = new THREE.Vector3();
    for (const [stuff, g] of other.parts) {
      let to = this.parts.get(stuff);
      if (!to) this.parts.set(stuff, (to = { pos: [], nor: [], uv: [], idx: [] }));
      const base = to.pos.length / 3;
      for (let i = 0; i < g.pos.length; i += 3) {
        v.set(g.pos[i]!, g.pos[i + 1]!, g.pos[i + 2]!).applyMatrix4(m);
        to.pos.push(v.x, v.y, v.z);
        v.set(g.nor[i]!, g.nor[i + 1]!, g.nor[i + 2]!).applyMatrix3(turn);
        to.nor.push(v.x, v.y, v.z);
      }
      for (const u of g.uv) to.uv.push(u);
      for (const i of g.idx) to.idx.push(base + i);
    }
    return this;
  }

  box(stuff: Stuff, w: number, h: number, d: number, at: At, r = 0.008, steps = 1): this {
    const least = Math.min(w, h, d);
    return this.add(stuff, r <= 0 || least < 0.004 ? new THREE.BoxGeometry(w, h, d) : steps === 1 ? softBox(w, h, d, Math.min(r, least * 0.49)) : new RoundedBoxGeometry(w, h, d, steps, Math.min(r, least * 0.49)), at);
  }

  /** An upright drum with softened rims, standing on its position. */
  drum(stuff: Stuff, r: number, h: number, at: At, rim = 0.006, seg = 24, top = r): this {
    return this.turned(stuff, [[0, 0], [r - rim, 0], [r, rim], [top, h - rim], [top - rim, h], [0, h]], at, seg);
  }

  /** A profile of [radius, height] turned round the upright axis. A point given twice makes a sharp edge. */
  turned(stuff: Stuff, profile: readonly (readonly [number, number])[], at: At = [0, 0, 0], seg = 24): this {
    return this.add(stuff, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg), at);
  }

  /** A round pipe through points, smoothly bent. */
  pipe(stuff: Stuff, r: number, points: readonly V3[], at: At = [0, 0, 0], seg = 8, steps = points.length * 6, bend = 0.5): this {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', bend);
    return this.add(stuff, new THREE.TubeGeometry(curve, steps, r, seg), at);
  }

  /** A straight round bar between two points. */
  bar(stuff: Stuff, r: number, a: V3, b: V3, seg = 8): this {
    const from = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(from), len = dir.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1).translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    return this.add(stuff, g, a);
  }

  ring(stuff: Stuff, r: number, thick: number, at: At, seg = 28, around = 8, arc = Math.PI * 2): this {
    return this.add(stuff, new THREE.TorusGeometry(r, thick, around, seg, arc), at);
  }

  ball(stuff: Stuff, r: number, at: At, squash: V3 = [1, 1, 1], seg = 20): this {
    const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)).scale(...squash);
    g.computeVertexNormals();
    return this.add(stuff, g, at);
  }

  /** A flat picture from the sheet of labels, facing +Z. `part` takes a share of it: left, top, right, bottom. */
  label(decal: Decal, w: number, h: number, at: At, part: readonly [number, number, number, number] = [0, 0, 1, 1]): this {
    return this.picture('decal', DECALS[decal], w, h, at, part);
  }

  screen(screen: Screen, w: number, h: number, at: At, part: readonly [number, number, number, number] = [0, 0, 1, 1]): this {
    return this.picture('screen', SCREENS[screen], w, h, at, part);
  }

  private picture(stuff: Stuff, [x, y, pw, ph]: readonly [number, number, number, number], w: number, h: number, at: At, part: readonly [number, number, number, number]): this {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) {
      const u = part[0] + (part[2] - part[0]) * uv.getX(i), v = part[1] + (part[3] - part[1]) * (1 - uv.getY(i));
      uv.setXY(i, (x + 2 + u * (pw - 4)) / 1024, (y + 2 + v * (ph - 4)) / 1024);
    }
    return this.add(stuff, g, at, true);
  }

  /** A flat outline with thickness: `depth` along +Z from its position, edges softened by `bevel`. */
  slab(stuff: Stuff, outline: THREE.Shape, depth: number, at: At, bevel = 0.008, curve = 6): this {
    const g = new THREE.ExtrudeGeometry(outline, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: curve });
    return this.add(stuff, g.translate(0, 0, bevel), at);
  }

  get bounds(): { min: V3; max: V3 } {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const g of this.parts.values()) {
      g.pos.forEach((v, i) => {
        min[i % 3] = Math.min(min[i % 3]!, v);
        max[i % 3] = Math.max(max[i % 3]!, v);
      });
    }
    return { min, max };
  }
}

/**
 * A box with its edges cut off, shaded as if they were round: each side keeps
 * its own direction to its corners, and the light blends over the cut between.
 */
function softBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2], pos: number[] = [], nor: number[] = [];
  // The corner of the side facing `axis`, in the direction of the three signs.
  const corner = (axis: number, s: readonly number[]) => {
    for (let a = 0; a < 3; a++) {
      pos.push(s[a]! * (half[a]! - (a === axis ? 0 : r)));
      nor.push(a === axis ? s[a]! : 0);
    }
  };
  type Corner = readonly [number, readonly number[]];
  const face = (out: readonly number[], ...c: Corner[]) => {
    const p = c.slice(0, 3).map(([axis, s]) => s.map((v, a) => v * (half[a]! - (a === axis ? 0 : r))));
    const u = p[1]!.map((v, a) => v - p[0]![a]!), v = p[2]!.map((q, a) => q - p[0]![a]!);
    const turn = (u[1]! * v[2]! - u[2]! * v[1]!) * out[0]! + (u[2]! * v[0]! - u[0]! * v[2]!) * out[1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * out[2]!;
    const ring = turn < 0 ? [...c].reverse() : c;
    for (let i = 1; i + 1 < ring.length; i++) for (const k of [ring[0]!, ring[i]!, ring[i + 1]!]) corner(...k);
  };
  const signs = (a: number, sa: number, b: number, sb: number, c: number, sc: number) => {
    const s = [0, 0, 0];
    s[a] = sa;
    s[b] = sb;
    s[c] = sc;
    return s;
  };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    for (const s of [-1, 1]) {
      face(signs(a, s, b, 0, c, 0), [a, signs(a, s, b, -1, c, -1)], [a, signs(a, s, b, 1, c, -1)], [a, signs(a, s, b, 1, c, 1)], [a, signs(a, s, b, -1, c, 1)]);
      for (const q of [-1, 1]) {
        const lo = signs(a, s, b, q, c, -1), hi = signs(a, s, b, q, c, 1);
        face(signs(a, s, b, q, c, 0), [a, lo], [a, hi], [b, hi], [b, lo]);
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face([x, y, z], [0, [x, y, z]], [1, [x, y, z]], [2, [x, y, z]]);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    .setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
}

/** Joins corners that are the same in every way, which halves the download. */
export function welded(g: Geometry): Geometry {
  const out: Geometry = { pos: [], nor: [], uv: [], idx: [] }, seen = new Map<string, number>();
  for (const i of g.idx) {
    const p = g.pos.slice(i * 3, i * 3 + 3), n = g.nor.slice(i * 3, i * 3 + 3), u = g.uv.slice(i * 2, i * 2 + 2);
    const key = [...p.map((v) => Math.round(v * 1e4)), ...n.map((v) => Math.round(v * 60)), ...u.map((v) => Math.round(v * 2000))].join();
    let at = seen.get(key);
    if (at === undefined) {
      seen.set(key, (at = out.pos.length / 3));
      out.pos.push(...p);
      out.nor.push(...n);
      out.uv.push(...u);
    }
    out.idx.push(at);
  }
  return out;
}

/** A rectangle with round corners, centred on x, standing on y = 0 unless told otherwise. */
export function roundRect(w: number, h: number, r: number, y = 0): THREE.Shape {
  const s = new THREE.Shape(), x = w / 2;
  s.moveTo(-x + r, y).lineTo(x - r, y).quadraticCurveTo(x, y, x, y + r).lineTo(x, y + h - r).quadraticCurveTo(x, y + h, x - r, y + h)
    .lineTo(-x + r, y + h).quadraticCurveTo(-x, y + h, -x, y + h - r).lineTo(-x, y + r).quadraticCurveTo(-x, y, -x + r, y);
  return s;
}
export const hole = (s: THREE.Shape, h: THREE.Shape): THREE.Shape => {
  s.holes.push(new THREE.Path(h.getPoints(6)));
  return s;
};

/** A stuffed bag lying along x, resting on its position. `from` and `to` take only a strip of it, `fat` metres bigger: a strap. */
export function stuffed(w: number, h: number, d: number, opts: { from?: number; to?: number; fat?: number; seed?: number; long?: number; square?: number } = {}): THREE.BufferGeometry {
  const { from = -1, to = 1, fat = 0, seed = 1, long = 26, square = 4 } = opts, around = 40;
  const pos: number[] = [], idx: number[] = [], strip = from > -1 || to < 1;
  const steps = strip ? 3 : long;
  for (let i = 0; i <= steps; i++) {
    const t = strip ? from + ((to - from) * i) / steps : -Math.cos((i / steps) * Math.PI);
    const s = Math.max(0, 1 - Math.abs(t) ** 7) ** (1 / 7) * (1 - 0.05 * t * t);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      const k = (Math.abs(c) ** square + Math.abs(q) ** square) ** (-1 / square);
      const crease = 1 + 0.012 * Math.sin(t * 13 + seed + Math.sin(a * 3 + seed) * 2) * Math.sin(a * 5 + seed * 2) + 0.007 * Math.sin(t * 29 + a * 7 + seed);
      pos.push(t * (w / 2), h / 2 + q * k * s * crease * (h / 2) + q * k * fat, c * k * s * crease * (d / 2) + c * k * fat);
      if (i < steps && j < around) {
        const v = i * (around + 1) + j;
        idx.push(v, v + around + 1, v + 1, v + 1, v + around + 1, v + around + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
  g.computeVertexNormals();
  // The seam's two edges share one shade.
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i <= steps; i++) {
    const a = i * (around + 1), b = a + around, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** Skins a shape given as "how far outside is this point": the only way to get soft, joined bodies. */
export function skin(far: (x: number, y: number, z: number) => number, min: V3, max: V3, step: number): THREE.BufferGeometry {
  const n = min.map((v, a) => Math.ceil((max[a]! - v) / step) + 1) as V3, [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[id(i, j, k)] = far(min[0] + i * step, min[1] + j * step, min[2] + k * step);
  const spot = new Int32Array(field.length).fill(-1), pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let count = 0, x = 0, y = 0, z = 0;
        for (const [a, b] of EDGES) {
          const va = field[id(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))]!, vb = field[id(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          x += (a & 1) + t * ((b & 1) - (a & 1));
          y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
          z += (a >> 2) + t * ((b >> 2) - (a >> 2));
          count++;
        }
        if (!count) continue;
        spot[id(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + x / count) * step, min[1] + (j + y / count) * step, min[2] + (k + z / count) * step);
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    idx.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const inside = field[id(i, j, k)]! < 0;
        if (inside !== field[id(i + 1, j, k)]! < 0) quad(spot[id(i, j - 1, k - 1)]!, spot[id(i, j, k - 1)]!, spot[id(i, j, k)]!, spot[id(i, j - 1, k)]!, !inside);
        if (inside !== field[id(i, j + 1, k)]! < 0) quad(spot[id(i - 1, j, k - 1)]!, spot[id(i - 1, j, k)]!, spot[id(i, j, k)]!, spot[id(i, j, k - 1)]!, !inside);
        if (inside !== field[id(i, j, k + 1)]! < 0) quad(spot[id(i - 1, j - 1, k)]!, spot[id(i, j - 1, k)]!, spot[id(i, j, k)]!, spot[id(i - 1, j, k)]!, !inside);
      }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx);
  const nor: number[] = [], e = step * 0.4;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
    const v = new THREE.Vector3(far(x + e, y, z) - far(x - e, y, z), far(x, y + e, z) - far(x, y - e, z), far(x, y, z + e) - far(x, y, z - e)).normalize();
    nor.push(v.x, v.y, v.z);
  }
  return g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
}
const EDGES: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
