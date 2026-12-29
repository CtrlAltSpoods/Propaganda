import { describe, expect, it } from 'vitest';
import { flicker, readFlames } from '../client/render/flames.ts';
import { PERSON } from '../shared/constants.ts';
import type { PropDef, Vec3 } from '../shared/types.ts';
import { CASTLE_ITEMS, castleLite, type Placed, planCastleProps } from '../tools/realistic/castle_props.ts';
import { planCastle } from '../tools/realistic/castle_shell.ts';
import { castleForTests } from './map-castle-build.ts';
import { solidOf, stroll } from './map-hotel-build.ts';
import { walk } from './map-print-works-walk.ts';

const castle = planCastle(), props = planCastleProps(castle);
const label = (p: Placed) => `${p.item} in ${p.room} at ${p.pos}`;

interface Foot { x: number; z: number; hx: number; hz: number; yaw: number; y0: number; y1: number }
const foot = (p: Placed): Foot => {
  const [w, h, d] = CASTLE_ITEMS[p.item].size;
  return { x: p.pos[0], z: p.pos[2], hx: w / 2, hz: d / 2, yaw: p.yaw, y0: p.pos[1], y1: p.pos[1] + h };
};
const area = (min: readonly number[], max: readonly number[]): Foot => ({ x: (min[0]! + max[0]!) / 2, z: (min[2]! + max[2]!) / 2, hx: (max[0]! - min[0]!) / 2, hz: (max[2]! - min[2]!) / 2, yaw: 0, y0: min[1]!, y1: max[1]! });
/** How far a box reaches from its middle in a direction. */
const reach = (f: Foot, nx: number, nz: number) => Math.abs(nx * Math.cos(f.yaw) - nz * Math.sin(f.yaw)) * f.hx + Math.abs(nx * Math.sin(f.yaw) + nz * Math.cos(f.yaw)) * f.hz;
function touch(a: Foot, b: Foot): boolean {
  if (a.y1 <= b.y0 + 0.01 || b.y1 <= a.y0 + 0.01) return false;
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((t) => {
    const nx = Math.cos(t), nz = -Math.sin(t);
    return Math.abs((b.x - a.x) * nx + (b.z - a.z) * nz) < reach(a, nx, nz) + reach(b, nx, nz);
  });
}

describe('castle plan', () => {
  it('has the great hall, armoury and dungeon, on three levels', () => {
    const kinds = castle.rooms.map((r) => r.id);
    for (const id of ['hall', 'armoury', 'dungeon', 'cell_1', 'crypt', 'kitchen', 'library', 'court', 'wall_walk']) expect(kinds, id).toContain(id);
    expect(new Set(castle.rooms.map((r) => r.min[1])).size).toBeGreaterThanOrEqual(3);
    // A probe is taken in every room, and the renderer has room for 32.
    expect(castle.rooms.length).toBeLessThanOrEqual(32);
  });

  it('makes every doorway wide and high enough', () => {
    for (const r of castle.rooms) for (const o of r.openings) if (o.kind === 'door') {
      expect(o.to - o.from, `${r.id} to ${o.leadsTo}`).toBeGreaterThanOrEqual(1.4 - 1e-6);
      expect(o.head - o.y, `${r.id} to ${o.leadsTo}`).toBeGreaterThanOrEqual(2.3 - 1e-6);
    }
  });

  it('has enough props and kinds, within the limit', () => {
    expect(props.length).toBeGreaterThanOrEqual(90);
    expect(props.length).toBeLessThanOrEqual(160);
    expect(new Set(props.map((p) => p.item)).size).toBeGreaterThanOrEqual(30);
    const optional = props.filter((p) => p.optional).length;
    expect(optional).toBeGreaterThan(props.length * 0.08);
    expect(optional).toBeLessThan(props.length * 0.35);
  });

  it('keeps every prop in its room, apart from the others, and clear of doors, stairs and starting places', () => {
    const wrong: string[] = [];
    props.forEach((p, i) => {
      const f = foot(p), r = castle.rooms.find((q) => q.id === p.room)!, e = 0.001;
      if (f.x - reach(f, 1, 0) < r.min[0] - e || f.x + reach(f, 1, 0) > r.max[0] + e || f.z - reach(f, 0, 1) < r.min[2] - e || f.z + reach(f, 0, 1) > r.max[2] + e) wrong.push(`${label(p)} leaves the room`);
      for (const q of props.slice(0, i)) if (touch(f, foot(q))) wrong.push(`${label(p)} touches ${label(q)}`);
      if (p.on === null) for (const b of r.blocked) if (touch(f, area(b.min, b.max))) wrong.push(`${label(p)} is in the way`);
      for (const o of r.openings) {
        if (o.kind !== 'door') continue;
        const flat = o.wall === 'n' || o.wall === 's', w = { n: r.min[2], s: r.max[2], w: r.min[0], e: r.max[0] }[o.wall];
        if (touch(f, flat ? area([o.from, o.y, w - 1.1], [o.to, o.head, w + 1.1]) : area([w - 1.1, o.y, o.from], [w + 1.1, o.head, o.to]))) wrong.push(`${label(p)} stands in a doorway`);
      }
      if (p.on && p.on !== 'fixture' && p.on.optional && !p.optional) wrong.push(`${label(p)} may lose its table`);
    });
    expect(wrong).toEqual([]);
  });

  it('gives phones a budget for its own models and leaves the building alone', () => {
    for (const item of Object.values(CASTLE_ITEMS)) expect(castleLite(item.name), item.name).toBeLessThanOrEqual(9000);
    expect(castleLite('hall_wall')).toBe(Infinity);
  });
});

describe('castle as the game reads it', () => {
  it('is accepted without a warning, in the realistic style', async () => {
    const { map, warnings } = await castleForTests();
    expect(warnings).toEqual([]);
    expect(map.def.look.style).toBe('realistic');
    expect(map.def.props).toHaveLength(props.length);
    expect(map.def.spawns.props).toHaveLength(16);
    expect(map.def.spawns.hunters).toHaveLength(8);
    const { min, max } = map.def.bounds;
    expect(max[0] - min[0]).toBeLessThan(65);
    expect(max[2] - min[2]).toBeLessThan(65);
  });

  it('starts everyone on a floor where a person fits, furniture and all', async () => {
    const { map, world } = await castleForTests();
    const read = [...map.def.spawns.props, ...map.def.spawns.hunters];
    [...castle.spawns.props, ...castle.spawns.hunters].forEach((s, i) => {
      expect(read[i]!.pos[1], s.room).toBeCloseTo(s.pos[1] - 0.05, 2);
      expect(world.fits(read[i]!.pos, PERSON), `${s.room} ${s.pos}`).toBe(true);
    });
  });

  it('lets bots reach every doorway and every starting place', async () => {
    const { map, nav } = await castleForTests();
    const from = map.def.spawns.hunters[0]!.pos;
    const places: [string, Vec3][] = [
      ...castle.doorways.map((d) => [`${d.a} to ${d.b}`, d.pos] as [string, Vec3]),
      ...map.def.spawns.props.map((s, i) => [`start in ${castle.spawns.props[i]!.room}`, s.pos] as [string, Vec3]),
    ];
    const cutOff = places.filter(([, p]) => {
      const end = nav.path(from, p)?.at(-1);
      return !end || Math.hypot(end[0] - p[0], end[2] - p[2]) > 1 || Math.abs(end[1] - p[1]) > 0.5;
    }).map(([name]) => name);
    expect(cutOff).toEqual([]);
  });
});

describe('castle on foot', () => {
  const start = (room: string): Vec3 => castle.spawns.props.find((s) => s.room === room)!.pos;
  const wide: PropDef = { id: 'chest', name: 'Chest', size: [1.2, 0.9, 0.8], parts: [] };
  it.each([
    ['court', 'hall'], ['hall', 'dungeon'], ['crypt', 'library'], ['bedchamber', 'cellar'], ['buttery', 'undercroft'], ['court', 'chart_room'], ['armoury', 'solar'],
  ])('a person, and a big prop, walk from the %s to the %s and back', async (a, b) => {
    const h = await castleForTests();
    for (const prop of [null, wide]) {
      expect(stroll(h, start(a), start(b), prop).arrived, 'there').toBe(true);
      expect(stroll(h, start(b), start(a), prop).arrived, 'back').toBe(true);
    }
  });

  it('has nowhere a person can get stuck', async () => {
    const { map } = await castleForTests();
    const w = walk(map.def, solidOf(map), PERSON, map.def.spawns.hunters[0]!.pos, 0.25);
    expect(w.walked.size).toBeGreaterThan(12_000);
    expect([...new Set(w.trapped.map((p) => p.map((v) => v.toFixed(1)).join(', ')))]).toEqual([]);
  }, 120_000);
});

describe('live fire', () => {
  it('reads the flames a map asks for and leaves out anything else', () => {
    expect(readFlames(undefined)).toEqual([]);
    expect(readFlames([{ pos: [1, 2, 3], size: 0.3 }, { pos: [1, 2], size: 1 }, { pos: [1, 2, NaN], size: 1 }, { pos: [0, 0, 0], size: -1 }, null, { pos: [0, 0, 0], size: 50 }]))
      .toEqual([{ pos: [1, 2, 3], size: 0.3 }, { pos: [0, 0, 0], size: 3 }]);
    expect(readFlames(castle.flames)).toHaveLength(castle.flames.length);
  });

  it('never goes out, never burns brighter than the lamp, and never flashes', () => {
    expect(flicker(0, 12, 3)).toBe(1);
    for (let phase = 0; phase < 5; phase++) {
      let last = flicker(0.3, 0, phase);
      for (let t = 1 / 60; t < 30; t += 1 / 60) {
        const now = flicker(0.3, t, phase);
        expect(now).toBeGreaterThanOrEqual(0.7 - 1e-9);
        expect(now).toBeLessThanOrEqual(1 + 1e-9);
        expect(Math.abs(now - last)).toBeLessThan(0.03);
        last = now;
      }
    }
  });
});
