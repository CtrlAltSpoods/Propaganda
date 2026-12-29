/**
 * Building blocks for baking a realistic map into one GLB with glTF Transform:
 * textured boxes measured in metres, scanned models placed as props or
 * scenery, lamps, markers, and the texture and geometry compression that turns
 * one scene into a desktop file and a lighter one that plays the same.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { type Accessor, Document, Logger, type Material, type Node, NodeIO, PropertyType, type Scene, type Texture } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRLightsPunctual, KHRMaterialsEmissiveStrength, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions';
import { cloneDocument, dedup, listTextureSlots, mergeDocuments, meshopt, prune, reorder, unpartition } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { CACHE, type TextureSet } from './fetch.ts';
import { type Budget, lighten } from './lighten.ts';

export type V3 = [number, number, number];

export async function createIo(): Promise<NodeIO> {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRLightsPunctual, KHRMaterialsEmissiveStrength, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRMeshQuantization, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

const yawQuat = (yaw: number): [number, number, number, number] => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

export class Builder {
  readonly doc = new Document();
  readonly scene: Scene;
  private readonly buffer;
  private readonly lights;
  private readonly surfaces = new Map<string, Material>();
  private readonly models = new Map<string, { roots: Node[]; min: V3; max: V3 }>();
  private readonly counts = new Map<string, number>();
  private readonly batches = new Map<string, { geometry: Geometry; material: Material | null }>();

  constructor(private readonly io: NodeIO, name: string) {
    this.buffer = this.doc.createBuffer();
    this.scene = this.doc.createScene(name);
    this.doc.getRoot().setDefaultScene(this.scene);
    this.lights = this.doc.createExtension(KHRLightsPunctual);
  }

  /** A tiling scanned surface. `tint` multiplies the colour. */
  surface(name: string, set: TextureSet, opts: { tint?: V3; roughness?: number } = {}): Material {
    const key = `${name}:${JSON.stringify(opts)}`;
    let m = this.surfaces.get(key);
    if (!m) {
      const tex = (slot: keyof TextureSet): Texture =>
        this.doc.createTexture(`${name}_${slot}`).setImage(readFileSync(set[slot])).setMimeType('image/jpeg');
      const arm = tex('arm');
      m = this.doc.createMaterial(name)
        .setBaseColorTexture(tex('color'))
        .setBaseColorFactor([...(opts.tint ?? [1, 1, 1]), 1])
        .setNormalTexture(tex('normal'))
        .setOcclusionTexture(arm)
        .setMetallicRoughnessTexture(arm)
        .setRoughnessFactor(opts.roughness ?? 1)
        .setMetallicFactor(1);
      this.surfaces.set(key, m);
    }
    return m;
  }

  /**
   * A box from `min` to `max` whose texture repeats every `tile` metres on
   * every face, so neighbouring boxes line up. `turn` runs the texture's
   * length across the box instead of along it.
   */
  box(name: string, min: V3, max: V3, material: Material, tile = 2, turn = false): Node {
    const g = newGeometry();
    boxInto(g, min, max, tile, turn);
    const node = this.doc.createNode(name).setMesh(this.mesh(name, g, material));
    this.scene.addChild(node);
    return node;
  }

  /** A material with no pictures: glass, or a stand-in where the scans are not wanted. */
  plain(name: string, colour: V3, opts: { roughness?: number; alpha?: number } = {}): Material {
    let m = this.surfaces.get(`plain:${name}`);
    if (!m) {
      m = this.doc.createMaterial(name)
        .setBaseColorFactor([...colour, opts.alpha ?? 1])
        .setRoughnessFactor(opts.roughness ?? 0.9)
        .setMetallicFactor(0);
      if (opts.alpha !== undefined && opts.alpha < 1) m.setAlphaMode('BLEND').setDoubleSided(true);
      this.surfaces.set(`plain:${name}`, m);
    }
    return m;
  }

  /**
   * Something that shines by itself: a neon tube, a lit sign. `strength`
   * multiplies the colour, which may go well past white. With a `picture`,
   * that is what shines, tinted by the colour.
   */
  glow(name: string, colour: V3, strength: number, picture?: Uint8Array<ArrayBuffer>, base: V3 = [0.02, 0.02, 0.02]): Material {
    let m = this.surfaces.get(`glow:${name}`);
    if (!m) {
      m = this.doc.createMaterial(name).setBaseColorFactor([...base, 1]).setRoughnessFactor(0.35).setMetallicFactor(0).setEmissiveFactor(colour);
      if (strength !== 1) {
        const ext = this.doc.createExtension(KHRMaterialsEmissiveStrength);
        m.setExtension('KHR_materials_emissive_strength', ext.createEmissiveStrength().setEmissiveStrength(strength));
      }
      if (picture) m.setEmissiveTexture(this.doc.createTexture(name).setImage(picture).setMimeType('image/png'));
      this.surfaces.set(`glow:${name}`, m);
    }
    return m;
  }

  /** Adds any triangles to a joined object, as `slab` adds a box. Without a material they are an invisible solid. */
  shape(group: string, material: Material | null, g: Geometry, tint?: V3): void {
    const to = this.batch(group, material), at = to.pos.length / 3;
    for (const key of ['pos', 'nor', 'uv'] as const) for (const v of g[key]) to[key].push(v);
    for (const i of g.idx) to.idx.push(at + i);
    if (tint) paint(to, tint);
  }

  /**
   * Joins a copy of a model, or of its one part called `part`, into `group`:
   * for scenery made of many pieces, which would be too many objects if each
   * were placed. A part keeps its own origin; a whole model stands on `pos`.
   */
  async stamp(group: string, path: string, pos: V3, yaw = 0, opts: { part?: string; scale?: V3; swap?: (m: Material) => Material } = {}): Promise<void> {
    const m = await this.model(path), s = opts.scale ?? [1, 1, 1], c = Math.cos(yaw), sn = Math.sin(yaw);
    const base: V3 = opts.part ? [0, 0, 0] : [-(m.min[0] + m.max[0]) / 2, -m.min[1], -(m.min[2] + m.max[2]) / 2];
    const mirrored = s[0] * s[1] * s[2] < 0;
    let found = false;
    const walk = (node: Node, own: ArrayLike<number>) => {
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        found = true;
        const p = prim.getAttribute('POSITION')!, n = prim.getAttribute('NORMAL')!, uv = prim.getAttribute('TEXCOORD_0');
        const g = newGeometry(), v = [0, 0, 0], w = [0, 0, 0], t = [0, 0];
        for (let i = 0; i < p.getCount(); i++) {
          p.getElement(i, v);
          n.getElement(i, w);
          uv?.getElement(i, t);
          const at = [0, 1, 2].map((k) => (own[k]! * v[0]! + own[4 + k]! * v[1]! + own[8 + k]! * v[2]! + own[12 + k]! + base[k]!) * s[k]!);
          const to = [0, 1, 2].map((k) => (own[k]! * w[0]! + own[4 + k]! * w[1]! + own[8 + k]! * w[2]!) / s[k]!), len = Math.hypot(...to) || 1;
          g.pos.push(at[0]! * c + at[2]! * sn + pos[0], at[1]! + pos[1], at[2]! * c - at[0]! * sn + pos[2]);
          g.nor.push((to[0]! * c + to[2]! * sn) / len, to[1]! / len, (to[2]! * c - to[0]! * sn) / len);
          g.uv.push(t[0]!, t[1]!);
        }
        const index = prim.getIndices()!;
        for (let i = 0; i < index.getCount(); i += 3) for (const k of mirrored ? [0, 2, 1] : [0, 1, 2]) g.idx.push(index.getScalar(i + k));
        const mat = prim.getMaterial()!;
        this.shape(group, opts.swap ? opts.swap(mat) : mat, g);
      }
      for (const child of node.listChildren()) walk(child, times(own, child.getMatrix()));
    };
    const one = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const seek = (node: Node): void => (node.getName() === opts.part ? walk(node, one) : node.listChildren().forEach(seek));
    if (opts.part) m.roots.forEach(seek);
    else for (const root of m.roots) walk(root, root.getMatrix());
    if (!found) throw new Error(`${path} has no part called ${opts.part}`);
  }

  /**
   * The same box as `box`, but joined with every other shape of the same
   * `group` and material into one object named `<group>_<material>`. A
   * building is thousands of boxes; drawn one by one they would be too slow.
   */
  slab(group: string, min: V3, max: V3, material: Material, tile = 2, turn = false, tint?: V3): void {
    const to = this.batch(group, material);
    boxInto(to, min, max, tile, turn);
    if (tint) paint(to, tint);
  }

  /**
   * A joined shape with six flat sides and any slant: `bottom` and `top` are
   * its four lower and four upper corners, each anticlockwise seen from
   * above, top[i] over bottom[i].
   */
  wedge(group: string, bottom: readonly V3[], top: readonly V3[], material: Material, tile = 2, turn = false, tint?: V3): void {
    const to = this.batch(group, material);
    hexInto(to, bottom, top, tile, turn);
    if (tint) paint(to, tint);
  }

  /** Many copies of one small scanned model, joined into one object: plants in a bed. */
  async scatter(path: string, group: string, spots: readonly { pos: V3; yaw: number; scale: number }[]): Promise<void> {
    const { roots, min, max } = await this.model(path), v = [0, 0, 0], uv = [0, 0];
    const walk = (node: Node, s: (typeof spots)[number]) => {
      const m = node.getWorldMatrix(), c = Math.cos(s.yaw), q = Math.sin(s.yaw);
      for (const prim of node.getMesh()?.listPrimitives() ?? []) {
        const p = prim.getAttribute('POSITION')!, n = prim.getAttribute('NORMAL')!, t = prim.getAttribute('TEXCOORD_0')!, idx = prim.getIndices()!;
        const to = this.batch(group, prim.getMaterial()!), at = to.pos.length / 3;
        const turned = (x: number, y: number, z: number): V3 => [x * c + z * q, y, z * c - x * q];
        for (let i = 0; i < p.getCount(); i++) {
          p.getElement(i, v);
          const w = [0, 1, 2].map((a) => m[a]! * v[0]! + m[a + 4]! * v[1]! + m[a + 8]! * v[2]! + m[a + 12]!) as V3;
          const r = turned((w[0] - (min[0] + max[0]) / 2) * s.scale, (w[1] - min[1]) * s.scale, (w[2] - (min[2] + max[2]) / 2) * s.scale);
          to.pos.push(r[0] + s.pos[0], r[1] + s.pos[1], r[2] + s.pos[2]);
          n.getElement(i, v);
          const d = [0, 1, 2].map((a) => m[a]! * v[0]! + m[a + 4]! * v[1]! + m[a + 8]! * v[2]!) as V3, len = Math.hypot(...d) || 1;
          to.nor.push(...turned(d[0] / len, d[1] / len, d[2] / len));
          t.getElement(i, uv);
          to.uv.push(uv[0]!, uv[1]!);
        }
        for (let i = 0; i < idx.getCount(); i++) to.idx.push(at + idx.getScalar(i));
      }
      for (const child of node.listChildren()) walk(child, s);
    };
    for (const s of spots) for (const root of roots) walk(root, s);
  }

  /** An invisible solid box, joined into the object `COL_<group>`. */
  col(group: string, min: V3, max: V3): void {
    boxInto(this.batch(group, null), min, max, 1, false);
  }

  /** An invisible solid shape with six sides; corners as for `wedge`. */
  colWedge(group: string, bottom: readonly V3[], top: readonly V3[]): void {
    hexInto(this.batch(group, null), bottom, top, 1);
  }

  /** One flat face, corners anticlockwise seen from its front; without a material it is solid and invisible. */
  quad(group: string, corners: readonly V3[], material: Material | null, tile = 2, turn = false): void {
    faceInto(this.batch(group, material), corners, tile, turn);
  }

  private batch(group: string, material: Material | null): Geometry {
    const key = material ? `${group}_${material.getName()}` : `COL_${group}`;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, (b = { geometry: newGeometry(), material }));
    else if (b.material !== material) throw new Error(`Two materials are both called ${material?.getName()}`);
    return b.geometry;
  }

  private mesh(name: string, g: Geometry, material: Material | null) {
    const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) =>
      this.doc.createAccessor().setType(type).setArray(array).setBuffer(this.buffer);
    const prim = this.doc.createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos)))
      .setIndices(acc('SCALAR', g.pos.length / 3 > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx)));
    // Solid shapes are never drawn, so they carry positions only.
    if (material) {
      prim.setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)))
        .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.uv)))
        .setMaterial(material);
      if (g.col) prim.setAttribute('COLOR_0', acc('VEC3', new Float32Array(g.col)));
    }
    return this.doc.createMesh(name).addPrimitive(prim);
  }

  /** Turns the joined shapes into objects. */
  private flush(): void {
    for (const [name, b] of this.batches) {
      this.scene.addChild(this.doc.createNode(name).setMesh(this.mesh(name, b.geometry, b.material)));
    }
    this.batches.clear();
  }

  /** Reads a scanned model once; later placements share its meshes and textures. */
  private async model(path: string): Promise<{ roots: Node[]; min: V3; max: V3 }> {
    let m = this.models.get(path);
    if (!m) {
      const src = await this.io.read(path);
      for (const mat of src.getRoot().listMaterials()) {
        // Poly Haven packs occlusion into the roughness texture's red channel.
        const orm = mat.getMetallicRoughnessTexture();
        const packed = orm && !mat.getOcclusionTexture() && /_arm_/i.test(orm.getURI() || orm.getName());
        // A few scans left that channel black, which would draw them almost without light.
        const image = packed ? orm.getImage() : null;
        if (image && (await sharp(image).stats()).channels[0]!.mean > 30) mat.setOcclusionTexture(orm);
      }
      const before = new Set(this.doc.getRoot().listScenes());
      mergeDocuments(this.doc, src);
      const roots: Node[] = [];
      for (const scene of this.doc.getRoot().listScenes()) {
        if (before.has(scene)) continue;
        for (const child of scene.listChildren()) {
          scene.removeChild(child);
          roots.push(child);
        }
        scene.dispose();
      }
      const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
      const walk = (node: Node) => {
        const mesh = node.getMesh();
        const world = node.getWorldMatrix();
        for (const prim of mesh?.listPrimitives() ?? []) {
          const p = prim.getAttribute('POSITION')!;
          const v = [0, 0, 0];
          for (let i = 0; i < p.getCount(); i++) {
            p.getElement(i, v);
            const w = [
              world[0] * v[0]! + world[4] * v[1]! + world[8] * v[2]! + world[12],
              world[1] * v[0]! + world[5] * v[1]! + world[9] * v[2]! + world[13],
              world[2] * v[0]! + world[6] * v[1]! + world[10] * v[2]! + world[14],
            ];
            for (let a = 0; a < 3; a++) {
              min[a] = Math.min(min[a]!, w[a]!);
              max[a] = Math.max(max[a]!, w[a]!);
            }
          }
        }
        node.listChildren().forEach(walk);
      };
      roots.forEach(walk);
      m = { roots, min, max };
      this.models.set(path, m);
      const size = max.map((v, i) => (v - min[i]!).toFixed(2)).join(' x ');
      console.log(`  ${path.split(/[\\/]/).pop()}: ${size} m, base y ${min[1].toFixed(2)}`);
    }
    return m;
  }

  private copy(node: Node): Node {
    const out = this.doc.createNode(node.getName())
      .setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale()).setMesh(node.getMesh());
    for (const child of node.listChildren()) out.addChild(this.copy(child));
    return out;
  }

  /**
   * Places a model. `name` decides what the game makes of it: PROP_Chair is a
   * disguise, NOCOL_Lamp is scenery players pass through, anything else is
   * solid scenery. Copies get .001, .002 and so on, which keeps them one kind.
   * The model stands on `pos` whatever its own origin is.
   */
  async place(path: string, name: string, pos: V3, yaw = 0, scale = 1): Promise<Node> {
    const m = await this.model(path);
    const n = this.counts.get(name) ?? 0;
    this.counts.set(name, n + 1);
    const holder = this.doc.createNode(n ? `${name}.${String(n).padStart(3, '0')}` : name)
      .setTranslation(pos).setRotation(yawQuat(yaw)).setScale([scale, scale, scale]);
    const centre = this.doc.createNode(`${name}_model`)
      .setTranslation([-(m.min[0] + m.max[0]) / 2, -m.min[1], -(m.min[2] + m.max[2]) / 2]);
    for (const root of m.roots) centre.addChild(this.copy(root));
    holder.addChild(centre);
    this.scene.addChild(holder);
    return holder;
  }

  /** Size of a model as it was scanned, for laying things out. */
  async size(path: string): Promise<V3> {
    const m = await this.model(path);
    return [m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]];
  }

  lamp(name: string, pos: V3, color: V3, candela: number, range: number): void {
    const light = this.lights.createLight(name).setType('point').setColor(color).setIntensity(candela).setRange(range);
    this.scene.addChild(this.doc.createNode(name).setTranslation(pos).setExtension('KHR_lights_punctual', light));
  }

  /** Where a player starts, looking along `yaw` (0 looks along -Z). */
  spawn(kind: 'PROP' | 'HUNTER', pos: V3, yaw: number): void {
    const n = this.counts.get(kind) ?? 0;
    this.counts.set(kind, n + 1);
    this.scene.addChild(this.doc.createNode(`SPAWN_${kind}.${String(n).padStart(3, '0')}`).setTranslation(pos).setRotation(yawQuat(yaw)));
  }

  /** Drops the unplaced originals and anything nothing refers to. */
  async finish(): Promise<void> {
    this.flush();
    for (const m of this.models.values()) for (const root of m.roots) disposeTree(root);
    await this.doc.transform(dedup(), prune({ keepLeaves: true }), unpartition());
  }
}

function disposeTree(node: Node): void {
  node.listChildren().forEach(disposeTree);
  node.dispose();
}

/** `col` is a colour for each corner, multiplied with the material's own, so that paint of many colours can be one object. */
export interface Geometry { pos: number[]; nor: number[]; uv: number[]; idx: number[]; col?: number[] }

/** Gives every corner that has no colour yet this one. */
export function paint(g: Geometry, tint: V3): void {
  g.col ??= [];
  while (g.col.length < g.pos.length) g.col.push(...tint);
}

const times = (a: ArrayLike<number>, b: ArrayLike<number>): number[] =>
  Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((n, k) => n + a[k * 4 + (i % 4)]! * b[(i >> 2) * 4 + k]!, 0));

export const newGeometry = (): Geometry => ({ pos: [], nor: [], uv: [], idx: [] });

function boxInto(g: Geometry, min: V3, max: V3, tile: number, turn: boolean): void {
  const face = (n: V3, u: V3, v: V3) => {
    // u x v = n, so the corners run anticlockwise seen from outside.
    const at = g.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p: V3 = [0, 0, 0];
      for (let i = 0; i < 3; i++) {
        p[i] = (min[i]! + max[i]!) / 2 + ((max[i]! - min[i]!) / 2) * (n[i]! + a * u[i]! + b * v[i]!);
      }
      g.pos.push(...p);
      g.nor.push(...n);
      const s = (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / tile, t = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / tile;
      g.uv.push(...(turn ? [t, s] : [s, -t]));
    }
    g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  face([1, 0, 0], [0, 0, -1], [0, 1, 0]);
  face([-1, 0, 0], [0, 0, 1], [0, 1, 0]);
  face([0, 1, 0], [1, 0, 0], [0, 0, -1]);
  face([0, -1, 0], [1, 0, 0], [0, 0, 1]);
  face([0, 0, 1], [1, 0, 0], [0, 1, 0]);
  face([0, 0, -1], [-1, 0, 0], [0, 1, 0]);
}

function faceInto(g: Geometry, c: readonly V3[], tile: number, turn = false): void {
  const at = g.pos.length / 3;
  const a = c[0]!, b = c[1]!, d = c[3]!;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  const len = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
  const flat = Math.abs(n[1]!) / len > 0.5;
  const alongX = Math.abs(n[2]!) >= Math.abs(n[0]!);
  for (const p of c) {
    g.pos.push(...p);
    g.nor.push(n[0]! / len, n[1]! / len, n[2]! / len);
    const s = flat ? p[0] / tile : (alongX ? p[0] : p[2]) / tile, t = flat ? p[2] / tile : -p[1] / tile;
    g.uv.push(...(turn ? [t, s] : [s, t]));
  }
  g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
}

function hexInto(g: Geometry, bottom: readonly V3[], top: readonly V3[], tile: number, turn = false): void {
  const face = (c: readonly V3[]) => faceInto(g, c, tile, turn);
  face([top[0]!, top[1]!, top[2]!, top[3]!]);
  face([bottom[3]!, bottom[2]!, bottom[1]!, bottom[0]!]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face([bottom[i]!, bottom[j]!, top[j]!, top[i]!]);
  }
}

export interface Variant {
  /** Longest side of any texture, in pixels. */
  textureSize: number;
  /** Longest side of the pictures that only say how rough a surface is, where nobody misses the detail. As the others by default. */
  roughSize?: number;
  /** ETC1S quality, 1 - 255. */
  quality: number;
  /** Keep normal maps in the sharper, larger UASTC form. */
  sharpNormals: boolean;
  /** Draws simpler models. What players touch and stand behind stays the same. */
  budget?: Budget;
}

/**
 * Writes one variant of a baked scene. Only textures, and how finely models
 * are drawn, differ between variants: coordinates are rounded the same way for
 * each, so every client and the server build identical collision and measure
 * identical props whichever file they read.
 */
export async function writeVariant(io: NodeIO, source: Document, path: string, v: Variant): Promise<{ bytes: number; textures: number }> {
  const { glb, textures } = await compress(io, source, v);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, glb);
  return { bytes: glb.byteLength, textures };
}

/**
 * One variant of a baked scene as the bytes of a GLB. Without a variant the
 * textures are left alone and only the geometry is compressed, which gives
 * the tests the very shapes the game will collide with.
 */
export async function compress(io: NodeIO, source: Document, v: Variant | null, budget = v?.budget): Promise<{ glb: Uint8Array; textures: number }> {
  const doc = cloneDocument(source);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  if (v) doc.createExtension(KHRTextureBasisu).setRequired(true);
  let textures = 0;
  for (const texture of v ? doc.getRoot().listTextures() : []) {
    if (!v) break;
    const image = texture.getImage();
    if (!image) continue;
    // A sky shows the bands of a compressed texture, so one marked `photo` stays a JPEG, twice as wide as the rest.
    if (texture.getExtras().photo) {
      const jpeg = await sharp(image).resize({ width: v.textureSize * 2, withoutEnlargement: true }).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer();
      texture.setImage(new Uint8Array(jpeg)).setMimeType('image/jpeg');
      textures += jpeg.byteLength;
      continue;
    }
    const slots = listTextureSlots(texture);
    const colour = slots.some((s) => s === 'baseColorTexture' || s === 'emissiveTexture');
    const normal = slots.includes('normalTexture');
    const meta = await sharp(image).metadata();
    const side = Math.min(colour || normal ? v.textureSize : v.roughSize ?? v.textureSize, Math.max(meta.width ?? 4, meta.height ?? 4));
    // Block compression needs sides that are multiples of four; scans are powers of two already.
    const fit = (n: number) => Math.max(4, Math.round((n * side) / Math.max(meta.width!, meta.height!) / 4) * 4);
    const png = await sharp(image).resize(fit(meta.width!), fit(meta.height!), { kernel: 'lanczos3' }).png().toBuffer();
    // The coarse form cuts the smooth ripples of shining water into visible blocks, so a picture marked `smooth` never takes it.
    const smooth = !!texture.getExtras().smooth, uastc = smooth || (normal && v.sharpNormals);
    // Encoding is the slow part of a bake, so a picture that was encoded before is taken from the cache.
    const kept = join(CACHE, 'ktx2', `${createHash('sha256').update(png).update(JSON.stringify([uastc, v.quality, normal, colour, ...(smooth ? ['smooth'] : [])])).digest('hex').slice(0, 24)}.ktx2`);
    const out = existsSync(kept) ? new Uint8Array(readFileSync(kept)) : await encodeToKTX2(new Uint8Array(png), {
      isUASTC: uastc,
      enableDebug: false,
      qualityLevel: v.quality,
      compressionLevel: 2,
      uastcLDRQualityLevel: 2,
      enableRDO: uastc && !smooth,
      rdoQualityLevel: 1.5,
      needSupercompression: uastc,
      isNormalMap: normal,
      isPerceptual: colour,
      isSetKTX2SRGBTransferFunc: colour,
      generateMipmap: true,
      isKTX2File: true,
      imageDecoder: async (buffer) => {
        const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        return { data: new Uint8Array(data), width: info.width, height: info.height };
      },
    });
    if (!existsSync(kept)) {
      mkdirSync(join(CACHE, 'ktx2'), { recursive: true });
      writeFileSync(kept, out);
    }
    texture.setImage(out).setMimeType('image/ktx2');
    textures += out.byteLength;
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  if (budget) {
    await lighten(doc, budget);
    // Reordering lists triangles anew, but walls must come out of both files in the very same order.
    const buffer = doc.getRoot().listBuffers()[0]!;
    const copy = (a: Accessor) => doc.createAccessor().setType(a.getType()).setNormalized(a.getNormalized()).setArray(a.getArray()!.slice()).setBuffer(buffer);
    const walls = doc.getRoot().listNodes().filter((n) => n.getName().startsWith('COL_')).flatMap((n) => n.getMesh()?.listPrimitives() ?? [])
      .map((prim) => ({ prim, index: prim.getIndices() && copy(prim.getIndices()!), sides: prim.listSemantics().map((name) => [name, copy(prim.getAttribute(name)!)] as const) }));
    await doc.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR] }), reorder({ encoder: MeshoptEncoder, target: 'size', cleanup: false }));
    for (const { prim, index, sides } of walls) {
      prim.setIndices(index);
      for (const [name, a] of sides) prim.setAttribute(name, a);
    }
    // The finer models must not travel along unused.
    for (const a of doc.getRoot().listAccessors()) if (a.listParents().every((p) => p === doc.getRoot())) a.dispose();
  }
  return { glb: await io.writeBinary(doc), textures };
}
