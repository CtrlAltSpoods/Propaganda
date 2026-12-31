import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloneDocument } from '@gltf-transform/functions';
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { compress, createIo } from '../tools/realistic/kit.ts';
import { sameTriangles, writeIndex } from '../tools/realistic/pack-index.ts';
import { buildWildwest, clashes } from '../tools/realistic/wildwest.ts';
import { EDGE, ZONES } from '../tools/realistic/wildwest_build.ts';
import { thinScrub } from '../tools/realistic/wildwest_land.ts';
import { ITEMS, liteTriangles } from '../tools/realistic/wildwest_props.ts';
import { type Built as Walkable, solidOf, stroll } from './map-hotel-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';
import { townForTests } from './map-wildwest-build.ts';

const STREET: Vec3 = [24.6, 0, 0];

describe('Mercy Junction as the game reads it', () => {
  it('is accepted as a packed map in the realistic style', async () => {
    const { map, warnings } = await townForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.packed).toBe(true);
    expect(map.def.suggestedPlayers).toEqual([6, 16]);
  });

  it('is a medium map with tight bounds', async () => {
    const { min, max } = (await townForTests()).map.def.bounds;
    for (const i of [0, 2]) {
      expect(max[i]! - min[i]!).toBeGreaterThanOrEqual(45);
      expect(max[i]! - min[i]!).toBeLessThanOrEqual(66);
    }
  });

  it('has 120 to 160 props of many kinds, some of them left out of each round, and a phone budget for every scan', async () => {
    const { map } = await townForTests();
    expect(map.def.props.length).toBeGreaterThanOrEqual(120);
    expect(map.def.props.length).toBeLessThanOrEqual(160);
    expect(map.def.customProps!.length).toBeGreaterThanOrEqual(40);
    expect(map.def.props.filter((p) => p.optional).length).toBeGreaterThanOrEqual(12);
    for (const i of Object.values(ITEMS)) if ('asset' in i) expect(liteTriangles(i.name), i.name).toBeLessThan(4000);
  });

  it('stands no prop in a wall or in another prop', async () => {
    // The suitcase lies on the luggage trolley, inside the box round its handles.
    expect(clashes((await townForTests()).built).filter((c) => !/^Luggage_Trolley .* meets Travelled_Suitcase/.test(c))).toEqual([]);
  });

  it('keeps the train clear of the buildings beside the track', async () => {
    const { solids } = (await townForTests()).built.mesher, train = solids.filter((s) => s.zone === 'engine');
    expect(train.length).toBeGreaterThan(3);
    const near = Math.min(...train.map((s) => s.min[2])), wall = Math.max(...solids.filter((s) => s.zone === 'stable').map((s) => s.max[2]));
    // Rods, steps and cylinders stand out further than what a player bumps into.
    expect(near - wall).toBeGreaterThan(0.3);
  });

  it('gives no two rooms the same space, and no more rooms than the renderer has', () => {
    const over = ZONES.flatMap((a, i) => ZONES.slice(i + 1).filter((b) => [0, 1, 2].every((k) => a.min[k]! < b.max[k]! - 1e-6 && b.min[k]! < a.max[k]! - 1e-6)).map((b) => `${a.id} and ${b.id}`));
    expect(over).toEqual([]);
    expect(ZONES.length).toBeLessThanOrEqual(32);
  });

  it('has doorways a large prop fits through', async () => {
    for (const d of (await townForTests()).built.town.doorways) {
      expect(d.width, d.name).toBeGreaterThanOrEqual(1.4);
      expect(d.height, d.name).toBeGreaterThanOrEqual(2.1);
    }
  });

  it('puts every starting place on the ground, where a person fits', async () => {
    const { map, world } = await townForTests();
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const all = [...map.def.spawns.props, ...map.def.spawns.hunters].map((s) => s.pos);
    expect(all.filter((p) => !world.fits(p, PERSON))).toEqual([]);
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(1.2);
  });
});

describe('Mercy Junction on foot', () => {
  const places: [string, Vec3][] = [
    ['the saloon', [-20, 0.2, -13.4]], ['its gallery', [-22.3, 3.9, -12]], ['its west room', [-22.6, 3.9, -9.6]], ['its east room', [-17, 3.9, -9.4]], ['its back room', [-24.4, 3.9, -15.4]], ['its balcony', [-22, 3.9, -6]],
    ['the store', [-6, 0.2, -9]], ['the stock room', [-6, 0.2, -16]], ['the store roof', [-6, 3.9, -12]], ['the jail', [5.2, 0.2, -9.4]], ['the west cell', [3.4, 0.2, -13.4]], ['the east cell', [7, 0.2, -14.4]], ['the jail roof', [5, 3.9, -12]],
    ['the bank', [16, 0.2, -9]], ['behind the counter', [16.5, 0.2, -13]], ['the manager\'s office', [18, 0.2, -15]], ['the vault', [13.6, 0.2, -15.8]], ['the bank roof', [16, 3.9, -11]], ['boot hill', [26.4, 0, -14.8]], ['the back yard', [-6, 0, -20.4]],
    ['the stable', [-21, 0, 13]], ['the hay loft', [-25, 3.4, 12]], ['the smithy', [-6, 0, 10]], ['the waiting room', [12.5, 0.6, 11]], ['the ticket office', [7, 0.6, 12.6]], ['the freight room', [18, 0.6, 11]], ['the platform', [12, 0.6, 16.6]],
    ['the coach', [1, 0.95, 19.9]], ['the boxcar', [12, 0.95, 19.9]], ['behind the train', [-2, 0, 22.8]],
  ];

  it('lets bots walk from the street to every part of the town and every starting place', async () => {
    const { map, nav } = await townForTests();
    const lost = [...places, ...map.def.spawns.props.map((s, i) => [`start ${i}`, s.pos] as [string, Vec3])].filter(([, p]) => {
      const end = nav.path(STREET, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1.2 || Math.abs(end[1] - p[1]) > 0.6;
    });
    expect(lost.map(([n]) => n)).toEqual([]);
  });

  it('can be crossed on the game\'s own legs, stairs and bridges too', async () => {
    const h = await townForTests() as unknown as Walkable, small: PropDef = { id: 'hat', name: 'Hat', size: [0.38, 0.15, 0.46], parts: [] };
    for (const name of ['its west room', 'the jail roof', 'the hay loft', 'the coach', 'the boxcar', 'the vault']) {
      const to = places.find(([n]) => n === name)![1];
      expect(stroll(h, STREET, to).arrived, name).toBe(true);
      expect(stroll(h, STREET, to, small).arrived, `${name}, as a hat`).toBe(true);
    }
  });

  it('has nowhere a person can get stuck, and no way out', async () => {
    const { map } = await townForTests(), solid = solidOf(map);
    const w = walk(map.def, solid, PERSON, STREET, 0.33), stuck = new Set(w.trapped.map((p) => p.map((v) => v.toFixed(1)).join(', ')));
    expect([...w.walked].filter((n) => { const p = w.nodes[n]!; return p[0] < EDGE.west || p[0] > EDGE.east || p[2] < EDGE.north || p[2] > EDGE.south; })).toEqual([]);
    expect(w.walked.size).toBeGreaterThan(12_000);
    expect([...stuck]).toEqual([]);
    // Level lines out from high and low must meet something before the desert.
    for (const y of [1, 4, 8, 12]) for (let a = 0; a < 24; a++) {
      const d: Vec3 = [Math.sin((a * Math.PI) / 12), 0, Math.cos((a * Math.PI) / 12)];
      expect(firstHit(solid, [0, y, 0], d), `${y} m up, ${a * 15} degrees`).not.toBeNull();
    }
  }, 120_000);
});

describe('Mercy Junction for phones', () => {
  it('counts a triangle that starts at another corner as the same wall, and nothing else', () => {
    const wall = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), turned = Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 0);
    expect(sameTriangles(wall, turned)).toBe(true);
    expect(sameTriangles(wall, Float32Array.of(0, 0, 0, 0, 1, 0, 1, 0, 0))).toBe(false);
    expect(sameTriangles(wall, Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1.01, 0))).toBe(false);
  });

  it('passes the check that both files hold the same map', async () => {
    const io = await createIo(), { doc } = await buildWildwest(io, false), dir = mkdtempSync(join(tmpdir(), 'west-'));
    try {
      mkdirSync(join(dir, 'wildwest'));
      writeFileSync(join(dir, 'wildwest/map.glb'), (await compress(io, cloneDocument(doc), null)).glb);
      thinScrub(doc);
      writeFileSync(join(dir, 'wildwest/map.lite.glb'), (await compress(io, doc, null, liteTriangles)).glb);
      expect((await writeIndex(dir)).maps.map((m) => m.id)).toEqual(['wildwest']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
