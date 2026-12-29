/**
 * Carves rooms out of solid stone. A thick-walled building is easier to get
 * right this way round: say where the stone is, then where it is hollow, and
 * every wall, reveal, floor and ceiling is simply where the two meet. Nothing
 * can overlap, stick out or leave a gap.
 */
export type V3 = [number, number, number];
export interface Area { min: V3; max: V3 }

/** A hollow: a room, a doorway, a window. Its faces belong to `room`. */
export interface Hollow<S extends string> extends Area {
  room: string;
  wall: S;
  floor: S;
  ceiling: S;
}

export interface Face<S extends string> {
  room: string;
  surface: S;
  /** Anticlockwise, seen from the hollow side. */
  corners: [V3, V3, V3, V3];
}

const unique = (list: number[]): number[] => {
  const out: number[] = [];
  for (const v of [...list].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1]! > 1e-5) out.push(v);
  return out;
};

const index = (cuts: number[], v: number): number => {
  let best = 0;
  for (let i = 1; i < cuts.length; i++) if (Math.abs(cuts[i]! - v) < Math.abs(cuts[best]! - v)) best = i;
  return best;
};

/**
 * `masses` are stone; `hollows` are cut out of them, later ones over earlier.
 * `open` is what lies outside. Faces of the stone below `ground` that look
 * outwards are left out, because they are underground.
 */
export function carve<S extends string>(masses: readonly Area[], hollows: readonly Hollow<S>[], open: Omit<Hollow<S>, 'min' | 'max'>, ground: number): { faces: Face<S>[]; solids: Area[] } {
  const all = [...masses, ...hollows];
  const cuts = [0, 1, 2].map((k) => unique(all.flatMap((a) => [a.min[k]!, a.max[k]!])));
  const [nx, ny, nz] = cuts.map((c) => c.length - 1) as V3;
  // -1 is stone, 0 the open air, and the rest are hollows.
  const cell = new Int16Array(nx * ny * nz);
  const at = (x: number, y: number, z: number) => (y * nz + z) * nx + x;
  const fill = (a: Area, v: number) => {
    const lo = a.min.map((p, k) => index(cuts[k]!, p)), hi = a.max.map((p, k) => index(cuts[k]!, p));
    for (let y = lo[1]!; y < hi[1]!; y++) for (let z = lo[2]!; z < hi[2]!; z++) for (let x = lo[0]!; x < hi[0]!; x++) cell[at(x, y, z)] = v;
  };
  masses.forEach((m) => fill(m, -1));
  hollows.forEach((h, i) => fill(h, i + 1));
  const get = (p: V3) => (p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= nx || p[1] >= ny || p[2] >= nz ? 0 : cell[at(...p)]!);

  const faces: Face<S>[] = [];
  const count: V3 = [nx, ny, nz];
  for (let axis = 0; axis < 3; axis++) {
    const u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1;
    for (const dir of [1, -1] as const) {
      // The face lies between stone at `i` and a hollow at `i + dir`.
      for (let i = 0; i < count[axis]!; i++) {
        const key: (string | null)[] = new Array<string | null>(count[u]! * count[v]!).fill(null);
        for (let b = 0; b < count[v]!; b++) {
          for (let a = 0; a < count[u]!; a++) {
            const p: V3 = [0, 0, 0];
            p[axis] = i; p[u] = a; p[v] = b;
            if (get(p) !== -1) continue;
            const q: V3 = [...p];
            q[axis] = i + dir;
            const owner = get(q);
            if (owner === -1) continue;
            const h = owner === 0 ? open : hollows[owner - 1]!;
            if (owner === 0) {
              const top = axis === 1 ? cuts[1]![dir === 1 ? i + 1 : i]! : cuts[1]![p[1] + 1]!;
              if (top <= ground + 1e-5) continue;
            }
            key[b * count[u]! + a] = `${h.room}|${axis === 1 ? (dir === 1 ? h.floor : h.ceiling) : h.wall}`;
          }
        }
        const plane = cuts[axis]![dir === 1 ? i + 1 : i]!;
        for (let b = 0; b < count[v]!; b++) {
          for (let a = 0; a < count[u]!; a++) {
            const k = key[b * count[u]! + a];
            if (!k) continue;
            let a1 = a + 1, b1 = b + 1;
            while (a1 < count[u]! && key[b * count[u]! + a1] === k) a1++;
            for (; b1 < count[v]!; b1++) {
              let whole = true;
              for (let c = a; c < a1 && whole; c++) whole = key[b1 * count[u]! + c] === k;
              if (!whole) break;
            }
            for (let d = b; d < b1; d++) for (let c = a; c < a1; c++) key[d * count[u]! + c] = null;
            const u0 = cuts[u]![a]!, u1 = cuts[u]![a1]!, v0 = cuts[v]![b]!, v1 = cuts[v]![b1]!;
            const point = (s: number, t: number): V3 => {
              const p: V3 = [0, 0, 0];
              p[axis] = plane; p[u] = s; p[v] = t;
              return p;
            };
            const [room, surface] = k.split('|') as [string, S];
            // Which way round is outwards depends on the axis: z faces run x then y, the others the opposite.
            const forward = (axis === 2) === (dir === 1);
            faces.push({
              room, surface,
              corners: forward ? [point(u0, v0), point(u1, v0), point(u1, v1), point(u0, v1)] : [point(u1, v0), point(u0, v0), point(u0, v1), point(u1, v1)],
            });
          }
        }
      }
    }
  }

  // The stone itself, as few boxes as a simple sweep finds.
  const solids: Area[] = [];
  const left = Uint8Array.from(cell, (c) => (c === -1 ? 1 : 0));
  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        if (!left[at(x, y, z)]) continue;
        let x1 = x + 1, z1 = z + 1, y1 = y + 1;
        const free = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number) => {
          for (let j = ya; j < yb; j++) for (let k = za; k < zb; k++) for (let i = xa; i < xb; i++) if (!left[at(i, j, k)]) return false;
          return true;
        };
        while (x1 < nx && left[at(x1, y, z)]) x1++;
        while (z1 < nz && free(x, x1, y, y + 1, z1, z1 + 1)) z1++;
        while (y1 < ny && free(x, x1, y1, y1 + 1, z, z1)) y1++;
        for (let j = y; j < y1; j++) for (let k = z; k < z1; k++) for (let i = x; i < x1; i++) left[at(i, j, k)] = 0;
        solids.push({ min: [cuts[0]![x]!, cuts[1]![y]!, cuts[2]![z]!], max: [cuts[0]![x1]!, cuts[1]![y1]!, cuts[2]![z1]!] });
      }
    }
  }
  return { faces, solids };
}
