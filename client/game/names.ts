/** Whose name tags a player sees. */
import type { Role } from '../../shared/types.ts';

export interface Viewer {
  role: Role;
  /** Taking part and not caught. */
  playing: boolean;
  /** Here to watch, not a player. */
  watching: boolean;
  /** RoomSettings.propNames, and not RoomSettings.hideProps. */
  propNames: boolean;
}

/** Whether the interface may say who is speaking. A voice with a place in the map would name the object it comes from. */
export function namesSpeaker(mine: Role | undefined, watching: boolean, hideProps: boolean, speaker: { role: Role; flat: boolean }): boolean {
  if (speaker.flat || mine === 'spectator') return true;
  if (watching) return speaker.role === 'hunter';
  return speaker.role === mine && !(mine === 'prop' && hideProps);
}

/**
 * Whether the viewer sees the tag on another player of this role. Spectators see everyone's,
 * whatever the host set. Players who are out still count as players. Flying cameras carry
 * tags of their own, always.
 */
export function showsName(v: Viewer, role: Role): boolean {
  if (v.watching) return true;
  if (role === 'prop' && !v.propNames) return false;
  return !v.playing || v.role === 'spectator' || v.role === role;
}
