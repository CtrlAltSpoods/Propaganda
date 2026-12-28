/**
 * Makes the drawn models of a baked scene simpler for phones, without moving
 * anything a player can touch. The game measures a prop's box and position
 * from its drawn mesh, to the last digit, on the server and on every client,
 * whichever file each has read. So this runs after the coordinates are
 * rounded, only ever leaves corners out, and keeps the outermost ones. The
 * walls are separate COL_ meshes, which it never opens.
 */
import type { Accessor, Document, Node, Primitive } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';

/** Most triangles for a model, by its name without PROP_ or NOCOL_ and the number of the copy. */
export type Budget = (model: string, triangles: number) => number;

/** `PROP_Oak_Chest_OPT.003` is an `Oak_Chest`; walls, floors and markers are null. */
export const modelName = (node: string): string | null => /^(?:PROP|NOCOL)_(.+?)(?:_OPT)?(?:\.\d+)?$/.exec(node)?.[1] ?? null;

const count = (p: Primitive) => p.getIndices()!.getCount() / 3;

/** Every triangle mesh below a node, with where it stands in that node's own space. */
function parts(holder: Node): { prim: Primitive; matrix: number[] }[] {
  const out: { prim: Primitive; matrix: number[] }[] = [];
  const walk = (node: Node, matrix: number[]) => {
    for (const prim of node.getMesh()?.listPrimitives() ?? []) if (prim.getMode() === 4 && prim.getIndices()) out.push({ prim, matrix });
    for (const child of node.listChildren()) walk(child, times(matrix, child.getMatrix()));
  };
  walk(holder, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}

function times(a: ArrayLike<number>, b: ArrayLike<number>): number[] {
  return Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((n, k) => n + a[k * 4 + (i % 4)]! * b[(i >> 2) * 4 + k]!, 0));
}

export async function lighten(doc: Document, budget: Budget): Promise<void> {
  await MeshoptSimplifier.ready;
  // Copies share a mesh, so each is done once. Two models that share one get the larger budget.
  const work = new Map<Primitive, { target: number; matrices: number[][] }>();
  for (const holder of doc.getRoot().getDefaultScene()!.listChildren()) {
    const name = modelName(holder.getName());
    if (!name) continue;
    const found = parts(holder), now = found.reduce((n, p) => n + count(p.prim), 0), share = Math.min(1, budget(name, now) / now);
    for (const { prim, matrix } of found) {
      const w = work.get(prim) ?? { target: 0, matrices: [] };
      w.target = Math.max(w.target, Math.ceil(count(prim) * share));
      if (!w.matrices.some((m) => m.every((v, i) => v === matrix[i]))) w.matrices.push(matrix);
      work.set(prim, w);
    }
  }
  for (const [prim, { target, matrices }] of work) if (target < count(prim)) thin(doc, prim, target, matrices);
}

/** The corners that decide how far a mesh reaches along each axis. */
function outermost(points: Float32Array, matrices: number[][]): Set<number> {
  const keep = new Set<number>(), n = points.length / 3;
  for (const m of matrices) {
    const at = (i: number, axis: number) => m[axis]! * points[i * 3]! + m[4 + axis]! * points[i * 3 + 1]! + m[8 + axis]! * points[i * 3 + 2]!;
    // A flat side has many corners equally far out. Turning a model by its yaw and back leaves an
    // error in the last digit that picks among them by their place along the other level axis.
    // A scan that leans by a hair has one corner farther out than the rest, so that one stays too.
    for (const [axis, other] of [[0, 2], [2, 0], [1, 0]] as const) {
      for (const way of [-1, 1]) {
        let farthest = 0;
        for (let i = 1; i < n; i++) if (way * at(i, axis) > way * at(farthest, axis)) farthest = i;
        const far = way * at(farthest, axis);
        let low = -1, high = -1;
        for (let i = 0; i < n; i++) {
          if (way * at(i, axis) < far - 1e-6) continue;
          if (low < 0 || at(i, other) < at(low, other)) low = i;
          if (high < 0 || at(i, other) > at(high, other)) high = i;
        }
        keep.add(farthest).add(low).add(high);
      }
    }
  }
  return keep;
}

function thin(doc: Document, prim: Primitive, target: number, matrices: number[][]): void {
  const floats = (a: Accessor, width: number) => {
    const out = new Float32Array(a.getCount() * width), el: number[] = [];
    for (let i = 0; i < a.getCount(); i++) for (let k = 0; k < width; k++) out[i * width + k] = a.getElement(i, el)[k]!;
    return out;
  };
  const points = floats(prim.getAttribute('POSITION')!, 3), n = points.length / 3;
  const index = Uint32Array.from(prim.getIndices()!.getArray()!);
  const keep = outermost(points, matrices), lock = new Uint8Array(n);
  for (const i of keep) lock[i] = 1;

  // Bends in the surface and in the picture on it count as error too, so both stay where they were.
  const normal = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0');
  const sides = [...(normal ? [{ from: floats(normal, 3), width: 3, weight: 0.4 }] : []), ...(uv ? [{ from: floats(uv, 2), width: 2, weight: 0.8 }] : [])];
  const width = sides.reduce((w, s) => w + s.width, 0), extra = new Float32Array(n * width);
  for (let i = 0; i < n; i++) {
    let k = i * width;
    for (const s of sides) for (let a = 0; a < s.width; a++) extra[k++] = s.from[i * s.width + a]!;
  }
  const weights = sides.flatMap((s) => new Array<number>(s.width).fill(s.weight));
  const run = (from: Uint32Array, error: number, flags: ('Permissive' | 'Prune')[]) =>
    MeshoptSimplifier.simplifyWithAttributes(from, points, 3, extra, width, weights, lock, target * 3, error, flags)[0];
  // Gently first. A model made of many small or separate pieces needs leave to join them.
  let best = run(index, 0.03, []);
  if (best.length > target * 3 * 1.1) best = run(index, 0.05, ['Permissive', 'Prune']);

  // A corner in no triangle would be left out of the file.
  const used = new Set(best), lost = [...keep].filter((i) => !used.has(i)).flatMap((i) => [i, i, i]);
  const all = lost.length ? Uint32Array.from([...best, ...lost]) : best;
  const [remap, unique] = MeshoptSimplifier.compactMesh(all);
  const buffer = doc.getRoot().listBuffers()[0]!;
  for (const semantic of prim.listSemantics()) {
    const from = prim.getAttribute(semantic)!, size = from.getElementSize(), old = from.getArray()!;
    const array = new (old.constructor as Float32ArrayConstructor)(unique * size);
    for (let i = 0; i < n; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < size; k++) array[remap[i]! * size + k] = old[i * size + k]!;
    prim.setAttribute(semantic, doc.createAccessor().setType(from.getType()).setNormalized(from.getNormalized()).setArray(array).setBuffer(buffer));
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(unique > 65534 ? new Uint32Array(all) : new Uint16Array(all)).setBuffer(buffer));
}
