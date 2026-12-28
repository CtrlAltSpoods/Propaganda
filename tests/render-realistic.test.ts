import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { assignLamps, type LampSpot } from '../client/render/lamps.ts';
import {
  atlasLayout, clusterPoints, findProbes, nearestTwo, probeChunk, probeDistance, probeFragment, probeShare, probeVertex, zoneGrid,
  type ProbeSpec,
} from '../client/render/probes.ts';
import { Sight, sightPoints } from '../client/render/sight.ts';
import type { MapDef, Vec3 } from '../shared/types.ts';

const room = (x: number, z: number, w = 3, d = 3): ProbeSpec => ({ pos: [x, 1.5, z], half: [w, 1.5, d] });

describe('probe placement', () => {
  it('groups spawns that are near each other and keeps floors apart', () => {
    const points: Vec3[] = [[0, 0, 0], [1, 0, 1], [2, 0, 0], [20, 0, 0], [21, 0, 1], [0, 4, 0]];
    const c = clusterPoints(points, 7, 12);
    expect(c).toHaveLength(3);
    expect(c[0]).toEqual([1, 0, 1 / 3]);
    expect(c[2]).toEqual([0, 4, 0]);
  });

  it('never makes more groups than allowed', () => {
    const points: Vec3[] = Array.from({ length: 40 }, (_, i) => [i * 10, 0, 0] as Vec3);
    expect(clusterPoints(points, 7, 12)).toHaveLength(12);
  });

  it('reads rooms from the scene extras, and markers before those', () => {
    const def = { spawns: { props: [{ pos: [0, 0, 0], yaw: 0 }], hunters: [] }, bounds: { min: [-5, 0, -5], max: [5, 3, 5] } } as unknown as MapDef;
    const scene = new THREE.Group();
    scene.userData.rooms = [{ id: 'lobby', min: [-4, 0, -6], max: [4, 6, 6] }, { id: 'bad', min: [0, 0], max: [1, 1, 1] }];
    expect(findProbes(scene, def)).toEqual([{ pos: [0, 3, 0], half: [4, 3, 6] }]);
    const marker = new THREE.Object3D();
    marker.name = 'PROBE_Bar';
    marker.position.set(9, 1.5, 2);
    marker.scale.set(3, 1.5, 4);
    scene.add(marker);
    expect(findProbes(scene, def)).toEqual([{ pos: [9, 1.5, 2], half: [3, 1.5, 4] }]);
    expect(findProbes(null, def)).toEqual([{ pos: [0, 1.5, 0], half: null }]);
  });
});

describe('which probe lights a point', () => {
  const specs = [room(0, 0), room(6.25, 0), room(20, 0)];

  it('gives a room wholly to its own probe, right up to the walls', () => {
    expect(probeShare(specs, [2.99, 1, 0])).toMatchObject({ a: 0, share: 1 });
    expect(probeShare(specs, [3.26, 1, 0])).toMatchObject({ a: 1, share: 1 });
  });

  it('hands over evenly across the thickness of a doorway', () => {
    const mid = probeShare(specs, [3.125, 1, 0]);
    expect(mid.share).toBeCloseTo(0.5, 5);
    expect([mid.a, mid.b].sort()).toEqual([0, 1]);
    const near = probeShare(specs, [3.05, 1, 0]);
    expect(near.a).toBe(0);
    expect(near.share).toBeCloseTo(0.8, 5);
  });

  it('puts a point in the box it is deepest inside when boxes overlap', () => {
    const lobby: ProbeSpec = { pos: [0, 3, 0], half: [8, 3, 8] };
    const gallery: ProbeSpec = { pos: [7, 4.5, 0], half: [1, 1.5, 8] };
    expect(nearestTwo([gallery, lobby], [6.5, 4, 0])[0]).toBe(1);
    expect(probeDistance(lobby, [0, 3, 0])).toBeLessThan(0);
  });

  it('builds a grid that agrees with the exact answer at each cell middle', () => {
    const grid = zoneGrid(specs, { min: [-3, 0, -3], max: [23, 3, 3] });
    expect(grid.data).toHaveLength(grid.size[0] * grid.size[1] * grid.size[2] * 2);
    for (const [x, y, z] of [[0, 0, 0], [5, 1, 3], [grid.size[0] - 1, grid.size[1] - 1, grid.size[2] - 1]] as const) {
      const at = (x + grid.size[0] * (y + grid.size[1] * z)) * 2;
      const p: Vec3 = [grid.min[0] + (x + 0.5) * grid.cell[0], grid.min[1] + (y + 0.5) * grid.cell[1], grid.min[2] + (z + 0.5) * grid.cell[2]];
      expect([grid.data[at], grid.data[at + 1]]).toEqual(nearestTwo(specs, p));
    }
    expect(zoneGrid([room(0, 0)], { min: [-3, 0, -3], max: [3, 3, 3] }).size).toEqual([1, 1, 1]);
  });
});

describe('probe atlas', () => {
  it.each([64, 128])('packs the pictures of a %i texel probe inside its cell without overlap', (side) => {
    const l = atlasLayout(side, 28);
    expect(l.columns * l.rows).toBeGreaterThanOrEqual(28);
    expect(l.levels.length).toBeGreaterThanOrEqual(4);
    expect(l.levels[0]!.blur).toBe(0);
    expect(l.levels[l.levels.length - 1]!.blur).toBe(1);
    l.levels.forEach((a, i) => {
      expect(a.size).toBeGreaterThanOrEqual(16);
      expect(a.x + a.size).toBeLessThanOrEqual(l.cell[0]);
      expect(a.y + a.size).toBeLessThanOrEqual(l.cell[1]);
      for (const b of l.levels.slice(i + 1)) {
        const apart = a.x + a.size <= b.x || b.x + b.size <= a.x || a.y + a.size <= b.y || b.y + b.size <= a.y;
        expect(apart).toBe(true);
      }
    });
  });

  it("rewrites three's own environment lighting completely", () => {
    const chunk = probeChunk(atlasLayout(64, 4), 4);
    const frag = probeFragment(THREE.ShaderLib.physical.fragmentShader, chunk);
    expect(frag).toContain('probeLight( worldNormal, 1.0 )');
    expect(frag).toContain('probeLight( reflectVec, roughness )');
    expect(frag).toContain('probePick();');
    expect(frag).not.toMatch(/\benvMap\b/);
    expect(frag).not.toContain('#include <envmap_common_pars_fragment>');
    expect(probeVertex(THREE.ShaderLib.physical.vertexShader)).toContain('vProbePos = ( modelMatrix * probeWorld ).xyz;');
    expect(() => probeFragment('void main() {}', chunk)).toThrow();
  });
});

describe('which rooms see each other', () => {
  /** A wall across x = `x`, from z = -4 to 4 and 3 m high, with an optional doorway 1.4 m wide at z = 0. */
  const wall = (x: number, door: boolean): number[] => {
    const quad = (z0: number, z1: number, y0 = 0, y1 = 3) => [x, y0, z0, x, y0, z1, x, y1, z1, x, y0, z0, x, y1, z1, x, y1, z0];
    return door ? [...quad(-4, -0.7), ...quad(0.7, 4), ...quad(-0.7, 0.7, 2.3, 3)] : quad(-4, 4);
  };
  const rooms = [room(0, 0), room(8, 0), room(16, 0)];
  const settle = (s: Sight) => { for (let i = 0; i < 1000 && !s.done; i++) s.step(50); };

  it('looks from eye height and at furniture height', () => {
    const p = sightPoints(room(0, 0));
    expect(p.length).toBe(25 + 16 + 9);
    expect(p.every(([x, y, z]) => Math.abs(x) <= 2.75 && Math.abs(z) <= 2.75 && y > 0 && y < 3)).toBe(true);
    expect(sightPoints({ pos: [0, 4, 0], half: [3, 4, 3] }).length).toBeGreaterThan(50);
  });

  it('hides a room behind a solid wall and shows one through doorways', () => {
    const solid = new Sight(rooms, new Float32Array([...wall(4, true), ...wall(12, false)]));
    expect(solid.seenFrom([0, 1.6, 0])).toEqual([true, true, true]);
    settle(solid);
    expect(solid.seenFrom([0, 1.6, 0])).toEqual([true, true, false]);
    expect(solid.seenFrom([16, 1.6, 1])).toEqual([false, false, true]);
    const open = new Sight(rooms, new Float32Array([...wall(4, true), ...wall(12, true)]));
    settle(open);
    expect(open.seenFrom([0, 1.6, 0])).toEqual([true, true, true]);
  });

  it('works out the rooms round the eye before the rest', () => {
    const four = [...rooms, room(24, 0)];
    const s = new Sight(four, new Float32Array([...wall(4, false), ...wall(12, false), ...wall(20, false)]));
    const eye: [number, number, number] = [24, 1.6, 0];
    do s.step(0, eye); while (s.urgent);
    expect(s.seenFrom(eye)).toEqual([false, false, false, true]);
    expect(s.done).toBe(false);
    expect(s.seenFrom([0, 1.6, 0])).toEqual([true, true, true, false]);
  });

  it('draws everything for an eye outside every room, and both rooms for one in a doorway', () => {
    const s = new Sight(rooms, new Float32Array([...wall(4, false), ...wall(12, false)]));
    settle(s);
    expect(s.seenFrom([0, 30, 0])).toBeNull();
    expect(s.seenFrom([11.3, 1.6, 0])).toEqual([false, true, false]);
    // In the thickness of a thin wall the eye counts for the rooms on both sides.
    const thin = new Sight([room(0, 0), room(6.8, 0), room(13.6, 0)], new Float32Array([...wall(3.4, false), ...wall(10.2, false)]));
    settle(thin);
    expect(thin.seenFrom([3.4, 1.6, 0])).toEqual([true, true, false]);
    expect(s.roomOf([8, 0.3, 1])).toBe(1);
    expect(s.roomOf([4, 0.3, 0])).toBe(-1);
  });

  it('counts rooms that touch as seen without looking', () => {
    const s = new Sight([room(0, 0), room(6.2, 0)], new Float32Array(wall(3.1, false)));
    expect(s.done).toBe(true);
    expect(s.seenFrom([0, 1.6, 0])).toEqual([true, true]);
  });
});

describe('lamp lights', () => {
  const lamp = (x: number, z = 0, zone = -1): LampSpot => ({ pos: [x, 2.5, z], color: 0xffffff, intensity: 5, range: 8, zone });
  const lamps = [lamp(0), lamp(6), lamp(12), lamp(18), lamp(24)];

  it('lights the nearest lamps, each once, with the nearest on the shadow light', () => {
    const out = assignLamps(lamps, [11, 1.6, 0], -1, [-1, -1, -1], 1);
    expect([...out].sort()).toEqual([1, 2, 3]);
    expect(out[0]).toBe(2);
  });

  it('keeps lamps on their lights when the camera moves a little', () => {
    const first = assignLamps(lamps, [11, 1.6, 0], -1, [-1, -1, -1], 1);
    expect(assignLamps(lamps, [12.5, 1.6, 0], -1, first, 1)).toEqual(first);
    // Just past the middle between two lamps nothing changes hands yet.
    expect(assignLamps(lamps, [9.2, 1.6, 0], -1, first, 1)[0]).toBe(2);
  });

  it('moves on when the camera has clearly left', () => {
    const first = assignLamps(lamps, [0, 1.6, 0], -1, [-1, -1], 1);
    const later = assignLamps(lamps, [24, 1.6, 0], -1, first, 1);
    expect([...later].sort()).toEqual([3, 4]);
    expect(later[0]).toBe(4);
  });

  it('prefers a lamp in the camera\'s own room to a nearer one next door', () => {
    const two = [lamp(2, 0, 1), lamp(-3, 0, 0)];
    expect(assignLamps(two, [0, 1.6, 0], 0, [-1], 0)).toEqual([1]);
    expect(assignLamps(two, [0, 1.6, 0], -1, [-1], 0)).toEqual([0]);
  });

  it('copes with more lights than lamps', () => {
    const out = assignLamps([lamp(0)], [0, 0, 0], -1, [-1, -1, -1], 2);
    expect(out.filter((i) => i === 0)).toHaveLength(1);
    expect(out.filter((i) => i === -1)).toHaveLength(2);
  });
});
