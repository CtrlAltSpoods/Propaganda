/** Key names shown on screen. They must match the controls in client/game/. */
import { TAUNT_NAMES } from '../contracts.ts';

export const KEYS = {
  move: 'W A S D', sprint: 'Shift', jump: 'Space', crouch: 'C',
  scoreboard: 'Tab', chat: 'Enter', menu: 'Esc',
  disguise: 'E', lock: 'F', taunt: `1–${TAUNT_NAMES.length}`, decoy: 'Q', leaflets: 'G',
  stamp: 'Click', megaphone: 'Q', zoom: 'Wheel', next: 'Click',
} as const;

export const HELP = {
  both: [
    [KEYS.move, 'Move'], [KEYS.sprint, 'Sprint'], [KEYS.jump, 'Jump'], [KEYS.crouch, 'Crouch'],
    [KEYS.scoreboard, 'Hold for scores'], [KEYS.chat, 'Chat'], [KEYS.menu, 'Menu'],
  ],
  prop: [
    [KEYS.disguise, 'Become the outlined object'], [KEYS.lock, 'Hold your angle and look around'], [KEYS.zoom, 'Move the camera in or out'],
    [KEYS.taunt, 'Taunt, for points (T picks one)'], [KEYS.decoy, 'Leave a decoy'], [KEYS.leaflets, 'Throw leaflets to blind hunters'],
  ],
  hunter: [
    [KEYS.stamp, 'Stamp something suspicious (hold to repeat)'], [KEYS.megaphone, 'Megaphone: nearby props must make a noise'],
  ],
} as const;
