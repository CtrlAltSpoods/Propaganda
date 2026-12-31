import { describe, expect, it } from 'vitest';
import { namesSpeaker, showsName, type Viewer } from '../client/game/names.ts';
import { pickTarget, type Standing } from '../client/game/target.ts';
import { applyLook, aimOrigin, orbitCamera, ORBIT_PITCH } from '../client/game/camera.ts';
import { DEFAULT_CLIENT_SETTINGS, sanitiseSettings } from '../client/game/settings.ts';
import { ServerClock, StreamClock } from '../client/net/clock.ts';
import { InterpBuffer, lerpAngle } from '../client/net/interp.ts';
import { Predictor, type MoveInput } from '../client/net/predict.ts';
import { PERSON, STEP, moveParams } from '../shared/constants.ts';
import { forward } from '../shared/geometry.ts';
import type { PlayerSnap } from '../shared/protocol.ts';
import type { CollisionWorld } from '../shared/physics/contract.ts';
import type { InputCmd, LoadedMap, MoveParams, MoveState, RayHit, Role, Vec3 } from '../shared/types.ts';

/** Flat floor at y = 0, with an optional wall the camera ray can hit. Deterministic. */
function fakeWorld(wallDistance?: number): CollisionWorld {
  return {
    step(state: MoveState, cmd: InputCmd, params: MoveParams) {
      const speed = params.frozen ? 0 : params.walkSpeed;
      const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
      state.vel[0] = (-s * cmd.mz + c * cmd.mx) * speed;
      state.vel[2] = (-c * cmd.mz - s * cmd.mx) * speed;
      if (state.grounded && cmd.buttons & 1) {
        state.vel[1] = params.jumpSpeed;
        state.grounded = false;
      }
      if (!state.grounded) state.vel[1] -= 22 * STEP;
      for (let i = 0; i < 3; i++) state.pos[i]! += state.vel[i]! * STEP;
      if (state.pos[1] <= 0) {
        state.pos[1] = 0;
        state.vel[1] = 0;
        state.grounded = true;
      }
    },
    raycast(origin: Vec3, dir: Vec3, max: number): RayHit | null {
      if (wallDistance === undefined || wallDistance > max) return null;
      const point: Vec3 = [origin[0] + dir[0] * wallDistance, origin[1] + dir[1] * wallDistance, origin[2] + dir[2] * wallDistance];
      return { distance: wallDistance, point, normal: [0, 1, 0], propIndex: -1 };
    },
    fits: () => true,
    unstick: (pos) => pos,
    dispose() {},
  };
}

const params = moveParams('hunter', null, false);
const start = (): MoveState => ({ pos: [0, 0, 0], vel: [0, 0, 0], grounded: true });
const walk: MoveInput = { mx: 0, mz: 1, yaw: 0, pitch: 0, buttons: 0 };

/** A server that applies commands some steps late and reports its state. */
function server(world: CollisionWorld) {
  const state = start();
  let ack = 0;
  return {
    apply(cmd: InputCmd, p = params) {
      world.step(state, cmd, p);
      ack = cmd.seq;
    },
    snap: () => ({ move: structuredClone(state), ack }),
    state,
  };
}

describe('prediction', () => {
  it('is not ready until the server has placed the player', () => {
    const p = new Predictor();
    expect(p.ready).toBe(false);
    p.reconcile(fakeWorld(), { pos: [3, 0, 4], vel: [0, 0, 0], grounded: true }, 0, params);
    expect(p.ready).toBe(true);
    expect(p.view(1)).toEqual([3, 0, 4]);
  });

  it('agrees with a late server without any correction', () => {
    const world = fakeWorld();
    const p = new Predictor();
    const srv = server(world);
    p.reconcile(world, srv.snap().move, 0, params);
    const sent: InputCmd[] = [];
    for (let i = 0; i < 60; i++) {
      sent.push(p.step(world, { ...walk, yaw: i * 0.01, buttons: i === 20 ? 1 : 0 }, params));
      // The server is six steps behind, and snapshots come every third step.
      if (i >= 6) srv.apply(sent[i - 6]!);
      if (i % 3 === 0) {
        const before = p.view(1);
        const s = srv.snap();
        p.reconcile(world, s.move, s.ack, params);
        const after = p.view(1);
        for (let k = 0; k < 3; k++) expect(after[k]).toBeCloseTo(before[k]!, 9);
        expect(p.pendingCount).toBe(i >= 6 ? 6 : i + 1);
      }
    }
    expect(p.state.pos[2]).toBeLessThan(-3);
  });

  it('glides to the server position after a small disagreement', () => {
    const world = fakeWorld();
    const p = new Predictor();
    p.reconcile(world, start(), 0, params);
    for (let i = 0; i < 10; i++) p.step(world, walk, params);
    const predicted = p.view(1);
    // The server saw the player blocked 0.3 m short.
    const move: MoveState = { pos: [0, 0, predicted[2] + 0.3], vel: [0, 0, 0], grounded: true };
    p.reconcile(world, move, 10, params);
    expect(p.state.pos[2]).toBeCloseTo(predicted[2] + 0.3, 9);
    expect(p.view(1)[2]).toBeCloseTo(predicted[2], 9); // nothing jumps on screen
    for (let i = 0; i < 120; i++) p.decay(1 / 60);
    expect(p.view(1)[2]).toBeCloseTo(predicted[2] + 0.3, 3);
  });

  it('jumps straight to a respawn', () => {
    const world = fakeWorld();
    const p = new Predictor();
    p.reconcile(world, start(), 0, params);
    p.step(world, walk, params);
    p.reconcile(world, { pos: [20, 0, 20], vel: [0, 0, 0], grounded: true }, 1, params);
    expect(p.view(0.5)).toEqual([20, 0, 20]);
  });

  it('carries on numbering after the server when it is ahead', () => {
    const world = fakeWorld();
    const p = new Predictor();
    p.reconcile(world, start(), 500, params);
    expect(p.step(world, walk, params).seq).toBe(501);
  });

  it('gives up on commands the server never answers', () => {
    const world = fakeWorld();
    const p = new Predictor();
    p.reconcile(world, start(), 0, params);
    for (let i = 0; i < 400; i++) p.step(world, walk, params);
    expect(p.pendingCount).toBe(120);
  });

  it('does not move a frozen player', () => {
    const world = fakeWorld();
    const p = new Predictor();
    p.reconcile(world, start(), 0, params);
    p.step(world, walk, moveParams('hunter', null, true));
    expect(p.state.pos).toEqual([0, 0, 0]);
  });
});

const snap = (id: string, x: number, yaw = 0): PlayerSnap => ({
  id, p: [x, 0, 0], yaw, pitch: 0, prop: null, role: 'hunter', moving: true, grounded: true,
});

describe('interpolation', () => {
  it('draws players between snapshots', () => {
    const b = new InterpBuffer();
    b.push(1000, [snap('a', 0, 3)]);
    b.push(1050, [snap('a', 1, -3)]);
    const [a] = b.sample(1025);
    expect(a!.p[0]).toBeCloseTo(0.5);
    // Turns the short way through pi, not back through zero.
    expect(Math.abs(a!.yaw)).toBeGreaterThan(3);
  });

  it('carries on briefly past the newest snapshot, then holds', () => {
    const b = new InterpBuffer();
    b.push(1000, [snap('a', 0)]);
    b.push(1050, [snap('a', 1)]);
    expect(b.sample(1075)[0]!.p[0]).toBeCloseTo(1.5);
    expect(b.sample(5000)[0]!.p[0]).toBeCloseTo(3);
  });

  it('does not slide players across the map when they respawn', () => {
    const b = new InterpBuffer();
    b.push(1000, [snap('a', 0)]);
    b.push(1050, [snap('a', 40)]);
    expect(b.sample(1025)[0]!.p[0]).toBe(0);
    expect(b.sample(1050)[0]!.p[0]).toBe(40);
  });

  it('forgets players who are no longer sent', () => {
    const b = new InterpBuffer();
    b.push(1000, [snap('a', 0), snap('b', 5)]);
    b.push(1050, [snap('b', 5)]);
    expect(b.sample(1050).map((p) => p.id)).toEqual(['b']);
    expect(b.one('a', 1050)).toBeNull();
  });

  it('ignores snapshots that arrive out of order', () => {
    const b = new InterpBuffer();
    b.push(1050, [snap('a', 1)]);
    b.push(1000, [snap('a', 0)]);
    expect(b.sample(1050)[0]!.p[0]).toBe(1);
  });

  it('wraps angles', () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
    expect(lerpAngle(0, 1, 0.25)).toBeCloseTo(0.25);
  });
});

describe('clocks', () => {
  it('trusts the ping with the shortest round trip', () => {
    let local = 0;
    const c = new ServerClock(() => local);
    c.welcome(100_000);
    // Slow, lopsided ping first: sent at 0, server stamps at 100_180, back at 200.
    local = 200;
    c.pong(0, 100_180);
    // Then a quick one: sent at 1000, server at 101_010, back at 1020.
    local = 1020;
    c.pong(1000, 101_010);
    expect(c.now()).toBe(101_020);
    expect(c.rtt).toBeGreaterThan(20);
  });

  it('follows the snapshot stream and smooths jitter', () => {
    let local = 0;
    const s = new StreamClock(() => local);
    expect(s.now()).toBeNull();
    s.sample(50_000);
    local = 50;
    s.sample(50_060); // arrived 10 ms early
    expect(s.now()).toBeCloseTo(50_051);
    local = 100;
    s.sample(90_000); // the server restarted its clock
    expect(s.now()).toBe(90_000);
  });
});

describe('camera', () => {
  it('turns left when the mouse moves left, and looks up when it moves up', () => {
    const look = applyLook({ yaw: 0, pitch: 0 }, -100, -50, 1, false, [-1.5, 1.5]);
    expect(look.yaw).toBeGreaterThan(0);
    expect(look.pitch).toBeGreaterThan(0);
    expect(applyLook({ yaw: 0, pitch: 0 }, 0, -50, 1, true, [-1.5, 1.5]).pitch).toBeLessThan(0);
  });

  it('keeps pitch inside its limits and yaw wrapped', () => {
    const look = applyLook({ yaw: 3.1, pitch: 0 }, -500, -5000, 1, false, ORBIT_PITCH);
    expect(look.pitch).toBe(ORBIT_PITCH[1]);
    expect(Math.abs(look.yaw)).toBeLessThanOrEqual(Math.PI);
  });

  it('sits behind the player and comes in front of a wall', () => {
    const target: Vec3 = [0, 1.5, 0];
    const free = orbitCamera(fakeWorld(), target, { yaw: 0, pitch: 0 }, 3);
    expect(free[2]).toBeCloseTo(3); // yaw 0 looks along -Z, so behind is +Z
    const blocked = orbitCamera(fakeWorld(1), target, { yaw: 0, pitch: 0 }, 3);
    expect(blocked[2]).toBeCloseTo(0.75);
    expect(orbitCamera(null, target, { yaw: 0, pitch: 0 }, 3)).toEqual(free);
  });

  it('starts the aiming ray level with the player', () => {
    const look = { yaw: 0.4, pitch: -0.3 };
    const target: Vec3 = [2, 1.5, -1];
    const cam = orbitCamera(null, target, look, 3);
    const { origin, dir } = aimOrigin(cam, look, target);
    expect(dir).toEqual(forward(look.yaw, look.pitch));
    for (let i = 0; i < 3; i++) expect(origin[i]).toBeCloseTo(target[i]!, 9);
  });
});

describe('settings', () => {
  it('fills in and limits whatever was stored', () => {
    const s = sanitiseSettings({ sensitivity: 99, fov: 'wide', quality: 'ultra', invertY: true, master: -1 });
    expect(s).toEqual({ ...DEFAULT_CLIENT_SETTINGS, sensitivity: 3, invertY: true, master: 0 });
    expect(sanitiseSettings(null)).toEqual(DEFAULT_CLIENT_SETTINGS);
  });
});

// The person collider is what the camera heights are tuned for.
it('uses the shared person size', () => {
  expect(PERSON.height).toBeGreaterThan(1.5);
});

describe('name tags', () => {
  const prop: Viewer = { role: 'prop', playing: true, watching: false, propNames: true };
  const hunter: Viewer = { ...prop, role: 'hunter' };
  const caught: Viewer = { ...prop, role: 'spectator', playing: false };
  const spectator: Viewer = { ...caught, watching: true };
  const sees = (v: Viewer) => [showsName(v, 'prop'), showsName(v, 'hunter')];

  it('shows team mates to each other, and everyone to spectators and to a player who is out', () => {
    expect([prop, hunter, caught, spectator].map(sees)).toEqual([[true, false], [false, true], [true, true], [true, true]]);
  });

  it('hides props from every player when the host turns their names off, but not from spectators', () => {
    expect([prop, hunter, caught, spectator].map((v) => sees({ ...v, propNames: false }))).toEqual([[false, false], [false, true], [false, true], [true, true]]);
  });

  it('says who is speaking only where that does not name an object', () => {
    const near = (role: Role) => ({ role, flat: false });
    for (const hide of [true, false]) {
      expect(namesSpeaker('prop', false, hide, near('prop'))).toBe(!hide);
      expect(namesSpeaker('prop', false, hide, { role: 'prop', flat: true })).toBe(true);
      expect([namesSpeaker('hunter', false, hide, near('prop')), namesSpeaker('hunter', false, hide, near('hunter'))]).toEqual([false, true]);
      expect([namesSpeaker(undefined, true, hide, near('prop')), namesSpeaker(undefined, true, hide, near('hunter'))]).toEqual([false, true]);
    }
  });
});

describe('what a prop can copy', () => {
  const map = { def: { props: [{ prop: 'crate', pos: [0, 0, -20], yaw: 0 }, { prop: 'barrel', pos: [0, 0, -3], yaw: 0 }] } } as unknown as LoadedMap;
  const active = map.def.props.map((p, index) => ({ ...p, index }));
  const barrel = { distance: 3, point: [0, 1, -3] as Vec3, normal: [0, 0, 1] as Vec3, propIndex: 1 };
  const pick = (standing: Standing[], hit: RayHit | null = barrel, wearing: string | null = null) =>
    pickTarget([0, 0.5, 0], [0, 0, -1], hit, [0, 0, 0], wearing, map, active, standing);
  const stands = (prop: string, z: number): Standing => ({ prop, pos: [0, 0, z], yaw: 0 });

  it('treats a disguised player or a decoy like the object it poses as', () => {
    expect(pick([])).toEqual({ index: 1 });
    expect(pick([stands('crate', -2)])).toEqual({ index: 0, at: stands('crate', -2) });
    expect(pick([stands('crate', -4.2)])).toEqual({ index: 1 }); // behind the barrel
    expect(pick([stands('crate', -4)], null)).toMatchObject({ index: 0 });
    expect(pick([stands('crate', -5.5)], null)).toBeNull(); // too far away
    expect(pick([stands('crate', -2)], barrel, 'crate')).toBeNull(); // already one, as with the object itself
    expect(pick([], { ...barrel, propIndex: -1 })).toBeNull();
  });
});
