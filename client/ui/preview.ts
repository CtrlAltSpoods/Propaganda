/**
 * Every screen with made-up state, without a server. Development only: it is
 * not part of the build. Open /ui/preview.html?s=hunt&bg=bright after `npx vite`.
 */
import type { ChairsView } from '../../shared/modes/musical_chairs.ts';
import { CLIENT_MODES } from '../modes/index.ts';
import { DEFAULT_SETTINGS } from '../../shared/constants.ts';
import { BUILTIN_MAPS, summarise } from '../../shared/maps/index.ts';
import type { CustomSounds } from '../../shared/sounds.ts';
import type { BanRecord, MapSummary, RoomPlayer, RoomState } from '../../shared/types.ts';
import type { Hud, UiActions, UiState } from '../contracts.ts';
import { createAudio } from '../audio/index.ts';
import { levelFor, xpAt } from '../../shared/levels.ts';
import { createUi, useHunterIcons, usePropIcons } from './index.ts';
import { setTauntNames } from './taunts.ts';

const q = new URLSearchParams(location.search);
const scene = q.get('s') ?? 'title';

// ---- backdrops as different as the maps may be
const canvas = document.querySelector('canvas')!;
canvas.width = innerWidth;
canvas.height = innerHeight;
const g = canvas.getContext('2d')!;
const [sky, ground, grain] = ({
  bright: ['#ffffff', '#dfe6ea', 30], night: ['#05070c', '#101418', 14], natural: ['#8fa9c4', '#5b5a3c', 70], poster: ['#2f7f7c', '#e9b23c', 0], red: ['#d6332a', '#d6332a', 0],
} as Record<string, [string, string, number]>)[q.get('bg') ?? 'poster']!;
const fill = g.createLinearGradient(0, 0, 0, canvas.height);
fill.addColorStop(0.45, sky);
fill.addColorStop(0.55, ground);
g.fillStyle = fill;
g.fillRect(0, 0, canvas.width, canvas.height);
if (grain) {
  const img = g.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * grain * 2;
    for (let c = 0; c < 3; c++) img.data[i + c]! += n;
  }
  g.putImageData(img, 0, 0);
}

// ---- made-up state
const person = (id: string, name: string, more: Partial<RoomPlayer> = {}): RoomPlayer => ({
  id, name, avatarUrl: null, kind: 'guest', role: 'prop', alive: true, connected: true, ready: true, prefers: 'any', muted: false, level: more.kind === 'bot' ? 0 : 3, hunter: 'inspector', score: 0, catches: 0, ping: 32, ...more,
});
const imported = (id: string, name: string, more: Partial<MapSummary> = {}): MapSummary => ({
  id, name, tagline: '', description: 'Imported map', imported: true, propCount: 48, ownerId: 'g_me', ...more,
});
const maps = [...BUILTIN_MAPS.map((m) => summarise(m)), imported('m_1', 'Abandoned hospital (photoscanned)', { propCount: 212, suggestedPlayers: [6, 14] }), imported('m_2', 'Bubblegum Bay', { ownerId: 'g_x' })];
const room: RoomState = {
  code: 'K7PQ', hostId: q.has('guest') ? 'g_2' : 'g_me', settings: { ...DEFAULT_SETTINGS, bots: 2, mapId: q.get('map') ?? 'print_works' }, mapId: 'print_works', mapName: 'The Print Works', mode: 'classic', phase: 'lobby', phaseEndsAt: 0, round: 2,
  players: [
    person('g_me', 'Robin', { score: 260, role: scene.startsWith('hunt') || scene === 'blindfold' ? 'hunter' : 'prop' }), person('g_2', 'Sideboard Sid', { ready: false, score: 410, role: 'hunter', catches: 3 }),
    person('d_3', 'WWWWWWWWWWWWWWWWWWWW', { kind: 'discord', alive: false, score: 80 }), person('b_1', 'Comrade Cushion', { kind: 'bot' }), person('b_2', 'Ottoman', { kind: 'bot', role: 'hunter' }),
  ].filter((p) => !scene.startsWith('watch') || p.id !== 'g_me'),
  watchers: scene.startsWith('watch') || q.has('watchers') ? [{ id: scene.startsWith('watch') ? 'g_me' : 'd_8', name: 'Robin', avatarUrl: null, connected: true, muted: false }, { id: 'd_9', name: 'Footstool Fran', avatarUrl: null, connected: true, muted: true }] : [],
};
const hud: Hud = {
  role: 'prop', alive: true, phase: 'hunting', secondsLeft: 143.2, round: 2, rounds: 4, hp: 74, maxHp: 98, propsLeft: 5, huntersLeft: 2,
  prop: { id: 'cafe_table', name: 'Café Table' }, target: 'Filing Cabinet', locked: false, flying: false, decoys: 2, leaflets: 1, tauntIn: 0, megaphoneIn: 0, autoTauntIn: 8,
  blinded: 0, waiting: false, foldedFor: 0, spectating: null, watching: false, pointerLocked: true, fps: 144, ping: 23,
};
const hunter: Partial<Hud> = { role: 'hunter', prop: null, target: null, hp: 24, maxHp: 100, megaphoneIn: 21 };
const game = (h: Partial<Hud> = {}, more: Partial<UiState> = {}): Partial<UiState> => ({ screen: 'game', hud: { ...hud, ...h }, ...more });

/** Musical Chairs, with the music stopping or starting in so many ms. */
const chairs = (h: Partial<Hud>, stops: number, starts: number) => {
  const view: ChairsView = {
    id: 'musical_chairs', endsAt: stops && 100_000 + stops, nextAt: starts && 100_000 + starts,
    seat: stops && h.role !== 'hunter' ? { pos: [0, 0, 0], prop: 'crate' } : null,
  };
  const full: Hud = { ...hud, now: 100_000, mode: 'musical_chairs', modeView: view, ...h };
  return game({ ...full, modeHud: CLIENT_MODES.musical_chairs.hud!(full, view, { selfId: 'g_me', room: null, now: 100_000, phaseEndsAt: 160_000 }) });
};

const scenes: Record<string, Partial<UiState>> = {
  boot: { screen: 'boot' },
  title: { screen: 'title' },
  home: { screen: 'home' },
  empty: { screen: 'home', rooms: [], connection: 'offline' },
  lobby: { screen: 'lobby' },
  loading: { screen: 'loading' },
  prop: game(),
  person: game({ phase: 'hiding', prop: null, secondsLeft: 9 }),
  hunt: game(hunter),
  blindfold: game({ ...hunter, waiting: true, phase: 'hiding', secondsLeft: 18 }),
  hunt_leaflets: game({ ...hunter, blinded: 0.8 }),
  out: game({ alive: false, spectating: 'Sideboard Sid' }),
  fly: game({ flying: true, locked: true, target: null }),
  chairs_hide: chairs({ phase: 'hiding' }, 0, 0),
  chairs_wait: chairs({}, 0, 22_400),
  chairs: chairs({ autoTauntIn: 0, pos: [3.4, 0, 0] }, 11_200, 0),
  chairs_late: chairs({ prop: { id: 'crate', name: 'Crate' }, pos: [0, 0, 0] }, 3200, 0),
  chairs_done: chairs({ autoTauntIn: 0, target: null, pos: [9, 0, 0] }, 6200, 0),
  hunt_chairs: chairs(hunter, 8100, 0),
  hunt_chairs_cover: chairs({ ...hunter, blinded: 1 }, 13_100, 0),
  watch: game({ role: 'spectator', alive: false, watching: true, prop: null, target: null }),
  watch_hiding: game({ role: 'spectator', alive: false, watching: true, prop: null, target: null, phase: 'hiding' }),
  watch_lobby: { screen: 'lobby' },
  won: game({ phase: 'roundEnd' }, { result: { winner: 'props', survivors: ['g_me', 'b_1'], reason: 'time', youWon: true } }),
  lost: game({ phase: 'roundEnd' }, { result: { winner: 'hunters', survivors: [], reason: 'allCaught', youWon: false } }),
  match: game({ phase: 'matchEnd' }, { result: { winner: 'hunters', survivors: [], reason: 'allCaught', youWon: false } }),
  scores: game({}, { scoreboardOpen: true }),
  pause: game({ pointerLocked: false }, { menuOpen: true }),
  chat: game({ pointerLocked: false }, { chatOpen: true }),
  unfocused: game({ pointerLocked: false }),
};

const audio = createAudio();
let sounds: CustomSounds = {};
const ago = (hours: number) => Date.now() - hours * 3600_000;
let bans: BanRecord[] = [
  { id: 'a', playerId: 'g_x1', name: 'Peeking Pete', reason: 'cheating', room: 'K7PQA', at: ago(0.2), server: false, ended: null },
  { id: 'b', playerId: 'd_80351110224678912', name: 'WWWWWWWWWWWWWWWWWWWW', reason: 'host', room: 'M2XAB', at: ago(30), server: true, ended: null },
  { id: 'c', playerId: 'd_80351110224678913', name: 'Ottoman', reason: 'host', room: 'M2XAB', at: ago(50), server: false, ended: { at: ago(49), how: 'room' } },
  { id: 'd', playerId: 'g_x2', name: 'Sideboard Sid', reason: 'cheating', room: 'Q4RST', at: ago(80), server: false, ended: { at: ago(79), how: 'admin' } },
];
const banned = (id: string, change: Partial<BanRecord>) => async () => (bans = bans.map((b) => (b.id === id ? { ...b, ...change } : b)));

const log = (name: string) => (...args: unknown[]) => { (window as any).calls = [...((window as any).calls ?? []), [name, ...args]]; };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const actions: UiActions = {
  admin: {
    bans: async () => bans,
    liftBan: (id) => banned(id, { ended: { at: Date.now(), how: 'admin' } })(),
    extendBan: (id) => banned(id, { ended: null, server: true })(),
    forgetBan: async (id) => (bans = bans.filter((b) => b.id !== id)),
    settings: async () => ({ guests: !current.guestsOff }),
    changeSettings: async (next) => { log('changeServerSettings')(next); await pause(200); current.guestsOff = !next.guests; ui.set({ guestsOff: !next.guests }); return next; },
    sounds: async () => { await pause(150); return sounds; },
    saveSound: async (id, file, progress) => {
      log('saveSound')(id, file.name);
      await audio.checkSound(id, file);
      for (let i = 0; i <= 10; i++) { progress(i / 10); await pause(60); }
      sounds = { ...sounds, [id]: { url: URL.createObjectURL(file), name: file.name, seconds: 2.3, bytes: file.size } };
      audio.setCustomSounds(sounds);
      return sounds;
    },
    nameTaunt: async (id, name) => {
      log('nameTaunt')(id, name);
      sounds = { ...sounds, [id]: { ...sounds[id]!, label: name.trim() || undefined } };
      setTauntNames(sounds);
      return sounds;
    },
    resetSound: async (id) => {
      log('resetSound')(id);
      const { [id]: _, ...rest } = sounds;
      sounds = rest;
      audio.setCustomSounds(sounds);
      setTauntNames(sounds);
      return sounds;
    },
  },
  playAsGuest: async (name) => { log('playAsGuest')(name); await pause(200); if (name === 'taken') throw new Error('Somebody is already using that name.'); ui.set({ screen: 'home' }); },
  loginDiscord: log('loginDiscord'), logout: async () => ui.set({ screen: 'title' }), refreshRooms: async () => { await pause(300); },
  quickPlay: log('quickPlay'), createRoom: (s) => { log('createRoom')(s); ui.set({ screen: 'lobby' }); }, joinRoom: log('joinRoom'), watchRoom: log('watchRoom'), leaveRoom: () => ui.set({ screen: 'home' }),
  updateRoom: (s) => { log('updateRoom')(s); const now = { ...current.room!, settings: { ...current.room!.settings, ...s } }; current.room = now; ui.set({ room: now }); },
  prefer: (role) => { log('prefer')(role); const now = { ...current.room!, players: current.room!.players.map((p) => (p.id === 'g_me' ? { ...p, prefers: role } : p)) }; current.room = now; ui.set({ room: now }); },
  toggleMic: log('toggleMic'),
  pickHunter: (id) => { log('pickHunter')(id); current.progress = { ...current.progress!, hunter: id }; ui.set({ progress: current.progress }); },
  setReady: log('setReady'), startMatch: () => ui.set({ screen: 'loading' }), kick: log('kick'), ban: log('ban'), unban: log('unban'), makeHost: log('makeHost'), matchControl: log('matchControl'), modeAction: log('modeAction'),
  mute: (id, muted) => { log('mute')(id, muted); const now = { ...current.room!, players: current.room!.players.map((p) => (p.id === id ? { ...p, muted } : p)) }; current.room = now; ui.set({ room: now }); },
  chat: (t) => { log('chat')(t); ui.chat('g_me', 'Robin', t); },
  importMap: async (file, name, progress) => {
    log('importMap')(file.name, name);
    for (let i = 0; i <= 10; i++) { progress(i / 10); await pause(60); }
    if (name === 'broken') throw new Error('That file has no floor to stand on.');
    const summary = imported(`m_${Date.now()}`, name);
    current.maps = [...current.maps!, summary];
    ui.set({ maps: current.maps });
    return { summary, warnings: ['No PROP_ objects were found, so the game added its own furniture.'] };
  },
  deleteMap: async (id) => { log('deleteMap')(id); current.maps = current.maps!.filter((m) => m.id !== id); ui.set({ maps: current.maps }); },
  openAssets: async () => {
    await pause(400);
    const names = ['Chair', 'Filing cabinet', 'Oil drum', 'Potted palm', 'Traffic cone', 'Crate', 'Radiator', 'Desk lamp with a very long name', 'World'];
    const picture = (id: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect x="3" y="2" width="4" height="7" fill="hsl(${id * 40} 45% 45%)"/></svg>`)}`;
    return {
      sheet: {
        assets: names.map((name, id) => ({ id, name, nodes: Array.from({ length: 1 + (id * 5) % 13 }, (_, i) => id + i * 100), marked: id < 3 })),
        size: (id) => (id === 8 ? [60, 9, 48] : [0.6 + id * 0.1, 1, 0.6]), picture, dispose: log('disposeAssets'),
      },
      choices: { on: [5], off: [1] },
    };
  },
  savePropChoices: async (id, choices) => {
    log('savePropChoices')(id, choices);
    await pause(500);
    return { summary: current.maps!.find((m) => m.id === id)!, warnings: ['The map has only 12 props, so hiding will be hard. Forty or more is better.'] };
  },
  changeSettings: (p) => { log('changeSettings')(p); current.settings = { ...current.settings!, ...p }; ui.set({ settings: current.settings }); },
  resume: () => { log('resume')(); ui.set({ menuOpen: false, hud: { ...hud, pointerLocked: true } }); },
  setChatOpen: (open) => { log('setChatOpen')(open); ui.set({ chatOpen: open }); },
};

const ui = createUi(document.querySelector('#ui')!, actions, audio);
usePropIcons(() => `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 3h8v1H1zM4 4h2v5H4z" fill="#7a4a2b"/></svg>')}`);
useHunterIcons((id) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M4 1h2v2H4zM3 3h4v4H3zM3 7h1v2H3zM6 7h1v2H6z" fill="hsl(${id.length * 40} 50% 40%)"/></svg>`)}`);
// ?xp=260 sets the experience, and the round before gave 85 of it.
const xp = Number(q.get('xp') ?? 260);
const current: Partial<UiState> = {
  progress: {
    xp, hunter: levelFor(xp) > 1 ? 'gander' : 'inspector',
    gain: { total: 85, parts: [{ why: 'part', xp: 20 }, { why: 'win', xp: 30 }, { why: 'hiding', xp: 25 }, { why: 'taunt', xp: 10 }], limit: xp < xpAt(2) ? 'bots' : null },
  },
  connection: 'online', me: { id: 'g_me', name: 'Robin', avatarUrl: null, kind: q.has('guest') ? 'guest' : 'discord' }, discordEnabled: !q.has('nodiscord'), guestsOff: q.has('guestsoff'), admin: q.has('admin'), maps, room,
  rooms: [
    { code: 'K7PQ', hostName: 'Sideboard Sid', mapName: 'The Print Works', players: 5, maxPlayers: 12, phase: 'lobby', allowSpectators: false, watchers: 0, mode: 'classic' },
    { code: 'M2XA', hostName: 'Ottoman', mapName: 'Abandoned hospital (photoscanned)', players: 12, maxPlayers: 12, phase: 'hunting', allowSpectators: true, watchers: 2, mode: 'outbreak' },
  ],
  settings: { sensitivity: 1, invertY: false, fov: 75, quality: 'medium', master: 0.8, sfx: 0.8, music: 0.5, showFps: true, voice: 1, voiceMode: 'push', voiceMic: false },
  voice: { support: 'yes', mic: 'on', talking: false, hold: true, speakers: ['Sideboard Sid'], heard: 1, sent: 0, played: 0, peak: 0 },
  bans: q.has('host') ? [{ id: 'g_7', name: 'Rude Ottoman', reason: 'host' }, { id: 'g_8', name: 'Peeking Pouffe', reason: 'cheating' }] : [],
  ...scenes[scene],
};
// ?s=pause&host opens the host menu as it is during a match.
if (current.screen === 'game') current.room = { ...room, phase: 'hunting' };
ui.set(current);
if (q.has('host')) ui.openHostMenu();
ui.chat('g_2', 'Sideboard Sid', 'that lamp was not there before');
ui.chat(null, '', 'Ottoman joined the room.');
if (current.screen === 'game') { ui.feed('Sideboard Sid stamped Comrade Cushion (Teapot)'); ui.feed('Ottoman stamped an innocent barrel'); }
if (q.has('toast')) ui.toast('Invite link copied.', 'good');
Object.assign(window, { ui, hud });
