/**
 * What a game mode is to the server. CONTRACT FILE.
 *
 * A room plays one mode per round. At the start of each round it calls
 * `ModeDef.create`, and from then on calls the hooks of what that returned, so
 * a mode keeps its state for the round in the closure of `create`. Every hook
 * is optional: a mode with none plays exactly as Classic.
 *
 * A mode sees the room only through `ModeRoom` and the players through
 * `ModePlayer`. Need something that is not here? Add an optional hook or a
 * method, call it from room.ts, and say so in docs/ARCHITECTURE.md.
 */
import type { RoundTally } from '../../../shared/levels.ts';
import type { ModeData, ModeId, ModeView } from '../../../shared/modes/index.ts';
import type { CollisionWorld } from '../../../shared/physics/index.ts';
import type { ClientMsg, GameEvent, PlayerSnap, RoundResult } from '../../../shared/protocol.ts';
import type { ActiveProp, Decoy, InputCmd, LoadedMap, MoveState, Phase, PropDef, Role, RolePreference, RoomSettings, Spawn, Vec3 } from '../../../shared/types.ts';
import type { BotView, NavGrid } from '../../contracts.ts';

/** A player as a mode may read and change them. It is the room's own record, so a change counts at once. */
export interface ModePlayer {
  readonly id: string;
  readonly name: string;
  /** Null for a person; bots have one. */
  readonly brain: object | null;
  /** Null while a person is disconnected. Always null for a bot. */
  readonly link: object | null;
  readonly prefers: RolePreference;
  /** Use `ModeRoom.setRole` during a round, which also gives them the body and kit of the new side. */
  role: Role;
  /** False once they are out for the round. */
  alive: boolean;
  /** They were dealt into this round. Late joiners are not, and wait for the next. */
  readonly inRound: boolean;
  score: number;
  catches: number;
  hp: number;
  maxHp: number;
  /** Where they stand, at their feet. */
  readonly move: MoveState;
  readonly yaw: number;
  readonly pitch: number;
  /** A prop holds its angle, and the angle it holds. */
  readonly locked: boolean;
  readonly lockedYaw: number;
  /** A prop that has pinned its disguise and is flying a camera about. */
  readonly flying: boolean;
  /** A prop's disguise; null for a hunter or a prop that has none yet. */
  prop: PropDef | null;
  decoys: number;
  leaflets: number;
  /** Server times in ms. */
  tauntReadyAt: number;
  megaphoneReadyAt: number;
  shootReadyAt: number;
  /** When a prop is next made to taunt during the hunt; 0 for never. */
  autoTauntAt: number;
  blindedUntil: number;
  /** Blindfolded in the middle of the hunt until then. Set it with `ModeRoom.fold`. */
  readonly foldedUntil: number;
  /** What they did this round, for experience. */
  tally: RoundTally;
}

/** A round's result as a mode gives it. */
export interface Verdict extends RoundResult {
  /** The mode has given the points for surviving itself, so the usual SCORE_SURVIVE is left out. */
  scored?: boolean;
  /** Who was never found, when that is not simply every prop still in. */
  survivors?: string[];
}

/** The room, as far as a mode may use it. */
export interface ModeRoom {
  readonly code: string;
  /** Server time in ms. */
  now(): number;
  /** The room's own random numbers, 0 to 1. Use these, so tests can repeat a round. */
  rng(): number;
  readonly phase: Phase;
  /** Server time in ms at which the phase ends. */
  readonly phaseEndsAt: number;
  readonly round: number;
  /** The settings this round is played by, with what the mode fixes (shared/modes `fixed`). */
  readonly rules: RoomSettings;
  /** Server time in ms at which the hunt began; 0 before it. */
  readonly huntingSince: number;
  /** All four are null or empty until the round's map is loaded, which is before `roundStart`. */
  readonly map: LoadedMap | null;
  readonly world: CollisionWorld | null;
  /** Null when no bot plays, unless the mode's `needsNav` asks for it. */
  readonly nav: NavGrid | null;
  readonly props: readonly ActiveProp[];
  /** The decoys that stand now. */
  readonly decoys: readonly Decoy[];

  /** Everyone with a place in the room, whether dealt into the round or not. */
  players(): ModePlayer[];
  /** Those in the round and not out, of one side or of both. */
  live(role?: 'prop' | 'hunter'): ModePlayer[];
  player(id: string): ModePlayer | undefined;

  /** Ends the phase at another time, and tells everyone. */
  setClock(endsAt: number): void;
  /** Sends an event of this mode with the next snapshot: to everyone, or to the ids in `only`. */
  emit(kind: string, data?: ModeData, only?: string[]): void;
  /** Sends one of the game's usual events with the next snapshot, such as `caught` for something only the mode can catch. */
  event(ev: GameEvent, only?: string[]): void;
  /** Lets bots hear something at a place, as they hear taunts and shots. */
  noise(pos: Vec3): void;
  /** A line from the Ministry in everyone's chat. */
  say(text: string): void;
  /**
   * Moves a player to the other side in the middle of a round: full health, the kit of the new side, no
   * disguise. By default they start again at one of that side's spawns; `stay` leaves them where they stand.
   */
  setRole(p: ModePlayer, role: 'prop' | 'hunter', stay?: boolean): void;
  /**
   * Blindfolds a hunter in the middle of the hunt for `ms`. They stand still, and are sent no props and none of
   * the props' sounds, until it is over. `ModeHud.blindfold` in the page says why.
   */
  fold(hunter: ModePlayer, ms: number): void;
  /** Puts a player at one of their side's spawns, or at `spawn`. */
  respawn(p: ModePlayer, spawn?: Spawn): void;
  /** Brings a prop that is flying its camera back into its body. */
  land(p: ModePlayer): void;
  /**
   * Makes a player taunt now, as a megaphone does, from where `tauntFrom` says. Not `forced` is a taunt of their own accord.
   * `id` is the taunt; one at random when absent.
   */
  taunt(p: ModePlayer, forced?: boolean, id?: number): void;
  /** Bots no longer know which object this prop is, as when a person has lost sight of it. */
  loseTrack(p: ModePlayer): void;
  /**
   * A prop is out by the rules of the mode, and nobody is given points for it. It joins the hunters if the
   * settings say so. `catch` and `caught` are not called.
   */
  putOut(p: ModePlayer): void;
  /** Ends the round now. Usually `winCheck` is the better place. */
  endRound(result: Verdict): void;
  /** Call after changing what the lobby and scoreboard show (score, catches, role, alive), so everyone is sent it. */
  changed(): void;
}

/** What `winCheck` is told. */
export interface RoundCount {
  /** Players still in, by side. */
  props: number;
  hunters: number;
  /** The hunt's time is up. */
  timeUp: boolean;
  /** A prop, or a hunter, who was still in left the room since the last check. */
  propsLeft: boolean;
  huntersLeft: boolean;
}

/**
 * Something besides the players that a stamp can strike: a disguise left standing, say. It is sent, as a hiding
 * player is, to everyone who is sent the props during the hunt, so its `snap.id` must give nothing away.
 */
export interface ModeTarget {
  snap: PlayerSnap;
  /** Its shape; null for the shape of a person. */
  prop: PropDef | null;
  /** The player it belongs to, whose bot must not go after it. */
  owner?: string;
}

export type BotOut = { cmd: InputCmd; actions: ClientMsg[] };

/** One round of a mode. Hooks are called in roughly this order. */
export interface GameMode {
  /**
   * Chooses the sides. `order` is everyone, with those whose turn to hunt is most due first, and
   * `hunters` how many the settings ask for. Set each `role` to 'hunter' or 'prop'; the room does the rest.
   * Absent: the first `hunters` of `order` hunt.
   */
  roles?(order: ModePlayer[], hunters: number): void;
  /** Seconds to hide, in place of the setting. 0 goes straight to the hunt. */
  hideSeconds?(): number;
  /** Seconds to hunt, in place of the setting. */
  huntSeconds?(): number;
  /** Hiding begins: everyone is at their spawn. */
  roundStart?(): void;
  /** The blindfolds come off. */
  huntStart?(): void;
  /** Every server tick while props hide and while they are hunted, after everyone has moved. `dt` in seconds. */
  tick?(dt: number): void;
  /** A hunter pulls the trigger. False: nothing is fired, and the stamp is not spent. */
  mayShoot?(hunter: ModePlayer): boolean;
  /** A prop wants to leave its body and fly its camera. False: it stays. */
  mayFly?(p: ModePlayer): boolean;
  /** Where a player's taunt is heard from, when that is not where they stand. */
  tauntFrom?(p: ModePlayer): Vec3 | void;
  /** What a stamp can strike besides the players. Asked for often, so keep the list and return it. */
  targets?(): readonly ModeTarget[];
  /**
   * A hunter's stamp struck one of `targets`, named by its `snap.id`. False: the stamp is not fired at all, as if
   * the trigger was never pulled. Otherwise the mode has dealt with it: points, events, and taking the target away.
   */
  struck?(hunter: ModePlayer, id: string): boolean;
  /** A hunter used the megaphone, after the props near them were made to taunt. */
  megaphone?(hunter: ModePlayer): void;
  /** A hunter's stamp struck a hiding player. True: the mode dealt with it, so no health is lost and nobody is caught. */
  hit?(hunter: ModePlayer, victim: ModePlayer): boolean;
  /**
   * A prop is out of health. True: the mode dealt with it all, so nothing of the usual catch
   * happens: no points, no joining the hunters, not out. The `caught` event is sent either way.
   */
  catch?(victim: ModePlayer, by: ModePlayer): boolean;
  /** After the usual catch: points given, and the victim is a hunter now or out. */
  caught?(victim: ModePlayer, by: ModePlayer): void;
  /** A hunter stamped away the last of their health. True: the mode dealt with it, so they are not out. */
  hunterDown?(hunter: ModePlayer): boolean;
  /** A prop taunts of their own accord during the hunt. True: the mode gives the points, so the usual ones are left out. */
  taunted?(p: ModePlayer): boolean;
  /**
   * Is the round over? A result ends it, null plays on. Absent, or returning undefined, leaves it to the
   * usual check: no props left, no hunters left, or time up.
   */
  winCheck?(count: RoundCount): Verdict | null | undefined;
  /**
   * The round has ended with `result`, however it was decided: the last chance to give points, and to
   * change the result that players are shown by returning another. Not called when the host ends a round.
   */
  roundEnd?(result: Verdict): Verdict | void;
  /**
   * The mode's state for one player's HUD, or for a spectator when `viewer` is null. Asked for with every
   * snapshot and sent when it differs from the last, so it must be cheap and must not change needlessly.
   * It must hold nothing that this viewer may not know.
   */
  view?(viewer: ModePlayer | null): ModeView | null;
  /** Stamps do nothing to this player just now (see `hit`), so bots that hunt take no notice of them. */
  spared?(p: ModePlayer): boolean;
  /**
   * Where a bot prop has business (`BotView.errand`): it sneaks there, stays while it is unwatched, and hides in
   * between. Null: nowhere just now. Asked before the bot thinks.
   */
  errand?(p: ModePlayer): Vec3 | null;
  /** A `mode` message from a player in the round, while props hide or are hunted. Bots may send them too. */
  act?(p: ModePlayer, msg: Extract<ClientMsg, { t: 'mode' }>): void;
  /**
   * A bot is about to act. `view` is what it knows, with `view.mode` and `view.modeView` as a person in its place
   * is shown them, and `out` what it would do in Classic. Return other moves and actions to have it play the mode.
   */
  bot?(p: ModePlayer, view: BotView, out: BotOut): BotOut | void;
}

export interface ModeDef {
  id: ModeId;
  /** Has the room work out where one can walk, as it does for bots, even when none plays. */
  needsNav?: true;
  /** Called at the start of every round of this mode, before sides are chosen. */
  create(room: ModeRoom): GameMode;
}
