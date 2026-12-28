/** A small software synthesiser. Pure arithmetic, so it also runs in tests. */

export type Samples = Float32Array<ArrayBuffer>;
/** A constant, or a curve over the seconds since the note began. */
export type Curve = number | ((t: number) => number);
export type Wave = 'sine' | 'tri' | 'square' | 'saw';
export type FilterKind = 'low' | 'band' | 'high';

export interface Envelope {
  /** Start, seconds from the beginning of the clip. */
  at?: number;
  dur: number;
  gain?: number;
  /** Attack, seconds. */
  a?: number;
  /** Exponential decay time constant; leave out to sustain. */
  d?: number;
  /** Release, inside `dur`. */
  r?: number;
}

export interface FilterSpec {
  kind: FilterKind;
  f: Curve;
  q?: number;
}

export interface ToneSpec extends Envelope {
  f: Curve;
  wave?: Wave;
  /** Vibrato: [rate in Hz, depth as a fraction of the pitch]. */
  vib?: [number, number];
  /** Frequency modulation: [ratio, index]. The index fades with the note. */
  fm?: [number, number];
  filter?: FilterSpec;
}

export interface NoiseSpec extends Envelope {
  filter?: FilterSpec;
}

export interface Syllable {
  f0: number;
  vowel: keyof typeof VOWELS;
  dur: number;
  /** Loudness of the consonant that starts it, 0 - 1. */
  hiss?: number;
}

const VOWELS = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [270, 2290, 3010],
  o: [570, 840, 2410],
  u: [300, 870, 2240],
} as const;

const TAU = Math.PI * 2;
const value = (c: Curve, t: number) => (typeof c === 'number' ? c : c(t));

/** Exponential glide from one value to another, then holding. */
export const glide = (from: number, to: number, seconds: number) => (t: number) =>
  from * Math.pow(to / from, Math.min(1, t / seconds));

export const midi = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

function envelope(s: Envelope, t: number): number {
  const a = s.a ?? 0.004;
  const r = s.r ?? 0.02;
  const body = t < a ? t / a : s.d ? Math.exp(-(t - a) / s.d) : 1;
  return body * Math.min(1, Math.max(0, (s.dur - t) / r));
}

/** State-variable filter: stable while its cutoff moves. */
class Filter {
  private s1 = 0;
  private s2 = 0;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;
  private k = 1;
  private count = 0;

  constructor(private spec: FilterSpec, private rate: number) {}

  run(x: number, t: number): number {
    if (this.count++ % 16 === 0) {
      const f = Math.min(this.rate * 0.45, Math.max(20, value(this.spec.f, t)));
      const g = Math.tan((Math.PI * f) / this.rate);
      this.k = 1 / (this.spec.q ?? 0.707);
      this.a1 = 1 / (1 + g * (g + this.k));
      this.a2 = g * this.a1;
      this.a3 = g * this.a2;
    }
    const v3 = x - this.s2;
    const v1 = this.a1 * this.s1 + this.a2 * v3;
    const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    if (this.spec.kind === 'low') return v2;
    // Scaled so that the peak of the band is 1 whatever the resonance.
    if (this.spec.kind === 'band') return v1 * this.k;
    return x - this.k * v1 - v2;
  }
}

/** Smooths the corner of a saw or square, so that high notes do not alias. */
function blep(phase: number, step: number): number {
  if (phase < step) {
    const x = phase / step;
    return x + x - x * x - 1;
  }
  if (phase > 1 - step) {
    const x = (phase - 1) / step;
    return x * x + x + x + 1;
  }
  return 0;
}

function oscillator(wave: Wave, phase: number, step: number): number {
  switch (wave) {
    case 'sine': return Math.sin(phase * TAU);
    case 'tri': return 1 - 4 * Math.abs(phase - 0.5);
    case 'saw': return 2 * phase - 1 - blep(phase, step);
    case 'square': return (phase < 0.5 ? 1 : -1) + blep(phase, step) - blep((phase + 0.5) % 1, step);
  }
}

export class Clip {
  readonly data: Samples;

  constructor(seconds: number, readonly rng: () => number, readonly rate = 44100) {
    this.data = new Float32Array(Math.ceil(seconds * rate));
  }

  private each(s: Envelope, sample: (t: number, env: number) => number): this {
    const start = Math.round((s.at ?? 0) * this.rate);
    const n = Math.min(Math.round(s.dur * this.rate), this.data.length - start);
    const gain = s.gain ?? 1;
    for (let i = 0; i < n; i++) {
      const t = i / this.rate;
      const env = envelope(s, t);
      this.data[start + i]! += sample(t, env) * env * gain;
    }
    return this;
  }

  tone(s: ToneSpec): this {
    const filter = s.filter && new Filter(s.filter, this.rate);
    const wave = s.wave ?? 'sine';
    let phase = 0;
    let modPhase = 0;
    return this.each(s, (t, env) => {
      let f = value(s.f, t);
      if (s.vib) f *= 1 + s.vib[1] * Math.sin(TAU * s.vib[0] * t);
      const step = Math.min(0.49, f / this.rate);
      phase = (phase + step) % 1;
      let p = phase;
      if (s.fm) {
        modPhase = (modPhase + step * s.fm[0]) % 1;
        p = (((phase + (Math.sin(modPhase * TAU) * s.fm[1] * env) / TAU) % 1) + 1) % 1;
      }
      const x = oscillator(wave, p, step);
      return filter ? filter.run(x, t) : x;
    });
  }

  noise(s: NoiseSpec): this {
    const filter = s.filter && new Filter(s.filter, this.rate);
    return this.each(s, (t) => {
      const x = this.rng() * 2 - 1;
      return filter ? filter.run(x, t) : x;
    });
  }

  /** Reedy brass: the tone brightens as it gets louder. */
  brass(s: Envelope & { f: Curve; bright?: number; vib?: [number, number] }): this {
    const bright = s.bright ?? 6;
    const a = s.a ?? 0.03;
    const base = value(s.f, 0);
    return this.tone({
      a, r: 0.05, ...s, wave: 'saw',
      filter: { kind: 'low', q: 0.9, f: (t) => base * (1.2 + bright * Math.min(1, t / (a * 1.5)) * Math.exp(-t * 1.5)) },
    });
  }

  /** Nonsense speech: a buzz through three mouth resonances per syllable. */
  speech(at: number, syllables: readonly Syllable[], gain = 1): this {
    for (const s of syllables) {
      if (s.hiss) this.noise({ at, dur: 0.05, d: 0.018, gain: gain * s.hiss, filter: { kind: 'band', f: 2600, q: 0.8 } });
      VOWELS[s.vowel].forEach((formant, i) => {
        this.tone({
          at: at + 0.015, dur: s.dur, a: 0.018, r: 0.045, wave: 'saw', gain: gain * [1.6, 1.1, 0.7][i]!,
          f: (t) => s.f0 * (1.06 - (0.16 * t) / s.dur), vib: [6, 0.012],
          filter: { kind: 'band', f: formant, q: 6 },
        });
      });
      at += s.dur + 0.025;
    }
    return this;
  }

  /** Filters everything written so far. */
  filter(spec: FilterSpec): this {
    const f = new Filter(spec, this.rate);
    for (let i = 0; i < this.data.length; i++) this.data[i] = f.run(this.data[i]!, i / this.rate);
    return this;
  }

  drive(amount: number): this {
    for (let i = 0; i < this.data.length; i++) this.data[i] = Math.tanh(this.data[i]! * amount);
    return this;
  }

  /** Brings the loudest 50 ms to `level` RMS, rounds off peaks and fades the end. */
  finish(level: number): Samples {
    const d = this.data;
    const loudest = loudness(d, this.rate);
    const k = loudest > 0 ? level / loudest : 0;
    const fade = Math.min(d.length, Math.round(this.rate * 0.006));
    for (let i = 0; i < d.length; i++) {
      d[i] = softClip(d[i]! * k) * Math.min(1, (d.length - 1 - i) / fade);
    }
    return d;
  }
}

export function softClip(x: number): number {
  const m = Math.abs(x);
  return m <= 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((m - 0.6) / 0.38));
}

/** RMS of the loudest 50 ms window. */
export function loudness(d: Float32Array, rate: number): number {
  const window = Math.round(rate * 0.05);
  let sum = 0;
  let best = 0;
  for (let i = 0; i < d.length; i++) {
    sum += d[i]! * d[i]!;
    if (i >= window) sum -= d[i - window]! * d[i - window]!;
    if (sum > best) best = sum;
  }
  return Math.sqrt(best / window);
}
