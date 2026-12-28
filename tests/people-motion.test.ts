import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { JUMP_SPEED, SPRINT_SPEED, WALK_SPEED } from '../shared/constants.ts';
import {
  AIR_AFTER, cadence, CLIP_NAMES, elbow, type Gait, LAND_MOST, newMotion, pick, poseEvery, runShare, stampHold, stepMotion, wanted,
} from '../client/render/people-motion.ts';

const gait: Gait = { walkPace: 1.4, runPace: 4.2, walkSeconds: 1.07, runSeconds: 0.6 };
const total = (w: Record<string, number>) => CLIP_NAMES.reduce((n, c) => n + w[c]!, 0);

describe('which clips a person plays', () => {
  it('always shares out exactly one whole', () => {
    for (const moving of [false, true]) {
      for (const inAir of [false, true]) {
        for (const speed of [0, 1, WALK_SPEED, SPRINT_SPEED]) {
          for (const rise of [-8, 0, 8]) {
            for (const land of [0, 0.5]) expect(total(wanted(moving, speed, inAir, rise, land, gait))).toBeCloseTo(1);
          }
        }
      }
    }
  });

  it('stands, walks and runs by speed', () => {
    expect(wanted(false, 0, false, 0, 0, gait).idle).toBe(1);
    expect(wanted(true, 1.2, false, 0, 0, gait).walk).toBe(1);
    expect(wanted(true, WALK_SPEED, false, 0, 0, gait).run).toBe(1);
    expect(wanted(true, SPRINT_SPEED, false, 0, 0, gait).run).toBe(1);
    // Told it is moving while it stands still, it stands.
    expect(wanted(true, 0.1, false, 0, 0, gait).idle).toBe(1);
  });

  it('jumps on the way up and falls on the way down', () => {
    expect(wanted(true, 4, true, 6, 0, gait).jump).toBe(1);
    expect(wanted(true, 4, true, -6, 0, gait).fall).toBe(1);
    const top = wanted(false, 0, true, 0, 0, gait);
    expect(top.jump).toBeCloseTo(0.5);
    expect(top.fall).toBeCloseTo(0.5);
  });

  it('runs more the faster it goes, never backwards', () => {
    let before = 0;
    for (let v = 0; v < 8; v += 0.25) {
      const now = runShare(v, gait);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(before).toBe(1);
  });
});

describe('a person over time', () => {
  const play = (m = newMotion(), seconds: number, at: (t: number) => { moving: boolean; grounded: boolean; speed: number; y: number }, from = 0) => {
    const dt = 1 / 60;
    for (let t = from; t < from + seconds; t += dt) {
      const s = at(t);
      stepMotion(m, dt, s.moving, s.grounded, s.speed, s.y, gait);
      expect(total(m.weight)).toBeCloseTo(1);
    }
    return m;
  };

  it('settles into a run and back into standing', () => {
    const m = play(newMotion(), 1, () => ({ moving: true, grounded: true, speed: WALK_SPEED, y: 0 }));
    expect(m.weight.run).toBeGreaterThan(0.95);
    play(m, 1, () => ({ moving: false, grounded: true, speed: 0, y: 0 }));
    expect(m.weight.idle).toBeGreaterThan(0.95);
  });

  it('does not take a stair step for a jump', () => {
    const m = newMotion();
    const dt = 1 / 60;
    // Off the ground for three frames at a time, as on stairs.
    for (let i = 0; i < 240; i++) {
      stepMotion(m, dt, true, i % 8 > 2, 3, i * 0.002, gait);
      expect(m.airTime).toBeLessThan(AIR_AFTER);
      expect(m.weight.jump + m.weight.fall + m.weight.land).toBeLessThan(0.02);
    }
  });

  it('jumps, falls, lands with bent knees and stands up again', () => {
    const gravity = 22, air = (2 * JUMP_SPEED) / gravity;
    const height = (t: number) => Math.max(0, JUMP_SPEED * t - (gravity * t * t) / 2);
    const m = newMotion();
    play(m, air * 0.3, (t) => ({ moving: false, grounded: false, speed: 0, y: height(t) }));
    expect(m.weight.jump).toBeGreaterThan(0.8);
    play(m, air * 0.6, (t) => ({ moving: false, grounded: false, speed: 0, y: height(t) }), air * 0.3);
    expect(m.weight.fall).toBeGreaterThan(0.8);
    play(m, 0.1, () => ({ moving: false, grounded: true, speed: 0, y: 0 }));
    expect(m.weight.land).toBeGreaterThan(0.2);
    expect(m.weight.land).toBeLessThanOrEqual(LAND_MOST);
    expect(m.weight.fall).toBeLessThan(0.3);
    play(m, 1, () => ({ moving: false, grounded: true, speed: 0, y: 0 }));
    expect(m.weight.idle).toBeGreaterThan(0.97);
    expect(m.land).toBe(0);
  });

  it('keeps its feet in step with the ground at the game\'s speeds', () => {
    for (const speed of [WALK_SPEED, SPRINT_SPEED]) {
      const run = runShare(speed, gait);
      const stride = THREE.MathUtils.lerp(gait.walkPace * gait.walkSeconds, gait.runPace * gait.runSeconds, run);
      // Ground covered in one stride at this cadence is the stride the clip was recorded with.
      expect(speed / cadence(speed, gait)).toBeCloseTo(stride, 5);
    }
    // Creeping does not freeze the legs, and no speed makes them a blur.
    expect(cadence(0.05, gait)).toBeGreaterThan(0.4);
    expect(cadence(40, gait)).toBeLessThan(4);
  });

  it('ignores a frame of no time', () => {
    const m = newMotion();
    stepMotion(m, 0, true, false, 5, 3, gait);
    expect(m).toEqual(newMotion());
  });
});

describe('a hunter\'s arm', () => {
  const shoulder = new THREE.Vector3(-0.18, 1.42, 0);
  const upper = 0.28, fore = 0.26;

  it('puts the elbow the right distance from shoulder and hand', () => {
    for (const pitch of [-1.2, -0.5, 0, 0.5, 1.2]) {
      const hand = stampHold(shoulder, pitch, (upper + fore) * 0.78);
      const e = elbow(shoulder, hand, upper, fore, new THREE.Vector3(-0.5, -1, -0.25));
      expect(e.distanceTo(shoulder)).toBeCloseTo(upper, 4);
      expect(e.distanceTo(hand)).toBeCloseTo(fore, 4);
      // Bent downwards and outwards, never up through the shoulder.
      expect(e.y).toBeLessThan(Math.max(shoulder.y, hand.y));
    }
  });

  it('straightens for a hand out of reach instead of breaking', () => {
    const e = elbow(shoulder, new THREE.Vector3(-0.18, 1.42, 5), upper, fore, new THREE.Vector3(0, -1, 0));
    expect(e.distanceTo(shoulder)).toBeCloseTo(upper, 3);
    expect(e.z).toBeCloseTo(upper, 2);
    expect(Number.isFinite(e.x + e.y + e.z)).toBe(true);
  });

  it('copes with a pole along the arm', () => {
    const e = elbow(shoulder, new THREE.Vector3(-0.18, 1.42, 0.4), upper, fore, new THREE.Vector3(0, 0, 1));
    expect(Number.isFinite(e.x + e.y + e.z)).toBe(true);
    expect(e.distanceTo(shoulder)).toBeCloseTo(upper, 4);
  });

  it('raises the stamp when the hunter looks up, in front of the body', () => {
    const reach = 0.42;
    const level = stampHold(shoulder, 0, reach), up = stampHold(shoulder, 0.8, reach), down = stampHold(shoulder, -0.8, reach);
    expect(up.y).toBeGreaterThan(level.y);
    expect(down.y).toBeLessThan(level.y);
    for (const h of [level, up, down]) {
      expect(h.z).toBeGreaterThan(0.2);
      // On the right-hand side, which is -x for a character facing +z.
      expect(h.x).toBeLessThan(0);
      expect(h.distanceTo(shoulder)).toBeLessThan(upper + fore);
    }
    // Looking straight up or down does not fold the arm behind the back.
    expect(stampHold(shoulder, 3, reach).z).toBeGreaterThan(0);
  });
});

describe('casting', () => {
  it('gives a player the same character every time, and uses everyone', () => {
    const roster = ['a', 'b', 'c', 'd', 'e', 'f'];
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const who = pick(roster, `player-${i}`)!;
      expect(pick(roster, `player-${i}`)).toBe(who);
      seen.add(who);
    }
    expect(seen.size).toBe(roster.length);
    expect(pick([], 'anyone')).toBeNull();
  });

  it('poses near people every frame and far ones less often', () => {
    expect(poseEvery(0)).toBe(1);
    expect(poseEvery(10)).toBe(1);
    expect(poseEvery(20)).toBe(2);
    expect(poseEvery(60)).toBe(3);
  });
});
