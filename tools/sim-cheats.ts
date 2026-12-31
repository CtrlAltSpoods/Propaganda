// Plays whole matches inside the real server code, with made-up players, to see whom the cheat checks ban.
// No browser and no network: each player is a small program that sends what a page would send, through a
// connection with lag, jitter and stalls. The map, the physics and the room are the real ones.
//
//   npx tsx tools/sim-cheats.ts [matches] [seed] [mode]     (or env MODE; a game mode such as hot_potato)
//
// Other modes than classic have hunts long enough for what happens in them.
//
// Honest players differ in frame rate, lag, hitches and how fast their hand is. Cheats are:
//   speed13, speed2  the page's clock runs 1.3 or 2 times too fast
//   silent           shots are sent at the nearest player, while the view looks elsewhere
//   snap             the view jumps onto the nearest player in one step and fires
//   esp              sees which objects are players, and aims at them by hand
//   eased            an aimbot that turns smoothly, as a hand would
//   smart            esp that leaves out players standing exactly where an object stands
// The last one is not expected to be caught: it shows what the checks cannot do.
import { Predictor } from '../client/net/predict.ts';
import { DEFAULT_SETTINGS, DISGUISE_RANGE, EYE_HEIGHT, INTERP_MS, SHOT_COOLDOWN_MS, STEP, moveParams } from '../shared/constants.ts';
import { forward } from '../shared/geometry.ts';
import { activeProps, builtinMap } from '../shared/maps/index.ts';
import { isBuiltMode } from '../shared/modes/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import type { ClientMsg, PlayerSnap, SelfSnap, ServerMsg } from '../shared/protocol.ts';
import { createRng } from '../shared/rng.ts';
import type { ActiveProp, Ban, LoadedMap, Phase, Role, RoomSettings, Vec3 } from '../shared/types.ts';
import type { MapStore } from '../server/contracts.ts';
import type { HeistView } from '../shared/modes/heist.ts';
import { buildNav, createBot } from '../server/game/bots.ts';
import { Room, type Link } from '../server/game/room.ts';
import { parseClientMsg } from '../server/game/validate.ts';
import type { Suspect } from '../server/game/watch.ts';
import { createLevelBook } from '../server/levels/book.ts';

export type Kind = 'honest' | 'speed13' | 'speed2' | 'silent' | 'snap' | 'esp' | 'eased' | 'smart';

export interface Profile {
  name: string;
  fps: number;
  /** Chance per frame of a long frame. */
  hitch: number;
  /** Milliseconds each way, and how much it varies. */
  lag: number;
  jitter: number;
  /** Stalls per second: nothing arrives for a while, then all of it at once. */
  stall: number;
  /** How fast the hand is: 1 is ordinary, 2 turns in half the time. */
  quick: number;
}

export const PROFILES: Profile[] = [
  { name: 'desktop, 144 fps, good line', fps: 144, hitch: 0, lag: 15, jitter: 5, stall: 0, quick: 1 },
  { name: 'desktop, 60 fps', fps: 60, hitch: 0.001, lag: 40, jitter: 20, stall: 0, quick: 1 },
  { name: 'fast hand, 240 fps', fps: 240, hitch: 0, lag: 25, jitter: 10, stall: 0, quick: 2.5 },
  { name: 'fast hand, 60 fps, hitches', fps: 60, hitch: 0.01, lag: 60, jitter: 40, stall: 0.01, quick: 2 },
  { name: 'old laptop, 30 fps', fps: 30, hitch: 0.01, lag: 80, jitter: 40, stall: 0.005, quick: 1 },
  { name: 'struggling, 18 fps', fps: 18, hitch: 0.03, lag: 120, jitter: 80, stall: 0.01, quick: 1.2 },
  { name: 'phone, touch, mobile data', fps: 45, hitch: 0.01, lag: 150, jitter: 120, stall: 0.03, quick: 0.6 },
  { name: 'bad wifi, 300 ms, long stalls', fps: 60, hitch: 0.005, lag: 300, jitter: 150, stall: 0.05, quick: 1.3 },
];

interface Look { yaw: number; pitch: number }
interface Plan {
  t0: number;
  dur: number;
  from: Look;
  to: Look;
  /** A second, smaller movement that corrects the first. */
  next: { dur: number; to: Look } | null;
  /** Fires while still turning. */
  spray: boolean;
  fireFrom: number;
  fireUntil: number;
  id: string | null;
}

const trim = (v: number) => Math.round(v * 1e4) / 1e4;
/** A page counts its yaw from -PI to PI. */
const wrap = (yaw: number) => yaw - Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
const ease = (k: number) => k * k * k * (10 - 15 * k + 6 * k * k);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

class Sim {
  readonly link: Link;
  suspect: Suspect | null = null;
  role: Role = 'spectator';
  phase: Phase = 'lobby';
  gone: string | null = null;
  bannedAfter = 0;
  huntedMs = 0;
  wrong = 0;
  right = 0;

  private world: CollisionWorld | null = null;
  private map: LoadedMap | null = null;
  private active: ActiveProp[] = [];
  private self: SelfSnap | null = null;
  private players: PlayerSnap[] = [];
  private snapNow = 0;
  private look: Look = { yaw: 0, pitch: 0 };
  private acc = 0;
  /** The page's own idea of where it stands, as the real client keeps it. */
  private readonly predictor = new Predictor();
  private frameAt = 0;
  private lastFrame = 0;
  private nextShot = 0;
  private stalledUntil = 0;
  private lastDeliver = 0;
  private plan: Plan | null = null;
  private decideAt = 0;
  private drift = 0;
  private walkUntil = 0;
  private disguised = false;
  private fired: { at: number; id: string | null } | null = null;
  private readonly duds = new Set<string>();
  readonly outbox: { at: number; msg: ClientMsg }[] = [];

  constructor(readonly id: string, readonly kind: Kind, readonly profile: Profile, private readonly rng: () => number, private readonly maps: MapStore) {
    this.link = {
      ping: profile.lag * 2,
      send: (msg) => this.hear(msg),
      raw: (text) => this.hear(JSON.parse(text) as ServerMsg),
      binary() {},
      congested: () => false,
    };
  }

  private hear(msg: ServerMsg): void {
    switch (msg.t) {
      case 'round':
        this.role = msg.role;
        this.self = null;
        this.plan = null;
        this.disguised = false;
        this.duds.clear();
        void this.maps.get(msg.mapId).then((map) => {
          this.map = map!;
          this.active = activeProps(map!.def, msg.layoutSeed);
          this.world?.dispose();
          this.world = createCollisionWorld(map!, this.active);
          this.say(this.lastFrame, { t: 'loaded', round: msg.round });
        });
        break;
      case 'phase':
        this.phase = msg.phase;
        break;
      case 'snap': {
        this.snapNow = msg.now;
        if (msg.self && !this.self) {
          const mine = msg.players.find((p) => p.id === this.id);
          if (mine) this.look = { yaw: mine.yaw, pitch: 0 };
          this.role = mine?.role ?? this.role;
        }
        const role = msg.players.find((p) => p.id === this.id)?.role;
        if (msg.self && role && role !== this.role) this.swap(role, msg.players.find((p) => p.id === this.id)!.yaw);
        this.self = msg.self;
        this.players = msg.players;
        if (msg.mode !== undefined) this.eggs = msg.mode?.id === 'heist' ? (msg.mode as HeistView).eggs.map((e) => e.p) : [];
        if (msg.self && this.world) this.predictor.reconcile(this.world, msg.self.move, msg.self.ack, this.params(msg.self));
        else this.predictor.reset();
        for (const ev of msg.events) {
          if (ev.e !== 'shot' || ev.by !== this.id || !this.fired) continue;
          if (ev.hit === 'player') this.right++;
          else if (ev.hit === 'prop' || ev.hit === 'decoy') {
            this.wrong++;
            // Whoever sees the players learns from a wasted shot that this one is no player.
            if (this.fired.id) this.duds.add(this.fired.id);
          }
        }
        break;
      }
      case 'left':
        this.gone = msg.reason;
        break;
      default:
    }
  }

  /** Caught, or caught someone, in a mode where that changes sides: a new body, as the real page treats it. */
  private swap(role: Role, yaw: number): void {
    this.role = role;
    this.predictor.reset();
    this.look = { yaw, pitch: 0 };
    this.plan = null;
    this.silentId = null;
    this.disguised = false;
    this.walkUntil = 0;
  }

  /** Blindfolded in the middle of the hunt. */
  private folded(self: SelfSnap): boolean {
    return this.role === 'hunter' && this.phase === 'hunting' && this.lastFrame < self.foldedUntil;
  }

  private params(self: SelfSnap) {
    return moveParams(this.role, getProp(this.map, self.prop), this.role === 'hunter' && (this.phase === 'hiding' || this.folded(self)));
  }

  private say(now: number, msg: ClientMsg): void {
    const p = this.profile;
    if (now >= this.stalledUntil && this.rng() < p.stall / 60) this.stalledUntil = now + 500 + this.rng() * 3500;
    const at = Math.max(this.lastDeliver, Math.max(now, this.stalledUntil) + p.lag + this.rng() * p.jitter);
    this.lastDeliver = at;
    this.outbox.push({ at, msg });
  }

  /** Runs every frame of this player's page up to `now`. */
  advance(now: number): void {
    if (!this.frameAt) this.frameAt = this.lastFrame = now;
    while (this.frameAt <= now && !this.gone) {
      const t = this.frameAt;
      this.frame(t, (t - this.lastFrame) / 1000);
      this.lastFrame = t;
      const p = this.profile;
      this.frameAt = t + (this.rng() < p.hitch ? 100 + this.rng() * 800 : (1000 / p.fps) * (0.9 + this.rng() * 0.2));
    }
  }

  private frame(now: number, dt: number): void {
    const self = this.self, world = this.world;
    const playing = this.phase === 'hiding' || this.phase === 'hunting' || this.phase === 'roundEnd';
    if (!self || !world || !playing) {
      this.acc = 0;
      return;
    }
    const hunting = this.phase === 'hunting' && this.role === 'hunter' && !this.folded(self);
    if (hunting) this.huntedMs += dt * 1000;
    let firing = false;
    let shotAt: Look | null = null;
    let mz = 0;
    if (this.role === 'hunter') {
      if (hunting) ({ firing, shotAt } = this.aim(now, dt, self));
      // Nobody aims well on the move.
      mz = this.plan || this.silentId ? 0 : 1;
    } else if (this.role === 'prop') {
      mz = this.hide(now, dt, self);
    }

    const speed = this.kind === 'speed13' ? 1.3 : this.kind === 'speed2' ? 2 : 1;
    this.acc = Math.min(this.acc + dt * speed, 0.25);
    if (this.acc >= STEP) {
      const cmds = [];
      while (this.acc >= STEP) {
        this.acc -= STEP;
        cmds.push(this.predictor.step(world, { mx: 0, mz, yaw: trim(wrap(this.look.yaw)), pitch: trim(this.look.pitch), buttons: 0 }, this.params(self)));
      }
      this.say(now, { t: 'input', cmds });
    }
    if (firing && now >= self.shootReadyAt && now >= this.nextShot) {
      this.nextShot = now + SHOT_COOLDOWN_MS;
      const at = shotAt ?? this.look;
      this.fired = { at: now, id: this.plan?.id ?? this.silentId };
      this.say(now, { t: 'shoot', yaw: trim(wrap(at.yaw)), pitch: trim(at.pitch), at: Math.round(this.snapNow - INTERP_MS) });
    }
  }

  // ------------------------------------------------------------------ props

  /** Where the golden eggs lie, in Prop Heist. */
  private eggs: Vec3[] = [];

  private hide(now: number, dt: number, self: SelfSnap): number {
    // Caught and put back at the start: all over again.
    if (this.disguised && !self.prop && this.eggs.length) this.disguised = false;
    if (this.disguised && this.eggs.length) {
      const eye = this.eye();
      const egg = [...this.eggs].sort((a, b) => len(sub(a, eye)) - len(sub(b, eye)))[0]!;
      if (self.locked) this.say(now, { t: 'lock', locked: false });
      this.look.yaw = this.toward(eye, egg).yaw + Math.sin(now / 900) * 0.6; // round whatever is in the way
      return Math.hypot(egg[0] - eye[0], egg[2] - eye[2]) > 0.8 ? 1 : 0;
    }
    if (!this.walkUntil) this.walkUntil = now + 1500 + this.rng() * 4000;
    if (now < this.walkUntil) {
      this.look.yaw += (this.rng() - 0.5) * 3 * dt;
      return 1;
    }
    if (!this.disguised) {
      this.disguised = true;
      const pos = self.move.pos;
      const near = this.active.map((a) => ({ a, d: len(sub(a.pos, pos)) })).filter((e) => e.d < DISGUISE_RANGE).sort((x, y) => x.d - y.d)[0];
      if (near) this.say(now, { t: 'disguise', propIndex: near.a.index });
      if (this.rng() < 0.7) this.say(now, { t: 'lock', locked: true });
      // Some keep moving about, which is what gives them away to an honest hunter.
      else this.walkUntil = now + 6000 + this.rng() * 8000;
    } else if (this.rng() < 0.3 * dt && this.rng() < 0.3) {
      this.walkUntil = now + 800 + this.rng() * 1500;
      this.say(now, { t: 'lock', locked: false });
    }
    return 0;
  }

  // ---------------------------------------------------------------- hunters

  private eye(): Vec3 {
    const pos = this.predictor.state.pos;
    return [pos[0], pos[1] + EYE_HEIGHT, pos[2]];
  }

  /** The view that looks from `eye` at `point`, turned the short way from where the player looks now. */
  private toward(eye: Vec3, point: Vec3): Look {
    const v = sub(point, eye);
    let yaw = Math.atan2(-v[0], -v[2]);
    while (yaw - this.look.yaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.look.yaw < -Math.PI) yaw += Math.PI * 2;
    return { yaw, pitch: Math.asin(v[1] / (len(v) || 1)) };
  }

  private sees(eye: Vec3, centre: Vec3, reach: number): boolean {
    const v = sub(centre, eye);
    const far = len(v);
    if (far > 30 || far < 0.5) return false;
    const hit = this.world!.raycast(eye, [v[0] / far, v[1] / far, v[2] / far], far);
    return !hit || hit.distance >= far - reach;
  }

  private box(prop: string | null): Vec3 {
    return getProp(this.map, prop)?.size ?? [0.7, 1.75, 0.7];
  }

  /** Players a cheat is shown, nearest first. `smart` leaves out any that stand exactly where an object does. */
  private marked(eye: Vec3): { id: string; centre: Vec3; size: Vec3 }[] {
    const out = [];
    for (const p of this.players) {
      if (p.role !== 'prop' || p.id === this.id || this.duds.has(p.id)) continue;
      if (this.kind === 'smart' && this.onObject(p)) continue;
      const size = this.box(p.prop);
      const centre: Vec3 = [p.p[0], p.p[1] + size[1] / 2, p.p[2]];
      if (this.sees(eye, centre, Math.max(size[0], size[2]))) out.push({ id: p.id, centre, size });
    }
    return out.sort((a, b) => len(sub(a.centre, eye)) - len(sub(b.centre, eye)));
  }

  private onObject(p: PlayerSnap): boolean {
    return this.active.some((a) => a.prop === p.prop && len(sub(a.pos, p.p)) < 0.01);
  }

  private silentId: string | null = null;

  private aim(now: number, dt: number, self: SelfSnap): { firing: boolean; shotAt: Look | null } {
    const eye = this.eye();
    const ready = now >= self.shootReadyAt && now >= this.nextShot;

    if (this.kind === 'silent') {
      this.wander(dt);
      const target = ready ? this.marked(eye)[0] : undefined;
      this.silentId = target?.id ?? null;
      return target ? { firing: true, shotAt: this.toward(eye, target.centre) } : { firing: false, shotAt: null };
    }
    if (this.kind === 'snap') {
      const target = ready ? this.marked(eye)[0] : undefined;
      this.silentId = target?.id ?? null;
      if (!target) {
        this.wander(dt);
        return { firing: false, shotAt: null };
      }
      this.look = this.toward(eye, target.centre);
      return { firing: true, shotAt: null };
    }

    const p = this.plan;
    if (p) {
      const k = (now - p.t0) / p.dur;
      if (k < 1) {
        const e = ease(k);
        this.look = { yaw: p.from.yaw + (p.to.yaw - p.from.yaw) * e, pitch: p.from.pitch + (p.to.pitch - p.from.pitch) * e };
        return { firing: p.spray, shotAt: null };
      }
      if (p.next) {
        this.look = { ...p.to };
        this.plan = { ...p, t0: now, dur: p.next.dur, from: { ...this.look }, to: p.next.to, next: null, fireFrom: now + p.next.dur + (p.fireFrom - p.t0 - p.dur), fireUntil: now + p.next.dur + (p.fireUntil - p.t0 - p.dur) };
        return { firing: p.spray, shotAt: null };
      }
      // A hand never holds quite still.
      this.look = { yaw: p.to.yaw + (this.rng() - 0.5) * 0.002, pitch: p.to.pitch + (this.rng() - 0.5) * 0.002 };
      if (now < p.fireFrom) return { firing: p.spray, shotAt: null };
      if (now < p.fireUntil) return { firing: true, shotAt: null };
      this.plan = null;
      this.decideAt = now + 300 + this.rng() * 2500;
      return { firing: false, shotAt: null };
    }
    if (now < this.decideAt) {
      this.wander(dt);
      return { firing: false, shotAt: null };
    }
    this.decideAt = now + 400 + this.rng() * 1200;

    // What to shoot at.
    let target: { id: string | null; centre: Vec3; size: Vec3 } | undefined;
    const cheat = this.kind === 'esp' || this.kind === 'eased' || this.kind === 'smart';
    if (cheat) {
      target = this.marked(eye)[0];
    } else {
      // An honest hunter spots a real player now and then, and otherwise tries objects that are in view.
      const real = this.players.filter((q) => q.role === 'prop' && !this.onObject(q) && (q.moving || this.rng() < 0.15));
      const spotted = real.map((q) => ({ id: q.id, size: this.box(q.prop), p: q.p }))
        .map((q) => ({ id: q.id, size: q.size, centre: [q.p[0], q.p[1] + q.size[1] / 2, q.p[2]] as Vec3 }))
        .filter((q) => this.sees(eye, q.centre, Math.max(q.size[0], q.size[2])));
      if (spotted.length && this.rng() < 0.6) target = spotted[Math.floor(this.rng() * spotted.length)];
      else if (this.rng() < 0.6) {
        for (let tries = 0; tries < 12 && !target; tries++) {
          const a = this.active[Math.floor(this.rng() * this.active.length)]!;
          const size = this.box(a.prop);
          const centre: Vec3 = [a.pos[0], a.pos[1] + size[1] / 2, a.pos[2]];
          if (this.sees(eye, centre, Math.max(size[0], size[2]))) target = { id: null, centre, size };
        }
      }
    }
    if (!target) return { firing: false, shotAt: null };

    const exact = this.kind === 'eased';
    // People aim near the middle, not at it.
    const spread = exact ? 0 : 0.3;
    const point: Vec3 = [
      target.centre[0] + this.gauss() * spread * target.size[0] / 2,
      target.centre[1] + this.gauss() * spread * target.size[1] / 2,
      target.centre[2] + this.gauss() * spread * target.size[2] / 2,
    ];
    const to = this.toward(eye, point);
    const turn = Math.hypot(to.yaw - this.look.yaw, to.pitch - this.look.pitch);
    const dur = exact ? 110 : (110 + 140 * Math.log2(1 + turn * 4) * (0.7 + this.rng() * 0.6)) / this.profile.quick;
    // Most turns overshoot or fall short a little, and are then corrected.
    const miss = exact || this.rng() < 0.3 ? 0 : (this.rng() - 0.4) * 0.2;
    const first: Look = { yaw: to.yaw + (to.yaw - this.look.yaw) * miss, pitch: to.pitch + (to.pitch - this.look.pitch) * miss };
    const wait = exact || this.rng() < 0.3 ? 0 : 40 + this.rng() * 260;
    this.plan = {
      t0: now, dur, from: { ...this.look }, to: first, next: miss ? { dur: (70 + this.rng() * 90) / this.profile.quick, to } : null,
      spray: !exact && this.rng() < 0.1, fireFrom: now + dur + wait, fireUntil: now + dur + wait + 100 + this.rng() * 600, id: target.id,
    };
    return { firing: false, shotAt: null };
  }

  /** Looks about while walking. */
  private wander(dt: number): void {
    if (this.rng() < dt) this.drift = (this.rng() - 0.5) * 2.4;
    this.look.yaw += this.drift * dt;
    this.look.pitch += (-0.1 - this.look.pitch) * dt;
  }

  private gauss(): number {
    return (this.rng() + this.rng() + this.rng() + this.rng() - 2) * 0.87;
  }
}

export interface Outcome {
  kind: Kind;
  profile: string;
  /** The sentence in the ban list, or null when they were never banned. */
  banned: string | null;
  /** Seconds they had hunted when it happened. */
  after: number;
  hunted: number;
  shots: number;
  offShots: number;
  hits: number;
  snaps: number;
  objects: number;
  baits: number;
  paceStrikes: number;
}

/** One match of 16 players on a built-in map. `cast` says who plays; the rest are honest. */
export async function playMatch(seed: number, cast: Kind[], opts: { mapId?: string; rounds?: number; huntSeconds?: number; profiles?: Profile[]; settings?: Partial<RoomSettings> } = {}): Promise<Outcome[]> {
  const rng = createRng(seed);
  const def = builtinMap(opts.mapId ?? 'print_works')!;
  const loaded: LoadedMap = { def };
  const maps = {
    list: () => [{ id: def.id, name: def.name, tagline: '', description: '', imported: false, propCount: def.props.length }],
    has: (id: string) => id === def.id,
    get: async (id: string) => (id === def.id ? loaded : null),
    propChoices: () => null,
  } as unknown as MapStore;
  let t = 1_000_000;
  const bans = new Map<string, Ban>();
  const mode = opts.settings?.mode ?? 'classic';
  const settings = {
    ...DEFAULT_SETTINGS, mapId: def.id, maxPlayers: 16, rounds: opts.rounds ?? 6, hideSeconds: 10, huntSeconds: opts.huntSeconds ?? (mode === 'classic' ? 90 : 180),
    hunters: 8, caughtBecomeHunters: false, isPublic: false, ...opts.settings,
  };
  const room = new Room('SIMUL', settings, {
    maps, log: { info() {}, warn() {}, error(msg, extra) { console.error(msg, extra); } }, levels: createLevelBook({ now: () => t }),
    now: () => t, rng, createWorld: createCollisionWorld, createBot, buildNav: mode === 'heist' ? buildNav : () => null,
    onMemberGone() {}, onClosed() {}, onBan: (_, ban) => bans.set(ban.id, ban),
  }, settings);

  const profiles = opts.profiles ?? PROFILES;
  const sims: Sim[] = [];
  for (let i = 0; i < 16; i++) {
    const sim = new Sim(`g_sim${seed}_${i}`, cast[i] ?? 'honest', profiles[Math.floor(rng() * profiles.length)]!, rng, maps);
    sims.push(sim);
    room.addHuman({ id: sim.id, name: `Player ${i}`, avatarUrl: null, kind: 'guest' }, sim.link);
    sim.suspect = (room.members.get(sim.id) as { suspect: Suspect }).suspect;
  }
  room.handle(sims[0]!.id, { t: 'start' });

  while (!room.closed && room.phase !== 'matchEnd' && room.phase !== 'lobby') {
    t += 1000 / 60;
    if (room.phase === 'loading') await new Promise((r) => setImmediate(r));
    for (const sim of sims) {
      if (sim.gone) continue;
      sim.advance(t);
      while (sim.outbox.length && sim.outbox[0]!.at <= t) {
        const msg = parseClientMsg(JSON.stringify(sim.outbox.shift()!.msg));
        if (msg) room.handle(sim.id, msg);
        if (bans.has(sim.id) && !sim.bannedAfter) sim.bannedAfter = sim.huntedMs;
      }
    }
    room.tick(t);
  }
  room.close();
  return sims.map((s) => {
    const x = s.suspect!;
    return {
      kind: s.kind, profile: s.profile.name, banned: bans.get(s.id)?.detail ?? null, after: Math.round(s.bannedAfter / 1000), hunted: Math.round(s.huntedMs / 1000),
      shots: x.shots, offShots: x.offShots, hits: x.judgedHits, snaps: x.snaps, objects: x.objects, baits: x.baits, paceStrikes: x.paceStrikes,
    };
  });
}

if (process.argv[1]?.endsWith('sim-cheats.ts')) {
  const matches = Number(process.argv[2] ?? 6), seed = Number(process.argv[3] ?? 1), mode = process.argv[4] ?? process.env.MODE;
  if (mode && !isBuiltMode(mode)) throw new Error(`No built mode is called ${mode}`);
  const cheats: Kind[] = ['speed13', 'speed2', 'silent', 'snap', 'esp', 'eased', 'smart'];
  const all: Outcome[] = [];
  const began = Date.now();
  for (let i = 0; i < matches; i++) {
    // Every other match has honest players only. In the others, cheats take the first places.
    const mapId = ['print_works', 'town', 'metro', 'showroom', 'harbour'][i % 5]!;
    const out = await playMatch(seed * 1000 + i, i % 2 ? [] : cheats, { mapId, ...(isBuiltMode(mode) && { settings: { mode } }) });
    all.push(...out);
    console.log(`match ${i + 1} on ${mapId}: ${out.filter((o) => o.banned).map((o) => o.kind).join(', ') || 'nobody'} banned (${Math.round((Date.now() - began) / 1000)} s)`);
  }
  const sum = (list: Outcome[], key: keyof Outcome) => list.reduce((n, o) => n + (o[key] as number), 0);
  console.log('\nkind       players  banned  after(s)  shots  off  hits  snaps  objects  baits  pace');
  for (const kind of ['honest', ...cheats] as Kind[]) {
    const list = all.filter((o) => o.kind === kind);
    const banned = list.filter((o) => o.banned);
    const after = banned.length ? Math.round(sum(banned, 'after') / banned.length) : '-';
    console.log([kind.padEnd(10), list.length, banned.length, after, sum(list, 'shots'), sum(list, 'offShots'), sum(list, 'hits'), sum(list, 'snaps'), sum(list, 'objects'), sum(list, 'baits'), sum(list, 'paceStrikes')]
      .map((v, i) => (i ? String(v).padStart(7) : v)).join(' '));
  }
  console.log('\nhonest players by kind of page:');
  for (const p of PROFILES) {
    const list = all.filter((o) => o.kind === 'honest' && o.profile === p.name);
    console.log(`  ${p.name.padEnd(32)} ${String(list.length).padStart(4)} players, ${sum(list, 'hunted')} s hunting, ${sum(list, 'shots')} shots, flags: ${sum(list, 'offShots')} off, ${sum(list, 'snaps')} snaps, ${sum(list, 'baits')} baits of ${sum(list, 'objects')} objects, ${sum(list, 'paceStrikes')} pace; banned ${list.filter((o) => o.banned).length}`);
  }
  for (const o of all.filter((x) => x.banned)) console.log(`  ${o.kind} (${o.profile}): ${o.banned}`);
}
