/**
 * Readies the admin's files for play: decoded once, brought to the loudness of
 * the sound they replace, and cut to its longest length whatever they claimed.
 */
import { isMusic, lengthProblem, maxSeconds, type SoundId } from '../../shared/sounds.ts';
import { loudness, softClip, type Samples } from './dsp.ts';

/** Quieter than this at its loudest, a file is as good as empty. */
const SILENCE = 0.003;
/** How loud the default music is, as `steadyLoudness` hears it. */
export const MUSIC_LEVEL = { menu: 0.067, hiding: 0.034, hunting: 0.036 } as const;
export const BED_LEVEL = 0.021;
const EFFECT_RATE = 44_100;
const SONG_RATE = 32_000;
/** Saves memory on phones and tablets, where a long piece could end the page. */
const SONG_RATE_SMALL = 22_050;

/** Its message is fit to show. Thrown for files that will not play however often they are fetched. */
export class BadSound extends Error {}

const silent = () => new BadSound('That file is silent, or nearly.');

/**
 * RMS over the louder parts, both channels together. Music is matched by this
 * and not by its loudest moment, or a piece with one crash would end up faint.
 * `step` skips samples, to judge a long piece quickly.
 */
export function steadyLoudness(channels: readonly Float32Array[], rate: number, step = 1): number {
  const block = Math.max(step, Math.round((rate * 0.4) / step) * step);
  const blocks: number[] = [];
  const length = channels[0]!.length;
  for (let from = 0; from < length; from += block) {
    const to = Math.min(length, from + block);
    let sum = 0;
    let n = 0;
    for (const d of channels) for (let i = from; i < to; i += step, n++) sum += d[i]! * d[i]!;
    blocks.push(sum / n);
  }
  const mean = (of: number[]) => of.reduce((a, b) => a + b, 0) / of.length;
  const all = mean(blocks);
  // Pauses do not count.
  return Math.sqrt(mean(blocks.filter((x) => x >= all / 10)));
}

/** What to multiply a piece of music by. Its peaks stay below full scale. */
export function songGain(channels: readonly Float32Array[], rate: number, level: number): number {
  const heard = steadyLoudness(channels, rate, 7);
  if (!(heard > SILENCE)) throw silent();
  let peak = 0;
  for (const d of channels) for (let i = 0; i < d.length; i += 7) peak = Math.max(peak, Math.abs(d[i]!));
  return Math.min(level / heard, 0.9 / peak);
}

/** Makes an effect as loud as the one it replaces. `mono` is for sounds with a place in the world. */
export function prepareEffect(id: SoundId, channels: readonly Float32Array[], rate: number, level: number, mono: boolean): Samples[] {
  const bed = id.startsWith('bed_');
  const max = Math.round(maxSeconds(id) * rate);
  const [left, right = left] = channels as [Float32Array, Float32Array?];
  let out: Float32Array[] = channels.length > 1 && !mono ? [left, right] : [left.map((x, i) => (x + right[i]!) / 2)];

  const loudest = Math.max(...out.map((d) => loudness(d, rate)));
  if (!(loudest > SILENCE)) throw silent();
  let from = 0;
  // Silence at the start would make it late.
  if (!bed) while (from < left.length && out.every((d) => Math.abs(d[from]!) < loudest * 0.02)) from++;
  out = out.map((d) => d.slice(from, from + max));

  const heard = bed ? steadyLoudness(out, rate) : Math.max(...out.map((d) => loudness(d, rate)));
  if (!(heard > 0)) throw silent();
  const k = level / heard;
  const fadeIn = rate * 0.002;
  const fadeOut = rate * 0.006;
  return out.map((d) => {
    const last = d.length - 1;
    for (let i = 0; i <= last; i++) d[i] = softClip(d[i]! * k) * Math.min(1, i / fadeIn, (last - i) / fadeOut);
    return d as Samples;
  });
}

const small = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * Decodes a file at the rate it will be kept at. `strict` refuses one that is
 * too long; without it the end is simply not played.
 */
export async function decode(id: SoundId, bytes: ArrayBuffer, strict = false): Promise<{ buffer: AudioBuffer; channels: Float32Array[] }> {
  let buffer: AudioBuffer;
  try {
    const ctx = new OfflineAudioContext(1, 1, isMusic(id) ? (small() ? SONG_RATE_SMALL : SONG_RATE) : EFFECT_RATE);
    buffer = await ctx.decodeAudioData(bytes);
  } catch {
    throw new BadSound('This browser cannot play that file. Export it as MP3 and try again.');
  }
  const long = strict && lengthProblem(id, buffer.duration);
  if (long) throw new BadSound(long);
  return { buffer, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i)) };
}
