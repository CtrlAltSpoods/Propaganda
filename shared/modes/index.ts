/**
 * The game modes a room can play. CONTRACT FILE.
 *
 * Each mode has one file here (what both sides know), one in server/game/modes
 * (its rules) and one in client/modes (its HUD and wording). Adding or building
 * a mode touches those three files and nothing in this one: see
 * docs/ARCHITECTURE.md, "Game modes".
 */
import type { RoomSettings } from '../types.ts';
import { info as classic } from './classic.ts';
import { info as heist } from './heist.ts';
import { info as hideAndHunt } from './hide_and_hunt.ts';
import { info as hotPotato } from './hot_potato.ts';
import { info as musicalChairs } from './musical_chairs.ts';
import { info as outbreak } from './outbreak.ts';

export const MODE_IDS = ['classic', 'hide_and_hunt', 'outbreak', 'hot_potato', 'heist', 'musical_chairs'] as const;
export type ModeId = (typeof MODE_IDS)[number];

/** The rules a mode may decide for itself. The lobby hides them, and the server uses the mode's value. */
export type FixedRules = Partial<Pick<RoomSettings, 'hunters' | 'caughtBecomeHunters' | 'hideSeconds' | 'huntSeconds' | 'rounds'>>;

export interface ModeInfo {
  id: ModeId;
  name: string;
  /** One line for the host who picks it. */
  blurb: string;
  /** Only built modes are offered, and the server takes no other. */
  built: boolean;
  /** Rules this mode sets itself, whatever the host chose. */
  fixed?: FixedRules;
  /** Fewest players, bots included, that a match can start with. 2 when absent. */
  minPlayers?: number;
}

/**
 * What a mode tells one player for their HUD, in `snap.mode`. Each mode
 * declares its own shape next to its `info`, and its client file reads it.
 * It is sent when it changes, so keep clocks as end times, not as seconds left.
 */
export interface ModeView {
  id: ModeId;
  [key: string]: unknown;
}

/** What may ride on a mode's own event or message, besides its `kind`. Each mode gives the fields their meaning. */
export interface ModeData {
  /** Player ids. */
  by?: string;
  victim?: string;
  pos?: [number, number, number];
  n?: number;
  text?: string;
}

const ALL: Record<ModeId, ModeInfo> = {
  classic, hide_and_hunt: hideAndHunt, outbreak, hot_potato: hotPotato, heist, musical_chairs: musicalChairs,
};

/** The modes a host can pick, in the order they are offered. */
export const MODES: readonly ModeInfo[] = MODE_IDS.map((id) => ALL[id]).filter((m) => m.built);

export const isBuiltMode = (v: unknown): v is ModeId => typeof v === 'string' && Object.hasOwn(ALL, v) && ALL[v as ModeId].built;

/** Classic for anything unknown or not built. */
export const modeInfo = (id: string): ModeInfo => (isBuiltMode(id) ? ALL[id] : classic);

/** The settings a round is played by: the host's, with what the mode fixes. */
export const modeRules = (settings: RoomSettings): RoomSettings => ({ ...settings, ...modeInfo(settings.mode).fixed });
