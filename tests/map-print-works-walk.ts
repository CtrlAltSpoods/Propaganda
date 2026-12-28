/**
 * A rough walker for checking a map's layout without the real physics. It
 * samples the floor on a grid and asks where a capsule can stand and walk.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { partGeometry } from '../shared/geometry.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { Collider, MapDef, PropPlacement, Vec3 } from '../shared/types.ts';

const JUMP = 1.25;

/** Collision triangles for the map, plus the given props as boxes. */
export function buildSolid(map: MapDef, props: readonly PropPlacement[]): MeshBVH {
  const chunks = map.pieces.filter((p) => p.solid !== false)
    .map((p) => partGeometry(p).getAttribute('position').array as Float32Array);
  for (const p of props) {
    const size = getProp(map, p.prop)!.size;
    chunks.push(partGeometry({
      shape: 'box', size, rot: [0, p.yaw, 0], color: '#ffffff', pos: [p.pos[0], p.pos[1] + size[1] / 2, p.pos[2]],
    }).getAttribute('position').array as Float32Array);
  }
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(all, 3));
  return new MeshBVH(g);
}

const ray = new THREE.Ray();

export function firstHit(solid: MeshBVH, from: Vec3, dir: Vec3): { distance: number; normal: THREE.Vector3 } | null {
  ray.origin.set(...from);
  ray.direction.set(...dir).normalize();
  const hit = solid.raycastFirst(ray, THREE.DoubleSide);
  return hit ? { distance: hit.distance, normal: hit.face!.normal } : null;
}

const segment = new THREE.Line3(), sphereBox = new THREE.Box3(), onTri = new THREE.Vector3(), onSeg = new THREE.Vector3();

/** Whether a capsule with its feet at `pos` is clear, allowing for slopes and small ledges. */
export function fits(solid: MeshBVH, x: number, y: number, z: number, c: Collider, skin = 0.04): boolean {
  const r = c.radius - skin, lift = 0.02 + c.radius * 0.25;
  segment.start.set(x, y + lift + c.radius, z);
  segment.end.set(x, y + Math.max(c.height - c.radius, lift + c.radius), z);
  sphereBox.makeEmpty().expandByPoint(segment.start).expandByPoint(segment.end).expandByScalar(r);
  return !solid.shapecast({
    intersectsBounds: (b) => b.intersectsBox(sphereBox),
    intersectsTriangle: (t) => t.closestPointToSegment(segment, onTri, onSeg) < r,
  });
}

export interface Walk {
  nodes: Vec3[];
  /** Node ids that can be walked to from the start without jumping. */
  walked: Set<number>;
  /** Standing places from which no way back to the start was found. */
  trapped: Vec3[];
  nearest(p: Vec3): number;
}

export function walk(map: MapDef, solid: MeshBVH, c: Collider, start: Vec3, cell: number): Walk {
  const { min, max } = map.bounds;
  const nx = Math.floor((max[0] - min[0]) / cell), nz = Math.floor((max[2] - min[2]) / cell);
  const nodes: Vec3[] = [], cells: number[] = [], columns: number[][] = [];
  // Slightly off the round numbers maps are built on, so rays do not run along the edges of faces.
  const cx = (i: number) => min[0] + (i + 0.5) * cell + 0.0137, cz = (j: number) => min[2] + (j + 0.5) * cell + 0.0071;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const column: number[] = [];
      ray.origin.set(cx(i), max[1] + 1, cz(j));
      ray.direction.set(0, -1, 0);
      const hits = solid.raycast(ray, THREE.DoubleSide).map((h) => ({ y: Math.round(h.point.y * 1000) / 1000, up: h.face!.normal.y }));
      // Going up from a point, leaving more solids than are entered means it is inside one.
      const buried = (y: number) => hits.reduce((n, h) => (h.y > y + 0.06 ? n + Math.sign(Math.abs(h.up) < 1e-6 ? 0 : h.up) : n), 0) > 0;
      for (const y of new Set(hits.filter((h) => h.up > 0.64).map((h) => h.y))) {
        if (y > max[1] - 0.8 || buried(y) || !fits(solid, cx(i), y, cz(j), c)) continue;
        column.push(nodes.length);
        cells.push(j * nx + i);
        nodes.push([cx(i), y, cz(j)]);
      }
      columns.push(column);
    }
  }
  const nearest = (p: Vec3) => {
    let best = -1, d = 0.8;
    nodes.forEach((n, i) => {
      const e = Math.hypot(n[0] - p[0], (n[1] - p[1]) * 2, n[2] - p[2]);
      if (e < d) [best, d] = [i, e];
    });
    return best;
  };

  const step = Math.max(0.4, cell);
  const walked = new Set<number>([nearest(start)]);
  const queue = [...walked];
  while (queue.length) {
    const n = queue.pop()!, i = cells[n]! % nx, j = Math.floor(cells[n]! / nx);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (i + di < 0 || i + di >= nx || j + dj < 0 || j + dj >= nz) continue;
      for (const m of columns[(j + dj) * nx + i + di]!) {
        if (!walked.has(m) && Math.abs(nodes[m]![1] - nodes[n]![1]) <= step) {
          walked.add(m);
          queue.push(m);
        }
      }
    }
  }

  // Everywhere else: drop, step or jump, moving through clear air, until somewhere good is reached.
  const good = new Set(walked);
  const exits = (n: number): number[] => {
    const i = cells[n]! % nx, j = Math.floor(cells[n]! / nx), y = nodes[n]![1];
    const out = new Set<number>();
    for (const up of [0.05, 0.45, 0.85, JUMP]) {
      if (up > 0.1 && !fits(solid, cx(i), y + up, cz(j), c)) continue;
      for (let a = 0; a < 16; a++) {
        const dx = Math.cos((a * Math.PI) / 8), dz = Math.sin((a * Math.PI) / 8);
        for (let s = 1; s * cell <= 1.5; s++) {
          const ii = i + Math.round(dx * s), jj = j + Math.round(dz * s);
          if (ii < 0 || ii >= nx || jj < 0 || jj >= nz || !fits(solid, cx(ii), y + up, cz(jj), c)) break;
          const below = columns[jj * nx + ii]!.filter((m) => nodes[m]![1] <= y + up)
            .sort((p, q) => nodes[q]![1] - nodes[p]![1])[0];
          if (below === undefined || below === n) continue;
          if (good.has(below)) return [below];
          out.add(below);
        }
      }
    }
    return [...out];
  };
  let open = nodes.map((_, n) => n).filter((n) => !good.has(n));
  const links = new Map(open.map((n) => [n, exits(n)]));
  for (let changed = true; changed;) {
    const left = open.filter((n) => !links.get(n)!.some((m) => good.has(m)));
    const leaving = open.filter((n) => !left.includes(n));
    leaving.forEach((n) => good.add(n));
    changed = leaving.length > 0;
    open = left;
  }
  return { nodes, walked, trapped: open.map((n) => nodes[n]!), nearest };
}
