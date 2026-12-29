import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import type { Vec3 } from '../shared/types.ts';
import { MARKET_ITEMS, type Placement, planProps, SIZES } from '../tools/realistic/market_props.ts';
import { planMarket, type Room } from '../tools/realistic/market_shell.ts';
import { marketForTests } from './map-nightmarket-build.ts';

const market = planMarket(), props = planProps(market);
const room = (id: string): Room => market.rooms.find((r) => r.id === id)!;
const label = (p: Placement) => `${p.item} in ${p.room} at ${p.pos.map((v) => v.toFixed(2))}`;
/** Points all over the foot of a thing. */
const foot = (p: Placement, shrink = 0): [number, number][] => {
  const [w, , d] = SIZES[p.item], c = Math.cos(p.yaw), s = Math.sin(p.yaw), out: [number, number][] = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const a = (i / 10 - 0.5) * (w - shrink), b = (j / 10 - 0.5) * (d - shrink);
    out.push([p.pos[0] + a * c + b * s, p.pos[2] - a * s + b * c]);
  }
  return out;
};
const covers = (p: Placement, x: number, z: number) => {
  const [w, , d] = SIZES[p.item], c = Math.cos(p.yaw), s = Math.sin(p.yaw), dx = x - p.pos[0], dz = z - p.pos[2];
  return Math.abs(dx * c - dz * s) < w / 2 - 0.005 && Math.abs(dx * s + dz * c) < d / 2 - 0.005;
};

describe('Night Market plan', () => {
  it('has the size, doorways, stairs and starting places every map needs', () => {
    const xs = market.rooms.flatMap((r) => [r.min[0], r.max[0]]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(45);
    expect(market.rooms.length).toBeLessThanOrEqual(32);
    expect(market.doorways.filter((d) => d.width < 1.4 || d.height < 2.3)).toEqual([]);
    for (const f of market.flights) expect((Math.atan2(f.rise, f.run) * 180) / Math.PI, f.name).toBeLessThanOrEqual(40);
    expect(market.spawns.props).toHaveLength(16);
    expect(market.spawns.hunters).toHaveLength(8);
    expect(new Set(market.spawns.props.map((s) => s.room)).size).toBeGreaterThanOrEqual(12);
  });

  it('has enough props, kinds, copies and sizes to hide among', () => {
    expect(props.length).toBeGreaterThanOrEqual(130);
    expect(props.length).toBeLessThanOrEqual(160);
    const count = new Map<string, number>();
    for (const p of props) count.set(p.item, (count.get(p.item) ?? 0) + 1);
    expect(count.size).toBeGreaterThanOrEqual(45);
    expect([...count.values()].filter((n) => n >= 3).length).toBeGreaterThanOrEqual(12);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThan(props.length * 0.08);
    expect(optional).toBeLessThan(props.length * 0.35);
    const volume = props.map((p) => SIZES[p.item].reduce((n, v) => n * v, 1));
    expect(volume.filter((v) => v < 0.05).length).toBeGreaterThanOrEqual(20);
    expect(volume.filter((v) => v >= 0.05 && v < 0.6).length).toBeGreaterThanOrEqual(30);
    expect(volume.filter((v) => v >= 0.6).length).toBeGreaterThanOrEqual(12);
    expect(new Set(Object.values(MARKET_ITEMS).map((i) => i.name)).size).toBe(Object.keys(MARKET_ITEMS).length);
  });

  it('keeps every prop inside its room, apart from the others and out of walls', () => {
    const problems: string[] = [];
    props.forEach((p, i) => {
      const r = room(p.room), y0 = p.pos[1] + 0.01, y1 = p.pos[1] + SIZES[p.item][1] - 0.01;
      if (foot(p).some(([x, z]) => x < r.min[0] || x > r.max[0] || z < r.min[2] || z > r.max[2]) || y1 > r.max[1]) problems.push(`${label(p)} leaves the room`);
      for (const s of market.solids) if (y0 < s.max[1] && y1 > s.min[1] && foot(p, 0.02).some(([x, z]) => x > s.min[0] && x < s.max[0] && z > s.min[2] && z < s.max[2])) problems.push(`${label(p)} is in ${s.min} to ${s.max}`);
      for (const q of props.slice(0, i)) {
        if (y0 >= q.pos[1] + SIZES[q.item][1] || y1 <= q.pos[1]) continue;
        if (foot(p).some((v) => covers(q, ...v)) || foot(q).some((v) => covers(p, ...v))) problems.push(`${label(p)} touches ${label(q)}`);
      }
    });
    expect(problems).toEqual([]);
  });

  it('stands everything on the floor, a board, or something that is always there', () => {
    const problems = props.filter((p) => {
      if (p.on) return p.on.optional || Math.abs(p.on.pos[1] + SIZES[p.on.item][1] - p.pos[1]) > 0.01;
      if (Math.abs(p.pos[1] - room(p.room).min[1]) < 0.001) return false;
      return !market.tops.some((t) => Math.abs(t.max[1] - p.pos[1]) < 0.001 && p.pos[0] > t.min[0] && p.pos[0] < t.max[0] && p.pos[2] > t.min[2] && p.pos[2] < t.max[2]);
    });
    expect(problems.map(label)).toEqual([]);
  });

  it('keeps starting places clear of props', () => {
    for (const s of [...market.spawns.props, ...market.spawns.hunters]) {
      for (const p of props) if (Math.abs(p.pos[1] - s.pos[1]) < 1.8) expect(foot(p).every(([x, z]) => Math.hypot(x - s.pos[0], z - s.pos[2]) > 0.4), `${s.room}: ${label(p)}`).toBe(true);
    }
  });
});

describe('Night Market as the game reads it', () => {
  it('is accepted as a packed realistic map in the rain', async () => {
    const { map, warnings } = await marketForTests();
    expect(warnings.filter((w) => !/16 brightest lamps/.test(w))).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.weather?.kind).toBe('rain');
    expect(map.def.props).toHaveLength(props.length);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(56);
    expect(max[2] - min[2]).toBeLessThan(42);
  });

  it('puts every starting place on its floor, where a person fits', async () => {
    const { map, world } = await marketForTests();
    const all = [...market.spawns.props, ...market.spawns.hunters];
    [...map.def.spawns.props, ...map.def.spawns.hunters].forEach((s, i) => {
      expect(s.pos[1], all[i]!.room).toBeCloseTo(room(all[i]!.room).min[1], 1);
      expect(world.fits(s.pos, PERSON), all[i]!.room).toBe(true);
    });
  });

  it('lets bots find a way from the street to every starting place and every prop on the ground', async () => {
    const { map, nav } = await marketForTests();
    const from = map.def.spawns.hunters[0]!.pos;
    const near = (p: Vec3, reach: number) => {
      const end = nav.path(from, p)?.at(-1);
      return !!end && Math.hypot(end[0] - p[0], end[2] - p[2]) <= reach && Math.abs(end[1] - p[1]) < 0.6;
    };
    expect(map.def.spawns.props.filter((s) => !near(s.pos, 1)).map((s) => s.pos)).toEqual([]);
    expect(props.filter((p) => p.pos[1] === room(p.room).min[1] && !near(p.pos, 2.2)).map(label)).toEqual([]);
  });
});
