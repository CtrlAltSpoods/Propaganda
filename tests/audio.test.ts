import { describe, expect, it } from 'vitest';
import { loudness } from '../client/audio/dsp.ts';
import { createAudio } from '../client/audio/index.ts';
import { MUSIC_RATE, parse, renderTrack, SCORES, type Track } from '../client/audio/music.ts';
import { renderSfx, renderTaunt, SFX, TAUNT_RECIPES, TAUNT_SOUND } from '../client/audio/sfx.ts';
import {
  background, carryScale, describeSpace, mixFor, occlusion, PROBE_DIRS, type Probe,
} from '../client/audio/space.ts';
import { TAUNT_NAMES, type Sfx } from '../client/contracts.ts';
import { TAUNT_COUNT } from '../shared/constants.ts';
import { CHANGE_MS } from '../shared/modes/musical_chairs.ts';
import type { Vec3 } from '../shared/types.ts';

const RATE = 44100;

function check(d: Float32Array, level: number) {
  let peak = 0;
  let sum = 0;
  for (const x of d) {
    if (!Number.isFinite(x)) throw new Error('not a number');
    peak = Math.max(peak, Math.abs(x));
    sum += x;
  }
  expect(peak).toBeLessThan(1);
  expect(Math.abs(sum / d.length), 'constant offset').toBeLessThan(0.02);
  expect(Math.abs(d[0]!), 'click at the start').toBeLessThan(0.1);
  expect(Math.abs(d.at(-1)!), 'click at the end').toBeLessThan(0.001);
  const loud = loudness(d, RATE);
  expect(loud).toBeGreaterThan(level * 0.6);
  expect(loud).toBeLessThan(level * 1.05);
}

describe.each(Object.keys(SFX) as Sfx[])('sound %s', (name) => {
  it('is clean and at its level, for every take and map style', () => {
    for (const style of ['poster', 'natural'] as const) {
      for (let take = 0; take < SFX[name].takes; take++) check(renderSfx(name, style, take), SFX[name].level);
    }
  });

  it('differs between map styles exactly when it says so', () => {
    const same = Buffer.from(renderSfx(name, 'poster', 0).buffer).equals(Buffer.from(renderSfx(name, 'natural', 0).buffer));
    expect(same).toBe(!SFX[name].styled);
  });
});

describe('taunts', () => {
  it('has one for each name', () => {
    expect(TAUNT_RECIPES).toBe(TAUNT_COUNT);
    expect(TAUNT_RECIPES).toBe(TAUNT_NAMES.length);
  });
  it.each(TAUNT_NAMES.map((n, i) => [n, i] as const))('%s is clean and as loud as the others', (_n, id) => {
    check(renderTaunt(id), TAUNT_SOUND.level);
  });
});

describe('music', () => {
  it('reads notes', () => {
    expect(parse('A4:1 -:.5 | C#5:2')).toEqual({ notes: [{ n: 69, at: 0, len: 1 }, { n: 73, at: 1.5, len: 2 }], beats: 3.5 });
    expect(() => parse('H4:1')).toThrow();
  });

  it.each(Object.keys(SCORES) as Track[])('%s loops without a gap or a click', (track) => {
    const score = SCORES[track]();
    for (const e of score.events) expect(e.at).toBeLessThan(score.beats);
    const work = renderTrack(track);
    let step = work.next();
    while (!step.done) step = work.next();
    const [left, right] = step.value;
    expect(left.length / MUSIC_RATE).toBeCloseTo((score.beats * 60) / score.bpm, 2);
    let steepest = 0;
    for (let i = 1; i < left.length; i++) {
      if (!(Math.abs(left[i]!) < 1 && Math.abs(right[i]!) < 1)) throw new Error('clipped');
      steepest = Math.max(steepest, Math.abs(left[i]! - left[i - 1]!));
    }
    expect(Math.abs(left[0]! - left.at(-1)!)).toBeLessThanOrEqual(steepest);
  });

  it('has a tune exactly as long as a change in Musical Chairs', () => {
    const { beats, bpm } = SCORES.change();
    expect((beats * 60_000) / bpm).toBe(CHANGE_MS);
  });

  it('fills whole bars with melody', () => {
    for (const make of Object.values(SCORES)) expect(make().beats % 4).toBe(0);
  });
});

describe('surroundings', () => {
  const every = (up: number, side: number) => PROBE_DIRS.map((_, i) => (i < 5 ? up : side));

  it('tells a room, a hall, a street and a field apart', () => {
    const loudest = (m: ReturnType<typeof mixFor>) =>
      (['room', 'hall', 'street'] as const).reduce((a, b) => (m[b] > m[a] ? b : a));
    expect(loudest(mixFor(describeSpace(every(3, 3))))).toBe('room');
    expect(loudest(mixFor(describeSpace(every(15, 25))))).toBe('hall');
    expect(loudest(mixFor(describeSpace(every(Infinity, 8))))).toBe('street');
    const field = mixFor(describeSpace(every(Infinity, Infinity)));
    expect([field.room, field.hall, field.street, field.wind]).toEqual([0, 0, 0, 1]);
  });

  it('muffles sounds behind walls but not behind props', () => {
    const at = (distance: number, propIndex: number): Probe => ({
      raycast: (_o, _d, max) => (distance > max ? null : { distance, propIndex, point: [0, 0, 0], normal: [0, 1, 0] }),
    });
    const ear: Vec3 = [0, 1.6, 0];
    const source: Vec3 = [0, 0, -10];
    expect(occlusion(at(5, -1), ear, source)).toBe(1);
    expect(occlusion(at(5, 3), ear, source)).toBe(0);
    expect(occlusion(at(50, -1), ear, source)).toBe(0);
    expect(occlusion(at(0.1, -1), ear, [0, 1, 0])).toBe(0);
  });

  it('lets calls carry further on big maps, within reason', () => {
    const size = (n: number) => carryScale({ min: [0, 0, 0], max: [n, 5, n] });
    expect(size(30)).toBe(1);
    expect(size(130)).toBeCloseTo(1.41, 1);
    expect(size(1000)).toBe(2);
  });

  it.each(['wind', 'hum'] as const)('%s loops without a click', (kind) => {
    const d = background(kind, 0, MUSIC_RATE);
    expect(Math.abs(d[0]! - d.at(-1)!)).toBeLessThan(0.02);
  });
});

it('stays silent and harmless where there is no sound', () => {
  const audio = createAudio();
  audio.unlock();
  audio.setMap(null);
  audio.setVolumes({ master: 1, sfx: 1, music: 1 });
  audio.setListener([0, 0, 0], 0);
  audio.play('shot', [1, 2, 3]);
  audio.taunt(0, [1, 2, 3]);
  audio.music('menu');
});
