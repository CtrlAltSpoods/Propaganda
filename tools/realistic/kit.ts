/**
 * Building blocks for baking a realistic map into one GLB with glTF Transform:
 * textured boxes measured in metres, scanned models placed as props or
 * scenery, lamps, markers, and the texture and geometry compression that turns
 * one scene into a desktop file and a lighter one with identical geometry.
 */
import { readFileSync } from 'node:fs';
import { Document, Logger, type Material, type Node, NodeIO, type Scene, type Texture } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRLightsPunctual, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions';
import { cloneDocument, dedup, listTextureSlots, mergeDocuments, meshopt, prune, unpartition } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import type { TextureSet } from './fetch.ts';

export type V3 = [number, number, number];

export async function createIo(): Promise<NodeIO> {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRLightsPunctual, KHRMeshQuantization, KHRTextureBasisu])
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
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const face = (n: V3, u: V3, v: V3) => {
      // u x v = n, so the corners run anticlockwise seen from outside.
      const at = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const p: V3 = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          p[i] = (min[i]! + max[i]!) / 2 + ((max[i]! - min[i]!) / 2) * (n[i]! + a * u[i]! + b * v[i]!);
        }
        pos.push(...p);
        nor.push(...n);
        const s = (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / tile, t = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / tile;
        uv.push(...(turn ? [t, s] : [s, -t]));
      }
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    };
    face([1, 0, 0], [0, 0, -1], [0, 1, 0]);
    face([-1, 0, 0], [0, 0, 1], [0, 1, 0]);
    face([0, 1, 0], [1, 0, 0], [0, 0, -1]);
    face([0, -1, 0], [1, 0, 0], [0, 0, 1]);
    face([0, 0, 1], [1, 0, 0], [0, 1, 0]);
    face([0, 0, -1], [-1, 0, 0], [0, 1, 0]);
    const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) =>
      this.doc.createAccessor().setType(type).setArray(array).setBuffer(this.buffer);
    const prim = this.doc.createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)))
      .setIndices(acc('SCALAR', new Uint16Array(idx)))
      .setMaterial(material);
    const node = this.doc.createNode(name).setMesh(this.doc.createMesh(name).addPrimitive(prim));
    this.scene.addChild(node);
    return node;
  }

  /** Reads a scanned model once; later placements share its meshes and textures. */
  private async model(path: string): Promise<{ roots: Node[]; min: V3; max: V3 }> {
    let m = this.models.get(path);
    if (!m) {
      const src = await this.io.read(path);
      for (const mat of src.getRoot().listMaterials()) {
        // Poly Haven packs occlusion into the roughness texture's red channel.
        const orm = mat.getMetallicRoughnessTexture();
        if (orm && !mat.getOcclusionTexture() && /_arm_/i.test(orm.getURI() || orm.getName())) mat.setOcclusionTexture(orm);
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
    for (const m of this.models.values()) for (const root of m.roots) disposeTree(root);
    await this.doc.transform(dedup(), prune({ keepLeaves: true }), unpartition());
  }
}

function disposeTree(node: Node): void {
  node.listChildren().forEach(disposeTree);
  node.dispose();
}

export interface Variant {
  /** Longest side of any texture, in pixels. */
  textureSize: number;
  /** ETC1S quality, 1 - 255. */
  quality: number;
  /** Keep normal maps in the sharper, larger UASTC form. */
  sharpNormals: boolean;
}

/**
 * Writes one variant of a baked scene. Only textures differ between variants:
 * geometry is compressed the same way for each, so every client and the
 * server build identical collision whichever file they read.
 */
export async function writeVariant(io: NodeIO, source: Document, path: string, v: Variant): Promise<{ bytes: number; textures: number }> {
  const doc = cloneDocument(source);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  let textures = 0;
  for (const texture of doc.getRoot().listTextures()) {
    const image = texture.getImage();
    if (!image) continue;
    const slots = listTextureSlots(texture);
    const colour = slots.some((s) => s === 'baseColorTexture' || s === 'emissiveTexture');
    const normal = slots.includes('normalTexture');
    const meta = await sharp(image).metadata();
    const side = Math.min(v.textureSize, Math.max(meta.width ?? 4, meta.height ?? 4));
    // Block compression needs sides that are multiples of four; scans are powers of two already.
    const fit = (n: number) => Math.max(4, Math.round((n * side) / Math.max(meta.width!, meta.height!) / 4) * 4);
    const png = await sharp(image).resize(fit(meta.width!), fit(meta.height!), { kernel: 'lanczos3' }).png().toBuffer();
    const uastc = normal && v.sharpNormals;
    const out = await encodeToKTX2(new Uint8Array(png), {
      isUASTC: uastc,
      enableDebug: false,
      qualityLevel: v.quality,
      compressionLevel: 2,
      uastcLDRQualityLevel: 2,
      enableRDO: uastc,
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
    texture.setImage(out).setMimeType('image/ktx2');
    textures += out.byteLength;
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const glb = await io.writeBinary(doc);
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const { dirname } = await import('node:path');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, glb);
  return { bytes: glb.byteLength, textures };
}
