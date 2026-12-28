import * as THREE from 'three';
import { OBB } from 'three/examples/jsm/math/OBB.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ExtendedTriangle, MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it } from 'vitest';
import { PERSON, STEP_HEIGHT } from '../shared/constants.ts';
import { partGeometry } from '../shared/geometry.ts';
import { town } from '../shared/maps/town.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { Collider, Part, PropPlacement, Vec3 } from '../shared/types.ts';

const solids = town.pieces.filter((p) => p.solid !== false);
const label = (p: PropPlacement) => `${p.prop} at ${p.pos.join(', ')}`;
const sizeOf = (p: PropPlacement) => getProp(town, p.prop)!.size;

const bvhOf = (parts: Part[]) => new MeshBVH(mergeGeometries(parts.map(partGeometry)));
const propBox = (p: PropPlacement): Part => {
  const size = sizeOf(p);
  return { shape: 'box', size, pos: [p.pos[0], p.pos[1] + size[1] / 2, p.pos[2]], rot: [0, p.yaw, 0], color: '#ffffff' };
};
const map = bvhOf(solids);
/** The fullest a round can be: every optional prop present. */
const full = bvhOf([...solids, ...town.props.map(propBox)]);
const steady = bvhOf([...solids, ...town.props.filter((p) => !p.optional).map(propBox)]);

const hits = (bvh: MeshBVH, from: Vec3, dir: Vec3) =>
  bvh.raycast(new THREE.Ray(new THREE.Vector3(...from), new THREE.Vector3(...dir)), THREE.DoubleSide).sort((a, b) => a.distance - b.distance);

function fits(bvh: MeshBVH, x: number, y: number, z: number, c: Collider): boolean {
  const seg = new THREE.Line3(new THREE.Vector3(x, y + c.radius, z), new THREE.Vector3(x, y + c.height - c.radius, z));
  const box = new THREE.Box3(new THREE.Vector3(x - c.radius, y, z - c.radius), new THREE.Vector3(x + c.radius, y + c.height, z + c.radius));
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return !bvh.shapecast({
    intersectsBounds: (bounds) => bounds.intersectsBox(box),
    intersectsTriangle: (tri: ExtendedTriangle) => tri.closestPointToSegment(seg, a, b) < c.radius - 0.005,
  });
}

interface Node { i: number; j: number; y: number; stand: number }

/** Everywhere a player of this size can stand, and how they can move between those places. */
function explore(collider: Collider) {
  const cell = 0.25, n = Math.round(58 / cell), nodes: Node[] = [];
  const grid: number[][] = Array.from({ length: n * n }, () => []);
  const world = (i: number) => -29 + i * cell + 0.03;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const seen: number[] = [];
      for (const h of hits(full, [world(i), 17.5, world(j)], [0, -1, 0])) {
        const ny = Math.abs(h.face!.normal.y), y = h.point.y;
        if (h.face!.normal.y < 0.64 || seen.some((s) => Math.abs(s - y) < 0.05)) continue;
        seen.push(y);
        const stand = y + collider.radius * (1 / ny - 1) + 0.02;
        if (!fits(full, world(i), stand, world(j), collider)) continue;
        grid[i * n + j]!.push(nodes.length);
        nodes.push({ i, j, y, stand });
      }
    }
  }
  const out: number[][] = nodes.map(() => []), into: number[][] = nodes.map(() => []);
  const steps = [[1, 0], [0, 1], [-1, 0], [0, -1], [2, 0], [0, 2], [-2, 0], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
  nodes.forEach((a, ai) => {
    for (const [di, dj] of steps) {
      const i = a.i + di, j = a.j + dj;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      for (const bi of grid[i * n + j]!) {
        const b = nodes[bi]!, rise = b.y - a.y, top = Math.max(a.stand, b.stand) + 0.03;
        if (rise > 1.25) continue; // the jump peaks at 1.31 m
        if (Math.abs(rise) > 0.02) {
          // Going up or down happens above the lower place, which needs clear air all the way.
          const low = rise > 0 ? a : b;
          if (!fits(full, world(low.i), low.stand, world(low.j), { radius: collider.radius, height: collider.height + top - low.stand })) continue;
        }
        if (Math.abs(di) + Math.abs(dj) > 1 && !fits(full, world(a.i + di / 2), top + STEP_HEIGHT * 0.1, world(a.j + dj / 2), collider)) continue;
        out[ai]!.push(bi);
        into[bi]!.push(ai);
      }
    }
  });
  const nearest = (p: Vec3) => {
    let best = -1, d = 0.7;
    nodes.forEach((q, qi) => {
      const e = Math.hypot(world(q.i) - p[0], (q.y - p[1]) * 2, world(q.j) - p[2]);
      if (e < d) [best, d] = [qi, e];
    });
    return best;
  };
  const flood = (start: number, edges: number[][]) => {
    const seen = new Set([start]), queue = [start];
    for (let q = queue.pop(); q !== undefined; q = queue.pop()) {
      for (const next of edges[q]!) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
    return seen;
  };
  return { nodes, out, into, nearest, flood, where: (q: number): Vec3 => [world(nodes[q]!.i), nodes[q]!.y, world(nodes[q]!.j)] };
}

describe('Contentment Square', () => {
  it('meets the size and variety targets', () => {
    expect(town.props.length).toBeGreaterThanOrEqual(90);
    expect(town.props.length).toBeLessThanOrEqual(160);
    expect(new Set(town.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(town.spawns.props).toHaveLength(16);
    expect(town.spawns.hunters).toHaveLength(8);
    for (const p of town.pieces) {
      if (p.shape === 'wedge' && p.pos[1] < 4) expect(Math.atan2(p.size[1], p.size[2]) * 57.3).toBeLessThan(40);
    }
  });

  it('keeps every piece inside the bounds', () => {
    const box = new THREE.Box3(new THREE.Vector3(...town.bounds.min), new THREE.Vector3(...town.bounds.max)).expandByScalar(0.01);
    for (const p of town.pieces) {
      const g = partGeometry(p);
      g.computeBoundingBox();
      expect(box.containsBox(g.boundingBox!), `${p.shape} at ${p.pos}`).toBe(true);
    }
  });

  it('puts no prop inside a wall', () => {
    const bad = town.props.filter((p) => {
      const s = sizeOf(p), half = 0.02;
      const box = new THREE.Box3(new THREE.Vector3(-s[0] / 2 + half, half, -s[2] / 2 + half), new THREE.Vector3(s[0] / 2 - half, s[1] - half, s[2] / 2 - half));
      return map.intersectsBox(box, new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.pos));
    });
    expect(bad.map(label)).toEqual([]);
  });

  it('puts no prop inside another', () => {
    const obbs = town.props.map((p) => {
      const s = sizeOf(p);
      return new OBB(
        new THREE.Vector3(p.pos[0], p.pos[1] + s[1] / 2, p.pos[2]),
        new THREE.Vector3(s[0] / 2 - 0.01, s[1] / 2 - 0.01, s[2] / 2 - 0.01),
        new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationY(p.yaw)),
      );
    });
    const bad: string[] = [];
    obbs.forEach((a, i) => obbs.slice(i + 1).forEach((b, j) => {
      if (a.intersectsOBB(b)) bad.push(`${label(town.props[i]!)} / ${label(town.props[i + 1 + j]!)}`);
    }));
    expect(bad).toEqual([]);
  });

  it('rests every prop on something that is always there', () => {
    const bad = town.props.filter((p) => {
      const s = sizeOf(p), sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      return [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => {
        const x = a! * s[0] * 0.33, z = b! * s[2] * 0.33;
        const from: Vec3 = [p.pos[0] + x * cos + z * sin, p.pos[1] + 0.01, p.pos[2] - x * sin + z * cos];
        const hit = hits(steady, from, [0, -1, 0])[0];
        return !hit || hit.distance > 0.03;
      });
    });
    expect(bad.map(label)).toEqual([]);
  });

  it('hangs every poster flat on a wall, in the open', () => {
    const bad = town.posters.filter((p) => {
      const out: Vec3 = [Math.sin(p.yaw), 0, Math.cos(p.yaw)], back: Vec3 = [-out[0], 0, -out[2]];
      return [-1, 1].some((sx) => [-1, 1].some((sy) => {
        const u = (sx * p.width) / 2, from: Vec3 = [p.pos[0] + out[2] * u, p.pos[1] + (sy * p.height) / 2, p.pos[2] - out[0] * u];
        const behind = hits(map, from, back)[0], front = hits(map, from, out)[0];
        return !behind || behind.distance > 0.15 || (front !== undefined && front.distance < 0.6);
      }));
    });
    expect(bad.map((p) => `art ${p.art} at ${p.pos}`)).toEqual([]);
  });

  it('gives everyone room to spawn', () => {
    const bad = [...town.spawns.props, ...town.spawns.hunters].filter((s) => {
      const floor = hits(full, [s.pos[0], s.pos[1] + 0.05, s.pos[2]], [0, -1, 0])[0];
      return !fits(full, s.pos[0], s.pos[1] + 0.02, s.pos[2], PERSON) || !floor || floor.distance > 0.1;
    });
    expect(bad.map((s) => s.pos)).toEqual([]);
  });

  describe.each([['a person', PERSON], ['a teapot', { radius: 0.14, height: 0.32 }]] as const)('for %s', (_name, collider) => {
    const walk = explore(collider);
    const start = walk.nearest(town.spawns.hunters[0]!.pos);
    const reach = walk.flood(start, walk.out);
    const home = walk.flood(start, walk.into);

    it('connects every spawn and area', () => {
      const places: Record<string, Vec3> = {
        square: [0, 0, 6], plinth: [0.8, 1.7, 0], lobby: [0, 0, -17], bureau: [-7.8, 0, -18.4], archive: [8.8, 0, -17],
        chamber: [-1, 3.8, -17], office: [6, 3.8, -20], balcony: [0, 3.8, -12.6], cafe: [-17.6, 0, -5.8], kitchen: [-22.8, 0, -6],
        terrace: [-19.5, 3.8, -5.5], bridge: [-22.8, 3.8, 1], 'shop roof': [-19, 3.8, 7.4], showroom: [-16, 0, 8.2], store: [-22.5, 0, 7.6],
        foyer: [15.6, 0, -6.4], auditorium: [21.3, 0, 2], 'post office': [16, 0, 12], sorting: [22.8, 0, 13.6], market: [23.8, 0, 4.2],
        depot: [-21, 0, -18.6], shed: [-21.4, 0, -23.4], garden: [20, 0, -15.6], bandstand: [1, 0.7, 20.4], greenhouse: [-21.4, 0, 22],
        tram: [0, 0.35, 25.2], stop: [18.6, 0, 21], 'west alley': [-26.6, 0, 8.5], 'east alley': [26.6, 0, 0], 'north alley': [0, 0, -26.6], 'south street': [0, 0, 27.3],
      };
      town.spawns.props.forEach((s, i) => { places[`prop spawn ${i}`] = s.pos; });
      town.spawns.hunters.forEach((s, i) => { places[`hunter spawn ${i}`] = s.pos; });
      const lost = Object.entries(places).filter(([, p]) => !reach.has(walk.nearest(p)));
      expect(lost.map(([name]) => name)).toEqual([]);
    });

    it('has nowhere to get stuck and no way out', () => {
      const stuck = [...reach].filter((q) => !home.has(q)).map((q) => walk.where(q).map((v) => v.toFixed(1)).join(', '));
      expect(stuck).toEqual([]);
      const high = [...reach].map((q) => walk.where(q)).filter((p) => p[1] > 6.6 || Math.abs(p[0]) > 28 || Math.abs(p[2]) > 28);
      expect(high).toEqual([]);
    });
  });
});
