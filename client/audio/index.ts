/** The game's sound. Everything is synthesised; there are no audio files. */
import type { LoadedMap, MapStyle, Vec3, Weather } from '../../shared/types.ts';
import type { AudioEngine, Sfx } from '../contracts.ts';
import type { Samples } from './dsp.ts';
import { MUSIC_RATE, renderTrack, type Track } from './music.ts';
import { INTERFACE_SOUNDS, renderSfx, renderTaunt, SFX, TAUNT_RECIPES, TAUNT_SOUND } from './sfx.ts';
import {
  background, carryScale, describeSpace, impulse, mixFor, occlusion, PROBE_DIRS, PROBE_RANGE, UNKNOWN_SPACE, weatherMix,
  type Probe, type Reverb,
} from './space.ts';

export interface MapAudioEngine extends AudioEngine {
  /**
   * Call when a round's map is ready, and with null on leaving it. Sets the
   * sound palette from the map's look. With `world`, echoes and muffling
   * behind walls follow the real geometry; without it they are generic.
   */
  setMap(map: LoadedMap | null, world?: Probe): void;
}

const SFX_RATE = 44100;
const MAX_VOICES = 36;
/** Leaves room for the sounds that matter when many people are running. */
const MAX_MINOR_VOICES = 20;
const MINOR: ReadonlySet<Sfx> = new Set(['footstep', 'jump', 'land']);
const DUCKING: ReadonlySet<Sfx> = new Set(['win', 'lose', 'hunt_start', 'round_start', 'cheater']);
/** Your own footsteps, which have no position, stay below everyone else's. */
const OWN_STEPS = 0.55;
/** Beyond this many times its `near` distance a sound is too faint to bother with. */
const CULL = 22;
/** One surroundings ray every so often: a full look round takes about half a second. */
const PROBE_EVERY = 0.04;

interface Placing {
  near: number;
  vary: number;
  carries: boolean;
}

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  /** Turns the music down under sounds that must be heard. */
  ducker: GainNode;
  /** Sounds in the world enter here, then get the map style's tone. */
  world: GainNode;
  presence: BiquadFilterNode;
  treble: BiquadFilterNode;
  echoes: Record<Reverb, GainNode>;
  wind: GainNode;
  rain: GainNode;
  hum: GainNode;
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** Ears hear loudness roughly by powers, so an even slider needs a curve. */
const curve = (v: number) => clamp01(v) ** 2;
const finite = (p: Vec3) => p.every(Number.isFinite);

function toBuffer(ctx: BaseAudioContext, channels: Samples[], rate: number): AudioBuffer {
  const b = ctx.createBuffer(channels.length, channels[0]!.length, rate);
  channels.forEach((c, i) => b.copyToChannel(c, i));
  return b;
}

function buildGraph(ctx: AudioContext): Graph {
  const gain = (value: number, to: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  };
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  limiter.connect(ctx.destination);

  const master = gain(1, limiter);
  const sfx = gain(1, master);
  const music = gain(1, master);

  const treble = ctx.createBiquadFilter();
  treble.type = 'highshelf';
  treble.frequency.value = 5000;
  treble.connect(sfx);
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 1500;
  presence.Q.value = 0.7;
  presence.connect(treble);
  const world = gain(1, presence);

  const echo = (kind: Reverb) => {
    const convolver = ctx.createConvolver();
    convolver.normalize = false;
    convolver.buffer = toBuffer(ctx, [0, 1].map((c) => impulse(kind, c, ctx.sampleRate)), ctx.sampleRate);
    convolver.connect(sfx);
    const send = gain(0, convolver);
    world.connect(send);
    return send;
  };
  const bed = (kind: 'wind' | 'hum' | 'rain') => {
    const source = ctx.createBufferSource();
    source.buffer = toBuffer(ctx, [0, 1].map((c) => background(kind, c, MUSIC_RATE)), MUSIC_RATE);
    source.loop = true;
    const g = gain(0, sfx);
    source.connect(g);
    source.start();
    return g;
  };
  return {
    ctx, master, sfx, music, ducker: gain(1, music), world, presence, treble,
    echoes: { room: echo('room'), hall: echo('hall'), street: echo('street') },
    wind: bed('wind'), hum: bed('hum'), rain: bed('rain'),
  };
}

export function createAudio(): MapAudioEngine {
  let graph: Graph | null = null;
  let resumedAt = -Infinity;
  let volumes = { master: 1, sfx: 1, music: 1 };
  let style: MapStyle = 'poster';
  let inMap = false;
  let weather: Weather | undefined;
  let probe: Probe | null = null;
  let carry = 1;
  let ear: Vec3 = [0, 0, 0];
  let voices = 0;

  const buffers = new Map<string, AudioBuffer>();
  const tracks = new Map<Track, AudioBuffer>();
  const composing = new Set<Track>();
  let wanted: Track | 'none' = 'none';
  let playing: { track: Track; source: AudioBufferSourceNode; gain: GainNode } | null = null;

  const distances: number[] = PROBE_DIRS.map(() => Infinity);
  let nextRay = 0;
  let nextRayAt = 0;
  let measured = 0;

  function applyVolumes(): void {
    if (!graph) return;
    const now = graph.ctx.currentTime;
    for (const bus of ['master', 'sfx', 'music'] as const) {
      graph[bus].gain.setTargetAtTime(curve(volumes[bus]), now, 0.02);
    }
  }

  /** Fades the echoes and background towards the measured surroundings. */
  function applySpace(seconds: number): void {
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const space = measured >= PROBE_DIRS.length ? describeSpace(distances) : UNKNOWN_SPACE;
    const mix = mixFor(space);
    const storm = weatherMix(inMap ? weather : undefined, space);
    const natural = style === 'natural';
    // Poster maps are a stage set: lighter echoes and hardly any weather.
    const wet = inMap ? (natural ? 1 : 0.6) : 0;
    const air = inMap ? (natural ? 0.7 : 0.25) : 0;
    const to = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, seconds);
    to(graph.echoes.room.gain, mix.room * wet);
    to(graph.echoes.hall.gain, mix.hall * wet);
    to(graph.echoes.street.gain, mix.street * wet);
    to(graph.wind.gain, mix.wind * air + storm.wind);
    to(graph.rain.gain, storm.rain);
    to(graph.hum.gain, mix.hum * air * 0.6);
    // Poster maps sound like a wireless set; natural maps are left alone.
    to(graph.presence.gain, natural ? 0 : 3);
    to(graph.treble.gain, natural ? 0 : -5);
  }

  function buffer(key: string, render: () => Samples): AudioBuffer {
    let b = buffers.get(key);
    if (!b) buffers.set(key, (b = toBuffer(graph!.ctx, [render()], SFX_RATE)));
    return b;
  }

  function sfxBuffer(name: Sfx, take: number): AudioBuffer {
    const look = SFX[name].styled ? style : 'poster';
    return buffer(`${name} ${look} ${take}`, () => renderSfx(name, look, take));
  }

  const tauntBuffer = (id: number) => buffer(`taunt ${id}`, () => renderTaunt(id));

  /** Prepares every sound a little at a time, so that none is late when first needed. */
  function warmUp(): void {
    const jobs: (() => void)[] = [];
    for (const name of Object.keys(SFX) as Sfx[]) {
      for (let take = 0; take < SFX[name].takes; take++) jobs.push(() => sfxBuffer(name, take));
    }
    for (let id = 0; id < TAUNT_RECIPES; id++) jobs.push(() => tauntBuffer(id));
    const next = () => {
      const job = jobs.shift();
      if (!job) return;
      job();
      setTimeout(next, 12);
    };
    setTimeout(next, 0);
  }

  /** False while sound is blocked or paused: queued sounds would all burst out later. */
  function audible(): boolean {
    return graph !== null && (graph.ctx.state === 'running' || performance.now() - resumedAt < 500);
  }

  function resume(): void {
    if (!graph || graph.ctx.state === 'running') return;
    resumedAt = performance.now();
    graph.ctx.resume().catch(() => {});
  }

  function start(b: AudioBuffer, pos: Vec3 | undefined, p: Placing, bus: AudioNode, minor: boolean): void {
    const { ctx } = graph!;
    if (voices >= (minor ? MAX_MINOR_VOICES : MAX_VOICES)) return;
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * p.vary;
    const nodes: AudioNode[] = [source];

    if (pos) {
      if (!finite(pos)) return;
      const near = p.near * (p.carries ? carry : 1);
      if (Math.hypot(pos[0] - ear[0], pos[1] - ear[1], pos[2] - ear[2]) > near * CULL) return;

      const hidden = probe && inMap ? occlusion(probe, ear, pos) : 0;
      if (hidden > 0) {
        const muffle = ctx.createBiquadFilter();
        muffle.type = 'lowpass';
        muffle.Q.value = 0.5;
        muffle.frequency.value = 9000 * Math.pow(0.13, hidden);
        const quieter = ctx.createGain();
        quieter.gain.value = 1 - 0.3 * hidden;
        nodes.push(muffle, quieter);
      }
      const panner = ctx.createPanner();
      panner.panningModel = minor ? 'equalpower' : 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = near;
      panner.rolloffFactor = 1.2;
      panner.positionX.value = pos[0];
      panner.positionY.value = pos[1] + 0.6;
      panner.positionZ.value = pos[2];
      nodes.push(panner);
    } else if (minor) {
      const own = ctx.createGain();
      own.gain.value = OWN_STEPS;
      nodes.push(own);
    }

    nodes.forEach((n, i) => n.connect(nodes[i + 1] ?? bus));
    voices++;
    source.onended = () => {
      voices--;
      nodes.forEach((n) => n.disconnect());
    };
    source.start();
  }

  function duck(seconds: number): void {
    const now = graph!.ctx.currentTime;
    const p = graph!.ducker.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(0.35, now, 0.04);
    p.setTargetAtTime(1, now + seconds, 0.4);
  }

  function compose(track: Track): void {
    if (composing.has(track)) return;
    composing.add(track);
    const work = renderTrack(track);
    const slice = () => {
      const until = performance.now() + 5;
      let step = work.next();
      while (!step.done && performance.now() < until) step = work.next();
      if (!step.done) return void setTimeout(slice, 4);
      tracks.set(track, toBuffer(graph!.ctx, step.value, MUSIC_RATE));
      updateMusic();
    };
    setTimeout(slice, 0);
  }

  function updateMusic(): void {
    if (!graph) return;
    const { ctx, ducker } = graph;
    const now = ctx.currentTime;
    if (playing && playing.track !== wanted) {
      const { source, gain } = playing;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.25);
      source.stop(now + 1.5);
      source.onended = () => gain.disconnect();
      playing = null;
    }
    if (playing || wanted === 'none') return;
    const b = tracks.get(wanted);
    if (!b) return compose(wanted);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, now, 0.2);
    gain.connect(ducker);
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.loop = true;
    source.connect(gain);
    source.start();
    playing = { track: wanted, source, gain };
  }

  return {
    unlock() {
      if (!graph) {
        if (typeof AudioContext === 'undefined') return;
        try {
          graph = buildGraph(new AudioContext({ latencyHint: 'interactive' }));
        } catch {
          return; // No sound device: play on in silence.
        }
        // Phones pause sound for calls and the like; the next touch brings it back.
        for (const gesture of ['pointerdown', 'keydown']) addEventListener(gesture, resume, { passive: true });
        applyVolumes();
        applySpace(0.01);
        warmUp();
        updateMusic();
      }
      resume();
    },

    setVolumes(v) {
      volumes = { master: v.master, sfx: v.sfx, music: v.music };
      applyVolumes();
    },

    setListener(pos, yaw) {
      if (!finite(pos) || !Number.isFinite(yaw)) return;
      ear = [pos[0], pos[1], pos[2]];
      if (!graph) return;
      const { listener, currentTime } = graph.ctx;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      if (listener.positionX) {
        listener.positionX.value = pos[0];
        listener.positionY.value = pos[1];
        listener.positionZ.value = pos[2];
        listener.forwardX.value = fx;
        listener.forwardY.value = 0;
        listener.forwardZ.value = fz;
      } else {
        // Older Firefox.
        listener.setPosition(pos[0], pos[1], pos[2]);
        listener.setOrientation(fx, 0, fz, 0, 1, 0);
      }

      if (!probe || !inMap || currentTime < nextRayAt) return;
      nextRayAt = currentTime + PROBE_EVERY;
      distances[nextRay] = probe.raycast(ear, PROBE_DIRS[nextRay]!, PROBE_RANGE)?.distance ?? Infinity;
      nextRay = (nextRay + 1) % PROBE_DIRS.length;
      measured++;
      if (nextRay === 0) applySpace(0.4);
    },

    setMap(map, world) {
      const before = style;
      inMap = map !== null;
      style = map?.def.look.style ?? 'poster';
      weather = map?.def.weather;
      // A realistic map sounds like a natural one.
      if (style === 'realistic') style = 'natural';
      probe = world ?? null;
      carry = map ? carryScale(map.def.bounds) : 1;
      measured = 0;
      nextRay = 0;
      if (!graph) return;
      applySpace(0.3);
      if (style !== before) warmUp();
    },

    play(name, pos) {
      if (!audible()) return;
      const s = SFX[name];
      start(sfxBuffer(name, Math.floor(Math.random() * s.takes)), pos, s, INTERFACE_SOUNDS.has(name) ? graph!.sfx : graph!.world, MINOR.has(name));
      if (DUCKING.has(name)) duck(name === 'cheater' ? 5.8 : 1.8);
    },

    taunt(id, pos) {
      if (!audible() || !Number.isInteger(id) || id < 0 || id >= TAUNT_RECIPES) return;
      start(tauntBuffer(id), pos, TAUNT_SOUND, graph!.world, false);
      duck(1.4);
    },

    music(track) {
      if (track === wanted) return;
      wanted = track;
      updateMusic();
    },
  };
}
