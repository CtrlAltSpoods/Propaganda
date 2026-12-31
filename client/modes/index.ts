/** The page's side of every game mode, by id. */
import type { ModeId } from '../../shared/modes/index.ts';
import type { ClientMode } from './api.ts';
import { mode as classic } from './classic.ts';
import { mode as heist } from './heist.ts';
import { mode as hideAndHunt } from './hide_and_hunt.ts';
import { mode as hotPotato } from './hot_potato.ts';
import { mode as musicalChairs } from './musical_chairs.ts';
import { mode as outbreak } from './outbreak.ts';

export const CLIENT_MODES: Record<ModeId, ClientMode> = {
  classic, hide_and_hunt: hideAndHunt, outbreak, hot_potato: hotPotato, heist, musical_chairs: musicalChairs,
};
