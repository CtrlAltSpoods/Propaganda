/** Interfaces between client modules. CONTRACT FILE. */
import type {
  ActiveProp, Ban, BanRecord, Decoy, Identity, LoadedMap, MapAsset, MapSummary, Phase, PropChoices, Role, RolePreference, RoomSettings, RoomState,
  RoomSummary, ServerSettings, Vec3,
} from '../shared/types.ts';
import type { CollisionWorld } from '../shared/physics/contract.ts';
import type { Progress } from '../shared/levels.ts';
import type { ModeId, ModeView } from '../shared/modes/index.ts';
import type { ClientMsg, GameEvent } from '../shared/protocol.ts';
import type { ModeHud, PlacedMark } from './modes/api.ts';
import type { CustomSounds, SoundId } from '../shared/sounds.ts';

// ------------------------------------------------------------------ render
// client/render/index.ts: export function createRenderer(canvas: HTMLCanvasElement): GameRenderer

export interface RenderPlayer {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
  role: Role;
  /** Prop id, or null to draw a person. */
  prop: string | null;
  /** For hunters: the model they chose, an id from shared/hunters.ts. Absent, or without a model, means the default. */
  hunter?: string;
  moving: boolean;
  grounded: boolean;
  /** The local player in first person is not drawn (its view model is). */
  isSelf: boolean;
  /** Name tag above the head: see client/game/names.ts. */
  showName: boolean;
}

/** The camera of a spectator or a flying prop, drawn as a little video camera. */
export interface RenderCamera {
  id: string;
  name: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
}

/** Prop Heist: a golden egg on its cushion. */
export interface RenderEgg {
  id: number;
  pos: Vec3;
  /** It rocks: someone near by is stealing it. */
  busy: boolean;
}

export interface Frame {
  /** Seconds since the previous frame. */
  dt: number;
  /** Final camera placement; collision is already handled. fov in degrees. */
  camera: { pos: Vec3; yaw: number; pitch: number; fov: number };
  players: RenderPlayer[];
  decoys: Decoy[];
  /** Flying cameras other than the viewer's own. Hunters get none. */
  cameras?: RenderCamera[];
  /** Prop Heist only. */
  eggs?: RenderEgg[];
  /** Real prop the player can turn into: outline it. -1 = none. */
  highlightProp: number;
  /** Set when what is marked is a disguised player or a decoy, which must look the same as marking the object. */
  highlightAt?: { prop: string; pos: Vec3; yaw: number };
  /** Draw the hunter's first-person stamp gun. */
  viewModel: boolean;
}

/** A part of the page, in CSS pixels from its top left corner. */
export interface ScreenBox { x: number; y: number; width: number; height: number }

export type Quality = 'low' | 'medium' | 'high';

export interface GameRenderer {
  /** Replaces the current map; resolves when it is ready to be seen. */
  loadMap(map: LoadedMap, active: ActiveProp[]): Promise<void>;
  /** Slow flight around a map, behind the lobby. null shows the main menu's own scene. */
  showcase(map: LoadedMap | null): Promise<void>;
  render(frame: Frame): void;
  /** Draws the showcase or the menu scene when no game is running. The menu scene is fitted into `view`, else the whole screen. */
  renderIdle(dt: number, view?: ScreenBox | null): void;
  event(event: GameEvent, selfId: string): void;
  setQuality(q: Quality): void;
  resize(): void;
  /** Small picture of a prop for the interface (data URL, cached). */
  propIcon(map: LoadedMap | null, propId: string): string;
  /** Small picture of a hunter model from shared/hunters.ts (data URL, cached). '' when it cannot be drawn. */
  hunterIcon(id: string): string;
  /** Opens an imported map's file to list and picture its assets, apart from any map being played. */
  loadAssets(glbUrl: string): Promise<AssetSheet>;
  stats(): { fps: number; drawCalls: number; triangles: number };
}

/** The assets of one imported map. Holds its models in memory until disposed. */
export interface AssetSheet {
  assets: MapAsset[];
  /** Full extents in metres of one copy, or null when it cannot be measured. */
  size(id: number): Vec3 | null;
  /** Square picture as a data URL, drawn when first asked for. `turn` in radians. '' when there is none. */
  picture(id: number, turn?: number): string;
  dispose(): void;
}

// client/render/glb.ts: export function loadGlbVisual(url: string, renderer?: WebGLRenderer, choices?: PropChoices): Promise<GlbVisual>
export interface GlbVisual {
  /** Everything visible that is not a prop or a marker. */
  scenery: import('three').Object3D;
  /** Visual for each custom PropDef.glbNode: base at the origin, front +Z. */
  props: Map<string, import('three').Object3D>;
}

// ------------------------------------------------------------------- audio
// client/audio/index.ts: export function createAudio(): AudioEngine   (all sounds synthesised, no files)

export type Sfx =
  | 'ui_hover' | 'ui_click' | 'ui_error' | 'countdown' | 'round_start' | 'hunt_start'
  | 'win' | 'lose' | 'shot' | 'shot_wrong' | 'hit' | 'hurt' | 'caught' | 'hunter_down'
  | 'disguise' | 'decoy' | 'decoy_break' | 'leaflets' | 'megaphone' | 'footstep' | 'jump' | 'land' | 'lock' | 'cheater' | 'music_stop' | 'egg';

export interface AudioEngine {
  /** Call from the first user gesture. */
  unlock(): void;
  setVolumes(v: { master: number; sfx: number; music: number }): void;
  setListener(pos: Vec3, yaw: number): void;
  /** Suits sounds to the map; the world lets walls muffle and rooms echo. Pass null before the world is disposed. */
  setMap(map: LoadedMap | null, world?: Pick<CollisionWorld, 'raycast'>): void;
  play(name: Sfx, pos?: Vec3): void;
  /** One of TAUNT_COUNT comic taunts, 0-based. */
  taunt(id: number, pos: Vec3): void;
  music(track: 'menu' | 'hiding' | 'hunting' | 'none'): void;
  /** The tune of Musical Chairs, which takes the music's place while it is on. `ready` prepares it, so that it can start on time. */
  tune(state: 'ready' | 'on' | 'off'): void;
  /** The admin's own sounds. Each plays once it has loaded; until then, or if it cannot, the default does. */
  setCustomSounds(sounds: CustomSounds): void;
  /** Rejects, with a message fit to show, a file that this browser cannot play or that does not suit the sound. */
  checkSound(id: SoundId, file: Blob): Promise<void>;
  /**
   * Plays one sound on its own, as loud as in the game, in place of the music.
   * Resolves when it ends or is stopped; rejects when it cannot be played.
   */
  audition(id: SoundId, custom: boolean): Promise<void>;
  stopAudition(): void;
}

export const TAUNT_NAMES = [
  'Bugle', 'Squeak', 'Honk', 'Slide Whistle', 'Announcement', 'Cuckoo', 'Rattle', 'Tuba',
] as const;

// ---------------------------------------------------------------------- ui
// client/ui/index.ts: export function createUi(root: HTMLElement, actions: UiActions, audio: AudioEngine): Ui

export interface ClientSettings {
  sensitivity: number; // 0.2 - 3
  invertY: boolean;
  fov: number; // 60 - 100
  quality: Quality;
  master: number; // 0 - 1
  sfx: number;
  music: number;
  showFps: boolean;
  /** How loud other players' voices are, 0 - 1. */
  voice: number;
  /** push: the microphone is sent while the talk key is held. open: whenever the player speaks. */
  voiceMode: 'push' | 'open';
  /** The player turned their microphone on, so it comes on again next time where the browser allows. */
  voiceMic: boolean;
}

/** Voice chat as the interface shows it. */
export interface VoiceView {
  /** insecure: the page is not on HTTPS, where browsers give no microphone. old: the browser lacks what voice needs. */
  support: 'yes' | 'insecure' | 'old';
  mic: 'off' | 'asking' | 'on' | 'blocked' | 'missing';
  /** This player's voice is being sent. */
  talking: boolean;
  /** The talk key must be held to speak. */
  hold: boolean;
  /** Names of those who can be heard and may be named: never a hidden player of the other side. */
  speakers: string[];
  /** How many voices can be heard, named or not. */
  heard: number;
  /** Voice packets sent and played, for tests. */
  sent: number;
  played: number;
  /** The loudest sample decoded so far, 0 - 1. */
  peak: number;
}

export interface Hud {
  role: Role;
  alive: boolean;
  phase: Phase;
  secondsLeft: number;
  round: number;
  rounds: number;
  hp: number;
  maxHp: number;
  propsLeft: number;
  huntersLeft: number;
  /** Current disguise, or null. */
  prop: { id: string; name: string } | null;
  /** The prop under the crosshair that can be copied. */
  target: string | null;
  locked: boolean;
  /** A prop whose disguise is pinned while they fly a camera. */
  flying: boolean;
  decoys: number;
  leaflets: number;
  /** Seconds until each is ready; 0 = ready. */
  tauntIn: number;
  megaphoneIn: number;
  autoTauntIn: number;
  /** 0 - 1: how much of the view leaflets cover. */
  blinded: number;
  /** Hunters wait blindfolded while props hide, and sometimes in the middle of the hunt. */
  waiting: boolean;
  /** Seconds left of a blindfold in the middle of the hunt; 0 without one. */
  foldedFor: number;
  spectating: string | null;
  /** Came only to watch, and flies a camera of their own. */
  watching: boolean;
  pointerLocked: boolean;
  fps: number;
  ping: number;
  /** The game mode being played. Absent means classic. */
  mode?: ModeId;
  /** What the mode shows in place of the usual, from its file in client/modes. */
  modeHud?: ModeHud | null;
  /** The places the mode points out, and where on the screen they are now. */
  modeMarks?: PlacedMark[];
  /** What the server last sent this player of the mode's state. */
  modeView?: ModeView | null;
  /** Server time in ms, and where this player's own body stands, for modes that need them. */
  now?: number;
  pos?: Vec3 | null;
}

export interface UiState {
  screen: 'boot' | 'title' | 'home' | 'lobby' | 'loading' | 'game';
  connection: 'online' | 'connecting' | 'offline';
  me: Identity | null;
  discordEnabled: boolean;
  /** The admin turned guests off, so playing needs a Discord sign-in. */
  guestsOff?: boolean;
  /** This player may open the admin menu. The server checks again on every admin request. */
  admin?: boolean;
  rooms: RoomSummary[];
  maps: MapSummary[];
  room: RoomState | null;
  /** Who is banned from the room. Only its host is told. */
  bans: Ban[];
  /** The chosen map's download, in bytes; null or absent when there is none. */
  download?: { done: number; total: number } | null;
  hud: Hud | null;
  scoreboardOpen: boolean;
  menuOpen: boolean;
  chatOpen: boolean;
  settings: ClientSettings;
  voice?: VoiceView;
  /** `headline` is a game mode's own, in place of which side won. */
  result: { winner: 'props' | 'hunters' | 'nobody'; survivors: string[]; reason: string; youWon: boolean; headline?: string } | null;
  /** This player's level and hunter; null until the server has said. `gain` is set after a round, until the next. */
  progress?: Progress | null;
}

/** What the admin menu can do. Each rejects with an Error whose message can be shown as is. */
export interface AdminActions {
  /** Current and past, newest first. The changes below resolve to the new list. */
  bans(): Promise<BanRecord[]>;
  liftBan(id: string): Promise<BanRecord[]>;
  /** Makes a current or past ban cover the whole server. */
  extendBan(id: string): Promise<BanRecord[]>;
  /** Deletes a past ban. */
  forgetBan(id: string): Promise<BanRecord[]>;
  settings(): Promise<ServerSettings>;
  /** Resolves to the settings as they are afterwards. */
  changeSettings(next: ServerSettings): Promise<ServerSettings>;
  /** The sounds replaced by the admin's own. The changes below resolve to the new list. */
  sounds(): Promise<CustomSounds>;
  saveSound(id: SoundId, file: File, onProgress: (fraction: number) => void): Promise<CustomSounds>;
  /** Names a replaced taunt for every player; an empty name brings the usual one back. */
  nameTaunt(id: SoundId, name: string): Promise<CustomSounds>;
  /** Back to the default, with its usual name. */
  resetSound(id: SoundId): Promise<CustomSounds>;
}

export interface UiActions {
  admin: AdminActions;
  playAsGuest(name: string): Promise<void>;
  loginDiscord(): void;
  logout(): Promise<void>;
  refreshRooms(): Promise<void>;
  quickPlay(): void;
  createRoom(settings: Partial<RoomSettings>): void;
  joinRoom(code: string): void;
  /** Comes in as a spectator. Guests are taken to the Discord sign-in first. */
  watchRoom(code: string): void;
  leaveRoom(): void;
  updateRoom(settings: Partial<RoomSettings>): void;
  setReady(ready: boolean): void;
  /** Asks for a side when roles are drawn. */
  prefer(role: RolePreference): void;
  /** Wears another hunter model, if the level allows it. */
  pickHunter(id: string): void;
  startMatch(): void;
  // Host only. The server refuses them from anyone else.
  kick(id: string): void;
  ban(id: string): void;
  unban(id: string): void;
  mute(id: string, muted: boolean): void;
  makeHost(id: string): void;
  /** `round` is the one the host was looking at when asked. */
  matchControl(what: 'end' | 'restart' | 'lobby', round: number): void;
  /** A game mode's own message, from its panel. */
  modeAction(msg: Omit<Extract<ClientMsg, { t: 'mode' }>, 't'>): void;
  chat(text: string): void;
  /** Rejects with an Error whose message can be shown as is. */
  importMap(file: File, name: string, onProgress: (fraction: number) => void): Promise<{ summary: MapSummary; warnings: string[] }>;
  deleteMap(id: string): Promise<void>;
  /** For choosing an imported map's props. The caller disposes the sheet. */
  openAssets(mapId: string): Promise<{ sheet: AssetSheet; choices: PropChoices }>;
  /** Uploader only. Rejects with an Error whose message can be shown as is. */
  savePropChoices(mapId: string, choices: PropChoices): Promise<{ summary: MapSummary; warnings: string[] }>;
  changeSettings(patch: Partial<ClientSettings>): void;
  /** Close the pause menu and take the pointer again. */
  resume(): void;
  setChatOpen(open: boolean): void;
  /** Turns the microphone on, asking the browser for it, or off. */
  toggleMic(): void;
}

export interface Ui {
  /** Cheap to call every frame: only touches the DOM for what changed. */
  set(patch: Partial<UiState>): void;
  /** `aside`: only spectators can read it. */
  chat(from: string | null, name: string, text: string, aside?: boolean): void;
  toast(text: string, kind?: 'info' | 'good' | 'bad'): void;
  /** Does nothing for anyone but the host. */
  openHostMenu(): void;
  /** Kill feed line. */
  feed(text: string): void;
  hitMarker(kind: 'hit' | 'wrong'): void;
  damageFlash(): void;
  /** The loud notice, on every screen, that this player was caught cheating. `you` when it is this very player. */
  cheater(name: string, you: boolean): void;
}
