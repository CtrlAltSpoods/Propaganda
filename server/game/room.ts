/** One room: lobby, round flow, authoritative movement, actions and scoring. */
import {
  AUTO_TAUNT_MS, CAMERA_MARGIN, CATCH_HEAL, DECOYS_PER_ROUND, DEFAULT_SETTINGS, DISGUISE_RANGE, EYE_HEIGHT, HUNTER_HP, KICK_MS,
  LEAFLET_BLIND_MS, LEAFLET_RADIUS, LEAFLETS_PER_ROUND, LOADING_TIMEOUT_MS, MATCH_END_MS, MAX_REWIND_MS, MAX_WATCHERS, MEGAPHONE_COOLDOWN_MS,
  MEGAPHONE_RADIUS, ROUND_END_MS, SCORE_CATCH, SCORE_SURVIVE, SCORE_TAUNT, SHOT_COOLDOWN_MS, SHOT_DAMAGE,
  SHOT_RANGE, SNAPSHOT_HZ, TAUNT_COOLDOWN_MS, TAUNT_COUNT, WRONG_HIT_COST, colliderFor, moveParams, propMaxHp,
} from '../../shared/constants.ts';
import { forward } from '../../shared/geometry.ts';
import { DEFAULT_HUNTER } from '../../shared/hunters.ts';
import { levelFor, roundXp, type RoundTally } from '../../shared/levels.ts';
import { choicesKey } from '../../shared/maps/glb-assets.ts';
import { activeProps } from '../../shared/maps/index.ts';
import { modeInfo, modeRules, type ModeData, type ModeId } from '../../shared/modes/index.ts';
import type { CollisionWorld } from '../../shared/physics/index.ts';
import { getProp } from '../../shared/props/catalog.ts';
import type { CameraSnap, ClientMsg, Cover, ErrorCode, GameEvent, PlayerSnap, RoundResult, SelfSnap, ServerMsg } from '../../shared/protocol.ts';
import type {
  ActiveProp, Ban, Decoy, Identity, InputCmd, LoadedMap, MoveState, Phase, PropChoices, PropDef, Role, RolePreference,
  RoomPlayer, RoomSettings, RoomState, RoomSummary, RoomWatcher, Spawn, Vec3,
} from '../../shared/types.ts';
import { packVoiceDown, voiceRoute, type VoiceParty } from '../../shared/voice.ts';
import type { BotBrain, BotView, LevelBook, Logger, MapStore, NavGrid } from '../contracts.ts';
import { History, PERSON_BOX, resolveShot, type ShotTarget } from './combat.ts';
import { bodyOf, spread } from './crowd.ts';
import type { GameMode, ModePlayer, ModeRoom, Verdict } from './modes/api.ts';
import { SERVER_MODES } from './modes/index.ts';
import { Bucket, cleanChat, mergeSettings, parseClientMsg, parseCmd, setsHunt } from './validate.ts';
import { Suspect } from './watch.ts';

/** How the room talks to one connected player. */
export interface Link {
  send(msg: ServerMsg): void;
  /** Sends text that is already JSON. */
  raw(text: string): void;
  /** Sends a binary frame: voice. */
  binary(data: Uint8Array): void;
  /** True when the socket is backed up and snapshots should be skipped. */
  congested(): boolean;
  /** Round trip in ms, measured by the hub. */
  ping: number;
}

export interface RoomDeps {
  maps: MapStore;
  log: Logger;
  levels: LevelBook;
  now: () => number;
  rng: () => number;
  createWorld: (map: LoadedMap, active: readonly ActiveProp[]) => CollisionWorld;
  createBot: (seed: number) => BotBrain;
  /** May take its time. Resolves to null when `stale()` turned true, because the grid is no longer wanted. */
  buildNav: (world: CollisionWorld, map: LoadedMap, stale: () => boolean) => NavGrid | null | Promise<NavGrid | null>;
  /** The member no longer belongs to this room. */
  onMemberGone(id: string): void;
  onClosed(room: Room): void;
  /** For the server's own list of bans. */
  onBan?(room: Room, ban: Ban, device: string | null): void;
  onHostUnban?(room: Room, id: string): void;
}

/** Commands a player may bank, to cover a short stall. Sending faster does not move faster. */
const MAX_BURST = 16;
/** Commands that may wait for the next tick. More would leave the player behind for good, as they arrive as fast as they run. */
const MAX_BACKLOG = 4;
/** Commands waiting to run; older ones are discarded past this. */
const MAX_QUEUE = 60;
/** A player who sends nothing for this long is stepped with no input, so they still fall. */
const IDLE_MS = 250;
const SNAP_MS = 1000 / SNAPSHOT_HZ;
const GRACE_MATCH_MS = 60_000;
const GRACE_LOBBY_MS = 20_000;
const HOST_HANDOVER_MS = 10_000;
const DISGUISE_COOLDOWN_MS = 300;
const COOLDOWN_SLACK_MS = 20;
/** A flying prop's camera sets out from the prop, so those who may not know which object that is see it from here on. */
const CAMERA_CLEAR = 4;
const MAX_DECOYS = 40;
/** Events that say where a prop is or was. A hunter with a blindfold on in the middle of the hunt is not sent them. */
const PROP_EVENTS: ReadonlySet<GameEvent['e']> = new Set(['taunt', 'disguise', 'leaflets', 'decoyBroken']);
/** How often each preference hunts, next to a player without one. */
const HUNTER_SHARE: Record<RolePreference, number> = { any: 1, hunter: 3, prop: 1 / 3 };
/** A report of a hidden cover may arrive this long after the cover was due to go. */
const TAMPER_LATE_MS = 2000;
/** Leaflets begin to clear before they run out; by then the hunter must have been sent the props again. */
const LEAFLET_CLEAR_MS = 900;
/** Bait is only put out where it is a small share of the objects, so that hitting it by chance stays rare. */
const BAIT_MIN_OBJECTS = 30;
/** A shot waits this long at most for the move that follows it. */
const HELD_MS = 150;
const BAIT_SHARE = 0.035;
const MAX_BAIT = 3;
const BOT_NAMES = [
  'Comrade Lamp', 'Citizen Stool', 'Inspector Bucket', 'Deputy Teapot', 'Agent Turnip', 'Clerk Cabinet',
  'Officer Bollard', 'Minister Sofa', 'Auditor Crate', 'Warden Barrel', 'Delegate Gnome', 'Marshal Vase',
];

interface Camera {
  p: Vec3;
  yaw: number;
  pitch: number;
}

/** Game modes see a member as a ModePlayer. */
interface Member extends ModePlayer {
  id: string;
  name: string;
  avatarUrl: string | null;
  kind: Identity['kind'];
  link: Link | null;
  /** Marks the browser they play in, where it is known. */
  device: string | null;
  brain: BotBrain | null;
  role: Role;
  alive: boolean;
  ready: boolean;
  prefers: RolePreference;
  level: number;
  hunter: string;
  score: number;
  catches: number;
  hunterTurns: number;
  /** As they stood when this round was dealt, for playing it again. */
  before: { score: number; catches: number; hunterTurns: number };
  /** 0 while connected. */
  disconnectedAt: number;
  loadedRound: number;
  chat: Bucket;
  // ---- this round
  /** For experience. `won` and `survived` are filled in at the end. */
  tally: RoundTally;
  inRound: boolean;
  move: MoveState;
  yaw: number;
  pitch: number;
  ack: number;
  lastSeq: number;
  queue: InputCmd[];
  tokens: number;
  lastCmdAt: number;
  hp: number;
  maxHp: number;
  prop: PropDef | null;
  locked: boolean;
  lockedYaw: number;
  /** The disguise is pinned, and the player flies `cam`. */
  flying: boolean;
  cam: Camera | null;
  moves: Bucket;
  decoys: number;
  leaflets: number;
  tauntReadyAt: number;
  megaphoneReadyAt: number;
  shootReadyAt: number;
  disguiseReadyAt: number;
  autoTauntAt: number;
  blindedUntil: number;
  /** Blindfolded and frozen until then, in the middle of the hunt. 0 when they were not. */
  foldedUntil: number;
  history: History;
  heard: { pos: Vec3; at: number }[];
  botSeq: number;
  /** What the server has noticed about how they play. Kept for as long as they are in the room. */
  suspect: Suspect;
  /** A shot that waits for their next move. */
  held: { yaw: number; pitch: number; at: number; since: number } | null;
}

/**
 * An ordinary object that hunters are told is a hiding player. It stands exactly where the object stands, so
 * an honest hunter sees one object and nothing else. Only a page that marks the players can tell it apart.
 */
interface Bait {
  /** Index of the object in MapDef.props. */
  index: number;
  snap: PlayerSnap;
  /** Where in the list of players it is sent. */
  slot: number;
  /** Once shot, it is taken away at this time; 0 until then. */
  goneAt: number;
}

/**
 * Someone who only watches. They are kept apart from the members, so they never
 * count as a player: not for places, roles, hunters, loading or the end of a round.
 */
interface Watcher {
  id: string;
  name: string;
  avatarUrl: string | null;
  link: Link | null;
  device: string | null;
  role: 'spectator';
  disconnectedAt: number;
  chat: Bucket;
  moves: Bucket;
  /** Null until their camera has reported in this round. */
  cam: Camera | null;
}

interface Queued {
  ev: GameEvent;
  /** Recipients; everyone when absent. */
  only?: string[];
}

type BotObject = BotView['objects'][number];

const newTally = (): RoundTally => ({ acted: false, won: false, survived: false, hid: 0, people: 0, bots: 0, taunts: 0 });
/** Out of earshot of everyone. */
const NOWHERE: Vec3 = [Infinity, Infinity, Infinity];
const v3 = (p: readonly number[]): Vec3 => [p[0]!, p[1]!, p[2]!];
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const finite3 = (p: Vec3) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);

/**
 * Whether drawing this object a second time, where a snapshot says it stands, changes nothing on screen.
 * Glass drawn twice is darker. Snapshots round places to a millimetre, so an object qualifies only when
 * rounding moves no corner of it by more than a twentieth of that, which no screen shows.
 * tools/playtest-bait.ts checks it in a browser.
 */
export function baitable(def: PropDef | null, a: ActiveProp): def is PropDef {
  if (!def || def.glass || def.parts.some((p) => p.surface === 'glass')) return false;
  const moved = Math.hypot(a.pos[0] - r3(a.pos[0]), a.pos[1] - r3(a.pos[1]), a.pos[2] - r3(a.pos[2]));
  return moved + Math.abs(a.yaw - r3(a.yaw)) * Math.hypot(def.size[0], def.size[2]) / 2 < 0.00005;
}

export class Room {
  readonly members = new Map<string, Member>();
  readonly watchers = new Map<string, Watcher>();
  settings: RoomSettings;
  hostId = '';
  /**
   * Whom the role of host belongs to: the maker of the room, or whoever was handed it on purpose. While they are
   * away someone else stands in, and coming back gives it back. Known by the id in their signed session.
   */
  private owner = '';
  phase: Phase = 'lobby';
  phaseEndsAt = 0;
  round = 0;
  closed = false;

  /** Until when each kicked player must stay away. */
  private readonly kicked = new Map<string, number>();
  /** Players, and their browsers, whose voice nobody is sent. Kept when they leave, so coming back does not undo it. */
  private readonly muted = new Set<string>();
  /** Ending and restarting rounds makes everyone load, so a host cannot do it without pause. */
  private readonly controls = new Bucket(0.4, 3);
  /** The settings this round is played by. Changes made meanwhile are for the next one. */
  private rules: RoomSettings;
  /** The mode this round is played in, and its hooks. Both are set anew with every round. */
  private modeId: ModeId = 'classic';
  private mode: GameMode = {};
  private readonly api: ModeRoom = this.modeRoom();
  /** The mode's state as each player was last sent it, so that it is only sent again when it changes. */
  private readonly modeSent = new Map<string, string>();
  /** Everyone banned from this room, by player id, with the browser they played in. It lasts as long as the room. */
  private readonly banned = new Map<string, Ban & { device: string | null }>();
  private baits: Bait[] = [];
  /** The objects that may be bait this round, and how many are at a time. */
  private baitPool: ActiveProp[] = [];
  private baitCount = 0;
  /** When each missing bait is put out again. */
  private baitDue: number[] = [];
  private huntingSince = 0;
  /** Experience each person was given in this match, in case they turn out to be cheating. */
  private readonly earned = new Map<string, number>();
  /** The host set the length of the hunt, so changing the map leaves it alone. */
  private huntChosen: boolean;
  private mapName = '';
  private world: CollisionWorld | null = null;
  private map: LoadedMap | null = null;
  private nav: NavGrid | null = null;
  private active: ActiveProp[] = [];
  private activeByIndex = new Map<number, ActiveProp>();
  private layoutSeed = 0;
  private roundMapId = '';
  private roundMapName = '';
  /** Fixed for the round, even if the map's uploader changes its props meanwhile. */
  private roundProps: PropChoices | null = null;
  private loadToken = 0;
  private loadFailed = false;
  private decoys: Decoy[] = [];
  private decoySeq = 0;
  /** Who put each decoy down. While players hide, nobody else is sent it. */
  private readonly decoyBy = new Map<number, string>();
  private events: Queued[] = [];
  private snapAcc = 0;
  private lastTick: number;
  private lastHousekeeping = 0;
  private emptySince = 0;
  private dirty = false;
  private botSeq = 0;
  private propsLeft = false;
  private huntersLeft = false;
  private staticObjects: BotObject[] = [];
  private objectKeys = new Map<string, string>();

  /** `asked` is what the host asked for, of which `settings` holds the valid parts. */
  constructor(readonly code: string, settings: RoomSettings, private readonly deps: RoomDeps, asked?: unknown) {
    this.settings = settings;
    this.huntChosen = setsHunt(asked);
    this.suggestHunt();
    this.rules = this.settings;
    this.lastTick = deps.now();
    this.refreshMapName();
  }

  // ------------------------------------------------------------ membership

  get humans(): number {
    let n = 0;
    for (const m of this.members.values()) if (!m.brain) n++;
    return n;
  }

  get connected(): number {
    let n = 0;
    for (const m of this.members.values()) if (m.link) n++;
    return n;
  }

  /** Room for one more person? Bots give up their place to people. */
  get hasSpace(): boolean {
    return this.humans < this.settings.maxPlayers;
  }

  summary(): RoomSummary {
    return {
      code: this.code,
      hostName: this.members.get(this.hostId)?.name ?? '',
      mapName: this.phase === 'lobby' ? this.mapName : this.roundMapName,
      mode: this.phase === 'lobby' ? this.settings.mode : this.modeId,
      players: this.members.size,
      maxPlayers: this.settings.maxPlayers,
      phase: this.phase,
      allowSpectators: this.settings.allowSpectators,
      watchers: this.watchers.size,
    };
  }

  /**
   * Why this person may not come in now, or null. A lock does not hold for
   * those who belong here and swap playing for watching, nor for the host who comes back, nor for the maker of a room nobody is in yet.
   */
  shuns(id: string, device: string | null, belongs = false): 'banned' | 'kicked' | 'locked' | null {
    if (this.banOn(id, device)) return 'banned';
    if (this.kickedFor(id) > 0) return 'kicked';
    return this.settings.locked && !belongs && id !== this.owner && this.humans > 0 ? 'locked' : null;
  }

  /** Milliseconds until a kicked player may come back; 0 when they may. */
  kickedFor(id: string): number {
    return Math.max(0, (this.kicked.get(id) ?? 0) - this.deps.now());
  }

  /** The ban that keeps this person out, whether by their id or by their browser. */
  banOn(id: string, device: string | null): Ban | null {
    for (const b of this.banned.values()) if (b.id === id || (device !== null && b.device === device)) return b;
    return null;
  }

  /** Everyone banned, oldest first. Says nothing about their browsers. */
  get bans(): Ban[] {
    return [...this.banned.values()].map(({ device: _, ...ban }) => ban);
  }

  /**
   * Removes a person and keeps them out. Only cheating is announced with the
   * alarm. False when there is no such person here. Checking who may ask for
   * this is up to the caller.
   */
  ban(id: string, reason: Ban['reason'], detail?: string): boolean {
    const m = this.members.get(id) ?? this.watchers.get(id);
    if (!m || ('brain' in m && m.brain)) return false;
    const ban: Ban = { id, name: m.name, reason, ...(detail && { detail }) };
    this.banned.set(id, { ...ban, device: m.device });
    this.deps.onBan?.(this, ban, m.device);
    if (reason === 'cheating') {
      this.broadcast({ t: 'cheater', id, name: m.name });
      this.deps.levels.takeBack(id, this.earned.get(id) ?? 0);
      this.earned.delete(id);
      m.link?.send({ t: 'progress', progress: { ...this.deps.levels.get(id), gain: null } });
    }
    this.remove(id, reason === 'cheating' ? 'cheating' : 'banned');
    this.disown(id);
    this.tellBans();
    return true;
  }

  /** Lifts a ban the host made. Whoever was caught cheating stays out until there is a new room. False when nothing was lifted. */
  unban(id: string): boolean {
    if (this.banned.get(id)?.reason !== 'host' || !this.pardon(id)) return false;
    this.deps.onHostUnban?.(this, id);
    return true;
  }

  /** Lifts any ban, one for cheating included. For the admin only. */
  pardon(id: string): boolean {
    const was = this.banned.delete(id);
    if (was) this.tellBans();
    return was;
  }

  /** The ban list goes to the host and to nobody else. */
  private tellBans(): void {
    this.members.get(this.hostId)?.link?.send({ t: 'bans', bans: this.bans });
  }

  private setHost(id: string): void {
    if (this.hostId === id) return;
    this.hostId = id;
    this.dirty = true;
    const m = this.members.get(id);
    if (!m) return;
    this.system(`${m.name} is the host now.`);
    this.tellBans();
  }

  /** Someone who was banned gets nothing back: whoever is host now stays it. */
  private disown(id: string): void {
    if (this.owner === id) this.owner = this.hostId;
  }

  private isMuted(m: Pick<Member, 'id' | 'device'>): boolean {
    return this.muted.has(m.id) || (m.device !== null && this.muted.has(m.device));
  }

  /** Removes every person, player or spectator, whom a ban from the whole server covers. */
  expel(covers: (id: string, device: string | null) => boolean): void {
    for (const m of [...this.watchers.values(), ...this.members.values()]) {
      if (!('brain' in m && m.brain) && covers(m.id, m.device)) {
        this.remove(m.id, 'server');
        this.disown(m.id);
      }
    }
    if (covers(this.owner, null)) this.disown(this.owner);
  }

  /** Adds a person. Returns an error code when they may not come in. */
  addHuman(identity: Identity, link: Link, device: string | null = null, belongs = false): ErrorCode | null {
    const shunned = this.shuns(identity.id, device, belongs);
    if (shunned) return shunned;
    if (!this.hasSpace) return 'room_full';
    const m = this.newMember(identity.id, identity.name, identity.avatarUrl, identity.kind, null);
    m.link = link;
    m.device = device;
    this.readLevel(m);
    this.members.set(m.id, m);
    if (!this.members.has(this.hostId) || this.members.get(this.hostId)!.brain) this.hostId = m.id;
    this.owner ||= m.id;
    if (this.phase === 'lobby') this.syncBots();
    this.flushRoom();
    if (this.phase !== 'lobby' && this.phase !== 'matchEnd') this.sendRoundTo(m);
    this.system(`${m.name} has reported for duty.`);
    if (m.id === this.owner) this.setHost(m.id);
    return null;
  }

  // ------------------------------------------------------------ spectators

  isWatching(id: string): boolean {
    return this.watchers.has(id);
  }

  /** Why this person may not watch here, or null. */
  refusesWatcher(identity: Identity, device: string | null, belongs = false) {
    if (this.closed) return 'no_room';
    const shunned = this.shuns(identity.id, device, belongs);
    if (shunned) return shunned;
    if (!this.settings.allowSpectators) return 'no_spectators';
    // The kind comes from the signed session, never from the page.
    if (identity.kind !== 'discord') return 'discord_only';
    return this.watchers.size >= MAX_WATCHERS ? 'room_full' : null;
  }

  /** Lets a person in to watch. Ask `refusesWatcher` first. */
  addWatcher(identity: Identity, link: Link, device: string | null): void {
    const w: Watcher = {
      id: identity.id, name: identity.name, avatarUrl: identity.avatarUrl, link, device, role: 'spectator',
      disconnectedAt: 0, chat: new Bucket(0.8, 4), moves: new Bucket(20, 40), cam: null,
    };
    this.watchers.set(w.id, w);
    this.flushRoom();
    if (this.phase !== 'lobby' && this.phase !== 'matchEnd') this.sendRoundTo(w);
    this.system(`${w.name} is here to watch.`);
  }

  private reattachWatcher(w: Watcher, link: Link): void {
    w.link = link;
    w.disconnectedAt = 0;
    link.send({ t: 'room', room: this.state() });
    if (this.phase !== 'lobby' && this.phase !== 'matchEnd') this.sendRoundTo(w);
    this.dirty = true;
  }

  private removeWatcher(w: Watcher, reason: 'left' | 'kicked' | 'banned' | 'cheating' | 'server' | 'spectators_off'): void {
    this.watchers.delete(w.id);
    w.link?.send({ t: 'left', reason });
    this.deps.onMemberGone(w.id);
    if (reason === 'left') this.system(`${w.name} has stopped watching.`);
    else if (reason !== 'spectators_off') this.system(`${w.name} was ${reason === 'kicked' ? 'shown the door' : reason === 'server' ? 'banned from this server by the admin' : 'banned from this room'}.`);
    this.dirty = true;
  }

  /** The host turned spectators off: those who are here have to go. */
  private clearWatchers(): void {
    if (!this.watchers.size) return;
    for (const w of [...this.watchers.values()]) this.removeWatcher(w, 'spectators_off');
    this.system('The host turned spectators off.');
  }

  /** All a spectator can do is fly and talk. Anything else they send is ignored. */
  private handleWatcher(w: Watcher, msg: ClientMsg): void {
    if (msg.t === 'camera') {
      this.moveCamera(w, msg);
    } else if (msg.t === 'chat') {
      const text = cleanChat(msg.text);
      if (!text) return;
      if (!w.chat.take(this.deps.now())) return w.link?.send({ t: 'error', code: 'rate_limited', message: 'Slow down a little.' });
      const said = { t: 'chat', from: w.id, name: w.name, text } as const;
      // They could tell hunters what they see, so during a round only other spectators read it.
      if (this.phase !== 'hiding' && this.phase !== 'hunting') return this.broadcast(said);
      for (const o of this.watchers.values()) o.link?.send({ ...said, aside: true });
    }
  }

  /** Kept near the map. */
  private moveCamera(who: Member | Watcher, msg: Extract<ClientMsg, { t: 'camera' }>): void {
    if (!this.map || !who.moves.take(this.deps.now())) return;
    const { min, max } = this.map.def.bounds;
    const keep = (i: 0 | 1 | 2) => r3(Math.min(max[i] + CAMERA_MARGIN, Math.max(min[i] - CAMERA_MARGIN, msg.pos[i])));
    who.cam = { p: [keep(0), keep(1), keep(2)], yaw: r3(msg.yaw), pitch: r3(msg.pitch) };
  }

  /** A flying prop is back in its body. */
  private land(m: Member): void {
    m.flying = false;
    m.cam = null;
  }

  // --------------------------------------------------------- coming and going

  /** A player who dropped is back on a new socket. */
  reattach(id: string, link: Link): boolean {
    const w = this.watchers.get(id);
    if (w) {
      this.reattachWatcher(w, link);
      return true;
    }
    const m = this.members.get(id);
    if (!m) return false;
    m.link = link;
    m.disconnectedAt = 0;
    m.lastSeq = 0;
    m.ack = 0;
    m.queue.length = 0;
    m.loadedRound = 0;
    m.suspect.forgetView();
    m.held = null;
    link.send({ t: 'room', room: this.state() });
    if (id === this.hostId) this.tellBans();
    else if (id === this.owner) this.setHost(id);
    if (this.phase !== 'lobby' && this.phase !== 'matchEnd') this.sendRoundTo(m);
    this.dirty = true;
    return true;
  }

  private readLevel(m: Member): void {
    if (m.brain) return;
    const { xp, hunter } = this.deps.levels.get(m.id);
    m.level = levelFor(xp);
    m.hunter = hunter;
  }

  /** A person picked another hunter. Nobody changes shape during a round, so then it waits for the next. */
  hunterChosen(id: string): void {
    const m = this.members.get(id);
    if (!m || (this.phase !== 'lobby' && this.phase !== 'matchEnd')) return;
    this.readLevel(m);
    this.dirty = true;
  }

  /** Sends the room again to someone already connected to it. */
  resend(id: string): void {
    (this.members.get(id) ?? this.watchers.get(id))?.link?.send({ t: 'room', room: this.state() });
  }

  /** The socket is gone; the place is kept for a while. */
  detach(id: string): void {
    const w = this.watchers.get(id);
    if (w) {
      w.link = null;
      w.cam = null;
      w.disconnectedAt = this.deps.now();
      this.dirty = true;
      return;
    }
    const m = this.members.get(id);
    if (!m) return;
    this.land(m);
    m.link = null;
    m.disconnectedAt = this.deps.now();
    m.ready = false;
    m.queue.length = 0;
    this.dirty = true;
  }

  remove(id: string, reason: 'left' | 'kicked' | 'banned' | 'cheating' | 'server'): void {
    const w = this.watchers.get(id);
    if (w) return this.removeWatcher(w, reason);
    const m = this.members.get(id);
    if (!m) return;
    this.members.delete(id);
    m.link?.send({ t: 'left', reason });
    if (!m.brain) this.deps.onMemberGone(id);
    if (m.inRound && m.alive) {
      if (m.role === 'prop') this.propsLeft = true;
      else if (m.role === 'hunter') this.huntersLeft = true;
    }
    if (this.humans === 0) {
      this.close();
      return;
    }
    if (this.phase === 'lobby') this.syncBots();
    if (!m.brain) {
      const how = {
        left: 'has left.', kicked: 'was shown the door.', banned: 'was banned from this room by the host.',
        cheating: 'was caught cheating and is banned from this room.', server: 'was banned from this server by the admin.',
      }[reason];
      this.system(`${m.name} ${how}`);
    }
    if (this.hostId === id) this.setHost(this.nextHost());
    this.dirty = true;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.loadToken++;
    for (const m of this.members.values()) {
      m.link?.send({ t: 'left', reason: 'closed' });
      if (!m.brain) this.deps.onMemberGone(m.id);
    }
    for (const w of this.watchers.values()) {
      w.link?.send({ t: 'left', reason: 'closed' });
      this.deps.onMemberGone(w.id);
    }
    this.watchers.clear();
    this.members.clear();
    this.disposeWorld();
    this.deps.onClosed(this);
  }

  private newMember(id: string, name: string, avatarUrl: string | null, kind: Identity['kind'], brain: BotBrain | null): Member {
    return {
      id, name, avatarUrl, kind, link: null, device: null, brain,
      role: 'spectator', alive: true, ready: brain !== null, prefers: 'any', level: brain ? 0 : 1, hunter: DEFAULT_HUNTER, score: 0, catches: 0, hunterTurns: 0,
      before: { score: 0, catches: 0, hunterTurns: 0 },
      disconnectedAt: 0, loadedRound: 0, chat: new Bucket(0.8, 4),
      tally: newTally(), inRound: false, move: { pos: [0, 0, 0], vel: [0, 0, 0], grounded: false }, yaw: 0, pitch: 0,
      ack: 0, lastSeq: 0, queue: [], tokens: 0, lastCmdAt: 0,
      hp: 0, maxHp: 0, prop: null, locked: false, lockedYaw: 0, flying: false, cam: null, moves: new Bucket(20, 40), decoys: 0, leaflets: 0,
      tauntReadyAt: 0, megaphoneReadyAt: 0, shootReadyAt: 0, disguiseReadyAt: 0, autoTauntAt: 0, blindedUntil: 0, foldedUntil: 0,
      history: new History(), heard: [], botSeq: 0, suspect: new Suspect(), held: null,
    };
  }

  /** Whoever has been here longest, of those who are connected. */
  private nextHost(): string {
    let next: Member | null = null;
    for (const m of this.members.values()) {
      if (m.brain) continue;
      if (m.link) {
        next = m;
        break;
      }
      next ??= m;
    }
    return next?.id ?? '';
  }

  /** Makes the bots match the setting, never pushing the room past its limit. */
  private syncBots(): void {
    const want = Math.max(0, Math.min(this.settings.bots, this.settings.maxPlayers - this.humans));
    const bots = [...this.members.values()].filter((m) => m.brain);
    for (let i = bots.length - 1; i >= want; i--) this.members.delete(bots[i]!.id);
    for (let i = bots.length; i < want; i++) {
      const n = ++this.botSeq;
      const taken = new Set([...this.members.values()].map((m) => m.name));
      const name = BOT_NAMES.find((b) => !taken.has(b)) ?? `Comrade ${n}`;
      const seed = (this.deps.rng() * 0x100000000) >>> 0;
      const bot = this.newMember(`b_${this.code}_${n}`, name, null, 'bot', this.deps.createBot(seed));
      this.members.set(bot.id, bot);
    }
    if (bots.length !== want) this.dirty = true;
  }

  private refreshMapName(): void {
    this.mapName = this.deps.maps.list().find((s) => s.id === this.settings.mapId)?.name ?? this.settings.mapId;
  }

  /** Takes the map's own length for the hunt, or the usual one, unless the host set it. */
  private suggestHunt(): void {
    if (this.huntChosen) return;
    const map = this.deps.maps.list().find((s) => s.id === this.settings.mapId);
    this.settings = { ...this.settings, huntSeconds: map?.suggestedHunt ?? DEFAULT_SETTINGS.huntSeconds };
  }

  // -------------------------------------------------------------- messages

  state(): RoomState {
    const players: RoomPlayer[] = [];
    for (const m of this.members.values()) {
      players.push({
        id: m.id, name: m.name, avatarUrl: m.avatarUrl, kind: m.kind, role: m.role, alive: m.alive,
        connected: m.brain !== null || m.link !== null, ready: m.ready, prefers: m.prefers, muted: this.isMuted(m), level: m.level, hunter: m.hunter, score: m.score,
        catches: m.catches, ping: m.link ? Math.round(m.link.ping) : 0,
      });
    }
    const watchers: RoomWatcher[] = [...this.watchers.values()]
      .map((w) => ({ id: w.id, name: w.name, avatarUrl: w.avatarUrl, connected: w.link !== null, muted: this.isMuted(w) }));
    return {
      code: this.code, hostId: this.hostId, settings: this.settings, phase: this.phase,
      mapId: this.phase === 'lobby' ? this.settings.mapId : this.roundMapId,
      mapName: this.phase === 'lobby' ? this.mapName : this.roundMapName,
      mode: this.phase === 'lobby' ? this.settings.mode : this.modeId,
      phaseEndsAt: this.phaseEndsAt, round: this.round, players, watchers,
    };
  }

  private broadcast(msg: ServerMsg): void {
    const text = JSON.stringify(msg);
    for (const m of this.members.values()) m.link?.raw(text);
    for (const w of this.watchers.values()) w.link?.raw(text);
  }

  private flushRoom(): void {
    this.dirty = false;
    this.broadcast({ t: 'room', room: this.state() });
  }

  private system(text: string): void {
    this.broadcast({ t: 'chat', from: null, name: 'Ministry', text });
  }

  private fail(m: Member, code: ErrorCode, message: string): void {
    m.link?.send({ t: 'error', code, message });
  }

  private sendRoundTo(m: Member | Watcher): void {
    if (!m.link) return;
    this.modeSent.delete(m.id);
    m.link.send({
      t: 'round', round: this.round, mapId: this.roundMapId, mode: this.modeId, layoutSeed: this.layoutSeed, role: m.role,
      ...(this.roundProps && { propChoices: this.roundProps }),
    });
    m.link.send({ t: 'phase', phase: this.phase, endsAt: this.phaseEndsAt });
  }

  private setPhase(phase: Phase, endsAt: number): void {
    this.phase = phase;
    this.phaseEndsAt = endsAt;
    this.broadcast({ t: 'phase', phase, endsAt });
    this.dirty = true;
  }

  private emit(ev: GameEvent, only?: string[]): void {
    this.events.push({ ev, ...(only && { only }) });
  }

  /** Something a prop did where it stands. While players hide, only that prop is told. */
  private emitFrom(m: Member, ev: GameEvent): void {
    this.emit(ev, this.phase === 'hiding' ? [m.id] : undefined);
  }

  /** A message from a member's socket, already parsed and validated. */
  handle(id: string, msg: ClientMsg): void {
    const w = this.watchers.get(id);
    if (w) return this.handleWatcher(w, msg);
    const m = this.members.get(id);
    if (!m) return;
    const lobby = this.phase === 'lobby';
    switch (msg.t) {
      case 'settings': {
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can change the settings.');
        const { settings, badMap } = mergeSettings(this.settings, msg.settings, (mapId) => this.deps.maps.has(mapId));
        settings.maxPlayers = Math.max(settings.maxPlayers, this.humans);
        // The match cannot be shorter than what has been played of it.
        if (!lobby) settings.rounds = Math.max(settings.rounds, this.round);
        this.settings = settings;
        if (!settings.allowSpectators) this.clearWatchers();
        this.huntChosen ||= setsHunt(msg.settings);
        this.suggestHunt();
        this.refreshMapName();
        // During a match bots come and go with the next round, like every other rule.
        if (lobby) this.syncBots();
        if (badMap) this.fail(m, 'bad_map', 'That map is not on file.');
        this.dirty = true;
        return;
      }
      case 'ready':
        if (lobby && m.ready !== msg.ready) {
          m.ready = msg.ready;
          this.dirty = true;
        }
        return;
      case 'prefer':
        if (lobby && m.prefers !== msg.role) {
          m.prefers = msg.role;
          this.dirty = true;
        }
        return;
      case 'start':
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can start the match.');
        if (!lobby) return this.fail(m, 'wrong_phase', 'A match is already under way.');
        this.syncBots();
        if (this.members.size < 2) return this.fail(m, 'need_players', 'It takes at least two to play. Invite someone or add a bot.');
        if (this.tooFew()) return this.fail(m, 'need_players', this.tooFew()!);
        if (!this.deps.maps.has(this.settings.mapId)) return this.fail(m, 'bad_map', 'That map is no longer on file. Pick another.');
        this.startMatch();
        return;
      case 'kick': {
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can remove players.');
        const watcher = this.watchers.get(msg.id);
        if (watcher) {
          this.kicked.set(watcher.id, this.deps.now() + KICK_MS);
          this.removeWatcher(watcher, 'kicked');
          return;
        }
        const target = this.members.get(msg.id);
        if (!target || target === m) return;
        if (target.brain) {
          if (!lobby) return this.fail(m, 'wrong_phase', 'Bots can only be dismissed between matches.');
          this.settings = { ...this.settings, bots: Math.max(0, this.settings.bots - 1) };
          this.members.delete(target.id);
          this.dirty = true;
          return;
        }
        this.kicked.set(target.id, this.deps.now() + KICK_MS);
        this.remove(target.id, 'kicked');
        return;
      }
      case 'ban':
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can ban players.');
        if (msg.id !== id) this.ban(msg.id, 'host');
        return;
      case 'unban':
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can lift a ban.');
        if (this.banned.get(msg.id)?.reason === 'cheating') return this.fail(m, 'bad_request', 'A ban for cheating lasts as long as the room.');
        this.unban(msg.id);
        return;
      case 'mute': {
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can mute players.');
        const target = this.members.get(msg.id) ?? this.watchers.get(msg.id);
        if (!target || target === m || ('brain' in target && target.brain) || this.isMuted(target) === msg.muted) return;
        for (const mark of [target.id, target.device]) {
          if (mark === null) continue;
          if (msg.muted) this.muted.add(mark);
          else this.muted.delete(mark);
        }
        this.dirty = true;
        return;
      }
      case 'makeHost': {
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can hand over the room.');
        const target = this.members.get(msg.id);
        if (!target || target.brain) return;
        if (!target.link) return this.fail(m, 'bad_request', `${target.name} is not connected right now.`);
        // Someone who only stands in passes on no more than that.
        if (this.owner === id) this.owner = target.id;
        this.setHost(target.id);
        return;
      }
      case 'matchControl':
        if (id !== this.hostId) return this.fail(m, 'not_host', 'Only the host can do that.');
        this.control(m, msg.what, msg.round);
        return;
      case 'chat': {
        const text = cleanChat(msg.text);
        if (!text) return;
        if (!m.chat.take(this.deps.now())) return this.fail(m, 'rate_limited', 'Slow down a little.');
        this.broadcast({ t: 'chat', from: m.id, name: m.name, text });
        return;
      }
      case 'loaded':
        if (msg.round === this.round) m.loadedRound = msg.round;
        return;
      case 'input':
        this.queueInput(m, msg.cmds);
        return;
      case 'camera':
        if (m.flying) this.moveCamera(m, msg);
        return;
      case 'disguise': case 'lock': case 'fly': case 'taunt': case 'decoy': case 'leaflets': case 'shoot': case 'megaphone': case 'mode':
        this.act(m, msg);
        return;
      case 'tampered':
        this.tampered(m, msg.what);
        return;
      default:
        return;
    }
  }

  /**
   * Passes a member's voice on to those who may hear it. `frame` is a checked client frame.
   * Nobody is sent a voice whose place in the map they have not been shown.
   */
  voice(id: string, frame: Uint8Array): void {
    const speaker = this.members.get(id) ?? this.watchers.get(id);
    if (!speaker?.link || this.isMuted(speaker)) return;
    const party = (m: Member | Watcher): VoiceParty => (!('inRound' in m)
      ? { live: false, watching: true, role: m.role, pos: m.cam?.p ?? NOWHERE }
      : { live: m.inRound && m.alive, role: m.role, pos: m.move.pos, ...(m.cam && { ear: m.cam.p }) });
    const from = party(speaker);
    let flat: Uint8Array | null = null;
    let near: Uint8Array | null = null;
    for (const m of [...this.members.values(), ...this.watchers.values()]) {
      if (m === speaker || !m.link || m.link.congested()) continue;
      if ('inRound' in m && this.folded(m, this.deps.now()) && speaker.role === 'prop') continue;
      const route = voiceRoute(this.phase, from, party(m));
      if (route === 'flat') m.link.binary(flat ??= packVoiceDown(true, id, frame));
      else if (route === 'near') m.link.binary(near ??= packVoiceDown(false, id, frame));
    }
  }

  /**
   * A player's own page says that a cover over their view was hidden. Nobody can
   * say it of anyone else, and it only counts while that player had a cover.
   */
  private tampered(m: Member, what: Cover): void {
    const now = this.deps.now();
    if (m.brain || !m.inRound || !m.alive || m.role !== 'hunter') return;
    const covered = what === 'blindfold'
      ? this.phase === 'hiding' || (this.phase === 'hunting' && now - this.huntingSince < TAMPER_LATE_MS)
        || (m.foldedUntil > 0 && now < m.foldedUntil + TAMPER_LATE_MS)
      : m.blindedUntil > 0 && now < m.blindedUntil + TAMPER_LATE_MS;
    if (!covered) return;
    this.deps.log.info('A player was caught cheating', { room: this.code, player: m.id, what });
    this.ban(m.id, 'cheating', what === 'blindfold' ? `Hid the blindfold${this.phase === 'hiding' ? ' while the props were hiding' : ''}` : 'Cleared the leaflets off their screen');
  }

  /** Acts on what a check found: detail is its sentence for the ban list, or null. True when the player is gone. */
  private judge(m: Member, detail: string | null): boolean {
    if (!detail || m.brain || !this.members.has(m.id)) return false;
    const s = m.suspect;
    this.deps.log.info('A player was caught cheating', {
      room: this.code, player: m.id, what: detail, shots: s.shots, offShots: s.offShots, hits: s.judgedHits, snaps: s.snaps,
      objects: s.objects, baits: s.baits, paceStrikes: s.paceStrikes, ping: Math.round(m.link?.ping ?? 0),
    });
    return this.ban(m.id, 'cheating', detail);
  }

  // ------------------------------------------------------------ game modes

  /** Why the chosen mode cannot start with the players there are, or null. */
  private tooFew(): string | null {
    const { name, minPlayers = 2 } = modeInfo(this.settings.mode);
    return this.members.size < minPlayers ? `${name} takes at least ${minPlayers} players. Invite someone or add a bot.` : null;
  }

  /** All that a game mode may see and do of this room: see server/game/modes/api.ts. */
  private modeRoom(): ModeRoom {
    const room = this;
    const live = (role?: 'prop' | 'hunter') => [...room.members.values()]
      .filter((m) => m.inRound && m.alive && (role ? m.role === role : m.role !== 'spectator'));
    return {
      code: room.code,
      now: () => room.deps.now(),
      rng: () => room.deps.rng(),
      get phase() { return room.phase; },
      get phaseEndsAt() { return room.phaseEndsAt; },
      get round() { return room.round; },
      get rules() { return room.rules; },
      get huntingSince() { return room.huntingSince; },
      get map() { return room.map; },
      get world() { return room.world; },
      get nav() { return room.nav; },
      get props() { return room.active; },
      get decoys() { return room.decoys; },
      players: () => [...room.members.values()],
      live,
      player: (id) => room.members.get(id),
      setClock(endsAt) {
        if (room.phase === 'hiding' || room.phase === 'hunting') room.setPhase(room.phase, endsAt);
      },
      emit: (kind, data, only) => room.emit({ ...data, e: 'mode', mode: room.modeId, kind }, only),
      event: (ev, only) => room.emit(ev, only),
      noise(pos) {
        for (const o of room.members.values()) if (o.brain && o.inRound) o.heard.push({ pos: v3(pos), at: room.deps.now() });
      },
      say: (text) => room.system(text),
      setRole: (p, role, stay) => room.setRole(p as Member, role, stay),
      fold: (p, ms) => room.fold(p as Member, room.deps.now(), ms),
      respawn(p, spawn) {
        if (!room.world || !p.inRound) return;
        if (spawn) room.place(p as Member, spawn);
        else room.respawn(p as Member);
      },
      land: (p) => room.land(p as Member),
      taunt(p, forced = true, id) {
        if (room.world && p.inRound && (room.phase === 'hiding' || room.phase === 'hunting')) {
          room.taunt(p as Member, id ?? Math.floor(room.deps.rng() * TAUNT_COUNT), forced, room.deps.now());
        }
      },
      loseTrack: (p) => void room.objectKeys.delete(`m${p.id}`),
      putOut(p) {
        if (p.inRound && p.alive && p.role === 'prop') room.caught(p as Member, null);
      },
      endRound: (result) => room.endRound(result),
      changed() { room.dirty = true; },
    };
  }

  /** A mode moves a player to the other side in the middle of a round. */
  private setRole(m: Member, role: 'prop' | 'hunter', stay = false): void {
    if (!this.world || !m.inRound) return;
    const now = this.deps.now();
    this.land(m);
    m.role = role;
    m.alive = true;
    m.prop = null;
    m.locked = false;
    m.maxHp = role === 'hunter' ? HUNTER_HP : propMaxHp(null);
    m.hp = m.maxHp;
    m.decoys = role === 'prop' ? DECOYS_PER_ROUND : 0;
    m.leaflets = role === 'prop' ? LEAFLETS_PER_ROUND : 0;
    m.autoTauntAt = role === 'prop' && this.phase === 'hunting' ? now + AUTO_TAUNT_MS : 0;
    m.megaphoneReadyAt = 0;
    m.shootReadyAt = now + 1000;
    m.blindedUntil = m.foldedUntil = 0;
    if (stay) this.place(m, { pos: v3(m.move.pos), yaw: m.yaw });
    else this.respawn(m);
    this.dirty = true;
  }

  // ------------------------------------------------------------ round flow

  private startMatch(): void {
    this.earned.clear();
    for (const m of this.members.values()) {
      m.score = 0;
      m.catches = 0;
      m.hunterTurns = 0;
    }
    this.round = 0;
    this.nextRound();
  }

  /** The host steps in: skips the rest of a round, plays it again, or stops the match. */
  private control(m: Member, what: 'end' | 'restart' | 'lobby', round: number): void {
    const { phase } = this;
    if (phase === 'lobby') return this.fail(m, 'wrong_phase', 'There is no match to stop.');
    if (round !== this.round) return this.fail(m, 'wrong_phase', 'That round is already over.');
    if (what !== 'lobby') {
      if (phase === 'loading' || phase === 'matchEnd') return this.fail(m, 'wrong_phase', 'No round is being played right now.');
      if (what === 'restart' && this.members.size < 2) return this.fail(m, 'need_players', 'It takes at least two to play. Invite someone or add a bot.');
      if (what === 'restart' && !this.deps.maps.has(this.settings.mapId)) return this.fail(m, 'bad_map', 'That map is no longer on file. Pick another.');
    }
    if (!this.controls.take(this.deps.now())) return this.fail(m, 'rate_limited', 'One moment, then try again.');
    switch (what) {
      case 'end':
        this.system(`The host ended round ${round}.`);
        return this.afterRound();
      case 'restart':
        this.system(`The host started round ${round} again.`);
        for (const p of this.members.values()) Object.assign(p, p.before);
        this.round--;
        return this.nextRound();
      case 'lobby':
        this.system('The host stopped the match.');
        return this.toLobby();
    }
  }

  private nextRound(): void {
    const now = this.deps.now();
    this.round++;
    this.disposeWorld();
    this.syncBots();
    this.rules = modeRules(this.settings);
    this.modeId = modeInfo(this.rules.mode).id;
    this.modeSent.clear();
    this.mode = SERVER_MODES[this.modeId].create(this.api);
    for (const m of this.members.values()) m.before = { score: m.score, catches: m.catches, hunterTurns: m.hunterTurns };
    this.assignRoles();
    this.layoutSeed = (this.deps.rng() * 0x100000000) >>> 0;
    this.roundMapId = this.settings.mapId;
    this.roundMapName = this.mapName;
    this.roundProps = this.deps.maps.propChoices(this.roundMapId);
    this.loadFailed = false;
    this.phase = 'loading';
    this.phaseEndsAt = now + LOADING_TIMEOUT_MS;
    this.flushRoom();
    for (const m of this.members.values()) this.sendRoundTo(m);
    for (const w of this.watchers.values()) {
      w.cam = null;
      this.sendRoundTo(w);
    }

    const token = ++this.loadToken;
    const seed = this.layoutSeed;
    const wantNav = SERVER_MODES[this.modeId].needsNav || [...this.members.values()].some((m) => m.brain);
    const stale = () => token !== this.loadToken || this.closed;
    this.deps.maps.get(this.roundMapId).then(async (map) => {
      if (stale()) return;
      if (!map) {
        this.loadFailed = true;
        return;
      }
      const props = map.def.propChoices ?? null;
      if (choicesKey(props) !== choicesKey(this.roundProps)) {
        // Changed while the map was being read: everyone must load what the server has.
        this.roundProps = props;
        for (const m of this.members.values()) {
          m.loadedRound = 0;
          this.sendRoundTo(m);
        }
        for (const w of this.watchers.values()) this.sendRoundTo(w);
      }
      let world: CollisionWorld | null = null;
      try {
        const active = activeProps(map.def, seed);
        world = this.deps.createWorld(map, active);
        const nav = wantNav ? await this.deps.buildNav(world, map, stale) : null;
        if (stale()) {
          world.dispose(); // the room moved on meanwhile
          return;
        }
        this.nav = nav;
        this.active = active;
        this.activeByIndex = new Map(active.map((a) => [a.index, a]));
        this.map = map;
        this.world = world;
      } catch (err) {
        world?.dispose();
        if (stale()) return;
        this.deps.log.error('Could not build the round', { room: this.code, map: this.roundMapId, err: String(err) });
        this.loadFailed = true;
      }
    }, (err) => {
      if (stale()) return;
      this.deps.log.error('Could not load the map', { room: this.code, map: this.roundMapId, err: String(err) });
      this.loadFailed = true;
    });
  }

  /**
   * Hunters are those who have hunted least for their share, so everyone gets a
   * turn. Among players who prefer the same, that is a plain rotation in random
   * order; a preference makes its own side come round more often, not always.
   */
  private assignRoles(): void {
    const all = [...this.members.values()];
    const n = all.length;
    const auto = Math.max(1, Math.round(n / 4));
    const hunters = Math.max(1, Math.min(this.rules.hunters > 0 ? this.rules.hunters : auto, n - 1));
    const order = all.map((m) => ({ m, due: (m.hunterTurns + this.deps.rng()) / HUNTER_SHARE[m.prefers] }))
      .sort((a, b) => a.due - b.due);
    order.forEach(({ m }, i) => { m.role = i < hunters ? 'hunter' : 'prop'; });
    this.mode.roles?.(order.map((o) => o.m), hunters);
    order.forEach(({ m }) => {
      // Whatever a mode left undecided hides.
      if (m.role !== 'hunter') m.role = 'prop';
      else m.hunterTurns++;
      m.alive = true;
      m.inRound = false;
      m.loadedRound = 0;
      m.tally = newTally();
      this.readLevel(m);
    });
  }

  private shuffled<T>(list: readonly T[]): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.deps.rng() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }

  private place(m: Member, spawn: Spawn | undefined): void {
    const world = this.world!;
    const collider = colliderFor(m.role === 'prop' ? m.prop : null);
    let pos: Vec3 = spawn ? v3(spawn.pos) : [0, 0, 0];
    if (!world.fits(pos, collider)) pos = world.unstick(pos, collider) ?? pos;
    m.move = { pos, vel: [0, 0, 0], grounded: false };
    m.yaw = spawn?.yaw ?? 0;
    m.pitch = 0;
    m.history.clear();
    m.suspect.forgetView();
    m.held = null;
  }

  private respawn(m: Member): void {
    const spawns = m.role === 'hunter' ? this.map!.def.spawns.hunters : this.map!.def.spawns.props;
    this.place(m, spawns[Math.floor(this.deps.rng() * spawns.length)]);
  }

  private beginHiding(): void {
    const now = this.deps.now();
    const def = this.map!.def;
    const spawns = { prop: this.shuffled(def.spawns.props), hunter: this.shuffled(def.spawns.hunters) };
    const used = { prop: 0, hunter: 0 };
    this.decoys = [];
    this.decoySeq = 0;
    this.decoyBy.clear();
    this.events = [];
    this.propsLeft = false;
    this.huntersLeft = false;
    this.snapAcc = SNAP_MS;
    for (const m of this.members.values()) {
      m.inRound = m.role !== 'spectator';
      if (!m.inRound) continue;
      const side = m.role === 'hunter' ? 'hunter' : 'prop';
      m.alive = true;
      m.prop = null;
      m.locked = false;
      m.lockedYaw = 0;
      this.land(m);
      m.maxHp = side === 'hunter' ? HUNTER_HP : propMaxHp(null);
      m.hp = m.maxHp;
      m.decoys = side === 'prop' ? DECOYS_PER_ROUND : 0;
      m.leaflets = side === 'prop' ? LEAFLETS_PER_ROUND : 0;
      m.tauntReadyAt = m.megaphoneReadyAt = m.shootReadyAt = m.disguiseReadyAt = 0;
      m.autoTauntAt = 0;
      m.blindedUntil = m.foldedUntil = 0;
      m.queue.length = 0;
      m.tokens = 0;
      m.lastCmdAt = now;
      m.heard = [];
      const list = spawns[side];
      this.place(m, list.length ? list[used[side]++ % list.length] : undefined);
    }
    this.objectKeys.clear();
    this.staticObjects = this.active.map((a) => ({
      key: this.objectKey(`p${a.index}`), prop: a.prop, pos: v3(a.pos), yaw: a.yaw, moving: false,
    }));
    this.huntingSince = 0;
    this.setPhase('hiding', now + Math.max(0, this.mode.hideSeconds?.() ?? this.rules.hideSeconds) * 1000);
    this.mode.roundStart?.();
    this.flushRoom();
  }

  private beginHunting(): void {
    const now = this.deps.now();
    this.huntingSince = now;
    this.partCrowd();
    for (const m of this.members.values()) {
      if (m.inRound && m.role === 'prop') m.autoTauntAt = now + AUTO_TAUNT_MS;
      if (m.inRound && m.role === 'hunter') m.shootReadyAt = now;
    }
    this.layBait(now);
    this.setPhase('hunting', now + Math.max(1, this.mode.huntSeconds?.() ?? this.rules.huntSeconds) * 1000);
    this.mode.huntStart?.();
  }

  /** Players could not see each other hide. Those who ended up in the same spot are moved apart before anyone sees them. */
  private partCrowd(): void {
    const hiders = [...this.members.values()].filter((m) => m.inRound && m.alive && m.role === 'prop').map((m) => ({
      m, move: m.move, yaw: m.locked ? m.lockedYaw : m.yaw, prop: m.prop, params: moveParams('prop', m.prop, false),
      avoid: this.decoys.filter((d) => this.decoyBy.get(d.id) !== m.id).map((d) => bodyOf(d.pos, d.yaw, getProp(this.map, d.prop))),
    }));
    for (const { m } of spread(this.world!, hiders)) m.history.clear();
  }

  private checkRoundEnd(now: number): void {
    let props = 0, hunters = 0;
    for (const m of this.members.values()) {
      if (!m.inRound || !m.alive) continue;
      if (m.role === 'prop') props++;
      else if (m.role === 'hunter') hunters++;
    }
    const timeUp = this.phase === 'hunting' && now >= this.phaseEndsAt;
    const verdict = this.mode.winCheck?.({ props, hunters, timeUp, propsLeft: this.propsLeft, huntersLeft: this.huntersLeft });
    if (verdict !== undefined) {
      if (verdict) this.endRound(verdict);
    } else if (props === 0) this.endRound({ winner: 'hunters', reason: this.propsLeft ? 'left' : 'allCaught' });
    else if (hunters === 0) this.endRound({ winner: 'props', reason: this.huntersLeft ? 'left' : 'huntersOut' });
    else if (timeUp) this.endRound({ winner: 'props', reason: 'time' });
    this.propsLeft = false;
    this.huntersLeft = false;
  }

  private endRound(first: Verdict): void {
    if (this.phase !== 'hiding' && this.phase !== 'hunting') return;
    const now = this.deps.now();
    const hunted = this.phase === 'hunting' ? (now - this.huntingSince) / 1000 : 0;
    const { scored, survivors: unfound, ...result }: Verdict = this.mode.roundEnd?.(first) ?? first;
    const { winner } = result;
    const survivors: string[] = [];
    this.baits = [];
    this.baitDue = [];
    for (const m of this.members.values()) {
      this.land(m);
      if (m.inRound && m.alive && m.role === 'prop' && (unfound?.includes(m.id) ?? true)) {
        survivors.push(m.id);
        if (winner === 'props' && !scored) m.score += SCORE_SURVIVE;
      }
    }
    // Near misses go in the log, so that whoever runs the server can see how close an honest player came.
    for (const m of this.members.values()) {
      const s = m.suspect;
      if (m.brain || !(s.offShots || s.snaps || s.paceStrikes || s.baits)) continue;
      this.deps.log.info('Cheat checks: noticed, not banned', {
        room: this.code, player: m.id, shots: s.shots, offShots: s.offShots, hits: s.judgedHits, snaps: s.snaps, objects: s.objects, baits: s.baits, paceStrikes: s.paceStrikes,
      });
    }
    this.setPhase('roundEnd', now + ROUND_END_MS);
    this.broadcast({ t: 'roundEnd', survivors, ...result });
    this.giveXp(result, hunted, survivors);
    this.flushRoom();
  }

  /** Experience goes to those who were there to the end and did something. */
  private giveXp({ winner, winners }: RoundResult, hunted: number, survivors: readonly string[]): void {
    const people = [...this.members.values()].filter((m) => !m.brain && m.link && m.inRound && m.tally.acted);
    for (const m of people) {
      const t = m.tally;
      t.won = winners ? winners.includes(m.id) : winner !== 'nobody' && m.role === (winner === 'props' ? 'prop' : 'hunter');
      // Caught props who did not join the hunters keep their role, but are out.
      t.survived ||= winner === 'props' && survivors.includes(m.id);
      if (m.role === 'prop' && m.alive && t.hid === 0) t.hid = 1;
      const alone = people.length < 2;
      const gain = roundXp(t, hunted, !alone);
      if (!gain) continue;
      gain.total = this.deps.levels.award(m.id, gain.total, alone);
      this.earned.set(m.id, (this.earned.get(m.id) ?? 0) + gain.total);
      const { xp, hunter } = this.deps.levels.get(m.id);
      m.level = levelFor(xp);
      m.link!.send({ t: 'progress', progress: { xp, hunter, gain } });
    }
  }

  private afterRound(): void {
    if (this.round < this.settings.rounds && this.members.size >= 2 && this.deps.maps.has(this.settings.mapId)) {
      this.nextRound();
      return;
    }
    this.disposeWorld();
    for (const m of this.members.values()) m.inRound = false;
    this.setPhase('matchEnd', this.deps.now() + MATCH_END_MS);
    this.flushRoom();
  }

  private toLobby(): void {
    this.loadToken++;
    this.disposeWorld();
    for (const m of this.members.values()) {
      m.role = 'spectator';
      m.alive = true;
      m.inRound = false;
      m.ready = m.brain !== null;
      this.readLevel(m);
    }
    this.round = 0;
    this.syncBots();
    this.setPhase('lobby', 0);
    this.flushRoom();
  }

  private disposeWorld(): void {
    try {
      this.world?.dispose();
    } catch (err) {
      this.deps.log.warn('Collision world did not dispose cleanly', { err: String(err) });
    }
    this.world = null;
    this.map = null;
    this.nav = null;
    this.active = [];
    this.activeByIndex = new Map();
    this.decoys = [];
    this.events = [];
    this.staticObjects = [];
    this.baits = [];
    this.baitPool = [];
    this.baitDue = [];
  }

  // ------------------------------------------------------------------ tick

  tick(now: number): void {
    if (this.closed) return;
    const dt = Math.min(0.25, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;
    if (now - this.lastHousekeeping >= 1000) {
      this.lastHousekeeping = now;
      this.housekeeping(now);
      if (this.closed) return;
    }
    switch (this.phase) {
      case 'lobby':
        break;
      case 'loading': {
        if (this.loadFailed || now >= this.phaseEndsAt + 20_000) {
          this.toLobby();
          this.broadcast({ t: 'error', code: 'bad_map', message: 'That map could not be loaded. Back to the lobby.' });
          break;
        }
        if (!this.world) break;
        let waiting = false;
        for (const m of this.members.values()) if (m.link && m.loadedRound !== this.round) waiting = true;
        if (!waiting || now >= this.phaseEndsAt) this.beginHiding();
        break;
      }
      case 'hiding': case 'hunting': case 'roundEnd': {
        this.simulate(dt, now);
        if (this.phase === 'hiding' && now >= this.phaseEndsAt) this.beginHunting();
        if (this.phase === 'hunting') this.autoTaunts(now);
        if (this.phase !== 'roundEnd') this.mode.tick?.(dt);
        if (this.phase !== 'roundEnd') this.checkRoundEnd(now);
        this.snapAcc += dt * 1000;
        if (this.snapAcc >= SNAP_MS) {
          this.snapAcc = Math.min(this.snapAcc - SNAP_MS, SNAP_MS);
          this.sendSnaps(now);
        }
        if (this.phase === 'roundEnd' && now >= this.phaseEndsAt) this.afterRound();
        break;
      }
      case 'matchEnd':
        if (now >= this.phaseEndsAt) this.toLobby();
        break;
    }
    if (this.dirty && !this.closed) this.flushRoom();
  }

  private housekeeping(now: number): void {
    const grace = this.phase === 'lobby' ? GRACE_LOBBY_MS : GRACE_MATCH_MS;
    for (const m of [...this.members.values()]) {
      if (!m.brain && !m.link && now - m.disconnectedAt > grace) this.remove(m.id, 'left');
      if (this.closed) return;
    }
    for (const w of [...this.watchers.values()]) {
      if (!w.link && now - w.disconnectedAt > grace) this.removeWatcher(w, 'left');
    }
    if (this.connected === 0) {
      this.emptySince ||= now;
      if (now - this.emptySince > GRACE_MATCH_MS) this.close();
      return;
    }
    this.emptySince = 0;
    const host = this.members.get(this.hostId);
    if (!host || (!host.link && now - host.disconnectedAt > HOST_HANDOVER_MS)) {
      this.setHost(this.nextHost());
    }
    // Pings change quietly; refresh the list now and then so they show.
    if (this.phase === 'lobby' && now % 5000 < 1000) this.dirty = true;
  }

  // -------------------------------------------------------------- movement

  private queueInput(m: Member, cmds: InputCmd[]): void {
    if (!m.inRound || !m.alive || !this.world) return;
    if (this.phase !== 'hiding' && this.phase !== 'hunting' && this.phase !== 'roundEnd') return;
    const before = m.queue.length;
    for (const cmd of cmds) {
      if (cmd.seq <= m.lastSeq) continue; // resent or out of order
      m.lastSeq = cmd.seq;
      m.queue.push(cmd);
    }
    const fresh = m.queue.slice(before);
    if (!fresh.length) return;
    const now = this.deps.now();
    const held = m.held;
    if (held) {
      // The shot leaves from where they look, whatever the message said.
      m.held = null;
      const aim = m.suspect.settle(held.yaw, held.pitch, fresh[0]!);
      this.fire(m, aim.yaw, aim.pitch, held.at, held.since, now, aim.verdict);
      if (!this.members.has(m.id)) return;
    }
    if (this.judge(m, m.suspect.input(now, fresh))) return;
    // Too far behind: drop the oldest, and tell the client they are gone.
    while (m.queue.length > MAX_QUEUE) m.ack = m.queue.shift()!.seq;
  }

  /** Has a blindfold of their own on, in the middle of the hunt. */
  private folded(m: Member, now: number): boolean {
    return m.role === 'hunter' && this.phase === 'hunting' && now < m.foldedUntil;
  }

  /** Blindfolds a hunter who is already in the hunt. They stand still, and are sent no props, until it is over. */
  private fold(m: Member, now: number, ms: number): void {
    m.foldedUntil = now + ms;
    m.shootReadyAt = Math.max(m.shootReadyAt, m.foldedUntil);
    m.held = null;
    m.heard = [];
    // They may have been a prop a moment ago, who is sent no bait, and so could tell the old bait from players.
    if (this.phase === 'hunting') this.layBait(now);
  }

  private simulate(dt: number, now: number): void {
    if (!this.world) return;
    let objects: BotObject[] | null = null;
    for (const m of this.members.values()) {
      if (!m.inRound || !m.alive) {
        m.queue.length = 0;
        continue;
      }
      if (m.held && now - m.held.since > HELD_MS) this.release(m, now);
      if (!this.members.has(m.id)) continue;
      m.tokens = Math.min(MAX_BURST, m.tokens + dt * 60);
      if (m.brain) {
        while (m.tokens >= 1 && m.alive && this.world) {
          m.tokens--;
          objects ??= this.botObjects();
          this.botStep(m, now, objects);
        }
        continue;
      }
      let ran = false;
      while (m.tokens >= 1 && m.queue.length > 0) {
        const cmd = m.queue.shift()!;
        m.tokens--;
        if (cmd.mx || cmd.mz) m.tally.acted = true;
        this.step(m, cmd);
        m.ack = cmd.seq;
        ran = true;
      }
      while (m.queue.length > MAX_BACKLOG) m.ack = m.queue.shift()!.seq;
      if (ran) m.lastCmdAt = now;
      else if (now - m.lastCmdAt > IDLE_MS) {
        while (m.tokens >= 1) {
          m.tokens--;
          this.step(m, { seq: 0, mx: 0, mz: 0, yaw: m.yaw, pitch: m.pitch, buttons: 0 });
        }
      }
    }
  }

  private step(m: Member, cmd: InputCmd): void {
    const frozen = m.role === 'hunter' && (this.phase === 'hiding' || this.folded(m, this.deps.now()));
    // The body of a flying prop stays put, whatever its page sends.
    this.world!.step(m.move, m.flying ? { ...cmd, mx: 0, mz: 0, buttons: 0 } : cmd, moveParams(m.role, m.prop, frozen));
    m.yaw = cmd.yaw;
    m.pitch = cmd.pitch;
    if (!finite3(m.move.pos) || !finite3(m.move.vel) || m.move.pos[1] < this.map!.def.killY) this.respawn(m);
  }

  // ----------------------------------------------------------------- bots

  private objectKey(source: string): string {
    let key = this.objectKeys.get(source);
    if (!key) {
      // Opaque, so a key never tells a real prop from a decoy or a player.
      do key = `o${Math.floor(this.deps.rng() * 0x100000000).toString(36)}`;
      while ([...this.objectKeys.values()].includes(key));
      this.objectKeys.set(source, key);
    }
    return key;
  }

  /** Everything that looks like a prop, in an order that gives nothing away. */
  private botObjects(): BotObject[] {
    const out = [...this.staticObjects];
    for (const d of this.decoys) out.push({ key: this.objectKey(`d${d.id}`), prop: d.prop, pos: d.pos, yaw: d.yaw, moving: false });
    for (const m of this.members.values()) {
      if (!m.inRound || !m.alive || m.role !== 'prop' || !m.prop) continue;
      const [vx, , vz] = m.move.vel;
      out.push({
        key: this.objectKey(`m${m.id}`), prop: m.prop.id, pos: v3(m.move.pos), yaw: m.locked ? m.lockedYaw : m.yaw,
        moving: Math.hypot(vx, vz) > 0.05 || !m.move.grounded,
      });
    }
    for (const t of this.mode.targets?.() ?? []) {
      if (t.snap.prop) out.push({ key: this.objectKey(`t${t.snap.id}`), prop: t.snap.prop, pos: v3(t.snap.p), yaw: t.snap.yaw, moving: false });
    }
    return out.sort((a, b) => (a.key < b.key ? -1 : 1));
  }

  private botView(m: Member, now: number, objects: BotObject[]): BotView {
    const folded = this.folded(m, now), hiding = this.phase === 'hiding';
    const blind = folded || (m.role === 'hunter' && (hiding || now < m.blindedUntil));
    const people: BotView['people'] = [];
    if (!blind && !hiding) {
      for (const o of this.members.values()) {
        if (o === m || !o.inRound || !o.alive || (o.role === 'prop' && o.prop)) continue;
        if (m.role === 'hunter' && this.mode.spared?.(o)) continue;
        people.push({ id: o.id, role: o.role, pos: v3(o.move.pos), yaw: o.yaw });
      }
    }
    // A bot knows its own disguise, also one that a mode keeps standing for it.
    const mine = this.mode.targets?.().find((t) => t.owner === m.id);
    const ownKey = mine ? this.objectKey(`t${mine.snap.id}`) : m.role === 'prop' && m.prop ? this.objectKey(`m${m.id}`) : null;
    const sounds = folded || (hiding && m.role === 'hunter') ? [] : m.heard;
    m.heard = [];
    return {
      now, phase: this.phase, phaseEndsAt: this.phaseEndsAt, selfId: m.id, role: m.role,
      move: m.move, hp: m.hp, prop: m.prop?.id ?? null, locked: m.locked, decoysLeft: m.decoys,
      leafletsLeft: m.leaflets, tauntReadyAt: m.tauntReadyAt, megaphoneReadyAt: m.megaphoneReadyAt,
      shootReadyAt: m.shootReadyAt, blindedUntil: Math.max(m.blindedUntil, folded ? m.foldedUntil : 0), people,
      objects: blind ? [] : hiding ? this.staticObjects : ownKey ? objects.filter((o) => o.key !== ownKey) : objects,
      sounds, props: this.active, decoys: m.role === 'prop' ? this.decoysFor(m) : [],
      mode: this.modeId, modeView: this.mode.view?.(m) ?? null,
      ...(this.mode.errand && m.role === 'prop' && { errand: this.mode.errand(m) }),
    };
  }

  private botStep(m: Member, now: number, objects: BotObject[]): void {
    let cmd: InputCmd | null = null;
    try {
      const view = this.botView(m, now, objects);
      const usual = m.brain!.think(view, this.world!, this.nav!, this.map!);
      const out = this.mode.bot?.(m, view, usual) ?? usual;
      cmd = parseCmd({ ...out.cmd, seq: ++m.botSeq });
      for (const action of out.actions.slice(0, 4)) {
        const clean = parseClientMsg(JSON.stringify(action));
        if (clean) this.act(m, clean);
        if (!this.world || !m.alive) return;
      }
    } catch (err) {
      this.deps.log.error('A bot fell over and will stand still', { room: this.code, bot: m.name, err: String(err) });
      let seq = 0;
      m.brain = { think: () => ({ cmd: { seq: ++seq, mx: 0, mz: 0, yaw: m.yaw, pitch: 0, buttons: 0 }, actions: [] }) };
    }
    this.step(m, cmd ?? { seq: ++m.botSeq, mx: 0, mz: 0, yaw: m.yaw, pitch: m.pitch, buttons: 0 });
  }

  // --------------------------------------------------------------- actions

  private act(m: Member, msg: ClientMsg): void {
    if (!this.world || !m.inRound) return;
    const now = this.deps.now();
    const hiding = this.phase === 'hiding', hunting = this.phase === 'hunting';
    if (!hiding && !hunting) return;
    // A mode's own message may come from someone who is out, too. The mode decides what it is worth.
    if (msg.t === 'mode') return this.mode.act?.(m, msg);
    if (!m.alive) return;
    m.tally.acted = true;
    const pos = m.move.pos;

    if (m.role === 'prop') {
      switch (msg.t) {
        case 'disguise': {
          if (m.flying || now < m.disguiseReadyAt) return;
          const target = this.activeByIndex.get(msg.propIndex);
          const def = target && getProp(this.map, target.prop);
          if (!target || !def || !this.inReach(pos, target)) return;
          m.disguiseReadyAt = now + DISGUISE_COOLDOWN_MS;
          if (def === m.prop) return;
          const collider = colliderFor(def);
          const spot = this.world.fits(pos, collider) ? pos : this.world.unstick(pos, collider);
          if (!spot) return this.fail(m, 'bad_request', 'There is no room to become that here.');
          const share = m.maxHp > 0 ? m.hp / m.maxHp : 1;
          m.prop = def;
          m.maxHp = propMaxHp(def);
          m.hp = Math.max(1, Math.round(m.maxHp * share));
          if (spot !== pos) m.move.pos = v3(spot);
          if (m.locked) m.lockedYaw = m.yaw;
          this.emitFrom(m, { e: 'disguise', by: m.id, pos: v3(m.move.pos) });
          return;
        }
        case 'lock':
          m.locked = msg.locked;
          if (!msg.locked) this.land(m);
          else if (!m.flying) m.lockedYaw = m.yaw;
          return;
        case 'fly':
          if (!msg.on) return this.land(m);
          if (m.flying || !m.prop || this.mode.mayFly?.(m) === false) return;
          if (!m.locked) m.lockedYaw = m.yaw;
          m.locked = m.flying = true;
          return;
        case 'taunt':
          if (now < m.tauntReadyAt - COOLDOWN_SLACK_MS) return;
          if (hunting && !this.mode.taunted?.(m)) {
            m.score += SCORE_TAUNT;
            m.tally.taunts++;
            this.dirty = true;
          }
          this.taunt(m, msg.id, false, now);
          return;
        case 'decoy':
          if (m.decoys <= 0 || !m.prop || this.decoys.length >= MAX_DECOYS) return;
          m.decoys--;
          this.decoys.push({ id: ++this.decoySeq, prop: m.prop.id, pos: v3(pos), yaw: m.locked ? m.lockedYaw : m.yaw });
          this.decoyBy.set(this.decoySeq, m.id);
          return;
        case 'leaflets':
          if (!hunting || m.leaflets <= 0) return;
          m.leaflets--;
          for (const h of this.members.values()) {
            if (h.inRound && h.alive && h.role === 'hunter' && dist(h.move.pos, pos) <= LEAFLET_RADIUS) {
              h.blindedUntil = Math.max(h.blindedUntil, now + LEAFLET_BLIND_MS);
            }
          }
          this.emit({ e: 'leaflets', by: m.id, pos: v3(pos) });
          return;
        default:
          return;
      }
    }

    if (m.role === 'hunter' && hunting && !this.folded(m, now)) {
      if (msg.t === 'megaphone') {
        if (now < m.megaphoneReadyAt - COOLDOWN_SLACK_MS) return;
        m.megaphoneReadyAt = now + MEGAPHONE_COOLDOWN_MS;
        this.emit({ e: 'megaphone', by: m.id, pos: v3(pos) });
        for (const p of this.members.values()) {
          if (p.inRound && p.alive && p.role === 'prop' && dist(p.move.pos, pos) <= MEGAPHONE_RADIUS) {
            this.taunt(p, Math.floor(this.deps.rng() * TAUNT_COUNT), true, now);
          }
        }
        this.mode.megaphone?.(m);
      } else if (msg.t === 'shoot') {
        this.shoot(m, msg.yaw, msg.pitch, msg.at, now);
      }
    }
  }

  /**
   * Whether an object can be copied from here. In the hunt a disguised player or a decoy will do as well as
   * the object itself, or trying to copy it would show which it is. Never before: it would find who hides here.
   */
  private inReach(pos: Vec3, target: ActiveProp): boolean {
    const near = (at: Vec3) => dist(pos, at) <= DISGUISE_RANGE + 0.5;
    if (near(target.pos)) return true;
    if (this.phase !== 'hunting') return false;
    return this.decoys.some((d) => d.prop === target.prop && near(d.pos))
      || [...this.members.values()].some((o) => o.inRound && o.alive && o.role === 'prop' && o.prop?.id === target.prop && near(o.move.pos));
  }

  private taunt(m: Member, id: number, forced: boolean, now: number): void {
    m.tauntReadyAt = now + TAUNT_COOLDOWN_MS;
    if (this.phase === 'hunting') m.autoTauntAt = now + AUTO_TAUNT_MS;
    const pos = v3(this.mode.tauntFrom?.(m) ?? m.move.pos);
    this.emitFrom(m, { e: 'taunt', by: m.id, id, pos, forced });
    if (this.phase === 'hunting') {
      for (const o of this.members.values()) if (o.brain && o !== m && o.inRound) o.heard.push({ pos, at: now });
    }
  }

  private autoTaunts(now: number): void {
    for (const m of this.members.values()) {
      if (m.inRound && m.alive && m.role === 'prop' && m.autoTauntAt && now >= m.autoTauntAt) {
        this.taunt(m, Math.floor(this.deps.rng() * TAUNT_COUNT), true, now);
      }
    }
  }

  /** `at` is the server time the shooter was looking at; targets are rewound to it. */
  private shoot(m: Member, yaw: number, pitch: number, at: number, now: number): void {
    if (now < m.shootReadyAt - COOLDOWN_SLACK_MS || this.mode.mayShoot?.(m) === false) return;
    m.shootReadyAt = now + SHOT_COOLDOWN_MS;
    if (m.brain) return this.fire(m, yaw, pitch, at, now, now, null);
    // A person's shot waits for their next move, a sixtieth of a second away, which shows where they were looking.
    this.release(m, now);
    m.held = { yaw, pitch, at, since: now };
  }

  /** Fires a shot that has waited long enough for a move that did not come. */
  private release(m: Member, now: number): void {
    const held = m.held;
    if (!held) return;
    m.held = null;
    m.suspect.shots++;
    this.fire(m, held.yaw, held.pitch, held.at, held.since, now, null);
  }

  /** `arrived` is when the shot reached the server, which is what its rewind is measured from. */
  private fire(m: Member, yaw: number, pitch: number, at: number, arrived: number, now: number, verdict: string | null): void {
    if (!this.world || !m.inRound || !m.alive || m.role !== 'hunter' || this.phase !== 'hunting') return;
    const when = Math.min(arrived, Math.max(arrived - MAX_REWIND_MS, at));
    const origin: Vec3 = [m.move.pos[0], m.move.pos[1] + EYE_HEIGHT, m.move.pos[2]];
    const dir = forward(yaw, pitch);
    const targets: ShotTarget[] = [];
    for (const p of this.members.values()) {
      if (!p.inRound || !p.alive || p.role !== 'prop') continue;
      const pose = p.history.at(when) ?? { pos: p.move.pos, yaw: p.locked ? p.lockedYaw : p.yaw, prop: p.prop };
      targets.push({ id: p.id, pose });
    }
    const extra = this.mode.targets?.() ?? [];
    for (const t of extra) targets.push({ id: t.snap.id, pose: { pos: t.snap.p, yaw: t.snap.yaw, prop: t.prop } });
    const result = resolveShot(
      origin, dir, this.world!.raycast(origin, dir, SHOT_RANGE), this.decoys,
      (d) => getProp(this.map, d.prop)?.size ?? null, targets,
    );
    const struck = result.hit === 'player' ? extra.find((t) => t.snap.id === result.id) : undefined;
    if (struck && this.mode.struck?.(m, struck.snap.id) === false) {
      // Not fired: nobody sees or hears it, and the stamp is not spent.
      m.shootReadyAt = now;
      return void this.judge(m, verdict);
    }
    const to: Vec3 = [origin[0] + dir[0] * result.distance, origin[1] + dir[1] * result.distance, origin[2] + dir[2] * result.distance];
    this.emit({ e: 'shot', by: m.id, from: origin, to, hit: result.hit });

    if (result.hit === 'player') {
      if (!m.brain) {
        const { pos, prop } = targets.find((t) => t.id === result.id)!.pose;
        const size = prop ? prop.size : PERSON_BOX;
        verdict ??= m.suspect.struck(origin, yaw, pitch, [pos[0], pos[1] + size[1] / 2, pos[2]], Math.min(size[0], size[1], size[2]) / 2);
      }
      if (struck) return void this.judge(m, verdict);
      const victim = this.members.get(result.id)!;
      if (this.mode.hit?.(m, victim)) return void this.judge(m, verdict);
      victim.hp -= SHOT_DAMAGE;
      this.land(victim); // so that they can run
      this.emit({ e: 'damage', victim: victim.id, amount: SHOT_DAMAGE }, [m.id, victim.id]);
      if (victim.hp <= 0) this.caught(victim, m);
    } else if (result.hit === 'prop' || result.hit === 'decoy') {
      if (result.hit === 'decoy') {
        this.decoys = this.decoys.filter((d) => d !== result.decoy);
        this.emit({ e: 'decoyBroken', id: result.decoy.id, pos: result.decoy.pos });
      }
      if (result.hit === 'prop' && !m.brain) verdict ??= this.stamped(m, result.propIndex, origin, yaw, pitch, now);
      m.hp -= WRONG_HIT_COST;
      this.emit({ e: 'damage', victim: m.id, amount: WRONG_HIT_COST }, [m.id]);
      if (m.hp <= 0 && !this.mode.hunterDown?.(m)) {
        m.hp = 0;
        m.alive = false;
        this.emit({ e: 'hunterDown', victim: m.id, pos: v3(m.move.pos) });
        this.dirty = true;
      }
    }
    this.judge(m, verdict);
  }

  // ------------------------------------------------------------------ bait

  /** Chooses this round's bait. Small maps get none, as there a hunter would shoot it by chance too often. */
  private layBait(now: number): void {
    this.baits = [];
    this.baitPool = this.active.filter((a) => baitable(getProp(this.map, a.prop), a));
    const n = this.baitPool.length;
    this.baitCount = n < BAIT_MIN_OBJECTS ? 0 : Math.max(1, Math.min(MAX_BAIT, Math.round(n * BAIT_SHARE)));
    this.baitDue = new Array<number>(this.baitCount).fill(now);
  }

  /** Takes away bait that was shot, and puts new bait out somewhere else under a new name. */
  private tendBait(now: number): void {
    if (this.baits.some((b) => b.goneAt && now >= b.goneAt)) {
      for (const b of this.baits) if (b.goneAt && now >= b.goneAt) this.baitDue.push(now + 2000 + this.deps.rng() * 4000);
      this.baits = this.baits.filter((b) => !b.goneAt || now < b.goneAt);
    }
    while (this.baitDue.some((t) => now >= t)) {
      this.baitDue.splice(this.baitDue.findIndex((t) => now >= t), 1);
      const free = this.baitPool.filter((a) => !this.baits.some((b) => b.index === a.index));
      const a = free[Math.floor(this.deps.rng() * free.length)];
      if (!a) continue;
      // Named as a guest is, and facing as a player who keeps still.
      let id = 'g_';
      for (let i = 0; i < 16; i++) id += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[Math.floor(this.deps.rng() * 64)];
      this.baits.push({
        index: a.index, slot: Math.floor(this.deps.rng() * 64), goneAt: 0,
        snap: {
          id, p: [r3(a.pos[0]), r3(a.pos[1]), r3(a.pos[2])], yaw: r3(a.yaw), pitch: r3(-0.5 + this.deps.rng() * 0.6),
          prop: a.prop, role: 'prop', moving: false, grounded: true,
        },
      });
    }
  }

  /** A person shot an ordinary object. To them it is the same whether it was bait or not. */
  private stamped(m: Member, index: number, origin: Vec3, yaw: number, pitch: number, now: number): string | null {
    const bait = this.baits.find((b) => b.index === index);
    const odds = this.baitPool.length ? this.baitCount / this.baitPool.length : 0;
    let verdict = m.suspect.stamp(`${this.round}:${index}:${bait?.snap.id ?? ''}`,bait !== undefined, odds);
    if (!bait) return verdict;
    bait.goneAt ||= now + 800 + this.deps.rng() * 2200;
    const size = getProp(this.map, bait.snap.prop)?.size;
    const [x, y, z] = bait.snap.p;
    if (size) verdict ??= m.suspect.struck(origin, yaw, pitch, [x, y + size[1] / 2, z], Math.min(size[0], size[1], size[2]) / 2);
    return verdict;
  }

  /** `by` is null when a game mode put the prop out. */
  private caught(victim: Member, by: Member | null): void {
    this.emit({ e: 'caught', victim: victim.id, by: by?.id ?? null, pos: v3(victim.move.pos), prop: victim.prop?.id ?? null });
    this.dirty = true;
    if (by) {
      if (this.mode.catch?.(victim, by)) return;
      by.score += SCORE_CATCH;
      by.catches++;
      if (victim.brain) by.tally.bots++;
      else by.tally.people++;
      by.hp = Math.min(HUNTER_HP, by.hp + CATCH_HEAL);
    }
    victim.tally.hid = (this.deps.now() - this.huntingSince) / 1000 / this.rules.huntSeconds;
    victim.hp = 0;
    victim.alive = false;
    victim.prop = null;
    victim.locked = false;
    let others = 0;
    for (const p of this.members.values()) if (p.inRound && p.alive && p.role === 'prop') others++;
    // The last prop stays caught: the round is over, so there is nobody left to hunt.
    if (this.rules.caughtBecomeHunters && others > 0) {
      victim.role = 'hunter';
      victim.alive = true;
      victim.maxHp = victim.hp = HUNTER_HP;
      victim.decoys = victim.leaflets = 0;
      victim.autoTauntAt = 0;
      victim.megaphoneReadyAt = 0;
      victim.shootReadyAt = this.deps.now() + 1000;
      this.respawn(victim);
    }
    this.dirty = true;
    if (by) this.mode.caught?.(victim, by);
  }

  // ------------------------------------------------------------- snapshots

  /** While players hide, each knows only of their own decoys. */
  private decoysFor(m: Member): Decoy[] {
    return this.phase === 'hiding' ? this.decoys.filter((d) => this.decoyBy.get(d.id) === m.id) : this.decoys;
  }

  private sendSnaps(now: number): void {
    const hiding = this.phase === 'hiding';
    if (this.phase === 'hunting') this.tendBait(now);
    const all: { m: Member; snap: PlayerSnap }[] = [];
    // What a mode keeps standing is sent with the props: never while players hide, nor to anyone under leaflets.
    const extra = hiding ? [] : this.mode.targets?.() ?? [];
    for (const m of this.members.values()) {
      if (!m.inRound || !m.alive) continue;
      const yaw = m.locked && m.role === 'prop' ? m.lockedYaw : m.yaw;
      if (m.role === 'prop') m.history.push(now, m.move.pos, yaw, m.prop);
      const [vx, , vz] = m.move.vel;
      all.push({
        m,
        snap: {
          id: m.id, p: [r3(m.move.pos[0]), r3(m.move.pos[1]), r3(m.move.pos[2])], yaw: r3(yaw), pitch: r3(m.pitch),
          prop: m.role === 'prop' ? m.prop?.id ?? null : null, role: m.role,
          moving: m.move.grounded && Math.hypot(vx, vz) > 0.3, grounded: m.move.grounded,
        },
      });
    }
    // Props see every camera, or only the spectators' when they are hidden from each other. Spectators and players who are out are not shown one that is still next to its prop.
    // Hunters are sent none at all, not even once they are out: they could tell the others.
    // While players hide, the camera of a flying prop would show where it hides, so only spectators' cameras are sent.
    const cameras: CameraSnap[] = [], clear: CameraSnap[] = [], guests: CameraSnap[] = [];
    for (const w of [...this.watchers.values(), ...(hiding ? [] : this.members.values())]) {
      if (!w.cam) continue;
      const cam = { id: w.id, ...w.cam };
      cameras.push(cam);
      if (!('move' in w)) guests.push(cam);
      if (!('move' in w) || dist(w.cam.p, w.move.pos) > CAMERA_CLEAR) clear.push(cam);
    }
    for (const m of this.members.values()) {
      if (!m.link || m.link.congested()) continue;
      // While props hide, each of them is sent nobody but themself, and everyone else only the hunters.
      // This covers late joiners too. A changed page can show no more than it is sent.
      // Under leaflets nothing is sent either, so that clearing them away in the page shows no one.
      const blind = hiding ? !(m.inRound && m.role === 'prop')
        : m.inRound && m.alive && m.role === 'hunter' && (now < m.blindedUntil - LEAFLET_CLEAR_MS || this.folded(m, now));
      const players: PlayerSnap[] = [];
      // The receiver is in the list too: the client reads its own facing and role from it.
      for (const e of all) if (e.m === m || (blind ? e.m.role === 'hunter' : !hiding)) players.push(e.snap);
      if (!blind && !hiding) for (const t of extra) players.push(t.snap);
      // Bait goes to hunters who are still in, and only while they are sent the props. One who is out is shown names.
      if (!blind && !m.brain && m.inRound && m.alive && m.role === 'hunter') {
        for (const b of this.baits) players.splice(b.slot % (players.length + 1), 0, b.snap);
      }
      const events: GameEvent[] = [];
      for (const q of this.events) {
        if (PROP_EVENTS.has(q.ev.e) && this.folded(m, now)) continue;
        if (!q.only || q.only.includes(m.id)) events.push(q.ev);
      }
      const self: SelfSnap | null = m.inRound && m.alive ? {
        move: m.move, ack: m.ack, hp: m.hp, maxHp: m.maxHp, prop: m.prop?.id ?? null, locked: m.locked,
        lockedYaw: m.lockedYaw, flying: m.flying, decoys: m.decoys, leaflets: m.leaflets, tauntReadyAt: m.tauntReadyAt,
        megaphoneReadyAt: m.megaphoneReadyAt, shootReadyAt: m.shootReadyAt, autoTauntAt: m.autoTauntAt,
        blindedUntil: m.blindedUntil, foldedUntil: m.foldedUntil,
      } : null;
      const mode = this.mode.view ? this.mode.view(m) : null;
      const modeText = JSON.stringify(mode);
      const tell = this.modeSent.get(m.id) !== modeText;
      if (tell) this.modeSent.set(m.id, modeText);
      const seen = m.inRound && m.alive ? (this.settings.hideProps ? guests : cameras) : clear;
      m.link.send({
        t: 'snap', now, self, players, decoys: blind ? [] : this.decoysFor(m), events,
        cameras: blind || m.role === 'hunter' ? [] : seen, ...(tell && { mode }),
      });
    }
    if (this.watchers.size) {
      // Spectators are shown no props until the hunt, so they cannot tell a hunter where anyone hid. After that
      // their page draws a name over each one, so they do know which objects are players.
      const mode = this.mode.view?.(null);
      const text = JSON.stringify({
        ...(mode && { mode }),
        t: 'snap', now, self: null, players: [...all.filter((e) => !hiding || e.m.role === 'hunter').map((e) => e.snap), ...extra.map((t) => t.snap)],
        decoys: hiding ? [] : this.decoys, events: this.events.filter((q) => !q.only).map((q) => q.ev), cameras: clear,
      } satisfies ServerMsg);
      for (const w of this.watchers.values()) if (w.link && !w.link.congested()) w.link.raw(text);
    }
    this.events = [];
  }
}
