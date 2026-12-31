/**
 * Kinematic capsule movement and raycasts against one triangle mesh.
 *
 * Determinism: everything here uses only + - * / and Math.sqrt on doubles
 * (exact in every engine), a fixed traversal order through the BVH, and no
 * time, randomness or state kept between calls. The same MoveState and
 * InputCmd therefore give the same bits in Node and in a browser.
 *
 * How contacts are treated (n is the direction from the surface to the capsule):
 *  - walkable (n.y above MAX_SLOPE_COS, or the lower cap resting on the edge of
 *    a walkable face): lift straight up. Standing on a slope never creeps, and
 *    low kerbs and ledges are climbed without help.
 *  - too steep: push sideways only, so pressing into it never gains height.
 *  - walls and ceilings: push along n.
 * Ledges above the cap's reach, up to STEP_HEIGHT, are climbed by trying the
 * move again from a raised position and keeping whichever got further.
 */
import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Line3, Ray, Vector3 } from 'three';
import { MeshBVH, type ExtendedTriangle } from 'three-mesh-bvh';
import { GRAVITY, MAX_SLOPE_COS, STEP, STEP_HEIGHT } from '../constants.ts';
import { Button, type Collider, type InputCmd, type MoveParams, type MoveState, type RayHit, type Vec3 } from '../types.ts';
import type { CollisionWorld } from './contract.ts';
import { solidPositions, type Solid, type Soup } from './soup.ts';
import { sinCos } from './trig.ts';

// ---- tuning that belongs to the movement feel, not to the game rules
const GROUND_ACCEL = 70;
const AIR_ACCEL = 18;
/** Slowing in the air with no keys held. */
const AIR_DRAG = 3;
const CROUCH_FACTOR = 0.5;
const MAX_FALL_SPEED = 50;
/** How far a grounded player is pulled down to stay on stairs and slopes. */
const SNAP_DOWN = STEP_HEIGHT + 0.05;

// ---- numerical tolerances
/** Overlap smaller than this is left alone, so resting contacts do not jitter. */
const EPS = 1e-5;
/** Overlap that `fits` forgives. */
const FIT_SKIN = 0.02;
/** A cap touching a walkable face's edge needs at least this much upward lean to be lifted. */
const EDGE_MIN = 0.02;
const MAX_SUBSTEPS = 32;

const GROUND = 1, STEEP = 2, WALL = 4, CEILING = 8, STUCK = 16;
/** Shapecast passes: walkable contacts only, then the rest, plain push-out, overlap test. */
const Mode = { Sorted: 0, Rest: 1, Raw: 2, Test: 3 } as const;
type Mode = (typeof Mode)[keyof typeof Mode];

export class World implements CollisionWorld {
  private bvh: MeshBVH | null;
  private geometry: BufferGeometry | null;
  /** The solids of the moment: see setSolids. Movement meets them; rays do not. */
  private extra: MeshBVH | null = null;
  private extraGeometry: BufferGeometry | null = null;
  private readonly propIndex: Int32Array;

  // The capsule being moved: feet position, radius, height.
  private readonly p = new Vector3();
  private r = 0.3;
  private h = 1;
  private readonly seg = new Line3();
  private readonly box = new Box3();

  // Per-query state read by the shapecast callbacks.
  private mode: Mode = Mode.Sorted;
  private hit = false;
  private deferred = false;
  private flags = 0;
  private skin = 0;
  private clip = false;
  private airborne = false;
  /** Above zero while `drop` lowers the capsule: the size of the current move. */
  private descend = 0;
  /** Height of the feet when the current step or query began. */
  private baseY = 0;
  private readonly vel = new Vector3();

  private readonly tp = new Vector3();
  private readonly cp = new Vector3();
  private readonly fn = new Vector3();
  private readonly save = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly v0 = new Vector3();
  private readonly ray = new Ray();
  private readonly sc: [number, number] = [0, 0];

  private readonly boundsCb = (box: Box3) => box.intersectsBox(this.box);
  private readonly triCb = (tri: ExtendedTriangle) => this.onTriangle(tri);
  private readonly callbacks = { intersectsBounds: this.boundsCb, intersectsTriangle: this.triCb };

  constructor(soup: Soup) {
    this.propIndex = soup.propIndex;
    if (soup.count === 0) {
      this.bvh = null;
      this.geometry = null;
      return;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(soup.positions, 3));
    this.geometry = g;
    this.bvh = new MeshBVH(g);
  }

  // ------------------------------------------------------------ public API

  step(state: MoveState, cmd: InputCmd, params: MoveParams): void {
    const pos = state.pos, vel = state.vel;
    if (!finite3(pos)) return;
    if (!finite3(vel)) vel[0] = vel[1] = vel[2] = 0;
    this.setCollider(params.collider);
    this.p.set(pos[0], pos[1], pos[2]);
    this.baseY = pos[1];

    // Intent.
    let mx = 0, mz = 0, jump = false, speed = params.walkSpeed;
    if (!params.frozen) {
      mx = clampUnit(cmd.mx);
      mz = clampUnit(cmd.mz);
      const len2 = mx * mx + mz * mz;
      if (len2 > 1) {
        const inv = 1 / Math.sqrt(len2);
        mx *= inv;
        mz *= inv;
      }
      const buttons = cmd.buttons | 0;
      jump = (buttons & Button.Jump) !== 0;
      if (buttons & Button.Crouch) speed = params.walkSpeed * CROUCH_FACTOR;
      else if (buttons & Button.Sprint) speed = params.sprintSpeed;
    }
    sinCos(cmd.yaw, this.sc);
    const s = this.sc[0], c = this.sc[1];
    // forward = (-s, 0, -c), right = (c, 0, -s)
    const tx = (c * mx - s * mz) * speed;
    const tz = (-s * mx - c * mz) * speed;

    // Horizontal velocity moves towards the wished velocity at a fixed rate.
    let grounded = state.grounded;
    const moving = mx !== 0 || mz !== 0;
    const rate = (grounded ? GROUND_ACCEL : moving ? AIR_ACCEL : AIR_DRAG) * STEP;
    let vx = vel[0], vy = vel[1], vz = vel[2];
    const ex = tx - vx, ez = tz - vz;
    const el = Math.sqrt(ex * ex + ez * ez);
    if (el <= rate) {
      vx = tx;
      vz = tz;
    } else {
      vx += (ex / el) * rate;
      vz += (ez / el) * rate;
    }

    if (grounded && jump && params.jumpSpeed > 0) {
      vy = params.jumpSpeed;
      grounded = false;
    }
    if (grounded) vy = 0;
    else vy = Math.max(vy - GRAVITY * STEP, -MAX_FALL_SPEED);

    this.vel.set(vx, vy, vz);
    grounded = grounded ? this.groundMove() : this.airMove();
    if (grounded) this.vel.y = 0;

    pos[0] = this.p.x;
    pos[1] = this.p.y;
    pos[2] = this.p.z;
    // Adding zero turns -0 into 0, so states compare and serialise cleanly.
    vel[0] = this.vel.x + 0;
    vel[1] = this.vel.y + 0;
    vel[2] = this.vel.z + 0;
    state.grounded = grounded;
  }

  raycast(origin: Vec3, dir: Vec3, maxDistance: number): RayHit | null {
    if (!this.bvh || !finite3(origin) || !finite3(dir) || !(maxDistance > 0)) return null;
    this.ray.origin.set(origin[0], origin[1], origin[2]);
    this.ray.direction.set(dir[0], dir[1], dir[2]);
    const hit = this.bvh.raycastFirst(this.ray, DoubleSide, 0, maxDistance);
    if (!hit || !hit.face) return null;
    const n = hit.face.normal;
    const flip = n.x * dir[0] + n.y * dir[1] + n.z * dir[2] > 0 ? -1 : 1;
    return {
      distance: hit.distance,
      point: [hit.point.x, hit.point.y, hit.point.z],
      normal: [n.x * flip, n.y * flip, n.z * flip],
      // The mesh is built without shared vertices, so vertex / 3 is the triangle.
      propIndex: this.propIndex[Math.floor(hit.face.a / 3)] ?? -1,
    };
  }

  fits(pos: Vec3, collider: Collider): boolean {
    if (!finite3(pos)) return false;
    this.setCollider(collider);
    this.p.set(pos[0], pos[1], pos[2]);
    return !this.overlaps(FIT_SKIN);
  }

  unstick(pos: Vec3, collider: Collider): Vec3 | null {
    if (!finite3(pos)) return null;
    if (this.fits(pos, collider)) return [pos[0], pos[1], pos[2]];
    const r = this.r;

    // Usually a small overlap: let the contacts push the capsule out.
    this.p.set(pos[0], pos[1], pos[2]);
    this.baseY = pos[1];
    this.flags = 0;
    this.clip = false;
    if (this.resolve() && !this.overlaps(FIT_SKIN)) {
      const dx = this.p.x - pos[0], dy = this.p.y - pos[1], dz = this.p.z - pos[2];
      if (dx * dx + dy * dy + dz * dz < 4 * r * r + 0.25) return [this.p.x, this.p.y, this.p.z];
    }

    // Otherwise look around: straight up first, then widening rings.
    for (let i = 1; i <= 8; i++) {
      this.p.set(pos[0], pos[1] + i * 0.25, pos[2]);
      if (!this.overlaps(FIT_SKIN)) return this.settle();
    }
    for (let ring = 1; ring <= 12; ring++) {
      const d = ring * 0.25;
      for (let lift = 0; lift <= 4; lift++) {
        for (let k = 0; k < 8; k++) {
          this.p.set(pos[0] + RING_X[k]! * d, pos[1] + lift * 0.3, pos[2] + RING_Z[k]! * d);
          if (!this.overlaps(FIT_SKIN)) return this.settle();
        }
      }
    }
    return null;
  }

  setSolids(solids: readonly Solid[]): void {
    this.extraGeometry?.dispose();
    this.extraGeometry = null;
    this.extra = null;
    if (!solids.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(solidPositions(solids), 3));
    this.extraGeometry = g;
    this.extra = new MeshBVH(g);
  }

  dispose(): void {
    this.geometry?.dispose();
    this.geometry = null;
    this.bvh = null;
    this.extraGeometry?.dispose();
    this.extraGeometry = null;
    this.extra = null;
  }

  // -------------------------------------------------------------- movement

  /** Walks along the ground. Returns whether the player is still on it. */
  private groundMove(): boolean {
    const dx = this.vel.x * STEP, dz = this.vel.z * STEP;
    const start = this.a.copy(this.p);
    this.v0.copy(this.vel);
    this.airborne = false;
    this.clip = true;
    this.flags = 0;
    this.moveBy(dx, 0, dz);

    if (this.flags & (STEEP | WALL | CEILING | STUCK)) {
      // Blocked: try the same move from STEP_HEIGHT higher and keep the better one.
      const slid = this.b.copy(this.p);
      const slidVx = this.vel.x, slidVz = this.vel.z;
      const slidDist = dist2(slid, start);
      this.p.copy(start);
      this.vel.copy(this.v0);
      const lifted = this.liftBy(STEP_HEIGHT);
      let stepped = false;
      if (lifted > 0) {
        this.flags = 0;
        this.moveBy(dx, 0, dz);
        this.clip = false;
        // The cap can climb a little more from the raised position; the height
        // check keeps the total within STEP_HEIGHT.
        stepped = this.drop(lifted + SNAP_DOWN)
          && dist2(this.p, start) > slidDist + 1e-7
          && this.p.y - slid.y <= STEP_HEIGHT + 1e-3;
      }
      if (stepped) return true;
      this.p.copy(slid);
      this.vel.set(slidVx, 0, slidVz);
    }

    this.clip = false;
    return this.drop(SNAP_DOWN);
  }

  /** Flies or falls. Returns whether the player landed. */
  private airMove(): boolean {
    const dy = this.vel.y * STEP;
    const y0 = this.p.y;
    this.airborne = true;
    this.clip = true;
    this.flags = 0;
    const free = this.moveBy(this.vel.x * STEP, dy, this.vel.z * STEP);
    this.clip = false;
    if (dy > 0) return false;
    if (this.flags & GROUND) return true;
    // Held up by something with no walkable face (a crevice between two steep
    // slopes, say): count it as ground so the player can jump out.
    return dy < 0 && (!free || this.p.y - y0 > 0.25 * dy);
  }

  /** Moves in pieces small enough that nothing thin is skipped. False if stopped dead. */
  private moveBy(dx: number, dy: number, dz: number): boolean {
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-12) return true;
    const n = Math.min(MAX_SUBSTEPS, Math.ceil(len / (this.r * 0.5)));
    const sx = dx / n, sy = dy / n, sz = dz / n;
    for (let i = 0; i < n; i++) {
      this.save.copy(this.p);
      this.p.x += sx;
      this.p.y += sy;
      this.p.z += sz;
      if (!this.resolve()) {
        this.p.copy(this.save);
        this.flags |= STUCK;
        return false;
      }
    }
    return true;
  }

  /** Raises the capsule while there is room. Returns the height gained. */
  private liftBy(height: number): number {
    const n = Math.ceil(height / Math.max(this.r * 0.5, 0.04));
    const inc = height / n;
    let gained = 0;
    for (let i = 0; i < n; i++) {
      this.p.y += inc;
      if (this.overlaps(1e-4)) {
        this.p.y -= inc;
        break;
      }
      gained += inc;
    }
    return gained;
  }

  /** Lowers the capsule until it rests on walkable ground. Puts it back if there is none in reach. */
  private drop(maxDist: number): boolean {
    const x = this.p.x, y = this.p.y, z = this.p.z;
    const inc = Math.max(this.r * 0.5, 0.04);
    let moved = 0;
    while (moved < maxDist) {
      const d = Math.min(inc, maxDist - moved);
      moved += d;
      this.p.y -= d;
      this.flags = 0;
      this.descend = d;
      const clear = this.resolve();
      this.descend = 0;
      if (!clear) break;
      if (this.flags & GROUND) return true;
    }
    this.p.set(x, y, z);
    return false;
  }

  /** After unstick finds room: rest on the floor below if it is close. */
  private settle(): Vec3 {
    this.clip = false;
    this.baseY = this.p.y;
    this.drop(0.6);
    return [this.p.x, this.p.y, this.p.z];
  }

  // ------------------------------------------------------------ collisions

  private setCollider(c: Collider): void {
    const h = Number.isFinite(c.height) && c.height > 0.02 ? c.height : 0.02;
    const r = Number.isFinite(c.radius) && c.radius > 0.005 ? c.radius : 0.005;
    this.h = h;
    this.r = Math.min(r, h / 2);
  }

  private syncShape(): void {
    const p = this.p, r = this.r;
    // A ball still gets a short core, so segment maths never divides by zero.
    const top = Math.max(this.h - r, r + 1e-3);
    this.seg.start.set(p.x, p.y + r, p.z);
    this.seg.end.set(p.x, p.y + top, p.z);
    this.box.min.set(p.x - r, p.y, p.z - r);
    this.box.max.set(p.x + r, p.y + top + r, p.z + r);
  }

  private shift(x: number, y: number, z: number): void {
    this.p.x += x; this.p.y += y; this.p.z += z;
    const s = this.seg, b = this.box;
    s.start.x += x; s.start.y += y; s.start.z += z;
    s.end.x += x; s.end.y += y; s.end.z += z;
    b.min.x += x; b.min.y += y; b.min.z += z;
    b.max.x += x; b.max.y += y; b.max.z += z;
  }

  private cast(mode: Mode): void {
    this.mode = mode;
    this.syncShape();
    // Always the map first, so both sides meet the same contacts in the same order.
    this.bvh?.shapecast(this.callbacks);
    // The test stops at the first overlap.
    if (this.extra && !(mode === Mode.Test && this.hit)) this.extra.shapecast(this.callbacks);
  }

  /** True when the capsule overlaps anything by more than `skin`. */
  private overlaps(skin: number): boolean {
    if (!this.bvh && !this.extra) return false;
    this.skin = skin;
    this.hit = false;
    this.cast(Mode.Test);
    return this.hit;
  }

  /** Pushes the capsule out of whatever it overlaps. False if it could not get clear. */
  private resolve(): boolean {
    if (!this.bvh && !this.extra) return true;
    for (let i = 0; i < 8; i++) {
      this.hit = false;
      this.deferred = false;
      if (i < 4) {
        // Lift onto walkable ground first; whatever is still in the way after
        // that is a wall. Doing it in this order keeps the result independent
        // of which of two triangles sharing an edge is visited first.
        this.cast(Mode.Sorted);
        if (this.deferred) this.cast(Mode.Rest);
      } else {
        // The gentle rules could not agree (a ridge, a low ceiling): plain push-out.
        this.cast(Mode.Raw);
      }
      if (!this.hit) return true;
    }
    return !this.overlaps(1e-3);
  }

  private onTriangle(tri: ExtendedTriangle): boolean {
    const r = this.r;
    const dist = tri.closestPointToSegment(this.seg, this.tp, this.cp);
    const mode = this.mode;
    if (mode === Mode.Test) {
      if (dist < r - this.skin) {
        this.hit = true;
        return true; // stop the traversal
      }
      return false;
    }
    if (dist >= r - EPS) return false;
    this.hit = true;
    const fn = tri.getNormal(this.fn);

    if (dist < 1e-9) {
      // The capsule's core passes through the triangle. Leave on the side that
      // holds more of the core.
      if (mode === Mode.Sorted) {
        this.deferred = true;
        return false;
      }
      const ds = fn.dot(this.seg.start) - fn.dot(tri.a);
      const de = fn.dot(this.seg.end) - fn.dot(tri.a);
      const as = Math.abs(ds), ae = Math.abs(de);
      const sign = (as >= ae ? ds : de) < 0 ? -1 : 1;
      const depth = r + Math.min(as, ae);
      this.contact(fn.x * sign, fn.y * sign, fn.z * sign, depth, true);
      return false;
    }

    const nx = (this.cp.x - this.tp.x) / dist;
    const ny = (this.cp.y - this.tp.y) / dist;
    const nz = (this.cp.z - this.tp.z) / dist;
    const depth = r - dist;

    if (mode === Mode.Raw) {
      this.contact(nx, ny, nz, depth, true);
      return false;
    }

    // Walkable: the contact itself points up enough, or the lower cap sits on
    // the edge of a face that points up enough. Only faces wound upwards count
    // for the edge rule, so the underside edge of a slab is not a foothold, and
    // only edges within STEP_HEIGHT of where the feet began this step, so the
    // cap cannot roll up a ledge that is too high.
    const faceUp = fn.y > MAX_SLOPE_COS && this.tp.y - this.baseY <= STEP_HEIGHT + 1e-4;
    let walkable = ny > MAX_SLOPE_COS || (faceUp && ny > EDGE_MIN);
    if (walkable || (faceUp && this.descend > 0)) {
      // Height at which the lower cap just touches the contact point.
      const hx = this.seg.start.x - this.tp.x, hz = this.seg.start.z - this.tp.z;
      const h2 = r * r - hx * hx - hz * hz;
      const lift = h2 > 0 ? this.tp.y + Math.sqrt(h2) - this.seg.start.y : 0;
      // While being lowered, an edge the cap passed during this very move is
      // also a landing, however glancing the contact is by now.
      if (!walkable) walkable = lift > 0 && lift <= this.descend + 1e-6;
      if (walkable) {
        if (lift > 0) this.shift(0, lift, 0);
        this.flags |= GROUND;
        return false;
      }
    }
    if (mode === Mode.Sorted) {
      this.deferred = true;
      return false;
    }
    this.contact(nx, ny, nz, depth, false);
    return false;
  }

  /** Applies one non-walkable contact: moves the capsule out and trims the velocity. */
  private contact(nx: number, ny: number, nz: number, depth: number, raw: boolean): void {
    const v = this.vel;
    if (!raw && ny > 0) {
      // Too steep to stand on: act as a wall, so pushing in never gains height.
      const hl = Math.sqrt(nx * nx + nz * nz);
      const ux = nx / hl, uz = nz / hl;
      const push = depth / hl;
      this.shift(ux * push, 0, uz * push);
      this.flags |= STEEP;
      if (this.clip) {
        if (this.airborne) {
          const into = v.x * nx + v.y * ny + v.z * nz;
          if (into < 0) { v.x -= nx * into; v.y -= ny * into; v.z -= nz * into; }
        } else {
          const into = v.x * ux + v.z * uz;
          if (into < 0) { v.x -= ux * into; v.z -= uz * into; }
        }
      }
      return;
    }
    this.shift(nx * depth, ny * depth, nz * depth);
    this.flags |= ny > MAX_SLOPE_COS ? GROUND : ny < -0.3 ? CEILING : WALL;
    if (this.clip) {
      const into = v.x * nx + v.y * ny + v.z * nz;
      if (into < 0) { v.x -= nx * into; v.y -= ny * into; v.z -= nz * into; }
    }
  }
}

const D = 0.7071067811865476;
const RING_X = [1, D, 0, -D, -1, -D, 0, D];
const RING_Z = [0, D, 1, D, 0, -D, -1, -D];

function finite3(v: Vec3): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

function clampUnit(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(-1, v)) : 0;
}

function dist2(a: Vector3, b: Vector3): number {
  const dx = a.x - b.x, dz = a.z - b.z;
  return dx * dx + dz * dz;
}
