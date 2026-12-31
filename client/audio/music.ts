/** Four original pieces, written out as notes and rendered into seamless loops. */
import { createRng } from '../../shared/rng.ts';
import { Clip, loudness, midi, softClip, type Samples } from './dsp.ts';

export type Track = 'menu' | 'hiding' | 'hunting';
/** `change` is what props run about to in Musical Chairs. It is a signal more than music, so it plays among the effects. */
export type Piece = Track | 'change';

export const MUSIC_RATE = 32000;

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface Note {
  /** MIDI note number. */
  n: number;
  /** Start and length in beats. */
  at: number;
  len: number;
}

/** Reads 'G4:1 C#5:.5 -:1 |' (note, length in beats; - is a rest; | is ignored). */
export function parse(line: string): { notes: Note[]; beats: number } {
  const notes: Note[] = [];
  let at = 0;
  for (const word of line.split(/\s+/)) {
    if (!word || word === '|') continue;
    const m = /^(?:([A-G])([#b]?)(\d)|-):([\d.]+)$/.exec(word);
    if (!m) throw new Error(`Bad note: ${word}`);
    const len = Number(m[4]);
    if (m[1]) {
      const accidental = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
      notes.push({ n: NAMES[m[1]]! + accidental + 12 * (Number(m[3]) + 1), at, len });
    }
    at += len;
  }
  return { notes, beats: at };
}

const CHORDS: Record<string, readonly number[]> = {
  C: [48, 52, 55], F: [53, 57, 60], G7: [47, 53, 55], D7: [50, 54, 60], E7: [52, 56, 62],
  Am: [45, 52, 60], Dm: [50, 53, 57], Bb: [46, 53, 58], Gm: [55, 58, 62], A7: [45, 55, 61],
};
/** Bass notes: the root and the fifth. */
const BASS: Record<string, readonly [number, number]> = {
  C: [36, 31], F: [29, 36], G7: [31, 38], D7: [38, 33], E7: [28, 35],
  Am: [33, 28], Dm: [38, 33], Bb: [34, 29], Gm: [31, 38], A7: [33, 28],
};

type Instrument = 'cornet' | 'muted' | 'tuba' | 'horn' | 'pluck' | 'low' | 'snare' | 'brush' | 'drum' | 'block' | 'cymbal';

const PAN: Record<Instrument, number> = {
  cornet: 0.15, muted: 0.25, tuba: -0.1, horn: -0.35, pluck: 0.2, low: -0.15,
  snare: 0.3, brush: 0.3, drum: 0, block: -0.45, cymbal: 0.4,
};

function strike(inst: Instrument, n: number, seconds: number): Samples {
  const rng = createRng(n * 13 + 7);
  const f = midi(n);
  const make = (tail: number) => new Clip(seconds + tail, rng, MUSIC_RATE);
  switch (inst) {
    case 'cornet':
      return make(0).brass({ dur: seconds, f, a: 0.025, bright: 6, gain: 0.5, vib: [5.5, seconds > 0.6 ? 0.006 : 0] })
        .brass({ dur: seconds, f: f * 1.005, a: 0.035, bright: 5, gain: 0.3 }).data;
    case 'muted':
      return make(0).brass({ dur: seconds, f, a: 0.03, bright: 8, gain: 0.6, vib: [5, 0.006] })
        .filter({ kind: 'band', f: 1300, q: 0.8 }).data;
    case 'tuba':
      return make(0).brass({ dur: seconds, f, a: 0.025, bright: 7, gain: 0.7 }).data;
    case 'horn':
      return make(0).brass({ dur: seconds, f, a: 0.012, bright: 4, gain: 0.3 }).data;
    case 'pluck':
      return new Clip(0.6, rng, MUSIC_RATE)
        .tone({ dur: 0.6, f, wave: 'tri', a: 0.002, d: 0.1, gain: 0.7, fm: [2, 0.8] })
        .noise({ dur: 0.02, a: 0.001, d: 0.004, gain: 0.2, filter: { kind: 'low', f: 3000 } }).data;
    case 'low':
      return new Clip(0.5, rng, MUSIC_RATE)
        .tone({ dur: 0.45, f, wave: 'saw', a: 0.006, d: 0.12, gain: 0.7, filter: { kind: 'low', f: (t) => 250 + 900 * Math.exp(-t * 14) } }).data;
    case 'snare':
      return new Clip(0.2, rng, MUSIC_RATE)
        .noise({ dur: 0.18, a: 0.001, d: 0.035, gain: 0.5, filter: { kind: 'high', f: 1500 } })
        .tone({ dur: 0.1, f: 190, a: 0.001, d: 0.02, gain: 0.35 }).data;
    case 'brush':
      return new Clip(0.12, rng, MUSIC_RATE)
        .noise({ dur: 0.11, a: 0.01, d: 0.025, gain: 0.3, filter: { kind: 'band', f: 4200, q: 0.8 } }).data;
    case 'drum':
      return new Clip(0.4, rng, MUSIC_RATE)
        .tone({ dur: 0.38, f: (t) => 58 + 60 * Math.exp(-t * 40), a: 0.002, d: 0.08, gain: 1 }).data;
    case 'block':
      return new Clip(0.12, rng, MUSIC_RATE)
        .tone({ dur: 0.1, f, a: 0.001, d: 0.016, gain: 0.5 })
        .tone({ dur: 0.06, f: f * 2.7, a: 0.001, d: 0.008, gain: 0.2 }).data;
    case 'cymbal':
      return new Clip(1.2, rng, MUSIC_RATE)
        .noise({ dur: 1.2, a: 0.002, d: 0.3, gain: 0.35, filter: { kind: 'high', f: 5000 } }).data;
  }
}

class Score {
  readonly events: { inst: Instrument; n: number; at: number; len: number; gain: number }[] = [];
  constructor(readonly bpm: number, readonly beats: number) {}

  hit(inst: Instrument, at: number, gain = 1, n = 60, len = 0.5): void {
    this.events.push({ inst, n, at, len, gain });
  }

  line(inst: Instrument, text: string, gain = 1, start = 0): void {
    for (const { n, at, len } of parse(text).notes) this.hit(inst, start + at, gain, n, len * 0.92);
  }
}

/** A pompous march for the menus. */
function menu(): Score {
  const chords = 'C G7 C C F C D7 G7 C G7 Am E7 F C G7 C'.split(' ');
  const s = new Score(114, chords.length * 4);
  s.line('cornet', `
    G4:1 C5:1.5 D5:.5 E5:1 | D5:1.5 C5:.5 B4:1 G4:1 | E5:1 G5:1.5 F5:.5 E5:1 | C5:2 -:1 G4:1 |
    A4:1 C5:1.5 D5:.5 F5:1 | E5:1.5 D5:.5 C5:1 E5:1 | D5:1 F#5:1.5 E5:.5 D5:1 | G5:2 -:1 G4:1 |
    G4:1 C5:1.5 D5:.5 E5:1 | F5:1.5 E5:.5 D5:1 B4:1 | C5:1 E5:1.5 D5:.5 C5:1 | B4:1 G#4:1 B4:1 E5:1 |
    F5:1.5 E5:.5 D5:1 F5:1 | E5:1.5 D5:.5 C5:1 G4:1 | A4:1 B4:1 C5:1 D5:1 | C5:2 G4:.5 G4:.5 C4:1`, 0.8);
  chords.forEach((c, bar) => {
    const b = bar * 4;
    s.hit('tuba', b, 1, BASS[c]![0], 0.7);
    s.hit('tuba', b + 2, 0.9, BASS[c]![1], 0.7);
    for (const beat of [1, 3]) for (const n of CHORDS[c]!) s.hit('horn', b + beat, 0.7, n, 0.35);
    s.hit('drum', b, 0.8);
    s.hit('drum', b + 2, 0.65);
    for (const [beat, g] of [[1, 0.6], [2.5, 0.25], [2.75, 0.25], [3, 0.6]] as const) s.hit('snare', b + beat, g);
    if (bar % 4 === 3) for (const beat of [3.25, 3.5, 3.75]) s.hit('snare', b + beat, 0.4);
    if (bar % 8 === 0) s.hit('cymbal', b, 0.6);
  });
  return s;
}

/** Tiptoeing plucked strings and a clock. */
function hiding(): Score {
  const chords = 'Am Am Dm E7 Am F E7 Am'.split(' ');
  const s = new Score(104, chords.length * 4);
  s.line('pluck', `
    A4:.5 -:.5 E4:.5 -:.5 A4:.5 B4:.5 C5:.5 -:.5 | B4:.5 -:.5 A4:.5 -:.5 E4:1 -:1 |
    D4:.5 -:.5 F4:.5 -:.5 A4:.5 G#4:.5 A4:.5 -:.5 | G#4:.5 -:.5 B4:.5 -:.5 E4:1 -:1 |
    A4:.5 -:.5 E4:.5 -:.5 A4:.5 B4:.5 C5:.5 -:.5 | C5:.5 -:.5 A4:.5 -:.5 F4:1 -:1 |
    D5:.5 C5:.5 B4:.5 A4:.5 G#4:.5 F4:.5 E4:.5 D4:.5 | C4:.5 -:.5 E4:.5 -:.5 A3:1 -:1`, 0.9);
  chords.forEach((c, bar) => {
    const b = bar * 4;
    s.hit('pluck', b, 0.9, BASS[c]![0] + 12);
    s.hit('pluck', b + 2, 0.7, BASS[c]![1] + 12);
    for (const n of CHORDS[c]!) s.hit('pluck', b + 3.5, 0.22, n + 12);
    for (let i = 0; i < 4; i++) s.hit('block', b + i, i % 2 ? 0.35 : 0.5, i % 2 ? 84 : 89);
  });
  return s;
}

/** A low, patient pursuit. Kept sparse so that footsteps and taunts cut through. */
function hunting(): Score {
  const chords = 'Dm Dm Bb A7 Dm Dm Gm A7 Bb Bb Gm Dm Gm Bb A7 A7'.split(' ');
  const s = new Score(126, chords.length * 4);
  chords.forEach((c, bar) => {
    const b = bar * 4;
    const [root, fifth] = BASS[c]!;
    [root, root, fifth + 12, root, root, root + 12, fifth + 12, root].forEach((n, i) =>
      s.hit('low', b + i / 2, i % 4 ? 0.6 : 0.9, n + 12));
    s.hit('drum', b, 0.8);
    s.hit('drum', b + 2.5, 0.4);
    for (let i = 0; i < 8; i++) s.hit('brush', b + i / 2, i % 2 ? 0.7 : 0.35);
    if (bar % 4 === 3) for (const n of CHORDS[c]!) s.hit('horn', b + 2, 0.7, n, 0.3);
  });
  s.line('muted', 'D4:1.5 E4:.5 F4:2 | E4:1 D4:1 A3:2 | G4:1.5 F4:.5 D4:2 | C#4:2 -:2', 0.75, 16);
  s.line('muted', 'Bb4:1.5 A4:.5 G4:2 | F4:1 D4:1 F4:2 | E4:1.5 F4:.5 E4:1 C#4:1 | A3:3 -:1', 0.75, 48);
  return s;
}

/** A gallop for a scramble round the chairs. It lasts exactly CHANGE_MS, the last bars hurrying to the stop. */
function change(): Score {
  const chords = 'C G7 C D7 F C D7 G7'.split(' ');
  const s = new Score(128, chords.length * 4);
  s.line('cornet', `
    G4:.5 C5:.5 E5:.5 C5:.5 G5:.5 E5:.5 C5:.5 E5:.5 | D5:.5 B4:.5 G4:.5 B4:.5 F5:.5 D5:.5 B4:.5 G4:.5 |
    G4:.5 C5:.5 E5:.5 G5:.5 E5:.5 C5:.5 D5:.5 E5:.5 | F#5:.5 E5:.5 D5:.5 C5:.5 A4:1 D5:1 |
    A4:.5 C5:.5 F5:.5 C5:.5 A5:.5 F5:.5 C5:.5 F5:.5 | G5:.5 E5:.5 C5:.5 E5:.5 G4:.5 C5:.5 E5:.5 C5:.5 |
    D5:.5 E5:.5 F#5:.5 D5:.5 A5:.5 F#5:.5 D5:.5 F#5:.5 | G5:.5 F5:.5 E5:.5 D5:.5 C5:.5 B4:.5 A4:.5 B4:.5`, 0.8);
  chords.forEach((c, bar) => {
    const b = bar * 4;
    for (let i = 0; i < 4; i++) {
      s.hit('tuba', b + i, i % 2 ? 0.75 : 1, BASS[c]![i % 2]!, 0.4);
      for (const n of CHORDS[c]!) s.hit('horn', b + i + 0.5, 0.6, n, 0.25);
      s.hit('drum', b + i, i % 2 ? 0.45 : 0.75);
      s.hit('snare', b + i + 0.5, 0.45);
      s.hit('block', b + i, 0.3, 84);
      if (bar >= 6) for (const q of [0.25, 0.75]) s.hit('snare', b + i + q, 0.2 + (b + i - 24) * 0.03);
    }
    if (bar % 4 === 0) s.hit('cymbal', b, 0.5);
  });
  return s;
}

export const SCORES: Record<Piece, () => Score> = { menu, hiding, hunting, change };
const LEVELS: Record<Piece, number> = { menu: 0.15, hiding: 0.11, hunting: 0.11, change: 0.17 };
export const CHANGE_LEVEL = LEVELS.change;

/** Renders a loop, yielding between notes so that the caller can spread the work. */
export function* renderTrack(track: Piece): Generator<void, [Samples, Samples]> {
  const s = SCORES[track]();
  const beat = 60 / s.bpm;
  const length = Math.round(s.beats * beat * MUSIC_RATE);
  const left: Samples = new Float32Array(length);
  const right: Samples = new Float32Array(length);
  const struck = new Map<string, Samples>();

  for (const e of s.events) {
    const key = `${e.inst} ${e.n} ${e.len}`;
    let clip = struck.get(key);
    if (!clip) struck.set(key, (clip = strike(e.inst, e.n, e.len * beat)));
    const start = Math.round(e.at * beat * MUSIC_RATE);
    const l = e.gain * Math.sqrt((1 - PAN[e.inst]) / 2);
    const r = e.gain * Math.sqrt((1 + PAN[e.inst]) / 2);
    // Notes that ring past the end wrap round, which is what makes the loop seamless.
    for (let i = 0; i < clip.length; i++) {
      const at = (start + i) % length;
      left[at]! += clip[i]! * l;
      right[at]! += clip[i]! * r;
    }
    yield;
  }

  const k = LEVELS[track] / Math.max(loudness(left, MUSIC_RATE), loudness(right, MUSIC_RATE));
  for (let i = 0; i < length; i++) {
    left[i] = softClip(left[i]! * k);
    right[i] = softClip(right[i]! * k);
  }
  return [left, right];
}
