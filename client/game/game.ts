/**
 * One room's play: loads each round's map, predicts the local player, draws
 * everyone else a little in the past, and turns input into actions.
 */
import {
  DISGUISE_RANGE, EYE_HEIGHT, INTERP_MS, SHOT_COOLDOWN_MS, STEP, TAUNT_COUNT, eyeHeight, moveParams,
} from '../../shared/constants.ts';
import { activeProps } from '../../shared/maps/index.ts';
import type { ModeId, ModeView } from '../../shared/modes/index.ts';
import { createCollisionWorld, type CollisionWorld } from '../../shared/physics/index.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { CameraSnap, ClientMsg, GameEvent, SelfSnap, ServerMsg } from '../../shared/protocol.ts';
import type { ActiveProp, Decoy, LoadedMap, MoveParams, Phase, PropChoices, Role, RoomState, Vec3 } from '../../shared/types.ts';
import type { AudioEngine, ClientSettings, GameRenderer, Hud, RenderPlayer, Ui } from '../contracts.ts';
import type { SeenCtx } from '../modes/api.ts';
import { CLIENT_MODES } from '../modes/index.ts';
import type { ServerClock } from '../net/clock.ts';
import { StreamClock } from '../net/clock.ts';
import { InterpBuffer } from '../net/interp.ts';
import { project } from './markers.ts';
import { Predictor } from '../net/predict.ts';
import { FIRST_PERSON_PITCH, ORBIT_DISTANCE, ORBIT_PITCH, aimOrigin, applyLook, flyStep, orbitCamera, type Flight, type Look } from './camera.ts';
import type { Action, Input } from './input.ts';
import { showsName } from './names.ts';
import { pickTarget, type Standing, type Target } from './target.ts';
import type { VoiceScene } from '../voice/index.ts';

type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

export interface GameDeps {
  renderer: GameRenderer;
  audio: AudioEngine;
  ui: Ui;
  input: Input;
  clock: ServerClock;
  send(msg: ClientMsg): boolean;
  settings(): ClientSettings;
  selfId(): string;
  room(): RoomState | null;
  /** Reads an imported map with exactly these prop choices. */
  loadMap(id: string, choices?: PropChoices): Promise<LoadedMap>;
  /** Voice chat places each voice where its speaker is drawn. */
  voice?: { place(scene: VoiceScene | null): void };
}

/** Most simulated time one frame may catch up on; the rest is dropped. */
const MAX_CATCH_UP = 0.25;
/** The camera circles this far above a third-person player's eye line. */
const ORBIT_LIFT = 0.25;
const FOOTSTEP_SECONDS = 0.36;
const BLIND_FADE_MS = 600;
/** How often a flying camera is reported while it moves, and while it hangs still. */
const CAMERA_EVERY_MS = 66;
const CAMERA_STILL_MS = 1000;
/** How far behind a player a spectator arrives. */
const HOP_DISTANCE = 3.5;

const FIRST_PERSON_LIMITS: readonly [number, number] = [-FIRST_PERSON_PITCH, FIRST_PERSON_PITCH];

/** Angles are sent with four decimals: plenty for aiming, far fewer bytes. */
const trim = (v: number) => Math.round(v * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const secondsUntil = (at: number, now: number) => (at > now ? (at - now) / 1000 : 0);

export class Game {
  private map: LoadedMap | null = null;
  private world: CollisionWorld | null = null;
  private loadToken = 0;
  private loaded = false;

  private role: Role = 'spectator';
  private phase: Phase = 'lobby';
  private phaseEndsAt = 0;
  /** The round's game mode, and its state as the server last sent it. */
  private modeId: ModeId = 'classic';
  private modeView: ModeView | null = null;
  private tune: 'ready' | 'on' | 'off' = 'off';

  private readonly predictor = new Predictor();
  private readonly interp = new InterpBuffer();
  private readonly stream = new StreamClock();
  private self: SelfSnap | null = null;
  private decoys: Decoy[] = [];
  /** What the mode last made solid, to tell when that changes. */
  private solidKey = '';
  private active: ActiveProp[] = [];
  /** Decoys and disguised players, where they were last drawn. */
  private standing: Standing[] = [];

  private look: Look = { yaw: 0, pitch: 0 };
  private needLook = true;
  private orbit = 3.4;
  private acc = 0;
  private nextShotAt = 0;
  private lastCamera: Vec3 | null = null;

  private spectateId: string | null = null;
  private spectateShift = 0;

  /** The free camera of a spectator, or of a prop that pinned itself. Null until its first frame. */
  private flight: Flight | null = null;
  /** Where a flying prop was looking before it took off. */
  private bodyLook: Look | null = null;
  private cameras: CameraSnap[] = [];
  private cameraSentAt = 0;
  private cameraSent = '';

  private wasGrounded = true;
  private airSeconds = 0;
  private stride = 0;
  private readonly strides = new Map<string, number>();
  private lastTick = -1;

  constructor(private readonly deps: GameDeps) {}

  /** True once the round's map is loaded and can be drawn. */
  get ready(): boolean {
    return this.loaded;
  }

  get currentMap(): LoadedMap | null {
    return this.map;
  }

  get currentRole(): Role {
    return this.role;
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  /** Leaves the room: forgets everything. */
  reset(): void {
    this.loadToken++;
    this.loaded = false;
    this.deps.audio.setMap(null);
    this.world?.dispose();
    this.world = null;
    this.clearRound();
    this.phase = 'lobby';
    this.phaseEndsAt = 0;
  }

  private clearRound(): void {
    this.modeView = null;
    this.playTune('off');
    this.self = null;
    this.decoys = [];
    this.solidKey = '';
    this.interp.clear();
    this.stream.reset();
    this.predictor.reset();
    this.strides.clear();
    this.needLook = true;
    this.acc = 0;
    this.spectateId = null;
    this.lastCamera = null;
    this.flight = null;
    this.bodyLook = null;
    this.cameras = [];
    this.cameraSent = '';
  }

  // ---------------------------------------------------------------- messages

  /** The room state is the fallback for anything a late joiner was not told. */
  onRoom(room: RoomState): void {
    if (room.phase !== this.phase) {
      this.phase = room.phase;
      this.phaseEndsAt = room.phaseEndsAt;
    }
  }

  async onRound(msg: Msg<'round'>): Promise<void> {
    const token = ++this.loadToken;
    this.loaded = false;
    this.role = msg.role;
    this.modeId = msg.mode;
    this.clearRound();
    try {
      const map = await this.deps.loadMap(msg.mapId, msg.propChoices);
      if (token !== this.loadToken) return;
      const active = activeProps(map.def, msg.layoutSeed);
      const world = createCollisionWorld(map, active);
      this.deps.audio.setMap(map, world);
      this.world?.dispose();
      this.world = world;
      this.map = map;
      this.active = active;
      await this.deps.renderer.loadMap(map, active);
      if (token !== this.loadToken) return;
      this.loaded = true;
      this.deps.send({ t: 'loaded', round: msg.round });
    } catch (err) {
      if (token !== this.loadToken) return;
      console.error(err);
      this.deps.ui.toast(`The map could not be loaded. ${err instanceof Error ? err.message : ''}`.trim(), 'bad');
      this.deps.send({ t: 'leave' });
    }
  }

  onPhase(msg: Msg<'phase'>): void {
    const changed = msg.phase !== this.phase;
    this.phase = msg.phase;
    this.phaseEndsAt = msg.endsAt;
    this.lastTick = -1;
    if (!changed) return;
    if (msg.phase === 'hiding') this.deps.audio.play('round_start');
    else if (msg.phase === 'hunting') this.deps.audio.play('hunt_start');
  }

  onSnap(msg: Msg<'snap'>): void {
    if (!this.loaded || !this.world) return;
    const { audio } = this.deps;
    const selfId = this.deps.selfId();
    this.stream.sample(msg.now);
    this.interp.push(msg.now, msg.players);
    this.decoys = msg.decoys;
    this.cameras = msg.cameras;
    if (msg.mode !== undefined) this.modeView = msg.mode;

    const mine = msg.players.find((p) => p.id === selfId);
    const role = mine?.role ?? this.deps.room()?.players.find((p) => p.id === selfId)?.role ?? this.role;
    if (role !== this.role) {
      // Caught props may join the hunters mid-round: a new body in a new place.
      this.role = role;
      this.predictor.reset();
      this.needLook = true;
    }
    // The server says when a flight begins and ends, as it also ends when the prop is hit.
    if (msg.self?.flying && !this.bodyLook) {
      this.bodyLook = this.look;
      this.flight = null;
    } else if (!msg.self?.flying && this.bodyLook) {
      this.look = this.bodyLook;
      this.bodyLook = null;
      this.flight = null;
    }
    if (mine && msg.self && this.needLook) {
      this.look = { yaw: mine.yaw, pitch: 0 };
      this.needLook = false;
    }

    // Before the player's own moves are played again, which must meet the same obstacles as on the server.
    this.solidify(msg, selfId);

    const before = this.self;
    this.self = msg.self;
    if (msg.self) {
      this.predictor.reconcile(this.world, msg.self.move, msg.self.ack, this.params(msg.self));
      if (before) {
        if (msg.self.locked !== before.locked) audio.play('lock');
        if (msg.self.decoys < before.decoys) audio.play('decoy');
      }
    } else if (before) {
      this.predictor.reset();
      this.needLook = true;
    }

    for (const ev of msg.events) this.onEvent(ev, selfId);
  }

  private onEvent(ev: GameEvent, selfId: string): void {
    const { audio, ui, renderer } = this.deps;
    renderer.event(ev, selfId);
    switch (ev.e) {
      case 'shot':
        if (ev.by !== selfId) audio.play('shot', ev.from);
        else if (ev.hit === 'prop' || ev.hit === 'decoy') {
          ui.hitMarker('wrong');
          audio.play('shot_wrong');
        }
        break;
      case 'damage':
        if (ev.victim === selfId) {
          ui.damageFlash();
          audio.play('hurt');
        } else {
          ui.hitMarker('hit');
          audio.play('hit');
        }
        break;
      case 'caught': {
        audio.play('caught', ev.pos);
        const as = getProp(this.map, ev.prop);
        const what = `${this.nameOf(ev.victim)}${as ? `, disguised as ${withArticle(as.name)}` : ''}`;
        ui.feed(ev.by ? `${this.nameOf(ev.by)} caught ${what}` : `${what}, was caught out`);
        break;
      }
      case 'hunterDown':
        audio.play('hunter_down', ev.pos);
        ui.feed(`${this.nameOf(ev.victim)} stamped too much furniture and was sent home`);
        break;
      case 'taunt':
        audio.taunt(ev.id, ev.pos);
        break;
      case 'disguise':
        audio.play('disguise', ev.pos);
        break;
      case 'decoyBroken':
        audio.play('decoy_break', ev.pos);
        break;
      case 'leaflets':
        audio.play('leaflets', ev.pos);
        break;
      case 'megaphone':
        audio.play('megaphone', ev.pos);
        break;
      case 'mode':
        CLIENT_MODES[ev.mode]?.event?.(ev, {
          selfId, nameOf: (id) => this.nameOf(id), feed: (text) => ui.feed(text), toast: (text, kind) => ui.toast(text, kind),
          play: (name, pos) => audio.play(name, pos),
        });
        break;
    }
  }

  // ------------------------------------------------------------------ input

  action(action: Action): void {
    if (!this.loaded) return;
    const { audio, clock, send } = this.deps;
    const self = this.self;
    if (action.a === 'fire' && !this.controlling()) {
      this.spectateShift++;
      return;
    }
    if (!self || !this.controlling() || (this.phase !== 'hiding' && this.phase !== 'hunting')) return;
    const now = clock.now();
    const refuse = () => audio.play('ui_error');

    if (this.role === 'hunter') {
      // Shooting is handled every frame while the button is held.
      if (action.a === 'ability') {
        if (this.phase === 'hunting' && now >= self.megaphoneReadyAt && !this.folded(self)) send({ t: 'megaphone' });
        else refuse();
      } else if (action.a === 'taunt' && CLIENT_MODES[this.modeId]?.hunterTaunt?.(this.modeView)) {
        if (now >= self.tauntReadyAt) send({ t: 'mode', kind: 'taunt', n: action.id ?? Math.floor(Math.random() * TAUNT_COUNT) });
        else refuse();
      }
      return;
    }
    if (this.role !== 'prop') return;
    if (self.flying && (action.a === 'fire' || action.a === 'use')) return;
    switch (action.a) {
      case 'fly':
        if (self.prop) send({ t: 'fly', on: !self.flying });
        else refuse();
        break;
      case 'fire':
      case 'use': {
        const target = this.findTarget();
        if (target) send({ t: 'disguise', propIndex: target.index });
        else if (action.a === 'use') refuse();
        break;
      }
      case 'lock':
        if (self.prop) send({ t: 'lock', locked: !self.locked });
        else refuse();
        break;
      case 'ability':
        if (self.decoys > 0 && self.prop) send({ t: 'decoy' });
        else refuse();
        break;
      case 'leaflets':
        if (self.leaflets > 0) send({ t: 'leaflets' });
        else refuse();
        break;
      case 'taunt':
        if (now >= self.tauntReadyAt) send({ t: 'taunt', id: action.id ?? Math.floor(Math.random() * TAUNT_COUNT) });
        else refuse();
        break;
    }
  }

  // ------------------------------------------------------------------ frame

  /** Simulates, draws one frame and returns what the interface should show. */
  frame(dt: number): Hud | null {
    const map = this.map, world = this.world;
    if (!this.loaded || !map || !world) return null;
    const { input, renderer, audio, clock } = this.deps;
    const settings = this.deps.settings();
    const selfId = this.deps.selfId();
    const room = this.deps.room();
    const me = room?.players.find((p) => p.id === selfId);
    const now = clock.now();
    const self = this.controlling() ? this.self : null;
    const firstPerson = self !== null && this.role === 'hunter';
    const watching = this.watching();
    const flying = self !== null && self.flying && this.bodyLook !== null;

    // Look.
    const mouse = input.takeLook();
    this.look = applyLook(
      this.look, mouse.dx, mouse.dy, settings.sensitivity, settings.invertY,
      firstPerson || watching || flying ? FIRST_PERSON_LIMITS : ORBIT_PITCH,
    );
    this.orbit = clamp(this.orbit + input.takeWheel() * 0.4, ORBIT_DISTANCE[0], ORBIT_DISTANCE[1]);

    // Local player: fixed steps, sent as they are made.
    let selfPos: Vec3 | null = null;
    if (self) {
      const params = this.params(self);
      this.acc = Math.min(this.acc + dt, MAX_CATCH_UP);
      if (this.acc >= STEP) {
        const facing = flying ? this.bodyLook! : this.look;
        const move = { ...(flying ? { mx: 0, mz: 0, buttons: 0 } : input.move()), yaw: trim(facing.yaw), pitch: trim(facing.pitch) };
        const cmds = [];
        while (this.acc >= STEP) {
          this.acc -= STEP;
          cmds.push(this.predictor.step(world, move, params));
        }
        this.deps.send({ t: 'input', cmds });
      }
      this.predictor.decay(dt);
      selfPos = this.predictor.view(this.acc / STEP);
      this.selfSounds(dt);
      if (this.role === 'hunter' && input.firing && this.phase === 'hunting') this.shoot(now, self);
    } else {
      this.acc = 0;
    }

    // Everyone else, as they were a moment ago.
    const streamNow = this.stream.now();
    const others = streamNow === null ? [] : this.interp.sample(streamNow - INTERP_MS).filter((p) => p.id !== selfId);
    const viewer = { role: this.role, playing: !!self, watching, propNames: room ? room.settings.propNames && !room.settings.hideProps : true };
    const seen = this.seenCtx(selfId);
    const tagOf = CLIENT_MODES[this.modeId]?.tag;
    const players: RenderPlayer[] = others.map((p) => ({ p, tag: tagOf?.(p.id, this.modeView, seen) })).map(({ p, tag }) => ({
      id: p.id, name: tag ?? this.nameOf(p.id), pos: p.p, yaw: p.yaw, pitch: p.pitch, role: p.role, prop: p.prop,
      ...(p.role === 'hunter' && { hunter: this.deps.room()?.players.find((q) => q.id === p.id)?.hunter }),
      moving: p.moving, grounded: p.grounded, isSelf: false,
      showName: tag === undefined ? showsName(viewer, p.role) : tag !== null,
    }));
    this.footsteps(dt, others);
    this.standing = [...this.decoys, ...others.flatMap((p) => (p.prop ? [{ prop: p.prop, pos: p.p, yaw: p.yaw }] : []))];

    // Camera.
    let camera: Vec3;
    let highlight: Target | null = null;
    let spectating: string | null = null;
    if (self && selfPos) {
      const prop = this.role === 'prop' ? getProp(map, self.prop) : null;
      const eye = eyeHeight(prop);
      if (firstPerson) {
        camera = [selfPos[0], selfPos[1] + eye, selfPos[2]];
      } else if (flying) {
        this.flight ??= { pos: this.lastCamera ?? [selfPos[0], selfPos[1] + eye + ORBIT_LIFT, selfPos[2]], vel: [0, 0, 0] };
        camera = this.fly(dt, map);
      } else {
        const target: Vec3 = [selfPos[0], selfPos[1] + eye + ORBIT_LIFT, selfPos[2]];
        camera = orbitCamera(world, target, this.look, this.orbit);
        if (this.role === 'prop' && (this.phase === 'hiding' || this.phase === 'hunting')) {
          highlight = this.findTarget(camera, target, selfPos);
        }
      }
      const st = this.predictor.state;
      players.push({
        id: selfId, name: me?.name ?? '', pos: selfPos,
        yaw: self.locked ? self.lockedYaw : this.look.yaw, pitch: this.look.pitch,
        role: this.role, prop: prop ? prop.id : null, ...(this.role === 'hunter' && { hunter: me?.hunter }),
        moving: st.grounded && Math.hypot(st.vel[0], st.vel[2]) > 0.5, grounded: st.grounded,
        // Marked as self only in first person, when the body must not be drawn. In
        // third person the player's own disguise is drawn like anyone else's.
        // While flying, the name shows the way back.
        isSelf: firstPerson, showName: flying,
      });
    } else if (watching) {
      if (!this.flight) {
        const start = map.def.spawns.hunters[0];
        this.flight = { pos: start ? [start.pos[0], start.pos[1] + EYE_HEIGHT + 0.4, start.pos[2]] : this.overview(map), vel: [0, 0, 0] };
        this.look = { yaw: start?.yaw ?? 0, pitch: -0.1 };
      }
      if (this.spectateShift) this.hop(world, others);
      camera = this.fly(dt, map);
    } else {
      const subject = this.pickSpectated(others);
      if (subject) {
        spectating = this.nameOf(subject.id);
        const eye = eyeHeight(getProp(map, subject.prop));
        camera = orbitCamera(world, [subject.p[0], subject.p[1] + eye + ORBIT_LIFT, subject.p[2]], this.look, this.orbit);
      } else {
        camera = this.lastCamera ?? this.overview(map);
      }
    }
    this.lastCamera = camera;

    audio.setListener(camera, this.look.yaw);
    // A player hears from their own head, as the server measures it; whoever flies or watches, from the camera.
    const ear: Vec3 = self && selfPos && !flying ? [selfPos[0], selfPos[1] + eyeHeight(this.role === 'prop' ? getProp(map, self.prop) : null), selfPos[2]] : camera;
    this.deps.voice?.place({ ear, yaw: this.look.yaw, players, probe: world });
    renderer.render({
      dt,
      camera: { pos: camera, yaw: this.look.yaw, pitch: this.look.pitch, fov: settings.fov },
      players,
      decoys: this.decoys,
      cameras: this.cameras.filter((c) => c.id !== selfId)
        .map((c) => ({ id: c.id, name: (room?.watchers.find((w) => w.id === c.id) ?? room?.players.find((p) => p.id === c.id))?.name ?? 'Spectator', pos: c.p, yaw: c.yaw, pitch: c.pitch })),
      highlightProp: highlight?.index ?? -1,
      ...(highlight?.at && { highlightAt: highlight.at }),
      viewModel: firstPerson,
      ...CLIENT_MODES[this.modeId]?.scene?.(this.modeView),
    });

    // Interface.
    const secondsLeft = this.phaseEndsAt > 0 ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0;
    const disguise = self && this.role === 'prop' ? getProp(map, self.prop) : null;
    const target = highlight ? getProp(map, map.def.props[highlight.index]?.prop ?? null) : null;
    const blindMs = self ? self.blindedUntil - now : 0;
    const hud: Hud = {
      role: this.role,
      alive: me?.alive ?? self !== null,
      phase: this.phase,
      secondsLeft,
      round: room?.round ?? 0,
      rounds: room?.settings.rounds ?? 0,
      hp: self?.hp ?? 0,
      maxHp: self?.maxHp ?? 0,
      propsLeft: room?.players.filter((p) => p.role === 'prop' && p.alive).length ?? 0,
      huntersLeft: room?.players.filter((p) => p.role === 'hunter' && p.alive).length ?? 0,
      prop: disguise ? { id: disguise.id, name: disguise.name } : null,
      target: target?.name ?? null,
      locked: self?.locked ?? false,
      flying,
      decoys: self?.decoys ?? 0,
      leaflets: self?.leaflets ?? 0,
      tauntIn: self ? secondsUntil(self.tauntReadyAt, now) : 0,
      megaphoneIn: self ? secondsUntil(self.megaphoneReadyAt, now) : 0,
      autoTauntIn: self && self.autoTauntAt > 0 ? secondsUntil(self.autoTauntAt, now) : 0,
      blinded: clamp(blindMs / BLIND_FADE_MS, 0, 1),
      waiting: this.role === 'hunter' && (this.phase === 'hiding' || (!!self && this.folded(self))),
      foldedFor: self && this.folded(self) ? secondsUntil(self.foldedUntil, now) : 0,
      spectating,
      watching,
      pointerLocked: input.locked,
      fps: renderer.stats().fps,
      ping: Math.round(clock.rtt),
      mode: this.modeId,
      modeView: this.modeView,
      now,
      pos: self ? selfPos : null,
    };
    const mode = CLIENT_MODES[this.modeId];
    const ctx = { selfId, room, now, phaseEndsAt: this.phaseEndsAt };
    hud.modeHud = mode?.hud?.(hud, this.modeView, ctx) ?? null;
    this.playTune(hud.modeHud?.tune ?? 'off');
    if (mode?.marks) {
      const view = { pos: camera, yaw: this.look.yaw, pitch: this.look.pitch, fov: settings.fov, aspect: innerWidth / Math.max(1, innerHeight), width: innerWidth, height: innerHeight };
      const from = selfPos ?? camera;
      hud.modeMarks = mode.marks(hud, this.modeView, ctx)
        .map((m) => ({ ...m, ...project(view, m.at), away: Math.hypot(m.at[0] - from[0], m.at[1] - from[1], m.at[2] - from[2]) }));
    }
    this.countdown(hud.modeHud?.secondsLeft ?? secondsLeft);
    return hud;
  }

  // ----------------------------------------------------------------- flying

  /** True for someone who came only to watch, not for a player who is out. */
  private watching(): boolean {
    const id = this.deps.selfId();
    return this.deps.room()?.watchers.some((w) => w.id === id) ?? false;
  }

  /** Moves `flight` on by a frame and tells the server where it is. */
  private fly(dt: number, map: LoadedMap): Vec3 {
    this.flight = flyStep(this.flight!, this.look, this.deps.input.move(), dt, map.def.bounds);

    const { pos } = this.flight;
    const cm = (v: number) => Math.round(v * 100) / 100;
    const msg: ClientMsg = { t: 'camera', pos: [cm(pos[0]), cm(pos[1]), cm(pos[2])], yaw: cm(this.look.yaw), pitch: cm(this.look.pitch) };
    const text = JSON.stringify(msg), now = this.deps.clock.localNow();
    if (now - this.cameraSentAt >= (text === this.cameraSent ? CAMERA_STILL_MS : CAMERA_EVERY_MS)) {
      this.cameraSentAt = now;
      this.cameraSent = text;
      this.deps.send(msg);
    }
    return pos;
  }

  /** A spectator goes to the next hunter. Never to a prop, as they are not told where those are. */
  private hop(world: CollisionWorld, others: { id: string; p: Vec3; yaw: number; role: Role }[]): void {
    this.spectateShift = 0;
    const people = others.filter((p) => p.role === 'hunter').sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!people.length) return;
    const next = people[(people.findIndex((p) => p.id === this.spectateId) + 1) % people.length]!;
    this.spectateId = next.id;
    this.look = { yaw: next.yaw, pitch: -0.25 };
    this.flight = {
      pos: orbitCamera(world, [next.p[0], next.p[1] + EYE_HEIGHT + ORBIT_LIFT, next.p[2]], this.look, HOP_DISTANCE), vel: [0, 0, 0],
    };
  }

  // ---------------------------------------------------------------- helpers

  /** True while this client moves a body of its own. */
  private controlling(): boolean {
    return (
      this.self !== null && this.predictor.ready &&
      (this.phase === 'hiding' || this.phase === 'hunting' || this.phase === 'roundEnd')
    );
  }

  /** Must match what the server passes to step(), or prediction is corrected every snapshot. */
  private params(self: SelfSnap): MoveParams {
    const frozen = this.role === 'hunter' && (this.phase === 'hiding' || this.folded(self));
    return moveParams(this.role, getProp(this.map, self.prop), frozen);
  }

  private seenCtx(selfId: string): SeenCtx {
    const players = this.deps.room()?.players ?? [];
    return { selfId, phase: this.phase, watching: this.watching(), inRoom: (id) => players.some((p) => p.id === id), nameOf: (id) => this.nameOf(id) };
  }

  /** Makes solid what the mode says stands in the way. */
  private solidify(msg: Msg<'snap'>, selfId: string): void {
    const world = this.world;
    const solids = CLIENT_MODES[this.modeId]?.solids;
    if (!world?.setSolids || !solids) return;
    const list = solids(msg.players, msg.decoys, this.seenCtx(selfId));
    const key = list.map((s) => `${s.prop}:${s.pos.join()}:${s.yaw}`).join('|');
    if (key === this.solidKey) return;
    this.solidKey = key;
    world.setSolids(list.flatMap((s) => {
      const def = getProp(this.map, s.prop);
      return def ? [{ size: def.size, pos: s.pos, yaw: s.yaw }] : [];
    }));
  }

  /** Blindfolded in the middle of the hunt. */
  private folded(self: SelfSnap): boolean {
    return this.role === 'hunter' && this.phase === 'hunting' && this.deps.clock.now() < self.foldedUntil;
  }

  private nameOf(id: string): string {
    return this.deps.room()?.players.find((p) => p.id === id)?.name ?? 'Someone';
  }

  private shoot(now: number, self: SelfSnap): void {
    const local = this.deps.clock.localNow();
    if (now < self.shootReadyAt || local < this.nextShotAt) return;
    this.nextShotAt = local + SHOT_COOLDOWN_MS;
    const seen = this.stream.now();
    this.deps.send({
      t: 'shoot',
      yaw: trim(this.look.yaw),
      pitch: trim(this.look.pitch),
      // The server time this client is looking at, so the shot is judged against what was on screen.
      at: Math.round(seen === null ? now : seen - INTERP_MS),
    });
    this.deps.audio.play('shot');
  }

  /**
   * What is under the crosshair and close enough to copy.
   * With no arguments it works from the last drawn camera.
   */
  private findTarget(camera?: Vec3, target?: Vec3, selfPos?: Vec3): Target | null {
    const map = this.map, world = this.world, self = this.self;
    if (!map || !world || !self) return null;
    const pos = selfPos ?? this.predictor.view(this.acc / STEP);
    const eye = eyeHeight(getProp(map, self.prop));
    const pivot = target ?? [pos[0], pos[1] + eye + ORBIT_LIFT, pos[2]];
    const cam = camera ?? this.lastCamera ?? pivot;
    const { origin, dir } = aimOrigin(cam, this.look, pivot);
    const hit = world.raycast(origin, dir, DISGUISE_RANGE + 2);
    return pickTarget(origin, dir, hit, pos, self.prop, map, this.active, this.standing);
  }

  private pickSpectated<T extends { id: string; role: Role }>(others: T[]): T | null {
    // A hunter who is out watches the other hunters, so nothing is given away by voice.
    const pool = (this.role === 'hunter' ? others.filter((p) => p.role === 'hunter') : others)
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!pool.length) {
      this.spectateShift = 0;
      return null;
    }
    let i = Math.max(0, pool.findIndex((p) => p.id === this.spectateId));
    i = (i + this.spectateShift) % pool.length;
    this.spectateShift = 0;
    const subject = pool[i]!;
    this.spectateId = subject.id;
    return subject;
  }

  private overview(map: LoadedMap): Vec3 {
    const { min, max } = map.def.bounds;
    return [(min[0] + max[0]) / 2, max[1] + 6, (min[2] + max[2]) / 2];
  }

  private selfSounds(dt: number): void {
    const { audio } = this.deps;
    const st = this.predictor.state;
    if (st.grounded) {
      if (!this.wasGrounded && this.airSeconds > 0.25) audio.play('land');
      this.airSeconds = 0;
      const speed = Math.hypot(st.vel[0], st.vel[2]);
      if (speed > 1) {
        this.stride += dt * (speed / 4.6);
        if (this.stride >= FOOTSTEP_SECONDS) {
          this.stride = 0;
          audio.play('footstep');
        }
      } else {
        this.stride = FOOTSTEP_SECONDS * 0.6;
      }
    } else {
      if (this.wasGrounded && st.vel[1] > 2) audio.play('jump');
      this.airSeconds += dt;
    }
    this.wasGrounded = st.grounded;
  }

  private footsteps(dt: number, others: { id: string; p: Vec3; moving: boolean; grounded: boolean }[]): void {
    for (const p of others) {
      if (!p.moving || !p.grounded) {
        this.strides.delete(p.id);
        continue;
      }
      const t = (this.strides.get(p.id) ?? FOOTSTEP_SECONDS * 0.6) + dt;
      if (t >= FOOTSTEP_SECONDS) {
        this.strides.set(p.id, 0);
        this.deps.audio.play('footstep', p.p);
      } else {
        this.strides.set(p.id, t);
      }
    }
  }

  /** The tune of a game mode. It ends with the round, and when the player leaves. */
  private playTune(state: 'ready' | 'on' | 'off'): void {
    if (state === this.tune) return;
    this.tune = state;
    this.deps.audio.tune(state);
  }

  /** Ticks down the last seconds of hiding and of the hunt. */
  private countdown(secondsLeft: number): void {
    if (secondsLeft === this.lastTick) return;
    const first = this.lastTick === -1;
    this.lastTick = secondsLeft;
    if (first || secondsLeft <= 0) return;
    if ((this.phase === 'hiding' && secondsLeft <= 5) || (this.phase === 'hunting' && secondsLeft <= 10)) {
      this.deps.audio.play('countdown');
    }
  }
}
