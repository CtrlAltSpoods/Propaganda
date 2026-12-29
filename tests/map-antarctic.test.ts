import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { Vec3 } from '../shared/types.ts';
import { faults, foot, isProp, planThings, STATION_ITEMS } from '../tools/realistic/antarctic_props.ts';
import { planStation, snowAt } from '../tools/realistic/antarctic_shell.ts';
import { stationForTests } from './map-antarctic-build.ts';
import { solidOf } from './map-hotel-build.ts';

const station = planStation(), things = planThings(station.rooms), props = things.filter(isProp);
const indoors = station.rooms.filter((r) => r.kind !== 'yard');

describe('Antarctic station plan', () => {
  it('has many kinds of room and lists no more zones than the renderer takes', () => {
    const kinds = new Set(indoors.map((r) => r.kind));
    for (const k of ['bunks', 'lab', 'mess', 'galley', 'garage', 'medical', 'container', 'plant']) expect(kinds, k).toContain(k);
    expect((station.extras.rooms as unknown[]).length).toBeLessThanOrEqual(32);
  });

  // A porch stands in its yard, and shares the yard's light.
  it('gives no two rooms or yards the same space', () => {
    const clash: string[] = [];
    for (const a of station.rooms) for (const b of station.rooms) if (a.id < b.id && !(/^(porch|yard)_/.test(a.id) && /^(porch|yard)_/.test(b.id) && a.kind !== b.kind) && [0, 1, 2].every((i) => a.min[i]! < b.max[i]! - 1e-6 && b.min[i]! < a.max[i]! - 1e-6)) clash.push(`${a.id} and ${b.id}`);
    expect(clash).toEqual([]);
  });

  it('makes every doorway at least 1.4 m wide and 2.3 m high', () => {
    expect(station.doorways.filter((d) => d.width < 1.399 || d.height < 2.3)).toEqual([]);
  });

  it('leaves another way round when any one doorway is watched', () => {
    const cut: string[] = [];
    for (const gone of station.doorways) {
      const seen = new Set(['outside']);
      for (let grew = true; grew;) {
        grew = false;
        for (const d of station.doorways) if (d !== gone && seen.has(d.a) !== seen.has(d.b)) { seen.add(d.a).add(d.b); grew = true; }
      }
      const lost = indoors.filter((r) => r.kind !== 'container' && !seen.has(r.id));
      if (lost.length > 1) cut.push(`${gone.a} to ${gone.b} cuts off ${lost.map((r) => r.id).join(', ')}`);
    }
    expect(cut).toEqual([]);
  });

  it('has enough props, kinds and optional ones, small and large', () => {
    expect(props.length).toBeGreaterThanOrEqual(120);
    expect(props.length).toBeLessThanOrEqual(160);
    expect(new Set(props.map((p) => p.item)).size).toBeGreaterThanOrEqual(40);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThan(props.length * 0.08);
    expect(optional).toBeLessThan(props.length * 0.35);
    const volume = props.map((p) => STATION_ITEMS[p.item].size.reduce((n, v) => n * v, 1));
    expect(volume.filter((v) => v < 0.05).length).toBeGreaterThanOrEqual(15);
    expect(volume.filter((v) => v > 0.6).length).toBeGreaterThanOrEqual(15);
    expect(props.filter((p) => station.rooms.find((r) => r.id === p.room)!.kind === 'yard').length).toBeGreaterThanOrEqual(15);
  });

  it('puts something to hide among in every room but the porches', () => {
    for (const r of indoors) if (!r.id.startsWith('porch')) expect(props.filter((p) => p.room === r.id).length, r.id).toBeGreaterThanOrEqual(r.kind === 'corridor' ? 1 : 3);
  });

  it('keeps things apart, inside, and out of doorways and starting places', () => {
    expect(faults(station.rooms, things, station.doorways)).toEqual([]);
  });

  it('stands things on the floor, the snow or something else', () => {
    for (const p of props) {
      const r = station.rooms.find((v) => v.id === p.room)!, want = p.on ? foot(p.on).y1 : r.kind === 'yard' ? snowAt(p.pos[0], p.pos[2]) - 0.02 : r.min[1];
      expect(p.pos[1], `${p.item} in ${p.room}`).toBeCloseTo(want, 3);
    }
  });
});

describe('Antarctic station as the game reads it', () => {
  it('is accepted as a packed realistic map', async () => {
    const { map, warnings } = await stationForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.props.length).toBe(props.length);
    expect(map.def.suggestedPlayers).toEqual([6, 16]);
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(75);
    expect(max[2] - min[2]).toBeLessThan(65);
  });

  it('puts every starting place where a person fits', async () => {
    const { map, world } = await stationForTests();
    for (const s of [...map.def.spawns.props, ...map.def.spawns.hunters]) expect(world.fits(s.pos, PERSON), s.pos.join(', ')).toBe(true);
  });

  it('lets bots reach every room, both ends of the containers and every yard', async () => {
    const { map, nav } = await stationForTests();
    const from = map.def.spawns.hunters[0]!.pos;
    const doors = station.doorways.map((d) => [`${d.a} to ${d.b}`, d.pos] as [string, Vec3]);
    const places: [string, Vec3][] = [...doors, ...map.def.spawns.props.map((s, i) => [`start ${i}`, s.pos] as [string, Vec3]),
      ['food container', [-15, 0.14, -11.4]], ['field container', [-4, 0.14, -11.4]], ['radome', [-20, 0, -14]], ['tents', [1, 0, -19]], ['behind the science block', [25.8, 0, -2]],
      ['west side', [-25, 0, 0]], ['fuel dump', [23.4, 0, 16]], ['behind the sick bay', [5, 0, 19]]];
    const cutOff = places.filter(([, p]) => {
      const end = nav.path(from, [p[0], p[1] === 0 ? snowAt(p[0], p[2]) : p[1], p[2]])?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1 || Math.abs(end[1] - p[1]) > 1;
    }).map(([name]) => name);
    expect(cutOff).toEqual([]);
  });

  it('keeps everybody on the snow', async () => {
    const { map, world } = await stationForTests();
    void solidOf(map);
    for (const [x, z, yaw] of [[-20, 9, Math.PI / 2], [25.5, 0, -Math.PI / 2], [0, -16.5, 0], [6.6, 19, Math.PI]] as const) {
      const state = { pos: [x, snowAt(x, z) + 0.05, z] as Vec3, vel: [0, 0, 0] as Vec3, grounded: false };
      const params = { collider: PERSON, walkSpeed: 4.6, sprintSpeed: 6.4, jumpSpeed: 7.6, frozen: false };
      // Running and jumping at the bank for ten seconds.
      for (let i = 0; i < 600; i++) world.step(state, { seq: i, mx: 0, mz: 1, yaw, pitch: 0, buttons: 3 }, params);
      expect(Math.abs(state.pos[0])).toBeLessThan(27.5);
      expect(Math.abs(state.pos[2])).toBeLessThan(21.5);
      expect(state.pos[1]).toBeGreaterThan(-0.5);
      expect(state.pos[1]).toBeLessThan(6);
    }
  });
});
