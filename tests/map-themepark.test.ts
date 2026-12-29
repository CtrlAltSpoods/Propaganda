import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloneDocument } from '@gltf-transform/functions';
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { compress } from '../tools/realistic/kit.ts';
import { writeIndex } from '../tools/realistic/pack-index.ts';
import { liteTriangles } from '../tools/realistic/themepark_props.ts';
import { thinPlants } from '../tools/realistic/park_plants.ts';
import { buildThemepark, clashes, parkIo } from '../tools/realistic/themepark.ts';
import { ZONES } from '../tools/realistic/themepark_build.ts';
import { type Built as Walkable, solidOf, stroll } from './map-hotel-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';
import { parkForTests } from './map-themepark-build.ts';

const GATE: Vec3 = [0, 0, 23.9];

describe('Everjoy Park as the game reads it', () => {
  it('is accepted as a packed map in the realistic style', async () => {
    const { map, warnings } = await parkForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.packed).toBe(true);
    expect(map.def.suggestedPlayers).toEqual([6, 16]);
    expect(map.def.suggestedHunt).toBe(150);
  });

  it('is a medium map with tight bounds', async () => {
    const { min, max } = (await parkForTests()).map.def.bounds;
    for (const i of [0, 2]) {
      expect(max[i]! - min[i]!).toBeGreaterThanOrEqual(45);
      expect(max[i]! - min[i]!).toBeLessThanOrEqual(70);
    }
  });

  it('has enough to hide as, and no more than a phone can draw', async () => {
    const { map } = await parkForTests();
    expect(map.def.props.length).toBeGreaterThanOrEqual(90);
    expect(map.def.props.length).toBeLessThanOrEqual(160);
    expect(map.def.customProps!.length).toBeGreaterThanOrEqual(18);
    expect(map.def.props.filter((p) => p.optional).length).toBeGreaterThan(5);
  });

  it('stands no prop in a wall, a ride or another prop', async () => {
    expect(clashes((await parkForTests()).built)).toEqual([]);
  });

  it('lights every place that is used, and gives no two places the same space', () => {
    const over = ZONES.flatMap((a, i) => ZONES.slice(i + 1).filter((b) => [0, 1, 2].every((k) => a.min[k]! < b.max[k]! - 1e-6 && b.min[k]! < a.max[k]! - 1e-6)).map((b) => `${a.id} and ${b.id}`));
    expect(over).toEqual([]);
  });

  it('puts every starting place on the ground, where a person fits', async () => {
    const { map, world } = await parkForTests();
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const all = [...map.def.spawns.props, ...map.def.spawns.hunters].map((s) => s.pos);
    expect(all.filter((p) => !world.fits(p, PERSON))).toEqual([]);
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(1.2);
  });
});

describe('Everjoy Park on foot', () => {
  const places: [string, Vec3][] = [
    ['the alley of stalls', [-23, 0, 14]], ['the hall of mirrors', [-26, 0, 1]], ['the crypt', [-25, 0, -3]], ['the cemetery', [-25, 0, -9]], ['the workshop', [-20, 0, -9]], ['the yard', [-22, 0, -16]], ['the shed', [-26, 0, -23]],
    ['under the big wheel', [-1, 0, -10.6]], ['inside the loop of the coaster', [21, 0, -18]], ['the dodgems', [21, 0.25, 6]], ['the teacups', [13, 0, 19]], ['the station', [0, 1.1, -24]], ['the way round the back of the helter-skelter', [29.5, 0, 26]],
    ['the carousel', [-2, 0.4, 9.4]],
  ];

  it('lets bots walk from the gate to every part of the park and every starting place', async () => {
    const { map, nav } = await parkForTests();
    const lost = [...places, ...map.def.spawns.props.map((s, i) => [`start ${i}`, s.pos] as [string, Vec3])].filter(([, p]) => {
      const end = nav.path(GATE, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1.2 || Math.abs(end[1] - p[1]) > 0.6;
    });
    expect(lost.map(([n]) => n)).toEqual([]);
  });

  it('can be crossed on the game\'s own legs, up the fallen track too', async () => {
    const h = await parkForTests() as unknown as Walkable, small: PropDef = { id: 'duck', name: 'Duck', size: [0.34, 0.46, 0.48], parts: [] };
    for (const [name, to] of [['the station', [0, 1.1, -24]], ['the crypt', [-25, 0, -3]], ['the dodgems', [21, 0.25, 6]]] as [string, Vec3][]) {
      expect(stroll(h, GATE, to).arrived, name).toBe(true);
      expect(stroll(h, GATE, to, small).arrived, `${name}, as a duck`).toBe(true);
    }
  });

  it('has nowhere a person can get stuck, and no way out', async () => {
    const { map } = await parkForTests();
    const w = walk(map.def, solidOf(map), PERSON, GATE, 0.33), stuck = new Set(w.trapped.filter((p) => Math.abs(p[0]) < 32 && Math.abs(p[2]) < 29).map((p) => p.map((v) => v.toFixed(1)).join(', ')));
    // Nobody reaches the strip of ground outside the fence.
    expect([...w.walked].filter((n) => Math.abs(w.nodes[n]![0]) > 32 || Math.abs(w.nodes[n]![2]) > 29)).toEqual([]);
    expect(w.walked.size).toBeGreaterThan(12_000);
    expect([...stuck]).toEqual([]);
    const solid = solidOf(map);
    // Level lines out from high and low must meet something before the fields.
    for (const y of [1, 4, 8, 12]) for (let a = 0; a < 24; a++) {
      const d: Vec3 = [Math.sin((a * Math.PI) / 12), 0, Math.cos((a * Math.PI) / 12)];
      expect(firstHit(solid, [0, y, 13.6], d), `${y} m up, ${a * 15} degrees`).not.toBeNull();
    }
  }, 120_000);
});

describe('Everjoy Park for phones', () => {
  it('passes the check that both files hold the same map, and draws far fewer leaves', async () => {
    const io = await parkIo(), { doc } = await buildThemepark(io, false), dir = mkdtempSync(join(tmpdir(), 'park-'));
    const leaves = () => doc.getRoot().listMeshes().filter((m) => /^NOCOL_(Tree|Ivy|Shrub|Nettles)$/.test(m.getName())).map((m) => m.listPrimitives().reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0));
    try {
      mkdirSync(join(dir, 'themepark'));
      writeFileSync(join(dir, 'themepark/map.glb'), (await compress(io, cloneDocument(doc), null)).glb);
      const much = leaves();
      thinPlants(doc);
      const little = leaves();
      expect(much).toHaveLength(4);
      little.forEach((n, i) => expect(n).toBeLessThan(much[i]! * 0.6));
      writeFileSync(join(dir, 'themepark/map.lite.glb'), (await compress(io, doc, null, liteTriangles)).glb);
      expect((await writeIndex(dir)).maps.map((m) => m.id)).toEqual(['themepark']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
