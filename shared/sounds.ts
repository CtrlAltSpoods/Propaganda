/** The sounds an admin may replace with a file of their own, and what such a file may be. */

/** Longest allowed, in seconds. A sound that repeats quickly must be short, or it would pile up on itself. */
const SECONDS = {
  music_menu: 300, music_hiding: 300, music_hunting: 300,
  // As long as the change in Musical Chairs lasts; a shorter one repeats.
  tune_change: 15,
  // Shorter than TAUNT_COOLDOWN_MS, so one prop's taunts never overlap.
  taunt_1: 5, taunt_2: 5, taunt_3: 5, taunt_4: 5, taunt_5: 5, taunt_6: 5, taunt_7: 5, taunt_8: 5,
  round_start: 12, hunt_start: 12, win: 12, lose: 12, cheater: 12, countdown: 1, music_stop: 3,
  shot: 3, shot_wrong: 3, hit: 3, hurt: 3, caught: 5, hunter_down: 5,
  disguise: 3, decoy: 3, decoy_break: 3, leaflets: 3, megaphone: 5, lock: 3, egg: 5,
  footstep: 1, jump: 1, land: 1,
  ui_hover: 1, ui_click: 1, ui_error: 1,
  bed_wind: 30, bed_hum: 30, bed_rain: 30,
} as const;

export type SoundId = keyof typeof SECONDS;
export const SOUND_IDS = Object.keys(SECONDS) as SoundId[];
export const isSoundId = (id: string): id is SoundId => Object.hasOwn(SECONDS, id);

export interface CustomSound {
  /** Where to fetch it. The address changes with the content. */
  url: string;
  /** The name of the uploaded file. */
  name: string;
  seconds: number;
  bytes: number;
  /** What the admin calls it, when that is not the usual name. Only taunts have one, as players see their names. */
  label?: string;
}
/** Sounds that are not listed play their default. */
export type CustomSounds = Partial<Record<SoundId, CustomSound>>;

export const isTaunt = (id: SoundId) => id.startsWith('taunt_');
/** Names must fit the taunt buttons on a phone. */
export const MAX_TAUNT_NAME = 14;
export const isMusic = (id: SoundId) => id.startsWith('music_');
export const maxSeconds = (id: SoundId): number => SECONDS[id];
export const maxBytes = (id: SoundId) => (isMusic(id) ? 20 : 2) * 1024 * 1024;

/** MP3 files carry a little padding, which is not the uploader's fault. */
const PADDING = 0.15;

/** Why a file of this length cannot be used for this sound, or null when it can. */
export function lengthProblem(id: SoundId, seconds: number): string | null {
  const max = maxSeconds(id);
  if (seconds <= max + PADDING) return null;
  const limit = max >= 60 ? `${max / 60} minutes` : max === 1 ? '1 second' : `${max} seconds`;
  return `That file lasts ${seconds >= 60 ? `${(seconds / 60).toFixed(1)} minutes` : `${seconds.toFixed(1)} seconds`}. This sound can be at most ${limit}.`;
}

export const sizeProblem = (id: SoundId, bytes: number): string | null =>
  bytes <= maxBytes(id) ? null : `That file is too large. The limit for this sound is ${maxBytes(id) / 1024 / 1024} MB. An MP3 is much smaller than a WAV.`;
