/** Reads vertex positions and indices out of a checked GLB, compressed or not. */
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { componentBytes, DRACO, type Gltf, type Json, MapImportError, meshoptOf, typeSize } from './glb-file.ts';

export interface MeshData {
  positions: Float32Array;
  /** Triangle list. */
  indices: Uint32Array;
}

const NORMALISE: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** Whether a primitive is made of triangles, as opposed to points or lines. */
export const isSurface = (primitive: Json): boolean => (primitive.mode ?? 4) >= 4;

export function triangleCount(json: Json, primitive: Json): number {
  if (!isSurface(primitive)) return 0;
  const n = json.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
  return (primitive.mode ?? 4) === 4 ? Math.floor(n / 3) : Math.max(0, n - 2);
}

export class GeometryReader {
  private views = new Map<number, Uint8Array>();
  private meshes = new Map<Json, MeshData>();
  private draco: Json = null;
  private gltf: Gltf;

  constructor(gltf: Gltf) {
    this.gltf = gltf;
  }

  /** Must be awaited before anything else. */
  async prepare(): Promise<void> {
    await MeshoptDecoder.ready;
    if (this.gltf.json.meshes.some((m: Json) => m.primitives.some((p: Json) => p.extensions?.[DRACO]))) {
      // The two environments find the decoder's WebAssembly file differently.
      const node = typeof process !== 'undefined' && !!process.versions?.node;
      // Not a plain import, so the client build leaves the Node one out.
      const nodeModule = './glb-draco-node.ts';
      const { createDraco } = node ? await import(/* @vite-ignore */ nodeModule) : await import('./glb-draco-browser.ts');
      this.draco = await createDraco();
    }
  }

  private view(i: number): Uint8Array {
    const { json, bin } = this.gltf;
    const view = json.bufferViews[i];
    const packed = meshoptOf(view);
    if (!packed) return bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    let out = this.views.get(i);
    if (!out) {
      out = new Uint8Array(packed.count * packed.byteStride);
      const source = bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength);
      try {
        MeshoptDecoder.decodeGltfBuffer(out, packed.count, packed.byteStride, source, packed.mode, packed.filter);
      } catch {
        throw new MapImportError('Some compressed geometry in the map cannot be read. Try exporting it again.');
      }
      this.views.set(i, out);
    }
    return out;
  }

  /** Accessor values as plain numbers, normalised where the file says so. */
  read(index: number): Float64Array {
    const a = this.gltf.json.accessors[index];
    const n = typeSize(a), bytes = componentBytes(a);
    const out = new Float64Array(a.count * n);
    if (a.bufferView !== undefined) {
      const stride = this.gltf.json.bufferViews[a.bufferView].byteStride ?? n * bytes;
      const get = getter(this.view(a.bufferView), a.componentType);
      for (let i = 0; i < a.count; i++) {
        for (let c = 0; c < n; c++) out[i * n + c] = get(a.byteOffset + i * stride + c * bytes);
      }
    }
    if (a.sparse) {
      const { count, indices, values } = a.sparse;
      const at = getter(this.view(indices.bufferView), indices.componentType);
      const get = getter(this.view(values.bufferView), a.componentType);
      const width = componentBytes(indices);
      for (let i = 0; i < count; i++) {
        const target = at(indices.byteOffset + i * width);
        if (target >= a.count) throw new MapImportError('This GLB file is damaged (accessors). Try exporting it again.');
        for (let c = 0; c < n; c++) out[target * n + c] = get(values.byteOffset + (i * n + c) * bytes);
      }
    }
    const scale = a.normalized ? NORMALISE[a.componentType] : undefined;
    if (scale) for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, out[i]! / scale);
    return out;
  }

  /** Decoded triangles of a primitive. `keep` remembers them for the next object that shares it. */
  mesh(primitive: Json, keep = true): MeshData {
    const cached = this.meshes.get(primitive);
    if (cached) return cached;
    const raw = primitive.extensions?.[DRACO] ? this.readDraco(primitive) : {
      positions: Float32Array.from(this.read(primitive.attributes.POSITION)),
      order: primitive.indices === undefined ? null : this.read(primitive.indices),
    };
    const points = raw.positions.length / 3;
    const order = raw.order ?? Uint32Array.from({ length: points }, (_, i) => i);
    for (let i = 0; i < order.length; i++) {
      if (!(order[i]! < points)) throw new MapImportError('This GLB file is damaged (mesh indices). Try exporting it again.');
    }
    const mode = primitive.extensions?.[DRACO] ? 4 : primitive.mode ?? 4;
    let indices: Uint32Array;
    if (mode === 4) {
      indices = Uint32Array.from(order.subarray(0, order.length - (order.length % 3)));
    } else {
      const n = Math.max(0, order.length - 2);
      indices = new Uint32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const [a, b] = mode === 6 ? [0, i + 1] : i % 2 ? [i + 1, i] : [i, i + 1];
        indices.set([order[a]!, order[b]!, order[i + 2]!], i * 3);
      }
    }
    const data = { positions: raw.positions, indices };
    if (keep) this.meshes.set(primitive, data);
    return data;
  }

  private readDraco(primitive: Json): { positions: Float32Array; order: Uint32Array } {
    const { json } = this.gltf;
    const D = this.draco;
    const ext = primitive.extensions[DRACO];
    const accessor = json.accessors[primitive.attributes.POSITION];
    const source = this.view(ext.bufferView);
    const fail = (): never => {
      throw new MapImportError('Some Draco-compressed geometry in the map cannot be read. Try exporting without compression.');
    };
    const decoder = new D.Decoder(), mesh = new D.Mesh(), buffer = new D.DecoderBuffer();
    try {
      buffer.Init(source, source.length);
      if (decoder.GetEncodedGeometryType(buffer) !== D.TRIANGULAR_MESH) fail();
      if (!decoder.DecodeBufferToMesh(buffer, mesh).ok()) fail();
      const points: number = mesh.num_points(), faces: number = mesh.num_faces();
      const expected = primitive.indices === undefined ? undefined : json.accessors[primitive.indices].count;
      if (points !== accessor.count || (expected !== undefined && expected !== faces * 3)) fail();
      const attribute = decoder.GetAttributeByUniqueId(mesh, ext.attributes.POSITION);
      if (!attribute.ptr || attribute.num_components() !== 3) fail();

      const positions = new Float32Array(points * 3), order = new Uint32Array(faces * 3);
      const copy = (bytes: number, get: (ptr: number) => boolean, into: Float32Array | Uint32Array) => {
        const ptr = D._malloc(bytes);
        try {
          if (!get(ptr)) fail();
          const heap: ArrayBuffer = (into instanceof Float32Array ? D.HEAPF32 : D.HEAPU32).buffer;
          into.set(new (into.constructor as Float32ArrayConstructor)(heap, ptr, into.length));
        } finally {
          D._free(ptr);
        }
      };
      copy(positions.byteLength, (p) => decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, D.DT_FLOAT32, positions.byteLength, p), positions);
      copy(order.byteLength, (p) => decoder.GetTrianglesUInt32Array(mesh, order.byteLength, p), order);
      const scale = accessor.normalized ? NORMALISE[accessor.componentType] : undefined;
      if (scale) for (let i = 0; i < positions.length; i++) positions[i] = Math.max(-1, positions[i]! / scale);
      return { positions, order };
    } catch (e) {
      if (e instanceof MapImportError) throw e;
      return fail();
    } finally {
      D.destroy(buffer);
      D.destroy(mesh);
      D.destroy(decoder);
    }
  }

  /** Decodes everything once, so a file that would fail in players' browsers is refused at upload. */
  checkAll(): void {
    this.gltf.json.bufferViews.forEach((v: Json, i: number) => {
      if (!meshoptOf(v)) return;
      const had = this.views.has(i);
      this.view(i);
      if (!had) this.views.delete(i);
    });
    for (const mesh of this.gltf.json.meshes) for (const p of mesh.primitives) this.mesh(p, false);
  }
}

function getter(bytes: Uint8Array, componentType: number): (at: number) => number {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  switch (componentType) {
    case 5120: return (at) => v.getInt8(at);
    case 5121: return (at) => v.getUint8(at);
    case 5122: return (at) => v.getInt16(at, true);
    case 5123: return (at) => v.getUint16(at, true);
    case 5125: return (at) => v.getUint32(at, true);
    default: return (at) => v.getFloat32(at, true);
  }
}
