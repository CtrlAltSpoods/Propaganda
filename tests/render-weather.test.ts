import { describe, expect, it } from 'vitest';
import { background, describeSpace, PROBE_DIRS, weatherMix } from '../client/audio/space.ts';
import { zoneGrid } from '../client/render/probes.ts';
import { coverAt, coverOf, FALL, fallingCount, gust, MOST, veiledSky } from '../client/render/weather.ts';
import { MAX_WIND, readWeather } from '../shared/maps/glb.ts';
import type { Vec3 } from '../shared/types.ts';

/** A flat rectangle at height y, as two triangles. */
function slab(x0: number, z0: number, x1: number, z1: number, y: number): number[] {
  return [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
}

const bounds = { min: [-10, -1, -10] as Vec3, max: [10, 8, 10] as Vec3 };

describe('weather in a map file', () => {
  it('reads rain and snow, with or without wind', () => {
    expect(readWeather({ kind: 'rain', amount: 0.6 })).toEqual({ kind: 'rain', amount: 0.6 });
    expect(readWeather({ kind: 'snow', amount: 1, wind: [9, -3] })).toEqual({ kind: 'snow', amount: 1, wind: [9, -3] });
  });

  it('takes nothing else for weather', () => {
    for (const bad of [undefined, null, 'rain', {}, { kind: 'hail', amount: 1 }, { kind: 'rain' }, { kind: 'rain', amount: 0 }, { kind: 'snow', amount: Number.NaN }]) {
      expect(readWeather(bad)).toBeUndefined();
    }
  });

  it('keeps the amount and the wind within reason', () => {
    expect(readWeather({ kind: 'rain', amount: 7 })!.amount).toBe(1);
    const gale = readWeather({ kind: 'snow', amount: 1, wind: [300, 400] })!.wind!;
    expect(Math.hypot(...gale)).toBeCloseTo(MAX_WIND);
    expect(gale[1] / gale[0]).toBeCloseTo(4 / 3);
    expect(readWeather({ kind: 'snow', amount: 1, wind: [0, 0] })).toEqual({ kind: 'snow', amount: 1 });
    expect(readWeather({ kind: 'snow', amount: 1, wind: ['x', 2] })).toEqual({ kind: 'snow', amount: 1 });
  });
});

describe('where the weather falls', () => {
  // A yard with a roof over its east half, and a table in the open.
  const cover = coverOf(new Float32Array([
    ...slab(-10, -10, 10, 10, 0),
    ...slab(0, -10, 10, 10, 3),
    ...slab(-6, -6, -4, -4, 0.8),
  ]), bounds, 100);

  it('finds the roof, the ground and what stands on it', () => {
    expect(coverAt(cover, 5, 0)).toBeCloseTo(3);
    expect(coverAt(cover, -8, 8)).toBeCloseTo(0);
    expect(coverAt(cover, -5, -5)).toBeCloseTo(0.8);
  });

  it('leaves the sky open off the map and where there is no ground', () => {
    expect(coverAt(cover, 50, 0)).toBe(-Infinity);
    expect(coverAt(coverOf(new Float32Array(0), bounds), 0, 0)).toBe(-Infinity);
  });

  it('does not take a wall for a roof', () => {
    const wall = [-3, 0, -10, -3, 0, 10, -3, 6, 10, -3, 0, -10, -3, 6, 10, -3, 6, -10];
    const c = coverOf(new Float32Array([...slab(-10, -10, 10, 10, 0), ...wall]), bounds, 100);
    expect(coverAt(c, -3, 0)).toBeCloseTo(0);
  });

  it('follows a sloping roof', () => {
    const c = coverOf(new Float32Array([-10, 2, -10, 10, 6, -10, 10, 6, 10, -10, 2, -10, 10, 6, 10, -10, 2, 10]), bounds, 100);
    expect(coverAt(c, -5, 0)).toBeCloseTo(3, 0);
    expect(coverAt(c, 5, 0)).toBeCloseTo(5, 0);
  });

  it('misses no cell under a roof, however thin its triangles', () => {
    const strips: number[] = [];
    for (let i = 0; i < 400; i++) strips.push(...slab(-10 + i * 0.05, -10, -10 + (i + 1) * 0.05, 10, 4));
    const c = coverOf(new Float32Array(strips), bounds, 100);
    expect([...c.heights].every((h) => h === 4)).toBe(true);
  });
});

describe('how much falls and how', () => {
  it('draws less on a phone and in light weather', () => {
    expect(fallingCount({ kind: 'rain', amount: 1 }, 'low')).toBe(MOST.low);
    expect(MOST.low).toBeLessThanOrEqual(1500);
    expect(fallingCount({ kind: 'rain', amount: 0.5 }, 'high')).toBe(MOST.high / 2);
    // Snow takes more to fill the air, but a phone still draws few.
    expect(fallingCount({ kind: 'snow', amount: 1 }, 'low')).toBeGreaterThan(MOST.low);
    expect(fallingCount({ kind: 'snow', amount: 1 }, 'low')).toBeLessThanOrEqual(3500);
  });

  it('lets rain fall faster than snow, and gusts the wind round its own speed', () => {
    expect(FALL.rain).toBeGreaterThan(FALL.snow * 5);
    expect(gust(undefined, 3)).toEqual([0, 0]);
    let sum = 0;
    for (let t = 0; t < 600; t += 0.1) {
      const [x, z] = gust([10, 0], t);
      expect(x).toBeGreaterThan(6);
      expect(x).toBeLessThan(14);
      expect(z).toBe(0);
      sum += x;
    }
    expect(sum / 6000).toBeCloseTo(10, 0);
  });
});

describe('the sky in bad weather', () => {
  const look = {
    skyTop: '#204080', skyHorizon: '#c0d0e0', fog: '#718297', fogNear: 2, fogFar: 38, sunColor: '#ffffff', sunIntensity: 1,
    sunDir: [0, 1, 0] as Vec3, ambientSky: '#ffffff', ambientGround: '#ffffff', ambientIntensity: 1,
  };

  it('is left alone on a dry map', () => {
    expect(veiledSky(look, undefined)).toBe(look);
  });

  it('all but vanishes in a blizzard, and half shows through rain', () => {
    const red = (c: string) => parseInt(c.slice(1, 3), 16);
    const snow = veiledSky(look, { kind: 'snow', amount: 1 }), rain = veiledSky(look, { kind: 'rain', amount: 1 });
    expect(Math.abs(red(snow.skyTop) - 0x71)).toBeLessThan(12);
    expect(red(rain.skyTop)).toBeGreaterThan(0x20 + 30);
    expect(red(rain.skyTop)).toBeLessThan(0x71 - 15);
    expect(snow.fog).toBe(look.fog);
    expect(veiledSky(look, { kind: 'snow', amount: 0.2 }).skyTop).not.toBe(snow.skyTop);
  });
});

describe('the light on roofs and outside walls', () => {
  // A hut between two yards, under a flat roof at 3 m. Probes: the hut, the west yard, the east yard.
  const b = { min: [-12, 0, -4] as Vec3, max: [12, 6, 4] as Vec3 };
  const specs = [
    { pos: [0, 1.5, 0] as Vec3, half: [3, 1.5, 3] as Vec3 },
    { pos: [-8, 2, 0] as Vec3, half: [4, 2, 4] as Vec3 },
    { pos: [8, 2, 0] as Vec3, half: [4, 2, 4] as Vec3 },
  ];
  const cover = coverOf(new Float32Array([...slab(-12, -4, 12, 4, 0), ...slab(-3.5, -3.5, 3.5, 3.5, 3)]), b, 96);
  const pick = (grid: ReturnType<typeof zoneGrid>, p: Vec3) => {
    const i = [0, 1, 2].map((k) => Math.floor((p[k]! - grid.min[k]!) / grid.cell[k]!));
    const at = (i[2]! * grid.size[1] * grid.size[0] + i[1]! * grid.size[0] + i[0]!) * 2;
    return [grid.data[at]!, grid.data[at + 1]!];
  };

  it('come from the yards, not from the room underneath', () => {
    const plain = zoneGrid(specs, b), fixed = zoneGrid(specs, b, cover);
    // On top of the roof.
    expect(pick(plain, [-1, 3.3, 0])[0]).toBe(0);
    expect(pick(fixed, [-1, 3.3, 0]).sort()).toEqual([1, 2]);
    expect(pick(fixed, [-1, 3.3, 0])[0]).toBe(1);
    expect(pick(fixed, [1, 3.3, 0])[0]).toBe(2);
  });

  it('leave the room itself, and the yards, as they were', () => {
    const plain = zoneGrid(specs, b), fixed = zoneGrid(specs, b, cover);
    for (const p of [[0, 1.2, 0], [2.5, 2.2, -2], [-8, 1, 1], [9, 3, -2]] as Vec3[]) expect(pick(fixed, p)).toEqual(pick(plain, p));
  });

  it('change nothing in a building with no yard', () => {
    const indoors = coverOf(new Float32Array(slab(-12, -4, 12, 4, 5)), b, 96);
    expect(zoneGrid(specs, b, indoors).data).toEqual(zoneGrid(specs, b).data);
  });
});

describe('the sound of weather', () => {
  const outdoors = describeSpace(PROBE_DIRS.map(() => Infinity));
  const indoors = describeSpace(PROBE_DIRS.map(() => 3));

  it('is silent on a dry map', () => {
    expect(weatherMix(undefined, outdoors)).toEqual({ wind: 0, rain: 0 });
  });

  it('makes rain patter and a blizzard howl, louder out of doors than in', () => {
    const rain = { kind: 'rain' as const, amount: 1 }, blizzard = { kind: 'snow' as const, amount: 1, wind: [16, 5] as [number, number] };
    expect(weatherMix(rain, outdoors).rain).toBeGreaterThan(weatherMix(rain, indoors).rain * 3);
    expect(weatherMix(rain, indoors).rain).toBeGreaterThan(0);
    expect(weatherMix(rain, outdoors).wind).toBe(0);
    expect(weatherMix(blizzard, outdoors).rain).toBe(0);
    expect(weatherMix(blizzard, outdoors).wind).toBeGreaterThan(weatherMix({ kind: 'snow', amount: 1 }, outdoors).wind * 4);
    expect(weatherMix(blizzard, outdoors).wind).toBeGreaterThan(weatherMix(blizzard, indoors).wind * 3);
  });

  it('has a rain loop that is brighter than the wind and joins up', () => {
    const rate = 8000;
    const rain = background('rain', 0, rate), wind = background('wind', 0, rate);
    const rough = (d: Float32Array) => {
      let diff = 0, sum = 0;
      for (let i = 1; i < d.length; i++) {
        diff += (d[i]! - d[i - 1]!) ** 2;
        sum += d[i]! ** 2;
      }
      return diff / sum;
    };
    expect(rough(rain)).toBeGreaterThan(rough(wind) * 10);
    expect(Math.abs(rain[0]! - rain[rain.length - 1]!)).toBeLessThan(0.1);
  });
});
