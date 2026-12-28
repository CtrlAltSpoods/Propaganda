import { describe, expect, it } from 'vitest';
import { forward, partGeometry, rayBox } from '../shared/geometry.ts';
import { activeProps, BUILTIN_MAPS } from '../shared/maps/index.ts';
import { getProp, PROPS } from '../shared/props/catalog.ts';
import type { ShapeKind, Vec3 } from '../shared/types.ts';

describe.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('map %s', (_id, map) => {
  const inside = (p: Vec3) => p.every((v, i) => v >= map.bounds.min[i]! && v <= map.bounds.max[i]!);

  it('uses known props, all inside the bounds', () => {
    for (const p of map.props) {
      expect(getProp(map, p.prop), p.prop).not.toBeNull();
      expect(inside(p.pos), `${p.prop} at ${p.pos}`).toBe(true);
    }
  });

  it('has spawns for both sides inside the bounds', () => {
    for (const side of [map.spawns.props, map.spawns.hunters]) {
      expect(side.length).toBeGreaterThan(0);
      for (const s of side) expect(inside(s.pos), `${s.pos}`).toBe(true);
    }
  });

  it('lays out the same props for the same seed', () => {
    expect(activeProps(map, 42)).toEqual(activeProps(map, 42));
    expect(activeProps(map, 42).length).toBeGreaterThan(0);
  });
});

describe('props', () => {
  it('stay within their stated size', () => {
    for (const def of PROPS.values()) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const part of def.parts) {
        const pos = partGeometry(part).getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          [pos.getX(i), pos.getY(i), pos.getZ(i)].forEach((v, a) => {
            lo[a] = Math.min(lo[a]!, v);
            hi[a] = Math.max(hi[a]!, v);
          });
        }
      }
      const tol = 0.03;
      expect(lo[1], `${def.id} base`).toBeGreaterThan(-tol);
      expect(hi[1], `${def.id} height`).toBeLessThan(def.size[1] + tol);
      for (const a of [0, 2]) {
        expect(lo[a], `${def.id} axis ${a}`).toBeGreaterThan(-def.size[a]! / 2 - tol);
        expect(hi[a], `${def.id} axis ${a}`).toBeLessThan(def.size[a]! / 2 + tol);
      }
    }
  });
});

describe('geometry', () => {
  it.each(['box', 'cylinder', 'cone', 'sphere', 'wedge', 'torus'] as ShapeKind[])('%s fills its size with outward faces', (shape) => {
    const g = partGeometry({ shape, size: [2, 1, 3], pos: [0, 0, 0], color: '#fff', seg: 32 });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.x - b.min.x).toBeCloseTo(2, 1);
    expect(b.max.z - b.min.z).toBeCloseTo(3, 1);
    // Positive signed volume means every face winds outwards.
    const p = g.getAttribute('position');
    let volume = 0;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, az] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [bx, by, bz] = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
      const [cx, cy, cz] = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
      volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    }
    expect(volume).toBeGreaterThan(0.1);
    if (shape === 'wedge') expect(volume).toBeCloseTo(3, 3);
  });

  it('casts rays at rotated boxes', () => {
    expect(forward(0, 0)[2]).toBeCloseTo(-1);
    expect(rayBox([0, 0.5, 5], [0, 0, -1], [0, 0, 0], 0, [2, 1, 1])).toBeCloseTo(4.5);
    expect(rayBox([0, 0.5, 5], [0, 0, -1], [0, 0, 0], Math.PI / 2, [2, 1, 1])).toBeCloseTo(4);
    expect(rayBox([0, 3, 5], [0, 0, -1], [0, 0, 0], 0, [2, 1, 1])).toBeNull();
  });
});
