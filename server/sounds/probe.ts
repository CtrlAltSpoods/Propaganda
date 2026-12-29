/**
 * Tells what a sound file is and how long it lasts from its bytes alone. The
 * three kinds it knows are those every browser plays, iPhone and iPad included.
 */

/** Its message can be shown to the uploader. */
export class SoundError extends Error {
  override name = 'SoundError';
}

export interface Probed {
  ext: 'mp3' | 'wav' | 'm4a';
  seconds: number;
}

const broken = (kind: string) => new SoundError(`That ${kind} file is damaged or incomplete. Export it again and retry.`);

export function probeSound(bytes: Uint8Array): Probed {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE' ? wav(b)
    : b.toString('latin1', 4, 8) === 'ftyp' ? m4a(b)
    : mp3(b);
  if (!found) throw new SoundError('That is not an MP3, M4A or WAV file. Those three play on every device, so convert it to one of them.');
  if (!(found.seconds > 0) || !Number.isFinite(found.seconds)) throw new SoundError('That file has no sound in it.');
  return found;
}

// --------------------------------------------------------------------- WAV

function wav(b: Buffer): Probed {
  let bytesPerSecond = 0;
  for (let at = 12; at + 8 <= b.length;) {
    const kind = b.toString('latin1', at, at + 4);
    // Programs that write as they record leave the size at its maximum.
    const size = Math.min(b.readUInt32LE(at + 4), b.length - at - 8);
    const body = at + 8;
    if (kind === 'fmt ') {
      if (size < 16) throw broken('WAV');
      let format = b.readUInt16LE(body);
      if (format === 0xfffe && size >= 26) format = b.readUInt16LE(body + 24);
      const channels = b.readUInt16LE(body + 2);
      const rate = b.readUInt32LE(body + 4);
      const bits = b.readUInt16LE(body + 14);
      const plain = (format === 1 && [8, 16, 24, 32].includes(bits)) || (format === 3 && bits === 32);
      if (!plain || channels < 1 || channels > 2 || rate < 8000 || rate > 96_000) {
        throw new SoundError('That kind of WAV file does not play in every browser. Export it as 16-bit stereo or mono, or as MP3.');
      }
      bytesPerSecond = (rate * channels * bits) / 8;
    } else if (kind === 'data') {
      if (!bytesPerSecond) throw broken('WAV');
      return { ext: 'wav', seconds: size / bytesPerSecond };
    }
    at = body + size + (size % 2);
  }
  throw broken('WAV');
}

// --------------------------------------------------------------------- MP3

const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
} as const;
const RATES = [44_100, 48_000, 32_000];

/** One frame of MPEG layer III, or null when there is none at `at`. */
function frame(b: Buffer, at: number): { size: number; samples: number; rate: number } | null {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1]! & 0xe0) !== 0xe0) return null;
  const version = (b[at + 1]! >> 3) & 3; // 0: 2.5, 2: 2, 3: 1
  const layer = (b[at + 1]! >> 1) & 3;
  const bitrate = b[at + 2]! >> 4;
  const rateIndex = (b[at + 2]! >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrate === 0 || bitrate === 15 || rateIndex === 3) return null;
  const rate = RATES[rateIndex]! / (version === 3 ? 1 : version === 2 ? 2 : 4);
  const samples = version === 3 ? 1152 : 576;
  const kbps = BITRATES[version === 3 ? 1 : 2][bitrate]!;
  return { size: Math.floor((samples / 8 * kbps * 1000) / rate) + ((b[at + 2]! >> 1) & 1), samples, rate };
}

/** Counts every frame, because a header that states the length may be wrong. */
function mp3(b: Buffer): Probed | null {
  let at = 0;
  while (at + 10 <= b.length && b.toString('latin1', at, at + 3) === 'ID3') {
    const size = [6, 7, 8, 9].reduce((n, i) => n * 128 + (b[at + i]! & 0x7f), 0);
    at += 10 + size + (b[at + 5]! & 0x10 ? 10 : 0);
  }
  const start = at;
  let frames = 0;
  let sound = 0;
  let seconds = 0;
  while (at < b.length) {
    const f = frame(b, at);
    const next = f && at + f.size;
    // Two bytes can look like a frame by chance; the start of the next one settles it.
    if (f && (next === b.length || frame(b, next!) || (frames > 0 && next! < b.length && isTag(b, next!)))) {
      frames++;
      sound += f.size;
      seconds += f.samples / f.rate;
      at = next!;
    } else if (frames > 0 && isTag(b, at)) break;
    else {
      at++;
      if (frames === 0 && at - start > 64 * 1024) return null;
    }
  }
  if (frames < 2) return null;
  // Tags at the end are small. Anything else means that much of the file is not sound.
  if (sound < (at - start) * 0.8) throw broken('MP3');
  return { ext: 'mp3', seconds };
}

const isTag = (b: Buffer, at: number) => b.toString('latin1', at, at + 3) === 'TAG' || b.toString('latin1', at, at + 8) === 'APETAGEX';

// --------------------------------------------------------------------- M4A

interface Box { kind: string; from: number; to: number }

function* boxes(b: Buffer, from: number, to: number): Generator<Box> {
  for (let at = from; at + 8 <= to;) {
    let size = b.readUInt32BE(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) {
      size = Number(b.readBigUInt64BE(at + 8));
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head || at + size > to) throw broken('M4A');
    yield { kind: b.toString('latin1', at + 4, at + 8), from: at + head, to: at + size };
    at += size;
  }
}

function inside(b: Buffer, box: Box, ...path: string[]): Box | null {
  let here = box;
  for (const kind of path) {
    const next = [...boxes(b, here.from, here.to)].find((x) => x.kind === kind);
    if (!next) return null;
    here = next;
  }
  return here;
}

function m4a(b: Buffer): Probed {
  try {
    const moov = inside(b, { kind: '', from: 0, to: b.length }, 'moov');
    if (!moov) throw broken('M4A');
    let seconds = 0;
    for (const trak of boxes(b, moov.from, moov.to)) {
      if (trak.kind !== 'trak') continue;
      const handler = inside(b, trak, 'mdia', 'hdlr');
      const kind = handler && b.toString('latin1', handler.from + 8, handler.from + 12);
      if (kind === 'vide') throw new SoundError('That is a video. Export only its sound, as MP3 or M4A.');
      if (kind !== 'soun') continue;
      const header = inside(b, trak, 'mdia', 'mdhd');
      const table = inside(b, trak, 'mdia', 'minf', 'stbl');
      const [stsd, stts, stsz] = ['stsd', 'stts', 'stsz'].map((k) => table && inside(b, table, k));
      if (!header || !stsd || !stts || !stsz) throw broken('M4A');
      if (b.toString('latin1', stsd.from + 12, stsd.from + 16) !== 'mp4a') {
        throw new SoundError('That M4A file is not in the AAC format, which is the one every browser plays. Export it as AAC or MP3.');
      }
      const scale = b.readUInt32BE(header.from + (b[header.from] === 1 ? 20 : 12));
      let time = 0;
      let samples = 0;
      const runs = b.readUInt32BE(stts.from + 4);
      if (runs * 8 > stts.to - stts.from) throw broken('M4A');
      for (let i = 0; i < runs; i++) {
        const count = b.readUInt32BE(stts.from + 8 + i * 8);
        samples += count;
        time += count * b.readUInt32BE(stts.from + 12 + i * 8);
      }
      // The sound the table promises must be in the file.
      const each = b.readUInt32BE(stsz.from + 4);
      const count = b.readUInt32BE(stsz.from + 8);
      let bytes = each * count;
      if (!each) {
        if (count * 4 > stsz.to - stsz.from) throw broken('M4A');
        for (let i = 0; i < count; i++) bytes += b.readUInt32BE(stsz.from + 12 + i * 4);
      }
      if (!scale || count !== samples || bytes > b.length) throw broken('M4A');
      seconds = Math.max(seconds, time / scale);
    }
    return { ext: 'm4a', seconds };
  } catch (e) {
    // A size that points outside the file.
    if (e instanceof RangeError) throw broken('M4A');
    throw e;
  }
}
