/** Key names shown on screen. They must match the controls in client/game/. */
import { TAUNT_NAMES } from '../contracts.ts';

export const KEYS = {
  move: 'W A S D', sprint: 'Shift', jump: 'Space', crouch: 'C',
  scoreboard: 'Tab', chat: 'Enter', menu: 'Esc', talk: 'V', host: 'H',
  disguise: 'E', lock: 'F', fly: 'X', taunt: `1–${TAUNT_NAMES.length}`, decoy: 'Q', leaflets: 'G',
  stamp: 'Click', megaphone: 'Q', zoom: 'Wheel', next: 'Click',
} as const;

/** The same things without keys. They must match client/game/touch.ts. */
export const TOUCH_HELP = [
  'Drag on the left of the screen to move. Push the stick all the way to sprint.',
  'Drag anywhere else to look around. Pinch to move the camera in or out.',
  'Everything else has a button: props get Become, Hold angle, Fly (your prop stays put and can still be found), Taunt, Decoy and Leaflets; hunters get Stamp and Megaphone. Keep Stamp held to repeat, and drag from it to aim.',
  'As a spectator, or a prop that flies, the stick flies where you look, Up and Down lift and lower the camera, and a spectator goes to the next hunter with a tap.',
  'Menu and Chat are at the top left, Scores at the top right.',
  'If you are the host, Menu also has the host menu.',
  'For voice chat, turn your microphone on with the button in the room. It then opens whenever you speak.',
] as const;

export const HELP = {
  both: [
    [KEYS.move, 'Move'], [KEYS.sprint, 'Sprint'], [KEYS.jump, 'Jump'], [KEYS.crouch, 'Crouch'],
    [KEYS.scoreboard, 'Hold for scores'], [KEYS.chat, 'Chat'], [KEYS.talk, 'Hold to talk by voice'], [KEYS.menu, 'Menu'],
    [KEYS.host, 'Host menu, if you are the host'],
  ],
  prop: [
    [KEYS.disguise, 'Become the outlined object'], [KEYS.lock, 'Hold your angle and look around'], [KEYS.zoom, 'Move the camera in or out'],
    [KEYS.fly, 'Pin your prop and fly a camera around, or come back. You can still be found'],
    [KEYS.taunt, 'Taunt, for points (T picks one)'], [KEYS.decoy, 'Leave a decoy'], [KEYS.leaflets, 'Throw leaflets to blind hunters'],
  ],
  spectator: [
    [KEYS.move, 'Fly where you look'], [KEYS.jump, 'Up'], [KEYS.crouch, 'Down'], [KEYS.sprint, 'Fly faster'], [KEYS.next, 'Go to the next hunter'],
  ],
  hunter: [
    [KEYS.stamp, 'Stamp something suspicious (hold to repeat)'], [KEYS.megaphone, 'Megaphone: nearby props must make a noise'],
  ],
} as const;
