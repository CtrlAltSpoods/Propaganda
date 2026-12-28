/** Walks a grid over every floor of the harbour, for the map's tests. */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { STEP_HEIGHT } from '../shared/constants.ts';
import { partGeometry } from '../shared/geometry.ts';
import { harbour } from '../shared/maps/harbour.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { Collider, Part, PropPlacement, Vec3 } from '../shared/types.ts';

const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const CELL = 0.25;
/** Just under the lowest ceiling of an upper floor, so roofs are left out. */
const TOP = 6.9;

export const sizeOf = (p: PropPlacement): Vec3 => getProp(harbour, p.prop)!.size;

export function bvhOf(parts: Part[]): MeshBVH {
  const xyz: number[] = [];
  for (const p of parts) for (const v of partGeometry(p).getAttribute('position').array) xyz.push(v);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  return new MeshBVH(g);
}

/** A prop as the box players bump into. */
export function solidBox(p: PropPlacement): Part {
  const size = sizeOf(p);
  return { shape: 'box', size, pos: [p.pos[0], p.pos[1] + size[1] / 2, p.pos[2]], rot: [0, p.yaw, 0], color: '#fff' };
}

export function dropTo(bvh: MeshBVH, x: number, y: number, z: number): number {
  const hit = bvh.raycastFirst(new THREE.Ray(new THREE.Vector3(x, y, z), DOWN), THREE.DoubleSide);
  return hit ? hit.point.y : -Infinity;
}

export const solids = harbour.pieces.filter((p) => p.solid !== false);

export interface Walk {
  /** Index of the cell nearest a point, or -1 where nobody can stand. */
  find(p: Vec3): number;
  /** Cells reachable from the start when able to climb `climb`. */
  reach(climb: number): Set<number>;
  /** Cells from which the start can be reached. */
  back(climb: number): Set<number>;
  at(cell: number): string;
  count: number;
}

/** Every place `who` can stand with all props out, and how the places connect. */
export function walk(who: Collider, start: Vec3): Walk {
  const world = bvhOf([...solids, ...harbour.props.map(solidBox)]);
  const [x0, , z0] = harbour.bounds.min, [x1, , z1] = harbour.bounds.max;
  const nx = Math.round((x1 - x0) / CELL), nz = Math.round((z1 - z0) / CELL);
  const cells: Vec3[] = [], columns: number[][] = [];
  const point = new THREE.Vector3(), near = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  for (let i = 0; i < nx * nz; i++) {
    const x = x0 + ((i % nx) + 0.5) * CELL, z = z0 + (Math.floor(i / nx) + 0.5) * CELL;
    const column: number[] = [];
    for (const h of world.raycast(new THREE.Ray(new THREE.Vector3(x, TOP, z), DOWN), THREE.DoubleSide)) {
      const y = h.point.y;
      if (y < harbour.bounds.min[1] || Math.abs(h.face!.normal.y) < 0.6 || column.some((c) => Math.abs(cells[c]![1] - y) < 0.02)) continue;
      const up = world.raycastFirst(new THREE.Ray(new THREE.Vector3(x, y + 0.01, z), UP), THREE.DoubleSide);
      // Too low, or inside something solid (the first face above looks up, away from us).
      if (up && (up.distance < who.height || up.face!.normal.y > 0.01)) continue;
      // Steps and slopes may touch the lowest part of the capsule.
      const low = y + who.radius + Math.min(STEP_HEIGHT, who.height - 2 * who.radius), high = y + who.height - who.radius;
      let free = true;
      for (let c = low; free; c = Math.min(c + who.radius, high)) {
        near.distance = Infinity;
        if (world.closestPointToPoint(point.set(x, c, z), near, 0, who.radius)) free = near.distance >= who.radius - 0.01;
        if (c >= high - 1e-6) break;
      }
      if (!free) continue;
      column.push(cells.length);
      cells.push([x, y, z]);
    }
    columns.push(column);
  }

  /** Steps between neighbours: from, to, rise. */
  const steps: [number, number, number][] = [];
  columns.forEach((column, i) => {
    for (const j of [i + 1, i - 1, i + nx, i - nx]) {
      if (j < 0 || j >= columns.length || (Math.abs(j - i) === 1 && Math.floor(i / nx) !== Math.floor(j / nx))) continue;
      for (const a of column) for (const b of columns[j]!) {
        const rise = cells[b]![1] - cells[a]![1];
        if (rise > 1.35) continue;
        // Dropping or jumping needs open air above the lower floor.
        const lower = rise < 0 ? cells[b]! : cells[a]!, top = Math.max(cells[a]![1], cells[b]![1]);
        if (Math.abs(rise) > STEP_HEIGHT && dropTo(world, lower[0], top + 0.1, lower[2]) > lower[1] + 0.05) continue;
        steps.push([a, b, rise]);
      }
    }
  });

  const flood = (climb: number, backwards: boolean): Set<number> => {
    const edges: number[][] = cells.map(() => []);
    for (const [a, b, rise] of steps) if (rise <= climb) edges[backwards ? b : a]!.push(backwards ? a : b);
    const seen = new Set([find(start)]);
    for (const c of seen) for (const n of edges[c]!) seen.add(n);
    return seen;
  };
  const find = (p: Vec3): number => {
    let best = -1, distance = 0.6;
    cells.forEach((c, k) => {
      const d = Math.hypot(c[0] - p[0], (c[1] - p[1]) * 3, c[2] - p[2]);
      if (d < distance) [best, distance] = [k, d];
    });
    return best;
  };
  return {
    find, count: cells.length,
    reach: (climb) => flood(climb, false),
    back: (climb) => flood(climb, true),
    at: (c) => cells[c]!.map((v) => v.toFixed(1)).join(' '),
  };
}
