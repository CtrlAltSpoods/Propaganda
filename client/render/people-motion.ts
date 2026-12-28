/**
 * The arithmetic behind the realistic people, kept apart from the drawing so
 * it can be tested: which clips play and how strongly, where a hunter's elbow
 * goes, who gets which character.
 */
import * as THREE from 'three';

export const CLIP_NAMES = ['idle', 'walk', 'run', 'jump', 'fall', 'land'] as const;
export type ClipName = (typeof CLIP_NAMES)[number];
export type Weights = Record<ClipName, number>;

/** How one set of clips strides: metres a second each was recorded at, and seconds a cycle. */
export interface Gait {
  walkPace: number;
  runPace: number;
  walkSeconds: number;
  runSeconds: number;
}

/** What is remembered about one person between frames. */
export interface Motion {
  weight: Weights;
  /** Where in the stride the legs are, 0 to 1. */
  phase: number;
  /** Seconds off the ground. */
  airTime: number;
  /** Metres a second upwards. */
  rise: number;
  /** How hard the last landing still presses the knees, 0 to 1. */
  land: number;
  lastY: number | null;
}

export function newMotion(): Motion {
  return { weight: { idle: 1, walk: 0, run: 0, jump: 0, fall: 0, land: 0 }, phase: 0, airTime: 0, rise: 0, land: 0, lastY: null };
}

/** A stair step or a kerb leaves the ground for less than this, and is no jump. */
export const AIR_AFTER = 0.07;
/** The deepest a landing bends the knees, as a share of the full crouch. */
export const LAND_MOST = 0.7;

const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

/** How much of the run is in a stride at this speed; the rest is walk. */
export function runShare(speed: number, gait: Gait): number {
  return smooth(speed, gait.walkPace * 1.35, Math.max(gait.walkPace * 1.4, gait.runPace * 0.8));
}

/** The share each clip should have. Always adds up to one. */
export function wanted(moving: boolean, speed: number, inAir: boolean, rise: number, land: number, gait: Gait): Weights {
  const w: Weights = { idle: 0, walk: 0, run: 0, jump: 0, fall: 0, land: 0 };
  if (inAir) {
    // Knees up on the way up, arms out on the way down.
    w.jump = smooth(rise, -1.5, 1.5);
    w.fall = 1 - w.jump;
    return w;
  }
  const rest = 1 - land;
  w.land = land;
  if (moving && speed > 0.3) {
    const run = runShare(speed, gait);
    w.walk = rest * (1 - run);
    w.run = rest * run;
  } else {
    w.idle = rest;
  }
  return w;
}

/** Strides a second at this speed, so feet neither skate nor race. */
export function cadence(speed: number, gait: Gait): number {
  const run = runShare(speed, gait);
  const stride = THREE.MathUtils.lerp(gait.walkPace * gait.walkSeconds, gait.runPace * gait.runSeconds, run);
  const natural = THREE.MathUtils.lerp(1 / gait.walkSeconds, 1 / gait.runSeconds, run);
  return THREE.MathUtils.clamp(speed / stride, natural * 0.55, natural * 2.1);
}

/** Moves one person's motion on by dt seconds. `y` is the height of their feet. */
export function stepMotion(m: Motion, dt: number, moving: boolean, grounded: boolean, speed: number, y: number, gait: Gait): void {
  if (dt <= 0) return;
  if (m.lastY !== null) {
    const v = THREE.MathUtils.clamp((y - m.lastY) / dt, -30, 30);
    m.rise += (v - m.rise) * Math.min(1, dt * 18);
  }
  m.lastY = y;
  if (grounded) {
    // Only a real drop bends the knees.
    if (m.airTime > 0.25) m.land = THREE.MathUtils.clamp(-m.rise / 9, 0.3, LAND_MOST);
    m.airTime = 0;
    m.rise = Math.max(m.rise, 0);
  } else {
    m.airTime += dt;
  }
  m.land = Math.max(0, m.land - dt * 3.2);
  const inAir = m.airTime > AIR_AFTER;
  const want = wanted(moving, speed, inAir, m.rise, m.land, gait);
  // Leaving and meeting the ground is quicker than changing pace.
  const k = 1 - Math.exp(-dt * (inAir || m.land > 0 ? 16 : 10));
  let sum = 0;
  for (const name of CLIP_NAMES) {
    m.weight[name] += (want[name] - m.weight[name]) * k;
    sum += m.weight[name];
  }
  for (const name of CLIP_NAMES) m.weight[name] /= sum || 1;
  // In the air the legs all but hold their stride.
  m.phase = (m.phase + dt * cadence(speed, gait) * (inAir ? 0.2 : 1)) % 1;
}

/**
 * Where the elbow goes for a shoulder and a hand: the two bones' joint, bent
 * towards `pole`. A hand out of reach is met with a straight arm.
 */
export function elbow(shoulder: THREE.Vector3, hand: THREE.Vector3, upper: number, fore: number, pole: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const to = new THREE.Vector3().subVectors(hand, shoulder);
  const far = THREE.MathUtils.clamp(to.length(), Math.abs(upper - fore) + 1e-4, upper + fore - 1e-4);
  to.normalize();
  const along = (upper * upper + far * far - fore * fore) / (2 * far);
  const side = Math.sqrt(Math.max(0, upper * upper - along * along));
  const bend = new THREE.Vector3().copy(pole).addScaledVector(to, -pole.dot(to));
  if (bend.lengthSq() < 1e-8) bend.set(0, -1, 0).addScaledVector(to, to.y);
  bend.normalize();
  return out.copy(shoulder).addScaledVector(to, along).addScaledVector(bend, side);
}

/** Where a hunter holds the stamp, in the character's own space (x its left, y up, z its front). */
export function stampHold(shoulder: THREE.Vector3, pitch: number, reach: number, out = new THREE.Vector3()): THREE.Vector3 {
  const p = THREE.MathUtils.clamp(pitch, -1.3, 1.3);
  // In front of the chest on the shoulder's side, swinging up and down about the shoulder.
  return out.set(shoulder.x * 0.6, shoulder.y - reach * 0.12 + Math.sin(p) * reach, shoulder.z + Math.cos(p) * reach);
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The character a player gets: always the same one for the same player. */
export function pick<T>(roster: readonly T[], id: string): T | null {
  return roster.length ? roster[hash(id) % roster.length]! : null;
}

/** Frames between pose updates for someone this far away; near people move every frame. */
export function poseEvery(distance: number): number {
  return distance < 14 ? 1 : distance < 28 ? 2 : 3;
}
