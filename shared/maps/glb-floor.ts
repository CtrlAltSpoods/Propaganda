/**
 * Finds floor to stand on in raw triangles. Used to drop spawn markers onto the
 * ground, and to place spawns and props in maps that have none.
 */
import type { Vec3 } from '../types.ts';

const HEADROOM = 2;
const FLAT = 0.7;
/** Work allowance in point tests, so that a hostile file cannot stall the server. Counted, not timed: both sides must agree. */
const MAX_TESTS = 300_000_000;

export interface FloorSpot {
  pos: Vec3;
  /** Flat enough to put furniture on. */
  level: boolean;
}

interface Hit {
  y: number;
  /** Vertical part of the surface normal: 1 faces up, -1 faces down. */
  up: number;
}

/** Visits every (triangle, point) pair whose footprints, grown by `margin`, overlap. */
function eachNear(
  tris: Float32Array, points: readonly (readonly [number, number])[], margin: number,
  visit: (t: number, point: number) => void,
): void {
  const order = points.map((_, i) => i).sort((a, b) => points[a]![0] - points[b]![0] || a - b);
  const xs = Float64Array.from(order, (i) => points[i]![0]);
  let tests = 0;
  for (let t = 0; t < tris.length; t += 9) {
    const x0 = Math.min(tris[t]!, tris[t + 3]!, tris[t + 6]!) - margin, x1 = Math.max(tris[t]!, tris[t + 3]!, tris[t + 6]!) + margin;
    const z0 = Math.min(tris[t + 2]!, tris[t + 5]!, tris[t + 8]!) - margin, z1 = Math.max(tris[t + 2]!, tris[t + 5]!, tris[t + 8]!) + margin;
    let lo = 0, hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid]! < x0) lo = mid + 1;
      else hi = mid;
    }
    for (; lo < xs.length && xs[lo]! <= x1; lo++) {
      if (++tests > MAX_TESTS) return;
      const i = order[lo]!, z = points[i]![1];
      if (z >= z0 && z <= z1) visit(t, i);
    }
  }
}

/** Surfaces directly above and below each point, lowest first. */
function columns(tris: Float32Array, points: readonly (readonly [number, number])[]): Hit[][] {
  const hits: Hit[][] = points.map(() => []);
  eachNear(tris, points, 0, (t, i) => {
    const [px, pz] = points[i]!;
    const ax = tris[t]!, ay = tris[t + 1]!, az = tris[t + 2]!;
    const ux = tris[t + 3]! - ax, uy = tris[t + 4]! - ay, uz = tris[t + 5]! - az;
    const vx = tris[t + 6]! - ax, vy = tris[t + 7]! - ay, vz = tris[t + 8]! - az;
    const ny = uz * vx - ux * vz;
    if (Math.abs(ny) < 1e-12) return;
    const dx = px - ax, dz = pz - az;
    const b = (dz * vx - dx * vz) / ny, c = (uz * dx - ux * dz) / ny;
    if (b < -1e-9 || c < -1e-9 || b + c > 1 + 1e-9) return;
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    hits[i]!.push({ y: ay + b * uy + c * vy, up: ny / Math.sqrt(nx * nx + ny * ny + nz * nz) });
  });
  for (const h of hits) h.sort((p, q) => p.y - q.y || p.up - q.up);
  return hits;
}

/** Height of the floor under each marker (a little above it is allowed), or null. */
export function floorsUnder(tris: Float32Array, markers: readonly Vec3[]): (number | null)[] {
  return columns(tris, markers.map((m) => [m[0], m[2]] as const)).map((hits, i) => {
    const y = markers[i]![1];
    const below = hits.filter((h) => Math.abs(h.up) >= 0.6 && h.y <= y + 0.5 && h.y >= y - 30);
    return below.length > 0 ? below[below.length - 1]!.y : null;
  });
}

/** Whether a triangle touches an upright box (separating axis test). */
function touchesBox(tris: Float32Array, t: number, c: Vec3, h: Vec3): boolean {
  const v: number[] = [];
  for (let i = 0; i < 9; i++) v.push(tris[t + i]! - c[i % 3]!);
  const apart = (x: number, y: number, z: number) => {
    const p = v[0]! * x + v[1]! * y + v[2]! * z, q = v[3]! * x + v[4]! * y + v[5]! * z, r = v[6]! * x + v[7]! * y + v[8]! * z;
    const reach = h[0] * Math.abs(x) + h[1] * Math.abs(y) + h[2] * Math.abs(z);
    return Math.min(p, q, r) > reach || Math.max(p, q, r) < -reach;
  };
  if (apart(1, 0, 0) || apart(0, 1, 0) || apart(0, 0, 1)) return false;
  const e: Vec3[] = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 3, b = ((k + 1) % 3) * 3;
    const [x, y, z] = [v[b]! - v[a]!, v[b + 1]! - v[a + 1]!, v[b + 2]! - v[a + 2]!];
    if (apart(0, z, -y) || apart(-z, 0, x) || apart(y, -x, 0)) return false;
    e.push([x, y, z]);
  }
  const [a, b] = e as [Vec3, Vec3, Vec3];
  return !apart(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
}

/**
 * Open floor across the map: the largest connected area with headroom and space
 * around each spot, so nobody starts on a roof or inside a wall.
 */
export function openFloor(tris: Float32Array, min: Vec3, max: Vec3): FloorSpot[] {
  const step = Math.max(0.6, Math.max(max[0] - min[0], max[2] - min[2]) / 128);
  const w = Math.max(1, Math.floor((max[0] - min[0]) / step)), d = Math.max(1, Math.floor((max[2] - min[2]) / step));
  const points: [number, number][] = [];
  // Off the exact grid, because models often have edges on round numbers.
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) points.push([min[0] + (x + 0.4871) * step, min[2] + (z + 0.5137) * step]);
  const hits = columns(tris, points);

  // First trust which way surfaces face; if that finds nothing, ignore it.
  for (const strict of [true, false]) {
    const floors: { cell: number; y: number; up: number }[] = [];
    const byCell: number[][] = points.map(() => []);
    hits.forEach((column, cell) => {
      column.forEach((h, k) => {
        if ((strict ? h.up : Math.abs(h.up)) < FLAT) return;
        const above = column.slice(k + 1).find((o) => o.y > h.y + 0.02);
        // Going up, open air ends at a ceiling facing down; a face looking up means this is inside something solid.
        if (above && (above.y < h.y + HEADROOM || (strict && above.up > 0))) return;
        byCell[cell]!.push(floors.length);
        floors.push({ cell, y: h.y, up: Math.abs(h.up) });
      });
    });

    const clear = new Uint8Array(floors.length).fill(1);
    const half: Vec3 = [0.55, 0.6, 0.55];
    eachNear(tris, points, half[0], (t, cell) => {
      for (const f of byCell[cell]!) {
        if (clear[f] && touchesBox(tris, t, [points[cell]![0], floors[f]!.y + 1.15, points[cell]![1]], half)) clear[f] = 0;
      }
    });

    const rise = Math.min(1.5, Math.max(0.5, step));
    const seen = new Uint8Array(floors.length);
    let best: number[] = [];
    let bestY = Infinity;
    for (let start = 0; start < floors.length; start++) {
      if (seen[start] || !clear[start]) continue;
      const area = [start];
      seen[start] = 1;
      let sum = 0;
      for (let i = 0; i < area.length; i++) {
        const { cell, y } = floors[area[i]!]!;
        sum += y;
        const x = cell % w;
        for (const next of [x > 0 ? cell - 1 : -1, x < w - 1 ? cell + 1 : -1, cell - w, cell + w]) {
          for (const f of byCell[next] ?? []) {
            if (seen[f] || !clear[f] || Math.abs(floors[f]!.y - y) > rise) continue;
            seen[f] = 1;
            area.push(f);
          }
        }
      }
      // Of two areas about the same size, prefer the lower: a floor over its roof.
      const y = sum / area.length;
      if (area.length > best.length * 1.25 || (area.length > best.length * 0.8 && y < bestY)) {
        best = area;
        bestY = y;
      }
    }
    if (best.length >= 12) {
      return best.sort((a, b) => a - b).map((f) => {
        const { cell, y, up } = floors[f]!;
        return { pos: [points[cell]![0], y, points[cell]![1]] as Vec3, level: up > 0.985 };
      });
    }
  }
  return [];
}
