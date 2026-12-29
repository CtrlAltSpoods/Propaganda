/** Whose name tags a player sees. */
import type { Role } from '../../shared/types.ts';

export interface Viewer {
  role: Role;
  /** Taking part and not caught. */
  playing: boolean;
  /** Here to watch, not a player. */
  watching: boolean;
  /** RoomSettings.propNames */
  propNames: boolean;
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
