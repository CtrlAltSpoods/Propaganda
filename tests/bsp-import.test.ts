import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileProblem } from '../client/ui/format.ts';
import type { Logger } from '../server/contracts.ts';
import { buildNav } from '../server/game/bots.ts';
import { readEntities } from '../server/maps/bsp-file.ts';
import { BSP_SCALE, convertBsp, standInFor } from '../server/maps/bsp.ts';
import { createMapStore } from '../server/maps/store.ts';
import { listAssets } from '../shared/maps/glb-assets.ts';
import { checkGltf, readContainer } from '../shared/maps/glb-file.ts';
import { MapImportError, parseGlbMap } from '../shared/maps/glb.ts';
import { activeProps } from '../shared/maps/index.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { getProp, PROPS } from '../shared/props/catalog.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap } from '../shared/types.ts';
import { BspWriter, hall } from '../tools/sample-bsp.ts';

const opts = { id: 'm_test', name: 'Hall', glbUrl: '/x.glb', checkAll: true };
const S = BSP_SCALE;
type Json = any;

async function load(bsp: Uint8Array) {
  const { glb, warnings } = convertBsp(bsp);
  const parsed = await parseGlbMap(glb, opts);
  return { glb, map: parsed.map, warnings: [...warnings, ...parsed.warnings], json: readContainer(glb).json as Json };
}

/** Triangles lying wholly in the plane `axis = value` (Source units), as [points, normal]. */
function inPlane(map: LoadedMap, axis: 0 | 1 | 2, value: number): { p: number[]; n: number[] }[] {
  const t = map.triangles!, out = [];
  for (let i = 0; i < t.length; i += 9) {
    const p = Array.from(t.subarray(i, i + 9));
    if (![0, 3, 6].every((k) => Math.abs(p[k + axis]! - value * S) < 1e-3)) continue;
    const u = [p[3]! - p[0]!, p[4]! - p[1]!, p[5]! - p[2]!], v = [p[6]! - p[0]!, p[7]! - p[1]!, p[8]! - p[2]!];
    out.push({ p, n: [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!] });
  }
  return out;
}

const refused = (bytes: Uint8Array, message: RegExp) => {
  let error: unknown = null;
  try { convertBsp(bytes); } catch (e) { error = e; }
  expect(error).toBeInstanceOf(MapImportError);
  expect((error as Error).message).toMatch(message);
};

describe('BSP conversion', () => {
  it('makes a playable map of the sample', async () => {
    const { map, warnings, json } = await load(hall());
    const d = map.def;
    // 1024 x 768 units, and the sky room far to one side is gone.
    expect(d.bounds.max[0] - d.bounds.min[0]).toBeCloseTo(1024 * S + 2, 1);
    expect(d.bounds.max[2] - d.bounds.min[2]).toBeCloseTo(768 * S + 2, 1);
    expect(warnings.join('\n')).toMatch(/skybox scenery was left out/);
    expect(d.glbUrl).toBe('/x.glb');
    expect(d.look.style).toBe('natural');
    expect(d.look.sunDir[1]).toBeGreaterThan(0.8);

    // Team spawns, standing on the floor and facing as in the file.
    expect(d.spawns.props).toHaveLength(8);
    expect(d.spawns.hunters).toHaveLength(4);
    for (const s of [...d.spawns.props, ...d.spawns.hunters]) expect(s.pos[1]).toBeCloseTo(0, 5);
    expect(d.spawns.props[0]!.pos[0]).toBeCloseTo(-400 * S, 4);
    // Source yaw 0 looks along +X, yaw 180 along -X.
    expect(Math.sin(d.spawns.props[0]!.yaw)).toBeCloseTo(-1, 4);
    expect(Math.sin(d.spawns.hunters[0]!.yaw)).toBeCloseTo(1, 4);

    // Model props become the game's own furniture, on the floor under them.
    const count = (id: string) => d.props.filter((p) => p.prop === id).length;
    expect(count('chair')).toBe(3);
    expect(count('trash_can')).toBe(3);
    expect(count('sofa')).toBe(1);
    expect(count('potted_plant')).toBe(1);
    expect(count('floor_lamp')).toBe(0);
    for (const p of d.props) {
      expect(getProp(d, p.prop), p.prop).not.toBeNull();
      expect(p.pos[1]).toBeGreaterThanOrEqual(-1e-6);
      expect(p.pos[1]).toBeLessThan(1.1);
    }
    expect(warnings.join('\n')).toMatch(/furniture stands in for 29 of the map's 32 model props/);
    const drum = json.nodes.find((n: Json) => n.name === 'PROP_oil_drum.001');
    expect(drum.extras.bsp).toEqual({ class: 'prop_physics_multiplayer', model: 'models/props_c17/oildrum001.mdl' });
    expect(drum.mesh).toBeUndefined();

    // Physics brushes are props with their own shape; three copies are one kind.
    expect(d.customProps).toHaveLength(1);
    expect(d.customProps![0]).toMatchObject({ name: 'Woodcrate', size: [0.972, 0.972, 0.972] });
    expect(count(d.customProps![0]!.id)).toBe(3);
    expect(d.props.length).toBe(32);
  });

  it('builds collision that faces the right way', async () => {
    const { map, warnings } = await load(hall());
    // Floor up, ceiling down, walls inwards.
    // Only the floor itself: boxes standing on it have undersides at the same height.
    const floor = inPlane(map, 1, 0).filter((t) => Math.abs(t.n[1]!) > 100);
    expect(floor).toHaveLength(2);
    for (const t of floor) expect(t.n[1]).toBeGreaterThan(0);
    // The ceiling covers the west half; the sky over the east half is open. The invisible wall's top is here too.
    const ceiling = inPlane(map, 1, 192).filter((t) => Math.abs(t.n[1]!) > 100);
    expect(ceiling.map((t) => Math.sign(t.n[1]!))).toEqual([-1, -1]);
    // The west wall faces in (+X); the outer side of the invisible wall, in the same plane, faces out.
    expect(inPlane(map, 0, -512).map((t) => Math.sign(t.n[0]!)).sort()).toEqual([-1, -1, 1, 1]);
    expect(inPlane(map, 0, 512).map((t) => Math.sign(t.n[0]!))).toEqual([-1, -1]);
    // Source +Y is the game's -Z, so the wall at Y = 384 faces +Z. Only the big wall: the invisible wall ends here too.
    expect(inPlane(map, 2, -384).filter((t) => Math.abs(t.n[2]!) > 20).map((t) => Math.sign(t.n[2]!))).toEqual([1, 1]);
    // The counter's sides face out, and its hidden underside is not there.
    expect(inPlane(map, 1, 40).every((t) => t.n[1]! > 0)).toBe(true);
    expect(inPlane(map, 2, -150).map((t) => Math.sign(t.n[2]!))).toEqual([1, 1]);

    // The invisible wall is solid; the sky above the east half is not.
    expect(inPlane(map, 0, -480).map((t) => Math.sign(t.n[0]!))).toEqual([1, 1]);
    // A brush entity is solid where it stands; water, a curtain and the door are not.
    expect(inPlane(map, 0, 300)).toHaveLength(2);
    expect(inPlane(map, 1, 4)).toHaveLength(0);
    expect(inPlane(map, 0, 200)).toHaveLength(0);
    expect(inPlane(map, 0, 132)).toHaveLength(0);
    expect(warnings.join('\n')).toMatch(/1 sliding or swinging door was left out/);
    // Glass is solid.
    expect(inPlane(map, 0, 4)).toHaveLength(2);

    // The displacement rises to its full height in the middle.
    let top = 0;
    const t = map.triangles!;
    for (let i = 0; i < t.length; i += 3) if (t[i]! < -200 * S && t[i]! > -400 * S) top = Math.max(top, t[i + 1]!);
    expect(top).toBeCloseTo(24 * S, 4);
  });

  it('puts the baked lighting in one picture, with each face reading its own part', async () => {
    const { glb, json } = await load(hall());
    expect(json.images).toHaveLength(1);
    expect(json.materials[0].extensions.KHR_materials_unlit).toEqual({});
    const { bin } = readContainer(glb);
    const data = (accessor: number) => {
      const a = json.accessors[accessor], v = json.bufferViews[a.bufferView];
      return new Float32Array(bin.slice(v.byteOffset, v.byteOffset + v.byteLength).buffer);
    };
    // Read the PNG back.
    const view = json.bufferViews[json.images[0].bufferView];
    const file = Buffer.from(bin.subarray(view.byteOffset, view.byteOffset + view.byteLength));
    const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
    const length = file.readUInt32BE(33);
    const raw = inflateSync(file.subarray(41, 41 + length));
    expect(raw.length).toBe(height * (width * 3 + 1));
    const pixel = (u: number, v: number) => raw[Math.floor(v * height) * (width * 3 + 1) + 1 + Math.floor(u * width) * 3]!;

    // The floor is the fifth face: dim at its (-512, -384) corner, bright at the opposite one.
    const world = json.meshes[json.nodes.find((n: Json) => n.name === 'world').mesh].primitives[0];
    const pos = data(world.attributes.POSITION), uv = data(world.attributes.TEXCOORD_0), colour = data(world.attributes.COLOR_0);
    const encode = (level: number) => {
      const x = (level * 2) / 255 / 4;
      return Math.round((1.055 * x ** (1 / 2.4) - 0.055) * 255);
    };
    const seen = new Map<string, number>();
    for (let i = 16; i < 20; i++) seen.set(`${Math.round(pos[i * 3]! / S)},${Math.round(-pos[i * 3 + 2]! / S)}`, pixel(uv[i * 2]!, uv[i * 2 + 1]!));
    expect(seen.get('-512,-384')).toBe(encode(70));
    expect(seen.get('512,384')).toBe(encode(70 + Math.round((100 * 112) / 113)));
    expect(seen.get('512,-384')).toBe(encode(70 + Math.round((100 * 64) / 113)));
    // The colour is the texture's average, raised to undo the picture's range.
    expect(Array.from(colour.subarray(48, 51), (v) => Math.round(v * 100))).toEqual([128, 124, 116]);
    for (const v of uv) expect(v >= 0 && v <= 1).toBe(true);

    // Without baked lighting the map is lit by the game instead.
    const plain = await load(hall({ lit: false }));
    expect(plain.json.images).toBeUndefined();
    expect(plain.json.materials[0].extensions).toBeUndefined();
    expect(plain.map.def.props).toHaveLength(32);
  });

  it('gives the prop editor one entry for each thing', async () => {
    const { glb } = await load(hall());
    const container = readContainer(glb);
    checkGltf(container);
    const assets = listAssets(container.json);
    const named = (name: string) => assets.filter((a) => a.name === name);
    expect(named('func brush')).toHaveLength(1);
    expect(named('func brush')[0]!.marked).toBe(false);
    expect(named('Woodcrate')).toHaveLength(1);
    expect(named('Woodcrate')[0]).toMatchObject({ marked: true, nodes: { length: 3 } });
    const chair = assets.find((a) => a.catalogue === 'chair')!;
    expect(chair).toMatchObject({ marked: true, source: 'furniturechair001a' });
    expect(chair.nodes).toHaveLength(3);
    // Names are unique, so a choice can be read back by a person.
    const names = container.json.nodes.map((n: Json) => n.name);
    expect(new Set(names).size).toBe(names.length);

    // Ticking the brush entity makes it a prop and takes its collision away.
    const brush = named('func brush')[0]!;
    const { map } = await parseGlbMap(glb, { ...opts, propChoices: { on: brush.nodes, off: chair.nodes } });
    expect(map.def.props).toHaveLength(32 + 1 - 3);
    expect(map.def.customProps!.map((p) => p.name).sort()).toEqual(['Woodcrate', 'func brush']);
    expect(inPlane(map, 0, 300)).toHaveLength(0);
  });

  it('lets bots walk between all spawns, through the doorway', async () => {
    const { map } = await load(hall());
    const world = createCollisionWorld(map, activeProps(map.def, 1));
    const nav = buildNav(world, map);
    const from = map.def.spawns.hunters[0]!.pos;
    const cutOff = map.def.spawns.props.filter((s) => {
      const path = nav.path(from, s.pos);
      const end = path?.[path.length - 1];
      return !end || Math.hypot(end[0] - s.pos[0], end[2] - s.pos[2]) > 1 || Math.abs(end[1] - s.pos[1]) > 0.5;
    });
    expect(cutOff.map((s) => s.pos.join(', '))).toEqual([]);
    world.dispose();
  });

  it('uses any starting place for props when the map has no teams', async () => {
    const w = new BspWriter();
    const tex = w.texture('concrete/floor', [0.3, 0.3, 0.3]);
    w.box([-256, -256, 0], [256, 256, 128], tex, true);
    w.entity({ classname: 'worldspawn' });
    for (let i = 0; i < 5; i++) w.entity({ classname: 'info_player_start', origin: `${i * 40 - 80} 0 4` });
    const { map, warnings } = await load(w.build());
    expect(map.def.spawns.props).toHaveLength(5);
    expect(map.def.spawns.hunters.length).toBeGreaterThan(0);
    expect(warnings.join('\n')).toMatch(/no SPAWN_HUNTER markers/);
    // No model props at all: the importer furnishes the floor itself.
    expect(map.def.props.length).toBeGreaterThan(5);
  });
});

describe('BSP stand-ins', () => {
  it('only names props the game has', () => {
    for (const model of ['a/oildrum001.mdl', 'x/sofa.mdl', 'trashcan_indoor001a', 'models\\PROPS\\Chair.MDL', 'whatever']) {
      expect(PROPS.has(standInFor(model, true)!), model).toBe(true);
    }
    expect(standInFor('models/props_c17/furniturecouch001a.mdl', false)).toBe('sofa');
    expect(standInFor('models/props_junk/trashbin01a.mdl', false)).toBe('trash_can');
    expect(standInFor('models/props_junk/wheebarrow01a.mdl', false)).toBeNull();
    expect(standInFor('models/props_junk/wheelbarrow01a.mdl', false)).toBe('wheelbarrow');
    expect(standInFor('models/props_interiors/tv.mdl', false)).toBe('television');
    // Scenery and broken bits are never furniture.
    expect(standInFor('models/props_c17/fence01a.mdl', true)).not.toBeNull();
    expect(standInFor('models/props_c17/fence01a.mdl', false)).toBeNull();
    expect(standInFor('models/props_junk/wood_crate001a_chunk03.mdl', true)).toBeNull();
    // The same model always gets the same stand-in.
    expect(standInFor('models/x/gizmo.mdl', true)).toBe(standInFor('models/y/gizmo.mdl', true));
  });
});

describe('BSP files that cannot be used', () => {
  it('says what is wrong', () => {
    const good = Buffer.from(hall());
    refused(new Uint8Array(0), /not a Source engine BSP/);
    refused(Buffer.from('IBSP' + 'x'.repeat(2000), 'latin1'), /not a Source engine BSP/);
    refused(good.subarray(0, 500), /damaged or incomplete/);
    refused(good.subarray(0, good.length - 1000), /damaged or incomplete/);
    for (const version of [17, 22, 29]) {
      const b = Buffer.from(good);
      b.writeInt32LE(version, 4);
      refused(b, /version \d+\. Versions 19 to 21 work/);
    }
    // A table marked as LZMA-compressed that is not.
    const packed = Buffer.from(good);
    packed.writeUInt32LE(123456, 8 + 7 * 16 + 12);
    refused(packed, /damaged or incomplete \(compressed data\)/);
    // A table whose size is not a whole number of records.
    const odd = Buffer.from(good);
    odd.writeInt32LE(odd.readInt32LE(8 + 3 * 16 + 4) - 4, 8 + 3 * 16 + 4);
    refused(odd, /damaged or incomplete \(points\)/);
  });

  it('reads Left 4 Dead 2 table order', async () => {
    const b = Buffer.from(hall());
    b.writeInt32LE(21, 4);
    for (let i = 0; i < 64; i++) {
      const at = 8 + i * 16;
      const [offset, length, version] = [b.readInt32LE(at), b.readInt32LE(at + 4), b.readInt32LE(at + 8)];
      b.writeInt32LE(version, at);
      b.writeInt32LE(offset, at + 4);
      b.writeInt32LE(length, at + 8);
    }
    expect((await load(b)).map.def.props).toHaveLength(32);
  });

  it('never fails in any other way, whatever the bytes', async () => {
    const good = Buffer.from(hall());
    const rng = createRng(20261228);
    let converted = 0;
    for (let round = 0; round < 400; round++) {
      const b = Buffer.from(good);
      const changes = 1 + Math.floor(rng() * 6);
      for (let i = 0; i < changes; i++) {
        // Half in the header and tables of numbers, half anywhere.
        const at = Math.floor(rng() * (rng() < 0.5 ? 1036 : b.length));
        b[at] = rng() < 0.3 ? 255 : Math.floor(rng() * 256);
      }
      let glb: Uint8Array;
      try {
        glb = convertBsp(b).glb;
      } catch (e) {
        expect(e, `round ${round}: ${String(e)}`).toBeInstanceOf(MapImportError);
        continue;
      }
      converted++;
      // Whatever came out must still pass every check a GLB upload gets.
      await parseGlbMap(glb, opts).catch((e) => expect(e, `round ${round}: ${String((e as Error).stack)}`).toBeInstanceOf(MapImportError));
    }
    expect(converted).toBeGreaterThan(50);
  }, 120_000);

  it('reads entity text without trusting it', () => {
    const text = (s: string) => readEntities(Buffer.from(s, 'latin1'));
    expect(text('{\n"classname" "a"\n"origin" "1 2 3"\n}\n{"classname" "b"}\0')).toEqual([{ classname: 'a', origin: '1 2 3' }, { classname: 'b' }]);
    expect(text('{"ClassName" "a" "classname" "b" "__proto__" "x"}')[0]!.classname).toBe('a');
    expect(text('{"classname" "a"')).toEqual([]);
    expect(text('"stray" "pair" } { "k" } garbage {"a" "b"}')).toEqual([{ a: 'b' }]);
    expect(Object.getPrototypeOf(text('{"a" "b"}')[0])).toBeNull();
  });
});

describe('BSP uploads', () => {
  it('are accepted by the import screen', () => {
    expect(fileProblem('ph_office.bsp', 1000)).toBeNull();
    expect(fileProblem('PH_OFFICE.BSP', 1000)).toBeNull();
    expect(fileProblem('map.vmf', 1000)).toMatch(/\.bsp/);
  });

  const log: Logger = { info() {}, warn() {}, error() {} };
  let dir = '';
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'bsp-store-')); });
  afterAll(async () => { await rm(dir, { recursive: true, force: true }); });

  it('are stored as a GLB, and the prop editor works on that', async () => {
    const store = await createMapStore({ dir, log });
    const bsp = hall();
    const { summary, warnings } = await store.importGlb(bsp, 'Hall', 'g_owner');
    expect(summary).toMatchObject({ name: 'Hall', imported: true, propCount: 32, ownerId: 'g_owner' });
    expect(warnings.join('\n')).toMatch(/furniture stands in/);
    const file = await readFile(store.glbPath(summary.id)!);
    expect(file.toString('latin1', 0, 4)).toBe('glTF');
    expect(file.length).not.toBe(bsp.length);
    expect(store.list().find((m) => m.id === summary.id)).toEqual(summary);

    // The same file gives the same map when read again, as a restart does.
    const first = await store.get(summary.id);
    const again = await createMapStore({ dir, log });
    const second = await again.get(summary.id);
    expect(second!.def).toEqual(first!.def);
    expect(second!.triangles).toEqual(first!.triangles);

    const container = readContainer(file);
    checkGltf(container);
    const brush = listAssets(container.json).find((a) => a.name === 'func brush')!;
    const changed = await again.setPropChoices(summary.id, { on: brush.nodes, off: [] }, 'g_owner');
    expect(changed!.summary.propCount).toBe(33);
    expect(inPlane((await again.get(summary.id))!, 0, 300)).toHaveLength(0);

    await expect(store.importGlb(Buffer.from(bsp).subarray(0, 600), 'Bad', 'g_owner')).rejects.toThrow(/damaged or incomplete/);
  }, 60_000);
});
