/**
 * Opens a GLB and checks its structure before anything is decoded. Uploads are
 * untrusted: every index, size and count is checked here, so the code after it
 * (and three.js in other players' browsers) can rely on them.
 */
import { GLB_LIMITS, MAX_GLB_BYTES } from '../constants.ts';

/** A problem with an imported map, worded for the player who uploaded it. */
export class MapImportError extends Error {
  override name = 'MapImportError';
}

// Raw glTF JSON. Only use what `checkGltf` has checked.
export type Json = any;

export interface Gltf {
  json: Json;
  bin: Uint8Array;
}

const MAX_JSON_BYTES = 48 * 1024 * 1024;
/** Total size of all vertex and index data once decompressed. */
const MAX_DECODED_BYTES = 1024 * 1024 * 1024;
/** All textures together; about 128 textures of 4096 x 4096. */
const MAX_PIXELS = 2 ** 31;
const MANY_PIXELS = 2 ** 29;
const MAX_DEPTH = 200;

/** Extensions that change how a file must be read, and that both sides can read. */
const SUPPORTED = new Set([
  'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_mesh_quantization',
  'EXT_mesh_gpu_instancing', 'KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif', 'KHR_texture_transform',
  'KHR_lights_punctual', 'EXT_materials_bump', 'KHR_xmp_json_ld',
]);

const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export const MESHOPT = ['EXT_meshopt_compression', 'KHR_meshopt_compression'] as const;
export const DRACO = 'KHR_draco_mesh_compression';
export const INSTANCING = 'EXT_mesh_gpu_instancing';

export const meshoptOf = (view: Json): Json => view.extensions?.[MESHOPT[0]] ?? view.extensions?.[MESHOPT[1]];
export const componentBytes = (accessor: Json): number => COMPONENT_BYTES[accessor.componentType]!;
export const typeSize = (accessor: Json): number => TYPE_SIZE[accessor.type]!;

function damaged(what: string): never {
  throw new MapImportError(`This GLB file is damaged or incomplete (${what}). Try exporting it again.`);
}

// --------------------------------------------------------------- container

export function readContainer(bytes: Uint8Array): Gltf {
  if (bytes.length > MAX_GLB_BYTES) {
    throw new MapImportError(`The file is too big. The limit is ${MAX_GLB_BYTES / 1024 / 1024} MB.`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) {
    if (bytes[0] === 0x7b) throw new MapImportError('This looks like a .gltf file. Export it as a single .glb file instead.');
    throw new MapImportError('This is not a GLB file. Export your map as glTF Binary (.glb).');
  }
  if (view.getUint32(4, true) !== 2) throw new MapImportError('This GLB uses an old format. Export it as glTF 2.0.');
  const end = view.getUint32(8, true);
  if (end > bytes.length) damaged('the end is missing');

  let json: Json = null;
  let bin = new Uint8Array(0);
  for (let at = 12, n = 0; at + 8 <= end; n++) {
    const length = view.getUint32(at, true), type = view.getUint32(at + 4, true);
    const start = at + 8;
    if (start + length > end) damaged('the end is missing');
    if (n === 0) {
      if (type !== 0x4e4f534a) damaged('no description');
      if (length > MAX_JSON_BYTES) throw new MapImportError('The map has too many separate objects. Join some of them together.');
      try {
        json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + length)));
      } catch {
        damaged('unreadable description');
      }
    } else if (type === 0x004e4942 && bin.length === 0) {
      bin = bytes.subarray(start, start + length) as Uint8Array<ArrayBuffer>;
    }
    at = start + length + ((4 - (length % 4)) % 4);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) damaged('unreadable description');
  return { json, bin };
}

// ------------------------------------------------------------------ images

/** Width, height and layer count of an image, read from its header; null when it is not a known kind. */
export function imageSize(b: Uint8Array): { width: number; height: number; layers: number; compressed: boolean } | null {
  if (b.length < 30) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const text = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
  const plain = (width: number, height: number) => ({ width, height, layers: 1, compressed: false });
  if (v.getUint32(0) === 0x89504e47) return plain(v.getUint32(16), v.getUint32(20));
  if (v.getUint16(0) === 0xffd8) {
    for (let at = 2; at + 9 < b.length;) {
      if (b[at] !== 0xff) return null;
      const marker = b[at + 1]!;
      if (marker === 0xff) { at++; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return plain(v.getUint16(at + 7), v.getUint16(at + 5));
      }
      at += marker >= 0xd0 && marker <= 0xd8 ? 2 : 2 + v.getUint16(at + 2);
    }
    return null;
  }
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
    switch (text(12, 4)) {
      case 'VP8 ': return plain(v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff);
      case 'VP8L': {
        const bits = v.getUint32(21, true);
        return plain((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
      }
      case 'VP8X': return plain((v.getUint32(24, true) & 0xffffff) + 1, (v.getUint32(26, true) >>> 8) + 1);
    }
    return null;
  }
  if (v.getUint32(0) === 0xab4b5458 && text(5, 2) === '20') {
    if (b.length < 80) return null;
    const layers = Math.max(1, v.getUint32(28, true)) * Math.max(1, v.getUint32(32, true)) * Math.max(1, v.getUint32(36, true));
    return { width: v.getUint32(20, true), height: v.getUint32(24, true), layers, compressed: true };
  }
  if (text(4, 4) === 'ftyp') {
    for (let at = 8; at + 16 <= Math.min(b.length, 4096); at++) {
      if (b[at] === 0x69 && text(at, 4) === 'ispe') return plain(v.getUint32(at + 8), v.getUint32(at + 12));
    }
  }
  return null;
}

function dataUri(uri: string): Uint8Array | null {
  const m = /^data:image\/(?:png|jpeg|webp|avif|ktx2);base64,/.exec(uri);
  if (!m) return null;
  try {
    const raw = atob(uri.slice(m[0].length));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- checking

const isInt = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isNumbers = (v: unknown, n: number): boolean =>
  v === undefined || (Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x)));

/** Checks the whole file and fills in missing lists. Returns warnings; throws MapImportError. */
export function checkGltf({ json, bin }: Gltf): string[] {
  const warnings: string[] = [];
  const list = (name: string): Json[] => {
    const v = json[name] ?? [];
    if (!Array.isArray(v) || v.some((x) => !x || typeof x !== 'object' || Array.isArray(x))) damaged(name);
    json[name] = v;
    return v;
  };
  const buffers = list('buffers'), views = list('bufferViews'), accessors = list('accessors');
  const images = list('images'), textures = list('textures'), samplers = list('samplers'), materials = list('materials');
  const meshes = list('meshes'), nodes = list('nodes'), scenes = list('scenes'), skins = list('skins');
  /** `v` must be an index into `of`. */
  const index = (v: unknown, of: Json[], what: string): number => {
    if (!isInt(v) || v >= of.length) damaged(what);
    return v;
  };

  if (!String(json.asset?.version ?? '').startsWith('2')) throw new MapImportError('This GLB uses an old format. Export it as glTF 2.0.');
  const required = json.extensionsRequired ?? [];
  if (!Array.isArray(required)) damaged('extensions');
  for (const name of required) {
    if (!SUPPORTED.has(name) && !String(name).startsWith('KHR_materials_')) {
      throw new MapImportError(`The map needs a glTF feature the game cannot read (${String(name).slice(0, 60)}). Export it without that feature.`);
    }
  }

  // Buffers. Nothing may be fetched from elsewhere: other players' browsers load this file too.
  buffers.forEach((b, i) => {
    if (b.uri !== undefined) throw new MapImportError('The map refers to separate files. Export it as one self-contained .glb file.');
    if (!isInt(b.byteLength)) damaged('buffers');
    if (i === 0 && b.byteLength > bin.length && !MESHOPT.some((e) => b.extensions?.[e]?.fallback)) damaged('missing data');
  });
  let decoded = 0;
  const addDecoded = (n: number) => {
    decoded += n;
    if (decoded > MAX_DECODED_BYTES) throw new MapImportError('The map has too much geometry. Simplify the models or remove some.');
  };
  for (const view of views) {
    const buffer = index(view.buffer, buffers, 'buffer views');
    view.byteOffset ??= 0;
    if (!isInt(view.byteOffset) || !isInt(view.byteLength)) damaged('buffer views');
    if (view.byteStride !== undefined && (!isInt(view.byteStride) || view.byteStride < 1 || view.byteStride > 255)) damaged('buffer views');
    const packed = meshoptOf(view);
    if (packed) {
      packed.byteOffset ??= 0;
      if (index(packed.buffer, buffers, 'compressed data') !== 0) damaged('compressed data');
      if (!isInt(packed.byteOffset) || !isInt(packed.byteLength) || packed.byteOffset + packed.byteLength > bin.length) damaged('compressed data');
      if (!isInt(packed.count) || !isInt(packed.byteStride) || packed.byteStride < 1 || packed.byteStride > 256) damaged('compressed data');
      if (!['ATTRIBUTES', 'TRIANGLES', 'INDICES'].includes(packed.mode)) damaged('compressed data');
      if (packed.count * packed.byteStride !== view.byteLength) damaged('compressed data');
      addDecoded(view.byteLength);
    } else if (buffer !== 0 || view.byteOffset + view.byteLength > bin.length) {
      damaged('missing data');
    }
  }

  const fits = (viewIndex: unknown, offset: unknown, count: number, size: number, stride?: number) => {
    const view = views[index(viewIndex, views, 'accessors')];
    if (!isInt(offset) || offset + (count - 1) * (stride ?? view.byteStride ?? size) + size > view.byteLength) damaged('accessors');
  };
  for (const a of accessors) {
    if (!COMPONENT_BYTES[a.componentType] || !Object.hasOwn(TYPE_SIZE, a.type) || !isInt(a.count) || a.count < 1) damaged('accessors');
    a.byteOffset ??= 0;
    const size = componentBytes(a) * typeSize(a);
    if (a.bufferView !== undefined) fits(a.bufferView, a.byteOffset, a.count, size);
    else addDecoded(a.count * size);
    if (a.sparse !== undefined) {
      const { count, indices, values } = a.sparse ?? {};
      if (!isInt(count) || count < 1 || count > a.count || !indices || !values) damaged('accessors');
      if (![5121, 5123, 5125].includes(indices.componentType)) damaged('accessors');
      const bytes = COMPONENT_BYTES[indices.componentType]!;
      fits(indices.bufferView, indices.byteOffset ??= 0, count, bytes, bytes);
      fits(values.bufferView, values.byteOffset ??= 0, count, size, size);
      addDecoded(a.count * size);
    }
  }

  // Pictures.
  if (Math.max(images.length, textures.length) > GLB_LIMITS.textures) {
    throw new MapImportError(`The map has ${Math.max(images.length, textures.length)} textures. The limit is ${GLB_LIMITS.textures}.`);
  }
  let pixels = 0;
  images.forEach((image, i) => {
    let data: Uint8Array | null = null;
    if (image.bufferView !== undefined) {
      const view = views[index(image.bufferView, views, 'images')];
      if (meshoptOf(view)) damaged('images');
      data = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    } else if (typeof image.uri === 'string') {
      data = dataUri(image.uri);
      if (!data) throw new MapImportError('The map refers to separate picture files. Export it as one self-contained .glb file.');
    }
    const size = data && imageSize(data);
    const label = typeof image.name === 'string' && image.name ? `"${image.name.slice(0, 40)}"` : `number ${i + 1}`;
    if (!size || !size.width || !size.height) {
      throw new MapImportError(`Texture ${label} cannot be read. Use PNG, JPEG, WebP, AVIF or KTX2.`);
    }
    if (Math.max(size.width, size.height) > GLB_LIMITS.textureSize) {
      throw new MapImportError(`Texture ${label} is ${size.width} x ${size.height}. The limit is ${GLB_LIMITS.textureSize} pixels a side.`);
    }
    pixels += (size.width * size.height * size.layers) / (size.compressed ? 4 : 1);
  });
  if (pixels > MAX_PIXELS) {
    throw new MapImportError('The textures are too big in total for a browser. Make them smaller, or save them as KTX2.');
  }
  if (pixels > MANY_PIXELS) warnings.push('The textures are very large, so the map may run slowly on weaker computers.');
  for (const t of textures) {
    if (t.source !== undefined) index(t.source, images, 'textures');
    if (t.sampler !== undefined) index(t.sampler, samplers, 'textures');
    for (const ext of ['KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif']) {
      const source = t.extensions?.[ext]?.source;
      if (source !== undefined) index(source, images, 'textures');
    }
  }
  const checkMaterial = (v: Json, depth: number): void => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return;
    if (depth > 6) damaged('materials');
    for (const [key, child] of Object.entries<Json>(v)) {
      if (key === 'extras') continue;
      if (key.endsWith('Texture')) index(child?.index, textures, 'materials');
      checkMaterial(child, depth + 1);
    }
  };
  for (const m of materials) checkMaterial(m, 0);

  // Meshes.
  for (const mesh of meshes) {
    if (!Array.isArray(mesh.primitives) || mesh.primitives.length === 0) damaged('meshes');
    for (const p of mesh.primitives) {
      if (!p || typeof p.attributes !== 'object' || !p.attributes) damaged('meshes');
      if (p.mode !== undefined && (!isInt(p.mode) || p.mode > 6)) damaged('meshes');
      if (p.material !== undefined) index(p.material, materials, 'meshes');
      const position = p.attributes.POSITION;
      if (position === undefined) damaged('a mesh without points');
      const count = accessors[index(position, accessors, 'meshes')].count;
      if (accessors[position].type !== 'VEC3') damaged('meshes');
      const targets = p.targets ?? [];
      if (!Array.isArray(targets)) damaged('meshes');
      for (const set of [p.attributes, ...targets]) {
        for (const a of Object.values(set ?? {})) {
          if (accessors[index(a, accessors, 'meshes')].count !== count) damaged('meshes');
        }
      }
      if (p.indices !== undefined) {
        const a = accessors[index(p.indices, accessors, 'meshes')];
        if (a.type !== 'SCALAR' || ![5121, 5123, 5125].includes(a.componentType)) damaged('meshes');
      }
      const draco = p.extensions?.[DRACO];
      if (draco) {
        const view = views[index(draco.bufferView, views, 'compressed meshes')];
        if (meshoptOf(view) || !draco.attributes || !Object.values(draco.attributes).every(isInt)) damaged('compressed meshes');
        if (!isInt(draco.attributes.POSITION)) damaged('compressed meshes');
      }
    }
  }

  // Scene tree: every node has one parent, so walking it always ends.
  if (nodes.length > GLB_LIMITS.nodes) {
    throw new MapImportError(`The map has ${nodes.length} objects. The limit is ${GLB_LIMITS.nodes}. Join some of them together.`);
  }
  for (const skin of skins) {
    if (!Array.isArray(skin.joints)) damaged('skins');
    for (const j of skin.joints) index(j, nodes, 'skins');
    if (skin.inverseBindMatrices !== undefined) index(skin.inverseBindMatrices, accessors, 'skins');
  }
  const lights = json.extensions?.KHR_lights_punctual?.lights ?? [];
  if (!Array.isArray(lights)) damaged('lights');
  for (const l of lights) {
    if (!['directional', 'point', 'spot'].includes(l?.type) || !isNumbers(l.color, 3)) damaged('lights');
    if ([l.intensity, l.range, l.spot?.innerConeAngle, l.spot?.outerConeAngle].some((v) => v !== undefined && !(v >= 0 && Number.isFinite(v)))) damaged('lights');
  }
  const hasParent = new Uint8Array(nodes.length);
  for (const n of nodes) {
    n.children ??= [];
    if (!Array.isArray(n.children)) damaged('scene');
    for (const c of n.children) {
      if (hasParent[index(c, nodes, 'scene')]) damaged('scene');
      hasParent[c] = 1;
    }
    if (n.mesh !== undefined) index(n.mesh, meshes, 'scene');
    if (n.skin !== undefined) index(n.skin, skins, 'scene');
    const light = n.extensions?.KHR_lights_punctual?.light;
    if (light !== undefined) index(light, lights, 'lights');
    if (!isNumbers(n.matrix, 16) || !isNumbers(n.translation, 3) || !isNumbers(n.rotation, 4) || !isNumbers(n.scale, 3)) damaged('scene');
    const instances = n.extensions?.[INSTANCING];
    if (instances) {
      const all = Object.entries<Json>(instances.attributes ?? {});
      if (all.length === 0) damaged('instances');
      const count = accessors[index(all[0]![1], accessors, 'instances')].count;
      for (const [key, a] of all) {
        const accessor = accessors[index(a, accessors, 'instances')];
        const type = key === 'ROTATION' ? 'VEC4' : key === 'TRANSLATION' || key === 'SCALE' ? 'VEC3' : accessor.type;
        if (accessor.count !== count || accessor.type !== type) damaged('instances');
      }
    }
  }
  if (scenes.length === 0) throw new MapImportError('The file has no scene in it.');
  json.scene ??= 0;
  const scene = scenes[index(json.scene, scenes, 'scene')];
  scene.nodes ??= [];
  if (!Array.isArray(scene.nodes)) damaged('scene');
  const seen = new Uint8Array(nodes.length);
  let level: number[] = scene.nodes;
  for (let depth = 0; level.length > 0; depth++) {
    if (depth > MAX_DEPTH) throw new MapImportError('Objects in the map are nested too deeply.');
    const next: number[] = [];
    for (const i of level) {
      if (seen[index(i, nodes, 'scene')]) damaged('scene');
      seen[i] = 1;
      next.push(...nodes[i].children);
    }
    level = next;
  }
  return warnings;
}
