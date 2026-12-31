/**
 * Nobody is shown the others while they hide, so two may pick the same spot. This moves
 * them apart when the hiding ends. Pure: no sockets, no timers.
 */
import type { CollisionWorld } from '../../shared/physics/index.ts';
import type { MoveParams, MoveState, PropDef, Vec3 } from '../../shared/types.ts';
import { PERSON_BOX } from './combat.ts';

/** An upright box, turned by yaw. `pos` is the centre of its base. */
export interface Body {
  pos: Vec3;
  yaw: number;
  size: Vec3;
}

export interface Hider {
  /** Changed in place when they are moved. */
  move: MoveState;
  yaw: number;
  prop: PropDef | null;
  params: MoveParams;
  /** What else they must not stand in, such as other players' decoys. */
  avoid: readonly Body[];
}

/** Boxes that share less than this only touch. */
const SLACK = 0.02;
const WAYS = 16;
/** About four and a half metres at walking pace. */
const MAX_STEPS = 60;
/** Nobody is moved off a shelf or up a step higher than this. */
const MAX_CLIMB = 0.5;

export const bodyOf = (pos: Vec3, yaw: number, prop: PropDef | null): Body =>
  ({ pos, yaw: prop ? yaw : 0, size: prop ? prop.size : PERSON_BOX });

export function overlaps(a: Body, b: Body): boolean {
  if (a.pos[1] + a.size[1] <= b.pos[1] + SLACK || b.pos[1] + b.size[1] <= a.pos[1] + SLACK) return false;
  const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2];
  const reach = (o: Body, x: number, z: number) => {
    const s = Math.sin(o.yaw), c = Math.cos(o.yaw);
    return (Math.abs(c * x - s * z) * o.size[0] + Math.abs(s * x + c * z) * o.size[2]) / 2;
  };
  for (const o of [a, b]) {
    const s = Math.sin(o.yaw), c = Math.cos(o.yaw);
    for (const [x, z] of [[c, -s], [s, c]] as const) {
      if (Math.abs(dx * x + dz * z) >= reach(a, x, z) + reach(b, x, z) - SLACK) return false;
    }
  }
  return true;
}

/** How many of its corners and sides stick into the map. The collision shape is round, so wide things can. */
function pokes(world: CollisionWorld, { pos, yaw, size }: Body): number {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const from: Vec3 = [pos[0], pos[1] + size[1] / 2, pos[2]];
  let n = 0;
  for (let i = -1; i <= 1; i++) {
    for (let k = -1; k <= 1; k++) {
      if (!i && !k) continue;
      const x = (i * size[0]) / 2, z = (k * size[2]) / 2, far = Math.hypot(x, z);
      if (world.raycast(from, [(c * x + s * z) / far, 0, (c * z - s * x) / far], Math.max(0.01, far - SLACK))) n++;
    }
  }
  return n;
}

/**
 * The nearest free place, found by walking there in every direction at once. Walking keeps it
 * out of walls and on this side of them. Null when there is none.
 */
function stepAside(world: CollisionWorld, h: Hider, others: readonly Body[]): MoveState | null {
  const from = h.move, was = pokes(world, bodyOf(from.pos, h.yaw, h.prop));
  const ways = Array.from({ length: WAYS }, (_, i) => ({
    yaw: (i / WAYS) * Math.PI * 2,
    move: { pos: [...from.pos], vel: [0, 0, 0], grounded: from.grounded } as MoveState,
  }));
  for (let n = 1; n <= MAX_STEPS; n++) {
    for (const { yaw, move } of ways) {
      world.step(move, { seq: n, mx: 0, mz: 1, yaw, pitch: 0, buttons: 0 }, h.params);
      if (!move.grounded || Math.abs(move.pos[1] - from.pos[1]) > MAX_CLIMB) continue;
      const body = bodyOf(move.pos, h.yaw, h.prop);
      if (others.some((o) => overlaps(body, o)) || pokes(world, body) > was || !world.fits(move.pos, h.params.collider)) continue;
      return { pos: move.pos, vel: [0, 0, 0], grounded: true };
    }
  }
  return null;
}

/** Moves whoever stands in someone else, the smallest first, as that shows least. Returns those who were moved. */
export function spread<T extends Hider>(world: CollisionWorld, hiders: readonly T[]): T[] {
  const bulk = (h: T) => { const [x, y, z] = bodyOf(h.move.pos, 0, h.prop).size; return x * y * z; };
  const moved: T[] = [];
  for (const h of [...hiders].sort((a, b) => bulk(a) - bulk(b))) {
    const others = [...h.avoid, ...hiders.filter((o) => o !== h).map((o) => bodyOf(o.move.pos, o.yaw, o.prop))];
    const body = bodyOf(h.move.pos, h.yaw, h.prop);
    if (!others.some((o) => overlaps(body, o))) continue;
    const to = stepAside(world, h, others);
    if (!to) continue;
    h.move.pos = to.pos;
    h.move.vel = to.vel;
    h.move.grounded = to.grounded;
    moved.push(h);
  }
  return moved;
}
