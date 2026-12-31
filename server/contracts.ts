/** Interfaces between server modules. CONTRACT FILE. */
import type { WebSocket } from 'ws';
import type { CollisionWorld } from '../shared/physics/index.ts';
import type {
  ActiveProp, Ban, BanRecord, Decoy, Identity, InputCmd, LoadedMap, MapSummary, MoveState, Phase, PropChoices, Role, RoomSummary,
  ServerSettings,
} from '../shared/types.ts';
import type { ModeId, ModeView } from '../shared/modes/index.ts';
import type { ClientMsg } from '../shared/protocol.ts';
import type { CustomSounds, SoundId } from '../shared/sounds.ts';

export interface Logger {
  info(msg: string, extra?: Record<string, unknown>): void;
  warn(msg: string, extra?: Record<string, unknown>): void;
  error(msg: string, extra?: Record<string, unknown>): void;
}

// server/maps/store.ts: export function createMapStore(opts: { dir: string; log: Logger }): Promise<MapStore>
export interface MapStore {
  /** Built-in maps first, then imports, newest first. */
  list(): MapSummary[];
  has(id: string): boolean;
  /** Built-in or imported. Parsed imports are cached with a bounded cache. */
  get(id: string): Promise<LoadedMap | null>;
  /** Validates and saves. Throws MapImportError with a message fit for players. */
  importGlb(bytes: Uint8Array, name: string, ownerId: string): Promise<{ summary: MapSummary; warnings: string[] }>;
  /** Absolute path of an imported map's GLB, or null. Never trusts `id` as a path. */
  glbPath(id: string): string | null;
  /** The uploader's prop choices for an imported map; null when there are none. */
  propChoices(id: string): PropChoices | null;
  /**
   * Reads the map again with these choices and saves them if it still works.
   * Resolves to null unless `ownerId` uploaded it. Throws MapImportError.
   * Rounds already running keep the props they began with.
   */
  setPropChoices(id: string, choices: PropChoices, ownerId: string): Promise<{ summary: MapSummary; warnings: string[] } | null>;
  /** Only the uploader may delete. */
  remove(id: string, ownerId: string): Promise<boolean>;
}

// server/levels/book.ts: export function openLevelBook(opts: { file; log; now? }): Promise<LevelBook>
/** Experience and chosen hunters by identity id. Unknown ids are at level 1. */
export interface LevelBook {
  /** `hunter` is always one their level allows. */
  get(id: string): { xp: number; hunter: string };
  /** Returns what was given. `alone`: no other person played, so the day's limit applies. */
  award(id: string, xp: number, alone: boolean): number;
  takeBack(id: string, xp: number): void;
  /** False when their level does not allow it. */
  choose(id: string, hunter: string): boolean;
  /** Someone connected or went. Guests are not saved, and are forgotten a few minutes after they go. */
  present(id: string, here: boolean): void;
  /** Resolves when every change is on disk; false when that failed. */
  flush(): Promise<boolean>;
}

// server/sounds/store.ts: export function createSoundStore(opts: { dir: string; log: Logger }): Promise<SoundStore>
/** The admin's own sounds. A sound that is not in it plays its default. */
export interface SoundStore {
  list(): CustomSounds;
  /** Absolute path of a file named in `list()`, or null. Never trusts `file` as a path. */
  filePath(file: string): string | null;
  /** Checks and saves, in place of any earlier one. Throws SoundError with a message fit for the admin. */
  save(id: SoundId, bytes: Uint8Array, name: string): Promise<void>;
  /** Names a replaced taunt, or gives it back its usual name when `label` is empty. Throws SoundError like `save`. */
  label(id: SoundId, label: string): Promise<void>;
  /** Back to the default, with its usual name. */
  reset(id: SoundId): Promise<void>;
}

// server/admin/settings.ts: export function openSettings(opts: { file; log; discord }): Promise<SettingsBook>
export interface SettingsBook {
  get(): ServerSettings;
  /** The one answer to whether guests may play: the admin's choice, but always yes without Discord sign-in. */
  guestsAllowed(): boolean;
  /** Saves, then applies. False when it could not be saved; then nothing changed. */
  change(next: ServerSettings): Promise<boolean>;
}

/** What the hub does when the admin changes a ban. */
export interface BanWatcher {
  lifted(room: string, playerId: string): void;
  /** Somebody is now banned from the whole server: remove whoever `onServer` says it covers. */
  extended(): void;
}

// server/admin/bans.ts: export function createBanBook(opts: { file; log; admins; now? }): Promise<BanBook>
export interface BanBook {
  watch(watcher: BanWatcher): void;
  // ---- what rooms report
  add(room: string, ban: Ban, device: string | null): void;
  hostLifted(room: string, playerId: string): void;
  roomClosed(room: string): void;
  /** Is this person, or the browser they use, banned from the whole server? */
  onServer(playerId: string, device: string | null): boolean;
  // ---- the admin's side. `id` is a BanRecord's
  /** Current and past, newest first. */
  list(): BanRecord[];
  /** Ends any ban, one for cheating included. */
  lift(id: string): 'ok' | 'missing' | 'done';
  /** Makes a ban, current or past, cover the whole server until it is lifted. */
  extend(id: string): 'ok' | 'missing' | 'done' | 'admin';
  /** Deletes a past ban. */
  forget(id: string): 'ok' | 'missing' | 'current';
  /** Resolves when every change is on disk; false when that failed. */
  flush(): Promise<boolean>;
}

// server/game/hub.ts: export function createHub(opts: { maps: MapStore; log: Logger; bans?: BanBook; levels?: LevelBook; guestsAllowed?: () => boolean }): Hub
export interface Hub {
  /** Takes over an authenticated socket. `device` marks the browser, whoever is signed in on it. */
  attach(ws: WebSocket, identity: Identity, device?: string | null): void;
  /** Does this person have a place in a room, connected or not? */
  inRoom(id: string): boolean;
  publicRooms(): RoomSummary[];
  stats(): { rooms: number; players: number };
  close(): void;
}

// server/game/bots.ts: export function createBot(seed: number): BotBrain
//                      export function buildNav(world, map): NavGrid (built once per round, shared by its bots)
//                      export function buildNavSliced(world, map, stale): Promise<NavGrid | null> (the same without holding up other rooms)
export interface NavGrid {
  /** Walkable waypoints from `from` to `to`, or null when unreachable. */
  path(from: readonly number[], to: readonly number[]): [number, number, number][] | null;
  randomPoint(rng: () => number): [number, number, number];
}

/** What a bot may know. It must not contain anything a human in its place could not see. */
export interface BotView {
  now: number;
  phase: Phase;
  phaseEndsAt: number;
  selfId: string;
  role: Role;
  move: MoveState;
  hp: number;
  prop: string | null;
  locked: boolean;
  decoysLeft: number;
  leafletsLeft: number;
  tauntReadyAt: number;
  megaphoneReadyAt: number;
  shootReadyAt: number;
  blindedUntil: number;
  /** Other players. A disguised prop appears only as an object, with no hint that it is a player. */
  people: { id: string; role: Role; pos: [number, number, number]; yaw: number }[];
  /** Everything that looks like a prop: real props, decoys and disguised players mixed together. */
  objects: { key: string; prop: string; pos: [number, number, number]; yaw: number; moving: boolean }[];
  /** Taunts heard since the last update. */
  sounds: { pos: [number, number, number]; at: number }[];
  /** The real props a prop player may copy. */
  props: readonly ActiveProp[];
  decoys: readonly Decoy[];
  /**
   * For props, in modes that send them about: a place they can see and have business at. They sneak there and stay
   * beside it until it changes, hiding in between. Null while there is none; absent in modes without errands.
   */
  errand?: readonly [number, number, number] | null;
  /** The game mode, and what it shows a person in this bot's place (`snap.mode`). */
  mode: ModeId;
  modeView: ModeView | null;
}

export interface BotBrain {
  /** Called every 1/60 s step. Return the movement plus any actions to take now. */
  think(view: BotView, world: CollisionWorld, nav: NavGrid, map: LoadedMap): { cmd: InputCmd; actions: ClientMsg[] };
}
