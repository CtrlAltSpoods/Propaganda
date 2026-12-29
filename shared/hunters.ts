/**
 * The hunter models a player may pick, and the level that unlocks each. CONTRACT FILE.
 *
 * A model is only a look. Every hunter keeps PERSON's size, EYE_HEIGHT and
 * moveParams from constants.ts, so a model must stand 1.75 m tall in a body
 * about 0.7 m across and hold the stamp where the default hunter holds it.
 *
 * Ids are saved with players' levels: never rename or reuse one. An id that is
 * not listed, or has no model yet, is drawn as DEFAULT_HUNTER.
 */
export interface HunterModel {
  id: string;
  name: string;
  /** One short line for the picker. */
  about: string;
  /** Level that unlocks it; 1 is open to everyone. */
  level: number;
  /** Its model is in the game. Until then it is drawn as the default hunter, and the picker says so. */
  drawn: boolean;
}

export const DEFAULT_HUNTER = 'inspector';

/** In the order they unlock. */
export const HUNTERS: readonly HunterModel[] = [
  { id: 'inspector', name: 'The Inspector', about: 'Red cap, big stamp, no sense of humour.', level: 1, drawn: true },
  { id: 'gander', name: 'The Gander', about: 'The goose from the posters, let loose.', level: 2, drawn: false },
  { id: 'police', name: 'The Constable', about: 'You are nicked, and so is that chair.', level: 3, drawn: false },
  { id: 'gorilla', name: 'The Gorilla', about: 'Sorts furniture by throwing it.', level: 5, drawn: false },
  { id: 'robot', name: 'The Auditor 3000', about: 'Counts every chair. Twice.', level: 8, drawn: false },
  { id: 'knight', name: 'The Night Watch', about: 'A suit of armour that got tired of standing still.', level: 12, drawn: false },
];

const byId = new Map(HUNTERS.map((h) => [h.id, h]));

export const hunterModel = (id: string): HunterModel | null => byId.get(id) ?? null;

/** Whether a player of this level may wear it. */
export const unlocked = (id: string, level: number): boolean => (byId.get(id)?.level ?? Infinity) <= level;
