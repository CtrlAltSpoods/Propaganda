/**
 * Voice chat: who hears whom, how loud, and the frames that carry it.
 *
 * Voice travels as binary frames on the game's own WebSocket, through the
 * server, so players never learn each other's addresses and the server needs
 * no extra ports. The server decides who is sent a voice at all; a client can
 * only place a voice where a snapshot has already shown it that player.
 *
 * Client to server:  [VOICE_TAG] then packets, each [length][Opus packet].
 * Server to client:  [VOICE_TAG][flags][id length][speaker id] then the same packets.
 */
import type { Phase, Role } from './types.ts';

/** Within this many metres a voice is at full volume. */
export const VOICE_NEAR = 3;
/** Beyond this many metres a voice is not heard, and not sent. */
export const VOICE_RANGE = 26;
/** Slack for the listener's own movement since the last snapshot. */
const RANGE_SLACK = 2;

/** Opus, mono, in 20 ms packets. */
export const VOICE_RATE = 48_000;
export const VOICE_FRAME = 960;
export const VOICE_BITRATE = 24_000;
export const VOICE_PACKET_US = 20_000;

export const VOICE_TAG = 1;
/** Set when the voice has no place in the map: the lobby, and those who are out talking together. */
export const VOICE_FLAT = 1;
export const VOICE_MAX_PACKET = 255;
export const VOICE_MAX_PACKETS = 6;
/** Largest frame a client may send. */
export const VOICE_MAX_UP = 1 + VOICE_MAX_PACKETS * (1 + VOICE_MAX_PACKET);
const MAX_ID = 64;

/** 1 up close, falling to 0 at VOICE_RANGE. */
export function voiceGain(distance: number): number {
  if (!(distance > VOICE_NEAR)) return distance <= VOICE_NEAR ? 1 : 0;
  if (distance >= VOICE_RANGE) return 0;
  const t = 1 - (distance - VOICE_NEAR) / (VOICE_RANGE - VOICE_NEAR);
  return t * t;
}

export interface VoiceParty {
  /** In this round and not out of it. */
  live: boolean;
  /** Came only to watch. `pos` is then their camera. */
  watching?: boolean;
  role: Role;
  /** Feet, as in a snapshot. */
  pos: readonly number[];
  /** Where they listen from, when that is not where they are: the camera of a flying prop. */
  ear?: readonly number[];
}

/**
 * flat: heard as in a room together. near: heard from where the speaker stands,
 * which the listener's snapshots show. null: not heard.
 */
export type VoiceRoute = 'flat' | 'near' | null;

export function voiceRoute(phase: Phase, speaker: VoiceParty, listener: VoiceParty): VoiceRoute {
  // Outside the hiding and the hunt there is nothing to give away.
  if (phase !== 'hiding' && phase !== 'hunting') return 'flat';
  // Spectators can fly up to anyone, so during a round only other spectators hear them. They hear
  // players near their camera as a hunter there would, and not those who are out and know more.
  if (speaker.watching) return listener.watching ? 'flat' : null;
  if (listener.watching && (!speaker.live || (phase === 'hiding' && speaker.role === 'prop'))) return null;
  // Those who are out talk among themselves, and the players never hear them.
  if (!speaker.live) return listener.live ? null : 'flat';
  // While props hide, nobody is shown where they are, not even other props, and props are shown nobody.
  // So props hear each other the same from anywhere, which says nothing about where, and nobody else hears them.
  if (phase === 'hiding' && (speaker.role === 'prop' || (listener.live && listener.role === 'prop'))) {
    return listener.live && speaker.role === listener.role ? 'flat' : null;
  }
  if (!listener.live && !listener.watching) {
    // A hunter who is out watches the other hunters only, and hears no more than that.
    if (listener.role === 'hunter' && speaker.role !== 'hunter') return null;
    // Others who watch hear whoever is near their camera, which only they know.
    return 'near';
  }
  const ear = listener.ear ?? listener.pos;
  const d = Math.hypot(speaker.pos[0]! - ear[0]!, speaker.pos[1]! - ear[1]!, speaker.pos[2]! - ear[2]!);
  return d <= VOICE_RANGE + RANGE_SLACK ? 'near' : null;
}

// ------------------------------------------------------------------ frames

/** The packets in `frame` from `from` on, or null when anything about them is wrong. */
function readPackets(frame: Uint8Array, from: number): Uint8Array[] | null {
  const packets: Uint8Array[] = [];
  let at = from;
  while (at < frame.length) {
    const length = frame[at]!;
    if (length === 0 || at + 1 + length > frame.length || packets.length >= VOICE_MAX_PACKETS) return null;
    packets.push(frame.subarray(at + 1, at + 1 + length));
    at += 1 + length;
  }
  return packets.length ? packets : null;
}

/** What a client sends. Packets that are empty or too long are left out. */
export function packVoiceUp(packets: readonly Uint8Array[]): Uint8Array | null {
  const good = packets.filter((p) => p.length > 0 && p.length <= VOICE_MAX_PACKET).slice(0, VOICE_MAX_PACKETS);
  if (!good.length) return null;
  const out = new Uint8Array(1 + good.reduce((n, p) => n + 1 + p.length, 0));
  out[0] = VOICE_TAG;
  let at = 1;
  for (const p of good) {
    out[at] = p.length;
    out.set(p, at + 1);
    at += 1 + p.length;
  }
  return out;
}

/** True when `frame` is a well-formed frame from a client. */
export function isVoiceUp(frame: Uint8Array): boolean {
  return frame.length <= VOICE_MAX_UP && frame[0] === VOICE_TAG && readPackets(frame, 1) !== null;
}

/** What the server passes on: a checked client frame, with who is speaking. */
export function packVoiceDown(flat: boolean, id: string, up: Uint8Array): Uint8Array {
  const name = new TextEncoder().encode(id).subarray(0, MAX_ID);
  const out = new Uint8Array(3 + name.length + up.length - 1);
  out[0] = VOICE_TAG;
  out[1] = flat ? VOICE_FLAT : 0;
  out[2] = name.length;
  out.set(name, 3);
  out.set(up.subarray(1), 3 + name.length);
  return out;
}

export function parseVoiceDown(frame: Uint8Array): { flat: boolean; id: string; packets: Uint8Array[] } | null {
  if (frame.length < 5 || frame[0] !== VOICE_TAG) return null;
  const length = frame[2]!;
  if (length === 0 || length > MAX_ID || 3 + length >= frame.length) return null;
  const packets = readPackets(frame, 3 + length);
  if (!packets) return null;
  return { flat: (frame[1]! & VOICE_FLAT) !== 0, id: new TextDecoder().decode(frame.subarray(3, 3 + length)), packets };
}
