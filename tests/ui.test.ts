import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_NAME } from '../client/ui/brand.ts';
import {
  clock, duration, fileProblem, nameFromFile, reasonText, roomCode, settingText, shareLink, stepSetting,
} from '../client/ui/format.ts';
import { mapKind, mapsIn } from '../client/ui/map-tabs.ts';
import { MAX_GLB_BYTES, SETTING_LIMITS } from '../shared/constants.ts';
import { BUILTIN_MAPS, summarise } from '../shared/maps/index.ts';

describe('interface wording', () => {
  it('shows time rounded up, never negative', () => {
    expect([clock(143.2), clock(60), clock(0.1), clock(-3), clock(NaN)]).toEqual(['2:24', '1:00', '0:01', '0:00', '0:00']);
    expect([duration(45), duration(120), duration(210)]).toEqual(['45 s', '2 min', '3 min 30 s']);
  });

  it('reads a room code from what people paste', () => {
    expect(roomCode(' k7pq ')).toBe('K7PQ');
    expect(roomCode(shareLink('https://example.test', 'K7PQ'))).toBe('K7PQ');
    expect(roomCode('http://localhost:3000/?x=1&room=ab12#top')).toBe('AB12');
    expect(roomCode('  ')).toBe('');
  });

  it('explains results, and passes unknown reasons through', () => {
    expect(reasonText('time', 1)).toContain('one prop');
    expect(reasonText('Something new.', 0)).toBe('Something new.');
  });

  it('uses the same name as the page', () => {
    expect(readFileSync('client/index.html', 'utf8')).toContain(`<title>${GAME_NAME}</title>`);
  });
});

describe('map files', () => {
  it('suggests a name', () => {
    expect(nameFromFile('old_harbour-v2.glb')).toBe('Old harbour v2');
    expect(nameFromFile('.glb')).toBe('My map');
  });

  it('refuses only what the server would', () => {
    expect(fileProblem('a.GLB', MAX_GLB_BYTES)).toBeNull();
    expect(fileProblem('a.glb', MAX_GLB_BYTES + 1)).toContain('limit');
    expect(fileProblem('a.gltf', 10)).toContain('.glb');
    expect(fileProblem('a.fbx', 10)).toContain('.glb');
    expect(fileProblem('a.glb', 0)).toContain('empty');
  });
});

describe('kinds of map', () => {
  it('puts every map under one tab', () => {
    expect(BUILTIN_MAPS.map((m) => mapKind(summarise(m)))).toEqual(BUILTIN_MAPS.map(() => 'poster'));
    expect(mapKind({ imported: false, style: 'realistic' })).toBe('realistic');
    // Lists saved before styles were recorded have none.
    expect(mapKind({ imported: false })).toBe('poster');
    for (const style of ['poster', 'natural', 'realistic', undefined] as const) expect(mapKind({ imported: true, style })).toBe('imported');
  });

  it('shows everything under All, in the order given', () => {
    const [a, b] = BUILTIN_MAPS.map((m) => summarise(m));
    const list = [{ ...a!, id: 'r', style: 'realistic' as const }, a!, { ...b!, id: 'm_1', imported: true }, b!];
    expect(mapsIn('all', list)).toEqual(list);
    expect((['poster', 'realistic', 'imported'] as const).map((t) => mapsIn(t, list).map((m) => m.id))).toEqual([[a!.id, b!.id], ['r'], ['m_1']]);
  });
});

describe('room rules', () => {
  it('steps stay inside the limits', () => {
    for (const key of Object.keys(SETTING_LIMITS) as (keyof typeof SETTING_LIMITS)[]) {
      const [lo, hi] = SETTING_LIMITS[key];
      expect(stepSetting(key, lo, -1)).toBe(lo);
      expect(stepSetting(key, hi, 1)).toBe(hi);
      expect(stepSetting(key, lo, 1)).toBeGreaterThan(lo);
    }
    expect(stepSetting('bots', 3, 1, { maxPlayers: 4 })).toBe(3);
    expect(settingText('hunters', 0)).toBe('Auto');
  });
});
