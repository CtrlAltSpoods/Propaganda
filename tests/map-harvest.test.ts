import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { describe, expect, it } from 'vitest';
import { GRAVITY, JUMP_SPEED, PERSON, STEP_HEIGHT } from '../shared/constants.ts';
import { partGeometry } from '../shared/geometry.ts';
import { harvest as map } from '../shared/maps/harvest.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { MapPiece, PropPlacement, Vec3 } from '../shared/types.ts';

function world(parts: MapPiece[]): MeshBVH {
  const xyz: number[] = [];
  for (const p of parts) for (const v of partGeometry(p).getAttribute('position').array) xyz.push(v);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  return new MeshBVH(g);
}

const solid = world(map.pieces.filter((p) => p.solid !== false));
const DOWN = new THREE.Vector3(0, -1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const sizeOf = (p: PropPlacement) => getProp(map, p.prop)!.size;
const label = (p: PropPlacement) => `${p.prop} at ${p.pos.map((v) => v.toFixed(2))}`;

function groundBelow(x: number, y: number, z: number): number | null {
  const hit = solid.raycastFirst(new THREE.Ray(new THREE.Vector3(x, y, z), DOWN), THREE.DoubleSide);
  return hit ? hit.point.y : null;
}

/** Whether an upright capsule at `feet` touches the map. */
function blocked(x: number, y: number, z: number, radius: number, height: number): boolean {
  const seg = new THREE.Line3(new THREE.Vector3(x, y + radius, z), new THREE.Vector3(x, y + height - radius, z));
  const reach = new THREE.Box3().setFromPoints([seg.start, seg.end]).expandByScalar(radius);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return solid.shapecast({
    intersectsBounds: (box) => box.intersectsBox(reach),
    intersectsTriangle: (tri) => tri.closestPointToSegment(seg, a, b) < radius - 0.03,
  });
}

/** Footprints overlap (separating axes in plan) and so do heights. */
function propsOverlap(p: PropPlacement, q: PropPlacement): boolean {
  const [a, b] = [sizeOf(p), sizeOf(q)];
  if (p.pos[1] + a[1] <= q.pos[1] + 0.01 || q.pos[1] + b[1] <= p.pos[1] + 0.01) return false;
  const axes = [p.yaw, q.yaw].flatMap((t) => [[Math.cos(t), -Math.sin(t)], [Math.sin(t), Math.cos(t)]] as const);
  const half = (s: Vec3, t: number, [x, z]: readonly [number, number]) =>
    (Math.abs(x * Math.cos(t) - z * Math.sin(t)) * s[0] + Math.abs(x * Math.sin(t) + z * Math.cos(t)) * s[2]) / 2;
  return axes.every((n) =>
    Math.abs((q.pos[0] - p.pos[0]) * n[0] + (q.pos[2] - p.pos[2]) * n[1]) < half(a, p.yaw, n) + half(b, q.yaw, n) - 0.01);
}

describe('Glorious Turnip Farm', () => {
  it('meets the agreed size', () => {
    expect(map.props.length).toBeGreaterThanOrEqual(90);
    expect(map.props.length).toBeLessThanOrEqual(160);
    expect(new Set(map.props.map((p) => p.prop)).size).toBeGreaterThanOrEqual(18);
    expect(map.props.some((p) => p.optional)).toBe(true);
    expect(map.spawns.props).toHaveLength(16);
    expect(map.spawns.hunters).toHaveLength(8);
  });

  it('stands every prop on something that is always there', () => {
    const floating = map.props.filter((p) => {
      const y = groundBelow(p.pos[0], p.pos[1] + 0.1, p.pos[2]);
      if (y !== null && Math.abs(y - p.pos[1]) < 0.03) return false;
      return !map.props.some((q) => q !== p && !q.optional && Math.abs(q.pos[1] + sizeOf(q)[1] - p.pos[1]) < 0.02
        && Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]) < Math.min(sizeOf(q)[0], sizeOf(q)[2]) / 2 + 0.15);
    });
    expect(floating.map(label)).toEqual([]);
  });

  it('keeps props out of walls and each other', () => {
    const bad = map.props.filter((p) => {
      const [w, h, d] = sizeOf(p);
      const box = new THREE.Box3(new THREE.Vector3(-w / 2 + 0.01, 0.04, -d / 2 + 0.01), new THREE.Vector3(w / 2 - 0.01, h, d / 2 - 0.01));
      return solid.intersectsBox(box, new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.pos));
    }).map((p) => `${label(p)} in the map`);
    map.props.forEach((p, i) => map.props.slice(i + 1).forEach((q) => {
      if (propsOverlap(p, q)) bad.push(`${label(p)} and ${label(q)}`);
    }));
    expect(bad).toEqual([]);
  });

  it('spawns everyone in clear space', () => {
    const bad: string[] = [];
    for (const s of [...map.spawns.props, ...map.spawns.hunters]) {
      const y = groundBelow(s.pos[0], s.pos[1] + 0.5, s.pos[2]);
      if (y === null || Math.abs(y - s.pos[1]) > 0.05) bad.push(`${s.pos} is not on the floor`);
      if (blocked(...s.pos, PERSON.radius, PERSON.height)) bad.push(`${s.pos} is inside the map`);
      for (const p of map.props) {
        const [w, h, d] = sizeOf(p);
        if (Math.abs(p.pos[1] - s.pos[1]) < h && Math.hypot(p.pos[0] - s.pos[0], p.pos[2] - s.pos[2]) < Math.hypot(w, d) / 2 + PERSON.radius) bad.push(`${s.pos} touches ${label(p)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  /**
   * Walks a coarse grid. Edges are one-way, because a drop cannot be climbed.
   * `rise` is the highest step between neighbouring cells.
   */
  function explore(rise: number, radius: number, height: number) {
    const cell = 0.25, n = Math.round(60 / cell);
    const levels: number[][] = [];
    const nodes: Vec3[] = [];
    const nodeAt: number[][] = [];
    for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) {
      const x = -30 + i * cell, z = -30 + k * cell;
      const here: number[] = [], ids: number[] = [];
      const hits = solid.raycast(new THREE.Ray(new THREE.Vector3(x + 0.003, 20, z + 0.003), DOWN), THREE.FrontSide);
      for (const hit of hits) {
        const normal = hit.face!.normal;
        if (normal.y < Math.cos((50 * Math.PI) / 180)) continue;
        // On a slope the round foot sits a little above the ray hit. Ledges below
        // step height do not block, so only the space above them must be clear.
        const y = hit.point.y + radius * (1 / normal.y - 1) + 0.02;
        if (here.some((v) => Math.abs(v - y) < 0.05) || blocked(x, y + STEP_HEIGHT, z, radius, Math.max(height - STEP_HEIGHT, radius * 2))) continue;
        here.push(y);
        ids.push(nodes.length);
        nodes.push([x, y, z]);
      }
      levels.push(here);
      nodeAt.push(ids);
    }
    const next: number[][] = nodes.map(() => []);
    const back: number[][] = nodes.map(() => []);
    for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) {
      const from = i * (n + 1) + k;
      for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (i + di < 0 || i + di > n || k + dk < 0 || k + dk > n) continue;
        const to = (i + di) * (n + 1) + k + dk;
        levels[from]!.forEach((y, a) => levels[to]!.forEach((v, b) => {
          if (v - y > rise) return;
          // Must have headroom to rise first, or to step out before falling.
          const top = Math.max(y, v);
          const lift = top > y + STEP_HEIGHT ? blocked(nodes[nodeAt[from]![a]!]![0], top, nodes[nodeAt[from]![a]!]![2], radius, height) : false;
          const out = top > v + STEP_HEIGHT ? blocked(nodes[nodeAt[to]![b]!]![0], top, nodes[nodeAt[to]![b]!]![2], radius, height) : false;
          if (lift || out) return;
          // Nothing solid may lie between the two heights.
          const [px, py, pz] = v > y ? [nodes[nodeAt[from]![a]!]![0], y, nodes[nodeAt[from]![a]!]![2]] : [nodes[nodeAt[to]![b]!]![0], v, nodes[nodeAt[to]![b]!]![2]];
          if (Math.abs(v - y) > 0.5 && solid.raycastFirst(new THREE.Ray(new THREE.Vector3(px + 0.003, py + radius, pz + 0.003), UP), THREE.DoubleSide, 0, Math.abs(v - y))) return;
          next[nodeAt[from]![a]!]!.push(nodeAt[to]![b]!);
          back[nodeAt[to]![b]!]!.push(nodeAt[from]![a]!);
        }));
      }
    }
    const flood = (start: number, edges: number[][]) => {
      const seen = new Set([start]), queue = [start];
      while (queue.length) for (const t of edges[queue.pop()!]!) if (!seen.has(t)) { seen.add(t); queue.push(t); }
      return seen;
    };
    const nearest = (p: Vec3) => {
      let best = -1, d = 0.6;
      nodes.forEach((q, i) => {
        const e = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        if (e < d) { d = e; best = i; }
      });
      return best;
    };
    return { nodes, next, back, flood, nearest };
  }

  it('lets a person walk between all spawns, up both floors and into every building', () => {
    const g = explore(STEP_HEIGHT - 0.05, PERSON.radius, PERSON.height);
    const start = g.nearest(map.spawns.hunters[0]!.pos);
    const reach = g.flood(start, g.next), home = g.flood(start, g.back);
    const places: Vec3[] = [...map.spawns.props, ...map.spawns.hunters].map((s) => s.pos);
    places.push([-10, 3, -21], [15, 3.1, -13], [-20, 0.1, 22], [22, 0.3, 23], [7, 0.1, 22], [-16, 0, -26], [0, 0, -27.5], [28, 0, -20], [-28, 0, 27]);
    const bad = places.filter((p) => {
      const at = g.nearest(p);
      return at < 0 || !reach.has(at) || !home.has(at);
    });
    expect(bad).toEqual([]);
  }, 60_000);

  it.each([['a person', PERSON.radius, PERSON.height], ['a small prop', 0.15, 0.3]])('has nowhere %s can get stuck', (_who, radius, height) => {
    const jump = (JUMP_SPEED ** 2) / (2 * GRAVITY);
    const g = explore(jump, radius, height);
    const start = g.nearest(map.spawns.hunters[0]!.pos);
    const home = g.flood(start, g.back);
    const stuck = [...g.flood(start, g.next)].filter((i) => !home.has(i)).map((i) => g.nodes[i]!.map((v) => +v.toFixed(2)).join(' '));
    expect(stuck.slice(0, 20)).toEqual([]);
  }, 60_000);

  it('has no differently coloured faces fighting for the same plane', () => {
    // Axis-aligned boxes only; turned pieces rarely line up with anything.
    const boxes = map.pieces.filter((p) => p.shape === 'box' && !p.rot).map((p) => ({
      p, lo: p.pos.map((v, i) => v - p.size[i]! / 2), hi: p.pos.map((v, i) => v + p.size[i]! / 2),
    }));
    const bad: string[] = [];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      if (a.p.color === b.p.color) return;
      for (let axis = 0; axis < 3; axis++) {
        const others = [0, 1, 2].filter((o) => o !== axis);
        const area = others.every((o) => Math.min(a.hi[o]!, b.hi[o]!) - Math.max(a.lo[o]!, b.lo[o]!) > 0.02);
        if (!area) continue;
        if (axis !== 1 || a.lo[1]! > 0.2) if (Math.abs(a.lo[axis]! - b.lo[axis]!) < 0.004) bad.push(`${'xyz'[axis]} low ${a.p.pos} / ${b.p.pos}`);
        if (Math.abs(a.hi[axis]! - b.hi[axis]!) < 0.004) bad.push(`${'xyz'[axis]} high ${a.p.pos} / ${b.p.pos}`);
      }
    }));
    expect(bad).toEqual([]);
  });

  it('hangs posters just in front of a surface', () => {
    const bad = map.posters.filter((p) => {
      const out = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      const right = new THREE.Vector3(out.z, 0, -out.x);
      return [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([u, v]) => {
        const o = new THREE.Vector3(...p.pos).addScaledVector(right, (u! * p.width) / 2.05).addScaledVector(out, 0.02);
        o.y += (v! * p.height) / 2.05;
        const hit = solid.raycastFirst(new THREE.Ray(o, out.clone().negate()), THREE.FrontSide);
        return !hit || hit.distance > 0.12 || hit.distance < 0.03;
      });
    });
    expect(bad.map((p) => `${p.pos} art ${p.art}`)).toEqual([]);
  });
});
