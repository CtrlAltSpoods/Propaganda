/** Game tuning. CONTRACT FILE: change values here, never copy them. */
import type { Collider, MoveParams, PropDef, Role, RoomSettings } from './types.ts';

export const STEP = 1 / 60;
export const SNAPSHOT_HZ = 20;
/** Remote players are drawn this far in the past, to interpolate smoothly. */
export const INTERP_MS = 100;
export const MAX_REWIND_MS = 350;

export const GRAVITY = 22;
export const STEP_HEIGHT = 0.4;
export const MAX_SLOPE_COS = Math.cos((50 * Math.PI) / 180);

export const PERSON: Collider = { radius: 0.35, height: 1.75 };
export const EYE_HEIGHT = 1.6;
export const WALK_SPEED = 4.6;
export const SPRINT_SPEED = 6.4;
export const JUMP_SPEED = 7.6;

export const DISGUISE_RANGE = 4.5;
export const HUNTER_HP = 100;
/** Hunter health lost for shooting an innocent prop or a decoy. */
export const WRONG_HIT_COST = 7;
export const CATCH_HEAL = 40;
export const SHOT_DAMAGE = 20;
export const SHOT_COOLDOWN_MS = 260;
export const SHOT_RANGE = 80;

export const TAUNT_COUNT = 8;
export const TAUNT_COOLDOWN_MS = 6000;
export const AUTO_TAUNT_MS = 40_000;
export const DECOYS_PER_ROUND = 2;
export const LEAFLETS_PER_ROUND = 1;
export const LEAFLET_RADIUS = 7;
export const LEAFLET_BLIND_MS = 3500;
export const MEGAPHONE_RADIUS = 14;
export const MEGAPHONE_COOLDOWN_MS = 35_000;

/** The round starts without players who are still loading after this. */
export const LOADING_TIMEOUT_MS = 45_000;
export const ROUND_END_MS = 9000;
export const MATCH_END_MS = 15_000;

export const SCORE_CATCH = 100;
export const SCORE_SURVIVE = 150;
export const SCORE_TAUNT = 10;

/** A kicked player may come back after this. */
export const KICK_MS = 60_000;

export const MAX_NAME = 20;
export const MAX_CHAT = 200;
export const MAX_GLB_BYTES = 200 * 1024 * 1024;
/** Limits for imported maps, sized for detailed, realistic scenes. */
export const GLB_LIMITS = {
  nodes: 20_000,
  /** Drawn triangles, counting every instance. */
  triangles: 5_000_000,
  /** Triangles players collide with. COL_ meshes keep a detailed map under this. */
  collisionTriangles: 1_500_000,
  textures: 512,
  /** Longest side, in pixels. */
  textureSize: 8192,
  /** Longest side of the playable bounds, in metres. */
  extent: 1000,
} as const;

export const DEFAULT_SETTINGS: RoomSettings = {
  mapId: 'print_works',
  mode: 'classic',
  isPublic: true,
  maxPlayers: 12,
  rounds: 4,
  hideSeconds: 30,
  huntSeconds: 210,
  hunters: 0,
  caughtBecomeHunters: true,
  bots: 0,
  locked: false,
  allowSpectators: false,
  hideProps: true,
  propNames: true,
};

/** Inclusive limits the server enforces. bots + humans never exceeds maxPlayers. */
export const SETTING_LIMITS = {
  maxPlayers: [2, 16],
  rounds: [1, 10],
  hideSeconds: [10, 90],
  huntSeconds: [60, 600],
  hunters: [0, 8],
  bots: [0, 12],
} as const;

/** Most spectators in one room. They take no player's place. */
export const MAX_WATCHERS = 8;
/** How far outside the map a flying camera may go, in metres. */
export const CAMERA_MARGIN = 12;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function colliderFor(prop: PropDef | null): Collider {
  if (!prop) return PERSON;
  const [x, y, z] = prop.size;
  const height = clamp(y, 0.24, 1.8);
  return { radius: Math.min(clamp(Math.min(x, z) / 2, 0.12, 0.45), height / 2), height };
}

export function propMaxHp(prop: PropDef | null): number {
  if (!prop) return 100;
  const [x, y, z] = prop.size;
  return Math.round(clamp(20 + 90 * Math.cbrt(x * y * z), 30, 140));
}

export function moveParams(role: Role, prop: PropDef | null, frozen: boolean): MoveParams {
  const small = prop ? clamp(1.12 - Math.cbrt(prop.size[0] * prop.size[1] * prop.size[2]) * 0.2, 0.85, 1.05) : 1;
  // Rounded because browsers may disagree on the last bit of a cube root, and prediction needs equal speeds.
  const speed = (v: number) => Math.round(v * small * 1000) / 1000;
  return {
    collider: colliderFor(role === 'prop' ? prop : null),
    walkSpeed: speed(WALK_SPEED),
    sprintSpeed: speed(SPRINT_SPEED),
    jumpSpeed: JUMP_SPEED,
    frozen,
  };
}

/** Camera/eye height above the feet. */
export function eyeHeight(prop: PropDef | null): number {
  return prop ? Math.max(0.5, Math.min(prop.size[1] * 0.85, 1.6)) : EYE_HEIGHT;
}
