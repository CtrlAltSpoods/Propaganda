import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, type NodeIO } from '@gltf-transform/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readContainer } from '../shared/maps/glb-file.ts';
import { parseGlbMap } from '../shared/maps/glb.ts';
import { HOTEL_ITEMS, liteTriangles } from '../tools/realistic/hotel_props.ts';
import { Builder, compress, createIo } from '../tools/realistic/kit.ts';
import { modelName } from '../tools/realistic/lighten.ts';
import { sceneDifference } from '../tools/realistic/pack-index.ts';

/** A finely made drum with flat ends, leaning by a hair as real scans do. */
async function drum(io: NodeIO, path: string): Promise<void> {
  const doc = new Document(), buffer = doc.createBuffer(), around = 48, up = 24;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= up; j++) {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2, r = 0.3 + 0.08 * Math.sin((j / up) * Math.PI);
      pos.push(Math.cos(a) * r, (j / up) * 0.9, Math.sin(a) * r);
      nor.push(Math.cos(a), 0, Math.sin(a));
      uv.push(i / around, j / up);
      if (i < around && j < up) {
        const k = j * (around + 1) + i;
        idx.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2);
      }
    }
  }
  const acc = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(doc.createMaterial('drum'))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv))).setIndices(acc('SCALAR', new Uint16Array(idx)));
  const lean = 1e-7;
  doc.createScene().addChild(doc.createNode('drum').setMesh(doc.createMesh('drum').addPrimitive(prim)).setRotation([lean, 0, lean * 0.7, 1]));
  await writeFile(path, await io.writeBinary(doc));
}

let dir: string, full: Uint8Array, lite: Uint8Array;
const parse = async (bytes: Uint8Array) => (await parseGlbMap(bytes, { id: 'hall', name: 'Hall', glbUrl: '', packed: true })).map;
/** Triangles of the mesh on the first object whose name starts like this, or on one below it. */
function triangles(bytes: Uint8Array, start: string): number {
  const { json } = readContainer(bytes);
  const count = (i: number): number => {
    const n = json.nodes[i];
    const own = n.mesh === undefined ? 0 : json.meshes[n.mesh].primitives.reduce((t: number, p: { indices: number }) => t + json.accessors[p.indices].count / 3, 0);
    return own + (n.children ?? []).reduce((t: number, c: number) => t + count(c), 0);
  };
  return count(json.nodes.findIndex((n: { name?: string }) => n.name?.startsWith(start)));
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'propergander-lite-'));
  const io = await createIo(), path = join(dir, 'drum.glb');
  await drum(io, path);
  const b = new Builder(io, 'Hall');
  const plaster = b.plain('plaster', [0.8, 0.8, 0.7]);
  b.slab('hall', [-12, -0.2, -12], [12, 0, 12], plaster);
  b.col('hall', [-12, -0.2, -12], [12, 0, 12]);
  for (let i = 0; i < 24; i++) await b.place(path, i % 5 ? 'PROP_Drum' : 'PROP_Drum_OPT', [(i % 6) * 3 - 7.5, 0, Math.floor(i / 6) * 3 - 4.5], i * 0.7311);
  await b.place(path, 'NOCOL_Lamp', [0, 2, 0]);
  await b.place(path, 'Pillar', [10, 0, 10]);
  for (let i = 0; i < 8; i++) b.spawn(i % 2 ? 'HUNTER' : 'PROP', [i - 4, 0, 9], 0);
  await b.finish();
  full = (await compress(io, b.doc, null)).glb;
  lite = (await compress(io, b.doc, null, (name) => (name === 'Drum' ? 400 : 250))).glb;
});
afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }));

describe('the simpler models for phones', () => {
  it('draw fewer triangles, on props and scenery only', () => {
    expect(triangles(full, 'PROP_Drum')).toBe(48 * 24 * 2);
    // Both use one mesh, so the larger budget counts.
    for (const name of ['PROP_Drum', 'NOCOL_Lamp']) {
      expect(triangles(lite, name), name).toBeLessThanOrEqual(420);
      expect(triangles(lite, name), name).toBeGreaterThan(100);
    }
    // Nothing of the finer models is left in the file.
    expect(lite.length).toBeLessThan(full.length * 0.75);
    const { json } = readContainer(lite), used = new Set(json.meshes.flatMap((m: { primitives: { indices: number; attributes: Record<string, number> }[] }) => m.primitives.flatMap((p) => [p.indices, ...Object.values(p.attributes)])));
    expect(json.accessors).toHaveLength(used.size);
    for (const name of ['hall_plaster', 'COL_hall']) expect(triangles(lite, name), name).toBe(triangles(full, name));
  });

  it('give every prop the same box and place, to the last digit, and the same walls', async () => {
    const a = await parse(full), b = await parse(lite);
    expect(a.def.props).toHaveLength(24);
    expect(JSON.stringify(b.def)).toBe(JSON.stringify(a.def));
    expect(b.triangles).toEqual(a.triangles);
    expect(sceneDifference(readContainer(full).json, readContainer(lite).json)).toBeNull();
  });

  it('are asked for by the names in the map', () => {
    expect([modelName('PROP_Oak_Chest_OPT.003'), modelName('NOCOL_Chandelier.012'), modelName('COL_hall'), modelName('lobby_wood'), modelName('SPAWN_PROP.001')]).toEqual(['Oak_Chest', 'Chandelier', null, null, null]);
    for (const item of Object.values(HOTEL_ITEMS)) expect(liteTriangles(item.name), item.name).toBeLessThanOrEqual(7000);
    expect(liteTriangles('Rug_carpet')).toBe(Infinity);
  });
});

describe('the check on the two files', () => {
  const change = (edit: (json: ReturnType<typeof readContainer>['json']) => void) => {
    const json = structuredClone(readContainer(lite).json);
    edit(json);
    return sceneDifference(readContainer(full).json, json);
  };
  const named = (json: { nodes: { name?: string }[] }, start: string) => json.nodes.find((n) => n.name?.startsWith(start)) as Record<string, unknown>;

  it('notices anything else that differs', () => {
    expect(change(() => {})).toBeNull();
    expect(change((j) => { named(j, 'NOCOL_Lamp').translation = [0, 3, 0]; })).toContain('NOCOL_Lamp');
    expect(change((j) => { named(j, 'PROP_Drum').name = 'PROP_Barrel'; })).toContain('PROP_Drum');
    expect(change((j) => { j.scenes[0].extras = { rooms: [] }; })).toContain('scene');
    expect(change((j) => { j.nodes.pop(); })).toContain('objects');
    expect(change((j) => { j.materials[0].name = 'paint'; })).toContain('materials');
    expect(change((j) => { j.materials[0].pbrMetallicRoughness.baseColorFactor = [1, 0, 0, 1]; })).toContain('materials');
    expect(change((j) => { for (const a of j.accessors) if (a.type === 'SCALAR') a.count *= 9; })).toContain('more triangles');
    expect(change((j) => { for (const a of j.accessors) if (a.type === 'SCALAR') a.count = 0; })).toContain('empty');
  });
});
