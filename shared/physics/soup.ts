/** Gathers everything solid in a round into one triangle list. */
import { partGeometry } from '../geometry.ts';
import { getProp } from '../props/catalog.ts';
import type { ActiveProp, LoadedMap } from '../types.ts';
import { sinCos } from './trig.ts';

export interface Soup {
  /** World-space xyz, 9 numbers per triangle. */
  positions: Float32Array;
  /** Per triangle: index in MapDef.props, or -1 for map geometry. */
  propIndex: Int32Array;
  count: number;
}

// Corners are numbered x + 2y + 4z; every face winds outwards.
const BOX_TRIS = [
  0, 2, 3, 0, 3, 1, // -Z
  4, 5, 7, 4, 7, 6, // +Z
  0, 4, 6, 0, 6, 2, // -X
  1, 3, 7, 1, 7, 5, // +X
  0, 1, 5, 0, 5, 4, // bottom
  2, 6, 7, 2, 7, 3, // top
];

/**
 * Imported maps can carry over a million triangles, so this writes straight
 * into typed arrays sized up front instead of growing plain arrays.
 */
export function buildSoup(map: LoadedMap, active: readonly ActiveProp[]): Soup {
  const pieceArrays: ArrayLike<number>[] = [];
  let max = 0;
  for (const piece of map.def.pieces) {
    if (piece.solid === false) continue;
    const g = partGeometry(piece);
    const arr = g.getAttribute('position').array;
    pieceArrays.push(arr);
    max += Math.floor(arr.length / 9);
    g.dispose();
  }
  const imported = map.triangles;
  if (imported) max += Math.floor(imported.length / 9);
  max += active.length * 12;

  const positions = new Float32Array(max * 9);
  const propIndex = new Int32Array(max);
  let count = 0;

  const pushTri = (v: ArrayLike<number>, o: number, index: number) => {
    // Written first so the area test sees the float32 values collision will use.
    const w = count * 9;
    for (let i = 0; i < 9; i++) positions[w + i] = v[o + i]!;
    const ax = positions[w]!, ay = positions[w + 1]!, az = positions[w + 2]!;
    const ux = positions[w + 3]! - ax, uy = positions[w + 4]! - ay, uz = positions[w + 5]! - az;
    const wx = positions[w + 6]! - ax, wy = positions[w + 7]! - ay, wz = positions[w + 8]! - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (!(nx * nx + ny * ny + nz * nz > 1e-14)) return; // degenerate, NaN or infinite
    propIndex[count++] = index;
  };

  for (const arr of pieceArrays) {
    for (let o = 0; o + 8 < arr.length; o += 9) pushTri(arr, o, -1);
  }
  if (imported) {
    for (let o = 0; o + 8 < imported.length; o += 9) pushTri(imported, o, -1);
  }

  const sc: [number, number] = [0, 0];
  const corners = new Float64Array(24);
  const tri = new Float64Array(9);
  for (const placed of active) {
    const def = getProp(map, placed.prop);
    if (!def) continue;
    const [sx, sy, sz] = def.size;
    sinCos(placed.yaw, sc);
    const [s, c] = sc;
    for (let i = 0; i < 8; i++) {
      const lx = (i & 1 ? 0.5 : -0.5) * sx;
      const lz = (i & 4 ? 0.5 : -0.5) * sz;
      // Same rotation as yawOffset in shared/geometry.ts.
      corners[i * 3] = placed.pos[0] + lx * c + lz * s;
      corners[i * 3 + 1] = placed.pos[1] + (i & 2 ? sy : 0);
      corners[i * 3 + 2] = placed.pos[2] - lx * s + lz * c;
    }
    for (let t = 0; t < BOX_TRIS.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const ci = BOX_TRIS[t + k]! * 3;
        tri[k * 3] = corners[ci]!;
        tri[k * 3 + 1] = corners[ci + 1]!;
        tri[k * 3 + 2] = corners[ci + 2]!;
      }
      pushTri(tri, 0, placed.index);
    }
  }

  return { positions: positions.subarray(0, count * 9), propIndex: propIndex.subarray(0, count), count };
}
