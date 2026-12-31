/** The game's sound. The defaults are all synthesised; the admin may put files in their place. */
import { isMusic, maxSeconds, SOUND_IDS, type CustomSounds, type SoundId } from '../../shared/sounds.ts';
import type { LoadedMap, MapStyle, Vec3, Weather } from '../../shared/types.ts';
import type { AudioEngine, Sfx } from '../contracts.ts';
import { BadSound, BED_LEVEL, decode, MUSIC_LEVEL, prepareEffect, songGain } from './custom.ts';
import type { Samples } from './dsp.ts';
import { CHANGE_LEVEL, MUSIC_RATE, renderTrack, type Piece, type Track } from './music.ts';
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
/** The background is hardly heard on purpose, so it is louder when played on its own. */
const BED_AUDITION = 4;

type Bed = 'wind' | 'hum' | 'rain';
const isBed = (id: SoundId): id is `bed_${Bed}` => id.startsWith('bed_');
const isTaunt = (id: SoundId) => id.startsWith('taunt_');
/** The music of Musical Chairs. It is kept ready like an effect, as it must start on time. */
const TUNE = 'tune_change';
const tauntId = (id: number) => `taunt_${id + 1}` as SoundId;
const bedOf = (id: `bed_${Bed}`) => id.slice('bed_'.length) as Bed;
const trackOf = (id: SoundId) => id.slice('music_'.length) as Track;
const levelOf = (id: SoundId) => (id === TUNE ? CHANGE_LEVEL : isBed(id) ? BED_LEVEL : isTaunt(id) ? TAUNT_SOUND.level : SFX[id as Sfx].level);

/** A piece of music ready to play. `gain` brings it to the level of the defaults. */
interface Song {
  /** Null for the default. */
  url: string | null;
  buffer: AudioBuffer;
  gain: number;
}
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
  beds: Record<Bed, AudioBufferSourceNode>;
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
  const wind = gain(0, sfx);
  const hum = gain(0, sfx);
  const rain = gain(0, sfx);
  return {
    ctx, master, sfx, music, ducker: gain(1, music), world, presence, treble,
    echoes: { room: echo('room'), hall: echo('hall'), street: echo('street') },
    wind, hum, rain,
    beds: { wind: loop(ctx, defaultBed(ctx, 'wind'), wind), hum: loop(ctx, defaultBed(ctx, 'hum'), hum), rain: loop(ctx, defaultBed(ctx, 'rain'), rain) },
  };
}

const defaultBed = (ctx: BaseAudioContext, kind: Bed) =>
  toBuffer(ctx, [0, 1].map((c) => background(kind, c, MUSIC_RATE)), MUSIC_RATE);

function loop(ctx: BaseAudioContext, b: AudioBuffer, to: AudioNode): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  source.buffer = b;
  source.loop = true;
  source.connect(to);
  source.start();
  return source;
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
  const tracks = new Map<Piece, AudioBuffer>();
  const composing = new Map<Piece, Promise<AudioBuffer>>();
  let wanted: Track | 'none' = 'none';
  let playing: { track: Track; url: string | null; source: AudioBufferSourceNode; gain: GainNode } | null = null;

  let tuneWanted = false;
  let tune: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  let custom: CustomSounds = {};
  /** The admin's effects, ready to play. Music is not kept here, because it takes far more memory. */
  const effects = new Map<SoundId, { url: string; buffer: AudioBuffer }>();
  /** Files that will never play. */
  const broken = new Set<string>();
  /** Files that could not be fetched. They are tried again when the list next arrives. */
  const unreachable = new Set<string>();
  /** The one long piece kept decoded. */
  let song: Song | null = null;
  let fetchingSong: string | null = null;
  let loadingEffects = false;
  let audition: { stop(): void } | null = null;
  let auditions = 0;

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
      if (customUrl(name)) continue;
      for (let take = 0; take < SFX[name].takes; take++) jobs.push(() => sfxBuffer(name, take));
    }
    for (let id = 0; id < TAUNT_RECIPES; id++) if (!customUrl(tauntId(id))) jobs.push(() => tauntBuffer(id));
    const next = () => {
      const job = jobs.shift();
      if (!job) return;
      job();
      setTimeout(next, 12);
    };
    setTimeout(next, 0);
  }

  // ---- the admin's files

  /** The file to play in place of a sound's default, or null while there is none that works. */
  function customUrl(id: SoundId): string | null {
    const url = custom[id]?.url;
    return url && !broken.has(url) && !unreachable.has(url) ? url : null;
  }

  async function fetchSound(url: string): Promise<ArrayBuffer> {
    const res = await fetch(url);
    // Gone: it was replaced a moment ago, and the next list says by what.
    if (!res.ok) throw new Error(`Sound not available (${res.status})`);
    return res.arrayBuffer();
  }

  /** Notes that a file cannot be used, so that its default plays instead. */
  function giveUp(url: string, err: unknown): void {
    (err instanceof BadSound ? broken : unreachable).add(url);
  }

  function makeEffect(id: SoundId, channels: Float32Array[], rate: number): AudioBuffer {
    // Whatever has a place in the world is one point there, so it has one channel like the defaults.
    const placed = id !== TUNE && (isTaunt(id) || (!isBed(id) && !INTERFACE_SOUNDS.has(id as Sfx)));
    return toBuffer(graph!.ctx, prepareEffect(id, channels, rate, levelOf(id), placed), rate);
  }

  async function fetchSong(id: SoundId, url: string): Promise<Song> {
    const { buffer: b, channels } = await decode(id, await fetchSound(url));
    return { url, buffer: b, gain: songGain(channels, b.sampleRate, MUSIC_LEVEL[trackOf(id)]) };
  }

  /** Fetches the effects one after another, so as not to hold up the map. */
  async function loadEffects(): Promise<void> {
    if (loadingEffects || !graph) return;
    loadingEffects = true;
    for (;;) {
      const id = SOUND_IDS.find((x) => !isMusic(x) && customUrl(x) && effects.get(x)?.url !== customUrl(x));
      if (!id) break;
      const url = customUrl(id)!;
      try {
        const { buffer: b, channels } = await decode(id, await fetchSound(url));
        const ready = makeEffect(id, channels, b.sampleRate);
        // Not if the admin changed it meanwhile.
        if (custom[id]?.url !== url) continue;
        effects.set(id, { url, buffer: ready });
      } catch (err) {
        giveUp(url, err);
        effects.delete(id);
        warmUp();
      }
      if (isBed(id)) layBed(id);
    }
    loadingEffects = false;
  }

  /** Puts the right loop under the map's background. */
  function layBed(id: `bed_${Bed}`): void {
    const { ctx, beds } = graph!;
    const kind = bedOf(id);
    beds[kind].stop();
    beds[kind].disconnect();
    beds[kind] = loop(ctx, effects.get(id)?.buffer ?? defaultBed(ctx, kind), graph![kind]);
  }

  /** The default is played until the file has loaded, and whenever it cannot be. */
  const effectFor = (id: SoundId): AudioBuffer | null => effects.get(id)?.buffer ?? null;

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
    // The tune has the music's place, and gives it back itself.
    if (tune) return;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(0.35, now, 0.04);
    p.setTargetAtTime(1, now + seconds, 0.4);
  }

  /** Writes out a default piece, a little at a time. */
  function compose(track: Piece): Promise<AudioBuffer> {
    let job = composing.get(track);
    if (job) return job;
    const work = renderTrack(track);
    job = new Promise((resolve) => {
      const slice = () => {
        const until = performance.now() + 5;
        let step = work.next();
        while (!step.done && performance.now() < until) step = work.next();
        if (!step.done) return void setTimeout(slice, 4);
        const b = toBuffer(graph!.ctx, step.value, MUSIC_RATE);
        tracks.set(track, b);
        resolve(b);
      };
      setTimeout(slice, 0);
    });
    composing.set(track, job);
    return job;
  }

  /** The piece to play now, or null while it is being fetched or composed. */
  function pickSong(track: Track): Song | null {
    const id = `music_${track}` as const;
    const url = customUrl(id);
    if (!url) {
      song = null;
      const b = tracks.get(track);
      if (b) return { url: null, buffer: b, gain: 1 };
      void compose(track).then(updateMusic);
      return null;
    }
    if (song?.url === url) return song;
    song = null;
    // One at a time; the end of this one looks again at what is wanted.
    if (fetchingSong) return null;
    fetchingSong = url;
    fetchSong(id, url).then((s) => { song = s; }, (err: unknown) => giveUp(url, err)).finally(() => {
      fetchingSong = null;
      updateMusic();
    });
    return null;
  }

  function updateMusic(): void {
    if (!graph) return;
    const { ctx, ducker } = graph;
    const now = ctx.currentTime;
    // While its replacement is on the way, a piece plays on.
    const next = wanted === 'none' ? null : pickSong(wanted);
    if (playing && (playing.track !== wanted || (next && next.url !== playing.url))) {
      const { source, gain } = playing;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.25);
      source.stop(now + 1.5);
      source.onended = () => gain.disconnect();
      playing = null;
    }
    if (playing || wanted === 'none' || !next) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(next.gain, now, 0.2);
    gain.connect(ducker);
    const source = ctx.createBufferSource();
    source.buffer = next.buffer;
    source.loop = true;
    source.loopEnd = Math.min(next.buffer.duration, maxSeconds(`music_${wanted}`));
    source.connect(gain);
    source.start();
    playing = { track: wanted, url: next.url, source, gain };
  }

  // ---- the tune of Musical Chairs

  function updateTune(): void {
    if (!graph) return;
    const { ctx, ducker, sfx } = graph;
    const now = ctx.currentTime;
    if (!tuneWanted) {
      if (!tune) return;
      // It breaks off, as that is the signal, but not with a click.
      tune.gain.gain.setTargetAtTime(0, now, 0.012);
      tune.source.stop(now + 0.1);
      tune = null;
      ducker.gain.cancelScheduledValues(now);
      ducker.gain.setTargetAtTime(1, now + 0.6, 0.4);
      return;
    }
    const b = effectFor(TUNE) ?? tracks.get('change');
    if (!b) return void compose('change').then(updateTune);
    if (tune || !audible()) return;
    const gain = ctx.createGain();
    gain.connect(sfx);
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.loop = true;
    source.connect(gain);
    source.onended = () => gain.disconnect();
    source.start();
    tune = { source, gain };
    ducker.gain.cancelScheduledValues(now);
    ducker.gain.setTargetAtTime(0, now, 0.05);
  }

  // ---- one sound on its own, for the admin

  /** Makes way for a sound played on its own, and brings the music back after it. */
  function hush(on: boolean): void {
    if (!graph) return;
    const now = graph.ctx.currentTime;
    graph.ducker.gain.cancelScheduledValues(now);
    graph.ducker.gain.setTargetAtTime(on ? 0 : 1, now, 0.08);
  }

  async function auditionSource(id: SoundId, own: boolean): Promise<Pick<Song, 'buffer' | 'gain'>> {
    if (own) {
      const url = custom[id]?.url;
      if (!url) throw new Error('This sound has no file of its own.');
      const ready = effects.get(id);
      if (ready?.url === url) return { buffer: ready.buffer, gain: 1 };
      if (isMusic(id)) return song?.url === url ? song : fetchSong(id, url);
      const { buffer: b, channels } = await decode(id, await fetchSound(url));
      return { buffer: makeEffect(id, channels, b.sampleRate), gain: 1 };
    }
    if (id === TUNE) return { buffer: tracks.get('change') ?? await compose('change'), gain: 1 };
    if (isMusic(id)) return { buffer: tracks.get(trackOf(id)) ?? await compose(trackOf(id)), gain: 1 };
    if (isBed(id)) return { buffer: defaultBed(graph!.ctx, bedOf(id)), gain: 1 };
    if (isTaunt(id)) return { buffer: tauntBuffer(Number(id.slice('taunt_'.length)) - 1), gain: 1 };
    return { buffer: sfxBuffer(id as Sfx, 0), gain: 1 };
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
        void loadEffects();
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
      const own = effectFor(name);
      start(own ?? sfxBuffer(name, Math.floor(Math.random() * s.takes)), pos, s, INTERFACE_SOUNDS.has(name) ? graph!.sfx : graph!.world, MINOR.has(name));
      if (DUCKING.has(name)) duck(own ? own.duration * 0.85 : name === 'cheater' ? 5.8 : 1.8);
    },

    taunt(id, pos) {
      if (!audible() || !Number.isInteger(id) || id < 0 || id >= TAUNT_RECIPES) return;
      const own = effectFor(tauntId(id));
      start(own ?? tauntBuffer(id), pos, TAUNT_SOUND, graph!.world, false);
      duck(own ? own.duration * 0.85 : 1.4);
    },

    music(track) {
      if (track === wanted) return;
      wanted = track;
      updateMusic();
    },

    tune(state) {
      if (state === 'ready') {
        if (graph && !tracks.has('change')) void compose('change');
        return;
      }
      if (tuneWanted === (state === 'on')) return;
      tuneWanted = state === 'on';
      updateTune();
    },

    setCustomSounds(sounds) {
      custom = sounds;
      unreachable.clear();
      const gone = [...effects.keys()].filter((id) => !custom[id]);
      for (const id of gone) effects.delete(id);
      if (!graph) return;
      for (const id of gone) if (isBed(id)) layBed(id);
      if (gone.length) warmUp();
      void loadEffects();
      updateMusic();
    },

    async checkSound(id, file) {
      const { buffer: b, channels } = await decode(id, await file.arrayBuffer(), true);
      if (isMusic(id)) songGain(channels, b.sampleRate, MUSIC_LEVEL[trackOf(id)]);
      else prepareEffect(id, channels, b.sampleRate, levelOf(id), true);
    },

    async audition(id, own) {
      this.stopAudition();
      const mine = auditions;
      this.unlock();
      if (!graph) throw new Error('This browser has no sound.');
      let piece: Pick<Song, 'buffer' | 'gain'>;
      try {
        piece = await auditionSource(id, own);
      } catch (err) {
        throw err instanceof BadSound ? err : new Error('That sound could not be loaded. Try again.');
      }
      // Another was asked for while this one loaded.
      if (mine !== auditions) return;
      const { ctx, music: musicBus, sfx, world } = graph;
      const gain = ctx.createGain();
      gain.gain.value = piece.gain * (isBed(id) ? BED_AUDITION : 1);
      gain.connect(isMusic(id) ? musicBus : isTaunt(id) || !(isBed(id) || id === TUNE || INTERFACE_SOUNDS.has(id as Sfx)) ? world : sfx);
      const source = ctx.createBufferSource();
      source.buffer = piece.buffer;
      source.connect(gain);
      hush(true);

      await new Promise<void>((resolve) => {
        source.onended = () => {
          gain.disconnect();
          // Not when it was stopped, perhaps for another.
          if (mine === auditions) this.stopAudition();
          resolve();
        };
        audition = { stop: () => source.stop() };
        source.start();
      });
    },

    stopAudition() {
      auditions++;
      const now = audition;
      audition = null;
      if (!now) return;
      now.stop();
      hush(false);
    },  };
}
