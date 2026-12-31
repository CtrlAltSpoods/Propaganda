import { describe, expect, it } from 'vitest';
import { SCORE_SURVIVE, moveParams } from '../shared/constants.ts';
import { starterMap } from '../shared/maps/starter.ts';
import { createCollisionWorld, type CollisionWorld } from '../shared/physics/index.ts';
import { getProp } from '../shared/props/catalog.ts';
import { createRng } from '../shared/rng.ts';
import { Button, type ActiveProp, type LoadedMap, type MoveState, type PropDef, type Vec3 } from '../shared/types.ts';
import { GUARD_GRACE_MS, GUARD_RADIUS, GUARD_REPEAT_MS, SCORE_LAST } from '../shared/modes/hide_and_hunt.ts';
import { HideAndHunt, ghostId, nearestProp, winScore, type Hider } from '../server/game/hide-and-hunt.ts';

const crate: PropDef = { id: 'crate', name: 'Crate', size: [1, 1, 1], parts: [] };
const lamp: PropDef = { id: 'lamp', name: 'Lamp', size: [0.4, 1.6, 0.4], parts: [] };

const hider = (owner: string, x: number, prop = crate, bot = false): Hider => ({ owner, bot, prop, pos: [x, 0, 0], yaw: 0.5, pitch: -0.2 });

function started(names = ['ann', 'bob', 'cat'], seed = 3) {
  const mode = new HideAndHunt(createRng(seed));
  mode.begin(names.map((n, i) => hider(n, i * 10)), 1000, 60_000);
  return mode;
}

describe('everyone hides, everyone hunts: the rules', () => {
  it('leaves a statue for each hider, under a name that is not theirs', () => {
    const mode = started();
    expect(mode.standing.map((s) => s.owner).sort()).toEqual(['ann', 'bob', 'cat']);
    for (const s of mode.standing) {
      expect(s.id).toMatch(/^g_[A-Za-z0-9_-]{16}$/);
      expect(s.snap).toMatchObject({ id: s.id, prop: 'crate', role: 'prop', moving: false, grounded: true });
      expect(JSON.stringify(s.snap)).not.toContain(s.owner);
    }
    expect(new Set(mode.standing.map((s) => s.id)).size).toBe(3);
    expect(ghostId(createRng(1))).toMatch(/^g_[A-Za-z0-9_-]{16}$/);
  });

  it('does not always list the statues in the order of the players', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) orders.add(started(['ann', 'bob', 'cat'], seed).standing.map((s) => s.owner).join());
    expect(orders.size).toBeGreaterThan(1);
  });

  it('finds a statue with one stamp, and never the shooter\'s own', () => {
    const mode = started();
    const anns = mode.statueOf('ann')!;
    expect(mode.strike(anns.id, 'ann', 2000)).toEqual({ hit: 'own' });
    expect(mode.standing).toHaveLength(3);
    expect(mode.strike(anns.id, 'bob', 31_000)).toEqual({ hit: 'found', statue: anns });
    expect(mode.statueOf('ann')).toBeNull();
    expect(mode.strike(anns.id, 'cat', 32_000)).toBeNull();
    expect(mode.gone).toEqual([{ owner: 'ann', by: 'bob', stood: 0.5 }]);
    expect(mode.stood('ann')).toBe(0.5);
    expect(mode.stood('bob')).toBe(1);
    expect(mode.stood('nobody')).toBe(0);
  });

  it('offers every statue as a target, the shooter\'s own included', () => {
    const mode = started();
    expect(mode.targets().map((t) => t.id).sort()).toEqual(mode.standing.map((s) => s.id).sort());
    expect(mode.targets()[0]!.pose.prop).toBe(crate);
  });

  it('goes on while two stand and someone can look', () => {
    const mode = started();
    expect(mode.verdict(false, 3)).toBeNull();
    mode.strike(mode.statueOf('ann')!.id, 'bob', 5000);
    // Ann was found, but still hunts.
    expect(mode.verdict(false, 3)).toBeNull();
  });

  it('ends with the last statue standing', () => {
    const mode = started();
    mode.strike(mode.statueOf('ann')!.id, 'bob', 5000);
    mode.strike(mode.statueOf('bob')!.id, 'ann', 6000);
    const v = mode.verdict(false, 3)!;
    expect(v).toEqual({ reason: 'last', winners: ['cat'] });
    expect(winScore(v)).toBe(SCORE_SURVIVE + SCORE_LAST);
  });

  it('shares the win when the time runs out, or when nobody is left to look', () => {
    const mode = started();
    mode.strike(mode.statueOf('ann')!.id, 'bob', 5000);
    const time = mode.verdict(true, 3)!;
    expect(time.reason).toBe('time');
    expect([...time.winners].sort()).toEqual(['bob', 'cat']);
    expect(winScore(time)).toBe(SCORE_SURVIVE);
    expect(mode.verdict(false, 0)!.reason).toBe('huntersOut');
  });

  it('takes a leaver\'s statue away, and the one left wins', () => {
    const mode = started();
    expect(mode.withdraw('ann', 4000)!.owner).toBe('ann');
    expect(mode.withdraw('ann', 4000)).toBeNull();
    expect(mode.gone[0]).toMatchObject({ owner: 'ann', by: null });
    expect(mode.verdict(false, 2)).toBeNull();
    mode.withdraw('bob', 5000);
    expect(mode.verdict(false, 1)).toEqual({ reason: 'last', winners: ['cat'] });
  });

  it('has no winner when the last statues leave together, or when only one ever hid', () => {
    const mode = started(['ann', 'bob']);
    mode.withdraw('ann', 4000);
    mode.withdraw('bob', 4000);
    expect(mode.verdict(false, 0)).toEqual({ reason: 'left', winners: [] });
    expect(started(['ann']).verdict(false, 1)).toEqual({ reason: 'left', winners: [] });
    expect(started([]).verdict(false, 0)).toEqual({ reason: 'left', winners: [] });
  });

  it('makes a statue taunt when its owner hangs about it', () => {
    const mode = started();
    const at = mode.statueOf('ann')!.pos;
    const near: Vec3 = [at[0] + GUARD_RADIUS - 1, 0, at[2]], far: Vec3 = [at[0] + GUARD_RADIUS + 1, 0, at[2]];
    let taunts = 0;
    // Walking past is forgiven.
    for (let t = 0; t < GUARD_GRACE_MS - 100; t += 100) if (mode.guard('ann', near, 100)) taunts++;
    expect(taunts).toBe(0);
    for (let t = 0; t < GUARD_GRACE_MS; t += 100) if (mode.guard('ann', far, 100)) taunts++;
    expect(taunts).toBe(0);
    // Staying is not, and it goes on for as long as they stay.
    for (let t = 0; t < GUARD_GRACE_MS + GUARD_REPEAT_MS * 2; t += 100) if (mode.guard('ann', near, 100)) taunts++;
    expect(taunts).toBe(3);
    // Another floor is not near, and a found statue has nothing to guard.
    expect(mode.guard('bob', [10, GUARD_RADIUS + 2, 0], 60_000)).toBe(false);
    mode.strike(mode.statueOf('ann')!.id, 'bob', 5000);
    expect(mode.guard('ann', near, 60_000)).toBe(false);
  });

  it('gives a player without a disguise the kind of object that stands nearest', () => {
    const active: ActiveProp[] = [
      { prop: 'crate', pos: [0, 0, 0], yaw: 0, index: 0 },
      { prop: 'ghost', pos: [5, 0, 0], yaw: 0, index: 1 },
      { prop: 'lamp', pos: [6, 0, 0], yaw: 0, index: 2 },
    ];
    const def = (id: string) => ({ crate, lamp })[id] ?? null;
    expect(nearestProp([1, 0, 0], active, def)).toBe(crate);
    // An object the map has no shape for is passed over.
    expect(nearestProp([5, 0, 0], active, def)).toBe(lamp);
    expect(nearestProp([0, 0, 0], [], def)).toBeNull();
  });
});

// ------------------------------------------------------------------ solids

describe('disguises left standing are solid', () => {
  const HUNTER = moveParams('hunter', null, false);
  const flat = (): LoadedMap => {
    const def = starterMap({ id: 't', name: 't', tagline: '', description: '' });
    def.pieces = [{ shape: 'box', size: [60, 1, 60], pos: [0, -0.5, 0], color: '#888888' }];
    def.props = [{ prop: 'crate', pos: [0, 0, -4], yaw: 0.5 }];
    return { def };
  };
  const walk = (world: CollisionWorld, steps: number, jump = false) => {
    const state: MoveState = { pos: [0.2, 0, 0], vel: [0, 0, 0], grounded: false };
    for (let i = 0; i < steps; i++) world.step(state, { seq: i, mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: jump && i > 150 && i < 156 ? Button.Jump : 0 }, HUNTER);
    return state;
  };

  it('stops a player as the real object would, and lets rays through', () => {
    const map = flat();
    const size = getProp(map, 'crate')!.size;
    const real = createCollisionWorld(map, [{ ...map.def.props[0]!, index: 0 }]);
    const ghost = createCollisionWorld(map, []);
    ghost.setSolids!([{ size, pos: [0, 0, -4], yaw: 0.5 }]);
    // Sliding round it differs by a hair, as its faces are met after the map's and not among them.
    for (const steps of [30, 60, 90, 200, 400]) {
      const a = walk(ghost, steps, true), b = walk(real, steps, true);
      expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2])).toBeLessThan(0.1);
      expect(a.grounded).toBe(b.grounded);
    }
    // The page and the server get the same answer to the last bit.
    const twin = createCollisionWorld(map, []);
    twin.setSolids!([{ size, pos: [0, 0, -4], yaw: 0.5 }]);
    expect(walk(twin, 200, true)).toEqual(walk(ghost, 200, true));
    // Jumping gets over it, as over the real one.
    expect(walk(ghost, 400, true).pos[2]).toBeLessThan(-10);
    // It is in the way, though at this angle a walker slides round it in the end.
    expect(walk(ghost, 70).pos[2]).toBeGreaterThan(-4);
    expect(ghost.fits([0, 0, -4], HUNTER.collider)).toBe(false);
    expect(real.raycast([0, 0.5, 0], [0, 0, -1], 20)?.propIndex).toBe(0);
    expect(ghost.raycast([0, 0.5, 0], [0, 0, -1], 20)).toBeNull();
  });

  it('lets them through again once it is taken away', () => {
    const world = createCollisionWorld(flat(), []);
    world.setSolids!([{ size: [1, 1, 1], pos: [0, 0, -4], yaw: 0 }]);
    expect(walk(world, 400).pos[2]).toBeGreaterThan(-4);
    world.setSolids!([]);
    expect(walk(world, 400).pos[2]).toBeLessThan(-10);
    expect(world.fits([0, 0, -4], HUNTER.collider)).toBe(true);
  });
});
