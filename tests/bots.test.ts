import { describe, expect, it } from 'vitest';
import { PERSON } from '../shared/constants.ts';
import { activeProps } from '../shared/maps/index.ts';
import { starterMap } from '../shared/maps/starter.ts';
import { createRng } from '../shared/rng.ts';
import type { LoadedMap, MapPiece, Vec3 } from '../shared/types.ts';
import { buildNav, createBot } from '../server/game/bots.ts';
import { createFakeWorld, createSim } from './bots.fake-world.ts';

const starter: LoadedMap = { def: starterMap({ id: 'test_room', name: 'Test', tagline: '', description: '' }) };

/** Two rooms joined by a doorway, a platform up a ramp, a block to jump on and a sealed room. */
function twoRooms(): LoadedMap {
  const box = (size: Vec3, pos: Vec3): MapPiece => ({ shape: 'box', size, pos, color: '#888888' });
  const def = starterMap({ id: 'two_rooms', name: 'Two Rooms', tagline: '', description: '' });
  return {
    def: {
      ...def,
      bounds: { min: [-20, -2, -12], max: [20, 8, 12] },
      pieces: [
        box([40, 1, 24], [0, -0.5, 0]),
        box([40, 4, 0.5], [0, 2, -12]), box([40, 4, 0.5], [0, 2, 12]),
        box([0.5, 4, 24], [-20, 2, 0]), box([0.5, 4, 24], [20, 2, 0]),
        // dividing wall with a 1.5 m doorway at z = 0
        box([0.5, 4, 11.25], [0, 2, -6.375]), box([0.5, 4, 11.25], [0, 2, 6.375]),
        // platform and its ramp
        box([6, 1.2, 6], [14, 0.6, 7]),
        { shape: 'wedge', size: [2, 1.2, 3], pos: [14, 0.6, 2.5], color: '#888888' },
        // a block that can only be jumped onto
        box([2, 0.8, 2], [-10, 0.4, -6]),
        // sealed room
        box([10, 4, 0.5], [13, 2, -11]), box([10, 4, 0.5], [13, 2, -3]),
        box([0.5, 4, 8], [8, 2, -7]), box([0.5, 4, 8], [18, 2, -7]),
      ],
      props: [
        { prop: 'crate', pos: [-15, 0, 6], yaw: 0 }, { prop: 'crate', pos: [-13.5, 0, 6.2], yaw: 0.3 },
        { prop: 'barrel', pos: [-6, 0, -9], yaw: 0 }, { prop: 'barrel', pos: [5, 0, 9], yaw: 0 },
        { prop: 'chair', pos: [4, 0, -4], yaw: 1 }, { prop: 'chair', pos: [15, 1.2, 8], yaw: 2 },
        { prop: 'mailbox', pos: [-18, 0, -10], yaw: 0 }, { prop: 'crate', pos: [6, 0, 3], yaw: 0 },
      ],
      spawns: {
        props: [{ pos: [-12, 0, 0], yaw: 0 }, { pos: [-8, 0, 3], yaw: 0 }, { pos: [-8, 0, -3], yaw: 0 }],
        hunters: [{ pos: [10, 0, 0], yaw: 0 }, { pos: [12, 0, -1], yaw: 0 }],
      },
    },
  };
}

describe('navigation', () => {
  const map = twoRooms();
  const world = createFakeWorld(map, activeProps(map.def, 1));
  const nav = buildNav(world, map);

  const walkable = (path: Vec3[]) => {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (d < 0.01) continue;
      const y = Math.max(a[1], b[1]) + 0.9;
      expect(world.raycast([a[0], y, a[2]], [(b[0] - a[0]) / d, 0, (b[2] - a[2]) / d], d), `leg ${i}`).toBeNull();
    }
  };

  it('goes through the doorway to reach the other room', () => {
    const path = nav.path([-12, 0, 5], [10, 0, -1])!;
    expect(path).not.toBeNull();
    walkable(path);
    expect(path.some((p) => Math.abs(p[0]) < 0.6 && Math.abs(p[2]) < 0.75)).toBe(true);
    const end = path[path.length - 1]!;
    expect(Math.hypot(end[0] - 10, end[2] + 1)).toBeLessThan(0.5);
    // Open floor is crossed in a few straight legs, not cell by cell.
    expect(path.length).toBeLessThan(12);
  });

  it('climbs the ramp to the platform', () => {
    const path = nav.path([10, 0, 0], [15.5, 1.2, 6])!;
    expect(path).not.toBeNull();
    expect(path[path.length - 1]![1]).toBeCloseTo(1.2, 1);
    expect(path.some((p) => p[1] > 0.2 && p[1] < 1 && Math.abs(p[0] - 14) < 1)).toBe(true);
  });

  it('knows the block needs a jump, and that the way down is a drop', () => {
    const up = nav.path([-12, 0, 0], [-10, 0.8, -6])!;
    expect(up).not.toBeNull();
    expect(up[up.length - 1]![1]).toBeCloseTo(0.8, 1);
    const down = nav.path([15.5, 1.2, 9], [10, 0, 9])!;
    expect(down).not.toBeNull();
    expect(down.length).toBeLessThan(8); // straight off the edge, not round by the ramp
  });

  it('says so when a place cannot be reached', () => {
    expect(nav.path([-12, 0, 0], [13, 0, -7])).toBeNull();
  });

  it('only offers random points a player can stand on and reach', () => {
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) {
      const p = nav.randomPoint(rng);
      expect(world.fits([p[0], p[1] + 0.05, p[2]], PERSON)).toBe(true);
      const inSealed = p[0] > 8 && p[0] < 18 && p[2] > -11 && p[2] < -3;
      expect(inSealed).toBe(false);
      expect(p[1]).toBeLessThan(2);
    }
  });
});

describe('prop bots', () => {
  it.each([1, 2, 3, 4, 5, 6])('disguise, hide and hold still (seed %i)', (seed) => {
    const sim = createSim(twoRooms(), [{ role: 'prop', seed }, { role: 'hunter', seed: 99 }]);
    sim.setPhase('hiding', 30);
    sim.run(30);
    const bot = sim.actors[0]!;
    expect(bot.prop).not.toBeNull();
    expect(bot.locked).toBe(true);
    expect(Math.hypot(...bot.move.vel)).toBeLessThan(0.01);
    expect(bot.walked).toBeGreaterThan(1);
    expect(sim.world.fits([bot.move.pos[0], bot.move.pos[1] + 0.05, bot.move.pos[2]], { radius: 0.12, height: 0.3 })).toBe(true);
    // The hunter was frozen and did nothing.
    expect(sim.actors[1]!.walked).toBe(0);
    expect(sim.actors[1]!.log).toEqual([]);
    // Once hidden it stays put while nobody bothers it.
    const at = [...bot.move.pos];
    sim.actors[1]!.hp = 0;
    sim.setPhase('hunting', 200);
    sim.run(20);
    expect(bot.move.pos).toEqual(at);
  });

  it('run for it when shot', () => {
    const sim = createSim(twoRooms(), [{ role: 'prop', seed: 11 }]);
    sim.setPhase('hiding', 30);
    sim.run(30);
    const bot = sim.actors[0]!;
    const at = [...bot.move.pos];
    sim.setPhase('hunting', 200);
    sim.run(2);
    bot.hp -= 20;
    sim.run(4);
    expect(bot.locked).toBe(false);
    expect(Math.hypot(bot.move.pos[0] - at[0]!, bot.move.pos[2] - at[2]!)).toBeGreaterThan(5);
    sim.run(40);
    expect(bot.locked).toBe(true); // and hides again
  });
});

describe('hunter bots', () => {
  it('chase and catch a prop that is running about', () => {
    const sim = createSim(starter, [
      { role: 'hunter', seed: 5 },
      { role: 'prop', prop: 'crate', script: (now) => [3 * Math.cos(now / 1500), 0, -2 + 3 * Math.sin(now / 1500)] },
    ]);
    sim.setPhase('hunting', 200);
    sim.run(40);
    const hunter = sim.actors[0]!;
    expect(hunter.hits.filter((h) => h === 'player').length).toBeGreaterThanOrEqual(3);
    expect(hunter.hits.filter((h) => h === 'prop').length).toBe(0);
  });

  it.each([21, 22, 23])('find a disguised player who stands where nothing should be (seed %i)', (seed) => {
    const sim = createSim(twoRooms(), [
      { role: 'hunter', seed },
      { role: 'prop', prop: 'barrel', script: () => [-16, 0, -2] },
    ]);
    sim.setPhase('hunting', 300);
    sim.run(180);
    const hunter = sim.actors[0]!;
    expect(sim.actors[1]!.hp).toBeLessThanOrEqual(0);
    expect(hunter.hits.filter((h) => h === 'prop').length).toBe(0);
    expect(hunter.walked).toBeGreaterThan(20);
  });

  it('leave honest furniture alone', () => {
    const sim = createSim(twoRooms(), [{ role: 'hunter', seed: 31 }]);
    sim.setPhase('hunting', 300);
    sim.run(120);
    const hunter = sim.actors[0]!;
    expect(hunter.log.filter((m) => m.t === 'shoot')).toEqual([]);
    expect(hunter.hp).toBe(100);
    expect(hunter.walked).toBeGreaterThan(150); // and keep patrolling without getting stuck
    expect(hunter.log.some((m) => m.t === 'megaphone')).toBe(true);
  });
});

describe('a whole round of bots', () => {
  it('plays out the same way for the same seeds', () => {
    const play = () => {
      const sim = createSim(twoRooms(), [
        { role: 'prop', seed: 1 }, { role: 'prop', seed: 2 }, { role: 'prop', seed: 3 },
        { role: 'hunter', seed: 4 }, { role: 'hunter', seed: 5 },
      ]);
      sim.setPhase('hiding', 30);
      sim.run(30);
      sim.setPhase('hunting', 120);
      sim.run(120);
      return sim;
    };
    const a = play(), b = play();
    expect(a.actors.map((p) => [p.move.pos, p.hp, p.prop])).toEqual(b.actors.map((p) => [p.move.pos, p.hp, p.prop]));
    for (const p of a.actors) {
      const { min, max } = a.map.def.bounds;
      p.move.pos.forEach((v, i) => expect(v >= min[i]! && v <= max[i]!).toBe(true));
    }
    expect(a.actors.filter((p) => p.role === 'prop').every((p) => p.prop !== null)).toBe(true);
  });

  it('stands still outside a round', () => {
    const bot = createBot(1);
    const sim = createSim(starter, [{ role: 'prop', seed: 1 }]);
    sim.phase = 'lobby';
    sim.run(1);
    expect(sim.actors[0]!.walked).toBe(0);
    expect(bot).toBeDefined();
  });
});
