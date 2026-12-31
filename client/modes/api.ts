/**
 * What a game mode is to the page. CONTRACT FILE.
 *
 * The page plays every mode with the same controls and the same HUD. A mode's
 * file here says what that HUD shows differently, words the mode's own events,
 * and may draw one panel of its own over the game. Everything is optional: a
 * mode with nothing here looks exactly as Classic.
 */
import type { ModeData, ModeId, ModeView } from '../../shared/modes/index.ts';
import type { ClientMsg } from '../../shared/protocol.ts';
import type { RoomState, Vec3 } from '../../shared/types.ts';
import type { Hud, RenderEgg, Sfx } from '../contracts.ts';
import type { Spot } from '../game/markers.ts';

/** What a mode shows in the usual HUD in place of the usual. Anything left out stays as it is. */
export interface ModeHud {
  /** The word above the clock, in place of "Hiding" or "Hunting". */
  phase?: string;
  /** What the clock shows, in seconds, when it is not simply the time left in the phase. */
  secondsLeft?: number;
  /** One line under the clock. */
  note?: string;
  /** Draws the line as a warning. */
  alert?: boolean;
  /** The count on each side of the clock: usually props left, and hunters. */
  left?: { n: number | string; word: string };
  right?: { n: number | string; word: string };
  /** The player's own card: what they are, and what to do. */
  title?: string;
  /** What the blindfold says in place of the usual, when it is on in the middle of the hunt. */
  blindfold?: string;
  detail?: string;
  /** The mode's own tune: `ready` prepares it, `on` plays it in place of the music. Absent is `off`. */
  tune?: 'ready' | 'on' | 'off';
}

/** What `hud` may read besides the usual HUD. */
export interface HudCtx {
  selfId: string;
  room: RoomState | null;
  /** Server time in ms, and when the phase ends by it. */
  now: number;
  phaseEndsAt: number;
}

/** A place in the world that the mode points out to this player. */
export interface Mark {
  /** Stays the same for as long as it is the same mark. */
  id: string;
  /** Tells kinds apart, for the mode's own panel. */
  kind: string;
  at: Vec3;
  /** How far along something is there, 0 to 1. */
  share?: number;
}
/** The same with where to draw it, and how far away it is in metres. */
export interface PlacedMark extends Mark, Spot {
  away: number;
}

/** What `event` may do. */
export interface EventCtx {
  selfId: string;
  /** 'Someone' for an id that is not in the room. */
  nameOf(id: string): string;
  /** A line in the list of events at the side. */
  feed(text: string): void;
  toast(text: string, kind?: 'info' | 'good' | 'bad'): void;
  /** With a place, the sound comes from there. */
  play(name: Sfx, pos?: Vec3): void;
}

export type ModeEvent = { kind: string } & ModeData;

/** A mode's own piece of the HUD. The HUD puts `el` over the game and shows it only while the mode is played. */
export interface ModePanel {
  el: HTMLElement;
  /** Every frame, with what the server last sent this player. */
  update(hud: Hud, view: ModeView | null): void;
}

export interface ClientMode {
  id: ModeId;
  /** Every frame. `hud` is what the HUD would show; `view` what the server last sent in `snap.mode`. */
  hud?(hud: Readonly<Hud>, view: ModeView | null, ctx: HudCtx): ModeHud | null;
  /** Every frame: things of the mode's own that stand in the world. Everyone sent the view sees them. */
  scene?(view: ModeView | null): { eggs?: RenderEgg[] };
  /** Every frame: places to point out on the screen, also through walls. The mode's panel finds them in `hud.modeMarks`. */
  marks?(hud: Readonly<Hud>, view: ModeView | null, ctx: HudCtx): Mark[];
  /** One of the mode's own events arrived. */
  event?(ev: ModeEvent, ctx: EventCtx): void;
  /** Made once, the first time the mode is played. `send` sends the mode's own message to the server. */
  panel?(send: (msg: Omit<Extract<ClientMsg, { t: 'mode' }>, 't'>) => void): ModePanel;
}
