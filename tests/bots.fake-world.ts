/**
 * A small stand-in for the real physics, good enough to test bots: upright
 * boxes and unrotated ramps, a cylinder for the player, steps and gravity.
 * It also carries a tiny room loop that plays bots against each other.
 */
import {
  DECOYS_PER_ROUND, DISGUISE_RANGE, EYE_HEIGHT, GRAVITY, HUNTER_HP, LEAFLETS_PER_ROUND, SHOT_COOLDOWN_MS,
  SHOT_DAMAGE, STEP, STEP_HEIGHT, TAUNT_COOLDOWN_MS, WRONG_HIT_COST, moveParams, propMaxHp,
} from '../shared/constants.ts';
import { forward, rayBox } from '../shared/geometry.ts';
import { activeProps } from '../shared/maps/index.ts';
import type { CollisionWorld } from '../shared/physics/contract.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { ClientMsg } from '../shared/protocol.ts';
import { Button } from '../shared/types.ts';
import type { ActiveProp, Decoy, LoadedMap, MoveState, Phase, RayHit, Role, Vec3 } from '../shared/types.ts';
import type { BotBrain, BotView } from '../server/contracts.ts';
import { buildNav, createBot } from '../server/game/bots.ts';

interface Solid { min: Vec3; max: Vec3; ramp: boolean; prop: number }

export function createFakeWorld(map: LoadedMap, active: readonly ActiveProp[]): CollisionWorld {
  const solids: Solid[] = [];
  for (const p of map.def.pieces) {
    if (p.solid === false || (p.shape !== 'box' && p.shape !== 'wedge')) continue;
    solids.push({
      min: [p.pos[0] - p.size[0] / 2, p.pos[1] - p.size[1] / 2, p.pos[2] - p.size[2] / 2],
      max: [p.pos[0] + p.size[0] / 2, p.pos[1] + p.size[1] / 2, p.pos[2] + p.size[2] / 2],
      ramp: p.shape === 'wedge',
      prop: -1,
    });
  }
  for (const a of active) {
    const def = getProp(map, a.prop);
    if (!def) continue;
    const s = Math.abs(Math.sin(a.yaw)), c = Math.abs(Math.cos(a.yaw));
    const hx = (def.size[0] * c + def.size[2] * s) / 2, hz = (def.size[0] * s + def.size[2] * c) / 2;
    solids.push({
      min: [a.pos[0] - hx, a.pos[1], a.pos[2] - hz],
      max: [a.pos[0] + hx, a.pos[1] + def.size[1], a.pos[2] + hz],
      ramp: false,
      prop: a.index,
    });
  }

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const topAt = (s: Solid, z: number): number =>
    s.ramp ? s.min[1] + (s.max[1] - s.min[1]) * clamp((z - s.min[2]) / (s.max[2] - s.min[2]), 0, 1) : s.max[1];
  const touches = (s: Solid, x: number, z: number, r: number): boolean => {
    const dx = x - clamp(x, s.min[0], s.max[0]), dz = z - clamp(z, s.min[2], s.max[2]);
    return dx * dx + dz * dz < r * r;
  };

  const raycast = (origin: Vec3, dir: Vec3, maxDistance: number): RayHit | null => {
    let best: RayHit | null = null;
    for (const s of solids) {
      let near = -Infinity, far = Infinity, axis = -1, miss = false;
      for (let i = 0; i < 3; i++) {
        const o = origin[i]!, d = dir[i]!;
        if (Math.abs(d) < 1e-9) {
          if (o < s.min[i]! || o > s.max[i]!) { miss = true; break; }
          continue;
        }
        let t0 = (s.min[i]! - o) / d, t1 = (s.max[i]! - o) / d;
        if (t0 > t1) [t0, t1] = [t1, t0];
        if (t0 > near) { near = t0; axis = i; }
        far = Math.min(far, t1);
        if (near > far) { miss = true; break; }
      }
      if (miss || far < 0 || near > maxDistance) continue;
      const limit = best ? best.distance : maxDistance;
      const at = (t: number): Vec3 => [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
      const face = (): Vec3 => {
        const nrm: Vec3 = [0, 0, 0];
        nrm[axis] = dir[axis]! > 0 ? -1 : 1;
        return nrm;
      };
      if (!s.ramp) {
        if (near < 0 || near > limit) continue; // started inside: faces are one-sided
        best = { distance: near, point: at(near), normal: face(), propIndex: s.prop };
        continue;
      }
      if (near >= 0) {
        const p = at(near);
        if (p[1] <= topAt(s, p[2]) + 1e-6) {
          if (near <= limit) best = { distance: near, point: p, normal: face(), propIndex: -1 };
          continue;
        }
      }
      const h = s.max[1] - s.min[1], depth = s.max[2] - s.min[2], len = Math.hypot(h, depth);
      for (let t = Math.max(near, 0); t <= Math.min(far, limit); t += 0.01) {
        const p = at(t);
        if (p[1] <= topAt(s, p[2])) {
          if (t > 0) best = { distance: t, point: p, normal: [0, depth / len, -h / len], propIndex: -1 };
          break;
        }
      }
    }
    return best;
  };

  const fits = (pos: Vec3, col: { radius: number; height: number }): boolean => {
    for (const s of solids) {
      if (!touches(s, pos[0], pos[2], col.radius)) continue;
      const topHere = topAt(s, clamp(pos[2], s.min[2], s.max[2]));
      if (pos[1] < topHere - 0.02 && pos[1] + col.height > s.min[1] + 0.02) return false;
    }
    return true;
  };

  return {
    raycast,
    fits,
    unstick: (pos, col) => (fits(pos, col) ? pos : null),
    dispose: () => {},
    step(state, cmd, params) {
      const { radius, height } = params.collider;
      const pos = state.pos, vel = state.vel;
      let wx = 0, wz = 0;
      if (!params.frozen) {
        const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
        wx = -s * cmd.mz + c * cmd.mx;
        wz = -c * cmd.mz - s * cmd.mx;
        const len = Math.hypot(wx, wz);
        if (len > 1) { wx /= len; wz /= len; }
      }
      const speed = cmd.buttons & Button.Sprint ? params.sprintSpeed : params.walkSpeed;
      vel[0] = wx * speed; vel[2] = wz * speed;
      if (state.grounded && !params.frozen && cmd.buttons & Button.Jump) {
        vel[1] = params.jumpSpeed;
        state.grounded = false;
      }
      const blocked = (x: number, z: number): boolean => {
        const lip = pos[1] + (state.grounded ? STEP_HEIGHT : 0.02);
        return solids.some((s) => touches(s, x, z, radius)
          && topAt(s, clamp(z, s.min[2], s.max[2])) > lip && s.min[1] < pos[1] + height);
      };
      const nx = pos[0] + vel[0] * STEP, nz = pos[2] + vel[2] * STEP;
      if (!blocked(nx, nz)) { pos[0] = nx; pos[2] = nz; }
      else if (!blocked(nx, pos[2])) pos[0] = nx;
      else if (!blocked(pos[0], nz)) pos[2] = nz;
      const lip = pos[1] + (state.grounded ? STEP_HEIGHT : 0) + 0.02;
      let ground = -Infinity;
      for (const s of solids) {
        if (pos[0] < s.min[0] || pos[0] > s.max[0] || pos[2] < s.min[2] || pos[2] > s.max[2]) continue;
        const t = topAt(s, pos[2]);
        if (t <= lip && t > ground) ground = t;
      }
      if (state.grounded) {
        if (ground >= pos[1] - 0.45) { pos[1] = ground; vel[1] = 0; }
        else state.grounded = false;
      } else {
        vel[1] -= GRAVITY * STEP;
        pos[1] += vel[1] * STEP;
        if (vel[1] <= 0 && pos[1] <= ground) { pos[1] = ground; vel[1] = 0; state.grounded = true; }
      }
    },
  };
}

// ------------------------------------------------------------ a tiny room

export interface Actor {
  id: string;
  role: Role;
  brain: BotBrain | null;
  move: MoveState;
  yaw: number;
  hp: number;
  prop: string | null;
  locked: boolean;
  decoys: number;
  leaflets: number;
  tauntReadyAt: number;
  shootReadyAt: number;
  megaphoneReadyAt: number;
  blindedUntil: number;
  walked: number;
  log: ClientMsg[];
  /** Shots by this actor: what they struck. */
  hits: ('player' | 'prop' | 'decoy' | 'none')[];
  /** For actors without a brain: where to be at a given time (ms). */
  script?: (now: number) => Vec3;
}

export interface Sim {
  map: LoadedMap;
  world: CollisionWorld;
  active: ActiveProp[];
  actors: Actor[];
  decoys: Decoy[];
  now: number;
  phase: Phase;
  run(seconds: number): void;
  setPhase(phase: Phase, seconds: number): void;
}

export function createSim(
  map: LoadedMap,
  players: { role: Role; seed?: number; pos?: Vec3; prop?: string; script?: (now: number) => Vec3 }[],
  layoutSeed = 7,
): Sim {
  const active = activeProps(map.def, layoutSeed);
  const world = createFakeWorld(map, active);
  const nav = buildNav(world, map);
  const spawnIx = { prop: 0, hunter: 0, spectator: 0 };
  const actors: Actor[] = players.map((p, i) => {
    const list = p.role === 'hunter' ? map.def.spawns.hunters : map.def.spawns.props;
    const spawn = list[spawnIx[p.role]++ % list.length]!;
    return {
      id: `a${i}`, role: p.role, brain: p.seed === undefined ? null : createBot(p.seed),
      move: { pos: [...(p.pos ?? spawn.pos)], vel: [0, 0, 0], grounded: true },
      yaw: spawn.yaw, hp: p.role === 'hunter' ? HUNTER_HP : propMaxHp(getProp(map, p.prop ?? null)),
      prop: p.prop ?? null, locked: false, decoys: DECOYS_PER_ROUND, leaflets: LEAFLETS_PER_ROUND,
      tauntReadyAt: 0, shootReadyAt: 0, megaphoneReadyAt: 0, blindedUntil: 0, walked: 0, log: [], hits: [],
      ...(p.script && { script: p.script }),
    };
  });
  const decoys: Decoy[] = [];
  let sounds: { pos: Vec3; at: number }[] = [];
  const speedOf = (a: Actor) => Math.hypot(a.move.vel[0], a.move.vel[2]);

  const sim: Sim = {
    map, world, active, actors, decoys, now: 1_000_000, phase: 'hiding',
    setPhase(phase, seconds) {
      sim.phase = phase;
      phaseEndsAt = sim.now + seconds * 1000;
    },
    run(seconds) {
      for (let n = Math.round(seconds / STEP); n > 0; n--) tick();
    },
  };
  let phaseEndsAt = sim.now + 30_000;

  const viewFor = (a: Actor, heard: { pos: Vec3; at: number }[]): BotView => {
    const hiddenFromMe = a.role === 'hunter' && sim.phase === 'hiding';
    // Nobody is shown the others while they hide.
    const others = sim.phase === 'hiding' ? [] : actors.filter((o) => o !== a && o.hp > 0 && o.role !== 'spectator');
    return {
      now: sim.now, phase: sim.phase, phaseEndsAt, selfId: a.id, role: a.role, move: a.move, hp: a.hp,
      prop: a.prop, locked: a.locked, decoysLeft: a.decoys, leafletsLeft: a.leaflets,
      tauntReadyAt: a.tauntReadyAt, megaphoneReadyAt: a.megaphoneReadyAt, shootReadyAt: a.shootReadyAt,
      blindedUntil: a.blindedUntil, mode: 'classic', modeView: null,
      people: others.filter((o) => !o.prop && !(hiddenFromMe && o.role === 'prop'))
        .map((o) => ({ id: o.id, role: o.role, pos: [...o.move.pos] as Vec3, yaw: o.yaw })),
      objects: hiddenFromMe ? [] : [
        ...active.map((p) => ({ key: `p${p.index}`, prop: p.prop, pos: p.pos, yaw: p.yaw, moving: false })),
        ...decoys.map((d) => ({ key: `d${d.id}`, prop: d.prop, pos: d.pos, yaw: d.yaw, moving: false })),
        ...others.filter((o) => o.prop).map((o) => ({
          key: `x${o.id}`, prop: o.prop!, pos: [...o.move.pos] as Vec3, yaw: o.yaw, moving: speedOf(o) > 0.5,
        })),
      ],
      sounds: a.role === 'hunter' ? heard : [],
      props: active,
      decoys,
    };
  };

  const act = (a: Actor, msg: ClientMsg): void => {
    a.log.push(msg);
    const me = a.move.pos;
    if (msg.t === 'disguise' && a.role === 'prop') {
      const p = active.find((q) => q.index === msg.propIndex);
      if (p && Math.hypot(p.pos[0] - me[0], p.pos[2] - me[2]) <= DISGUISE_RANGE) a.prop = p.prop;
    } else if (msg.t === 'lock') a.locked = msg.locked;
    else if (msg.t === 'decoy' && a.prop && a.decoys > 0) {
      a.decoys--;
      decoys.push({ id: decoys.length + 1, prop: a.prop, pos: [...me], yaw: a.yaw });
    } else if (msg.t === 'taunt' && sim.now >= a.tauntReadyAt) {
      a.tauntReadyAt = sim.now + TAUNT_COOLDOWN_MS;
      sounds.push({ pos: [...me], at: sim.now });
    } else if (msg.t === 'leaflets' && a.leaflets > 0) {
      a.leaflets--;
      for (const h of actors) if (h.role === 'hunter') h.blindedUntil = sim.now + 3500;
    } else if (msg.t === 'megaphone') a.megaphoneReadyAt = sim.now + 35_000;
    else if (msg.t === 'shoot' && a.role === 'hunter') {
      if (sim.phase !== 'hunting' || sim.now < a.shootReadyAt || sim.now < a.blindedUntil) {
        throw new Error(`illegal shot in ${sim.phase}`);
      }
      a.shootReadyAt = sim.now + SHOT_COOLDOWN_MS;
      const eye: Vec3 = [me[0], me[1] + EYE_HEIGHT, me[2]];
      const dir = forward(msg.yaw, msg.pitch);
      const wall = world.raycast(eye, dir, 80);
      let best = wall ? wall.distance : Infinity;
      let what: Actor['hits'][number] = wall && wall.propIndex >= 0 ? 'prop' : 'none';
      let victim: Actor | null = null;
      for (const o of actors) {
        if (o === a || o.role !== 'prop' || o.hp <= 0) continue;
        const def = getProp(map, o.prop);
        const d = rayBox(eye, dir, o.move.pos, o.yaw, def ? def.size : [0.7, 1.75, 0.7]);
        if (d !== null && d < best) { best = d; what = 'player'; victim = o; }
      }
      for (const dc of decoys) {
        const def = getProp(map, dc.prop);
        const d = def && rayBox(eye, dir, dc.pos, dc.yaw, def.size);
        if (d !== null && d !== undefined && d < best) { best = d; what = 'decoy'; victim = null; }
      }
      a.hits.push(what);
      if (victim) victim.hp -= SHOT_DAMAGE;
      else if (what !== 'none') a.hp -= WRONG_HIT_COST;
    }
  };

  const tick = (): void => {
    const heard = sounds;
    sounds = [];
    for (const a of actors) {
      if (a.hp <= 0) continue;
      const before: Vec3 = [...a.move.pos];
      if (a.brain) {
        const { cmd, actions } = a.brain.think(viewFor(a, heard), world, nav, map);
        for (const v of [cmd.mx, cmd.mz, cmd.yaw, cmd.pitch]) if (!Number.isFinite(v)) throw new Error('bad input');
        if (Math.abs(cmd.mx) > 1.001 || Math.abs(cmd.mz) > 1.001) throw new Error('input out of range');
        for (const m of actions) act(a, m);
        if (!a.locked) a.yaw = cmd.yaw;
        const frozen = a.role === 'hunter' && sim.phase === 'hiding';
        world.step(a.move, cmd, moveParams(a.role, getProp(map, a.prop), frozen));
      } else if (a.script) {
        const to = a.script(sim.now);
        a.move.vel = [(to[0] - before[0]) / STEP, 0, (to[2] - before[2]) / STEP];
        a.move.pos = to;
      }
      a.walked += Math.hypot(a.move.pos[0] - before[0], a.move.pos[2] - before[2]);
    }
    sim.now += STEP * 1000;
  };

  return sim;
}
