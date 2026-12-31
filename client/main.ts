// Joins the renderer, interface, sound and network into the running client.
import { BUILTIN_MAPS, builtinMap } from '../shared/maps/index.ts';
import { isImportId } from '../shared/packs.ts';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import { sizeProblem, type CustomSounds } from '../shared/sounds.ts';
import type { Identity, MapSummary, RoomState, RoomSummary } from '../shared/types.ts';
import { watchCovers } from './anticheat/covers.ts';
import { createAudio } from './audio/index.ts';
import type { ClientSettings, UiActions, UiState, VoiceView } from './contracts.ts';
import { Game } from './game/game.ts';
import { createInput, type Action } from './game/input.ts';
import { createTouchControls } from './game/touch.ts';
import { createMapLoader } from './game/maps.ts';
import { namesSpeaker } from './game/names.ts';
import { loadSettings, sanitiseSettings, saveSettings } from './game/settings.ts';
import { api, mapFileUrl } from './net/api.ts';
import { wantsLite } from './net/packs.ts';
import { ServerClock } from './net/clock.ts';
import { createConnection } from './net/connection.ts';
import { createRenderer } from './render/index.ts';
import { createUi, useHunterIcons, usePropIcons } from './ui/index.ts';
import { stageRect } from './ui/stage-view.ts';
import { setTauntNames } from './ui/taunts.ts';
import { createVoice } from './voice/index.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const root = document.querySelector<HTMLElement>('#ui')!;

const ROOM_KEY = 'propergander.room';
const WATCH_KEY = 'propergander.watch';
const ROOMS_REFRESH_MS = 5000;

// ------------------------------------------------------------------- state

let settings: ClientSettings = loadSettings();
let me: Identity | null = null;
let selfId = '';
let room: RoomState | null = null;
let maps: MapSummary[] = [];
let rooms: RoomSummary[] = [];
let screen: UiState['screen'] = 'boot';
let menuOpen = false;
let chatOpen = false;
let scoreboardOpen = false;
let result: UiState['result'] = null;
let progress: NonNullable<UiState['progress']> | null = null;
/** Room to enter as soon as the server says hello: a share link, or the room a dropped connection left. */
let wantRoom: string | null = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? null;
/** Enter it as a spectator. */
let wantWatch = new URLSearchParams(location.search).has('watch');
/** What the renderer shows while no game runs. It begins with the menu's scene by itself. */
let showcased: string | null = 'menu';
let music: 'menu' | 'hiding' | 'hunting' | 'none' | null = null;
let toldToTurn = false;

// ----------------------------------------------------------------- modules

const audio = createAudio();
const renderer = createRenderer(canvas);
const clock = new ServerClock();

const connection = createConnection({
  clock,
  onMessage,
  onBinary: (data) => voice.receive(data),
  onState: (state) => {
    ui.set({ connection: state });
    if (state !== 'online' && room) {
      // The round cannot go on without the server; come back to the room when it answers again.
      wantRoom = room.code;
      wantWatch = isWatching();
      setRoom(null);
    }
  },
});

const voice = createVoice({
  send: (frame) => connection.sendBinary(frame),
  active: () => room !== null,
  // A touch screen has no key to hold, so there the microphone opens by itself.
  mode: () => (touch.on ? 'open' : settings.voiceMode),
  volume: () => settings.voice * settings.master,
  onChange: showVoice,
});

const isWatching = () => room?.watchers.some((w) => w.id === selfId) ?? false;

/** What the interface shows of voice chat. A hidden player of the other side is heard but never named. */
function showVoice(): void {
  const state = voice.state();
  const mine = room?.players.find((p) => p.id === selfId)?.role;
  const watching = isWatching();
  const speakers: string[] = [];
  for (const s of state.speakers) {
    const w = room?.watchers.find((q) => q.id === s.id);
    if (w) speakers.push(w.name);
    const p = room?.players.find((q) => q.id === s.id);
    if (p && namesSpeaker(mine, watching, room?.settings.hideProps ?? true, { role: p.role, flat: s.flat })) speakers.push(p.name);
  }
  const view: VoiceView = {
    support: state.support, mic: state.mic, talking: state.talking, hold: !touch.on && settings.voiceMode === 'push',
    speakers, heard: state.speakers.length, sent: state.sent, played: state.played, peak: Math.round(state.peak * 1000) / 1000,
  };
  ui.set({ voice: view });
}

function send(msg: ClientMsg): boolean {
  return connection.send(msg);
}

/** For things the player asked for: says so when it cannot be sent. */
function request(msg: ClientMsg): void {
  if (send(msg)) return;
  audio.play('ui_error');
  ui.toast('Not connected to the Ministry. Trying again.', 'bad');
}

const actions: UiActions = {
  admin: {
    bans: api.bans, liftBan: api.liftBan, extendBan: api.extendBan, forgetBan: api.forgetBan,
    settings: api.serverSettings,
    async changeSettings(next) {
      const now = await api.changeServerSettings(next);
      await refreshSignIn();
      return now;
    },
    sounds: refreshSounds,
    async saveSound(id, file, onProgress) {
      const problem = sizeProblem(id, file.size);
      if (problem) throw new Error(problem);
      await audio.checkSound(id, file);
      return useSounds(await api.saveSound(id, file, onProgress));
    },
    nameTaunt: async (id, name) => useSounds(await api.nameTaunt(id, name)),
    resetSound: async (id) => useSounds(await api.resetSound(id)),
  },
  async playAsGuest(name) {
    try {
      me = (await api.guest(name)).identity;
    } catch (err) {
      // Guests may have been turned off since this page was opened.
      await refreshSignIn();
      throw err;
    }
    ui.set({ admin: false });
    enterHome();
  },
  loginDiscord() {
    // A guest may do this from inside a room, and comes back to it.
    wantRoom ??= room?.code ?? null;
    if (wantRoom) sessionStorage.setItem(ROOM_KEY, wantRoom);
    if (wantRoom && wantWatch) sessionStorage.setItem(WATCH_KEY, '1');
    // The server brings the player back to /?room=CODE, so an invite survives signing in.
    location.href = wantRoom ? `/api/auth/discord?room=${encodeURIComponent(wantRoom)}` : '/api/auth/discord';
  },
  async logout() {
    connection.stop();
    wantRoom = null;
    setRoom(null);
    try {
      await api.logout();
    } finally {
      me = null;
      selfId = '';
      progress = null;
      ui.set({ me: null, progress, admin: false });
      updateScreen();
    }
  },
  refreshRooms,
  quickPlay: () => request({ t: 'quick' }),
  createRoom: (s) => request({ t: 'create', settings: s }),
  joinRoom: (code) => request({ t: 'join', code: code.trim().toUpperCase() }),
  watchRoom(code) {
    const clean = code.trim().toUpperCase();
    if (me?.kind === 'discord') return request({ t: 'watch', code: clean });
    // Sign in first; the player comes back to this room as a spectator.
    wantRoom = clean;
    wantWatch = true;
    actions.loginDiscord();
  },
  leaveRoom: () => {
    wantRoom = null;
    request({ t: 'leave' });
  },
  updateRoom: (s) => request({ t: 'settings', settings: s }),
  setReady: (ready) => request({ t: 'ready', ready }),
  prefer: (role) => request({ t: 'prefer', role }),
  pickHunter: (id) => request({ t: 'hunter', id }),
  startMatch: () => request({ t: 'start' }),
  kick: (id) => request({ t: 'kick', id }),
  ban: (id) => request({ t: 'ban', id }),
  unban: (id) => request({ t: 'unban', id }),
  mute: (id, muted) => request({ t: 'mute', id, muted }),
  makeHost: (id) => request({ t: 'makeHost', id }),
  matchControl: (what, round) => request({ t: 'matchControl', what, round }),
  modeAction: (msg) => void send({ ...msg, t: 'mode' }),
  chat: (text) => {
    const trimmed = text.trim();
    if (trimmed) request({ t: 'chat', text: trimmed });
  },
  async importMap(file, name, onProgress) {
    const out = await api.importMap(file, name, onProgress);
    void refreshMaps();
    return out;
  },
  async deleteMap(id) {
    await api.deleteMap(id);
    await refreshMaps();
  },
  async openAssets(id) {
    const [sheet, choices] = await Promise.all([renderer.loadAssets(mapFileUrl(id)), api.propChoices(id)]);
    return { sheet, choices };
  },
  async savePropChoices(id, choices) {
    const out = await api.savePropChoices(id, choices);
    await refreshMaps();
    return out;
  },
  changeSettings(patch) {
    settings = sanitiseSettings({ ...settings, ...patch }, settings);
    saveSettings(settings);
    applySettings();
    ui.set({ settings });
    // Another quality may want the other version of a packed map.
    if (patch.quality && room?.phase === 'lobby' && !isImportId(room.settings.mapId)) mapLoader.prefetch(room.settings.mapId);
  },
  resume() {
    setMenu(false);
    input.requestLock();
  },
  setChatOpen,
  toggleMic() {
    const on = voice.state().mic !== 'on' && voice.state().mic !== 'asking';
    actions.changeSettings({ voiceMic: on });
    if (!on) return voice.micOff();
    void voice.micOn().then(() => {
      const { mic } = voice.state();
      if (mic === 'blocked') ui.toast('The browser did not allow the microphone. Allow it for this site in the address bar, then try again.', 'bad');
      else if (mic === 'missing') ui.toast('No microphone was found on this device.', 'bad');
    });
  },
};

const ui = createUi(root, actions, audio);

function onAction(action: Action): void {
  switch (action.a) {
    case 'scoreboard':
      if (room && scoreboardOpen !== action.open) {
        scoreboardOpen = action.open;
        ui.set({ scoreboardOpen });
      }
      return;
    case 'menu':
      if (chatOpen) setChatOpen(false);
      else if (screen === 'game') {
        if (menuOpen) actions.resume();
        else setMenu(true);
      }
      return;
    case 'talk':
      voice.talk(action.held);
      return;
    case 'host':
      if (screen !== 'game' || room?.hostId !== selfId) return;
      setMenu(true);
      ui.openHostMenu();
      input.releaseLock();
      return;
    case 'chat':
      // The key only arrives here while chat is shut; the on-screen button also puts it away.
      if (room) setChatOpen(!chatOpen);
      return;
    default:
      game.action(action);
  }
}

// On-screen controls for phones and tablets. They sit under the interface, so they are made after it.
const touch = createTouchControls({ root, onAction, closeChat: () => setChatOpen(false) });

const input = createInput({
  canvas,
  touch,
  active: () => screen === 'game' && !menuOpen && !chatOpen,
  onLockChange(locked) {
    // Esc gives the pointer back; unless the player was only typing, that means the menu.
    if (locked) setMenu(false);
    else if (screen === 'game' && !chatOpen) setMenu(true);
  },
  onAction,
});

const mapLoader = createMapLoader({
  nameOf: (id) => maps.find((m) => m.id === id)?.name ?? room?.mapName ?? 'Imported map',
  lite: () => wantsLite(settings.quality),
  onDownload: (download) => ui.set({ download }),
});

const game = new Game({
  renderer, audio, ui, input, clock, send, voice,
  settings: () => settings,
  selfId: () => selfId,
  room: () => room,
  loadMap: mapLoader.load,
});
usePropIcons((id) => renderer.propIcon(game.currentMap, id));
useHunterIcons((id) => renderer.hunterIcon(id));
watchCovers({ view: canvas, root, active: () => screen === 'game', report: (what) => send({ t: 'tampered', what }) });

// ------------------------------------------------------------------ screens

function setMenu(open: boolean): void {
  if (menuOpen === open) return;
  menuOpen = open;
  ui.set({ menuOpen });
}

function setChatOpen(open: boolean): void {
  if (chatOpen === open) return;
  chatOpen = open;
  ui.set({ chatOpen });
}

function applySettings(): void {
  renderer.setQuality(settings.quality);
  audio.setVolumes({ master: settings.master, sfx: settings.sfx, music: settings.music });
}

function setMusic(track: NonNullable<typeof music>): void {
  if (track === music) return;
  music = track;
  audio.music(track);
}

function updateScreen(): void {
  let next: UiState['screen'];
  if (!me) next = 'title';
  else if (!room) next = 'home';
  else if (room.phase === 'lobby') next = 'lobby';
  // Whoever loads first waits on the loading screen until the round begins.
  else if (!game.ready || game.currentPhase === 'loading') next = room.phase === 'matchEnd' ? 'lobby' : 'loading';
  else next = 'game';

  if (next !== screen) {
    const wasGame = screen === 'game';
    screen = next;
    if (wasGame) setMenu(false);
    // The pointer stays held while the next round loads, so play carries straight on.
    if (next !== 'game' && next !== 'loading') input.releaseLock();
    if (next !== 'game' && next !== 'lobby') setChatOpen(false);
    ui.set({ screen, ...(next !== 'game' && { hud: null }) });
    if (next === 'game' && touch.on && !toldToTurn && innerHeight > innerWidth && innerWidth < 600) {
      toldToTurn = true;
      ui.toast('Turn your phone sideways for a wider view.');
    }
  }

  if (screen === 'game') {
    const phase = game.currentPhase;
    setMusic(phase === 'hiding' ? 'hiding' : phase === 'hunting' ? 'hunting' : 'none');
  } else {
    setMusic('menu');
    showBackdrop();
  }
}

/** Behind the lobby: the room's map when it is a built-in one, else the first. Behind the main menu: its own scene. */
function showBackdrop(): void {
  if (screen === 'loading') return;
  const map = room ? builtinMap(room.settings.mapId) ?? BUILTIN_MAPS[0]! : null;
  const id = map?.id ?? 'menu';
  if (id === showcased) return;
  showcased = id;
  renderer.showcase(map && { def: map }).catch((err) => console.error(err));
}

function setRoom(next: RoomState | null): void {
  const had = room;
  room = next;
  if (!next) {
    voice.leave();
    game.reset();
    result = null;
    scoreboardOpen = false;
    ui.set({ room: null, bans: [], result, scoreboardOpen });
    if (had) history.replaceState(null, '', location.pathname);
  } else {
    game.onRoom(next);
    if (next.phase !== 'roundEnd' && next.phase !== 'matchEnd' && result) {
      result = null;
      ui.set({ result });
    }
    ui.set({ room: next });
    // Imported and packed maps can be large: fetch them while everyone is still in the lobby.
    const { mapId } = next.settings;
    if (next.phase === 'lobby' && mapId !== had?.settings.mapId) mapLoader.prefetch(mapId);
    // The host chose another map during the match: fetch it once this round is over, while the result is on screen.
    if (next.phase === 'roundEnd' && mapId !== next.mapId && (had?.phase !== 'roundEnd' || mapId !== had.settings.mapId)) mapLoader.prefetch(mapId);
    // A page that is loaded again comes back the same way, playing or watching.
    const address = `?room=${encodeURIComponent(next.code)}${isWatching() ? '&watch' : ''}`;
    if (location.search !== address) history.replaceState(null, '', location.pathname + address);
  }
  updateScreen();
}

// ----------------------------------------------------------------- network

function onMessage(msg: ServerMsg): void {
  switch (msg.t) {
    case 'welcome':
      keepSoundsFresh();
      selfId = msg.id;
      if (wantRoom) send({ t: wantWatch ? 'watch' : 'join', code: wantRoom });
      wantRoom = null;
      wantWatch = false;
      break;
    case 'pong':
      break;
    case 'room':
      setRoom(msg.room);
      break;
    case 'bans':
      ui.set({ bans: msg.bans });
      break;
    case 'left':
      wantRoom = null;
      setRoom(null);
      if (msg.reason === 'kicked') ui.toast('The host removed you from the room. You can come back in a minute.', 'bad');
      else if (msg.reason === 'banned') ui.toast('The host banned you from the room.', 'bad');
      // For 'cheating' the alarm has already said it, much louder.
      else if (msg.reason === 'spectators_off') ui.toast('The host turned spectators off, so you have left the room. You can still join it to play.', 'info');
      else if (msg.reason === 'server') ui.toast('The admin banned you from this server.', 'bad');
      else if (msg.reason === 'closed') ui.toast('The room was closed.', 'info');
      void refreshRooms();
      break;
    case 'progress':
      // Picking a hunter must not clear away what the last round gave.
      progress = { ...msg.progress, gain: msg.progress.gain ?? (result ? progress?.gain ?? null : null) };
      ui.set({ progress });
      break;
    case 'round':
      keepSoundsFresh();
      result = null;
      if (progress?.gain) progress = { ...progress, gain: null };
      ui.set({ result, progress });
      // The round's map takes the place of the menu backdrop in the renderer.
      showcased = null;
      void game.onRound(msg).then(updateScreen);
      updateScreen();
      break;
    case 'phase':
      game.onPhase(msg);
      updateScreen();
      break;
    case 'snap':
      game.onSnap(msg);
      break;
    case 'roundEnd': {
      const role = game.currentRole;
      // A game mode may name the winners one by one, and word the result itself.
      const youWon = msg.winners ? msg.winners.includes(selfId)
        : role === 'prop' ? msg.winner === 'props' : role === 'hunter' && msg.winner === 'hunters';
      const reason = msg.text ?? {
        time: 'Time ran out with furniture still at large.',
        allCaught: 'Every last prop was stamped.',
        huntersOut: 'The hunters stamped themselves out of a job.',
        left: 'The other side left the building.',
        mode: '',
      }[msg.reason];
      result = { winner: msg.winner, survivors: msg.survivors, reason, youWon, ...(msg.headline && { headline: msg.headline }) };
      ui.set({ result });
      if (role !== 'spectator') audio.play(youWon ? 'win' : 'lose');
      break;
    }
    case 'cheater':
      audio.play('cheater');
      ui.cheater(msg.name, msg.id === selfId);
      break;
    case 'chat':
      ui.chat(msg.from, msg.name, msg.text, msg.aside);
      break;
    case 'error':
      audio.play('ui_error');
      ui.toast(msg.message, 'bad');
      if (msg.code === 'not_signed_in') {
        connection.stop();
        me = null;
        ui.set({ me: null, admin: false });
        setRoom(null);
        // Perhaps the admin turned guests off; then the title screen must ask for Discord.
        void refreshSignIn();
      } else if (msg.code === 'replaced' || msg.code === 'version') {
        // Open in another tab, or this page is out of date: do not fight over the seat.
        connection.stop();
        setRoom(null);
      } else if (msg.code === 'no_room' || msg.code === 'room_full' || msg.code === 'banned' || msg.code === 'kicked' || msg.code === 'locked') {
        history.replaceState(null, '', location.pathname);
      } else if (!room && (msg.code === 'discord_only' || msg.code === 'no_spectators')) {
        history.replaceState(null, '', location.pathname);
      }
      break;
  }
}

/** Learns again which ways of signing in the server offers. */
async function refreshSignIn(): Promise<void> {
  try {
    const { discordEnabled, guestsOff } = await api.me();
    ui.set({ discordEnabled, guestsOff: guestsOff === true });
  } catch {
    // Kept as it was.
  }
}

async function refreshRooms(): Promise<void> {
  try {
    rooms = await api.rooms();
    ui.set({ rooms });
  } catch {
    // The connection badge already says so.
  }
}

async function refreshMaps(): Promise<void> {
  try {
    maps = await api.maps();
    ui.set({ maps });
  } catch {
    // Kept as it was.
  }
}

function useSounds(sounds: CustomSounds): CustomSounds {
  audio.setCustomSounds(sounds);
  setTauntNames(sounds);
  return sounds;
}

async function refreshSounds(): Promise<CustomSounds> {
  return useSounds(await api.sounds());
}

/** Picks up what the admin changed meanwhile. Without an answer, the sounds stay as they were. */
const keepSoundsFresh = () => void refreshSounds().catch(() => {});

function enterHome(): void {
  ui.set({ me });
  updateScreen();
  connection.start();
  void refreshRooms();
  void refreshMaps();
}

async function boot(): Promise<void> {
  const stored = sessionStorage.getItem(ROOM_KEY);
  sessionStorage.removeItem(ROOM_KEY);
  wantRoom ??= stored;
  if (sessionStorage.getItem(WATCH_KEY) && wantRoom === stored) wantWatch = true;
  sessionStorage.removeItem(WATCH_KEY);
  for (let wait = 1000; ; wait = Math.min(wait * 2, 8000)) {
    try {
      const res = await api.me();
      ui.set({ discordEnabled: res.discordEnabled, guestsOff: res.guestsOff === true, admin: res.admin === true });
      if (new URLSearchParams(location.search).get('error') === 'discord') {
        ui.toast(`Discord sign-in did not work. ${res.guestsOff ? 'Try again.' : 'You can still play as a guest.'}`, 'bad');
        history.replaceState(null, '', location.pathname);
      }
      me = res.identity;
      break;
    } catch {
      ui.set({ connection: 'offline' });
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  if (me) enterHome();
  else {
    void refreshMaps();
    updateScreen();
  }
}

// -------------------------------------------------------------------- loop

applySettings();
ui.set({
  screen, connection: 'offline', me, discordEnabled: false, rooms, maps, room, bans: [], hud: null,
  scoreboardOpen, menuOpen, chatOpen, settings, result,
});

let micTried = false;
const unlock = () => {
  audio.unlock();
  voice.unlock();
  // A microphone left on last time comes back by itself, but only where the browser will not ask again.
  if (micTried || !settings.voiceMic || voice.state().support !== 'yes') return;
  micTried = true;
  navigator.permissions?.query({ name: 'microphone' as PermissionName })
    .then((p) => { if (p.state === 'granted' && voice.state().mic === 'off') void voice.micOn(); })
    .catch(() => {});
};
window.addEventListener('pointerdown', unlock, { once: true });
window.addEventListener('keydown', unlock, { once: true });
// Phones only let sound begin when a finger is lifted, not when it lands.
window.addEventListener('touchend', unlock, { passive: true });
window.addEventListener('click', unlock, { passive: true });
window.addEventListener('resize', () => renderer.resize());
// Turning a phone, or its browser bars sliding away, does not always count as a resize.
window.visualViewport?.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => setTimeout(() => renderer.resize(), 300));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && screen === 'home') void refreshRooms();
});
setInterval(() => {
  if (screen === 'home' && !document.hidden) void refreshRooms();
}, ROOMS_REFRESH_MS);
setInterval(() => { if (room) showVoice(); }, 500);

let last = performance.now();
function tick(time: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, Math.max(0, (time - last) / 1000));
  last = time;
  const hud = screen === 'game' ? game.frame(dt) : null;
  touch.draw(hud, { menuOpen, chatOpen, scoreboardOpen, over: result !== null });
  if (hud) ui.set({ hud });
  else {
    renderer.renderIdle(dt, stageRect(root));
    voice.place(null);
  }
}
requestAnimationFrame(tick);

keepSoundsFresh();
void boot();
