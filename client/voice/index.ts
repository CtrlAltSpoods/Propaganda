/**
 * Voice chat. The microphone is encoded as Opus and sent to the server on the
 * game's own connection; the voices the server passes back are decoded and
 * played from where their speakers stand, louder the nearer they are.
 *
 * The server alone decides whose voice arrives here. A voice with a place in
 * the map is only played once a snapshot has shown where that player is.
 */
import { occlusion, type Probe } from '../audio/space.ts';
import {
  VOICE_BITRATE, VOICE_FRAME, VOICE_PACKET_US, VOICE_RATE, packVoiceUp, parseVoiceDown, voiceGain,
} from '../../shared/voice.ts';
import type { Vec3 } from '../../shared/types.ts';

/** Where the listener is and where everyone it can see is, for one drawn frame. */
export interface VoiceScene {
  ear: Vec3;
  yaw: number;
  players: readonly { id: string; pos: Vec3 }[];
  /** Lets walls muffle voices. */
  probe: Probe | null;
}

export type VoiceSupport = 'yes' | 'insecure' | 'old';
export type MicState = 'off' | 'asking' | 'on' | 'blocked' | 'missing';

export interface VoiceState {
  /** insecure: the page is not on HTTPS, where browsers allow no microphone. old: the browser lacks what voice needs. */
  support: VoiceSupport;
  mic: MicState;
  /** This player's voice is being sent. */
  talking: boolean;
  /** Who can be heard right now. `flat` voices have no place in the map. */
  speakers: { id: string; flat: boolean }[];
  /** Packets sent and played since the page loaded, for tests. */
  sent: number;
  played: number;
  /** The loudest sample decoded so far, 0 to 1: shows that what arrives is sound and not silence. */
  peak: number;
}

export interface VoiceDeps {
  /** False when the frame could not be sent. */
  send(frame: Uint8Array): boolean;
  /** In a room, so there is someone to talk to. */
  active(): boolean;
  /** push: only while the talk key is held. open: whenever the player speaks. */
  mode(): 'push' | 'open';
  /** 0 to 1. */
  volume(): number;
  /** Something in `state()` changed. */
  onChange(): void;
}

export interface Voice {
  state(): VoiceState;
  /** Call from a user gesture: browsers start sound no other way. */
  unlock(): void;
  /** Asks for the microphone. Call from a click. */
  micOn(): Promise<void>;
  micOff(): void;
  /** The talk key went down or up. */
  talk(held: boolean): void;
  /** A binary frame from the server. */
  receive(frame: ArrayBuffer): void;
  /** Call every drawn frame; null outside a round. */
  place(scene: VoiceScene | null): void;
  /** Left the room: nobody is speaking any more. */
  leave(): void;
}

/** Sound is held back this long so that packets arriving unevenly still play smoothly. */
const JITTER = 0.09;
/** More than this waiting to be played means the voice has fallen behind; the excess is dropped. */
const MAX_AHEAD = 0.6;
/** A speaker counts as speaking for this long after their last packet. */
const SPEAKING_MS = 350;
const FORGET_MS = 30_000;
/** How loud the microphone must be to open by itself. */
const OPEN_LEVEL = 0.015;
const OPEN_HOLD_MS = 500;
const PUSH_HOLD_MS = 200;
const OCCLUSION_EVERY_MS = 150;
/** Height of a mouth above the feet, near enough for a person or a prop. */
const MOUTH = 1;

/** Runs on the audio thread: hands the microphone over in packets of VOICE_FRAME samples. */
const CAPTURE = `
class VoiceCapture extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(${VOICE_FRAME}); this.filled = 0; }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    let at = 0;
    while (at < input.length) {
      const n = Math.min(input.length - at, ${VOICE_FRAME} - this.filled);
      this.frame.set(input.subarray(at, at + n), this.filled);
      this.filled += n;
      at += n;
      if (this.filled === ${VOICE_FRAME}) { this.port.postMessage(this.frame); this.filled = 0; }
    }
    return true;
  }
}
registerProcessor('voice-capture', VoiceCapture);
`;

interface Speaker {
  id: string;
  flat: boolean;
  decoder: AudioDecoder | null;
  stamp: number;
  gain: GainNode;
  muffle: BiquadFilterNode;
  pan: StereoPannerNode | null;
  /** Context time up to which sound is already queued. */
  playhead: number;
  lastAt: number;
  level: number;
  hidden: number;
  hiddenAt: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function voiceSupport(): VoiceSupport {
  if (typeof window === 'undefined' || !window.isSecureContext) return 'insecure';
  const has = (name: string) => typeof (globalThis as Record<string, unknown>)[name] === 'function';
  return has('AudioDecoder') && has('AudioEncoder') && has('AudioData') && has('EncodedAudioChunk') && has('AudioWorkletNode') ? 'yes' : 'old';
}

export function createVoice(deps: VoiceDeps): Voice {
  const support = voiceSupport();
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let volume = -1;

  let mic: MicState = 'off';
  let stream: MediaStream | null = null;
  let micNodes: AudioNode[] = [];
  let encoder: AudioEncoder | null = null;
  let workletReady: Promise<void> | null = null;
  let talkHeld = false;
  let openUntil = 0;
  let talking = false;
  let stamp = 0;
  let previous: Float32Array | null = null;
  let pending: Uint8Array[] = [];
  let sent = 0;
  let played = 0;
  let peak = 0;

  const speakers = new Map<string, Speaker>();
  let audible: { id: string; flat: boolean }[] = [];
  let told = '';

  function changed(): void {
    const now = `${mic} ${talking} ${audible.map((s) => `${s.id}${s.flat ? '*' : ''}`).join(',')}`;
    if (now === told) return;
    told = now;
    deps.onChange();
  }

  function context(): AudioContext | null {
    if (ctx || support !== 'yes') return ctx;
    try {
      // Opus works at 48 kHz, so the microphone is read at that rate too.
      ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: VOICE_RATE });
    } catch {
      return null;
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    out = ctx.createGain();
    out.connect(limiter);
    return ctx;
  }

  function resume(): void {
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  // ------------------------------------------------------------ microphone

  function flush(): void {
    if (!pending.length) return;
    const frame = packVoiceUp(pending);
    sent += pending.length;
    pending = [];
    if (frame) deps.send(frame);
  }

  function startEncoder(): AudioEncoder {
    const made = new AudioEncoder({
      output(chunk) {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        pending.push(bytes);
        // Two packets a frame: half the messages, for 20 ms more delay.
        if (pending.length >= 2) flush();
      },
      error(err) {
        console.warn('The voice encoder stopped', err);
        if (encoder === made) encoder = null;
      },
    });
    made.configure({ codec: 'opus', sampleRate: VOICE_RATE, numberOfChannels: 1, bitrate: VOICE_BITRATE });
    return made;
  }

  function encode(samples: Float32Array): void {
    encoder ??= startEncoder();
    const data = new AudioData({
      format: 'f32', sampleRate: VOICE_RATE, numberOfFrames: samples.length, numberOfChannels: 1, timestamp: stamp,
      data: samples as Float32Array<ArrayBuffer>,
    });
    stamp += VOICE_PACKET_US;
    try {
      encoder.encode(data);
    } finally {
      data.close();
    }
  }

  /** One packet's worth of microphone. Decides whether it is sent. */
  function heard(samples: Float32Array): void {
    const now = performance.now();
    if (!deps.active()) openUntil = 0;
    else if (deps.mode() === 'push') {
      if (talkHeld) openUntil = now + PUSH_HOLD_MS;
    } else {
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
      if (Math.sqrt(sum / samples.length) > OPEN_LEVEL) openUntil = now + OPEN_HOLD_MS;
    }
    const open = now < openUntil;
    if (open !== talking) {
      talking = open;
      // The packet before the one that opened the microphone holds the start of the word.
      if (open && previous) encode(previous);
      if (!open) setTimeout(flush, 60);
      changed();
    }
    if (open) encode(samples);
    previous = open ? null : samples;
  }

  async function micOn(): Promise<void> {
    if (mic === 'on' || mic === 'asking') return;
    const audio = context();
    if (!audio || !navigator.mediaDevices?.getUserMedia) return;
    resume();
    mic = 'asking';
    changed();
    try {
      const [got] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        }),
        workletReady ??= audio.audioWorklet.addModule(URL.createObjectURL(new Blob([CAPTURE], { type: 'text/javascript' }))),
      ]);
      if (mic !== 'asking') {
        // Turned off again while the browser was asking.
        got.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = got;
      const source = audio.createMediaStreamSource(got);
      const capture = new AudioWorkletNode(audio, 'voice-capture', {
        numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit',
      });
      capture.port.onmessage = (ev: MessageEvent<Float32Array>) => {
        if (mic === 'on') heard(ev.data);
      };
      // The browser only runs a node that leads to the speakers, so it leads there in silence.
      const silent = audio.createGain();
      silent.gain.value = 0;
      source.connect(capture).connect(silent).connect(audio.destination);
      micNodes = [source, capture, silent];
      // Pulling out a headset ends the track.
      got.getAudioTracks()[0]?.addEventListener('ended', () => { if (stream === got) micOff(); });
      mic = 'on';
    } catch (err) {
      workletReady = null;
      const name = err instanceof Error ? err.name : '';
      mic = name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'blocked';
    }
    changed();
  }

  function micOff(): void {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    micNodes.forEach((n) => n.disconnect());
    micNodes = [];
    if (encoder && encoder.state !== 'closed') encoder.close();
    encoder = null;
    pending = [];
    previous = null;
    talking = false;
    openUntil = 0;
    mic = 'off';
    changed();
  }

  // --------------------------------------------------------------- hearing

  function play(s: Speaker, data: AudioData): void {
    const audio = ctx!;
    const frames = data.numberOfFrames;
    const rate = data.sampleRate;
    const pcm = new Float32Array(frames);
    try {
      const plain = data.format === 'f32-planar' || (data.format === 'f32' && data.numberOfChannels === 1);
      data.copyTo(pcm, plain ? { planeIndex: 0 } : { planeIndex: 0, format: 'f32-planar' });
    } catch {
      return;
    } finally {
      data.close();
    }
    for (let i = 0; i < frames; i += 8) peak = Math.max(peak, Math.abs(pcm[i]!));
    const now = audio.currentTime;
    if (s.playhead < now + 0.01) s.playhead = now + JITTER;
    else if (s.playhead > now + MAX_AHEAD) return;
    const buffer = audio.createBuffer(1, frames, rate);
    buffer.copyToChannel(pcm, 0);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(s.muffle);
    source.onended = () => source.disconnect();
    source.start(s.playhead);
    s.playhead += frames / rate;
    played++;
  }

  function startDecoder(s: Speaker): AudioDecoder {
    const made = new AudioDecoder({
      output: (data) => play(s, data),
      error() {
        // A packet it could not read. The next one starts a new decoder.
        if (s.decoder === made) s.decoder = null;
      },
    });
    made.configure({ codec: 'opus', sampleRate: VOICE_RATE, numberOfChannels: 1 });
    return made;
  }

  function speaker(id: string): Speaker {
    let s = speakers.get(id);
    if (s) return s;
    const audio = ctx!;
    const gain = audio.createGain();
    gain.gain.value = 0;
    const muffle = audio.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.Q.value = 0.5;
    muffle.frequency.value = 20_000;
    muffle.connect(gain);
    // Left and right, where the browser can; otherwise voices come from the middle.
    const pan = typeof audio.createStereoPanner === 'function' ? audio.createStereoPanner() : null;
    if (pan) gain.connect(pan).connect(out!);
    else gain.connect(out!);
    s = { id, flat: true, decoder: null, stamp: 0, gain, muffle, pan, playhead: 0, lastAt: 0, level: 0, hidden: 0, hiddenAt: 0 };
    speakers.set(id, s);
    return s;
  }

  function drop(s: Speaker): void {
    speakers.delete(s.id);
    if (s.decoder && s.decoder.state !== 'closed') s.decoder.close();
    s.muffle.disconnect();
    s.gain.disconnect();
    s.pan?.disconnect();
  }

  function receive(frame: ArrayBuffer): void {
    if (!ctx || ctx.state !== 'running' || !deps.active()) return;
    const voice = parseVoiceDown(new Uint8Array(frame));
    if (!voice) return;
    const s = speaker(voice.id);
    s.flat = voice.flat;
    s.lastAt = performance.now();
    for (const packet of voice.packets) {
      try {
        s.decoder ??= startDecoder(s);
        s.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: s.stamp, duration: VOICE_PACKET_US, data: packet }));
      } catch {
        s.decoder = null;
      }
      s.stamp += VOICE_PACKET_US;
    }
  }

  function place(scene: VoiceScene | null): void {
    if (!ctx || !out) return;
    const t = ctx.currentTime;
    const now = performance.now();
    const loud = clamp(deps.volume(), 0, 1) ** 2;
    if (loud !== volume) out.gain.setTargetAtTime((volume = loud), t, 0.03);

    const next: typeof audible = [];
    for (const s of [...speakers.values()]) {
      if (now - s.lastAt > FORGET_MS) {
        drop(s);
        continue;
      }
      const speaking = now - s.lastAt < SPEAKING_MS;
      let level = 1, side = 0, cutoff = 20_000;
      if (!s.flat) {
        const at = scene?.players.find((p) => p.id === s.id)?.pos;
        if (!at || !scene) level = 0;
        else {
          const dx = at[0] - scene.ear[0], dy = at[1] + MOUTH - scene.ear[1], dz = at[2] - scene.ear[2];
          level = voiceGain(Math.hypot(dx, dy, dz));
          if (level > 0 && speaking) {
            if (scene.probe && now - s.hiddenAt > OCCLUSION_EVERY_MS) {
              s.hiddenAt = now;
              s.hidden = occlusion(scene.probe, scene.ear, at);
            }
            const flat = Math.max(1, Math.hypot(dx, dz));
            // yaw 0 looks along -Z, so the listener's right is (cos yaw, -sin yaw).
            side = clamp((dx * Math.cos(scene.yaw) - dz * Math.sin(scene.yaw)) / flat, -1, 1) * 0.8;
            const ahead = (-dx * Math.sin(scene.yaw) - dz * Math.cos(scene.yaw)) / flat;
            // Behind the listener or behind a wall, a voice loses its edge.
            cutoff = 12_000 * Math.pow(0.18, s.hidden) * (ahead < 0 ? 1 + 0.45 * ahead : 1);
            level *= 1 - 0.35 * s.hidden;
          }
        }
      }
      s.level = level;
      s.gain.gain.setTargetAtTime(level, t, 0.05);
      s.muffle.frequency.setTargetAtTime(cutoff, t, 0.08);
      s.pan?.pan.setTargetAtTime(side, t, 0.08);
      if (speaking && level > 0.02) next.push({ id: s.id, flat: s.flat });
    }
    audible = next.sort((a, b) => (a.id < b.id ? -1 : 1));
    changed();
  }

  return {
    state: () => ({ support, mic, talking, speakers: audible, sent, played, peak }),

    unlock() {
      if (support !== 'yes') return;
      context();
      resume();
    },

    micOn,
    micOff,

    talk(held) {
      talkHeld = held;
    },

    receive,
    place,

    leave() {
      for (const s of [...speakers.values()]) drop(s);
      audible = [];
      talkHeld = false;
      openUntil = 0;
      changed();
    },
  };
}
