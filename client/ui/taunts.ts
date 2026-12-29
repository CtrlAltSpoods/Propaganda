/** What the taunts are called right now: the admin may name the ones they replaced. */
import { SOUND_IDS, isTaunt, type CustomSounds } from '../../shared/sounds.ts';
import { TAUNT_NAMES } from '../contracts.ts';

const TAUNTS = SOUND_IDS.filter(isTaunt);

/** All of them, in the order of TAUNT_NAMES. */
export const tauntNames = (sounds: CustomSounds): string[] => TAUNT_NAMES.map((name, i) => sounds[TAUNTS[i]!]?.label || name);

let names: readonly string[] = TAUNT_NAMES;
const watchers: ((names: readonly string[]) => void)[] = [];

export function setTauntNames(sounds: CustomSounds): void {
  names = tauntNames(sounds);
  for (const fn of watchers) fn(names);
}

/** Calls `fn` with the names now, and again whenever they are set. For parts of the page that stay for good. */
export function watchTauntNames(fn: (names: readonly string[]) => void): void {
  watchers.push(fn);
  fn(names);
}
