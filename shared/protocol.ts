/**
 * WebSocket messages (JSON text frames on /ws). CONTRACT FILE.
 *
 * The connection is authenticated by the session cookie set by /api/guest or
 * the Discord callback. The server owns all state: clients send intent only.
 */
import type { Progress } from './levels.ts';
import type {
  Decoy, InputCmd, MoveState, Phase, PropChoices, Role, RolePreference, RoomSettings, RoomState, Vec3,
} from './types.ts';

export const PROTOCOL_VERSION = 5;

/** What must block a hunter's view: the blindfold while props hide, and a prop's leaflets. */
export type Cover = 'blindfold' | 'leaflets';

// -------------------------------------------------------- client -> server

export type ClientMsg =
  | { t: 'hello'; v: number }
  | { t: 'ping'; at: number }
  | { t: 'create'; settings: Partial<RoomSettings> }
  | { t: 'join'; code: string }
  /** Join any open public room, or create one. */
  | { t: 'quick' }
  | { t: 'leave' }
  | { t: 'settings'; settings: Partial<RoomSettings> } // host, lobby only
  | { t: 'ready'; ready: boolean } // lobby
  | { t: 'prefer'; role: RolePreference } // lobby
  /** Wear this hunter model. In or out of a room; during a match it is put on for the next round. */
  | { t: 'hunter'; id: string }
  | { t: 'start' } // host, lobby only
  | { t: 'kick'; id: string } // host
  | { t: 'chat'; text: string }
  /** Map for round `round` is loaded and visible. */
  | { t: 'loaded'; round: number }
  | { t: 'input'; cmds: InputCmd[] }
  // Prop actions
  | { t: 'disguise'; propIndex: number }
  /** Locks the disguise's facing (and lets the camera orbit freely). */
  | { t: 'lock'; locked: boolean }
  | { t: 'taunt'; id: number }
  | { t: 'decoy' }
  | { t: 'leaflets' }
  // Hunter actions
  /** `at` is the server time (ms) the shooter was viewing, for lag compensation. */
  | { t: 'shoot'; yaw: number; pitch: number; at: number }
  | { t: 'megaphone' }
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
  | { e: 'megaphone'; by: string; pos: Vec3 };

export type ErrorCode =
  | 'bad_request' | 'not_signed_in' | 'no_room' | 'room_full' | 'not_host'
  | 'wrong_phase' | 'need_players' | 'bad_map' | 'rate_limited' | 'kicked' | 'banned' | 'replaced' | 'version' | 'locked';

export type ServerMsg =
  | { t: 'welcome'; id: string; now: number }
  | { t: 'pong'; at: number; now: number }
  /** The receiver's own experience and hunter: after welcome, after a choice, and with `gain` after a round. */
  | { t: 'progress'; progress: Progress }
  /** Full room state: on join and whenever anything in it changes. */
  | { t: 'room'; room: RoomState }
  | { t: 'left'; reason: 'left' | 'kicked' | 'banned' | 'cheating' | 'closed' }
  /** Someone was caught cheating and is about to be removed. Sent to everyone in the room, them included. */
  | { t: 'cheater'; id: string; name: string }
  /**
   * Begin loading. Collision uses activeProps(map, layoutSeed). An imported map
   * must be read with exactly these `propChoices`, because its uploader may
   * change them at any time.
   */
  | { t: 'round'; round: number; mapId: string; layoutSeed: number; role: Role; propChoices?: PropChoices }
  | { t: 'phase'; phase: Phase; endsAt: number }
  /** 20 per second during hiding/hunting/roundEnd. Hunters are not sent props while they are blindfolded or under leaflets. */
  | { t: 'snap'; now: number; self: SelfSnap | null; players: PlayerSnap[]; decoys: Decoy[]; events: GameEvent[] }
  | { t: 'roundEnd'; winner: 'props' | 'hunters'; survivors: string[]; reason: 'time' | 'allCaught' | 'huntersOut' | 'left' }
  | { t: 'chat'; from: string | null; name: string; text: string }
  | { t: 'error'; code: ErrorCode; message: string };
