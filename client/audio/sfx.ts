/** Every sound effect and taunt, as recipes for the synthesiser in dsp.ts. */
import { createRng } from '../../shared/rng.ts';
import type { MapStyle } from '../../shared/types.ts';
import type { Sfx } from '../contracts.ts';
import { Clip, glide, loudness, midi, type Samples } from './dsp.ts';

/** Not part of the world: these ignore the map's echoes and tone. */
export const INTERFACE_SOUNDS: ReadonlySet<Sfx> = new Set([
  'ui_hover', 'ui_click', 'ui_error', 'countdown', 'round_start', 'hunt_start', 'win', 'lose', 'cheater',
]);

export interface Sound {
  /** Loudest 50 ms, RMS. */
  level: number;
  /** Metres at which it is at full volume; it fades beyond that. */
  near: number;
  /** Different takes, so that repeats do not sound mechanical. */
  takes: number;
  /** Random pitch change per play, as a fraction. */
  vary: number;
  /** Has a drier, weightier version for natural maps. */
  styled: boolean;
  /** Meant to carry: reaches further on large maps. */
  carries: boolean;
  /** `real` is true on natural maps, and only ever true when `styled`. */
  make(rng: () => number, real: boolean, take: number): Clip;
}

const sound = (s: Partial<Sound> & Pick<Sound, 'make'>): Sound =>
  ({ level: 0.2, near: 4, takes: 1, vary: 0, styled: false, carries: false, ...s });

/** A low knock with a click on top: the basis of most impacts. */
function thud(c: Clip, at: number, f: number, d: number, gain = 1): Clip {
  return c
    .tone({ at, dur: d * 6, f: glide(f * 1.9, f, 0.04), a: 0.001, d, gain })
    .noise({ at, dur: 0.03, a: 0.001, d: 0.006, gain: gain * 0.5, filter: { kind: 'low', f: 3500 } });
}

function wood(c: Clip, at: number, f: number, gain = 1): Clip {
  return c
    .tone({ at, dur: 0.2, f, a: 0.001, d: 0.03, gain })
    .tone({ at, dur: 0.12, f: f * 2.71, a: 0.001, d: 0.014, gain: gain * 0.5 })
    .noise({ at, dur: 0.02, a: 0.001, d: 0.004, gain: gain * 0.4 });
}

function bell(c: Clip, at: number, f: number, d: number, gain = 1): Clip {
  return c
    .tone({ at, dur: d * 5, f, a: 0.002, d, gain })
    .tone({ at, dur: d * 3, f: f * 2.76, a: 0.001, d: d * 0.5, gain: gain * 0.35 })
    .tone({ at, dur: d * 2, f: f * 5.4, a: 0.001, d: d * 0.2, gain: gain * 0.15 });
}

function paper(c: Clip, at: number, dur: number, gain = 1): Clip {
  for (let t = 0; t < dur; t += 0.015 + c.rng() * 0.05) {
    c.noise({
      at: at + t, dur: 0.05, a: 0.004, d: 0.012, gain: gain * (0.3 + 0.7 * c.rng()) * (1 - (0.7 * t) / dur),
      filter: { kind: 'band', f: 2200 + c.rng() * 4500, q: 1.1 },
    });
  }
  return c;
}

/** A line of brass: [note, start, length] in beats. */
function fanfare(c: Clip, beat: number, notes: readonly (readonly [number, number, number])[], gain = 1): Clip {
  for (const [n, at, len] of notes) {
    c.brass({ at: at * beat, dur: len * beat * 0.95, f: midi(n), a: 0.02, gain });
    c.brass({ at: at * beat, dur: len * beat * 0.95, f: midi(n) * 1.004, a: 0.03, gain: gain * 0.5 });
  }
  return c;
}

/** A crowd that disapproves: many voices on one long "boo", each a little late and a little flat. */
function boo(rng: () => number, seconds: number, voices: number, rate: number): Clip {
  const crowd = new Clip(seconds, rng, rate);
  for (let i = 0; i < voices; i++) {
    const f0 = 88 * Math.pow(2.6, (i + rng() * 0.8) / voices);
    const at = rng() * 0.32;
    const dur = seconds - at - rng() * 0.7;
    crowd.tone({
      at, dur, wave: 'saw', a: 0.12 + rng() * 0.15, r: 0.7, gain: 0.7 + rng() * 0.5,
      // Up a touch, then sagging.
      f: (t) => f0 * (0.94 + 0.1 * Math.min(1, t / 0.4) - (0.24 * t) / seconds), vib: [4 + rng() * 2.5, 0.012],
    });
  }
  crowd.noise({ dur: seconds, a: 0.3, r: 0.9, gain: 1.1 });
  // The mouth: from the closed lips of the b to a long oo.
  const out = new Clip(seconds, rng, rate);
  for (const [f, q, gain] of [[330, 3, 1], [820, 4, 0.75], [2300, 3, 0.16]] as const) {
    const part = new Clip(seconds, rng, rate);
    part.data.set(crowd.data);
    part.filter({ kind: 'band', q, f: (t) => f * (0.6 + 0.4 * Math.min(1, t / 0.3)) });
    for (let i = 0; i < out.data.length; i++) out.data[i]! += part.data[i]! * gain;
  }
  return out;
}

export const SFX: Record<Sfx, Sound> = {
  // ---------------------------------------------------------------- interface
  ui_hover: sound({
    level: 0.035, vary: 0.03,
    make: (rng) => new Clip(0.06, rng).tone({ dur: 0.05, f: 1150, wave: 'tri', a: 0.002, d: 0.01 }),
  }),
  ui_click: sound({
    // A typewriter key.
    level: 0.12, vary: 0.04,
    make: (rng) => {
      const c = new Clip(0.16, rng);
      wood(c, 0, 620, 0.8);
      return wood(c, 0.045, 980, 0.4);
    },
  }),
  ui_error: sound({
    level: 0.14,
    make: (rng) => new Clip(0.36, rng)
      .tone({ dur: 0.13, f: 196, wave: 'square', filter: { kind: 'low', f: 1300 } })
      .tone({ at: 0.16, dur: 0.18, f: 147, wave: 'square', filter: { kind: 'low', f: 1100 } }),
  }),
  countdown: sound({
    level: 0.14,
    make: (rng) => bell(wood(new Clip(0.4, rng), 0, 900, 0.9), 0, 1320, 0.05, 0.4),
  }),

  // ------------------------------------------------------------------- rounds
  round_start: sound({
    level: 0.2,
    make: (rng) => fanfare(new Clip(1.7, rng), 0.15, [
      [67, 0, 1], [67, 1, 0.5], [67, 1.5, 0.5], [72, 2, 2], [76, 4, 1], [79, 5, 5],
      [60, 2, 2], [64, 5, 5], [72, 5, 5],
    ]),
  }),
  hunt_start: sound({
    // A hand-cranked siren, then a stamp.
    level: 0.22,
    make: (rng) => {
      const pitch = (t: number) => 210 + 420 * Math.sin(Math.PI * Math.min(1, t / 1.7)) ** 0.8;
      const c = new Clip(2.3, rng)
        .tone({ dur: 1.7, f: pitch, wave: 'saw', a: 0.15, r: 0.3, gain: 0.6, filter: { kind: 'low', f: 1900 } })
        .tone({ dur: 1.7, f: (t) => pitch(t) * 1.21, wave: 'square', a: 0.15, r: 0.3, gain: 0.3, filter: { kind: 'low', f: 1500 } });
      return thud(c, 1.72, 75, 0.09, 1.6);
    },
  }),
  win: sound({
    level: 0.22,
    make: (rng) => {
      const c = fanfare(new Clip(3, rng), 0.17, [
        [60, 0, 1], [64, 1, 1], [67, 2, 1], [72, 3, 2], [67, 5, 1], [72, 6, 9],
        [64, 6, 9], [67, 6, 9], [76, 6, 9], [48, 3, 2], [48, 6, 9],
      ]);
      for (const at of [0.51, 1.02, 1.9]) c.noise({ at, dur: 1, a: 0.002, d: 0.25, gain: 0.35, filter: { kind: 'high', f: 5000 } });
      return c;
    },
  }),
  lose: sound({
    // Four falling notes on a trombone that has given up.
    level: 0.2,
    make: (rng) => {
      const c = new Clip(2.5, rng);
      [58, 57, 56].forEach((n, i) => c.brass({ at: i * 0.36, dur: 0.33, f: midi(n), bright: 4 }));
      return c.brass({ at: 1.08, dur: 1.3, f: glide(midi(55), midi(52), 1.3), bright: 4, vib: [5.5, 0.03], r: 0.4 });
    },
  }),

  cheater: sound({
    // The whole room boos while a police car wails outside. The knocks are the
    // hammer, the boot and the door in client/ui/alarm.css, at the same moments.
    level: 0.26,
    make: (rng) => {
      // Worked out at half the rate, which loses nothing down here and spares slow phones a stutter.
      const c = new Clip(6.6, rng), half = c.rate / 2;
      const crowd = boo(rng, 5.4, 11, half);
      const siren = new Clip(5.4, rng, half).tone({
        dur: 5.4, wave: 'square', a: 0.25, r: 1, f: (t) => 620 * Math.pow(2.1, 0.5 - 0.5 * Math.cos((Math.PI * 2 * t) / 1.45)),
        filter: { kind: 'low', f: 1700 },
      });
      const quiet = (0.4 * loudness(crowd.data, half)) / loudness(siren.data, half);
      const at = (i: number) => (i < crowd.data.length ? crowd.data[i]! + siren.data[i]! * quiet : 0);
      for (let i = 0; i < c.data.length; i++) c.data[i] = i % 2 ? (at(i >> 1) + at((i >> 1) + 1)) / 2 : at(i >> 1);
      const knock = 2.2 * loudness(crowd.data, half);
      thud(c, 2.9, 85, 0.07, knock);
      for (let i = 0; i < 9; i++) bell(c, 2.92 + rng() * 0.45, 1500 + rng() * 2200, 0.03, knock * 0.22);
      thud(c, 5.3, 62, 0.08, knock);
      return wood(thud(c, 6, 95, 0.05, knock), 6, 240, knock * 0.6);
    },
  }),

  // --------------------------------------------------------------- the stamper
  shot: sound({
    level: 0.24, near: 7, takes: 3, vary: 0.05, styled: true, carries: true,
    make: (rng, real) => {
      const c = new Clip(real ? 0.55 : 0.4, rng);
      if (real) {
        thud(c, 0, 68, 0.06, 1.3);
        c.noise({ dur: 0.35, a: 0.001, d: 0.045, gain: 1.1, filter: { kind: 'low', f: glide(5200, 500, 0.2) } });
        c.noise({ at: 0.09, dur: 0.4, a: 0.02, d: 0.09, gain: 0.16, filter: { kind: 'high', f: 3200 } });
        return wood(c, 0.13, 430, 0.18);
      }
      thud(c, 0, 105, 0.045, 1.2);
      c.noise({ dur: 0.12, a: 0.001, d: 0.02, gain: 0.6, filter: { kind: 'band', f: 1500, q: 0.8 } });
      return c.tone({ at: 0.03, dur: 0.33, f: glide(260, 520, 0.25), wave: 'tri', vib: [32, 0.09], d: 0.08, gain: 0.35 });
    },
  }),
  shot_wrong: sound({
    // Wood takes the stamp, followed by an unimpressed buzzer.
    level: 0.2, near: 5, takes: 2, vary: 0.03, styled: true,
    make: (rng, real) => {
      const c = wood(new Clip(0.5, rng), 0, real ? 210 : 330, 1.2);
      if (real) c.noise({ dur: 0.2, a: 0.001, d: 0.03, gain: 0.5, filter: { kind: 'low', f: 2400 } });
      return c.tone({ at: 0.09, dur: 0.3, f: 118, wave: 'square', r: 0.06, gain: 0.3, filter: { kind: 'low', f: 900 } });
    },
  }),
  hit: sound({
    level: 0.22, near: 6, takes: 2, vary: 0.03,
    make: (rng) => {
      const c = thud(new Clip(0.6, rng), 0, 120, 0.04);
      bell(c, 0.02, 1175, 0.09, 0.45);
      return bell(c, 0.08, 1760, 0.09, 0.4);
    },
  }),
  hurt: sound({
    level: 0.2, near: 4, takes: 2, vary: 0.05,
    make: (rng) => thud(new Clip(0.4, rng), 0, 85, 0.06)
      .tone({ at: 0.02, dur: 0.24, f: glide(420, 190, 0.2), wave: 'saw', d: 0.1, gain: 0.45, filter: { kind: 'low', f: 1400 } }),
  }),
  caught: sound({
    // The rubber stamp comes down: one heavy thump and a ring of approval.
    level: 0.25, near: 8, carries: true,
    make: (rng) => {
      const c = thud(new Clip(1.1, rng), 0, 62, 0.11, 1.5);
      c.noise({ dur: 0.2, a: 0.001, d: 0.03, gain: 0.7, filter: { kind: 'low', f: 1800 } });
      for (const [i, n] of [79, 83, 86].entries()) bell(c, 0.14 + i * 0.07, midi(n), 0.14, 0.4);
      return paper(c, 0.05, 0.3, 0.25);
    },
  }),
  hunter_down: sound({
    level: 0.22, near: 8, carries: true, styled: true,
    make: (rng, real) => {
      const c = new Clip(1.5, rng)
        .brass({ dur: 0.65, f: glide(midi(60), midi(43), 0.65), bright: 4, vib: [7, 0.02] });
      thud(c, 0.68, real ? 58 : 80, 0.08, 1.3);
      if (real) return c.noise({ at: 0.68, dur: 0.4, a: 0.003, d: 0.08, gain: 0.5, filter: { kind: 'low', f: 900 } });
      // The helmet settles.
      for (const [i, t] of [0.8, 0.95, 1.06, 1.14, 1.2].entries()) bell(c, t, 700 + i * 25, 0.035, 0.45 - i * 0.07);
      return c;
    },
  }),

  // ------------------------------------------------------------------- tricks
  disguise: sound({
    level: 0.15, near: 3, takes: 2, vary: 0.05,
    make: (rng) => paper(new Clip(0.5, rng), 0, 0.18, 0.5)
      .noise({ dur: 0.24, a: 0.08, d: 0.07, gain: 0.7, filter: { kind: 'band', q: 1.2, f: glide(500, 3600, 0.22) } })
      .tone({ at: 0.18, dur: 0.16, f: glide(330, 950, 0.07), d: 0.035, gain: 0.9 }),
  }),
  decoy: sound({
    level: 0.17, near: 3, vary: 0.03,
    make: (rng) => {
      const c = new Clip(0.5, rng).tone({ dur: 0.14, f: glide(240, 760, 0.09), d: 0.05 });
      wood(c, 0.13, 300, 0.9);
      return wood(c, 0.21, 360, 0.4);
    },
  }),
  decoy_break: sound({
    level: 0.22, near: 6, takes: 2, vary: 0.05, styled: true,
    make: (rng, real) => {
      const c = new Clip(real ? 1 : 0.8, rng)
        .noise({ dur: 0.25, a: 0.001, d: 0.04, filter: { kind: 'low', f: glide(6000, 900, 0.15) } });
      thud(c, 0, real ? 95 : 150, 0.05);
      for (let i = 0; i < 9; i++) wood(c, 0.03 + rng() * (real ? 0.6 : 0.4), (real ? 260 : 420) * (1 + rng() * 2), 0.5 * (0.3 + rng()));
      return real ? c : c.tone({ at: 0.06, dur: 0.4, f: glide(700, 180, 0.4), wave: 'tri', vib: [18, 0.08], d: 0.16, gain: 0.35 });
    },
  }),
  leaflets: sound({
    level: 0.19, near: 6, styled: true,
    make: (rng, real) => {
      const c = new Clip(1.3, rng).noise({ dur: 0.2, a: 0.001, d: 0.04, filter: { kind: 'low', f: 1500 } });
      if (!real) c.tone({ dur: 0.12, f: glide(900, 260, 0.08), d: 0.03, gain: 0.7 });
      return paper(c, 0.04, 1.15, 1.2);
    },
  }),
  megaphone: sound({
    // Feedback, then a command nobody could transcribe.
    level: 0.25, near: 9, carries: true,
    make: (rng) => new Clip(1.7, rng)
      .tone({ dur: 0.3, f: glide(1500, 1720, 0.3), a: 0.1, r: 0.08, gain: 0.25 })
      .speech(0.3, [
        { f0: 175, vowel: 'a', dur: 0.2, hiss: 0.8 }, { f0: 150, vowel: 'e', dur: 0.14, hiss: 0.6 },
        { f0: 205, vowel: 'o', dur: 0.24, hiss: 0.9 }, { f0: 225, vowel: 'a', dur: 0.45, hiss: 1 },
      ])
      .filter({ kind: 'high', f: 450 }).drive(3).filter({ kind: 'low', f: 3400 }),
  }),

  // ----------------------------------------------------------------- movement
  footstep: sound({
    level: 0.09, near: 2, takes: 5, vary: 0.08, styled: true,
    make: (rng, real, take) => {
      const c = new Clip(0.22, rng);
      if (!real) return thud(wood(c, 0, 230 + take * 14, 0.5), 0, 95, 0.02, 0.8);
      // Heel, then the scuff of the sole.
      thud(c, 0, 72 + take * 4, 0.018, 0.9);
      c.noise({ dur: 0.08, a: 0.002, d: 0.014, gain: 0.7, filter: { kind: 'low', f: 1500 + take * 180 } });
      return c.noise({ at: 0.05, dur: 0.13, a: 0.02, d: 0.03, gain: 0.35, filter: { kind: 'band', f: 2100 + take * 250, q: 0.7 } });
    },
  }),
  jump: sound({
    level: 0.1, near: 2, takes: 2, vary: 0.06, styled: true,
    make: (rng, real) => {
      const c = new Clip(0.26, rng)
        .noise({ dur: 0.18, a: 0.03, d: 0.05, gain: 0.7, filter: { kind: 'band', f: glide(500, 1500, 0.15), q: 0.8 } });
      return real ? thud(c, 0, 90, 0.015, 0.6) : c.tone({ dur: 0.2, f: glide(190, 430, 0.16), wave: 'tri', d: 0.09, gain: 0.8 });
    },
  }),
  land: sound({
    level: 0.14, near: 3, takes: 3, vary: 0.06, styled: true,
    make: (rng, real) => {
      const c = thud(new Clip(0.35, rng), 0, real ? 60 : 85, real ? 0.045 : 0.035);
      c.noise({ dur: 0.18, a: 0.001, d: 0.03, gain: 0.6, filter: { kind: 'low', f: real ? 1300 : 900 } });
      return real ? c.noise({ at: 0.04, dur: 0.2, a: 0.02, d: 0.04, gain: 0.25, filter: { kind: 'band', f: 2600 } }) : c;
    },
  }),
  lock: sound({
    level: 0.12, near: 2, vary: 0.03,
    make: (rng) => {
      const c = wood(new Clip(0.22, rng), 0, 1300, 0.6);
      return thud(wood(c, 0.07, 720, 0.9), 0.07, 160, 0.015, 0.7);
    },
  }),
};

/** The eight taunts, in the order of TAUNT_NAMES. */
const TAUNTS: readonly ((c: Clip) => Clip)[] = [
  // Bugle
  (c) => {
    [[67, 0, 0.13], [72, 0.15, 0.13], [76, 0.3, 0.13], [79, 0.45, 0.3], [76, 0.78, 0.13], [79, 0.93, 0.6]].forEach(
      ([n, at, dur]) => c.brass({ at: at!, dur: dur!, f: midi(n!), a: 0.015, bright: 9, vib: [6, dur! > 0.5 ? 0.012 : 0] }));
    return c;
  },
  // Squeak
  (c) => {
    for (const at of [0, 0.42]) {
      c.tone({ at, dur: 0.16, f: glide(900, 1900, 0.13), wave: 'tri', a: 0.02, r: 0.04, fm: [2, 1.2] });
      c.tone({ at: at + 0.18, dur: 0.16, f: glide(1700, 800, 0.15), wave: 'tri', a: 0.02, r: 0.05, gain: 0.8, fm: [2, 1] });
    }
    return c;
  },
  // Honk
  (c) => {
    for (const [at, dur] of [[0, 0.2], [0.28, 0.45]] as const) {
      c.tone({ at, dur, f: glide(290, 262, dur), wave: 'square', a: 0.012, r: 0.05, filter: { kind: 'band', f: 950, q: 1.4 } });
      c.tone({ at, dur, f: glide(294, 265, dur), wave: 'saw', a: 0.012, r: 0.05, gain: 0.7, filter: { kind: 'low', f: 2400 } });
    }
    return c;
  },
  // Slide whistle
  (c) => {
    const f = (t: number) => (t < 0.75 ? 520 * Math.pow(3.4, t / 0.75) : 1768 * Math.pow(0.24, (t - 0.75) / 0.7));
    return c
      .tone({ dur: 1.45, f, a: 0.04, r: 0.1, vib: [7, 0.012] })
      .tone({ dur: 1.45, f: (t) => f(t) * 2, a: 0.04, r: 0.1, gain: 0.12 })
      .noise({ dur: 1.45, a: 0.05, r: 0.1, gain: 0.25, filter: { kind: 'band', f, q: 5 } });
  },
  // Announcement
  (c) => {
    bell(c, 0, midi(79), 0.16, 0.8);
    bell(c, 0.24, midi(75), 0.2, 0.8);
    return c.speech(0.62, [
      { f0: 135, vowel: 'a', dur: 0.12, hiss: 0.6 }, { f0: 150, vowel: 'e', dur: 0.1 }, { f0: 142, vowel: 'o', dur: 0.16, hiss: 0.8 },
      { f0: 128, vowel: 'i', dur: 0.1, hiss: 0.5 }, { f0: 158, vowel: 'u', dur: 0.14, hiss: 0.7 }, { f0: 120, vowel: 'a', dur: 0.28, hiss: 0.6 },
    ], 1.3).filter({ kind: 'high', f: 350 }).drive(2).filter({ kind: 'low', f: 3600 });
  },
  // Cuckoo
  (c) => {
    for (const at of [0, 0.75]) {
      for (const [n, dt] of [[79, 0], [75, 0.27]] as const) {
        c.tone({ at: at + dt, dur: 0.24, f: midi(n), a: 0.03, r: 0.09 });
        c.tone({ at: at + dt, dur: 0.24, f: midi(n) * 3, a: 0.03, r: 0.09, gain: 0.08 });
        c.noise({ at: at + dt, dur: 0.2, a: 0.02, r: 0.08, gain: 0.2, filter: { kind: 'band', f: midi(n), q: 4 } });
      }
      wood(c, at + 0.6, 1100, 0.4);
    }
    return c;
  },
  // Rattle
  (c) => {
    let gap = 0.055;
    for (let t = 0; t < 1.15; t += gap) {
      gap = 0.03 + 0.03 * Math.abs(Math.cos((t * Math.PI) / 0.55));
      wood(c, t, 720 + c.rng() * 160, 0.8);
      wood(c, t + 0.008, 1250, 0.35);
    }
    return c;
  },
  // Tuba
  (c) => {
    [[34, 0, 0.2], [41, 0.24, 0.2], [34, 0.48, 0.2], [29, 0.72, 0.7]].forEach(([n, at, dur]) => {
      // Upper partials keep it audible on laptop speakers.
      c.brass({ at: at!, dur: dur!, f: midi(n!), a: 0.03, bright: 9, vib: [5, dur! > 0.5 ? 0.02 : 0] });
      c.brass({ at: at!, dur: dur!, f: midi(n! + 12), a: 0.03, bright: 8, gain: 0.6 });
    });
    return c;
  },
];

export const TAUNT_RECIPES = TAUNTS.length;

/** Taunts are equally loud, so that no choice is a tactical mistake. */
export const TAUNT_SOUND = { level: 0.25, near: 8, vary: 0, carries: true };

export function renderSfx(name: Sfx, style: MapStyle, take: number): Samples {
  const s = SFX[name];
  const rng = createRng(1 + take * 7919 + name.length * 131);
  return s.make(rng, s.styled && style === 'natural', take).finish(s.level);
}

export function renderTaunt(id: number): Samples {
  return TAUNTS[id]!(new Clip(2, createRng(500 + id))).finish(TAUNT_SOUND.level);
}
