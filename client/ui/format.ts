/** Wording and number rules, free of the DOM so they can be tested. */
import { MAX_GLB_BYTES, SETTING_LIMITS } from '../../shared/constants.ts';
import type { BanRecord, MapAsset, Phase, PropChoices, RoomSettings, Vec3 } from '../../shared/types.ts';

export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Accepts a bare code, or a share link pasted whole. */
export function roomCode(input: string): string {
  const link = /[?&]room=([^&#\s]+)/i.exec(input);
  return (link ? link[1]! : input).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 12);
}

export const shareLink = (origin: string, code: string) => `${origin}/?room=${encodeURIComponent(code)}`;

/** 'old_harbour-v2.glb' -> 'Old harbour v2' */
export function nameFromFile(file: string): string {
  const base = file.replace(/\.[^.]*$/, '').replace(/[_\-\s]+/g, ' ').trim().slice(0, 40).trim();
  return base ? base[0]!.toUpperCase() + base.slice(1) : 'My map';
}

export function fileProblem(name: string, size: number): string | null {
  if (!/\.(glb|bsp)$/i.test(name)) {
    return /\.gltf$/i.test(name)
      ? 'That is a .gltf file. Export it as a single .glb file instead.'
      : 'Maps need to be .glb files, which most 3D programs can export, or Source engine .bsp files.';
  }
  if (size > MAX_GLB_BYTES) return `That file is ${megabytes(size)}. The limit is ${megabytes(MAX_GLB_BYTES)}.`;
  if (size === 0) return 'That file is empty.';
  return null;
}
export const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1048576))} MB`;

export const downloadText = ({ done, total }: { done: number; total: number }) =>
  `Downloading the map: ${Math.floor(done / 1048576)} of ${megabytes(total)}`;

// ---- the admin's ban list

/** Who a banned player is, beyond the name they used. */
export const banWho = (b: BanRecord) => (b.playerId.startsWith('d_') ? `Discord ID ${b.playerId.slice(2)}` : 'Guest');

export const banWhy = (b: BanRecord) => (b.reason === 'cheating' ? `Caught cheating in room ${b.room}${b.detail ? `. ${b.detail}` : ''}` : `Banned by the host of room ${b.room}`);

/** How far a current ban reaches, or how a past one ended. `when` writes a time. */
export function banState(b: BanRecord, when: (ms: number) => string): string {
  if (!b.ended) return b.server ? 'Banned from the whole server until you lift it' : 'Banned from that room until it closes';
  const how = { admin: 'Lifted by the admin', host: 'Lifted by the host', room: 'Ended when the room closed' }[b.ended.how];
  return `${how}, ${when(b.ended.at)}`;
}

// ---- the prop editor

/** 'huge' things would get players stuck; 'odd' ones are allowed but rarely useful. */
export function assetFit(size: Vec3 | null): 'fits' | 'odd' | 'huge' {
  if (!size) return 'odd';
  const longest = Math.max(...size);
  return longest > 8 ? 'huge' : longest > 5 || longest < 0.15 ? 'odd' : 'fits';
}

export function assetFacts(asset: MapAsset, size: Vec3 | null): string {
  const metres = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
  return [
    asset.source && `Stands in for ${asset.source}`,
    asset.nodes.length > 1 && `${asset.nodes.length} copies`,
    size && `${size.map(metres).join(' x ')} m`,
    assetFit(size) === 'huge' && 'too big for a prop',
  ].filter(Boolean).join(', ');
}

export const tickedAtFirst = (assets: readonly MapAsset[], c: PropChoices): number[] =>
  assets.filter((a) => (a.marked ? !c.off.includes(a.id) : c.on.includes(a.id))).map((a) => a.id);

/** Only what differs from the map file. */
export function choicesFrom(assets: readonly MapAsset[], ticked: ReadonlySet<number>): PropChoices {
  const ids = (list: MapAsset[]) => list.map((a) => a.id).sort((a, b) => a - b);
  return {
    on: ids(assets.filter((a) => !a.marked && ticked.has(a.id))),
    off: ids(assets.filter((a) => a.marked && !ticked.has(a.id))),
  };
}

export type NumberSetting = keyof typeof SETTING_LIMITS;
const STEPS: Record<NumberSetting, number> = { maxPlayers: 1, rounds: 1, hideSeconds: 5, huntSeconds: 30, hunters: 1, bots: 1 };

/** The next value up or down, inside the limits the server enforces. */
export function stepSetting(key: NumberSetting, value: number, dir: 1 | -1, room?: Pick<RoomSettings, 'maxPlayers'>): number {
  const [lo, max] = SETTING_LIMITS[key];
  const hi = key === 'bots' && room ? Math.min(max, room.maxPlayers - 1) : max;
  return Math.min(hi, Math.max(lo, value + dir * STEPS[key]));
}

export function settingText(key: NumberSetting, value: number): string {
  if (key === 'hideSeconds' || key === 'huntSeconds') return duration(value);
  if (key === 'hunters' && value === 0) return 'Auto';
  if (key === 'bots' && value === 0) return 'None';
  return String(value);
}

export const PHASE_TEXT: Record<Phase, string> = {
  lobby: 'In the lobby', loading: 'Starting', hiding: 'Hiding', hunting: 'Hunting', roundEnd: 'Between rounds', matchEnd: 'Finishing',
};

/** The server's short reason codes, in words. Anything else is shown as sent. */
export function reasonText(reason: string, survivors: number): string {
  switch (reason) {
    case 'time': return survivors === 1 ? 'Time ran out with one prop still at large.' : `Time ran out with ${survivors} props still at large.`;
    case 'allCaught': return 'Every last prop was found.';
    case 'huntersOut': return 'The hunters stamped too much innocent furniture.';
    case 'left': return 'The other side went home.';
    default: return reason;
  }
}

/** Steady number for a string, for picking artwork. */
export function hash(s: string): number {
  let n = 2166136261;
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619);
  return n >>> 0;
}
