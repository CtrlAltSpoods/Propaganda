import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { resort as map } from '../shared/maps/resort.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { PropPlacement, Vec3 } from '../shared/types.ts';
import { buildSolid, firstHit } from './map-print-works-walk.ts';

const sizeOf = (p: PropPlacement) => getProp(map, p.prop)!.size;
const label = (p: PropPlacement) => `${p.prop} at ${p.pos.map((v) => +v.toFixed(2)).join(', ')}`;

/** Overlap of two footprints (rotated rectangles), by separating axes. */
function overlap(a: PropPlacement, b: PropPlacement, slack = 0.02): boolean {
  const reach = (s: Vec3, yaw: number, x: number, z: number) =>
    (Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) * s[0] + Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) * s[2]) / 2;
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((t) => {
    const x = Math.cos(t), z = -Math.sin(t);
    const gap = Math.abs((b.pos[0] - a.pos[0]) * x + (b.pos[2] - a.pos[2]) * z);
    return gap < reach(sizeOf(a), a.yaw, x, z) + reach(sizeOf(b), b.yaw, x, z) - slack;
  });
}

describe('Merriment Sands', () => {
  it('meets the rules for a big map', () => {
    expect(map.props.length).toBeGreaterThanOrEqual(200);
    expect(map.props.length).toBeLessThanOrEqual(300);
    expect(new Set(map.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(map.props.some((p) => p.optional)).toBe(true);
    expect(map.spawns.props).toHaveLength(16);
    expect(map.spawns.hunters).toHaveLength(8);
    const { min, max } = map.bounds;
    // Bots see the floor on a coarser grid beyond this.
    expect((max[0] - min[0]) * (max[2] - min[2])).toBeLessThanOrEqual(12_000);
  });

  it('rests every prop on something, clear of the walls and of each other', () => {
    const world = buildSolid(map, []);
    const problems: string[] = [];
    map.props.forEach((p, i) => {
      const s = sizeOf(p);
      const box = new THREE.Box3(
        new THREE.Vector3(-s[0] / 2 + 0.01, 0.03, -s[2] / 2 + 0.01), new THREE.Vector3(s[0] / 2 - 0.01, s[1], s[2] / 2 - 0.01),
      );
      if (world.intersectsBox(box, new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.pos))) problems.push(`${label(p)} cuts into the map`);
      const hit = firstHit(world, [p.pos[0], p.pos[1] + 0.05, p.pos[2]], [0, -1, 0]);
      if (!hit || Math.abs(hit.distance - 0.05) > 0.02) {
        const under = map.props.find((q) => q !== p && Math.abs(q.pos[1] + sizeOf(q)[1] - p.pos[1]) < 0.02 && overlap(p, q, 0.15));
        if (!under) problems.push(`${label(p)} floats`);
        else if (under.optional) problems.push(`${label(p)} stands on an optional prop`);
      }
      for (const q of map.props.slice(0, i)) {
        const apart = p.pos[1] >= q.pos[1] + sizeOf(q)[1] - 0.02 || q.pos[1] >= p.pos[1] + s[1] - 0.02;
        if (!apart && overlap(p, q)) problems.push(`${label(p)} overlaps ${label(q)}`);
      }
    });
    expect(problems).toEqual([]);
  });
});
