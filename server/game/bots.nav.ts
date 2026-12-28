/**
 * Navigation for bots. Samples the collision world on a grid, so it works the
 * same on built-in maps and on imported triangle maps, and knows about ramps,
 * steps, upper floors, ledges to drop from and low things to jump onto.
 */
import { MAX_SLOPE_COS, PERSON, STEP_HEIGHT } from '../../shared/constants.ts';
import type { CollisionWorld } from '../../shared/physics/index.ts';
import type { LoadedMap, Vec3 } from '../../shared/types.ts';
import type { NavGrid } from '../contracts.ts';

const TARGET_CELL = 0.5;
const MAX_CELLS = 48_000;
const MAX_LAYERS = 4;
const WALK = 1, JUMP = 2, DROP = 3;
/** Orthogonal neighbours first, then diagonals. */
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
];
const MAX_JUMP_UP = 1.05;
const MAX_DROP = 3;
const SLOPE_TAN = Math.sqrt(1 - MAX_SLOPE_COS * MAX_SLOPE_COS) / MAX_SLOPE_COS;
const DOWN: Vec3 = [0, -1, 0], UP: Vec3 = [0, 1, 0];

/** The grid, with a few extras the bots in this folder may use. */
export interface BotNav extends NavGrid {
  readonly cell: number;
  readonly nodeCount: number;
  /** Nearest standable point that can be reached from a spawn, or null. */
  snap(pos: readonly number[]): Vec3 | null;
}

/** How long a sliced build may hold up the server before others get a turn. */
const SLICE_MS = 4;

/** Builds the grid in one go. */
export function buildNav(world: CollisionWorld, map: LoadedMap): BotNav {
  const work = navSteps(world, map);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** The same grid, built in short slices so that other rooms keep running. Null once `stale()` is true. */
export async function buildNavSliced(world: CollisionWorld, map: LoadedMap, stale: () => boolean): Promise<BotNav | null> {
  const work = navSteps(world, map);
  let since = performance.now();
  while (!stale()) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - since < SLICE_MS) continue;
    await new Promise<void>((resume) => setImmediate(resume));
    since = performance.now();
  }
  return null;
}

/** The build itself. It yields wherever it may be interrupted, well under a millisecond apart on most maps. */
function* navSteps(world: CollisionWorld, map: LoadedMap): Generator<void, BotNav, void> {
  const { min, max } = map.def.bounds;
  const spanX = Math.max(1, max[0] - min[0]), spanZ = Math.max(1, max[2] - min[2]);
  const cell = Math.max(TARGET_CELL, Math.sqrt((spanX * spanZ) / MAX_CELLS));
  const nx = Math.max(1, Math.ceil(spanX / cell)), nz = Math.max(1, Math.ceil(spanZ / cell));
  const top = max[1] + 0.5;
  const bottom = Math.max(min[1], map.def.killY) - 0.5;

  const cellNodes = new Int32Array(nx * nz * MAX_LAYERS).fill(-1);
  const nodeX: number[] = [], nodeY: number[] = [], nodeZ: number[] = [];
  const nodeIx: number[] = [], nodeIz: number[] = [];

  const canStand = (x: number, y: number, z: number, ny: number): boolean => {
    // The underside of a thin slab is no floor, though a capsule raised by a step would fit on top of it.
    if (world.raycast([x, y + 0.01, z], UP, 1)) return false;
    // A capsule on a slope rests a little above the surface point under its centre.
    const lift = 0.03 + PERSON.radius * (1 / Math.max(ny, MAX_SLOPE_COS) - 1);
    return world.fits([x, y + lift, z], PERSON)
      || world.fits([x, y + 0.25, z], PERSON)
      || world.fits([x, y + STEP_HEIGHT + 0.05, z], PERSON);
  };

  // ---- 1. Find every floor level in every cell.
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      if (ix % 32 === 0) yield;
      const x = min[0] + (ix + 0.5) * cell, z = min[2] + (iz + 0.5) * cell;
      let from = top, layers = 0;
      for (let tries = 0; tries < 10 && layers < MAX_LAYERS && from > bottom; tries++) {
        const hit = world.raycast([x, from, z], DOWN, from - bottom);
        if (!hit) break;
        const y = hit.point[1];
        if (hit.normal[1] >= MAX_SLOPE_COS && canStand(x, y, z, hit.normal[1])) {
          const id = nodeX.length;
          nodeX.push(x); nodeY.push(y); nodeZ.push(z); nodeIx.push(ix); nodeIz.push(iz);
          cellNodes[(iz * nx + ix) * MAX_LAYERS + layers++] = id;
        }
        from = y - 0.05;
      }
    }
  }
  const n = nodeX.length;
  const nb = new Int32Array(n * 8).fill(-1);
  const kind = new Uint8Array(n * 8);

  const clear = (ax: number, az: number, bx: number, bz: number, y: number): boolean => {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    return world.raycast([ax, y, az], [dx / len, 0, dz / len], len) === null;
  };

  /** Decides how node `a` connects to the cell in direction `d`. */
  const link = (a: number, d: number, reach = 1): void => {
    const [dx, dz] = DIRS[d]!;
    const ix = nodeIx[a]! + dx * reach, iz = nodeIz[a]! + dz * reach;
    if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return;
    const ax = nodeX[a]!, ay = nodeY[a]!, az = nodeZ[a]!;
    const len = cell * Math.hypot(dx, dz) * reach;
    const base = (iz * nx + ix) * MAX_LAYERS;
    let best = -1, bestDy = Infinity;
    for (let l = 0; l < MAX_LAYERS; l++) {
      const b = cellNodes[base + l]!;
      if (b < 0) break;
      const dy = Math.abs(nodeY[b]! - ay);
      if (dy < bestDy) { best = b; bestDy = dy; }
    }
    if (best < 0) return;
    const diagonal = d >= 4;
    const set = (b: number, k: number) => { nb[a * 8 + d] = b; kind[a * 8 + d] = k; };

    if (bestDy <= STEP_HEIGHT + 0.02 && reach > 1) return;
    if (bestDy <= 0.05) { // level floor: both capsules fit, so nothing thin stands between
      set(best, WALK);
      return;
    }
    const bx = nodeX[best]!, by = nodeY[best]!, bz = nodeZ[best]!;
    const high = Math.max(ay, by);
    const open = () => clear(ax, az, bx, bz, high + 0.5) && clear(ax, az, bx, bz, high + 1.5);
    if (bestDy <= STEP_HEIGHT + 0.02) {
      if (open()) set(best, WALK);
      return;
    }
    if (reach === 1 && bestDy <= len * SLOPE_TAN + 0.02) { // maybe one continuous slope
      const mid = world.raycast([(ax + bx) / 2, high + 0.3, (az + bz) / 2], DOWN, bestDy + 0.8);
      if (mid && mid.normal[1] >= MAX_SLOPE_COS && Math.abs(mid.point[1] - (ay + by) / 2) < 0.12 && open()) {
        set(best, WALK);
        return;
      }
    }
    if (diagonal) return;
    if (by > ay) {
      if (bestDy <= MAX_JUMP_UP && open() && world.raycast([ax, ay + 0.5, az], [0, 1, 0], by - ay + 1.3) === null) {
        set(best, JUMP);
      }
      return;
    }
    // Stepping off a ledge: land on the first floor below, with nothing in the way.
    let land = -1;
    for (let l = 0; l < MAX_LAYERS; l++) {
      const b = cellNodes[base + l]!;
      if (b < 0) break;
      if (nodeY[b]! < ay - STEP_HEIGHT && (land < 0 || nodeY[b]! > nodeY[land]!)) land = b;
    }
    if (land < 0 || ay - nodeY[land]! > MAX_DROP) return;
    if (!clear(ax, az, bx, bz, ay + 0.5) || !clear(ax, az, bx, bz, ay + 1.5)) return;
    const under = world.raycast([bx, ay + 0.3, bz], DOWN, ay - nodeY[land]! + 1);
    if (under && Math.abs(under.point[1] - nodeY[land]!) < 0.15) set(land, DROP);
  };

  // ---- 2. Connect neighbours. Diagonals only where both straight moves work, so paths never cut corners.
  // A capsule cannot stand right beside a ledge or a block, so jumps and drops may also span two cells.
  for (let a = 0; a < n; a++) {
    if (a % 32 === 0) yield;
    for (let d = 0; d < 4; d++) {
      link(a, d);
      if (kind[a * 8 + d] === 0) link(a, d, 2);
    }
  }
  for (let a = 0; a < n; a++) {
    if (a % 32 === 0) yield;
    for (let d = 4; d < 8; d++) {
      const [dx, dz] = DIRS[d]!;
      const sx = dx > 0 ? 0 : 2, sz = dz > 0 ? 1 : 3;
      if (kind[a * 8 + sx] !== WALK || kind[a * 8 + sz] !== WALK) continue;
      link(a, d);
      if (kind[a * 8 + d] !== WALK) { nb[a * 8 + d] = -1; kind[a * 8 + d] = 0; }
    }
  }
  /** True when a node has free floor on every side, so standing anywhere in its cell is safe. */
  const roomy = new Uint8Array(n);
  for (let a = 0; a < n; a++) {
    let all = 1;
    for (let d = 0; d < 8; d++) if (kind[a * 8 + d] !== WALK) { all = 0; break; }
    roomy[a] = all;
  }

  yield;
  // ---- 3. Keep what can be reached from the spawns.
  const nearest = (pos: readonly number[], mainOnly: boolean): number => {
    const px = pos[0] ?? 0, py = pos[1] ?? 0, pz = pos[2] ?? 0;
    const cx = Math.floor((px - min[0]) / cell), cz = Math.floor((pz - min[2]) / cell);
    const reach = Math.ceil(3 / cell);
    let best = -1, bestCost = Infinity;
    for (let iz = Math.max(0, cz - reach); iz <= Math.min(nz - 1, cz + reach); iz++) {
      for (let ix = Math.max(0, cx - reach); ix <= Math.min(nx - 1, cx + reach); ix++) {
        const base = (iz * nx + ix) * MAX_LAYERS;
        for (let l = 0; l < MAX_LAYERS; l++) {
          const b = cellNodes[base + l]!;
          if (b < 0) break;
          if (mainOnly && !main[b]) continue;
          const dy = (nodeY[b]! - py) * 3;
          const cost = (nodeX[b]! - px) ** 2 + (nodeZ[b]! - pz) ** 2 + dy * dy;
          if (cost < bestCost) { best = b; bestCost = cost; }
        }
      }
    }
    return best;
  };

  let main = new Uint8Array(n);
  {
    const queue: number[] = [];
    for (const s of [...map.def.spawns.props, ...map.def.spawns.hunters]) {
      const a = nearest(s.pos, false);
      if (a >= 0 && !main[a]) { main[a] = 1; queue.push(a); }
    }
    for (let q = 0; q < queue.length; q++) {
      const a = queue[q]!;
      for (let d = 0; d < 8; d++) {
        const b = nb[a * 8 + d]!;
        if (b >= 0 && !main[b]) { main[b] = 1; queue.push(b); }
      }
    }
    if (queue.length === 0) main = new Uint8Array(n).fill(1);
  }
  yield;
  const mainList: number[] = [], roomyList: number[] = [];
  for (let a = 0; a < n; a++) {
    if (!main[a]) continue;
    mainList.push(a);
    if (roomy[a]) roomyList.push(a);
  }

  // ---- 4. A* with a binary heap. Scratch arrays are reused between searches.
  const g = new Float32Array(n), cameFrom = new Int32Array(n);
  const seen = new Uint32Array(n), closed = new Uint32Array(n);
  let stamp = 0;
  const heapNode: number[] = [], heapF: number[] = [];
  const push = (node: number, f: number) => {
    let i = heapNode.length;
    heapNode.push(node); heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p]! <= f) break;
      heapNode[i] = heapNode[p]!; heapF[i] = heapF[p]!;
      i = p;
    }
    heapNode[i] = node; heapF[i] = f;
  };
  const pop = (): number => {
    const first = heapNode[0]!;
    const node = heapNode.pop()!, f = heapF.pop()!;
    const size = heapNode.length;
    if (size > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= size) break;
        if (c + 1 < size && heapF[c + 1]! < heapF[c]!) c++;
        if (heapF[c]! >= f) break;
        heapNode[i] = heapNode[c]!; heapF[i] = heapF[c]!;
        i = c;
      }
      heapNode[i] = node; heapF[i] = f;
    }
    return first;
  };

  const search = (start: number, goal: number): number[] | null => {
    stamp++;
    heapNode.length = 0; heapF.length = 0;
    const gx = nodeIx[goal]!, gz = nodeIz[goal]!;
    const h = (a: number) => {
      const dx = Math.abs(nodeIx[a]! - gx), dz = Math.abs(nodeIz[a]! - gz);
      return cell * (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz));
    };
    g[start] = 0; seen[start] = stamp; cameFrom[start] = -1;
    push(start, h(start));
    while (heapNode.length > 0) {
      const a = pop();
      if (a === goal) {
        const out: number[] = [];
        for (let c = goal; c >= 0; c = cameFrom[c]!) out.push(c);
        return out.reverse();
      }
      if (closed[a] === stamp) continue;
      closed[a] = stamp;
      for (let d = 0; d < 8; d++) {
        const b = nb[a * 8 + d]!;
        if (b < 0 || closed[b] === stamp) continue;
        const k = kind[a * 8 + d]!;
        let cost = cell * (d < 4 ? 1 : 1.4142);
        if (k === JUMP) cost += 2.5;
        else if (k === DROP) cost += 0.5 + (nodeY[a]! - nodeY[b]!) * 0.3;
        if (!roomy[b]) cost += 0.25; // prefer the middle of the room to scraping along walls
        const total = g[a]! + cost;
        if (seen[b] !== stamp || total < g[b]!) {
          g[b] = total; seen[b] = stamp; cameFrom[b] = a;
          push(b, total + h(b));
        }
      }
    }
    return null;
  };

  /** True when a straight walk from node a to node b stays on open floor. */
  const straight = (a: number, b: number): boolean => {
    const ax = nodeX[a]!, az = nodeZ[a]!, bx = nodeX[b]!, bz = nodeZ[b]!;
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.4));
    let cur = a;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const ix = Math.floor((ax + (bx - ax) * t - min[0]) / cell);
      const iz = Math.floor((az + (bz - az) * t - min[2]) / cell);
      const dx = ix - nodeIx[cur]!, dz = iz - nodeIz[cur]!;
      if (dx === 0 && dz === 0) continue;
      if (Math.abs(dx) > 1 || Math.abs(dz) > 1) return false;
      const d = DIRS.findIndex((v) => v[0] === dx && v[1] === dz);
      if (kind[cur * 8 + d] !== WALK) return false;
      cur = nb[cur * 8 + d]!;
      if (!roomy[cur] && cur !== b) return false;
    }
    return cur === b;
  };

  const at = (a: number): Vec3 => [nodeX[a]!, nodeY[a]!, nodeZ[a]!];

  return {
    cell,
    nodeCount: mainList.length,
    snap(pos) {
      const a = nearest(pos, true);
      return a < 0 ? null : at(a);
    },
    path(from, to) {
      const start = nearest(from, true), goal = nearest(to, true);
      if (start < 0 || goal < 0) return null;
      const nodes = search(start, goal);
      if (!nodes) return null;
      // Pull the path straight wherever the floor between two points is open.
      const keep: number[] = [nodes[0]!];
      let anchor = 0;
      while (anchor < nodes.length - 1) {
        let next = anchor + 1;
        const limit = Math.min(nodes.length - 1, anchor + 60);
        for (let j = anchor + 2; j <= limit; j++) {
          if (straight(nodes[anchor]!, nodes[j]!)) next = j;
          else if (j - next > 6) break;
        }
        keep.push(nodes[next]!);
        anchor = next;
      }
      const out = keep.map(at);
      // Finish on the exact spot asked for when it lies on the last node's floor.
      const last = out[out.length - 1]!;
      const tx = to[0] ?? 0, ty = to[1] ?? 0, tz = to[2] ?? 0;
      const off = Math.hypot(tx - last[0], tz - last[2]);
      if (off > 0.05 && off < cell * 0.75 && Math.abs(ty - last[1]) < 0.5 && roomy[goal]) out.push([tx, last[1], tz]);
      return out;
    },
    randomPoint(rng) {
      const list = roomyList.length > 0 ? roomyList : mainList;
      if (list.length === 0) {
        const s = map.def.spawns.props[0] ?? map.def.spawns.hunters[0];
        return s ? [...s.pos] : [0, 0, 0];
      }
      return at(list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!);
    },
  };
}
