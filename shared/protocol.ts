/**
 * WebSocket messages (JSON text frames on /ws). CONTRACT FILE.
 *
 * The connection is authenticated by the session cookie set by /api/guest or
 * the Discord callback. The server owns all state: clients send intent only.
 */
import type { Progress } from './levels.ts';
import type { ModeData, ModeId, ModeView } from './modes/index.ts';
import type {
  Ban, Decoy, InputCmd, MoveState, Phase, PropChoices, Role, RolePreference, RoomSettings, RoomState, Vec3,
} from './types.ts';

export const PROTOCOL_VERSION = 7;

/** What must block a hunter's view: the blindfold while props hide, and a prop's leaflets. */
export type Cover = 'blindfold' | 'leaflets';

// -------------------------------------------------------- client -> server

export type ClientMsg =
  | { t: 'hello'; v: number }
  | { t: 'ping'; at: number }
  | { t: 'create'; settings: Partial<RoomSettings> }
  | { t: 'join'; code: string }
  /** Come in as a spectator. Needs a Discord sign-in, and a room whose host allows it. */
  | { t: 'watch'; code: string }
  /** Where the camera of a spectator or a flying prop is, for props and spectators to see. */
  | { t: 'camera'; pos: Vec3; yaw: number; pitch: number }
  /** Join any open public room, or create one. */
  | { t: 'quick' }
  | { t: 'leave' }
  /** From the host. During a match the rules change from the next round on; `locked`, `maxPlayers`, `allowSpectators`, `hideProps` and `propNames` count at once. */
  | { t: 'settings'; settings: Partial<RoomSettings> }
  | { t: 'ready'; ready: boolean } // lobby
  | { t: 'prefer'; role: RolePreference } // lobby
  /** Wear this hunter model. In or out of a room; during a match it is put on for the next round. */
  | { t: 'hunter'; id: string }
  | { t: 'start' } // host, lobby only
  // Host only, at any time. The server checks each one against the host of that moment.
  /** Sends a player away; they may come back after KICK_MS. */
  | { t: 'kick'; id: string }
  /** Sends a player away for as long as the room exists. */
  | { t: 'ban'; id: string }
  /** Lifts a ban the host made. One for cheating stays. */
  | { t: 'unban'; id: string }
  /** Stops everyone from hearing a player's voice. */
  | { t: 'mute'; id: string; muted: boolean }
  | { t: 'makeHost'; id: string }
  /**
   * end: on to the next round, with no winner. restart: the same round again, its points taken back.
   * lobby: stop the match. `round` is the round the host was looking at, so a late press cannot hit the next one.
   */
  | { t: 'matchControl'; what: 'end' | 'restart' | 'lobby'; round: number }
  | { t: 'chat'; text: string }
  /** Map for round `round` is loaded and visible. */
  | { t: 'loaded'; round: number }
  | { t: 'input'; cmds: InputCmd[] }
  // Prop actions
  /** `propIndex` is an object in the map: one within reach, or of the same kind as a disguised player or decoy within reach. */
  | { t: 'disguise'; propIndex: number }
  /** Locks the disguise's facing (and lets the camera orbit freely). */
  | { t: 'lock'; locked: boolean }
  /** Pins the disguise where it is and flies a camera instead, or comes back. Letting go of `lock` comes back too. */
  | { t: 'fly'; on: boolean }
  | { t: 'taunt'; id: number }
  | { t: 'decoy' }
  | { t: 'leaflets' }
  // Hunter actions
  /** `at` is the server time (ms) the shooter was viewing, for lag compensation. */
  | { t: 'shoot'; yaw: number; pitch: number; at: number }
  | { t: 'megaphone' }
  /** Something only the room's game mode understands. Ignored by a mode that does not know the `kind`. */
  | { t: 'mode'; kind: string; n?: number; id?: string; pos?: Vec3 }
  /** This page found one of its own covers hidden. It speaks only for the player who sends it. */
  | { t: 'tampered'; what: Cover };

// -------------------------------------------------------- server -> client

/** One player as everyone sees them. */
export interface PlayerSnap {
  id: string;
  p: Vec3;
  /** Facing. For a locked prop this stays at the locked angle. */
  yaw: number;
  pitch: number;
  /** Prop id, or null when shown as a person. */
  prop: string | null;
  role: Role;
  /** Moving on the ground, for footsteps and animation. */
  moving: boolean;
  grounded: boolean;
}

/** The camera of a spectator, or of a prop that is flying. Hunters are never sent any, and props no flying props' with `hideProps` on. */
export interface CameraSnap {
  id: string;
  p: Vec3;
  yaw: number;
  pitch: number;
}

/** Private details of the receiving player. */
export interface SelfSnap {
  move: MoveState;
  /** Last input sequence applied; the client replays anything newer. */
  ack: number;
  hp: number;
  maxHp: number;
  prop: string | null;
  locked: boolean;
  lockedYaw: number;
  /** The disguise is pinned, and the player flies a camera. */
  flying: boolean;
  decoys: number;
  leaflets: number;
  /** Server times (ms) at which each action is available again. */
  tauntReadyAt: number;
  megaphoneReadyAt: number;
  shootReadyAt: number;
  /** Props are made to taunt automatically at this time; 0 = never. */
  autoTauntAt: number;
  /** Hunter's view is covered by leaflets until this time. */
  blindedUntil: number;
  /** A hunter is blindfolded and frozen until this time, in the middle of the hunt; 0 when they were not. */
  foldedUntil: number;
}

export type GameEvent =
  | { e: 'shot'; by: string; from: Vec3; to: Vec3; hit: 'player' | 'prop' | 'decoy' | 'world' | 'none' }
  /** Sent to the shooter and the victim only. */
  | { e: 'damage'; victim: string; amount: number }
  | { e: 'caught'; victim: string; by: string | null; pos: Vec3; prop: string | null }
  | { e: 'hunterDown'; victim: string; pos: Vec3 }
  | { e: 'taunt'; by: string; id: number; pos: Vec3; forced: boolean }
  | { e: 'disguise'; by: string; pos: Vec3 }
  | { e: 'decoyBroken'; id: number; pos: Vec3 }
  | { e: 'leaflets'; by: string; pos: Vec3 }
  | { e: 'megaphone'; by: string; pos: Vec3 }
  /** From the game mode, for its own file in client/modes to word and sound. */
  | ({ e: 'mode'; mode: ModeId; kind: string } & ModeData);

/** How a round ended. The first four are the usual endings; `mode` is one the game mode decided, worded in `text`. */
export type RoundReason = 'time' | 'allCaught' | 'huntersOut' | 'left' | 'mode';

export interface RoundResult {
  /** The side that won. `nobody` when the mode has no sides, or neither won. */
  winner: 'props' | 'hunters' | 'nobody';
  reason: RoundReason;
  /** Set by modes where players win, not sides: exactly these ids won, whatever their side. */
  winners?: string[];
  /** In place of "Props win" or "Hunters win". */
  headline?: string;
  /** In place of the usual sentence for `reason`. */
  text?: string;
}

export type ErrorCode =
  | 'bad_request' | 'not_signed_in' | 'no_room' | 'room_full' | 'locked' | 'not_host'
  | 'wrong_phase' | 'need_players' | 'bad_map' | 'rate_limited' | 'kicked' | 'banned' | 'replaced' | 'version'
  | 'discord_only' | 'no_spectators' | 'hunter_locked';

export type ServerMsg =
  | { t: 'welcome'; id: string; now: number }
  | { t: 'pong'; at: number; now: number }
  /** The receiver's own experience and hunter: after welcome, after a choice, and with `gain` after a round. */
  | { t: 'progress'; progress: Progress }
  /** Full room state: on join and whenever anything in it changes. */
  | { t: 'room'; room: RoomState }
  /** The room's ban list. Sent to the host only: when they become host and when it changes. */
  | { t: 'bans'; bans: Ban[] }
  /** server: the admin banned them from every room. */
  | { t: 'left'; reason: 'left' | 'kicked' | 'banned' | 'cheating' | 'server' | 'closed' | 'spectators_off' }
  /** Someone was caught cheating and is about to be removed. Sent to everyone in the room, them included. */
  | { t: 'cheater'; id: string; name: string }
  /**
   * Begin loading. Collision uses activeProps(map, layoutSeed). An imported map
   * must be read with exactly these `propChoices`, because its uploader may
   * change them at any time.
   */
  | { t: 'round'; round: number; mapId: string; mode: ModeId; layoutSeed: number; role: Role; propChoices?: PropChoices }
  | { t: 'phase'; phase: Phase; endsAt: number }
  /**
   * 20 per second during hiding/hunting/roundEnd. During hiding, props are sent only themselves and their own decoys,
   * and nobody else is sent any prop. Hunters are not sent props under leaflets either.
   * `mode` is the game mode's state for the receiver. It is only there when it changed; null means the mode has nothing to show.
   */
  | { t: 'snap'; now: number; self: SelfSnap | null; players: PlayerSnap[]; decoys: Decoy[]; events: GameEvent[]; cameras: CameraSnap[]; mode?: ModeView | null }
  | ({ t: 'roundEnd'; survivors: string[] } & RoundResult)
  /** `aside`: between spectators, and sent to nobody else. */
  | { t: 'chat'; from: string | null; name: string; text: string; aside?: true }
  | { t: 'error'; code: ErrorCode; message: string };
