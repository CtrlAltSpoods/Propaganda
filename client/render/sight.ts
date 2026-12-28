/**
 * Which rooms of a realistic map can be seen from which. A furnished hotel has
 * far more furniture than a phone can draw at once, and almost all of it is
 * behind walls, so the furniture of rooms that cannot be seen is not drawn.
 *
 * Two rooms see each other if any straight line between a set of points in one
 * and a set in the other misses every wall. The points are many and lie where
 * eyes and furniture are, and the lines are worked through a few at a time
 * after the map has loaded. Until a pair has been worked out it counts as
 * seen, and so does anything this cannot be sure of.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Vec3 } from '../../shared/types.ts';
import { probeDistance, type ProbeSpec } from './probes.ts';

/** For testing: `on` false draws every room; `hurry` works everything out in the first frame. */
export const sightSwitch = { on: true, hurry: false };

/** Points in a room to look from and at: a grid at eye height, one near the floor and a few higher up. */
export function sightPoints(room: ProbeSpec): Vec3[] {
  const h = room.half;
  if (!h) return [room.pos];
  const out: Vec3[] = [];
  const floor = room.pos[1] - h[1], top = room.pos[1] + h[1];
  const inset = (half: number, f: number) => Math.max(0, half - 0.25) * f;
  const layer = (y: number, n: number) => {
    if (y >= top) return;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const fx = n === 1 ? 0 : (i / (n - 1)) * 2 - 1, fz = n === 1 ? 0 : (j / (n - 1)) * 2 - 1;
        out.push([room.pos[0] + inset(h[0], fx), y, room.pos[2] + inset(h[2], fz)]);
      }
    }
  };
  layer(floor + 1.6, 5);
  layer(floor + 0.45, 4);
  layer(floor + 2.4, 3);
  // A hall two floors high is looked into from its galleries.
  for (let y = floor + 4.8; y < top; y += 3.2) layer(y, 4);
  return out;
}

export class Sight {
  private readonly bvh: MeshBVH;
  private readonly points: Vec3[][];
  /** 0 not worked out, 1 seen, 2 hidden; one entry for each pair of rooms. */
  private readonly state: Uint8Array;
  private readonly pairs: [number, number][] = [];
  private next = 0;
  private i = 0;
  private j = 0;
  private readonly ray = new THREE.Ray();

  /** `triangles` are the map's walls and floors: nine numbers a triangle, in world space. */
  constructor(private readonly rooms: readonly ProbeSpec[], triangles: Float32Array) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(triangles, 3));
    this.bvh = new MeshBVH(geo);
    this.points = rooms.map(sightPoints);
    const n = rooms.length;
    this.state = new Uint8Array(n * n);
    for (let a = 0; a < n; a++) {
      this.state[a * n + a] = 1;
      for (let b = a + 1; b < n; b++) {
        // Rooms that touch or overlap are joined by a doorway or are one space: no need to look.
        if (this.gap(a, b) < 0.6) this.set(a, b, 1);
        else this.pairs.push([a, b]);
      }
    }
    // Nearest first: those are the ones a player meets first.
    this.pairs.sort((p, q) => this.gap(p[0], p[1]) - this.gap(q[0], q[1]));
  }

  private gap(a: number, b: number): number {
    const A = this.rooms[a]!, B = this.rooms[b]!;
    const ha = A.half ?? [0, 0, 0], hb = B.half ?? [0, 0, 0];
    return Math.hypot(...[0, 1, 2].map((k) => Math.max(0, Math.abs(A.pos[k]! - B.pos[k]!) - ha[k]! - hb[k]!)));
  }

  private set(a: number, b: number, v: number): void {
    const n = this.rooms.length;
    this.state[a * n + b] = this.state[b * n + a] = v;
  }

  /** True once every pair has been worked out. */
  get done(): boolean {
    return this.next >= this.pairs.length;
  }

  private helper: Worker | null = null;

  /**
   * Hands the whole job to a second thread, so no frame pays for it. Until its
   * answer comes, `step` only works on the rooms round the eye. Where a second
   * thread cannot be started, `step` goes on doing everything as before.
   */
  farmOut(triangles: Float32Array): void {
    if (this.helper || this.done || sightSwitch.hurry || typeof Worker === 'undefined') return;
    try {
      const helper = new Worker(new URL('./sight-worker.ts', import.meta.url), { type: 'module' });
      helper.onmessage = (e: MessageEvent<Uint8Array>) => {
        if (this.helper !== helper) return;
        if (e.data.length === this.state.length) {
          this.state.set(e.data);
          this.next = this.pairs.length;
          this.urgent = false;
        }
        this.dispose();
      };
      helper.onerror = () => { if (this.helper === helper) this.dispose(); };
      const copy = triangles.slice();
      helper.postMessage({ rooms: this.rooms, triangles: copy }, [copy.buffer]);
      this.helper = helper;
    } catch {
      this.helper = null;
    }
  }

  /** Every pair's answer, once done: what the second thread sends back. */
  get answer(): Uint8Array {
    return this.state;
  }

  dispose(): void {
    this.helper?.terminate();
    this.helper = null;
  }

  /** True while the last step was still working on the rooms round the eye it was given. */
  urgent = false;

  /**
   * Works on for about `ms` milliseconds. Returns true if any pair was settled.
   * With `eye`, the rooms it is in or beside are worked out before the rest, so
   * culling starts where the player stands within moments of arriving.
   */
  step(ms: number, eye?: Vec3): boolean {
    const until = performance.now() + ms;
    let settled = false;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const near = eye ? this.rooms.map((r) => !!r.half && probeDistance(r, eye) < 0.6) : null;
    this.urgent = false;
    if (!near && this.helper) return false;
    while (this.next < this.pairs.length) {
      if (near && this.i === 0 && this.j === 0) {
        // Bring forward the nearest pair that has one of the eye's rooms in it.
        let k = this.next;
        while (k < this.pairs.length && !near[this.pairs[k]![0]] && !near[this.pairs[k]![1]]) k++;
        this.urgent = k < this.pairs.length;
        // The rest is the second thread's work, where there is one.
        if (!this.urgent && this.helper) return settled;
        if (this.urgent && k !== this.next) {
          const [pair] = this.pairs.splice(k, 1);
          this.pairs.splice(this.next, 0, pair!);
        }
      }
      const [ra, rb] = this.pairs[this.next]!;
      this.urgent = !!near && (near[ra]! || near[rb]!);
      const pa = this.points[ra]!, pb = this.points[rb]!;
      let seen = false, rays = 0;
      for (; this.i < pa.length && !seen; this.i++) {
        for (; this.j < pb.length; this.j++) {
          a.set(...pa[this.i]!);
          b.set(...pb[this.j]!);
          const far = a.distanceTo(b);
          this.ray.origin.copy(a);
          this.ray.direction.copy(b).sub(a).divideScalar(far || 1);
          const hit = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, far);
          if (!hit) { seen = true; break; }
          if (++rays % 64 === 0 && performance.now() > until) { this.j++; return settled; }
        }
        if (!seen) this.j = 0;
      }
      this.set(ra, rb, seen ? 1 : 2);
      settled = true;
      this.next++;
      this.i = this.j = 0;
      if (performance.now() > until) break;
    }
    return settled;
  }

  /**
   * Which rooms to draw, seen from `eye`: a list with true for each. Null when
   * the eye is in no room, and then everything is drawn.
   */
  seenFrom(eye: Vec3): boolean[] | null {
    const n = this.rooms.length;
    const within: number[] = [];
    // A camera in a doorway, or a step behind its player, counts for every room it is in or beside.
    this.rooms.forEach((r, i) => { if (r.half && probeDistance(r, eye) < 0.6) within.push(i); });
    if (!within.length) return null;
    const out = new Array<boolean>(n).fill(false);
    for (const w of within) for (let r = 0; r < n; r++) if (this.state[w * n + r] !== 2) out[r] = true;
    return out;
  }

  /** The room a thing at `p` belongs to, or -1 if it is in none or in several. */
  roomOf(p: Vec3): number {
    let found = -1;
    for (let i = 0; i < this.rooms.length; i++) {
      const r = this.rooms[i]!;
      if (!r.half || probeDistance(r, p) > 0) continue;
      if (found >= 0) return -1;
      found = i;
    }
    return found;
  }
}
