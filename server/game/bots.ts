/**
 * Computer players. A bot gets the same information a human in its place
 * would have (see BotView) and answers with ordinary inputs and actions, so
 * the room treats it exactly like a person.
 */
import {
  DISGUISE_RANGE, EYE_HEIGHT, LEAFLET_RADIUS, SHOT_COOLDOWN_MS, SHOT_RANGE, TAUNT_COUNT, WRONG_HIT_COST,
  colliderFor,
} from '../../shared/constants.ts';
import { CHANGE_COVER_MS, CHANGE_DISTANCE, CHANGE_MS, isChairsView, seatProgress, type Seat } from '../../shared/modes/musical_chairs.ts';
import type { CollisionWorld } from '../../shared/physics/index.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { ClientMsg } from '../../shared/protocol.ts';
import { createRng } from '../../shared/rng.ts';
import { Button } from '../../shared/types.ts';
import type { ActiveProp, InputCmd, LoadedMap, Vec3 } from '../../shared/types.ts';
import type { BotBrain, BotView, NavGrid } from '../contracts.ts';

export { buildNav, buildNavSliced } from './bots.nav.ts';

const TAU = Math.PI * 2;
const angDiff = (a: number, b: number): number => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
};
/** Yaw that faces along (dx, dz). */
const yawTo = (dx: number, dz: number): number => Math.atan2(-dx, -dz);
const hdist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Ctx {
  view: BotView;
  world: CollisionWorld;
  nav: NavGrid;
  map: LoadedMap;
  now: number;
}

/** What a role's logic wants this step. */
interface Intent {
  /** World direction to move in, or null to stand still. */
  dir: [number, number] | null;
  speed: number;
  sprint: boolean;
  jump: boolean;
  yaw: number;
  pitch: number;
  /** Radians per second the view may turn. */
  turn: number;
}

function sees(world: CollisionWorld, eye: Vec3, target: Vec3, slack: number): boolean {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.05) return true;
  const hit = world.raycast(eye, [dx / d, dy / d, dz / d], d);
  return !hit || hit.distance > d - slack;
}

// ------------------------------------------------------------------ walking

/** Follows nav paths, and notices when it is not getting anywhere. */
class Mover {
  goal: Vec3 | null = null;
  failed = false;
  private path: Vec3[] = [];
  private i = 0;
  private planAt = -1e9;
  private checkAt = 0;
  private checkPos: Vec3 = [0, 0, 0];
  private stuck = 0;
  private jumpUntil = 0;
  private sidestepUntil = 0;
  private side = 1;
  private readonly rng: () => number;

  constructor(rng: () => number) { this.rng = rng; }

  setGoal(goal: Vec3, c: Ctx): boolean {
    this.goal = goal;
    this.failed = false;
    this.stuck = 0;
    this.checkAt = c.now + 600;
    this.checkPos = [...c.view.move.pos];
    if (this.plan(c)) return true;
    this.stop();
    return false;
  }

  stop(): void {
    this.goal = null;
    this.path = [];
  }

  private plan(c: Ctx): boolean {
    this.planAt = c.now;
    this.i = 0;
    const p = this.goal && c.nav.path(c.view.move.pos, this.goal);
    if (!p || p.length === 0) {
      this.path = [];
      return false;
    }
    this.path = p;
    // Skip the first node when we are already past it.
    if (p.length > 1 && hdist(c.view.move.pos, p[0]!) < 0.6) this.i = 1;
    return true;
  }

  /** Direction to walk in now, or null when there or giving up (see `failed`). */
  drive(c: Ctx, tol: number): { dir: [number, number]; jump: boolean; left: number } | null {
    const goal = this.goal;
    if (!goal) return null;
    const { pos, grounded } = c.view.move;
    const toGoal = hdist(pos, goal);
    if (toGoal <= tol && Math.abs(pos[1] - goal[1]) < 1.3) {
      this.stop();
      return null;
    }
    if (this.path.length === 0 || c.now - this.planAt > 3000) {
      if (!this.plan(c)) {
        this.failed = true;
        this.stop();
        return null;
      }
    }
    const path = this.path;
    while (this.i < path.length - 1) {
      const wp = path[this.i]!, next = path[this.i + 1]!;
      const level = Math.abs(wp[1] - pos[1]) < 0.6;
      if ((hdist(pos, wp) < 0.35 && level) || (level && hdist(pos, next) < hdist(wp, next) - 0.1)) this.i++;
      else break;
    }
    let target = path[this.i]!;
    if (this.i === path.length - 1 && hdist(pos, target) < 0.3) {
      // End of the path but not at the goal: it is off the grid. Close enough counts.
      if (toGoal > 1.6) {
        this.stop();
        return null;
      }
      target = goal;
    }
    // Notice standing still.
    if (c.now >= this.checkAt) {
      const moved = hdist(pos, this.checkPos) + Math.abs(pos[1] - this.checkPos[1]);
      this.stuck = moved < 0.2 ? this.stuck + 1 : 0;
      this.checkPos = [...pos];
      this.checkAt = c.now + 500;
      if (this.stuck === 1) this.jumpUntil = c.now + 120;
      else if (this.stuck === 2 || this.stuck === 3) {
        this.side = this.rng() < 0.5 ? -1 : 1;
        this.sidestepUntil = c.now + 350;
        this.jumpUntil = c.now + 120;
        this.plan(c);
        if (this.path.length > 0) target = this.path[this.i]!;
      } else if (this.stuck >= 5) {
        this.failed = true;
        this.stop();
        return null;
      }
    }
    let dx = target[0] - pos[0], dz = target[2] - pos[2];
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    if (c.now < this.sidestepUntil) [dx, dz] = [-dz * this.side, dx * this.side];
    const climb = grounded && target[1] - pos[1] > 0.45 && d < 1.1;
    let left = toGoal;
    if (this.i < path.length - 1) left = Math.max(left, d + hdist(target, goal));
    return { dir: [dx, dz], jump: climb || c.now < this.jumpUntil, left };
  }
}

// --------------------------------------------------------------- prop logic

type PropStage = 'choose' | 'toProp' | 'toSpot' | 'settle' | 'hidden' | 'flee' | 'errand';
/** How far a prop with errands looks for its next hiding place. */
const ERRAND_REST = 18;

/** The change of Musical Chairs that this bot has to make, if music is playing. */
function changeOf(view: BotView): { from: Seat; endsAt: number } | null {
  const v = view.modeView;
  return isChairsView(v) && v.endsAt && v.seat ? { from: v.seat, endsAt: v.endsAt } : null;
}

class PropMind {
  private stage: PropStage = 'choose';
  private want: ActiveProp | null = null;
  private tries = 0;
  private sentAt: Record<string, number> = {};
  private askedAt = 0;
  private spotYaw = 0;
  private lastHp = -1;
  private dressed = false;
  private senseAt = 0;
  private hiddenSince = 0;
  private moveOnAt = 0;
  private decoyAt = 0;
  private hopAt = 0;
  /** When it has rested enough to set out on an errand. */
  private errandAt = 0;
  private errand: readonly number[] | null = null;
  /** Frozen in the open until then, because a hunter is looking. */
  private freezeUntil = 0;
  private yaw = 0;
  /** The change of Musical Chairs this bot has set out on, by when it ends. */
  private changing = 0;
  private readonly mover: Mover;
  private readonly rng: () => number;
  private readonly nerve: number;

  constructor(rng: () => number) {
    this.rng = rng;
    this.mover = new Mover(rng);
    this.nerve = 0.3 + rng() * 0.7;
  }

  private send(actions: ClientMsg[], msg: ClientMsg, now: number, every = 400): void {
    const key = msg.t + ('locked' in msg ? String(msg.locked) : '');
    if (now - (this.sentAt[key] ?? -1e9) < every) return;
    this.sentAt[key] = now;
    actions.push(msg);
  }

  private hunters(c: Ctx) {
    return c.view.people.filter((p) => p.role === 'hunter');
  }

  private nearestHunter(c: Ctx): number {
    let best = Infinity;
    for (const h of this.hunters(c)) best = Math.min(best, hdist(h.pos, c.view.move.pos));
    return best;
  }

  /** True when some hunter has a clear line to this bot. */
  private watched(c: Ctx, within: number): boolean {
    const me = c.view.move.pos;
    const mid: Vec3 = [me[0], me[1] + 0.4, me[2]];
    return this.hunters(c).some((h) => hdist(h.pos, me) < within
      && sees(c.world, [h.pos[0], h.pos[1] + EYE_HEIGHT, h.pos[2]], mid, 0.5));
  }

  /** No hunter stands near where the errand leads, and none is close by here. */
  private errandSafe(c: Ctx, goal: readonly number[], clear = 9): boolean {
    return this.nearestHunter(c) > clear && this.hunters(c).every((h) => hdist(h.pos, goal) > clear);
  }

  private chooseProp(c: Ctx): void {
    const { view, map } = c;
    const change = changeOf(view);
    const counts = new Map<string, number>();
    for (const p of view.props) counts.set(p.prop, (counts.get(p.prop) ?? 0) + 1);
    let total = 0;
    const weights = view.props.map((p) => {
      const def = getProp(map, p.prop);
      if (!def || p.prop === change?.from.prop) return 0;
      const far = hdist(p.pos, view.move.pos);
      // Common things blend in; huge or tiny ones are awkward to hide as.
      // During a change there is no time for a long walk.
      let w = (1 + (counts.get(p.prop) ?? 1)) / (1 + far / (change ? 4 : 12));
      const bulk = Math.max(def.size[0], def.size[2]);
      if (bulk > 1.4 || def.size[1] > 1.6) w *= 0.3;
      if (def.size[1] < 0.3) w *= 0.5;
      total += w;
      return w;
    });
    this.tries++;
    if (total <= 0 || this.tries > 6) {
      this.want = null;
      this.startSpot(c);
      return;
    }
    let roll = this.rng() * total;
    let pick = view.props[0]!;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i]!;
      if (roll <= 0) { pick = view.props[i]!; break; }
    }
    this.want = pick;
    if (hdist(pick.pos, view.move.pos) < DISGUISE_RANGE - 1.5 || this.mover.setGoal([...pick.pos], c)) {
      this.stage = 'toProp';
      this.askedAt = 0;
    }
  }

  /** Picks somewhere furniture would plausibly stand: by a wall, among its own kind. */
  private startSpot(c: Ctx): void {
    const { view, world, nav, map } = c;
    const me = view.move.pos;
    const change = changeOf(view);
    const def = getProp(map, view.prop);
    const collider = colliderFor(def);
    const half = def ? Math.min(def.size[0], def.size[2]) / 2 : 0.35;
    const hiding = view.phase === 'hiding';
    // During a change, near enough to be there before the hunters can see again.
    const reach = change ? Math.max(13, ((change.endsAt - (CHANGE_MS - CHANGE_COVER_MS) - c.now) / 1000) * 3)
      : hiding ? Math.max(8, ((view.phaseEndsAt - c.now) / 1000 - 4) * 3)
      : view.errand !== undefined ? ERRAND_REST : 60;
    const hunterSpawns = map.def.spawns.hunters;
    const threats = this.hunters(c);
    let best: Vec3 | null = null, bestScore = -Infinity, bestYaw = 0;
    for (let s = 0; s < 22; s++) {
      const p = nav.randomPoint(this.rng);
      const far = hdist(p, me);
      if (far > reach && s < 16) continue;
      let score = this.rng() * 1.5;
      if (change && Math.hypot(p[0] - change.from.pos[0], p[1] - change.from.pos[1], p[2] - change.from.pos[2]) < CHANGE_DISTANCE + 1.2) score -= 20;
      // Walls close by.
      let wallD = Infinity, wallN: [number, number] = [0, 1], walls = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const dir: Vec3 = [Math.sin(a), 0, Math.cos(a)];
        const hit = world.raycast([p[0], p[1] + 0.45, p[2]], dir, 1.6);
        if (!hit || hit.propIndex >= 0) continue;
        walls++;
        if (hit.distance < wallD) { wallD = hit.distance; wallN = [-dir[0], -dir[2]]; }
      }
      score += Math.min(walls, 4) * 0.9;
      let kinYaw: number | null = null, near = 0;
      for (const o of view.props) {
        const d = hdist(o.pos, p);
        if (d < 0.9) score -= 2;
        else if (d < 5 && o.prop === view.prop) { score += 2.2; kinYaw = o.yaw; }
        else if (d < 3 && near < 3) { near++; score += 0.5; }
      }
      let spawnD = Infinity;
      for (const h of hunterSpawns) spawnD = Math.min(spawnD, hdist(h.pos, p));
      score += (Math.min(spawnD, 25) / 25) * 1.5;
      for (const t of threats) if (hdist(t.pos, p) < 12) score -= 3;
      for (const o of view.people) if (o.role === 'prop' && hdist(o.pos, p) < 2) score -= 2;
      if (score <= bestScore) continue;
      // Tuck in against the wall, facing the room, when there is one.
      let spot: Vec3 = p, yaw = kinYaw ?? Math.round(this.rng() * 4) * (Math.PI / 2);
      if (wallD < 1.6) {
        const gap = wallD - half - 0.08;
        const tucked: Vec3 = [p[0] - wallN[0] * gap, p[1], p[2] - wallN[1] * gap];
        if (gap > 0 && world.fits([tucked[0], tucked[1] + 0.05, tucked[2]], collider)) spot = tucked;
        if (kinYaw === null) yaw = Math.atan2(wallN[0], wallN[1]);
      }
      best = spot; bestScore = score; bestYaw = yaw;
    }
    this.spotYaw = bestYaw + (this.rng() - 0.5) * 0.12;
    this.stage = best && this.mover.setGoal(best, c) ? 'toSpot' : 'settle';
    this.decoyAt = c.now + 1500 + this.rng() * 5000;
  }

  private startFlee(c: Ctx): void {
    const me = c.view.move.pos;
    const threats = this.hunters(c);
    let best: Vec3 | null = null, bestScore = -Infinity;
    for (let s = 0; s < 14; s++) {
      const p = c.nav.randomPoint(this.rng);
      let away = 40;
      for (const t of threats) away = Math.min(away, hdist(t.pos, p));
      const far = hdist(p, me);
      const score = away - Math.abs(far - 18) * 0.4 + this.rng() * 4;
      if (far > 6 && score > bestScore) { best = p; bestScore = score; }
    }
    this.stage = 'flee';
    if (!best || !this.mover.setGoal(best, c)) this.startSpot(c);
  }

  think(c: Ctx, actions: ClientMsg[], yaw: number): Intent {
    const { view, now } = c;
    this.yaw = yaw;
    const change = changeOf(view);
    const me = view.move.pos;
    const out: Intent = { dir: null, speed: 1, sprint: false, jump: false, yaw, pitch: 0, turn: 5 };
    const hunting = view.phase === 'hunting';
    const hurt = this.lastHp >= 0 && view.hp < this.lastHp;
    this.lastHp = view.hp;

    // Put back at the start by the game mode: it needs a new disguise.
    if (this.dressed && !view.prop) {
      this.mover.stop();
      this.stage = 'choose';
      this.tries = 0;
    } else if (hurt && this.stage !== 'flee') this.startFlee(c);
    else if (change && this.changing !== change.endsAt) {
      // The music started: up, and be something else somewhere else.
      this.mover.stop();
      this.tries = 0;
      this.stage = 'choose';
    }
    this.dressed = view.prop !== null;
    this.changing = change?.endsAt ?? 0;
    const moving = this.stage === 'toProp' || this.stage === 'toSpot' || this.stage === 'flee' || this.stage === 'errand';
    if (moving && view.locked) this.send(actions, { t: 'lock', locked: false }, now);

    switch (this.stage) {
      case 'choose':
        this.chooseProp(c);
        break;

      case 'toProp': {
        const want = this.want!;
        if (view.prop === want.prop) {
          this.mover.stop();
          this.startSpot(c);
          break;
        }
        const d = hdist(want.pos, me);
        const close = d < DISGUISE_RANGE - 1.5;
        const hurry = view.phase === 'hiding' && view.phaseEndsAt - now < 6000;
        if (close || (hurry && d < DISGUISE_RANGE - 0.3)) {
          out.yaw = yawTo(want.pos[0] - me[0], want.pos[2] - me[2]);
          if (Math.abs(angDiff(out.yaw, this.yaw)) < 0.5) {
            if (this.askedAt === 0) this.askedAt = now;
            this.send(actions, { t: 'disguise', propIndex: want.index }, now, 500);
          }
          if (d < 1.6) this.mover.stop();
        }
        const step = this.mover.drive(c, 1.4);
        if (step) {
          out.dir = step.dir; out.jump = step.jump; out.sprint = step.left > 5;
          if (!close) out.yaw = yawTo(step.dir[0], step.dir[1]);
        } else if (this.mover.failed || !close) {
          this.stage = 'choose'; // cannot get near it: pick something else
        }
        if (this.askedAt > 0 && now - this.askedAt > 4000) this.stage = 'choose'; // the room keeps saying no
        break;
      }

      case 'toSpot': {
        const step = this.mover.drive(c, 0.15);
        if (!step) {
          this.stage = 'settle';
          break;
        }
        out.dir = step.dir; out.jump = step.jump;
        out.sprint = (!hunting || !!change) && step.left > 6;
        out.speed = step.left < 0.7 ? Math.max(0.35, step.left / 0.7) : 1;
        out.yaw = yawTo(step.dir[0], step.dir[1]);
        if (view.prop && view.decoysLeft > 0 && now >= this.decoyAt && step.left > 5) {
          this.send(actions, { t: 'decoy' }, now, 8000);
        }
        break;
      }

      case 'settle': {
        out.yaw = this.spotYaw;
        const still = view.move.grounded && Math.hypot(view.move.vel[0], view.move.vel[2]) < 0.1;
        const rest = () => {
          this.stage = 'hidden';
          this.hiddenSince = now;
          this.errandAt = now + 1500 + this.rng() * 9000 * (1.3 - this.nerve);
          this.moveOnAt = now + 50_000 + this.rng() * 70_000;
        };
        if (view.locked) rest();
        else if (still && Math.abs(angDiff(this.spotYaw, this.yaw)) < 0.03) {
          if (view.prop) this.send(actions, { t: 'lock', locked: true }, now);
          else rest();
        }
        break;
      }

      case 'hidden': {
        out.yaw = this.spotYaw;
        if (!view.prop && view.props.length > 0 && this.tries <= 6) {
          this.stage = 'choose';
          break;
        }
        if (now < this.senseAt) break;
        this.senseAt = now + 200;
        if (change && change.endsAt - now > 1500) {
          const { changed, done } = seatProgress(change.from, me, view.prop);
          if (!done) {
            if (changed) this.startSpot(c);
            else if (this.tries <= 6) this.stage = 'choose';
            break;
          }
        }
        const near = this.nearestHunter(c);
        if (hunting && view.prop && now >= view.tauntReadyAt && near > 20 && now - this.hiddenSince > 5000
          && this.rng() < 0.012 * this.nerve) {
          this.send(actions, { t: 'taunt', id: Math.floor(this.rng() * TAUNT_COUNT) }, now, 3000);
        }
        if (hunting && view.prop && view.errand && now >= this.errandAt && this.errandSafe(c, view.errand)) {
          this.stage = 'errand';
          this.errand = null;
          this.freezeUntil = 0;
          break;
        }
        if (hunting && now >= this.moveOnAt && near > 18 && !this.watched(c, 40)) this.startSpot(c);
        break;
      }

      case 'errand': {
        const goal = view.errand;
        // Done, or called off: hide again somewhere near.
        const moved = goal && this.errand && hdist(this.errand, goal) > 0.1;
        if (!goal || moved || !hunting || !this.errandSafe(c, goal, 6)) {
          this.mover.stop();
          this.startSpot(c);
          break;
        }
        if (!this.errand) {
          this.errand = goal;
          if (!this.mover.setGoal([...goal], c)) {
            this.errandAt = now + 5000;
            this.startSpot(c);
            break;
          }
        }
        if (now >= this.senseAt) {
          this.senseAt = now + 200;
          // Furniture that walks is caught at once, so it stands still for as long as someone looks its way.
          if (this.watched(c, 24)) this.freezeUntil = now + 700;
        }
        if (now < this.freezeUntil) break;
        const step = this.mover.drive(c, 0.9);
        if (step) {
          out.dir = step.dir; out.jump = step.jump;
          out.sprint = step.left > 5 && this.nearestHunter(c) > 15;
          out.yaw = yawTo(step.dir[0], step.dir[1]);
        } else if (this.mover.failed) {
          this.errandAt = now + 5000;
          this.startSpot(c);
        }
        break;
      }

      case 'flee': {
        const near = this.nearestHunter(c);
        if (near < LEAFLET_RADIUS - 1.5 && view.leafletsLeft > 0) this.send(actions, { t: 'leaflets' }, now, 2000);
        if (view.prop && view.decoysLeft > 0 && near > 6 && this.rng() < 0.05 && !this.watched(c, 40)) {
          this.send(actions, { t: 'decoy' }, now, 6000);
        }
        const step = this.mover.drive(c, 0.6);
        if (!step) {
          if (near < 9 && this.watched(c, 30)) this.startFlee(c);
          else this.startSpot(c);
          break;
        }
        out.dir = step.dir; out.sprint = true;
        out.yaw = yawTo(step.dir[0], step.dir[1]);
        out.turn = 9;
        if (now >= this.hopAt) this.hopAt = now + 500 + this.rng() * 900;
        out.jump = step.jump || this.hopAt - now < 80;
        break;
      }
    }
    return out;
  }
}

// ------------------------------------------------------------- hunter logic

interface Suspect {
  key: string;
  pos: Vec3;
  /** Height of the middle of the thing above its base. */
  mid: number;
  half: number;
  level: number;
  sure: boolean;
  seenAt: number;
  shots: number;
}

class HunterMind {
  private readonly suspects = new Map<string, Suspect>();
  private readonly cleared = new Set<string>();
  private readonly visited = new Map<string, number>();
  private target: Suspect | null = null;
  private layout: readonly ActiveProp[] | null = null;
  private placed = new Map<string, ActiveProp[]>();
  private senseAt = 0;
  private nextShotAt = 0;
  private aimOff: Vec3 = [0, 0, 0];
  private lookUntil = 0;
  private lookFrom = 0;
  private clue: { pos: Vec3; until: number } | null = null;
  private huntStart = 0;
  private chaseAt = 0;
  private yaw = 0;
  private pitch = 0;
  private readonly mover: Mover;
  private readonly rng: () => number;
  private readonly skill: number;
  private readonly sway: number;

  constructor(rng: () => number) {
    this.rng = rng;
    this.mover = new Mover(rng);
    this.skill = 0.35 + rng() * 0.55;
    this.sway = rng() * TAU;
  }

  /** True when an object stands exactly where the round's layout puts one of its kind. */
  private inPlace(view: BotView, o: BotView['objects'][number]): boolean {
    if (this.layout !== view.props) {
      this.layout = view.props;
      this.placed = new Map();
      for (const p of view.props) {
        const k = `${Math.round(p.pos[0])},${Math.round(p.pos[2])}`;
        const list = this.placed.get(k);
        if (list) list.push(p); else this.placed.set(k, [p]);
      }
    }
    const rx = Math.round(o.pos[0]), rz = Math.round(o.pos[2]);
    for (let ix = rx - 1; ix <= rx + 1; ix++) {
      for (let iz = rz - 1; iz <= rz + 1; iz++) {
        const list = this.placed.get(`${ix},${iz}`);
        if (list?.some((p) => p.prop === o.prop && hdist(p.pos, o.pos) < 0.12 && Math.abs(p.pos[1] - o.pos[1]) < 0.3)) {
          return true;
        }
      }
    }
    return false;
  }

  private look(c: Ctx): void {
    const { view, world, map, now } = c;
    const me = view.move.pos;
    const eye: Vec3 = [me[0], me[1] + EYE_HEIGHT, me[2]];
    const elapsed = 0.1;

    for (const s of view.sounds) {
      // Ears give a rough direction, not a spot.
      const blur = 2 + (1 - this.skill) * 4;
      this.clue = {
        pos: [s.pos[0] + (this.rng() - 0.5) * blur, s.pos[1], s.pos[2] + (this.rng() - 0.5) * blur],
        until: now + 20_000,
      };
      if (!this.target) this.mover.stop();
    }
    if (this.clue && now > this.clue.until) this.clue = null;

    const note = (key: string, pos: Vec3, height: number, half: number, moving: boolean, odd: boolean) => {
      if (this.cleared.has(key)) return;
      const mid = height / 2;
      const centre: Vec3 = [pos[0], pos[1] + mid, pos[2]];
      const d = Math.hypot(centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]);
      if (d > 32) return;
      const off = Math.abs(angDiff(yawTo(centre[0] - eye[0], centre[2] - eye[2]), this.yaw));
      if (off > 1.05 && d > 2.5) return;
      if (!sees(world, eye, centre, Math.max(0.5, half + 0.25))) return;
      let s = this.suspects.get(key);
      if (!s) {
        s = { key, pos, mid, half, level: 0, sure: false, seenAt: now, shots: 0 };
        this.suspects.set(key, s);
      }
      s.pos = pos; s.mid = mid; s.half = half; s.seenAt = now;
      if (moving) { s.sure = true; s.level = 9; }
      else if (odd) {
        const hot = this.clue && hdist(this.clue.pos, pos) < 7 ? 3 : 1;
        // Bots know the layout by heart, so they must be slow to notice. Higher and hunters win nearly always.
        s.level += elapsed * this.skill * 0.1 * hot * (d < 5 ? 1 : 5 / d);
      }
    };

    for (const o of view.objects) {
      const odd = !this.inPlace(view, o);
      if (!o.moving && !odd) continue;
      const def = getProp(map, o.prop);
      note(o.key, o.pos, def?.size[1] ?? 0.8, def ? Math.min(def.size[0], def.size[2]) / 2 : 0.3, o.moving, odd);
    }
    for (const p of view.people) {
      if (p.role === 'prop') note(`person:${p.id}`, p.pos, 1.5, 0.3, true, true);
    }

    // Choose whom to go after.
    const careful = view.hp <= WRONG_HIT_COST * 3;
    let best: Suspect | null = null, bestScore = -Infinity;
    for (const s of this.suspects.values()) {
      if (now - s.seenAt > 6000 && !s.sure) continue; // out of sight, but the doubt stays
      if (s.level < 1 || (careful && !s.sure)) continue;
      const score = (s.sure ? 30 : 0) - hdist(s.pos, me) - (now - s.seenAt) / 500 + (s === this.target ? 4 : 0);
      if (score > bestScore) { best = s; bestScore = score; }
    }
    if (best !== this.target) {
      this.target = best;
      this.mover.stop();
      this.chaseAt = 0;
      // A moment to react before the first shot.
      this.nextShotAt = Math.max(this.nextShotAt, now + 250 + (1 - this.skill) * 500 * this.rng());
    }
  }

  private pickPatrol(c: Ctx): void {
    const me = c.view.move.pos;
    let best: Vec3 | null = null, bestScore = -Infinity;
    for (let s = 0; s < 10; s++) {
      const p = c.nav.randomPoint(this.rng);
      const seen = this.visited.get(`${Math.floor(p[0] / 6)},${Math.floor(p[2] / 6)}`);
      const age = seen === undefined ? 120 : Math.min(120, (c.now - seen) / 1000);
      const far = hdist(p, me);
      const score = age - Math.abs(far - 14) * 1.2 + this.rng() * 20;
      if (score > bestScore) { best = p; bestScore = score; }
    }
    if (best) this.mover.setGoal(best, c);
  }

  think(c: Ctx, actions: ClientMsg[], yaw: number, pitch: number): Intent {
    const { view, now, world } = c;
    this.yaw = yaw;
    this.pitch = pitch;
    const me = view.move.pos;
    const out: Intent = { dir: null, speed: 1, sprint: false, jump: false, yaw, pitch: 0, turn: 4.5 };
    if (view.phase !== 'hunting') return out;
    if (this.huntStart === 0) this.huntStart = now;
    this.visited.set(`${Math.floor(me[0] / 6)},${Math.floor(me[2] / 6)}`, now);

    if (now < view.blindedUntil) {
      // Paper in the face: stand and flail, and see nothing.
      this.target = null;
      this.mover.stop();
      out.yaw = yaw + 0.5;
      out.turn = 2;
      return out;
    }
    if (now >= this.senseAt) {
      this.senseAt = now + 100;
      this.look(c);
    }

    const t = this.target;
    if (t) {
      const eye: Vec3 = [me[0], me[1] + EYE_HEIGHT, me[2]];
      const gone = t.key.startsWith('person:')
        ? !view.people.some((p) => `person:${p.id}` === t.key)
        : !view.objects.some((o) => o.key === t.key);
      if (gone || now - t.seenAt > 5000 || t.shots >= 9) {
        if (t.shots >= 9) this.cleared.add(t.key);
        this.suspects.delete(t.key);
        this.target = null;
        this.mover.stop();
        return out;
      }
      const aim: Vec3 = [t.pos[0] + this.aimOff[0], t.pos[1] + t.mid + this.aimOff[1], t.pos[2] + this.aimOff[2]];
      const dx = aim[0] - eye[0], dy = aim[1] - eye[1], dz = aim[2] - eye[2];
      const flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy);
      const clearShot = now - t.seenAt < 400 && d < SHOT_RANGE
        && sees(world, eye, [t.pos[0], t.pos[1] + t.mid, t.pos[2]], Math.max(0.5, t.half + 0.25));
      out.turn = 5 + this.skill * 5;
      if (clearShot) {
        out.yaw = yawTo(dx, dz);
        out.pitch = Math.atan2(dy, flat);
        const fine = 0.015 + 0.12 / Math.max(d, 1);
        const aligned = Math.abs(angDiff(out.yaw, yaw)) < fine && Math.abs(out.pitch - pitch) < fine;
        if (aligned && now >= this.nextShotAt && now >= view.shootReadyAt) {
          actions.push({ t: 'shoot', yaw, pitch, at: now });
          t.shots++;
          this.nextShotAt = now + SHOT_COOLDOWN_MS + 40 + this.rng() * 160 * (1.4 - this.skill);
          const wobble = (1 - this.skill) * Math.min(0.45, t.half + 0.1) * (t.sure ? 1.6 : 1);
          this.aimOff = [(this.rng() - 0.5) * 2 * wobble, (this.rng() - 0.5) * wobble, (this.rng() - 0.5) * 2 * wobble];
        }
      }
      // Close in, but there is no need to stand on top of it.
      const want = t.sure ? 6 : 4.5;
      if (!clearShot || flat > want) {
        if (!this.mover.goal || now >= this.chaseAt) {
          this.chaseAt = now + 600;
          if (!this.mover.setGoal([...t.pos], c) && !clearShot) {
            this.cleared.add(t.key);
            this.suspects.delete(t.key);
            this.target = null;
            return out;
          }
        }
        const step = this.mover.drive(c, clearShot ? want : 1.2);
        if (step) {
          out.dir = step.dir; out.jump = step.jump; out.sprint = t.sure || step.left > 8;
          if (!clearShot) out.yaw = yawTo(step.dir[0], step.dir[1]);
        }
      } else {
        this.mover.stop();
      }
      return out;
    }

    // Nothing in the sights: follow up a noise, or patrol.
    if (now < this.lookUntil) {
      out.yaw = this.lookFrom + (1 - (this.lookUntil - now) / 2600) * TAU;
      out.turn = 3.5;
      return out;
    }
    if (!this.mover.goal) {
      const clue = this.clue;
      if (clue && hdist(clue.pos, me) <= 3) {
        clue.until = Math.min(clue.until, now + 6000);
        this.pickPatrol(c);
      } else if (!clue || !this.mover.setGoal([...clue.pos], c)) {
        this.pickPatrol(c);
      }
    }
    const step = this.mover.drive(c, 1);
    if (step) {
      out.dir = step.dir; out.jump = step.jump;
      out.sprint = !!this.clue && step.left > 6;
      // Head on a swivel while walking.
      out.yaw = yawTo(step.dir[0], step.dir[1]) + 0.75 * Math.sin(now / 850 + this.sway);
    } else {
      // Arrived (or gave up): have a good look round, and shout for a confession.
      this.lookUntil = now + 2600;
      this.lookFrom = yaw;
      if (now >= view.megaphoneReadyAt && now - this.huntStart > 12_000 && this.rng() < 0.6) {
        actions.push({ t: 'megaphone' });
      }
    }
    return out;
  }
}

// -------------------------------------------------------------------- brain

/** One bot. Give each bot its own seed; the same seed always plays the same way. */
export function createBot(seed: number): BotBrain {
  const rng = createRng(seed);
  let seq = 0;
  let yaw = (rng() - 0.5) * TAU, pitch = 0;
  let lastNow = 0;
  let lastKey = '';
  let lastPhase = '';
  let prop: PropMind | null = null;
  let hunter: HunterMind | null = null;

  return {
    think(view, world, nav, map) {
      const now = view.now;
      const dt = lastNow > 0 ? clamp((now - lastNow) / 1000, 0.001, 0.1) : 1 / 60;
      lastNow = now;
      const playing = (view.phase === 'hiding' || view.phase === 'hunting') && view.role !== 'spectator' && view.hp > 0;
      // A new round, a new role or a new map starts from scratch.
      const key = playing ? `${view.role}|${map.def.id}` : '';
      if (key !== lastKey || (view.phase === 'hiding' && lastPhase !== 'hiding')) {
        prop = null;
        hunter = null;
      }
      lastKey = key;
      lastPhase = view.phase;

      const actions: ClientMsg[] = [];
      const cmd: InputCmd = { seq: ++seq, mx: 0, mz: 0, yaw, pitch, buttons: 0 };
      if (!playing) return { cmd, actions };

      const ctx: Ctx = { view, world, nav, map, now };
      let intent: Intent;
      if (view.role === 'prop') {
        prop ??= new PropMind(rng);
        intent = prop.think(ctx, actions, yaw);
      } else {
        hunter ??= new HunterMind(rng);
        intent = hunter.think(ctx, actions, yaw, pitch);
      }

      // Turn the view smoothly, then express the wanted direction relative to it.
      const maxTurn = intent.turn * dt;
      yaw += clamp(angDiff(intent.yaw, yaw), -maxTurn, maxTurn);
      if (yaw > Math.PI) yaw -= TAU; else if (yaw < -Math.PI) yaw += TAU;
      pitch += clamp(clamp(intent.pitch, -1.4, 1.4) - pitch, -maxTurn, maxTurn);
      cmd.yaw = yaw;
      cmd.pitch = pitch;
      if (intent.dir) {
        const [dx, dz] = intent.dir;
        const s = Math.sin(yaw), co = Math.cos(yaw);
        cmd.mz = clamp((-s * dx - co * dz) * intent.speed, -1, 1);
        cmd.mx = clamp((co * dx - s * dz) * intent.speed, -1, 1);
        if (intent.sprint) cmd.buttons |= Button.Sprint;
      }
      if (intent.jump) cmd.buttons |= Button.Jump;
      return { cmd, actions };
    },
  };
}
