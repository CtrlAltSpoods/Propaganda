// Halcyon Station: its plan, what stands in it, and the game's own movement through it.
import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { footOf, type Placement, planProps } from '../tools/realistic/spacestation_layout.ts';
import { itemSize } from '../tools/realistic/spacestation_props.ts';
import { planStation, type Room } from '../tools/realistic/spacestation_shell.ts';
import { solidOf, stroll } from './map-hotel-build.ts';
import { firstHit, walk } from './map-print-works-walk.ts';
import { stationForTests } from './map-spacestation-build.ts';

const station = planStation(), props = planProps(station);
const room = (id: string): Room => station.rooms.find((r) => r.id === id)!;
/** Left, right, bottom, top, north and south of the space a thing takes up. */
const box = (p: Placement) => {
  const f = footOf(p), c = Math.abs(Math.cos(f.yaw)), s = Math.abs(Math.sin(f.yaw)), x = f.hx * c + f.hz * s, z = f.hx * s + f.hz * c;
  return [f.x - x, f.x + x, f.y0, f.y1, f.z - z, f.z + z];
};
const meet = (a: number[], b: number[]) => [0, 2, 4].every((i) => a[i]! < b[i + 1]! - 0.011 && b[i]! < a[i + 1]! - 0.011);

describe('Halcyon Station plan', () => {
  it('is a medium map with a greenhouse, a cargo bay and tight modules', () => {
    const xs = station.rooms.flatMap((r) => [r.min[0], r.max[0]]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(45);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(65);
    expect(new Set(station.rooms.map((r) => r.id)).size).toBe(station.rooms.length);
    expect(station.rooms.length).toBeLessThanOrEqual(32);
  });

  it('has doorways a person can use, and stairs no steeper than 40 degrees', () => {
    expect(station.doorways.filter((d) => d.width < 1.4 || d.height < 2.3)).toEqual([]);
    for (const f of station.flights) expect((Math.atan2(f.rise, f.run) * 180) / Math.PI).toBeLessThanOrEqual(40);
  });

  it('stays in one piece whichever doorway is taken away', () => {
    for (const gone of station.doorways) {
      const seen = new Set(['hub']);
      for (let grew = true; grew;) {
        grew = false;
        for (const d of station.doorways) {
          if (d === gone || seen.has(d.a) === seen.has(d.b)) continue;
          seen.add(d.a).add(d.b);
          grew = true;
        }
      }
      expect(station.rooms.filter((r) => !seen.has(r.id)).map((r) => r.id), `without ${gone.a} to ${gone.b}`).toEqual([]);
    }
  });
});

describe('Halcyon Station furnishing', () => {
  it('has enough props and kinds to hide among, within the limit', () => {
    expect(props.length).toBeGreaterThanOrEqual(90);
    expect(props.length).toBeLessThanOrEqual(160);
    expect(new Set(props.map((p) => p.item)).size).toBeGreaterThanOrEqual(30);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThan(props.length * 0.08);
    expect(optional).toBeLessThan(props.length * 0.35);
    for (const r of station.rooms) expect(props.filter((p) => p.room === r.id).length, r.id).toBeGreaterThanOrEqual(r.kind === 'tunnel' ? 1 : 2);
  });

  it('keeps everything in its room, apart, and out of doorways, stairs and starting places', () => {
    const problems: string[] = [];
    props.forEach((p, i) => {
      const a = box(p), r = room(p.room), label = `${p.item} in ${p.room} at ${p.pos}`;
      if (a[0]! < r.min[0] || a[1]! > r.max[0] || a[3]! > r.max[1] || a[4]! < r.min[2] || a[5]! > r.max[2]) problems.push(`${label} leaves the room`);
      for (const q of props.slice(0, i)) if (q.room === p.room && meet(a, box(q))) problems.push(`${label} touches ${q.item}`);
      for (const k of [...r.counters, ...r.blocked]) if (meet(a, [k.min[0], k.max[0], k.min[1], k.max[1], k.min[2], k.max[2]])) problems.push(`${label} is in the way`);
      for (const o of r.openings) {
        if (o.kind !== 'door') continue;
        const ns = o.wall === 'n' || o.wall === 's', axis = ns ? 2 : 0, low = o.wall === 'n' || o.wall === 'w';
        const off = low ? [r.min[axis], r.min[axis] + 1] : [r.max[axis] - 1, r.max[axis]];
        if (meet(a, ns ? [o.from, o.to, 0, 2, ...off] : [...off, 0, 2, o.from, o.to])) problems.push(`${label} stands in a doorway`);
      }
    });
    expect(problems).toEqual([]);
  });

  it('rests everything on the floor, a deck, a bench or another thing', () => {
    const loose = props.filter((p) => {
      const y = p.pos[1];
      if (y === 0 || (p.room === 'cargo' && y === 3)) return false;
      const under = (x0: number, x1: number, z0: number, z1: number, top: number) => Math.abs(top - y) < 0.02 && p.pos[0] > x0 && p.pos[0] < x1 && p.pos[2] > z0 && p.pos[2] < z1;
      return !room(p.room).counters.some((c) => under(c.min[0], c.max[0], c.min[2], c.max[2], c.max[1]))
        && !props.some((q) => q !== p && under(box(q)[0]!, box(q)[1]!, box(q)[4]!, box(q)[5]!, q.pos[1] + itemSize(q.item)[1]));
    });
    expect(loose.map((p) => `${p.item} in ${p.room} at height ${p.pos[1]}`)).toEqual([]);
  });
});

describe('Halcyon Station as the game reads it', () => {
  it('is accepted as a packed realistic map with every prop, tight bounds and good starting places', async () => {
    const { map, warnings, world } = await stationForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.props).toHaveLength(props.length);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(56);
    expect(max[2] - min[2]).toBeLessThan(28);
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    for (const s of [...map.def.spawns.props, ...map.def.spawns.hunters]) expect(world.fits(s.pos, PERSON), s.pos.join(', ')).toBe(true);
  });

  it('lets bots reach every room, deck and starting place from the cargo door', async () => {
    const { map, nav } = await stationForTests();
    const places: [string, Vec3][] = [
      ...map.def.spawns.props.map((s, i) => [`start ${i}`, s.pos] as [string, Vec3]),
      ...station.doorways.map((d) => [`${d.a} to ${d.b}`, d.pos] as [string, Vec3]),
      ['north deck', [16, 3, -6.8]], ['south deck', [23.5, 3, 6.8]], ['bridge', [19.7, 3, 0]],
    ];
    const cutOff = places.filter(([, p]) => {
      const end = nav.path(map.def.spawns.hunters[0]!.pos, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1 || Math.abs(end[1] - p[1]) > 0.5;
    }).map(([name]) => name);
    expect(cutOff).toEqual([]);
  });

  const wide: PropDef = { id: 'pod', name: 'Pod', size: [1.25, 1.24, 1.21], parts: [] };
  it.each([
    ['the ring from the greenhouse to the cargo bay by the north', [-15.6, 0, -3.4] as Vec3, [16.4, 0, 0] as Vec3],
    ['up the north stairs, over the bridge to the south deck', [16.4, 0, 0] as Vec3, [16, 3, 6.8] as Vec3],
    ['from the south deck to the crew quarters', [16, 3, 6.8] as Vec3, [-13.9, 0, 10.4] as Vec3],
  ])('a person walks %s', async (_name, from, to) => {
    const h = await stationForTests();
    expect(stroll(h as never, from, to).arrived).toBe(true);
  });
  it('lets the largest thing climb both stairs', async () => {
    const h = await stationForTests();
    for (const z of [-6.9, 6.9]) expect(stroll(h as never, [16.4, 0, 0], [15.6, 3, z], wide).arrived).toBe(true);
  });

  it('has a floor under every room and nowhere to get stuck', async () => {
    const { map } = await stationForTests(), solid = solidOf(map);
    for (const r of station.rooms) for (const fx of [0.1, 0.5, 0.9]) for (const fz of [0.1, 0.5, 0.9]) {
      const x = r.min[0] + (r.max[0] - r.min[0]) * fx, z = r.min[2] + (r.max[2] - r.min[2]) * fz;
      const hit = firstHit(solid, [x, 1.2, z], [0, -1, 0]);
      expect(hit && hit.distance <= 1.201, `${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
    }
    const w = walk(map.def, solid, PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(5000);
    const roof = (p: Vec3) => p[1] > (p[0] > 12.8 ? 6 : 2.7);
    expect([...new Set(w.trapped.filter((p) => !roof(p)).map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
  }, 120_000);
});
