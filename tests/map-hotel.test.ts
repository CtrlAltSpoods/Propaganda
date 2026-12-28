import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { Vec3 } from '../shared/types.ts';
import { planHotel, type Room } from '../tools/realistic/hotel_shell.ts';
import { hotelForTests } from './map-hotel-build.ts';

const hotel = planHotel();
const room = (id: string): Room => hotel.rooms.find((r) => r.id === id)!;
const middle = (r: Room): Vec3 => [(r.min[0] + r.max[0]) / 2, r.min[1], (r.min[2] + r.max[2]) / 2];

describe('Grand Hotel plan', () => {
  it('is a medium map over two floors', () => {
    const xs = hotel.rooms.flatMap((r) => [r.min[0], r.max[0]]), zs = hotel.rooms.flatMap((r) => [r.min[2], r.max[2]]);
    const width = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs);
    expect(Math.max(width, depth)).toBeGreaterThanOrEqual(45);
    expect(Math.max(width, depth)).toBeLessThanOrEqual(65);
    expect(hotel.rooms.filter((r) => r.floor === 0).length).toBeGreaterThanOrEqual(8);
    expect(hotel.rooms.filter((r) => r.floor === 1).length).toBeGreaterThanOrEqual(10);
  });

  it('has every kind of room the hotel was asked to have', () => {
    const kinds = new Set(hotel.rooms.map((r) => r.kind));
    for (const kind of ['lobby', 'lounge', 'dining', 'bar', 'kitchen', 'corridor', 'bedroom', 'landing', 'store']) expect(kinds, kind).toContain(kind);
    expect(room('lobby').counters.length).toBeGreaterThan(0);
    expect(room('bar').counters.length).toBeGreaterThan(0);
    expect(hotel.rooms.filter((r) => r.kind === 'bedroom').length).toBeGreaterThanOrEqual(10);
  });

  it('gives every room a unique name and no two rooms the same space', () => {
    expect(new Set(hotel.rooms.map((r) => r.id)).size).toBe(hotel.rooms.length);
    const clash: string[] = [];
    for (const a of hotel.rooms) {
      for (const b of hotel.rooms) {
        // The galleries stand inside the lobby, which is two floors high.
        if (a.id >= b.id || [a, b].some((r) => r.id.startsWith('gallery'))) continue;
        if ([0, 1, 2].every((i) => a.min[i]! < b.max[i]! - 1e-6 && b.min[i]! < a.max[i]! - 1e-6)) clash.push(`${a.id} and ${b.id}`);
      }
    }
    expect(clash).toEqual([]);
  });

  it('makes every doorway at least 1.4 m wide and 2.3 m high, and gives every room one', () => {
    expect(hotel.doorways.filter((d) => d.width < 1.4 || d.height < 2.3)).toEqual([]);
    const reached = new Set(hotel.doorways.flatMap((d) => [d.a, d.b]));
    // The south gallery is reached along the other two.
    expect(hotel.rooms.filter((r) => !reached.has(r.id)).map((r) => r.id)).toEqual(['gallery_s']);
  });

  it('lists each doorway on both rooms it joins, in the same place', () => {
    const lost: string[] = [];
    for (const r of hotel.rooms) {
      for (const o of r.openings) {
        if (o.kind !== 'door' || !o.leadsTo) continue;
        const back = room(o.leadsTo).openings.some((p) => p.kind === 'door' && p.leadsTo === r.id && p.from === o.from && p.to === o.to);
        if (!back) lost.push(`${r.id} to ${o.leadsTo}`);
      }
    }
    expect(lost).toEqual([]);
  });

  it('keeps openings inside their walls and off the corners', () => {
    const bad: string[] = [];
    for (const r of hotel.rooms) {
      for (const o of r.openings) {
        const [lo, hi] = o.wall === 'n' || o.wall === 's' ? [r.min[0], r.max[0]] : [r.min[2], r.max[2]];
        if (o.from < lo + 0.1 || o.to > hi - 0.1 || o.head > r.max[1] - r.min[1]) bad.push(`${r.id} ${o.wall}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('has more than one way between any two rooms that matter', () => {
    // Taking any one doorway away must leave every room reachable from the lobby.
    const cut: string[] = [];
    for (const gone of hotel.doorways) {
      const seen = new Set(['lobby']);
      for (let grew = true; grew;) {
        grew = false;
        for (const d of hotel.doorways) {
          if (d === gone) continue;
          // The galleries, the main stairs and the lobby floor are one open space.
          const a = d.a.startsWith('gallery') ? 'lobby' : d.a, b = d.b.startsWith('gallery') ? 'lobby' : d.b;
          if (seen.has(a) !== seen.has(b)) {
            seen.add(a).add(b);
            grew = true;
          }
        }
      }
      const lost = hotel.rooms.filter((r) => !r.id.startsWith('gallery') && !seen.has(r.id)).map((r) => r.id);
      // A room with one door is a dead end by design; anything more is a missing route.
      if (lost.length > 1) cut.push(`${gone.a} to ${gone.b} cuts off ${lost.join(', ')}`);
    }
    expect(cut).toEqual([]);
  });

  it('has stairs no steeper than 40 degrees', () => {
    expect(hotel.flights.length).toBeGreaterThanOrEqual(7);
    for (const f of hotel.flights) expect((Math.atan2(f.rise, f.run) * 180) / Math.PI, f.name).toBeLessThanOrEqual(40);
  });

  it('has 16 prop and 8 hunter starting places, spread over both floors, each in a clear spot', () => {
    expect(hotel.spawns.props).toHaveLength(16);
    expect(hotel.spawns.hunters).toHaveLength(8);
    expect(new Set(hotel.spawns.props.map((s) => s.room)).size).toBeGreaterThanOrEqual(12);
    expect(hotel.spawns.props.filter((s) => s.pos[1] > 3).length).toBeGreaterThanOrEqual(6);
    for (const s of [...hotel.spawns.props, ...hotel.spawns.hunters]) {
      const r = room(s.room);
      expect(s.pos[0] > r.min[0] + 0.6 && s.pos[0] < r.max[0] - 0.6 && s.pos[2] > r.min[2] + 0.6 && s.pos[2] < r.max[2] - 0.6, s.room).toBe(true);
      expect(r.counters.some((c) => s.pos[0] > c.min[0] - 0.5 && s.pos[0] < c.max[0] + 0.5 && s.pos[2] > c.min[2] - 0.5 && s.pos[2] < c.max[2] + 0.5), s.room).toBe(false);
    }
    const all = [...hotel.spawns.props, ...hotel.spawns.hunters];
    for (const a of all) for (const b of all) if (a !== b) expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2])).toBeGreaterThan(1.2);
  });

  it('leaves room for furniture: most of every room is neither blocked nor a counter', () => {
    for (const r of hotel.rooms) {
      if (r.id.endsWith('_stairs')) continue;
      const area = (r.max[0] - r.min[0]) * (r.max[2] - r.min[2]);
      const taken = [...r.blocked, ...r.counters].reduce((n, a) => n + (a.max[0] - a.min[0]) * (a.max[2] - a.min[2]), 0);
      expect(taken / area, r.id).toBeLessThan(0.45);
    }
  });

  it('orders its lamps brightest first, with the public rooms in the sixteen the game draws', () => {
    const power = hotel.lamps.map((l) => l.candela);
    expect(power).toEqual([...power].sort((a, b) => b - a));
    const drawn = new Set(hotel.lamps.slice(0, 16).map((l) => l.room));
    for (const id of ['lobby', 'dining', 'lounge', 'bar', 'kitchen', 'w_corridor0', 'e_corridor0', 'w_corridor1', 'e_corridor1', 'w_stairs', 'e_stairs']) expect(drawn, id).toContain(id);
  });
});

describe('Grand Hotel as the game reads it', () => {
  it('is accepted as a packed map in the realistic style, with only its own props', async () => {
    const { map, warnings } = await hotelForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.packed).toBe(true);
    expect(map.def.suggestedPlayers).toEqual([6, 16]);
    expect(map.def.suggestedHunt).toBe(300);
    expect(map.def.props.length).toBeGreaterThan(20);
    expect(map.def.customProps).toHaveLength(1);
  });

  it('keeps its bounds tight', async () => {
    const { map } = await hotelForTests();
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(55);
    expect(max[2] - min[2]).toBeLessThan(30);
    expect(max[1] - min[1]).toBeLessThan(14);
  });

  it('puts every starting place on its floor, where a person fits', async () => {
    const { map, world } = await hotelForTests();
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const all = [...hotel.spawns.props, ...hotel.spawns.hunters];
    const read = [...map.def.spawns.props, ...map.def.spawns.hunters];
    read.forEach((s, i) => {
      expect(s.pos[1], all[i]!.room).toBeCloseTo(room(all[i]!.room).min[1], 2);
      expect(world.fits(s.pos, PERSON), all[i]!.room).toBe(true);
    });
  });

  it('lets bots find a way from the front door to every room and every starting place', async () => {
    const { map, nav } = await hotelForTests();
    const from = map.def.spawns.hunters[0]!.pos;
    const places: [string, Vec3][] = [
      ...hotel.rooms.filter((r) => !r.id.endsWith('_stairs')).map((r) => [r.id, r.kind === 'lobby' ? [0, 0, 4] : middle(r)] as [string, Vec3]),
      ...map.def.spawns.props.map((s, i) => [`start ${i}`, s.pos] as [string, Vec3]),
      ['west stairs, half way', [-21.4, 2, -7.6]], ['east stairs, half way', [21.4, 2, -7.6]], ['main stairs, landing', [0, 2, -4.8]],
      ['behind the front desk', [6.1, 0, 3.4]], ['behind the bar', [14, 0, -7.6]],
      ['under the west branch', [-3.6, 0, -4.8]], ['under the east stairs', [22.4, 0, -4.2]],
    ];
    const cutOff = places.filter(([, p]) => {
      const end = nav.path(from, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1 || Math.abs(end[1] - p[1]) > 0.5;
    }).map(([name]) => name);
    expect(cutOff).toEqual([]);
  });
});
