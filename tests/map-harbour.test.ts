import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { harbour } from '../shared/maps/harbour.ts';
import type { PropPlacement, Vec3 } from '../shared/types.ts';
import { bvhOf, dropTo, sizeOf, solidBox, solids } from './map-harbour-walk.ts';

const label = (p: PropPlacement) => `${p.prop} at ${p.pos}`;

/** Overlap of two footprints (rotated rectangles), by separating axes. */
function footprintsOverlap(a: PropPlacement, b: PropPlacement, slack = 0.02): boolean {
  const [sa, sb] = [sizeOf(a), sizeOf(b)];
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].map((t) => [Math.cos(t), -Math.sin(t)] as const);
  const reach = (s: Vec3, yaw: number, [x, z]: readonly [number, number]) =>
    (Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw)) * s[0] + Math.abs(x * Math.sin(yaw) + z * Math.cos(yaw)) * s[2]) / 2;
  return axes.every((n) => {
    const gap = Math.abs((b.pos[0] - a.pos[0]) * n[0] + (b.pos[2] - a.pos[2]) * n[1]);
    return gap < reach(sa, a.yaw, n) + reach(sb, b.yaw, n) - slack;
  });
}

describe('Port Compliance', () => {
  it('meets the size and variety rules for a big map', () => {
    const { min, max } = harbour.bounds;
    // Above 12,000 square metres bot navigation falls back to a coarser grid.
    expect((max[0] - min[0]) * (max[2] - min[2])).toBeLessThanOrEqual(12_000);
    expect(harbour.props.length).toBeGreaterThanOrEqual(200);
    expect(harbour.props.length).toBeLessThanOrEqual(300);
    expect(new Set(harbour.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(harbour.props.some((p) => p.optional)).toBe(true);
    expect(harbour.spawns.props).toHaveLength(16);
    expect(harbour.spawns.hunters).toHaveLength(8);
  });

  it('rests every prop on something, clear of the walls and of each other', () => {
    const world = bvhOf(solids);
    const problems: string[] = [];
    harbour.props.forEach((p, i) => {
      const s = sizeOf(p);
      const box = new THREE.Box3(
        new THREE.Vector3(-s[0] / 2 + 0.01, 0.03, -s[2] / 2 + 0.01), new THREE.Vector3(s[0] / 2 - 0.01, s[1], s[2] / 2 - 0.01),
      );
      if (world.intersectsBox(box, new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.pos))) problems.push(`${label(p)} cuts into the map`);
      const onFloor = Math.abs(dropTo(world, p.pos[0], p.pos[1] + 0.05, p.pos[2]) - p.pos[1]) < 0.03;
      const under = harbour.props.find((q) => q !== p && Math.abs(q.pos[1] + sizeOf(q)[1] - p.pos[1]) < 0.02
        && dropTo(bvhOf([solidBox(q)]), p.pos[0], p.pos[1] + 0.05, p.pos[2]) > -Infinity);
      if (!onFloor && !under) problems.push(`${label(p)} floats`);
      if (!onFloor && under?.optional) problems.push(`${label(p)} stands on an optional prop`);
      for (const q of harbour.props.slice(0, i)) {
        const apart = p.pos[1] >= q.pos[1] + sizeOf(q)[1] - 0.02 || q.pos[1] >= p.pos[1] + s[1] - 0.02;
        if (!apart && footprintsOverlap(p, q)) problems.push(`${label(p)} overlaps ${label(q)}`);
      }
    });
    expect(problems).toEqual([]);
  });

  it('hangs every poster on a wall, facing out', () => {
    const world = bvhOf(solids);
    const problems = harbour.posters.filter((p) => {
      const out = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw)), side = new THREE.Vector3(out.z, 0, -out.x);
      return [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([a, b]) => {
        const corner = new THREE.Vector3(...p.pos).addScaledVector(side, (a! * p.width) / 2 - a! * 0.02);
        corner.y += (b! * p.height) / 2 - b! * 0.02;
        const back = world.raycastFirst(new THREE.Ray(corner.clone().addScaledVector(out, 0.01), out.clone().negate()), THREE.DoubleSide);
        const front = world.raycastFirst(new THREE.Ray(corner.clone().addScaledVector(out, 0.01), out), THREE.DoubleSide);
        return !back || back.distance > 0.1 || (front && front.distance < 0.5);
      });
    }).map((p) => `${p.pos}`);
    expect(problems).toEqual([]);
  });
});
