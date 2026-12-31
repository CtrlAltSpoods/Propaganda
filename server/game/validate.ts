/** Everything a client sends is checked here before the game sees it. */
import { MAX_CHAT, SETTING_LIMITS, TAUNT_COUNT } from '../../shared/constants.ts';
import { isBuiltMode } from '../../shared/modes/index.ts';
import type { ClientMsg } from '../../shared/protocol.ts';
import type { InputCmd, RoomSettings } from '../../shared/types.ts';

/** Largest text frame accepted, in characters. */
export const MAX_FRAME = 16_384;
/** Most movement commands accepted in one message. */
export const MAX_CMDS_PER_MSG = 32;
const MAX_PITCH = Math.PI / 2;
const MAX_ANGLE = 1e4;
const MAX_COORD = 1e5;

/** Token bucket: `rate` per second, holding at most `burst`. */
export class Bucket {
  private tokens: number;
  private last = -1;
  constructor(private readonly rate: number, private readonly burst: number) {
    this.tokens = burst;
  }
  take(now: number, n = 1): boolean {
    if (this.last >= 0) this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.rate);
    this.last = now;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function parseCmd(v: unknown): InputCmd | null {
  if (!isObj(v)) return null;
  const { seq, mx, mz, yaw, pitch, buttons } = v;
  if (!int(seq) || seq <= 0) return null;
  if (!num(mx) || !num(mz) || !num(yaw) || !num(pitch) || !int(buttons)) return null;
  if (Math.abs(yaw) > MAX_ANGLE) return null;
  return {
    seq,
    mx: clamp(mx, -1, 1),
    mz: clamp(mz, -1, 1),
    yaw,
    pitch: clamp(pitch, -MAX_PITCH, MAX_PITCH),
    buttons: buttons & 7,
  };
}

/** Returns a clean copy holding only known fields, or null when the message is malformed. */
export function parseClientMsg(raw: string): ClientMsg | null {
  if (raw.length > MAX_FRAME) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m) || typeof m.t !== 'string') return null;
  switch (m.t) {
    case 'hello': return int(m.v) ? { t: 'hello', v: m.v } : null;
    case 'ping': return num(m.at) ? { t: 'ping', at: m.at } : null;
    case 'create': return isObj(m.settings) ? { t: 'create', settings: m.settings as Partial<RoomSettings> } : null;
    case 'settings': return isObj(m.settings) ? { t: 'settings', settings: m.settings as Partial<RoomSettings> } : null;
    case 'join': return typeof m.code === 'string' && m.code.length <= 16 ? { t: 'join', code: m.code } : null;
    case 'watch': return typeof m.code === 'string' && m.code.length <= 16 ? { t: 'watch', code: m.code } : null;
    case 'camera': {
      const { pos, yaw, pitch } = m;
      if (!Array.isArray(pos) || pos.length !== 3 || !pos.every((v) => num(v) && Math.abs(v) <= MAX_COORD)) return null;
      if (!num(yaw) || !num(pitch) || Math.abs(yaw) > MAX_ANGLE) return null;
      return { t: 'camera', pos: [pos[0], pos[1], pos[2]], yaw, pitch: clamp(pitch, -MAX_PITCH, MAX_PITCH) };
    }
    case 'quick': return { t: 'quick' };
    case 'leave': return { t: 'leave' };
    case 'ready': return typeof m.ready === 'boolean' ? { t: 'ready', ready: m.ready } : null;
    case 'prefer': return m.role === 'any' || m.role === 'prop' || m.role === 'hunter' ? { t: 'prefer', role: m.role } : null;
    case 'hunter': return typeof m.id === 'string' && m.id.length <= 32 ? { t: 'hunter', id: m.id } : null;
    case 'start': return { t: 'start' };
    case 'kick': case 'ban': case 'unban': case 'makeHost':
      return typeof m.id === 'string' && m.id.length <= 64 ? { t: m.t, id: m.id } : null;
    case 'mute':
      return typeof m.id === 'string' && m.id.length <= 64 && typeof m.muted === 'boolean' ? { t: 'mute', id: m.id, muted: m.muted } : null;
    case 'matchControl':
      return (m.what === 'end' || m.what === 'restart' || m.what === 'lobby') && int(m.round) ? { t: 'matchControl', what: m.what, round: m.round } : null;
    case 'chat': return typeof m.text === 'string' && m.text.length <= MAX_CHAT * 4 ? { t: 'chat', text: m.text } : null;
    case 'loaded': return int(m.round) ? { t: 'loaded', round: m.round } : null;
    case 'input': {
      if (!Array.isArray(m.cmds) || m.cmds.length === 0 || m.cmds.length > MAX_CMDS_PER_MSG) return null;
      const cmds: InputCmd[] = [];
      for (const c of m.cmds) {
        const cmd = parseCmd(c);
        if (!cmd) return null;
        cmds.push(cmd);
      }
      return { t: 'input', cmds };
    }
    case 'disguise': return int(m.propIndex) && m.propIndex >= 0 ? { t: 'disguise', propIndex: m.propIndex } : null;
    case 'lock': return typeof m.locked === 'boolean' ? { t: 'lock', locked: m.locked } : null;
    case 'fly': return typeof m.on === 'boolean' ? { t: 'fly', on: m.on } : null;
    case 'taunt': return int(m.id) && m.id >= 0 && m.id < TAUNT_COUNT ? { t: 'taunt', id: m.id } : null;
    case 'decoy': return { t: 'decoy' };
    case 'leaflets': return { t: 'leaflets' };
    case 'shoot':
      if (!num(m.yaw) || !num(m.pitch) || !num(m.at) || Math.abs(m.yaw) > MAX_ANGLE) return null;
      return { t: 'shoot', yaw: m.yaw, pitch: clamp(m.pitch, -MAX_PITCH, MAX_PITCH), at: m.at };
    case 'megaphone': return { t: 'megaphone' };
    case 'mode': {
      // A mode's own message. The mode gives the fields their meaning, and checks them against the game.
      if (typeof m.kind !== 'string' || !m.kind || m.kind.length > 32) return null;
      const out: Extract<ClientMsg, { t: 'mode' }> = { t: 'mode', kind: m.kind };
      if (m.n !== undefined) {
        if (!num(m.n) || Math.abs(m.n) > MAX_COORD) return null;
        out.n = m.n;
      }
      if (m.id !== undefined) {
        if (typeof m.id !== 'string' || m.id.length > 64) return null;
        out.id = m.id;
      }
      if (m.pos !== undefined) {
        const { pos } = m;
        if (!Array.isArray(pos) || pos.length !== 3 || !pos.every((v) => num(v) && Math.abs(v) <= MAX_COORD)) return null;
        out.pos = [pos[0], pos[1], pos[2]];
      }
      return out;
    }
    case 'tampered': return m.what === 'blindfold' || m.what === 'leaflets' ? { t: 'tampered', what: m.what } : null;
    default: return null;
  }
}

/**
 * Applies the valid parts of `partial` over `base`, clamped to SETTING_LIMITS.
 * `badMap` is set when a map was asked for that does not exist (the old map is kept).
 */
export function mergeSettings(
  base: RoomSettings, partial: unknown, hasMap: (id: string) => boolean,
): { settings: RoomSettings; badMap: boolean } {
  const s: RoomSettings = { ...base };
  let badMap = false;
  if (isObj(partial)) {
    if (partial.mapId !== undefined) {
      if (typeof partial.mapId === 'string' && partial.mapId.length <= 128 && hasMap(partial.mapId)) s.mapId = partial.mapId;
      else badMap = true;
    }
    // A mode that is not built is not taken: the room keeps the one it has.
    if (isBuiltMode(partial.mode)) s.mode = partial.mode;
    if (typeof partial.isPublic === 'boolean') s.isPublic = partial.isPublic;
    if (typeof partial.locked === 'boolean') s.locked = partial.locked;
    if (typeof partial.allowSpectators === 'boolean') s.allowSpectators = partial.allowSpectators;
    if (typeof partial.hideProps === 'boolean') s.hideProps = partial.hideProps;
    if (typeof partial.propNames === 'boolean') s.propNames = partial.propNames;
    if (typeof partial.caughtBecomeHunters === 'boolean') s.caughtBecomeHunters = partial.caughtBecomeHunters;
    for (const key of Object.keys(SETTING_LIMITS) as (keyof typeof SETTING_LIMITS)[]) {
      const v = partial[key];
      if (num(v)) s[key] = clamp(Math.round(v), SETTING_LIMITS[key][0], SETTING_LIMITS[key][1]);
    }
  }
  s.bots = Math.min(s.bots, s.maxPlayers - 1);
  s.hunters = Math.min(s.hunters, s.maxPlayers - 1);
  return { settings: s, badMap };
}

/** Whether a host asked for a length of the hunt in these settings. */
export const setsHunt = (partial: unknown): boolean => isObj(partial) && num(partial.huntSeconds);

/** Trims, removes control characters and limits the length. Empty when nothing is left. */
export function cleanChat(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT);
}

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

export function cleanCode(code: string): string | null {
  const c = code.trim().toUpperCase();
  if (c.length !== CODE_LENGTH) return null;
  for (const ch of c) if (!CODE_ALPHABET.includes(ch)) return null;
  return c;
}
