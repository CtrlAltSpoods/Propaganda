import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRDracoMeshCompression } from '@gltf-transform/extensions';
// @ts-expect-error: the package has no types
import draco3d from 'draco3dgltf';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Logger } from '../server/contracts.ts';
import { createMapStore, STORE_LIMITS } from '../server/maps/store.ts';
import { GLB_LIMITS } from '../shared/constants.ts';
import { imageSize } from '../shared/maps/glb-file.ts';
import { apply, compose, matrixYaw, multiply, parsePropName, turnMatrix } from '../shared/maps/glb-nodes.ts';
import { cleanText, MapImportError, parseGlbMap } from '../shared/maps/glb.ts';
import { BUILTIN_MAPS, summarise } from '../shared/maps/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { MapDef, Vec3 } from '../shared/types.ts';
import { hills, png, workshop } from '../tools/sample-map.ts';

const opts = { id: 'm_test', name: 'Test', glbUrl: '/x.glb' };
type Json = any;

function glb(json: Json, bin: Uint8Array = new Uint8Array(0)): Uint8Array {
  const text = Buffer.from(JSON.stringify(json));
  const pad = (b: Uint8Array, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const chunk = (type: number, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([chunk(0x4e4f534a, pad(text, 32)), ...(bin.length ? [chunk(0x004e4942, pad(bin, 0))] : [])]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

/** A 20 m floor; `change` edits the description before it is packed. */
function floor(change: (json: Json) => void = () => {}): Uint8Array {
  const at = [-10, 0, -10, -10, 0, 10, 10, 0, 10, -10, 0, -10, 10, 0, 10, 10, 0, -10];
  const bin = new Uint8Array(new Float32Array(at).buffer);
  const json: Json = {
    asset: { version: '2.0' }, buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC3', count: 6 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ name: 'Floor', mesh: 0 }], scenes: [{ nodes: [0] }],
  };
  change(json);
  return glb(json, bin);
}

const add = (json: Json, node: Json) => json.scenes[0].nodes.push(json.nodes.push(node) - 1);
const yawMatrix = (yaw: number) => turnMatrix(Math.sin(yaw), Math.cos(yaw));
const refused = async (bytes: Uint8Array, message: RegExp) => {
  const error = await parseGlbMap(bytes, opts).then(() => null, (e) => e);
  expect(error).toBeInstanceOf(MapImportError);
  expect(error.message).toMatch(message);
};

function checkMap(map: MapDef) {
  const inside = (p: Vec3) => p.every((v, i) => v >= map.bounds.min[i]! && v <= map.bounds.max[i]!);
  for (const p of map.props) {
    expect(getProp(map, p.prop), p.prop).not.toBeNull();
    expect(inside(p.pos)).toBe(true);
  }
  for (const s of [...map.spawns.props, ...map.spawns.hunters]) expect(inside(s.pos)).toBe(true);
}

let realistic: Uint8Array, stylised: Uint8Array;
beforeAll(async () => {
  realistic = await workshop().write();
  stylised = await hills().write();
});

describe('a realistic map with special names', () => {
  it('uses its own collision, props, spawns and look', async () => {
    const { map: { def, triangles }, warnings } = await parseGlbMap(realistic, { ...opts, checkAll: true });
    checkMap(def);
    expect(warnings).toEqual([]);
    expect(def.look).toMatchObject({ style: 'natural', exposure: 1.1, ambientIntensity: 0.7, sunIntensity: 3 });
    expect(def.look.sunDir[1]).toBeGreaterThan(0.3);
    expect(def.props).toHaveLength(49);
    expect(def.props.filter((p) => p.optional)).toHaveLength(12);
    expect(def.customProps!.map((p) => p.id).sort()).toEqual(['glb_armchair', 'glb_crate', 'glb_drum', 'glb_shelf', 'glb_stool']);
    expect(def.customProps!.find((p) => p.id === 'glb_crate')!.size).toEqual([0.96, 1, 0.96]);
    expect(def.props.at(-1)!.prop).toBe('gramophone');
    expect(def.spawns.hunters).toHaveLength(8);
    expect(def.spawns.props).toHaveLength(12);
    // Markers float 20 cm up and are dropped to the floor.
    for (const s of [...def.spawns.hunters, ...def.spawns.props]) expect(s.pos[1]).toBeCloseTo(0, 5);
    expect(def.tagline).toBe('Example of a realistic map');
    expect(triangles!.length % 9).toBe(0);
    expect(triangles!.length / 9).toBeLessThan(300);
  });

  it('gives the same result every time', async () => {
    const [a, b] = await Promise.all([parseGlbMap(stylised, opts), parseGlbMap(stylised, { ...opts, checkAll: true })]);
    expect(a).toEqual(b);
  });

  it('reads Draco and Meshopt files as the same map', async () => {
    const plain = (await parseGlbMap(realistic, opts)).map;
    await MeshoptEncoder.ready;
    for (const kind of ['draco', 'meshopt'] as const) {
      const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
        'draco3d.encoder': await draco3d.createEncoderModule(), 'meshopt.encoder': MeshoptEncoder,
      });
      const { doc } = workshop();
      if (kind === 'draco') {
        // Draco needs an index.
        for (const mesh of doc.getRoot().listMeshes()) {
          for (const p of mesh.listPrimitives()) {
            const n = p.getAttribute('POSITION')!.getCount();
            p.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from({ length: n }, (_, i) => i)).setBuffer(doc.getRoot().listBuffers()[0]!));
          }
        }
        doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
          method: KHRDracoMeshCompression.EncoderMethod.SEQUENTIAL, quantizationBits: { POSITION: 16 },
        });
      } else {
        doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
      }
      const bytes = await io.writeBinary(doc);
      expect(Buffer.from(bytes).includes(kind === 'draco' ? 'KHR_draco' : 'EXT_meshopt')).toBe(true);
      const { map } = await parseGlbMap(bytes, { ...opts, checkAll: true });
      expect(map.def.props.length, kind).toBe(plain.def.props.length);
      expect(map.def.customProps!.map((p) => p.id), kind).toEqual(plain.def.customProps!.map((p) => p.id));
      map.def.bounds.max.forEach((v, i) => expect(v, kind).toBeCloseTo(plain.def.bounds.max[i]!, 2));
      expect(Math.abs(map.triangles!.length - plain.triangles!.length) / 9, kind).toBeLessThan(5);
    }
  });
});

describe('a map with no special names', () => {
  it('gets collision, props and starting places, and says so', async () => {
    const { map: { def, triangles }, warnings } = await parseGlbMap(stylised, opts);
    checkMap(def);
    expect(def.look.style).toBe('natural');
    expect(def.customProps).toBeUndefined();
    expect(def.props.length).toBeGreaterThan(40);
    expect(def.spawns.props).toHaveLength(16);
    expect(def.spawns.hunters).toHaveLength(8);
    expect(warnings.join(' ')).toMatch(/no objects named PROP_/);
    expect(warnings.join(' ')).toMatch(/chosen automatically/);
    // On the ground: not on roofs, in trees or inside houses.
    const ground = (x: number, z: number) => 1.1 * Math.sin(x * 0.19) * Math.cos(z * 0.16) + 0.5 * Math.sin(x * 0.4 + z * 0.3);
    for (const s of [...def.spawns.props, ...def.spawns.hunters, ...def.props]) {
      expect(Math.abs(s.pos[1] - ground(s.pos[0], s.pos[2]))).toBeLessThan(0.2);
      for (const [x, z] of [[-9, -7], [8, -10], [3, 10]] as const) expect(Math.hypot(s.pos[0] - x, s.pos[2] - z)).toBeGreaterThan(2);
    }
    expect(triangles!.length).toBeGreaterThan(9 * 1800);
  });

  it('works for a bare floor', async () => {
    const { map } = await parseGlbMap(floor(), opts);
    checkMap(map.def);
    expect(map.triangles).toHaveLength(18);
  });
});

describe('details', () => {
  it('keeps mirrored collision facing outwards', async () => {
    const up = (t: Float32Array) => (t[5]! - t[2]!) * (t[6]! - t[0]!) - (t[3]! - t[0]!) * (t[8]! - t[2]!);
    const plain = (await parseGlbMap(floor(), opts)).map.triangles!;
    const mirrored = (await parseGlbMap(floor((j) => { j.nodes[0].scale = [-1, 1, 1]; }), opts)).map.triangles!;
    expect(up(plain)).toBeGreaterThan(0);
    expect(up(mirrored)).toBeGreaterThan(0);
  });

  it('turns spawn markers and props the right way', async () => {
    const quarter = [0, Math.SQRT1_2, 0, Math.SQRT1_2];
    const { map: { def } } = await parseGlbMap(floor((j) => {
      add(j, { name: 'SPAWN_PROP', translation: [1, 1, 1], rotation: quarter });
      add(j, { name: 'SPAWN_HUNTER_1', translation: [30, 1, 1] });
      add(j, { name: 'PROP_radio', translation: [3, 0, 2], rotation: quarter });
    }), opts);
    expect(def.spawns.props).toEqual([{ pos: [1, 0, 1], yaw: 1.5708 }]);
    expect(def.spawns.hunters).toHaveLength(8); // the only marker had no floor
    expect(def.props).toEqual([{ prop: 'radio', pos: [3, 0, 2], yaw: 1.5708 }]);
  });

  it('reads yaw back from a matrix', () => {
    for (const yaw of [0, 0.5, 2, -3]) {
      expect(matrixYaw(yawMatrix(yaw))).toBeCloseTo(yaw, 4);
      const lying = multiply(yawMatrix(yaw), compose([0, 0, 0], [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], [1, 1, 1]));
      expect(matrixYaw(lying)).toBeCloseTo(yaw, 4);
    }
    expect(apply(yawMatrix(Math.PI / 2), 0, 0, 1)[0]).toBeCloseTo(1);
  });

  it('understands prop names', () => {
    expect(parsePropName('PROP_Old_Chair.003')).toEqual({ base: 'Old_Chair', optional: false });
    expect(parsePropName('PROP_Lamp_OPT.001')).toEqual({ base: 'Lamp', optional: true });
    expect(parsePropName('PROP_Crate_12')).toEqual({ base: 'Crate', optional: false });
  });

  it('accepts a look and refuses nonsense in it', async () => {
    const { map: { def }, warnings } = await parseGlbMap(floor((j) => {
      j.scenes[0].extras = { look: JSON.stringify({ style: 'poster', skyTop: 'red', exposure: 1e9, sunDir: [0, 2, 0], fog: '#102030', __proto__x: 1 }) };
    }), opts);
    expect(def.look).toMatchObject({ style: 'poster', skyTop: '#4f86c6', exposure: 1, sunDir: [0, 2, 0], fog: '#102030' });
    expect(warnings.join(' ')).toMatch(/exposure, skyTop/);
  });

  it('reads picture sizes', () => {
    expect(imageSize(png(16, () => [1, 2, 3]))).toMatchObject({ width: 16, height: 16 });
    expect(cleanText('  a\u0000\n\u202eb  ', 10)).toBe('a b');
  });
});

describe('a map that ships with the game', () => {
  const packed = (bytes: Uint8Array) => parseGlbMap(bytes, { ...opts, packed: true });

  it('is a built-in map in the list, unlike the same file as an import', async () => {
    const chair = floor((j) => add(j, { name: 'PROP_Seat', mesh: 0, scale: [0.05, 1, 0.05] }));
    const { map } = await packed(chair);
    expect(map.def.packed).toBe(true);
    expect(summarise(map.def).imported).toBe(false);
    const upload = await parseGlbMap(chair, opts);
    expect(upload.map.def.packed).toBeUndefined();
    expect(summarise(upload.map.def)).toMatchObject({ imported: true, style: 'natural' });
  });

  it("is refused when it needs any of the game's own props", async () => {
    await expect(packed(floor())).rejects.toThrow(/has none/);
    await expect(packed(floor((j) => add(j, { name: 'PROP_Crate' })))).rejects.toThrow(/"crate"/);
  });
});

describe('hostile and broken files', () => {
  it('explains what is wrong', async () => {
    await refused(new Uint8Array(0), /not a GLB/);
    await refused(Buffer.from('{"asset":{"version":"2.0"}}   '), /\.gltf/);
    await refused(floor().subarray(0, 300), /damaged/);
    await refused(floor((j) => { j.buffers.push({ uri: 'https://example.com/a.bin', byteLength: 4 }); }), /self-contained/);
    await refused(floor((j) => { j.images = [{ uri: 'https://example.com/a.png' }]; }), /self-contained/);
    await refused(floor((j) => { j.images = [{ uri: 'data:image/svg+xml;base64,AAAA' }]; }), /self-contained/);
    await refused(floor((j) => { j.extensionsRequired = ['EVIL_thing']; }), /EVIL_thing/);
    await refused(floor((j) => { j.nodes[0].scale = [100, 100, 100]; }), /centimetres/);
    await refused(floor((j) => { j.nodes[0].scale = [0.01, 0.01, 0.01]; }), /one metre/);
    await refused(floor((j) => { j.scenes = []; }), /no scene/);
    await refused(floor((j) => { delete j.nodes[0].mesh; }), /nothing solid/);
  });

  it('refuses impossible structure without hanging or allocating much', async () => {
    await refused(floor((j) => { j.nodes[0].children = [0]; }), /damaged/);
    await refused(floor((j) => { j.nodes = Array.from({ length: 40 }, (_, i) => ({ children: i < 39 ? [i + 1, i + 1] : [] })); }), /damaged/);
    await refused(floor((j) => { j.nodes = Array.from({ length: 5000 }, (_, i) => ({ children: i < 4999 ? [i + 1] : [] })); }), /nested/);
    await refused(floor((j) => { j.nodes = Array.from({ length: GLB_LIMITS.nodes + 1 }, () => ({})); }), /objects/);
    await refused(floor((j) => { j.accessors[0].count = 7; }), /damaged/);
    await refused(floor((j) => { j.accessors[0].count = 1e15; }), /damaged/);
    await refused(floor((j) => { j.accessors.push({ componentType: 5126, type: 'MAT4', count: 4e9 }); }), /too much geometry/);
    await refused(floor((j) => { j.accessors[0].type = 'constructor'; }), /damaged/);
    await refused(floor((j) => { j.nodes[0].mesh = 5; }), /damaged/);
    await refused(floor((j) => { j.nodes[0].translation = [0, null, 0]; }), /damaged/);
    await refused(floor((j) => { j.nodes[0].scale = [1e200, 1e200, 1e200]; }), /m across|impossible|nothing solid/);
    await refused(floor((j) => { for (let i = 0; i < 6; i++) j.accessors[0].count = 6; j.meshes[0].primitives = Array.from({ length: 60 }, () => j.meshes[0].primitives[0]); for (let i = 0; i < 19000; i++) add(j, { mesh: 0 }); }), /COL_/);
  });

  it('never fails with anything but a message for the player', async () => {
    // Damage the description in many small ways.
    const base = JSON.parse(Buffer.from(realistic.subarray(20, 20 + new DataView(realistic.buffer, realistic.byteOffset).getUint32(12, true))).toString());
    const start = 28 + new DataView(realistic.buffer, realistic.byteOffset).getUint32(12, true);
    const bin = realistic.subarray(start);
    let seed = 1;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const junk = [null, -1, 1e9, 'x', [], {}, 0.5, true, [null]];
    for (let i = 0; i < 250; i++) {
      const json = structuredClone(base);
      let at = json;
      for (let d = 0; d < 8; d++) {
        const keys = Object.keys(at);
        const key = keys[pick(keys.length)];
        if (key === undefined) break;
        if (d > 0 && (typeof at[key] !== 'object' || pick(4) === 0)) {
          at[key] = junk[pick(junk.length)];
          break;
        }
        at = at[key];
        if (!at || typeof at !== 'object') break;
      }
      await parseGlbMap(glb(json, bin), { ...opts, checkAll: i % 2 === 0 }).catch((e) => {
        if (!(e instanceof MapImportError)) throw e;
      });
    }
  }, 60_000);
});

describe('map store', () => {
  let dir: string;
  const log: Logger = { info: () => {}, warn: () => {}, error: () => {} };
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'propergander-maps-')); });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('saves, lists, reloads and deletes', async () => {
    await writeFile(join(dir, 'm_00000000000000aa.glb.tmp'), 'left over');
    await writeFile(join(dir, 'm_00000000000000ab.glb'), 'no json');
    await writeFile(join(dir, 'other.txt'), 'not ours');
    const store = await createMapStore({ dir, log });
    expect((await readdir(dir))).toEqual(['other.txt']);

    const [a, b] = await Promise.all([store.importGlb(realistic, ' My  Map ', 'd_1'), store.importGlb(stylised, 'Hills', 'g_2')]);
    expect(a.summary).toMatchObject({ name: 'My Map', imported: true, ownerId: 'd_1', propCount: 49 });
    expect(store.list().map((m) => m.name)).toEqual([...BUILTIN_MAPS.map((m) => m.name), 'Hills', 'My Map']);
    expect(existsSync(store.glbPath(a.summary.id)!)).toBe(true);

    const again = await createMapStore({ dir, log });
    expect(again.has(b.summary.id)).toBe(true);
    const [x, y] = await Promise.all([again.get(b.summary.id), again.get(b.summary.id)]);
    expect(x).toBe(y);
    // The browser reads the same file by itself and must agree exactly.
    const own = await parseGlbMap(stylised, { id: b.summary.id, name: 'Hills', glbUrl: x!.def.glbUrl! });
    expect(x).toEqual(own.map);

    expect(await again.remove(a.summary.id, 'g_2')).toBe(false);
    expect(await again.remove(a.summary.id, 'd_1')).toBe(true);
    expect(await again.get(a.summary.id)).toBeNull();
    expect((await readdir(dir)).sort()).toEqual([`${b.summary.id}.glb`, `${b.summary.id}.json`, 'other.txt'].sort());
  }, 60_000);

  it('refuses bad files and strange ids, and leaves nothing behind', async () => {
    const store = await createMapStore({ dir, log });
    const before = await readdir(dir);
    await expect(store.importGlb(Buffer.from('not a map, just some text here'), 'Bad', 'g_1')).rejects.toThrow(MapImportError);
    await expect(store.importGlb(stylised, ' \n ', 'g_1')).rejects.toThrow(/name/);
    expect(await readdir(dir)).toEqual(before);
    for (const id of ['../other.txt', '..', '__proto__', '', BUILTIN_MAPS[0]!.id]) expect(store.glbPath(id)).toBeNull();
    expect(await store.get('../other')).toBeNull();
    expect(await store.remove(BUILTIN_MAPS[0]!.id, 'g_1')).toBe(false);
  }, 60_000);

  it('stops too many uploads waiting at once', async () => {
    const store = await createMapStore({ dir, log });
    const bad = Buffer.from('not a map, just some text here');
    const all = await Promise.allSettled(Array.from({ length: STORE_LIMITS.waiting + 3 }, () => store.importGlb(bad, 'Bad', 'g_1')));
    expect(all.filter((r) => r.status === 'rejected' && /already/.test(r.reason.message))).toHaveLength(2);
  }, 60_000);
});
