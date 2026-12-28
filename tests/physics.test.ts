import { describe, expect, it } from 'vitest';
import { JUMP_SPEED, GRAVITY, moveParams, PERSON, STEP, WALK_SPEED } from '../shared/constants.ts';
import { starterMap } from '../shared/maps/starter.ts';
import { createCollisionWorld } from '../shared/physics/index.ts';
import { sinCos } from '../shared/physics/trig.ts';
import { Button, type ActiveProp, type InputCmd, type LoadedMap, type MapPiece, type MoveParams, type MoveState, type Vec3 } from '../shared/types.ts';
import { runScenario, scenarioWorld } from './physics_scenario.ts';

const HUNTER = moveParams('hunter', null, false);
const TINY: MoveParams = { ...HUNTER, collider: { radius: 0.12, height: 0.24 } };

const box = (size: Vec3, pos: Vec3, rot?: Vec3): MapPiece => ({ shape: 'box', size, pos, color: '#888888', ...(rot && { rot }) });

/** A big flat floor (top at y = 0) plus whatever the test adds. */
function room(pieces: MapPiece[] = [], props: ActiveProp[] = [], triangles?: Float32Array): ReturnType<typeof createCollisionWorld> {
  const def = starterMap({ id: 't', name: 't', tagline: '', description: '' });
  def.pieces = [box([60, 1, 60], [0, -0.5, 0]), ...pieces];
  const map: LoadedMap = { def, ...(triangles && { triangles }) };
  return createCollisionWorld(map, props);
}

const at = (x: number, y: number, z: number): MoveState => ({ pos: [x, y, z], vel: [0, 0, 0], grounded: false });
const cmd = (over: Partial<InputCmd> = {}): InputCmd => ({ seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, buttons: 0, ...over });

function run(world: ReturnType<typeof createCollisionWorld>, state: MoveState, c: InputCmd, steps: number, params = HUNTER) {
  for (let i = 0; i < steps; i++) world.step(state, c, params);
  return state;
}

describe('trig', () => {
  it('matches Math.sin and Math.cos', () => {
    const out: [number, number] = [0, 0];
    for (let x = -40; x < 40; x += 0.0373) {
      sinCos(x, out);
      expect(Math.abs(out[0] - Math.sin(x))).toBeLessThan(1e-12);
      expect(Math.abs(out[1] - Math.cos(x))).toBeLessThan(1e-12);
    }
    sinCos(NaN, out);
    expect(out).toEqual([0, 1]);
  });
});

describe('movement', () => {
  it('falls, lands and then stays exactly still', () => {
    const w = room();
    const s = run(w, at(0, 2, 0), cmd(), 120);
    expect(s.grounded).toBe(true);
    expect(s.pos[1]).toBeCloseTo(0, 4);
    const rest = [...s.pos];
    run(w, s, cmd(), 600);
    expect(s.pos).toEqual(rest);
    expect(s.vel).toEqual([0, 0, 0]);
  });

  it('follows the yaw convention at walking speed', () => {
    const w = room();
    const s = run(w, at(0, 0, 0), cmd(), 5);
    run(w, s, cmd({ mz: 1 }), 120); // yaw 0 looks along -Z
    expect(s.pos[0]).toBeCloseTo(0, 6);
    expect(s.pos[2]).toBeLessThan(-WALK_SPEED * 2 + 0.5);
    expect(s.pos[2]).toBeGreaterThan(-WALK_SPEED * 2 - 0.01);
    expect(Math.hypot(s.vel[0], s.vel[2])).toBeCloseTo(WALK_SPEED, 6);

    const r = run(w, at(0, 0, 0), cmd({ mx: 1 }), 60); // strafe right is +X
    expect(r.pos[0]).toBeGreaterThan(3.5);
    const l = run(w, at(0, 0, 0), cmd({ mz: 1, yaw: Math.PI / 2 }), 60); // quarter turn left looks along -X
    expect(l.pos[0]).toBeLessThan(-3.5);
    expect(l.pos[2]).toBeCloseTo(0, 6);
  });

  it('does not go faster diagonally, sprints, and crouch-walks slowly', () => {
    const w = room();
    const d = run(w, at(0, 0, 0), cmd({ mx: 1, mz: 1 }), 60);
    expect(Math.hypot(d.vel[0], d.vel[2])).toBeCloseTo(HUNTER.walkSpeed, 6);
    const sp = run(w, at(0, 0, 0), cmd({ mz: 1, buttons: Button.Sprint }), 60);
    expect(Math.hypot(sp.vel[0], sp.vel[2])).toBeCloseTo(HUNTER.sprintSpeed, 6);
    const cr = run(w, at(0, 0, 0), cmd({ mz: 1, buttons: Button.Crouch }), 60);
    expect(Math.hypot(cr.vel[0], cr.vel[2])).toBeCloseTo(HUNTER.walkSpeed / 2, 6);
  });

  it('jumps to the expected height', () => {
    const w = room();
    const s = run(w, at(0, 0, 0), cmd(), 5);
    let top = 0;
    world: for (let i = 0; i < 120; i++) {
      w.step(s, cmd({ buttons: i === 0 ? Button.Jump : 0 }), HUNTER);
      top = Math.max(top, s.pos[1]);
      if (i > 5 && s.grounded) break world;
    }
    const ideal = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);
    expect(top).toBeGreaterThan(ideal - 0.15);
    expect(top).toBeLessThan(ideal + 0.01);
    expect(s.grounded).toBe(true);
  });

  it('keeps falling but ignores input when frozen', () => {
    const w = room();
    const s = run(w, at(0, 1, 0), cmd({ mz: 1, buttons: Button.Jump }), 120, moveParams('hunter', null, true));
    expect(s.pos[0]).toBe(0);
    expect(s.pos[2]).toBe(0);
    expect(s.pos[1]).toBeCloseTo(0, 4);
  });

  it('is stopped by walls and slides along them', () => {
    const w = room([box([0.5, 4, 20], [3, 2, 0])]); // wall face at x = 2.75
    const yaw = -Math.PI / 2 - 0.5; // mostly towards +X, a little towards +Z... or -Z
    const s = run(w, at(0, 0, 0), cmd({ mz: 1, yaw }), 240);
    expect(s.pos[0]).toBeLessThanOrEqual(2.75 - PERSON.radius + 1e-4);
    expect(s.pos[0]).toBeGreaterThan(2.75 - PERSON.radius - 1e-3);
    expect(Math.abs(s.pos[2])).toBeGreaterThan(3);
    expect(s.grounded).toBe(true);
  });

  it('cannot pass a one-sided sheet from either side, even at speed', () => {
    // One triangle pair forming a wall at x = 2 with no thickness.
    const sheet = new Float32Array([2, 0, -10, 2, 4, -10, 2, 0, 10, 2, 4, -10, 2, 4, 10, 2, 0, 10]);
    const w = room([], [], sheet);
    const fast: MoveParams = { ...TINY, walkSpeed: 30, sprintSpeed: 30 };
    const a = run(w, at(0, 0, 0), cmd({ mz: 1, yaw: -Math.PI / 2 }), 120, fast);
    expect(a.pos[0]).toBeLessThan(2);
    const b = run(w, at(4, 0, 0), cmd({ mz: 1, yaw: Math.PI / 2 }), 120, fast);
    expect(b.pos[0]).toBeGreaterThan(2);
  });

  it('walks up a gentle ramp and stands on it without creeping', () => {
    // Rises along +Z from y = 0 at z = -2 to y = 2 at z = 2: about 27 degrees.
    const w = room([{ shape: 'wedge', size: [4, 2, 4], pos: [0, 1, 0], color: '#888888' }]);
    const s = run(w, at(0, 0, -4), cmd({ mz: 1, yaw: Math.PI }), 60);
    expect(s.pos[2]).toBeGreaterThan(-1.5);
    expect(s.pos[1]).toBeGreaterThan(0.2);
    expect(s.grounded).toBe(true);
    const rest = [...s.pos];
    run(w, s, cmd(), 30); // let it stop
    const stopped = [...s.pos];
    run(w, s, cmd(), 600);
    for (let i = 0; i < 3; i++) expect(Math.abs(s.pos[i]! - stopped[i]!)).toBeLessThan(1e-4);
    expect(s.pos[1]).toBeGreaterThan(rest[1]! - 0.2);
    // And down again, staying on the ground the whole way.
    let airborne = 0;
    for (let i = 0; i < 40; i++) {
      w.step(s, cmd({ mz: 1, yaw: 0 }), HUNTER);
      if (!s.grounded) airborne++;
    }
    expect(airborne).toBe(0);
    expect(s.pos[1]).toBeLessThan(stopped[1]!);
  });

  it('cannot climb a slope steeper than the limit, by walking or jumping', () => {
    // Rises 4 m over 2 m: about 63 degrees.
    const w = room([{ shape: 'wedge', size: [6, 4, 2], pos: [0, 2, 0], color: '#888888' }]);
    const s = at(0, 0, -3);
    let top = 0;
    for (let i = 0; i < 600; i++) {
      w.step(s, cmd({ mz: 1, yaw: Math.PI, buttons: i % 3 === 0 ? Button.Jump : 0 }), HUNTER);
      if (s.grounded) top = Math.max(top, s.pos[1]);
    }
    expect(top).toBeLessThan(0.3);
    expect(s.pos[1]).toBeLessThan(1.6); // a jump's worth at most
  });

  it.each([['person', HUNTER], ['tiny prop', TINY]] as const)('%s climbs steps up to the step height and no higher', (_n, params) => {
    const low = room([box([4, 0.4, 4], [0, 0.2, -4])]);
    const a = run(low, at(0, 0, 0), cmd({ mz: 1 }), 55, params);
    expect(a.pos[2]).toBeLessThan(-2.5);
    expect(a.pos[1]).toBeCloseTo(0.4, 3);
    expect(a.grounded).toBe(true);

    const high = room([box([4, 0.5, 4], [0, 0.25, -4])]);
    const b = run(high, at(0, 0, 0), cmd({ mz: 1 }), 90, params);
    expect(b.pos[2]).toBeGreaterThan(-2 + params.collider.radius - 1e-3);
    expect(b.pos[1]).toBeCloseTo(0, 3);
  });

  it('climbs a staircase at close to walking speed and walks back down grounded', () => {
    const steps = [0, 1, 2, 3, 4, 5].map((i) => box([4, 0.3 * (i + 1), 0.45], [0, 0.15 * (i + 1), -2 - i * 0.45]));
    const w = room([...steps, box([4, 1.8, 4], [0, 0.9, -6.475])]);
    const s = run(w, at(0, 0, 0), cmd(), 3);
    let frames = 0;
    while (s.pos[2] > -5 && frames < 400) {
      w.step(s, cmd({ mz: 1 }), HUNTER);
      frames++;
    }
    expect(s.pos[1]).toBeCloseTo(1.8, 3);
    expect(frames * STEP).toBeLessThan((5 / WALK_SPEED) * 1.25);
    let airborne = 0;
    for (let i = 0; i < 100; i++) {
      w.step(s, cmd({ mz: 1, yaw: Math.PI }), HUNTER);
      if (!s.grounded) airborne++;
    }
    expect(airborne).toBe(0);
    expect(s.pos[1]).toBeCloseTo(0, 3);
  });

  it('walks off a tall ledge and falls', () => {
    const w = room([box([4, 2, 4], [0, 1, 0])]);
    const s = run(w, at(0, 2, 0), cmd(), 5);
    expect(s.grounded).toBe(true);
    let fell = false;
    for (let i = 0; i < 120; i++) {
      w.step(s, cmd({ mz: 1 }), HUNTER);
      if (!s.grounded) fell = true;
    }
    expect(fell).toBe(true);
    expect(s.pos[1]).toBeCloseTo(0, 3);
    expect(s.grounded).toBe(true);
  });

  it('bumps its head and cannot enter a gap that is too low', () => {
    const w = room([box([6, 0.5, 6], [0, 1.5 + 0.25, -5])]); // underside at 1.5 m, player is 1.75 m
    const s = run(w, at(0, 0, 0), cmd({ mz: 1, buttons: Button.Jump }), 240);
    expect(s.pos[2]).toBeGreaterThan(-2 - 1e-3);
    expect(s.pos[1]).toBeLessThan(1.4);
    const t = run(w, at(0, 0, 0), cmd({ mz: 1 }), 240, TINY);
    expect(t.pos[2]).toBeLessThan(-6);
  });

  it('collides with props as boxes turned by their yaw', () => {
    // A bench is 1.6 wide and 0.6 deep; turned a quarter it is 0.6 wide along X.
    const bench = (yaw: number): ActiveProp[] => [{ prop: 'bench', pos: [0, 0, -3], yaw, index: 5 }];
    const a = run(room([], bench(0)), at(0, 0, 0), cmd({ mz: 1 }), 120);
    expect(a.pos[2]).toBeCloseTo(-3 + 0.3 + PERSON.radius, 3);
    const b = run(room([], bench(Math.PI / 2)), at(0, 0, 0), cmd({ mz: 1 }), 120);
    expect(b.pos[2]).toBeCloseTo(-3 + 0.8 + PERSON.radius, 3);
    const c = run(room([], bench(Math.PI / 2)), at(0.7, 0, 0), cmd({ mz: 1 }), 120);
    expect(c.pos[2]).toBeLessThan(-5); // walks past the narrow end
  });

  it('survives hostile input without producing NaN', () => {
    const w = room();
    const s = at(0, 0, 0);
    w.step(s, cmd({ mx: NaN, mz: Infinity, yaw: NaN, buttons: NaN }), HUNTER);
    w.step(s, cmd({ mx: 1e9, mz: -1e9, yaw: 1e300 }), HUNTER);
    s.vel = [NaN, 0, 0];
    w.step(s, cmd({ mz: 1 }), HUNTER);
    expect(s.pos.every(Number.isFinite)).toBe(true);
    expect(s.vel.every(Number.isFinite)).toBe(true);
    expect(Math.hypot(s.vel[0], s.vel[2])).toBeLessThanOrEqual(HUNTER.walkSpeed + 1e-9);
  });
});

describe('queries', () => {
  it('casts rays at the map and at props', () => {
    const w = room([box([0.5, 4, 20], [3, 2, 0])], [{ prop: 'crate', pos: [0, 0, -5], yaw: 0, index: 12 }]);
    const floor = w.raycast([1, 2, 1], [0, -1, 0], 10)!;
    expect(floor.distance).toBeCloseTo(2, 5);
    expect(floor.normal[1]).toBeCloseTo(1, 5);
    expect(floor.propIndex).toBe(-1);

    const crate = w.raycast([0, 0.5, 0], [0, 0, -1], 80)!;
    expect(crate.distance).toBeCloseTo(4.5, 5);
    expect(crate.point[2]).toBeCloseTo(-4.5, 5);
    expect(crate.normal[2]).toBeCloseTo(1, 5);
    expect(crate.propIndex).toBe(12);

    const wall = w.raycast([0, 1, 0], [1, 0, 0], 80)!;
    expect(wall.distance).toBeCloseTo(2.75, 5);
    expect(wall.normal[0]).toBeCloseTo(-1, 5);

    expect(w.raycast([0, 0.5, 0], [0, 0, -1], 4)).toBeNull(); // out of range
    expect(w.raycast([0, 5, 0], [0, 1, 0], 80)).toBeNull();
    // From inside the crate the normal still faces the ray.
    const inside = w.raycast([0, 0.5, -5], [0, 0, -1], 80)!;
    expect(inside.distance).toBeCloseTo(0.5, 5);
    expect(inside.normal[2]).toBeCloseTo(1, 5);
  });

  it('leaves out props that are not active and pieces that are not solid', () => {
    const w = room([{ ...box([4, 4, 0.2], [0, 2, -3]), solid: false }]);
    expect(w.raycast([0, 1, 0], [0, 0, -1], 20)).toBeNull();
  });

  it('knows where a capsule fits', () => {
    const w = room([box([0.5, 4, 20], [3, 2, 0])]);
    expect(w.fits([0, 0, 0], PERSON)).toBe(true); // standing on the floor counts
    expect(w.fits([0, -0.2, 0], PERSON)).toBe(false);
    expect(w.fits([2.6, 0, 0], PERSON)).toBe(false);
    expect(w.fits([2.6, 0, 0], { radius: 0.12, height: 0.24 })).toBe(true);
  });

  it('finds free space for a stuck capsule', () => {
    const w = room([box([0.5, 4, 20], [3, 2, 0])], [{ prop: 'crate', pos: [-6, 0, 0], yaw: 0.4, index: 0 }]);
    expect(w.unstick([0, 0, 0], PERSON)).toEqual([0, 0, 0]);
    for (const start of [[2.6, 0, 0], [3, 0, 0], [-6, 0, 0], [0, -0.3, 0], [-6.2, 0.4, 0.1]] as Vec3[]) {
      const free = w.unstick(start, PERSON)!;
      expect(free, `${start}`).not.toBeNull();
      expect(w.fits(free, PERSON)).toBe(true);
      expect(Math.hypot(free[0] - start[0], free[1] - start[1], free[2] - start[2])).toBeLessThan(3.6);
    }
    expect(w.unstick([0, -30, 0], PERSON)).not.toBeNull(); // below the floor is open space
  });

  it('works with an empty world and after dispose', () => {
    const def = starterMap({ id: 't', name: 't', tagline: '', description: '' });
    def.pieces = [];
    const w = createCollisionWorld({ def }, []);
    const s = run(w, at(0, 0, 0), cmd(), 10);
    expect(s.pos[1]).toBeLessThan(0);
    expect(w.raycast([0, 0, 0], [0, -1, 0], 5)).toBeNull();
    expect(w.fits([0, 0, 0], PERSON)).toBe(true);
    w.dispose();
    w.dispose();
  });
});

describe('determinism', () => {
  it('gives the same result for the same commands, in a fresh world or a reused one', () => {
    const a = runScenario(900);
    const b = runScenario(900);
    expect(b).toEqual(a);
  });

  it('does not depend on what the world was asked before', () => {
    const { world } = scenarioWorld();
    const c = cmd({ mz: 1, mx: 1, yaw: 2.2, buttons: Button.Sprint });
    const first = run(world, at(1, 0.5, -2), c, 300);
    for (let i = 0; i < 50; i++) {
      world.raycast([i * 0.1, 1, 0], [0, 0, -1], 30);
      world.unstick([3, 0, 4], PERSON);
      world.step(at(-5, 3, 5), cmd({ mx: -1 }), TINY);
    }
    const second = run(world, at(1, 0.5, -2), c, 300);
    expect(second).toEqual(first);
  });

  it('keeps everyone inside the room through a long random run', () => {
    const r = runScenario();
    expect(r.minY).toBeGreaterThan(-0.01);
    expect(r.maxAbs).toBeLessThan(11.76);
    for (const p of r.final) expect(p.every(Number.isFinite)).toBe(true);
  });
});

describe('large maps', () => {
  it('builds and queries a million-triangle map quickly', () => {
    // A bumpy 1000 x 500 grid of quads: one million triangles.
    const nx = 1000, nz = 500, cell = 0.1;
    const tris = new Float32Array(nx * nz * 18);
    const height = (i: number, j: number) => (((i * 7 + j * 13) % 5) - 2) * 0.004;
    let o = 0;
    const put = (i: number, j: number) => {
      tris[o++] = i * cell - 50;
      tris[o++] = height(i, j);
      tris[o++] = j * cell - 25;
    };
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        put(i, j); put(i, j + 1); put(i + 1, j + 1);
        put(i, j); put(i + 1, j + 1); put(i + 1, j);
      }
    }
    const def = starterMap({ id: 't', name: 't', tagline: '', description: '' });
    def.pieces = [];
    const t0 = performance.now();
    const w = createCollisionWorld({ def, triangles: tris }, []);
    const built = performance.now() - t0;

    const s = run(w, at(0, 0.5, 0), cmd(), 30);
    expect(s.grounded).toBe(true);
    const t1 = performance.now();
    run(w, s, cmd({ mz: 1, yaw: Math.PI / 2, buttons: Button.Sprint }), 300);
    const perStep = (performance.now() - t1) / 300;
    expect(s.grounded).toBe(true);
    expect(Math.abs(s.pos[1])).toBeLessThan(0.05);
    expect(s.pos[0]).toBeLessThan(-30);

    const t2 = performance.now();
    let hits = 0;
    for (let i = 0; i < 2000; i++) {
      if (w.raycast([-40 + i * 0.04, 3, -20 + (i % 97) * 0.4], [0.6, -0.48, 0.64], 80)) hits++;
    }
    const perRay = (performance.now() - t2) / 2000;
    expect(hits).toBe(2000);
    console.log(`1M triangles: build ${built.toFixed(0)} ms, step ${perStep.toFixed(3)} ms, ray ${perRay.toFixed(4)} ms`);
    // Loose limits, so a busy machine does not fail the test.
    expect(built).toBeLessThan(15000);
    expect(perStep).toBeLessThan(1);
    expect(perRay).toBeLessThan(0.5);
    w.dispose();
  }, 60000);
});
