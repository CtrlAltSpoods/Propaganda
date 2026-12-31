/**
 * Core data types shared by server and client. CONTRACT FILE.
 *
 * Conventions, everywhere:
 *  - Units are metres and seconds. Y is up. Right-handed (three.js).
 *  - yaw 0 looks along -Z and increases counter-clockwise seen from above.
 *    forward = (-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch)).
 *  - An entity's position is the centre of its FEET / BASE, not its middle.
 */

import type { ModeId } from './modes/index.ts';

export type Vec3 = [number, number, number];

// ---------------------------------------------------------------- geometry

/**
 * box:      size = full extents.
 * cylinder: size = [diameterX, height, diameterZ], axis along Y.
 * cone:     same as cylinder, point at +Y.
 * sphere:   size = full extents (may be squashed).
 * wedge:    a ramp filling `size`; the top surface rises from the -Z edge
 *           (height 0) to the +Z edge (full height).
 * torus:    size = [outer diameter, tube thickness, outer diameter], lying flat.
 */
export type ShapeKind = 'box' | 'cylinder' | 'cone' | 'sphere' | 'wedge' | 'torus';

export type SurfaceKind = 'matte' | 'metal' | 'glow' | 'glass';

/** One low-poly primitive. `pos` is the CENTRE of the shape. */
export interface Part {
  shape: ShapeKind;
  size: Vec3;
  pos: Vec3;
  /** Euler XYZ radians. */
  rot?: Vec3;
  /** '#rrggbb'. Prefer the values in shared/palette.ts. */
  color: string;
  surface?: SurfaceKind;
  /** Radial segments for round shapes (default 10). */
  seg?: number;
}

/** A static map piece. Collides unless `solid` is false. */
export interface MapPiece extends Part {
  solid?: boolean;
  /** Set false for thin trim that need not cast a shadow. */
  shadow?: boolean;
}

// ------------------------------------------------------------------- props

export interface PropDef {
  id: string;
  name: string;
  /** Full extents; also the hit box. Base sits at y=0, centred on x/z. */
  size: Vec3;
  /** Visual parts in local space. The front faces +Z. Empty when `glbNode` is set. */
  parts: Part[];
  /** For imported maps: name of the GLB node that supplies the visual. */
  glbNode?: string;
  /** Part of that node is see-through, so drawing it twice in one place shows. */
  glass?: true;
}

/**
 * An uploader's changes to which assets of an imported map are props. Numbers
 * are `MapAsset.id`s. Assets in neither list stay as the map file has them.
 */
export interface PropChoices {
  on: number[];
  off: number[];
}

/** One kind of object in an imported map: all copies of a model together. */
export interface MapAsset {
  /** Node number of the first copy in the map's GLB. Never changes for a given map. */
  id: number;
  name: string;
  /** Node numbers of every copy, `id` first. */
  nodes: number[];
  /** Already a prop in the map file (named PROP_). */
  marked: boolean;
  /** Set for an empty that places one of the game's own props. */
  catalogue?: string;
  /** What the object was in the original map, when only a stand-in could be placed. */
  source?: string;
}

export interface PropPlacement {
  prop: string;
  /** Centre of the base. */
  pos: Vec3;
  yaw: number;
  /** Optional props are randomly left out of some rounds, so layouts vary. */
  optional?: boolean;
}

/** A placement that exists this round. `index` is its index in MapDef.props. */
export interface ActiveProp extends PropPlacement {
  index: number;
}

// -------------------------------------------------------------------- maps

export interface Spawn {
  pos: Vec3;
  yaw: number;
}

export interface Poster {
  /** Centre of the poster; it faces along `yaw` (yaw 0 faces +Z). */
  pos: Vec3;
  yaw: number;
  width: number;
  height: number;
  /** Index into POSTERS in shared/posters.ts; wraps around. */
  art: number;
}

export interface Lamp {
  pos: Vec3;
  color: string;
  intensity: number;
  range: number;
}

/**
 * poster:  the game's own retro print look (flat colours, ink, paper).
 * natural: draw the map's own materials faithfully, whether realistic or
 *          stylised: textures, normal/roughness maps, transparency, no
 *          poster effects on the scene.
 * realistic: natural, for maps made of photo-scanned assets: people are drawn
 *          as realistic animated characters, rooms light themselves by
 *          reflection, and corners are shaded. A realistic map brings all of
 *          its own props, so none of the game's low-poly ones stand in it.
 */
export type MapStyle = 'poster' | 'natural' | 'realistic';

export interface MapLook {
  /** Absent means 'poster'. Imported maps are 'natural' unless they say otherwise. */
  style?: MapStyle;
  /** Tone-mapping exposure for natural maps; default 1. */
  exposure?: number;
  skyTop: string;
  skyHorizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  /** Direction the light travels FROM (towards the sun). */
  sunDir: Vec3;
  ambientSky: string;
  ambientGround: string;
  ambientIntensity: number;
}

/** Rain or snow falling on a map, wherever the sky is open above. */
export interface Weather {
  kind: 'rain' | 'snow';
  /** 0 = none, 1 = a downpour or a blizzard. */
  amount: number;
  /** The wind along x and z, metres per second. Absent means still air. */
  wind?: [number, number];
}

export interface MapDef {
  id: string;
  name: string;
  tagline: string;
  description: string;
  look: MapLook;
  bounds: { min: Vec3; max: Vec3 };
  /** Anyone below this height is returned to a spawn. */
  killY: number;
  pieces: MapPiece[];
  props: PropPlacement[];
  posters: Poster[];
  lamps: Lamp[];
  spawns: { props: Spawn[]; hunters: Spawn[] };
  /** Extra prop types that exist only in this (imported) map. */
  customProps?: PropDef[];
  /** Present for maps read from a GLB, imported or packed: where the client downloads it. */
  glbUrl?: string;
  /** Packed maps only: the same map with smaller textures, for phones and Low quality. */
  glbLiteUrl?: string;
  /** The GLB ships with the game, so this is a built-in map and not an upload. See docs/REALISTIC.md. */
  packed?: true;
  /** The uploader's choice of props that this map was read with. */
  propChoices?: PropChoices;
  suggestedPlayers?: [number, number];
  /** Seconds to hunt that suit the map. A room uses them until its host sets a length. */
  suggestedHunt?: number;
  /** Maps read from a GLB only: `weather` in the scene's extras. Absent means a dry day. */
  weather?: Weather;
}

/** A map ready for use. Maps read from a GLB also carry their collision triangles. */
export interface LoadedMap {
  def: MapDef;
  /** Flat xyz triangle soup in world space (9 numbers per triangle). */
  triangles?: Float32Array;
}

export interface MapSummary {
  id: string;
  name: string;
  tagline: string;
  description: string;
  imported: boolean;
  propCount: number;
  suggestedPlayers?: [number, number];
  suggestedHunt?: number;
  /** Absent on imports saved before this was recorded. */
  style?: MapStyle;
  /** Packed maps only: what a player downloads, in full and in the lite version. */
  download?: { bytes: number; liteBytes: number };
  /** Present on imports: identity id of the uploader. */
  ownerId?: string;
}

// ---------------------------------------------------------------- identity

export interface Identity {
  /** 'd_<discord id>' or 'g_<random>'. */
  id: string;
  name: string;
  avatarUrl: string | null;
  kind: 'discord' | 'guest' | 'bot';
}

// ---------------------------------------------------------------- movement

export const Button = { Jump: 1, Sprint: 2, Crouch: 4 } as const;

/** One fixed 1/60 s simulation step of player intent. */
export interface InputCmd {
  seq: number;
  /** Strafe: -1 left .. 1 right. */
  mx: number;
  /** Forward: -1 back .. 1 forward. */
  mz: number;
  yaw: number;
  pitch: number;
  buttons: number;
}

export interface MoveState {
  pos: Vec3;
  vel: Vec3;
  grounded: boolean;
}

/** Upright capsule; physics clamps radius to height / 2. */
export interface Collider {
  radius: number;
  height: number;
}

export interface MoveParams {
  collider: Collider;
  walkSpeed: number;
  sprintSpeed: number;
  jumpSpeed: number;
  /** Frozen players still fall, but ignore movement input. */
  frozen: boolean;
}

export interface RayHit {
  distance: number;
  point: Vec3;
  normal: Vec3;
  /** Index in MapDef.props, or -1 for map geometry. */
  propIndex: number;
}

// --------------------------------------------------------------- game state

export type Role = 'prop' | 'hunter' | 'spectator';

/** The side a player would rather be on. It makes that side likelier, never certain. */
export type RolePreference = 'any' | 'prop' | 'hunter';

export type Phase = 'lobby' | 'loading' | 'hiding' | 'hunting' | 'roundEnd' | 'matchEnd';

export interface RoomSettings {
  mapId: string;
  /** The game mode, from shared/modes. During a match it changes with the next round, like the map. */
  mode: ModeId;
  isPublic: boolean;
  maxPlayers: number;
  rounds: number;
  hideSeconds: number;
  huntSeconds: number;
  /** 0 = automatic (about one hunter per four players). */
  hunters: number;
  /** True: caught props join the hunters. False: they spectate. */
  caughtBecomeHunters: boolean;
  bots: number;
  /** Nobody new may come in. Players who lost their connection still can. */
  locked: boolean;
  /** Lets people signed in with Discord watch without playing. The host must turn it on. */
  allowSpectators: boolean;
  /**
   * To a prop, the other props are plain furniture: no name tags, not even with `propNames` on, and their flying
   * cameras are not sent. They know no more than a hunter does. Counts at once, also during a match.
   */
  hideProps: boolean;
  /** Props see each other's name tags, unless `hideProps` is on. Spectators see them, and flying cameras keep theirs, either way. Counts at once, also during a match. */
  propNames: boolean;
}

export interface RoomPlayer {
  id: string;
  name: string;
  avatarUrl: string | null;
  kind: Identity['kind'];
  role: Role;
  alive: boolean;
  connected: boolean;
  ready: boolean;
  prefers: RolePreference;
  /** From shared/levels.ts; 0 for bots. */
  level: number;
  /** Id of the hunter model they wear when they hunt, from shared/hunters.ts. */
  hunter: string;
  /** The host silenced their voice. */
  muted: boolean;
  score: number;
  catches: number;
  ping: number;
}

/** Someone who came to watch. They are never a player, so they are not among `players`. */
export interface RoomWatcher {
  id: string;
  name: string;
  avatarUrl: string | null;
  connected: boolean;
  /** The host has muted their voice for everyone. */
  muted: boolean;
}

export interface RoomState {
  code: string;
  hostId: string;
  /** What the host chose. During a match this is for the next round; the one being played keeps its own rules. */
  settings: RoomSettings;
  /** The map being played; in the lobby, the one chosen. */
  mapId: string;
  mapName: string;
  /** The mode being played; in the lobby, the one chosen. */
  mode: ModeId;
  phase: Phase;
  /** Server time (ms) when the current phase ends; 0 = open-ended. */
  phaseEndsAt: number;
  round: number;
  players: RoomPlayer[];
  watchers: RoomWatcher[];
}

export interface RoomSummary {
  code: string;
  hostName: string;
  mapName: string;
  mode: ModeId;
  players: number;
  maxPlayers: number;
  phase: Phase;
  /** The host allows spectators. */
  allowSpectators: boolean;
  watchers: number;
}

export interface Decoy {
  id: number;
  prop: string;
  pos: Vec3;
  yaw: number;
}

/** Someone who may not come back to a room for as long as it exists, unless they are unbanned. */
export interface Ban {
  id: string;
  name: string;
  /** cheating: the game caught them. host: the host's choice. */
  reason: 'cheating' | 'host';
  /** For cheating: what the game caught them at, in a sentence for the host and the admin. */
  detail?: string;
}

/** What the admin sets for the whole server. */
export interface ServerSettings {
  /** People may play without signing in. Without Discord sign-in they always may, whatever this says. */
  guests: boolean;
}

/** One ban as the admin sees it, current or past. */
export interface BanRecord {
  /** Of the record, not the player. */
  id: string;
  /** `d_<Discord user ID>`, or `g_...` for a guest. */
  playerId: string;
  /** What they were called at the time. */
  name: string;
  reason: Ban['reason'];
  /** For cheating: what the game caught them at. Absent on bans saved before this was recorded. */
  detail?: string;
  /** Code of the room it happened in. */
  room: string;
  /** When it happened, in ms. */
  at: number;
  /** The admin extended it to the whole server. It then lasts until the admin lifts it. */
  server: boolean;
  /** Null while it keeps the player out. admin or host: who lifted it. room: the room closed. */
  ended: { at: number; how: 'admin' | 'host' | 'room' } | null;
}
