import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BED_LEVEL, MUSIC_LEVEL, prepareEffect, songGain, steadyLoudness } from '../client/audio/custom.ts';
import { loudness } from '../client/audio/dsp.ts';
import { MUSIC_RATE, renderTrack, type Track } from '../client/audio/music.ts';
import { SFX } from '../client/audio/sfx.ts';
import { background } from '../client/audio/space.ts';
import { TAUNT_NAMES } from '../client/contracts.ts';
import { tauntNames } from '../client/ui/taunts.ts';
import { createSigner } from '../server/auth/session.ts';
import { createBanBook } from '../server/admin/bans.ts';
import { openSettings } from '../server/admin/settings.ts';
import type { Hub, Logger, MapStore } from '../server/contracts.ts';
import { createApp } from '../server/http/app.ts';
import { readConfig } from '../server/http/config.ts';
import { probeSound } from '../server/sounds/probe.ts';
import { TAUNT_COOLDOWN_MS, TAUNT_COUNT } from '../shared/constants.ts';
import { type CustomSounds, MAX_TAUNT_NAME, maxSeconds, SOUND_IDS } from '../shared/sounds.ts';
import type { Identity } from '../shared/types.ts';

const cleanups: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const fn of cleanups.splice(0).reverse()) await fn(); });

// ---- made-up files

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function wav(seconds: number, opts: { format?: number; bits?: number; rate?: number; stated?: number } = {}): Buffer {
  const { format = 1, bits = 16, rate = 8000 } = opts;
  const data = Buffer.alloc(Math.round((seconds * rate * bits) / 8), 1);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(format, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE((rate * bits) / 8, 28);
  head.writeUInt16LE(bits / 8, 32); head.writeUInt16LE(bits, 34); head.write('data', 36); head.writeUInt32LE(opts.stated ?? data.length, 40);
  return Buffer.concat([head, data]);
}
/** 128 kbit/s at 44.1 kHz: 417 bytes and 26 ms a frame. */
function mp3(seconds: number): Buffer {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  return Buffer.concat(Array.from({ length: Math.round((seconds * 44_100) / 1152) }, () => frame));
}
const id3 = (size: number) => Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, size >> 7, size & 127]), Buffer.alloc(size, 0xff)]);
const box = (kind: string, ...parts: Buffer[]) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(kind, 'latin1'), body]); };
function m4a(seconds: number, codec = 'mp4a', kind = 'soun', sampleBytes = 10): Buffer {
  const samples = Math.round((seconds * 48_000) / 1024);
  return Buffer.concat([
    box('ftyp', Buffer.from('M4A ')),
    box('moov', box('trak', box('mdia',
      box('mdhd', u32(0), u32(0), u32(0), u32(48_000), u32(1)),
      box('hdlr', u32(0), u32(0), Buffer.from(kind), Buffer.alloc(12)),
      box('minf', box('stbl', box('stsd', u32(0), u32(1), box(codec, Buffer.alloc(28))), box('stts', u32(0), u32(1), u32(samples), u32(1024)), box('stsz', u32(0), u32(sampleBytes), u32(samples))))))),
    box('mdat', Buffer.alloc(samples * 10)),
  ]);
}

describe('telling what a file is', () => {
  it('knows the three kinds and counts their real length', () => {
    expect(probeSound(wav(1.5))).toEqual({ ext: 'wav', seconds: 1.5 });
    expect(probeSound(wav(1, { format: 3, bits: 32 }))).toEqual({ ext: 'wav', seconds: 1 });
    expect(probeSound(wav(2, { stated: 0xffffffff })).seconds).toBe(2);
    for (const file of [mp3(3), Buffer.concat([id3(300), mp3(3)]), Buffer.concat([mp3(3), Buffer.from('TAG'), Buffer.alloc(125)])]) {
      expect(probeSound(file).ext).toBe('mp3');
      expect(probeSound(file).seconds).toBeCloseTo(3, 1);
    }
    expect(probeSound(m4a(4)).ext).toBe('m4a');
    // The header says next to nothing; the samples are what counts.
    expect(probeSound(m4a(4)).seconds).toBeCloseTo(4, 1);
  });

  it.each([
    ['text', Buffer.from('<script>alert(1)</script>'.repeat(20)), /not an MP3/],
    ['nothing', Buffer.alloc(0), /not an MP3/],
    ['Ogg', Buffer.concat([Buffer.from('OggS'), Buffer.alloc(3000, 3)]), /not an MP3/],
    ['one MP3 frame in a page', Buffer.concat([mp3(0.1), Buffer.from('x'.repeat(5000))]), /damaged/],
    ['a WAV with a rare codec', wav(1, { format: 2, bits: 8 }), /does not play in every browser/],
    ['a WAV without sound', wav(0), /no sound/],
    ['a cut WAV', wav(1).subarray(0, 30), /damaged/],
    ['Apple Lossless', m4a(1, 'alac'), /AAC/],
    ['a video', m4a(1, 'avc1', 'vide'), /video/],
    ['a cut M4A', m4a(1).subarray(0, 100), /damaged/],
    ['an M4A that promises more than it holds', m4a(1, 'mp4a', 'soun', 50_000), /damaged/],
  ])('refuses %s', (_name, file, why) => {
    expect(() => probeSound(file)).toThrow(why);
  });

  it('never fails in another way, whatever the bytes', () => {
    for (const good of [wav(0.2), mp3(0.3), m4a(0.3)]) {
      for (let i = 0; i < good.length && i < 400; i++) {
        for (const value of [0, 255]) {
          const bad = Buffer.from(good);
          bad[i] = value;
          try {
            probeSound(bad);
          } catch (e) {
            expect((e as Error).name).toBe('SoundError');
          }
        }
      }
    }
  });
});

// ---- the server

const BOSS = '80351110224678912';
const SECRET = 's'.repeat(32);
const cookie = (id: string, kind: Identity['kind']) =>
  `propergander=${createSigner(SECRET).sign('session', { sid: id, identity: { id, name: 'X', avatarUrl: null, kind }, issued: Date.now() }, 60)}`;
const boss = cookie(`d_${BOSS}`, 'discord');

async function start(dir?: string) {
  if (!dir) {
    dir = await mkdtemp(path.join(tmpdir(), 'propergander-sounds-'));
    const made = dir;
    cleanups.push(() => rm(made, { recursive: true, force: true, maxRetries: 5 }));
    await mkdir(path.join(dir, 'dist'));
  }
  const quiet: Logger = { info() {}, warn() {}, error() {} };
  const hub: Hub = { attach() {}, inRoom: () => false, publicRooms: () => [], stats: () => ({ rooms: 0, players: 0 }), close() {} };
  const maps = { list: () => [], has: () => false } as unknown as MapStore;
  const config = readConfig({ DATA_DIR: path.join(dir, 'data'), DISCORD_CLIENT_ID: '1', DISCORD_CLIENT_SECRET: '2', ADMIN_DISCORD_ID: BOSS }, quiet);
  const bans = await createBanBook({ file: path.join(dir, 'data', 'bans.json'), log: quiet, admins: config.admins });
  const settings = await openSettings({ file: path.join(dir, 'settings.json'), log: quiet, discord: config.discord !== null });
  const app = await createApp({ bans, settings, config, sessionSecret: SECRET, maps, hub, log: quiet, clientDir: path.join(dir, 'dist') });
  const port = await app.listen(0);
  cleanups.push(() => app.close());
  const call = (url: string, who = '', init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${url}`, { ...init, headers: { cookie: who } });
  const put = (id: string, file: Buffer, who = boss, name = 'a.mp3') =>
    call(`/api/admin/sounds/${id}?name=${encodeURIComponent(name)}`, who, { method: 'PUT', body: new Uint8Array(file) });
  const list = async () => (await (await call('/api/sounds')).json()) as CustomSounds;
  return { dir, app, call, put, list, files: () => readdir(path.join(dir!, 'data', 'sounds')) };
}

describe('the server', () => {
  it('lets only the admin change sounds, and everyone hear them', async () => {
    const s = await start();
    for (const [who, status] of [['', 401], [cookie('g_1', 'guest'), 403], [cookie('d_80351110224678913', 'discord'), 403]] as const) {
      expect((await s.put('taunt_1', mp3(1), who)).status).toBe(status);
      expect((await s.call('/api/admin/sounds/taunt_1', who, { method: 'DELETE' })).status).toBe(status);
    }
    expect(await s.list()).toEqual({});

    const file = mp3(1);
    const saved = await s.put('taunt_1', file, boss, 'quack \u202E.mp3');
    expect(saved.status).toBe(200);
    const list = await s.list();
    expect(await saved.json()).toEqual(list);
    expect(list.taunt_1).toMatchObject({ name: 'quack .mp3', bytes: file.length });
    const got = await s.call(list.taunt_1!.url);
    expect(got.headers.get('content-type')).toBe('audio/mpeg');
    expect(got.headers.get('cache-control')).toContain('immutable');
    expect(Buffer.from(await got.arrayBuffer()).equals(file)).toBe(true);
  });

  it('replaces, goes back to the default and leaves no files behind', async () => {
    const s = await start();
    await s.put('win', mp3(1));
    const first = (await s.list()).win!.url;
    await s.put('win', wav(2));
    const second = (await s.list()).win!.url;
    expect(second).toMatch(/\.wav$/);
    expect((await s.call(first)).status).toBe(404);
    // The same file again keeps its address and stays there.
    await s.put('win', wav(2));
    expect((await s.call(second)).status).toBe(200);
    expect(await s.files()).toHaveLength(2);
    expect(await (await s.call('/api/admin/sounds/win', boss, { method: 'DELETE' })).json()).toEqual({});
    expect(await s.files()).toEqual(['index.json']);
  });

  it('refuses what does not suit the sound, and keeps the old one', async () => {
    const s = await start();
    await s.put('taunt_2', mp3(1));
    const before = await s.list();
    const refused = async (id: string, file: Buffer, status: number, why: RegExp) => {
      const res = await s.put(id, file);
      expect(res.status).toBe(status);
      expect(((await res.json()) as { error: string }).error).toMatch(why);
    };
    await refused('taunt_2', mp3(9), 422, /at most 5 seconds/);
    await refused('taunt_2', Buffer.from('hello'), 422, /not an MP3/);
    await refused('taunt_2', Buffer.alloc(3 * 1024 * 1024), 413, /too large/);
    await refused('nonsense', mp3(1), 404, /no such sound/);
    await refused('constructor', mp3(1), 404, /no such sound/);
    expect((await s.put('music_menu', mp3(90))).status).toBe(200);
    expect((await s.list()).taunt_2).toEqual(before.taunt_2);
    for (const bad of ['index.json', '..%2Findex.json', 'taunt_2-0000000000000000.mp3']) expect((await s.call(`/api/sounds/${bad}`)).status).toBe(404);
  });

  it('names a replaced taunt until the default is back', async () => {
    const s = await start();
    const name = (id: string, body: unknown, who = boss) =>
      s.call(`/api/admin/sounds/${id}/name`, who, { method: 'PUT', body: JSON.stringify(body) });
    const label = async () => (await s.list()).taunt_3?.label;
    await s.put('win', mp3(1));
    // Nothing to name yet, and nothing but taunts has a name.
    expect((await name('taunt_3', { name: 'Quack' })).status).toBe(422);
    expect((await name('win', { name: 'Quack' })).status).toBe(422);
    expect((await name('nonsense', { name: 'Quack' })).status).toBe(404);
    await s.put('taunt_3', mp3(1));
    for (const [who, status] of [['', 401], [cookie('g_1', 'guest'), 403]] as const) expect((await name('taunt_3', { name: 'Quack' }, who)).status).toBe(status);
    for (const bad of [{}, { name: 5 }, null]) expect((await name('taunt_3', bad)).status).toBe(400);
    expect((await name('taunt_3', { name: 'fifteen letters' })).status).toBe(422);
    expect(await label()).toBeUndefined();

    const done = await name('taunt_3', { name: '  Big\u202E  Quack ' });
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual(await s.list());
    expect(await label()).toBe('Big Quack');
    expect(tauntNames(await s.list())).toEqual(TAUNT_NAMES.map((n, i) => (i === 2 ? 'Big Quack' : n)));
    // Another file keeps the name, also when both arrive at once, and so does a restart.
    await Promise.all([name('taunt_3', { name: 'Moo' }), s.put('taunt_3', mp3(2))]);
    expect(await label()).toBe('Moo');
    await s.app.close();
    const again = await start(s.dir);
    expect((await again.list()).taunt_3).toMatchObject({ label: 'Moo' });
    const rename = (to: string) => again.call('/api/admin/sounds/taunt_3/name', boss, { method: 'PUT', body: JSON.stringify({ name: to }) });
    await rename(' ');
    expect((await again.list()).taunt_3).not.toHaveProperty('label');
    // The default comes back under its usual name, and a later file starts with that too.
    await rename('Moo');
    await again.call('/api/admin/sounds/taunt_3', boss, { method: 'DELETE' });
    expect(tauntNames(await again.list())).toEqual([...TAUNT_NAMES]);
    await again.put('taunt_3', mp3(1));
    expect((await again.list()).taunt_3).not.toHaveProperty('label');
  });

  it('has room for every usual name', () => {
    for (const n of TAUNT_NAMES) expect(n.length).toBeLessThanOrEqual(MAX_TAUNT_NAME);
  });

  it('keeps sounds over a restart, and does without one whose file is gone', async () => {
    const s = await start();
    await Promise.all([s.put('win', mp3(1)), s.put('lose', mp3(2)), s.put('music_hunting', mp3(3))]);
    const before = await s.list();
    expect(Object.keys(before)).toHaveLength(3);
    await s.app.close();
    const data = path.join(s.dir, 'data', 'sounds');
    await rm(path.join(data, path.basename(before.lose!.url)));
    await writeFile(path.join(data, 'win-0123456789abcdef.mp3.tmp'), 'half');
    await writeFile(path.join(data, 'mine.txt'), 'not ours');
    const again = await start(s.dir);
    const { lose: _, ...rest } = before;
    expect(await again.list()).toEqual(rest);
    expect((await again.files()).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    expect(await again.files()).toContain('mine.txt');
  });

  it('starts with the defaults when its list is damaged, without deleting anything', async () => {
    const s = await start();
    await s.put('win', mp3(1));
    await s.app.close();
    await writeFile(path.join(s.dir, 'data', 'sounds', 'index.json'), '{"win":');
    const again = await start(s.dir);
    expect(await again.list()).toEqual({});
    expect(await again.files()).toHaveLength(2);
  });
});

// ---- playback

const RATE = 44_100;
const tone = (seconds: number, gain: number, before = 0) =>
  Float32Array.from({ length: Math.round((seconds + before) * RATE) }, (_, i) => (i < before * RATE ? 0 : gain * Math.sin(i * 0.06)));

describe('playback', () => {
  it('covers every default sound', () => {
    const expected = [...Object.keys(SFX), ...Array.from({ length: TAUNT_COUNT }, (_, i) => `taunt_${i + 1}`), 'music_menu', 'music_hiding', 'music_hunting', 'tune_change', 'bed_wind', 'bed_hum', 'bed_rain'];
    expect([...SOUND_IDS].sort()).toEqual(expected.sort());
  });

  it('keeps taunts shorter than the wait between them', () => {
    for (const id of SOUND_IDS) if (id.startsWith('taunt_')) expect(maxSeconds(id) * 1000).toBeLessThan(TAUNT_COOLDOWN_MS);
  });

  it('makes loud and faint files equally loud, without clipping or clicks', () => {
    for (const gain of [0.01, 0.2, 1]) {
      const [d, ...more] = prepareEffect('taunt_1', [tone(1, gain), tone(1, gain)], RATE, 0.25, true);
      expect(more).toEqual([]);
      expect(loudness(d!, RATE)).toBeCloseTo(0.25, 1);
      expect(Math.max(...d!.map(Math.abs))).toBeLessThan(1);
      expect(Math.abs(d![0]!)).toBeLessThan(0.01);
      expect(Math.abs(d!.at(-1)!)).toBeLessThan(0.001);
    }
  });

  it('starts at once, ends at the limit, and keeps both sides of an alert', () => {
    const [d] = prepareEffect('shot', [tone(9, 0.5, 0.4)], RATE, 0.2, true);
    expect(Math.max(...d!.subarray(0, RATE * 0.02).map(Math.abs))).toBeGreaterThan(0.1);
    expect(d!.length).toBe(maxSeconds('shot') * RATE);
    expect(prepareEffect('win', [tone(1, 0.5), tone(1, 0.1)], RATE, 0.2, false)).toHaveLength(2);
  });

  it('calls silence unusable', () => {
    expect(() => prepareEffect('win', [new Float32Array(RATE)], RATE, 0.2, false)).toThrow(/silent/);
    expect(() => songGain([new Float32Array(RATE)], RATE, 0.1)).toThrow(/silent/);
    // The two sides cancel out once they are one.
    expect(() => prepareEffect('taunt_1', [tone(1, 0.5), tone(1, -0.5)], RATE, 0.2, true)).toThrow(/silent/);
  });

  it('plays music and background as loud as the defaults', () => {
    for (const track of Object.keys(MUSIC_LEVEL) as Track[]) {
      const work = renderTrack(track);
      let step = work.next();
      while (!step.done) step = work.next();
      expect(steadyLoudness(step.value, MUSIC_RATE) / MUSIC_LEVEL[track]).toBeCloseTo(1, 1);
      expect(songGain(step.value, MUSIC_RATE, MUSIC_LEVEL[track])).toBeCloseTo(1, 1);
    }
    for (const kind of ['wind', 'hum', 'rain'] as const) {
      expect(steadyLoudness([background(kind, 0, MUSIC_RATE), background(kind, 1, MUSIC_RATE)], MUSIC_RATE) / BED_LEVEL).toBeCloseTo(1, 0);
    }
    // One crash does not make the rest of a piece faint.
    const crash = tone(20, 0.1);
    crash.set(tone(0.1, 1), RATE * 5);
    expect(songGain([crash], RATE, 0.067)).toBeGreaterThan(0.5);
  });
});
