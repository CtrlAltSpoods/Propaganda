import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assetFacts, assetFit, choicesFrom, tickedAtFirst } from '../client/ui/format.ts';
import type { Logger } from '../server/contracts.ts';
import { createMapStore } from '../server/maps/store.ts';
import { applyPropChoices, choicesKey, listAssets, MAX_CHOICES, readChoices } from '../shared/maps/glb-assets.ts';
import { checkGltf, type Json, readContainer } from '../shared/maps/glb-file.ts';
import { MapImportError, parseGlbMap } from '../shared/maps/glb.ts';
import type { MapAsset, PropChoices } from '../shared/types.ts';
import { hills, workshop } from '../tools/sample-map.ts';

const opts = { id: 'm_test', name: 'Test', glbUrl: '/x.glb' };
let realistic: Uint8Array, stylised: Uint8Array;
beforeAll(async () => {
  realistic = await workshop().write();
  stylised = await hills().write();
});

function assetsOf(bytes: Uint8Array): MapAsset[] {
  const gltf = readContainer(bytes);
  checkGltf(gltf);
  return listAssets(gltf.json);
}
const named = (list: MapAsset[], name: string) => list.find((a) => a.name === name)!;
const read = (bytes: Uint8Array, propChoices: PropChoices) => parseGlbMap(bytes, { ...opts, propChoices });

/** A description with one mesh for each of `meshes` (its point count), as checkGltf leaves it. */
function scene(meshes: number[], nodes: Json[], roots: number[]): Json {
  return {
    scene: 0, scenes: [{ nodes: roots }], nodes: nodes.map((n) => ({ children: [], ...n })),
    meshes: meshes.map((_, i) => ({ primitives: [{ attributes: { POSITION: i } }] })),
    accessors: meshes.map((count) => ({ count, min: [0, 0, 0], max: [1, 1, 1] })),
  };
}
const brief = (json: Json) => listAssets(json).map((a) => [a.name, a.nodes, a.marked]);

describe('listing assets', () => {
  it('puts copies together and marks what the file calls a prop', () => {
    expect(assetsOf(stylised).map((a) => [a.name, a.nodes.length, a.marked])).toEqual([['Ground', 1, false], ['Tree', 34, false], ['House', 3, false]]);
    const list = assetsOf(realistic);
    expect(list.filter((a) => a.marked).map((a) => a.name).sort()).toEqual(['Armchair', 'Crate', 'Drum', 'Shelf', 'Stool', 'gramophone']);
    expect(named(list, 'gramophone').catalogue).toBe('gramophone');
    // Not collision, spawns or lamps.
    expect(list.filter((a) => !a.marked).map((a) => a.name)).toEqual(['Building', 'Rail']);
  });

  it('joins the pieces of one object but not separate objects in a folder', () => {
    expect(brief(scene([10, 20, 30], [
      { name: 'Chair', children: [1, 2] }, { name: 'Chair_seat', mesh: 0 }, { name: 'Chair_legs', mesh: 1 },
      { name: 'Furniture', children: [4, 5] }, { name: 'Lamp', mesh: 2 }, { name: 'Table', mesh: 0 },
    ], [0, 3]))).toEqual([['Chair', [0], false], ['Lamp', [4], false], ['Table', [5], false]]);
    expect(brief(scene([10], [
      { name: 'Barrel', children: [1, 2] }, { name: 'Barrel.001', mesh: 0 }, { name: 'Barrel.002', mesh: 0 },
    ], [0]))).toEqual([['Barrel', [1, 2], false]]);
    expect(brief(scene([10, 11], [{ name: 'Vase_3', children: [1] }, { name: 'Object_7', mesh: 0 }, { name: 'Object_8', mesh: 1 }], [0, 2])))
      .toEqual([['Vase', [0], false], ['Object', [2], false]]);
  });

  it('recognises copies that do not share a mesh, by name and shape', () => {
    const json = scene([10, 10, 10], [{ name: 'Box.001', mesh: 0 }, { name: 'Box.002', mesh: 1 }, { name: 'Box.003', mesh: 2 }], [0, 1, 2]);
    json.accessors[2].max = [3, 1, 1];
    expect(brief(json)).toEqual([['Box', [0, 1], false], ['Box', [2], false]]);
  });

  it('leaves out what cannot become a prop', () => {
    expect(brief(scene([10], [
      { name: 'Person', mesh: 0, skin: 0 }, { name: 'Grass', mesh: 0, extensions: { EXT_mesh_gpu_instancing: {} } },
      { name: 'COL_Wall', mesh: 0 }, { name: 'SPAWN_PROP', mesh: 0 },
    ], [0, 1, 2, 3]))).toEqual([]);
  });

  it('tells stand-ins apart by the model they replace', () => {
    const stand = (model: string) => ({ name: 'PROP_barrel', extras: { bsp: { model } } });
    const list = listAssets(scene([], [stand('models/props/oil_drum.mdl'), stand('models/props/keg.mdl'), stand('models/props/keg.mdl')], [0, 1, 2]));
    expect(list.map((a) => [a.catalogue, a.source, a.nodes])).toEqual([['barrel', 'oil drum', [0]], ['barrel', 'keg', [1, 2]]]);
  });
});

describe('reading a map with choices', () => {
  it('makes scenery into props and takes it out of the collision', async () => {
    const plain = (await parseGlbMap(stylised, opts)).map;
    const tree = named(assetsOf(stylised), 'Tree');
    const { map } = await read(stylised, { on: [tree.id], off: [] });
    expect(map.def.customProps!.map((p) => [p.id, p.name])).toEqual([['glb_tree', 'Tree']]);
    expect(map.def.props).toHaveLength(34);
    expect(new Set(map.def.props.map((p) => p.prop))).toEqual(new Set(['glb_tree']));
    expect(map.triangles!.length).toBeLessThan(plain.triangles!.length);
    expect(map.def.propChoices).toEqual({ on: [tree.id], off: [] });
  });

  it('makes a prop into scenery that is still solid, even beside COL_ meshes', async () => {
    const plain = (await parseGlbMap(realistic, opts)).map;
    const crate = named(assetsOf(realistic), 'Crate');
    const { map } = await read(realistic, { on: [], off: [crate.id] });
    expect(map.def.customProps!.map((p) => p.id)).not.toContain('glb_crate');
    expect(map.def.props).toHaveLength(plain.def.props.length - crate.nodes.length);
    expect(map.triangles!.length).toBeGreaterThan(plain.triangles!.length);
  });

  it('does not let the collision inside a former prop replace the floor', () => {
    const json = scene([10, 10, 10], [{ name: 'Floor', mesh: 0 }, { name: 'PROP_Box', mesh: 1, children: [2] }, { name: 'COL_Box', mesh: 2 }], [0, 1]);
    applyPropChoices(json, { on: [], off: [1] });
    expect(json.nodes[1]).toEqual({ name: 'was PROP_Box', mesh: 1, children: [2] });
    expect(json.nodes[2]).toEqual({ name: 'was COL_Box', children: [] });
  });

  it('removes an unticked stand-in, and furnishes a map left with nothing', async () => {
    const list = assetsOf(realistic);
    const one = await read(realistic, { on: [], off: [named(list, 'gramophone').id] });
    expect(one.map.def.props.some((p) => p.prop === 'gramophone')).toBe(false);
    const none = await read(realistic, { on: [], off: list.filter((a) => a.marked).map((a) => a.id) });
    expect(none.map.def.props.length).toBeGreaterThan(20);
    expect(none.map.def.customProps).toBeUndefined();
    expect(none.warnings.join(' ')).toMatch(/None of the map's own assets/);
  });

  it('ignores numbers that mean nothing in this map, and changes nothing without choices', async () => {
    const plain = await parseGlbMap(realistic, opts);
    const crate = named(assetsOf(realistic), 'Crate');
    // Not in the map; already a prop; not the number of a whole asset.
    expect(await read(realistic, { on: [99_999, crate.id], off: [crate.nodes[1]!] })).toEqual(plain);
    expect(await read(realistic, { on: [], off: [] })).toEqual(plain);
  });

  it('explains when nothing is left to stand on', async () => {
    const all = assetsOf(stylised).map((a) => a.id);
    await expect(read(stylised, { on: all, off: [] })).rejects.toThrow(/nothing solid/);
  });
});

describe('checking choices', () => {
  it('takes only two short lists of whole numbers without repeats', () => {
    expect(readChoices({ on: [5, 2], off: [3], more: 1 })).toEqual({ on: [2, 5], off: [3] });
    const bad: unknown[] = [
      null, 'x', [], {}, { on: [1] }, { on: [1], off: 'x' }, { on: [1.5], off: [] }, { on: [-1], off: [] }, { on: ['1'], off: [] },
      { on: [1, 1], off: [] }, { on: [1], off: [1] }, { on: [NaN], off: [] }, { on: Array.from({ length: MAX_CHOICES + 1 }, (_, i) => i), off: [] },
    ];
    for (const v of bad) expect(readChoices(v), JSON.stringify(v)?.slice(0, 40)).toBeNull();
    expect(choicesKey(null)).toBe(choicesKey({ on: [], off: [] }));
    expect(choicesKey({ on: [1], off: [2] })).not.toBe(choicesKey({ on: [1, 2], off: [] }));
  });

  it('the editor sends only what differs from the file', () => {
    const asset = (id: number, marked: boolean): MapAsset => ({ id, name: 'a', nodes: [id], marked });
    const list = [asset(1, true), asset(2, true), asset(3, false), asset(4, false)];
    const saved = { on: [4], off: [1] };
    expect(tickedAtFirst(list, saved)).toEqual([2, 4]);
    expect(choicesFrom(list, new Set([2, 4]))).toEqual(saved);
    expect(choicesFrom(list, new Set([1, 2]))).toEqual({ on: [], off: [] });
  });

  it('describes sizes', () => {
    expect([assetFit([1, 1, 1]), assetFit([6, 1, 1]), assetFit([0.1, 0.1, 0.1]), assetFit([1, 9, 1]), assetFit(null)]).toEqual(['fits', 'odd', 'odd', 'huge', 'odd']);
    expect(assetFacts({ id: 1, name: 'a', nodes: [1, 2], marked: false }, [0.5, 12.3, 1])).toBe('2 copies, 0.5 x 12 x 1.0 m, too big for a prop');
  });
});

describe('the map store', () => {
  let dir: string;
  const log: Logger = { info: () => {}, warn: () => {}, error: () => {} };
  beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'propergander-props-')); });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('saves the uploader\'s choices, and everyone reads the same map', async () => {
    const store = await createMapStore({ dir, log });
    const { summary: { id } } = await store.importGlb(stylised, 'Hills', 'g_1');
    const before = await store.get(id);
    const tree = named(assetsOf(stylised), 'Tree').id;
    expect(store.propChoices(id)).toBeNull();

    expect(await store.setPropChoices(id, { on: [tree], off: [] }, 'g_2')).toBeNull();
    expect(await store.setPropChoices('print_works', { on: [], off: [] }, 'g_1')).toBeNull();
    expect(store.propChoices(id)).toBeNull();

    const out = await store.setPropChoices(id, { on: [tree, 99_999], off: [] }, 'g_1');
    expect(out!.summary).toMatchObject({ id, name: 'Hills', propCount: 34, ownerId: 'g_1' });
    expect(store.list().find((m) => m.id === id)!.propCount).toBe(34);
    expect(store.propChoices(id)).toEqual({ on: [tree], off: [] });
    const after = await store.get(id);
    expect(after!.def.props).toHaveLength(34);
    // A round that began before keeps its own map.
    expect(before!.def.propChoices).toBeUndefined();

    // After a restart, and in a browser.
    const again = await createMapStore({ dir, log });
    expect(await again.get(id)).toEqual(after);
    const own = await parseGlbMap(stylised, { id, name: 'Hills', glbUrl: after!.def.glbUrl!, propChoices: again.propChoices(id) });
    expect(own.map).toEqual(after);

    // A choice that breaks the map changes nothing.
    const all = assetsOf(stylised).map((a) => a.id);
    await expect(again.setPropChoices(id, { on: all, off: [] }, 'g_1')).rejects.toThrow(MapImportError);
    await expect(again.setPropChoices(id, { on: [tree, tree], off: [] }, 'g_1')).rejects.toThrow(MapImportError);
    expect(again.propChoices(id)).toEqual({ on: [tree], off: [] });

    // Taking everything back leaves the map as it was imported.
    await again.setPropChoices(id, { on: [], off: [] }, 'g_1');
    expect(again.propChoices(id)).toBeNull();
    expect(await again.get(id)).toEqual(before);
  }, 60_000);

  it('a read that began before a change does not bring the old props back', async () => {
    const store = await createMapStore({ dir, log });
    const { id } = store.list().at(-1)!;
    const tree = named(assetsOf(stylised), 'Tree').id;
    const [, saved] = await Promise.all([store.get(id), store.setPropChoices(id, { on: [tree], off: [] }, 'g_1')]);
    expect(saved!.summary.propCount).toBe(34);
    expect((await store.get(id))!.def.propChoices).toEqual({ on: [tree], off: [] });
  }, 60_000);

  it('does not trust damaged choices on disk', async () => {
    const first = await createMapStore({ dir, log });
    const { id } = first.list().at(-1)!;
    const file = join(dir, `${id}.json`);
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), propChoices: { on: 'all' } }));
    const store = await createMapStore({ dir, log });
    expect(store.has(id)).toBe(true);
    expect(store.propChoices(id)).toBeNull();
  });
});
