/** The server's side of every game mode, by id. A mode that is not built has an empty one. */
import type { ModeId } from '../../../shared/modes/index.ts';
import type { ModeDef } from './api.ts';
import { mode as classic } from './classic.ts';
import { mode as heist } from './heist.ts';
import { mode as hideAndHunt } from './hide_and_hunt.ts';
import { mode as hotPotato } from './hot_potato.ts';
import { mode as musicalChairs } from './musical_chairs.ts';
import { mode as outbreak } from './outbreak.ts';

export const SERVER_MODES: Record<ModeId, ModeDef> = {
  classic, hide_and_hunt: hideAndHunt, outbreak, hot_potato: hotPotato, heist, musical_chairs: musicalChairs,
};
